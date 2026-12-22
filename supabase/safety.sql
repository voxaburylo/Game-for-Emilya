-- Безопасность общения (walk/safety.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Скрипт можно запускать повторно. Нужны: profiles (accounts-part1.sql), city_devs (city-layout.sql),
-- admin_guard() (admin-players.sql).
-- Что добавляет:
--   player_reports — жалобы игроков друг на друга. Причина только из списка, свободного текста нет.
--   admin_reports() — список жалоб для админа (аккаунт из city_devs).
--   admin_report_done(id) — отметить жалобу разобранной.
-- Игрок может только добавить жалобу от своего имени. Читать жалобы игроки не могут.

create table if not exists public.player_reports(
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reported uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('rude','personal','name','scary','other')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists player_reports_open on public.player_reports(created_at desc) where done_at is null;
alter table public.player_reports enable row level security;

-- Сколько жалоб игрок отправил за сутки (читать таблицу сам он не может).
create or replace function public.reports_today()
returns bigint language sql stable security definer set search_path='' as $$
  select count(*) from public.player_reports r where r.reporter = auth.uid() and r.created_at > now() - interval '1 day'
$$;
revoke all on function public.reports_today() from public, anon;
grant execute on function public.reports_today() to authenticated;

drop policy if exists player_reports_insert on public.player_reports;
create policy player_reports_insert on public.player_reports for insert to authenticated
  with check (
    reporter = auth.uid() and reported <> auth.uid()
    -- не больше 20 жалоб от одного игрока за сутки
    and public.reports_today() < 20
  );
revoke all on public.player_reports from anon, authenticated;
grant insert (reported, reason) on public.player_reports to authenticated;

create or replace function public.admin_reports()
returns table(id bigint, created timestamptz, reason text, reporter uuid, reporter_nick text, reported uuid, reported_nick text, total bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.admin_guard();
  return query
  select r.id, r.created_at, r.reason, r.reporter, a.nick, r.reported, b.nick,
    (select count(*) from public.player_reports x where x.reported = r.reported)
  from public.player_reports r
    left join public.profiles a on a.id = r.reporter
    left join public.profiles b on b.id = r.reported
  where r.done_at is null
  order by r.created_at desc
  limit 200;
end $$;

create or replace function public.admin_report_done(p_id bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_guard();
  update public.player_reports set done_at = now() where id = p_id and done_at is null;
end $$;

revoke all on function public.admin_reports(), public.admin_report_done(bigint) from public, anon;
grant execute on function public.admin_reports(), public.admin_report_done(bigint) to authenticated;
