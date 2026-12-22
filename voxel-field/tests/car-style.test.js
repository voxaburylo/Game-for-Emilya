'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {ctx}=require('../tools/harness').load();
const read=name=>fs.readFileSync(path.join(__dirname,'../walk',name+'.js'),'utf8');
for(const f of ['earth','net-cars'])vm.runInContext(read(f),ctx);
const extra={spoke:6,airfoil:4,nose:2,valance:2,hood:1,pipes:2,tint:2,lens:4,mats:3,covers:3,finish:2,second:4,decal:5};
const legacy={paint:0xab2542,rim:0x335577,tyre:2,engine:3,num:7,wing:true,own:['race:1','kit:rear']};
test('Save, reload and broadcast the entire look without sending purchase history',()=>{
    const old={...legacy,...extra};
    const saved=ctx.carTune(JSON.parse(JSON.stringify(ctx.carTune(old))));
    assert.deepEqual(JSON.parse(JSON.stringify(saved)),old);
    const {own,...visible}=old;
    assert.deepEqual({...ctx.cleanNetTune(saved)},visible);
    assert.deepEqual(JSON.parse(JSON.stringify(ctx.carTune(legacy))),legacy);
    for(const n of [0,-1,'1',1.1,999,null]){
        const invalid=Object.fromEntries(Object.keys(extra).map(k=>[k,n]));
        assert.deepEqual({...ctx.cleanNetTune(invalid)},{});
        assert.deepEqual({...ctx.carTune(invalid)},{});
    }
});

