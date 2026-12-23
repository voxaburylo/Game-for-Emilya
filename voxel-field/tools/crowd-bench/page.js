// Часть стенда, которая живёт на странице: поддельные игроки, замер кадров и памяти.
globalThis.__crowd=(()=>{
    const on={},times=[],net=[],long=[];
    let bots=[],timer=0,recording=false,frozen=false,clock=0;
    const api={on,frames:0,draw:false,every:120};
    // Кадр игры: считаем только её JS, ожидание видеокарты не входит.
    const raf=globalThis.requestAnimationFrame.bind(globalThis);
    let cost=0,left=0;
    globalThis.requestAnimationFrame=fn=>raf(t=>{
        const a=performance.now();
        if(!left++)queueMicrotask(()=>{});
        try{fn(t);}finally{
            const ms=performance.now()-a;api.frames++;
            if(recording&&ms>.3)times.push(ms);
        }
    });
    if(typeof PerformanceObserver!=='undefined')try{new PerformanceObserver(l=>{for(const e of l.getEntries())if(recording)long.push(e.duration);}).observe({entryTypes:['longtask']});}catch{}
    // Команды рисования: программная видеокарта считает кадр секунду, на JS это не должно влиять.
    const GL=WebGL2RenderingContext.prototype,buffers=new Map(),bound=new Map();
    for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements']){
        const f=GL[k];GL[k]=function(...a){if(api.draw||frozen)return f.apply(this,a);};
    }
    const bind=GL.bindBuffer;GL.bindBuffer=function(t,b){bound.set(t,b);return bind.call(this,t,b);};
    const data=GL.bufferData;GL.bufferData=function(t,d,...r){const b=bound.get(t);if(b)buffers.set(b,typeof d==='number'?d:d?d.byteLength:0);return data.call(this,t,d,...r);};
    const del=GL.deleteBuffer;GL.deleteBuffer=function(b){buffers.delete(b);return del.call(this,b);};
    const textures=new Map();let active=0;const slots=new Map();
    const at=GL.activeTexture;GL.activeTexture=function(u){active=u;return at.call(this,u);};
    const bt=GL.bindTexture;GL.bindTexture=function(t,x){slots.set(active+'/'+t,x);return bt.call(this,t,x);};
    const dt=GL.deleteTexture;GL.deleteTexture=function(x){textures.delete(x);return dt.call(this,x);};
    // Байты на точку: сжатые UASTC/ASTC/BC7 — 1, половинки ETC1/BC1 — 0,5, float RGBA — 16.
    const px=f=>({0x8814:16,0x881A:8,0x8229:1,0x822B:2,0x8D7C:4,0x9278:1,0x9274:.5,0x83F1:.5,0x83F0:.5,0x8E8C:1,0x8E8D:1,0x93B0:1,0x93D0:1}[f]||4);
    for(const [k,layers] of [['texStorage2D',0],['texStorage3D',1]]){
        const f=GL[k];GL[k]=function(t,levels,format,w,h,d){
            const x=slots.get(active+'/'+t);if(x)textures.set(x,w*h*(layers?d:t===0x8513?6:1)*px(format)*(levels>1?4/3:1));
            return f.apply(this,arguments);
        };
    }
    const sum=m=>{let n=0;for(const v of m.values())n+=v;return Math.round(n/1e5)/10;};
    const q=(a,p)=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return +s[Math.min(s.length-1,Math.floor(p*s.length))].toFixed(1);};
    function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
    api.memory=()=>({geometries:__r.info.memory.geometries,textures:__r.info.memory.textures,bufMB:sum(buffers),texMB:sum(textures)});
    // Начало кадра игры — вызов net.update: от него до следующего считаем команды рисования.
    let calls=[],tris=[],seen=null;
    function watch(){
        if(__net.timed)return;__net.timed=true;__r.info.autoReset=false;
        const u=__net.update;
        __net.update=dt=>{
            const i=__r.info.render;if(recording&&seen){calls.push(i.calls);tris.push(i.triangles);}
            __r.info.reset();seen=true;
            if(frozen)send();   // снимок рисуется секунды: без этого всех сочли бы ушедшими
            const a=performance.now();u(dt);if(recording)net.push(performance.now()-a);
        };
    }
    api.sampleStart=()=>{watch();for(const a of [times,net,long,calls,tris])a.length=0;recording=true;};
    api.sampleEnd=()=>{recording=false;
        let bodies=0;for(const o of __s.children)if(o.name==='resident'&&o.visible&&o!==globalThis.walkResident)bodies++;
        return {frames:times.length,p50:q(times,.5),p95:q(times,.95),max:q(times,1),net50:q(net,.5),net95:q(net,.95),long:q(long,1),calls:q(calls,.5),tris:q(tris,.5),bodies};};
    api.sample=ms=>{api.sampleStart();return new Promise(ok=>setTimeout(()=>ok(api.sampleEnd()),ms));};
    const spots={city:{x:40,z:8},valley:{x:-4,z:36}};
    api.place=name=>{const p=spots[name];api.spot=p;const r=globalThis.walkResident,at=[...ring(p.x,p.z,0,40)].find(([x,z])=>walkCollision.free(x,z));
        r.position.set(at[0],r.position.y,at[1]);api.spot={x:at[0],z:at[1]};};
    function* ring(x,z,from,to){for(let r=from;r<to;r+=1.1)for(let a=0;a<6.28;a+=r?1.1/r:7)yield [x+Math.sin(a)*r,z+Math.cos(a)*r];}
    // Внешности: свои у большинства (как у зарегистрированных), у каждого пятого — готовая модель без редактора.
    function person(i){
        const rng=random(1000+i*77),models=Object.keys(ResidentChoice.names),presets=PersonLook.presets;
        if(i%5===4)return {model:models[i%models.length],look:null};
        const look=PersonLook.clean(PersonLook.roll(presets[i%presets.length],'all',{},rng));
        return {model:look.base,look};
    }
    api.join=(n,every=120)=>{
        clearInterval(timer);clock=0;api.every=every;
        // Все стоят перед камерой: худший случай и честный снимок.
        const e=__c.matrixWorld.elements,look=Math.atan2(-e[8],-e[10]);
        const free=[...ring(api.spot.x,api.spot.z,2.5,60)].filter(([x,z])=>{
            const a=Math.atan2(x-api.spot.x,z-api.spot.z)-look;
            return Math.cos(a)>.55&&walkCollision.free(x,z);
        });
        bots=Array.from({length:n},(_,i)=>{
            const rng=random(5000+i),[x,z]=free[Math.floor(i*2.6)%free.length];
            return {id:'bot'+i,i,...person(i),x,z,x0:x,z0:z,kind:i%5===2?'car':i%5<2?'run':'stand',phase:rng()*6.28,yaw:rng()*6.28,last:-1e9};
        });
        if(api.kinds)for(const b of bots)b.kind=api.kinds(b);
        send();timer=setInterval(send,Math.min(every,120));
    };
    function send(){
        const t=performance.now();
        for(const b of bots){
            // Сообщения разных игроков приходят вразнобой, как в настоящей сети.
            if(!frozen&&t-b.last<api.every-5)continue;
            const first=b.last<0;b.last=first&&api.every>200?t-api.every*((b.i*.37)%1):t;
            const m={id:b.id,social:1,name:'Игрок '+b.i,model:b.model,yaw:b.yaw,anim:'idle',rate:24,x:b.x0,z:b.z0};
            if(!frozen)b.t=(b.t||0)+(first?0:api.every/1000);
            const a=b.phase+(b.t||0)*(b.kind==='car'?.5:1.15);
            if(b.kind==='run'){m.x+=Math.sin(a)*2.6;m.z+=Math.cos(a)*2.6;m.anim='run';m.rate=26;m.yaw=Math.atan2(-Math.cos(a),Math.sin(a));}
            m.y=+walkGround(m.x,m.z).toFixed(2);
            if(b.kind==='car'){
                const r=13+(b.i%6)*4,x=api.spot.x+Math.sin(a)*r,z=api.spot.z+Math.cos(a)*r,w=a+Math.PI/2;
                m.x=x;m.z=z;const yy=walkGround(x,z);
                m.car=packNetCar({model:netCarModels[b.i%4],x,y:yy,z,q:{x:0,y:Math.sin(w/2),z:0,w:Math.cos(w/2)},steer:.2,v:r*.5});m.t=Date.now();
                if(first||Math.random()<.04)m.tune={paint:[0xd03030,0x3060c0,0x30a060][b.i%3]};
            }
            m.x=+m.x.toFixed(2);m.z=+m.z.toFixed(2);m.yaw=+m.yaw.toFixed(2);
            if(first||t-b.looked>3000){m.look=b.look;b.looked=t;}
            for(const f of on.pos||[])f({payload:m});
        }
    }
    // Все, кому положено тело, его получили? Старая игра даёт тело всем, новая говорит сама.
    api.settled=()=>{const c=__net.crowd?.stats?.();return c?!c.waiting&&!c.loading:[...__s.children].filter(o=>o.name==='resident'&&o!==globalThis.walkResident).length>=bots.length;};
    api.leave=()=>{clearInterval(timer);for(const b of bots)for(const f of on.leave||[])f({key:b.id});bots=[];};
    // Снимок: все в одной и той же точке своего пути, иначе «до» и «после» не сравнить.
    api.freeze=v=>{frozen=v;if(v)for(const b of bots)b.t=api.shotAt??3;};
    api.cars=()=>[...(globalThis.__fleet?.cars?.values()||[])].filter(c=>c.mesh?.parent&&c.mesh.visible).length;
    return api;
})();
