import assert from 'node:assert/strict';
import test from 'node:test';
import { authErrorText, isOfflineAuthError, nickKey, nickToEmail, normalizeNick, pickNewerSave } from './logic';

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
