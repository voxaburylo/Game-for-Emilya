'use strict';
// Вещи во дворе стоят на земле, а не парят над ней (31.12.2026).
//
//  - settle: на склоне вещь ложится по земле (немного наклоняется, остаток уходит в грунт),
//    поэтому ни одна ножка не висит в воздухе;
//  - cover: под столом, скамьёй и гномом трава не растёт сквозь доски, вокруг она ниже;
//  - lights: фонарик и масляная лампа во дворе или на террасе ночью светят тёплым кругом
//    (сам свет считает night-lamps.js, новых источников нет);
//  - fillPlanter: в ящиках для цветов земля и цветы, а не чёрная дыра.
// Записи о мебели не меняются: item.x/y/z прежние, двигается только показанная модель.
const YardGround=(()=>{
    const TILT=Math.tan(7*Math.PI/180),TALL=Math.tan(3*Math.PI/180);
    // На чём вещь стоит: у цветка в горшке это дно горшка, а не ветки.
    function footOf(THREE,wrap,size){
        wrap.updateMatrixWorld(true);
        const v=new THREE.Vector3(),back=wrap.matrixWorld.clone().invert(),to=new THREE.Matrix4();
        let x=0,z=0;
        wrap.traverse(o=>{
            const p=o.isMesh&&!/^planter-/.test(o.name)&&o.geometry.attributes.position;if(!p)return;
            to.multiplyMatrices(back,o.matrixWorld);
            for(let i=0;i<p.count;i++){
                v.fromBufferAttribute(p,i).applyMatrix4(to);
                if(v.y<.06){x=Math.max(x,Math.abs(v.x));z=Math.max(z,Math.abs(v.z));}
            }
        });
        return {x:Math.min(size.x,x*2||size.x),z:Math.min(size.z,z*2||size.z)};
    }
    // Как поставить вещь на землю height(x,z). Возвращает высоту середины, нормаль вещи
    // и нормаль земли под ней (обе — в осях мира).
    function settle({x,z,rot=0,size,foot=size},height,snow=0){
        const c=Math.cos(rot),s=Math.sin(rot),w=Math.max(.08,foot.x/2-.05),d=Math.max(.08,foot.z/2-.05);
        const at=(a,b)=>height(x+a*c+b*s,z-a*s+b*c);
        const spots=[[w,d],[w,-d],[-w,d],[-w,-d]].map(([a,b])=>[a,b,at(a,b)]);
        const [pp,pn,np,nn]=spots.map(p=>p[2]);
        const gx=(pp+pn-np-nn)/(4*w),gz=(pp+np-pn-nn)/(4*d);
        // Высокое и узкое (печь, шкаф, растение в горшке) почти не наклоняем.
        const max=size.y>1&&size.y>1.6*Math.max(foot.x,foot.z)?TALL:TILT,k=Math.min(1,max/(Math.hypot(gx,gz)||1));
        const tx=gx*k,tz=gz*k,mean=(pp+pn+np+nn)/4;
        // Самая нижняя ножка касается земли, остальные чуть глубже; но вещь не тонет.
        const low=Math.min(...spots.map(([a,b,h])=>h-a*tx-b*tz),height(x,z)+.02);
        const y=Math.max(low,mean-Math.min(.2,size.y*.3));
        const normal=(a,b)=>{const l=Math.hypot(a,1,b);return {x:-(a*c+b*s)/l,y:1/l,z:-(b*c-a*s)/l};};
        return {y:y+snow,normal:normal(tx,tz),ground:normal(gx,gz),mean:mean+snow};
    }

    // ---------- трава ----------
    const FRINGE=.4;   // на столько метров от вещи трава ниже обычной
    let cells=new Map(),sig='';
    const key=(x,z)=>(Math.floor(x)+32768)*65536+Math.floor(z)+32768;
    const boxOf=o=>{
        const c=Math.abs(Math.cos(o.rot)),s=Math.abs(Math.sin(o.rot)),w=o.w*c+o.d*s+FRINGE,d=o.w*s+o.d*c+FRINGE;
        return {x0:o.x-w,x1:o.x+w,z0:o.z-d,z1:o.z+d};
    };
    let shown=[];
    // list: [{x,z,rot,size}]. Возвращает прямоугольник, где трава изменилась, или null.
    function setGrass(list){
        const next=list.map(({x,z,rot=0,size,foot=size})=>({x,z,rot,w:foot.x/2,d:foot.z/2}));
        const id=o=>[o.x,o.z,o.rot,o.w,o.d].map(v=>v.toFixed(2)).join();
        const now=next.map(id).sort().join(';');
        if(now===sig)return null;
        sig=now;
        const before=new Set(shown.map(id)),after=new Set(next.map(id));
        const changed=[...shown.filter(o=>!after.has(id(o))),...next.filter(o=>!before.has(id(o)))].map(boxOf);
        shown=next;cells=new Map();
        for(const o of next){
            const b=boxOf(o);
            for(let i=Math.floor(b.x0);i<=Math.floor(b.x1);i++)for(let j=Math.floor(b.z0);j<=Math.floor(b.z1);j++){
                const k=key(i,j);if(!cells.has(k))cells.set(k,[]);cells.get(k).push(o);
            }
        }
        return changed.reduce((a,b)=>({x0:Math.min(a.x0,b.x0),x1:Math.max(a.x1,b.x1),z0:Math.min(a.z0,b.z0),z1:Math.max(a.z1,b.z1)}));
    }
    // 0 — под вещью травы нет, 1 — обычная.
    function cover(x,z){
        const near=cells.size&&cells.get(key(x,z));
        if(!near)return 1;
        let k=1;
        for(const o of near){
            const c=Math.cos(o.rot),s=Math.sin(o.rot),dx=x-o.x,dz=z-o.z;
            const out=Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-o.w),Math.max(0,Math.abs(dx*s+dz*c)-o.d));
            k=Math.min(k,Math.max(0,(out-.04)/(FRINGE-.04)));
        }
        return k;
    }

    // ---------- свет ----------
    // Где у лампы огонёк: в осях вещи, метры.
    const flames={wooden_lantern_01:[0,.2,0],vintage_oil_lamp:[0,.5,0],desk_lamp_arm_01:[0,.42,.1]};
    // Ночью стекло фонарика тёплое, внутри светится свеча. Материалы общие у всех таких вещей,
    // меняется одно число — программы видеокарты не пересобираются.
    const glowing=[];let glowNow=0;
    function lightUp(THREE,wrap,id){
        if(!flames[id])return;
        const warm=(m,color,power)=>{if(glowing.some(g=>g.m===m))return;m.emissive.set(color);m.emissiveIntensity=power*glowNow;glowing.push({m,power});};
        wrap.traverse(o=>{if(o.isMesh&&/_glass$/.test(o.material.name))warm(o.material,0xff8a2c,.8);});
        if(id!=='wooden_lantern_01')return;
        const wax=new THREE.MeshStandardMaterial({color:0xe9dcc0,roughness:.7});warm(wax,0xffa347,2.2);
        const candle=new THREE.Mesh(new THREE.LatheGeometry([[0,.04],[.034,.04],[.034,.15],[.012,.156],[.013,.18],[0,.215]].map(([x,y])=>new THREE.Vector2(x,y)),10),wax);
        candle.name='lantern-candle';wrap.add(candle);
    }
    function glow(on){
        if(Math.abs(on-glowNow)<.01&&(on>0||!glowNow))return;
        glowNow=on;for(const {m,power} of glowing)m.emissiveIntensity=power*on;
    }
    // Под открытым небом: из клетки пола можно выйти наружу, не упёршись в стену.
    function openAir(earth,x,z){
        const start=earth.foundationAt(x,z);if(!start)return true;
        const wall=(a,b,axis)=>earth.walls.has(axis+':'+a+','+b);   // wallKey в earth.js
        const seen=new Set(),queue=[[Math.round(x),Math.round(z)]];
        while(queue.length&&seen.size<500){
            const [cx,cz]=queue.pop(),k=cx+','+cz;if(seen.has(k))continue;seen.add(k);
            for(const [blocked,nx,nz] of [[wall(cx,cz,'x'),cx,cz-1],[wall(cx,cz+1,'x'),cx,cz+1],[wall(cx,cz,'z'),cx-1,cz],[wall(cx+1,cz,'z'),cx+1,cz]]){
                if(blocked)continue;
                const next=earth.foundationAt(nx,nz);
                if(!next||Math.abs(next.deck-start.deck)>.5)return true;
                queue.push([nx,nz]);
            }
        }
        return false;
    }
    // Список фонарей для weather.js: {x,z,head:{x,y,z}} — y над землёй height(x,z).
    function lights(items,earth,height){
        const out=[];
        for(const o of items){
            const f=flames[o.id];
            if(!f||!o.obj?.visible||!openAir(earth,o.x,o.z))continue;
            o.obj.updateMatrixWorld?.(true);
            const e=o.obj.matrixWorld.elements,p=k=>e[k]*f[0]+e[4+k]*f[1]+e[8+k]*f[2]+e[12+k];
            out.push({x:o.x,z:o.z,small:true,head:{x:p(0),y:p(1)-height(o.x,o.z),z:p(2)}});
        }
        return out;
    }

    // ---------- цветы в ящике ----------
    // Внутренний размер ящика и из какого букета берём цветы.
    const planters={planter_box_01:{w:.87,d:.37,top:.372,from:'bouquet_spring'},planter_box_03:{w:.86,d:.6,top:.785,from:'bouquet_field'}};
    const hash=n=>{const v=Math.sin(n*127.1)*43758.5453;return v-Math.floor(v);};
    function soilMesh(THREE,{w,d,top}){
        const g=new THREE.PlaneGeometry(w,d,22,10).rotateX(-Math.PI/2),p=g.attributes.position,color=[];
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),z=p.getZ(i),n=hash(i+1),edge=Math.min(w/2-Math.abs(x),d/2-Math.abs(z));
            p.setY(i,.022*Math.min(1,edge/.08)+.018*(n-.5));
            const k=.7+.6*hash(i*3+7);color.push(.052*k,.031*k,.018*k);
        }
        g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));g.computeVertexNormals();
        const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));
        mesh.position.y=top;mesh.name='planter-soil';return mesh;
    }
    // Букет (tools/bouquets.mjs) — девять стеблей из одной вазы. Берём только цветы и
    // рассаживаем их рядами: у каждого целого куска (бутон, лист, стебель) ищем свой стебель
    // и ставим его прямо.
    function plantOut(THREE,source,{w,d,top},count=9){
        const pos=source.attributes.position,nor=source.attributes.normal,uv=source.attributes.uv,index=source.index;
        const up=new THREE.Vector3(0,1,0),base=new THREE.Vector3(0,.09,0),v=new THREE.Vector3(),n=new THREE.Vector3(),mid=new THREE.Vector3();
        const stems=Array.from({length:9},(_,i)=>{
            const a=i*2.4,lean=.13*Math.sqrt(i),dir=up.clone().applyAxisAngle(new THREE.Vector3(0,0,1),-Math.cos(a)*lean).applyAxisAngle(new THREE.Vector3(1,0,0),Math.sin(a)*lean);
            const cols=count>6?5:3,row=i%2,col=(i-row)/2,size=1.08+.34*hash(i+3);
            const spot=new THREE.Vector3(((col+.5+row*.35+(hash(i+11)-.5)*.3)/cols-.5)*w*.82,top-.03,((row?.23:-.21)+(hash(i+21)-.5)*.14)*d);
            const stand=new THREE.Quaternion().setFromUnitVectors(dir,up);
            const lay=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(hash(i+31)-.5,0,hash(i+41)-.5).normalize(),.16);
            return {dir,spot,size,turn:lay.multiply(stand)};
        });
        const P=[],N=[],U=[],I=[],made=new Map();
        // Куски: треугольники, у которых есть общие точки.
        const root=[],find=i=>{while(root[i]!==i)i=root[i]=root[root[i]];return i;},same=new Map();
        for(let i=0;i<pos.count;i++){
            const k=[pos.getX(i),pos.getY(i),pos.getZ(i)].map(c=>Math.round(c*2e4)).join();
            if(!same.has(k))same.set(k,i);root.push(same.get(k));
        }
        for(let t=0;t<index.count;t+=3){const a=find(index.getX(t));for(const k of [1,2])root[find(index.getX(t+k))]=a;}
        const far=new Map();
        for(let i=0;i<pos.count;i++){
            const k=find(i);if(!far.has(k))far.set(k,new Array(9).fill(0));
            const sums=far.get(k);mid.fromBufferAttribute(pos,i).sub(base);
            stems.forEach((s,n)=>{const along=mid.dot(s.dir);sums[n]+=Math.sqrt(Math.max(0,mid.lengthSq()-along*along));});
        }
        const own=new Map([...far].map(([k,sums])=>[k,sums.indexOf(Math.min(...sums))]));
        for(let t=0;t<index.count;t+=3){
            const ids=[0,1,2].map(k=>index.getX(t+k));
            if(ids.every(i=>uv.getX(i)<.5&&uv.getY(i)<.5))continue;   // ваза
            const best=own.get(find(ids[0]));
            if(best>=count)continue;
            const s=stems[best];
            for(const i of ids){
                const k=best+'/'+i;let to=made.get(k);
                if(to===undefined){
                    to=P.length/3;made.set(k,to);
                    v.fromBufferAttribute(pos,i).sub(base).applyQuaternion(s.turn).multiplyScalar(s.size).add(s.spot);
                    n.fromBufferAttribute(nor,i).applyQuaternion(s.turn).normalize();
                    P.push(v.x,v.y,v.z);N.push(n.x,n.y,n.z);U.push(uv.getX(i),uv.getY(i));
                }
                I.push(to);
            }
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));
        g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3));
        g.setAttribute('uv',new THREE.Float32BufferAttribute(U,2));g.setIndex(I);
        return g;
    }
    // wrap — модель ящика, стоящая на y=0. Размер вещи (для расстановки) от цветов не меняется.
    async function fillPlanter(THREE,wrap,id,{load,mobile=false,winter=false}){
        const box=planters[id];if(!box)return;
        wrap.add(soilMesh(THREE,box));
        if(winter)return;   // зимой в ящике только земля
        try{
            let bunch=null;(await load(box.from)).traverse(o=>{if(o.isMesh)bunch??=o;});
            const mesh=new THREE.Mesh(plantOut(THREE,bunch.geometry,box,mobile?6:9),bunch.material);
            mesh.name='planter-flowers';wrap.add(mesh);
        }catch{/* нет связи — ящик просто с землёй */}
    }
    return {glow,lightUp,settle,footOf,setGrass,cover,lights,openAir,planters,plantOut,fillPlanter};
})();
globalThis.YardGround=YardGround;
if(typeof module!=='undefined')module.exports=YardGround;
