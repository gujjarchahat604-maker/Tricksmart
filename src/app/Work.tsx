import React, { useState } from 'react';
import { AGENT_INFO } from '../core/agents';
import { retryTask, runQueue } from '../core/orchestrator';
import type { Asset, CalendarItem } from '../core/types';
import type { Ctx } from './App';
import { fn } from './client';
import { download, renderVideo, scenes, thumbnailPNG } from './media';
import { Badge, Btn, Card, Empty, inputCls, Pre, STATUS_COLOR } from './ui';

const TABS = ['Tasks', 'Calendar', 'Assets', 'Reports', 'Memory'] as const;
export function Work({ ctx }: { ctx: Ctx }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Tasks');
  const { deps, data, run, busy } = ctx;
  const queued = data.tasks.filter(t => t.status === 'queued').length;
  return (
    <div className="space-y-3">
      <div className="flex gap-1 overflow-x-auto">{TABS.map(t => <Btn key={t} tone={t === tab ? 'blue' : 'plain'} onClick={() => setTab(t)}>{t}</Btn>)}</div>

      {tab === 'Tasks' && <>
        {queued > 0 && <Btn tone="green" disabled={busy} onClick={() => run(() => runQueue(deps, { wait: true }))}>{queued} pending task चलाएँ</Btn>}
        {!data.tasks.length && <Empty>अभी कोई task नहीं है।</Empty>}
        {[...data.tasks].reverse().map(t => (
          <Card key={t.id}>
            <div className="flex items-start justify-between gap-2"><b className="text-sm">{t.title}</b><Badge color={STATUS_COLOR[t.status]}>{t.status}</Badge></div>
            <p className="my-1 text-xs text-[#9aa0a6]">{AGENT_INFO[t.agent_key].name} · attempts {t.attempts}/{t.max_attempts}{t.demo ? ' · DEMO' : ''}</p>
            {t.error && <p className="text-xs text-[#f28b82]">{t.error}</p>}
            {t.result && <details><summary className="text-xs text-[#8ab4f8]">Result देखें</summary><Pre>{t.result}</Pre></details>}
            {(t.status === 'failed' || t.status === 'cancelled') && <Btn className="mt-2" disabled={busy} onClick={() => run(() => retryTask(deps, t))}>Retry</Btn>}
          </Card>
        ))}
      </>}

      {tab === 'Calendar' && <>
        <p className="text-xs text-[#9aa0a6]">Publish से पहले आपका approval और confirmation दोनों ज़रूरी हैं।</p>
        {!data.calendar.length && <Empty>Instagram/YouTube task पूरा होने पर draft यहाँ आएगा।</Empty>}
        {[...data.calendar].sort((a, b) => a.scheduled_date.localeCompare(b.scheduled_date)).map(c => <CalendarCard key={c.id} c={c} ctx={ctx} />)}
      </>}

      {tab === 'Assets' && <>
        {!data.assets.length && <Empty>अभी कोई asset नहीं है।</Empty>}
        {[...data.assets].reverse().map(a => <AssetCard key={a.id} a={a} ctx={ctx} />)}
      </>}

      {tab === 'Reports' && <>
        {!data.reports.length && <Empty>Meeting end करने पर report बनेगी।</Empty>}
        {[...data.reports].reverse().map(r => (
          <Card key={r.id}>
            <details><summary className="text-sm font-medium">{r.title}</summary><Pre>{r.body}</Pre></details>
            <Btn className="mt-2" onClick={() => download(URL.createObjectURL(new Blob([r.body], { type: 'text/plain;charset=utf-8' })), 'report.txt')}>Download</Btn>
          </Card>
        ))}
      </>}

      {tab === 'Memory' && <MemoryTab ctx={ctx} />}
    </div>
  );
}

function CalendarCard({ c, ctx }: { c: CalendarItem; ctx: Ctx }) {
  const { deps, run, busy, status, demoMode } = ctx;
  const [body, setBody] = useState(c.body);
  const [url, setUrl] = useState(c.media_url || '');
  const [date, setDate] = useState(c.scheduled_date);
  const editable = c.status === 'draft' || c.status === 'rejected';
  const set = (patch: object) => run(() => deps.store.update('content_calendar', { id: c.id, status: c.status }, patch));
  const publish = () => {
    if (!window.confirm('यह post आपके Instagram पर PUBLIC publish होगी। पक्का?')) return;
    run(async () => { await fn('integrations', { action: 'instagram_publish', id: c.id, confirm: true }); ctx.notify('Instagram पर publish हो गया'); });
  };
  return (
    <Card>
      <div className="flex justify-between gap-2"><b className="text-sm">{c.platform}: {c.title}</b><Badge color={STATUS_COLOR[c.status]}>{c.status}</Badge></div>
      {editable ? <div className="mt-2 space-y-2">
        <textarea aria-label="Content" className={inputCls} rows={5} value={body} onChange={e => setBody(e.target.value)} />
        <input aria-label="Date" type="date" className={inputCls} value={date} onChange={e => setDate(e.target.value)} />
        {c.platform === 'instagram' && <input className={inputCls} placeholder="Public image URL (https://…)" value={url} onChange={e => setUrl(e.target.value)} />}
      </div> : <><p className="my-1 text-xs text-[#9aa0a6]">{c.scheduled_date}</p><details><summary className="text-xs text-[#8ab4f8]">Content</summary><Pre>{c.body}</Pre></details></>}
      <div className="mt-2 flex flex-wrap gap-2">
        {editable && <><Btn disabled={busy} onClick={() => set({ body, media_url: url || null, scheduled_date: date || c.scheduled_date })}>Save</Btn>
          <Btn tone="green" disabled={busy} onClick={() => set({ status: 'approved', body, media_url: url || null, scheduled_date: date || c.scheduled_date })}>Approve</Btn></>}
        {c.status === 'draft' && <Btn disabled={busy} onClick={() => set({ status: 'rejected' })}>Reject</Btn>}
        {c.status === 'approved' && <><Btn disabled={busy} onClick={() => set({ status: 'draft' })}>Edit</Btn>
          <Btn onClick={() => navigator.clipboard?.writeText(c.body).then(() => ctx.notify('Copied'))}>Copy</Btn>
          {c.platform === 'instagram' && <Btn tone="red" disabled={busy || demoMode || !status?.instagram || !c.media_url} onClick={publish}>Publish</Btn>}</>}
      </div>
      {c.status === 'approved' && <p className="mt-1 text-xs text-[#9aa0a6]">{c.platform === 'youtube' ? 'YouTube upload इस app में नहीं है; Copy करके YouTube Studio में डालें।' : demoMode || !status?.instagram ? 'Publish के लिए Instagram API connect करें, नहीं तो Copy करें।' : ''}</p>}
      {c.status === 'publish_unknown' && <p className="mt-1 text-xs text-[#f28b82]">Instagram का जवाब साफ़ नहीं मिला। दोबारा post करने से पहले अपना profile देखें।</p>}
    </Card>
  );
}

