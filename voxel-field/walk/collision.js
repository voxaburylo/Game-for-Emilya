'use strict';

// The cutaway view and previews only change rendering. A placed door keeps
// both jambs solid, including the outer ends of a double doorway.
function cottageWalls(earth,furniture){
    return (x0,z0,x1,z1,out)=>{
        for(const [key,w] of earth.walls){
            const b=wallBounds(w);
            if(b.x+.6<x0||b.x-.6>x1||b.z+.6<z0||b.z-.6>z1)continue;
            const door=furniture.doorAt(key);
            if(!door){
                out.push({x:b.x,z:b.z,hw:b.width/2,hd:b.depth/2,wall:true});
                continue;
            }
            const along=w.axis==='x',offset=along?b.x-door.x:b.z-door.z;
            for(const side of [-1,1]){
                if(side*offset<-.01)continue;
                out.push({wall:true,x:b.x+(along?side*.45:0),z:b.z+(along?0:side*.45),
                    hw:along?.05:.08,hd:along?.08:.05});
            }
        }
    };
}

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
    // Short, scripted transitions (getting up from a chair, stepping onto
    // a foundation) may legitimately overlap furniture but never a wall.
    function clearWalls(a,b,r=.04){
        const shapes=gather(Math.min(a.x,b.x)-r,Math.min(a.z,b.z)-r,
            Math.max(a.x,b.x)+r,Math.max(a.z,b.z)+r).filter(s=>s.wall);
        return !shapes.length||clearLine(shapes,a.x,a.z,b.x,b.z,r);
    }
    // A save or a furniture edit can put the walker inside a chair. Eject
    // towards a free point on the original side, never through the building.
    function recover(ax,az,r){
        const shapes=gather(ax-3,az-3,ax+3,az+3),walls=shapes.filter(s=>s.wall);
        for(let i=1;i<=15;i++)for(let j=0;j<16;j++){
            const x=ax+i*.15*Math.cos(j*Math.PI/8),z=az+i*.15*Math.sin(j*Math.PI/8);
            if(!hits(shapes,x,z,r)&&clearLine(walls,ax,az,x,z,.04))return {x,z};
        }
        return {x:ax,z:az};
    }
    // Один короткий шаг (до ~0.2 м) от (oldX,oldZ) к (x,z).
    function move(oldX,oldZ,x,z,r=BODY){
        const pad=r+.8,shapes=gather(Math.min(oldX,x)-pad,Math.min(oldZ,z)-pad,Math.max(oldX,x)+pad,Math.max(oldZ,z)+pad);
        if(!shapes.length)return {x,z,hit:null};
        const distance=Math.hypot(x-oldX,z-oldZ);
        const n=Math.ceil(distance/Math.max(.02,Math.min(.2,r)));
        if(n<=1)return resolve(shapes,oldX,oldZ,x,z,r);
        // Каждый отрезок начинается в точке после коррекции предыдущего.
        const dx=(x-oldX)/n,dz=(z-oldZ)/n;
        let hit=null;
        for(let i=0;i<n;i++){
            const next=resolve(shapes,oldX,oldZ,oldX+dx,oldZ+dz,r);
            hit??=next.hit;
            if(next.x===oldX&&next.z===oldZ)break;
            oldX=next.x;oldZ=next.z;
        }
        return {x:oldX,z:oldZ,hit};
    }
    function resolve(shapes,oldX,oldZ,x,z,r){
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
        // Corrections from another solid can be far larger than the step.
        // A clear endpoint alone does not mean the intervening wall was clear.
        if(Math.hypot(x-oldX,z-oldZ)>r&&shapes.some(s=>s.wall)&&
            !clearLine(shapes.filter(s=>s.wall),oldX,oldZ,x,z,.04)){
            const safe=hits(shapes,oldX,oldZ,r*.9)?recover(oldX,oldZ,r):{x:oldX,z:oldZ};
            return {...safe,hit};
        }
        // Если вытолкнуть так и не вышло (зажат между фигурами) — остаться на месте.
        if(hits(shapes,x,z,r*.9)&&!hits(shapes,oldX,oldZ,r*.9))return {x:oldX,z:oldZ,hit};
        return {x,z,hit};
    }
    function free(x,z,r=BODY){return !hits(gather(x-r-.8,z-r-.8,x+r+.8,z+r+.8),x,z,r);}

    // ---------- обход по нажатию ----------
    // Сетка 0,25 м вокруг пути; клетка занята, если персонаж в ней задевает фигуру.
    const CELL=.25;
    function clearLine(shapes,ax,az,bx,bz,r){
        const n=Math.ceil(Math.hypot(bx-ax,bz-az)/.1);
        for(let i=1;i<=n;i++){const t=i/n;if(hits(shapes,ax+(bx-ax)*t,az+(bz-az)*t,r))return false;}
        return true;
    }
    // Возвращает список точек (без начальной), последняя — цель или ближайшая свободная клетка.
    // Если прямо пройти можно — просто [цель]. Если пути нет — тоже [цель] (как раньше).
    function route(fromX,fromZ,toX,toZ,r=BODY){
        const far=Math.hypot(toX-fromX,toZ-fromZ);
        if(far<.05||far>60)return [{x:toX,z:toZ}];
        // A click just across a wall may need a detour to a distant door.
        const margin=Math.min(8,4+far*.5);
        const x0=Math.min(fromX,toX)-margin,z0=Math.min(fromZ,toZ)-margin,x1=Math.max(fromX,toX)+margin,z1=Math.max(fromZ,toZ)+margin;
        const shapes=gather(x0-1,z0-1,x1+1,z1+1);
        const rr=r;
        if(!shapes.length||clearLine(shapes,fromX,fromZ,toX,toZ,rr))return [{x:toX,z:toZ}];
        const W=Math.ceil((x1-x0)/CELL)+1,H=Math.ceil((z1-z0)/CELL)+1,N=W*H;
        const state=new Int8Array(N);              // 0 — не проверено, 1 — свободно, 2 — занято
        const cellFree=i=>{if(!state[i]){const cx=x0+(i%W)*CELL,cz=z0+Math.floor(i/W)*CELL;state[i]=hits(shapes,cx,cz,rr)?2:1;}return state[i]===1;};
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
        // Do not put a blocked destination back into the route. When the
        // nearest free cell is the start, the caller still needs a waypoint.
        if(!pts.length)return [{x:fromX,z:fromZ}];
        const end=pts[pts.length-1];
        if(clearLine(shapes,end.x,end.z,toX,toZ,rr))pts.push({x:toX,z:toZ});
        // выпрямить: пропускать точки, если до следующей видно напрямую
        const out=[];let ax=fromX,az=fromZ,k=0;
        while(k<pts.length){
            let j=pts.length-1;
            while(j>k&&!clearLine(shapes,ax,az,pts[j].x,pts[j].z,rr))j--;
            out.push(pts[j]);ax=pts[j].x;az=pts[j].z;k=j+1;
        }
        return out;
    }
    return {add,gather,move,free,clearWalls,route,body:BODY,shapes:gather};
}
