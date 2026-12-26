'use strict';
// Дрифт (23.12.2026): дым из-под задних колёс и чёрные полосы резины на асфальте. Только своя машина (street-cars.js).
// Полосы — одна сетка с кольцевым запасом: старые куски уходят первыми, память не растёт.
// marks.wheel(key,{x,z,yaw,half,dark}) — след колеса, dark 0…1; колесо перестало скользить — marks.lift(key).
// tone — цвет полосы, map — рисунок (прозрачность), плитка tile метров вдоль следа: так же рисуется грязь на асфальте (mud-carry.js).
function createSkidMarks(T,root,ground,count=1200,{tone=[.012,.012,.014],map=null,tile=1.6,name='skid-marks'}={}){
    const pos=new Float32Array(count*12),col=new Float32Array(count*16),index=new Uint16Array(count*6);
    for(let i=0;i<count;i++)index.set([0,1,2,1,3,2].map(k=>k+i*4),i*6);
    const g=new T.BufferGeometry();
    const at=new T.BufferAttribute(pos,3),tint=new T.BufferAttribute(col,4);
    g.setAttribute('position',at);g.setAttribute('color',tint);g.setIndex(new T.BufferAttribute(index,1));g.setDrawRange(0,0);
    const uv=map&&new T.BufferAttribute(new Float32Array(count*8),2);if(uv)g.setAttribute('uv',uv);
    const m=new T.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,
        polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
    const mesh=new T.Mesh(g,m);mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=1;root.add(mesh);
    const last=new Map();let next=0,used=0;
    function wheel(key,{x,z,yaw,half=.1,dark=1}){
        const p=last.get(key),step=p?Math.hypot(x-p.x,z-p.z):0;
        if(p&&step<.22)return;
        // Поперёк пути колеса: боком едущая шина рисует широкую полосу.
        const dx=p&&step<2?(x-p.x)/step:Math.sin(yaw),dz=p&&step<2?(z-p.z)/step:Math.cos(yaw);
        const across=half*(1+.9*Math.abs(Math.sin(yaw)*dz-Math.cos(yaw)*dx));
        const edge=[1,-1].map(s=>{const ex=x+dz*across*s,ez=z-dx*across*s;return [ex,ground(ex,ez)+.06,ez];});
        const now={x,z,edge,s:((p?.s||0)+step/tile)%64,dark:Math.max(0,Math.min(1,dark))*.62};
        last.set(key,now);
        if(!p||step>2){now.dark=0;return;}   // начало полосы — плавно из ничего
        const i=next++%count;used=Math.min(count,used+1);
        pos.set([...p.edge[0],...p.edge[1],...now.edge[0],...now.edge[1]],i*12);
        for(const [k,a] of [p.dark,p.dark,now.dark,now.dark].entries())col.set([...tone,a],i*16+k*4);
        if(uv){const from=p.s,to=from+step/tile;uv.array.set([0,from,1,from,0,to,1,to],i*8);uv.needsUpdate=true;}
        at.needsUpdate=tint.needsUpdate=true;g.setDrawRange(0,used*6);mesh.visible=true;
    }
    return {wheel,lift:key=>last.delete(key),clear(){last.clear();next=used=0;g.setDrawRange(0,0);mesh.visible=false;},mesh,get count(){return used;}};
}
function createDriftFx(T,root,ground,{coarse=false,light=()=>1}={}){
    let puffs=null,marks=null;
    // c — машина, wheels — physics.pose().wheels, half — полширины шины.
    function drive(c,wheels,yaw,half,dt){
        const wx=globalThis.WorldWeather?.uniforms,wet=Math.max(wx?.wxWet.value||0,wx?.wxSnow.value||0);
        const v=Math.abs(c.v||0),way=Math.hypot(c.v||0,v*Math.tan(Math.min(1.2,c.drift||0)));
        let smoke=0;
        for(const [i,w] of wheels.entries()){
            // Скользит ли шина по твёрдому: пробуксовка вдоль или снос вбок.
            const slip=w.contact&&!(w.soft>.12)?Math.hypot(w.slipV||0,w.slipSide||0):0,dark=wet>.3?0:Math.min(1,(slip-1.6)/5);
            if(dark>0){(marks??=createSkidMarks(T,root,ground,coarse?700:1600)).wheel(i,{x:w.x,z:w.z,yaw,half,dark});if(w.driven)smoke=Math.max(smoke,dark);}
            else marks?.lift(i);
        }
        smoke*=Math.min(1,Math.max(0,(c.drift||0)-.12)*3+(way<5?.5:0));
        if(smoke>.05&&!puffs&&typeof createRacePuffs==='function')puffs=createRacePuffs(T,root,ground,coarse?90:200);
        puffs?.wheels('me',{x:c.x,z:c.z,yaw,v:c.v||0,hw:c.hw||.9,hd:c.hd||1.9,dt,kind:'smoke',soft:2.1,power:smoke});
    }
    function update(dt){if(!puffs)return;puffs.light=light();puffs.update(dt);}
    return {drive,update,lift(){for(let i=0;i<4;i++)marks?.lift(i);},get marks(){return marks;},get puffs(){return puffs;}};
}
globalThis.createDriftFx=createDriftFx;globalThis.createSkidMarks=createSkidMarks;
