/**
 * Online accounts and cloud saves (Firebase Auth + Realtime Database).
 *
 * Players still sign in with a nickname and a password. If Firebase cannot be reached (no network,
 * or the project is not set up yet) the game falls back to the old browser-only accounts, so the
 * game always starts.
 *
 * Database layout:
 *   /profiles/{uid}   = { nick, createdAt }
 *   /nicknames/{key}  = uid              (key = hex of the lower-cased nickname)
 *   /saves/{uid}      = { data: <save JSON text>, savedAt, v }      (owner only)
 *   /leaderboard/{uid}= { nick, level, score, updatedAt }
 *   /islands/{uid}    = { nick, level, updatedAt, data }              (what visitors see)
 *   /neighbours/{uid}/{otherUid} = time added                       (always both ways)
 *   /help/{uid}/{helperUid}/{id} = { kind, entityId, at, nick }      (inbox the owner applies)
 */
import {
  getSessionAccount,
  loginAccount,
  logout as localLogout,
  registerAccount,
  validateNick,
  validatePassword,
} from '../game/auth';
import type { NeighbourHelpItem } from '../game/engine';
import { readSaveSlotRaw, savedAtOf, writeSaveSlotRaw } from '../game/storage';
import { getFirebase, trackEvent, withTimeout } from './firebase';
import {
  authErrorText,
  isOfflineAuthError,
  leaderEntryFromSave,
  nickKey,
  nickToEmail,
  normalizeNick,
  pickNewerSave,
  rankLeaders,
  type LeaderRow,
  type SaveCandidate,
} from './logic';

export interface PlayerAccount {
  /** 'cloud': Firebase account, progress kept online; 'local': this browser only */
  mode: 'cloud' | 'local';
  nick: string;
  /** Firebase user id (cloud accounts only) */
  uid?: string;
  /** Local save slot of the account (the cloud slot is a cache of the online save) */
  slot: string;
}

export type CloudAuthResult =
  | { ok: true; account: PlayerAccount; isNew: boolean; notice?: string }
  | { ok: false; error: string };

const CLOUD_SESSION_KEY = 'kolonia_cloud_session_v1';
const LAST_NICK_KEY = 'kolonia_last_nick_v1';
const AUTH_TIMEOUT_MS = 9000;
const READ_TIMEOUT_MS = 7000;
const SAVE_DEBOUNCE_MS = 10_000;

const OFFLINE_NOTICE = 'Сервер недоступний — граємо офлайн, прогрес лише в цьому браузері.';

export function cloudSlotFor(uid: string): string {
  return `cloud_${uid}`;
}

function cloudAccount(uid: string, nick: string): PlayerAccount {
  return { mode: 'cloud', uid, nick, slot: cloudSlotFor(uid) };
}

function localAccount(nick: string, id: string): PlayerAccount {
  return { mode: 'local', nick, slot: id };
}

function errCode(e: unknown): string | undefined {
  return typeof e === 'object' && e && 'code' in e ? String((e as { code: unknown }).code) : undefined;
}

/** Nickname of the last player who logged in here (prefills the login form) */
export function getLastNick(): string {
  try {
    return window.localStorage.getItem(LAST_NICK_KEY) ?? '';
  } catch {
    return '';
  }
}

export function rememberLastNick(nick: string): void {
  try {
    window.localStorage.setItem(LAST_NICK_KEY, nick);
  } catch {
    // Ignore
  }
}

function rememberCloudSession(acc: PlayerAccount): void {
  rememberLastNick(acc.nick);
  try {
    window.localStorage.setItem(CLOUD_SESSION_KEY, JSON.stringify({ uid: acc.uid, nick: acc.nick }));
  } catch {
    // The session just won't be remembered
  }
}

function forgetCloudSession(): void {
  try {
    window.localStorage.removeItem(CLOUD_SESSION_KEY);
  } catch {
    // Ignore
  }
}

