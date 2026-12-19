-- Заглушки того, что в Supabase есть само: роли, auth.uid(), профили, блокировки.
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
grant usage on schema auth to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
create table public.profiles(id uuid primary key references auth.users(id), nick text);
create table public.blocks(blocker uuid, blocked uuid);
insert into auth.users values('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b');
insert into public.profiles values('00000000-0000-0000-0000-00000000000a','Аня'),('00000000-0000-0000-0000-00000000000b','Боря');
