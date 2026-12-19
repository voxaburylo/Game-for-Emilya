-- Лавки игроков, которые видят все (walk/land.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Участок под бизнес (biz-…) в комнате принадлежит одному игроку. На нём стоит лавка:
-- овощная (veg), рыбная (fish) или ресторан (food). Товар на прилавке и выручка (till)
-- хранятся здесь, чтобы другие игроки видели лавку и могли купить у неё.
-- Писать в таблицу напрямую нельзя: всё меняется только через функции ниже, они проверяют правила.
--
-- Монеты. Если в базе есть кошелёк игрока (public.wallet_add из задачи «Монеты на сервере»
-- и строка в public.wallets), покупка списывает монеты у покупателя на сервере, а «Забрать
-- выручку» кладёт их хозяину на сервере (функции возвращают server_paid=true). Если кошелька
-- ещё нет, монеты по-старому считает устройство игрока (server_paid=false).

create table if not exists public.biz_shops(
  room text not null check (room ~ '^[a-z0-9-]{1,40}$'),
  lot text not null check (lot ~ '^biz-' and char_length(lot) <= 60 and lot !~ '[<>&"''`[:cntrl:]]'),
  owner uuid not null references public.profiles(id) on delete cascade,
  kind text check (kind in ('veg','fish','food')),
  level int not null default 0 check (level between 0 and 2),
  stock jsonb not null default '{}'::jsonb,   -- {товар: штук}
  prices jsonb not null default '{}'::jsonb,  -- {товар: цена одной штуки}
  till int not null default 0 check (till >= 0),
  sold int not null default 0 check (sold >= 0),
  updated_at timestamptz not null default now(),
  primary key(room,lot)
);
create index if not exists biz_shops_owner on public.biz_shops(owner);
alter table public.biz_shops enable row level security;
-- Нет ни одного правила: читать и писать только через функции (security definer).

-- Все лавки комнаты. Выручку видит только хозяин.
create or replace function public.biz_shop_list(p_room text)
returns table(lot text, owner uuid, nick text, kind text, level int, stock jsonb, prices jsonb, till int, sold int)
language sql stable security definer set search_path='' as $$
  select s.lot, s.owner, p.nick, s.kind, s.level, s.stock, s.prices,
         case when s.owner = auth.uid() then s.till else 0 end,
         case when s.owner = auth.uid() then s.sold else 0 end
  from public.biz_shops s join public.profiles p on p.id = s.owner
  where s.room = lower(p_room)
$$;

-- Одна строка лавки для ответа функций (хозяину — с выручкой).
create or replace function public.biz_shop_row(r text, l text)
returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('lot',s.lot,'owner',s.owner,'kind',s.kind,'level',s.level,'stock',s.stock,'prices',s.prices,
    'till',case when s.owner=auth.uid() then s.till else 0 end,'sold',case when s.owner=auth.uid() then s.sold else 0 end)
  from public.biz_shops s where s.room=r and s.lot=l
$$;

-- Есть ли у игрока кошелёк на сервере. Без таблицы wallets просто false.
create or replace function public.biz_wallet_ready(p_user uuid)
returns boolean
language plpgsql stable security definer set search_path='' as $$
declare ok boolean := false;
begin
  if to_regprocedure('public.wallet_add(uuid,bigint,text)') is null or to_regclass('public.wallets') is null then return false; end if;
  execute 'select exists(select 1 from public.wallets where user_id=$1)' into ok using p_user;
  return coalesce(ok,false);
end $$;

-- Занять участок под бизнес. true — участок твой (или уже был твоим), false — занят другим.
create or replace function public.biz_shop_claim(p_room text, p_lot text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); r text := lower(p_room);
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if (select count(*) from public.biz_shops where room=r and owner=me) >= 3
     and not exists(select 1 from public.biz_shops where room=r and lot=p_lot and owner=me) then
    raise exception 'не больше 3 участков под бизнес';
  end if;
  insert into public.biz_shops(room,lot,owner) values(r,p_lot,me) on conflict do nothing;
  return exists(select 1 from public.biz_shops where room=r and lot=p_lot and owner=me);
end $$;

-- Открыть лавку или улучшить её (только хозяин).
create or replace function public.biz_shop_open(p_room text, p_lot text, p_kind text, p_level int)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); r text := lower(p_room);
begin
  update public.biz_shops set kind=p_kind, level=greatest(0,least(2,p_level)), updated_at=now()
   where room=r and lot=p_lot and owner=me;
  if not found then raise exception 'это не твой участок'; end if;
  return public.biz_shop_row(r,p_lot);
end $$;

