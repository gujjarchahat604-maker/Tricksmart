import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { seed } from '../core/agents';
import { demoAI } from '../core/demoAI';
import { localStore } from '../core/localStore';
import { recoverStale, runQueue, type Deps } from '../core/orchestrator';
import { closeFinishedScheduled, runDueSchedules } from '../core/schedule';
import { supabaseStore } from '../core/supabaseStore';
import type { Agent, Asset, CalendarItem, LogEntry, Meeting as M, Memory, Message, Report, Schedule, Store, Task } from '../core/types';
import { fn, getSession, liveAI, liveContext, signIn, signOut, signUp, SUPABASE_ANON_KEY, SUPABASE_URL, supabaseReady, token, type Status } from './client';
import { Meeting } from './Meeting';
import { Settings } from './Settings';
import { Btn, Card, inputCls } from './ui';
import { Work } from './Work';

interface Data { agents: Agent[]; meetings: M[]; tasks: Task[]; messages: Message[]; reports: Report[]; memory: Memory[]; calendar: CalendarItem[]; assets: Asset[]; logs: LogEntry[]; schedules: Schedule[]; usage: { day: string; kind: string; count: number }[] }
const EMPTY: Data = { agents: [], meetings: [], tasks: [], messages: [], reports: [], memory: [], calendar: [], assets: [], logs: [], schedules: [], usage: [] };
export interface Ctx { deps: Deps; data: Data; status: Status | null; statusError: string; demoMode: boolean; busy: boolean; refresh: () => Promise<void>; run: (f: () => Promise<unknown>) => Promise<void>; notify: (s: string) => void }

async function load(store: Store): Promise<Data> {
  const recent = async <T,>(t: Parameters<Store['list']>[0], limit: number) => (await store.list<T>(t, { order: 'created_at', desc: true, limit })).reverse();
  const [agents, meetings, tasks, messages, reports, memory, calendar, assets, logs, schedules, usage] = await Promise.all([
    store.list<Agent>('agents'), recent<M>('meetings', 50), recent<Task>('tasks', 100), recent<Message>('messages', 300), recent<Report>('reports', 30),
    recent<Memory>('memory', 100), recent<CalendarItem>('content_calendar', 100), recent<Asset>('generated_assets', 50), recent<LogEntry>('automation_logs', 50),
    store.list<Schedule>('schedules', { order: 'time_ist' }), store.list<Data['usage'][number]>('usage_counters'),
  ]);
  return { agents, meetings, tasks, messages, reports, memory, calendar, assets, logs, schedules, usage };
}

export function App() {
  const [mode, setMode] = useState<'choose' | 'demo' | 'live'>(() => (getSession() && supabaseReady ? 'live' : 'choose'));
  if (mode === 'choose') return <Login onDemo={() => setMode('demo')} onLive={() => setMode('live')} />;
  return <Studio key={mode} demoMode={mode === 'demo'} exit={async () => { if (mode === 'live') await signOut(); setMode('choose'); }} />;
}

