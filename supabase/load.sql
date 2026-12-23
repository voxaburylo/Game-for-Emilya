-- Нагрузка: много игроков сразу (100–1000+). Вставить целиком в Supabase → SQL Editor → Run.
-- Скрипт можно запускать повторно. Правила игры, монеты и сохранения он не меняет: только ускоряет то,
-- что уже есть, чистит старые записи о тормозах и подсказывает игре, как часто писать.
-- Нужны: accounts-part1.sql, login-help.sql, wallet.sql, progress.sql, town-build.sql,
-- safety.sql и voxel-field/supabase/perf_log.sql. Проверка: supabase/tests/load.mjs.

-- ===== 1. Индексы для внешних ключей и частых проверок =====
-- blocks.blocked, player_reports.reported: удаление аккаунта иначе читает таблицу целиком.
create index if not exists blocks_blocked on public.blocks(blocked);
create index if not exists player_reports_reported on public.player_reports(reported);
-- Сколько жалоб игрок отправил за сутки (reports_today) — тот же индекс служит и внешнему ключу reporter.
create index if not exists player_reports_reporter on public.player_reports(reporter, created_at desc);
create index if not exists town_gifts_stage on public.town_gifts(stage);

-- ===== 2. Правила доступа: auth.uid() один раз на запрос, а не на каждую строку =====
drop policy if exists "own wallet" on public.wallets;
create policy "own wallet" on public.wallets for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists player_reports_insert on public.player_reports;
create policy player_reports_insert on public.player_reports for insert to authenticated
  with check (
    reporter = (select auth.uid()) and reported <> (select auth.uid())
    and (select public.reports_today()) < 20
  );

-- ===== 3. Подсказка «Может, ты «…»?» на экране входа =====
-- Прежняя nick_hint сравнивала ник со всеми похожими по длине на PL/pgSQL: при 10 000 аккаунтов
-- одна опечатка в нике занимала процессор базы на 0,75 с. Теперь то же расстояние считает
-- готовая функция Postgres (расширение fuzzystrmatch). Ответы те же самые.
create extension if not exists fuzzystrmatch with schema extensions;
create or replace function public.nick_hint(p_nick text) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare k text := lower(btrim(coalesce(p_nick, ''))); found boolean; near text; far int;
begin
  if char_length(k) < 2 or char_length(k) > 16 then return jsonb_build_object('exists', false, 'similar', null); end if;
  select exists(select 1 from profiles where nick_key = k) into found;
  if not found then
    far := case when char_length(k) >= 6 then 2 else 1 end;
    select x.nick into near from (
      select p.nick, p.created_at, levenshtein_less_equal(p.nick_key, k, far) d from profiles p
       where abs(char_length(p.nick_key) - char_length(k)) <= far) x
     where x.d <= far order by x.d, x.created_at limit 1;
  end if;
  return jsonb_build_object('exists', found, 'similar', near);
end $$;
revoke all on function public.nick_hint(text) from public;
grant execute on function public.nick_hint(text) to anon, authenticated;

-- ===== 4. Сколько писать: чёрный ящик (perf_log) и прогресс =====
-- Игра спрашивает game_load() вскоре после входа и потом раз в 10 минут.
--  * perfFull: подробно пишут до 40 устройств сразу. Пока игроков мало, пишут все, как раньше.
--    Остальные присылают только плохие отрезки (рывок от 0,25 с, ошибка, потеря видеокарты).
--    perf_full — аккаунты, которые пишут подробно всегда. Добавить:
--      insert into public.perf_full(user_id) select id from public.profiles where nick_key = lower('НИК');
--    Согласие на отправку (галочка в «Производительности») по-прежнему нужно всем.
--  * saveEvery: раз в сколько секунд игра отправляет прогресс. До 300 игроков сразу — 20, как раньше,
--    дальше реже: одно сохранение переписывает на диск всю запись игрока (около 100 КБ), и тысяча
--    игроков раз в 20 с занимает почти весь диск базы Micro. При сворачивании и закрытии игры
--    прогресс уходит сразу, при любом числе игроков.
create table if not exists public.perf_full(
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.perf_full enable row level security;
revoke all on public.perf_full from anon, authenticated;

create or replace function public.game_load()
returns json
language sql stable security definer set search_path='' as $$
  select json_build_object(
    'perfFull', exists(select 1 from public.perf_full f where f.user_id = auth.uid())
      -- Подробная запись — 4 куска за 2 минуты. Кто прислал один плохой отрезок, места не занимает.
      or (select count(*) from (select 1 from public.perf_log l
            where l.created_at > now() - interval '2 minutes' group by l.session having count(*) >= 3) s) < 40,
    'saveEvery', (select case when count(*) < 300 then 20 when count(*) < 600 then 40 else 60 end
      from public.player_progress p where p.updated_at > now() - interval '2 minutes'))
$$;
revoke all on function public.game_load() from public;
grant execute on function public.game_load() to anon, authenticated;

-- Прогресс и копии сжимаются быстрым способом lz4 (старые записи читаются как раньше):
-- сохранение занимает процессор в 2,5 раза меньше.
do $$ begin
  alter table public.player_progress alter column data set compression lz4;
  alter table public.player_progress_old alter column data set compression lz4;
exception when feature_not_supported then raise notice 'lz4 недоступен, сжатие прежнее';
end $$;

-- ===== 5. Записи о тормозах хранятся 14 дней =====
-- Каждую ночь в 03:20 (UTC). Повторный запуск скрипта просто заменяет то же задание.
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('perf_log_keep_14_days', '20 3 * * *',
      $job$delete from public.perf_log where created_at < now() - interval '14 days'$job$);
  else
    raise notice 'pg_cron не включён: старые записи perf_log сами не удалятся';
  end if;
end $$;