function AssetCard({ a, ctx }: { a: Asset; ctx: Ctx }) {
  const [media, setMedia] = useState<{ url: string; kind: 'img' | 'video' | 'audio'; name: string } | null>(null);
  const [working, setWorking] = useState('');
  const headline = a.name.split(': ').slice(1).join(': ') || a.name;
  const make = async (label: string, f: () => Promise<NonNullable<typeof media>>) => {
    setWorking(label);
    try { setMedia(await f()); } catch (e) { ctx.notify((e as Error).message); }
    setWorking('');
  };
  const paid = async (msg: string, body: object) => {
    if (!window.confirm(msg)) throw new Error('Cancelled');
    return (await fn('integrations', { ...body, confirmPaid: true })).url as string;
  };
  return (
    <Card>
      <details><summary className="text-sm font-medium">{a.name} <Badge>{a.type}</Badge></summary><Pre>{a.content}</Pre></details>
      <div className="mt-2 flex flex-wrap gap-2">
        <Btn onClick={() => navigator.clipboard?.writeText(a.content).then(() => ctx.notify('Copied'))}>Copy</Btn>
        {a.type === 'prompt' && <>
          <Btn onClick={() => make('image', async () => ({ url: thumbnailPNG(headline), kind: 'img', name: 'thumbnail.png' }))}>Free template PNG</Btn>
          {ctx.status?.image && <Btn tone="blue" disabled={!!working} onClick={() => make('AI image', async () => ({ url: await paid('AI image paid API से बनेगी। अनुमति दें?', { action: 'image', prompt: a.content }), kind: 'img', name: 'ai-image.png' }))}>AI image (paid)</Btn>}
        </>}
        {a.type === 'script' && <>
          <Btn disabled={!!working} onClick={() => make('video', async () => { const v = await renderVideo(scenes(a.content)); return { url: v.url, kind: 'video', name: `storyboard.${v.ext}` }; })}>Free caption video (silent)</Btn>
          {ctx.status?.tts && <Btn tone="blue" disabled={!!working} onClick={() => make('voiceover', async () => ({ url: await paid('Voiceover में provider credits लगेंगे। अनुमति दें?', { action: 'tts', text: scenes(a.content).join(' ') }), kind: 'audio', name: 'voiceover.mp3' }))}>Voiceover (credits)</Btn>}
        </>}
      </div>
      {working && <p className="mt-2 text-xs text-[#fdd663]">{working} बन रहा है… इस screen पर रहें।</p>}
      {media && <div className="mt-2 space-y-2">
        {media.kind === 'img' ? <img src={media.url} alt="thumbnail" className="w-full rounded-xl" /> : media.kind === 'video' ? <video src={media.url} controls playsInline className="max-h-80 w-full rounded-xl" /> : <audio src={media.url} controls className="w-full" />}
        <Btn onClick={() => download(media.url, media.name)}>Download</Btn>
      </div>}
    </Card>
  );
}

function MemoryTab({ ctx }: { ctx: Ctx }) {
  const { deps, data, run } = ctx;
  const [v, setV] = useState('');
  return (
    <div className="space-y-2">
      <p className="text-xs text-[#9aa0a6]">यहाँ लिखी बातें हर agent को याद रहती हैं (niche, भाषा, audience)।</p>
      <div className="flex gap-2"><input aria-label="Memory note" className={inputCls} value={v} onChange={e => setV(e.target.value)} placeholder="जैसे: मेरा channel cooking का है" />
        <Btn tone="blue" disabled={!v.trim()} onClick={() => run(async () => { await deps.store.insert('memory', { content: v.trim().slice(0, 2000) }); setV(''); })}>Add</Btn></div>
      {data.memory.map(m => <Card key={m.id} className="flex items-center justify-between gap-2"><span className="text-sm break-words">{m.content}</span><Btn onClick={() => run(() => deps.store.remove('memory', { id: m.id }))}>✕</Btn></Card>)}
    </div>
  );
}
