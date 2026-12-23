'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js','tyre-tracks.js'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}
test('Трактор: повторный проезд, предел 7 см и загрузка без повторного вычитания',()=>{
    const earth=fresh();
    assert.equal(earth.rut(-7,31,.02),.02);
    assert.ok(earth.rut(-7,31,.02)>.02);
    assert.ok(earth.rutCommit());
    assert.ok(!earth.rutCommit());
    earth.rut(-7,31,.06);
    assert.ok(earth.save());
    const loaded=ctx.forestEarth(world);
    const before=loaded.gradeOffset(-7,31);
    assert.ok(Math.abs(before+.07)<1e-6);
    assert.equal(loaded.rutDepth.size,1);
    loaded.rut(-7,31,.03);
    assert.equal(loaded.gradeOffset(-7,31),before);
    assert.equal(loaded.rutCommit(),false);
});
test('Грядка, настил, дорожка и граница мира защищены от колеи',()=>{
    const earth=fresh();
    earth.landscape.set('-7,31',{x:-7,z:31,type:'path'});
    earth.beds.set('-7,34',{x:-7,z:34});
    for(const [x,z] of [[-7,31],[-7,34],[9000,100]])assert.equal(earth.rut(x,z,.02),0);
    ctx.fishingPiers={deckAt:()=>6};
    assert.equal(earth.wheelSoftness(-7,36),0);
    assert.equal(earth.rut(-7,36,.04),0);
    delete ctx.fishingPiers;
    assert.equal(earth.rutDepth.size,0);
});
test('Одинаковый след на 15, 30 и 60 Гц без линий через телепорт и препятствия',()=>{
    function run(hz){
        const points=[],segments=[];
        const t=ctx.wheelTrail({wheelSoftness:(x,z)=>z>=2&&z<3?0:.6,
            rut:(x,z,d)=>{points.push([z.toFixed(4),d]);return d;}},(a,b)=>segments.push([a.z,b.z]));
        for(let i=0;i<=hz;i++)t.wheel(1,0,i*6/hz,0,.31,1,1);
        t.wheel(1,0,100,0,.31,1,1);
        assert.ok(segments.length>25);
        assert.ok(segments.every(([a,b])=>b-a<.141&&(b<=2||a>=3)));
        return points;
    }
    assert.deepEqual(run(15),run(60));
    assert.deepEqual(run(30),run(60));
});
test('Повторные отпечатки занимают один слот, новая постройка скрывает отпечатки',()=>{
    const scene=new THREE.Scene(),earth=fresh();
    const track=ctx.createTyreTracks(THREE,scene,()=>7,earth);
    const p={x:-7,z:31,s:0,yaw:0,width:.31,soft:.6,depth:.03};
    for(let i=0;i<1200;i++)track.append(p,{...p,z:31.14,s:.14});
    const mesh=scene.children[0];
    assert.equal(scene.children.length,1);
    assert.equal(earth.tyreHistory.stamps.size,1);
    assert.ok(mesh.geometry.drawRange.count>0&&mesh.geometry.drawRange.count<mesh.geometry.index.count);
    const a=mesh.geometry.attributes.position;
    assert.ok(a.getY(1)>a.getY(3));
    earth.rut(-7,31,.03);earth.rutCommit();
    earth.landscape.set('-7,31',{x:-7,z:31,type:'foundation'});
    track.refresh();assert.ok(a.array.every(v=>v===0));
});
test('Выравнивание снимает колею, отмена возвращает её глубину',()=>{
    const earth=fresh();
    earth.rut(-7,31,.02);earth.rutCommit();
    const y=ctx.surveyHeight(world,-7,31);
    assert.equal(earth.levelStroke([{x:-7,z:31}],.5,y+.06),'level');
    assert.equal(earth.rutAt(-7,31),0);
    assert.equal(earth.replayBuild().tool,'level-land');
    assert.equal(earth.rutAt(-7,31),.02);
    assert.equal(earth.replayBuild(true).tool,'level-land');
    assert.equal(earth.rutAt(-7,31),0);
});
test('Влажный грунт уплотняется глубже, буксующие колёса выбрасывают грязь',()=>{
    const drive=(soft,slip)=>{
        const earth=fresh(),spray=[];
        const lane=ctx.wheelTrail({rut:earth.rut,wheelSoftness:()=>soft},()=>{},(...args)=>spray.push(args));
        for(let i=0;i<=30;i++)lane.wheel(1,-7,30+i*.06,0,.26,1,1,-1,2,slip);
        const first=earth.rutAt(-7,31);
        for(let j=0;j<50;j++)earth.rut(-7,31,.06,soft);
        earth.save();
        const final=ctx.forestEarth(world).rutAt(-7,31);
        return {first,final,spray};
    };
    const dry=drive(.18,0),wet=drive(1,0),spin=drive(1,.45);
    assert.ok(spin.first>wet.first&&wet.first>dry.first);
    assert.ok(wet.final>wet.first&&wet.final>.21&&wet.final<=.22);
    assert.equal(dry.final,.07);
    assert.ok(!dry.spray.length&&spin.spray.length&&spin.spray[0][4]>2);
});
test('Дальние следы возвращаются после выгрузки из буфера и загрузки сохранения',()=>{
    const earth=fresh(),scene=new THREE.Scene();
    const track=ctx.createTyreTracks(THREE,scene,()=>7,earth);
    const p={x:-7,z:31,s:1.54,yaw:0,width:.26,soft:.75,depth:.03};
    earth.rut(-7,31,.04);
    track.append(p,{...p,z:31.14,s:1.68});
    for(let i=0;i<3200;i++){
        const q={...p,x:50+Math.floor(i/100),z:10+(i%100)*.14};
        track.append(q,{...q,z:q.z+.14,s:1.68});
    }
    assert.equal(scene.children.length,1);
    const mesh=scene.children[0];
    assert.equal(mesh.geometry.drawRange.count,mesh.geometry.index.count);
    assert.ok(earth.save());
    const loaded=ctx.forestEarth(world),next=new THREE.Scene();
    const restored=ctx.createTyreTracks(THREE,next,()=>7,loaded);
    restored.refresh({x:900,z:900});
    assert.ok(!next.children[0].visible);
    restored.refresh(p);
    assert.ok(next.children[0].visible);
    const {position,uv}=next.children[0].geometry.attributes;
    assert.ok(Math.abs(position.getZ(4)-31)<.001);
    assert.ok(Math.abs(uv.getY(13)-uv.getY(4)-.14/1.55)<.001);
    restored.refresh({x:-90,z:10});
    assert.ok(!next.children[0].visible);
    restored.refresh(p);
    assert.ok(next.children[0].visible);
});
test('За долиной меняется общая вершина двух участков и физическая высота после загрузки',()=>{
    const {field}=load();
    world.frontier=field;
    try{
        const earth=fresh(),x=127.5,z=110.5,y=field.height(x,z);
        assert.ok(earth.rut(x,z,.06,.7)>0);
        assert.equal(field.height(x,z),y);
        assert.ok(earth.rutCommit());
        const low=field.height(x,z);
        assert.ok(low<y);
        assert.equal(field.chunk(3,3).heights[15*33+32],Math.fround(low));
        assert.equal(field.chunk(4,3).heights[15*33],Math.fround(low));
        assert.ok(earth.save());
        field.ruts.restore([]);
        assert.equal(field.height(x,z),y);
        ctx.forestEarth(world);
        assert.ok(Math.abs(low-field.height(x,z))<.00051);
    }finally{delete world.frontier;}
});
test('При нехватке места сохраняются рельеф и баланс без детального рисунка',()=>{
    const earth=fresh(),p={x:-7,z:31,s:0,yaw:0,width:.26,soft:.75,depth:.03};
    earth.rut(-7,31,.035);
    earth.tyreHistory.put(p,{...p,z:31.14,s:.14});
    const put=ctx.localStorage.setItem;
    ctx.localStorage.setItem=(k,v)=>{if(JSON.parse(v).tyres)throw Error('quota');put(k,v);};
    earth.family.coins=83;
    assert.ok(earth.save());
    const loaded=ctx.forestEarth(world);
    assert.equal(loaded.rutAt(-7,31),.035);
    assert.equal(loaded.family.coins,83);
    assert.equal(loaded.tyreHistory.stamps.size,0);
});
test('После выравнивания рисунок скрыт, при отмене он возвращается без поездки',()=>{
    const earth=fresh(),scene=new THREE.Scene(),p={x:-7,z:31,s:0,yaw:0,width:.26,soft:.7,depth:.03};
    const track=ctx.createTyreTracks(THREE,scene,(x,z)=>ctx.surveyHeight(world,x,z),earth);
    earth.rut(-7,31,.03);
    track.append(p,{...p,z:31.14,s:.14});
    track.refresh(p);
    assert.ok(scene.children[0].visible);
    assert.equal(earth.levelStroke([p],.5,ctx.surveyHeight(world,p.x,p.z)+.07),'level');
    track.refresh(p);
    assert.ok(!scene.children[0].visible);
    earth.replayBuild();
    track.refresh(p);
    track.refresh(p);
    assert.ok(scene.children[0].visible);
});
test('История ограничена, повреждённые строки не мешают восстановить след',()=>{
    const history=ctx.createTrackHistory();
    const p={x:0,z:31,s:.04,yaw:0,width:.26,soft:.75,depth:.03};
    for(let i=0;i<17000;i++)history.put({...p,x:i*.14},{...p,x:i*.14,z:31.14,s:-.1});
    assert.equal(history.stamps.size,16384);
    const recent=history.pack().at(-1);
    const loaded=ctx.createTrackHistory();
    loaded.restore([null,[1],recent,[...recent.slice(0,11),-1]]);
    assert.equal(loaded.stamps.size,1);
    const {a,b}=loaded.stamps.values().next().value;
    assert.ok(b.s<a.s);
});
test('Пробуксовка на месте рыхлит только пятно контакта и не зависит от частоты кадров',()=>{
    function run(hz,soft){
        const e=fresh(),drops=[],trace=[];
        const t=ctx.wheelTrail({rut:e.rut,wheelSoftness:()=>soft},(a,b)=>trace.push([a,b]),(...args)=>drops.push(args));
        t.wheel(0,-7,31,0,.26,1,1,-1,0);
        for(let i=0;i<hz;i++)t.churn(0,-7,31,0,.26,1,-1,1.8,1/hz,0);
        const d=e.rutAt(-7,31);
        t.lift(0);
        t.churn(0,-7,31,0,.26,1,-1,1.8,1,0);
        assert.equal(e.rutAt(-7,31),d);
        assert.equal(e.rutAt(-7,32),0);
        assert.ok(trace.every(([a,b])=>Math.abs(b.z-a.z)<.15));
        return [d,drops.length,trace.length];
    }
    const wet=run(15,1);
    assert.ok(wet[0]>.1&&wet[1]===10&&wet[2]>0);
    assert.deepEqual(run(60,1),wet);
    assert.deepEqual(run(30,.18),[0,0,0]);
});
test('Комья земли летят по дуге, оседают и используют один ограниченный буфер',()=>{
    const scene=new THREE.Scene(),spray=ctx.tyreSpray(THREE,scene,()=>4);
    for(let i=0;i<240;i++)spray.emit(0,4.06,0,0,1,4,.9);
    spray.update(.1);
    const clods=scene.children[0],m=new THREE.Matrix4();
    assert.equal(scene.children.length,1);
    assert.ok(clods.isInstancedMesh&&clods.count===240);
    clods.getMatrixAt(0,m);
    assert.ok(m.elements[13]>4.06&&m.elements[14]<0);
    for(let i=0;i<10;i++)spray.update(.1);
    clods.getMatrixAt(0,m);
    assert.ok(m.elements[13]>=4&&m.elements[13]<4.03);
    for(let i=0;i<30;i++)spray.update(.1);
    assert.equal(clods.visible,false);
});
test('След сухой шины меняет цвет с травы на грунт после выемки и загрузки',()=>{
    const earth=fresh(),scene=new THREE.Scene();
    const track=ctx.createTyreTracks(THREE,scene,()=>7,earth);
    const p={x:-7,z:31,s:0,yaw:0,width:.28,soft:.18,depth:.002};
    track.append(p,{...p,z:31.14,s:.14});
    const color=scene.children[0].geometry.attributes.color;
    assert.ok(color.getY(4)>color.getX(4));
    const k=Math.round((31-world.z+.5)*2)*earth.cols+Math.round((-7-world.x+.5)*2);
    earth.disturb[k]=3;
    earth.grades[k]=-3;
    earth.graded.add(k);
    earth.rut(-7,31,.002);earth.rutCommit();
    track.refresh();
    assert.ok(color.getY(4)<color.getX(4));
    earth.save();
    const restored=ctx.forestEarth(world),next=new THREE.Scene();
    ctx.createTyreTracks(THREE,next,()=>4,restored).refresh(p);
    const attr=next.children[0].geometry.attributes.color;
    assert.ok(attr.getX(4)>attr.getY(4)&&attr.getY(4)>attr.getZ(4));
});

