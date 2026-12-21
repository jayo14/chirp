import type { NextRequest } from 'next/server';
import { serverBackend } from '@/lib/backend-server';

export const SESSION_COOKIE = 'chirp_admin_session';
// The cookie only carries an opaque token; the backend decides when a session ends (8 hours idle, 30 days at most).
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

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
    if (res.ok) return (await res.json()).user;
    // Only a 401 means the session is gone. A 5xx (backend restarting, database busy) says nothing about it.
    if (res.status === 401) return null;
    throw new Error(`session check failed (${res.status})`);
  },
  async logout(token) {
    const res = await serverBackend('/api/v1/auth/logout', { method: 'POST' }, { token });
    if (!res.ok) throw new Error(`sign-out failed (${res.status})`);
  },
};

let sessions: SessionBackend = backendSessions;
export function setSessionBackend(next: SessionBackend) { sessions = next; cache.clear(); lastKnownUser.clear(); }

// Short cache so one page view does not hit the database for every request. Sign-out clears it at once.
const CACHE_MS = 30_000;
const inflight = new Map<string, Promise<DashboardUser | null>>();
const cache = new Map<string, { user: DashboardUser | null; at: number }>();

// Last known good user per token: survives a backend blip so the user is not signed out
// just because the VPS was slow for a few seconds. Cleared on sign-out.
const lastKnownUser = new Map<string, DashboardUser>();

export type SessionStatus = { state: 'valid'; user: DashboardUser } | { state: 'invalid' } | { state: 'unavailable' };

/** A session last confirmed this recently is still trusted when the backend cannot be reached to confirm it again. */
const STALE_IF_ERROR_MS = 60 * 60 * 1000;

/**
 * Whether a session cookie is good. "unavailable" is kept apart from "invalid": a backend that is restarting or slow
 * must not sign everyone out, so callers show a retry message instead of sending people to the sign-in page.
 */
export async function sessionStatus(token: string | undefined): Promise<SessionStatus> {
  if (!token || !/^[A-Za-z0-9_-]{20,200}$/.test(token)) return { state: 'invalid' };
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.user ? { state: 'valid', user: hit.user } : { state: 'invalid' };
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
    if (hit?.user && Date.now() - hit.at < STALE_IF_ERROR_MS) return { state: 'valid', user: hit.user };
    return { state: 'unavailable' };
  }
  if (cache.size > 2000) cache.clear();
  cache.set(token, { user, at: Date.now() });
  if (user) lastKnownUser.set(token, user);
  return user ? { state: 'valid', user } : { state: 'invalid' };
}

export async function sessionUser(token: string | undefined): Promise<DashboardUser | null> {
  const status = await sessionStatus(token);
  if (status.state === 'valid') return status.user;
  // Backend temporarily unavailable: fall back to the last known good user so a slow VPS
  // does not sign the admin out mid-task. A genuinely expired session still returns null
  // because lastKnownUser is only populated on successful checks.
  if (status.state === 'unavailable' && token) return lastKnownUser.get(token) ?? null;
  return null;
}

export const isAuthenticatedToken = async (token: string | undefined) => (await sessionUser(token)) !== null;
export const isAuthenticatedRequest = (request: NextRequest) => isAuthenticatedToken(request.cookies.get(SESSION_COOKIE)?.value);
export const loginWithCredentials = (email: string, password: string, ip: string) => sessions.login(email, password, ip);

export async function endSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await sessions.logout(token);
  cache.delete(token);
  lastKnownUser.delete(token); // or a signed-out token would still be trusted while the backend is unreachable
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
