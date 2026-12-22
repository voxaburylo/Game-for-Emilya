-- Кошелёк игрока на сервере (walk/wallet.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Монеты аккаунта хранятся здесь, а не только на устройстве: не пропадут при смене
-- телефона или очистке браузера, и их нельзя просто «нарисовать» в localStorage.
--
-- Как это работает:
--  * wallet_open(монеты_на_устройстве, можно_перенести) — при входе. Если кошелька ещё нет,
--    создаёт его: переносит монеты с устройства (один раз на устройство, не больше 100 000),
--    иначе даёт стартовые 300. Если кошелёк есть — просто отдаёт баланс сервера.
--  * wallet_sync(база, сейчас) — игра каждые ~15 с говорит «было base, стало coins».
--    Сервер прибавляет РАЗНИЦУ к своему балансу (так два устройства не затирают друг друга).
--    Трата проходит всегда (но не ниже 0). Заработок — не быстрее «копилки скорости»:
--    200 ₵ в минуту, копится до 8000 (хватает на продажу урожая или доход бизнеса за ночь).
--    Лишнее отбрасывается и пишется в журнал wallet_log.
--  * wallet_add(игрок, сумма, причина) — только для других серверных функций (покупка в
--    чужой лавке и т.п.). Без ограничения скорости; при нехватке денег — ошибка.

create table if not exists public.wallets(
  user_id uuid primary key references auth.users(id) on delete cascade,
  coins bigint not null default 300 check (coins >= 0),
  earn_room numeric not null default 2000,
  refreshed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.wallets enable row level security;
drop policy if exists "own wallet" on public.wallets;
create policy "own wallet" on public.wallets for select to authenticated using (user_id = auth.uid());
revoke all on public.wallets from anon, authenticated;
grant select on public.wallets to authenticated;

create table if not exists public.wallet_log(
  id bigserial primary key,
  user_id uuid not null,
  at timestamptz not null default now(),
  kind text not null,
  before bigint,
  asked bigint,
  after bigint,
  note text
);
create index if not exists wallet_log_user on public.wallet_log(user_id, at desc);
alter table public.wallet_log enable row level security;
revoke all on public.wallet_log from anon, authenticated;

create or replace function public.wallet_open(p_device bigint, p_claim boolean)
returns json
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  w public.wallets;
  start bigint;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  select * into w from public.wallets where user_id = me;
  if found then return json_build_object('coins', w.coins, 'created', false); end if;
  start := case when p_claim then least(greatest(coalesce(p_device, 300), 0), 100000) else 300 end;
  insert into public.wallets(user_id, coins) values (me, start) on conflict (user_id) do nothing;
  if found then
    insert into public.wallet_log(user_id, kind, before, asked, after, note)
    values (me, 'open', null, p_device, start, case when p_claim then 'перенос с устройства' else 'старт' end);
  end if;
  select * into w from public.wallets where user_id = me;
  return json_build_object('coins', w.coins, 'created', true);
end $$;

create or replace function public.wallet_sync(p_base bigint, p_coins bigint)
returns json
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  w public.wallets;
  delta bigint;
  room numeric;
  took bigint;
  next bigint;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_base is null or p_coins is null or p_base < 0 or p_coins < 0 then raise exception 'неверные числа'; end if;
  select * into w from public.wallets where user_id = me for update;
  if not found then raise exception 'нет кошелька'; end if;
  delta := p_coins - p_base;
  if delta = 0 then return json_build_object('coins', w.coins, 'cut', 0); end if;
  room := least(8000, w.earn_room + 200 * extract(epoch from (now() - w.refreshed_at)) / 60);
  if delta > 0 then
    took := least(delta, floor(room)::bigint);
    room := room - took;
  else
    took := delta;
  end if;
  next := greatest(0, w.coins + took);
  update public.wallets set coins = next, earn_room = room, refreshed_at = now(), updated_at = now()
  where user_id = me;
  if took < delta or abs(delta) >= 1000 then
    insert into public.wallet_log(user_id, kind, before, asked, after, note)
    values (me, 'sync', w.coins, delta, next, case when took < delta then 'срезано: слишком быстро' else 'крупная сумма' end);
  end if;
  return json_build_object('coins', next, 'cut', delta - took);
end $$;

-- Для других серверных функций (покупка у чужой лавки и т.п.). Игре напрямую недоступна.
create or replace function public.wallet_add(p_user uuid, p_delta bigint, p_reason text)
returns bigint
language plpgsql security definer set search_path='' as $$
declare
  w public.wallets;
begin
  select * into w from public.wallets where user_id = p_user for update;
  if not found then raise exception 'нет кошелька'; end if;
  if w.coins + p_delta < 0 then raise exception 'мало монет'; end if;
  update public.wallets set coins = w.coins + p_delta, updated_at = now() where user_id = p_user;
  insert into public.wallet_log(user_id, kind, before, asked, after, note)
  values (p_user, 'add', w.coins, p_delta, w.coins + p_delta, left(p_reason, 80));
  return w.coins + p_delta;
end $$;

revoke execute on function public.wallet_open(bigint, boolean) from public, anon;
revoke execute on function public.wallet_sync(bigint, bigint) from public, anon;
revoke execute on function public.wallet_add(uuid, bigint, text) from public, anon, authenticated;
grant execute on function public.wallet_open(bigint, boolean) to authenticated;
grant execute on function public.wallet_sync(bigint, bigint) to authenticated;

-- ===== Копилка на сервере (21.12) =====
-- Раньше копилка жила только на устройстве (riverside.walk.economy.v1): второй аккаунт на том же
-- планшете видел чужую копилку, а на другом телефоне она была пустой. Проценты считались по часам
-- телефона, и их можно было «накрутить», переводя дату вперёд.
-- Теперь копилка лежит рядом с монетами аккаунта, а проценты считает сервер по своему времени (Киев):
--  * wallet_piggy(перевод, копилка_устройства) — одним шагом и обновляет проценты, и переносит деньги.
--    перевод > 0 — из кошелька в копилку, < 0 — из копилки в кошелёк, 0 — просто узнать баланс.
--    копилка_устройства переносится один раз на аккаунт (первый вызов), не больше 100 000.
--  * Проценты: +3% в день на первые 2000 ₵, не больше чем за 3 дня подряд — как было в игре.
alter table public.wallets add column if not exists piggy bigint not null default 0 check (piggy >= 0);
alter table public.wallets add column if not exists piggy_day date;
alter table public.wallets add column if not exists piggy_claimed boolean not null default false;

create or replace function public.wallet_piggy(p_move bigint, p_claim bigint)
returns json
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  w public.wallets;
  today date := (now() at time zone 'Europe/Kyiv')::date;
  days int;
  g bigint;
  grew bigint := 0;
  claimed bigint := 0;
  v_coins bigint;
  v_piggy bigint;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_move is null or abs(p_move) > 10000000 or coalesce(p_claim, 0) < 0 then raise exception 'неверные числа'; end if;
  select * into w from public.wallets where user_id = me for update;
  if not found then raise exception 'нет кошелька'; end if;
  v_coins := w.coins; v_piggy := w.piggy;
  -- Проценты за прошедшие дни (по часам сервера, перевод даты в телефоне ничего не даёт).
  if w.piggy_day is not null and v_piggy > 0 then
    days := least(3, greatest(0, today - w.piggy_day));
    for i in 1..days loop
      -- Не меньше ₵ 1 в день: и маленькая копилка должна расти.
      g := greatest(1, floor(least(v_piggy, 2000) * 0.03));
      v_piggy := v_piggy + g; grew := grew + g;
    end loop;
  end if;
  -- Копилка с устройства — один раз на аккаунт.
  if not w.piggy_claimed then
    claimed := least(coalesce(p_claim, 0), 100000);
    v_piggy := v_piggy + claimed;
  end if;
  if p_move > 0 then
    if v_coins < p_move then raise exception 'мало монет'; end if;
    v_coins := v_coins - p_move; v_piggy := v_piggy + p_move;
  elsif p_move < 0 then
    if v_piggy < -p_move then raise exception 'мало в копилке'; end if;
    v_piggy := v_piggy + p_move; v_coins := v_coins - p_move;
  end if;
  update public.wallets set coins = v_coins, piggy = v_piggy, piggy_day = today,
    piggy_claimed = true, updated_at = now()
  where user_id = me;
  if p_move <> 0 or claimed > 0 or grew > 0 then
    insert into public.wallet_log(user_id, kind, before, asked, after, note)
    values (me, 'piggy', w.piggy, p_move, v_piggy,
      concat_ws(' · ', case when claimed > 0 then 'перенос с устройства ' || claimed end,
                       case when grew > 0 then 'проценты ' || grew end));
  end if;
  return json_build_object('coins', v_coins, 'piggy', v_piggy, 'grew', grew);
end $$;

revoke execute on function public.wallet_piggy(bigint, bigint) from public, anon;
grant execute on function public.wallet_piggy(bigint, bigint) to authenticated;