function drawnStamps(scene){
    const keys=new Set();
    for(const mesh of scene.children){
        if(!mesh.visible)continue;
        const g=mesh.geometry,p=g.attributes.position,n=g.index.getX(1);
        assert.ok(g.index.array instanceof Uint16Array);
        for(let i=0;i<g.drawRange.count/(6*(n-1));i++){
            const k=2*n*i+(n>>1);
            if(!p.getY(k))continue;
            const id=[p.getX(k),p.getZ(k)].map(v=>v.toFixed(2)).join(',');
            assert.ok(!keys.has(id),'duplicate '+id);
            keys.add(id);
        }
    }
    return keys;
}

test('На телефоне проход через густую колею не убирает следы у стоящей машины',()=>{
    const scene=new THREE.Scene(),tyreHistory=ctx.createTrackHistory();
    const earth={tyreHistory,rutAt:()=>.04,landscapeAt:()=>false,bedAt:()=>false,revision:0};
    const p={x:0,z:0,s:0,yaw:0,width:.27,soft:.6,depth:.04};
    for(let j=0;j<28;j++)for(let i=0;i<120;i++){
        const a={...p,x:(j-14)*.35,z:(i-60)*.14};
        tyreHistory.put(a,{...a,z:a.z+.14,s:.14});
    }
    ctx.screen={width:390,height:844};
    let tr;
    try{tr=ctx.createTyreTracks(THREE,scene,()=>7,earth);}finally{delete ctx.screen;}
    function walk(z){
        for(let i=0;i<20;i++)tr.refresh({x:0,z});
        return drawnStamps(scene);
    }
    const first=walk(2.65),next=walk(-2.65);
    assert.equal([...first].filter(id=>!next.has(id)).length,0);
    assert.equal(next.size,tyreHistory.stamps.size);
    assert.deepEqual(walk(2.65),next);
    assert.equal(walk(90).size,0);
    assert.deepEqual(walk(0),first);
    earth.landscapeAt=x=>x<0;earth.revision++;
    assert.equal(walk(0).size,first.size/2);
    earth.landscapeAt=()=>false;earth.revision++;
    assert.deepEqual(walk(0),first);
});

