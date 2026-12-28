// Scheduled function (every 15 min, published deploys only, 30 s limit).
import { recoverStale, runQueue, type Deps } from '../../src/core/orchestrator';
import { closeFinishedScheduled, runDueSchedules } from '../../src/core/schedule';
import { supabaseHeaders, supabaseStore } from '../../src/core/supabaseStore';
import { aiConfigured, aiIsPaid, generateText, instagramStats, youtubeStats } from '../lib/providers';
import { allowed, env, json, num, useQuota } from '../lib/server';

export default async () => {
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ skipped: 'Supabase service key not set' });
  if (!aiConfigured()) return json({ skipped: 'AI not configured' });
  if (aiIsPaid() && env('ALLOW_PAID_AUTOMATION') !== 'true') return json({ skipped: 'Paid provider: ALLOW_PAID_AUTOMATION is not true' });
  const res = await fetch(`${url}/rest/v1/profiles?select=id,email`, { headers: supabaseHeaders(key) });
  if (!res.ok) return json({ error: 'Could not read profiles' }, 500);
  const users = (await res.json() as { id: string; email: string }[]).filter(u => allowed().includes((u.email || '').toLowerCase()));
  const started = Date.now();
  let ran = 0;
  for (const u of users) {
    if (Date.now() - started > 12000) break;
    const d: Deps = {
      store: supabaseStore({ url, key, userId: u.id }), demo: false,
      ai: async ({ system, prompt }) => { await useQuota(u.id, 'ai', num('AI_DAILY_LIMIT', 40)); return generateText(system, prompt, 14000); },
      context: async a => {
        try {
          const data = a === 'youtube' ? await youtubeStats(3000) : a === 'instagram' ? await instagramStats(3000) : null;
          return data ? JSON.stringify(data).slice(0, 3000) : null;
        } catch { return null; }
      },
    };
    try {
      await recoverStale(d);
      await runDueSchedules(d);
      // Start a task only while enough of the 30 s window remains; the rest waits for the next run.
      ran += await runQueue(d, { budgetMs: Math.max(0, 10000 - (Date.now() - started)), maxTasks: 4 });
      await closeFinishedScheduled(d);
    } catch (e) { console.error('automation', (e as Error).message); }
  }
  return json({ users: users.length, ran });
};
export const config = { schedule: '*/15 * * * *' };
