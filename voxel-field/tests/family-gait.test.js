'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE,context,noop}=require('../tools/actor-harness');

// Real family logic and GLBs. Only the DOM and family transport are local stubs.
const familySource=fs.readFileSync(require.resolve('../walk/family.js'),'utf8');
const kidsSource=fs.readFileSync(require.resolve('../walk/family-kids.js'),'utf8');
const id='k1234',me='b'.repeat(36),host='a'.repeat(36);
const floor=(x,z)=>.09*x+.14*z;
function element(){
    const pen={measureText:()=>({width:1}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop};
    return {getContext:()=>pen,append:noop,setAttribute:noop,addEventListener:noop};
}
async function fixture(stage,base,options={}){
    const members=[me,host].map(uid=>({uid,family_id:1}));
    const state={home:{room:'riverside',x:6,z:10},kids:{[id]:{stage,base,traits:['active']}}};
    const handlers={};
    const client={
        channel:()=>({subscribe:noop,send:options.send||noop,presenceState:()=>({[host]:[{room:'riverside'}]}),
            on:(type,{event},cb)=>{handlers[event]=cb;}}),
        rpc:options.rpc||(async()=>({data:1})),
        from:table=>({select:()=>({data:table==='family_members'?members:[],in:()=>({data:[]}),
            eq:()=>({maybeSingle:()=>({data:{id:1,kids:state}})})})})
    };
    const scene=new THREE.Scene(),steps=[];
    let actor,loading,pose,root,reset=0;
    const c=vm.createContext({window:{},walkFeedback:noop,URLSearchParams,location:{search:''},setInterval:noop,
        addEventListener:noop,dispatchEvent:noop,CustomEvent:class{},
        document:{createElement:element,head:element(),body:element()},
        loadForestActor:(...args)=>loading=context.loadForestActor(...args).then(a=>{
            actor=a;
            const play=a.play.bind(a);
            a.play=(action,...rest)=>{pose=action;return play(action,...rest);};
            return a;
        }),
        createResidentGait:(a,physics)=>{
            root=physics.root;
            const gait=context.createResidentGait(a,physics);
            return {update(dt,v){steps.push(v);gait.update(dt,v);},reset(){reset++;gait.reset();}};
        }
    });
    vm.runInContext('Math.random=()=>.5',c);
    vm.runInContext(kidsSource,c);
    vm.runInContext(familySource.replace('const api={','const api={makeKid,save,get raw(){return data},get dirty(){return dirty},'),c);
    const family=c.createFamily(THREE,scene,{floor,client,me,player:()=>options.parent||{x:40,z:40},collision:options.collision});
    await new Promise(resolve=>setImmediate(resolve));
    // Дорогою до школи дитину за руку не водять, тому поруч із батьками вона просто вдома.
    if(stage!=='baby'&&!options.parent)assert.ok(family.sendKid(id,{x:6,z:20}));
    if(options.parent)family.useSocialMenu();
    family.update(1/30);
    await loading;
    const holder=scene.getObjectByName('kid');
    assert.ok(holder);
    const run=(frames,dt=1/30)=>{for(let i=0;i<frames;i++)family.update(dt);};
    const remote=(x,z,lying)=>handlers.m({payload:{from:host,t:'pos',kids:[{id,x,z,lying,anim:'walk',yaw:0}]}});
    return {c,handlers,family,actor,holder,root,steps,run,remote,sync:handlers.sync,get pose(){return pose;},get reset(){return reset;}};
}

// Sample actual shoe vertices before the holder leaves the origin. The slope
// is deliberately far from y=0 so that using actor.body's local origin fails.
function soleGap(holder){
    const samples=[],p=new THREE.Vector3();
    holder.updateMatrixWorld(true);
    holder.traverse(m=>{
        if(!m.isSkinnedMesh)return;
        for(let i=0;i<m.geometry.attributes.position.count;i+=3){
            m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
            if(p.y<.085)samples.push([m,i]);
        }
    });
    return ()=>{
        holder.updateMatrixWorld(true);
        let gap=Infinity;
        for(const [m,i] of samples){
            m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
            gap=Math.min(gap,p.y-floor(p.x,p.z));
        }
        return gap;
    };
}

for(const [stage,base,fps] of [['toddler','resident',15],['child','lina',30],['teen','ilya',60]]){
    test(stage+' faces the actual path and uses the feet of its scaled model at '+fps+' Hz',async()=>{
        const g=await fixture(stage,base),gap=soleGap(g.holder);
        g.run(fps,1/fps);
        const p=g.holder.position.clone();
        g.run(1,1/fps);
        const d=g.holder.position.clone().sub(p);d.y=0;
        const face=g.actor.body.children[0].getWorldDirection(new THREE.Vector3());
        assert.ok(face.dot(d)/d.length()>.99,'walking backwards');
        assert.equal(g.root,g.holder);
        assert.ok(Math.abs(g.steps.at(-1)-d.length()*fps)<1e-6);
        assert.equal(g.pose,'walk');
        const pt=g.family.kids()[0];
        assert.equal(g.holder.position.y,floor(pt.x,pt.z));
        g.family.sendKid(id,{x:pt.x+4,z:pt.z});
        for(let i=0;i<fps;i++){
            g.run(1,1/fps);
            const h=gap();
            assert.ok(Math.abs(h)<.015,'shoe gap '+h+' m while turning');
        }
        assert.ok(g.actor.body.children[0].getWorldDirection(face).x>.99);
        g.family.sendKid(id,g.holder.position);
        g.run(Math.ceil(.5*fps),1/fps);
        assert.equal(g.pose,'idle');
        const ankle=g.actor.joints.footl,planted=ankle.getWorldPosition(new THREE.Vector3());
        g.run(fps,1/fps);
        assert.ok(ankle.getWorldPosition(face).distanceTo(planted)<.003);
        assert.ok(Math.abs(gap())<.01);
    });
}

test('Family movement uses real progress instead of marching against an obstacle',async()=>{
    const collision={add:noop,move:(x,z)=>({x,z}),route:(x,z,tx,tz)=>[{x:tx,z:tz}]};
    const g=await fixture('child','mark',{collision});
    g.run(30);
    assert.equal(g.pose,'idle');
    assert.ok(g.steps.length&&g.steps.every(v=>v===0));
});

test('A remote child can lie down and resume walking without a jump in the feet',async()=>{
    const g=await fixture('child','mark');
    g.run(25);
    g.sync();
    const {x,z}=g.holder.position;
    g.remote(x,z,true);
    g.run(15);
    assert.equal(g.pose,'idle');
    assert.ok(g.reset);
    assert.equal(g.holder.rotation.x,-Math.PI/2);
    g.remote(x,z,false);
    g.run(1);
    assert.equal(g.holder.rotation.x,0);
    assert.equal(g.steps.at(-1),0);
    g.remote(x,z+.16,false);
    g.run(1);
    assert.ok(g.steps.at(-1)>.1);
});

test('4 Hz family packets produce a steady walk, stop on silence and skip teleports',async()=>{
    const g=await fixture('child','mark');
    g.run(1);
    g.sync();
    const {x,z}=g.holder.position,speeds=[];
    for(let i=1;i<=10;i++){
        g.remote(x,z+.3*i,false);
        for(let frame=0;frame<10;frame++){
            const prev=g.holder.position.z;
            g.run(1,1/40);
            if(i>5)speeds.push((g.holder.position.z-prev)*40);
        }
    }
    assert.ok(speeds.every(v=>Math.abs(v-1.2)<.04),Math.min(...speeds)+' to '+Math.max(...speeds)+' m/s');
    g.run(20,1/40);
    assert.equal(g.steps.at(-1),0);
    g.remote(x,z+30,false);
    g.run(1);
    assert.equal(g.holder.position.z,z+30);
    assert.equal(g.steps.at(-1),0);
});

test('Cradle pose bypasses the walking solver',async()=>{
    const g=await fixture('baby','mark');
    g.run(2);
    assert.equal(g.root,undefined);
    assert.equal(g.pose,'idle');
    assert.equal(g.holder.rotation.x,-Math.PI/2);
    assert.ok(g.holder.getObjectByName('blanket'));
});

test('У ребёнка шутка повышает настроение, забота и игры остаются доступны',async()=>{
    const g=await fixture('child','lina');
    g.family.useSocialMenu();g.run(1);
    const [child]=g.family.socialTargets();
    assert.equal(child.body,g.holder);
    for(const key of ['joke','cheer','talk','feed','sleep','ball','read','hug'])assert.ok(child.choices().includes(key));
    const before=child.joy();
    assert.match(child.act('joke'),/Ха-ха|Хи-хи/);
    assert.equal(child.joy(),before+9);
    assert.ok(child.act('cheer'));assert.equal(child.joy(),before+15); // fun и love доходят до 100.
    assert.equal(child.act('rock'),undefined);
});

test('Для младенца сохраняются колыбельная и укачивание, шутка недоступна',async()=>{
    const g=await fixture('baby','mark');
    const [baby]=g.family.socialTargets();
    assert.ok(baby.choices().includes('rock')&&baby.choices().includes('sing'));
    assert.ok(!baby.choices().includes('joke'));
    const before=baby.joy();
    assert.equal(baby.act('joke'),undefined);assert.equal(baby.joy(),before);
});

test('A child approaches the free hand, turns with the parent and steps in front for a hug',async()=>{
    const parent={x:6,z:10,yaw:0};
    const g=await fixture('child','lina',{parent});
    g.run(1);
    const [kid]=g.family.socialTargets();
    kid.act('walk');
    g.run(85);
    assert.equal(g.family.companion()?.kind,'hand');
    const pos=g.holder.position;
    assert.ok(pos.x>6.45&&pos.x<6.75);
    for(let i=0;i<90;i++){parent.z-=.027;g.run(1);}
    assert.ok(Math.abs(pos.z-parent.z)<.15);
    parent.yaw=Math.PI/2;
    g.run(60);
    assert.ok(pos.z<parent.z-.45&&Math.abs(pos.x-parent.x)<.15);
    kid.act('hug');
    g.run(50);
    assert.equal(g.family.companion()?.kind,'hug');
    assert.ok(Math.abs(pos.z-parent.z)<.09&&Math.abs(pos.x-parent.x+.38)<.09);
    g.family.kidHome(id);
    assert.equal(g.family.companion(),null);
});

test('Розворот за руку веде дитину навколо дорослого',async()=>{
    const parent={x:6,z:10,yaw:0};
    const g=await fixture('child','lina',{parent});
    g.run(1);g.family.socialTargets()[0].act('walk');g.run(75);
    parent.yaw=Math.PI;
    let gap=Infinity;
    for(let i=0;i<100;i++){
        g.run(1);const p=g.holder.position;
        gap=Math.min(gap,Math.hypot(p.x-parent.x,p.z-parent.z));
    }
    assert.ok(gap>.43,'gap '+gap);
    assert.ok(g.holder.position.x<5.55);
});

test('Зачинений прохід не переносить дитину крізь стіну, після відкриття шлях відновлюється',async()=>{
    let locked=true;
    const collision={add:noop,free:()=>true,route:(a,b,x,z)=>[{x,z}],move:(a,b,x,z)=>({x,z:locked?Math.min(z,11):z})};
    const g=await fixture('child','mark',{collision});
    g.family.sendKid(id,{x:6,z:20,label:"school"});
    g.run(210);
    assert.ok(g.holder.position.z<=11,g.holder.position.z);
    locked=false;g.run(250);
    assert.ok(g.family.kids()[0].inside);
});

const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('Two parents: feed, walk, one owner of the trip and shared school record',async()=>{
    const parent={x:6,z:10};
    const peer=await fixture('child','mark',{parent});
    peer.sync();
    const lead=await fixture('child','mark',{parent,send:({payload})=>{
        if(payload.t==='state')peer.handlers.m({payload:{...payload,from:host}});
    }});
    vm.runInContext('Math.random=()=>.123456789',lead.c);
    const kid=lead.family.makeKid({sex:'f',stage:'child',name:'Оля',adopted:true,ready:{base:'lina',trait:'active'}});
    const act=act=>lead.handlers.m({payload:{t:'act',from:host,kid:kid.id,act}});
    act('feed');assert.equal(kid.needs.food,100);
    const before=kid.skills.nature;act('walk');assert.ok(kid.skills.nature>before);
    assert.equal(peer.family.sendKid(id,{x:7,z:15,label:'school'}),false);
    const r={state:'class',stamp:4,grades:[{s:'math',g:5},{s:'bad',g:9}]};
    assert.equal(peer.family.saveSchool(id,r),false);
    assert.equal(lead.family.saveSchool(id,r),true);
    assert.equal(peer.family.raw.kids[id].school.grades.length,1);
    assert.equal(lead.family.saveSchool(id,{...r,stamp:2}),false);
});
test('Family saves serialize and retry a rejected revision',async()=>{
    const jobs=[];
    const {family:f}=await fixture('child','mark',{parent:{x:6,z:10},rpc:name=>name==='save_family_kids'?new Promise(resolve=>jobs.push(resolve)):Promise.resolve({})});
    f.saveSchool(id,{stamp:1,state:'going'});await flush();
    f.saveSchool(id,{stamp:2,state:'class'});await flush();
    assert.equal(jobs.length,1);
    jobs[0]({data:1});await flush();assert.equal(jobs.length,2);
    jobs[1]({data:-1});await flush();assert.equal(f.dirty,true);
    const pending=f.save();await flush();jobs[2]({data:2});await pending;
    assert.equal(f.dirty,false);assert.equal(f.raw.kids[id].school.state,'class');
});

test('Legacy appearance uses child face, original hair and retries a failed model',async()=>{
    const g=await fixture('child','mark',{parent:{x:6,z:10}});
    const {c,family,run}=g;
    c.PersonLook={BASES:{lina:1.65},clean:o=>o};
    const requests=[];
    c.loadForestActor=(...args)=>{requests.push(args);return requests.length===1?Promise.reject(Error('offline')):new Promise(()=>{});};
    family.raw.kids[id].base='lina';
    run(1);await flush();run(2);
    assert.equal(requests.length,1);
    assert.ok(requests[0][3].shape.face_long<0);
    assert.equal(requests[0][3].hairStyle,-1);
    vm.runInContext('Date.now=()=>'+(Date.now()+6000),c);
    run(1);assert.equal(requests.length,2);
});

test('Actual collision grid: school and home around a wall at 10 Hz',async()=>{
    const collision=vm.runInNewContext(fs.readFileSync(require.resolve('../walk/collision.js'),'utf8')+';createCollision()');
    collision.add((x0,z0,x1,z1,out)=>out.push({x:6,z:15,hw:1.6,hd:.12,rot:0}));
    const g=await fixture('child','mark',{collision});
    const travel=done=>{
        for(let i=0;i<250&&!done();i++){
            g.run(1,.1);
            const {x,z}=g.holder.position;
            assert.ok(Math.abs(z-15)>.12||Math.abs(x-6)>1.6);
        }
        assert.ok(done());
    };
    assert.ok(g.family.sendKid(id,{x:6,z:20,label:'school'}));
    travel(()=>g.family.kids()[0].inside);
    assert.ok(g.family.kidHome(id));
    travel(()=>!g.family.kids()[0].busy);
    assert.ok(Math.abs(g.holder.position.z-10)<.36);
    assert.equal(g.holder.visible,true);
});

test('Братья и сёстры не встают внутрь друг друга рядом с родителем',async()=>{
    const g=await fixture('child','mark',{parent:{x:6,z:10}});
    const {c,family,run}=g;
    c.loadForestActor=()=>new Promise(()=>{});
    const base=JSON.parse(JSON.stringify(family.raw.kids[id]));
    for(const n of ['k2222','k3333'])family.raw.kids[n]={...JSON.parse(JSON.stringify(base)),id:n,name:n};
    // Math.random одинаков у всех: дети появляются в одной точке и думают одно и то же.
    let time=Date.now();
    c.__now=()=>time;vm.runInContext('Date.now=()=>__now()',c);
    let worst=0,still=0;
    for(let i=0;i<900;i++){
        time+=50;run(1,.05);
        if(i<200)continue;
        const ks=family.kids();
        for(let a=0;a<3;a++)for(let b=a+1;b<3;b++)if(Math.hypot(ks[a].x-ks[b].x,ks[a].z-ks[b].z)<.3)still++;
        worst=Math.max(worst,still);
    }
    assert.ok(worst<60,'пар внутри друг друга, кадров: '+worst);
});
