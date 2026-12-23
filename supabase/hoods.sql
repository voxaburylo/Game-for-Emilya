-- Районы домов и сохранение домов без потерь (walk/hood.js, walk/homestead.js, walk/net.js).
-- Вставить целиком в Supabase → SQL Editor → Run. Нужны: accounts-part1.sql, home-plots.sql,
-- home-plots-districts.sql. Можно запускать повторно. Всё идёт одной транзакцией: при любой
-- ошибке база остаётся прежней.
--
-- 1. РАЙОНЫ. Участков в одной комнате 44. Теперь комнат много: riverside (все нынешние дома
--    остаются в нём как были), riverside-2, riverside-3… Район закреплён за аккаунтом навсегда.
--    Новичков кладём в самый старый район, где занято меньше 28 участков из 44. Остальные 16 —
--    запас: докупить соседний участок (до 4 на игрока) и поселиться рядом с другом.
-- 2. ДОМА. Раньше дом всех 44 хозяев лежал одним куском (world_state), и каждый сохраняющий
--    переписывал его целиком. Теперь у каждого участка своя строка house_parts. Хозяин меняет
--    только свои участки, соседи дочитывают только то, что изменилось.
-- 3. СТАРАЯ ВЕРСИЯ ИГРЫ (открытая вкладка, старое приложение) работает как раньше: читает
--    world_state, и он всегда свежий. Когда она пишет world_state целиком, триггер берёт из
--    присланного только участки самого игрока, а чужие оставляет как есть.
--
-- КАК ВЕРНУТЬ НАЗАД (дома не теряются, world_state всё время полный):
--    drop trigger if exists world_state_parts on public.world_state;
--    drop function if exists public.house_save(text,jsonb,jsonb,bigint), public.house_read(text,jsonb,text[]);
--    После этого и новая, и старая игра снова работают с world_state. Районы riverside-2… новая
--    игра тоже читает из world_state, поэтому перед откатом перелейте их:
--    select public.house_mirror(room, true) from public.home_hoods;
--    Копия до переноса лежит в world_state_before_parts.

begin;

-- ---------- участки: те же границы, что в walk/homestead.js (проверяет voxel-field/tests/hoods.test.js) ----------
create table if not exists public.home_lots(
  plot text primary key,
  x0 int not null, x1 int not null, z0 int not null, z1 int not null
);
insert into public.home_lots(plot,x0,x1,z0,z1)
  select 'home-'||c||'-'||r, xs[c+1], case when c<3 then xs[c+2]-1 else xs[5] end,
         zs[r+1], case when r<2 then zs[r+2]-1 else zs[4] end
  from (values(array[-75,-50,-25,8,35], array[19,52,86,118])) v(xs,zs), generate_series(0,3) c, generate_series(0,2) r
  union all
  select e.id||'-'||c||'-'||r, e.x0+30*c, e.x0+30*c+29, e.z0+30*r, e.z0+30*r+29
  from (values('d1',7,-293),('d2',-149,228),('d3',241,-59),('d4',198,117),
              ('d5',23,250),('d6',-286,-42),('d7',-93,-150),('d8',12,-93)) e(id,x0,z0),
       generate_series(0,1) c, generate_series(0,1) r
on conflict (plot) do update set x0=excluded.x0, x1=excluded.x1, z0=excluded.z0, z1=excluded.z1;

-- ---------- районы ----------
create table if not exists public.home_hoods(
  room text primary key check (room ~ '^riverside(-[1-9][0-9]{0,5})?$'),
  n int not null unique check (n > 0),
  created_at timestamptz not null default now()
);
insert into public.home_hoods(room,n) values('riverside',1) on conflict do nothing;

create table if not exists public.home_members(
  owner uuid primary key references public.profiles(id) on delete cascade,
  room text not null references public.home_hoods(room),
  at timestamptz not null default now()
);
create index if not exists home_members_room on public.home_members(room);
insert into public.home_members(owner,room)
  select distinct on (h.owner) h.owner, h.room from public.home_plots h
  join public.home_hoods w on w.room=h.room order by h.owner, w.n
