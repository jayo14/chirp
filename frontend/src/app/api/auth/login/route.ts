import { NextRequest, NextResponse } from 'next/server';
import { clientIp, isSameOrigin, loginWithCredentials, SESSION_COOKIE, SESSION_TTL_SECONDS } from '@/lib/server-auth';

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

  let result;
  try {
    result = await loginWithCredentials(body.email, body.password, clientIp(request));
  } catch {
    // Fail closed: if the backend cannot check attempts, nobody signs in.
    return reply({ error: 'Sign-in is temporarily unavailable. Try again shortly.' }, 503);
  }
  if (!result.ok) {
    if (result.status === 429) {
      const wait = result.waitSeconds ?? 30;
      return reply({ error: `Too many attempts. Try again in ${wait} seconds.` }, 429, { 'Retry-After': String(wait) });
    }
    if (result.status === 401) return reply({ error: 'Invalid email or password' }, 401);
    return reply({ error: 'Sign-in is temporarily unavailable. Try again shortly.' }, 503);
  }

  const response = reply({ success: true }, 200);
  response.cookies.set(SESSION_COOKIE, result.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}
