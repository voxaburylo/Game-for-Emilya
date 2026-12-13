'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {context,THREE}=require('../tools/actor-harness');

for(const id of ['resident','lina','mark','ilya']){
    test('Крупный план без разрывов на границах UV — '+id,async()=>{
        const {scene}=await new THREE.GLTFLoader().loadAsync('models/'+id+'.glb');
        let skin;
        scene.traverse(m=>{
            const uv=m.geometry?.attributes.uv;
            if(m.isSkinnedMesh&&uv.getX(0)<.5&&uv.getY(0)<.5)skin=m;
        });
        const g=skin.geometry,{position:p,uv}=g.attributes;
        const original=p.count;
        let lid=0,min=Infinity;
        for(let i=0;i<original;i++){
            const d=(uv.getX(i)*2048-854)**2+(uv.getY(i)*2048-496)**2;
            if(d<min){min=d;lid=i;}
        }
        const y=p.getY(lid),z=p.getZ(lid),s=Math.abs(p.getX(lid))/.0283;
        context.refineResident(scene);
        const camera=new THREE.OrthographicCamera(-1,1,1,-1);
        skin.onBeforeRender({domElement:{height:720}},scene,camera);
        const {start,count}=g.drawRange;
        assert.ok(start>0);
        // Match physical vertices at a resolution of ten micrometres.
        // Different UV coordinates can be associated with a single point.
        const point=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*1e5)).join(',');
        const edges=new Set(),idx=g.index.array;
        for(let i=start;i<start+count;i+=3){
            const a=idx[i],b=idx[i+1],c=idx[i+2];
            if([a,b,c].some(k=>p.getY(k)<y-.15*s))continue;
            for(const [u,v] of [[a,b],[b,c],[c,a]]){
                const key=[point(u),point(v)].sort().join(' ');
                if(!edges.delete(key))edges.add(key);
            }
        }
        const onFace=point=>{
            const [u,v,w]=point.split(',').map(t=>Number(t)*1e-5);
            return Math.abs(u)<.075*s&&v>y-.113*s&&w>z-.071*s;
        };
        const gaps=[...edges].filter(key=>key.split(' ').every(onFace));
        assert.deepEqual(gaps,[]);
        const scalp=i=>p.getY(i)>y+.03*s&&p.getZ(i)<z-.08*s;
        assert.ok(Array.from({length:p.count-original},(_,i)=>i+original).some(scalp));
    });
}

test('При остановке во время отталкивания не сбрасывается угол стопы',async()=>{
    const actor=await context.loadForestActor('resident',1.76,'resident');
    const flat=()=>0,dt=1/60;
    const rotation=foot=>foot.getWorldQuaternion(new THREE.Quaternion());
    const feet=[actor.joints.footl,actor.joints.footr];
    for(let i=0;i<60;i++){
        actor.body.position.z-=3.8*dt;
        actor.locomote(dt,flat);
        const before=feet.map(rotation);
        actor.locomote(dt,flat);
        feet.forEach((f,n)=>assert.ok(before[n].angleTo(rotation(f))<.04));
    }
});

test('Настройки лица сохраняются при повторном открытии профиля',async()=>{
    const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
    const saved=new Map();
    const source=fs.readFileSync(path.join(__dirname,'../walk/person-look.js'),'utf8');
    const load=()=>vm.runInNewContext(source+'\nPersonLook',{
        localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)}
    });
    const editor=load();
    for(const preset of editor.presets){
        const shape={...preset.shape,chin_width:.85,jaw:-.7,cheekbones:.67};
        editor.save({...preset,shape});
        const profile=load().mine();
        assert.equal(profile.base,preset.base);
        assert.equal(profile.hairStyle,preset.hairStyle);
        assert.deepEqual({...profile.shape},shape);
    }
});
