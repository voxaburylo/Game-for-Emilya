'use strict';
// Пыль из-под колёс на грунтовке и дым от шин в заносе (автодром, 22.12.2026).
// Один объект и один вызов отрисовки на все машины: точки, у каждой свой размер и прозрачность.
//   puffs.emit(x,y,z,{vx,vz,size,life,alpha,tone}) — клуб; puffs.wheels(car…) — из-под задних колёс.
function createRacePuffs(T,root,ground,count=64){
    const pos=new Float32Array(count*3),col=new Float32Array(count*4),size=new Float32Array(count);
    const pool=Array.from({length:count},()=>({age:1,life:0}));
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(pos,3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('color',new T.BufferAttribute(col,4).setUsage(T.DynamicDrawUsage));
    g.setAttribute('puff',new T.BufferAttribute(size,1).setUsage(T.DynamicDrawUsage));
    const c=document.createElement('canvas');c.width=c.height=64;
    const d=c.getContext('2d');
    // Рваный клуб: несколько мягких пятен вместо ровного кружка.
    for(const [x,y,r,a] of [[32,32,30,.5],[22,26,18,.35],[42,28,17,.35],[30,42,18,.35]]){
        const q=d.createRadialGradient(x,y,0,x,y,r);
        q?.addColorStop?.(0,'rgba(255,255,255,'+a+')');q?.addColorStop?.(1,'rgba(255,255,255,0)');
        d.fillStyle=q;d.fillRect(0,0,64,64);
    }
    const m=new T.PointsMaterial({map:new T.CanvasTexture(c),vertexColors:true,transparent:true,depthWrite:false,sizeAttenuation:true,size:1});
    m.onBeforeCompile=s=>{s.vertexShader='attribute float puff;\n'+s.vertexShader.replace('gl_PointSize = size;','gl_PointSize = size*puff;');};
    m.customProgramCacheKey=()=>'race-puff';
    const points=new T.Points(g,m);points.name='race-puffs';points.frustumCulled=false;points.visible=false;points.renderOrder=3;
    root.add(points);
    let next=0,awake=false;
    function emit(x,y,z,{vx=0,vz=0,size:s=.6,life=1.1,alpha=.3,tone=[.5,.4,.28]}={}){
        Object.assign(pool[next++%count],{x,y,z,vx,vz,vy:.35+Math.random()*.4,s:s*(.8+Math.random()*.4),life,age:0,alpha,tone});
        awake=true;
    }
    const clocks=new Map();
    // kind: 'dust' на грунте, 'smoke' на асфальте. power 0…1 — сколько летит.
    function wheels(key,{x,z,yaw,v,hw,hd,dt,kind,power,soft=1}){
        if(!(power>.05)){clocks.delete(key);return;}
        const clock=(clocks.get(key)||0)+dt*(3+13*power);
        clocks.set(key,clock%1);
        if(clock<1)return;
        const s=Math.sin(yaw),k=Math.cos(yaw),smoke=kind==='smoke';
        for(const side of [-1,1]){
            const px=x+k*side*hw*.8-s*hd*.72,pz=z-s*side*hw*.8-k*hd*.72;
            emit(px,ground(px,pz)+.22,pz,{vx:s*v*.22+k*side*.5,vz:k*v*.22-s*side*.5,size:smoke?.75:.62,life:smoke?1.5:1.15,
                alpha:(smoke?.36:.44)*power*soft,tone:smoke?[.78,.79,.8]:[.6,.48,.34]});
        }
    }
    function update(dt){
        if(!awake)return;
        let n=0;
        for(const p of pool){
            if(p.age>=p.life)continue;
            p.age+=dt;const f=Math.min(1,p.age/p.life),slow=Math.exp(-1.8*dt);
            p.vx*=slow;p.vz*=slow;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
            pos.set([p.x,p.y+p.s*f*.7,p.z],n*3);
            col.set([p.tone[0],p.tone[1],p.tone[2],p.alpha*Math.min(1,f*7)*(1-f)],n*4);
            size[n++]=p.s*(1+3.2*f);
        }
        awake=points.visible=n>0;g.setDrawRange(0,n);
        for(const a of Object.values(g.attributes))a.needsUpdate=true;
    }
    return {emit,wheels,update,get count(){return g.drawRange.count;}};
}
globalThis.createRacePuffs=createRacePuffs;
