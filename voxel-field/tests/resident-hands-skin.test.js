'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const {context,THREE:T}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(require.resolve('../walk/elina-look.js'),'utf8'),context);
const elina=vm.runInContext('ElinaLook',context);
const models=['resident','mark','lina','ilya','elina','elina-rumi'];

test('Knuckle and fingertip detail follows both hands without changing joint weights, silhouette or alpha',async()=>{
    for(const id of models){
        const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
        const child=id.startsWith('elina');
        let skin;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh)return;
            const uv=m.geometry.attributes.uv;
            if(child?m.material.name==='Porcelain'&&!m.morphTargetDictionary:uv.getX(0)<.5&&uv.getY(0)<.5)skin=m;
        });
        const {position:p,normal:n,skinIndex,skinWeight,color}=skin.geometry.attributes;
        const old=color.clone(),weights=skinWeight.array.slice(),pos=p.array.slice();
        const apply=()=>child?elina.attach(scene):context.refineResident(scene,id);
        apply();
        const changed=new Set(),v=new T.Vector3(),other=v.clone();
        for(let i=0;i<old.count;i++){
            const bone=skin.skeleton.bones[skinIndex.getX(i)].name;
            if(color.itemSize===4)assert.equal(color.getW(i),old.getW(i));
            if(!/^(thumb|index|middle|ring|pinky)[123][lr]$/.test(bone))continue;
            assert.ok(v.fromBufferAttribute(p,i).equals(other.fromArray(pos,i*3)),id+' changed hand silhouette');
            const diff=v.fromBufferAttribute(color,i).distanceTo(other.fromBufferAttribute(old,i));
            assert.ok(diff<.35,id+' excessive tint on '+bone);
            if(diff>.023)changed.add(bone);
            assert.ok(Math.abs(v.fromBufferAttribute(n,i).length()-1)<.003);
        }
        for(const finger of ['thumb','index','middle','ring','pinky'])for(const side of ['l','r']){
            assert.ok(changed.has(finger+'3'+side),id+' undetailed fingertip '+finger+side);
            assert.ok(changed.has(finger+'2'+side),id+' undetailed knuckle '+finger+side);
        }
        assert.deepEqual(skinWeight.array.slice(0,weights.length),weights);
        const once=color.array.slice();
        apply();
        assert.deepEqual(color.array,once,id+' repeated setup changed tones');
    }
});

test('Soft contact under each jaw passes across both UV islands and fades towards collar',async()=>{
    for(const id of models.slice(0,4)){
        const {scene}=await new T.GLTFLoader().loadAsync('models/'+id+'.glb');
        let skin;
        scene.traverse(m=>{
            if(!m.isSkinnedMesh)return;
            const uv=m.geometry.attributes.uv;
            if(uv.getX(0)<.5&&uv.getY(0)<.5)skin=m;
        });
        const {uv,color,position:p}=skin.geometry.attributes;
        const old=color.clone();
        context.refineResident(scene,id);
        function nearest(x,y){
            let best=Infinity,k;
            for(let i=0;i<old.count;i++){
                const d=(uv.getX(i)*2048-x)**2+(uv.getY(i)*2048-y)**2;
                if(d<best){best=d;k=i;}
            }
            return k;
        }
        const under=nearest(390,50),neck=nearest(390,100),collar=nearest(390,165);
        const shade=i=>1-color.getY(i)/old.getY(i);
        assert.ok(shade(under)>.21&&shade(under)<.55,id+' jaw shadow '+shade(under));
        assert.ok(shade(under)>shade(neck)&&shade(neck)>shade(collar));
        const v=new T.Vector3().fromBufferAttribute(p,under),w=new T.Vector3();
        let pairs=0;
        for(let i=0;i<old.count;i++)if(i!==under&&w.fromBufferAttribute(p,i).distanceTo(v)<.000001){
            assert.ok(Math.abs(shade(i)-shade(under))<.01,id+' UV discontinuity');pairs++;
        }
        assert.ok(pairs>0,id+' missed underside UV split');
    }
});
