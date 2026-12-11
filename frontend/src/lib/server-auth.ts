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

// Sessions revoked by logout. In-memory: valid for a single server instance.
const globalStore = globalThis as unknown as { __chirpRevoked?: Map<string, number> };
const revokedSessions = (globalStore.__chirpRevoked ??= new Map<string, number>());

function pruneRevoked(nowSeconds: number) {
  for (const [id, expiresAt] of revokedSessions) {
    if (expiresAt <= nowSeconds) revokedSessions.delete(id);
  }
}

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
  if (revokedSessions.has(id)) return null;
  return { id, expiresAt };
}

export function revokeSessionToken(token: string | undefined) {
  const session = verifySessionToken(token);
  if (!session) return;
  pruneRevoked(Math.floor(Date.now() / 1000));
  revokedSessions.set(session.id, session.expiresAt);
}

export function isAuthenticatedToken(token: string | undefined): boolean {
  return verifySessionToken(token) !== null;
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

export function isAuthenticatedRequest(request: NextRequest): boolean {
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
