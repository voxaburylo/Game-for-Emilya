'use strict';
// Проверка берегов: у воды спуск пологий (можно спокойно подойти к реке).
// Запуск: node voxel-field/tests/banks.test.js
const {load}=require('../tools/harness');
const {field,plan,riverLevel}=load();
// У дорог и мостов берег задаёт насыпь дороги — их здесь не меряем.
// Грунтовки стали шире на 0,7 м с каждой стороны (4,8 м под машину) — и насыпь у них шире.
const nearRoad=(x,z)=>plan.roads.some(r=>r.samples.some(p=>Math.hypot(p.x-x,p.z-z)<(r.kind==='dirt'?9.7:9)))||
    plan.bridges.some(b=>Math.hypot(b.a[0]-x,b.a[1]-z)<16||Math.hypot(b.b[0]-x,b.b[1]-z)<16);
function height(x,z){
    const h=field.height(x,z);
    if(!Number.isFinite(h))throw new Error(`Некорректная высота в (${x}, ${z})`);
    return h;
}
let worst=0,at=null,points=0;const all=[];
// Идём по сетке, находим кромку воды и меряем уклон суши в первые 3 м от неё.
for(let z=-300;z<=300;z+=3)for(let x=-300;x<=300;x+=3){
    if(height(x,z)>=riverLevel)continue;
    for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        if(height(x+dx,z+dz)<riverLevel)continue;
        // Шагаем от воды на сушу; кромка — первая сухая точка.
        let s=0;while(s<4&&height(x+dx*s,z+dz*s)<riverLevel)s+=.25;
        const ex=x+dx*s,ez=z+dz*s;
        if(nearRoad(ex,ez))continue;
        const rise=height(ex+dx*3,ez+dz*3)-height(ex,ez);
        points++;all.push([rise/3,ex,ez]);
        if(rise/3>worst){worst=rise/3;at=[ex,ez];}
    }
}
all.sort((a,b)=>b[0]-a[0]);if(process.env.V)console.log(all.slice(0,15).map(a=>a.map(v=>v.toFixed(2)).join(' ')).join('\n'));
const ok=points>0&&Number.isFinite(worst)&&worst<.35;
if(!points)console.log('✗ берег у воды: не найдено ни одной проверяемой точки (нулевая выборка)');
else if(!Number.isFinite(worst))console.log(`✗ берег у воды: нечисловой уклон ${worst}, мест ${points}`);
console.log(`${ok?'✓':'✗'} берег у воды пологий: проверено ${points} мест, самый крутой уклон ${(worst*100).toFixed(0)}% у (${at?.map(v=>v.toFixed(0)).join(', ')})`);
process.exit(ok?0:1);
