import type { Match, Query, Store, Table } from './types';
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void }
const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
const LIMITS: Partial<Record<Table, number>> = { messages: 400, automation_logs: 200, tasks: 200, reports: 60, generated_assets: 100, meetings: 100 };

/** Demo-mode store. Works with localStorage and falls back to memory if storage is blocked or full. */
export function localStore(kv?: KV, prefix = 'ts_demo_'): Store {
  const mem = new Map<string, any[]>();
  const read = (t: Table): any[] => {
    if (mem.has(t)) return mem.get(t)!;
    let rows: any[] = [];
    try { rows = JSON.parse(kv?.getItem(prefix + t) || '[]'); } catch { rows = []; }
    mem.set(t, rows); return rows;
  };
  const write = (t: Table, rows: any[]) => {
    const max = LIMITS[t];
    if (max && rows.length > max) rows = rows.slice(rows.length - max);
    mem.set(t, rows);
    try { kv?.setItem(prefix + t, JSON.stringify(rows)); } catch { /* keep in memory */ }
  };
  const matches = (r: any, m: Match = {}) => Object.entries(m).every(([k, v]) => (r[k] ?? null) === v);
  return {
    async list<T>(t: Table, q: Query = {}) {
      let rows = read(t).filter(r => matches(r, q.eq));
      if (q.order) {
        const k = q.order;
        rows = [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0));
        if (q.desc) rows.reverse();
      }
      return structuredClone(q.limit ? rows.slice(0, q.limit) : rows) as T[];
    },
    async insert<T>(t: Table, row: Record<string, unknown>) {
      const full = { id: uid(), created_at: new Date().toISOString(), ...row };
      write(t, [...read(t), full]);
      return structuredClone(full) as T;
    },
    async update<T>(t: Table, match: Match, patch: Record<string, unknown>) {
      const changed: any[] = [];
      write(t, read(t).map(r => { if (!matches(r, match)) return r; const n = { ...r, ...patch }; changed.push(n); return n; }));
      return structuredClone(changed) as T[];
    },
    async remove(t, match) { write(t, read(t).filter(r => !matches(r, match))); },
  };
}
