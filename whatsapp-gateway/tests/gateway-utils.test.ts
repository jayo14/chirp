import { test } from 'node:test';
import assert from 'node:assert';
import { QuoteCache } from '../src/quote-cache.js';
import { SendQueue } from '../src/send-queue.js';
import { RetryQueue } from '../src/retry-queue.js';
import { isSafeMediaUrl } from '../src/url-guard.js';

test('isSafeMediaUrl blocks internal and non-http targets', () => {
  assert.equal(isSafeMediaUrl('https://cdn.example.com/a.pdf'), true);
  for (const bad of ['http://localhost/x', 'http://127.0.0.1/x', 'http://169.254.169.254/latest', 'http://10.0.0.5/x',
    'http://192.168.1.2/x', 'http://[::1]/x', 'file:///etc/passwd', 'ftp://a.com/x', 'not a url']) {
    assert.equal(isSafeMediaUrl(bad), false, bad);
  }
});

test('QuoteCache evicts the oldest entry', () => {
  const cache = new QuoteCache(2);
  for (const id of ['a', 'b', 'c']) cache.remember({ key: { id } } as any);
  assert.equal(cache.get('a'), undefined);
  assert.ok(cache.get('b') && cache.get('c'));
});

test('SendQueue runs tasks in order with a minimum gap', async () => {
  let clock = 0;
  const waits: number[] = [];
  const q = new SendQueue(1000, 0, async (ms) => { waits.push(ms); clock += ms; }, () => clock);
  const order: number[] = [];
  await Promise.all([1, 2, 3].map((n) => q.run(async () => { order.push(n); })));
  assert.deepEqual(order, [1, 2, 3]);
  assert.equal(waits.length >= 2, true);
});

test('RetryQueue redelivers failures then gives up', async () => {
  let clock = 0;
  let calls = 0;
  const dropped: string[] = [];
  const q = new RetryQueue<string>(async () => { calls++; return calls >= 2; },
    { capacity: 2, maxAttempts: 3, baseDelayMs: 10, maxDelayMs: 100 }, () => clock, (_p, r) => dropped.push(r));
  q.enqueue('m1');
  clock += 10; await q.flush();
  assert.equal(q.size, 1);
  clock += 1000; await q.flush();
  assert.equal(q.size, 0);
  assert.equal(calls, 2);

  const failing = new RetryQueue<string>(async () => false,
    { capacity: 1, maxAttempts: 2, baseDelayMs: 1, maxDelayMs: 1 }, () => clock, (_p, r) => dropped.push(r));
  failing.enqueue('x');
  for (let i = 0; i < 4; i++) { clock += 10; await failing.flush(); }
  assert.deepEqual(dropped, ['max_attempts']);
});
