# TrickSmart AI Studio — Setup Guide (सिर्फ़ Android phone से)

## पहले ये पढ़ें: क्या free है, क्या नहीं

| Feature | क्या चाहिए | खर्च |
|---|---|---|
| Demo mode (agents, meeting, tasks, calendar, thumbnail template, caption video) | कुछ नहीं | Free |
| Login + database | Supabase | Free plan (1 हफ़्ता inactivity पर project pause होता है) |
| Hosting + server functions | Netlify | Free plan: 300 credits/महीना, हर production deploy 15 credits; limit खत्म होने पर site रुक जाती है |
| असली AI text | Google Gemini API key | Free tier (limits हैं; free tier का data Google अपने products सुधारने में इस्तेमाल करता है) |
| YouTube public stats | YouTube Data API key | Free daily quota |
| Instagram data / publish | Meta developer app + Professional account | API free, setup थोड़ा लंबा |
| AI image | Image API (जैसे OpenAI) | **Paid** |
| Voiceover MP3 | ElevenLabs | **Credits** (छोटा free quota हो सकता है) |

Prices और limits बदलते रहते हैं — signup करते समय खुद check करें।
Google, Meta आदि की age और account शर्तें मानना ज़रूरी है (Gemini API के लिए 18+)। उम्र कम हो तो Demo mode चलाएँ या किसी बड़े से उनकी शर्तों के अनुसार मदद लें।

### इस version में क्या नहीं है
- YouTube पर upload/publish, और private YouTube Analytics (watch time, CTR) — इनके लिए OAuth चाहिए।
- Instagram: सिर्फ़ single image post publish; Reels/carousel नहीं। Reach जैसे advanced insights नहीं।
- Live web trend research नहीं — ideas AI model की अपनी जानकारी से आते हैं।
- Video सिर्फ़ बिना आवाज़ का caption video है (voiceover अलग MP3)। CapCut जैसे app में जोड़ें।
- Calendar की date सिर्फ़ planning के लिए है; app अपने-आप publish **कभी नहीं** करता।
- ये single-owner app है: जुड़े हुए API accounts आपके हैं।

---

## भाग A: 5 मिनट में Demo (बिना coding)
1. Chrome में https://app.netlify.com पर free account बनाकर login करें।
2. Files app में `TrickSmart-AI-Studio.zip` को Extract करें।
3. https://app.netlify.com/drop खोलें और folder के अंदर की `tricksmart-demo-site.zip` upload करें।
4. मिले हुए link को खोलें → **Demo mode चलाएँ**।

इसमें server functions और login नहीं होते। पूरा app चाहिए तो भाग B करें।

---

## भाग B: पूरा app

### B1. Supabase (database + login)
1. https://supabase.com → New project (Free)। Database password सुरक्षित रखें।
2. Left menu → **SQL Editor** → New query। `supabase/schema.sql` file को text viewer में खोलें, **पूरा** copy करके paste करें → **Run**। "Success" आना चाहिए।
3. **Project Settings → API Keys** से ये तीन चीज़ें copy करें:
   - Project URL → `SUPABASE_URL`
   - Publishable key (या anon) → `SUPABASE_ANON_KEY`
   - Secret key (या service_role) → `SUPABASE_SERVICE_ROLE_KEY` — **ये किसी को न दें**

### B2. Gemini API key (free tier)
https://aistudio.google.com → **Get API key** → key copy करें → `AI_API_KEY`। Billing चालू न करें। अगर billing चालू है तो `AI_IS_PAID=true` रखें।

### B3. Code को GitHub पर डालें (Termux)
1. https://github.com → account → **New repository**, नाम `tricksmart`, **Private**, खाली (README न जोड़ें)।
2. GitHub → Settings → Developer settings → **Fine-grained tokens** → सिर्फ़ इसी repo के लिए, Permission **Contents: Read and write** → token copy करें।
3. **Termux** install करें (F-Droid या Termux के GitHub releases से)। एक-एक line चलाएँ:

```bash
pkg update -y && pkg install -y git unzip
termux-setup-storage
mkdir -p ~/ts && cd ~/ts
unzip ~/storage/downloads/TrickSmart-AI-Studio.zip
cd tricksmart
git init -b main
git add .
git -c user.name="Owner" -c user.email="owner@example.com" commit -m "first version"
git remote add origin https://github.com/YOUR_USERNAME/tricksmart.git
git push -u origin main
```
`YOUR_USERNAME` बदलें। Username माँगे तो GitHub username, Password माँगे तो **token** paste करें (टाइप होता दिखेगा नहीं)।
ZIP का नाम या जगह अलग हो तो `ls ~/storage/downloads` से देखें।

