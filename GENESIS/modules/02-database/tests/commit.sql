with args as (select :'id' as id, :'invoice' as bill, :'amount'::int as amount, :'seq'::int as seq)
select genesis.commit_event(
 jsonb_build_object('kind','command','id',id,'correlationId',id,'causationId',null,
 'ownerId','a','worldId',:'world','tick',1,'version',1,'type','finance.settle',
 'resourceId',bill,'expectedSequence',seq,'idempotencyKey',id,
 'payload',jsonb_build_object('invoiceId',bill))::text,
 jsonb_build_object('kind','event','id','e-'||id,'correlationId',id,'causationId',id,
 'ownerId','a','worldId',:'world','tick',2,'version',1,'type','finance.settled',
 'sequence',seq+1,'payload',jsonb_build_object('id','tx-'||id,'debit','a','credit','b',
 'amount',amount,'currency','coin','commandId',id)),seq,:'token'::bigint) from args;
