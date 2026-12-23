'use strict';
// Программы, которые собирались прямо в кадре после переноса (стенд 22.12, iPhone-подобный):
// зубы жителя, пачки моделей детского парка, осыпь на склонах, вечерний свет окон в городе,
// форма дежурного полицейского. Всё это теперь готовится до показа.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const WALK=path.join(__dirname,'../walk');
const src=f=>fs.readFileSync(path.join(WALK,f),'utf8');

test('Зубы жителя есть сразу, спрятаны и не раздувают рамку тела',async()=>{
    const {THREE:T,context:c}=require('../tools/actor-harness');
    const actor=await c.loadForestActor('resident',1.76,'resident');
    const teeth=actor.body.getObjectByName('Dental arch');
    assert.ok(teeth,'зубы должны быть в теле до первой улыбки: их программа готовится вместе с телом');
    assert.equal(teeth.visible,false);
    actor.body.updateMatrixWorld(true);
    const all=new T.Box3().setFromObject(actor.body),anchor=teeth.parent,parent=anchor.parent;
    parent.remove(anchor);actor.body.updateMatrixWorld(true);
    const without=new T.Box3().setFromObject(actor.body);
    parent.add(anchor);
    for(const k of ['min','max'])assert.ok(all[k].distanceTo(without[k])<1e-6,'спрятанные зубы вышли за тело: '+k);
    actor.react('smile');actor.play('idle',24,.35,0,true);
    assert.equal(actor.body.getObjectByName('Dental arch'),teeth,'те же зубы, новых не делаем');
    assert.ok(teeth.visible);
});

test('Детский парк: пачки моделей показываются только после подготовки',async()=>{
    const THREE=require('../walk/three.min.js');
    const {createFunPark}=require('../walk/fun-park.js');
    const element=()=>({style:{},dataset:{},addEventListener(){},removeEventListener(){},setAttribute(){},append(){},remove(){},getContext:()=>null});
    const saved={document:globalThis.document,objectActs:globalThis.objectActs,load:THREE.GLTFLoader,prepare:globalThis.prepareForScreen};
    globalThis.document={createElement:element,createElementNS:element,querySelector:()=>null,getElementById:()=>null};
    globalThis.objectActs={busy:false,perform(){},cancel(){},wake(){}};
    THREE.GLTFLoader=class{load(url,ok){
        if(!/street-lamp/.test(url))return;
        const s=new THREE.Group();s.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({name:'street_lamp_01'})));
        ok({scene:s});
    }};
    const prepared=[];let release;const gate=new Promise(r=>{release=r;});
    globalThis.prepareForScreen=o=>{prepared.push(o);return gate;};
    const root=new THREE.Group();
    const park=createFunPark({THREE,root,lot:{x:260,z:92,w:50,d:40,r:0},ground:()=>9.3,mobile:false});
    const lamps=()=>{const out=[];root.traverse(o=>{if(o.isInstancedMesh&&o.material.name==='street_lamp_01')out.push(o);});return out;};
    const shown=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true;};
    try{
        for(let i=0;i<5&&!lamps().length;i++)await new Promise(r=>setTimeout(r,0));
        assert.ok(lamps().length,'фонари поставлены');
        assert.ok(lamps().every(o=>!shown(o)),'пачка видна до подготовки — программа собиралась бы в кадре');
        assert.ok(lamps().every(o=>prepared.some(p=>{let q=o;for(;q;q=q.parent)if(q===p)return true;return false;})),'готовится сама пачка, а не только модель');
        release();await gate;await new Promise(r=>setTimeout(r,0));
        assert.ok(lamps().every(shown),'после подготовки фонари видны');
    }finally{
        park.dispose();
        Object.assign(globalThis,{document:saved.document,objectActs:saved.objectActs,prepareForScreen:saved.prepare});THREE.GLTFLoader=saved.load;
    }
});

test('Осыпь, свет окон и форма полицейского готовятся до показа',()=>{
    const frontier=src('frontier.js');
    assert.match(frontier,/screeProbe=new THREE\.InstancedMesh\(screeModel\(\)\.geometry,scree\.material,1\);\s*screeProbe\.visible=false;[^\n]*scene\.add\(screeProbe\)/,
        'спрятанная пачка осыпи лежит в сцене с загрузки');
    const city=src('city.js');
    const model=city.slice(city.indexOf('function modelScene('),city.indexOf('function clayPots('));
    assert.match(model,/new THREE\.Mesh\(glowProbe,windowLife\.glow\)/,'свет окон готовится вместе с домом');
    assert.ok(model.indexOf('windowLife.glow')<model.indexOf('prepareForScreen'));
    const police=src('police-crew.js');
    const at=police.indexOf('staffShirt(THREE,body'),prep=police.indexOf('prepareForScreen(body)',at),add=police.indexOf('inside.add(body)',at);
    assert.ok(at>0&&prep>at&&prep<add,'форма дежурного готовится до того, как он встаёт в комнату');
});
