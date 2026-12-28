import React, { useEffect, useState } from 'react';
import { AGENT_INFO, ORDER } from '../core/agents';
import { istDate } from '../core/orchestrator';
import type { Agent, Schedule } from '../core/types';
import type { Ctx } from './App';
import { fn } from './client';
import { Badge, Btn, Card, Empty, inputCls, Pre, STATUS_COLOR } from './ui';
import { speak } from './voice';

export function Settings({ ctx }: { ctx: Ctx }) {
  const { data, status, demoMode, statusError } = ctx;
  const usedToday = data.usage.filter(u => u.day === istDate());
  const row = (name: string, ok: boolean | undefined, note: string) => (
    <div className="flex items-start justify-between gap-2 border-b border-white/5 py-2 text-sm">
      <div>{name}<p className="text-xs text-[#9aa0a6]">{note}</p></div>
      <Badge color={ok ? '#81c995' : '#9aa0a6'}>{ok ? 'connected' : 'not connected'}</Badge>
    </div>
  );
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Agents</h2>
      {ORDER.map(k => { const a = data.agents.find(x => x.key === k); return a ? <AgentCard key={k} a={a} ctx={ctx} /> : null; })}

      <h2 className="font-semibold">Automation (IST)</h2>
      <p className="text-xs text-[#9aa0a6]">{demoMode ? 'Demo mode में schedule सिर्फ़ तब चलता है जब app खुला हो।' : 'Server हर 15 मिनट में check करता है (Netlify published deploy + AI + service key ज़रूरी)। App खुला हो तो browser भी check करता है।'}</p>
      {data.schedules.map(s => <ScheduleCard key={s.id} s={s} ctx={ctx} />)}

      <h2 className="font-semibold">API connections</h2>
      <Card>
        {statusError && <p className="text-xs text-[#f28b82]">{statusError}</p>}
        {row('AI text', status?.ai, status?.ai ? `${status.aiProvider}${status.aiPaid ? ' (paid: हर बार approval)' : ' (free tier)'}` : 'AI_API_KEY')}
        {row('YouTube data', status?.youtube, 'YOUTUBE_API_KEY, YOUTUBE_CHANNEL_ID (public stats only)')}
        {row('Instagram', status?.instagram, 'IG_ACCESS_TOKEN, IG_USER_ID')}
        {row('AI image (paid)', status?.image, 'IMAGE_API_KEY, IMAGE_MODEL')}
        {row('Voiceover (credits)', status?.tts, 'ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID')}
        {row('Background scheduler', status?.scheduler, 'SUPABASE_SERVICE_ROLE_KEY')}
        <p className="mt-2 text-xs text-[#9aa0a6]">Keys सिर्फ़ Netlify → Environment variables में डालें, app के अंदर कभी नहीं।</p>
      </Card>
      {!demoMode && <Analytics ctx={ctx} />}

      <h2 className="font-semibold">Usage today</h2>
      <Card>{demoMode ? <p className="text-sm">Demo mode: कोई API call नहीं, कोई खर्च नहीं।</p> : ['ai', 'image', 'tts'].map(k => <p key={k} className="text-sm">{k}: {usedToday.find(u => u.kind === k)?.count ?? 0} / {status?.limits[k] ?? '—'}</p>)}</Card>

      <h2 className="font-semibold">Errors & logs</h2>
      <Card className="max-h-72 overflow-y-auto">
        {!data.logs.length && <Empty>कोई log नहीं।</Empty>}
        {[...data.logs].reverse().slice(0, 50).map(l => <p key={l.id} className="mb-1 text-xs break-words"><span style={{ color: STATUS_COLOR[l.level] }}>{l.event}</span> · {new Date(l.created_at).toLocaleString('en-IN')} · {l.detail}</p>)}
      </Card>
    </div>
  );
}

