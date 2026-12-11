-- Семьи и дети (walk/family.js). Вставить целиком в Supabase → SQL Editor → Run.
-- Семья: двое друзей-игроков с общей фамилией. Дети — жители, которыми управляет игра;
-- их состояние (возраст, потребности, любимые занятия, память) лежит в families.kids.
-- Всё меняется только через функции ниже, они проверяют правила.

create table if not exists public.families(
  id uuid primary key default gen_random_uuid(),
  surname text not null check (char_length(surname) between 2 and 16 and surname !~ '[<>&"''`[:cntrl:]]'),
  secret text not null default encode(extensions.gen_random_bytes(12),'hex'),
  kids jsonb not null default '{}'::jsonb check (pg_column_size(kids) < 120000),
  rev integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.family_members(
  uid uuid primary key references public.profiles(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  traits jsonb not null default '[]'::jsonb check (pg_column_size(traits) < 400),
  look jsonb check (look is null or pg_column_size(look) < 4000),
  joined_at timestamptz not null default now()
);
create index if not exists family_members_family on public.family_members(family_id);
create table if not exists public.family_invites(
  from_uid uuid not null references public.profiles(id) on delete cascade,
  to_uid uuid not null references public.profiles(id) on delete cascade,
  surname text not null check (char_length(surname) between 2 and 16 and surname !~ '[<>&"''`[:cntrl:]]'),
  created_at timestamptz not null default now(),
  primary key(from_uid,to_uid), check (from_uid <> to_uid)
);
create index if not exists family_invites_to on public.family_invites(to_uid);

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invites enable row level security;

-- кто в какой семье (без рекурсии в правилах)
create or replace function public.my_family() returns uuid
language sql stable security definer set search_path='' as $$
  select family_id from public.family_members where uid = auth.uid()
$$;

drop policy if exists "family sees itself" on public.families;
create policy "family sees itself" on public.families for select to authenticated using (id = (select public.my_family()));
drop policy if exists "family sees members" on public.family_members;
create policy "family sees members" on public.family_members for select to authenticated using (family_id = (select public.my_family()));
drop policy if exists "see own family invites" on public.family_invites;
create policy "see own family invites" on public.family_invites for select to authenticated using ((select auth.uid()) in (from_uid,to_uid));

-- пригласить друга в семью
create or replace function public.invite_to_family(target uuid, p_surname text) returns text
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); fam uuid; fam_name text; nm text := btrim(coalesce(p_surname,''));
begin
  if me is null or target is null or target = me then return 'bad'; end if;
  if not exists(select 1 from public.friendships where a=least(me,target) and b=greatest(me,target) and status='accepted') then return 'not_friends'; end if;
  if exists(select 1 from public.family_members where uid = target) then return 'taken'; end if;
  select family_id into fam from public.family_members where uid = me;
  if fam is not null then
    if (select count(*) from public.family_members where family_id = fam) >= 2 then return 'full'; end if;
    select surname into fam_name from public.families where id = fam;
    nm := fam_name;
  end if;
  if char_length(nm) < 2 or char_length(nm) > 16 or nm ~ '[<>&"''`[:cntrl:]]' then return 'bad_name'; end if;
  if (select count(*) from public.family_invites where from_uid = me) >= 5 then return 'too_many'; end if;
  insert into public.family_invites(from_uid,to_uid,surname) values(me,target,nm)
    on conflict (from_uid,to_uid) do update set surname = excluded.surname, created_at = now();
  return 'sent';
end $$;

-- ответить на приглашение
create or replace function public.answer_family_invite(other uuid, yes boolean) returns text
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); inv public.family_invites; fam uuid;
begin
  select * into inv from public.family_invites where from_uid = other and to_uid = me;
  if not found then return 'gone'; end if;
  delete from public.family_invites where from_uid = other and to_uid = me;
  if not yes then return 'declined'; end if;
  if exists(select 1 from public.family_members where uid = me) then return 'taken'; end if;
  if not exists(select 1 from public.friendships where a=least(me,other) and b=greatest(me,other) and status='accepted') then return 'not_friends'; end if;
  select family_id into fam from public.family_members where uid = other;
  if fam is null then
    insert into public.families(surname) values(inv.surname) returning id into fam;
    insert into public.family_members(uid,family_id) values(other,fam);
  elsif (select count(*) from public.family_members where family_id = fam) >= 2 then return 'full';
  end if;
  insert into public.family_members(uid,family_id) values(me,fam);
  delete from public.family_invites where to_uid = me or from_uid = me;
  return 'family';