/** The account that stayed logged in on this browser (read without touching the network) */
export function getStoredSession(): PlayerAccount | null {
  try {
    const raw = window.localStorage.getItem(CLOUD_SESSION_KEY);
    if (raw) {
      const s = JSON.parse(raw) as { uid?: unknown; nick?: unknown };
      if (typeof s.uid === 'string' && s.uid && typeof s.nick === 'string') return cloudAccount(s.uid, s.nick);
    }
  } catch {
    // Fall through to the browser-only session
  }
  const local = getSessionAccount();
  return local ? localAccount(local.nick, local.id) : null;
}

/** Profile + nickname records; harmless to repeat */
async function writeProfile(uid: string, nick: string, createdAt?: number): Promise<void> {
  const { db } = await getFirebase();
  const { ref, update } = await import('firebase/database');
  const updates: Record<string, unknown> = {
    [`profiles/${uid}/nick`]: nick,
    [`nicknames/${nickKey(nick)}`]: uid,
  };
  if (createdAt) updates[`profiles/${uid}/createdAt`] = createdAt;
  await withTimeout(update(ref(db), updates), READ_TIMEOUT_MS);
}

/** Copies a browser-only island into the new cloud account (cache slot + online save) */
async function adoptLocalSave(localId: string, uid: string): Promise<boolean> {
  const raw = readSaveSlotRaw(localId);
  if (!raw) return false;
  writeSaveSlotRaw(cloudSlotFor(uid), raw);
  try {
    await withTimeout(writeCloudSave(uid, raw), READ_TIMEOUT_MS);
  } catch {
    // The cache slot holds it; the next save uploads it
  }
  return true;
}

async function createCloudUser(nick: string, password: string, localId: string | null): Promise<CloudAuthResult> {
  const { auth } = await withTimeout(getFirebase(), AUTH_TIMEOUT_MS);
  const { createUserWithEmailAndPassword } = await import('firebase/auth');
  const cred = await withTimeout(
    createUserWithEmailAndPassword(auth, nickToEmail(nick), password),
    AUTH_TIMEOUT_MS,
  );
  const uid = cred.user.uid;
  const cleanNick = nick.trim();
  try {
    await writeProfile(uid, cleanNick, Date.now());
  } catch {
    // Retried on the next login
  }
  const moved = localId ? await adoptLocalSave(localId, uid) : false;
  const acc = cloudAccount(uid, cleanNick);
  rememberCloudSession(acc);
  localLogout();
  return {
    ok: true,
    account: acc,
    isNew: !moved,
    notice: moved ? 'Острів перенесено в хмару — тепер він доступний з будь-якого пристрою.' : undefined,
  };
}

/** Browser-only account that matches this nickname and password, if any */
async function verifiedLocalId(nick: string, password: string): Promise<string | null> {
  const res = await loginAccount(nick, password);
  // loginAccount also remembers a browser session; the cloud session replaces it
  if (res.ok) localLogout();
  return res.ok ? res.account.id : null;
}

export async function cloudRegister(nick: string, password: string): Promise<CloudAuthResult> {
  const nickError = validateNick(nick);
  if (nickError) return { ok: false, error: nickError };
  const passError = validatePassword(password);
  if (passError) return { ok: false, error: passError };

  // If this browser already has the same account offline, its island moves with it
  const localId = await verifiedLocalId(nick, password);
  try {
    const res = await createCloudUser(nick, password, localId);
    if (res.ok) trackEvent('sign_up', { method: localId ? 'migrated' : 'nickname' });
    return res;
  } catch (e) {
    const code = errCode(e);
    if (!isOfflineAuthError(code)) return { ok: false, error: authErrorText(code) };
    // Offline: the account lives in this browser until the next online login moves it
    const local = localId ? await loginAccount(nick, password) : await registerAccount(nick, password);
    if (!local.ok) return local;
    return {
      ok: true,
      account: localAccount(local.account.nick, local.account.id),
      isNew: !localId,
      notice: OFFLINE_NOTICE,
    };
  }
}

