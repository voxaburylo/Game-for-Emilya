-- Run as owner on a restored copy before opening it to any worker.
do $$
begin
 if exists(select from genesis.worlds w
   where w.seq<>(select count(*) from genesis.events e where e.world_id=w.world_id)
      or w.seq<>coalesce((select max(seq) from genesis.events e where e.world_id=w.world_id),0))
 then raise exception 'gap in journal'; end if;
 if exists(select from genesis.events e
   left join genesis.event_bodies b using(world_id,seq)
   left join genesis.archive a using(world_id,seq)
   left join genesis.receipts r using(world_id,seq)
   left join genesis.outbox o using(world_id,seq)
   where (b.body is null)=(a.body is null) or r.request is null or o.seq is null
      or coalesce(a.body,b.body)->>'id' is distinct from e.event_id)
 then raise exception 'incomplete event';end if;
 if exists(select from genesis.snapshots where digest<>sha256(convert_to(state::text,'UTF8')))
 then raise exception 'snapshot mismatch';end if;
end $$;
