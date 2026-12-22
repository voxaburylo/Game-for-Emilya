'use strict';
// Дальняя дорога для пешехода-ребёнка (school.js отправляет его в школу за реку).
// collision.route ищет обход только вблизи и ничего не знает о воде: на 60 м и дальше
// он отдаёт прямую — по дну реки. Здесь путь собирается по дорогам и мостам игры:
// точки дорог — узлы, кратчайший путь — алгоритм Дейкстры. Между соседними точками
// (не дальше 25 м) препятствия по-прежнему обходит collision.route.
//   way(from,to) → [{x,z}…] или null, если дорога не нужна (близко и сухо) или её нет.
function createRoadWay({lines,wet}){
    const STEP=6,JOIN=8,NEAR=60,LEG=24;
    const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    function dry(a,b){
        const n=Math.ceil(gap(a,b));
        for(let i=1;i<n;i++)if(wet(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return false;
        return true;
    }
    let nodes=[],links=[],key='';
    function build(){
        const list=lines().filter(l=>l.length>1);
        // Дороги города меняются в редакторе 🛠: строим заново, только когда список другой.
        const sign=list.map(l=>l.length+':'+Math.round(l[0].x)+','+Math.round(l[0].z)).join('|');
        if(sign===key)return;
        key=sign;nodes=[];links=[];
        const link=(i,j)=>{const d=gap(nodes[i],nodes[j]);links[i].push([j,d]);links[j].push([i,d]);};
        list.forEach((l,road)=>{
            let last=null;
            l.forEach((p,i)=>{
                if(last&&i<l.length-1&&!!p.bridge===!!last.bridge&&gap(p,last)<STEP)return;
                nodes.push({x:p.x,z:p.z,bridge:!!p.bridge,road});links.push([]);
                if(last)link(nodes.length-2,nodes.length-1);
                last=p;
            });
        });
        for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)
            if(nodes[i].road!==nodes[j].road&&gap(nodes[i],nodes[j])<JOIN&&dry(nodes[i],nodes[j]))link(i,j);
    }
    function way(from,to){
        const straight=dry(from,to);
        if(straight&&gap(from,to)<NEAR)return null;
        build();
        if(!nodes.length)return null;
        // Дойти до дороги можно к любой её сухой точке рядом; идти напрямик чуть «дороже», чем по дороге.
        const reach=p=>{
            const near=nodes.map((n,i)=>[i,gap(n,p)*1.25]).sort((a,b)=>a[1]-b[1]);
            const ok=near.slice(0,40).filter(([i])=>dry(p,nodes[i]));
            return new Map(ok);
        };
        const start=reach(from),end=reach(to);
        const cost=new Float64Array(nodes.length).fill(Infinity),prev=new Int32Array(nodes.length).fill(-1),done=new Uint8Array(nodes.length);
        for(const [i,d] of start)cost[i]=d;
        for(;;){
            let at=-1;
            for(let i=0;i<nodes.length;i++)if(!done[i]&&cost[i]<Infinity&&(at<0||cost[i]<cost[at]))at=i;
            if(at<0)break;
            done[at]=1;
            for(const [j,d] of links[at])if(cost[at]+d<cost[j]){cost[j]=cost[at]+d;prev[j]=at;}
        }
        let best=-1,total=Infinity;
        for(const [i,d] of end)if(cost[i]+d<total){total=cost[i]+d;best=i;}
        if(best<0||straight&&gap(from,to)*1.25<=total)return straight?split([from,{x:to.x,z:to.z}]):null;
        const path=[];
        for(let i=best;i>=0;i=prev[i])path.unshift({x:nodes[i].x,z:nodes[i].z,bridge:nodes[i].bridge});
        return split([from,...path,{x:to.x,z:to.z}]);
    }
    // Редкие точки: прямые куски складываем, длинные делим, чтобы обход искался коротко.
    function split(pts){
        const out=[];let a=pts[0];
        for(let i=1;i<pts.length;i++){
            const p=pts[i],next=pts[i+1];
            if(next){
                const ax=p.x-a.x,az=p.z-a.z,bx=next.x-p.x,bz=next.z-p.z,l=Math.hypot(ax,az)*Math.hypot(bx,bz)||1;
                if((ax*bx+az*bz)/l>.995&&gap(a,next)<=LEG&&!p.bridge)continue;
            }
            const n=Math.ceil(gap(a,p)/LEG);
            for(let k=1;k<=n;k++)out.push({x:a.x+(p.x-a.x)*k/n,z:a.z+(p.z-a.z)*k/n});
            a=p;
        }
        return out;
    }
    return {way,dry};
}
