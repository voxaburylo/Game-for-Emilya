'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,noop}=require('../tools/actor-harness');

async function fleet(ground,profile,earth,keys={}){
    const node=()=>({style:{},classList:{add:noop,toggle:noop,remove:noop},
        getContext:()=>({fillRect:noop,strokeRect:noop,fillText:noop,createRadialGradient:()=>({addColorStop:noop})}),
        setAttribute:noop,addEventListener:noop,append:noop,querySelector:node,querySelectorAll:()=>[]});
    const document={...node(),createElement:node,head:node(),body:node()};
    const ctx=vm.createContext({THREE,fitLimb:vm.runInContext('fitLimb',require('../tools/actor-harness').context),window:{addEventListener:noop},document,addEventListener:(event,handler)=>{keys[event]=handler;},
        clearTimeout:noop,setTimeout:noop,performance,matchMedia:()=>({matches:false}),localStorage:{getItem:()=>JSON.stringify(profile),setItem:noop}});
    const pending=[];
    // Match Three's typed-array realm so quantized positions can be decoded.
    const context=vm.createContext({THREE:{...THREE},console,URL,Blob,TextDecoder,
        Uint8Array,Uint16Array,Int16Array,Int8Array,Uint32Array,Float32Array,ArrayBuffer,
        Image:class {set src(v){this.height=1;queueMicrotask(()=>this.onload())}}});
    context.self=context;
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/gltf-loader.js'),'utf8'),context);
    class Loader extends context.THREE.GLTFLoader {
        load(url,ready){
            const b=fs.readFileSync(path.join(__dirname,'../walk',url));
            pending.push(this.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'').then(ready));
        }
    }
    for(const file of ['tyre-tracks','tipper','haul','soil-trailer','backhoe-rig','backhoe','backhoe-controls','tractor'])vm.runInContext(
        fs.readFileSync(path.join(__dirname,'../walk',file+'.js'),'utf8'),ctx,{filename:file});
    const machine=ctx.createTractor({...THREE,GLTFLoader:Loader},new THREE.Scene(),{ground,earth,limit:300,message:noop});
    await Promise.all(pending);
    machine.state.tractor.owned=machine.state.jcb.owned=machine.state.trailer.owned=true;
    machine.update(.1,null,{forward:0,right:0});
    return machine;
}

test('Ладони водителей разного роста держат обод на повороте и склоне',async()=>{
    const {context}=require('../tools/actor-harness');
    const m=await fleet((x,z)=>12+.12*z-.08*x);
    const v=()=>new THREE.Vector3();
    for(const model of ['resident','mark','lina','ilya'])for(const height of [1.50,1.75,1.95]){
        const actor=await context.loadForestActor('resident',height,model);
        for(const kind of ['tractor','jcb']){
            const loader=kind==='jcb',body=m.objects[kind];
            m.select(kind);m.put(0,0,.8);m.enter(kind);
            for(const right of [-1,0,1]){
                for(let i=0;i<8;i++)m.update(.1,null,{forward:0,right});
                m.poseDriver(actor,.1);
                for(const side of ['l','r']){
                    const hand=body.worldToLocal(actor.grip[side].point(v()));
                    const centre=loader?v().set(0,1.59,-.123):v().set(-.065,1.69,-.28);
                    assert.ok(Math.abs(hand.distanceTo(centre)-(loader?.16:.225))<.005,kind+' '+model+' '+height);
                    assert.equal(hand.x>centre.x,side==='l');
                }
            }
            m.exit();
        }
    }
});

test('Полуоси и ступицы остаются соединены при повороте и ходе подвески',async()=>{
    const m=await fleet((x,z)=>10+.16*Math.sin(x+z*.82));
    for(const name of ['tractor','jcb']){
        m.select(name);m.put(0,0,0);m.enter(name);
        const body=m.objects[name],links=body.getObjectByName('axleLinks');
        assert.equal(links.count,9);
        const matrix=new THREE.Matrix4(),end=new THREE.Vector3();
        for(let i=0;i<40;i++){
            m.update(.05,null,{forward:.8,right:i>19?-1:1});
            body.userData.wheels.forEach((w,k)=>{
                links.getMatrixAt(k,matrix);
                end.set(0,1,0).applyMatrix4(matrix);
                assert.ok(end.distanceTo(w.o.position)<1e-5);
                links.getMatrixAt(4+k,matrix);
                const axis=end.set(0,1,0).transformDirection(matrix);
                const normal=new THREE.Vector3(Math.sign(w.x),0,0).applyQuaternion(w.o.quaternion);
                assert.ok(axis.dot(normal)>.99999);
            });
        }
        m.exit();
    }
});

