'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const land='riverside.walk.earth.v1',mood='riverside.walk.mood.v1';

function play(hero='resident',data=new Map()){
    const {ctx,world}=load();
    let time=1700000000000,tick;
    const listeners={},lines=[];
    const node=()=>({append(){},replaceChildren(icon,text){if(this.id==='mood-bubble')lines.push(text);},
        setAttribute(){},classList:{add(){}}});
    const listen=(name,fn)=>{listeners[name]=fn;};
    Object.assign(ctx,{
        Date:{now:()=>time},localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},
        walkNotice(){},Math:Object.assign(Object.create(Math),{random:()=>.5}),
        MutationObserver:class{observe(){}},addEventListener:listen,
        document:{body:node(),head:node(),createElement:node,getElementById:()=>null,
            addEventListener:listen,querySelector:()=>null,hidden:false},
        setInterval(fn,ms){assert.equal(ms,500);tick=fn;}
    });
    for(const file of ['turned-soil.js','earth.js','mood.js','object-acts.js']){
        vm.runInContext(fs.readFileSync(path.join(WALK,file),'utf8'),ctx,{filename:file});
    }
    const earth=ctx.forestEarth(world),m=ctx.Mood;
    m.start(earth,{hero});
    return {ctx,earth,m,lines,
        advance(seconds){for(let i=0;i<2*seconds;i++){time+=500;tick();}},
        pause(){ctx.document.hidden=true;listeners.visibilitychange?.();time+=12*3600000;tick();
            ctx.document.hidden=false;listeners.visibilitychange?.();},
        leave(){listeners.pagehide();},
        act(act,completed,phase='end',seconds=5){listeners['walk:act']({detail:{act,phase,completed,seconds}});}
    };
}

test('До первой еды появляются разные просьбы, сон не заглушает остальные',()=>{
    const data=new Map([[mood,JSON.stringify({energy:10})]]);
    const {m,lines,earth,advance,pause}=play('resident',data);
    assert.equal(earth.satiety('resident'),45);
    pause();
    assert.equal(earth.satiety('resident'),45);
    advance(900);
    assert.equal(earth.satiety('resident'),30);
    assert.equal(earth.family.mealTime.resident,0);
    assert.equal(m.state.counts.ate,undefined);
    advance(2700);
    for(const line of ['Пора бы поспать…','Хочу есть!','Мне нужно в туалет!']){
        assert.ok(lines.includes(line),line);
    }
    // Долго терпел — случилась «авария», и теперь просит помыться.
    assert.ok(lines.includes('Ой… Надо помыться!'));
    assert.ok(lines.length<=80,'Не повторять каждую просьбу на каждом такте');
    assert.equal(m.needs.satiety,0);
    assert.ok(m.needs.clean<=30&&m.hygiene.soiled);
});

test('Еда из урожая насыщает, неудачная запись не списывает продукт и голод',()=>{
    const {ctx,m,earth,advance,lines}=play();
    const {harvest}=earth.family;
    Object.assign(harvest,{carrot:2,flowers:1,porcini:1});
    advance(900);
    assert.equal(earth.useFood('flowers','eat','resident'),false);
    assert.equal(earth.useFood('porcini','eat','resident'),false);
    const write=ctx.localStorage.setItem;
    ctx.localStorage.setItem=()=>{throw Error('quota');};
    assert.equal(earth.useFood('carrot','eat','resident'),false);
    assert.equal(earth.satiety('resident'),30);
    assert.equal(earth.quantity('carrot'),2);
    ctx.localStorage.setItem=write;
    assert.ok(earth.useFood('carrot','eat','resident'));
    assert.equal(earth.snack(),'carrot');
    advance(.5);
    assert.equal(earth.satiety('resident'),50);
    assert.equal(earth.quantity('carrot'),1);
    assert.equal(m.state.counts.ate,1);
    assert.doesNotMatch(lines.at(-1),/Хочу есть/);
    advance(60);
    assert.equal(earth.satiety('resident'),49);
    assert.equal(m.state.counts.ate,1);
});

