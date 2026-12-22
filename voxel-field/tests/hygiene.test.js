'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const land='riverside.walk.earth.v1',mood='riverside.walk.mood.v1';

function play(hero='resident',data=new Map()){
    const {ctx,world}=load();
    let time=1700000000000,tick;
    const listeners={},lines=[],events=[];
    const node=()=>({append(){},replaceChildren(icon,text){if(this.id==='mood-bubble')lines.push(text);},
        setAttribute(){},classList:{add(){}}});
    const listen=(name,fn)=>{listeners[name]=fn;};
    Object.assign(ctx,{
        Date:{now:()=>time},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},
        walkNotice(){},Math:Object.assign(Object.create(Math),{random:()=>.5}),
        MutationObserver:class{observe(){}},addEventListener:listen,
        document:{body:node(),head:node(),createElement:node,getElementById:()=>null,
            addEventListener:listen,querySelector:()=>null,hidden:false},
        setInterval(fn,ms){assert.equal(ms,500);tick=fn;},
        CustomEvent:class{constructor(type,o){this.type=type;this.detail=o?.detail;}},
        dispatchEvent(e){events.push(e);}
    });
    for(const file of ['turned-soil.js','earth.js','mood.js','object-acts.js']){
        vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
    }
    const earth=ctx.forestEarth(world),m=ctx.Mood;
    m.start(earth,{hero});
    return {ctx,earth,m,lines,events,
        advance(seconds){for(let i=0;i<2*seconds;i++){time+=500;tick();}},
        pause(){ctx.document.hidden=true;listeners.visibilitychange?.();time+=12*3600000;tick();
            ctx.document.hidden=false;listeners.visibilitychange?.();},
        leave(){listeners.pagehide();},
        act(act,completed,phase='end'){listeners['walk:act']({detail:{act,phase,completed,seconds:5}});}
    };
}


test('Если долго терпеть, случается «авария»: запах, грязная одежда и смущение',()=>{
    const {m,lines,events,advance,earth}=play();
    m.happen('fun',1);
    const joyBefore=m.joy;
    advance(72*36-4);
    assert.equal(m.hygiene.soiled,null,'пока ещё терпит');
    assert.equal(m.hygiene.urgent,true);
    advance(8);
    assert.equal(events.filter(e=>e.type==='riverside:accident').length,1);
    assert.equal(events[0].detail.kind,'pee','Math.random=.5 → описался');
    assert.equal(m.hygiene.soiled,'pee');
    assert.equal(m.hygiene.smelly,true);
    assert.equal(m.needs.toilet>95,true,'после аварии терпеть больше не нужно');
    assert.equal(m.needs.clean,0);
    assert.ok(m.joy<joyBefore-10,'радость падает');
    assert.ok(lines.includes('Ой…'));
    assert.equal(m.mood.id,'clean','первая просьба — помыться');
    advance(30);
    assert.ok(lines.includes('Ой… Надо помыться!'));
    // сохранение: после перезагрузки грязная одежда остаётся
    earth.saveNeeds('resident');
});

test('Раковина, душ и ванна убирают запах «аварии», прерванное мытьё — нет',()=>{
    const data=new Map([['riverside.walk.needs.v1.resident',JSON.stringify({toilet:80,clean:0,soiled:'pee',elapsed:0,meal:0})]]);
    const {m,act}=play('resident',data);
    assert.equal(m.hygiene.soiled,'pee','загрузка сохраняет аварию');
    act('shower',false);
    assert.equal(m.hygiene.soiled,'pee','прерванный душ не считается');
    act('wash',true);
    assert.equal(m.hygiene.soiled,null);
    assert.equal(m.needs.clean,50,'раковина отмывает наполовину');
    act('bath',true);
    assert.equal(m.hygiene.soiled,null);
    assert.equal(m.hygiene.smelly,false);
    assert.equal(m.needs.clean,100);
});

test('Давно не мылся — пахнет, но без аварии; туалет вовремя аварию отменяет',()=>{
    const data=new Map([['riverside.walk.needs.v1.resident',JSON.stringify({toilet:5,clean:13,elapsed:0,meal:0})]]);
    const {m,act,advance,events}=play('resident',data);
    assert.equal(m.hygiene.smelly,false);
    advance(90);
    assert.equal(m.hygiene.smelly,true,'чистота ниже 12 — пахнет');
    assert.equal(m.hygiene.soiled,null);
    act('toilet',true);
    advance(60);
    assert.equal(events.filter(e=>e.type==='riverside:accident').length,0);
    act('shower',true);
    assert.equal(m.hygiene.smelly,false);
});
