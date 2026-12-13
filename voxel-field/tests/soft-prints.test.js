'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {context,THREE}=require('../tools/actor-harness');
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/soft-prints.js'),'utf8'),context);
const flat=()=>0;
function make(){
    const earth={revision:0,terrainRevision:0,stairAt:flat,bedAt:flat,rutAt:flat,landscapeAt:flat,
        moistureAt:flat,puddleAt:flat,scraped:new Set()};
    const env={earth,ground:flat,field:{trailDistance:flat,home:()=>true},water:-1,sandMargin:()=>-1,homeLawn:flat};
    const scene=new THREE.Scene(),layer=context.createSoftPrints(THREE,scene,env);
    const human={body:new THREE.Group(),joints:{}};
    const {geometry}=layer.mesh;
    return {earth,scene,human,geometry,layer,count:()=>geometry.drawRange.count/6};
}
test('Следы обуви совпадают с шагом реальных моделей при 15, 30 и 60 Гц',async()=>{
    for(const id of ['resident','mark','lina','ilya']){
        const actor=await context.loadForestActor('resident',1.76,id);
        for(const hz of [15,30,60]){
            const {layer,count}=make(),dt=1/hz;
            for(let i=0;i<hz*3;i++){
                actor.body.position.z-=1.5*dt;
                actor.locomote(dt,flat);
                layer.update(dt,actor,[],null,false,false);
            }
            assert.ok(count()>=6&&count()<=9,id+' '+hz+' Hz: '+count());
            const n=count();
            for(let i=0;i<hz;i++){
                actor.body.rotation.y+=dt;
                actor.locomote(dt,flat);
                layer.update(dt,actor,[],null,false,false);
            }
            assert.equal(count(),n,'поворот на месте');
            actor.body.rotation.y=0;
        }
    }
});
test('Скелеты зверей оставляют отпечатки лап и копыт при движении вблизи',async()=>{
    // Stub only GLTFLoader's browser WebP support probe.
    context.Image=class {set src(v){this.height=1;queueMicrotask(()=>this.onload());}};
    try{
        for(const [id,height] of Object.entries({fox:.57,husky:.85,bear:1.25,wolf:.9,stag:1.7,deer:1.43,horse:1.8})){
            const actor=await context.loadForestActor(id,height,id==='horse'?'horse-real':id==='stag'?'elk':id);
            const a={actor,x:0,z:0,type:id,mood:'walk'};
            const {layer,count,human}=make();
            for(let i=0;i<72;i++){
                a.z=actor.body.position.z-=.055;
                actor.play('walk',24,1/24);
                layer.update(1/24,human,[a],null,true,true);
            }
            assert.ok(count()>5&&count()<23,id+' '+count());
            const n=count();
            a.x=actor.body.position.x=20;
            layer.update(1/24,human,[a],null,true,true);
            a.x=actor.body.position.x=0;
            layer.update(1/24,human,[a],null,true,true);
            assert.equal(count(),n);
        }
    }finally{delete context.Image;}
});
test('Жёсткий пол, ступени, грядки, лужа и прыжок не получают отпечатков',()=>{
    const {earth,human,layer,count}=make();
    const foot=human.joints.footl=new THREE.Object3D();foot.position.y=.08;human.body.add(foot);
    function step(airborne=false){
        layer.update(.1,human,[],null,airborne,false);
        human.body.position.z-=.21;
        layer.update(.1,human,[],null,airborne,false);
    }
    for(const key of ['landscapeAt','bedAt','stairAt','puddleAt']){
        earth[key]=()=>true;step();earth[key]=flat;
    }
    step(true);
    assert.equal(count(),0);
    step();assert.equal(count(),1);
    earth.landscapeAt=()=>({type:'foundation'});earth.revision++;
    layer.update(.1,human,[],null,false,false);
    assert.equal(count(),0);
});
test('Узкие колёса не рисуют линию при переносе и не раздувают буфер',()=>{
    for(const kind of ['bike','scooter']){
        const {layer,count,human,geometry,scene}=make();
        const p=human.body.position,attr=geometry.attributes.position;
        const tick=()=>layer.update(.1,human,[],kind,false,true);
        tick();p.z-=.45;tick();
        const n=count();assert.ok(n>=3);
        assert.ok(Math.abs(attr.getX(1)-attr.getX(0))<.08);
        p.x=500;tick();assert.equal(count(),n);
        for(let i=0;i<250;i++){p.z-=.42;tick();}
        assert.equal(scene.children.length,1);
        assert.equal(attr,geometry.attributes.position);
        assert.equal(count(),192);
        for(let i=0;i<110;i++)tick();
        assert.equal(count(),0);assert.equal(layer.mesh.visible,false);
    }
});
test('Сухая тропа остаётся чистой, мокрая темнеет под шиной и плавно исчезает',()=>{
    const {earth,layer,human,count,geometry}=make();
    earth.landscapeAt=()=>({type:'path',material:'dirtPath'});
    const tick=()=>layer.update(.1,human,[],'bike',false,true);
    tick();human.body.position.z-=.3;tick();assert.equal(count(),0);
    earth.moistureAt=()=>.7;
    human.body.position.z-=.3;tick();assert.ok(count()>0);
    const before=geometry.attributes.color.getW(0);
    for(let i=0;i<80;i++)tick();
    const faded=geometry.attributes.color.getW(0);
    assert.ok(faded>0&&faded<before);
    for(let i=0;i<30;i++)tick();
    assert.equal(count(),0);
});
