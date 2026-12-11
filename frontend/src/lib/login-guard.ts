// Brute-force protection for the dashboard login. State lives in the backend database so
// lockouts survive restarts and are shared by every dashboard instance.
import { serverBackend } from '@/lib/backend-server';

export interface GuardStore {
  /** Seconds the caller must wait, or 0 if allowed. */
  check(keys: string[]): Promise<number>;
  failure(keys: string[]): Promise<void>;
  success(keys: string[]): Promise<void>;
}

export function clientKeys(ip: string, email: string): string[] {
  return [`ip:${ip}`, `email:${email.trim().toLowerCase().slice(0, 254)}`];
}

async function call<T>(path: string, keys: string[]): Promise<T> {
  const res = await serverBackend(`/api/v1/admin/auth-guard/${path}`, { method: 'POST', body: JSON.stringify({ keys }) });
  if (!res.ok) throw new Error(`auth guard ${path} failed (${res.status})`);
  return res.json();
}

export const backendGuardStore: GuardStore = {
  check: async (keys) => (await call<{ wait_seconds: number }>('check', keys)).wait_seconds,
  failure: async (keys) => { await call('failure', keys); },
  success: async (keys) => { await call('success', keys); },
};

/** In-process store for tests only. */
export class MemoryGuardStore implements GuardStore {
  private entries = new Map<string, { failures: number; lockedUntil: number }>();
  constructor(private now: () => number = Date.now) {}
  async check(keys: string[]) {
    let wait = 0;
    for (const k of keys) {
      const e = this.entries.get(k);
      if (e && e.lockedUntil > this.now()) wait = Math.max(wait, Math.ceil((e.lockedUntil - this.now()) / 1000));
    }
    return wait;
  }
  async failure(keys: string[]) {
    for (const k of keys) {
      const e = this.entries.get(k) ?? { failures: 0, lockedUntil: 0 };
      e.failures += 1;
      if (e.failures >= 5) e.lockedUntil = this.now() + Math.min(30_000 * 2 ** (e.failures - 5), 900_000);
      this.entries.set(k, e);
    }
  }
  async success(keys: string[]) { for (const k of keys) this.entries.delete(k); }
}

let store: GuardStore = backendGuardStore;
export function setGuardStore(next: GuardStore) { store = next; }
export const lockoutSeconds = (keys: string[]) => store.check(keys);
export const recordFailure = (keys: string[]) => store.failure(keys);
export const recordSuccess = (keys: string[]) => store.success(keys);
