'use strict';
// Проверка дорог: ни одна дорога не обрывается, каждая ведёт в район, через воду идут
// мосты, нет крутых обрывов и дороги не идут сквозь дома.
// Запуск: node voxel-field/tests/roads.test.js
const {load}=require('../tools/harness');
const {field,plan,riverLevel,D}=load();
let failed=0,passed=0;
function check(name,ok,detail=''){
    if(ok){passed++;console.log('  ✓ '+name);}
    else{failed++;console.log('  ✗ '+name+(detail?'\n      '+detail:''));}
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const asphalt=plan.roads.find(r=>r.kind==='asphalt'),dirt=plan.dirt;
// Distance from a point to the samples of all roads except one.
function toNetwork(p,except){
    let best=Infinity;
    for(const r of plan.roads){if(r===except)continue;for(const s of r.samples)best=Math.min(best,dist(p,s));}
    return best;
}
const surface=(x,z)=>field.height(x,z);

console.log('Дороги ведут во все районы');
for(const d of D.filter(d=>!d.home&&!d.city)){
    const r=dirt.find(r=>r.to===d.name);
    check(`к району «${d.name}» есть дорога`,!!r);
    if(!r)continue;
    const end=r.samples[r.samples.length-1];
    check(`дорога в «${d.name}» доходит до центра района`,dist(end,d)<3,`конец дороги в ${dist(end,d).toFixed(1)} м от центра`);
    const e=plan.ends.find(e=>e.name===d.name);
    check(`в конце дороги в «${d.name}» есть площадка`,!!e&&dist(e,end)<.5);
}

console.log('Ни одна дорога не обрывается');
for(const r of dirt){
    const start=r.samples[0];
    check(`дорога в «${r.to}» начинается от другой дороги`,toNetwork(start,r)<1,`до ближайшей дороги ${toNetwork(start,r).toFixed(2)} м`);
}
const A=asphalt.samples,first=A[0],last=A[A.length-1];
for(const [name,p] of [['у дома',first],['в конце главной улицы',last]]){
    const joined=dirt.some(r=>dist(r.samples[0],p)<1)||plan.ends.some(e=>dist(e,p)<e.r);
    check(`асфальт ${name} переходит в грунтовую дорогу`,joined);
}
for(const r of plan.roads){
    let gap=0,at=null;
    for(let i=1;i<r.samples.length;i++){const g=dist(r.samples[i],r.samples[i-1]);if(g>gap){gap=g;at=r.samples[i];}}
    check(`дорога «${r.to}» без разрывов`,gap<2.5,`разрыв ${gap.toFixed(1)} м у (${at?.x.toFixed(0)}, ${at?.z.toFixed(0)})`);
}

console.log('Дорога не петляет сама в себя');
for(const r of dirt){
    const s=r.samples;let bad=null;
    for(let i=0;i<s.length&&!bad;i++)for(let j=i+10;j<s.length;j++)if(dist(s[i],s[j])<r.half*2+1.2){bad=s[i];break;}
    check(`дорога «${r.to}» без петель-шпилек`,!bad,bad?`у (${bad.x.toFixed(0)}, ${bad.z.toFixed(0)})`:'');
}

console.log('Через воду — мосты, дорога не в воде');
for(const r of plan.roads){
    const wet=r.samples.filter(s=>surface(s.x,s.z)<riverLevel+.25);
    check(`дорога «${r.to}» не уходит под воду`,!wet.length,wet.length?`в воде ${wet.length} точек, первая (${wet[0].x.toFixed(0)}, ${wet[0].z.toFixed(0)})`:'');
}
for(const b of plan.bridges){
    const ya=surface(b.a[0]-b.dir.x*1.5,b.a[1]-b.dir.z*1.5),yb=surface(b.b[0]+b.dir.x*1.5,b.b[1]+b.dir.z*1.5);
    const step=Math.max(Math.abs(ya-b.y),Math.abs(yb-b.y));
    check(`мост у (${b.a[0].toFixed(0)}, ${b.a[1].toFixed(0)}) ровно стыкуется с дорогой`,step<.6,`ступенька ${step.toFixed(2)} м`);
}

console.log('Нет резких обрывов и подъёмов');
for(const r of plan.roads){
    let worst=0,at=null,side=0,sideAt=null;
    for(let i=1;i<r.samples.length;i++){
        const a=r.samples[i-1],b=r.samples[i],l=dist(a,b)||1;
        const g=Math.abs(surface(b.x,b.z)-surface(a.x,a.z))/l;if(g>worst){worst=g;at=b;}
        // Across the road: both edges at the same height as the middle.
        const nx=-(b.z-a.z)/l,nz=(b.x-a.x)/l,h=r.half*.8;
        const nearBridge=plan.bridges.some(q=>Math.hypot(q.a[0]-b.x,q.a[1]-b.z)<2||Math.hypot(q.b[0]-b.x,q.b[1]-b.z)<2);
        if(!b.bridge&&!nearBridge){
            const c=surface(b.x,b.z),e=Math.max(Math.abs(surface(b.x+nx*h,b.z+nz*h)-c),Math.abs(surface(b.x-nx*h,b.z-nz*h)-c));
            if(e>side){side=e;sideAt=b;}
        }
    }
    check(`дорога «${r.to}»: уклон вдоль не круче 30%`,worst<.3,`самый крутой ${(worst*100).toFixed(0)}% у (${at.x.toFixed(0)}, ${at.z.toFixed(0)})`);
    check(`дорога «${r.to}»: поперёк ровная`,side<.35,`перекос ${side.toFixed(2)} м у (${sideAt?.x.toFixed(0)}, ${sideAt?.z.toFixed(0)})`);
}

console.log('Дороги не идут сквозь дома, участок и деревья');
for(const r of plan.roads){
    const inHouse=r.samples.find(s=>plan.buildings.some(b=>s.x>b.x0-1&&s.x<b.x1+1&&s.z>b.z0-1&&s.z<b.z1+1));
    check(`дорога «${r.to}» не проходит сквозь здания`,!inHouse);
    if(r.kind==='dirt'){
        const home=r.samples.find(s=>field.home(s.x,s.z));
        check(`дорога «${r.to}» не идёт по участку игрока`,!home,home?`(${home.x.toFixed(0)}, ${home.z.toFixed(0)})`:'');
    }
    let tree=null;
    for(const s of r.samples){
        for(let gz=Math.floor(s.z/8)-1;gz<=Math.floor(s.z/8)+1&&!tree;gz++)for(let gx=Math.floor(s.x/8)-1;gx<=Math.floor(s.x/8)+1&&!tree;gx++){
            const p=field.prop(gx,gz);if(p&&Math.hypot(p.x-s.x,p.z-s.z)<r.half+.8)tree=p;
        }
        if(tree)break;
    }
    check(`на дороге «${r.to}» не растут деревья и не лежат камни`,!tree,tree?`(${tree.x}, ${tree.z})`:'');
}

// A clamped position must stay on the deck on the next step as well.
for(const hz of [15,30,60])for(const b of plan.bridges){
    const {x,z,len}=b.dir;
    for(const sign of [-1,1]){
        let p={x:b.a[0]+x*len/2,z:b.a[1]+z*len/2},max=0;
        for(let i=0;i<3*hz;i++){
            const to={x:p.x-z*sign*2/hz,z:p.z+x*sign*2/hz};
            p=plan.collide(to.x,to.z,p.x,p.z)||to;
            max=Math.max(max,Math.abs((p.x-b.a[0])*z-(p.z-b.a[1])*x));
        }
        check(`перила моста ${b.a}, сторона ${sign}, ${hz} Гц`,max<=b.rail+1e-6);
    }
}

console.log(`\nИтог: ${passed} проверок прошло, ${failed} не прошло`);
process.exit(failed?1:0);
