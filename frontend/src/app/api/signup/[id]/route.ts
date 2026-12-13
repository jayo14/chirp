import { NextRequest, NextResponse } from 'next/server';
import { serverBackend } from '@/lib/backend-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = request.nextUrl.searchParams.get('token') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id) || token.length < 10 || token.length > 100) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  try {
    const res = await serverBackend(`/api/v1/public/signups/${id}?token=${encodeURIComponent(token)}`);
    if (res.ok) return NextResponse.json(await res.json(), { headers: { 'Cache-Control': 'no-store' } });
    if (res.status === 404) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  } catch {
    // fall through
  }
  return NextResponse.json({ error: 'Status is unavailable right now' }, { status: 503 });
}
