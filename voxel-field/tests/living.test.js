'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {THREE,context:c}=require('../tools/actor-harness');
vm.runInContext('const ResidentWardrobe={ranges:{}}; Math.random=()=>.3;',c);
for(const file of ['face-shape','elina-look']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}
const layer=vm.runInContext('AnimLayers',c);
const load=id=>c.loadForestActor('resident',1.76,id);
const vec=()=>new THREE.Vector3();
function find(a,key){
    let m;
    a.body.traverse(o=>{if(o.morphTargetDictionary?.[key]!=null)m=o;});
    return m;
}
const get=(m,key)=>m.morphTargetInfluences[m.morphTargetDictionary[key]];
const idle=(a,n=1)=>{for(let i=0;i<n;i++)a.play('idle',24,1/30,0,true);};

for(const id of ['resident','mark','lina','ilya']){
    test(id+' looks with both eyes, blinks without losing facial expression, keeps scalp fixed',async()=>{
        const a=await load(id);
        layer.environment?.('high',a.body.position,{at:()=>({x:.9,z:0})});
        const eyes=find(a,'GazeX'),skin=find(a,'smile'),hair=find(a,'BreezeX');
        assert.ok(eyes&&hair&&skin?.morphTargetDictionary.Blink!=null);
        const calm=get(skin,'smile');
        assert.ok(calm>.2&&calm<.6,'calm friendly face');
        a.life.lookAt(vec().set(-2,1.1,-2));a.react('smile');
        idle(a,3);
        assert.ok(get(eyes,'GazeX')>.095&&get(eyes,'GazeY')<-.04);
        const early=get(eyes,'GazeX');
        idle(a,24);
        assert.ok(get(eyes,'GazeX')<early/2 && get(skin,'smile')>.95);
        const sway=hair.geometry.morphAttributes.position[hair.morphTargetDictionary.BreezeX];
        const p=hair.geometry.attributes.position,box=new THREE.Box3().setFromBufferAttribute(p);
        let extent=0;
        for(let i=0;i<p.count;i++){
            if(p.getY(i)>box.max.y-.034)assert.equal(sway.getX(i),0);
            extent=Math.max(extent,get(hair,'BreezeX')*sway.getX(i));
        }
        assert.ok(extent>.001&&extent<.025);
        let peak=0;
        for(let i=0;i<126;i++){
            idle(a);
            peak=Math.max(peak,get(skin,'Blink'));
        }
        assert.ok(peak>.94&&Math.abs(get(skin,'smile')-calm)<.01&&get(skin,'Blink')<.01);
        const lid=skin.geometry.morphAttributes.position[skin.morphTargetDictionary.Blink];
        let up=0,down=0;
        for(let i=0;i<lid.count;i++){
            up=Math.max(up,lid.getY(i));down=Math.max(down,-lid.getY(i));
        }
        assert.ok(up>.001&&down>.003&&down<.013);
    });
}

test('Hair gesture approaches the temple, then releases before digging',async()=>{
    layer.environment?.('auto',vec(),null);
    for(const model of ['mark','elina']){
        const a=await load(model),other=await load(model);
        const hand=a.joints.handr,tip=a.joints.middle2r;
        other.body.position.x=80; // Same mixer timeline, outside the gesture LOD.
        let previous=hand.getWorldPosition(vec()),closest=1;
        for(let i=0;i<306;i++){
            idle(a);idle(other);
            const now=hand.getWorldPosition(vec());
            assert.ok(now.distanceTo(previous)<.07,'jump at '+i);
            previous=now;
            const delta=tip.getWorldPosition(vec()).sub(a.joints.head.getWorldPosition(vec()));
            assert.ok(delta.y<0||Math.abs(delta.x)>.062,'fingers enter the face at '+i);
            closest=Math.min(closest,delta.length());
        }
        assert.ok(closest<.16);
        for(const x of [a,other])x.play('dig',24,1/30,.4,true);
        for(const name of ['upperarmr','lowerarmr','handr']){
            const arm=x=>x.joints[name].quaternion.clone().normalize();
            assert.ok(arm(a).angleTo(arm(other))<.001,model+' '+name+' kept the gesture, angular error '+arm(a).angleTo(arm(other)));
        }
    }
});

test('Distance and quality lower wind cost, curls and veil settle on returning to calm',async()=>{
    const a=await load('elina'),viewer=vec().set(9,0,0);
    let samples=0;
    const wind={at:()=>{samples++;return {x:1,z:0};}};
    layer.environment?.('eco',viewer,wind);
    idle(a,15);
    assert.equal(samples,0);
    const {curll,veil}=a.joints,base=curll.quaternion.clone(),drape=veil.quaternion.clone();
    layer.environment?.('high',viewer,wind);
    idle(a,30);
    assert.ok(samples>=5&&samples<15);
    assert.ok(base.angleTo(curll.quaternion)>.06&&drape.angleTo(veil.quaternion)>.06);
    layer.environment?.('ultra',viewer,{at:()=>({x:0,z:0})});
    idle(a,60);
    assert.ok(base.angleTo(curll.quaternion)<.003&&drape.angleTo(veil.quaternion)<.003);
});

