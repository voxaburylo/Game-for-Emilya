-- Город, который строит владелец в режиме разработчика (voxel-field/walk/city-editor.js).
-- city_layout: один ряд с городом (список вещей), его читают все игроки.
-- city_secret: хеш пароля разработчика (bcrypt). Прочитать его нельзя никому: правил нет.
-- Поменять город можно только функцией save_city_layout с верным паролем.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.city_layout(
    id int primary key default 1 check (id=1),
    data jsonb not null,
    updated_at timestamptz not null default now()
);
alter table public.city_layout enable row level security;
drop policy if exists "anyone can read the city" on public.city_layout;
create policy "anyone can read the city" on public.city_layout for select using (true);

create table if not exists public.city_secret(
    id int primary key default 1 check (id=1),
    hash text not null
);
alter table public.city_secret enable row level security;

create or replace function public.city_dev_check(code text) returns boolean
language sql security definer set search_path='' stable as $$
    select exists(select 1 from public.city_secret s where s.hash=extensions.crypt(coalesce(code,''),s.hash));
$$;

-- Аккаунты строителей: войдя под таким ником, можно строить без пароля разработчика.
create table if not exists public.city_devs(user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.city_devs enable row level security;
create or replace function public.city_dev_me() returns boolean
language sql security definer set search_path='' stable as $$
    select auth.uid() is not null and exists(select 1 from public.city_devs d where d.user_id=auth.uid());
$$;
revoke all on function public.city_dev_me() from public;
grant execute on function public.city_dev_me() to anon,authenticated;

create or replace function public.save_city_layout(code text,layout jsonb) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare t timestamptz;
begin
    if not (public.city_dev_check(code) or public.city_dev_me()) then raise exception 'wrong code'; end if;
    if jsonb_typeof(layout->'items')<>'array' or pg_column_size(layout)>3000000 then raise exception 'bad layout'; end if;
    insert into public.city_layout(id,data,updated_at) values(1,layout,now())
        on conflict(id) do update set data=excluded.data,updated_at=excluded.updated_at
        returning updated_at into t;
    return t;
end $$;

revoke all on function public.city_dev_check(text) from public;
revoke all on function public.save_city_layout(text,jsonb) from public;
grant execute on function public.city_dev_check(text) to anon,authenticated;
grant execute on function public.save_city_layout(text,jsonb) to anon,authenticated;

-- Игроки с открытой игрой видят новый город сразу.
do $$ begin
    alter publication supabase_realtime add table public.city_layout;
exception when duplicate_object then null; end $$;

-- Смена пароля прямо в игре (⋯ → Сменить пароль): нужен старый пароль.
create or replace function public.change_city_secret(old_code text,new_code text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not public.city_dev_check(old_code) then raise exception 'wrong code'; end if;
  if length(coalesce(new_code,''))<6 then raise exception 'short code'; end if;
  update public.city_secret set hash=extensions.crypt(new_code,extensions.gen_salt('bf',10)) where id=1;
  return true;
end $$;
revoke all on function public.change_city_secret(text,text) from public;
grant execute on function public.change_city_secret(text,text) to anon,authenticated;

-- Сделать аккаунт строителем (ник как в игре):
-- insert into public.city_devs select id from public.profiles where nick_key=lower('НИК') on conflict do nothing;

-- Пароль задаётся отдельно (в репозитории его нет):
-- insert into public.city_secret(id,hash) values(1,extensions.crypt('ПАРОЛЬ',extensions.gen_salt('bf',10)))
--     on conflict(id) do update set hash=excluded.hash;
