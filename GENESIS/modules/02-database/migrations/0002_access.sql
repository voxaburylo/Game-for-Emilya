set local search_path=genesis,pg_catalog;
-- Owner is a migration principal, never used by game requests.
do $$ declare t text; begin
 for t in select tablename from pg_tables where schemaname='genesis' loop
   execute format('alter table genesis.%I enable row level security',t);
   execute format('revoke all on genesis.%I from public, genesis_reader, genesis_writer, genesis_relay',t);
 end loop;
end $$;
create function genesis.owns(w text,a text) returns boolean
language sql stable security definer set search_path=pg_catalog,genesis,pg_temp as $$
 select exists(select from identities i join worlds using(world_id)
  where i.world_id=w and i.actor_id=a and i.login=session_user and enabled)
$$;
do $$ declare t text; begin
 foreach t in array array['profiles','needs','skills','goals','properties','vehicles','accounts','orders'] loop
   execute format('create policy own on genesis.%I for select to genesis_reader using(genesis.owns(world_id,actor_id))',t);
   execute format('grant select on genesis.%I to genesis_reader',t);
 end loop;
end $$;
create policy own on actors for select to genesis_reader using(genesis.owns(world_id,id));
grant select on actors to genesis_reader;

create function genesis.body(w text,n bigint) returns jsonb
language sql stable set search_path=pg_catalog,genesis,pg_temp as $$
 select body from event_bodies where world_id=w and seq=n
 union all select body from archive where world_id=w and seq=n
$$;

create function genesis.commit_event(raw text,e jsonb,rev bigint,token bigint) returns jsonb
language plpgsql security definer set search_path=pg_catalog,genesis,pg_temp as $$
declare
 c jsonb:=raw::jsonb;
 w worlds%rowtype;
 r receipts%rowtype;
 bill invoices%rowtype;
 a text:=c->>'ownerId';
 resource text:=c->>'resourceId';
 p jsonb:=e->'payload';
 n bigint;
 at_tick bigint;
 component text;
 changed int;
