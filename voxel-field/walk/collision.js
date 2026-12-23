'use strict';

// Общие столкновения: всё, сквозь что не пройти (стены, мебель, деревья, камни,
// курятник, забор, дома города, фонари, скамейки…), собирается в простые фигуры:
// круги и прямоугольники (их можно повернуть). Каждый «источник» сам говорит,
// какие фигуры у него есть рядом. Здесь одна общая логика:
//  - move()  — сделать маленький шаг и вытолкнуть из всех фигур сразу (персонаж
//              скользит вдоль препятствия, а не застревает между двумя);
//  - free()  — свободно ли место;
//  - route() — обход препятствий, когда идёшь по нажатию (поиск пути по сетке).
// Добавить новый вид препятствий: collision.add((x0,z0,x1,z1,out)=>{ out.push(...) }).
//   круг:          {x,z,r}
//   прямоугольник: {x,z,hw,hd,rot}  (половины ширины/глубины, поворот как у rotation.y)
//   tag — что угодно, вернётся в move().hit (например, чтобы потрясти дерево).
function createCollision(){
    const sources=[];
    const BODY=.26;            // «толщина» персонажа: радиус вокруг центра
    function add(fn){sources.push(fn);return fn;}
    function gather(x0,z0,x1,z1){
        const out=[];
        for(const fn of sources){try{fn(x0,z0,x1,z1,out);}catch(e){console.warn('collision',e);}}
        for(const s of out)if(s.hw!==undefined&&s.c===undefined){const r=s.rot||0;s.c=Math.cos(r);s.s=Math.sin(r);}
        return out;
    }
    // Сколько и куда вытолкнуть точку (x,z) радиуса r из фигуры; null — не задевает.
    function push(s,x,z,r){
        if(s.r!==undefined){
            const dx=x-s.x,dz=z-s.z,d=Math.hypot(dx,dz),need=s.r+r;
            if(d>=need)return null;
            if(d<1e-6)return {x:need,z:0,depth:need};
            return {x:dx/d*(need-d),z:dz/d*(need-d),depth:need-d};
        }
        // в осях прямоугольника (rotation.y: локальный x → (cos,−sin), локальный z → (sin,cos))
        const dx=x-s.x,dz=z-s.z,lx=dx*s.c-dz*s.s,lz=dx*s.s+dz*s.c;
        const cx=Math.max(-s.hw,Math.min(s.hw,lx)),cz=Math.max(-s.hd,Math.min(s.hd,lz));
        let ox=lx-cx,oz=lz-cz,d=Math.hypot(ox,oz),px,pz,depth;
        if(d>=r)return null;
        if(d>1e-6){px=ox/d*(r-d);pz=oz/d*(r-d);depth=r-d;}
        else{ // центр внутри: наружу через ближайшую сторону
            const ex=s.hw-Math.abs(lx),ez=s.hd-Math.abs(lz);
            if(ex<ez){px=(Math.sign(lx)||1)*(ex+r);pz=0;depth=ex+r;}else{px=0;pz=(Math.sign(lz)||1)*(ez+r);depth=ez+r;}
        }
        return {x:px*s.c+pz*s.s,z:-px*s.s+pz*s.c,depth};
    }
    function hits(shapes,x,z,r){for(const s of shapes)if(push(s,x,z,r))return s;return null;}
    // Один короткий шаг (до ~0.2 м) от (oldX,oldZ) к (x,z).
    function move(oldX,oldZ,x,z,r=BODY){
        const pad=r+.8,shapes=gather(Math.min(oldX,x)-pad,Math.min(oldZ,z)-pad,Math.max(oldX,x)+pad,Math.max(oldZ,z)+pad);
        if(!shapes.length)return {x,z,hit:null};
        let hit=null;
        const mx=x-oldX,mz=z-oldZ,ml=Math.hypot(mx,mz);
        for(let pass=0;pass<5;pass++){
            let moved=false;
            for(const s of shapes){
                const p=push(s,x,z,r);if(!p)continue;
                let px=p.x,pz=p.z;
                // Упёрся прямо «в лоб» в круглое (ствол, фонарь): чуть в сторону,
                // чтобы обойти, а не стоять на месте.
                if(s.r!==undefined&&ml>1e-6&&pass===0){
                    const pl=Math.hypot(px,pz)||1,head=-(px*mx+pz*mz)/(pl*ml);
                    if(head>.97){const side=(mx*(s.z-oldZ)-mz*(s.x-oldX))>0?-1:1;px+=-mz/ml*side*ml*.6;pz+=mx/ml*side*ml*.6;}
                }
                x+=px;z+=pz;moved=true;if(s.tag!==undefined&&hit===null)hit=s.tag;
            }
            if(!moved)break;
        }
        // Если вытолкнуть так и не вышло (зажат между фигурами) — остаться на месте.
        if(hits(shapes,x,z,r*.9)&&!hits(shapes,oldX,oldZ,r*.9))return {x:oldX,z:oldZ,hit};
        return {x,z,hit};
    }
    // Упёрся почти «в лоб» в косяк двери или угол дома, а проход совсем рядом (до 0,45 м):
    // подсказываем короткий шаг вбок, чтобы пройти, а не стоять у стены.
    // (ux,uz) — куда идёт житель, length — длина шага. null — обойти сбоку нечего.
    const SLIP=.45,AHEAD=.4;
    function slip(x,z,ux,uz,length,r=BODY){
        const pad=r+SLIP+AHEAD+.8,shapes=gather(x-pad,z-pad,x+pad,z+pad);
        for(let off=.05;off<=SLIP+1e-6;off+=.05)for(const side of [1,-1]){
            const sx=-uz*side,sz=ux*side,tx=x+sx*off,tz=z+sz*off;
            // сбоку свободно по всей дорожке, и оттуда можно идти вперёд
            if(!clearLine(shapes,x,z,tx,tz,r-.02)||!clearLine(shapes,tx,tz,tx+ux*AHEAD,tz+uz*AHEAD,r))continue;
            const step=Math.min(off,length*.8);
            return {x:x+sx*step,z:z+sz*step};
        }
        return null;
    }
    function free(x,z,r=BODY){return !hits(gather(x-r-.8,z-r-.8,x+r+.8,z+r+.8),x,z,r);}

    // Для работы у грядки нужна стойка шириной с персонажа и свободный
    // проход для лопаты или лейки до земли. Список препятствий общий.
    function clearReach(x,z,tx,tz){
        const pad=BODY+.8;
        const shapes=gather(Math.min(x,tx)-pad,Math.min(z,tz)-pad,Math.max(x,tx)+pad,Math.max(z,tz)+pad);
        return !hits(shapes,x,z,BODY+.015)&&clearLine(shapes,x,z,tx,tz,.065);
    }

    // Луч для уже выбранной стойки. Сама мебель, к которой тянутся
    // (или на которой сидят), не должна заслонять собственную точку хвата.
    function clearInteraction(x,z,tx,tz,targets=[]){
        const pad=.8;
        const shapes=gather(Math.min(x,tx)-pad,Math.min(z,tz)-pad,Math.max(x,tx)+pad,Math.max(z,tz)+pad);
        const blockers=shapes.filter(s=>!targets.some(t=>t&&(t.obstacle===s||s.tag==='furniture'&&t.x===s.x&&t.z===s.z)));
        return clearLine(blockers,x,z,tx,tz,.055);
    }

    // ---------- обход по нажатию ----------
    // Сетка 0,25 м вокруг пути; клетка занята, если персонаж в ней задевает фигуру.
    const CELL=.25;
    function clearLine(shapes,ax,az,bx,bz,r){
        const n=Math.ceil(Math.hypot(bx-ax,bz-az)/.1);
        for(let i=1;i<=n;i++){const t=i/n;if(hits(shapes,ax+(bx-ax)*t,az+(bz-az)*t,r))return false;}
        return true;
    }
    // Нет ли между двумя точками стены дома (мебель не считается).
    const noWall=(ax,az,bx,bz)=>clearLine(gather(Math.min(ax,bx)-1,Math.min(az,bz)-1,Math.max(ax,bx)+1,Math.max(az,bz)+1).filter(s=>s.wall),ax,az,bx,bz,.05);
    // Корзины по 1 м для поиска пути: клетке сетки достаточно проверить фигуры,
    // которые до неё дотягиваются (радиус фигуры + r), а не все фигуры квартала.
    // Ответ тот же самый (тот же push), только без лишних проверок: в городе
    // сотни фигур, и указатель к цели задания стоил 50–130 мс на кадр.
    const tuning={binMin:24};
    function shapeBins(shapes,x0,z0,x1,z1,r){
        if(shapes.length<tuning.binMin)return null;
        const B=1,bw=Math.max(1,Math.ceil((x1-x0)/B)),bh=Math.max(1,Math.ceil((z1-z0)/B));
        const bins=new Array(bw*bh),always=[];
        for(let n=0;n<shapes.length;n++){
            const s=shapes[n];
            const ext=(s.r!==undefined?s.r:s.hw!==undefined?Math.hypot(s.hw,s.hd||0):NaN)+r+.01;
            if(!Number.isFinite(ext)||!Number.isFinite(s.x)||!Number.isFinite(s.z)){always.push(n);continue;}
            const ia=Math.max(0,Math.floor((s.x-ext-x0)/B)),ib=Math.min(bw-1,Math.floor((s.x+ext-x0)/B));
            const ja=Math.max(0,Math.floor((s.z-ext-z0)/B)),jb=Math.min(bh-1,Math.floor((s.z+ext-z0)/B));
            for(let j=ja;j<=jb;j++)for(let i=ia;i<=ib;i++){const k=i+j*bw;(bins[k]||(bins[k]=[])).push(n);}
        }
        // фигуры «на всякий случай» (без понятного размера) проверяются везде, порядок прежний
        const merged=new Map(),none=always.map(n=>shapes[n]);
        return (x,z)=>{
            const i=Math.floor((x-x0)/B),j=Math.floor((z-z0)/B);
            if(i<0||j<0||i>=bw||j>=bh)return shapes;
            const k=i+j*bw;let list=merged.get(k);
            if(!list){
                const own=bins[k];
                list=!own?none:!always.length?own.map(n=>shapes[n]):[...own,...always].sort((a,b)=>a-b).map(n=>shapes[n]);
                merged.set(k,list);
            }
            return list;
        };
    }
    // У маршрута всегда есть конечная точка. При касании препятствия
    // подходим к нему с текущей стороны, не целимся внутрь него.
    function route(fromX,fromZ,toX,toZ,r=BODY){
        const far=Math.hypot(toX-fromX,toZ-fromZ);
        if(far<1e-6||far>60)return [{x:toX,z:toZ}];
        const margin=Math.min(8,2+far*.5);
        const x0=Math.min(fromX,toX)-margin,z0=Math.min(fromZ,toZ)-margin,x1=Math.max(fromX,toX)+margin,z1=Math.max(fromZ,toZ)+margin;
        const shapes=gather(x0-1,z0-1,x1+1,z1+1);
        if(!shapes.length)return [{x:toX,z:toZ}];
        const near=shapeBins(shapes,x0-1,z0-1,x1+1,z1+1,r);
        const blocked=near?(x,z)=>hits(near(x,z),x,z,r):(x,z)=>hits(shapes,x,z,r);
        const clear=(ax,az,bx,bz)=>{
            const n=Math.ceil(Math.hypot(bx-ax,bz-az)/.1);
            for(let i=1;i<=n;i++){const t=i/n;if(blocked(ax+(bx-ax)*t,az+(bz-az)*t))return false;}
            return true;
        };
        // Use the same body radius as move(), including at a narrow doorway.
        // Back out of a blocked endpoint along the approach, within the same
        // two-metre search radius used by the grid below.
        let obstacle=hits(shapes,toX,toZ,r);
        if(obstacle){
            const ux=(fromX-toX)/far,uz=(fromZ-toZ)/far;
            let d=0,x=toX,z=toZ;
            while(obstacle){
                // The penetration depth is a lower bound on the distance to freedom.
                d+=Math.max(.025,push(obstacle,x,z,r).depth+.001);
                if(d>=far)return [{x:fromX,z:fromZ}];
                if(d>2)break;
                x=toX+ux*d;z=toZ+uz*d;
                obstacle=hits(shapes,x,z,r);
            }
            if(!obstacle){toX=x;toZ=z;}
        }
        if(clear(fromX,fromZ,toX,toZ))return [{x:toX,z:toZ}];
        const W=Math.ceil((x1-x0)/CELL)+1,H=Math.ceil((z1-z0)/CELL)+1,N=W*H;
        const state=new Int8Array(N);              // 0 — не проверено, 1 — свободно, 2 — занято
        const cellFree=i=>{if(!state[i]){const cx=x0+(i%W)*CELL,cz=z0+Math.floor(i/W)*CELL;state[i]=blocked(cx,cz)?2:1;}return state[i]===1;};
        const idx=(x,z)=>Math.max(0,Math.min(W-1,Math.round((x-x0)/CELL)))+Math.max(0,Math.min(H-1,Math.round((z-z0)/CELL)))*W;
        const start=idx(fromX,fromZ);
        // цель внутри препятствия (например, у ствола) — идём к ближайшей свободной клетке
        let goal=idx(toX,toZ);
        if(!cellFree(goal)){
            let best=-1,bd=Infinity;const gx=goal%W,gz=Math.floor(goal/W);
            for(let dz=-8;dz<=8;dz++)for(let dx=-8;dx<=8;dx++){
                const x=gx+dx,z=gz+dz;if(x<0||z<0||x>=W||z>=H)continue;
                const i=x+z*W,d=dx*dx+dz*dz;if(d<bd&&cellFree(i)){bd=d;best=i;}
            }
            if(best<0)return [{x:toX,z:toZ}];goal=best;
        }
        // У самого края препятствия ближайшая свободная ячейка может
        // совпадать со стартом. Движению всё равно нужна точка назначения.
        if(goal===start)return [{x:toX,z:toZ}];
        state[start]=1;
        const g=new Float32Array(N).fill(Infinity),came=new Int32Array(N).fill(-1),closed=new Uint8Array(N);
        const gx=goal%W,gz=Math.floor(goal/W);
        const h=i=>{const dx=Math.abs(i%W-gx),dz=Math.abs(Math.floor(i/W)-gz);return Math.max(dx,dz)+.414*Math.min(dx,dz);};
        // простая двоичная куча
        const heap=[],fs=[];
        const pushH=(i,f)=>{heap.push(i);fs.push(f);let k=heap.length-1;while(k>0){const p=(k-1)>>1;if(fs[p]<=fs[k])break;[heap[p],heap[k]]=[heap[k],heap[p]];[fs[p],fs[k]]=[fs[k],fs[p]];k=p;}};
        const popH=()=>{const top=heap[0],li=heap.pop(),lf=fs.pop();if(heap.length){heap[0]=li;fs[0]=lf;let k=0;for(;;){const a=2*k+1,b=a+1;let m=k;if(a<heap.length&&fs[a]<fs[m])m=a;if(b<heap.length&&fs[b]<fs[m])m=b;if(m===k)break;[heap[m],heap[k]]=[heap[k],heap[m]];[fs[m],fs[k]]=[fs[k],fs[m]];k=m;}}return top;};
        g[start]=0;pushH(start,h(start));
        let found=false,budget=24000;
        while(heap.length&&budget-->0){
            const i=popH();if(closed[i])continue;closed[i]=1;
            if(i===goal){found=true;break;}
            const x=i%W,z=Math.floor(i/W);
            for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
                if(!dx&&!dz)continue;const nx=x+dx,nz=z+dz;if(nx<0||nz<0||nx>=W||nz>=H)continue;
                const j=nx+nz*W;if(closed[j]||!cellFree(j))continue;
                if(dx&&dz&&(!cellFree(x+dx+z*W)||!cellFree(x+nz*W)))continue;   // не срезать углы
                const ng=g[i]+(dx&&dz?1.414:1);
                if(ng<g[j]){g[j]=ng;came[j]=i;pushH(j,ng+h(j));}
            }
        }
        if(!found)return [{x:toX,z:toZ}];
        const cells=[];for(let i=goal;i!==-1&&i!==start;i=came[i])cells.push(i);cells.reverse();
        const pts=cells.map(i=>({x:x0+(i%W)*CELL,z:z0+Math.floor(i/W)*CELL}));
        // The closest free cell can be the start itself. An empty list would
        // leave the walking controller with no first waypoint.
        if(!pts.length)return [{x:fromX,z:fromZ}];
        if(!obstacle)pts[pts.length-1]={x:toX,z:toZ};
        // выпрямить: пропускать точки, если до следующей видно напрямую
        const out=[];let ax=fromX,az=fromZ,k=0;
        while(k<pts.length){
            let j=pts.length-1;
            while(j>k&&!clear(ax,az,pts[j].x,pts[j].z))j--;
            out.push(pts[j]);ax=pts[j].x;az=pts[j].z;k=j+1;
        }
        return out;
    }
    return {add,gather,move,slip,free,clearReach,clearInteraction,noWall,route,tuning,body:BODY,shapes:gather};
}
