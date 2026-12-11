-- Accounts and friends, part 1 (applied 11.12.2026): tables, request function, realtime rules.
-- See accounts-part2.sql for answering / removing / blocking.
create table if not exists public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  nick text not null check (char_length(nick) between 2 and 16 and nick !~ '[<>&"''`[:cntrl:]]'),
  nick_key text generated always as (lower(nick)) stored unique,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "players see nicks" on public.profiles for select to authenticated using (true);
create table public.friendships(
  a uuid not null references public.profiles(id) on delete cascade,
  b uuid not null references public.profiles(id) on delete cascade,
  requester uuid not null,
  status text not null default 'pending' check (status in ('pending','accepted')),
  secret text not null default encode(extensions.gen_random_bytes(12),'hex'),
  created_at timestamptz not null default now(),
  primary key(a,b), check (a < b), check (requester in (a,b))
);
create index on public.friendships(b);
alter table public.friendships enable row level security;
create policy "see own friendships" on public.friendships for select to authenticated using ((select auth.uid()) in (a,b));
create table public.blocks(
  blocker uuid not null references public.profiles(id) on delete cascade,
  blocked uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(blocker,blocked)
);
alter table public.blocks enable row level security;
create policy "see own blocks" on public.blocks for select to authenticated using (blocker = (select auth.uid()));
-- find_player(text) and send_friend_request(uuid): see the database (security definer, search_path='')
create policy "friends join their pair channel" on realtime.messages for select to authenticated
using (realtime.messages.extension in ('broadcast','presence') and exists(
  select 1 from public.friendships f where f.status='accepted' and (select auth.uid()) in (f.a,f.b)
    and 'pair:'||f.a||':'||f.b||':'||f.secret = (select realtime.topic())));
create policy "friends talk in their pair channel" on realtime.messages for insert to authenticated
with check (realtime.messages.extension in ('broadcast','presence') and exists(
  select 1 from public.friendships f where f.status='accepted' and (select auth.uid()) in (f.a,f.b)
    and 'pair:'||f.a||':'||f.b||':'||f.secret = (select realtime.topic())));
create policy "player listens to own notices" on realtime.messages for select to authenticated
using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'notice:'||(select auth.uid())::text);
-- friendship_notice(): trigger that sends 'friends' to notice:<a> and notice:<b>
