'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context:c,THREE}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look']){
    require('node:vm').runInContext(require('node:fs').readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}

// Measure the same skinned vertex over two frames. Rotating around a stationary
// ankle can still sweep the entire sole across the ground.
function soles(actor){
    const feet=[[],[]],p=new THREE.Vector3();
    actor.body.updateMatrixWorld(true);
    actor.body.traverse(mesh=>{
        if(!mesh.isSkinnedMesh)return;
        const {position,skinIndex}=mesh.geometry.attributes;
        for(let i=0;i<position.count;i+=2){
            const name=mesh.skeleton.bones[skinIndex.getX(i)].name;
            if(!/^(foot|shin)[lr]$/.test(name))continue;
            mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
            if(p.y<.02)feet[+(name.endsWith('r'))].push({mesh,i,last:p.clone()});
        }
    });
    assert.ok(feet.every(points=>points.length));
    return ()=>{
        actor.body.updateMatrixWorld(true);
        return feet.map(points=>{
            let height=Infinity,paired=Infinity,slip=0;
            for(const {mesh,i,last} of points){
                mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
                height=Math.min(height,p.y);
                const gap=Math.max(p.y,last.y);
                if(gap<paired){paired=gap;slip=Math.hypot(p.x-last.x,p.z-last.z);}
                last.copy(p);
            }
            return {height,slip:paired<.012?slip:0};
        });
    };
}

for(const [model,costume] of [['mark'],['elina','dress'],['elina','rumi']]){
    test((costume||model)+' steps away with the free foot after a left or right dismount',async t=>{
        for(const hz of [15,30,60]){
            const a=await c.loadForestActor('resident',1.76,model,costume?{base:model,costume,height:1.2}:undefined);
            const gait=c.createResidentGait(a,{support:()=>0}),read=soles(a);
            for(const side of [-1,1]){
                gait.reset();
                a.play('sit',24,1,undefined,true);
                // The first leg to land may still carry the weight several frames
                // after the dismount ends and its side is no longer supplied.
                for(let i=0;i<hz;i++)gait.update(1/hz,0,{supportSide:i<hz*.75?side:0});
                read();
                const support=+(side>0);
                let lift=0,drift=0;
                for(let i=1;i<=Math.floor(.2*hz);i++){
                    const pace=Math.min(1.5,16*i/hz);
                    a.body.position.z-=pace/hz;
                    gait.update(1/hz,pace);
                    const feet=read();
                    lift=Math.max(lift,feet[1-support].height);
                    drift+=feet[support].slip;
                    assert.ok(Math.abs(feet[support].height)<.018,'support lifted too soon');
                }
                t.diagnostic(hz+' Hz, side '+side+', first contact drift '+(drift*1000).toFixed(2)+' mm');
                assert.ok(lift>.028&&drift<.02,'free foot must rise while the old contact stays fixed');
            }
        }
    });
    test((costume||model)+' keeps one foot planted throughout a quick half turn',async t=>{
        const a=await c.loadForestActor('resident',1.76,model,costume?{base:model,costume,height:1.2}:undefined);
        const gait=c.createResidentGait(a,{support:()=>0}),read=soles(a);
        for(const hz of [15,30,60])for(const sign of [-1,1]){
            gait.reset();
            a.body.rotation.y=0;
            gait.update(1/hz,0);
            read();
            const peak=[0,0],raised=[false,false];
            for(let i=1;i<=hz;i++){
                const yaw=a.body.rotation.y=sign*Math.min(Math.PI,9*i/hz);
                gait.update(1/hz,0);
                assert.equal(a.body.rotation.y,yaw);
                const feet=read();
                assert.ok(feet.some(f=>Math.abs(f.height)<.012),'no support');
                feet.forEach((f,k)=>{
                    peak[k]=Math.max(peak[k],f.slip);
                    if(f.height>.025)raised[k]=true;
                    if(i===hz)assert.ok(Math.abs(f.height)<.012,'still swinging after turn');
                });
            }
            t.diagnostic(hz+' Hz, peak drift in a turn '+peak.map(n=>(n*1000).toFixed(1))+' mm');
            assert.ok(raised.every(Boolean)&&Math.max(...peak)<.02);
        }
    });
}
