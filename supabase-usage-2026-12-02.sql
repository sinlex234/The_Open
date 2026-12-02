-- The Open One: saved stories and feature use counts (Dec 2, 2026). Run once in Supabase: SQL Editor, paste, Run. Safe to run again.

-- 1. Saved stories: each signed-in reader's bookmarks, so they follow them to every device. Only the reader can see their own.
create table if not exists public.open_saved (
  user_id uuid not null references auth.users on delete cascade,
  link text not null,
  title text not null,
  source text,
  story_time timestamptz,
  saved_at timestamptz not null default now(),
  primary key (user_id, link)
);
alter table public.open_saved enable row level security;
drop policy if exists "own saved" on public.open_saved;
create policy "own saved" on public.open_saved for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, delete on public.open_saved to authenticated;

-- 2. Feature use counts: how many times a day each interactive feature is used. No names, emails or ids, just a count.
create table if not exists public.open_clicks (
  day date not null default (now() at time zone 'America/New_York')::date,
  feature text not null,
  n bigint not null default 0,
  primary key (day, feature)
);
alter table public.open_clicks enable row level security;
drop policy if exists "admins read clicks" on public.open_clicks;
create policy "admins read clicks" on public.open_clicks for select using (public.open_is_admin());
grant select on public.open_clicks to authenticated;

create or replace function public.open_click(f text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if f is null or f !~ '^[a-z0-9-]{2,32}$' then return; end if;
  insert into public.open_clicks (day, feature, n) values ((now() at time zone 'America/New_York')::date, f, 1)
  on conflict (day, feature) do update set n = public.open_clicks.n + 1;
end $$;
revoke all on function public.open_click(text) from public;
grant execute on function public.open_click(text) to anon, authenticated;
