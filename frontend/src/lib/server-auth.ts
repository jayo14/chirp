import { createHmac, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'chirp_admin_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8;

const MIN_SECRET_LENGTH = 32;

function sessionSecret(): string | null {
  const secret = process.env.CHIRP_SESSION_SECRET;
  return secret && secret.length >= MIN_SECRET_LENGTH ? secret : null;
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Constant-time check of the configured dashboard email and password. */
export function validDashboardCredentials(email: unknown, password: unknown): boolean {
  const expectedEmail = process.env.CHIRP_ADMIN_EMAIL;
  const expectedPassword = process.env.CHIRP_ADMIN_PASSWORD;
  if (!expectedEmail || !expectedPassword || expectedPassword.length < 12) return false;
  if (typeof email !== 'string' || typeof password !== 'string') return false;
  // Evaluate both so timing does not reveal which field was wrong.
  const emailOk = safeEqual(email.trim().toLowerCase(), expectedEmail.trim().toLowerCase());
  const passwordOk = safeEqual(password, expectedPassword);
  return emailOk && passwordOk;
}

/** Returns a signed `<expiry>.<signature>` token, or null if the secret is not configured. */
export function createSessionToken(): string | null {
  const secret = sessionSecret();
  if (!secret) return null;
  const expiresAt = String(Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS);
  return `${expiresAt}.${sign(expiresAt, secret)}`;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  const secret = sessionSecret();
  if (!secret || !token) return false;
  const [expiresAt, signature, ...rest] = token.split('.');
  if (!expiresAt || !signature || rest.length > 0 || !/^\d+$/.test(expiresAt)) return false;
  if (!safeEqual(signature, sign(expiresAt, secret))) return false;
  return Number(expiresAt) > Math.floor(Date.now() / 1000);
}

export function isAuthenticatedRequest(request: { cookies: { get(name: string): { value: string } | undefined } }): boolean {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
}
