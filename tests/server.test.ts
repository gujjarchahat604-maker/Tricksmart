import { test } from 'node:test';
import assert from 'node:assert/strict';
import ai from '../netlify/functions/ai';
import integrations from '../netlify/functions/integrations';
import status from '../netlify/functions/status';
import runner from '../netlify/functions/run-automations';

const calls: { url: string; init: any }[] = [];
let route: (url: string, init: any) => unknown = () => ({});
globalThis.fetch = (async (url: any, init: any = {}) => {
  calls.push({ url: String(url), init });
  const r = route(String(url), init);
  return r instanceof Response ? r : new Response(JSON.stringify(r), { status: 200 });
}) as typeof fetch;
const reset = (extra: Record<string, string> = {}) => {
  calls.length = 0;
  for (const k of Object.keys(process.env)) if (/^(SUPABASE|AI_|ALLOW|IG_|IMAGE|ELEVEN|YOUTUBE)/.test(k)) delete process.env[k];
  Object.assign(process.env, { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_a', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_s', ALLOWED_EMAILS: 'me@example.com', AI_API_KEY: 'k', ...extra });
};
const user = { id: 'u1', email: 'me@example.com', email_confirmed_at: '2026-01-01' };
const happy = (url: string) => url.includes('/auth/v1/user') ? user : url.includes('bump_usage') ? true
  : url.includes('generativelanguage') ? { candidates: [{ content: { parts: [{ text: 'namaste' }] } }] } : {};
const post = (body: object, token: string | null = 'jwt') => new Request('http://l/f', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
const ask = { system: 's', prompt: 'p' };

test('no login is rejected without touching any provider', async () => {
  reset(); route = happy;
  assert.equal((await ai(post(ask, null))).status, 401);
  assert.equal(calls.length, 0);
});
test('email outside allow-list, unconfirmed email, empty allow-list are rejected', async () => {
  reset(); route = () => ({ ...user, email: 'stranger@example.com' });
  assert.equal((await ai(post(ask))).status, 403);
  route = () => ({ ...user, email_confirmed_at: null });
  assert.equal((await ai(post(ask))).status, 403);
  reset({ ALLOWED_EMAILS: '' }); route = happy;
  assert.equal((await ai(post(ask))).status, 403);
});
test('free Gemini call works and keeps the key in a header', async () => {
  reset(); route = happy;
  const r = await ai(post(ask));
  assert.deepEqual(await r.json(), { text: 'namaste' });
  const g = calls.find(c => c.url.includes('generativelanguage'))!;
  assert.ok(!g.url.includes('key='));
  assert.equal(g.init.headers['x-goog-api-key'], 'k');
});
test('paid provider needs approval; limit is enforced before spending', async () => {
  reset({ AI_IS_PAID: 'true' }); route = happy;
  assert.equal((await ai(post(ask))).status, 402);
  assert.equal((await ai(post({ ...ask, confirmPaid: true }))).status, 200);
  reset(); route = u => u.includes('bump_usage') ? false : happy(u);
  assert.equal((await ai(post(ask))).status, 429);
  assert.ok(!calls.some(c => c.url.includes('generativelanguage')));
});
test('missing AI key reports not connected', async () => {
  reset({ AI_API_KEY: '' }); route = happy;
  assert.equal((await ai(post(ask))).status, 503);
  const s = await (await status(new Request('http://l', { headers: { authorization: 'Bearer j' } }))).json();
  assert.equal(s.ai, false); assert.equal(s.instagram, false);
});
test('image needs approval', async () => {
  reset({ IMAGE_API_KEY: 'i', IMAGE_MODEL: 'm' }); route = happy;
  assert.equal((await integrations(post({ action: 'image', prompt: 'x' }))).status, 402);
});
test('publishing needs confirmation and an approved item', async () => {
  reset({ IG_ACCESS_TOKEN: 't', IG_USER_ID: '9' });
  const item = { id: 'c1', platform: 'instagram', body: 'hi', media_url: 'https://e.com/a.jpg', status: 'draft' };
  let claim: unknown[] = [];
  route = (u, i) => u.includes('/auth/') ? user : u.includes('content_calendar') ? (i.method === 'PATCH' ? claim : [item])
    : u.includes('status_code') ? { status_code: 'FINISHED' } : { id: 'ig1' };
  assert.equal((await integrations(post({ action: 'instagram_publish', id: 'c1' }))).status, 400);
  assert.equal((await integrations(post({ action: 'instagram_publish', id: 'c1', confirm: true }))).status, 409);
  assert.ok(!calls.some(c => c.url.includes('graph.instagram.com')));
  claim = [item];
  assert.deepEqual(await (await integrations(post({ action: 'instagram_publish', id: 'c1', confirm: true }))).json(), { id: 'ig1' });
});
test('scheduler skips paid providers and users outside the allow-list', async () => {
  reset({ AI_IS_PAID: 'true' }); route = happy;
  assert.match((await (await runner()).json()).skipped, /Paid/);
  assert.equal(calls.length, 0);
  reset(); route = () => [{ id: 'z', email: 'stranger@example.com' }];
  assert.deepEqual(await (await runner()).json(), { users: 0, ran: 0 });
});
