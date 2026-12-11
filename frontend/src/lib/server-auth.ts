import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

export const SESSION_COOKIE = 'chirp_admin_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function sessionSecret(): string | null {
  return process.env.CHIRP_SESSION_SECRET || null;
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

import { serverBackend } from '@/lib/backend-server';

// Revocation lives in the backend database so sign-out survives restarts and applies to every
// dashboard instance. Lookups are cached briefly; a lookup failure does not lock admins out of
// pages (the API proxy still needs the backend and fails on its own when it is down).
export interface RevocationStore {
  revoke(id: string, expiresAt: number): Promise<void>;
  isRevoked(id: string): Promise<boolean>;
}

const CACHE_MS = 5000;
const cache = new Map<string, { revoked: boolean; at: number }>();

export const backendRevocationStore: RevocationStore = {
  async revoke(id, expiresAt) {
    const res = await serverBackend('/api/v1/admin/auth-guard/revoke', { method: 'POST', body: JSON.stringify({ session_id: id, expires_at: expiresAt }) });
    if (!res.ok) throw new Error(`session revoke failed (${res.status})`);
    cache.set(id, { revoked: true, at: Date.now() });
  },
  async isRevoked(id) {
    const hit = cache.get(id);
    if (hit && (hit.revoked || Date.now() - hit.at < CACHE_MS)) return hit.revoked;
    try {
      const res = await serverBackend(`/api/v1/admin/auth-guard/revoked/${id}`);
      if (!res.ok) return false;
      const revoked = Boolean((await res.json()).revoked);
      if (cache.size > 2000) cache.clear();
      cache.set(id, { revoked, at: Date.now() });
      return revoked;
    } catch {
      return false;
    }
  },
};

let revocations: RevocationStore = backendRevocationStore;
export function setRevocationStore(next: RevocationStore) { revocations = next; }

export function createSessionToken(): string | null {
  const secret = sessionSecret();
  if (!secret || secret.length < 32) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `${expiresAt}:${randomBytes(12).toString('hex')}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the session id (nonce) if the token is valid and not revoked. */
function verifySessionToken(token: string | undefined): { id: string; expiresAt: number } | null {
  const secret = sessionSecret();
  if (!token || !secret || secret.length < 32) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined || !/^[0-9a-f]+$/.test(signature)) return null;
  const [expires, id, more] = payload.split(':');
  const expiresAt = Number(expires);
  if (!id || more !== undefined || !Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return null;
  const actualBytes = Buffer.from(signature, 'hex');
  const expectedBytes = Buffer.from(sign(payload, secret), 'hex');
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;
  return { id, expiresAt };
}

export async function revokeSessionToken(token: string | undefined): Promise<void> {
  const session = verifySessionToken(token);
  if (session) await revocations.revoke(session.id, session.expiresAt);
}

export async function isAuthenticatedToken(token: string | undefined): Promise<boolean> {
  const session = verifySessionToken(token);
  return session !== null && !(await revocations.isRevoked(session.id));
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

export async function isAuthenticatedRequest(request: NextRequest): Promise<boolean> {
  return isAuthenticatedToken(request.cookies.get(SESSION_COOKIE)?.value);
}

export function validDashboardCredentials(email: unknown, password: unknown): boolean {
  const configuredEmail = process.env.CHIRP_ADMIN_EMAIL;
  const configuredPassword = process.env.CHIRP_ADMIN_PASSWORD;
  if (!configuredEmail || !configuredPassword || typeof email !== 'string' || typeof password !== 'string') {
    return false;
  }
  const matches = (provided: string, expected: string) => {
    const providedBytes = Buffer.from(provided);
    const expectedBytes = Buffer.from(expected);
    return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
  };
  return matches(email.trim().toLowerCase(), configuredEmail.trim().toLowerCase()) && matches(password, configuredPassword);
}

export { SESSION_TTL_SECONDS };