on conflict do nothing;

-- Занято в районе: участки с хозяевами и места, которые держим новичкам (сутки), пока они выбирают.
create or replace function public.hood_load(p_room text) returns int
language sql stable security definer set search_path='' as $$
  select ((select count(*) from public.home_plots h where h.room=p_room)
        + (select count(*) from public.home_members m where m.room=p_room and m.at > now()-interval '1 day'
             and m.owner is distinct from auth.uid()
             and not exists(select 1 from public.home_plots h where h.room=p_room and h.owner=m.owner)))::int
$$;

-- Мой район. Зовёт игра при входе. p_room — район из ссылки-приглашения, p_friend — «рядом с другом»,
-- p_want — участки, на которых гость уже построил дом (ищем район, где они свободны).
create or replace function public.hood_join(p_room text default null, p_want text[] default '{}', p_friend uuid default null)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  asked text := lower(p_room);
  want text[] := (select coalesce(array_agg(plot),'{}') from public.home_lots where plot = any(coalesce(p_want,'{}')));
  r text; k int;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  -- Есть участок — район уже навсегда (если вдруг в двух, то самый старый район).
  select h.room, count(*) over (partition by h.room) into r, k
    from public.home_plots h join public.home_hoods w on w.room=h.room
    where h.owner=me order by w.n limit 1;
  if r is not null then
    insert into public.home_members(owner,room) values(me,r)
      on conflict (owner) do update set room=excluded.room where public.home_members.room<>excluded.room;
    return jsonb_build_object('room',r,'plots',k);
  end if;
  -- Новички встают в очередь: сто одновременных регистраций считают места по одному.
  perform pg_advisory_xact_lock(74210001);
  if p_friend is not null then
    select h.room into r from public.home_plots h
      join public.home_hoods w on w.room=h.room
      join public.friendships f on f.a=least(me,p_friend) and f.b=greatest(me,p_friend) and f.status='accepted'
      where h.owner=p_friend order by w.n limit 1;
    if r is not null and public.hood_load(r) >= 44 then r := null; end if;
  end if;
  if r is null and asked is not null and exists(select 1 from public.home_hoods where room=asked)
     and public.hood_load(asked) < 44 then r := asked; end if;
  if r is null then   -- уже назначенный район, если там ещё есть место
    select m.room into r from public.home_members m where m.owner=me;
    if r is not null and (public.hood_load(r) >= 44 or cardinality(want)>0 and exists(
        select 1 from public.home_plots h where h.room=r and h.plot=any(want))) then r := null; end if;
  end if;
  if r is null and cardinality(want)>0 then
    select w.room into r from public.home_hoods w
      where not exists(select 1 from public.home_plots h where h.room=w.room and h.plot=any(want))
        and public.hood_load(w.room) < 40 order by w.n limit 1;
  end if;
  if r is null then
    select w.room into r from public.home_hoods w where public.hood_load(w.room) < 28 order by w.n limit 1;
  end if;
  if r is null then
    select coalesce(max(n),1)+1 into k from public.home_hoods;
    r := 'riverside-'||k;
    insert into public.home_hoods(room,n) values(r,k);
  end if;
  insert into public.home_members(owner,room) values(me,r)
    on conflict (owner) do update set room=excluded.room, at=now();
  return jsonb_build_object('room',r,'plots',0);
end $$;

-- Где живут мои друзья: район, их участки и сколько там свободных мест.
create or replace function public.home_friend_list()
returns table(friend uuid, nick text, room text, plots text[], free int)
language sql stable security definer set search_path='' as $$
  select h.owner, p.nick, h.room, array_agg(h.plot order by h.claimed_at, h.plot),
         greatest(0, 44-public.hood_load(h.room))
  from public.friendships f
  join public.home_plots h on h.owner = case when f.a=auth.uid() then f.b else f.a end
  join public.home_hoods w on w.room=h.room
  join public.profiles p on p.id=h.owner
  where f.status='accepted' and auth.uid() in (f.a,f.b)
  group by h.owner, p.nick, h.room, w.n order by w.n
