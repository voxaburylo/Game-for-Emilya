set local search_path=genesis,pg_catalog;
drop function recover(text,bigint,int), commit_event(text,jsonb,bigint,bigint), save_snapshot(text,bigint,bigint,jsonb), archive_through(text,bigint),take_next(text),ack(text,bigint);
drop function body(text,bigint);
revoke select on all tables in schema genesis from genesis_reader;
drop function owns(text,text) cascade;
delete from versions where version=2;