export async function cloudLogin(nick: string, password: string): Promise<CloudAuthResult> {
  if (!normalizeNick(nick) || !password) return { ok: false, error: 'Невірний нік або пароль.' };
  try {
    const { auth } = await withTimeout(getFirebase(), AUTH_TIMEOUT_MS);
    const { signInWithEmailAndPassword } = await import('firebase/auth');
    try {
      const cred = await withTimeout(signInWithEmailAndPassword(auth, nickToEmail(nick), password), AUTH_TIMEOUT_MS);
      const uid = cred.user.uid;
      let shownNick = nick.trim();
      try {
        const { ref, get } = await import('firebase/database');
        const { db } = await getFirebase();
        const snap = await withTimeout(get(ref(db, `profiles/${uid}/nick`)), READ_TIMEOUT_MS);
        if (typeof snap.val() === 'string' && snap.val()) shownNick = snap.val() as string;
        else await writeProfile(uid, shownNick);
      } catch {
        // Keep the nickname as typed
      }
      const acc = cloudAccount(uid, shownNick);
      rememberCloudSession(acc);
      localLogout();
      trackEvent('login', { method: 'nickname' });
      return { ok: true, account: acc, isNew: false };
    } catch (e) {
      const code = errCode(e);
      // A player from before cloud accounts: their account lives only in this browser
      if (code === 'auth/invalid-credential' || code === 'auth/user-not-found') {
        const localId = await verifiedLocalId(nick, password);
        if (localId) {
          try {
            const res = await createCloudUser(nick, password, localId);
            if (res.ok) trackEvent('sign_up', { method: 'migrated' });
            return res;
          } catch (e2) {
            const code2 = errCode(e2);
            if (isOfflineAuthError(code2)) throw e2;
            // Someone else owns this nickname online: keep playing the browser-only island
            const local = await loginAccount(nick, password);
            if (!local.ok) return local;
            return {
              ok: true,
              account: localAccount(local.account.nick, local.account.id),
              isNew: false,
              notice: `Нік «${local.account.nick}» онлайн уже зайнятий іншим гравцем — цей острів лишається тільки в браузері.`,
            };
          }
        }
      }
      throw e;
    }
  } catch (e) {
    const code = errCode(e);
    if (!isOfflineAuthError(code)) return { ok: false, error: authErrorText(code) };
    const local = await loginAccount(nick, password);
    if (!local.ok) return { ok: false, error: `${authErrorText(code)} Офлайн-акаунта з таким ніком тут немає.` };
    return { ok: true, account: localAccount(local.account.nick, local.account.id), isNew: false, notice: OFFLINE_NOTICE };
  }
}

/**
 * Checks that a remembered cloud session is still signed in.
 * 'ok' - signed in; 'signed-out' - must log in again; 'offline' - cannot tell right now.
 */
export async function resumeCloudSession(acc: PlayerAccount): Promise<'ok' | 'signed-out' | 'offline'> {
  if (acc.mode !== 'cloud') return 'ok';
  try {
    const { auth } = await withTimeout(getFirebase(), AUTH_TIMEOUT_MS);
    await withTimeout(auth.authStateReady(), AUTH_TIMEOUT_MS);
    if (auth.currentUser?.uid === acc.uid) return 'ok';
    forgetCloudSession();
    return 'signed-out';
  } catch {
    return 'offline';
  }
}

export async function cloudLogout(): Promise<void> {
  forgetCloudSession();
  localLogout();
  try {
    const { auth } = await withTimeout(getFirebase(), 3000);
    const { signOut } = await import('firebase/auth');
    await withTimeout(signOut(auth), 3000);
  } catch {
    // Signed out locally anyway
  }
}

/* ------------------------------------------------------------------ */
/* Saves                                                                */
/* ------------------------------------------------------------------ */

