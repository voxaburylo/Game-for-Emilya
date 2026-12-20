import {test} from 'node:test'
import assert from 'node:assert/strict'
import {sources,sample} from './sample.mjs'
import {adaptTown,castTemplates} from '../../dist/04-personality/town.js'
import {population,skills} from '../../dist/04-personality/population.js'
import {axes,traitsFor,validId} from '../../dist/04-personality/traits.js'
import {initial,apply,restore} from '../../dist/04-personality/state.js'

test('100 test residents, deterministic JSON, isolated mutable state and complete fields',()=>{
  const a=sample(), b=sample()
  assert.equal(a.length,100)
  assert.equal(new Set(a.map(x=>x.profile.id)).size,100)
  assert.equal(JSON.stringify(a),JSON.stringify(b))
  for(const {profile:p,state:s} of a){
    for(const key of ['firstName','surname','profession','biography','family','appearance','preferences'])
      assert.ok(p[key])
    for(const key of ['goals','fears','interests','talents']) assert.ok(p[key].length>=2&&p[key].every(Boolean))
    assert.equal(Object.keys(s.needs).length,10)
    assert.deepEqual(Object.keys(s.levels),skills)
    assert.equal(Object.keys(p.traits).length,12)
    assert.ok(p.age>=7 && p.age<=85 && p.learningRate>=.65 && p.learningRate<=1.55)
    if(p.age<18) assert.equal(p.family,'с родными')
    assert.deepEqual(p.traits,traitsFor(p,42))
  }
  a[0].state.levels.care=0
  assert.notEqual(a[0].state.levels.care,b[0].state.levels.care)
  assert.notEqual(a[0].state.levels.care,a[0].profile.initial.care)
})

test('TownLife and TownBrain preserve names, look, role, dream and actual schedule without save data',()=>{
  const src=sources(), adapter=adaptTown(src,'w',7), all=adapter.residents
  assert.equal(all.length,src.town.length+src.brain.roles().length)
  assert.equal(all.length,15)
  for(const r of src.town) {
    const p=all.find(p=>p.id==='town-'+r.i)
    assert.equal(p.firstName,r.name)
    assert.equal(p.character,r.trait)
    assert.equal(p.profession,r.job)
    assert.equal(p.goals[0],src.stories.reply(r,{},{},2))
    assert.equal(p.appearance.preset,r.look)
    assert.equal(p.appearance.base,src.presets[r.look].base)
    assert.ok(p.traits[p.profileId.split('.')[2]]>=.65)
    assert.equal(adapter.activity(p.id,1),'sleep')
    assert.equal(adapter.activity(p.id,r.agenda.find(a=>a.action==='Завтракает').at+1),'eat')
    assert.ok(!('cash' in p || 'agenda' in p || 'home' in p))
  }
  for(const r of src.brain.roles()){
    const p=all.find(p=>p.id===r.id)
    const {from,...overrides}=r.look
    assert.equal(p.firstName,r.name)
    assert.equal(p.appearance.preset,from)
    assert.equal(p.appearance.uniform,r.uniform)
    assert.deepEqual(p.appearance.overrides,JSON.parse(JSON.stringify(overrides)))
    assert.equal(p.source.actorId,'crowd-'+r.id)
    for(const minute of [0,480,610,800,1200]){
      const ref=src.brain.sample(r.id,minute)
      assert.equal(adapter.activity(p.id,minute),ref.walk?'walk':ref.job)
    }
  }
  const p=all.find(x=>x.id==='sin-mechanic')
  const s=initial(p), verb=adapter.activity(p.id,620)
  assert.equal(verb,'repair')
  const next=apply(p,s,{actorId:p.id,worldId:p.worldId,cursor:1,kind:'activity',verb,minutes:20})
  assert.ok(next.levels.craft>s.levels.craft)
  assert.throws(()=>adapter.activity('unknown',1))
  assert.throws(()=>adapter.withPopulation(1))
  const templates=castTemplates(src.names,'w',7)
  assert.equal(templates.length,6)
  for(const t of templates) assert.equal(t.firstName,src.names[t.appearance.base])
  assert.ok(templates.every(t=>!all.some(p=>p.id===t.id)))
})

test('world and seed isolation, batches up to 10k, no clones or extreme-heavy distributions',()=>{
  const all=population('harbor',42,10000)
  assert.equal(all.length,10000)
  assert.deepEqual(population('harbor',42,1000),all.slice(0,1000))
  assert.deepEqual(population('harbor',42,100,9785),all.slice(9785,9885))
  assert.notDeepEqual(all[0].traits,population('harbor',41,1)[0].traits)
  assert.notDeepEqual(all[0].traits,population('lake',42,1)[0].traits)
  assert.ok(all.every(p=>validId(p.id)))
  for (const f of [p=>p.id,p=>JSON.stringify(p.traits),p=>JSON.stringify(p.appearance)])
    assert.equal(new Set(all.map(f)).size,10000)
  assert.equal(new Set(all.map(p=>p.firstName+' '+p.surname)).size,1920)
  const children=all.filter(p=>p.age<18).length, retired=all.filter(p=>p.age>=65).length
  assert.ok(children>1200 && children<2000 && retired>1100 && retired<1900)
  for(const key of axes){
    const v=all.map(p=>p.traits[key])
    assert.ok(v.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
    const mean=v.reduce((a,x)=>a+x,0)/v.length
    const sd=Math.sqrt(v.reduce((a,x)=>a+(x-mean)**2,0)/v.length)
    assert.ok(Math.abs(mean-.5)<.015 && sd>.1 && sd<.17,key)
    assert.ok(v.filter(x=>x<.1||x>.9).length<160)
  }
  for(const bad of [-1,10001,.5,Infinity]) assert.throws(()=>population('w',42,bad))
  assert.throws(()=>population('w',NaN))
  assert.throws(()=>population('w',1,10,Number.MAX_SAFE_INTEGER))
  assert.throws(()=>population('../',42))
})

test('10k profiles replay from independent pages and restore after practice',()=>{
  const a=population('harbor',42,10000)
  for(let offset=0;offset<a.length;offset+=1000){
    const page=population('harbor',42,1000,offset)
    for(const [i,p] of page.entries()){
      const original=a[offset+i]
      assert.equal(JSON.stringify(p),JSON.stringify(original))
      const state=apply(original,initial(original),{kind:'activity',worldId:p.worldId,actorId:p.id,
        cursor:1,verb:'read',minutes:60})
      assert.deepEqual(restore(p,JSON.stringify(state)),state)
    }
  }
})
