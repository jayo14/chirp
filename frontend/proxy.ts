import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, sessionStatus } from '@/lib/server-auth';

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const status = await sessionStatus(request.cookies.get(SESSION_COOKIE)?.value);
  const isAuthenticated = status.state === 'valid';

  // The backend could not confirm the session (restarting, busy). That is not a sign-out: keep the cookie and ask to retry.
  if (status.state === 'unavailable' && pathname.startsWith('/dashboard')) {
    return new NextResponse('Chirp cannot reach its server right now. Wait a moment and refresh this page; you are still signed in.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5', 'Cache-Control': 'no-store' },
    });
  }

  // Protect dashboard routes
  if (pathname.startsWith('/dashboard') && !isAuthenticated) {
    return NextResponse.redirect(new URL(`/login?from=${pathname}`, request.url));
  }

  // Redirect authenticated users away from login
  if (pathname === '/login' && isAuthenticated) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/login'],
};
