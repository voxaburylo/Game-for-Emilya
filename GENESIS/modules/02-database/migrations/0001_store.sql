-- Run inside the migration runner's transaction as a dedicated owner.
create schema genesis;
revoke all on schema genesis from public;
set local search_path=genesis,pg_catalog;
do $$
begin
  if not exists(select from pg_roles where rolname='genesis_reader') then create role genesis_reader nologin; end if;
  if not exists(select from pg_roles where rolname='genesis_writer') then create role genesis_writer nologin; end if;
  if not exists(select from pg_roles where rolname='genesis_relay') then create role genesis_relay nologin; end if;
end $$;
grant usage on schema genesis to genesis_reader,genesis_writer,genesis_relay;
create table versions(version int primary key, applied_at timestamptz not null default now());
create domain gid as text check(value ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,95}$');
create domain safe_count as bigint check(value between 0 and 9007199254740991);
create domain document as jsonb check(jsonb_typeof(value)='object');
create table worlds(
 world_id gid primary key, epoch_ms safe_count not null, tick_ms int not null check(tick_ms>0),
 tick safe_count not null default 0, seq safe_count not null default 0, revision safe_count not null default 0,
 fence safe_count not null default 1, lease_until timestamptz not null, writer name not null,
 relay name not null, enabled boolean not null default false
);
create table regions(
 world_id gid references worlds, id gid, revision safe_count not null default 0,
 state document not null default '{}', primary key(world_id,id)
);
create table actors(
 world_id gid, id gid, region_id gid not null, kind text not null check(kind in ('human','offline','npc')),
 x numeric(14,4) not null, y numeric(14,4) not null, z numeric(14,4) not null,
 revision safe_count not null default 0, primary key(world_id,id),
 foreign key(world_id,region_id) references regions,
 check('NaN'::numeric not in (x,y,z))
);
create index actors_region on actors(world_id,region_id);
-- Private bindings, never include account UUIDs in event bodies.
create table identities(
 world_id gid, actor_id gid, login name, profile_uuid uuid,
 primary key(world_id,actor_id), unique(world_id,login), unique(world_id,profile_uuid),
 foreign key(world_id,actor_id) references actors
);
do $$ begin
 if to_regclass('public.profiles') is not null then
   alter table identities add foreign key(profile_uuid) references public.profiles(id) on delete set null;
 end if;
end $$;
create table permissions(
 world_id gid, actor_id gid, verb gid, resource_id gid, expires safe_count not null,
 primary key(world_id,actor_id,verb,resource_id), foreign key(world_id,actor_id) references actors
);
create table events(
 world_id gid, seq safe_count check(seq>0), event_id gid not null unique, command_id gid not null unique,
 actor_id gid not null, tick safe_count not null, event_type gid not null, correlation_id gid not null,
 primary key(world_id,seq), unique(world_id,event_id), foreign key(world_id,actor_id) references actors
);
create index history_time on events(world_id,tick,seq);
create index history_chain on events(world_id,correlation_id);
create table event_bodies(
 world_id gid, seq safe_count, body document not null,
 primary key(world_id,seq), foreign key(world_id,seq) references events
);
create table archive(
 world_id gid, seq safe_count, body document not null, archived_at timestamptz not null default now(),
 primary key(world_id,seq), foreign key(world_id,seq) references events
);
create table receipts(
 world_id gid, actor_id gid, retry_key gid, request text not null, seq safe_count not null,
 primary key(world_id,actor_id,retry_key),unique(world_id,seq),
 foreign key(world_id,seq) references events, foreign key(world_id,actor_id) references actors
);
create table outbox(
 world_id gid, seq safe_count, attempts safe_count not null default 0, available timestamptz not null default now(),
 delivered timestamptz, primary key(world_id,seq),foreign key(world_id,seq) references events
);
create index pending_delivery on outbox(world_id,available,seq) where delivered is null;
create table snapshots(
 world_id gid, seq safe_count, schema_version int check(schema_version>0),
 state document not null, digest bytea not null check(digest=sha256(convert_to(state::text,'UTF8'))),
 primary key(world_id,seq,schema_version),foreign key(world_id,seq) references events
);
create table jobs(
 world_id gid, id gid, region_id gid not null, due safe_count not null, attempt safe_count not null default 0,
 fence safe_count not null, status text not null check(status in ('ready','leased','done','failed')),
 task document not null, primary key(world_id,id), foreign key(world_id,region_id) references regions
);
create index due_jobs on jobs(world_id,due,region_id,id) where status='ready';
create table families(world_id gid references worlds,id gid, state document not null, primary key(world_id,id));
create table relatives(world_id gid, family_id gid, actor_id gid, relation gid not null,
 primary key(world_id,family_id,actor_id), foreign key(world_id,family_id) references families,
 foreign key(world_id,actor_id) references actors);
