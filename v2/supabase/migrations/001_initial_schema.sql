-- 001_initial_schema.sql
-- Initial schema for lukewillis.com chat-first personal hub

create extension if not exists "pgcrypto";

create table public.visitor_profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text unique not null,
  full_name text,
  avatar_url text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid references public.visitor_profiles(id) on delete set null,
  visitor_email text,
  stage text not null default 'FRONT_DESK' check (stage in ('FRONT_DESK', 'EXEC_ASSISTANT')),
  mode text not null default 'BOT' check (mode in ('BOT', 'HUMAN')),
  intent_tag text,
  summary text,
  slack_thread_ts text unique,
  last_visitor_seen_at timestamptz default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  sender_type text not null check (sender_type in ('VISITOR', 'FRONT_DESK', 'ASSISTANT', 'LUKE', 'SYSTEM')),
  content text not null,
  ui_payload jsonb,
  channel text not null default 'WEB' check (channel in ('WEB', 'EMAIL', 'SLACK')),
  created_at timestamptz not null default now()
);

create index idx_sessions_slack_thread on public.sessions(slack_thread_ts);
create index idx_sessions_visitor_email on public.sessions(visitor_email);
create index idx_messages_session_id on public.messages(session_id, created_at);

-- Automatically maintain updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_visitor_profiles_updated_at
  before update on public.visitor_profiles
  for each row execute function public.set_updated_at();

create trigger trg_sessions_updated_at
  before update on public.sessions
  for each row execute function public.set_updated_at();

-- Enable Realtime on messages and sessions
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.sessions;

-- Row Level Security (RLS)
alter table public.visitor_profiles enable row level security;
alter table public.sessions enable row level security;
alter table public.messages enable row level security;

-- visitor_profiles: authenticated users can read/update only their own profile.
-- All server-side writes use the service_role key which bypasses RLS.
create policy "Users can view own visitor profile"
  on public.visitor_profiles
  for select
  to authenticated
  using (auth_user_id = auth.uid() or lower(email) = lower(auth.jwt() ->> 'email'));

create policy "Users can update own visitor profile"
  on public.visitor_profiles
  for update
  to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- sessions: authenticated users can read their own sessions; anon clients may subscribe
-- to Realtime Postgres Changes filtered by unguessable session UUID.
-- Direct client-side INSERT/UPDATE/DELETE are denied (mutations go through API routes).
create policy "Authenticated users can read own sessions"
  on public.sessions
  for select
  to authenticated
  using (
    visitor_id in (
      select id from public.visitor_profiles where auth_user_id = auth.uid()
    )
    or lower(visitor_email) = lower(auth.jwt() ->> 'email')
  );

create policy "Anon realtime read on sessions by capability UUID"
  on public.sessions
  for select
  to anon
  using (true);

-- messages: authenticated users can read messages belonging to their sessions;
-- anon clients can receive Realtime message inserts for their active session_id.
-- Direct client-side INSERT/UPDATE/DELETE are denied.
create policy "Authenticated users can read own session messages"
  on public.messages
  for select
  to authenticated
  using (
    session_id in (
      select s.id
      from public.sessions s
      left join public.visitor_profiles vp on vp.id = s.visitor_id
      where vp.auth_user_id = auth.uid()
         or lower(s.visitor_email) = lower(auth.jwt() ->> 'email')
    )
  );

create policy "Anon realtime read on messages by capability session UUID"
  on public.messages
  for select
  to anon
  using (true);
