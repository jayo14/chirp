import test from 'node:test';
import assert from 'node:assert/strict';

const auth = await import('../src/lib/server-auth.ts');

const TOKEN_A = 'a'.repeat(43);
const TOKEN_B = 'b'.repeat(43);
const user = { id: '1', email: 'admin@example.edu', name: null, role: 'super_admin' };
const live = new Set([TOKEN_A, TOKEN_B]);
let lookups = 0;
let down = false;

auth.setSessionBackend({
  async login(email: string, password: string) {
    if (password === 'locked') return { ok: false as const, status: 429, waitSeconds: 30 };
    return password === 'correct horse battery staple' ? { ok: true as const, token: TOKEN_A, user: { ...user, email } } : { ok: false as const, status: 401 };
  },
  async user(token: string) {
    lookups++;
    if (down) throw new Error('backend down');
    return live.has(token) ? user : null;
  },
  async logout(token: string) { live.delete(token); },
});

test('login is delegated to the backend; no credentials are read from the environment', async () => {
  const ok = await auth.loginWithCredentials('admin@example.edu', 'correct horse battery staple', '1.2.3.4');
  assert.equal(ok.ok && ok.token, TOKEN_A);
  assert.deepEqual(await auth.loginWithCredentials('admin@example.edu', 'nope', '1.2.3.4'), { ok: false, status: 401 });
  assert.equal((await auth.loginWithCredentials('admin@example.edu', 'locked', '1.2.3.4') as any).waitSeconds, 30);
  assert.equal(process.env.CHIRP_SESSION_SECRET, undefined);
  assert.equal(process.env.CHIRP_ADMIN_PASSWORD, undefined);
});

test('valid sessions resolve to the user; unknown, malformed and missing tokens do not', async () => {
  assert.equal((await auth.sessionUser(TOKEN_A))?.email, 'admin@example.edu');
  assert.equal(await auth.sessionUser('c'.repeat(43)), null);
  assert.equal(await auth.sessionUser('garbage'), null);
  assert.equal(await auth.sessionUser("x'; drop table".padEnd(30, 'x')), null);
  assert.equal(await auth.sessionUser(undefined), null);
});

test('lookups are cached briefly and sign-out takes effect immediately', async () => {
  lookups = 0;
  await auth.isAuthenticatedToken(TOKEN_B);
  await auth.isAuthenticatedToken(TOKEN_B);
  assert.equal(lookups, 1);
  await auth.endSession(TOKEN_B);
  assert.equal(await auth.isAuthenticatedToken(TOKEN_B), false);
});

test('if the backend cannot confirm a session, access is denied', async () => {
  down = true;
  assert.equal(await auth.isAuthenticatedToken('d'.repeat(43)), false);
  down = false;
});

test('redirect targets stay inside the dashboard', () => {
  assert.equal(auth.safeRedirectPath('/dashboard/ai'), '/dashboard/ai');
  assert.equal(auth.safeRedirectPath('//evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('https://evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('/\\evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('/login'), '/dashboard');
});
