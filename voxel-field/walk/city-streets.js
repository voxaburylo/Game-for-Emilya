'use strict';
// Улицы города вблизи: углы тротуаров на перекрёстках, обочина у газона, след колёс и пыль
// у бордюра. Всё считается из раскладки: сдвинь дорогу в редакторе, и углы переедут за ней.
(function(){
const WALK=.14,DEEP=1.68,ZONE=2.7,TURN=1.5,KERB=.15,STEP=.3,SCAN=.5;   // тротуар начинается в 14 см от асфальта и шириной 1,54 м

// Где до линии s ближе всего: gap — до края дороги, end — ближе всего её конец, side — с какой стороны.
function near(s,half,x,z){
    let best=Infinity,end=false,side=1;
    const first=s.first!==false,last=s.last!==false;   // у вырезанного куска линии концы не настоящие
    for(let i=0;i<s.length-1;i++){
        const a=s[i],b=s[i+1],dx=b.x-a.x,dz=b.z-a.z,raw=((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),t=raw<0?0:raw>1?1:raw;
        const ex=x-a.x-dx*t,ez=z-a.z-dz*t,d=ex*ex+ez*ez;
        if(d<best){best=d;end=first&&i===0&&raw<0||last&&i===s.length-2&&raw>1;side=Math.sign(dx*(z-a.z)-dz*(x-a.x))||1;}
    }
    return {gap:Math.sqrt(best)-half,end,side};
}
// Кусок линии рядом с перекрёстком: дальние отрезки углу не нужны.
function local(s,x,z,r){
    let i=0,j=s.length-1;
    const far=(p,q)=>Math.max(p.x,q.x)<x-r||Math.min(p.x,q.x)>x+r||Math.max(p.z,q.z)<z-r||Math.min(p.z,q.z)>z+r;
    while(i<j-1&&far(s[i],s[i+1]))i++;
    while(j>i+1&&far(s[j],s[j-1]))j--;
    const out=[];
    for(let k=i;k<=j;k++){
        // Прямую держат две точки: промежуточные на ней только замедляют счёт.
        const a=out[out.length-1],b=s[k],c=s[k+1];
        if(a&&k<j&&Math.abs((b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x))<1e-6)continue;
        out.push(b);
    }
    out.first=i===0;out.last=j===s.length-1;
    return out;
}
// Край асфальта с круглым поворотом: расстояние до двух дорог сразу, внутренний угол скруглён.
const round=(a,b)=>a<TURN&&b<TURN?TURN-Math.hypot(TURN-a,TURN-b):Math.min(a,b);

// Отрезки дорог по клеткам 8 м: у точки спрашиваем только соседние, а не всю улицу.
// Ближе 3,5 м от края дороги расстояние точное, дальше — просто «далеко».
let indexed={roads:null,index:null};
function roadIndex(roads){
    if(indexed.roads===roads)return indexed.index;
    const CELL=8,FAR=9,cells=new Map(),key=(i,j)=>i*100003+j;
    for(const r of roads){
        if(!['asphalt','lane','path'].includes(r.kind))continue;
        const m=r.half+3.5,s=r.samples;
        for(let k=0;k<s.length-1;k++){
            const a=s[k],b=s[k+1];
            for(let i=Math.floor((Math.min(a.x,b.x)-m)/CELL);i<=Math.floor((Math.max(a.x,b.x)+m)/CELL);i++)
                for(let j=Math.floor((Math.min(a.z,b.z)-m)/CELL);j<=Math.floor((Math.max(a.z,b.z)+m)/CELL);j++){
                    const c=cells.get(key(i,j))||cells.set(key(i,j),new Map()).get(key(i,j));
                    if(!c.has(r))c.set(r,[]);c.get(r).push(a,b);
                }
        }
    }
    const reach=(list,half,x,z)=>{
        let best=Infinity;
        for(let i=0;i<list.length;i+=2){
            const a=list[i],b=list[i+1],dx=b.x-a.x,dz=b.z-a.z;let t=((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1);t=t<0?0:t>1?1:t;
            const ex=x-a.x-dx*t,ez=z-a.z-dz*t,d=ex*ex+ez*ez;if(d<best)best=d;
        }
        return Math.min(FAR,Math.sqrt(best)-half);
    };
    const at=(x,z)=>cells.get(key(Math.floor(x/CELL),Math.floor(z/CELL)));
    const index={
        gap(r,x,z){const l=at(x,z)?.get(r);return l?reach(l,r.half,x,z):FAR;},
        asphalt(x,z){let g=FAR;const c=at(x,z);if(c)for(const [r,l] of c)if(r.kind!=='path')g=Math.min(g,reach(l,r.half,x,z));return g;}
    };
    indexed={roads,index};return index;
}

// Углы перекрёстков, где тротуар есть с обеих сторон, но сам угол остался голой землёй.
let last={sig:'',corners:[]};
function findCorners(live,rectGap){
    const sig=JSON.stringify([live.roads.map(r=>r.item),live.areas.map(a=>a.item)]);
    if(last.sig!==sig)last={sig,corners:search(live,rectGap)};
    return last.corners;
}
function search(live,rectGap){
    const roads=live.roads.filter(r=>(r.kind==='asphalt'||r.kind==='lane')&&r.samples.length>1);
    const paved=live.areas.filter(a=>a.item.k==='pavers'),out=[];
    for(let i=0;i<roads.length;i++)for(let j=i+1;j<roads.length;j++){
        const A=roads[i],B=roads[j];
        if(A.box[0]>B.box[1]||B.box[0]>A.box[1]||A.box[2]>B.box[3]||B.box[2]>A.box[3])continue;
        // Место встречи: ближайшие друг к другу точки двух линий.
        let at=null;
        for(const p of A.samples)if(p.x>B.box[0]&&p.x<B.box[1]&&p.z>B.box[2]&&p.z<B.box[3]){
            const d=near(B.samples,0,p.x,p.z).gap;if(!at||d<at.d)at={d,x:p.x,z:p.z};
        }
        if(!at||at.d>A.half)continue;
        const la=local(A.samples,at.x,at.z,12),lb=local(B.samples,at.x,at.z,12);
        const flags=paved.filter(p=>p.box[0]<at.x+9&&p.box[1]>at.x-9&&p.box[2]<at.z+9&&p.box[3]>at.z-9);
        if(flags.length<2)continue;
        for(const sa of [-1,1])for(const sb of [-1,1]){
            const fields=(x,z)=>{const a=near(la,A.half,x,z),b=near(lb,B.half,x,z);return {a,b,ok:!a.end&&!b.end&&a.side===sa&&b.side===sb};};
            // Обе стороны угла должны быть с тротуаром, иначе это просто выезд на газон.
            let along=false,across=false,x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
            for(let x=at.x-9;x<=at.x+9;x+=SCAN)for(let z=at.z-9;z<=at.z+9;z+=SCAN){
                const {a,b,ok}=fields(x,z);
                if(!ok||a.gap<0||b.gap<0||a.gap>ZONE||b.gap>ZONE)continue;
                x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);
                if(along&&across||!flags.some(p=>rectGap(p.item,p.item.w,p.item.d,x,z)<.15))continue;
                if(b.gap>a.gap+.6&&a.gap<DEEP)along=true;
                if(a.gap>b.gap+.6&&b.gap<DEEP)across=true;
            }
            if(!along||!across)continue;
            // Середина закругления: от неё идут швы камней бордюра.
            let turn={d:9,x:0,z:0};
            for(let x=x0-1;x<=x1+1;x+=.2)for(let z=z0-1;z<=z1+1;z+=.2){
                const {a,b,ok}=fields(x,z),d=Math.abs(a.gap-TURN)+Math.abs(b.gap-TURN);
                if(ok&&d<turn.d)turn={d,x,z};
            }
            const box=[x0-SCAN,x1+SCAN,z0-SCAN,z1+SCAN];
            out.push({box,turn,face:Math.atan2(at.z-turn.z,at.x-turn.x),x:(x0+x1)/2,z:(z0+z1)/2,
                // edge — до асфальта, back — до заднего края тротуара.
                parts:(x,z)=>{
                    const {a,b,ok}=fields(x,z);
                    if(!ok)return null;
                    return {a:a.gap,b:b.gap,road:Math.min(a.gap,b.gap),edge:round(a.gap,b.gap),back:DEEP-Math.min(a.gap,b.gap),zone:ZONE-Math.max(a.gap,b.gap)};
                },
                // Меньше нуля — между бордюрами угла: здесь у соседнего тротуара поперечного бордюра нет.
                gap(x,z){const p=this.parts(x,z);return p?Math.max(WALK+KERB-p.edge,KERB-p.back,-p.zone):9;}
            });
        }
    }
    return out;
}
// Высота угла над землёй: по нему ходят, как по остальному тротуару.
function cornerLift(corners,x,z,walk,road){
    let y=0;
    for(const c of corners){
        if(x<c.box[0]||x>c.box[1]||z<c.box[2]||z>c.box[3])continue;
        const p=c.parts(x,z);if(!p||p.road<0)continue;
        if(p.edge<=WALK)y=Math.max(y,road);
        else if(p.back>=0&&p.zone>=0)y=Math.max(y,walk);
    }
    return y;
}

// Разрезать треугольники по линии f=0 и оставить часть, где f больше нуля.
function cut(tris,f){
    const out=[];
    for(const t of tris){
        const d=[f(t[0][0],t[0][1],t[0]),f(t[1][0],t[1][1],t[1]),f(t[2][0],t[2][1],t[2])];
        if(d.every(v=>v>=0)){out.push(t);continue;}
        if(d.every(v=>v<0))continue;
        const poly=[];
        for(let i=0;i<3;i++){
            const j=(i+1)%3,a=t[i],b=t[j];
            if(d[i]>=0)poly.push(a);
            if(d[i]>=0!==d[j]>=0){const k=d[i]/(d[i]-d[j]);poly.push([a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k]);}
        }
        for(let i=2;i<poly.length;i++){
            const [p,q,r]=[poly[0],poly[i-1],poly[i]];
            if(Math.abs((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]))>1e-6)out.push([p,q,r]);   // без пустых
        }
    }
    return out;
}
// Оставить то, что снаружи прямоугольника. Режем по одной прямой: так у его углов не выпадают кусочки.
function cutRect(tris,sides){
    const out=[];
    for(const h of sides){out.push(...cut(tris,h));tris=cut(tris,(x,z)=>-h(x,z));if(!tris.length)break;}
    return out;
}
// Поверхность угла в плане: плитка, верх бордюра, стенка бордюра (отрезки) и асфальт поворота.
// rects — соседние площадки и дома, каждый как четыре функции сторон (больше нуля — снаружи).
function cornerShape(c,rects=[]){
    let tris=[];const [x0,x1,z0,z1]=c.box;
    // Расстояния считаются один раз на точку и хранятся в ней же.
    const NONE={a:-9,b:-9,edge:-9},parts=p=>p.q||(p.q=c.parts(p[0],p[1])||NONE);
    const grid=new Map(),point=(x,z)=>{
        const k=Math.round((x-x0)/STEP)*1000+Math.round((z-z0)/STEP);let p=grid.get(k);if(!p)grid.set(k,p=[x,z]);return p;
    };
    for(let x=x0;x<x1;x+=STEP)for(let z=z0;z<z1;z+=STEP){
        const q=[point(x,z),point(x,z+STEP),point(x+STEP,z+STEP),point(x+STEP,z)];
        if(q.some(p=>parts(p)===NONE)||['a','b'].some(k=>q.every(p=>p.q[k]<-.04)||q.every(p=>p.q[k]>ZONE)))continue;
        tris.push([q[0],q[1],q[2]],[q[0],q[2],q[3]]);
    }
    // a, b или edge больше (меньше) m. Складки (угол из двух прямых) режутся двумя разрезами, а не одним.
    const over=(key,m)=>(x,z,p)=>parts(p)[key]-m,under=(key,m)=>(x,z,p)=>m-parts(p)[key];
    const either=(t,m)=>[...cut(t,under('a',m)),...cut(cut(t,over('a',m)),under('b',m))];
    for(const key of ['a','b'])tris=cut(cut(tris,over(key,-.04)),under(key,ZONE));
    for(const sides of rects)tris=cutRect(tris,sides);
    const asphalt=cut(tris,under('edge',WALK+.02));
    const walk=either(cut(tris,over('edge',WALK)),DEEP);
    const mid=cut(walk,over('edge',WALK+KERB)),tile=walk;   // плитка заходит под бордюр: он выше на 2 см
    const kerb=[...cut(walk,under('edge',WALK+KERB)),...cut(cut(mid,over('a',DEEP-KERB)),over('b',DEEP-KERB))],wall=[];
    const rim=[p=>parts(p).edge-WALK,p=>Math.min(parts(p).a,parts(p).b)-DEEP];
    for(const t of kerb)for(let i=0;i<3;i++){
        const a=t[i],b=t[(i+1)%3];
        if(Math.hypot(a[0]-b[0],a[1]-b[1])>.01&&rim.some(k=>Math.abs(k(a))<.035&&Math.abs(k(b))<.035))wall.push([a,b]);
    }
    return {asphalt,tile,kerb,wall};
}

// Площадки и дома вокруг угла: там плитка уже лежит или стоит стена.
function cornerRects(P,c){
    const touch=q=>q.box[0]<c.box[1]&&q.box[1]>c.box[0]&&q.box[2]<c.box[3]&&q.box[3]>c.box[2];
    const sides=(o,w,d)=>[0,1,2,3].map(k=>(x,z)=>{
        const q=P.rot(x-o.x,z-o.z,-(o.r||0));
        return (k&1?-1:1)*q[k>>1]-(k>>1?d:w)/2;
    });
    return [...P.live.areas.filter(a=>a.item.k!=='asphalt'&&touch(a)).map(a=>sides(a.item,a.item.w,a.item.d)),
        ...P.live.houses.filter(touch).map(h=>{const q=P.dims(h.item);return sides(h.item,q.w,q.d);})];
}

// ---------- материалы: добавки к шейдерам дорог (мировые координаты, склейке не мешают) ----------
// roadEdge — метры до края асфальта плюс 10 (0 — данных нет, например у чужой сетки).
const NOISE=`float sHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float sNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(sHash(i),sHash(i+vec2(1,0)),f.x),mix(sHash(i+vec2(0,1)),sHash(i+vec2(1,1)),f.x),f.y);}`;
// Две накатанные полосы под колёсами, пыль и песок у бордюра. n, wear — шум, который шейдер асфальта уже посчитал.
const ROAD_WEAR=`
    float edge=vRoadEdge>5.?vRoadEdge-10.:5.;
    float tread=max(1.-smoothstep(.12,.5,abs(edge-1.05)),1.-smoothstep(.12,.5,abs(edge-2.55)));
    diffuseColor.rgb*=1.-.13*tread*(.5+.5*wear);
    float silt=(1.-smoothstep(.02,.34+.3*n,edge));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.235,.205,.165),silt*.5);`;
// Свой шейдер материала: varying с мировым xz и вставка после цвета.
function patch(m,key,chunk,{uv=false,merge,world=''}={}){
    m.onBeforeCompile=sh=>{
        sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vStreetXZ;'+(uv?'varying vec2 vStreetUv;':''))
            .replace('#include <begin_vertex>','#include <begin_vertex>\nvStreetXZ=(modelMatrix*vec4(transformed,1.)).xz;'+(uv?'vStreetUv=uv;':''));
        sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vStreetXZ;'+(uv?'varying vec2 vStreetUv;':'')+NOISE)
            .replace('#include <color_fragment>','#include <color_fragment>\n'+chunk);
        if(world)sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`diffuseColor*=texture2D(map,vStreetXZ*${world});`);
    };
    m.customProgramCacheKey=()=>key;
    merge?.(m,'world');
    return m;
}
// Плитка: крупные пятна старых и новых плиток, тёмная пыль в низинах.
const pavers=(m,merge)=>patch(m,'street-pavers',`
    float slab=sNoise(vStreetXZ*.37);
    diffuseColor.rgb*=mix(vec3(.78,.77,.74),vec3(1.05,1.04,1.02),smoothstep(.22,.72,slab));`,{merge});
// Бордюр из камней по метру: шов, чуть разный тон камней, грязь внизу. uv.x — метры вдоль, uv.y — от низа к верху.
const kerb=(m,merge)=>patch(m,'street-kerb',`
    float stone=floor(vStreetUv.x),seam=abs(fract(vStreetUv.x)-.5);
    float soft=max(fwidth(vStreetUv.x),.002);
    diffuseColor.rgb*=.97+.16*sHash(vec2(stone,3.));
    diffuseColor.rgb*=1.-.55*smoothstep(.488-soft,.488+soft,seam)*clamp(.06/soft,0.,1.);
    diffuseColor.rgb*=mix(vec3(.62,.58,.52),vec3(1.),smoothstep(.02,.17,vStreetUv.y+.05*sNoise(vStreetXZ*7.)));`,{uv:true,merge});
// Обочина: полоска земли с рваным краем между камнем и травой. uv.x — 0 у камня, 1 у травы.
const verge=(m,merge)=>patch(m,'street-verge',`
    float rag=sNoise(vStreetXZ*1.3)*.4+sNoise(vStreetXZ*8.)*.25+sNoise(vStreetXZ*31.)*.35;
    if(vStreetUv.x>.1+.9*rag*rag*1.4)discard;
    float dry=dot(diffuseColor.rgb,vec3(.35,.5,.15));
    diffuseColor.rgb=mix(vec3(dry),diffuseColor.rgb,.55)*(.85+.4*sNoise(vStreetXZ*5.));`,{uv:true,merge,world:'.45'});

const api={WALK,roadIndex,findCorners,cornerLift,cornerShape,cornerRects,cut,near,round,NOISE,ROAD_WEAR,pavers,kerb,verge};
globalThis.CityStreets=api;
if(typeof module!=='undefined')module.exports=api;
})();