function AgentCard({ a, ctx }: { a: Agent; ctx: Ctx }) {
  const { deps, run } = ctx;
  const [ins, setIns] = useState(a.instructions);
  const [voice, setVoice] = useState(a.voice);
  const voices = typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices().filter(v => /^(hi|en)/i.test(v.lang)) : [];
  const set = (patch: object) => run(async () => { await deps.store.update('agents', { id: a.id }, patch); ctx.notify('Saved'); });
  return (
    <Card>
      <label className="flex items-center justify-between text-sm font-medium">{AGENT_INFO[a.key].emoji} {a.name}
        <input type="checkbox" aria-label={`Enable ${a.name}`} className="h-6 w-6" checked={a.enabled} onChange={e => set({ enabled: e.target.checked })} /></label>
      <details className="mt-2"><summary className="text-xs text-[#8ab4f8]">Instructions और voice</summary>
        <div className="mt-2 space-y-2">
          <textarea aria-label={`${a.name} instructions`} className={inputCls} rows={4} maxLength={4000} value={ins} onChange={e => setIns(e.target.value)} />
          <select aria-label="Voice" className={inputCls} value={voice.voiceURI} onChange={e => setVoice({ ...voice, voiceURI: e.target.value })}>
            <option value="">Phone की default Hindi voice</option>{voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
          </select>
          {(['rate', 'pitch'] as const).map(k => <label key={k} className="block text-xs">{k} {voice[k]}<input type="range" min="0.5" max="1.6" step="0.05" className="w-full" value={voice[k]} onChange={e => setVoice({ ...voice, [k]: Number(e.target.value) })} /></label>)}
          <div className="flex gap-2"><Btn tone="blue" onClick={() => set({ instructions: ins, voice })}>Save</Btn><Btn onClick={() => speak(`नमस्ते, मैं ${a.name} हूँ`, { ...a, voice }, () => {})}>Test voice</Btn></div>
        </div>
      </details>
    </Card>
  );
}

function ScheduleCard({ s, ctx }: { s: Schedule; ctx: Ctx }) {
  const { deps, run } = ctx;
  const [command, setCommand] = useState(s.command);
  const set = (patch: object) => run(() => deps.store.update('schedules', { id: s.id }, patch));
  return (
    <Card>
      <label className="flex items-center justify-between text-sm font-medium">{s.name}<input type="checkbox" aria-label={`Enable ${s.name}`} className="h-6 w-6" checked={s.enabled} onChange={e => set({ enabled: e.target.checked })} /></label>
      <div className="mt-2 flex gap-2"><input type="time" aria-label={`${s.name} time`} className={inputCls} defaultValue={s.time_ist} onBlur={e => e.target.value && e.target.value !== s.time_ist && set({ time_ist: e.target.value.slice(0, 5), last_run_date: null })} /></div>
      {s.type !== 'daily_report' && <div className="mt-2 flex gap-2"><input aria-label={`${s.name} command`} className={inputCls} value={command} onChange={e => setCommand(e.target.value)} /><Btn onClick={() => set({ command })}>Save</Btn></div>}
      <p className="mt-1 text-xs text-[#9aa0a6]">Last run: {s.last_run_date ?? 'कभी नहीं'}</p>
    </Card>
  );
}

function Analytics({ ctx }: { ctx: Ctx }) {
  const [out, setOut] = useState('');
  useEffect(() => setOut(''), []);
  const get = async (action: string) => {
    setOut('Loading…');
    try { setOut(JSON.stringify((await fn('integrations', { action })).data ?? 'Not connected', null, 2)); }
    catch (e) { setOut((e as Error).message); }
  };
  if (!ctx.status?.youtube && !ctx.status?.instagram) return null;
  return <Card><p className="mb-2 text-sm">Real account data (API से, अभी)</p><div className="flex gap-2">
    {ctx.status.youtube && <Btn onClick={() => get('youtube_stats')}>YouTube</Btn>}
    {ctx.status.instagram && <Btn onClick={() => get('instagram_stats')}>Instagram</Btn>}</div>
    {out && <div className="mt-2 max-h-64 overflow-auto"><Pre>{out}</Pre></div>}</Card>;
}