test('Новые проезды сохраняют старый рисунок, повторный след и очередь загрузки не дают дублей',()=>{
    const scene=new THREE.Scene(),tyreHistory=ctx.createTrackHistory();
    const earth={tyreHistory,rutAt:()=>.04,landscapeAt:()=>false,bedAt:()=>false};
    const tr=ctx.createTyreTracks(THREE,scene,()=>7,earth),at={x:0,z:0};
    const capacity=scene.children[0].geometry.index.count/48;
    function point(i){
        const a={x:(i%120)*.14,z:Math.floor(i/120)*.14,s:0,yaw:0,width:.25,soft:.55,depth:.03};
        return [a,{...a,z:a.z+.14,s:.14}];
    }
    for(let i=0;i<capacity+500;i++)tyreHistory.put(...point(i));
    tr.refresh(at);
    const before=drawnStamps(scene);
    for(let i=0;i<capacity+510;i++)tr.append(...point(i));
    const during=drawnStamps(scene);
    assert.ok([...before].every(id=>during.has(id)));
    for(let i=0;i<4;i++)tr.refresh(at);
    assert.equal(drawnStamps(scene).size,capacity+510);
    assert.equal(scene.children.length,2);
    assert.equal(scene.children[0].material,scene.children[1].material);
    tr.refresh({x:90,z:90});tr.refresh(at);tr.refresh({x:90,z:90});
    for(let i=0;i<4;i++)tr.refresh({x:90,z:90});
    assert.equal(drawnStamps(scene).size,0);
});

