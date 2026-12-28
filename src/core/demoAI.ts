import type { AI } from './types';
/** Offline template generator. No model, no network, no analytics. Output is always labelled DEMO. */
export const demoAI: AI = async ({ agent, command }) => {
  const t = command.replace(/\s+/g, ' ').trim().slice(0, 70) || 'आपका विषय';
  const head = '[DEMO — तैयार template है, AI या live data नहीं]\n\n';
  const body = {
    instagram: `Content ideas: "${t}"\n1. 3 आम गलतियाँ (Reel)\n2. Step-by-step carousel\n3. Before / After story\n\nCaption:\n${t} — आसान तरीका 👇 Save करें और अपने दोस्त को भेजें।\n\nHashtags:\n#HindiCreator #Reels #LearnInHindi #ContentTips`,
    youtube: `Video topics: "${t}"\n\nTitles:\n1. ${t} | पूरी जानकारी हिंदी में\n2. ${t}: Beginners के लिए Step-by-Step\n\nDescription:\nइस वीडियो में हम ${t} को सरल भाषा में समझेंगे।\n\nTags: hindi tutorial, beginners guide`,
    thumbnail: `Concept 1: बड़ा text "आसान तरीका!" + हैरान चेहरा\nPrompt: close-up surprised creator, bold yellow background, space for headline, 16:9\n\nConcept 2: "3 गलतियाँ ❌" + red circle\nPrompt: dark background, three red cross icons, dramatic light, 16:9`,
    editor: `Hindi script: ${t}\n\nScene 1: क्या आप भी ${t} में अटक जाते हैं?\nScene 2: सबसे पहले अपना लक्ष्य साफ़ करें।\nScene 3: अब तीन आसान steps अपनाएँ।\nScene 4: Follow करें और video save करें।\n\nEditing: हर scene 3 सेकंड, बड़े captions, तेज़ cuts, हल्का background music.`,
  }[agent];
  return head + body;
};
