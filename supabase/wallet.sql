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