test('Сырое колесо выдавливает грунт назад при разгоне и вперёд при реверсе. Валик сохраняется',()=>{
    function run(sign,hz,soft=1,block=false){
        const e=fresh(),x=-7,z=31;
        if(block)e.beds.set('-7,30',{x,z:30});
        const t=ctx.wheelTrail({rut:e.rut,wheelSoftness:()=>soft},()=>{});
        t.wheel(0,x,z,0,.26,1,sign,1,0);
        for(let i=0;i<hz;i++)t.churn(0,x,z,0,.26,1,1,sign*1.8,1/hz,0);
        e.rutCommit();
        const h=e.gradeOffset(x,z-sign*.5),depth=e.rutAt(x,z);
        assert.equal(e.gradeOffset(x,z+sign*.5),0);
        assert.ok(h<=depth*.5);
        assert.ok(e.save());
        assert.ok(Math.abs(ctx.forestEarth(world).gradeOffset(x,z-sign*.5)-h)<.001);
        return h;
    }
    const h=run(1,30);
    assert.ok(h>.01);
    assert.equal(h,run(1,60));
    assert.ok(run(-1,15)>.01);
    assert.equal(run(1,30,.35),0);
    assert.equal(run(1,30,1,true),0);
});

test('Дождь размачивает луг и грунтовку, но не до трясины; под снегом земля твёрдая',()=>{
    const earth=fresh(),wx={wxWet:{value:0},wxSnow:{value:0}};
    const had=ctx.WorldWeather;
    ctx.WorldWeather={uniforms:wx};
    try{
        const deep=()=>{const e=fresh();for(let i=0;i<60;i++)e.rut(-18,32,.02,e.wheelSoftness(-18,32));return e.rutAt(-18,32);};
        const dry=earth.wheelSoftness(-18,32),shallow=deep();
        wx.wxWet.value=1;
        const soaked=earth.wheelSoftness(-18,32);
        assert.ok(soaked>dry+.2&&soaked<=.5,`${dry} → ${soaked}`);
        assert.ok(deep()>shallow+.03&&deep()<=.22);
        wx.wxSnow.value=.9;
        assert.equal(earth.wheelSoftness(-18,32),dry);
    }finally{ctx.WorldWeather=had;}
});
test('Машина пачкается в сырой земле, отмывается в воде, материалы других машин не трогает',()=>{
    const shared=new THREE.MeshStandardMaterial(),tuned=new THREE.MeshStandardMaterial();
    tuned.userData.tune={};
    const mesh=new THREE.Group(),pivot=new THREE.Group(),box=new THREE.BoxGeometry(1,1,1);
    const body=new THREE.Mesh(box,shared),door=new THREE.Mesh(box,tuned),tyre=new THREE.Mesh(box,shared);
    pivot.add(tyre);mesh.add(body,door,pivot);
    const car={mesh,rig:{wheels:[{pivot}]}},coat=ctx.carMudCoat(THREE,car);
    assert.ok(body.material!==shared&&tyre.material!==shared&&body.material!==tyre.material);
    assert.equal(door.material,tuned);
    for(let i=0;i<100;i++)coat.drive(.2,0,.2,false);
    assert.equal(car.muddy,0);
    for(let i=0;i<400;i++)coat.drive(.9,2,.2,false);
    const dirty=car.muddy;
    assert.ok(dirty>.6&&dirty<=1);
    for(let i=0;i<100;i++)coat.drive(.2,0,.2,true);
    assert.ok(car.muddy<dirty*.1);
});