$$;

-- Занять участок. Имя и ответ прежние, поэтому старая версия игры работает. Новое: дом только
-- в одном районе, и нет гонки, когда один игрок жмёт с двух устройств.
create or replace function public.claim_home_plot(p_room text, p_plot text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  r text := lower(p_room);
  hood boolean := lower(p_room) ~ '^riverside(-[0-9]+)?$';
  mine int;
  g text; c int; w int;
begin
  if me is null then raise exception 'нужен аккаунт'; end if;
  if p_plot !~ '^(home-[0-3]-[0-2]|d[1-8]-[0-1]-[0-1])$' then raise exception 'нет такого участка'; end if;
  perform pg_advisory_xact_lock(74210002, hashtext(me::text));
  if hood and not exists(select 1 from public.home_hoods where room=r) then raise exception 'нет такого района'; end if;
  if exists(select 1 from public.home_plots where room=r and plot=p_plot) then
    return exists(select 1 from public.home_plots where room=r and plot=p_plot and owner=me);
  end if;
  if hood and exists(select 1 from public.home_plots h join public.home_hoods x on x.room=h.room
      where h.owner=me and h.room<>r) and not exists(select 1 from public.home_plots where room=r and owner=me) then
    raise exception 'твой дом в другом районе';
  end if;
  select count(*) into mine from public.home_plots where room=r and owner=me;
  if mine >= 4 then raise exception 'не больше 4 участков'; end if;
  if mine > 0 then
    g := split_part(p_plot,'-',1); c := split_part(p_plot,'-',2)::int; w := split_part(p_plot,'-',3)::int;
    if not exists(select 1 from public.home_plots where room=r and owner=me
        and split_part(plot,'-',1)=g
        and abs(split_part(plot,'-',2)::int-c)+abs(split_part(plot,'-',3)::int-w)=1) then
      raise exception 'докупать можно только соседний участок';
    end if;
  end if;
  insert into public.home_plots(room,plot,owner) values(r,p_plot,me) on conflict do nothing;
  if not exists(select 1 from public.home_plots where room=r and plot=p_plot and owner=me) then return false; end if;
  if hood then
    insert into public.home_members(owner,room) values(me,r)
      on conflict (owner) do update set room=excluded.room where public.home_members.room<>excluded.room;
  end if;
  return true;
end $$;

-- ---------- дома: строка на участок ----------
-- part: id участка или 'land' — ничья земля комнаты (дорожки и прочее вне участков).
create sequence if not exists public.house_rev;
create table if not exists public.house_parts(
  room text not null check (room ~ '^[a-z0-9-]{1,40}$'),
  part text not null,
  data jsonb not null check (jsonb_typeof(data)='object'),
  rev bigint not null default nextval('public.house_rev'),
  author uuid,
  updated_at timestamptz not null default now(),
  primary key(room,part)
);

-- Разложить дом на вещи и найти, на каком участке каждая. Правило то же, что в net.js where():
-- место округляется; стена — край между двумя клетками, a — её клетка, b — клетка по другую сторону.
create or replace function public.house_items(p jsonb)
returns table(kind text, ord bigint, item jsonb, cx numeric, cz numeric, a text, b text)
language sql stable set search_path='' as $$
  with e as materialized (
    select k.kind, i.ord, i.item,
      case when jsonb_typeof(i.item->'x')='number' then floor((i.item->>'x')::numeric+0.5) end cx,
      case when jsonb_typeof(i.item->'z')='number' then floor((i.item->>'z')::numeric+0.5) end cz,
      case when k.kind='walls' then i.item->>'axis' end axis
    from (values('landscape'),('walls'),('furniture'),('orchard'),('beds')) k(kind)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(p->k.kind)='array' then p->k.kind else '[]'::jsonb end)
      with ordinality i(item,ord))
  select e.kind, e.ord, e.item, e.cx, e.cz, la.plot, lb.plot from e
  left join public.home_lots la on e.cx between la.x0 and la.x1 and e.cz between la.z0 and la.z1
  left join public.home_lots lb on e.axis in ('x','z')
    and e.cx - (e.axis='z')::int between lb.x0 and lb.x1 and e.cz - (e.axis='x')::int between lb.z0 and lb.z1
