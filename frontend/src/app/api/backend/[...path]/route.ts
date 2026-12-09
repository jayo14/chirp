import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { isAuthenticatedRequest } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function proxy(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  if (!isAuthenticatedRequest(request)) {
    return NextResponse.json({ detail: 'Authentication required' }, { status: 401 });
  }

  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) {
    return NextResponse.json({ detail: 'Backend proxy is not configured' }, { status: 503 });
  }

  const backendUrl = process.env.BACKEND_URL || 'http://localhost:8000';
  const { path } = await context.params;
  const backendPath = path[0] === 'health'
    ? '/health'
    : `/${path.map(encodeURIComponent).join('/')}`;
  const search = request.nextUrl.search || '';
  const target = new URL(`${backendPath}${search}`, backendUrl);
  const headers = new Headers({
    'X-Admin-API-Key': adminKey,
    'X-Admin-Actor': process.env.CHIRP_ADMIN_EMAIL || 'dashboard-admin',
    'Accept': request.headers.get('accept') || 'application/json',
  });
  if (path.join('/') === 'api/v1/admin/presence') {
    const session = request.cookies.get('chirp_admin_session')?.value;
    if (session) headers.set('X-Admin-Session', createHash('sha256').update(session).digest('hex'));
  }
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);

  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer(),
      cache: 'no-store',
    });
    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get('content-type');
    if (upstreamType) responseHeaders.set('Content-Type', upstreamType);
    responseHeaders.set('Cache-Control', 'no-store');
    return new NextResponse(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return NextResponse.json({ detail: 'Backend unavailable' }, { status: 502 });
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
