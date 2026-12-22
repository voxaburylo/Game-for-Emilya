'use strict';
// Гараж для гонок (walk/race-garage.js): слики, дрифт-шины с задним приводом, облегчение, наборы, «уже куплено».
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),{pathToFileURL}=require('node:url');
const {createCarPhysics}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
async function make(tune,soft=.18){
    const P=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>[]},soft:()=>soft});
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    const car={model:'hatchback',x:0,z:0,rot:0,hw:.85,hd:2.05,v:0,steer:0,slip:0,tune};
    P.attach(car,wheels);
    const run=(sec,gas,turn=0,each)=>{for(let t=0;t<sec;t+=1/30){P.step(1/30,gas,turn);each?.(car);}};
    run(.5,0);
    return {car,run};
}
async function corner(tune){
    const m=await make(tune);m.run(4,1);
    let beta=0,share=0,n=0,lat=0,rot=m.car.rot;m.run(6,1,.7,c=>{const d=c.rot-rot;rot=c.rot;lat+=Math.abs(Math.atan2(Math.sin(d),Math.cos(d))*30*c.v);beta=Math.max(beta,c.drift);n++;if(c.drift>.3)share++;});
    return {deg:beta*57.3,share:share/n,v:m.car.v,lat:lat/n};
}
test('дрифт-шины: машина надолго уходит в занос, но не крутится волчком; по прямой едет ровно',async()=>{
    const road=await corner({}),drift=await corner({race:2});
    assert.ok(drift.share>road.share+.08,'боком: дрифт '+drift.share.toFixed(2)+', обычные '+road.share.toFixed(2));
    assert.ok(drift.deg>30&&drift.deg<70,'угол '+drift.deg.toFixed(0)+'°');
    const m=await make({race:2});let st=0;m.run(5,1,0,c=>st=Math.max(st,c.drift));
    assert.ok(st<.05&&m.car.v>10,'по прямой занос '+(st*57.3).toFixed(1)+'°');
});
test('слики держат поворот лучше обычных шин, но в грязи хуже всех',async()=>{
    const road=await corner({}),slick=await corner({race:1});
    // боковое ускорение в повороте: сколько шины держат
    assert.ok(slick.lat>road.lat+.4,'в повороте слики '+slick.lat.toFixed(1)+' обычные '+road.lat.toFixed(1)+' м/с²');
    const mud=async t=>{const m=await make(t,1);m.run(6,1);return m.car.v;};
    const [r,s,g]=[await mud({}),await mud({race:1}),await mud({tyre:2})];
    assert.ok(s<r&&r<g,'грязь: слики '+s.toFixed(2)+' обычные '+r.toFixed(2)+' грязевые '+g.toFixed(2));
});
test('облегчение: разгон до 47 км/ч быстрее',async()=>{
    const time=async t=>{const m=await make(t);let s=0;while(m.car.v<13&&s<20){m.run(1/30,1);s+=1/30;}return s;};
    const [a,b]=[await time({}),await time({light:2})];
    assert.ok(b<a-.3,'обычная '+a.toFixed(2)+' с, облегчённая '+b.toFixed(2)+' с');
});

