export type AgentKey = 'instagram' | 'youtube' | 'thumbnail' | 'editor';
export interface Agent { id: string; key: AgentKey; name: string; enabled: boolean; instructions: string; voice: { rate: number; pitch: number; voiceURI: string } }
export interface Meeting { id: string; title: string; status: 'live' | 'ended'; source: 'manual' | 'scheduled'; started_at: string; ended_at: string | null }
export type TaskStatus = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export interface Task { id: string; meeting_id: string; agent_key: AgentKey; title: string; command: string; status: TaskStatus; attempts: number; max_attempts: number; result: string | null; error: string | null; demo: boolean; next_attempt_at: string | null; created_at: string; updated_at: string }
export interface Message { id: string; meeting_id: string; from_agent: string; to_agent: string; kind: 'command' | 'status' | 'handoff' | 'result' | 'system'; content: string; created_at: string }
export interface Report { id: string; meeting_id: string | null; title: string; body: string; kind: 'meeting' | 'daily'; created_at: string }
export interface Memory { id: string; content: string; created_at: string }
export type CalendarStatus = 'draft' | 'approved' | 'publishing' | 'published' | 'rejected' | 'publish_unknown';
export interface CalendarItem { id: string; task_id: string | null; platform: 'instagram' | 'youtube'; title: string; body: string; media_url: string | null; scheduled_date: string; status: CalendarStatus; external_id: string | null; created_at: string }
export interface Asset { id: string; task_id: string | null; type: 'prompt' | 'script' | 'research'; name: string; content: string; created_at: string }
export interface LogEntry { id: string; level: 'info' | 'error'; event: string; detail: string; created_at: string }
export interface Schedule { id: string; name: string; type: 'daily_meeting' | 'research' | 'daily_report'; time_ist: string; command: string; enabled: boolean; last_run_date: string | null; created_at: string }
export type Table = 'agents' | 'meetings' | 'tasks' | 'messages' | 'reports' | 'memory' | 'content_calendar' | 'generated_assets' | 'automation_logs' | 'schedules' | 'usage_counters';
export type Match = Record<string, string | number | boolean | null>;
export interface Query { eq?: Match; order?: string; desc?: boolean; limit?: number }
export interface Store {
  list<T>(table: Table, q?: Query): Promise<T[]>;
  insert<T>(table: Table, row: Record<string, unknown>): Promise<T>;
  /** Updates rows matching every field; returns the rows actually changed (used to claim work atomically). */
  update<T>(table: Table, match: Match, patch: Record<string, unknown>): Promise<T[]>;
  remove(table: Table, match: Match): Promise<void>;
}
export type AI = (req: { agent: AgentKey; system: string; prompt: string; command: string }) => Promise<string>;
