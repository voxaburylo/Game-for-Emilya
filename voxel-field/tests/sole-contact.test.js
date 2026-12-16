'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {THREE,context:c}=require('../tools/actor-harness');
const vec=()=>new THREE.Vector3(),quat=()=>new THREE.Quaternion();
require('node:vm').runInContext(require('node:fs').readFileSync(require.resolve('../walk/person-look.js'),'utf8'),c);
const models=['resident','mark','ilya','lina','elina','rumi'];
function load(model){
    if(model==='rumi')return c.loadForestActor('resident',1.76,'elina',{base:'elina',height:1.08,costume:'rumi'});
    return c.loadForestActor('resident',1.76,model);
}

// Независимые датчики на обеих подошвах, в сантиметровых
// сечениях. Измеряем движение той же вершины, которая несёт вес в двух кадрах.
function sensors(a){
    const points=[new Map(),new Map()],p=vec();
    a.body.updateMatrixWorld(true);
    a.body.traverseVisible(m=>{
        if(!m.isSkinnedMesh)return;
        const {position,skinIndex}=m.geometry.attributes;
        for(let i=0;i<position.count;i++){
            const bone=m.skeleton.bones[skinIndex.getX(i)].name;
            if(!/^(foot|shin)[lr]$/.test(bone))continue;
            m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);
            if(p.y>.04)continue;
            const sole=points[+(bone.endsWith('r'))],bin=Math.round(p.z*100);
            if(!sole.has(bin)||p.y<sole.get(bin).y)sole.set(bin,{m,i,y:p.y,last:vec(),gap:Infinity});
        }
    });
    const soles=points.map(foot=>{
        const list=[...foot.entries()].sort(([a],[b])=>a-b);
        assert.ok(list.length>10);
        const min=list[0][0],span=list.at(-1)[0]-min;
        return list.map(([z,q])=>({...q,part:(z-min)/span}));
    });
    return floor=>{
        a.body.updateMatrixWorld(true);
        return soles.map(sole=>{
            let heel=Infinity,fore=Infinity,low=Infinity,slip;
            for(const q of sole){
                q.m.getVertexPosition(q.i,p).applyMatrix4(q.m.matrixWorld);
                const gap=p.y-floor(p.x,p.z),pair=Math.max(gap,q.gap);
                if(q.part<.35)fore=Math.min(fore,gap);
                if(q.part>.65)heel=Math.min(heel,gap);
                if(pair<low){low=pair;slip=Math.hypot(p.x-q.last.x,p.z-q.last.z);}
                q.gap=gap;q.last.copy(p);
            }
            return {heel,fore,slip:low<.009?slip:null};
        });
    };
}

test('Обувь с разной высотой пятки плотно стоит на плоскости и поперечном уклоне',async()=>{
    for(const model of models){
        const a=await load(model);
        let slope=0;
        const support=(x,z)=>slope*(.15*x+.24*z);
        const gait=c.createResidentGait(a,{support}),read=sensors(a);
        for(const rise of [0,1,-1]){
            slope=rise;gait.update(1/30,0);
            for(const {heel,fore} of read(support)){
                assert.ok(Math.abs(heel)<.004&&Math.abs(fore)<.004,model+' пятка '+heel+', носок '+fore);
            }
        }
    }
});

for(const model of models){
    test(model+' удерживает опорную подошву в пределах 1 см за короткий шаг в повороте',async t=>{
        const a=await load(model),support=()=>0;
        const gait=c.createResidentGait(a,{support}),read=sensors(a);
        for(const hz of [15,30,60]){
            gait.reset();
            const distance=[null,null],contacts=[0,0];
            let peak=0;
            for(let i=0;i<hz*3;i++){
                const yaw=a.body.rotation.y+=1.6/hz;
                a.body.position.x-=Math.sin(yaw)*.32/hz;
                a.body.position.z-=Math.cos(yaw)*.32/hz;
                gait.update(1/hz,.32);
                const samples=read(support);
                if(i<hz)continue;
                samples.forEach(({slip},leg)=>{
                    if(slip===null){
                        if(distance[leg]!==null)contacts[leg]++;
                        distance[leg]=null;
                    }else{
                        distance[leg]=(distance[leg]??0)+slip;
                        peak=Math.max(peak,distance[leg]);
                    }
                });
            }
            t.diagnostic(hz+' Гц, максимальный сдвиг за фазу опоры '+(peak*1000).toFixed(2)+' мм');
            assert.ok(contacts.every(n=>n>=2),'нужна смена опорной ноги');
            assert.ok(peak<.01,'сдвиг под нагрузкой '+peak);
        }
    });
}