test('Fatigue eases in and a reward changes the expression without overwriting the pose',async()=>{
    const tired=await load('mark'),rested=await load('mark');
    layer.environment?.('high',vec(),null);
    const angle=()=>tired.joints.chest.quaternion.angleTo(rested.joints.chest.quaternion);
    tired.life.mood=-1;
    idle(tired);idle(rested);
    const initial=angle();
    idle(tired,36);idle(rested,36);
    assert.ok(initial<.02&&angle()>.05,'fatigue must build up without a snap');
    assert.ok(get(find(tired,'smile'),'smile')<.05&&get(find(rested,'smile'),'smile')>.2,'a tired resident stops smiling');
    tired.life.emote('happy');
    idle(tired,15);
    assert.ok(get(find(tired,'smile'),'smile')>.9);
    idle(tired,60);
    assert.ok(get(find(tired,'smile'),'smile')<.01);
    for(const a of [tired,rested])a.play('sit',24,1,.25,true);
    assert.ok(angle()<.001,'sitting clip must not retain the standing lean');
});

test('A nearby guest gets wind and eye movement again after LOD changes',async()=>{
    const a=await load('resident'),viewer=vec().set(28,0,0);
    const eyes=find(a,'GazeX'),hair=find(a,'BreezeX');
    assert.ok(eyes&&hair);
    layer.environment('ultra',viewer,{at:()=>({x:.7,z:.2})});
    a.life.lookAt(vec().set(-1,1,-1));
    idle(a,10);
    assert.equal(get(eyes,'GazeX'),0);
    assert.equal(get(hair,'BreezeX'),0);
    viewer.x=21;idle(a,3);
    assert.ok(get(eyes,'GazeX')>.07&&get(hair,'BreezeX')>.1);
    viewer.x=28;idle(a);
    assert.equal(get(eyes,'GazeX'),0);
    assert.equal(get(hair,'BreezeX'),0);
});

test('Моргание назначается только деталям лица с подвижными веками',async()=>{
    for(const model of ['resident','mark','lina','ilya']){
        const a=await load(model);
        a.body.traverse(m=>{
            const index=m.morphTargetDictionary?.Blink;
            if(index==null)return;
            const lid=m.geometry.morphAttributes.position[index];
            let moving=0;
            for(let i=0;i<lid.count;i++)if(Math.abs(lid.getY(i))>.0001)moving++;
            assert.ok(moving>0,model+' '+m.name+' имеет пустую форму Blink');
        });
    }
});

test('Засыпание плавно закрывает оба глаза, без жестов стоя и без переноса позы на следующий клип',async()=>{
    vm.runInContext(fs.readFileSync(require.resolve('../walk/person-look.js'),'utf8'),c);
    layer.environment('high',vec(),null);
    for(const id of ['resident','mark','lina','ilya','elina','elina-rumi']){
        const a=id==='elina-rumi'?await c.loadForestActor('resident',1.2,'elina',{base:'elina',costume:'rumi'}):await load(id);
        const lids=[];
        a.body.traverse(m=>{
            for(const name of ['Blink','Blink.L','Blink.R']){
                if(m.morphTargetDictionary?.[name]!=null)lids.push(()=>get(m,name));
            }
        });
        assert.ok(lids.length,id);
        const rest=k=>{a.life.rest?.(k);idle(a);};
        rest(0);
        const initial=a.joints.handr.getWorldPosition(vec());
        rest(.5);
        assert.ok(lids.every(weight=>weight()>.05&&weight()<.95),id+' no gradual closure');
        for(let i=0;i<350;i++){
            rest(1);
            assert.ok(lids.every(weight=>weight()>.99),id+' sleeping with open eyes at '+i);
            assert.ok(initial.distanceTo(a.joints.handr.getWorldPosition(vec()))<.1,id+' lifted a hand while asleep');
        }
        rest(0);idle(a,15);
        assert.ok(lids.every(weight=>weight()<.05),id+' retained a sleeping eyelid');
    }
});

test('Внешние уголки закрытых век скрывают роговицу с обеих сторон',async()=>{
    const ray=new THREE.Raycaster();
    const one=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
    for(const model of ['mark','ilya']){
        const a=await load(model);
        let skin,eyes;
        a.body.traverse(m=>{
            if(m.geometry?.userData.refined)skin=new THREE.Mesh(m.geometry,one);
            if(m.geometry?.userData.irisTile)eyes=new THREE.Mesh(m.geometry,one);
        });
        // Локальные сетки после сглаживания лица. Сравниваем глубину пересечения
        // по оси взгляда в центре и у внешнего уголка на отметке 13 мм.
        const p=eyes.geometry.attributes.position;
        for(const side of [-1,1]){
            const box=new THREE.Box3();
            for(let i=0;i<p.count;i++)if(p.getX(i)*side>0)box.expandByPoint(vec().fromBufferAttribute(p,i));
            const origin=box.getCenter(vec());
            origin.z+=.2;origin.y-=.003;
            const visible=()=>{
                ray.set(origin,vec().set(0,0,-1));
                const eye=ray.intersectObject(eyes)[0],lid=ray.intersectObject(skin)[0];
                assert.ok(eye);
                return !lid||eye.distance<lid.distance;
            };
            const index=skin.morphTargetDictionary.Blink;
            skin.morphTargetInfluences[index]=0;
            assert.equal(visible(),true,model+' open');
            skin.morphTargetInfluences[index]=1;
            assert.equal(visible(),false,model+' centre');
            origin.x+=.013*side;
            assert.equal(visible(),false,model+' outer edge');
        }
    }
    one.dispose();
});