$$;

-- Весь дом комнаты → части. Стена на границе двух участков идёт туда, где под ней фундамент.
-- Неизвестные поля верхнего уровня остаются в 'land', ничего не выбрасываем.
create or replace function public.house_split(p jsonb)
returns table(part text, data jsonb)
language sql stable set search_path='' as $$
  with i as materialized (select * from public.house_items(p)),
  f as materialized (select distinct cx, cz from i where kind='landscape' and item->>'type'='foundation'),
  s as (select i.kind, i.ord, i.item, case
      when i.a is null then coalesce(i.b,'land')
      when i.b is null or i.a=i.b then i.a
      when exists(select 1 from f where f.cx=i.cx and f.cz=i.cz) then i.a
      when exists(select 1 from f where f.cx=i.cx-(i.item->>'axis'='z')::int and f.cz=i.cz-(i.item->>'axis'='x')::int) then i.b
      else i.a end part from i),
  k as (select s.part, s.kind, jsonb_agg(s.item order by s.ord) list from s group by 1,2)
  select x.part, case when x.part='land' then
      coalesce(p,'{}'::jsonb)-array['landscape','walls','furniture','orchard','beds'] else '{}'::jsonb end || x.data
  from (select k.part, jsonb_object_agg(k.kind,k.list) data from k group by 1
        union all select 'land','{}'::jsonb where not exists(select 1 from k where k.part='land')) x
$$;

-- Части → весь дом, каким его ждёт старая версия игры.
create or replace function public.house_whole(p_room text)
returns jsonb
language sql volatile security definer set search_path='' as $$
  select coalesce((select h.data-array['landscape','walls','furniture','orchard','beds']
                   from public.house_parts h where h.room=p_room and h.part='land'),'{}'::jsonb)
    || (select jsonb_object_agg(k.kind, coalesce((
          select jsonb_agg(i.item order by h.part, i.ord) from public.house_parts h
          cross join lateral jsonb_array_elements(coalesce(h.data->k.kind,'[]'::jsonb)) with ordinality i(item,ord)
          where h.room=p_room),'[]'::jsonb))
        from (values('landscape'),('walls'),('furniture'),('orchard'),('beds')) k(kind))
$$;

-- Записать часть. Возвращает новый номер (или прежний, если ничего не поменялось).
create or replace function public.house_put(p_room text, p_part text, p_data jsonb, p_by uuid)
returns bigint
language plpgsql security definer set search_path='' as $$
declare n bigint;
begin
  if octet_length(p_data::text) > 2000000 then raise exception 'слишком большой дом'; end if;
  insert into public.house_parts as h(room,part,data,author) values(p_room,p_part,p_data,p_by)
    on conflict (room,part) do update set data=excluded.data, rev=excluded.rev, author=excluded.author, updated_at=now()
      where h.data is distinct from excluded.data
    returning rev into n;
  if n is null then select rev into n from public.house_parts where room=p_room and part=p_part; end if;
  return n;
end $$;

-- Нужна ли комнате свежая копия в world_state. Пока у людей есть старая версия игры — да, но только
-- там, где эта версия бывает: в riverside, в своих комнатах ?room=… и где строка уже есть.
-- Выключает world-lock.sql.
create table if not exists public.house_settings(one boolean primary key default true check (one), mirror boolean not null default true);
insert into public.house_settings default values on conflict do nothing;

create or replace function public.house_mirrored(p_room text) returns boolean
language sql stable security definer set search_path='' as $$
  select (select mirror from public.house_settings) and (p_room !~ '^riverside-[0-9]+$'
    or exists(select 1 from public.world_state w where w.id=p_room))
