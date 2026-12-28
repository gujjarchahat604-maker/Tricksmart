import { assign, endMeeting, istDate, istTime, log, makeReport, startMeeting, type Deps } from './orchestrator';
import type { Meeting, Schedule, Task } from './types';

/** Start every schedule that is due today (IST). Each is claimed first, so it runs once per day. */
export async function runDueSchedules(d: Deps) {
  const at = d.now?.() ?? new Date();
  const today = istDate(at);
  let started = 0;
  for (const s of await d.store.list<Schedule>('schedules', { eq: { enabled: true } })) {
    if (s.last_run_date === today || istTime(at) < s.time_ist) continue;
    const claim = await d.store.update('schedules', { id: s.id, last_run_date: s.last_run_date }, { last_run_date: today });
    if (!claim.length) continue;
    try {
      if (s.type === 'daily_report') await makeReport(d, null);
      else {
        const m = await startMeeting(d, s.name, 'scheduled');
        await assign(d, m.id, s.command || s.name, s.type === 'research' ? ['instagram', 'youtube'] : undefined);
      }
      await log(d, 'info', 'schedule_ran', s.name);
      started++;
    } catch (e) {
      await d.store.update('schedules', { id: s.id }, { last_run_date: s.last_run_date });
      await log(d, 'error', 'schedule_failed', `${s.name}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return started;
}

/** Scheduled meetings close themselves (with a report) once no task is waiting or running. */
export async function closeFinishedScheduled(d: Deps) {
  for (const m of await d.store.list<Meeting>('meetings', { eq: { status: 'live', source: 'scheduled' } })) {
    const tasks = await d.store.list<Task>('tasks', { eq: { meeting_id: m.id } });
    if (tasks.every(t => t.status !== 'queued' && t.status !== 'running')) await endMeeting(d, m.id);
  }
}
