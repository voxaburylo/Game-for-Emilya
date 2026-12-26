'use strict';
// Скольжение на асфальте (26.12.2026). Раньше дождь и снег меняли сцепление только на автодроме,
// а в городе мокрая дорога держала как сухая.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {make,bench,ctx}=require('./road-grip-bench.cjs');
const {load,WALK}=require('../tools/harness');
const road=ctx.tuneOf({}),slick=ctx.tuneOf({tune:{race:1}}),mudTyre=ctx.tuneOf({tune:{tyre:2}});

test('городской асфальт в дождь и снег скользит, грунт и гараж считаются отдельно',()=>{
    const {ctx:g,world,field,plan}=load();
    for(const f of ['turned-soil.js','earth.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),g);
    g.localStorage={getItem:()=>null,setItem(){}};world.frontier=field;
    const earth=g.forestEarth(world,{district:true});
    const now={wet:0,snow:0},grip=ctx.createRoadGrip({weather:()=>now,roofed:x=>x>1e6});
    const at=(x,z)=>{const w={soft:earth.wheelSoftness(x,z)};return [grip(x,z,road,12,w),w];};
    const s=plan.street,city=[];
    for(let i=1;i<9;i++){const x=s.x0+(s.x1-s.x0)*i/9;if(plan.near(x,s.z).some(q=>q.road.kind==='asphalt'&&q.d<q.road.half))city.push([x,s.z]);}
    assert.ok(city.length>3,'точки на улице: '+city.length);
    for(const [x,z] of city){
        assert.equal(g.racePavedAt(x,z),false);
        now.wet=now.snow=0;assert.equal(at(x,z)[0],1);
        now.wet=1;const [k,w]=at(x,z);assert.ok(k<.88&&k>.4&&w.film>.5,'мокро '+k);
        now.wet=0;now.snow=.9;const [n,q]=at(x,z);assert.ok(n<.9&&q.snowy>.2,'снег '+n);
    }
    now.wet=1;now.snow=0;
    assert.equal(grip(2e6,0,road,12,{soft:0}),1,'под крышей сухо');
    assert.equal(grip(5,5,road,12,{soft:.3}),1,'на грунте своё сцепление');
});
test('лужа на скорости опаснее плёнки воды, рисунок протектора помогает, грязь на шинах скользит',()=>{
    const film={film:1,pool:0,snowy:0},pool={film:1,pool:1,snowy:0},dry={film:0,pool:0,snowy:0},G=ctx.roadGrip;
    assert.equal(G(road,dry,15),1);
    assert.ok(G(road,pool,18)<G(road,film,18)-.15);
    assert.equal(G(road,pool,5),G(road,film,5),'на малом ходу лужа не всплывает');
    assert.ok(slick.grip*G(slick,pool,18)<mudTyre.grip*G(mudTyre,pool,18));
    assert.ok(G(road,dry,12,1)<.85&&G(road,dry,12,0,1)<.8&&G(road,film,12,1)<G(road,dry,12,1));
    for(const t of [road,slick,mudTyre])assert.ok(G(t,{film:1,pool:1,snowy:1},30,1,1)>=.26);
});
test('узор луж: есть и лужи, и чистые места, числа в пределах 0…1',()=>{
    let wet=0,snow=0,n=0;
    for(let x=-300;x<300;x+=3.7)for(let z=-200;z<200;z+=3.7){const p=ctx.roadPatch(x,z);n++;wet+=p.puddle>.5;snow+=p.drift>.5;assert.ok(p.puddle>=0&&p.puddle<=1&&p.drift>=0&&p.drift<=1);}
    assert.ok(wet/n>.05&&wet/n<.35,'луж '+wet/n);assert.ok(snow/n>.35&&snow/n<.85,'снега '+snow/n);
});
for(const model of ['hatchback','muscle','niva','supercar','suv'])test(model+': на мокром и снегу тормозит дольше, поворачивает шире, но не крутится волчком',async()=>{
    const [dry,wet,snow]=[await bench(model,{}),await bench(model,{wet:1}),await bench(model,{pack:true})];
    assert.ok(wet.stop>=dry.stop&&snow.stop>dry.stop*1.15,[dry.stop,wet.stop,snow.stop].join());
    assert.ok(wet.radius>dry.radius*1.08&&snow.radius>wet.radius,[dry.radius,wet.radius,snow.radius].join());
    assert.ok(snow.launch>dry.launch*1.1&&snow.launch<12);
    assert.ok(!wet.spun&&!snow.spun&&snow.stop<45);
});
for(const model of ['muscle','zhiguli','coupe'])for(const o of [{pool:true},{pack:true}])test(model+': '+(o.pool?'в луже':'на снегу')+' зад заносит под газом, но отпустил руль — машина выравнивается',async()=>{
    const m=await make(model,o);for(let i=0;i<900&&m.c.v<11;i++)m.step(1);
    let most=0;for(let i=0;i<m.hz*2;i++){m.step(1,1);most=Math.max(most,m.c.drift);}
    for(let i=0;i<m.hz*2.5;i++)m.step(.0,0);
    assert.ok(most<1.1,'угол '+most*57.3);assert.ok(m.c.drift<.12,'после руля '+m.c.drift*57.3);
});
test('частота кадров не меняет тормозной путь на мокром',async()=>{
    const a=await bench('hatchback',{wet:1,hz:60}),b=await bench('hatchback',{wet:1,hz:20});
    assert.ok(Math.abs(a.stop-b.stop)<2.5,a.stop+' / '+b.stop);
});
test('на снегу машина трогается в горку и не сползает со стоянки',async()=>{
    const C=await import(path.join(WALK,'vendor/cannon-es.min.js'));
    const P=ctx.createCarPhysics(C,{ground:(x,z)=>5+z*.15,soft:()=>0,collision:{gather:()=>[]},traction:ctx.createRoadGrip({weather:()=>({wet:0,snow:.9})})});
    const c={model:'hatchback',x:0,z:0,rot:0,hw:.9,hd:2.1,v:0,steer:0,slip:0,tune:{}};
    P.attach(c,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]].map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front})));
    for(let i=0;i<120;i++)P.step(1/30,0,0);
    assert.ok(Math.abs(c.z)<.6,'сползла '+c.z);
    const z=c.z;for(let i=0;i<150;i++)P.step(1/30,1,0);
    assert.ok(c.z-z>8,'проехала '+(c.z-z));
});
test('соперники в гонке тоже сбавляют в дождь, больше всего в повороте',()=>{
    assert.equal(ctx.roadPace(0,0,1),1);
    assert.ok(ctx.roadPace(1,0,1)<ctx.roadPace(1,0,0)&&ctx.roadPace(0,1,.5)<ctx.roadPace(1,0,.5)&&ctx.roadPace(0,1,1)>.7);
});
test('выехал из болотца на асфальт: шины в грязи скользят, через несколько десятков метров очистились',async()=>{
    const C=await import(path.join(WALK,'vendor/cannon-es.min.js'));
    const run=async dirty=>{
        const P=ctx.createCarPhysics(C,{ground:()=>5,collision:{gather:()=>[]},soft:(x,z)=>z<14&&dirty?.6:0,sink:(x,z)=>z<14&&dirty?.12:0,traction:ctx.createRoadGrip({weather:()=>({wet:0,snow:0})})});
        const c={model:'niva',x:0,z:0,rot:0,hw:.9,hd:2.1,v:0,steer:0,slip:0,tune:{}};
        P.attach(c,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]].map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front})));
        const at={};for(let i=0;i<2400&&c.z<140;i++){P.step(1/30,1,0);for(const z of [18,130])if(c.z>z)at[z]??={grip:c.roadGrip,caked:P.pose().wheels[0].caked};}
        return at;
    };
    const mud=await run(true),dry=await run(false);
    assert.ok(mud[18].caked>.15&&mud[18].grip<.98,JSON.stringify(mud));
    assert.ok(mud[130].caked<.05&&mud[130].grip>.99,JSON.stringify(mud));
    assert.equal(dry[18].grip,1);
});
test('страница загружает всё, что нужно физике машины, и раньше неё',()=>{
    const html=fs.readFileSync(path.join(WALK,'index.html'),'utf8'),at=f=>html.indexOf('src="'+f+'?v=');
    for(const f of ['mud-wheels.js','mud-carry.js','road-grip.js'])assert.ok(at(f)>0&&at(f)<at('car-physics.js'),f);
});
