/**
 * Pure helpers for the online features (no Firebase imports here, so they are easy to test).
 */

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
