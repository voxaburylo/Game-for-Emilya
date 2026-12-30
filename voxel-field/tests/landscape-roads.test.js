'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const {survey,routes,stock}=require('../tools/landscape-audit');
const {createCarPhysics}=require('../walk/car-physics');
const game=load();
test('Ухил через кожні 25 см, стики, поперечний нахил, габарит та повороти',()=>{
    // Заезды к участкам круче и уже: их пределы в landscape-plots.test.js.
    for(const r of survey(game,routes(game).filter(r=>!r.access)))assert.equal(r.issues.length,0,r.id+' '+JSON.stringify(r.issues[0]));
    const r=game.plan.roads[0];
    assert.ok(survey(game,[r],[{...r.samples[2],type:'fence'}])[0].issues.some(p=>p.flags.includes('fence')));
});
test('Хетчбек на чотирьох колесах проїжджає кожен маршрут в обидва боки',async()=>{
    const C=await import('../walk/vendor/cannon-es.min.js');
    const {field,plan}=game;
    const objects=stock();
    for(const [x,z,type] of game.world.plants)if(/^(forest_|wild_rock)/.test(type))objects.push({x,z,r:.46});
    for(const {item:o} of plan.buildings)if(o.w&&o.d)objects.push({x:o.x,z:o.z,hw:o.w/2,hd:o.d/2,rot:o.r});
    const collision={gather(x0,z0,x1,z1){
        return objects.filter(o=>o.x>x0-3&&o.x<x1+3&&o.z>z0-3&&o.z<z1+3);
    }};
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    const errors=[];
    for(const r of routes(game))for(const reverse of [false,true]){
        const s=reverse?r.samples.slice().reverse():r.samples;
        const P=createCarPhysics(C,{ground:field.height,collision,
            soft:(x,z)=>{const d=plan.dirtAt(x,z);return d ? .21+.79*d.wet : 0;}});
        const first=s[0],end=s.at(-1),c={model:'hatchback',x:first.x,z:first.z,
            rot:Math.atan2(s[1].x-first.x,s[1].z-first.z),hw:.85,hd:2.05,v:0,steer:0,slip:0};
        const gap=p=>Math.hypot(c.x-p.x,c.z-p.z);
        P.attach(c,wheels);
        let off=0,i=1;
        for(let n=0;n<s.length*22+100&&gap(end)>1.25;n++){
            while(i<s.length-1&&gap(s[i])<4)i++;
            const e=Math.atan2(s[i].x-c.x,s[i].z-c.z)-c.rot;
            const turn=-Math.atan2(Math.sin(e),Math.cos(e))*2.8;
            P.step(1/30,n<10?0:c.v<6?1:0,Math.max(-1,Math.min(1,turn)),c.v>7);
            off=Math.max(off,plan.lineGap(s,c.x,c.z));
            if(off>r.half)break;
        }
        // Заезд к участку без отбойников и канав: колесо может на 20 см задеть обочину.
        if(!(off<=r.half-c.hw+(r.access?.2:0)&&gap(end)<=1.25))
            errors.push([r.to||r.item?.id,reverse,i,off.toFixed(2),gap(end).toFixed(1)]);
        P.detach();
    }
    assert.deepEqual(errors,[]);
});
test('Техніка власника лишається на місці, стара виставкова стоянка більше не перекриває дорогу',()=>{
    const c=require('node:vm').createContext({});
    require('node:vm').runInContext(require('node:fs').readFileSync(require.resolve('../walk/tractor.js'),'utf8'),c);
    for(const [which,z] of [['jcb',3.5],['trailer',15.4]]){
        const old={x:-25,z,yaw:1.57,owned:false};
        assert.ok(c.displayParking(which,old).x<-30);
        for(const saved of [{...old,owned:true},{...old,loan:true},{...old,x:-80}])
            assert.equal(c.displayParking(which,saved),saved);
    }
});