test('При резком развороте на 180° одна подошва остаётся на месте до переноса веса',async()=>{
    for(const model of ['mark','elina']){
        const a=await load(model);
        const gait=c.createResidentGait(a,{support:()=>0});
        const feet=[a.joints.footl,a.joints.footr];
        for(const hz of [15,30,60]){
            gait.reset();a.body.rotation.y=0;
            gait.update(1/hz,0);
            const base=feet.map(f=>f.getWorldPosition(vec()));
            const prev=base.map(p=>p.clone()),lifted=[false,false];
            const rotation=a.joints.hips.getWorldQuaternion(quat());
            a.body.rotation.y=Math.PI;
            for(let i=0;i<hz;i++){
                gait.update(1/hz,0);
                const current=a.joints.hips.getWorldQuaternion(quat());
                assert.ok(current.angleTo(rotation)<.85,'резкий разворот таза');
                rotation.copy(current);
                let anchored=false;
                feet.forEach((f,k)=>{
                    const p=f.getWorldPosition(vec());
                    if(p.y-base[k].y>.015)lifted[k]=true;
                    if(p.y-base[k].y<.003&&p.distanceTo(prev[k])<.002)anchored=true;
                    prev[k].copy(p);
                });
                assert.ok(anchored,'нет опорной ноги на кадре '+i+' / '+hz);
            }
            assert.ok(lifted.every(Boolean));
            prev.forEach((p,k)=>assert.ok(p.distanceTo(base[k].applyQuaternion(a.body.quaternion))<.003));
        }
    }
});

test('Толщина сменной подошвы учитывается независимо от роста и скрытого слоя',async()=>{
    const a=await load('elina');
    a.body.updateMatrixWorld(true);
    const shoe=a.body.getObjectByName('Elina_2');
    const hidden=shoe.clone();
    hidden.geometry=shoe.geometry.clone();
    const count=hidden.geometry.attributes.position.count;
    hidden.geometry.setAttribute('aHide',new THREE.BufferAttribute(new Float32Array(count).fill(1),1));
    shoe.parent.add(hidden);
    const scale=shoe.getWorldScale(vec()).y;
    // Увеличиваем толщину подошвы на 12 мм, скрытая обувь уходит ещё ниже.
    shoe.geometry.translate(0,-.012/scale,0);
    hidden.geometry.translate(0,-.04/scale,0);
    const ankle=a.joints.footl,initial=ankle.getWorldPosition(vec()).y;
    const gait=c.createResidentGait(a,{support:()=>0});
    gait.update(1/30,0);
    const rise=ankle.getWorldPosition(vec()).y-initial;
    assert.ok(Math.abs(rise-.012)<.001,'смещение голеностопа '+rise);
});

test('При переходе из быстрого разворота в ходьбу таз доворачивается плавно, опора остаётся на месте',async()=>{
    for(const model of ['mark','elina']){
        const a=await load(model),support=()=>0,read=sensors(a);
        const gait=c.createResidentGait(a,{support}),hips=a.joints.hips;
        for(const hz of [15,30,60])for(const angle of [Math.PI,-Math.PI/2]){
            gait.reset();a.body.rotation.y=0;a.body.position.set(0,0,0);
            gait.update(1/hz,0);
            const n=Math.ceil(Math.abs(angle)*hz/9);
            for(let i=1;i<=n;i++){
                a.body.rotation.y=angle*i/n;
                gait.update(1/hz,0);
            }
            const previous=hips.getWorldQuaternion(quat());
            read(support);
            for(let i=1;i<=Math.floor(hz*.2);i++){
                const speed=Math.min(1.5,16*i/hz);
                a.body.position.x-=Math.sin(angle)*speed/hz;
                a.body.position.z-=Math.cos(angle)*speed/hz;
                gait.update(1/hz,speed);
                const current=hips.getWorldQuaternion(quat());
                assert.ok(previous.angleTo(current)<9/hz,model+' рывок таза при первом шаге');
                previous.copy(current);
                assert.ok(read(support).some(f=>f.slip!==null&&f.slip<.003),model+' потеря опоры');
            }
        }
    }
});
