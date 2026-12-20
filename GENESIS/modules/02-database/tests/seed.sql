set search_path=genesis,pg_catalog;
insert into worlds(world_id,epoch_ms,tick_ms,lease_until,writer,relay,enabled)
values ('w',0,1500,now()+interval '1 hour','worker','relay',true),
 ('other',0,1500,now()+interval '1 hour','otherworker','otherrelay',true);
insert into regions(world_id,id) values('w','town'),('other','town');
insert into actors values('w','a','town','human',0,1,0,0),('w','b','town','npc',1,1,0,0),('other','a','town','human',0,1,0,0);
insert into identities(world_id,actor_id,login) values('w','a','alice'),('w','b','bob'),('other','a','bob');
insert into accounts values('w','a',100),('w','b',0),('other','a',500);
insert into invoices values('w','bill','a','b',10,100),('w','expensive','a','b',500,100);
insert into permissions values('w','a','finance.settle','bill',100),('w','a','finance.settle','expensive',100),('w','a','world.advance','town',100);
insert into profiles values('w','a','{"seed":3}',0);
insert into needs values('w','a','food','{"value":50}',0);
insert into skills values('w','a','driver','{"level":1}',0);
insert into goals values('w','a','visit','{"place":"town"}',0);
insert into experiences values('w','a','xp','{"reward":1}',0,'act');
insert into families values('w','fam','{}');
insert into relatives values('w','fam','a','parent');
insert into relationships values('w','a','b',0.3,false);
insert into properties values('w','a','house','{}',0);
insert into vehicles values('w','a','car','{}',0);
insert into businesses values('w','shop','a','town',0,'{}');
insert into employees values('w','shop','b','clerk');
insert into goods values('w','apple','{}');
insert into warehouses values('w','store','shop');
insert into inventory values('w','store','apple',10,0);
insert into contracts values('w','contract','a','b','{}',0);
insert into orders values('w','offer','a','apple',1,5,'sell',0);
insert into jobs values('w','job','town',1,0,1,'ready','{}');
insert into ai_stats values('w',0,'local',1,20);
