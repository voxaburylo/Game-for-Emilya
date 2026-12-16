-- Apply as the project owner. Only the Edge Function service_role can call this RPC.
-- Neither the nickname table nor auth.users receives a recovery address.
begin;
create schema if not exists game_access;
revoke all on schema game_access from public, anon, authenticated;
create table if not exists game_access.players (
  id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz, recovery text,
  generation uuid not null default gen_random_uuid()
);
create table if not exists game_access.tickets (
  digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
  player uuid not null references game_access.players(id) on delete cascade,
  kind text not null check (kind in ('link','email','support')),
  destination text, expires_at timestamptz not null,
  check ((kind='link')=(destination is not null))
);
create index if not exists ticket_owner on game_access.tickets (player);
create index if not exists ticket_expiry on game_access.tickets (expires_at);
create table if not exists game_access.limits (
  bucket text primary key, hits integer not null, until_at timestamptz not null
);
create index if not exists limit_expiry on game_access.limits (until_at);
create table if not exists game_access.audit (
  at_time timestamptz not null default now(), actor uuid not null, player uuid not null,
  event text not null check (event in ('inspect','support','suspend','restore'))
);
revoke all on all tables in schema game_access from public, anon, authenticated;
alter table game_access.players enable row level security;
alter table game_access.tickets enable row level security;
alter table game_access.limits enable row level security;
alter table game_access.audit enable row level security;

create or replace function public.game_account_access(op text, args jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (args->>'id')::uuid;
  purpose text := args->>'kind';
  current_row game_access.players%rowtype;
  token game_access.tickets%rowtype;
  expiry timestamptz;
  n integer;
begin
  if op='limit' then
    expiry:=now()+make_interval(secs => (args->>'seconds')::int);
    insert into game_access.limits as l(bucket,hits,until_at) values(args->>'bucket',1,expiry)
      on conflict(bucket) do update set
        hits=case when l.until_at<=now() then 1 else least(l.hits+1,1000000) end,
        until_at=case when l.until_at<=now() then expiry else l.until_at end
      returning hits into n;
    if random()<0.02 then
      delete from game_access.limits where until_at<now();
      delete from game_access.tickets where expires_at<now();
      delete from game_access.audit where at_time<now()-interval '90 days';
    end if;
    return to_jsonb(n<=(args->>'max')::int);
  end if;
  if op='audit' then
    insert into game_access.audit(actor,player,event) values((args->>'actor')::uuid,uid,args->>'event');
    return 'true';
  end if;

  insert into game_access.players(id) values(uid) on conflict do nothing;
  -- Serialise consumption, cancellation and concurrent changes for one account.
  select * into strict current_row from game_access.players where id=uid for update;
  if op='seen' then
    update game_access.players set seen_at=now() where id=uid and
      (seen_at is null or seen_at<now()-interval '5 minutes');
    return 'true';
  elsif op='read' then
    return to_jsonb(current_row);
  elsif op='issue' then
    if current_row.generation is distinct from (args->>'generation')::uuid then return 'false'; end if;
    if purpose='email' and current_row.recovery is null then return 'false'; end if;
    -- A public mail request must never cancel a previous code or a support ticket.
    if purpose in ('link','support') then
      delete from game_access.tickets where player=uid and kind=purpose;
    end if;
    insert into game_access.tickets(digest,player,kind,destination,expires_at)
      values(args->>'digest',uid,purpose,args->>'destination',now()+interval '10 minutes');
    return 'true';
  elsif op='discard' then
    delete from game_access.tickets where player=uid and digest=args->>'digest';
    return 'true';
  elsif op='consume' then
    select * into token from game_access.tickets
      where player=uid and digest=args->>'digest' and expires_at>now()
      and (case when purpose='reset' then kind in ('support','email')
                when purpose='link' then kind='link' else false end);
    if not found then return 'false'; end if;
    if token.kind='link' then
      update game_access.players set recovery=token.destination where id=uid;
    end if;
  elsif op='unlink' then
    update game_access.players set recovery=null where id=uid;
  elsif op<>'invalidate' or op is null then
    raise exception 'Unsupported account operation';
  end if;
  update game_access.players set generation=gen_random_uuid() where id=uid;
  delete from game_access.tickets where player=uid;
  return 'true';
end $$;
revoke all on function public.game_account_access(text,jsonb) from public, anon, authenticated;
grant execute on function public.game_account_access(text,jsonb) to service_role;
commit;
