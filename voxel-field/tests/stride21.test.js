'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE,context:c}=require('../tools/actor-harness');
const vec=()=>new THREE.Vector3();
const load=model=>c.loadForestActor('resident',1.76,model);

// Follow the same points of the skinned shoe over consecutive frames. A fixed
// ankle alone doesn't guarantee that the bottom of the shoe stays put.
function sensors(a){
    const points=[[],[]],v=vec();
    a.body.updateMatrixWorld(true);
    a.body.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const {position,skinIndex}=mesh.geometry.attributes;
        for(let i=0;i<position.count;i+=3){
            mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
            if(v.y>.027)continue;
            const bone=mesh.skeleton.bones[skinIndex.getX(i)].name;
            if(/^(foot|shin)[lr]$/.test(bone))points[+(bone.endsWith('r'))].push({mesh,i,prev:vec().setY(Infinity)});
        }
    });
    assert.ok(points.every(p=>p.length>8));
    return ()=>{
        a.body.updateMatrixWorld(true);
        return points.map(sole=>{
            let height=Infinity,slip;
            for(const {mesh,i,prev} of sole){
                mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
                const h=Math.max(v.y,prev.y);
                if(h<height){height=h;slip=Math.hypot(v.x-prev.x,v.z-prev.z);}
                prev.copy(v);
            }
            return height<.018?slip:null;
        });
    };
}

for(const model of ['resident','mark','ilya','lina','elina']){
    test(model+' rolls over a planted sole while walking a curve',async t=>{
        for(const hz of [15,30,60]){
            const a=await load(model),read=sensors(a),g=c.createResidentGait(a,{support:()=>0});
            let drift=0,n=0;
            for(let i=0;i<4*hz;i++){
                const yaw=a.body.rotation.y+=1.6/hz;
                a.body.position.x-=Math.sin(yaw)*1.5/hz;
                a.body.position.z-=Math.cos(yaw)*1.5/hz;
                g.update(1/hz,1.5);
                if(i>=hz)for(const slip of read())if(slip!==null){drift+=slip;n++;}
            }
            t.diagnostic(hz+' Hz, sole drift '+(drift/n*hz*100).toFixed(2)+' cm/s, '+n+' contacts');
            assert.ok(n>2*hz&&drift/n*hz<.04);
        }
    });
}

test('Turning on the spot alternates support, including across the yaw wrap',async()=>{
    const a=await load('mark'),g=c.createResidentGait(a,{support:()=>0});
    const feet=[a.joints.footl,a.joints.footr],rest=feet.map(f=>f.getWorldPosition(vec()).y);
    const raised=[false,false],p=vec();
    for(let frame=0;frame<60;frame++){
        const yaw=Math.PI*.75+Math.min(1,frame/30)*Math.PI*.5;
        a.body.rotation.y=Math.atan2(Math.sin(yaw),Math.cos(yaw));
        g.update(1/30,0);
        const gaps=feet.map((f,i)=>f.getWorldPosition(p).y-rest[i]);
        assert.ok(Math.abs(Math.min(...gaps))<.01);
        gaps.forEach((h,i)=>{if(h>.035)raised[i]=true;});
        if(frame===59)assert.ok(gaps.every(h=>Math.abs(h)<.01));
    }
    assert.deepEqual(raised,[true,true]);
});

