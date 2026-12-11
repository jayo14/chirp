import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import {
  createSessionToken, verifySessionToken, validDashboardCredentials, isAuthenticatedRequest, SESSION_COOKIE,
} from '../src/lib/server-auth';

beforeEach(() => {
  process.env.CHIRP_SESSION_SECRET = 'a'.repeat(40);
  process.env.CHIRP_ADMIN_EMAIL = 'Admin@School.edu';
  process.env.CHIRP_ADMIN_PASSWORD = 'correct-horse-battery';
});

test('valid credentials are accepted, case-insensitively for email only', () => {
  assert.equal(validDashboardCredentials('admin@school.edu', 'correct-horse-battery'), true);
  assert.equal(validDashboardCredentials('admin@school.edu', 'Correct-horse-battery'), false);
  assert.equal(validDashboardCredentials('other@school.edu', 'correct-horse-battery'), false);
  assert.equal(validDashboardCredentials(undefined, undefined), false);
});

test('short or missing configured password disables login', () => {
  process.env.CHIRP_ADMIN_PASSWORD = 'short';
  assert.equal(validDashboardCredentials('admin@school.edu', 'short'), false);
});

test('session token round-trips and rejects tampering', () => {
  const token = createSessionToken()!;
  assert.equal(verifySessionToken(token), true);
  const [exp, sig] = token.split('.');
  assert.equal(verifySessionToken(`${Number(exp) + 100}.${sig}`), false);
  assert.equal(verifySessionToken(`${exp}.${sig}x`), false);
  assert.equal(verifySessionToken('garbage'), false);
  assert.equal(verifySessionToken(undefined), false);
});

test('expired token is rejected', () => {
  const realNow = Date.now;
  const token = createSessionToken()!;
  Date.now = () => realNow() + 9 * 3600 * 1000;
  try { assert.equal(verifySessionToken(token), false); } finally { Date.now = realNow; }
});

test('a weak session secret refuses to issue tokens', () => {
  process.env.CHIRP_SESSION_SECRET = 'too-short';
  assert.equal(createSessionToken(), null);
});

test('isAuthenticatedRequest reads the session cookie', () => {
  const token = createSessionToken()!;
  const req = (value?: string) => ({ cookies: { get: (n: string) => (n === SESSION_COOKIE && value ? { value } : undefined) } });
  assert.equal(isAuthenticatedRequest(req(token)), true);
  assert.equal(isAuthenticatedRequest(req()), false);
});
