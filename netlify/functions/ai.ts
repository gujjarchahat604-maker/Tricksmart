import { aiConfigured, aiIsPaid, generateText } from '../lib/providers';
import { handle, HttpError, json, num, requireUser, useQuota } from '../lib/server';

export default handle(async req => {
  if (req.method !== 'POST') throw new HttpError(405, 'POST only');
  const user = await requireUser(req);
  const { system, prompt, confirmPaid } = await req.json().catch(() => ({})) as any;
  if (typeof system !== 'string' || typeof prompt !== 'string' || !prompt || system.length + prompt.length > 20000) throw new HttpError(400, '[no-retry] Invalid request');
  if (!aiConfigured()) throw new HttpError(503, '[no-retry] AI provider is not configured');
  if (aiIsPaid() && confirmPaid !== true) throw new HttpError(402, '[no-retry] Paid AI provider: your approval is required');
  await useQuota(user.id, 'ai', num('AI_DAILY_LIMIT', 40));
  return json({ text: await generateText(system, prompt) });
});
