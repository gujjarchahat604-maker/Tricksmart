import React, { useEffect, useRef, useState } from 'react';
import { AGENT_INFO, ORDER } from '../core/agents';
import { assign, endMeeting, runQueue, startMeeting } from '../core/orchestrator';
import type { Agent, Meeting as M, Message, Task } from '../core/types';
import type { Ctx } from './App';
import { listen, speak, stopVoice } from './voice';
import { Btn, inputCls, Pre } from './ui';

export function Meeting({ ctx }: { ctx: Ctx }) {
  const { deps, data, busy, run, notify } = ctx;
  const meeting = data.meetings.find(m => m.status === 'live' && m.source === 'manual');
  const [viewId, setViewId] = useState<string | null>(null);
  useEffect(() => { if (meeting) setViewId(meeting.id); }, [meeting?.id]);
  const [text, setText] = useState('');
  const [speaker, setSpeaker] = useState<string | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  const [stopMic, setStopMic] = useState<null | (() => void)>(null);
  const spoken = useRef<Set<string> | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const msgs = data.messages.filter(m => m.meeting_id === viewId);
  const tasks = data.tasks.filter(t => t.meeting_id === viewId);
  const done = tasks.filter(t => t.status === 'done').length;

  useEffect(() => {
    if (!spoken.current) { spoken.current = new Set(data.messages.map(m => m.id)); return; }
    for (const m of msgs) {
      if (spoken.current.has(m.id)) continue;
      spoken.current.add(m.id);
      if (m.kind === 'result' && voiceOn) speak(m.content, data.agents.find(a => a.key === m.from_agent), on => setSpeaker(on ? m.from_agent : null));
    }
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [msgs.length]);

  const working = tasks.find(t => t.status === 'running')?.agent_key;
  const active = speaker ?? working ?? null;

  const start = () => run(async () => { const m = await startMeeting(deps, 'Team meeting'); setViewId(m.id); });
  const end = () => run(async () => { stopVoice(); setSpeaker(null); await endMeeting(deps, meeting!.id); notify('Report "Work" tab में है'); });
  const send = () => {
    const command = text.trim();
    if (!command || busy) return;
    setText('');
    run(async () => {
      const m = meeting ?? await startMeeting(deps, command.slice(0, 50));
      setViewId(m.id);
      await assign(deps, m.id, command);
      await ctx.refresh();
      await runQueue(deps, { meetingId: m.id, wait: true });
    });
  };
  const mic = () => {
    if (stopMic) { stopMic(); return; }
    stopVoice(); setSpeaker(null);
    const stop = listen(t => setText(x => `${x} ${t}`.trim()), err => { setStopMic(null); if (err) notify(`Mic error: ${err}`); });
    if (!stop) notify('इस browser में voice input नहीं है। Chrome इस्तेमाल करें या type करें।');
    else setStopMic(() => stop);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {ORDER.map(k => {
          const a: Agent | undefined = data.agents.find(x => x.key === k);
          const t: Task | undefined = [...tasks].reverse().find(x => x.agent_key === k);
          const on = active === k;
          return (
            <div key={k} data-testid={`tile-${k}`} className={`relative flex aspect-[4/3] flex-col items-center justify-center rounded-2xl bg-[#3c4043] ${on ? 'ring-4 ring-[#8ab4f8]' : ''} ${a && !a.enabled ? 'opacity-40' : ''}`}>
              <div className={`avatar ${on ? 'talking' : ''}`} style={{ background: AGENT_INFO[k].color }}>
                <span>{AGENT_INFO[k].emoji}</span><i />
              </div>
              <div className="absolute bottom-1.5 left-2 right-2 flex justify-between text-[11px]">
                <span className="truncate">{AGENT_INFO[k].name}</span>
                <span className="text-[#bdc1c6]">{a && !a.enabled ? 'off' : t?.status ?? 'ready'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {tasks.length > 0 && (
        <div>
          <div className="mb-1 flex justify-between text-xs text-[#9aa0a6]"><span>Tasks पूरे: {done}/{tasks.length}</span><span>{tasks.filter(t => t.status === 'failed').length} failed</span></div>
          <div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-[#81c995]" style={{ width: `${(done / tasks.length) * 100}%` }} /></div>
        </div>
      )}

      <div className="max-h-[30vh] min-h-24 overflow-y-auto rounded-2xl border border-white/10 bg-[#202124] p-3" data-testid="transcript">
        {!msgs.length && <p className="text-sm text-[#9aa0a6]">Meeting शुरू करें या सीधे command भेजें, जैसे: “पूरी टीम, योग पर content plan बनाओ”।</p>}
        {msgs.map((m: Message) => (
          <details key={m.id} className="mb-2" open={m.kind === 'command'}>
            <summary className="text-xs text-[#8ab4f8]">
              {AGENT_INFO[m.from_agent as keyof typeof AGENT_INFO]?.name ?? m.from_agent} → {AGENT_INFO[m.to_agent as keyof typeof AGENT_INFO]?.name ?? m.to_agent} · {m.kind}
              <span className="block truncate text-sm text-[#e8eaed]">{m.content.slice(0, 90)}</span>
            </summary>
            <Pre>{m.content}</Pre>
          </details>
        ))}
        <div ref={bottom} />
      </div>

      <div className="sticky bottom-16 -mx-3 space-y-2 bg-[#131314] px-3 py-2">
      <div className="flex gap-2">
        <input aria-label="Command" className={inputCls} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && send()} placeholder="Command लिखें…" />
        <Btn tone="blue" onClick={send} disabled={busy || !text.trim()}>भेजें</Btn>
      </div>
      <div className="flex justify-center gap-2">
        <Btn aria-label="Microphone" tone={stopMic ? 'red' : 'plain'} onClick={mic}>🎤</Btn>
        <Btn aria-label="Agent voice" tone={voiceOn ? 'blue' : 'plain'} onClick={() => { if (voiceOn) { stopVoice(); setSpeaker(null); } setVoiceOn(!voiceOn); }}>{voiceOn ? '🔊' : '🔇'}</Btn>
        {meeting ? <Btn tone="red" onClick={end} disabled={busy}>End meeting</Btn> : <Btn tone="green" onClick={start} disabled={busy}>Start meeting</Btn>}
      </div>
      </div>
    </div>
  );
}
export type { M };