### B4. Netlify deploy
1. Netlify → **Add new project → Import an existing project → GitHub** → `tricksmart` चुनें। Build settings `netlify.toml` से अपने-आप आती हैं।
2. **Environment variables** में ये डालें (पूरी list `.env.example` में है):

```
SUPABASE_URL=...
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
ALLOWED_EMAILS=आपकी-email@example.com
AI_PROVIDER=gemini
AI_API_KEY=...
AI_MODEL=gemini-3.8-flash
AI_IS_PAID=false
AI_DAILY_LIMIT=40
```
3. **Deploy**। आपका link बनेगा, जैसे `https://xyz.netlify.app`।
4. Variables बाद में बदलें तो **Deploys → Trigger deploy** ज़रूर करें।

### B5. अपना account
1. Supabase → **Authentication → URL Configuration** → Site URL में अपना Netlify link डालें।
2. App खोलें → `ALLOWED_EMAILS` वाली email से **Account बनाएँ** → email का confirmation link खोलें → **Login**।
3. फिर Supabase → Authentication → Sign In / Providers → **Allow new users to sign up बंद करें**। "Confirm email" चालू ही रखें।
4. Chrome menu → **Add to Home screen** से app जैसा icon बन जाएगा।

### B6. जाँच करें
- ऊपर पीला DEMO banner **नहीं** दिखना चाहिए। दिखे तो `AI_API_KEY` check करें।
- Admin tab → API connections में AI text "connected" हो।
- Command भेजें; Work tab में result देखें। Calendar में draft → **Approve**।

---

## भाग C: Optional APIs

**YouTube:** https://console.cloud.google.com → project → "YouTube Data API v3" Enable → API key → `YOUTUBE_API_KEY`। Channel ID (`UC...`) YouTube Settings → Advanced settings से → `YOUTUBE_CHANNEL_ID`।

**Instagram:** account को Professional (Creator/Business) करें → https://developers.facebook.com पर app → "Instagram API with Instagram Login" → अपना account जोड़कर token generate करें → `IG_ACCESS_TOKEN`, account ID → `IG_USER_ID`। Permissions: `instagram_business_basic`, publish के लिए `instagram_business_content_publish`। Token लगभग 60 दिन में expire होता है — नया डालकर redeploy करें।
Publish: Calendar → public https **image URL** डालें → Approve → Publish → confirm।

**AI image (paid):** `IMAGE_API_KEY`, `IMAGE_MODEL` (provider की docs से मौजूदा model नाम)। ज़रूरत हो तो `IMAGE_API_URL`, `IMAGE_SIZE`।

**Voiceover:** `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`।

**दूसरा AI provider:** `AI_PROVIDER=openai`, `AI_BASE_URL` (…/v1), `AI_MODEL`, `AI_API_KEY`। Free tier हो तभी `AI_IS_PAID=false`।

---

## Automation कैसे चलती है
- Admin tab में schedule **ON** करें (default OFF), time IST में।
- Server हर 15 मिनट में देखता है (30 second limit, इसलिए बड़े काम अगली बार पूरे होते हैं)। Daily meeting के 4 tasks में एक-दो run लग सकते हैं।
- Scheduler सिर्फ़ `ALLOWED_EMAILS` वालों के लिए और free AI provider पर चलता है। Paid provider पर `ALLOW_PAID_AUTOMATION=true` के बिना नहीं।
- Fail task 3 बार तक retry होता है; errors Admin → logs में।

## दिक्कत हो तो
| समस्या | हल |
|---|---|
| Login box नहीं दिखता | `SUPABASE_URL` / `SUPABASE_ANON_KEY` डालकर redeploy |
| "This email is not allowed" | `ALLOWED_EMAILS` में वही email, फिर redeploy |
| "Usage counter failed" | `schema.sql` दोबारा Run करें |
| Provider 404 / model error | AI Studio में चालू free model का नाम `AI_MODEL` में डालें |
| Provider 429 | Free limit खत्म; बाद में कोशिश करें |
| Mic नहीं चलता | Chrome में mic permission दें; नहीं तो type करें |
| Hindi आवाज़ नहीं | Phone Settings → Text-to-speech → Hindi voice data install करें |
| Database बंद | Supabase dashboard में paused project Restore करें |

## Developers के लिए
`npm install`, `npm test` (unit + server), `npm run build`। `tests/rls.sql` local Postgres पर RLS जाँचता है (पहले `supabase_stub.sql`, फिर `schema.sql`)। `tests/e2e.py` demo mode का browser test है।
