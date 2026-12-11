import { NextRequest, NextResponse } from 'next/server';
import { isSameOrigin, revokeSessionToken, SESSION_COOKIE } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
  try {
    await revokeSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  } catch {
    return NextResponse.json({ error: 'Could not end the session; try again.' }, { status: 503 });
  }
  const response = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 0,
  });
  return response;
}
