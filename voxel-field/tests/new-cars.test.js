'use strict';
// Четыре новые легковые (22.12.2026): Семёрка, Маслкар, Спорткупе, Суперкар.
// Файл модели годится игре, машину можно купить, сохранить, прочитать и показать другим.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {THREE,context}=require('../tools/actor-harness');
const {load,WALK}=require('../tools/harness');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
Object.assign(context,{furnitureKinds:{wallBack:[],tabletop:[],ceiling:[]},furnitureSpecial:{},performance});
for(const f of ['car-physics.js','street-cars.js','net-cars.js'])vm.runInContext(read(f),context,{filename:f});
const get=code=>vm.runInContext(code,context);

// Модель: ключ на площадке, цена, настоящая длина, высота и колёсная база (м).
const cars={
    zhiguli:{key:'offroad-3',price:260,long:4.14,high:1.41,base:2.42},
    muscle:{key:'offroad-4',price:680,long:4.87,high:1.37,base:2.79},
    coupe:{key:'offroad-5',price:840,long:4.34,high:1.26,base:2.46},
    supercar:{key:'offroad-6',price:990,long:4.46,high:1.16,base:2.64}};
const file=m=>path.join(WALK,'city/cars',m+'.glb');
const head=m=>{const b=fs.readFileSync(file(m));return JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));};
const parse=m=>{const b=fs.readFileSync(file(m));
    return new THREE.GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'').then(a=>a.scene);};
const lot=[...read('street-cars.js').matchAll(/\{key:'(offroad-\d+)',model:'(\w+)',(?:retired:true,)?x:(-?[\d.]+),z:(-?[\d.]+),rot:Math\.PI\/2,hw:([\d.]+),hd:([\d.]+)\}/g)]
    .map(([,key,model,...n])=>({key,model,x:+n[0],z:+n[1],hw:+n[2],hd:+n[3]}));