for(const [model,count,hz] of [['resident',13,30],['elina',4,15]]){
    test(model+' plants alternate feet on all '+count+' treads in both directions',async()=>{
        const depth=count===13?3.2/count:.30,rise=count===13?.2:.25;
        const support=(x,z)=>Math.min(count,Math.max(0,1+Math.floor(z/depth)))*rise;
        function tread(x,z){
            const index=Math.floor(z/depth);
            return index<0||index>=count?null:{index,count,depth,rise,along:z-index*depth,y:support(x,z),dx:0,dz:1};
        }
        const a=await load(model),legs=[a.joints.footl,a.joints.footr],rest=legs.map(f=>f.getWorldPosition(vec()).y);
        const g=c.createResidentGait(a,{support,tread});
        for(const dir of [-1,1]){
            g.reset();a.body.rotation.y=dir>0?Math.PI:0;
            const fps=Math.round(hz/(dir>0?2.3:2));
            let prevHip;
            for(let i=0;i<fps*count;i++){
                const z=depth*((dir>0?0:count)+dir*(i+.5)/fps);
                const cell=tread(0,z),k=cell.index%2;
                a.body.position.set(0,cell.y,z);
                g.update(1/hz,depth*hz/fps);
                const p=legs[k].getWorldPosition(vec());
                assert.equal(tread(p.x,p.z)?.index,cell.index);
                assert.ok(Math.abs(p.y-rest[k]-cell.y)<.012,'contact on '+cell.index);
                const hip=a.joints.hips.getWorldPosition(vec()).y;
                if(prevHip!==undefined)assert.ok(Math.abs(hip-prevHip)<.105,'continuous hip height');
                prevHip=hip;
            }
        }
    });
}

test('Stopping near the edge of a stair leaves both feet on the current tread',async()=>{
    const a=await load('mark'),depth=.3,rise=.23;
    const support=(x,z)=>rise*(Math.floor(z/depth)+1);
    const tread=(x,z)=>({index:Math.floor(z/depth),count:4,depth,rise,y:support(x,z),along:z%depth,dx:0,dz:1});
    const g=c.createResidentGait(a,{tread,support}),feet=[a.joints.footl,a.joints.footr];
    const rest=feet.map(f=>f.getWorldPosition(vec()).y);
    a.body.rotation.y=Math.PI;
    for(let i=0;i<50;i++){
        const z=.3+Math.min(i,14)*.02;
        a.body.position.set(0,support(0,z),z);
        g.update(1/30,i<=14?.6:0);
    }
    feet.forEach((f,i)=>{
        const p=f.getWorldPosition(vec());
        assert.equal(tread(p.x,p.z).index,1);
        assert.ok(Math.abs(p.y-rest[i]-2*rise)<.01);
    });
});

test('Fatigue and soft ground shorten the step without moving the physics body',async()=>{
    async function cadence(params){
        const a=await load('lina'),g=c.createResidentGait(a,{support:()=>0});
        for(let i=0;i<60;i++){
            a.body.position.z-=.05;
            const before=a.body.position.clone();
            g.update(1/30,1.5,params);
            assert.ok(before.equals(a.body.position));
        }
        return a.strideFrequency;
    }
    const flat=await cadence();
    assert.ok(await cadence({tired:1})>flat*1.04);
    assert.ok(await cadence({softness:1})>flat*1.04);
});

test('Sole fitting preserves close-up face triangles and the coarse shadow pass',async t=>{
    const actor=await load('resident');
    const camera=new THREE.PerspectiveCamera(45,1,.01,100);
    const renderer={domElement:{height:800}};
    let skin;
    actor.body.traverse(m=>{if(m.geometry?.userData.refined)skin=m;});
    const detail=distance=>{
        camera.position.z=distance;camera.updateMatrixWorld(true);
        skin.onBeforeRender(renderer,actor.body,camera);
        return skin.geometry.drawRange.count/3;
    };
    const near=detail(1),far=detail(22);
    assert.ok(near>far);
    const gait=c.createResidentGait(actor,{support:()=>0});
    gait.update(1/30,1.5);
    actor.body.updateMatrixWorld(true);
    t.diagnostic('face at 1 m before and after gait setup: '+near+' and '+detail(1)+' triangles');
    assert.equal(detail(1),near);
    skin.onBeforeShadow();
    assert.equal(skin.geometry.drawRange.count/3,far);
    assert.equal(detail(1),near);
    assert.equal(detail(22),far);
});