async function writeCloudSave(uid: string, raw: string, withIsland = false): Promise<void> {
  const { db } = await getFirebase();
  const { ref, set } = await import('firebase/database');
  const entry = leaderEntryFromSave(raw);
  // The leaderboard row and the visitors' copy are extras: a failure there must not fail the save
  const extras: Promise<unknown>[] = [];
  if (entry) {
    extras.push(set(ref(db, `leaderboard/${uid}`), entry).catch(() => {}));
    if (withIsland) {
      extras.push(
        set(ref(db, `islands/${uid}`), { nick: entry.nick, level: entry.level, updatedAt: entry.updatedAt, data: raw }).catch(
          () => {},
        ),
      );
    }
  }
  await Promise.all([set(ref(db, `saves/${uid}`), { data: raw, savedAt: savedAtOf(raw), v: 1 }), ...extras]);
}

async function readCloudSave(uid: string): Promise<SaveCandidate | null> {
  const { db } = await getFirebase();
  const { ref, get } = await import('firebase/database');
  const snap = await get(ref(db, `saves/${uid}`));
  const val = snap.val() as { data?: unknown; savedAt?: unknown } | null;
  if (!val || typeof val.data !== 'string') return null;
  const savedAt = typeof val.savedAt === 'number' ? val.savedAt : savedAtOf(val.data);
  return { raw: val.data, savedAt };
}

export interface LoadedSave {
  raw: string | null;
  from: 'local' | 'cloud' | null;
  /** The cloud copy was read (false: offline, playing from the browser copy) */
  cloudChecked: boolean;
}

/** The newer of this browser's copy and the online copy of the account's island */
export async function loadAccountSave(acc: PlayerAccount): Promise<LoadedSave> {
  const localRaw = readSaveSlotRaw(acc.slot);
  const local = localRaw ? { raw: localRaw, savedAt: savedAtOf(localRaw) } : null;
  if (acc.mode !== 'cloud' || !acc.uid) return { raw: localRaw, from: localRaw ? 'local' : null, cloudChecked: false };
  try {
    const cloud = await withTimeout(readCloudSave(acc.uid), READ_TIMEOUT_MS);
    const { pick, from } = pickNewerSave(local, cloud);
    if (pick && from === 'cloud') writeSaveSlotRaw(acc.slot, pick.raw);
    return { raw: pick?.raw ?? null, from, cloudChecked: true };
  } catch {
    return { raw: localRaw, from: localRaw ? 'local' : null, cloudChecked: false };
  }
}

/* ------------------------------------------------------------------ */
/* Leaderboard                                                          */
/* ------------------------------------------------------------------ */

export const LEADERBOARD_SIZE = 50;

/** Top players by total experience (needs an online account: the board is for signed-in players) */
export async function fetchLeaderboard(): Promise<LeaderRow[]> {
  const { db } = await withTimeout(getFirebase(), AUTH_TIMEOUT_MS);
  const { ref, get, query, orderByChild, limitToLast } = await import('firebase/database');
  const snap = await withTimeout(
    get(query(ref(db, 'leaderboard'), orderByChild('score'), limitToLast(LEADERBOARD_SIZE))),
    READ_TIMEOUT_MS,
  );
  return rankLeaders(snap.val());
}

/* ------------------------------------------------------------------ */
/* Neighbours                                                           */
/* ------------------------------------------------------------------ */

export interface NeighbourInfo {
  uid: string;
  nick: string;
  level: number;
  since: number;
}

async function database() {
  const { db } = await withTimeout(getFirebase(), AUTH_TIMEOUT_MS);
  const mod = await import('firebase/database');
  return { db, ...mod };
}

/** The player id behind a nickname, or null */
export async function findPlayerByNick(nick: string): Promise<string | null> {
  if (!normalizeNick(nick)) return null;
  const { db, ref, get } = await database();
  const snap = await withTimeout(get(ref(db, `nicknames/${nickKey(nick)}`)), READ_TIMEOUT_MS);
  const uid = snap.val();
  return typeof uid === 'string' && uid ? uid : null;
}

