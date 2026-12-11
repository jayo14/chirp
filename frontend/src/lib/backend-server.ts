// Server-only helper: call the Chirp backend with the admin key from route handlers.
export async function serverBackend(path: string, init: RequestInit = {}, timeoutMs = 5000): Promise<Response> {
  const adminKey = process.env.ADMIN_API_KEY;
  if (!adminKey) throw new Error('ADMIN_API_KEY is not configured');
  const base = process.env.BACKEND_URL || 'http://localhost:8000';
  return fetch(new URL(path, base), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>), 'X-Admin-API-Key': adminKey, 'X-Admin-Actor': 'dashboard-auth' },
    cache: 'no-store',
    signal: AbortSignal.timeout(timeoutMs),
  });
}
