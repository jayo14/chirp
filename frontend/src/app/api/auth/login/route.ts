import { NextRequest, NextResponse } from 'next/server';
import {
  clientIp, createSessionToken, isSameOrigin, SESSION_COOKIE, SESSION_TTL_SECONDS, verifyDashboardCredentials,
} from '@/lib/server-auth';
import { clientKeys, lockoutSeconds, recordFailure, recordSuccess } from '@/lib/login-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
const MAX_BODY_BYTES = 2048;

function reply(body: object, status: number, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...extra } });
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return reply({ error: 'Invalid request origin' }, 403);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return reply({ error: 'Invalid request' }, 413);
  let body: { email?: unknown; password?: unknown };
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Invalid request' }, 400);
  }
  if (typeof body?.email !== 'string' || typeof body?.password !== 'string' || body.email.length > 254 || body.password.length > 512) {
    return reply({ error: 'Invalid request' }, 400);
  }

  const keys = clientKeys(clientIp(request), body.email);
  let wait: number;
  try {
    wait = await lockoutSeconds(keys);
  } catch {
    // Fail closed: without the guard we cannot rate-limit guesses.
    return reply({ error: 'Sign-in is temporarily unavailable. Try again shortly.' }, 503);
  }
  if (wait > 0) {
    return reply({ error: `Too many attempts. Try again in ${wait} seconds.` }, 429, { 'Retry-After': String(wait) });
  }

  let user;
  try {
    user = await verifyDashboardCredentials(body.email, body.password);
  } catch {
    return reply({ error: 'Sign-in is temporarily unavailable. Try again shortly.' }, 503);
  }
  if (!user) {
    await recordFailure(keys).catch(() => undefined);
    return reply({ error: 'Invalid email or password' }, 401);
  }

  const token = createSessionToken(user.email);
  if (!token) return reply({ error: 'Dashboard authentication is not configured securely' }, 503);

  await recordSuccess(keys).catch(() => undefined);
  const response = reply({ success: true }, 200);
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
