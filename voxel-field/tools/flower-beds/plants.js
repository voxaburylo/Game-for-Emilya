// Сетки клумб по одной клетке: зелень (leaf) и цветы (petal) отдельно, чтобы зимой оставить только зелень.
// Картинка общая — beds.webp (atlas.html). Запускает make.py; формат — как у остальных walk/models/flowers/*.mesh.
'use strict';
const fs=require('fs'),path=require('path');
const OUT=path.join(__dirname,'../../walk/models/flowers/'),W=1024,H=512;
const {cos,sin,sqrt,PI,hypot}=Math;
let seed=1;const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
function builder(){
    const v=[],ix=[];
    const add=(p,n,u,w)=>{const l=hypot(...n)||1;v.push(...p,n[0]/l,n[1]/l,n[2]/l,u/W,1-w/H);return v.length/8-1;};
    return {v,ix,add,
        // Карточка: лента вдоль дуги от корня к верхушке. Нормали смотрят наружу и вверх, как у пышного куста.
        card(root,tip,bow,width,angle,[x,y,w,h],rows=2){
            let last;
            for(let j=0;j<=rows;j++){
                const t=j/rows,p=root.map((c,i)=>c+(tip[i]-c)*t+bow[i]*4*t*(1-t)),s=[cos(angle)*width/2,0,sin(angle)*width/2];
                const n=[p[0]*1.6,.75,p[2]*1.6],row=[-1,1].map(k=>add([p[0]+k*s[0],p[1],p[2]+k*s[2]],[n[0]+k*s[0]*2,n[1],n[2]+k*s[2]*2],x+(k+1)/2*w,y+h*(1-t)));
                if(last)ix.push(last[0],last[1],row[1],last[0],row[1],row[0]);last=row;
            }
        },
        stem(a,b,r){
            const ring=p=>[0,1,2].map(i=>add([p[0]+cos(i*2.094)*r,p[1],p[2]+sin(i*2.094)*r],[cos(i*2.094),.6,sin(i*2.094)],780+i*60,6+i*10));
            const A=ring(a),B=ring(b);for(let i=0;i<3;i++){const k=(i+1)%3;ix.push(A[i],B[i],B[k],A[i],B[k],A[k]);}
        },
        // Головка: выпуклый диск с фото сверху; lean — куда смотрит цветок. rings: [радиус, высота] от середины.
        head(c,r,lean,turn,[x,y,s],rings,sides){
            const up=[lean[0],1,lean[1]],l=hypot(...up),U=up.map(q=>q/l),X=[U[1],-U[0],0],m=hypot(X[0],X[1]);X[0]/=m;X[1]/=m;
            const Z=[U[1]*X[2]-U[2]*X[1],U[2]*X[0]-U[0]*X[2],U[0]*X[1]-U[1]*X[0]];
            const at=(rad,h,a,tex=rad)=>{const e=cos(a)*rad,f=sin(a)*rad,d=k=>c[k]+r*(X[k]*e+Z[k]*f+U[k]*h);
                return add([d(0),d(1),d(2)],[0,1,2].map(k=>U[k]*1.1+(X[k]*e+Z[k]*f)*.8),x+s/2+cos(a+turn)*tex*s*.49,y+s/2+sin(a+turn)*tex*s*.49);};
            const mid=at(0,rings[0][1],0);let last=null;
            for(const [rad,h,tex] of rings.slice(1)){
                const row=Array.from({length:sides},(_,i)=>at(rad,h,i/sides*2*PI,tex));
                for(let i=0;i<sides;i++){const k=(i+1)%sides;if(!last)ix.push(mid,row[k],row[i]);else ix.push(last[i],last[k],row[k],last[i],row[k],row[i]);}
                last=row;
            }
        },
        save(name){
            const b=Buffer.alloc(8+v.length*4+ix.length*2+(ix.length%2?2:0));b.writeUInt32LE(v.length/8,0);b.writeUInt32LE(ix.length,4);
            v.forEach((q,i)=>b.writeFloatLE(q,8+i*4));ix.forEach((q,i)=>b.writeUInt16LE(q,8+v.length*4+i*2));
            fs.writeFileSync(OUT+name+'.mesh',b);console.log(name,ix.length/3,'треугольников');
        }};
}
const spot=(i,n,r)=>{const a=i*2.39996+rnd()*.4,q=r*sqrt((i+.35)/n);return [cos(a)*q,sin(a)*q,a];};
// Роза: круглый куст из веток с листьями и крупные цветы поверх.
{
    seed=353;const leaf=builder(),bloom=builder(),dome=(x,z)=>.47-.62*(x*x+z*z);
    for(let i=0;i<44;i++){
        const [x,z,a]=spot(i,44,.50),low=i%3===2,top=dome(x,z)*(low?.62:1)+rnd()*.05,h=.27+rnd()*.06;
        leaf.card([x*.72,Math.max(0,top-h),z*.72],[x*1.06,top,z*1.06],[cos(a)*.02,.01,sin(a)*.02],h*1.02,a+PI/2+(rnd()-.5)*1.3,[6,30,244,226]);
    }
    for(let i=0;i<4;i++){const [x,z]=spot(i,4,.2);leaf.stem([x*.4,0,z*.4],[x,.27,z],.008);}
    const colors=[0,1,3,1,0,3,2,1,0,1,3,2,0];
    for(let i=0;i<13;i++){
        const [x,z]=spot(i,13,.45),y=dome(x,z)+.035+rnd()*.05,r=.058+rnd()*.022;
        leaf.stem([x*.8,y-.17,z*.8],[x,y-.01,z],.004);
        bloom.head([x,y,z],r,[x*1.25,z*1.25],rnd()*6,[128*colors[i],256,128],[[0,.46],[.46,.50],[.84,.26],[1,-.10,.93],[.62,-.62,.99]],8);
    }
    leaf.save('rose-leaf');bloom.save('rose-petal');
}
// Лаванда: серебристая подушка и густые колоски, каждый — две карточки крест-накрест.
{
    seed=648;const leaf=builder(),bloom=builder();
    for(let i=0;i<30;i++){
        const [x,z,a]=spot(i,30,.34),h=.31+rnd()*.10;
        leaf.card([x*.5,0,z*.5],[x*1.35,h*(1-.5*hypot(x,z)),z*1.35],[0,.02,0],.17,a+PI/2+(rnd()-.5)*1.1,[384,14,128,242]);
    }
    for(let i=0;i<46;i++){
        const [x,z,a]=spot(i,46,.38),d=hypot(x,z),h=.56-.40*d*d-.08*d+(rnd()-.5)*.13,tip=[x*1.16+(rnd()-.5)*.05,h,z*1.16+(rnd()-.5)*.05],root=[x*.45,.06,z*.45],k=rnd()*3;
        for(const q of [0,PI/2])bloom.card(root,tip,[-cos(a)*.015,.015,-sin(a)*.015],.084,k+q,[258+64*(i%2),4,60,252]);
    }
    leaf.save('lavender-leaf');bloom.save('lavender-petal');
}
// Луговые: ромашки, немного синих, розовых и жёлтых, внизу перистая зелень.
{
    seed=182;const leaf=builder(),bloom=builder();
    for(let i=0;i<34;i++){
        const [x,z,a]=spot(i,34,.46),h=.21+rnd()*.10;
        leaf.card([x*.85,0,z*.85],[x*1.12,h,z*1.12],[0,.01,0],h*1.12,a+PI/2+(rnd()-.5)*1.6,[514,26,252,230]);
    }
    const kinds=[0,0,1,0,3,0,0,2,1,0];
    for(let i=0;i<30;i++){
        const [x,z]=spot(i,30,.47),k=kinds[i%10],h=.27+rnd()*.17,r=k===2?.036:.046+rnd()*.012,lean=[(rnd()-.5)*.5+x*.6,(rnd()-.5)*.5+z*.6+.12];
        leaf.stem([x*.9,.04,z*.9],[x,h-.004,z],.0036);
        bloom.head([x,h,z],r,lean,rnd()*6,[512+128*k,256,128],k===2?[[0,.35],[.6,.28],[1,-.1]]:[[0,.13],[.26,.10],[1,.02+rnd()*.12]],8);
    }
    leaf.save('meadow-leaf');bloom.save('meadow-petal');
}
// Луковичные: готовые модели (src/, см. CREDITS.md) упрощены вдвое и посажены вдвое гуще — столько же
// треугольников на клетку, а земля больше не просвечивает; под ними пучки листьев (base).
(async()=>{
    const {MeshoptSimplifier:M}=await import('meshoptimizer');await M.ready;
    const read=n=>{const b=fs.readFileSync(path.join(__dirname,'src',n+'.mesh')),c=b.readUInt32LE(0),k=b.readUInt32LE(4);
        return {v:Array.from({length:c*8},(_,i)=>b.readFloatLE(8+i*4)),ix:Array.from({length:k},(_,i)=>b.readUInt16LE(8+c*32+i*2))};};
    const beds={tulip:{scale:.92,box:[2,386,252,126],h:.25,n:16},narcissus:{scale:1,box:[258,386,252,126],h:.29,n:18},
        anemone:{scale:1.12,box:[514,386,252,126],h:.17,n:22},ranunculus:{scale:1.05,box:[514,386,252,126],h:.19,n:22}};
    for(const [name,o] of Object.entries(beds)){
        seed=name.length*77;
        for(const part of ['leaf','petal']){
            const m=read(name+'-'+part),pos=new Float32Array(m.v.length/8*3),side=new Float32Array(m.v.length/8*5);
            for(let i=0;i<pos.length/3;i++){pos.set(m.v.slice(i*8,i*8+3),i*3);side.set(m.v.slice(i*8+3,i*8+8),i*5);}
            const [ix]=M.simplifyWithAttributes(new Uint32Array(m.ix),pos,3,side,5,[.4,.4,.4,2,2],null,Math.floor(m.ix.length*(part==='leaf'?.35:.5)/3)*3,part==='leaf'?.08:.012,[]);
            // Лепестки не должны пропасть при упрощении (у анемонов они отдельные): сверяем площадь.
            const area=list=>{let s=0;for(let i=0;i<list.length;i+=3){const [a,b,c]=[0,1,2].map(k=>pos.subarray(list[i+k]*3,list[i+k]*3+3)),u=[0,1,2].map(k=>b[k]-a[k]),w=[0,1,2].map(k=>c[k]-a[k]);
                s+=hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]);}return s;};
            if(part==='petal'&&area(ix)<.85*area(m.ix))throw new Error(name+': лепестки пропали '+(area(ix)/area(m.ix)).toFixed(2));
            const out=builder();
            // Вторая четвёрка растений — та же, повёрнутая в промежутки и чуть ниже.
            for(const [turn,s,lift] of [[0,1,1],[2.25,.93,.86]]){
                const map=new Map(),c=cos(turn),q=sin(turn),k=o.scale;
                for(const i of ix){
                    if(!map.has(i)){const [x,y,z,a,b,d,u,w]=m.v.slice(i*8,i*8+8);
                        // лепестки светятся одинаково с обеих сторон: нормаль тянется вверх
                        const soft=part==='petal'?.8:.35,sx=x*s*k*(k>1?1/k*1.04:1),sz=z*s*k*(k>1?1/k*1.04:1);
                        const N=[a*c+d*q,b+soft,-a*q+d*c],l=hypot(...N)||1;out.v.push(sx*c+sz*q,y*lift*k,-sx*q+sz*c,N[0]/l,N[1]/l,N[2]/l,u,w);map.set(i,out.v.length/8-1);}
                    out.ix.push(map.get(i));
                }
            }
            out.save(name+'-'+part);
        }
        const base=builder();
        for(let i=0;i<o.n;i++){const [x,z,a]=spot(i,o.n,.46),h=o.h*(.8+.4*rnd());
            base.card([x*.92,0,z*.92],[x*1.08,h,z*1.08],[0,.01,0],h*1.75,a+PI/2+(rnd()-.5)*1.8,o.box);}
        base.save(name+'-base');
    }
})();
