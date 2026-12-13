import test from 'node:test';
import assert from 'node:assert/strict';

process.env.CHIRP_SESSION_SECRET = 'x'.repeat(40);

const auth = await import('../src/lib/server-auth.ts');
const guard = await import('../src/lib/login-guard.ts');

const revoked = new Set<string>();
auth.setRevocationStore({
  async revoke(id) { revoked.add(id); },
  async isRevoked(id) { return revoked.has(id); },
});

auth.setCredentialVerifier({
  async verify(email, password) {
    return email === 'admin@example.edu' && password === 'correct horse battery staple'
      ? { id: '1', email, name: null, role: 'super_admin' } : null;
  },
});

test('credentials are checked by the verifier, not by environment variables', async () => {
  assert.ok(await auth.verifyDashboardCredentials('admin@example.edu', 'correct horse battery staple'));
  assert.equal(await auth.verifyDashboardCredentials('admin@example.edu', 'wrong'), null);
  assert.equal(process.env.CHIRP_ADMIN_PASSWORD, undefined);
});

test('session carries the signed-in email and rejects tampering', () => {
  const token = auth.createSessionToken('Admin@Example.edu')!;
  assert.equal(auth.sessionEmail(token), 'admin@example.edu');
  const [payload, sig] = token.split('.');
  const forged = `${payload.replace(/:[^:]+$/, ':' + Buffer.from('evil@example.edu').toString('base64url'))}.${sig}`;
  assert.equal(auth.sessionEmail(forged), null);
});

test('session tokens verify, are unique, and can be revoked', async () => {
  const a = auth.createSessionToken('admin@example.edu')!;
  const b = auth.createSessionToken('admin@example.edu')!;
  assert.notEqual(a, b);
  assert.equal(await auth.isAuthenticatedToken(a), true);
  await auth.revokeSessionToken(a);
  assert.equal(await auth.isAuthenticatedToken(a), false);
  assert.equal(await auth.isAuthenticatedToken(b), true);
});

test('tampered or malformed tokens are rejected', async () => {
  const token = auth.createSessionToken('admin@example.edu')!;
  const [payload, sig] = token.split('.');
  assert.equal(await auth.isAuthenticatedToken(`${payload}.${'0'.repeat(sig.length)}`), false);
  assert.equal(await auth.isAuthenticatedToken(`${Number(payload.split(':')[0]) + 999}:${payload.split(':')[1]}.${sig}`), false);
  assert.equal(await auth.isAuthenticatedToken('garbage'), false);
  assert.equal(await auth.isAuthenticatedToken(undefined), false);
  assert.equal(await auth.isAuthenticatedToken(`1:abc.${sig}`), false);
});

test('short session secret disables sessions', () => {
  const saved = process.env.CHIRP_SESSION_SECRET;
  process.env.CHIRP_SESSION_SECRET = 'short';
  assert.equal(auth.createSessionToken('admin@example.edu'), null);
  process.env.CHIRP_SESSION_SECRET = saved;
});

test('redirect targets stay inside the dashboard', () => {
  assert.equal(auth.safeRedirectPath('/dashboard/ai'), '/dashboard/ai');
  assert.equal(auth.safeRedirectPath('//evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('https://evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('/\\evil.com'), '/dashboard');
  assert.equal(auth.safeRedirectPath('/login'), '/dashboard');
});

test('login guard locks out after repeated failures with growing back-off', async () => {
  let now = 1_000_000;
  guard.setGuardStore(new guard.MemoryGuardStore(() => now));
  const keys = guard.clientKeys('1.2.3.4', 'a@b.c');
  for (let i = 0; i < 4; i++) await guard.recordFailure(keys);
  assert.equal(await guard.lockoutSeconds(keys), 0);
  await guard.recordFailure(keys);
  assert.equal(await guard.lockoutSeconds(keys), 30);
  now += 31_000;
  await guard.recordFailure(keys);
  assert.equal(await guard.lockoutSeconds(keys), 60);
  await guard.recordSuccess(keys);
  assert.equal(await guard.lockoutSeconds(keys), 0);
});

test('lockout is shared across emails from one IP', async () => {
  guard.setGuardStore(new guard.MemoryGuardStore());
  for (let i = 0; i < 5; i++) await guard.recordFailure(guard.clientKeys('9.9.9.9', `user${i}@x.y`));
  assert.ok((await guard.lockoutSeconds(guard.clientKeys('9.9.9.9', 'new@x.y'))) > 0);
});