create table relationships(world_id gid, actor_id gid, other_id gid, trust numeric not null check(trust between -1 and 1),
 blocked boolean not null default false, check(actor_id<>other_id), primary key(world_id,actor_id,other_id),
 foreign key(world_id,actor_id) references actors,foreign key(world_id,other_id) references actors);
create table profiles(world_id gid,actor_id gid, traits document not null,revision safe_count not null default 0,
 primary key(world_id,actor_id),foreign key(world_id,actor_id) references actors);
-- Independent private, versioned actor components.
do $$ declare t text; begin
 foreach t in array array['needs','skills','goals','memories','experiences','properties','vehicles'] loop
  execute format('create table %I(
   world_id gid,actor_id gid,id gid,state document not null,revision safe_count not null default 0,
   primary key(world_id,actor_id,id),foreign key(world_id,actor_id) references actors)',t);
 end loop;
end $$;
alter table memories add column expires safe_count not null,add column event_id gid not null,
 add foreign key(world_id,event_id) references events(world_id,event_id),add unique(world_id,actor_id,event_id);
create index memory_ttl on memories(world_id,expires);
alter table experiences add column action_id gid not null,add unique(world_id,actor_id,action_id);
create table businesses(world_id gid,id gid,actor_id gid not null,region_id gid not null,
 revision safe_count not null default 0,state document not null,primary key(world_id,id),
 foreign key(world_id,actor_id) references actors,foreign key(world_id,region_id) references regions);
create table employees(world_id gid,business_id gid,actor_id gid,job gid not null,primary key(world_id,business_id,actor_id),
 foreign key(world_id,business_id) references businesses,foreign key(world_id,actor_id) references actors);
create table goods(world_id gid references worlds,id gid,definition document not null,primary key(world_id,id));
create table warehouses(world_id gid,id gid,business_id gid not null,primary key(world_id,id),
 foreign key(world_id,business_id) references businesses);
create table inventory(world_id gid,warehouse_id gid,item_id gid,quantity safe_count not null,revision safe_count not null default 0,
 primary key(world_id,warehouse_id,item_id),foreign key(world_id,warehouse_id) references warehouses,
 foreign key(world_id,item_id) references goods);
create table contracts(world_id gid,id gid,actor_id gid not null,counterparty gid not null,terms document not null,
 revision safe_count not null default 0,primary key(world_id,id),foreign key(world_id,actor_id) references actors,
 foreign key(world_id,counterparty) references actors,check(actor_id<>counterparty));
create table orders(world_id gid,id gid,actor_id gid not null,item_id gid not null,quantity safe_count not null check(quantity>0),
 unit_price safe_count not null check(unit_price>0),side text not null check(side in ('buy','sell')),
 revision safe_count not null default 0,primary key(world_id,id),foreign key(world_id,actor_id) references actors,
 foreign key(world_id,item_id) references goods);
create index order_book on orders(world_id,item_id,side,unit_price,id);
create table accounts(world_id gid,actor_id gid,balance safe_count not null,primary key(world_id,actor_id),
 foreign key(world_id,actor_id) references actors);
create table invoices(world_id gid,id gid,debit gid not null,credit gid not null,amount safe_count not null check(amount>0),
 expires safe_count not null,primary key(world_id,id),check(debit<>credit),
 foreign key(world_id,debit) references accounts, foreign key(world_id,credit) references accounts);
-- One transfer row represents both legs. The invoice is locked and can be settled only once.
create table transfers(world_id gid,id gid,invoice_id gid not null,seq safe_count not null,
 debit gid not null,credit gid not null,amount safe_count not null check(amount>0),check(debit<>credit),
 primary key(world_id,id),unique(world_id,invoice_id),unique(world_id,seq),
 foreign key(world_id,invoice_id) references invoices, foreign key(world_id,seq) references events,
 foreign key(world_id,debit) references accounts,foreign key(world_id,credit) references accounts);
create table admin_events(world_id gid,seq safe_count,operation gid not null,primary key(world_id,seq),
 foreign key(world_id,seq) references events);
create table ai_stats(world_id gid references worlds,tick safe_count,model gid,calls safe_count not null,
 elapsed_ms safe_count not null,primary key(world_id,tick,model));
insert into versions(version) values(1);
