'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,context}=require('../tools/actor-harness');
const source=['net-crowd.js','net.js'].map(f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8')).join('\n');

// No sockets, database or timers. Feed the actual receiver the same rounded
// samples sent by the other client. Time advances only in step().
function room({floor=()=>0,real=false}={}){
    let now=1000,pos,leave;
    const channel={subscribe(){},on(kind,opts,fn){
        if(opts.event==='pos')pos=fn;
        if(opts.event==='leave')leave=fn;
    }};
    const sink={append(){}},tags={measureText:()=>({width:10}),beginPath(){},roundRect(){},fill(){},fillText(){}};
    const scene=new THREE.Scene(),actors=[];
    const ctx=vm.createContext({URLSearchParams,location:{search:''},performance:{now:()=>now},
        document:{createElement:()=>({getContext:()=>tags}),head:sink,body:sink},window:{},setInterval(){},addEventListener(){},
        Account:{client:{channel:()=>channel}},supabase:{},console:{warn(_,error){throw error;}},
        PersonLook:{clean:look=>look},
        createResidentGait(actor,physics){
            const gait=real?context.createResidentGait(actor,physics):null;
            return {
                update(dt,speed){actor.paces.push(speed);gait?.update(dt,speed);},
                reset(){actor.resets++;gait?.reset();}
            };
        }
    });
    vm.runInContext(source,ctx);
    let pending;
    function loadResident(model,look){
        pending=(async()=>{
            const a=real?await context.loadForestActor('resident',1.76,model):{body:new THREE.Group(),play(){}};
            const play=a.play.bind(a);
            Object.assign(a,{model,look,paces:[],clips:[],resets:0,play(...args){a.clips.push(args[0]);return play(...args);}});
            scene.add(a.body);actors.push(a);
            return a;
        })();
        return pending;
    }
    const player={x:0,z:0};
    const net=ctx.createNet(THREE,scene,{earth:{},furniture:{},floor,loadResident,self:()=>player,names:{mark:'Марк',elina:'Элина'}});
    return {
        actors,player,net,
        async send(patch={}){
            const o={id:'friend',x:0,z:0,yaw:0,model:'mark',anim:'walk',rate:24,...patch};
            if(o.y===undefined)o.y=+floor(o.x,o.z).toFixed(2);
            pos({payload:o});await pending;
            return actors.at(-1);
        },
        step(dt){now+=dt*1000;net.update(dt);},
        leave(){leave({key:'friend'});}
    };
}

for(const fps of [15,30,60]){
    test('Ровный шаг по склону между сетевыми пакетами при '+fps+' Гц',async t=>{
        const floor=(x,z)=>.34*z,g=room({floor}),actor=await g.send();
        const dt=1/fps,period=Math.ceil(.12*fps);
        let previous=0,maxGap=0;
        const speeds=[];
        for(let i=0;i<fps*2;i++){
            if(i&&i%period===0)await g.send({z:+(-1.5*i*dt).toFixed(2)});
            g.step(dt);
            const {x,y,z}=actor.body.position;
            if(i>=fps/2){
                speeds.push((previous-z)/dt);
                maxGap=Math.max(maxGap,Math.abs(y-floor(x,z)));
            }
            previous=z;
        }
        const lo=Math.min(...speeds),hi=Math.max(...speeds);
        t.diagnostic('Скорость '+lo.toFixed(3)+'–'+hi.toFixed(3)+' м/с, перепад опоры '+(100*maxGap).toFixed(2)+' см');
        assert.ok(Math.abs(lo-1.5)<.03&&Math.abs(hi-1.5)<.03);
        assert.ok(maxGap<.001);
        const paces=actor.paces.slice(-speeds.length);
        assert.equal(paces.length,speeds.length);
        assert.ok(paces.every((v,i)=>Math.abs(speeds[i]-v)<1e-6));
    });
}

test('Остановка без следующего пакета и перенос на карте не вызывают бег на месте',async()=>{
    const g=room(),a=await g.send();
    g.step(.13);
    await g.send({z:-.4,anim:'run'});
    g.step(.05);
    assert.ok(a.paces.at(-1)>2.5);
    for(let i=0;i<10;i++)g.step(.05);
    assert.equal(a.paces.at(-1),0);
    assert.equal(a.body.position.z,-.4);
    await g.send({z:-12});
    g.step(.016);
    assert.equal(a.body.position.z,-12);
    assert.equal(a.paces.at(-1),0);
    assert.ok(a.resets>0);
});

test('Плавание, посадка, копание и другой этаж сохраняют полученные позу и высоту',async()=>{
    const g=room(),a=await g.send();
    g.step(.13);
    for(const [anim,y] of [['swim',.6],['sit',.9],['dig',0],['walk',2.8],['idle',.4]]){
        await g.send({anim,y});
        g.step(.13);
        assert.equal(a.body.position.y,y);
        assert.equal(a.clips.at(-1),anim);
    }
    assert.equal(a.resets,1);
    await g.send({anim:'idle'});
    g.step(.13);
    assert.equal(a.paces.at(-1),0);
    assert.equal(a.body.position.y,0);
});

test('Локальная постройка, появившаяся между пакетами, не переносит гостя на другой этаж',async()=>{
    let floor=0;
    const g=room({floor:()=>floor}),a=await g.send({anim:'idle'});
    g.step(.13);
    floor=2.6;
    g.step(.03);
    assert.equal(a.body.position.y,0);
    assert.equal(a.clips.at(-1),'idle');
    assert.equal(a.resets,1);
    await g.send({anim:'walk',y:2.6,z:-.25});
    g.step(.13);
    assert.equal(a.body.position.y,2.6);
    assert.ok(a.paces.at(-1)>0);
});

test('После паузы в сети нет рывка или шага сверх предельной скорости',async()=>{
    const g=room(),a=await g.send();
    g.step(.13);
    let prev=0;
    for(const z of [-.7,-1.4,-2.1,-2.8]){
        await g.send({z,anim:'run'});
        for(let i=0;i<8;i++){
            g.step(1/60);
            const v=(prev-a.body.position.z)*60;
            assert.ok(Math.abs(a.paces.at(-1)-v)<1e-6);
            assert.ok(v<=5.50001&&v>=0);
            prev=a.body.position.z;
        }
    }
    for(let i=0;i<48;i++)g.step(1/60);
    assert.equal(a.paces.at(-1),0);
    await g.send({z:-3.1});
    g.step(1/60);
    assert.ok(a.paces.at(-1)>1);
    for(let i=0;i<15;i++)g.step(1/60);
    assert.equal(a.body.position.z,-3.1);
    assert.equal(a.paces.at(-1),0);
});

test('При смене модели и внешности другой житель получает новый шаг',async()=>{
    const g=room(),old=await g.send();
    g.step(.13);
    const elina=await g.send({model:'elina',z:-.2});
    g.step(.13);
    assert.equal(elina.model,'elina');
    assert.equal(old.body.parent,null);
    assert.equal(elina.paces.length,1);
    const dressed=await g.send({model:'elina',look:{base:'elina',height:1.15}});
    g.step(.13);
    assert.equal(elina.body.parent,null);
    assert.equal(dressed.look.height,1.15);
    assert.equal(dressed.paces.length,1);
    await g.send({model:'unknown'});g.step(.13);
    assert.equal(g.actors.length,3);
    assert.equal(dressed.paces.length,2);
    g.leave();g.step(.13);
    assert.equal(dressed.body.parent,null);
    assert.equal(g.net.people.length,0);
});

test('У героя вдали остаётся обычный клип, после сближения шаг привязан к опоре',async()=>{
    const g=room(),a=await g.send({x:75});
    g.step(.13);
    assert.equal(a.paces.length,0);
    g.player.x=75;
    await g.send({x:75,z:-.2});
    g.step(.13);
    assert.ok(a.paces.at(-1)>0);
    assert.ok(Math.abs(a.paces.at(-1)+a.body.position.z/.13)<1e-6);
    g.player.x=0;g.step(.13);
    assert.equal(a.resets,1);
});

test('Сетевой шаг на настоящей модели переносит вес, остановка и смена действия оставляют скелет конечным',async()=>{
    const g=room({real:true}),a=await g.send({model:'elina'});
    const ankle=new THREE.Vector3(),heights=[];
    for(let i=0;i<60;i++){
        if(i&&i%4===0)await g.send({model:'elina',z:-.2*(i/4)});
        g.step(1/30);
        heights.push(a.joints.footl.getWorldPosition(ankle).y);
    }
    assert.ok(Math.max(...heights)-Math.min(...heights)>.025);
    await g.send({model:'elina',anim:'sit',z:-2.8,y:.7});
    g.step(.1);
    await g.send({model:'elina',anim:'idle',z:-2.8});
    for(let i=0;i<36;i++)g.step(1/30);
    for(const foot of [a.joints.footl,a.joints.footr]){
        const p=foot.getWorldPosition(ankle);
        assert.ok(Number.isFinite(p.x+p.y+p.z)&&Math.abs(p.y-.06)<.02);
    }
    assert.equal(a.paces.at(-1),0);
});
