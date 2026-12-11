import { test } from 'node:test';
import assert from 'node:assert';
import { lockoutSeconds, recordFailure, recordSuccess } from '../src/lib/login-throttle';

test('locks out after five failures and recovers after the window', () => {
  const t0 = 1_000_000;
  for (let i = 0; i < 4; i++) recordFailure('ip1', t0);
  assert.equal(lockoutSeconds('ip1', t0), 0);
  recordFailure('ip1', t0);
  assert.ok(lockoutSeconds('ip1', t0 + 1000) > 0);
  assert.equal(lockoutSeconds('ip1', t0 + 16 * 60 * 1000), 0);
});

test('success clears the counter and clients are independent', () => {
  for (let i = 0; i < 5; i++) recordFailure('ip2', 5);
  assert.ok(lockoutSeconds('ip2', 5) > 0);
  recordSuccess('ip2');
  assert.equal(lockoutSeconds('ip2', 5), 0);
  assert.equal(lockoutSeconds('ip3', 5), 0);
});
