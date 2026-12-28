import { api, env, HttpError } from './server';

export const aiProvider = () => (env('AI_PROVIDER') || 'gemini').toLowerCase();
export const aiConfigured = () => !!env('AI_API_KEY') && (aiProvider() === 'gemini' || (!!env('AI_BASE_URL') && !!env('AI_MODEL')));
/** Unknown providers are treated as paid unless AI_IS_PAID=false. */
export const aiIsPaid = () => (env('AI_IS_PAID') ? env('AI_IS_PAID') !== 'false' : aiProvider() !== 'gemini');

export async function generateText(system: string, prompt: string, ms = 45000): Promise<string> {
  if (!aiConfigured()) throw new HttpError(503, '[no-retry] AI provider is not configured');
  if (aiProvider() === 'gemini') {
    const model = env('AI_MODEL') || 'gemini-3.8-flash';
    const r = await api(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('AI_API_KEY') },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
    }, ms);
    return (r.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => p.text || '').join('');
  }
  const r = await api(`${env('AI_BASE_URL').replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('AI_API_KEY')}` },
    body: JSON.stringify({ model: env('AI_MODEL'), messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }),
  }, ms);
  return r.choices?.[0]?.message?.content || '';
}

export const ytConfigured = () => !!env('YOUTUBE_API_KEY') && !!env('YOUTUBE_CHANNEL_ID');
export const igConfigured = () => !!env('IG_ACCESS_TOKEN') && !!env('IG_USER_ID');
const IG = () => `https://graph.instagram.com/${env('IG_API_VERSION') || 'v26.0'}`;

/** Public channel and recent-video statistics (not private YouTube Analytics). */
export async function youtubeStats(ms = 8000) {
  if (!ytConfigured()) return null;
  const y = (path: string) => api(`https://www.googleapis.com/youtube/v3/${path}&key=${env('YOUTUBE_API_KEY')}`, {}, ms);
  const c = (await y(`channels?part=snippet,statistics,contentDetails&id=${encodeURIComponent(env('YOUTUBE_CHANNEL_ID'))}`)).items?.[0];
  if (!c) throw new HttpError(502, 'YouTube channel not found');
  const pl = await y(`playlistItems?part=contentDetails&maxResults=8&playlistId=${c.contentDetails.relatedPlaylists.uploads}`);
  const ids = (pl.items || []).map((i: any) => i.contentDetails.videoId).join(',');
  const videos = ids ? (await y(`videos?part=snippet,statistics&id=${ids}`)).items : [];
  return { channel: c.snippet.title, statistics: c.statistics, recent: videos.map((v: any) => ({ title: v.snippet.title, ...v.statistics })), fetchedAt: new Date().toISOString() };
}

export async function instagramStats(ms = 8000) {
  if (!igConfigured()) return null;
  const h = { headers: { Authorization: `Bearer ${env('IG_ACCESS_TOKEN')}` } };
  const me = await api(`${IG()}/me?fields=username,followers_count,media_count`, h, ms);
  const media = await api(`${IG()}/me/media?fields=caption,media_type,like_count,comments_count,timestamp&limit=8`, h, ms);
  return { account: me, recent: (media.data || []).map((m: any) => ({ ...m, caption: (m.caption || '').slice(0, 100) })), fetchedAt: new Date().toISOString() };
}

export async function instagramPublish(imageUrl: string, caption: string) {
  const post = (path: string, body: object) => api(`${IG()}/${env('IG_USER_ID')}/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env('IG_ACCESS_TOKEN')}` }, body: JSON.stringify(body),
  }, 15000);
  const c = await post('media', { image_url: imageUrl, caption });
  for (let i = 0; i < 8; i++) {
    const s = await api(`${IG()}/${c.id}?fields=status_code`, { headers: { Authorization: `Bearer ${env('IG_ACCESS_TOKEN')}` } }, 8000);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED' || i === 7) throw new HttpError(502, `Instagram media not ready (${s.status_code})`);
    await new Promise(r => setTimeout(r, 2000));
  }
  return post('media_publish', { creation_id: c.id }).catch(e => { throw new HttpError(502, `[unknown-outcome] ${e.message}`); });
}
