const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;

const failures = new Map<string, { count: number; first: number }>();

/** Returns seconds to wait if this client is currently locked out, else 0. */
export function lockoutSeconds(key: string, now = Date.now()): number {
  const entry = failures.get(key);
  if (!entry) return 0;
  if (now - entry.first > WINDOW_MS) {
    failures.delete(key);
    return 0;
  }
  return entry.count >= MAX_FAILURES ? Math.ceil((entry.first + WINDOW_MS - now) / 1000) : 0;
}

export function recordFailure(key: string, now = Date.now()): void {
  const entry = failures.get(key);
  if (!entry || now - entry.first > WINDOW_MS) failures.set(key, { count: 1, first: now });
  else entry.count += 1;
  if (failures.size > 5000) failures.delete(failures.keys().next().value as string);
}

export function recordSuccess(key: string): void {
  failures.delete(key);
}
