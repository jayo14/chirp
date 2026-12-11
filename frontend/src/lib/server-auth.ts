import { createHmac, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

export const SESSION_COOKIE = 'chirp_admin_session';
const SESSION_TTL_SECONDS = 8 * 60 * 60;

function sessionSecret(): string | null {
  return process.env.CHIRP_SESSION_SECRET || null;
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('hex');
}

export function createSessionToken(): string | null {
  const secret = sessionSecret();
  if (!secret || secret.length < 32) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = String(expiresAt);
  return `${payload}.${sign(payload, secret)}`;
}

export function isAuthenticatedRequest(request: NextRequest): boolean {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const secret = sessionSecret();
  if (!token || !secret || secret.length < 32) return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return false;
  const expiresAt = Number(payload);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return false;
  const expected = sign(payload, secret);
  const actualBytes = Buffer.from(signature, 'hex');
  const expectedBytes = Buffer.from(expected, 'hex');
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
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
