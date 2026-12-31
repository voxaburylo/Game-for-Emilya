'use strict';
// Каждый кусочек модели видеокарта рисует отдельно (и ещё раз для тени). Бабочка была из
// 8 кусочков, косуля была из 7: склеены tools/merge-creature.mjs в один. Новая зверушка из многих
// кусочков — склей её тем же инструментом. Сами движения проверяют звериные тесты.
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const walk=path.join(__dirname,'..','walk');
function parts(file){
    const b=fs.readFileSync(path.join(walk,file)),json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    return json.nodes.filter(n=>n.mesh!==undefined).reduce((s,n)=>s+json.meshes[n.mesh].primitives.length,0);
}
// Лось: рога не привязаны к скелету и остаются вторым кусочком. У волка и хаски второй кусочек — шерсть с прозрачными краями.
const most={'models/birds/butterfly.glb':1,'models/birds/robin.glb':1,'models/birds/crow.glb':1,'models/birds/pigeon.glb':1,
    'models/deer-real.glb':1,'models/fox.glb':1,'models/wolf-real.glb':2,'models/husky-real.glb':2,'models/bear.glb':1,'models/elk.glb':2};
test('Птицы, бабочки и звери рисуются за 1–2 раза, а не кусочками',()=>{
    const heavy=Object.entries(most).filter(([f,n])=>parts(f)>n).map(([f])=>f+': '+parts(f));
    assert.deepStrictEqual(heavy,[],'Склей: node tools/merge-creature.mjs');
});
test('Дальние птицы и бабочки двигаются реже, невидимые не двигаются',()=>{
    const vm=require('node:vm'),THREE=Object.assign({},require('../walk/three.min.js'),{GLTFLoader:class{}});
    const context=vm.createContext({THREE,console});
    vm.runInContext(fs.readFileSync(path.join(walk,'creature-models.js'),'utf8')+';this.make=createCreatureModels;',context);
    const camera=new THREE.PerspectiveCamera(52,1,.1,200);camera.position.set(0,1,0);camera.lookAt(0,1,-10);camera.updateMatrixWorld();
    const models=context.make(THREE,new THREE.Scene(),{mobile:false,camera});
    // Копии без файла модели: считаем только, сколько раз обновлялось движение.
    const pool=[],count=new Map();
    const copy=z=>{const c={owner:{},seen:true,root:new THREE.Object3D(),mixer:{update(){count.set(c,(count.get(c)||0)+1);},stopAllAction(){}}};c.root.position.set(0,1,z);pool.push(c);return c;};
    const near=copy(-5),mid=copy(-15),far=copy(-30),behind=copy(8);
    models._put('test',{spec:{len:.15},pool,ready:true});
    for(let i=0;i<6;i++){for(const c of pool)c.seen=true;models.sweep('test',1/60);}
    assert.strictEqual(count.get(near),6,'вблизи — каждый кадр');
    assert.strictEqual(count.get(mid),3,'дальше 12 м — через кадр');
    assert.strictEqual(count.get(far),2,'дальше 20 м — раз в 3 кадра');
    assert.strictEqual(count.get(behind)||0,0,'за спиной камеры — не считаем');
});
test('Лиса — реалистичная модель с шерстью, но лёгкая для телефона',()=>{
    const b=fs.readFileSync(path.join(walk,'models/fox.glb')),json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    const prim=json.meshes[0].primitives[0],mat=json.materials[prim.material];
    assert.ok(mat.pbrMetallicRoughness.baseColorTexture&&mat.normalTexture,'цвет и рельеф шерсти');
    assert.ok(json.accessors[prim.indices].count/3<=6000,'не больше 6000 треугольников');
    assert.ok(b.length<1.3e6,'файл меньше 1,3 МБ');
    assert.deepStrictEqual(json.animations.map(a=>a.name).sort(),['Eating','Gallop','Idle','Walk']);
});
