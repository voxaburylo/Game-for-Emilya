'use strict';
// Трясина (17.12.2026). Мокрые места у воды (bankMire в river.js) раньше были
// невидимыми и крошечными: трактор в них вяз, но земля выглядела как обычная. Теперь там и
// в двух болотцах (bogZones) лежит
// тёмная мокрая грязь (Poly Haven brown_mud_02, CC0), машины в ней проседают по ступицы,
// а житель идёт медленно.
//
// bogDepth(x,z,y) — насколько глубоко проседает колесо, м (0 — не трясина); y — высота земли.
//   Есть всегда, даже до того, как грязь нарисована: физика не ждёт картинку.
// bogAmount(x,z,y) — 0..1, насколько тут трясина (для шагов жителя).
// createBog(THREE,scene,{ground,texture}) — рисует грязь участками 16 × 16 м вокруг жителя;
//   update(p) раз в кадр (строит не больше одного участка за кадр).
// Болотца в низинах (не у самой воды): центр, радиус, м. Края неровные.
const bogZones=[
    {x:78,z:172,r:7.5,seed:1.3},   // луг за рекой
    {x:-47,z:-21,r:6,seed:4.1}     // поляна у грунтовки на юге долины
];
function bogZoneAt(x,z){
    let best=0;
    for(const b of bogZones){
        const dx=x-b.x,dz=z-b.z,d=Math.hypot(dx,dz);
        if(d>b.r*1.5)continue;
        const a=Math.atan2(dz,dx),edge=b.r*(1+.22*Math.sin(3*a+b.seed)+.12*Math.sin(5*a-2*b.seed)+.06*Math.sin(9*a+b.seed*3));
        const t=Math.max(0,Math.min(1,(edge-d)/2.2));
        best=Math.max(best,t*t*(3-2*t));
    }
    return best;
}
function bogAmount(x,z,surface){
    const zone=bogZoneAt(x,z);
    if(typeof bankMire!=='function'||typeof riverLevel!=='number'||!Number.isFinite(surface))return zone;
    const m=bankMire(x,z,surface-riverLevel);
    return Math.max(zone,m<=.3?0:Math.min(1,(m-.3)/.5));
}
function bogDepth(x,z,surface){
    const b=bogAmount(x,z,surface);
    return .3*b*b*(3-2*b);
}

function createBog(THREE,scene,{ground,texture,skip}){
    const TILE=16,STEP=1,N=TILE/STEP+1,RANGE=56;
    const tiles=new Map();
    const material=new THREE.MeshStandardMaterial({color:0x6a5c4c,roughness:.28,metalness:0,
        vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    Promise.all([texture('models/bog/bog-mud.webp'),texture('models/bog/bog-mud-nor.webp')]).then(([map,normal])=>{
        for(const t of [map,normal]){t.wrapS=t.wrapT=THREE.RepeatWrapping;}
        normal.colorSpace=THREE.NoColorSpace;
        material.map=map;material.normalMap=normal;material.normalScale.set(.9,.9);
        material.needsUpdate=true;
    }).catch(()=>{});

    function build(i,j){
        const x0=i*TILE,z0=j*TILE;
        const amount=new Float32Array(N*N),height=new Float32Array(N*N);
        let any=false;
        for(let b=0;b<N;b++)for(let a=0;a<N;a++){
            const x=x0+a*STEP,z=z0+b*STEP,y=ground(x,z),k=b*N+a;
            height[k]=y;amount[k]=skip?.(x,z)?0:bogAmount(x,z,y);
            if(amount[k]>0)any=true;
        }
        if(!any)return null;
        const pos=[],uv=[],col=[],idx=[],map=new Int32Array(N*N).fill(-1);
        const vert=k=>{
            if(map[k]>=0)return map[k];
            const a=k%N,b=(k-a)/N,x=x0+a*STEP,z=z0+b*STEP,m=amount[k];
            pos.push(x,height[k]+.03,z);uv.push(x/3.2,z/3.2);
            // Край трясины тает в траву, середина — блестящая жижа.
            const t=Math.min(1,m*1.7);
            col.push(1,1,1,t*t*(3-2*t));
            return map[k]=pos.length/3-1;
        };
        for(let b=0;b<N-1;b++)for(let a=0;a<N-1;a++){
            const k=b*N+a,q=[k,k+1,k+N,k+N+1];
            if(!q.some(v=>amount[v]>0))continue;
            const [p0,p1,p2,p3]=q.map(vert);
            idx.push(p0,p2,p1,p1,p2,p3);
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setAttribute('color',new THREE.Float32BufferAttribute(col,4));
        g.setIndex(idx);g.computeVertexNormals();g.computeBoundingSphere();
        const mesh=new THREE.Mesh(g,material);
        mesh.receiveShadow=true;mesh.renderOrder=1;mesh.name='bog';
        scene.add(mesh);
        return mesh;
    }

    function update(p){
        if(!p)return;
        const i0=Math.floor((p.x-RANGE)/TILE),i1=Math.floor((p.x+RANGE)/TILE);
        const j0=Math.floor((p.z-RANGE)/TILE),j1=Math.floor((p.z+RANGE)/TILE);
        let built=false;
        for(let j=j0;j<=j1&&!built;j++)for(let i=i0;i<=i1;i++){
            const key=i+','+j;
            if(tiles.has(key))continue;
            tiles.set(key,build(i,j));built=true;break;
        }
        for(const [key,mesh] of tiles){
            if(!mesh)continue;
            const [i,j]=key.split(',').map(Number);
            mesh.visible=i>=i0-1&&i<=i1+1&&j>=j0-1&&j<=j1+1;
        }
    }
    return {update,tiles,material};
}
