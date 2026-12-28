import type { AI, AgentKey } from '../core/types';
export const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
export const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || '';
export const supabaseReady = !!SUPABASE_URL && !!SUPABASE_ANON_KEY;

export interface Session { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email: string } }
const KEY = 'ts_session';
let session: Session | null = null;
try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* storage blocked */ }
function save(s: Session | null) {
  session = s;
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* ignore */ }
}
export const getSession = () => session;

async function auth(path: string, body: object, token?: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.msg || data.error_description || data.message || `Auth error ${res.status}`);
  return data;
}
const toSession = (d: any): Session => ({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + d.expires_in * 1000, user: { id: d.user.id, email: d.user.email } });
export async function signIn(email: string, password: string) { save(toSession(await auth('token?grant_type=password', { email, password }))); }
export async function signUp(email: string, password: string) {
  const d = await auth('signup', { email, password });
  if (d.access_token) save(toSession(d));
  return !!d.access_token;
}
export async function signOut() { if (session) await auth('logout', {}, session.access_token).catch(() => {}); save(null); }
let refreshing: Promise<void> | null = null;
export async function token() {
  if (!session) throw new Error('Not logged in');
  if (session.expires_at - Date.now() < 60000) {
    refreshing ??= auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
      .then(d => save(toSession(d))).finally(() => { refreshing = null; });
    await refreshing;
  }
  return session!.access_token;
}

export async function fn(name: 'status' | 'ai' | 'integrations', body?: object) {
  const res = await fetch(`/.netlify/functions/${name}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ error: `Server function not available (${res.status})` }));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export interface Status { ai: boolean; aiProvider: string; aiPaid: boolean; youtube: boolean; instagram: boolean; image: boolean; tts: boolean; scheduler: boolean; limits: Record<string, number> }

export const liveAI = (paid: boolean): AI => async ({ system, prompt }) => {
  if (paid && !window.confirm('यह AI provider paid हो सकता है। इस request के लिए खर्च की अनुमति दें?')) throw new Error('[no-retry] You did not approve the paid request');
  return (await fn('ai', { system: system.slice(0, 6000), prompt: prompt.slice(0, 13000), confirmPaid: paid })).text;
};
export const liveContext = (s: Status) => async (a: AgentKey) => {
  const action = a === 'youtube' && s.youtube ? 'youtube_stats' : a === 'instagram' && s.instagram ? 'instagram_stats' : null;
  if (!action) return null;
  try { const r = await fn('integrations', { action }); return r.data ? JSON.stringify(r.data).slice(0, 3000) : null; } catch { return null; }
};
