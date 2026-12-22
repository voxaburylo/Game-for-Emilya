-- Общая стройка города (walk/town-build.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Нужен wallet.sql (кошелёк): взнос списывается с монет аккаунта на сервере.
--
-- Как это работает:
--  * Шесть строек по очереди: 1500, 2500, 4000, 6000, 8000, 10 000 ₵. Стройка одна на всех игроков.
--  * town_state() — что построено, сколько собрано и сколько принёс я.
--  * town_give(стройка, монеты) — взнос от 50 ₵. Берёт не больше, чем осталось собрать: лишнее
--    остаётся у игрока. Следующая стройка открывается, только когда предыдущая готова.
--  * Чужие взносы поимённо не показываются: только число строителей.
--  * Старые данные игроков этот файл не меняет.

create table if not exists public.town_builds(
  stage int primary key check (stage between 1 and 6),
  goal bigint not null check (goal > 0),
  paid bigint not null default 0 check (paid >= 0 and paid <= goal),
  done_at timestamptz
);
insert into public.town_builds(stage, goal) values
  (1, 1500), (2, 2500), (3, 4000), (4, 6000), (5, 8000), (6, 10000)
on conflict (stage) do nothing;

create table if not exists public.town_gifts(
  user_id uuid not null references auth.users(id) on delete cascade,
  stage int not null references public.town_builds(stage),
  paid bigint not null default 0 check (paid >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, stage)
);
alter table public.town_builds enable row level security;
alter table public.town_gifts enable row level security;
-- Напрямую таблицы закрыты: только через две функции ниже.
revoke all on public.town_builds from public, anon, authenticated;
revoke all on public.town_gifts from public, anon, authenticated;

create or replace function public.town_state()
returns json
language sql stable security definer set search_path='' as $$
  select json_build_object('builds', coalesce(json_agg(json_build_object(
    'stage', b.stage, 'goal', b.goal, 'paid', b.paid,
    'mine', coalesce((select g.paid from public.town_gifts g where g.stage = b.stage and g.user_id = auth.uid()), 0),
    'people', (select count(*) from public.town_gifts g where g.stage = b.stage and g.paid > 0)
  ) order by b.stage), '[]'::json))
  from public.town_builds b
$$;

create or replace function public.town_give(p_stage int, p_amount bigint)
returns json
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  b public.town_builds;
  took bigint;
  left_coins bigint;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 10000 then raise exception 'неверные числа'; end if;
  -- Замок на строку: два взноса одновременно не соберут больше, чем нужно.
  select * into b from public.town_builds where stage = p_stage for update;
  if not found then raise exception 'нет такой стройки'; end if;
  if exists(select 1 from public.town_builds x where x.stage < p_stage and x.paid < x.goal) then
    raise exception 'сначала предыдущая стройка';
  end if;
  took := least(p_amount, b.goal - b.paid);
  if took <= 0 then raise exception 'уже построено'; end if;
  -- Меньше 50 можно принести, только если столько и осталось собрать.
  if took < 50 and took < b.goal - b.paid then raise exception 'взнос от 50'; end if;
  left_coins := public.wallet_add(me, -took, 'town-build ' || p_stage);
  update public.town_builds set paid = paid + took,
    done_at = case when paid + took >= goal then now() end
  where stage = p_stage;
  insert into public.town_gifts(user_id, stage, paid) values (me, p_stage, took)
  on conflict (user_id, stage) do update set paid = public.town_gifts.paid + excluded.paid, updated_at = now();
  return json_build_object('coins', left_coins, 'took', took, 'state', public.town_state());
end $$;

revoke execute on function public.town_state() from public;
revoke execute on function public.town_give(int, bigint) from public, anon;
grant execute on function public.town_state() to anon, authenticated;
grant execute on function public.town_give(int, bigint) to authenticated;
