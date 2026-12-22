'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../walk');
const context=vm.createContext({console,Math,Map,Set,Float32Array});context.globalThis=context;
vm.runInContext(fs.readFileSync(path.join(dir,'window-life.js'),'utf8'),context);
const W=context.WindowLife;
const room=(home,name)=>({kind:'home',key:home.id+name,room:name,home,min:-1,max:1,slot:1});

test('свет горит только в комнате, где есть человек, и гаснет, когда он ушёл или лёг спать',()=>{
    let on=0,switches=0;
    for(let h=0;h<30;h++){
        const home=W.family('дом'+h),rooms=['k','l','b','c'].map(n=>room(home,n)),was={};
        for(let t=1440;t<2880;t+=1){
            const places=home.people.map(p=>W.person(p,t)?.room).filter(Boolean);
            for(const r of rooms){
                const s=W.state(r,t);
                if(s.on>0){on++;assert.ok(places.includes(r.room),home.id+' '+r.room+' '+t);}
                if((s.on>0)!==was[r.room]){switches++;was[r.room]=s.on>0;}
            }
        }
        // Глубокой ночью в доме темно, кроме короткого похода на кухню.
        const late=rooms.filter(r=>W.state(r,1440+275).on>0);
        assert.equal(late.length,0);
    }
    assert.ok(on>5000);assert.ok(switches/30>20,'жизнь видна: '+switches/30);
});

test('вошёл — темно, потом щёлкнул выключателем; перед выходом свет погас, а силуэт у двери',()=>{
    const home=W.family('дом3'),who=home.people[0];
    let v;for(let t=1440+1100;!v||v.to-v.from<20;t+=5)v=W.person(who,t);
    const r=room({...home,people:[who]},v.room);
    assert.equal(W.state(r,v.from+.3).on,0);
    assert.ok(W.state(r,v.from+2).on>.3);
    assert.equal(W.state(r,v.to-.1).on,0);
    const start=W.state(r,v.from+.8);
    assert.ok(start.near>0&&Math.abs(start.x)>.1);
});

test('горожанин: нет дома — темно, вернулся — светло, спит — темно',()=>{
    const home={id:'t',people:[{id:'town0',town:0}]},r=room(home,'k');
    const at=(place,action,walk=false)=>()=>({place,walk,at:{action,arrive:1000},next:{at:1050,action:'Спит'}});
    assert.equal(W.state(r,1020,at('shop','Покупает')).on,0);
    assert.equal(W.state(r,1020,at('home','Ужинает',true)).on,0);
    assert.equal(W.state(r,1020,at('home','Ужинает')).on,1);
    assert.equal(W.state(r,1020,at('home','Спит')).on,0);
});

test('пустая квартира тёмная, номер комнаты доходит до склеенной сетки',()=>{
    const home=W.family('дом1');
    for(let t=1440;t<2880;t+=7)for(const n of ['k','l','b','c'])
        assert.equal(W.state({...room(home,n),empty:()=>true},t).on,0);
    vm.runInContext(fs.readFileSync(path.join(dir,'city-render.js'),'utf8')+';globalThis.merge=cityGeometry;',context);
    context.THREE={BufferGeometry:class{constructor(){this.attributes={};}setAttribute(k,v){this.attributes[k]=v;}setIndex(){}computeBoundingSphere(){}},
        BufferAttribute:class{constructor(array){this.array=array;}}};
    context.Uint16Array=Uint16Array;context.Uint32Array=Uint32Array;
    const part=slot=>({attributes:{position:{count:1,array:[0,0,0]},normal:{array:[0,0,1]},aLife:{array:[.5,1,slot]}}});
    assert.deepEqual([...context.merge(context.THREE,[part(3),part(8)]).attributes.aLife.array],[.5,1,3,.5,1,8]);
});

test('у каждого горожанина есть дом с измеренными окнами, а в доме — его комнаты',()=>{
    const code=fs.readFileSync(path.join(dir,'town-life.js'),'utf8');
    const homes=eval(code.match(/const homes=(\[\[[\s\S]*?\]\]);/)[1]);
    assert.equal(homes.length,8);
    for(const [model] of homes){
        const own=W.facades[model].rows.flatMap(r=>r.rooms).filter(n=>n[0]==='0').map(n=>n[1]);
        for(const need of ['k','l','b'])assert.ok(own.includes(need),model+' '+need);
    }
});