$$;
create or replace function public.house_mirror(p_room text, p_force boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not p_force and not public.house_mirrored(p_room) then return; end if;
  insert into public.world_state(id,data,author,updated_at) values(p_room,'{}'::jsonb,'house',now()) on conflict do nothing;
  -- Замок на строку, и только потом сборка: иначе две записи сразу соберут копию друг без друга.
  perform 1 from public.world_state where id=p_room for update;
  update public.world_state set data=public.house_whole(p_room), author='house', updated_at=now() where id=p_room;
end $$;

-- Прочитать дом: только части, у которых номер не тот, что уже есть у игрока ({часть: номер}).
-- p_only — только эти части (дома рядом с игроком), null — все.
create or replace function public.house_read(p_room text, p_known jsonb default '{}'::jsonb, p_only text[] default null)
returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(h.part, jsonb_build_object('rev',h.rev,'data',h.data)),'{}'::jsonb)
  from public.house_parts h
  where h.room=lower(p_room) and (p_only is null or h.part=any(p_only)) and coalesce(p_known->>h.part,'') <> h.rev::text
$$;

-- Сохранить свои участки. p_parts — {участок: дом на нём целиком}. Чужой участок вернётся в refused.
-- Вещи, которые стоят не на этом участке, выбрасываются. Гость без аккаунта пишет только на ничьи
-- участки (как и раньше его дом видят другие, но дом хозяина он больше не сотрёт).
-- p_land — ничья земля целиком, p_land_rev — с какого номера её правили. Если за это время её
-- изменил другой, она не записывается, а возвращается свежая: игра сведёт и пришлёт ещё раз.
create or replace function public.house_save(p_room text, p_parts jsonb, p_land jsonb default null, p_land_rev bigint default 0)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  me uuid := auth.uid();
  r text := lower(p_room);
  k text; v jsonb; owner_id uuid;
  revs jsonb := '{}'::jsonb; refused jsonb := '[]'::jsonb; land jsonb; cur public.house_parts;
begin
  if r !~ '^[a-z0-9-]{1,40}$' then raise exception 'нет такого района'; end if;
  if r ~ '^riverside(-[0-9]+)?$' and not exists(select 1 from public.home_hoods where room=r) then raise exception 'нет такого района'; end if;
  if jsonb_typeof(coalesce(p_parts,'{}'::jsonb))<>'object' then raise exception 'неверный дом'; end if;
  -- Тот же порядок замков, что у старой версии: сначала world_state, потом части.
  if public.house_mirrored(r) then perform 1 from public.world_state where id=r for update; end if;
  for k,v in select * from jsonb_each(coalesce(p_parts,'{}'::jsonb)) order by key loop
    select h.owner into owner_id from public.home_plots h where h.room=r and h.plot=k for share;
    if not exists(select 1 from public.home_lots where plot=k) or jsonb_typeof(v)<>'object' or owner_id is distinct from me then
      refused := refused||to_jsonb(k); continue;
    end if;
    select coalesce(jsonb_object_agg(x.kind,x.list),'{}'::jsonb) into v from (
      select i.kind, jsonb_agg(i.item order by i.ord) list from public.house_items(v) i
      where i.a=k or i.b=k group by 1) x;
    revs := revs||jsonb_build_object(k, public.house_put(r,k,v,me));
  end loop;
  if jsonb_typeof(p_land)='object' then
    insert into public.house_parts(room,part,data) values(r,'land','{}'::jsonb) on conflict do nothing;
    select * into cur from public.house_parts where room=r and part='land' for update;
    if cur.rev=p_land_rev or coalesce(p_land_rev,0)=0 and cur.data='{}'::jsonb then
      select (cur.data-array['landscape','walls','furniture','orchard','beds'])||coalesce(jsonb_object_agg(x.kind,x.list),'{}'::jsonb)
        into v from (select i.kind, jsonb_agg(i.item order by i.ord) list from public.house_items(p_land) i
          where i.a is null and i.b is null and i.kind<>'beds' group by 1) x;
      revs := revs||jsonb_build_object('land', public.house_put(r,'land',v,me));
    else
      refused := refused||to_jsonb('land'::text);
      land := jsonb_build_object('rev',cur.rev,'data',cur.data);
    end if;
  end if;
  if revs<>'{}'::jsonb then perform public.house_mirror(r); end if;
  return jsonb_build_object('revs',revs,'refused',refused,'land',land);
