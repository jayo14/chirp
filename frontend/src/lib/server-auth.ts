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

export function createSessionToken(email: string): string | null {
  const secret = sessionSecret();
  if (!secret || secret.length < 32) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `${expiresAt}:${randomBytes(12).toString('hex')}:${Buffer.from(email.trim().toLowerCase()).toString('base64url')}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** Returns the session id (nonce) if the token is valid and not revoked. */
function verifySessionToken(token: string | undefined): { id: string; expiresAt: number; email: string } | null {
  const secret = sessionSecret();
  if (!token || !secret || secret.length < 32) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined || !/^[0-9a-f]+$/.test(signature)) return null;
  const [expires, id, emailPart, more] = payload.split(':');
  const expiresAt = Number(expires);
  if (!id || !emailPart || more !== undefined || !Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return null;
  const actualBytes = Buffer.from(signature, 'hex');
  const expectedBytes = Buffer.from(sign(payload, secret), 'hex');
  if (actualBytes.length !== expectedBytes.length || !timingSafeEqual(actualBytes, expectedBytes)) return null;
  return { id, expiresAt, email: Buffer.from(emailPart, 'base64url').toString('utf8') };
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

/** Email of the signed-in super-admin (for audit trails), or null when the session is missing or invalid. */
export function sessionEmail(token: string | undefined): string | null {
  return verifySessionToken(token)?.email ?? null;
}

export async function isAuthenticatedRequest(request: NextRequest): Promise<boolean> {
  return isAuthenticatedToken(request.cookies.get(SESSION_COOKIE)?.value);
}

export interface DashboardUser { id: string; email: string; name: string | null; role: string }
export interface CredentialVerifier { verify(email: string, password: string): Promise<DashboardUser | null> }

/** Credentials live in the database; the backend checks the password hash. */
export const backendCredentialVerifier: CredentialVerifier = {
  async verify(email, password) {
    const res = await serverBackend('/api/v1/admin/dashboard-users/verify', { method: 'POST', body: JSON.stringify({ email, password }) });
    if (!res.ok) throw new Error(`credential check failed (${res.status})`);
    const data = await res.json();
    return data.ok ? (data.user as DashboardUser) : null;
  },
};

let verifier: CredentialVerifier = backendCredentialVerifier;
export function setCredentialVerifier(next: CredentialVerifier) { verifier = next; }
export const verifyDashboardCredentials = (email: string, password: string) => verifier.verify(email, password);

export { SESSION_TTL_SECONDS };
