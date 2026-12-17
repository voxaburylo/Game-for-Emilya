'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {context:c,THREE:T}=require('../tools/actor-harness');
for(const file of ['person-look','elina-look']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),c);
}

// Измеряем кромки губ в позе привязки. У Эмилии раскрытие зависит
// одновременно от морфа GLB и от смещений вершин нижней челюсти.
async function landmarks(id){
    const child=id==='dress'||id==='rumi';
    const actor=await c.loadForestActor('resident',1.7,child?'elina':id,
        child?{base:'elina',costume:id,height:1.2}:null);
    let skin;
    actor.body.traverse(m=>{
        if(child?m.material?.name==='Complexion':m.geometry?.userData.refined)skin=m;
    });
    const uv=skin.geometry.attributes.uv;
    function near(u,v){
        let best=Infinity,index=0;
        for(let i=0;i<uv.count;i++){
            const d=(uv.getX(i)*2048-u)**2+(uv.getY(i)*2048-v)**2;
            if(d<best){best=d;index=i;}
        }
        return index;
    }
    const upper=child?474:near(926,529),lower=child?493:near(933,529);
    const point=i=>T.Mesh.prototype.getVertexPosition.call(skin,i,new T.Vector3()).y;
    const weight=name=>skin.morphTargetInfluences[skin.morphTargetDictionary[name]];
    return {face:actor.expression,gap:()=>1000*(point(upper)-point(lower)),
        brow:()=>weight(child?'BrowLift':'brow'),wink:()=>weight(child?'Blink.L':'winkL')};
}

test('После пика улыбки губы мягко сходятся, брови расслабляются, подмигивание не захлопывает рот',async()=>{
    for(const id of ['resident','lina','mark','ilya','dress','rumi']){
        const {face,gap,brow,wink}=await landmarks(id);
        face.react('smile');face.update(.4);
        const open=gap(),lift=brow();
        face.update(.6);
        assert.ok(gap()>4&&gap()<open-1,id+' застыли губы');
        assert.ok(brow()<lift-.07,id+' неподвижны брови');
        const before=gap();
        face.react('wink');face.update(.16);
        assert.ok(wink()>.95&&gap()>before*.7,id+' рот закрылся вместе с веком');
        face.update(2);
        assert.equal(wink(),0);
    }
});

test('При смене удивления улыбкой нет промежуточного смыкания и отскока челюсти',async()=>{
    for(const id of ['resident','mark','rumi']){
        const {face,gap}=await landmarks(id);
        for(const hz of [15,30,60]){
            face.react('open');face.update(.6);
            let previous=gap();
            face.react('smile');
            for(let i=0;i<hz*.4;i++){
                face.update(1/hz);
                const next=gap();
                assert.ok(next<=previous+.01,id+' '+hz+' Гц, '+previous+' → '+next);
                previous=next;
            }
            assert.ok(previous>6);
            face.update(2);
        }
    }
});

test('Выдохи при смехе затихают до конца улыбки и не зависят от частоты кадров',()=>{
    const samples=[];
    for(const hz of [15,30,60]){
        const motion=vm.runInContext('Emotions.create()',c);
        motion.set('smile',.31);motion.update(0);motion.react('laugh');
        const frames=[];
        for(let n=1;n<=hz*2.2;n++){
            const pose=motion.update(1/hz);
            if(n%(hz/15)===0)frames.push({...pose});
        }
        const early=frames.slice(4,12),late=frames.slice(18,22);
        const span=rows=>Math.max(...rows.map(f=>f.open))-Math.min(...rows.map(f=>f.open));
        assert.ok(span(early)>.25&&span(late)<span(early)*.4);
        assert.ok(late.every(f=>f.smile>.8&&f.open<.23));
        assert.equal(frames.at(-1).smile,.31);
        if(!samples.length)samples.push(...frames);
        for(let i=0;i<frames.length;i++)for(const key in frames[i]){
            assert.ok(Math.abs(frames[i][key]-samples[i][key])<1e-8,key+' '+hz+' Гц, кадр '+i);
        }
    }
});
