import assert from 'node:assert/strict';
import test from 'node:test';

// Minimal in-memory localStorage so the browser-only auth module runs under Node
const store = new Map<string, string>();
(globalThis as unknown as { window: unknown }).window = {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  },
};

const auth = await import('./auth');

test('register stores a salted hash, never the password, and logs in', async () => {
  const res = await auth.registerAccount('Олена', 'секрет123');
  assert.equal(res.ok, true);
  const raw = store.get('kolonia_accounts_v1') ?? '';
  assert.ok(!raw.includes('секрет123'), 'password is not stored in plain text');
  assert.equal(auth.getSessionAccount()?.nick, 'Олена');

  const other = await auth.registerAccount('Тарас', 'секрет123');
  assert.equal(other.ok, true);
  const accounts = JSON.parse(store.get('kolonia_accounts_v1')!);
  assert.notEqual(accounts['олена'].hash, accounts['тарас'].hash, 'same password, different salt');
});

test('duplicate nick (any case) is refused; bad nick or short password rejected', async () => {
  assert.equal((await auth.registerAccount('олена', 'інший пароль')).ok, false);
  assert.equal((await auth.registerAccount('ab', 'password1')).ok, false);
  assert.equal((await auth.registerAccount('Нормальний', '123')).ok, false);
  assert.equal((await auth.registerAccount('<script>', 'password1')).ok, false);
});

test('login checks the password; logout forgets the session', async () => {
  auth.logout();
  assert.equal(auth.getSessionAccount(), null);
  const wrong = await auth.loginAccount('Олена', 'не той');
  assert.equal(wrong.ok, false);
  const missing = await auth.loginAccount('Нікого', 'секрет123');
  assert.equal(missing.ok, false);
  assert.equal(!wrong.ok && !missing.ok && wrong.error === missing.error, true, 'same error for both');
  const ok = await auth.loginAccount('ОЛЕНА', 'секрет123');
  assert.equal(ok.ok, true);
  assert.equal(auth.getSessionAccount()?.id, 'олена');
});
