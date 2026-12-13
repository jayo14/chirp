import type { NextRequest } from 'next/server';
import { serverBackend } from '@/lib/backend-server';

export const SESSION_COOKIE = 'chirp_admin_session';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export interface DashboardUser { id: string; email: string; name: string | null; role: string }

/** Sessions live in the backend database. The cookie holds only a random token that identifies one. */
export interface SessionBackend {
  login(email: string, password: string, clientIp: string): Promise<{ ok: true; token: string; user: DashboardUser } | { ok: false; status: number; waitSeconds?: number }>;
  user(token: string): Promise<DashboardUser | null>;
  logout(token: string): Promise<void>;
}

export const backendSessions: SessionBackend = {
  async login(email, password, clientIp) {
    const res = await serverBackend('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password, client_ip: clientIp }) });
    if (res.ok) {
      const data = await res.json();
      return { ok: true, token: data.token, user: data.user };
    }
    return { ok: false, status: res.status, waitSeconds: Number(res.headers.get('retry-after')) || undefined };
  },
  async user(token) {
    const res = await serverBackend('/api/v1/auth/session', {}, { token });
    return res.ok ? (await res.json()).user : null;
  },
  async logout(token) {
    const res = await serverBackend('/api/v1/auth/logout', { method: 'POST' }, { token });
    if (!res.ok) throw new Error(`sign-out failed (${res.status})`);
  },
};

let sessions: SessionBackend = backendSessions;
export function setSessionBackend(next: SessionBackend) { sessions = next; cache.clear(); }

// Brief cache so one page view does not hit the database for every request. Sign-out clears it at once.
const CACHE_MS = 30_000;
const inflight = new Map<string, Promise<DashboardUser | null>>();
const cache = new Map<string, { user: DashboardUser | null; at: number }>();

export async function sessionUser(token: string | undefined): Promise<DashboardUser | null> {
  if (!token || !/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.user;
  // Concurrent checks for the same token (proxy, layout and data calls of one page view) share one request.
  let pending = inflight.get(token);
  if (!pending) {
    pending = sessions.user(token).finally(() => inflight.delete(token));
    inflight.set(token, pending);
  }
  let user: DashboardUser | null;
  try {
    user = await pending;
  } catch {
    return null; // cannot confirm the session: fail closed
  }
  if (cache.size > 2000) cache.clear();
  cache.set(token, { user, at: Date.now() });
  return user;
}

export const isAuthenticatedToken = async (token: string | undefined) => (await sessionUser(token)) !== null;
export const isAuthenticatedRequest = (request: NextRequest) => isAuthenticatedToken(request.cookies.get(SESSION_COOKIE)?.value);
export const loginWithCredentials = (email: string, password: string, ip: string) => sessions.login(email, password, ip);

export async function endSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await sessions.logout(token);
  cache.delete(token);
}

/** Same-origin check for state-changing requests (CSRF defence in depth on top of SameSite). */
export function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return request.headers.get('sec-fetch-site') !== 'cross-site' && ['GET', 'HEAD'].includes(request.method);
  try {
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  return (forwarded?.split(',')[0] || request.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64);
}

export function safeRedirectPath(value: string | null | undefined): string {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f]/.test(value)) return '/dashboard';
  return value.startsWith('/dashboard') || value === '/' ? value : '/dashboard';
}
