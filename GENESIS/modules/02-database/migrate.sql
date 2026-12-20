\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(27211002);
select to_regclass('genesis.versions') is null as fresh \gset
\if :fresh
\ir migrations/0001_store.sql
\endif
select not exists(select from genesis.versions where version=2) as second \gset
\if :second
\ir migrations/0002_access.sql
\endif
commit;
