-- The Open One: live Fed transcript (Dec 1, 2026). Run once in Supabase: SQL Editor, paste, Run. Safe to run again.

-- One row per live broadcast the watcher transcribes (a "test-" id is a practice run on a recording)
create table if not exists public.open_live_sessions (
  id text primary key,
  title text not null,
  video_id text,
  url text,
  test boolean not null default false,
  started_at timestamptz not null default now()
);
-- The transcript, a line at a time (seq counts up within a session)
create table if not exists public.open_live_lines (
  session text not null references public.open_live_sessions(id) on delete cascade,
  seq int not null,
  t timestamptz not null default now(),
  text text not null,
  primary key (session, seq)
);
-- Lines the AI flagged as market-moving (the quote is checked word for word against the transcript)
create table if not exists public.open_live_flags (
  session text not null references public.open_live_sessions(id) on delete cascade,
  seq int not null,
  quote text not null,
  means text,
  dir text check (dir in ('hawkish', 'dovish', 'neutral')),
  level text check (level in ('big', 'normal')),
  t timestamptz not null default now(),
  primary key (session, seq)
);
-- The end of a broadcast (a separate table, because the writer only ever adds rows)
create table if not exists public.open_live_ends (
  session text primary key references public.open_live_sessions(id) on delete cascade,
  ended_at timestamptz not null default now(),
  lines int, flags int
);
create index if not exists open_live_lines_t on public.open_live_lines (session, seq desc);

alter table public.open_live_sessions enable row level security;
alter table public.open_live_lines enable row level security;
alter table public.open_live_flags enable row level security;
alter table public.open_live_ends enable row level security;
drop policy if exists "read live sessions" on public.open_live_sessions;
drop policy if exists "read live lines" on public.open_live_lines;
drop policy if exists "read live flags" on public.open_live_flags;
drop policy if exists "read live ends" on public.open_live_ends;
create policy "read live sessions" on public.open_live_sessions for select using (true);
create policy "read live lines" on public.open_live_lines for select using (true);
create policy "read live flags" on public.open_live_flags for select using (true);
create policy "read live ends" on public.open_live_ends for select using (true);
grant select on public.open_live_sessions, public.open_live_lines, public.open_live_flags, public.open_live_ends to anon, authenticated;

-- The watcher's writer accepts the new tables
create or replace function public.open_log(secret text, tbl text, rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare cols text; n int;
begin
  if secret is null or secret is distinct from (select value from public.open_secrets where name = 'stripe_sync') then raise exception 'Not allowed'; end if;
  if tbl not in ('open_calls', 'open_pulse', 'open_relcalls', 'open_heads', 'open_daybias', 'open_moves', 'open_radar', 'open_speech', 'open_beat', 'open_alert_sent',
                 'open_live_sessions', 'open_live_lines', 'open_live_flags', 'open_live_ends') then raise exception 'Unknown table'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then return 0; end if;
  select string_agg(quote_ident(k), ',') into cols
    from (select distinct jsonb_object_keys(r) as k from jsonb_array_elements(rows) r) x
    where k in (select column_name from information_schema.columns where table_schema = 'public' and table_name = tbl);
  if cols is null then return 0; end if;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict do nothing', tbl, cols, cols, tbl) using rows;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.open_log(text, text, jsonb) from public;
grant execute on function public.open_log(text, text, jsonb) to anon, authenticated;
