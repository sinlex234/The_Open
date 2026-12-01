-- The Open One: accuracy guard (Nov 30, 2026). Run once in Supabase: SQL Editor, paste, Run. Safe to run again.

-- 1. Live read rows remember whether readers saw the lean. Leans that are paused are still saved and graded,
--    so a paused market can come back on its own. Old rows stay empty (= what was saved was shown).
alter table public.open_pulse add column if not exists shown boolean;

-- 2. The watcher can find the admins' linked Telegram chats, to warn them when accuracy drops or records stop saving.
create or replace function public.open_admin_chats(secret text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if secret is null or secret is distinct from (select value from public.open_secrets s where s.name = 'stripe_sync') then raise exception 'Not allowed'; end if;
  return coalesce((select json_agg(json_build_object('user', l.user_id, 'chat', l.tg_chat))
    from public.open_alert_links l join auth.users u on u.id = l.user_id
    where l.tg_chat is not null and exists (select 1 from public.open_admins a where lower(a.email) = lower(u.email))), '[]'::json);
end $$;
revoke all on function public.open_admin_chats(text) from public;
grant execute on function public.open_admin_chats(text) to anon, authenticated;

-- 3. Admin warnings don't count toward the admin's own daily alert limit
create or replace function public.open_alert_targets(secret text) returns json
language plpgsql security definer set search_path = public as $$
begin
  if secret is null or secret is distinct from (select value from public.open_secrets s where s.name = 'stripe_sync') then raise exception 'Not allowed'; end if;
  return coalesce((select json_agg(json_build_object(
    'user', l.user_id, 'chat', l.tg_chat, 'muted', l.muted,
    'tier', case when exists (select 1 from public.open_admins a join auth.users u on lower(u.email) = lower(a.email) where u.id = l.user_id) then 'pro' else public.open_tier(l.user_id) end,
    'prefs', to_jsonb(p) - 'user_id',
    'sent24', (select count(*) from public.open_alert_sent s where s.user_id = l.user_id and s.t > now() - interval '24 hours' and s.kind not in ('test', 'summary', 'watch'))))
    from public.open_alert_links l join public.open_alert_prefs p on p.user_id = l.user_id), '[]'::json);
end $$;
revoke all on function public.open_alert_targets(text) from public;
grant execute on function public.open_alert_targets(text) to anon, authenticated;
