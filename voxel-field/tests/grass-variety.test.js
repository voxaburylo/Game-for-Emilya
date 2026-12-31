'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {WALK}=require('../tools/harness');
const THREE=require('../walk/three.min.js');
const ctx=vm.createContext({performance});
vm.runInContext(fs.readFileSync(path.join(WALK,'grass-blades.js'),'utf8'),ctx);

test('Луг растёт кучками и травинки скруглены, без лишних пучков',()=>{
    const {mesh,update}=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile:false,
        ground:()=>0,allow:()=>.9,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
    update(0,0);
    // Count tufts per square metre near the feet: clumps and thin spots.
    const cells=new Map(),m=mesh.instanceMatrix.array;
    for(let n=0;n<mesh.count;n++){
        const x=m[n*16+12],z=m[n*16+14];
        if(Math.hypot(x,z)>3)continue;
        const k=Math.floor(x)+','+Math.floor(z);cells.set(k,(cells.get(k)||0)+1);
    }
    const counts=[...cells.values()].filter(c=>c>3).sort((a,b)=>a-b);
    assert.ok(counts.at(-1)>=counts[0]*1.5,`density ${counts[0]}..${counts.at(-1)}`);
    // Same number of tufts or fewer than an even 90% meadow (no extra load on phones).
    assert.ok(mesh.count<=Math.PI*10.2*10.2/(.16*.16)*.9);
    // Blade edges lean sideways so the light rolls across each blade.
    const normals=mesh.geometry.getAttribute('normal').array;
    let sideways=0;for(let i=0;i<normals.length;i+=3)sideways=Math.max(sideways,Math.hypot(normals[i],normals[i+2]));
    assert.ok(sideways>.3);
});

// Дальний луг рисуется второй сеткой с третью треугольников. Смена сетки не должна быть видна.
for(const mobile of [true,false]){
    const old=mobile?{R:6.5,step:.2,tris:16}:{R:10,step:.16,tris:24};
    test('Дальняя трава: те же травинки, пучки не двоятся, треугольников меньше прежнего, '+(mobile?'телефон':'ПК'),()=>{
        const {mesh,far,update}=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile,
            ground:()=>0,allow:()=>.9,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
        update(0,0);
        const roots=m=>Array.from({length:m.count},(_,i)=>[m.instanceMatrix.array[i*16+12],m.instanceMatrix.array[i*16+14]]);
        const a=roots(mesh),b=roots(far),all=new Set([...a,...b].map(String));
        assert.equal(all.size,a.length+b.length);
        const nearest=Math.min(...b.map(p=>Math.hypot(...p))),reach=Math.max(...b.map(p=>Math.hypot(...p)));
        assert.ok(nearest>=Math.max(...a.map(p=>Math.hypot(...p)))-1e-4);
        assert.ok(reach>old.R+1.5,'луг тянется дальше прежнего');
        // Лишние травинки исчезают в шейдере раньше, чем пучок уходит в дальнюю сетку.
        const side=mesh.geometry.getAttribute('bladeSide'),used=new Set(far.geometry.index.array);
        for(const i of used)assert.equal(side.getW(i),0);
        for(const i of mesh.geometry.index.array)if(!side.getW(i)&&side.getZ(i)===0)assert.ok(used.has(i));
        const tris=mesh.count*mesh.geometry.index.count/3+far.count*far.geometry.index.count/3;
        const before=.8*.9*old.tris*Math.PI*old.R**2/old.step**2;
        assert.ok(tris<before,`${tris} против ${before}`);
        // При ходьбе дальние куски дорастают до полной густоты и совпадают с построенными сразу.
        const key=m=>roots(m).map(String).sort();
        const fresh=ctx.createGrassBlades(THREE,{scene:new THREE.Scene(),mobile,
            ground:()=>0,allow:()=>.9,walker:{value:new THREE.Vector3()},budgetMs:Infinity});
        for(let x=2;x<=12;x+=2)update(x,0);
        fresh.update(12,0);
        assert.deepEqual(key(mesh),key(fresh.mesh));assert.deepEqual(key(far),key(fresh.far));
    });
}
