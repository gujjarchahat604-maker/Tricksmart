-- TrickSmart AI Studio schema. Paste the whole file into Supabase > SQL Editor > Run. Safe to run again.
create extension if not exists pgcrypto;

create table if not exists public.profiles (   -- application "Users" table
  id uuid primary key references auth.users(id) on delete cascade,
  email text, created_at timestamptz not null default now());

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key text not null check (key in ('instagram','youtube','thumbnail','editor')),
  name text not null, enabled boolean not null default true,
  instructions text not null default '' check (length(instructions) <= 4000),
  voice jsonb not null default '{}', created_at timestamptz not null default now(),
  unique (user_id, key));

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, status text not null check (status in ('live','ended')),
  source text not null default 'manual' check (source in ('manual','scheduled')),
  started_at timestamptz not null default now(), ended_at timestamptz,
  created_at timestamptz not null default now(), unique (id, user_id));

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  meeting_id uuid not null, agent_key text not null check (agent_key in ('instagram','youtube','thumbnail','editor')),
  title text not null, command text not null check (length(command) <= 4000),
  status text not null check (status in ('queued','running','done','failed','cancelled')),
  attempts int not null default 0, max_attempts int not null default 3,
  result text, error text, demo boolean not null default false, next_attempt_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (meeting_id, user_id) references public.meetings(id, user_id) on delete cascade);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  meeting_id uuid not null, from_agent text not null, to_agent text not null,
  kind text not null check (kind in ('command','status','handoff','result','system')),
  content text not null, created_at timestamptz not null default now(),
  foreign key (meeting_id, user_id) references public.meetings(id, user_id) on delete cascade);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  meeting_id uuid, title text not null, body text not null,
  kind text not null check (kind in ('meeting','daily')), created_at timestamptz not null default now());

create table if not exists public.memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content text not null check (length(content) <= 2000), created_at timestamptz not null default now());

create table if not exists public.content_calendar (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid, platform text not null check (platform in ('instagram','youtube')),
  title text not null, body text not null, media_url text, scheduled_date date not null,
  status text not null default 'draft' check (status in ('draft','approved','publishing','published','rejected','publish_unknown')),
  external_id text, created_at timestamptz not null default now());

create table if not exists public.generated_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  task_id uuid, type text not null check (type in ('prompt','script','research')),
  name text not null, content text not null, created_at timestamptz not null default now());

create table if not exists public.automation_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  level text not null check (level in ('info','error')), event text not null, detail text not null default '',
  created_at timestamptz not null default now());

create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, type text not null check (type in ('daily_meeting','research','daily_report')),
  time_ist text not null check (time_ist ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  command text not null default '', enabled boolean not null default false, last_run_date date,
  created_at timestamptz not null default now());

create table if not exists public.usage_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null, kind text not null, count int not null default 0,
  primary key (user_id, day, kind));

create index if not exists tasks_queue on public.tasks (user_id, status, created_at);
create index if not exists messages_meeting on public.messages (user_id, meeting_id, created_at);

-- Row-level security: each signed-in user sees only their own rows.
do $$
declare t text;
begin
  foreach t in array array['agents','meetings','tasks','messages','reports','memory','content_calendar','generated_assets','automation_logs','schedules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists own_rows on public.%I', t);
    execute format('create policy own_rows on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated, service_role', t);
  end loop;
end $$;

-- profiles and usage_counters are read-only for users (the scheduler trusts profiles.email).
alter table public.profiles enable row level security;
alter table public.usage_counters enable row level security;
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists own_usage on public.usage_counters;
create policy own_usage on public.usage_counters for select to authenticated using (user_id = auth.uid());
revoke all on public.profiles, public.usage_counters from anon, authenticated;
grant select on public.profiles, public.usage_counters to authenticated;
grant all on public.profiles, public.usage_counters to service_role;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end $$;
drop trigger if exists on_auth_user on auth.users;
create trigger on_auth_user after insert or update of email on auth.users
  for each row execute function public.handle_new_user();
insert into public.profiles (id, email) select id, email from auth.users on conflict (id) do nothing;

-- Atomic daily usage limit. Only the server (service_role) may call it.
create or replace function public.bump_usage(p_user uuid, p_kind text, p_limit int) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_limit <= 0 then return false; end if;
  insert into public.usage_counters as u (user_id, day, kind, count)
  values (p_user, (now() at time zone 'Asia/Kolkata')::date, p_kind, 1)
  on conflict (user_id, day, kind) do update set count = u.count + 1 where u.count < p_limit
  returning count into n;
  return n is not null;
end $$;
revoke all on function public.bump_usage(uuid, text, int) from public, anon, authenticated;
grant execute on function public.bump_usage(uuid, text, int) to service_role;