-- Хозяин меняет товар на прилавке.
--  p_delta > 0: выложил из рюкзака (цена p_price за штуку — её видят покупатели-игроки);
--  p_delta < 0: товар купили жители города (касса + цена за каждую проданную штуку).
create or replace function public.biz_shop_stock(p_room text, p_lot text, p_item text, p_delta int, p_price int)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); r text := lower(p_room); s public.biz_shops; have int; total int; n int; price int;
begin
  if p_item !~ '^[A-Za-z]{1,30}$' then raise exception 'нет такого товара'; end if;
  price := greatest(1,least(500,coalesce(p_price,1)));
  select * into s from public.biz_shops where room=r and lot=p_lot and owner=me for update;
  if not found then raise exception 'это не твоя лавка'; end if;
  have := coalesce((s.stock->>p_item)::int,0);
  if p_delta > 0 then
    select coalesce(sum(v::int),0) into total from jsonb_each_text(s.stock) as e(k,v);
    n := least(p_delta, 80 - total);
    if n <= 0 then return public.biz_shop_row(r,p_lot); end if;
    update public.biz_shops set stock=jsonb_set(stock,array[p_item],to_jsonb(have+n)),
      prices=jsonb_set(prices,array[p_item],to_jsonb(price)), updated_at=now() where room=r and lot=p_lot;
  elsif p_delta < 0 then
    n := least(-p_delta, have);
    if n <= 0 then return public.biz_shop_row(r,p_lot); end if;
    update public.biz_shops set
      stock=case when have-n>0 then jsonb_set(stock,array[p_item],to_jsonb(have-n)) else stock-p_item end,
      till=till+n*price, sold=sold+n, updated_at=now() where room=r and lot=p_lot;
  end if;
  return public.biz_shop_row(r,p_lot);
end $$;

-- Хозяин забирает выручку. Возвращает {n, server_paid}.
create or replace function public.biz_shop_take(p_room text, p_lot text)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); r text := lower(p_room); n int; paid boolean;
begin
  select till into n from public.biz_shops where room=r and lot=p_lot and owner=me for update;
  if not found then raise exception 'это не твоя лавка'; end if;
  if n <= 0 then return jsonb_build_object('n',0,'server_paid',false); end if;
  paid := public.biz_wallet_ready(me);
  if paid then execute 'select public.wallet_add($1,$2,$3)' using me, n::bigint, 'shop-till'; end if;
  update public.biz_shops set till=0, updated_at=now() where room=r and lot=p_lot;
  return jsonb_build_object('n',n,'server_paid',paid);
end $$;

-- Игрок покупает одну вещь в чужой лавке по цене p_price (если цена успела измениться — отказ).
-- Возвращает {price, server_paid, shop}.
create or replace function public.biz_shop_buy(p_room text, p_lot text, p_item text, p_price int)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); r text := lower(p_room); s public.biz_shops; have int; price int; paid boolean;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  select * into s from public.biz_shops where room=r and lot=p_lot for update;
  if not found or s.kind is null then raise exception 'лавки уже нет'; end if;
  if s.owner = me then raise exception 'это твоя лавка'; end if;
  if exists(select 1 from public.blocks where (blocker=s.owner and blocked=me) or (blocker=me and blocked=s.owner)) then
    raise exception 'нельзя';
  end if;
  have := coalesce((s.stock->>p_item)::int,0);
  if have <= 0 then raise exception 'товар закончился'; end if;
  price := coalesce((s.prices->>p_item)::int,0);
  if price <= 0 or price <> p_price then raise exception 'цена изменилась'; end if;
  paid := public.biz_wallet_ready(me);
  if paid then execute 'select public.wallet_add($1,$2,$3)' using me, -price::bigint, 'shop-buy'; end if;
  update public.biz_shops set
    stock=case when have>1 then jsonb_set(stock,array[p_item],to_jsonb(have-1)) else stock-p_item end,
    till=till+price, sold=sold+1, updated_at=now() where room=r and lot=p_lot;
  return jsonb_build_object('price',price,'server_paid',paid,'shop',public.biz_shop_row(r,p_lot));
end $$;

revoke all on function public.biz_shop_row(text,text) from public, anon, authenticated;
revoke all on function public.biz_wallet_ready(uuid) from public, anon, authenticated;
revoke all on function public.biz_shop_claim(text,text) from public, anon;
revoke all on function public.biz_shop_open(text,text,text,int) from public, anon;
revoke all on function public.biz_shop_stock(text,text,text,int,int) from public, anon;
revoke all on function public.biz_shop_take(text,text) from public, anon;
revoke all on function public.biz_shop_buy(text,text,text,int) from public, anon;
grant execute on function public.biz_shop_list(text) to anon, authenticated;
grant execute on function public.biz_shop_claim(text,text) to authenticated;
grant execute on function public.biz_shop_open(text,text,text,int) to authenticated;
grant execute on function public.biz_shop_stock(text,text,text,int,int) to authenticated;
grant execute on function public.biz_shop_take(text,text) to authenticated;
grant execute on function public.biz_shop_buy(text,text,text,int) to authenticated;
