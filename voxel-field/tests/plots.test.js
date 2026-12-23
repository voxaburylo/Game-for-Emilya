'use strict';
// Проверка участков в районах (homestead.js, homeEstates): сухо, не на дороге, не в городе,
// не налезают друг на друга и на долину; у живущего в районе на краю усадьбы нет ступеньки.
// Запуск: node voxel-field/tests/plots.test.js
const fs=require('fs'),path=require('path');
const {load,WALK}=require('../tools/harness');
const vm=require('vm');
const {field,plan,riverLevel,ctx}=load();
const E=vm.runInContext('homeEstates',ctx),V={x0:-75,x1:35,z0:19,z1:118};
let fails=0;const check=(ok,text)=>{console.log((ok?'✓ ':'✗ ')+text);if(!ok)fails++;};
const overlap=(a,b,m)=>a.x0-m<=b.x1&&b.x0-m<=a.x1&&a.z0-m<=b.z1&&b.z0-m<=a.z1;
check(E.length===8&&new Set(E.map(e=>e.id)).size===8,'8 усадеб с разными id');
for(const e of E){
    check(Number.isFinite(e.x0)&&Number.isFinite(e.x1)&&Number.isFinite(e.z0)&&Number.isFinite(e.z1),`«${e.name}» (${e.id}): конечные координаты`);
    check(e.x1>e.x0&&e.z1>e.z0,`«${e.name}» (${e.id}): положительные ширина и глубина`);
    check(typeof e.id==='string'&&e.id.length>0,`«${e.name}»: непустой id`);
}
if(fails)process.exit(1);
for(const e of E){
    let wet=0,road=Infinity;
    for(let z=e.z0;z<=e.z1;z+=2)for(let x=e.x0;x<=e.x1;x+=2){
        if(field.mapHeight(x,z)<riverLevel+1)wet++;
        road=Math.min(road,plan.nearest(x,z).d);
    }
    check(!wet&&road>4,`«${e.name}» (${e.id}): сухо, до дороги ${road.toFixed(1)} м`);
    check(!overlap(e,V,15)&&!overlap(e,{x0:7,x1:106,z0:-29,z1:41},0),`«${e.name}»: не в долине и не в городе`);
    for(const o of E)if(o!==e&&overlap(e,o,10))check(false,`«${e.name}» налезает на «${o.name}»`);
}
// Живущий в «Северных холмах»: мир расширен, долина та же, на краю усадьбы земля совпадает с лесом.
const world=JSON.parse(fs.readFileSync(path.join(WALK,'valley.json'),'utf8'));
for(const f of ['shapeMeadow','softenBanks','shapeHomePlots'])vm.runInContext(f,ctx)(world);
vm.runInContext('cityPlan',ctx).levelHomeRoads(world);
const est=E[0];
vm.runInContext('expandHomeWorld',ctx)(world,est);vm.runInContext('shapeEstatePads',ctx)(world);
const mine=vm.runInContext('createFrontier',ctx)(world);
let edge=0,valley=0;
for(let x=est.x0;x<=est.x1;x++)for(const z of [est.z0-.5,est.z1+.5])edge=Math.max(edge,Math.abs(mine.mapHeight(x,z)-field.mapHeight(x,z)));
for(let x=-70;x<30;x+=3)for(let z=22;z<115;z+=3)valley=Math.max(valley,Math.abs(mine.height(x,z)-field.height(x,z)));
check(edge<.1,`край усадьбы сходится с лесом (разница ${(edge*100).toFixed(1)} см)`);
check(valley<1e-4,'долина у реки не изменилась');
for(const id of Object.keys(world.homePads).filter(k=>k.startsWith(est.id))){
    const p=world.homePads[id];let lo=Infinity,hi=-Infinity;
    for(let dz=-6;dz<=6;dz++)for(let dx=-6;dx<=6;dx++){const h=mine.height(p.x+dx,p.z+dz);lo=Math.min(lo,h);hi=Math.max(hi,h);}
    check(hi-lo<1.6,`${id}: площадка под дом ровная (перепад ${(hi-lo).toFixed(2)} м)`);
}
process.exit(fails?1:0);
