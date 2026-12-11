import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { isAuthenticatedRequest } from '@/lib/server-auth';

// Pages for capabilities the backend does not implement yet (see NOT_SUPPORTED.md).
const UNRELEASED = ['/dashboard/chirpagent', '/dashboard/chirppartner', '/dashboard/billing', '/dashboard/billing-payments'];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAuthenticated = isAuthenticatedRequest(request);

  // Protect dashboard routes
  if (pathname.startsWith('/dashboard') && !isAuthenticated) {
    return NextResponse.redirect(new URL(`/login?from=${encodeURIComponent(pathname)}`, request.url));
  }

  if (isAuthenticated && UNRELEASED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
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
