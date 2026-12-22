'use strict';
// Готовый горожанин не держит в памяти ползунки редактора внешности:
// выбранные формы лежат прямо в вершинах, вид и мимика те же.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {THREE:T,context:c}=require('../tools/actor-harness');
const read=file=>fs.readFileSync(path.join(__dirname,'../walk',file),'utf8');

// Картинок в Node нет: средний цвет атласа берём с пустого холста.
c.document.createElement=()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:new Uint8Array(128*128*4).fill(150)})})});
c.window=c;c.setTimeout=setTimeout;c.Response=Response;c.Assets={need:name=>Promise.resolve(name)};
const parse=T.GLTFLoader.prototype.loadAsync;
T.GLTFLoader.prototype.loadAsync=async function(file){
    const gltf=await parse.call(this,file);
    gltf.scene.traverse(o=>{if(o.material?.map)o.material.map.image={width:1024,height:1024};});
    return gltf;
};
const Person=vm.runInContext(read('person.js')+'\nPerson',c);
const shape={weight:.7,muscle:.4,nose_size:-.5,cheeks:.6,eyes_size:.8,jaw:-.3,bust:.4};
const dress={mh:['toigo_halter_dress_knee_length'],tint:{}};
c.PersonLook={ratio:()=>1,async apply(p){for(const [k,v] of Object.entries(shape))p.set(k,v);await p.dress(dress);}};
const look={base:'resident',shape};
const load=options=>c.loadForestActor('resident',1.66,'resident',look,options);
const skins=actor=>{const out=[];actor.body.traverse(o=>{if(o.isSkinnedMesh)out.push(o);});return out;};
const editorKey=name=>/^(nose_|lips_|mouth_|cupid|cheek|chin|jaw|face_|brows|eyes_|weight|muscle|bust)/.test(name);
const bytes=actor=>{const seen=new Set();for(const m of skins(actor))for(const a of m.geometry.morphAttributes.position||[])seen.add(a.array);
    return [...seen].reduce((s,a)=>s+a.byteLength,0);};
// Тот же горожанин с полным набором форм, как раньше.
async function full(){
    const create=Person.create;
    Person.create=async id=>Object.assign(await create(id),{freeze(){}});
    try{return await load();}finally{Person.create=create;}
}

test('A finished townsperson drops the editor shapes and looks exactly the same',async()=>{
    const old=await full(),now=await load();
    assert.ok(bytes(now)<bytes(old)*.3,`${bytes(now)} of ${bytes(old)} bytes`);
    const a=skins(old),b=skins(now);
    assert.equal(a.length,b.length);
    assert.ok(b.some(m=>m.name==='worn-mh'),'the check includes clothes');
    const p=new T.Vector3(),q=new T.Vector3();
    let worst=0,moved=0;
    for(const pose of [{},{smile:1,open:.6,brow:.7,winkL:1},{Blink:1,GazeX:.12,GazeY:-.1,sad:.8},{BreezeX:.7,BreezeZ:-.4}]){
        a.forEach((x,n)=>{
            const y=b[n];
            assert.ok(!Object.keys(y.morphTargetDictionary||{}).some(editorKey),y.name);
            const names=(y.geometry.morphAttributes.position||[]).map(m=>m.name);
            assert.deepEqual(names.map(k=>y.morphTargetDictionary[k]),names.map((k,i)=>i));
            assert.equal(y.morphTargetInfluences?.length||0,names.length);
            for(const m of [x,y])for(const [k,i] of Object.entries(m.morphTargetDictionary||{}))
                if(!editorKey(k))m.morphTargetInfluences[i]=pose[k]||0;
            const base=x.geometry.attributes.position;
            if(y.name==='worn-mh')assert.deepEqual(y.geometry.attributes.cutAt.array,base.array,'the fabric pattern stays on the cloth');
            for(let i=0;i<base.count;i+=3){
                T.Mesh.prototype.getVertexPosition.call(x,i,p);T.Mesh.prototype.getVertexPosition.call(y,i,q);
                worst=Math.max(worst,p.distanceTo(q));
                moved=Math.max(moved,q.fromBufferAttribute(base,i).distanceTo(p));
            }
        });
    }
    assert.ok(moved>.005,'the look really changes the body');
    assert.ok(worst<1e-5,'difference '+worst+' m');
});

test('Blinking and smiles still reach their shapes after the clean-up',async()=>{
    const actor=await load(),face=skins(actor).find(m=>m.geometry.userData.refined);
    const weight=k=>face.morphTargetInfluences[face.morphTargetDictionary[k]];
    actor.react('smile');
    let smile=0,blink=0;
    for(let i=0;i<60*14;i++){actor.play('idle',24,1/60);smile=Math.max(smile,weight('smile'));blink=Math.max(blink,weight('Blink'));}
    assert.ok(smile>.2,'smile '+smile);assert.ok(blink>.8,'blink '+blink);
    assert.equal(face.morphTargetInfluences.length,face.geometry.morphAttributes.position.length);
});

