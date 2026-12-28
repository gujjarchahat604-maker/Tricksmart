import { supabaseHeaders } from '../../src/core/supabaseStore';

export const env = (k: string) => (process.env[k] || '').trim();
export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export const allowed = () => env('ALLOWED_EMAILS').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
export const num = (k: string, d: number) => (env(k) === '' || Number.isNaN(Number(env(k))) ? d : Number(env(k)));

/** Verify the Supabase session and the owner allow-list. Fails closed. */
export async function requireUser(req: Request): Promise<{ id: string; email: string; token: string }> {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Login required');
  if (!env('SUPABASE_URL') || !env('SUPABASE_ANON_KEY')) throw new HttpError(503, 'Supabase is not configured on the server');
  const res = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: supabaseHeaders(env('SUPABASE_ANON_KEY'), token) });
  if (!res.ok) throw new HttpError(401, 'Session expired, login again');
  const u = await res.json() as { id: string; email?: string; email_confirmed_at?: string };
  if (!u.email || !u.email_confirmed_at || !allowed().includes(u.email.toLowerCase()))
    throw new HttpError(403, 'This email is not allowed. Add it to ALLOWED_EMAILS in Netlify.');
  return { id: u.id, email: u.email, token };
}

export async function useQuota(userId: string, kind: string, limit: number) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new HttpError(503, 'SUPABASE_SERVICE_ROLE_KEY is missing');
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/bump_usage`, {
    method: 'POST', headers: supabaseHeaders(key), body: JSON.stringify({ p_user: userId, p_kind: kind, p_limit: limit }),
  });
  if (!res.ok) throw new HttpError(503, 'Usage counter failed. Was schema.sql run?');
  if ((await res.json()) !== true) throw new HttpError(429, `[no-retry] Daily ${kind} limit (${limit}) reached`);
}

export async function api(url: string, init: RequestInit = {}, ms = 20000): Promise<any> {
  let res: Response;
  try { res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw new HttpError(502, `Provider unreachable or timed out (${(e as Error).name})`); }
  const text = await res.text();
  let body: any; try { body = JSON.parse(text); } catch { body = {}; }
  if (!res.ok) throw new HttpError(res.status === 429 ? 429 : 502, `Provider ${res.status}: ${String(body?.error?.message || body?.detail?.message || text).slice(0, 200)}`);
  return body;
}

export const handle = (fn: (req: Request) => Promise<Response>) => async (req: Request) => {
  try { return await fn(req); }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Server error' }, 500);
  }
};