end $$;

-- выйти из семьи (дети остаются с тем, кто остался; если никого — семья закрывается)
create or replace function public.leave_family() returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); fam uuid;
begin
  select family_id into fam from public.family_members where uid = me;
  if fam is null then return; end if;
  delete from public.family_members where uid = me;
  if not exists(select 1 from public.family_members where family_id = fam) then delete from public.families where id = fam; end if;
end $$;

-- сохранить детей (только член семьи)
create or replace function public.save_family_kids(p_kids jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare fam uuid := public.my_family(); r integer;
begin
  if fam is null or p_kids is null or jsonb_typeof(p_kids) <> 'object' or pg_column_size(p_kids) >= 120000 then return -1; end if;
  update public.families set kids = p_kids, rev = rev + 1, updated_at = now() where id = fam returning rev into r;
  return r;
end $$;

-- свои черты характера и внешность, чтобы дети взяли от обоих родителей
create or replace function public.set_family_me(p_traits jsonb, p_look jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  if p_traits is null or jsonb_typeof(p_traits) <> 'array' or pg_column_size(p_traits) >= 400 then p_traits := '[]'::jsonb; end if;
  if p_look is not null and (jsonb_typeof(p_look) <> 'object' or pg_column_size(p_look) >= 4000) then p_look := null; end if;
  update public.family_members set traits = p_traits, look = p_look where uid = auth.uid();
end $$;

-- сообщить игрокам, что в семье что-то поменялось (тот же канал notice:<uid>, что у друзей)
create or replace function public.family_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare r record; m record;
begin
  r := coalesce(new, old);
  if tg_table_name = 'family_invites' then
    perform realtime.send(jsonb_build_object('op', tg_op), 'family', 'notice:'||r.from_uid::text, true);
    perform realtime.send(jsonb_build_object('op', tg_op), 'family', 'notice:'||r.to_uid::text, true);
  else
    perform realtime.send(jsonb_build_object('op', tg_op), 'family', 'notice:'||r.uid::text, true);
    for m in select uid from public.family_members where family_id = r.family_id and uid <> r.uid loop
      perform realtime.send(jsonb_build_object('op', tg_op), 'family', 'notice:'||m.uid::text, true);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists family_invite_notice on public.family_invites;
create trigger family_invite_notice after insert or update or delete on public.family_invites
  for each row execute function public.family_notice();
drop trigger if exists family_member_notice on public.family_members;
create trigger family_member_notice after insert or delete on public.family_members
  for each row execute function public.family_notice();

-- приватный канал семьи family:<id>:<secret>: там родители видят, где дети, и просят их о чём-то
drop policy if exists "family joins its channel" on realtime.messages;
create policy "family joins its channel" on realtime.messages for select to authenticated
using (realtime.messages.extension in ('broadcast','presence') and exists(
  select 1 from public.family_members m join public.families f on f.id = m.family_id
  where m.uid = (select auth.uid()) and 'family:'||f.id||':'||f.secret = (select realtime.topic())));
drop policy if exists "family talks in its channel" on realtime.messages;
create policy "family talks in its channel" on realtime.messages for insert to authenticated
with check (realtime.messages.extension in ('broadcast','presence') and exists(
  select 1 from public.family_members m join public.families f on f.id = m.family_id
  where m.uid = (select auth.uid()) and 'family:'||f.id||':'||f.secret = (select realtime.topic())));

revoke all on function public.my_family(), public.invite_to_family(uuid,text), public.answer_family_invite(uuid,boolean),
  public.leave_family(), public.save_family_kids(jsonb), public.set_family_me(jsonb,jsonb), public.family_notice() from public, anon;
grant execute on function public.my_family(), public.invite_to_family(uuid,text), public.answer_family_invite(uuid,boolean),
  public.leave_family(), public.save_family_kids(jsonb), public.set_family_me(jsonb,jsonb) to authenticated;
revoke insert, update, delete, truncate on public.families, public.family_members, public.family_invites from anon, authenticated;
revoke all on public.families, public.family_members, public.family_invites from anon;
