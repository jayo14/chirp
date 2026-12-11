// In-memory brute-force protection for the single-instance dashboard login.
// Tracks failures per client IP and per email; locks out with exponential back-off.
type Entry = { failures: number; lockedUntil: number; last: number };

const MAX_FREE_ATTEMPTS = 5;
const BASE_LOCK_MS = 30_000;
const MAX_LOCK_MS = 15 * 60_000;
const STALE_MS = 60 * 60_000;
const MAX_ENTRIES = 5000;

const globalStore = globalThis as unknown as { __chirpLoginGuard?: Map<string, Entry> };
const store = (globalStore.__chirpLoginGuard ??= new Map<string, Entry>());

function prune(now: number) {
  if (store.size < MAX_ENTRIES) return;
  for (const [key, entry] of store) {
    if (now - entry.last > STALE_MS) store.delete(key);
  }
  if (store.size >= MAX_ENTRIES) store.clear();
}

export function clientKeys(ip: string, email: string): string[] {
  return [`ip:${ip}`, `email:${email.trim().toLowerCase().slice(0, 254)}`];
}

/** Seconds the caller must wait, or 0 if allowed. */
export function lockoutSeconds(keys: string[], now = Date.now()): number {
  let wait = 0;
  for (const key of keys) {
    const entry = store.get(key);
    if (entry && entry.lockedUntil > now) wait = Math.max(wait, Math.ceil((entry.lockedUntil - now) / 1000));
  }
  return wait;
}

export function recordFailure(keys: string[], now = Date.now()) {
  prune(now);
  for (const key of keys) {
    const entry = store.get(key) ?? { failures: 0, lockedUntil: 0, last: now };
    entry.failures += 1;
    entry.last = now;
    if (entry.failures >= MAX_FREE_ATTEMPTS) {
      const exponent = entry.failures - MAX_FREE_ATTEMPTS;
      entry.lockedUntil = now + Math.min(BASE_LOCK_MS * 2 ** exponent, MAX_LOCK_MS);
    }
    store.set(key, entry);
  }
}

export function recordSuccess(keys: string[]) {
  for (const key of keys) store.delete(key);
}

export function resetLoginGuardForTests() {
  store.clear();
}
