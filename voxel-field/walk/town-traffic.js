'use strict';
// Машины горожан ездят по асфальтовым улицам «Центра» (20.12.2026).
// Каждая машина ездит туда-обратно по своей улице: по правой полосе, в конце улицы разворачивается.
// Перед человеком, другой машиной или машиной игрока плавно тормозит и ждёт (никого не сбивает).
// Модели — те же машины города (city/cars, уже в кэше браузера). На телефоне 2 машины, на ПК 3.
// Машина видна и ездит, только когда игрок ближе 70 м к её улице; дальше — стоит невидимая.
function townTrafficLoop(points,lane=1.55){
    // points — осевая линия улицы. Петля: вперёд по правой полосе, разворот, назад по другой.
    const dir=(a,b)=>{const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;return [dx/l,dz/l];};
    const side=(pts)=>{
        const out=[];
        for(let i=0;i<pts.length;i++){
            const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],[dx,dz]=dir(a,b);
            out.push([pts[i][0]-dz*lane,pts[i][1]+dx*lane]);   // правая сторона: (−dz, dx)
        }
        return out;
    };
    const turn=(end,before)=>{
        // Полукруг вокруг конца улицы от правой полосы к встречной.
        const [dx,dz]=dir(before,end),out=[];
        for(let k=1;k<8;k++){
            const a=Math.PI*k/8,rx=-dz,rz=dx;   // правая нормаль
            out.push([end[0]+dx*Math.sin(a)*lane*1.3+rx*Math.cos(a)*lane,end[1]+dz*Math.sin(a)*lane*1.3+rz*Math.cos(a)*lane]);
        }
        return out;
    };
    const back=[...points].reverse();
    const loop=[...side(points),...turn(points[points.length-1],points[points.length-2]),...side(back),...turn(points[0],points[1])];
    let m=0;
    const pts=loop.map((p,i)=>{if(i)m+=Math.hypot(p[0]-loop[i-1][0],p[1]-loop[i-1][1]);return {x:p[0],z:p[1],m};});
    const total=m+Math.hypot(loop[0][0]-loop[loop.length-1][0],loop[0][1]-loop[loop.length-1][1]);
    function at(s){
        s=((s%total)+total)%total;
        let lo=0,hi=pts.length-1;
        while(lo<hi){const mid=(lo+hi+1)>>1;if(pts[mid].m<=s)lo=mid;else hi=mid-1;}
        const a=pts[lo],b=pts[lo+1]||{...pts[0],m:total},k=(s-a.m)/((b.m-a.m)||1);
        return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,yaw:Math.atan2(b.x-a.x,b.z-a.z)};
    }
    // Насколько круто поворачивает дорога впереди (для торможения в развороте).
    function bend(s,ahead=4){const a=at(s).yaw,b=at(s+ahead).yaw;return Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)));}
    return {at,bend,total,points:pts};
}
// Улицы для машин (асфальт): главная улица, южная улица (x 64) и северная (z −55).
const townTrafficRoutes=[
    {id:'main',pts:[[24,7],[40,7],[60,7],[80,7],[95,6.6]],models:['hatchback','Hybrid']},
    {id:'south',pts:[[64,12],[64,30],[64,50],[64,63]],models:['Hybrid']},
    {id:'north',pts:[[19,-55.2],[35,-55.2],[50,-55.2],[58,-55.2]],models:['hatchback']}
];
function createTownTraffic(THREE,{scene,player,collision,mobile,surface,obstacles,shadow,night=()=>false}){
    if(!THREE.GLTFLoader)return null;
    const loader=new THREE.GLTFLoader(),assets=new Map();
    const wanted=mobile?[['main',0],['south',0]]:[['main',0],['main',.5],['south',0]];
    const cars=wanted.map(([id,phase],i)=>{
        const route=townTrafficRoutes.find(r=>r.id===id),path=townTrafficLoop(route.pts);
        return {id:'traffic-'+i,route,path,s:path.total*phase,v:0,model:route.models[i%route.models.length],mesh:null,hw:1,hd:2.1};
    });
    function asset(name){
        if(!assets.has(name))assets.set(name,(THREE.GLTFLoader.shared?THREE.GLTFLoader.shared('city/cars/'+name+'.glb').then(a=>({...a,scene:a.scene.clone(true)})):loader.loadAsync('city/cars/'+name+'.glb')).then(g=>{
            g.scene.traverse(m=>{if(m.isMesh){m.castShadow=!m.material.transparent;m.receiveShadow=true;}});
            return g.scene;
        }).catch(e=>{console.warn('[traffic]',name,e);assets.delete(name);return null;}));
        return assets.get(name);
    }
    function wake(c){
        if(c.loading)return;
        c.loading=true;
        asset(c.model).then(src=>{
            if(!src){c.loading=false;return;}
            const m=src.clone();m.name=c.id;m.visible=false;
            const box=new THREE.Box3().setFromObject(m);
            c.hw=(box.max.x-box.min.x)/2;c.hd=(box.max.z-box.min.z)/2;
            scene.add(m);c.mesh=m;c.rig=carRig(THREE,c);
        });
    }
    // Машины — твёрдые: житель обходит их, машина игрока в них упирается.
    collision?.add?.((x0,z0,x1,z1,out)=>{
        for(const c of cars){
            if(!c.mesh?.visible)continue;
            for(const k of [-.6,0,.6]){
                const x=c.x+Math.sin(c.yaw)*c.hd*k,z=c.z+Math.cos(c.yaw)*c.hd*k;
                if(x>x0-1.2&&x<x1+1.2&&z>z0-1.2&&z<z1+1.2)out.push({x,z,r:Math.min(1.05,c.hw)});
            }
        }
    });
    const near=(c,p)=>c.path.points.some((q,i)=>i%3===0&&Math.hypot(q.x-p.x,q.z-p.z)<70);
    let check=0;
    function update(dt){
        const p=player.position;
        if((check-=dt)<=0){
            check=1;
            for(const c of cars){c.awake=near(c,p);if(c.awake&&!c.mesh)wake(c);}
        }
        const others=obstacles?.()||[];
        for(const c of cars){
            if(!c.mesh)continue;
            if(!c.awake){c.mesh.visible=false;continue;}
            const here=c.path.at(c.s);
            // Кто впереди на полосе: человек, машина, игрок.
            const fx=Math.sin(here.yaw),fz=Math.cos(here.yaw);
            let gap=Infinity;
            const look=(x,z,width)=>{
                const dx=x-here.x,dz=z-here.z,ahead=dx*fx+dz*fz,lat=Math.abs(dx*fz-dz*fx);
                if(ahead>-.5&&ahead<14&&lat<width)gap=Math.min(gap,ahead-c.hd);
            };
            look(p.x,p.z,c.hw+.75);
            for(const o of others)look(o.x,o.z,c.hw+.7);
            for(const o of cars)if(o!==c&&o.mesh?.visible)look(o.x,o.z,1.9);
            const cruise=c.path.bend(c.s,5)>.6?2.6:mobile?5.5:6.5;
            const want=gap<1.5?0:gap<7?Math.min(cruise,(gap-1.5)*1.2):cruise;
            const braking=want<c.v-.05;
            c.v+=THREE.MathUtils.clamp(want-c.v,-7*dt,2.5*dt);
            if(c.v<.02&&want===0)c.v=0;
            c.s+=c.v*dt;
            const q=c.path.at(c.s),front=c.path.at(c.s+c.hd*.8),rear=c.path.at(c.s-c.hd*.8);
            c.x=q.x;c.z=q.z;
            // Плавный поворот кузова, чтобы на изломах полосы не дёргался.
            const t=Math.atan2(front.x-rear.x,front.z-rear.z);
            const prev=c.yaw??t;
            c.yaw=c.yaw==null?t:c.yaw+Math.atan2(Math.sin(t-c.yaw),Math.cos(t-c.yaw))*Math.min(1,dt*8);
            const yf=surface(front.x,front.z),yr=surface(rear.x,rear.z);
            const m=c.mesh;m.visible=true;
            m.position.set(c.x,(yf+yr)/2+.02,c.z);
            m.rotation.set(0,c.yaw,0);
            m.rotateX(-Math.atan2(yf-yr,c.hd*1.6));
            const steer=THREE.MathUtils.clamp(Math.atan((c.yaw-prev)*c.hd*1.25/Math.max(.01,c.v*dt)),-.51,.51);
            for(const w of c.rig.wheels){
                w.pivot.rotation.order='YXZ';w.pivot.rotation.x+=c.v*dt/w.radius;
                w.pivot.rotation.y=w.front?steer:0;
            }
            const dark=night();
            for(const {end,bulb} of c.rig.lamps){
                bulb.visible=dark||end<0&&braking;
                if(end<0)bulb.material.emissive.setHex(braking?0xff1710:0x801008);
            }
            globalThis.VehicleFinish?.distance(m,p);
        }
    }
    return {update,cars};
}
globalThis.createTownTraffic=createTownTraffic;
