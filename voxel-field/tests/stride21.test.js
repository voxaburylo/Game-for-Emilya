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
    return gaps=>{
        a.body.updateMatrixWorld(true);
        return points.map((sole,k)=>{
            let height=Infinity,slip;
            if(gaps)gaps[k]=Infinity;
            for(const {mesh,i,prev} of sole){
                mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
                if(gaps)gaps[k]=Math.min(gaps[k],v.y);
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

// Use the real wardrobe selection. Both outfits include their own shoes.
require('node:vm').runInContext(require('node:fs').readFileSync(require.resolve('../walk/person-look.js'),'utf8'),c);
for(const costume of ['dress','rumi']){
    for(const [pace,spin] of [[.32,1.6],[1.5,-1.6],[3.5,1.6]]){
        test('Elina keeps her supporting shoe still — '+costume+', '+pace+' m/s',async t=>{
            for(const hz of [15,30,60]){
                const a=await c.loadForestActor('resident',1.76,'elina',{base:'elina',costume,height:1.2});
                const read=sensors(a),gait=c.createResidentGait(a,{support:()=>0});
                const counts=[0,0],free=[0,0];
                let drift=0,peak=0;
                for(let i=0;i<4*hz;i++){
                    const yaw=a.body.rotation.y+=spin/hz;
                    a.body.position.x-=Math.sin(yaw)*pace/hz;
                    a.body.position.z-=Math.cos(yaw)*pace/hz;
                    gait.update(1/hz,pace);
                    if(i<hz)continue;
                    read().forEach((slip,k)=>{
                        if(slip===null){free[k]++;return;}
                        counts[k]++;drift+=slip;peak=Math.max(peak,slip);
                    });
                }
                const mean=drift*hz/(counts[0]+counts[1]);
                t.diagnostic(hz+' Hz, drift '+(100*mean).toFixed(3)+' cm/s, peak '+(1000*peak).toFixed(2)+' mm, samples '+counts);
                // Keep both stance and swing. Hovering or freezing must fail too.
                assert.ok(Math.min(...counts)>hz*(pace>3?.40:1)&&Math.min(...free)>.7*hz);
                assert.ok(mean<.003&&peak<.003,'shoe slides under load');
            }
        });
    }
}

test('Stopping in a bend keeps the planted foot at its old heading until the weight transfers',async()=>{
    for(const id of ['elina','mark']){
        for(const [hz,pace,delay] of [[15,.32,0],[30,1.5,2],[60,3.5,7]]){
            const a=await load(id),read=sensors(a),gait=c.createResidentGait(a,{support:()=>0});
            for(let i=-Math.ceil(1.5*hz)-delay;i<hz*.5;i++){
                const speed=i<0?pace:0;
                const yaw=a.body.rotation.y+=speed?1.6/hz:0;
                a.body.position.x-=Math.sin(yaw)*speed/hz;
                a.body.position.z-=Math.cos(yaw)*speed/hz;
                gait.update(1/hz,speed);
                if(i< -1)continue;
                // A handover can occur between samples, especially at 15 Hz.
                // Measure support now, and drift only for points in both frames.
                const gaps=[],soles=read(gaps);
                const label=id+' at '+hz+' Hz, frame '+i;
                for(const slip of soles)if(slip!==null)assert.ok(slip<.004,label+' slides '+slip+' m');
                if(i/hz>.09)assert.ok(Math.min(...gaps)<.018,label+' no support after braking');
                if(i/hz>.40)assert.ok(Math.max(...gaps)<.018,label+' unbalanced');
            }
        }
    }
});

for(const model of ['elina','mark']){
    test(model+' discards old foot contacts after a map jump and a paused fall',async()=>{
        const a=await load(model),physics={support:()=>0,falling:false},gait=c.createResidentGait(a,physics);
        const feet=[a.joints.footl,a.joints.footr],point=vec();
        const heights=feet.map(foot=>foot.getWorldPosition(point).y);
        function grounded(){
            feet.forEach((foot,k)=>{
                const p=foot.getWorldPosition(point).sub(a.body.position);
                assert.ok(Number.isFinite(p.length())&&Math.abs(p.y-heights[k])<.012&&Math.abs(p.z)<.1,
                    'stale contact '+p.toArray());
            });
        }
        physics.falling=true;
        gait.update(0,1);
        physics.falling=false;
        gait.update(1/30,0);
        grounded();
        for(let i=0;i<28;i++){
            a.body.position.z-=.05;
            gait.update(1/30,1.5);
        }
        a.body.position.set(20,0,10);
        gait.update(1/30,0);
        grounded();
    });
}

test('Going down a stair the free foot points its toe down and lands toe first',async()=>{
    const count=6,depth=.3,rise=.19;
    const support=(x,z)=>Math.min(count,Math.max(0,1+Math.floor(z/depth)))*rise;
    const tread=(x,z)=>{
        const index=Math.floor(z/depth);
        return index<0||index>=count?null:{index,count,depth,rise,along:z-index*depth,y:support(x,z),dx:0,dz:1};
    };
    const a=await load('mark'),foot=a.joints.footl,g=c.createResidentGait(a,{support,tread});
    a.body.rotation.y=0;
    const fps=12,flat=new THREE.Quaternion(),q=new THREE.Quaternion();
    let flatSet=false,lowest=0;
    for(let i=0;i<fps*(count-1);i++){
        const z=depth*(count-(i+.5)/fps),cell=tread(0,z);
        a.body.position.set(0,cell.y,z);
        g.update(1/30,depth*30/fps);
        foot.getWorldQuaternion(q);
        const lift=foot.getWorldPosition(vec()).y-support(0,foot.getWorldPosition(vec()).z);
        if(!flatSet&&i>fps&&lift<.09){flat.copy(q);flatSet=true;}
        if(flatSet){
            // Поворот стопы вокруг поперечной оси относительно плоской опоры.
            const d=q.clone().multiply(flat.clone().invert());
            lowest=Math.min(lowest,2*Math.asin(clamp(d.x,-1,1))*Math.sign(d.w||1));
        }
    }
    assert.ok(lowest<-.3,'toe-down '+lowest.toFixed(2));
});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

test('On a staircase with a handrail the near hand slides along the rail',async()=>{
    const count=8,depth=.25,rise=.2,run=count*depth,h=count*rise;
    const item={id:'stair_wood',x:0,y:0,z:run/2,rot:0};
    const support=(x,z)=>Math.min(count,Math.max(0,1+Math.floor(z/depth)))*rise;
    const tread=(x,z)=>{
        const index=Math.floor(z/depth);
        return index<0||index>=count?null:{index,count,depth,rise,along:z-index*depth,y:support(x,z),dx:0,dz:1,item};
    };
    // Верх поручня в furniture.js buildStair: с обеих сторон, на 0,9 м над ступенями.
    const rail=z=>h/2+h/(2*count)+.925+(z-run/2)*h/run;
    const a=await load('mark'),g=c.createResidentGait(a,{support,tread});
    a.body.rotation.y=Math.PI;
    let worst=0;
    const held=new Set();
    for(let i=0;i<60;i++){
        const z=.3+i*.02;
        a.body.position.set(0,support(0,z),z);
        g.update(1/30,.6);
        if(i<20)continue;
        const best=['handl','handr'].flatMap(k=>{
            const v=a.joints[k].getWorldPosition(vec());
            return [-1,1].map(side=>({hold:k+side,d:Math.hypot(v.x-side*.5,v.y-rail(v.z))}));
        }).sort((p,q)=>p.d-q.d)[0];
        held.add(best.hold);worst=Math.max(worst,best.d);
    }
    assert.ok(worst<.12,'hand on the rail '+worst.toFixed(2));
    // Посередине марша рука не перескакивает с одних перил на другие.
    assert.equal(held.size,1,[...held].join());
});

for(const model of ['mark','elina']){
    test(model+' holds the loaded sole when reversing a run',async t=>{
        for(const hz of [60,30,15])for(const arc of [false,true]){
            const a=await load(model),read=sensors(a),g=c.createResidentGait(a,{support:()=>0});
            const counts=[0,0];
            let peak=0;
            for(let i=0;i<6*hz;i++){
                // walk.js limits body yaw to 9 rad/s. Travel can reverse first.
                const dest=Math.floor(i/(hz*.81))%2*Math.PI;
                const yaw=a.body.rotation.y+=Math.max(-9/hz,Math.min(9/hz,dest-a.body.rotation.y));
                const direction=arc?yaw:dest;
                a.body.position.x-=Math.sin(direction)*3.5/hz;
                a.body.position.z-=Math.cos(direction)*3.5/hz;
                const before=a.body.position.clone();
                g.update(1/hz,3.5);
                assert.ok(before.equals(a.body.position)&&a.body.rotation.y===yaw);
                const slips=read();
                if(i<hz*.45)continue;
                slips.forEach((v,k)=>{
                    if(v===null)return;
                    counts[k]++;peak=Math.max(peak,v);
                });
            }
            t.diagnostic(hz+' Hz '+(arc?'arc':'reverse')+' peak '+(1000*peak).toFixed(2)+' mm, contacts '+counts);
            assert.ok(Math.min(...counts)>.35*hz&&Math.max(...counts)<3*hz);
            assert.ok(peak<.004,'planted shoe drift '+peak);
        }
    });
}

test('Mood alters cadence without changing root displacement',async()=>{
    async function cadence(model,mood,tired){
        const a=await load(model),g=c.createResidentGait(a,{support:()=>0});
        a.life.mood=mood;
        for(let i=0;i<120;i++){
            a.body.position.z=-i*.05;
            g.update(1/30,1.5,{tired});
            assert.equal(a.body.position.z,-i*.05);
        }
        return a.strideFrequency;
    }
    const steady=await cadence('mark',0,0);
    assert.ok(await cadence('mark',.6,0)<steady*.985);
    assert.ok(await cadence('mark',-1,1)>steady*1.05);
    assert.ok(await cadence('elina',0,0)>steady*1.15);
});

test('Jump drives one knee, drop spreads arms, landing compresses then settles',async()=>{
    const a=await load('mark'),physics={support:()=>0},g=c.createResidentGait(a,physics);
    const pos=name=>a.joints[name].getWorldPosition(vec());
    const hip=()=>pos('hips').y;
    for(let i=0;i<60;i++)g.update(1/60,0);
    const standing=hip(),samples=[];
    for(const jump of [true,false]){
        physics.falling=true;physics.jumping=jump;
        for(let i=1;i<=36;i++){
            const t=i/60,y=jump?3*t-4.9*t*t:1.8-4.9*t*t;
            a.body.position.y=y;g.update(1/60,0);
            assert.equal(a.body.position.y,y);
            if(i===17)samples.push({knee:Math.abs(pos('shinl').z-pos('shinr').z),
                width:pos('handl').distanceTo(pos('handr'))});
        }
        physics.falling=physics.jumping=false;a.body.position.y=0;
        g.update(1/60,0);const touch=hip();
        for(let i=0;i<3;i++)g.update(1/60,0);
        assert.ok(hip()<touch&&touch<standing-.05);
        for(let i=0;i<40;i++)g.update(1/60,0);
        assert.ok(Math.abs(hip()-standing)<.015);
    }
    assert.ok(samples[0].knee>samples[1].knee+.06);
    assert.ok(samples[1].width>samples[0].width);
});

test('Start, pace change and braking keep the sole stable without a hip pop',async()=>{
    for(const model of ['elina','mark']){
        const a=await load(model),read=sensors(a),g=c.createResidentGait(a,{support:()=>0});
        let previous;
        for(const pace of [0,1.5,3.5,1.5,0,3.5,0]){
            for(let i=0;i<90;i++){
                a.body.position.z-=pace/60;
                g.update(1/60,pace);
                const h=a.joints.hips.getWorldPosition(vec()).y;
                if(previous!==undefined)assert.ok(Math.abs(h-previous)<.055,model+' hip at '+pace+' frame '+i);
                previous=h;
                for(const slip of read())if(slip!==null)assert.ok(slip<.004,model+' slip '+slip);
            }
        }
    }
});
