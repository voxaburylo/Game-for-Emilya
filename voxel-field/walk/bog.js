'use strict';
// Трясина (17.12.2026; 19.12 — грязь рисуется только в болотцах, у реки мокрый песок). Мокрые места у воды (bankMire в river.js) раньше были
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
        const dx=x-b.x,dz=z-b.z,far=b.r*1.5;
        if(dx>far||dx<-far||dz>far||dz<-far)continue;
        const d=Math.hypot(dx,dz);
        if(d>far)continue;
        const a=Math.atan2(dz,dx),edge=b.r*(1+.22*Math.sin(3*a+b.seed)+.12*Math.sin(5*a-2*b.seed)+.06*Math.sin(9*a+b.seed*3));
        const t=Math.max(0,Math.min(1,(edge-d)/2.2));
        best=Math.max(best,t*t*(3-2*t));
    }
    return best;
}
// Мокрый песок у воды (bankMire в river.js): «зыбучий», вязкий, но не трясина.
// 19.12: он больше не рисуется грязью — только чуть темнее песок (riverSandShader).
function sandMireAt(x,z,surface){
    if(typeof bankMire!=='function'||typeof riverLevel!=='number'||!Number.isFinite(surface))return 0;
    const m=bankMire(x,z,surface-riverLevel);
    return m<=.3?0:Math.min(1,(m-.3)/.5);
}
function bogAmount(x,z,surface){
    return Math.max(bogZoneAt(x,z),sandMireAt(x,z,surface));
}
// Колесо в болотце проседает до 30 см, в мокром песке — до 12 см.
function bogDepth(x,z,surface){
    const b=bogZoneAt(x,z),s=sandMireAt(x,z,surface);
    return Math.max(.3*b*b*(3-2*b),.12*s*s*(3-2*s));
}
// Ноги жителя (19.12). Болотце: чем дольше стоишь, тем глубже (до ~45 см, по колено),
// идти тяжело, выбраться можно — шагом или прыжком. Мокрый песок: ноги чуть тонут (до 8 см).
// state = {sink}, возвращает множитель скорости шага.
function mireFeet(state,x,z,surface,dt,moving,jumped){
    const zone=bogZoneAt(x,z),sand=sandMireAt(x,z,surface);
    const deep=Math.max(.45*zone,.08*sand);          // сколько максимум засосёт тут
    const rest=moving?deep*.55:deep;                  // на ходу ноги выдёргиваешь
    let s=state.sink||0;
    if(jumped)s*=.3;
    if(s<rest)s=Math.min(rest,s+dt*(moving?.06:.14)*(zone>0?1:1.6));
    else s=Math.max(rest,s-dt*(rest<.01?.9:.25));     // на твёрдом сразу выходим
    state.sink=s;
    const drag=Math.max(zone*.45,sand*.3)+s*1.1;      // глубже — тяжелее шагать
    return Math.max(.22,1-drag);
}

function createBog(THREE,scene,{ground,texture,skip,earth=null}){
    const TILE=16,STEP=.5,N=TILE/STEP+1,RANGE=56;
    const tiles=new Map();
    const material=new THREE.MeshStandardMaterial({color:0x6a5c4c,roughness:.28,metalness:0,
        vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    Promise.all([texture('models/bog/bog-mud.webp'),texture('models/bog/bog-mud-nor.webp')]).then(([map,normal])=>{
        for(const t of [map,normal]){t.wrapS=t.wrapT=THREE.RepeatWrapping;}
        normal.colorSpace=THREE.NoColorSpace;
        globalThis.bogArt={map,normal};   // та же грязь — в колее (tyre-tracks.js)
        material.map=map;material.normalMap=normal;material.normalScale.set(.9,.9);
        material.needsUpdate=true;
    }).catch(()=>{});
    // Трясина «дышит»: медленная зыбь, а вокруг ног жителя расходятся круги (19.12).
    const wobble={time:{value:0},hero:{value:new THREE.Vector3(0,-999,0)},stir:{value:0}};
    material.onBeforeCompile=shader=>{
        Object.assign(shader.uniforms,wobble);
        shader.vertexShader='uniform float time,stir;uniform vec3 hero;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            float d=distance(transformed.xz,hero.xz);
            float ring=sin(d*5.-time*4.)*exp(-d*.7)*stir*.035;
            float swell=(sin(time*.8+transformed.x*.35)+sin(time*.63-transformed.z*.41))*.006;
            transformed.y+=(ring+swell)*color.a;`);
    };
    let stir=0;

    function build(i,j){
        const x0=i*TILE,z0=j*TILE;
        const amount=new Float32Array(N*N),height=new Float32Array(N*N);
        let any=false;
        for(let b=0;b<N;b++)for(let a=0;a<N;a++){
            const x=x0+a*STEP,z=z0+b*STEP,k=b*N+a;
            amount[k]=skip?.(x,z)?0:bogZoneAt(x,z);
            if(amount[k]>0)any=true;
        }
        if(!any)return null;
        for(let k=0;k<N*N;k++)height[k]=ground(x0+(k%N)*STEP,z0+Math.floor(k/N)*STEP);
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
        mesh.receiveShadow=true;mesh.renderOrder=-2;mesh.name='bog';
        scene.add(mesh);
        return mesh;
    }

    // Колесо продавило колею — жижа опускается вместе с землёй. Раньше она лежала крышкой, и след торчал из неё кусками.
    let revision=null;
    function followRuts(){
        if(!earth)return;
        const now=earth.wildRevision+'/'+earth.terrainRevision;
        if(now===revision)return;
        const near=revision?.split('/')[1]===String(earth.terrainRevision);   // менялась только дикая земля — знаем где
        const box=near?earth.wildBounds:null;revision=now;
        for(const mesh of tiles.values()){
            if(!mesh)continue;
            const pos=mesh.geometry.attributes.position,s=mesh.geometry.boundingSphere;
            if(box&&(s.center.x+s.radius<box.x0||s.center.x-s.radius>box.x1||s.center.z+s.radius<box.z0||s.center.z-s.radius>box.z1))continue;
            let moved=false;
            for(let i=0;i<pos.count;i++){
                const y=ground(pos.getX(i),pos.getZ(i))+.03;
                if(Math.abs(y-pos.getY(i))>.002){pos.setY(i,y);moved=true;}
            }
            if(moved){pos.needsUpdate=true;mesh.geometry.computeVertexNormals();}
        }
    }
    function update(p,dt=0,moving=0){
        if(!p)return;
        followRuts();
        wobble.time.value+=dt;wobble.hero.value.set(p.x,p.y,p.z);
        const inside=bogZoneAt(p.x,p.z);
        stir+=((inside>0?.35+.65*Math.min(1,moving):0)-stir)*Math.min(1,dt*3);
        wobble.stir.value=stir;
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