test('Ведущие колёса буксуют по отдельности, шины очищаются на сухом участке',async()=>{
    let wet=true;
    const soil={wheelSoftness:x=>wet&&x>0?1:.18,rutAt:()=>.14,rut:()=>.14,
        rutCommit:()=>false,landscapeAt:noop,bedAt:noop,save:noop};
    const m=await fleet(()=>10,{},soil);
    m.put(0,0,0);m.enter();
    const wheels=m.objects.tractor.userData.wheels;
    const step=(forward,frames)=>{for(let i=0;i<frames;i++)m.update(.05,null,{forward,right:0});};
    step(1,25);
    const dry=wheels.find(w=>w.x<0&&!w.front),mud=wheels.find(w=>w.x>0&&!w.front);
    assert.ok(mud.o.rotation.x* mud.r>dry.o.rotation.x*dry.r+1);
    assert.ok(mud.scrub>1&&dry.scrub===0);
    assert.ok(wheels.every(w=>!w.front||!w.scrub));
    const buildup=mud.coating.value;
    assert.ok(buildup>.5&&dry.coating.value===0);
    step(0,20);
    const stopped=mud.o.rotation.x;
    step(0,10);
    assert.equal(mud.o.rotation.x,stopped);
    assert.equal(mud.scrub,0);
    step(-1,8);
    assert.ok(mud.scrub<0&&mud.o.rotation.x<stopped);
    wet=false;
    step(1,90);
    assert.equal(mud.scrub,0);
    assert.ok(mud.coating.value<buildup*.75);
});

test('Глубокая колея замедляет разгон, можно плавно выехать задним ходом',async()=>{
    let depth=0;
    const soil={wheelSoftness:()=>1,rutAt:()=>depth,rut:()=>.01,
        rutCommit:()=>false,landscapeAt:noop,bedAt:noop,save:noop};
    const keys={};
    const m=await fleet(()=>10,{},soil,keys);
    function drive(power,low=false){
        m.put(0,0,0);m.enter();
        if(low)keys.keydown({code:'KeyL',preventDefault:noop});
        for(let i=0;i<32;i++)m.update(.05,null,{forward:power,right:0});
        const travel=m.box.z;
        m.exit();
        return travel;
    }
    const meadow=drive(1);
    depth=.18;
    const trench=drive(1);
    assert.ok(trench>0&&trench<meadow*.8);
    assert.ok(drive(-.38)<-.3);
    const crawl=drive(1,true);
    assert.ok(crawl>trench&&crawl<1.85*1.6);
    // Leaving the cab returns the gearbox to normal.
    assert.ok(Math.abs(drive(1)-trench)<.001);
});

test('При повороте к стреле руки отпускают руль, в самосвале водитель сидит у своего руля',async()=>{
    const {context}=require('../tools/actor-harness');
    const m=await fleet(()=>10,{tipper:{owned:true,x:20,z:12,yaw:.3,soil:.25}});
    const actor=await context.loadForestActor('resident',1.76,'mark');
    m.enter('jcb');
    const initial=m.seat(actor.height);
    for(const turn of [0,.5,1]){
        m.poseDriver(actor,1/30,turn);
        assert.ok(Math.abs(actor.body.rotation.y-initial.yaw-(1-turn)*Math.PI)<1e-6);
    }
    for(const side of ['l','r']){
        const hand=m.objects.jcb.worldToLocal(actor.grip[side].point(new THREE.Vector3()));
        assert.ok(hand.z<initial.seatZ);
    }
    m.exit();m.enter('tipper');
    m.update(.1,null,{forward:0,right:1});
    m.poseDriver(actor,.1);
    const truck=m.objects.tipper;
    const seat=truck.worldToLocal(actor.body.position.clone());
    assert.ok(seat.distanceTo(new THREE.Vector3(.44,1.4,1.37))<1e-5);
    for(const side of ['l','r']){
        const hand=truck.worldToLocal(actor.grip[side].point(new THREE.Vector3()));
        assert.ok(Math.abs(hand.distanceTo(truck.userData.rim.position)-.19)<.005);
    }
    assert.equal(m.haul.volume,.25);
});