end $$;

-- Старая версия игры пишет world_state целиком. Берём из присланного только то, что ей можно менять:
-- свои участки (у гостя — ничьи) и ничью землю. Остальное — из house_parts.
create or replace function public.world_state_parts() returns trigger
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); s record;
begin
  -- Строка уже есть: дальше сработает UPDATE, там и разберём.
  if tg_op='INSERT' and exists(select 1 from public.world_state w where w.id=new.id) then return new; end if;
  if jsonb_typeof(new.data) is distinct from 'object' then raise exception 'неверный дом'; end if;
  for s in
    select l.part, coalesce(x.data,'{}'::jsonb) data from (
      select 'land' part union all
      select h.plot from public.home_plots h where me is not null and h.room=new.id and h.owner=me union all
      select t.plot from public.home_lots t where me is null and not exists(
        select 1 from public.home_plots h where h.room=new.id and h.plot=t.plot)) l
    left join public.house_split(new.data) x on x.part=l.part order by l.part
  loop
    if s.data<>'{}'::jsonb or exists(select 1 from public.house_parts h where h.room=new.id and h.part=s.part) then
      perform public.house_put(new.id,s.part,s.data,me);
    end if;
  end loop;
  new.data := public.house_whole(new.id);
  return new;
end $$;

-- ---------- перенос нынешних домов ----------
create table if not exists public.world_state_before_parts as
  select id, data, author::text author, updated_at, now() saved_at from public.world_state where false;
lock table public.world_state in share row exclusive mode;
do $$
declare w record; lost bigint;
begin
  for w in select * from public.world_state s
      where not exists(select 1 from public.house_parts h where h.room=s.id) loop
    insert into public.world_state_before_parts select w.id, w.data, w.author::text, w.updated_at, now();
    insert into public.house_parts(room,part,data) select w.id, x.part, x.data from public.house_split(w.data) x;
    -- Ни одной вещи не потеряли и не удвоили: списки до и после совпадают.
    select count(*) into lost from (
      (select kind,item from public.house_items(w.data) except all select kind,item from public.house_items(public.house_whole(w.id)))
      union all
      (select kind,item from public.house_items(public.house_whole(w.id)) except all select kind,item from public.house_items(w.data))) d;
    if lost>0 then raise exception 'перенос комнаты % не сошёлся: % вещей', w.id, lost; end if;
  end loop;
end $$;
drop trigger if exists world_state_parts on public.world_state;
create trigger world_state_parts before insert or update on public.world_state
  for each row when (current_user in ('anon','authenticated')) execute function public.world_state_parts();

-- ---------- доступ: таблицы закрыты, всё через функции ----------
alter table public.home_lots enable row level security;
alter table public.home_hoods enable row level security;
alter table public.home_members enable row level security;
alter table public.house_parts enable row level security;
alter table public.house_settings enable row level security;
alter table public.world_state_before_parts enable row level security;
revoke all on public.home_lots, public.home_hoods, public.home_members, public.house_parts, public.house_settings,
  public.world_state_before_parts from public, anon, authenticated;
revoke all on sequence public.house_rev from public, anon, authenticated;
revoke all on function public.hood_load(text), public.hood_join(text,text[],uuid), public.home_friend_list(),
  public.claim_home_plot(text,text), public.house_items(jsonb), public.house_split(jsonb), public.house_whole(text),
  public.house_put(text,text,jsonb,uuid), public.house_mirrored(text), public.house_mirror(text,boolean),
  public.house_read(text,jsonb,text[]), public.house_save(text,jsonb,jsonb,bigint), public.world_state_parts() from public, anon, authenticated;
grant execute on function public.hood_join(text,text[],uuid), public.home_friend_list(), public.claim_home_plot(text,text) to authenticated;
grant execute on function public.house_read(text,jsonb,text[]), public.house_save(text,jsonb,jsonb,bigint) to anon, authenticated;
commit;