test('В ванной засчитывается только завершённое действие',()=>{
    const {ctx,act,advance,m}=play('lina');
    assert.ok(vm.runInContext("Object.values(objectActGroups).some(ids=>ids.includes('bath_toilet'))",ctx));
    advance(1800);
    const before=m.needs;
    assert.ok(before.toilet<30);
    act('toilet',false);act('bath',false);act('wash',false);act('shower',false);
    assert.deepEqual(m.needs,before);
    act('toilet',true);
    assert.equal(m.needs.toilet,100);
    assert.equal(m.needs.clean,before.clean-5);
    act('wash',true);
    assert.equal(m.needs.clean,before.clean+20);
    act('shower',true);
    assert.equal(m.needs.clean,100);
    advance(60);
    assert.ok(m.needs.clean<100);
    act('bath',true);
    assert.equal(m.needs.clean,100);
    const rested=m.needs;
    act('sleep',false,'start');advance(30);act('sleep',true);
    assert.deepEqual(m.needs,rested);
    assert.equal(m.energy,100);
});

test('Загрузка старого участка, смена героя и возврат сохраняют личные показатели',()=>{
    const family={satiety:{mark:63},mealTime:{mark:1450000000000},harvest:{apple:2}};
    const data=new Map([[land,JSON.stringify({family})],[mood,JSON.stringify({energy:38})]]);
    const first=play('mark',data);
    assert.equal(first.earth.satiety('mark'),63);
    first.advance(360);
    assert.equal(first.m.needs.satiety,57);
    assert.ok(first.earth.useFood('apple','eat','mark'));
    first.advance(133);
    assert.equal(first.m.needs.satiety,63);
    first.leave();
    const other=play('elina',data);
    assert.equal(other.m.needs.satiety,45);
    assert.equal(other.m.needs.toilet,72);
    assert.equal(other.m.energy,80);
    other.advance(420);other.leave();
    const back=play('mark',data);
    assert.deepEqual({...back.m.needs},{...first.m.needs});
    assert.equal(back.m.energy,first.m.energy);
    assert.equal(back.earth.quantity('apple'),1);
    back.pause();
    assert.deepEqual({...back.m.needs},{...first.m.needs});
});

test('Прежние блюда, улов и продажа урожая работают при новых потребностях',()=>{
    const data=new Map([['riverside.walk.catch','2']]);
    const {earth,advance}=play('ilya',data);
    const f=earth.family;
    f.harvest.carrot=1;
    assert.equal(earth.useFood('fish','cook','ilya'),true);
    assert.equal(earth.quantity('fishCooked'),1);
    assert.equal(earth.useFood('carrot','sell','ilya'),true);
    assert.equal(earth.quantity('carrot'),0);
    assert.equal(f.mealTime.ilya,0);
    advance(120);
    const before=earth.satiety('ilya');
    assert.equal(earth.useFood('fishCooked','eat','ilya'),true);
    assert.equal(earth.satiety('ilya'),before+25);
    assert.equal(earth.quantity('fish'),1);
    assert.equal(earth.useFood('fish','eat','ilya'),true);
    assert.equal(earth.satiety('ilya'),before+30);
    assert.equal(earth.satiety('lina'),45);
    assert.equal(earth.quantity('fish'),0);
});

test('Лёг и сразу встал — бодрость не прибавляется; желания не повторяются через одно',()=>{
    const {m,act,advance}=play('resident',new Map([[mood,JSON.stringify({energy:40})]]));
    act('sleep',false,'end',1);act('nap',false,'end',1);
    assert.ok(m.energy<=40);
    act('sleep',true);assert.equal(m.energy,100);
    const seen=[];
    for(let i=0;i<8;i++){
        m.state.wish=null;m.state.nextWishAt=0;advance(.5);
        assert.ok(!seen.slice(-2).includes(m.state.wish.id),seen+' → '+m.state.wish.id);
        seen.push(m.state.wish.id);
    }
});
