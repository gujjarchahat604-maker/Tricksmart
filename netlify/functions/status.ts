import { aiConfigured, aiIsPaid, aiProvider, igConfigured, ytConfigured } from '../lib/providers';
import { env, handle, json, num, requireUser } from '../lib/server';

export default handle(async req => {
  await requireUser(req);
  return json({
    ai: aiConfigured(), aiProvider: aiProvider(), aiPaid: aiIsPaid(), youtube: ytConfigured(), instagram: igConfigured(),
    image: !!env('IMAGE_API_KEY') && !!env('IMAGE_MODEL'), tts: !!env('ELEVENLABS_API_KEY') && !!env('ELEVENLABS_VOICE_ID'),
    scheduler: !!env('SUPABASE_SERVICE_ROLE_KEY'), limits: { ai: num('AI_DAILY_LIMIT', 40), image: num('IMAGE_DAILY_LIMIT', 3), tts: num('TTS_DAILY_LIMIT', 3) },
  });
});