export async function fetchNeighbours(myUid: string): Promise<NeighbourInfo[]> {
  const { db, ref, get } = await database();
  const snap = await withTimeout(get(ref(db, `neighbours/${myUid}`)), READ_TIMEOUT_MS);
  const list = Object.entries((snap.val() ?? {}) as Record<string, unknown>).filter(([uid]) => uid !== myUid);
  const rows = await Promise.all(
    list.map(async ([uid, since]): Promise<NeighbourInfo> => {
      try {
        const row = (await withTimeout(get(ref(db, `leaderboard/${uid}`)), READ_TIMEOUT_MS)).val() as {
          nick?: unknown;
          level?: unknown;
        } | null;
        let nick = typeof row?.nick === 'string' ? row.nick : '';
        if (!nick) {
          const p = (await withTimeout(get(ref(db, `profiles/${uid}/nick`)), READ_TIMEOUT_MS)).val();
          nick = typeof p === 'string' ? p : 'Колоніст';
        }
        return { uid, nick, level: typeof row?.level === 'number' ? row.level : 1, since: Number(since) || 0 };
      } catch {
        return { uid, nick: 'Колоніст', level: 1, since: Number(since) || 0 };
      }
    }),
  );
  return rows.sort((a, b) => b.level - a.level || a.nick.localeCompare(b.nick));
}

/** Neighbours are mutual: both lists get the entry */
export async function addNeighbour(myUid: string, otherUid: string): Promise<void> {
  if (myUid === otherUid) return;
  const { db, ref, update } = await database();
  const now = Date.now();
  await withTimeout(
    update(ref(db), { [`neighbours/${myUid}/${otherUid}`]: now, [`neighbours/${otherUid}/${myUid}`]: now }),
    READ_TIMEOUT_MS,
  );
  trackEvent('neighbour_add');
}

export async function removeNeighbour(myUid: string, otherUid: string): Promise<void> {
  const { db, ref, update } = await database();
  await withTimeout(
    update(ref(db), { [`neighbours/${myUid}/${otherUid}`]: null, [`neighbours/${otherUid}/${myUid}`]: null }),
    READ_TIMEOUT_MS,
  );
}

/** The neighbour's island as visitors see it (their latest synced save), or null */
export async function fetchIslandSnapshot(uid: string): Promise<{ nick: string; level: number; data: string } | null> {
  const { db, ref, get } = await database();
  const val = (await withTimeout(get(ref(db, `islands/${uid}`)), READ_TIMEOUT_MS)).val() as {
    nick?: unknown;
    level?: unknown;
    data?: unknown;
  } | null;
  if (!val || typeof val.data !== 'string') return null;
  return {
    nick: typeof val.nick === 'string' ? val.nick : 'Колоніст',
    level: typeof val.level === 'number' ? val.level : 1,
    data: val.data,
  };
}

/** Leaves help in the neighbour's inbox; their game applies it */
export async function sendNeighbourHelp(targetUid: string, myUid: string, item: NeighbourHelpItem): Promise<void> {
  const { db, ref, push, set } = await database();
  const slot = push(ref(db, `help/${targetUid}/${myUid}`));
  await withTimeout(set(slot, item), READ_TIMEOUT_MS);
  trackEvent('neighbour_help', { kind: item.kind });
}

export interface InboxEntry {
  /** Database path of the entry, to delete it once applied */
  path: string;
  item: NeighbourHelpItem;
}

function inboxEntries(uid: string, raw: unknown): InboxEntry[] {
  const out: InboxEntry[] = [];
  if (!raw || typeof raw !== 'object') return out;
  for (const [helper, items] of Object.entries(raw as Record<string, unknown>)) {
    if (!items || typeof items !== 'object') continue;
    for (const [key, v] of Object.entries(items as Record<string, unknown>)) {
      const it = v as Partial<NeighbourHelpItem> | null;
      const path = `help/${uid}/${helper}/${key}`;
      if (!it || (it.kind !== 'cheer' && it.kind !== 'water') || typeof it.entityId !== 'string') {
        out.push({ path, item: { kind: 'cheer', entityId: '', at: 0, nick: '' } });
        continue;
      }
      out.push({
        path,
        item: {
          kind: it.kind,
          entityId: it.entityId,
          at: Number(it.at) || 0,
          nick: typeof it.nick === 'string' && it.nick ? it.nick : 'Сусід',
        },
      });
    }
  }
  return out;
}

