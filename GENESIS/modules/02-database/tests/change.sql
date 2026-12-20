select genesis.commit_event(jsonb_build_object('kind','command','version',1,'worldId','w','ownerId','a',
 'id',:'id','correlationId',:'id','causationId',null,'tick',3,'expectedSequence',:'seq'::int,
 'idempotencyKey',:'id','type','database.replace','resourceId','needs:food',
 'payload',jsonb_build_object('component','needs','revision',0))::text,
 jsonb_build_object('kind','event','version',1,'worldId','w','ownerId','a','id','event-'||:'id',
 'correlationId',:'id','causationId',:'id','tick',3,'sequence',:'seq'::int+1,'type','database.replaced',
 'payload',jsonb_build_object('component','needs','id','food','state',jsonb_build_object('value',60),'revision',1)),
 :'seq'::int,1);
