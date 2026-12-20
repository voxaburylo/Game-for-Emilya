import {test} from 'node:test'
import assert from 'node:assert/strict'
import {population,skills} from '../../dist/04-personality/population.js'
import {apply,initial,restore,applyFact,mood,needs} from '../../dist/04-personality/state.js'
import {affinity} from '../../dist/04-personality/behavior.js'
import {axes} from '../../dist/04-personality/traits.js'

const [p,other]=population('harbor',42,2)
const ref={actorId:p.id,worldId:p.worldId}
const action=verb=>({actorId:p.id,verb,id:'option-'+verb,targetId:'park',tick:1})
const activity=(cursor,verb,minutes=60)=>({...ref,kind:'activity',cursor,verb,minutes})
const outcome=(cursor,outcome,intensity=1)=>({...ref,kind:'outcome',cursor,outcome,intensity})
const event=(type,payload)=>({kind:'event',version:1,id:'fact',ownerId:'server',worldId:p.worldId,
  type,tick:12,sequence:1,correlationId:'request',causationId:'command',payload})

test('confirmed activity develops skills at individual rates, replay does not double progress',()=>{
  const start=initial(p), e=activity(1,'repair')
  const slow=apply({...p,learningRate:.7},start,e), fast=apply({...p,learningRate:1.4},start,e)
  assert.ok(start.levels.craft<slow.levels.craft && slow.levels.craft<fast.levels.craft)
  assert.equal(start.levels.craft,p.initial.craft)
  assert.deepEqual(apply(p,fast,e),fast)
  assert.deepEqual(apply(p,restore(p,JSON.stringify(fast)),e),fast)
  assert.ok(apply({...p,talents:['craft']},start,e).levels.craft>apply({...p,talents:[]},start,e).levels.craft)
  for(const [i,verb] of ['repair','water','cook','sell','heal','draw','jog','read'].entries()){
    const s=apply(p,start,activity(1,verb))
    assert.ok(s.levels[skills[i]]>start.levels[skills[i]])
  }
})
test('recovery after JSON reload, world isolation and invalid or out-of-order data',()=>{
  const s=apply(p,initial(p),outcome(1,'failure'))
  const raw=JSON.stringify(s)
  const next=activity(2,'sleep',480)
  assert.deepEqual(apply(p,restore(p,raw),next),apply(p,s,next))
  assert.throws(()=>restore(other,raw))
  for(const patch of [{version:2},{worldId:'sea'},{profileKey:'unknown'},{minutes:-1},{cursor:1.2},
    {emotions:{}},{levels:{...s.levels,care:1.01}},{needs:{...s.needs,health:null}},{extra:1}])
    assert.throws(()=>restore(p,JSON.stringify({...s,...patch})))
  for(const patch of [{actorId:other.id},{worldId:'lake'},{cursor:3},{minutes:0},{minutes:Infinity},
    {minutes:1500},{verb:'unknown'},{extra:true}]) assert.throws(()=>apply(p,s,{...next,...patch}))
  assert.throws(()=>apply(p,s,outcome(2,'joke',NaN)))
  assert.throws(()=>apply(p,s,outcome(2,'unknown')))
  assert.equal(JSON.stringify(s),raw)
})
test('real v1 transaction and social projections, irrelevant, blocked and malformed facts',()=>{
  const s=initial(p)
  const tx={id:'tx',debit:'store',credit:p.id,amount:30,currency:'coin',commandId:'cmd'}
  const fact=event('finance.settled',tx)
  const income=applyFact(p,s,fact)
  assert.ok(income.needs.financialStability>s.needs.financialStability && mood(income)>mood(s))
  const expense=event('finance.settled',{...tx,debit:p.id,credit:'shop'})
  assert.ok(mood(applyFact(p,s,expense))<mood(s))
  assert.deepEqual(applyFact(other,initial(other),fact),{...initial(other),sequence:1})
  assert.deepEqual(applyFact(p,restore(p,JSON.stringify(income)),fact),income)
  assert.throws(()=>applyFact(p,income,{...fact,sequence:3}))
  assert.equal(applyFact(p,income,{...expense,id:'fact2',sequence:2}).cursor,2)
  assert.throws(()=>applyFact(p,s,{...fact,worldId:'other'}))
  assert.throws(()=>applyFact(p,s,{...fact,payload:{...tx,amount:-1}}))
  assert.deepEqual(applyFact(p,s,event('brain.decided',{})),{...s,sequence:1})
  const rel={from:other.id,to:p.id,trust:.9,blocked:false}
  const social=event('social.related',rel)
  assert.ok(mood(applyFact(p,s,social))>mood(s))
  assert.deepEqual(applyFact(p,s,event('social.related',{...rel,blocked:true})),{...s,sequence:1})
})
test('emotions rise and subside, ten needs evolve and stay bounded',()=>{
  const s=initial(p)
  const joke=apply(p,s,outcome(1,'joke'))
  assert.ok(mood(joke)>mood(s))
  const fear=apply(p,s,outcome(1,'danger'))
  assert.ok(mood(fear)<mood(s))
  assert.ok(apply(p,fear,activity(2,'rest')).emotions.fear<fear.emotions.fear)
  const stable=apply({...p,traits:{...p.traits,emotionalStability:1}},s,outcome(1,'danger'))
  const nervous=apply({...p,traits:{...p.traits,emotionalStability:0}},s,outcome(1,'danger'))
  assert.ok(stable.emotions.fear<nervous.emotions.fear)
  const changed=new Set()
  let current=s
  for (let i=0;i<30;i++){
    for (const verb of ['work','talk','eat','repair','wash','play','sleep']){
      current=apply(p,current,activity(current.cursor+1,verb,120))
      for (const k of needs) if(current.needs[k]!==s.needs[k]) changed.add(k)
    }
    for(const key of ['injury','danger','expense','insult','shelter','recovery','thanks','success']){
      current=apply(p,current,outcome(current.cursor+1,key))
      for(const k of needs) if(current.needs[k]!==s.needs[k]) changed.add(k)
    }
    assert.deepEqual(restore(p,JSON.stringify(current)),current)
    assert.ok(mood(current)>=0 && mood(current)<=1)
  }
  assert.equal(changed.size,10)
})
test('each trait influences a permitted option, changing only sociability switches talk versus rest',()=>{
  const s=initial(p)
  const verbs=['help','returnFound','work','wait','learn','explore','work','talk','help','openShop','wait','walk']
  const change=(key,v)=>({...p,traits:{...p.traits,[key]:v}})
  for (const [i,k] of axes.entries()) {
    const opt=action(verbs[i])
    assert.ok(affinity(change(k,1),s,opt)>affinity(change(k,0),s,opt),k)
  }
  // Mock 05 receives only these alternatives. No extra actions are invented.
  const choose=(actor,state,options)=>options.map(action).sort((a,b)=>affinity(actor,state,b)-affinity(actor,state,a))[0]?.verb
  const tired={...s,needs:{...s.needs,energy:.55}}
  assert.equal(choose(change('sociability',0),tired,['talk','rest']),'rest')
  assert.equal(choose(change('sociability',1),tired,['talk','rest']),'talk')
  assert.equal(choose(p,tired,[]),undefined)
  const hungry=apply(p,s,activity(1,'work',540))
  assert.equal(choose(p,hungry,['eat','talk']),'eat')
  assert.notEqual(choose(p,hungry,['rest','talk']),'eat')
  const opt=action('explore')
  assert.ok(affinity(p,s,opt,{hazard:p.fears[0]})<affinity(p,s,opt))
  assert.throws(()=>affinity(other,s,opt))
  assert.throws(()=>affinity(p,s,{...opt,actorId:other.id}))
})

test('same elapsed minutes in a single interval and across save boundaries',()=>{
  const day=apply(p,initial(p),activity(1,'repair',720))
  const mid=apply(p,initial(p),activity(1,'repair',360))
  const split=apply(p,restore(p,JSON.stringify(mid)),activity(2,'repair',360))
  assert.deepEqual({...split,cursor:1},day)
})
