-- Only for discarding a verified disposable database, never for rolling back live data.
do $$ begin
 if exists(select from genesis.worlds) or exists(select from genesis.versions where version>1)
 then raise exception 'nonempty or newer store'; end if;
end $$;
drop schema genesis cascade;