test('The hero keeps the muscle slider that grows with sport',async()=>{
    const hero=await load({shapes:['muscle']}),face=skins(hero).find(m=>m.geometry.userData.refined);
    const at=()=>face.morphTargetInfluences[face.morphTargetDictionary['muscle+']];
    assert.ok(Math.abs(at()-.4)<1e-6);
    hero.morph('muscle',.9);assert.ok(Math.abs(at()-.9)<1e-6);
    hero.morph('weight',1);   // такого ползунка уже нет: ничего не ломается
    assert.equal((await load()).morph,null);
});

test('A work vest shares the shapes of the clothes under it',async()=>{
    const actor=await load(),before=bytes(actor);
    actor.body.traverse(o=>{o.visible=true;});
    const canvas=new Proxy({},{get:()=>()=>{},set:()=>true}),make=c.document.createElement;
    c.document.createElement=()=>({getContext:()=>canvas});
    try{
        const vest=vm.runInContext(read('profession-panel.js')+'\ncareerVest',c);
        const remove=vest(T,actor,'doctor');
        assert.ok(skins(actor).some(m=>m.name==='work-vest'));
        assert.equal(bytes(actor),before);
        remove();
    }finally{c.document.createElement=make;}
});

test('Curls of a person who left do not keep that person in memory',()=>{
    const box=vm.createContext({THREE:{...T},console,performance,setTimeout});
    vm.runInContext('var self=this,globalThis=this;'+read('gpu-warm.js')+'\nthis.pack=emptyInstances;',box);
    const {pack}=box,Mesh=box.THREE.InstancedMesh,scene=new T.Scene();
    const curls=()=>{const body=new T.Group(),head=new T.Group(),m=new Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),30);
        body.add(head);head.add(m);return {body,m};};
    const gone=curls(),here=curls();
    pack.watch(scene);scene.add(gone.body,here.body);
    const frames=n=>{while(n--){scene.onBeforeRender();scene.onAfterRender();}};
    frames(700);assert.ok(pack.all.has(gone.m)&&pack.all.has(here.m));
    gone.body.removeFromParent();
    frames(300);assert.ok(pack.all.has(gone.m),'a short absence is fine');
    frames(400);
    assert.ok(!pack.all.has(gone.m),'the person who left is forgotten');
    assert.ok(pack.all.has(here.m));
    here.m.count=0;scene.onBeforeRender();assert.equal(here.m.visible,false);
    scene.onAfterRender();assert.equal(here.m.visible,true);
});

test('A townsperson unpacks only the shapes of their own look',async()=>{
    // Полный набор (50 форм на каждой сетке) поднимал память на ~75 МБ, пока грузились несколько горожан.
    const person=await Person.create('resident',look,{only:Object.keys(shape)});
    const names=person.meshes[0].geometry.morphAttributes.position.map(a=>a.name).filter(editorKey);
    const wanted=[...Object.keys(shape),'mouth_width'].flatMap(k=>[k+'-',k+'+']);
    assert.deepEqual([...names].sort(),wanted.sort());
    const editor=await Person.create('resident');
    assert.equal(editor.names.length,25,'редактору — все ползунки');
    assert.equal(editor.clips.get('Idle'),person.clips.get('Idle'),'движения общие');
    person.dispose();editor.dispose();
});

test('Two people in the same dress share one picture, and it goes away with the last of them',async()=>{
    const loader=T.TextureLoader.prototype.loadAsync;let loads=0;
    T.TextureLoader.prototype.loadAsync=async url=>{loads++;return new T.Texture({width:64,height:64,url});};
    try{
        const spec={mh:['cortu_jeans_shorts'],tint:{}};
        const cloth=p=>{let found=null;p.scene.traverse(m=>{if(m.userData.garment===spec.mh[0])found=m.material;});return found;};
        const a=await Person.create('resident'),b=await Person.create('resident');
        await a.dress(spec);const first=loads;assert.ok(first>0);
        await b.dress(spec);assert.equal(loads,first,'второй раз не грузим');
        assert.notEqual(cloth(a).map,cloth(b).map);
        assert.equal(cloth(a).map.source,cloth(b).map.source);
        a.dispose();
        const c2=await Person.create('resident');await c2.dress(spec);
        assert.equal(loads,first,'пока одежду кто-то носит, она в памяти одна');
        b.dispose();c2.dispose();
        const d=await Person.create('resident');await d.dress(spec);
        assert.ok(loads>first,'последний ушёл — картинку забыли');
        d.dispose();
    }finally{T.TextureLoader.prototype.loadAsync=loader;}
});
