'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE:T,context:c,noop}=require('../tools/actor-harness');
c.Image=class{set src(v){this.height=1;queueMicrotask(()=>this.onload());}};
c.window={addEventListener:noop};c.setTimeout=c.setInterval=noop;
c.document.createElement=()=>({style:{},dataset:{},setAttribute:noop,addEventListener:noop});
for(const file of ['wildlife','animal-care','pets'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+file+'.js'),'utf8'),c);
async function fixture(kind,fps=30,floor=()=>0){
    c.localStorage={getItem:()=>JSON.stringify({pets:[{kind,x:0,z:0}]})};
    const collision={move:(x,z,X,Z)=>({x:X,z:Z})};
    const pets=c.createPets(T,new T.Scene(),{earth:{revision:1,landscape:new Map(),foundationAt:()=>false},
        collision,floor,message:noop});
    const p=pets.pets[0];
    for(let i=0;i<50&&!p.anim;i++)await new Promise(r=>setImmediate(r));
    assert.ok(p.anim,'GLB loaded');
    function go(fast=false,z=3.8){
        p.mode='home';p.path=[{x:0,z}];p.goal={near:.1,fast,then:'look'};p.doing='walk';p.until=Infinity;
    }
    const tick=(n=1)=>{while(n--)pets.update(1/fps,{x:1,z:1});};
    return {p,go,tick,collision};
}
for(const kind of ['dog','cat']){
    test(kind+' advances real GLB actions, stops against a wall and resumes after sitting',async()=>{
        const {p,go,tick,collision}=await fixture(kind);
        go();tick(15);
        const a=p.anim.current;
        assert.ok(p.z>.2&&a.isRunning()&&a.time>0,'walking skeleton must advance');
        assert.ok(a.getEffectiveWeight()>.9);
        go(true);tick(12);
        assert.ok(p.anim.current.isRunning());
        const pos=p.z;
        collision.move=(x,z)=>({x,z});tick(15);
        assert.equal(p.z,pos);
        assert.equal(p.anim.current.getClip().name,'Idle');
        p.mode='stay';p.doing='look';p.until=0;tick(18);
        assert.ok(p.anim.current.isScheduled()&&p.anim.holding);
        if(kind==='cat'){
            const heights=['handR_50','handL_29'].map(name=>p.model.getObjectByName(name).getWorldPosition(new T.Vector3()).y);
            assert.ok(Math.max(...heights)<.05,heights);
        }else assert.ok(p.anim.current.time>2);
        collision.move=(x,z,X,Z)=>({x:X,z:Z});go();tick(15);
        assert.ok(p.anim.current.isRunning()&&p.anim.current.time>0);
    });
}

test('Dog contact follows the ground and does not drift with frame rate',async()=>{
    for(const fps of [15,30,60]){
        const {p,go,tick}=await fixture('dog',fps);
        for(const fast of [false,true]){
            p.z=0;go(fast);tick(Math.ceil(.45*fps));
            const bone=p.model.getObjectByName('L_hand_jnt108');
            const contacts=[],v=new T.Vector3();
            let low=Infinity,high=-Infinity;
            for(let n=0;n<fps;n++){
                tick();
                bone.getWorldPosition(v);
                low=Math.min(low,v.y);high=Math.max(high,v.y);
                const action=p.anim.current,phase=action.time/action.getClip().duration;
                if(phase>.04&&phase<(fast?.35:.52))contacts.push(v.z);
                else if(contacts.length){
                    assert.ok(Math.max(...contacts)-Math.min(...contacts)<.012,'support drift '+contacts);
                    contacts.length=0;
                }
            }
            assert.ok(high-low>.03&&low>.015&&low<.036,[low,high]);
        }
    }
});

