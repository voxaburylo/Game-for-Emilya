'use strict';
// Склейка неподвижных кусков (walk/static-merge.js): меньше вызовов отрисовки, картинка та же.
// Запуск: node --test voxel-field/tests/static-merge.test.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const THREE=require('../walk/three.min.js');
const StaticMerge=require('../walk/static-merge.js');
const {create}=StaticMerge;

function world(){
    const scene=new THREE.Scene(),lanes=new THREE.Group();scene.add(lanes);
    const asphalt=new THREE.MeshLambertMaterial(),curb=new THREE.MeshLambertMaterial();
    const add=(m,x,z,ry=0,parent=lanes)=>{const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=ry;parent.add(g);
        const o=new THREE.Mesh(new THREE.PlaneGeometry(2,1).rotateX(-Math.PI/2),m);o.position.y=.1;o.receiveShadow=true;g.add(o);return o;};
    return {scene,lanes,asphalt,curb,add};
}
// Один кадр без видеокарты: то, что сделал бы renderer.render(scene).
function frame(scene,inside=()=>{}){
    scene.updateMatrixWorld();
    scene.onBeforeRender();
    try{return inside();}finally{scene.onAfterRender();}
}
const groups=m=>m.geometry.groups.map(g=>[g.start,g.count]);

test('один материал рядом — один вызов; исходники видимы для игры и касания, скрыты только на время кадра',()=>{
    const w=world();
    const a=w.add(w.asphalt,1,1),b=w.add(w.asphalt,5,3,1),c=w.add(w.curb,2,2),d=w.add(w.asphalt,300,0);
    const merge=create(THREE,w.lanes,{scene:w.scene});
    assert.equal(merge.rebuild(),1);
    const m=merge.group.children[0];
    assert.ok(Array.isArray(m.material)&&m.material[0]===w.asphalt);assert.equal(m.receiveShadow,true);
    assert.equal(m.geometry.attributes.position.count,8);
    assert.ok(StaticMerge.merged(a)&&StaticMerge.merged(b)&&!StaticMerge.merged(c)&&!StaticMerge.merged(d));
    // Вне кадра у исходников ничего не поменялось.
    assert.equal(a.visible,true);assert.equal(b.visible,true);
    frame(w.scene,()=>{
        assert.equal(a.visible,false);assert.equal(b.visible,false);   // рисует склейка
        assert.equal(c.visible,true);assert.equal(d.visible,true);
        assert.deepEqual(groups(m),[[0,12]]);assert.equal(m.visible,true);
    });
    assert.equal(a.visible,true);assert.equal(b.visible,true);
    // Вершины в тех же местах мира, что и у исходников.
    const box=new THREE.Box3().setFromBufferAttribute(m.geometry.attributes.position),orig=new THREE.Box3().setFromObject(a).union(new THREE.Box3().setFromObject(b));
    assert.ok(box.min.distanceTo(orig.min)<1e-5&&box.max.distanceTo(orig.max)<1e-5);
    // Касание по-прежнему находит исходный кусок дороги, а не склейку.
    const ray=new THREE.Raycaster(new THREE.Vector3(1,5,1),new THREE.Vector3(0,-1,0));
    assert.equal(ray.intersectObjects(w.lanes.children,true)[0].object,a);
    assert.equal(ray.intersectObjects(w.scene.children,true).some(h=>h.object===m),false);
});

test('спрятанный игрой дом выпадает из склейки в том же кадре, остальные рисуются подряд',()=>{
    const w=world();
    const parts=[0,1,2,3].map(i=>w.add(w.asphalt,i*2,0));
    const merge=create(THREE,w.lanes,{scene:w.scene});merge.rebuild();
    const m=merge.group.children[0];
    parts[1].parent.visible=false;     // например, дом между камерой и героем
    frame(w.scene,()=>{
        assert.deepEqual(groups(m),[[0,6],[12,12]]);
        assert.equal(parts[1].visible,true);   // свой флаг не трогаем: его прячет родитель
    });
    parts[1].parent.visible=true;
    frame(w.scene,()=>assert.deepEqual(groups(m),[[0,24]]));
    w.lanes.visible=false;
    frame(w.scene,()=>assert.equal(m.visible,false));
    w.lanes.visible=true;
    // Снятый со сцены кусок (перестройка дома) не рисуется ни сам, ни в склейке.
    w.lanes.remove(parts[3].parent);
    frame(w.scene,()=>assert.deepEqual(groups(m),[[0,18]]));
    merge.rebuild();
    assert.equal(merge.group.children[0].geometry.attributes.position.count,12);
    assert.equal(StaticMerge.merged(parts[3]),false);
});