/** Calls back with the help waiting in the inbox (now and whenever more arrives). Returns "stop". */
export function watchHelpInbox(uid: string, onEntries: (entries: InboxEntry[]) => void): () => void {
  let stop: (() => void) | null = null;
  let cancelled = false;
  void database()
    .then(({ db, ref, onValue }) => {
      if (cancelled) return;
      stop = onValue(
        ref(db, `help/${uid}`),
        (snap) => {
          const entries = inboxEntries(uid, snap.val());
          if (entries.length > 0) onEntries(entries);
        },
        () => {},
      );
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    stop?.();
  };
}

export async function clearInboxEntries(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { db, ref, update } = await database();
  await withTimeout(update(ref(db), Object.fromEntries(paths.map((p) => [p, null]))), READ_TIMEOUT_MS);
}

/** Whether the current Firebase user is this account (visiting needs a live online session) */
export async function isSignedInAs(uid: string): Promise<boolean> {
  try {
    const { auth } = await withTimeout(getFirebase(), AUTH_TIMEOUT_MS);
    await withTimeout(auth.authStateReady(), AUTH_TIMEOUT_MS);
    return auth.currentUser?.uid === uid;
  } catch {
    return false;
  }
}

const ISLAND_SNAPSHOT_MS = 60_000;

/**
 * Uploads the island at most once per 10 seconds while playing, and right away when the page is
 * hidden or the player logs out.
 */
class CloudSaver {
  private uid: string | null = null;
  private pending: string | null = null;
  private lastSent: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  /** Save time of the island we started from; a newer cloud copy is never overwritten blindly */
  private baseSavedAt = 0;
  private verified = false;
  private onConflict: ((raw: string) => void) | null = null;
  /** When visitors' copy of the island was last refreshed */
  private islandAt = 0;

  start(uid: string, baseSavedAt: number, verified: boolean, onConflict: (raw: string) => void): void {
    this.stop();
    this.uid = uid;
    this.islandAt = 0;
    this.baseSavedAt = baseSavedAt;
    this.verified = verified;
    this.onConflict = onConflict;
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.uid = null;
    this.pending = null;
    this.lastSent = null;
    this.onConflict = null;
  }

  schedule(raw: string): void {
    if (!this.uid) return;
    this.pending = raw;
    if (!this.timer) this.timer = setTimeout(() => void this.flush(), SAVE_DEBOUNCE_MS);
  }

  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.inFlight) await this.inFlight.catch(() => {});
    const uid = this.uid;
    const raw = this.pending;
    if (!uid || !raw || raw === this.lastSent) return;
    this.pending = null;
    this.inFlight = (async () => {
      if (!this.verified) {
        // We started offline: make sure another device has not saved a newer island meanwhile
        const cloud = await withTimeout(readCloudSave(uid), READ_TIMEOUT_MS);
        if (this.uid !== uid) return;
        this.verified = true;
        if (cloud && cloud.savedAt > this.baseSavedAt) {
          this.lastSent = cloud.raw;
          this.onConflict?.(cloud.raw);
          return;
        }
      }
      const withIsland = Date.now() - this.islandAt >= ISLAND_SNAPSHOT_MS;
      await withTimeout(writeCloudSave(uid, raw, withIsland), READ_TIMEOUT_MS);
      if (this.uid !== uid) return;
      this.lastSent = raw;
      if (withIsland) this.islandAt = Date.now();
    })();
    try {
      await this.inFlight;
    } catch {
      // Offline: try again with the next change
      if (this.uid === uid && !this.pending) {
        this.pending = raw;
        if (!this.timer) this.timer = setTimeout(() => void this.flush(), SAVE_DEBOUNCE_MS * 3);
      }
    } finally {
      this.inFlight = null;
    }
  }
}

export const cloudSaver = new CloudSaver();