test('A small change of focus turns the neck without shuffling the whole animal',()=>{
    c.surveyHeight=()=>0;
    const herd=c.createWildlife({plants:[],x:-80,z:-80,width:160,depth:160});
    const dog=herd.animals.find(a=>a.type==='husky');
    herd.animals.splice(0,herd.animals.length,dog);
    const hero={x:.45,z:3};
    Object.assign(dog,{x:0,z:0,yaw:0,lookAt:hero,wait:10});
    for(let i=0;i<24;i++)herd.update(1/30,hero);
    assert.equal(dog.yaw,0);
    assert.ok(dog.lead>.12&&dog.lead<.18);
    hero.x=5;hero.z=0;
    for(let i=0;i<10;i++)herd.update(1/30,hero);
    assert.ok(dog.yaw>.38&&dog.anim==='walk');
});

test('The brown hen pecks from a stable stance and turns before following',async()=>{
    c.atob=atob;c.performance=performance;c.document.querySelector=()=>null;
    c.wallKey=(x,z,axis)=>axis+':'+x+','+z;
    const canvas={clearRect:noop,measureText:()=>({width:50}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop,arc:noop,stroke:noop,save:noop,restore:noop,clip:noop,drawImage:noop};
    c.document.createElement=()=>({style:{},dataset:{},getContext:()=>canvas,setAttribute:noop,addEventListener:noop});
    c.localStorage={getItem:()=>JSON.stringify({coops:[{x:6,z:6}],hens:[{coop:0,tint:1,x:0,z:0,state:'loose'}]})};
    for(const name of ['fence-rustic','farm'])
        vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/'+name+'.js'),'utf8'),c);
    const farm=c.createFarm(T,new T.Scene(),{earth:{revision:1,walls:new Map()},ground:()=>0,message:noop});
    const hen=farm.hens[0];
    for(let i=0;i<50&&!hen.model.userData.anim;i++)await new Promise(r=>setImmediate(r));
    assert.ok(hen.model.userData.anim);
    Object.assign(hen,{wait:8,heading:0,phase:0});
    const tick=()=>farm.update(1/30,{x:0,z:-4});
    tick();
    const pos=name=>hen.model.getObjectByName('CHICKEN_-'+name).getWorldPosition(new T.Vector3());
    const foot=pos('L-Foot_031'),head=pos('Head_05');
    hen.peck=1.2;
    for(let i=0;i<18;i++)tick();
    assert.ok(pos('L-Foot_031').distanceTo(foot)<.002);
    assert.ok(head.y-pos('Head_05').y>.16);
    hen.state='follow';tick();
    assert.equal(hen.z,0);
    for(let i=0;i<22;i++)tick();
    assert.ok(hen.z<-.5&&hen.model.userData.anim.actions.walk.isRunning());
});

test('Seven forest rigs restore the ear pose when they leave the detail range',async()=>{
    for(const type of ['horse','husky','deer','stag','bear','wolf','fox']){
        const actor=await c.loadForestActor(type,1,({horse:'horse-real',stag:'elk',wolf:'wolf-real',deer:'deer-real',husky:'husky-real'})[type]||type);
        actor.play('idle',24,.1);
        const ear=Object.values(actor.joints).find(b=>/^(Ear1L|Rig(?:Rig)?LEar1_|BN_L_Ear_00_)/.test(b.name));
        const base=ear.quaternion.clone();
        const state={grounded:true,pitch:0,roll:0,lead:0,attention:.19};
        actor.plantFeet(()=>0,state,true);
        assert.ok(base.angleTo(ear.quaternion)>.2,type);
        actor.plantFeet.restore();
        assert.ok(base.angleTo(ear.quaternion)<.001,type);
        actor.plantFeet(()=>0,state,false);
        assert.ok(base.angleTo(ear.quaternion)<.001,type);
    }
});

test('Tricks are scheduled once and a quick new command blends without resetting the rig',async()=>{
    for(const kind of ['dog','cat']){
        const {p,go,tick}=await fixture(kind);
        go();tick(2);
        p.goal.then='trick';p.path=[];tick(2);
        const trick=p.anim.current;
        assert.ok(trick.isRunning()&&trick.loop===T.LoopOnce&&trick.time>0);
        go(true);tick(1);
        assert.equal(p.anim.current.getClip().name,'Trot');
        assert.ok(p.anim.weights.size>1);
        for(let i=0;i<20;i++){
            tick();
            const total=[...p.anim.weights.keys()].reduce((sum,action)=>sum+action.getEffectiveWeight(),0);
            assert.ok(Math.abs(total-1)<1e-6);
        }
        assert.equal(trick.isScheduled(),false);
        assert.equal(p.anim.weights.size,1);
    }
});

// Measure the deformed GLB surface independently of the runtime contact probes.
// Include the hem when it hangs as low as the shoes.
function contactSensor(body,height){
    const points=[],v=new T.Vector3();
    body.updateMatrixWorld(true);
    body.traverseVisible(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
            mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
            if(v.y<height*.085)points.push({mesh,i});
        }
    });
    assert.ok(points.length);
    return floor=>{
        body.updateMatrixWorld(true);
        let gap=Infinity;
        for(const {mesh,i} of points){
            mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
            gap=Math.min(gap,v.y-floor(v.x,v.z));
        }
        return gap;
    };
}
const ridge=(x,z)=>-.56*Math.abs(z),valley=(x,z)=>-ridge(x,z);
const rolling=(x,z)=>.22*Math.sin(z*2.5)+.12*x;
for(const kind of ['dog','cat']){
    test(kind+' paws keep contact over a crest and through a hollow',async()=>{
        for(const hz of [15,30,60])for(const floor of [ridge,valley]){
            const {p,go,tick}=await fixture(kind,hz,floor);
            const sense=contactSensor(p.model,kind==='cat'?.36:.56);
            p.z=-1.2;
            go(false,2.3);
            for(let i=0;i<hz*2.4/(kind==='cat'?.5:.85);i++){
                tick();
                if(i<hz*.34)continue;
                const gap=sense(floor);
                assert.ok(gap>-.016&&gap<.01,kind+' '+hz+' Hz at '+p.z+' gap '+gap);
            }
            assert.ok(p.z>1,'crossed both sides');
        }
    });
}
for(const [kind,height,asset,floor] of [
    ['bear',1.25,'bear',(x,z)=>-.56*z],['bear',1.25,'bear',rolling],
    ['wolf',1,'wolf-real',valley],['stag',2.2,'elk',valley]
]){
    test(kind+' steps follow the surface on '+(floor.name||'descent'),async()=>{
        const actor=await c.loadForestActor(kind,height,asset),body=actor.body;
        const sense=contactSensor(body,height),a={x:0,z:-1.2,mood:'walk',anim:'walk'};
        const species=vm.runInContext('forestSpecies',c)[kind];
        const [length,width]=vm.runInContext('animalStance',c)[kind];
        for(let i=0;i<30*2.4/species.walk;i++){
            a.z+=species.walk/30;
            c.supportAnimal(a,floor,0,length,width,1/30);
            body.position.set(0,a.y,a.z);
            body.rotation.set(a.pitch,Math.PI,a.roll,'YXZ');
            actor.play('walk',species.frames[0]*species.walk*Math.hypot(1,a.grade)/species.stride,1/30);
            actor.plantFeet(floor,a,true);
            if(i<11)continue;
            const gap=sense(floor);
            assert.ok(Math.abs(gap)<.016,kind+' at '+a.z+' gap '+gap);
        }
    });
}
for(const kind of ['mark','lina','elina']){
    test(kind+' keeps ground contact without a sharp hip rise over bumps',async()=>{
        const actor=await c.loadForestActor('resident',1.76,kind),body=actor.body;
        const floor=kind==='elina'?ridge:rolling;
        const gait=c.createResidentGait(actor,{support:floor}),sense=contactSensor(body,1.76);
        const v=new T.Vector3();
        body.position.z=-1.2;
        body.rotation.y=Math.PI;
        let previous;
        for(let i=0;i<45;i++){
            body.position.z+=1.6/30;
            body.position.y=floor(0,body.position.z);
            gait.update(1/30,1.6);
            if(i<11)continue;
            const gap=sense(floor);
            assert.ok(Math.abs(gap)<.016,kind+' gap '+gap);
            const y=actor.joints.hips.getWorldPosition(v).y;
            if(previous!==undefined)assert.ok(Math.abs(y-previous)<(floor===ridge?.125:.1),'hip step '+(y-previous));
            previous=y;
        }
    });
}