const {THREE:T,context:c,noop}=require('../tools/actor-harness');
Object.assign(c,{furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{},performance});
for(const f of ['car-physics','street-cars','net-cars','garage','car-style','race-garage'])vm.runInContext(read(f),c,{filename:f});
const style=c.CarStyle;
const carDir=path.join(__dirname,'../walk/city/cars');
const dir=path.join(__dirname,'../walk/garage-thumbs');
const index=JSON.parse(fs.readFileSync(path.join(dir,'index.json')));
const models=fs.readdirSync(carDir).filter(f=>f.endsWith('.glb')).map(f=>f.slice(0,-4));
test('Every new option has its own photo for every passenger car, including both glass finishes',()=>{
    const ids=[...Object.entries(style.labels).flatMap(([k,items])=>items.map((_,i)=>k+'-'+(i+1))),
        ...style.packs.map((_,i)=>'pack-'+(i+1))];
    assert.equal(ids.length,44);
    for(const m of models){
        const seen=new Set();
        for(const id of ids){
            assert.ok(index[m].includes(id),m+' '+id);
            const data=fs.readFileSync(path.join(dir,m,id+'.webp'));
            assert.equal(data.toString('ascii',8,12),'WEBP');
            assert.ok(data.length>2000,m+' '+id);
            const key=data.toString('base64');
            assert.ok(!seen.has(key),'duplicate image for '+m+' '+id);
            seen.add(key);
        }
    }
});
test('Quotes leave the original alone and switching packs never bills a purchased part twice',()=>{
    const r={...legacy,own:[...legacy.own]};
    const a=style.normalize(style.packs[0]),b=style.normalize(style.packs[1]);
    const quote=style.plan(r,a);
    assert.equal(quote.cost,285);
    assert.deepEqual(r,legacy);
    quote.apply(r);
    assert.equal(style.plan(r,a).cost,0);
    const second=style.plan(r,b);
    assert.equal(second.cost,30+25+45+40+30+25+15); // The black rim finish is already owned.
    second.apply(r);
    const saved=ctx.carTune(r);
    assert.equal(style.plan(saved,a).cost,0);
    assert.ok(saved.own.includes('kit:rear'));
    for(const key of ['tyre','engine','num','wing'])assert.equal(saved[key],legacy[key]);
    for(const [k,items] of Object.entries(style.labels))items.forEach((_,i)=>style.plan(r,{[k]:i+1}).apply(r));
    assert.ok(r.own.length>40);
    assert.deepEqual([...ctx.carTune(r).own],[...r.own]);
});
test('Dice requests a trial before applying anything and rolls only supported parts',()=>{
    const shop=c.garagePlugins.find(p=>p.tabs.looks);
    const before={...legacy};
    let tried=0;
    shop.pick({},'shuffle',null,{r:before,car:{},charge(_,price){tried++;assert.ok(price>0);return false;},apply:assert.fail});
    assert.equal(tried,1);
    assert.deepEqual(before,legacy);
    for(const n of [0,.125,.25,.375,.5,.625,.75,.875,.99999]){
        const values=style.surprise(()=>n);
        const trim={};style.plan(trim,values).apply(trim);
        const {own,...look}=trim;
        assert.deepEqual({...ctx.cleanNetTune(trim)},look);
        assert.equal(style.plan(ctx.carTune(trim),values).cost,0);
    }
});
for(const model of models)test(model+' mounts on body and hubs, follows suspension, preserves handling and detaches cleanly',async()=>{
    const b=fs.readFileSync(path.join(carDir,model+'.glb'));
    const {scene:mesh}=await new T.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
    const scene=new T.Scene();scene.add(mesh);
    const record={hp:100},earth={family:{cars:{local:record}}};
    const garage=c.createCarGarage(T,{scene,earth,furniture:{items:[]},ground:()=>0});
    const [hw,hd]=vm.runInContext('netCarSize',c)[model];
    const car={mesh,key:'local',model,hw,hd,x:0,z:0,rot:0,v:0};
    garage.dress(car);
    const tune=c.tuneOf(car),wheels=car.rig.wheels,radii=wheels.map(w=>w.radius);
    assert.equal(wheels.length,4);
    const spec=style.fit[model],f=c.carSpec(car).flip?-1:1;
    const base=[];
    mesh.updateMatrixWorld(true);
    mesh.traverse(o=>{if(o.isMesh&&o.material.name&&!o.name.startsWith('factory')&&!wheels.some(w=>w.pivot.getObjectById(o.id)))base.push(o);});
    function surface(x,z){
        const ray=new T.Raycaster(new T.Vector3(x,4,z*f),new T.Vector3(0,-1,0));
        return ray.intersectObjects(base,false)[0].point.y;
    }
    const [z,y,x]=spec.deck,[u,h]=spec.bonnet;
    for(const side of [-1,1])assert.ok(Math.abs(surface(side*x,-z)-y)<.025,'wing mount '+side);
    assert.ok(Math.abs(surface(0,u)-h)<.018,'hood');
    Object.assign(record,extra,{decal:1});
    garage.dress(car);await style.ready();
    assert.deepEqual(c.tuneOf(car),tune);
    assert.deepEqual(wheels.map(w=>w.radius),radii);
    assert.equal(car.look.headlight,0x55fdb3);
    for(const w of wheels){
        assert.equal(w.face.parent,w.pivot);
        assert.ok(Math.sign(w.face.position.x)===Math.sign(w.pivot.position.x));
        assert.ok(Math.abs(w.face.position.x)<w.baseR*.62);
    }
    const cabin=car.look.styleCabin,body=car.look.styleBody;
    assert.equal(body.parent,mesh);assert.equal(cabin.parent,mesh);
    const start=body.position.y;
    record.lift=1;garage.dress(car);
    assert.ok(Math.abs(body.position.y-start-.1)<1e-5);
    assert.equal(body.position.y,cabin.position.y);
    for(const k of Object.keys(record))delete record[k];
    garage.dress(car);
    assert.ok(!body.parent&&!cabin.parent&&wheels.every(w=>!w.face));
    assert.deepEqual(c.tuneOf(car),tune);
});

test('A remote driver can change or remove parts and disconnect without keeping workshop buffers',async()=>{
    const scene=new T.Scene();
    const garage=c.createCarGarage(T,{scene,earth:{family:{}},furniture:{},ground:()=>0});
    const buffer=fs.readFileSync(path.join(carDir,'suv.glb'));
    const {scene:mesh}=await new T.GLTFLoader().parseAsync(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength),'');
    const net=c.createNetCars(T,scene,{load:async()=>mesh,dress:garage.dress});
    const packet=c.packNetCar({model:'suv',x:2,y:0,z:4,steer:.22,lights:true,v:2});
    const car=net.receive('friend',packet,{...extra,decal:1,own:['rack:1']});
    await new Promise(ok=>setImmediate(ok));
    net.update(1/30);await style.ready();
    assert.ok(car.look.styleCabin&&car.look.styleBody&&car.rig.wheels.every(w=>w.face));
    assert.equal(car.netTune.own,undefined);
    assert.equal(car.rig.beam.color.getHex(),0x55fdb3);
    const wing=car.look.styleBody;
    net.receive('friend',packet,{mats:2});
    net.update(1/30);
    assert.equal(wing.parent,null);
    assert.ok(!car.look.styleBody&&car.rig.wheels.every(w=>!w.face));
    let disposed=false;
    car.look.styleCabin.geometry.addEventListener('dispose',()=>{disposed=true;});
    net.drop('friend');
    assert.ok(disposed&&!mesh.parent);
});
