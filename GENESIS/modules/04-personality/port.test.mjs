import {test} from 'node:test'
import assert from 'node:assert/strict'
import {boot,decode,Journal} from '../../dist/01-architecture/index.js'
import {create} from '../../dist/04-personality/index.js'
import {axes} from '../../dist/04-personality/traits.js'
import {population} from '../../dist/04-personality/population.js'

const flags={'01-architecture':true,'04-personality':true}
const npc={kind:'npc',id:'bob',worldId:'w',profileId:'generated.v1',revision:1,
  position:{x:0,y:1,z:2,regionId:'park'}}
const host={principal:'server',worldId:'w',now:()=>12,
  async authorize(command,resourceId){
    assert.deepEqual(decode(JSON.stringify(command)),command)
    assert.equal(resourceId,command.payload.npc.id)
    return {ownerId:'server',worldId:'w',verb:'personality.traits',expires:13,resourceId}
  }}
const input={npc,seed:1}
test('04 off by default, missing 01 prevents boot, port publishes only 12 numbers',async()=>{
  assert.equal((await boot({},host))['04-personality'],undefined)
  assert.equal((await boot({...flags,'04-personality':false},host))['04-personality'],undefined)
  await assert.rejects(boot({'04-personality':true},host),/Missing dependency/)
  const port=(await boot(flags,host))['04-personality']
  assert.deepEqual(Object.keys(port),['traits'])
  const a=await port.traits(input)
  assert.deepEqual(Object.keys(a),axes)
  assert.ok(Object.values(a).every(x=>Number.isFinite(x)&&x>=0&&x<=1))
  assert.notDeepEqual(a,await port.traits({npc,seed:2}))
  assert.deepEqual(a,await port.traits({npc:{...npc,revision:2,position:{...npc.position,x:88}},seed:1}))
  const neutral=await port.traits({...input,npc:{...npc,profileId:'unknown'}})
  assert.deepEqual(Object.values(neutral),Array(12).fill(.5))
  const p=population('w',1,1)[0]
  assert.deepEqual(p.traits,await port.traits({...input,npc:{...npc,id:p.id}}))
})

test('profiled fact v1 is replayable with no private projection',async()=>{
  let request,permission
  const port=create({},{...host,async authorize(cmd,id){
    request=cmd
    return permission=await host.authorize(cmd,id)
  }})
  const payload=await port.traits(input)
  const journal=new Journal()
  const append=()=>journal.append(JSON.stringify(request),permission,npc.id,12,
    {id:'event1',type:'personality.profiled',payload})
  assert.deepEqual(append(),append())
  assert.equal(journal.read('w',0).length,1)
  assert.deepEqual(journal.read('w',0)[0].payload,payload)
})
test('reject invalid data, cross-world identity and human or offline actors before authorization',async()=>{
  let calls=0
  const port=create({},{...host,authorize(){calls++;throw Error('unexpected')}})
  for(const seed of [NaN,Infinity,1.1,null,{},2**53]) await assert.rejects(port.traits({npc,seed}))
  for(const patch of [{kind:'human'},{kind:'offline'},{worldId:'other'},{id:'a/b'},{id:'x'.repeat(97)},
    {profileId:''},{revision:-1},{revision:.25},{position:null},{position:{...npc.position,y:Infinity}},
    {position:{...npc.position,regionId:'%'}},{privateText:'forbidden'}]){
    await assert.rejects(port.traits({...input,npc:{...npc,...patch}}))
  }
  await assert.rejects(port.traits({...input,extra:2}))
  assert.equal(calls,0)
})
test('check effective grants even on replay, expiry after await, actor snapshot is stable',async()=>{
  for(const patch of [{resourceId:'other'},{worldId:'other'},{ownerId:'other'},{verb:'other'},
    {expires:12},{expires:Infinity}]){
    const port=create({},{...host,async authorize(...args){return {...await host.authorize(...args),...patch}}})
    await assert.rejects(port.traits(input),/Forbidden/)
  }
  let tick=12
  const port=create({},{...host,now:()=>tick,async authorize(...args){tick=13;return host.authorize(...args)}})
  await assert.rejects(port.traits(input),/Forbidden/)
  const delayed={...npc}
  const read=create({},host).traits({npc:delayed,seed:1})
  delayed.id='different'
  assert.deepEqual(await read,await create({},host).traits(input))
  let calls=0
  const retry=create({},{...host,async authorize(...args){
    if (++calls===2) throw Error('revoked')
    return host.authorize(...args)
  }})
  await retry.traits(input)
  await assert.rejects(retry.traits(input),/revoked/)
})
