-- Прогресс игрока на сервере (walk/progress.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Инструменты, рюкзак, уровень, навыки, задания, куры, трактор, питомцы, крыша и другие записи
-- игры лежат здесь, а не только на устройстве: на новом телефоне всё появится после входа.
-- Чужих данных скрипт не трогает: только создаёт две новые таблицы и две функции.
--
--  * progress_open(сеанс, что_уже_знаю) — при входе. Отдаёт записи, если на сервере они новее.
--    С этого момента сохраняет только этот сеанс: на прежнем устройстве игра покажет «▶ Играть здесь».
--    Раз в сутки складывает копию прогресса в player_progress_old (хранятся 5 последних).
--  * progress_save(сеанс, изменённые, удалённые) — раз в 20 с, только то, что поменялось.

create table if not exists public.player_progress(
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 3000000),
  rev bigint not null default 0,
  session text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.player_progress_old(
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now(),
  rev bigint not null,
  data jsonb not null
);
create index if not exists player_progress_old_user on public.player_progress_old(user_id, at desc);
-- Напрямую таблицы закрыты: только через функции ниже, и каждый видит только своё.
alter table public.player_progress enable row level security;
alter table public.player_progress_old enable row level security;
revoke all on public.player_progress, public.player_progress_old from anon, authenticated;

create or replace function public.progress_open(p_session text, p_known bigint)
returns json
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  p public.player_progress;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_session is null or p_session !~ '^[a-z0-9]{4,40}$' then raise exception 'неверный сеанс'; end if;
  insert into public.player_progress(user_id) values (me) on conflict (user_id) do nothing;
  update public.player_progress set session = p_session where user_id = me returning * into p;
  if p.rev > 0 and not exists(select 1 from public.player_progress_old o
      where o.user_id = me and (o.rev = p.rev or o.at > now() - interval '20 hours')) then
    insert into public.player_progress_old(user_id, rev, data) values (me, p.rev, p.data);
    delete from public.player_progress_old o where o.user_id = me and o.id not in
      (select x.id from public.player_progress_old x where x.user_id = me order by x.id desc limit 5);
  end if;
  return json_build_object('rev', p.rev, 'data', case when p.rev > 0 and p.rev is distinct from p_known then p.data end);
end $$;

create or replace function public.progress_save(p_session text, p_set jsonb, p_del text[])
returns json
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  p public.player_progress;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_set is null or jsonb_typeof(p_set) <> 'object' then raise exception 'неверные записи'; end if;
  if exists(select 1 from jsonb_each(p_set) e
      where e.key !~ '^riverside\.' or length(e.key) > 200 or jsonb_typeof(e.value) <> 'string') then
    raise exception 'неверные записи';
  end if;
  select * into p from public.player_progress where user_id = me for update;
  if not found then raise exception 'сначала вход'; end if;
  if p.session is distinct from p_session then return json_build_object('taken', true); end if;
  update public.player_progress
    set data = (data - coalesce(p_del, '{}'::text[])) || p_set, rev = rev + 1, updated_at = now()
    where user_id = me returning * into p;
  return json_build_object('rev', p.rev);
end $$;

revoke execute on function public.progress_open(text, bigint) from public, anon;
revoke execute on function public.progress_save(text, jsonb, text[]) from public, anon;
grant execute on function public.progress_open(text, bigint) to authenticated;
grant execute on function public.progress_save(text, jsonb, text[]) to authenticated;
