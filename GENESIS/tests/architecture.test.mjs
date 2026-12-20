import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {dependencies,methods,boot,plan,decode,Journal} from '../dist/01-architecture/index.js'

const keys=Object.keys(dependencies)
test('24 owners and complete acyclic contract graph',()=>{
  assert.equal(keys.length,24)
  assert.deepEqual(Object.keys(methods),keys.slice(1))
  const order=plan(Object.fromEntries(keys.map(k=>[k,true])))
  for(const [i,k] of keys.entries()){
    assert.equal(Number(k.slice(0,2)),i+1)
    assert.ok(existsSync('modules/'+k))
    for(const d of dependencies[k])assert.ok(order.indexOf(d)<order.indexOf(k))
    if(i){
      const text=readFileSync('tasks/'+k+'.md','utf8')
      assert.ok(text.includes(methods[k]+'(')&&text.includes('modules/'+k))
      if(existsSync('modules/'+k+'/index.ts'))assert.ok(existsSync('dist/'+k+'/index.js'))
    }
  }
})
test('disabled code never imported, invalid flags fail before load',async()=>{
  let calls=0
  const load=async()=>{calls++}
  await boot({}, {}, load)
  await boot({'01-architecture':false},{},load)
  for(const flags of [{'09-finance':true},{typo:false},{'01-architecture':'false'}])
    await assert.rejects(boot(flags,{},load))
  assert.equal(calls,0)
  assert.throws(()=>plan({a:true,b:true},{a:['b'],b:['a']}),/cycle/)
})
test('only declared ports injected, bad factory rejected',async()=>{
  const flags={'03-world-server':true,'02-database':true,'01-architecture':true}
  const host={principal:'actor'}
  const api=await boot(flags,host,async k=>({create(deps,h){
    assert.equal(h,host)
    assert.deepEqual(Object.keys(deps),k==='02-database'?[]:['02-database'])
    return {[methods[k]]:async()=>k}
  }}))
  assert.equal(await api['03-world-server'].advance(),'03-world-server')
  await assert.rejects(boot(flags,host,async()=>({create:()=>({})})),/Invalid port/)
})
const command={kind:'command',id:'c1',worldId:'w',ownerId:'a',correlationId:'c1',causationId:null,
  type:'finance.settle',resourceId:'bill',version:1,tick:1,idempotencyKey:'k',expectedSequence:0,payload:{invoiceId:'bill'}}
const grant={ownerId:'a',worldId:'w',verb:command.type,resourceId:'bill',expires:9}
const result={id:'e1',type:'finance.settled',payload:{amount:10}}
const raw=JSON.stringify(command)
test('wire rejects type confusion and unexpected fields',()=>{
  for(const patch of [{version:2},{tick:-1},{tick:1.1},{tick:2**54},{ownerId:''},{payload:undefined},
    {ownerId:'a',admin:true},{type:'xx'},{payload:{constructor:'bad'}},{kind:'event'}])
    assert.throws(()=>decode(JSON.stringify({...command,...patch})))
})
test('authorization checked on every attempt, including replay',()=>{
  const log=new Journal()
  log.append(raw,grant,'bill',1,result)
  for(const patch of [{expires:1},{ownerId:'b'},{worldId:'q'},{verb:'other'},{resourceId:'other'}])
    assert.throws(()=>log.append(raw,{...grant,...patch},'bill',1,result),/Forbidden/)
  assert.equal(log.read('w').length,1)
})
test('retry, causality, immutable replay, CAS and clock',()=>{
  const j=new Journal()
  const first=j.append(raw,grant,'bill',3,result)
  first.payload.amount=99
  const replay=j.append(raw,grant,'bill',4,result)
  assert.equal(replay.payload.amount,10)
  assert.equal(replay.causationId,'c1')
  assert.equal(replay.correlationId,'c1')
  assert.equal(replay.sequence,1)
  function next(patch={},now=4,id='e2'){
    return j.append(JSON.stringify({...command,id:'c2',causationId:'e1',expectedSequence:1,idempotencyKey:'k2',...patch}),
      grant,'bill',now,{...result,id})
  }
  assert.throws(()=>next({idempotencyKey:'k'}),/Key reused/)
  assert.throws(()=>next({expectedSequence:0}),/Stale/)
  assert.throws(()=>next({},2),/Stale/)
  assert.throws(()=>next({tick:5}),/Stale/)
  assert.throws(()=>next({},4,'e1'),/Duplicate/)
  assert.equal(next().sequence,2)
  assert.equal(j.read('w',1)[0].id,'e2')
  assert.deepEqual(j.read('other'),[])
})

test('parallel PR scope rejects central files, migrations of neighbors and production',async()=>{
  const {checkPaths}=await import('../scope.mjs')
  const check=(...paths)=>checkPaths('genesis/09-finance',paths)
  check('GENESIS/modules/09-finance/index.ts','GENESIS/reports/09-finance.md')
  for(const name of ['GENESIS/package.json','GENESIS/modules/09-finance/foo.sql','GENESIS/modules/02-database/schema.sql','voxel-field/walk/wallet.js'])
    assert.throws(()=>check(name))
})

test('integration can start without AI or laboratory, optional ports load first',async()=>{
  const flags={'24-integration':true,'13-multiplayer':true,'03-world-server':true,
    '02-database':true,'01-architecture':true,'19-dashboard':true}
  await boot(flags,{},async k=>({create(deps){
    if(k==='24-integration')assert.deepEqual(Object.keys(deps),['03-world-server','13-multiplayer','19-dashboard'])
    return {[methods[k]]:async()=>k}
  }}))
})

test('root correlation and grant resource cannot be swapped',()=>{
  const j=new Journal()
  for(const patch of [{correlationId:'unrelated'},{causationId:'c1'},{resourceId:'other'}])
    assert.throws(()=>j.append(JSON.stringify({...command,...patch}),grant,'bill',2,result))
  assert.deepEqual(j.read('w'),[])
})

test('examples in the published v1 protocol decode and replay',()=>{
  const text=readFileSync('CONTRACTS.md','utf8')
  const [request,event]=text.split('\n').filter(line=>line.startsWith('{"kind":'))
  const j=new Journal()
  const expected=decode(event)
  assert.deepEqual(j.append(request,grant,'bill',expected.tick,expected),expected)
})