// ---------- окно гаража: наборы и «уже куплено» ----------
const ctx=vm.createContext({console,carSpec:m=>({awd:m?.model==='niva'})});
ctx.globalThis=ctx;
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/prices.js'),'utf8'),ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/race-garage.js'),'utf8'),ctx);
const R=ctx.raceGarage,plugin=ctx.garagePlugins[0];
const prices={tyre:[0,45,80],lift:{'-1':40,'0':0,'1':70},drive:[0,90,150],wing:50,bull:60,rack:70,snork:55,winch:50};
test('набор «кольцо»: слики, низко, облегчение 2, спойлер; снимает тяжёлый обвес',()=>{
    const r={tyre:2,snork:true,bull:true};
    plugin.dress({model:'hatchback',mesh:null},{},r);   // запомнить купленное
    const p=R.plan(r,{model:'hatchback'},'ring',prices);
    assert.equal(p.cost,80+40+120+50);
    p.apply(r);
    assert.deepEqual({race:r.race,tyre:r.tyre,lift:r.lift,light:r.light,wing:r.wing,snork:r.snork,bull:r.bull},{race:1,tyre:undefined,lift:-1,light:2,wing:true,snork:undefined,bull:undefined});
    assert.ok(R.wearing(r,'ring'));
});
test('вернуться к набору «грязь» — бесплатно из купленных деталей, кроме недостающих',()=>{
    const r={tyre:2,lift:1,snork:true,drive:2};
    plugin.dress({model:'hatchback'},{},r);
    R.plan(r,{model:'hatchback'},'drift',prices).apply(r);
    plugin.dress({model:'hatchback'},{},r);
    assert.equal(r.race,2);assert.equal(r.snork,undefined);
    const back=R.plan(r,{model:'hatchback'},'mud',prices);
    assert.equal(back.cost,0);
    back.apply(r);assert.ok(R.wearing(r,'mud'));assert.equal(r.tyre,2);
    // Облегчение 2 включает и 1.
    assert.ok(R.owns({own:['light:2']},'light:1'));
    assert.ok(!R.owns({own:['light:1']},'light:2'));
});
test('привод в наборе «грязь» — доплата до блокировки; у Нивы полный привод уже есть',()=>{
    assert.equal(R.plan({},{model:'hatchback'},'mud',prices).cost,80+70+55+150);
    assert.equal(R.plan({},{model:'niva'},'mud',prices).cost,80+70+55+60);
});
test('призы за места из prices.js',()=>{
    assert.deepEqual([1,2,3,4,5].map(R.prize),[60,45,35,25,0]);
    assert.ok(R.modelOf('offroad-0')==='niva'&&R.modelOf('offroad-1')==='suv'&&R.modelOf('offroad-2')==='niva'&&R.modelOf('urban-west-3')==='suv'&&R.modelOf('urban-east-0')==='Hybrid');
});
test('сохранение: earth.js carTune оставляет гоночные поля',()=>{
    const src=fs.readFileSync(path.join(__dirname,'../walk/earth.js'),'utf8');
    const fn=src.slice(src.indexOf('function carTune'),src.indexOf('const projectKinds'));
    const c=vm.runInNewContext(fn+';carTune')({race:2,light:2,num:77,own:['race:2','kit:snork','bad thing',5],tyre:2});
    assert.deepEqual({...c,own:[...c.own]},{race:2,light:2,num:77,own:['race:2','kit:snork'],tyre:2});
});

test('поставил мотор, тормоза или привод слабее — вернуть купленное можно бесплатно',()=>{
    const r={engine:3,brake:2,drive:2};
    plugin.dress({farm:false,model:'hatchback'},{},r);
    for(const k of ['engine','brake','drive'])delete r[k];
    for(const what of ['engine:3','engine:1','brake:2','brake:1','drive:2','drive:1'])assert.ok(R.owns(r,what),what);
    const jeep={drive:0};
    plugin.dress({farm:false,model:'niva'},{},jeep);
    assert.ok(R.owns(jeep,'drive:1'),'заводской полный привод');
    assert.ok(!R.owns(jeep,'drive:2'));
    assert.ok(!R.owns({own:['engine:1']},'engine:2'));
    assert.equal(R.plan({own:['drive:2']},{model:'hatchback'},'mud',prices).cost,80+70+55);
});
test('цена мотора на плитке та же, что спишет галочка',()=>{
    const garage=require('node:fs').readFileSync(__dirname+'/../walk/garage.js','utf8');
    assert.match(garage,/n>\(r\.engine\|\|0\)\?prices\.engine\[n\]-prices\.engine\[r\.engine\|\|0\]:0,'engine:'\+n/);
});

test('Кольцевой набор снимает прежний спойлер, чтобы оплаченное крыло было видно, и спойлер остаётся своим',()=>{
    const r={airfoil:3,nose:1};
    R.plan(r,{model:'hatchback'},'ring',prices).apply(r);
    assert.equal(r.wing,true);assert.equal(r.airfoil,undefined);assert.ok(r.own.includes('airfoil:3'));assert.equal(r.nose,1);
});