function Login({ onDemo, onLive }: { onDemo: () => void; onLive: () => void }) {
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (create: boolean) => {
    setBusy(true); setMsg('');
    try {
      if (create) { if (await signUp(email, pw)) onLive(); else setMsg('Email में confirmation link खोलें, फिर Login करें।'); }
      else { await signIn(email, pw); onLive(); }
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return (
    <main className="mx-auto max-w-sm space-y-4 p-5 pt-14">
      <h1 className="text-center text-2xl font-bold">TrickSmart <span className="text-[#8ab4f8]">AI Studio</span></h1>
      <Btn tone="green" className="w-full" onClick={onDemo}>Demo mode चलाएँ (free, बिना login)</Btn>
      {supabaseReady ? <Card className="space-y-2">
        <input className={inputCls} type="email" autoComplete="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
        <input className={inputCls} type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={e => setPw(e.target.value)} />
        <div className="flex gap-2"><Btn tone="blue" disabled={busy || !email || !pw} onClick={() => go(false)}>Login</Btn><Btn disabled={busy || !email || pw.length < 6} onClick={() => go(true)}>Account बनाएँ</Btn></div>
        {msg && <p className="text-sm text-[#fdd663]">{msg}</p>}
      </Card> : <p className="text-center text-sm text-[#9aa0a6]">Login के लिए Supabase connect करें (README_HINDI.md देखें)।</p>}
    </main>
  );
}

function Studio({ demoMode, exit }: { demoMode: boolean; exit: () => void }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [status, setStatus] = useState<Status | null>(null);
  const [statusError, setStatusError] = useState('');
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<'meet' | 'work' | 'settings'>('meet');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const lock = useRef(false);
  const ticking = useRef(false);

  const store = useMemo<Store>(() => {
    if (demoMode) { let kv: Storage | undefined; try { kv = window.localStorage; } catch { kv = undefined; } return localStore(kv); }
    return supabaseStore({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY, token, userId: getSession()!.user.id });
  }, [demoMode]);
  const refresh = useCallback(async () => setData(await load(store)), [store]);
  const notify = useCallback((s: string) => { setToast(s); setTimeout(() => setToast(t => (t === s ? '' : t)), 6000); }, []);

  const useDemoAI = demoMode || status?.ai === false;
  const pendingRefresh = useRef(0);
  const deps = useMemo<Deps>(() => ({
    store, demo: useDemoAI,
    ai: useDemoAI ? demoAI : status ? liveAI(status.aiPaid) : async () => { throw new Error('[no-retry] Server function से connection नहीं हुआ'); },
    context: useDemoAI || !status ? undefined : liveContext(status),
    onUpdate: () => { clearTimeout(pendingRefresh.current); pendingRefresh.current = window.setTimeout(() => { refresh().catch(() => {}); }, 60); },
  }), [store, useDemoAI, status, refresh]);

  const run = useCallback(async (f: () => Promise<unknown>) => {
    if (lock.current) { notify('पिछला काम चल रहा है…'); return; }
    lock.current = true; setBusy(true);
    try { await f(); } catch (e) { notify((e as Error).message); }
    try { await refresh(); } catch (e) { notify((e as Error).message); }
    lock.current = false; setBusy(false);
  }, [refresh, notify]);

  useEffect(() => {
    (async () => {
      try {
        if (!demoMode) await fn('status').then(setStatus).catch(e => setStatusError(e.message));
        await seed(store); await refresh(); setReady(true);
      } catch (e) { setStatusError((e as Error).message); notify((e as Error).message); }
    })();
  }, [demoMode, store]);

  // While the app is open: run due schedules. Paid providers are never called automatically from here.
  useEffect(() => {
    if (!ready || (!demoMode && (!status || (status.ai && status.aiPaid)))) return;
    const tick = async () => {
      // Separate from the user's lock so a background check never swallows a tap; task claims are atomic.
      if (lock.current || ticking.current) return;
      ticking.current = true;
      try {
        await recoverStale(deps);
        const n = await runDueSchedules(deps);
        if (n) { await refresh(); await runQueue(deps, { wait: true }); }
        await closeFinishedScheduled(deps);
        if (n) await refresh();
      } catch (e) { notify((e as Error).message); }
      ticking.current = false;
    };
    tick();
    const id = setInterval(tick, 60000);
    return () => clearInterval(id);
  }, [ready, deps]);

  const ctx: Ctx = { deps, data, status, statusError, demoMode, busy, refresh, run, notify };
  return (
    <div className="mx-auto max-w-lg px-3 pb-24">
      <header className="flex items-center justify-between py-3">
        <b>TrickSmart AI Studio</b>
        <Btn onClick={exit}>{demoMode ? 'Exit demo' : 'Logout'}</Btn>
      </header>
      {ready && useDemoAI && <div data-testid="demo-banner" className="mb-3 rounded-xl border border-[#fdd663] bg-[#fdd663]/10 px-3 py-2 text-xs text-[#fdd663]">{demoMode ? 'DEMO MODE — जवाब तैयार templates हैं, AI नहीं। कुछ publish या charge नहीं होता।' : 'AI connect नहीं है — agents DEMO templates दे रहे हैं।'}</div>}
      {!ready ? <p className="py-10 text-center text-sm">{statusError || 'Loading…'}</p> : tab === 'meet' ? <Meeting ctx={ctx} /> : tab === 'work' ? <Work ctx={ctx} /> : <Settings ctx={ctx} />}
      {toast && <div role="status" className="fixed inset-x-3 bottom-20 z-10 mx-auto max-w-lg rounded-xl bg-[#e8eaed] px-4 py-3 text-sm text-black">{toast}</div>}
      <nav className="fixed inset-x-0 bottom-0 flex justify-center gap-2 border-t border-white/10 bg-[#131314] p-3">
        {([['meet', '📹 Meet'], ['work', '🗂 Work'], ['settings', '⚙️ Admin']] as const).map(([k, l]) => <Btn key={k} tone={tab === k ? 'blue' : 'plain'} onClick={() => setTab(k)}>{l}</Btn>)}
      </nav>
    </div>
  );
}
