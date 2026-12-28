import type { Match, Query, Store, Table } from './types';
export interface SupabaseOpts { url: string; key: string; token?: () => Promise<string>; userId: string; fetchFn?: typeof fetch }

export function supabaseHeaders(key: string, token?: string): Record<string, string> {
  const h: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' };
  // New-style sb_ keys are not JWTs and must not be sent as a Bearer token.
  if (token) h.Authorization = `Bearer ${token}`;
  else if (!key.startsWith('sb_')) h.Authorization = `Bearer ${key}`;
  return h;
}
const filter = (p: URLSearchParams, m: Match) => {
  for (const [k, v] of Object.entries(m)) p.append(k, v === null ? 'is.null' : `eq.${v}`);
};
/** PostgREST client. Every query is also scoped to userId, which matters for the service-role scheduler. */
export function supabaseStore(o: SupabaseOpts): Store {
  const f = o.fetchFn ?? fetch.bind(globalThis);
  async function call(method: string, table: Table, params: URLSearchParams, body?: unknown) {
    const headers = supabaseHeaders(o.key, o.token ? await o.token() : undefined);
    if (method !== 'GET') headers.Prefer = 'return=representation';
    const res = await f(`${o.url}/rest/v1/${table}?${params}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    if (!res.ok) throw new Error(`Database ${res.status}: ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : [];
  }
  const scoped = (m: Match = {}) => { const p = new URLSearchParams(); filter(p, { ...m, user_id: o.userId }); return p; };
  return {
    async list<T>(t: Table, q: Query = {}) {
      const p = scoped(q.eq); p.set('select', '*');
      if (q.order) p.set('order', `${q.order}.${q.desc ? 'desc' : 'asc'}`);
      if (q.limit) p.set('limit', String(q.limit));
      return call('GET', t, p) as Promise<T[]>;
    },
    async insert<T>(t: Table, row: Record<string, unknown>) {
      return (await call('POST', t, new URLSearchParams(), { ...row, user_id: o.userId }))[0] as T;
    },
    async update<T>(t: Table, m: Match, patch: Record<string, unknown>) { return call('PATCH', t, scoped(m), patch) as Promise<T[]>; },
    async remove(t, m) { await call('DELETE', t, scoped(m)); },
  };
}