test('сдвинутый, заменённый или прозрачный кусок рисуется сам, пока склейку не пересоберут',()=>{
    const w=world();
    const a=w.add(w.asphalt,0,0),b=w.add(w.asphalt,2,0),c=w.add(w.asphalt,4,0);
    const merge=create(THREE,w.lanes,{scene:w.scene});merge.rebuild();
    const m=merge.group.children[0];
    b.parent.rotation.y=.3;            // открылась дверь
    frame(w.scene,()=>{assert.equal(b.visible,true);assert.deepEqual(groups(m),[[0,6],[12,6]]);});
    b.parent.rotation.y=0;             // закрылась: снова в склейке
    frame(w.scene,()=>{assert.equal(b.visible,false);assert.deepEqual(groups(m),[[0,18]]);});
    c.material=w.curb;
    frame(w.scene,()=>{assert.equal(c.visible,true);assert.deepEqual(groups(m),[[0,12]]);});
    c.material=w.asphalt;w.asphalt.transparent=true;
    frame(w.scene,()=>{assert.equal(a.visible,true);assert.equal(m.visible,false);});
    w.asphalt.transparent=false;
    b.parent.position.x=3;merge.rebuild();
    const moved=merge.group.children[0];
    frame(w.scene,()=>{assert.equal(b.visible,false);assert.deepEqual(groups(moved),[[0,18]]);});
    merge.dispose();
    frame(w.scene,()=>assert.equal(b.visible,true));   // после dispose кадр ничего не прячет
});

test('без изменений пересборка не трогает склейку; меняется только своя клетка',()=>{
    const w=world();
    w.add(w.asphalt,1,1);w.add(w.asphalt,2,1);w.add(w.asphalt,300,1);w.add(w.asphalt,301,1);
    const merge=create(THREE,w.lanes,{scene:w.scene});
    merge.rebuild();assert.equal(merge.stats().built,2);
    merge.rebuild();assert.equal(merge.stats().built,2);
    w.add(w.asphalt,302,1);merge.rebuild();
    assert.equal(merge.stats().built,3);assert.equal(merge.stats().pieces,5);
});

test('свой шейдер склеивается, только если отмечен и не зависит от места куска',()=>{
    const w=world();
    const own=new THREE.MeshLambertMaterial();own.onBeforeCompile=()=>{};
    const world2=new THREE.MeshLambertMaterial();world2.onBeforeCompile=()=>{};StaticMerge.shader(world2,'world');
    const yaw=new THREE.MeshLambertMaterial();yaw.onBeforeCompile=()=>{};StaticMerge.shader(yaw,'yaw');
    const o1=w.add(own,0,0),o2=w.add(own,1,0);
    const w1=w.add(world2,0,0),w2=w.add(world2,1,0);w2.rotation.x=.4;w2.scale.set(2,1,1);
    const y1=w.add(yaw,0,0,.7),y2=w.add(yaw,1,0,-1.2),y3=w.add(yaw,2,0);y3.scale.set(1,2,1);
    const merge=create(THREE,w.lanes,{scene:w.scene});merge.rebuild();
    assert.equal(StaticMerge.merged(o1)||StaticMerge.merged(o2),false);
    assert.ok(StaticMerge.merged(w1)&&StaticMerge.merged(w2));
    assert.ok(StaticMerge.merged(y1)&&StaticMerge.merged(y2));
    assert.equal(StaticMerge.merged(y3),false);   // масштаб меняет подъём в координатах куска
    // Вставку обернули ещё раз (снег на крыше) — отметка больше не действует.
    const before=world2.onBeforeCompile;world2.onBeforeCompile=function(s){before.call(this,s);};
    assert.equal(StaticMerge.shaderKind(world2),null);
    frame(w.scene,()=>{assert.equal(w1.visible,true);assert.equal(w2.visible,true);});
    merge.rebuild();
    assert.equal(StaticMerge.merged(w1),false);
});

test('зеркальный кусок остаётся лицом наружу, нормали в мире',()=>{
    const w=world();
    w.add(w.asphalt,0,0);const b=w.add(w.asphalt,3,0);b.scale.x=-1;
    const merge=create(THREE,w.lanes,{scene:w.scene});merge.rebuild();
    const g=merge.group.children[0].geometry,p=g.attributes.position,idx=g.index.array;
    // Нормаль треугольника по обходу вершин смотрит вверх у обоих кусков.
    for(let t=0;t<idx.length;t+=3){
        const [A,B,C]=[0,1,2].map(k=>new THREE.Vector3().fromBufferAttribute(p,idx[t+k]));
        const n=B.sub(A).cross(C.sub(A));
        assert.ok(n.y>0,'треугольник '+t/3+' смотрит вниз');
    }
    for(let i=0;i<g.attributes.normal.count;i++)assert.ok(Math.abs(g.attributes.normal.getY(i)-1)<1e-6);
});

test('кусок, который двигается постоянно, после трёх пересборок рисуется сам',()=>{
    const w=world();
    const a=w.add(w.asphalt,0,0),b=w.add(w.asphalt,2,0),c=w.add(w.asphalt,4,0);
    const merge=create(THREE,w.lanes,{scene:w.scene});
    for(let i=0;i<4;i++){merge.rebuild();b.parent.position.y+=.1;w.scene.updateMatrixWorld();}
    merge.rebuild();
    assert.equal(StaticMerge.merged(b),false);
    assert.ok(StaticMerge.merged(a)&&StaticMerge.merged(c));
});

