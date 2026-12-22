'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE}=require('../tools/actor-harness');
const poses=require('../walk/models/tool-poses.json');
const v=(...p)=>new THREE.Vector3(...p);

for(const model of ['resident','mark','lina','ilya','elina']){
    test(model+' — приседание при посеве и сборе на ровной грядке и склоне',async()=>{
        const a=await context.loadForestActor('resident',1.76,model);
        const at=name=>a.joints[name].getWorldPosition(v());
        a.body.position.set(8,4,-10);
        for(const slope of [0,1,-1]){
            a.body.rotation.set(.09*slope,1.12,-.08*slope,'YXZ');
            const normal=v(0,1,0).applyQuaternion(a.body.quaternion);
            const ground=(x,z)=>4-((x-8)*normal.x+(z+10)*normal.z)/normal.y;
            const {x,z}=a.body.localToWorld(v(...poses[model].plantRelease.origin));
            for(const kind of ['plant','harvest']){
                // Дно лунки ниже уровня опоры обеих стоп.
                const surface=ground(x,z)-(kind==='plant'?.13:0);
                const job={kind,x,z,floor:4,surface};
                for(const hz of [15,30,60]){
                    for(let frame=0;frame<=2*hz;frame++){
                        const t=frame/(2*hz),when=kind+' slope='+slope+' '+hz+' Hz t='+t;
                        a.play(kind,24,1/hz,t);
                        context.fitGardenContacts(a,job,t,ground);
                        const head=at('head'),hips=at('hips');
                        assert.ok(hips.y-ground(hips.x,hips.z)>.12*a.height,'Таз слишком низко '+when);
                        for(const side of ['l','r']){
                            const knee=at('shin'+side),foot=at('foot'+side);
                            const ankle=foot.y-ground(foot.x,foot.z);
                            assert.ok(ankle>.02&&ankle<.13,'Высота щиколотки '+ankle+' '+when);
                            assert.ok(head.y-knee.y>.04*a.height,'Колено у лица '+when);
                            assert.ok(head.y-foot.y>.18*a.height,'Стопа у лица '+when);
                        }
                        if(t===.5){
                            const target=v(x,surface+(kind==='plant'?.065:.084),z);
                            const gap=at('seedr').distanceTo(target);
                            assert.ok(gap<(kind==='plant'?.13:.06),'Рука далеко от грядки '+gap+' '+when);
                        }
                    }
                }
            }
        }
    });
}

test('При посадке на грядке опора под обеими подошвами сохраняется до подъёма',async()=>{
    for(const model of ['resident','mark','ilya','lina','elina']){
        const actor=await context.loadForestActor('resident',1.76,model);
        const sensors=[[],[]],p=v();
        const ground=(x,z)=>z*.22;
        context.createResidentGait(actor,{support:ground});
        actor.body.traverseVisible(m=>{
            if(!m.isSkinnedMesh)return;
            for(let i=0;i<m.geometry.attributes.position.count;i+=3){
                m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
                if(p.y<.04)sensors[+(p.x>0)].push([m,i]);
            }
        });
        actor.body.rotation.y=Math.PI;
        const {x,z}=actor.body.localToWorld(v(...poses[model].plantRelease.origin));
        for(const t of [.42,.5,.63,.73,.79]){
            actor.play('plant',24,.05,t);
            context.fitGardenContacts(actor,{kind:'plant',x,z,surface:ground(x,z)-.13},t,ground);
            actor.body.updateMatrixWorld(true);
            if(t===.5)for(const sole of sensors){
                let low=Infinity;
                for(const [m,i] of sole){
                    m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
                    low=Math.min(low,p.y-ground(p.x,p.z));
                }
                assert.ok(Math.abs(low)<.012,model+' подошва '+low);
            }
            const hip=actor.joints.hips.getWorldPosition(p).y;
            assert.ok(hip>.17*actor.height,model+' провал таза '+t+' '+hip);
        }
    }
});

test('Пальці дістають до кореня у глибокій борозні, коліна залишаються нижче обличчя',async()=>{
    for(const model of ['resident','mark','lina','ilya','elina']){
        const actor=await context.loadForestActor('resident',1.76,model);
        const [x,,z]=poses[model].plantRelease.origin;
        const ground=(a,b)=>-.20*Math.max(0,1-Math.hypot(a-x,b-z)/.18);
        const at=name=>actor.joints[name].getWorldPosition(v());
        const job={x,z,kind:'harvest',crop:'carrot',bed:{x,z},surface:ground(x,z)};
        for(let frame=0;frame<=60;frame++){
            const t=frame/60;
            actor.play('harvest',24,1/30,t);
            context.fitGardenContacts(actor,job,t,ground);
            for(const side of ['l','r']){
                assert.ok(at('head').y-at('shin'+side).y>.04*actor.height,model+' knee '+t);
                const foot=at('foot'+side);
                assert.ok(foot.y-ground(foot.x,foot.z)>.015,model+' foot '+t);
            }
            if(frame===30){
                const gap=at('seedr').distanceTo(v(x,job.surface+.084,z));
                assert.ok(gap<.075,model+' gap '+gap);
            }
        }
    }
});