begin
 if raw is null or e is null or length(raw)>16384 or length(e::text)>65536
    or jsonb_typeof(c)<>'object' or jsonb_typeof(e)<>'object'
    or not (c ?& array['kind','version','type','worldId','ownerId','id','tick','resourceId','idempotencyKey','expectedSequence','correlationId','causationId','payload'])
    or not (e ?& array['kind','version','type','worldId','ownerId','id','tick','sequence','correlationId','causationId','payload'])
    or c->'version' is distinct from '1'::jsonb or e->'version' is distinct from '1'::jsonb
    or c->>'kind' is distinct from 'command' or e->>'kind' is distinct from 'event'
    or e->>'worldId' is distinct from c->>'worldId' or e->>'ownerId' is distinct from a
    or e->>'causationId' is distinct from c->>'id' or e->>'correlationId' is distinct from c->>'correlationId'
    or e->>'id'=c->>'id' or c->>'idempotencyKey' is null or c->>'id' is null
    or not coalesce(c->>'type' ~ '^[a-z][a-z-]*\.[a-z][a-z-]*$' and e->>'type' ~ '^[a-z][a-z-]*\.[a-z][a-z-]*$',false)
    or split_part(c->>'type','.',1)<>split_part(e->>'type','.',1)
 then raise exception 'invalid envelope'; end if;

 select * into strict w from worlds where world_id=c->>'worldId' and enabled and writer=session_user for update;
 if w.fence is distinct from token or w.lease_until<=clock_timestamp()
 then raise exception 'invalid lease'; end if;
 at_tick:=(e->>'tick')::safe_count;
 perform 1 from permissions where world_id=w.world_id and actor_id=a and verb=c->>'type'
   and resource_id=resource and expires>greatest(w.tick,at_tick) for share;
 if not found then raise exception 'forbidden'; end if;
 select * into r from receipts where world_id=w.world_id and actor_id=a and retry_key=c->>'idempotencyKey';
 if found then
   if r.request<>raw then raise exception 'key reused'; end if;
   return genesis.body(w.world_id,r.seq);
 end if;
 n:=w.seq+1;
 if rev is distinct from w.revision or c->'expectedSequence' is distinct from to_jsonb(w.seq)
    or e->'sequence' is distinct from to_jsonb(n) or at_tick is null or at_tick<w.tick
    or (c->>'tick')::safe_count is null or (c->>'tick')::safe_count>at_tick
 then raise exception 'state conflict'; end if;
 if exists(select from events where command_id=e->>'id' or event_id=c->>'id') then
   raise exception 'identifier reused';
 end if;
 if c->'causationId'='null'::jsonb then
   if c->>'correlationId' is distinct from c->>'id' then raise exception 'invalid root'; end if;
 elsif not exists(select from events where world_id=w.world_id and event_id=c->>'causationId'
                  and correlation_id=c->>'correlationId') then raise exception 'missing cause';
 end if;
 insert into events values(w.world_id,n,e->>'id',c->>'id',a,at_tick,e->>'type',e->>'correlationId');
 insert into event_bodies values(w.world_id,n,e);
 insert into receipts values(w.world_id,a,c->>'idempotencyKey',raw,n);
 insert into outbox(world_id,seq) values(w.world_id,n);

 if split_part(c->>'type','.',1)='finance' then
   select * into strict bill from invoices where world_id=w.world_id and id=resource
     and debit=a and expires>at_tick for update;
   if c->>'type'<>'finance.settle' or e->>'type'<>'finance.settled'
      or c->'payload' is distinct from jsonb_build_object('invoiceId',resource)
      or p is distinct from jsonb_build_object('id',p->>'id','debit',bill.debit,'credit',bill.credit,
         'amount',bill.amount,'currency','coin','commandId',c->>'id')
   then raise exception 'invalid settlement'; end if;
   perform 1 from accounts where world_id=w.world_id and actor_id in (bill.debit,bill.credit)
      order by actor_id for update;
   update accounts set balance=balance-bill.amount where world_id=w.world_id and actor_id=bill.debit;
   update accounts set balance=balance+bill.amount where world_id=w.world_id and actor_id=bill.credit;
   insert into transfers values(w.world_id,p->>'id',bill.id,n,bill.debit,bill.credit,bill.amount);
 elsif c->>'type'='database.replace' then
   -- Only the trusted server can issue a component projection. No caller-selected SQL.
   component:=p->>'component';
   if component is null or component not in ('needs','skills','goals','properties','vehicles')
      or e->>'type'<>'database.replaced' or (component||':'||(p->>'id')) is distinct from resource
      or c->'payload'->>'component' is distinct from component
      or p->'revision' is distinct from to_jsonb((c->'payload'->>'revision')::safe_count + 1)
   then raise exception 'invalid component';end if;
   execute format('update genesis.%I set state=$1,revision=revision+1
      where world_id=$2 and actor_id=$3 and id=$4 and revision=$5',component)
      using p->'state',w.world_id,a,p->>'id',(c->'payload'->>'revision')::safe_count;
   get diagnostics changed=row_count;
   if changed<>1 then raise exception 'component conflict';end if;
 elsif split_part(c->>'type','.',1)='admin' then
   insert into admin_events values(w.world_id,n,c->>'type');
 end if;
 update worlds set seq=n,tick=at_tick,revision=revision+1 where world_id=w.world_id;
 return e;
end $$;

-- Snapshot data supplied by the verified simulation host at the current cursor.
create function genesis.save_snapshot(w text,n bigint,token bigint,s jsonb) returns void
language plpgsql security definer set search_path=pg_catalog,genesis,pg_temp as $$
begin
 perform 1 from worlds where world_id=w and seq=n and fence=token and enabled
   and lease_until>clock_timestamp() and writer=session_user for update;
 if not found or s->>'id' is distinct from w or s->'sequence' is distinct from to_jsonb(n)
 then raise exception 'invalid snapshot';end if;
 insert into snapshots values(w,n,1,s,sha256(convert_to(s::text,'UTF8')));
end $$;
create function genesis.archive_through(w text,n bigint) returns bigint
language plpgsql set search_path=pg_catalog,genesis,pg_temp as $$
declare moved bigint;
begin
 perform 1 from worlds where world_id=w for update;
 if not exists(select from snapshots where world_id=w and seq>=n)
 or exists(select from outbox where world_id=w and seq<=n and delivered is null)
 then raise exception 'unsafe archive';end if;
 with old as (delete from event_bodies where world_id=w and seq<=n returning *)
 insert into archive(world_id,seq,body) select * from old;
 get diagnostics moved=row_count;
 return moved;
end $$;

-- Delivery is at least once. Lease only the oldest unacknowledged sequence.
create function genesis.take_next(w text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,genesis,pg_temp as $$
declare item outbox%rowtype;
begin
 perform 1 from worlds where world_id=w and relay=session_user and enabled;
 if not found then raise exception 'forbidden';end if;
 select * into item from outbox where world_id=w and delivered is null order by seq limit 1 for update;
 if not found or item.available>clock_timestamp() then return null;end if;
 update outbox set attempts=attempts+1,available=clock_timestamp()+interval '30 seconds'
   where world_id=w and seq=item.seq;
 return genesis.body(w,item.seq);
end $$;
create function genesis.ack(w text,n bigint) returns void
language plpgsql security definer set search_path=pg_catalog,genesis,pg_temp as $$
begin
 update outbox set delivered=clock_timestamp() where world_id=w and seq=n and attempts>0 and delivered is null
 and exists(select from worlds where world_id=w and relay=session_user and enabled);
 if not found then raise exception 'invalid acknowledgement'; end if;
end $$;
-- Restricted recovery feed. A repeatable-read caller can page from a consistent cursor.
create function genesis.recover(w text,after_seq bigint,page_size int) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,genesis,pg_temp as $$
declare snap jsonb; cursor_seq bigint:=after_seq; head bigint; items jsonb;
begin
 select seq into strict head from worlds where world_id=w and writer=session_user and enabled;
 if page_size is null or page_size not between 1 and 256 or after_seq<0 or after_seq>head
 then raise exception 'invalid cursor'; end if;
 if after_seq is null then
   select state,seq into snap,cursor_seq from snapshots where world_id=w and schema_version=1
     and digest=sha256(convert_to(state::text,'UTF8')) order by seq desc limit 1;
   cursor_seq:=coalesce(cursor_seq,0);
 end if;
 select jsonb_agg(genesis.body(w,seq) order by seq) into items
   from events where world_id=w and seq>cursor_seq and seq<=least(head,cursor_seq+page_size);
 return jsonb_build_object('snapshot',snap,'head',head,'after',cursor_seq,'events',coalesce(items,'[]'::jsonb));
end $$;
revoke execute on all functions in schema genesis from public;
grant execute on function owns(text,text) to genesis_reader;
grant execute on function recover(text,bigint,int), commit_event(text,jsonb,bigint,bigint), save_snapshot(text,bigint,bigint,jsonb) to genesis_writer;
grant execute on function take_next(text),ack(text,bigint) to genesis_relay;
insert into versions(version) values(2);
