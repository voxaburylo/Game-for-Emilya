'use strict';
// «Веди меня»: дорога к месту, выбранному на карте.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const src=f=>fs.readFileSync(path.join(WALK,f),'utf8');

function guide({roads=null,wheels=()=>false,hidden=()=>false}={}){
    const el=()=>({style:{},textContent:'',hidden:false,append(){},setAttribute(){},
        classList:{s:new Set(),add(c){this.s.add(c);},remove(c){this.s.delete(c);}},parts:{},
        querySelector(q){return this.parts[q]??=el();},getContext:()=>({fillText(){}}),toDataURL:()=>'data:x'});
    const timers=[],ctx=vm.createContext({Math,Number,document:{createElement:el,body:el()},performance:{now:()=>0},
        setTimeout:f=>timers.push(f),clearTimeout(){}});
    vm.runInContext(src('goal-trail.js')+src('way-guide.js')+'\nthis.WayGuide=WayGuide;this.createWayGuide=createWayGuide;',ctx);
    const trail={target:null,shows:0,show(t){this.target=t;this.shows++;},hide(){this.target=null;},update(p,t,lane){this.lane=lane;}};
    const way=ctx.createWayGuide({trail,roads,view:()=>({x:0,z:1}),wheels,hidden});
    return {ctx,way,trail,timers};
}

test('стрелка кружка: прямо, направо, налево, назад — как видит камера',()=>{
    const {WayGuide:W}=guide().ctx,p={x:0,z:0};
    // Камера смотрит на −z (север вверху карты): восток (+x) справа.
    const turn=(x,z)=>W.turn(p,{x,z},0,-1);
    assert.ok(Math.abs(turn(0,-5))<1e-9);
    assert.ok(Math.abs(turn(5,0)-Math.PI/2)<1e-9,'восток — направо');
    assert.ok(Math.abs(turn(-5,0)+Math.PI/2)<1e-9,'запад — налево');
    assert.ok(Math.abs(Math.abs(turn(0,5))-Math.PI)<1e-9);
    const q=W.ahead(p,[{x:4,z:0},{x:4,z:10}],7);
    assert.ok(Math.abs(q.x-4)<1e-9&&Math.abs(q.z-3)<1e-9,'точка впереди — за поворотом дороги');
});

test('от дома до гонок, леса и города: сухая дорога и дошли до самого места',()=>{
    const {plan,riverLevel,field,D,ctx}=load();
    vm.runInContext(src('road-way.js')+'\nthis.createRoadWay=createRoadWay;',ctx);
    const spur=vm.runInContext('raceSpur',ctx),gate=vm.runInContext('raceGate',ctx);
    // На мосту под ногами настил: точки дорог с пометкой bridge сухие.
    const decks=[...plan.roads,...(plan.live?.roads||[])].flatMap(r=>r.samples).filter(p=>p.bridge);
    const wet=(x,z)=>field.mapHeight(x,z)<riverLevel+.04&&!decks.some(p=>Math.hypot(p.x-x,p.z-z)<3);
    const roads=ctx.createRoadWay({wet,lines:()=>[...plan.roads.filter(r=>!r.access),...(plan.live?.roads||[])].map(r=>r.samples).concat([spur.line])});
    const home={x:-4,z:36};
    const goals=[{name:'гонки',x:gate.arrive.x,z:gate.arrive.z},...D.filter(d=>!d.home)];
    for(const to of goals){
        const way=roads.way(home,to);
        assert.ok(way,to.name+': дорога есть');
        const end=way.at(-1);
        assert.ok(Math.hypot(end.x-to.x,end.z-to.z)<.01,to.name);
        let len=0,water=0,a=way[0];
        for(const b of way){
            const d=Math.hypot(b.x-a.x,b.z-a.z),n=Math.ceil(d);len+=d;
            for(let i=0;i<n;i++)if(wet(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))water++;
            a=b;
        }
        const straight=Math.hypot(to.x-home.x,to.z-home.z);
        assert.ok(water<=2,to.name+': не по воде ('+water+' м)');
        assert.ok(len<straight*2.4,to.name+': без большого крюка '+Math.round(len)+' / '+Math.round(straight));
    }
});

test('дорога держится, пока не дошёл; за рулём стрелки крупнее и конец раньше; пришёл — всё убралось само',()=>{
    let drive=false;
    const g=guide({wheels:()=>drive});
    g.way.go({x:40,z:0,icon:'🏁'});
    g.way.update({x:0,z:0},0);
    assert.ok(g.way.active&&g.trail.target.x===40&&!g.trail.lane.drive);
    g.way.update({x:10,z:0},100);
    assert.equal(g.trail.shows,1,'цель не показывается заново каждый кадр');
    drive=true;g.way.update({x:20,z:0},200);
    assert.ok(g.trail.lane.drive);
    g.way.update({x:33,z:0},300);
    assert.ok(!g.way.active,'за рулём 9 м до места — приехали');
    assert.equal(g.trail.target,null);
    g.timers.at(-1)();
});

test('нажал на кружок — дорога убрана; в комнате и в стройке кружок спрятан, потом вернулся',()=>{
    let off=false;
    const g=guide({hidden:()=>off});
    g.way.go({x:0,z:50});g.way.update({x:0,z:0},0);
    off=true;g.way.update({x:0,z:0},10);
    assert.equal(g.trail.target,null);assert.ok(g.way.active);
    off=false;g.way.update({x:0,z:0},20);
    assert.equal(g.trail.target.z,50);
    g.way.stop();assert.ok(!g.way.active);assert.equal(g.trail.target,null);
});

test('друг ушёл — дорога ведёт за ним; вышел из игры — дорога пропала',()=>{
    let at={x:0,z:50};
    const g=guide();
    g.way.go({x:0,z:50,at:()=>at});g.way.update({x:0,z:0},0);
    at={x:30,z:50};g.way.update({x:0,z:0},1500);
    assert.equal(g.trail.target.x,30);
    at=null;g.way.update({x:0,z:0},3000);
    assert.ok(!g.way.active);
});
