import { NextRequest, NextResponse } from 'next/server';
import { serverBackend } from '@/lib/backend-server';
import { clientIp, isSameOrigin } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 4096;
const reply = (body: object, status: number, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim().length > 0 && v.length <= max ? v.trim() : null);

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return reply({ error: 'Invalid request origin' }, 403);
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return reply({ error: 'Invalid request' }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Invalid request' }, 400);
  }
  const payload = {
    rep_name: text(body.repName, 120),
    whatsapp_number: text(body.whatsappNumber, 30),
    email: typeof body.email === 'string' && body.email.trim() ? body.email.trim().slice(0, 254) : null,
    school: text(body.school, 160),
    class_name: text(body.className, 160),
    class_size: Number.isInteger(body.classSize) ? body.classSize : null,
    website: typeof body.website === 'string' ? body.website.slice(0, 200) : '',
    client_ip: clientIp(request),
  };
  if (!payload.rep_name || !payload.whatsapp_number || !payload.school || !payload.class_name) {
    return reply({ error: 'Please fill in your name, WhatsApp number, school and class.' }, 422);
  }
  try {
    const res = await serverBackend('/api/v1/public/signups', { method: 'POST', body: JSON.stringify(payload) }, { timeoutMs: 10000 });
    const data = await res.json().catch(() => ({}));
    if (res.status === 201) return reply(data, 201);
    if (res.status === 422 || res.status === 429) {
      const detail = typeof data?.detail === 'string' ? data.detail : 'Please check your details and try again.';
      return reply({ error: detail }, res.status);
    }
  } catch {
    // fall through to the generic message
  }
  return reply({ error: 'We could not start your sign-up right now. Please try again shortly.' }, 503);
}
