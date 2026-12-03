/**
 * Browser-only accounts (nickname + password).
 *
 * GitHub Pages serves static files only, so there is no server to keep accounts on.
 * Accounts live in this browser's localStorage, with the password stored as a salted
 * PBKDF2-SHA-256 hash (never in plain text). This keeps casual players apart on a shared
 * computer, but it is NOT real security: anyone with access to the browser can read or
 * wipe the data, and accounts do not move between devices. True accounts need a backend.
 */

const ACCOUNTS_KEY = 'kolonia_accounts_v1';
const SESSION_KEY = 'kolonia_session_v1';
const PBKDF2_ITERATIONS = 150_000;

export interface StoredAccount {
  /** Nickname as typed at registration */
  nick: string;
  /** Lower-cased nickname, used as the account id and save slot */
  id: string;
  salt: string;
  hash: string;
  iterations: number;
  createdAt: number;
}

export type AuthResult = { ok: true; account: StoredAccount } | { ok: false; error: string };

export const NICK_MIN = 3;
export const NICK_MAX = 18;
export const PASSWORD_MIN = 6;

export function accountIdFor(nick: string): string {
  return nick.trim().toLowerCase();
}

export function validateNick(nick: string): string | null {
  const clean = nick.trim();
  if (clean.length < NICK_MIN) return `Нік має бути не коротшим за ${NICK_MIN} символи.`;
  if (clean.length > NICK_MAX) return `Нік має бути не довшим за ${NICK_MAX} символів.`;
  if (!/^[\p{L}\p{N}_\- ]+$/u.test(clean)) return 'У ніку можна лише літери, цифри, пробіл, «_» і «-».';
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `Пароль має бути не коротшим за ${PASSWORD_MIN} символів.`;
  if (password.length > 128) return 'Пароль задовгий.';
  return null;
}

function readAccounts(): Record<string, StoredAccount> {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, StoredAccount>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAccounts(accounts: Record<string, StoredAccount>): void {
  window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function hasAnyAccount(): boolean {
  return Object.keys(readAccounts()).length > 0;
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && Boolean(crypto.subtle);
}

async function derive(password: string, saltHex: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex) as BufferSource, iterations },
    key,
    256,
  );
  return toHex(bits);
}

/** Compares two hex strings without stopping at the first difference */
function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const NO_CRYPTO =
  'Браузер не підтримує захищене збереження пароля. Відкрийте гру через https або localhost.';

export async function registerAccount(nick: string, password: string): Promise<AuthResult> {
  const nickError = validateNick(nick);
  if (nickError) return { ok: false, error: nickError };
  const passError = validatePassword(password);
  if (passError) return { ok: false, error: passError };
  if (!cryptoAvailable()) return { ok: false, error: NO_CRYPTO };

  const accounts = readAccounts();
  const id = accountIdFor(nick);
  if (accounts[id]) return { ok: false, error: 'Такий нік уже зайнятий у цьому браузері.' };

  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await derive(password, salt, PBKDF2_ITERATIONS);
  const account: StoredAccount = {
    nick: nick.trim(),
    id,
    salt,
    hash,
    iterations: PBKDF2_ITERATIONS,
    createdAt: Date.now(),
  };
  try {
    writeAccounts({ ...accounts, [id]: account });
  } catch {
    return { ok: false, error: 'Не вдалося зберегти акаунт (сховище браузера недоступне).' };
  }
  setSession(id);
  return { ok: true, account };
}

export async function loginAccount(nick: string, password: string): Promise<AuthResult> {
  const id = accountIdFor(nick);
  const account = readAccounts()[id];
  // One message for both cases, so the form does not reveal which nicknames exist
  const wrong: AuthResult = { ok: false, error: 'Невірний нік або пароль.' };
  if (!account || !id) return wrong;
  if (!cryptoAvailable()) return { ok: false, error: NO_CRYPTO };
  const hash = await derive(password, account.salt, account.iterations);
  if (!sameHash(hash, account.hash)) return wrong;
  setSession(id);
  return { ok: true, account };
}

function setSession(id: string): void {
  try {
    window.localStorage.setItem(SESSION_KEY, id);
  } catch {
    // Session just won't be remembered
  }
}

/** The account that stayed logged in on this browser, if any */
export function getSessionAccount(): StoredAccount | null {
  try {
    const id = window.localStorage.getItem(SESSION_KEY);
    if (!id) return null;
    return readAccounts()[id] ?? null;
  } catch {
    return null;
  }
}

export function logout(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}
