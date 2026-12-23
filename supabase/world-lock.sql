-- ЗАКРЫТЬ ПРЯМУЮ ЗАПИСЬ ДОМОВ. НЕ ВСТАВЛЯТЬ ВМЕСТЕ С hoods.sql!
-- Применять позже, когда новая версия игры стоит у всех (сайт обновлён, старое приложение в
-- Google Play снято с раздачи или обновлено). Сколько людей ещё на старой версии, видно так:
-- она пишет world_state напрямую и ставит автором короткий код из 8 знаков, новая — 'house':
--    select id, author, updated_at from public.world_state;
-- Но надёжнее смотреть журнал запросов: не должно быть POST /rest/v1/world_state за последние дни.
--
-- Сейчас любой (даже без аккаунта) может напрямую переписать строку world_state. После hoods.sql
-- это уже не портит чужие участки (триггер их не берёт), но строку можно засыпать мусором, а своя
-- комната ?room=… открыта всем. После этого файла запись идёт только через house_save.
-- Старая версия игры сможет смотреть, но не сохранять дом: покажет значок 📡.
--
-- Как вернуть назад — в конце файла.
begin;
do $$ declare p record; begin
  if to_regprocedure('public.house_save(text,jsonb,jsonb,bigint)') is null then raise exception 'сначала hoods.sql'; end if;
  for p in select policyname from pg_policies where schemaname='public' and tablename='world_state' loop
    execute format('drop policy %I on public.world_state', p.policyname);
  end loop;
end $$;
alter table public.world_state enable row level security;
create policy "everyone sees worlds" on public.world_state for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.world_state from public, anon, authenticated;
-- Последняя полная копия домов, и больше её не обновляем: это и была половина работы базы.
do $$ declare w record; begin
  for w in select id from public.world_state loop perform public.house_mirror(w.id, true); end loop;
end $$;
update public.house_settings set mirror=false;
commit;

-- По желанию: гости без аккаунта больше не пишут в общий мир (их дом остаётся на их устройстве):
--   revoke execute on function public.house_save(text,jsonb,jsonb,bigint) from anon;
--
-- Вернуть назад:
--   update public.house_settings set mirror=true;
--   select public.house_mirror(id, true) from public.world_state;
--   grant insert, update on public.world_state to anon, authenticated;
--   create policy "worlds write" on public.world_state for insert to anon, authenticated with check (true);
--   create policy "worlds change" on public.world_state for update to anon, authenticated using (true) with check (true);
