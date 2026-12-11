import test from 'node:test';
import assert from 'node:assert/strict';

process.env.CHIRP_SESSION_SECRET = 'x'.repeat(40);
process.env.CHIRP_ADMIN_EMAIL = 'Admin@Example.edu';
process.env.CHIRP_ADMIN_PASSWORD = 'correct horse battery staple';

const auth = await import('../src/lib/server-auth.ts');
const guard = await import('../src/lib/login-guard.ts');

test('valid credentials match case-insensitively on email only', () => {
  assert.equal(auth.validDashboardCredentials('admin@example.edu', 'correct horse battery staple'), true);
  assert.equal(auth.validDashboardCredentials('admin@example.edu', 'Correct horse battery staple'), false);
  assert.equal(auth.validDashboardCredentials(undefined, 'x'), false);
});

test('session tokens verify, are unique, and can be revoked', () => {
  const a = auth.createSessionToken()!;
  const b = auth.createSessionToken()!;
  assert.notEqual(a, b);
  assert.equal(auth.isAuthenticatedToken(a), true);
  auth.revokeSessionToken(a);
  assert.equal(auth.isAuthenticatedToken(a), false);
  assert.equal(auth.isAuthenticatedToken(b), true);
});

test('tampered or malformed tokens are rejected', () => {
  const token = auth.createSessionToken()!;
  const [payload, sig] = token.split('.');
  assert.equal(auth.isAuthenticatedToken(`${payload}.${'0'.repeat(sig.length)}`), false);
  assert.equal(auth.isAuthenticatedToken(`${Number(payload.split(':')[0]) + 999}:${payload.split(':')[1]}.${sig}`), false);
  assert.equal(auth.isAuthenticatedToken('garbage'), false);
  assert.equal(auth.isAuthenticatedToken(undefined), false);
  assert.equal(auth.isAuthenticatedToken(`1:abc.${sig}`), false);
});

test('short session secret disables sessions', () => {
  const saved = process.env.CHIRP_SESSION_SECRET;
  process.env.CHIRP_SESSION_SECRET = 'short';
  assert.equal(auth.createSessionToken(), null);
  process.env.CHIRP_SESSION_SECRET = saved;
});

test('redirect targets stay inside the dashboard', () => {
  assert.equal(auth.safeRedirectPath('/dashboard/ai'), '/dashboard/ai');
  assert.equal(auth.safeRedirectPath('//evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('https://evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('/\\evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('/login'), '/dashboard');
});

test('login guard locks out after repeated failures with growing back-off', () => {
  guard.resetLoginGuardForTests();
  const keys = guard.clientKeys('1.2.3.4', 'a@b.c');
  const t0 = 1_000_000;
  for (let i = 0; i < 4; i++) guard.recordFailure(keys, t0);
  assert.equal(guard.lockoutSeconds(keys, t0), 0);
  guard.recordFailure(keys, t0);
  assert.equal(guard.lockoutSeconds(keys, t0), 30);
  guard.recordFailure(keys, t0 + 31_000);
  assert.equal(guard.lockoutSeconds(keys, t0 + 31_000), 60);
  guard.recordSuccess(keys);
  assert.equal(guard.lockoutSeconds(keys, t0 + 31_000), 0);
});

test('lockout is shared across emails from one IP', () => {
  guard.resetLoginGuardForTests();
  for (let i = 0; i < 5; i++) guard.recordFailure(guard.clientKeys('9.9.9.9', `user${i}@x.y`), 5);
  assert.ok(guard.lockoutSeconds(guard.clientKeys('9.9.9.9', 'new@x.y'), 5) > 0);
});
