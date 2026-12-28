import type { Agent } from '../core/types';
export const canSpeak = typeof speechSynthesis !== 'undefined';
let chain: Promise<void> = Promise.resolve();
let generation = 0;
export function stopVoice() { generation++; chain = Promise.resolve(); if (canSpeak) speechSynthesis.cancel(); }
export function speak(text: string, agent: Agent | undefined, onActive: (on: boolean) => void) {
  const gen = generation;
  chain = chain.then(() => new Promise<void>(done => {
    if (gen !== generation) return done();
    onActive(true);
    let finished = false;
    const end = () => { if (finished) return; finished = true; onActive(false); done(); };
    const clean = text.replace(/\[DEMO[^\]]*\]/g, 'डेमो जवाब।').replace(/[#*_`]/g, '').slice(0, 220);
    if (!canSpeak) { setTimeout(end, 1500); return; }
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = 'hi-IN'; u.rate = agent?.voice.rate ?? 1; u.pitch = agent?.voice.pitch ?? 1;
    const v = speechSynthesis.getVoices().find(x => x.voiceURI === agent?.voice.voiceURI);
    if (v) u.voice = v;
    u.onend = end; u.onerror = end;
    speechSynthesis.speak(u);
    setTimeout(end, 25000); // some Android engines never fire onend
  }));
}
export function listen(onText: (t: string) => void, onEnd: (error?: string) => void): (() => void) | null {
  const R = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!R) return null;
  const r = new R(); r.lang = 'hi-IN'; r.interimResults = false;
  let err: string | undefined;
  r.onresult = (e: any) => onText(e.results[0][0].transcript);
  r.onerror = (e: any) => { err = e.error; };
  r.onend = () => onEnd(err);
  r.start();
  return () => r.stop();
}
