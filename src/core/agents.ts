import type { Agent, AgentKey, Schedule, Store } from './types';
export const ORDER: AgentKey[] = ['instagram', 'youtube', 'thumbnail', 'editor'];
export const AGENT_INFO: Record<AgentKey, { name: string; emoji: string; color: string; instructions: string }> = {
  instagram: { name: 'Instagram Agent', emoji: '📸', color: '#e1467c', instructions: 'Suggest content ideas, then write captions and hashtags. Reply in Hindi unless asked otherwise.' },
  youtube: { name: 'YouTube Agent', emoji: '▶️', color: '#ff4e45', instructions: 'Suggest video topics, titles, descriptions, tags and SEO improvements. Reply in Hindi unless asked otherwise.' },
  thumbnail: { name: 'Thumbnail Agent', emoji: '🎨', color: '#f4b400', instructions: 'Propose 3 thumbnail concepts with short on-image text and an English image-generation prompt for each.' },
  editor: { name: 'Editor Agent', emoji: '🎬', color: '#34a853', instructions: 'Write a Hindi script, then a storyboard with lines starting "Scene 1:", "Scene 2:" etc, plus captions and editing notes.' },
};
export async function seed(store: Store) {
  const have = await store.list<Agent>('agents');
  for (const key of ORDER) {
    if (have.some(a => a.key === key)) continue;
    const i = AGENT_INFO[key];
    await store.insert('agents', { key, name: i.name, enabled: true, instructions: i.instructions, voice: { rate: 1, pitch: [1.15, 0.9, 1.3, 0.8][ORDER.indexOf(key)], voiceURI: '' } });
  }
  const sch = await store.list<Schedule>('schedules');
  if (!sch.length) {
    const d = (name: string, type: Schedule['type'], time_ist: string, command: string) =>
      store.insert('schedules', { name, type, time_ist, command, enabled: false, last_run_date: null });
    await d('Daily team meeting', 'daily_meeting', '09:00', 'आज के लिए पूरी टीम का content plan बनाओ');
    await d('Content research', 'research', '11:00', 'Instagram और YouTube के लिए नए content ideas research करो');
    await d('Daily activity report', 'daily_report', '21:00', '');
  }
}
