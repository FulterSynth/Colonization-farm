import assert from 'node:assert/strict';
import test from 'node:test';
import { XP_PER_LEVEL } from '../game/catalog';
import {
  authErrorText,
  isOfflineAuthError,
  leaderEntryFromSave,
  nickKey,
  nickToEmail,
  normalizeNick,
  pickNewerSave,
  rankLeaders,
  totalXp,
} from './logic';

test('nickname becomes a stable ASCII e-mail, the same for any letter case and spacing', () => {
  const a = nickToEmail('Олена');
  assert.equal(a, nickToEmail('  олена '));
  assert.match(a, /^n_[0-9a-f]+@players\.kovel-game\.app$/);
  assert.notEqual(a, nickToEmail('Олена2'));
  assert.equal(normalizeNick(' Тарас '), 'тарас');
  // The database rules rebuild the e-mail from the nickname key
  assert.equal(`n_${nickKey('Олена')}@players.kovel-game.app`, a);
  assert.match(nickKey('Bob_1'), /^[0-9a-f]+$/);
});

test('the newer save wins; the cloud wins a tie', () => {
  const local = { raw: 'L', savedAt: 200 };
  const cloud = { raw: 'C', savedAt: 100 };
  assert.equal(pickNewerSave(local, cloud).from, 'local');
  assert.equal(pickNewerSave({ ...local, savedAt: 50 }, cloud).from, 'cloud');
  assert.equal(pickNewerSave({ ...local, savedAt: 100 }, cloud).from, 'cloud');
  assert.equal(pickNewerSave(null, cloud).pick?.raw, 'C');
  assert.equal(pickNewerSave(local, null).pick?.raw, 'L');
  assert.equal(pickNewerSave(null, null).pick, null);
});

test('network and setup errors fall back to offline play; wrong passwords do not', () => {
  assert.equal(isOfflineAuthError('auth/network-request-failed'), true);
  assert.equal(isOfflineAuthError('auth/operation-not-allowed'), true);
  assert.equal(isOfflineAuthError('firebase-unavailable'), true);
  assert.equal(isOfflineAuthError('auth/invalid-credential'), false);
  assert.equal(isOfflineAuthError('auth/too-many-requests'), false);
  assert.equal(isOfflineAuthError(undefined), false);
  assert.equal(authErrorText('auth/email-already-in-use'), 'Такий нік уже зайнятий.');
  assert.equal(authErrorText('auth/invalid-credential'), 'Невірний нік або пароль.');
});

test('leaderboard score is all experience ever earned, so a higher level always ranks higher', () => {
  assert.equal(totalXp(1, 0), 0);
  assert.equal(totalXp(1, 25), 25);
  assert.equal(totalXp(2, 0), XP_PER_LEVEL(1));
  assert.equal(totalXp(3, 10), XP_PER_LEVEL(1) + XP_PER_LEVEL(2) + 10);
  // The best a level-4 player can have is still below a fresh level-5 player
  assert.ok(totalXp(4, XP_PER_LEVEL(4) - 1) < totalXp(5, 0));

  const entry = leaderEntryFromSave(JSON.stringify({ playerName: ' Олена ', level: 3, xp: 10, lastSavedAt: 99 }));
  assert.deepEqual(entry, { nick: 'Олена', level: 3, score: totalXp(3, 10), updatedAt: 99 });
  assert.equal(leaderEntryFromSave('not json'), null);
  assert.equal(leaderEntryFromSave(JSON.stringify({ level: 2 })), null);
});

test('leaderboard rows: best first, ties go to whoever got there first, junk skipped', () => {
  const rows = rankLeaders({
    a: { nick: 'A', level: 2, score: 100, updatedAt: 50 },
    b: { nick: 'B', level: 5, score: 900, updatedAt: 70 },
    c: { nick: 'C', level: 2, score: 100, updatedAt: 10 },
    bad: { nick: 5, score: 'x' },
    nul: null,
  });
  assert.deepEqual(
    rows.map((r) => r.uid),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(rankLeaders(null), []);
});
