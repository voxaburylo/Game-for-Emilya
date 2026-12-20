import {test} from 'node:test'
import assert from 'node:assert/strict'
import {boot} from '../../dist/01-architecture/index.js'
import {create} from '../../dist/02-database/index.js'
const common={worldId:'w',ownerId:'a',version:1,correlationId:'c',tick:1}
const command={...common,kind:'command',id:'c',causationId:null,resourceId:'bill',idempotencyKey:'key',
  type:'finance.settle',expectedSequence:0,payload:{invoiceId:'bill'}}
const event={...common,id:'evt',kind:'event',causationId:'c',sequence:1,type:'finance.settled',
  payload:{id:'tx',debit:'a',credit:'b',amount:10,currency:'coin',commandId:'c'}}
const input={command,event,revision:0}
const grant={ownerId:'a',worldId:'w',verb:command.type,resourceId:'bill',expires:3}
const host={worldId:'w',principal:'a',now:()=>1,authorize:async()=>grant}
test('disabled port does not connect and missing credentials fail closed',async()=>{
  assert.deepEqual(Object.keys(await boot({'01-architecture':true,'02-database':false},host)),[])
  assert.throws(()=>create({},host),/capability/)
})
test('request and grant boundaries precede transport',async()=>{
  let calls=0
  const database={fence:2,query(){calls++}}
  const port=create({},{...host,database})
  for(const patch of [{revision:-1},{command:{...command,ownerId:'b'}},{command:{...command,worldId:'x'}},
    {event:{...event,tick:5}},{event:{...event,sequence:3}},{event:{...event,causationId:'d'}},
    {event:{...event,payload:{amount:NaN}}}])await assert.rejects(port.commit({...input,...patch}))
  for(const patch of [{ownerId:'x'},{resourceId:'x'},{expires:1},{verb:'x'},{worldId:'x'}]){
    await assert.rejects(create({},{...host,database,authorize:async()=>({...grant,...patch})}).commit(input),/Forbidden/)
  }
  assert.equal(calls,0)
})
test('binds four parameters and rejects receipts from another actor',async()=>{
  let result=event
  const database={fence:7,async query(sql,values){
    assert.match(sql,/commit_event\(\$1::text,/)
    assert.deepEqual(values,[JSON.stringify(command),JSON.stringify(event),0,7])
    return {rows:[{result}]}
  }}
  const ports=await boot({'01-architecture':true,'02-database':true},{...host,database})
  const port=ports['02-database']
  assert.deepEqual(await port.commit(input),event)
  result={...event,ownerId:'b'}
  await assert.rejects(port.commit(input),/Invalid receipt/)
})
test('recovery rejects gaps, missing snapshots and foreign worlds',async()=>{
  const {recover}=await import('../../dist/02-database/index.js')
  const page={after:0,head:1,snapshot:null,events:[event]}
  let result=page
  const ctx={...host,database:{query:async()=>({rows:[{result}]})}}
  assert.equal((await recover(ctx)).cursor,1)
  for(const patch of [{events:[]},{events:[{...event,worldId:'other'}]},
    {after:1,events:[]},{snapshot:{id:'other',sequence:0}}]){
    result={...page,...patch}
    await assert.rejects(recover(ctx))
  }
})