test('части домов: отсечение city-render.js отдаёт склейке её куски и не прячет их',()=>{
    const ctx=vm.createContext({StaticMerge});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/city-render.js'),'utf8'),ctx);
    const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);
    const material=new THREE.MeshLambertMaterial(),house=new THREE.Group();root.add(house);
    const walls=[0,1].map(i=>{const m=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),material);m.position.x=i*2;house.add(m);return m;});
    const hinge=new THREE.Group(),door=new THREE.Mesh(new THREE.BoxGeometry(1,2,.1),material);hinge.add(door);house.add(hinge);
    const select=ctx.cityStaticView(THREE,house,hinge);
    const none={intersectsBox:()=>false},mask={covers:()=>false};
    select(none,mask,null);
    assert.equal(walls[0].visible,false);               // до склейки прячет отсечение
    const merge=create(THREE,root,{scene,accept:o=>ctx.cityViewParts.has(o),managed:o=>ctx.cityViewParts.has(o)});
    merge.rebuild();
    assert.ok(StaticMerge.merged(walls[0])&&StaticMerge.merged(walls[1]));
    assert.equal(StaticMerge.merged(door),false);        // дверь не часть отсечения
    assert.equal(walls[0].visible,true);
    select(none,mask,null);
    assert.equal(walls[0].visible,true);                 // теперь решает склейка (и сам three.js за кадром)
    house.visible=false;                                 // дом закрыл героя
    frame(scene,()=>assert.equal(merge.group.children[0].visible,false));
    merge.dispose();
    select(none,mask,null);
    assert.equal(walls[0].visible,false);                // склейки нет — отсечение снова своё
});

test('город склеивает части домов, дороги и знаки; колея и общие модели не склеиваются',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/city.js'),'utf8');
    assert.match(src,/StaticMerge\.create\(THREE,lanes,\{scene,managed:viewPart\}\)/);
    assert.match(src,/StaticMerge\.create\(THREE,root,\{scene,name:'city-merged'/);
    assert.match(src,/lanesMerge\?\.later\(0\);rootMerge\?\.later\(0\);/);
    assert.match(src,/filter=cityStaticView\(THREE,house\);rootMerge\?\.later\(300\);/);
    assert.match(src,/roadSections\.includes\(g\)\)m\.userData\.noMerge=true/);
    for(const k of ['weathered-wall','asphalt-no-tiling-wet','road-paint-worn'])
        assert.match(src,new RegExp("'"+k+"';mergeShader\\(m,'world'\\)"));
    assert.match(src,/applyTerrain\(dirtMat\);mergeShader\(dirtMat,'world'\);overSnow\(dirtMat\)/);
    const weather=fs.readFileSync(path.join(__dirname,'../walk/weather.js'),'utf8');
    assert.match(weather,/if\(mergeable\)merge\?\.shader\?\.\(m,'yaw'\)/);
    const html=fs.readFileSync(path.join(__dirname,'../walk/index.html'),'utf8');
    assert.ok(html.indexOf('city-render.js')<html.indexOf('static-merge.js'));
    assert.ok(html.indexOf('static-merge.js')<html.indexOf('"city.js?v='));
    for(const f of ['static-merge.js','city.js','city-render.js','city-venues.js','weather.js','winter-fest.js'])
        assert.match(html,new RegExp(f.replace('.','\\.')+'\\?v=[^"]*-hitch3(-[^"]*)?"'),f);   // later marks go after it
});

test('подарки под ёлкой: один материал на цвет и одно кольцо банта на все коробки',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/winter-fest.js'),'utf8');
    assert.match(src,/mats=new Map\(\),mat=\(c,r=\.55\)=>/);
    assert.match(src,/new THREE\.Mesh\(bowRing,ribbon\);bow\.scale\.setScalar\(w\)/);
});

test('склеенные исходники освобождают видеокарту, общая сетка остаётся',()=>{
    const w=world();
    const a=w.add(w.asphalt,0,0),b=w.add(w.asphalt,2,0);
    const shared=new THREE.CylinderGeometry(.04,.04,2,6);
    const posts=[0,1].map(i=>{const m=new THREE.Mesh(shared,w.curb);m.position.x=i;w.lanes.add(m);return m;});
    const lone=new THREE.Mesh(shared,new THREE.MeshLambertMaterial());w.lanes.add(lone);   // тот же столб вне склейки
    const freed=new Set();
    for(const g of [a.geometry,b.geometry,shared])g.addEventListener('dispose',()=>freed.add(g));
    const merge=create(THREE,w.lanes,{scene:w.scene});merge.rebuild();
    assert.ok(StaticMerge.merged(posts[0])&&StaticMerge.merged(posts[1]));
    assert.ok(freed.has(a.geometry)&&freed.has(b.geometry));
    assert.equal(freed.has(shared),false);
    assert.ok(a.geometry.attributes.position.array.length>0);   // данные в JS на месте: касание и возврат работают
});
