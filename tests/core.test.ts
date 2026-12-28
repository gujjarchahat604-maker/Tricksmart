import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../src/core/agents';
import { demoAI } from '../src/core/demoAI';
import { localStore } from '../src/core/localStore';
import { assign, endMeeting, recoverStale, retryTask, route, runQueue, runTask, startMeeting, type Deps } from '../src/core/orchestrator';
import { closeFinishedScheduled, runDueSchedules } from '../src/core/schedule';
import { supabaseStore } from '../src/core/supabaseStore';
import type { Agent, CalendarItem, Meeting, Message, Report, Schedule, Task } from '../src/core/types';

const make = async (over: Partial<Deps> = {}) => {
  const d: Deps = { store: localStore(), ai: demoAI, demo: true, sleep: async () => {}, ...over };
  await seed(d.store);
  return d;
};

test('seed is idempotent', async () => {
  const d = await make(); await seed(d.store);
  assert.equal((await d.store.list('agents')).length, 4);
  assert.equal((await d.store.list('schedules')).length, 3);
});

test('routing: English, Hindi, team, fallback', () => {
  assert.deepEqual(route('make a thumbnail'), ['thumbnail']);
  assert.deepEqual(route('रील का कैप्शन'), ['instagram']);
  assert.equal(route('पूरी टीम काम करो').length, 4);
  assert.equal(route('hello').length, 4);
});

test('full meeting: tasks, handoffs, calendar drafts, report', async () => {
  const d = await make();
  const m = await startMeeting(d, 'x');
  await assign(d, m.id, 'team plan: yoga');
  assert.equal(await runQueue(d), 4);
  const tasks = await d.store.list<Task>('tasks');
  assert.ok(tasks.every(t => t.status === 'done' && t.demo && t.result!.startsWith('[DEMO')));
  assert.equal((await d.store.list<Message>('messages', { eq: { kind: 'handoff' } })).length, 6);
  const cal = await d.store.list<CalendarItem>('content_calendar');
  assert.equal(cal.length, 2);
  assert.ok(cal.every(c => c.status === 'draft'));
  await endMeeting(d, m.id);
  assert.match((await d.store.list<Report>('reports'))[0].body, /Total: 4 \| Done: 4/);
  assert.equal((await d.store.list<Meeting>('meetings'))[0].status, 'ended');
});

test('disabled agent gets no task', async () => {
  const d = await make();
  await d.store.update('agents', { key: 'editor' }, { enabled: false });
  const m = await startMeeting(d, 'x');
  assert.equal((await assign(d, m.id, 'team')).length, 3);
});

test('retry then success; 3 failures; no-retry; manual retry', async () => {
  let calls = 0;
  const d = await make({ ai: async () => { if (++calls < 3) throw new Error('boom'); return 'ok'; } });
  const m = await startMeeting(d, 'x');
  await assign(d, m.id, 'thumbnail');
  await runQueue(d, { wait: true });
  let t = (await d.store.list<Task>('tasks'))[0];
  assert.equal(t.status, 'done'); assert.equal(t.attempts, 3);

  const bad = await make({ ai: async () => { throw new Error('down'); } });
  const m2 = await startMeeting(bad, 'x');
  await assign(bad, m2.id, 'thumbnail');
  await runQueue(bad, { wait: true });
  t = (await bad.store.list<Task>('tasks'))[0];
  assert.equal(t.status, 'failed'); assert.equal(t.attempts, 3); assert.equal(t.result, null);
  bad.ai = demoAI;
  await retryTask(bad, t);
  assert.equal((await bad.store.list<Task>('tasks'))[0].status, 'done');

  const nr = await make({ ai: async () => { throw new Error('[no-retry] limit'); } });
  const m3 = await startMeeting(nr, 'x');
  await assign(nr, m3.id, 'thumbnail');
  await runQueue(nr, { wait: true });
  assert.equal((await nr.store.list<Task>('tasks'))[0].attempts, 1);
});

test('a task can only be claimed once; stale running tasks recover', async () => {
  const d = await make();
  const m = await startMeeting(d, 'x');
  const [t] = await assign(d, m.id, 'thumbnail');
  const r = await Promise.all([runTask(d, t), runTask(d, t)]);
  assert.deepEqual(r.sort(), ['done', 'skipped']);
  await d.store.update('tasks', { id: t.id }, { status: 'running', updated_at: new Date(0).toISOString() });
  await recoverStale(d);
  assert.equal((await d.store.list<Task>('tasks'))[0].status, 'queued');
});

test('schedules run once per IST day, then the meeting closes itself', async () => {
  let at = new Date('2026-01-01T02:00:00Z'); // 07:30 IST
  const d = await make({ now: () => at });
  await d.store.update('schedules', { type: 'daily_meeting' }, { enabled: true });
  assert.equal(await runDueSchedules(d), 0);
  at = new Date('2026-01-01T04:00:00Z'); // 09:30 IST
  assert.equal(await runDueSchedules(d), 1);
  assert.equal(await runDueSchedules(d), 0);
  assert.equal((await d.store.list<Schedule>('schedules', { eq: { type: 'daily_meeting' } }))[0].last_run_date, '2026-01-01');
  await runQueue(d); await closeFinishedScheduled(d);
  assert.equal((await d.store.list<Meeting>('meetings'))[0].status, 'ended');
  assert.equal((await d.store.list<Agent>('agents')).length, 4);
});

test('Supabase store scopes every request to the user and sends safe headers', async () => {
  const seen: { url: string; method: string; headers: any; body: any }[] = [];
  const s = supabaseStore({ url: 'https://x.supabase.co', key: 'sb_secret_abc', userId: 'u1', fetchFn: (async (url: any, init: any) => {
    seen.push({ url: String(url), method: init.method, headers: init.headers, body: init.body && JSON.parse(init.body) });
    return new Response('[{"id":"1"}]', { status: 200 });
  }) as typeof fetch });
  await s.list('tasks', { eq: { status: 'queued' }, order: 'created_at', limit: 5 });
  await s.update('schedules', { id: '1', last_run_date: null }, { last_run_date: '2026-01-01' });
  await s.insert('memory', { content: 'a', user_id: 'someone-else' });
  await s.remove('memory', { id: '1' });
  assert.match(seen[0].url, /status=eq\.queued&user_id=eq\.u1&select=\*&order=created_at\.asc&limit=5/);
  assert.match(seen[1].url, /last_run_date=is\.null/);
  assert.equal(seen[2].body.user_id, 'u1');
  assert.match(seen[3].url, /user_id=eq\.u1/);
  assert.equal(seen[0].headers.Authorization, undefined);
});
