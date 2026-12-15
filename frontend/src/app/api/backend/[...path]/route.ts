import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { isSameOrigin, SESSION_COOKIE, sessionStatus } from '@/lib/server-auth';

const MAX_BODY_BYTES = 12 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 60_000;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const session = await sessionStatus(request.cookies.get(SESSION_COOKIE)?.value);
  if (session.state === 'unavailable') {
    // Not a sign-out: the browser only goes to the sign-in page on a 401.
    return NextResponse.json({ detail: 'Backend unavailable' }, { status: 503 });
  }
  if (session.state !== 'valid') {
    return NextResponse.json({ detail: 'Authentication required' }, { status: 401 });
  }

  if (!['GET', 'HEAD'].includes(request.method) && !isSameOrigin(request)) {
    return NextResponse.json({ detail: 'Invalid request origin' }, { status: 403 });
  }

  const backendUrl = process.env.BACKEND_URL || 'http://localhost:8000';
  const { path } = await context.params;
  const joined = path.join('/');
  const allowed = joined === 'health' || joined.startsWith('api/v1/');
  if (!allowed || path.some((segment) => segment === '..' || segment === '.' || segment === '')) {
    return NextResponse.json({ detail: 'Not found' }, { status: 404 });
  }
  const backendPath = path[0] === 'health'
    ? '/health'
    : `/${path.map(encodeURIComponent).join('/')}`;
  const search = request.nextUrl.search || '';
  const target = new URL(`${backendPath}${search}`, backendUrl);
  const headers = new Headers({
    // The backend identifies the user from the session token; the audit actor cannot be set by the caller.
    'Authorization': `Bearer ${request.cookies.get(SESSION_COOKIE)?.value ?? ''}`,
    'Accept': request.headers.get('accept') || 'application/json',
  });
  if (path.join('/') === 'api/v1/admin/presence') {
    const session = request.cookies.get('chirp_admin_session')?.value;
    if (session) headers.set('X-Admin-Session', createHash('sha256').update(session).digest('hex'));
  }
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return NextResponse.json({ detail: 'Request body too large' }, { status: 413 });
  }
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: 'no-store',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get('content-type');
    if (upstreamType) responseHeaders.set('Content-Type', upstreamType);
    const disposition = upstream.headers.get('content-disposition');
    if (disposition) responseHeaders.set('Content-Disposition', disposition);
    responseHeaders.set('X-Content-Type-Options', 'nosniff');
    responseHeaders.set('Cache-Control', 'no-store');
    return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return NextResponse.json({ detail: 'Backend unavailable' }, { status: 502 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
