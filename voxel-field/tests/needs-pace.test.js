'use strict';
// «Только покушал — уже хочет есть, только помылся — через секунду воняет» (22.12.2026).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');

function play(saved){
    const data=new Map([['riverside.walk.needs.v1.resident',JSON.stringify({elapsed:0,meal:0,toilet:90,clean:90,...saved})]]);
    const {ctx,world}=load();
    let time=1700000000000,tick;
    const listeners={},events=[];
    const node=()=>({append(){},replaceChildren(){},setAttribute(){},classList:{add(){}}});
    const listen=(name,fn)=>{listeners[name]=fn;};
    Object.assign(ctx,{
        Date:{now:()=>time},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},
        walkNotice(){},MutationObserver:class{observe(){}},addEventListener:listen,
        document:{body:node(),head:node(),createElement:node,getElementById:()=>null,
            addEventListener:listen,querySelector:()=>null,hidden:false},
        setInterval(fn){tick=fn;},
        CustomEvent:class{constructor(type,o){this.type=type;this.detail=o?.detail;}},
        dispatchEvent(e){events.push(e.type);}
    });
    for(const file of ['turned-soil.js','earth.js','mood.js','object-acts.js'])
        vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
    const earth=ctx.forestEarth(world),m=ctx.Mood;
    m.start(earth,{hero:'resident'});
    const emit=(act,phase,completed)=>listeners['walk:act']({detail:{act,phase,completed,seconds:10}});
    const advance=seconds=>{for(let i=0;i<2*seconds;i++){time+=500;tick();}};
    return {earth,m,advance,accidents:()=>events.filter(e=>e==='riverside:accident').length,
        act(name,seconds=10){emit(name,'start',false);advance(seconds);emit(name,'end',true);}};
}

test('Очень голодный съел одну морковку — 15 минут не просит есть',()=>{
    const {earth,m,advance}=play();
    earth.family.satiety.resident=3;earth.family.harvest.carrot=1;
    assert.ok(earth.useFood('carrot','eat','resident'));
    advance(15*60);
    assert.ok(m.needs.satiety>30,'сытость '+m.needs.satiety);
});

test('Помылся, когда хотел в туалет, — не пахнет ни через секунду, ни через 10 минут',()=>{
    for(const how of ['shower','bath','wash']){
        const {m,act,advance,accidents}=play({toilet:.4,clean:5});
        act(how);
        advance(2);
        assert.equal(m.hygiene.smelly,false,how);
        advance(600);
        assert.equal(accidents(),0,how);
        assert.equal(m.hygiene.smelly,false,how);
    }
});

test('После «аварии» раковина тоже убирает запах, если душа дома нет',()=>{
    const {m,act,advance}=play({clean:0,soiled:'pee'});
    assert.equal(m.hygiene.smelly,true);
    act('wash');advance(600);
    assert.equal(m.hygiene.smelly,false);
});

test('Чистый и сытый герой полчаса ни о чём не просит',()=>{
    const {earth,m,advance}=play({toilet:100,clean:100});
    earth.family.satiety.resident=100;
    advance(30*60);
    for(const v of [m.needs.satiety,m.needs.clean,m.needs.toilet])assert.ok(v>30,String(v));
});
