\set ON_ERROR_STOP 0
set role authenticated;
set test.uid='00000000-0000-0000-0000-00000000000a';
select public.biz_shop_claim('riverside','biz-city-1') as a_claims;
select public.biz_shop_open('riverside','biz-city-1','veg',0)->>'kind' as opened;
select public.biz_shop_stock('riverside','biz-city-1','carrot',5,13)->'stock' as stock;
select public.biz_shop_stock('riverside','biz-city-1','carrot',-2,13)->>'till' as till_after_npc;
insert into public.biz_shops(room,lot,owner) values('riverside','biz-x','00000000-0000-0000-0000-00000000000a');
select * from public.biz_shops;
set test.uid='00000000-0000-0000-0000-00000000000b';
select public.biz_shop_claim('riverside','biz-city-1') as b_claims_taken;
select lot,nick,kind,stock,prices,till from public.biz_shop_list('riverside');
select public.biz_shop_buy('riverside','biz-city-1','carrot',12) as wrong_price;
select public.biz_shop_buy('riverside','biz-city-1','carrot',13) as buy;
select public.biz_shop_stock('riverside','biz-city-1','carrot',5,1) as b_stock_foreign;
select public.biz_shop_take('riverside','biz-city-1') as b_take_foreign;
set test.uid='00000000-0000-0000-0000-00000000000a';
select public.biz_shop_buy('riverside','biz-city-1','carrot',13) as own_buy;
select public.biz_shop_take('riverside','biz-city-1') as take;
select public.biz_shop_stock('riverside','biz-city-1','carrot',100,13)->'stock' as cap80;
select public.biz_shop_stock('riverside','biz-city-1','bad item',1,13) as bad;
reset role;
-- кошелёк появился
create table public.wallets(user_id uuid primary key, coins bigint not null check(coins>=0));
create function public.wallet_add(p_user uuid,p_delta bigint,p_reason text) returns bigint language plpgsql security definer set search_path='' as $$
declare c bigint; begin
 if not exists(select 1 from public.wallets where user_id=p_user) then raise exception 'нет кошелька'; end if;
 update public.wallets set coins=coins+p_delta where user_id=p_user returning coins into c;
 return c; exception when check_violation then raise exception 'мало монет'; end $$;
revoke all on function public.wallet_add(uuid,bigint,text) from public;
insert into public.wallets values('00000000-0000-0000-0000-00000000000a',0),('00000000-0000-0000-0000-00000000000b',20);
set role authenticated;
set test.uid='00000000-0000-0000-0000-00000000000b';
select public.biz_shop_buy('riverside','biz-city-1','carrot',13)->>'server_paid' as server_buy;
select public.biz_shop_buy('riverside','biz-city-1','carrot',13) as no_money;
set test.uid='00000000-0000-0000-0000-00000000000a';
select public.biz_shop_take('riverside','biz-city-1') as server_take;
reset role;
select * from public.wallets; select lot,stock,till,sold from public.biz_shops;
