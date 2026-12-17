-- Админ-меню «Игроки» (walk/account-access.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Скрипт можно запускать повторно. Нужны: profiles (accounts-part1.sql), home_plots (home-plots.sql),
-- city_devs (city-layout.sql). Админ = аккаунт из таблицы city_devs (тот же, кто строит город).
-- Что умеет: список всех игроков (когда были в игре, какие участки), новый пароль, новый ник,
-- освободить участки, закрыть/открыть вход. Всё проверяется здесь, на сервере.

create or replace function public.admin_me()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(select 1 from public.city_devs d where d.user_id=auth.uid())
$$;

-- Внутренняя проверка: не админ — ошибка.
create or replace function public.admin_guard()
returns uuid language plpgsql stable security definer set search_path='' as $$
begin
  if not public.admin_me() then raise exception 'нет прав' using errcode='42501'; end if;
  return auth.uid();
end $$;

-- «Был в игре»: самое позднее из входа по паролю и обновления сеанса (игра обновляет его примерно раз в час).
create or replace function public.admin_players()
returns table(id uuid, nick text, created timestamptz, last_seen timestamptz, plots text[], blocked boolean, admin boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  perform public.admin_guard();
  return query
  select p.id, p.nick, p.created_at,
    greatest(u.last_sign_in_at, (select max(s.updated_at) from auth.sessions s where s.user_id=p.id)),
    coalesce((select array_agg(h.room||':'||h.plot order by h.plot) from public.home_plots h where h.owner=p.id), '{}'),
    coalesce(u.banned_until > now(), false),
    exists(select 1 from public.city_devs d where d.user_id=p.id)
  from public.profiles p join auth.users u on u.id=p.id
  order by 4 asc nulls first;
end $$;

-- Другого админа менять нельзя (себя можно).
create or replace function public.admin_target(p_id uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if not exists(select 1 from public.profiles where id=p_id) then raise exception 'нет такого игрока'; end if;
  if p_id<>auth.uid() and exists(select 1 from public.city_devs where user_id=p_id) then
    raise exception 'это другой админ';
  end if;
end $$;

create or replace function public.admin_set_password(p_id uuid, p_password text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_guard(); perform public.admin_target(p_id);
  if char_length(trim(p_password))<6 or octet_length(p_password)>72 then raise exception 'пароль: от 6 знаков'; end if;
  update auth.users set encrypted_password=extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at=now()
  where id=p_id;
  return found;
end $$;

-- Вход идёт по выдуманной почте p<sha256(ник)[:32]>@players.riverside-game.app (account.js mailFor),
-- поэтому при новом нике меняем и почту — иначе игрок не войдёт с новым ником.
create or replace function public.admin_rename(p_id uuid, p_nick text)
returns text language plpgsql security definer set search_path='' as $$
declare n text := regexp_replace(trim(coalesce(p_nick,'')), '\s+', ' ', 'g'); mail text;
begin
  perform public.admin_guard(); perform public.admin_target(p_id);
  if char_length(n) not between 2 and 16 or n ~ '[<>&"''`[:cntrl:]]' then raise exception 'ник: 2–16 знаков, без <>&"'; end if;
  if exists(select 1 from public.profiles where nick_key=lower(n) and id<>p_id) then raise exception 'такой ник уже есть'; end if;
  mail := 'p'||left(encode(extensions.digest(convert_to(lower(n),'UTF8'),'sha256'),'hex'),32)||'@players.riverside-game.app';
  update public.profiles set nick=n where id=p_id;
  update auth.users set email=mail,
    raw_user_meta_data=coalesce(raw_user_meta_data,'{}'::jsonb)||jsonb_build_object('nick',n), updated_at=now()
  where id=p_id;
  update auth.identities set identity_data=identity_data||jsonb_build_object('email',mail), updated_at=now()
  where user_id=p_id and provider='email';
  return n;
end $$;

-- Освободить участки игрока: все (p_plot = null) или один ('home-2-0').
create or replace function public.admin_free_plots(p_id uuid, p_plot text default null)
returns int language plpgsql security definer set search_path='' as $$
declare k int;
begin
  perform public.admin_guard(); perform public.admin_target(p_id);
  delete from public.home_plots where owner=p_id and (p_plot is null or plot=p_plot);
  get diagnostics k = row_count;
  return k;
end $$;

-- Закрыть вход (и выкинуть из игры при следующем обновлении сеанса) или открыть.
create or replace function public.admin_block(p_id uuid, p_on boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  perform public.admin_guard(); perform public.admin_target(p_id);
  if p_id=auth.uid() then raise exception 'себя закрыть нельзя'; end if;
  update auth.users set banned_until=case when p_on then 'infinity'::timestamptz else null end, updated_at=now() where id=p_id;
  if p_on then delete from auth.sessions where user_id=p_id; end if;
  return p_on;
end $$;

revoke all on function public.admin_guard(), public.admin_target(uuid) from public, anon, authenticated;
revoke all on function public.admin_players(), public.admin_set_password(uuid,text), public.admin_rename(uuid,text),
  public.admin_free_plots(uuid,text), public.admin_block(uuid,boolean) from public, anon;
grant execute on function public.admin_me(), public.admin_players(), public.admin_set_password(uuid,text),
  public.admin_rename(uuid,text), public.admin_free_plots(uuid,text), public.admin_block(uuid,boolean) to authenticated;