for(const [model,want] of Object.entries(cars)){
    test(model+': вес, треугольники, материалы и сжатые картинки в пределах бюджета',()=>{
        const j=head(model),size=fs.statSync(file(model)).size;
        assert.ok(size<2.5*1024*1024,'размер '+size);
        let tris=0,prims=0;
        for(const n of j.nodes)if(n.mesh!==undefined)for(const p of j.meshes[n.mesh].primitives){
            prims++;tris+=j.accessors[p.indices??p.attributes.POSITION].count/3;}
        assert.ok(tris>20000&&tris<=60000,'треугольников '+tris);
        assert.ok(prims<=40,'вызовов отрисовки '+prims);
        for(const i of j.images||[])assert.equal(i.mimeType,'image/ktx2');
        assert.ok([...(j.images||[]),...j.buffers].every(x=>!x.uri),'внешние файлы');
        const names=j.materials.map(m=>m.name);
        for(const n of ['CarPaint','Glass','Rim','Lamp'])assert.ok(names.includes(n),n);
        assert.equal(j.materials.find(m=>m.name==='CarPaint').pbrMetallicRoughness.baseColorTexture,undefined,'краска должна быть ровной — её перекрашивает гараж');
    });
    test(model+': кузов, дверь, четыре круглых колеса на земле, настоящие размеры',async()=>{
        const mesh=await parse(model);mesh.updateMatrixWorld(true);
        const box=o=>new THREE.Box3().setFromObject(o,true),all=box(mesh),near=(a,b,d,t)=>assert.ok(Math.abs(a-b)<=d,t+' '+a+' ≠ '+b);
        near(all.max.z-all.min.z,want.long,.04,'длина');near(all.max.y,want.high,.03,'высота');near(all.min.y,0,.02,'низ');
        const names=mesh.children.map(o=>o.name);
        for(const n of ['body0','door0'])assert.ok(names.includes(n),n);
        const door=box(mesh.children.find(o=>o.name==='door0'));
        assert.ok(door.min.x>.3&&door.max.z-door.min.z>.7,'дверь водителя — слева');
        const at={};
        for(const w of ['LF','RF','LR','RR']){
            const o=mesh.children.find(o=>o.name.startsWith('wheel'+w));assert.ok(o,w);
            const b=box(o),c=b.getCenter(new THREE.Vector3()),s=b.getSize(new THREE.Vector3());at[w]=c;
            near(b.min.y,0,.02,w+' на земле');near(s.y,s.z,.015,w+' круглое');
            assert.equal(c.x>0,w[0]==='L',w);assert.equal(c.z>0,w[1]==='F',w);
        }
        near(at.LF.z-at.LR.z,want.base,.03,'база');near(at.LF.z+at.LR.z,0,.06,'середина между осями');
        const c={model,mesh,hw:.95,hd:want.long/2},rig=get('carRig')(THREE,c);
        assert.ok(rig.door);assert.equal(rig.wheels.length,4);assert.equal(rig.wheels.filter(w=>w.front).length,2);
        // Поворотники горят в своих фарах: не висят перед бампером и не торчат сбоку.
        for(const {bulb} of rig.lamps){
            assert.ok(bulb.position.z<all.max.z&&bulb.position.z>all.min.z&&Math.abs(bulb.position.x)<all.max.x);
            assert.ok(bulb.position.y>.45&&bulb.position.y<1);
            // Огонь не шире стекла: пятно целиком лежит на стекле этой фары.
            const glass=[];mesh.traverse(o=>{if(o.isMesh&&/^Lamp/.test(o.material.name)){const P=o.geometry.attributes.position,v=new THREE.Vector3();
                for(let i=0;i<P.count;i++){v.fromBufferAttribute(P,i).applyMatrix4(o.matrixWorld);if(v.distanceTo(bulb.position)<.4)glass.push(v.clone());}}});
            const p=bulb.position,side=glass.filter(v=>v.x*p.x>0),lens=new THREE.Box3().setFromPoints(side);assert.ok(side.length,'рядом нет стекла');
            const r=.085*bulb.scale.x,h=.085*bulb.scale.y;
            assert.ok(p.x-r>lens.min.x-.01&&p.x+r<lens.max.x+.01&&p.y-h>lens.min.y-.01&&p.y+h<lens.max.y+.01,'огонь выходит за фару '+p.toArray());
        }
    });
    test(model+': название, цена, физика, сеть, значок и автор на месте',()=>{
        assert.equal(get('streetSpecs')[model][1],want.price);
        assert.ok(get('carSpecs')[model].mass>900);
        const size=get('netCarSize')[model],s=lot.find(s=>s.key===want.key);
        assert.equal(s.model,model);assert.deepEqual([...size],[s.hw,s.hd]);
        const sent=context.packNetCar({model,x:1,y:0,z:2,q:{x:0,y:0,z:0,w:1},steer:.2,v:8});
        assert.equal(context.unpackNetCar(JSON.parse(JSON.stringify(sent))).model,model);
        assert.match(read('index.html'),new RegExp('data-shop="?'+want.key));
        assert.match(fs.readFileSync(path.join(WALK,'../ui/play.css'),'utf8'),new RegExp('icons/cars/'+model+'\\.webp'));
        const part=read('city/cars/CREDITS.txt').split('\n\n').find(p=>p.includes(model+'.glb'));
        assert.match(part,/CC BY 4\.0/);assert.match(part,/https:\/\/(sketchfab\.com|vinish\.dev)\//);assert.match(part,/Changed for this game/);
        assert.match(fs.readFileSync(path.join(WALK,'../ui/uk-dict.js'),'utf8'),new RegExp('"'+get('streetSpecs')[model][0]+'"'));
    });
}

test('Номера моделей в сети у прежних машин не сдвинулись',()=>{
    assert.deepEqual([...get('netCarModels')].slice(0,6),['hatchback','Hybrid','suv','niva','niva','suv']);
});

test('На площадке семь мест, и ни одна машина не стоит в другой',()=>{
    assert.deepEqual(lot.map(s=>s.key),[0,1,2,3,4,5,6].map(n=>'offroad-'+n));
    for(const [i,a] of lot.entries())for(const b of lot.slice(i+1))   // rot = 90°: длина вдоль x, ширина вдоль z
        assert.ok(Math.abs(a.x-b.x)>a.hd+b.hd+.3||Math.abs(a.z-b.z)>a.hw+b.hw+.8,a.key+' и '+b.key);
});

test('Сохранение: новые машины и старые записи читаются обратно, чужие ключи — нет',()=>{
    const values=new Map();
    const start=()=>{
        const {ctx,world}=load();
        ctx.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
        for(const f of ['turned-soil','earth'])vm.runInContext(read(f+'.js'),ctx,{filename:f});
        return ctx.forestEarth(world);
    };
    const a=start();a.family.coins=5000;a.family.cars={};
    const put={};
    for(let i=0;i<=6;i++)put['offroad-'+i]={x:10+i,z:3-i,rot:.5};
    put['offroad-6'].paint=0x2c5fb5;
    Object.assign(a.family.cars,put,{'offroad-7':{x:0,z:0,rot:0},'evil':{x:0,z:0,rot:0}});
    assert.ok(a.pay(990));
    const b=start();
    assert.equal(b.family.coins,4010);
    assert.deepEqual(JSON.parse(JSON.stringify(b.family.cars)),put);
});

test('Прежняя версия игры записала участок без новых машин — они возвращаются из запасной записи',()=>{
    const values=new Map(),EARTH='riverside.walk.earth.v1',SPARE='riverside.walk.cars.v1';
    const start=(old=false)=>{
        const {ctx,world}=load();
        ctx.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
        let code=read('earth.js');
        if(old){   // так было до 22.12.2026: только три места площадки и никакой запасной записи
            code=code.replace('offroad-[0-6]','offroad-[0-2]').replace("...(job?{}:readNewCars()),",'').replace("if(spare&&spare!=='{}')",'if(false)');
            assert.equal(code.match(/offroad-\[0-2\]/g).length,1);
        }
        vm.runInContext(read('turned-soil.js'),ctx);vm.runInContext(code,ctx,{filename:'earth'});
        return ctx.forestEarth(world);
    };
    const plain=x=>JSON.parse(JSON.stringify(x));
    const a=start();a.family.coins=5000;a.family.cars={};
    assert.ok(a.pay(1));assert.ok(!values.has(SPARE),'нет новых машин — нет лишней записи');
    Object.assign(a.family.cars,{'offroad-0':{x:1,z:2,rot:0},'offroad-6':{x:5,z:6,rot:1,hp:80,paint:0x2c5fb5,own:['rim:1']}});
    assert.ok(a.pay(990));
    const want=plain(a.family.cars);
    const old=start(true);old.family.cars['offroad-0'].x=9;assert.ok(old.pay(10));
    assert.deepEqual(Object.keys(JSON.parse(values.get(EARTH)).family.cars),['offroad-0'],'старая версия машину выбросила');
    const b=start();want['offroad-0'].x=9;
    assert.deepEqual(plain(b.family.cars),want);assert.equal(b.family.coins,3999);
    // Переставленная машина: верна запись участка, а не запасная.
    b.family.cars['offroad-6'].x=44;assert.ok(b.save());assert.equal(start().family.cars['offroad-6'].x,44);
    values.set(SPARE,'{битая');assert.equal(start().family.cars['offroad-6'].x,44);
    values.set(SPARE,JSON.stringify({'urban-west-0':{x:0,z:0,rot:0},'offroad-5':{x:'a'}}));
    assert.deepEqual(Object.keys(start().family.cars).sort(),['offroad-0','offroad-6']);
});

test('Машины площадки грузятся по одной: непроданная — рядом с жителем, своя видна издалека',()=>{
    const need=get('lotCarNeed');
    assert.deepEqual({...need(34,false)},{load:true,show:true});
    assert.deepEqual({...need(45,false)},{load:false,show:true});   // уже загруженная не пропадает на глазах
    assert.deepEqual({...need(60,false)},{load:false,show:false});
    assert.ok(need(50,false,16).load,'за рулём модель нужна раньше');
    assert.ok(need(80,true).load&&need(80,true).show);
    assert.ok(!need(95,true).load);
    assert.doesNotMatch(read('street-cars.js'),/offroadLoading/,'одна общая загрузка на все семь');
});

test('Машину за рулём видно за городом, на автодроме',()=>{
    // City.root гаснет в 240 м от центра; дальняя часть автодрома (z < -232) дальше, и своя машина пропадала с экрана.
    const src=read('street-cars.js'),scene=/\(city\.root\.parent\|\|city\.root\)\.add\(/;
    assert.match(src,new RegExp('function wheelOut[^\\n]*'+scene.source));
    assert.match(src,/c\.rig\?\?=carRig\(T,c\);wheelOut\(c\);/);
    assert.match(src,/b\.rig\?\?=carRig\(T,b\);wheelOut\(b\);/);
    assert.doesNotMatch(src,/[^(]city\.root\.add\(m\)/);
});
test('Второй раз машину на колёса не разбирают: у гонщиков и механика список колёс не пустеет',()=>{
    assert.doesNotMatch(read('race-life.js'),/c\.rig=carRig/);
    assert.match(read('car-style.js'),/!c\.rig\?\.wheels\.length/);
});

test('место продаваемой машины занято своей машиной игрока — она встаёт рядом, а не внутрь неё',()=>{
    const spot=get('lotSpot'),s={x:-35,z:-7.4,rot:Math.PI/2,hw:.98,hd:2.43};
    assert.deepEqual({...spot(s,[])},{x:-35,z:-7.4});
    const mine={x:-35,z:-7.4,rot:.4,hw:1.12,hd:2.98},q=spot(s,[mine]);
    assert.ok(Math.abs(q.x+35)>5,'машина отодвинута по ряду');
    assert.ok(spot(s,[{x:-35,z:-11.8,rot:Math.PI/2,hw:1,hd:2.17}]).x===-35,'сосед по площадке не мешает');
    assert.equal(spot(s,[],()=>false),null,'нигде нет места — не ставим');
});
