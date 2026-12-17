'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}
vm.runInContext('Math.random=()=>.37',c);

async function actor(id){
    const child=id==='dress'||id==='rumi';
    const a=await c.loadForestActor('resident',1.7,child?'elina':id,child?{base:'elina',height:1.2,costume:id}:null);
    const lids=[];
    a.body.traverse(m=>{
        for(const key of ['Blink','Blink.L','Blink.R']){
            const k=m.morphTargetDictionary?.[key];
            if(k!=null)lids.push(()=>m.morphTargetInfluences[k]);
        }
    });
    assert.ok(lids.length);
    const aim=x=>a.life.lookAt(new T.Vector3(x,child?1.02:1.50,-.82));
    const tick=hz=>{
        a.play('idle',24,1/hz,.15);
        return lids.map(f=>f());
    };
    return {aim,tick,dispose:()=>a.dispose?.()};
}

test('A large switch between speakers closes both eyelids once without affecting first contact or small corrections',async()=>{
    for(const id of ['resident','mark','lina','ilya','dress','rumi'])for(const hz of [15,30,60]){
        const {aim,tick,dispose}=await actor(id);
        const label=id+' '+hz+' Hz';
        aim(-1.2);
        for(let i=0;i<hz;i++){
            if(i===hz-2)aim(-1);
            assert.ok(Math.max(...tick(hz))<.16,label+' first look');
        }
        aim(1.2);
        const blink=Array.from({length:Math.ceil(.4*hz)},()=>Math.min(...tick(hz)));
        const peak=blink.indexOf(1);
        assert.ok(peak>0&&peak/hz<.16,label+' no contact '+blink);
        assert.ok(blink.slice(peak+1).some(x=>x>.05&&x<.95),label+' missing release');
        assert.ok(blink.at(-1)<.1,label+' did not reopen');
        aim(-1.2);
        for(let i=0;i<.4*hz;i++)assert.ok(Math.max(...tick(hz))<.16,label+' immediate retrigger');
        dispose();
    }
});

test('A spontaneous blink reaches contact even when its peak falls between frames',async()=>{
    const {tick,dispose}=await actor('resident');
    let closed=0;
    for(let i=0;i<4*15;i++)if(Math.min(...tick(15))===1)closed++;
    assert.equal(closed,1);
    dispose();
});
