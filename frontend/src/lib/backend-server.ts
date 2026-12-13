// Server-only helper: call the Chirp backend from route handlers. Authenticated calls carry the
// signed-in user's session token; the backend decides who they are. No shared API key is needed.
export async function serverBackend(path: string, init: RequestInit = {}, opts: { token?: string; timeoutMs?: number } = {}): Promise<Response> {
  const base = process.env.BACKEND_URL || 'http://localhost:8000';
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  return fetch(new URL(path, base), { ...init, headers, cache: 'no-store', signal: AbortSignal.timeout(opts.timeoutMs ?? 5000) });
}
