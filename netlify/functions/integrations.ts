import { instagramPublish, instagramStats, igConfigured, youtubeStats } from '../lib/providers';
import { api, env, handle, HttpError, json, num, requireUser, useQuota } from '../lib/server';
import { supabaseStore } from '../../src/core/supabaseStore';
import type { CalendarItem } from '../../src/core/types';

export default handle(async req => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const user = await requireUser(req);
  const b = await req.json().catch(() => ({})) as any;

  if (b.action === 'youtube_stats') return json({ data: await youtubeStats() });
  if (b.action === 'instagram_stats') return json({ data: await instagramStats() });

  if (b.action === 'image') {
    if (!env('IMAGE_API_KEY') || !env('IMAGE_MODEL')) throw new HttpError(503, 'Image API is not connected');
    if (b.confirmPaid !== true) throw new HttpError(402, 'Approval required for a paid image');
    if (typeof b.prompt !== 'string' || !b.prompt.trim()) throw new HttpError(400, 'Prompt required');
    await useQuota(user.id, 'image', num('IMAGE_DAILY_LIMIT', 3));
    const r = await api(env('IMAGE_API_URL') || 'https://api.openai.com/v1/images/generations', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('IMAGE_API_KEY')}` },
      body: JSON.stringify({ model: env('IMAGE_MODEL'), prompt: b.prompt.slice(0, 3000), n: 1, size: env('IMAGE_SIZE') || '1536x1024' }),
    }, 55000);
    const d = r.data?.[0];
    if (!d) throw new HttpError(502, 'No image returned');
    return json({ url: d.b64_json ? `data:image/png;base64,${d.b64_json}` : d.url });
  }

  if (b.action === 'tts') {
    if (!env('ELEVENLABS_API_KEY') || !env('ELEVENLABS_VOICE_ID')) throw new HttpError(503, 'Voiceover API is not connected');
    if (b.confirmPaid !== true) throw new HttpError(402, 'Approval required: this uses provider credits');
    if (typeof b.text !== 'string' || !b.text.trim()) throw new HttpError(400, 'Text required');
    await useQuota(user.id, 'tts', num('TTS_DAILY_LIMIT', 3));
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(env('ELEVENLABS_VOICE_ID'))}`, {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { 'Content-Type': 'application/json', 'xi-api-key': env('ELEVENLABS_API_KEY') },
      body: JSON.stringify({ text: b.text.slice(0, 1000), model_id: env('ELEVENLABS_MODEL') || 'eleven_multilingual_v2' }),
    });
    if (!res.ok) throw new HttpError(502, `Voice provider ${res.status}`);
    return json({ url: `data:audio/mpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` });
  }

  if (b.action === 'instagram_publish') {
    if (!igConfigured()) throw new HttpError(503, 'Instagram is not connected');
    if (b.confirm !== true) throw new HttpError(400, 'Publishing needs explicit confirmation');
    // Reads and writes use the caller's own token, so row-level security applies.
    const store = supabaseStore({ url: env('SUPABASE_URL'), key: env('SUPABASE_ANON_KEY'), token: async () => user.token, userId: user.id });
    const item = (await store.list<CalendarItem>('content_calendar', { eq: { id: String(b.id) } }))[0];
    if (!item || item.platform !== 'instagram') throw new HttpError(404, 'Calendar item not found');
    if (!/^https:\/\//.test(item.media_url || '')) throw new HttpError(400, 'A public https image URL is required');
    if (item.body.length > 2200) throw new HttpError(400, 'Caption is over 2200 characters; edit it first');
    if (item.body.includes('[DEMO')) throw new HttpError(400, 'Demo text cannot be published');
    const claim = await store.update('content_calendar', { id: item.id, status: 'approved' }, { status: 'publishing' });
    if (!claim.length) throw new HttpError(409, 'Item must be approved, and can be published only once');
    try {
      const r = await instagramPublish(item.media_url!, item.body);
      await store.update('content_calendar', { id: item.id }, { status: 'published', external_id: r.id });
      return json({ id: r.id });
    } catch (e) {
      const unknown = (e as Error).message.includes('[unknown-outcome]');
      await store.update('content_calendar', { id: item.id }, { status: unknown ? 'publish_unknown' : 'approved' });
      throw e;
    }
  }
  throw new HttpError(400, 'Unknown action');
});
