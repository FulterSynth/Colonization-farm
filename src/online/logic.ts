/**
 * Pure helpers for the online features (no Firebase imports here, so they are easy to test).
 */
import { XP_PER_LEVEL } from '../game/catalog';

/** Lower-cased, trimmed nickname: the identity of a player */
export function normalizeNick(nick: string): string {
  return nick.trim().toLowerCase();
}

function utf8Hex(text: string): string {
  return Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Firebase Auth signs players in by e-mail, but our players only have a nickname (often in
 * Cyrillic). The nickname is turned into a stable, ASCII-only address that is never mailed.
 */
export function nickToEmail(nick: string): string {
  return `n_${utf8Hex(normalizeNick(nick))}@players.kovel-game.app`;
}

/** Database key for a nickname (keys may not contain . # $ [ ] /) */
export function nickKey(nick: string): string {
  return utf8Hex(normalizeNick(nick));
}

export interface SaveCandidate {
  raw: string;
  savedAt: number;
}

/** The newer of the browser copy and the cloud copy of a save (cloud wins a tie) */
export function pickNewerSave(
  local: SaveCandidate | null,
  cloud: SaveCandidate | null,
): { pick: SaveCandidate | null; from: 'local' | 'cloud' | null } {
  if (!local && !cloud) return { pick: null, from: null };
  if (!local) return { pick: cloud, from: 'cloud' };
  if (!cloud) return { pick: local, from: 'local' };
  return local.savedAt > cloud.savedAt ? { pick: local, from: 'local' } : { pick: cloud, from: 'cloud' };
}

/** Firebase errors that mean "online play is not available right now" rather than "wrong password" */
export function isOfflineAuthError(code: string | undefined): boolean {
  return (
    code === 'auth/network-request-failed' ||
    code === 'auth/operation-not-allowed' ||
    code === 'auth/configuration-not-found' ||
    code === 'auth/internal-error' ||
    code === 'auth/unauthorized-domain' ||
    code === 'auth/api-key-not-valid' ||
    code === 'auth/invalid-api-key' ||
    code === 'firebase-unavailable'
  );
}

/** Ukrainian text for a Firebase Auth error code */
export function authErrorText(code: string | undefined): string {
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Такий нік уже зайнятий.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Невірний нік або пароль.';
    case 'auth/weak-password':
      return 'Пароль надто простий — щонайменше 6 символів.';
    case 'auth/too-many-requests':
      return 'Забагато спроб. Зачекайте хвилинку.';
    case 'auth/network-request-failed':
      return 'Немає зв’язку з сервером.';
    default:
      return 'Не вдалося увійти. Спробуйте ще раз.';
  }
}

/* ------------------------------------------------------------------ */
/* Leaderboard                                                          */
/* ------------------------------------------------------------------ */

/** All experience ever earned: the XP of every finished level plus the current bar */
export function totalXp(level: number, xp: number): number {
  let sum = 0;
  for (let l = 1; l < Math.max(1, Math.floor(level)); l += 1) sum += XP_PER_LEVEL(l);
  return sum + Math.max(0, Math.floor(xp));
}

export interface LeaderEntry {
  nick: string;
  level: number;
  score: number;
  updatedAt: number;
}

export interface LeaderRow extends LeaderEntry {
  uid: string;
}

/** Leaderboard record for a save text (null if it is not a readable island) */
export function leaderEntryFromSave(raw: string): LeaderEntry | null {
  try {
    const st = JSON.parse(raw) as { playerName?: unknown; level?: unknown; xp?: unknown; lastSavedAt?: unknown };
    const level = typeof st.level === 'number' && st.level >= 1 ? Math.floor(st.level) : 1;
    const xp = typeof st.xp === 'number' ? st.xp : 0;
    const nick = typeof st.playerName === 'string' ? st.playerName.trim().slice(0, 18) : '';
    if (!nick) return null;
    return {
      nick,
      level,
      score: totalXp(level, xp),
      updatedAt: typeof st.lastSavedAt === 'number' ? st.lastSavedAt : 0,
    };
  } catch {
    return null;
  }
}

/** Valid rows of a /leaderboard snapshot, best first (ties: who got there first) */
export function rankLeaders(raw: unknown): LeaderRow[] {
  if (!raw || typeof raw !== 'object') return [];
  const rows: LeaderRow[] = [];
  for (const [uid, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const e = v as Partial<LeaderEntry>;
    if (typeof e.nick !== 'string' || typeof e.score !== 'number' || typeof e.level !== 'number') continue;
    rows.push({ uid, nick: e.nick, level: e.level, score: e.score, updatedAt: Number(e.updatedAt) || 0 });
  }
  return rows.sort((a, b) => b.score - a.score || a.updatedAt - b.updatedAt || a.nick.localeCompare(b.nick));
}
