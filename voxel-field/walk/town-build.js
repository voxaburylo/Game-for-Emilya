'use strict';
// Общая стройка города: дети приносят монеты, и стройка на глазах растёт.
// Стройка одна на всех игроков (supabase/town-build.sql), у гостя без аккаунта своя, на устройстве.
// Первая стройка — парк у фонтана: 30 шагов по 50 ₵. Каждые 50 ₵ добавляют в мир одну вещь.
//   CityBuild — счёт, окно взноса и подарок (живёт всегда);
//   townTools, townSite — общее для всех строек: детали, щит, рост вещей по шагам;
//   createTownPark — сама стройка в мире, часть города 'town' (city-parts.js).
// Вторая стройка, корабль, — в town-ship.js. Стройка без id ещё не нарисована: туда монеты не берём.
const TOWN_STAGES=[
    {id:'park',goal:1500,name:'Парк',picture:'city/town-park.webp',spot:{x:148.6,z:54.6},gift:'painted_wooden_bench'},
    {id:'ship',goal:2500,name:'Корабль',picture:'city/town-ship.webp',spot:{x:165.2,z:92.4},gift:'dutch_ship_medium'},   // town-ship.js
    {id:'tree',goal:4000,name:'Домик на дереве',picture:'city/town-tree.webp',spot:{x:140,z:1},gift:'garden_gnome'},   // town-tree.js
    {id:'sky',goal:6000,name:'Обсерватория',picture:'city/town-sky.webp',spot:{x:248.4,z:65.4},gift:'mantel_clock_01'},   // town-sky.js
    {id:'rope',goal:8000,name:'Канатная дорога',picture:'city/town-rope.webp',spot:{x:158,z:2.4},gift:'vintage_oil_lamp'},   // town-rope.js
    {id:'castle',goal:10000,name:'Замок',picture:'city/town-castle.webp',spot:{x:112.4,z:157.4},gift:'treasure_chest'}      // town-castle.js
];
const TOWN_COIN=50;                     // один шаг стройки
const townSteps=(paid,goal)=>paid>=goal?Math.round(goal/TOWN_COIN):Math.floor(Math.max(0,paid)/TOWN_COIN);

// Счёт стройки. rpc(name,args) — сервер; pay(name,args) — вызов, который ещё и меняет кошелёк
// (wallet.js); coins — монеты для игры без аккаунта {get(),spend(n)}.
function createTownStore({rpc=null,pay=null,coins,store=globalThis.localStorage,onChange=()=>{}}={}){
    const KEY='riverside.town.build.v1';
    let builds=TOWN_STAGES.map((s,i)=>({stage:i+1,goal:s.goal,paid:0,mine:0,people:0}));
    let busy=false,ready=!rpc;
    const whole=n=>Number.isSafeInteger(+n)&&+n>=0?+n:0;
    function accept(list){
        if(!Array.isArray(list))return false;
        const next=builds.map(b=>{
            const s=list.find(x=>x?.stage===b.stage);if(!s)return b;
            const goal=whole(s.goal)||b.goal;
            return {stage:b.stage,goal,paid:Math.min(goal,whole(s.paid)),mine:whole(s.mine),people:whole(s.people)};
        });
        const changed=JSON.stringify(next)!==JSON.stringify(builds)||!ready;
        builds=next;ready=true;if(changed)onChange(builds);
        return true;
    }
    if(!rpc)try{accept(JSON.parse(store.getItem(KEY)));}catch{}
    async function refresh(){
        if(!rpc||busy)return ready;
        try{const res=await rpc('town_state');if(res?.error)throw res.error;return accept(res?.data?.builds);}catch{return false;}
    }
    // Вернуть {took} или бросить ошибку. Монеты списываются только вместе со взносом.
    async function give(stage,amount){
        const b=builds[stage-1];
        if(busy||!b||!ready)throw new Error('busy');
        const left=b.goal-b.paid,take=Math.min(left,Math.floor(amount));
        if(left<=0||take<Math.min(TOWN_COIN,left)||builds.some(x=>x.stage<stage&&x.paid<x.goal))throw new Error('stage');
        if(coins.get()<take)throw new Error('poor');
        busy=true;
        try{
            if(rpc){
                const res=await pay('town_give',{p_stage:stage,p_amount:take});
                accept(res?.state?.builds);
                return {took:whole(res?.took)};
            }
            coins.spend(take);
            accept(builds.map(x=>x===b?{...b,paid:b.paid+take,mine:b.mine+take,people:1}:x));
            try{store.setItem(KEY,JSON.stringify(builds));}catch{}
            return {took:take};
        }finally{busy=false;}
    }
    return {refresh,give,accept,get builds(){return builds;},get ready(){return ready;},get busy(){return busy;}};
}

// ---------- общее для всех строек ----------
// Склейка простых деталей, готовые модели из одного .glb и якоря на земле.
function townTools({THREE,root,ground,mobile,gltf,shared},url){
    const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),v=new THREE.Vector3(),s3=new THREE.Vector3();
    const at=(x,y,z,ry=0,s=1,rx=0,rz=0)=>new THREE.Matrix4().compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz,'YXZ')),Array.isArray(s)?s3.set(...s):s3.setScalar(s));
    // Склейка простых форм одного материала в одну сетку.
    function gather(){
        const parts=[];
        return {
            add(g,...place){parts.push(g.applyMatrix4(at(...place)));return this;},
            // Доска: рисунок дерева в метрах, волокна вдоль длинной стороны.
            box(w,h,d,x,y,z,ry=0,rx=0,rz=0){
                const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv,seed=(parts.length*.37)%1;
                [[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]].forEach(([a,b],f)=>{for(let i=f*4;i<f*4+4;i++){
                    const U=uv.getX(i)*a,V=uv.getY(i)*b;
                    if(a>b)uv.setXY(i,V*.8+seed,U*.8);else uv.setXY(i,U*.8+seed,V*.8);
                }});
                return this.add(g,x,y,z,ry,1,rx,rz);
            },
            mesh(material,cast=true){
                const m=new THREE.Mesh(cityGeometry(THREE,parts),material);for(const g of parts)g.dispose();
                m.castShadow=cast&&!mobile;m.receiveShadow=true;return m;
            }
        };
    }
    const noise=i=>{const n=Math.sin(i*127.1+3.7)*43758.5453;return n-Math.floor(n);};
    // Готовые модели Poly Haven (CC0): holder → [{geometry, material}].
    let models=null,gone=false;const waiting=[];
    function model(name,done){models?done(models[name]):waiting.push([name,done]);}
    (townTools.models[url]||=new Promise(ok=>{
        if(!gltf)return ok(null);
        gltf.load(url,g=>{
            g.scene.updateMatrixWorld(true);const out={};
            for(const holder of g.scene.children)holder.traverse(o=>{
                if(!o.isMesh)return;
                (out[holder.name]||=[]).push({geometry:o.geometry.applyMatrix4(o.matrixWorld),material:o.material,glass:/glass/.test(o.material.name)});
            });
            Promise.resolve(globalThis.prepareForScreen?.(g.scene)).catch(()=>{}).then(()=>ok(out));
        },undefined,()=>{townTools.models[url]=null;ok(null);});
    })).then(list=>{
        if(gone||!list)return;
        for(const parts of Object.values(list))for(const p of parts){shared.add(p.geometry);shared.add(p.material);for(const k of ['map','normalMap'])if(p.material[k])shared.add(p.material[k]);}
        models=list;for(const [name,done] of waiting)done(models[name]);waiting.length=0;
    });
    function placed(name,matrices,{glass=null,cast=true}={}){
        const g=new THREE.Group();
        model(name,parts=>{for(const p of parts||[]){
            const im=new THREE.InstancedMesh(p.geometry,p.glass&&glass?glass:p.material,matrices.length);
            matrices.forEach((m,i)=>im.setMatrixAt(i,m));im.computeBoundingSphere();
            im.castShadow=cast&&!mobile&&!p.glass;im.receiveShadow=true;g.add(im);
        }});
        return g;
    }
    function anchor(x,z){const g=new THREE.Group();g.position.set(x,ground(x,z),z);root.add(g);return g;}
    return {at,gather,noise,model,placed,anchor,dispose(){gone=true;}};
}
townTools.models={};

// Щит с картинкой, рост вещей по шагам, пыль и касание. steps: [x, z, построить(группа)].
function townSite({THREE,root,mobile},{at,gather,anchor,noise},{index,steps,place,wood,solid,onStep=()=>{},onFrame=()=>{}}){
    const S=TOWN_STAGES[index];let gone=false;
    // Щит у дорожки: картинка готового парка и полоска, сколько уже собрано.
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=384;
    const sign=new THREE.CanvasTexture(canvas);sign.colorSpace=THREE.SRGBColorSpace;sign.anisotropy=4;
    const board=anchor(place.x,place.z);
    {
        const b=gather();for(const s of [-1,1])b.box(.1,2.05,.1,s*.72,1.02,.04);b.box(1.62,1.26,.05,0,1.42,0);b.box(1.78,.07,.22,0,2.1,-.02);
        const face=new THREE.Mesh(new THREE.PlaneGeometry(1.52,1.14),new THREE.MeshLambertMaterial({map:sign}));face.position.set(0,1.42,-.03);face.rotation.y=Math.PI;
        board.add(b.mesh(wood),face);
    }
    board.rotation.y=place.rot||0;
    let art=null;
    function paint(paid,goal){
        const g=canvas.getContext?.('2d');if(!g)return;
        g.fillStyle='#f6f1e3';g.fillRect(0,0,512,384);
        if(art?.complete&&art.naturalWidth){const k=Math.max(480/art.naturalWidth,290/art.naturalHeight),w=480/k,h=290/k;g.drawImage(art,(art.naturalWidth-w)/2,(art.naturalHeight-h)/2,w,h,16,16,480,290);}
        else{g.fillStyle='#a9c08a';g.fillRect(16,16,480,290);}
        const bar=(w,c)=>{g.fillStyle=c;g.beginPath();g.roundRect?.(16,324,Math.max(36,w),40,20);g.fill();};
        bar(480,'#d8cfb8');if(paid>0)bar(480*Math.min(1,paid/goal),'#2f7a52');
        sign.needsUpdate=true;
    }
    if(typeof Image!=='undefined'){art=new Image();art.onload=()=>{if(!gone)paint(...money);};art.src=S.picture;}

    // ---------- рост ----------
    const pieces=[],growing=[];let shown=-1,money=[0,S.goal];
    const solids=[];   // один и тот же массив: city-parts.js берёт ссылку один раз
    const dust=new THREE.Points(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(72),3)),
        new THREE.PointsMaterial({color:0xcdbfa5,size:.22,transparent:true,opacity:0,depthWrite:false}));
    dust.visible=false;dust.frustumCulled=false;root.add(dust);
    function show(step,pop){
        step=Math.max(0,Math.min(steps.length,step));
        if(step===shown)return;
        const gap=Math.min(.32,4/(step-pieces.length));   // много сразу — быстрее друг за другом
        for(let i=pieces.length;i<step;i++){
            const [x,z,make]=steps[i],g=anchor(x,z);make(g,x,z);pieces.push(g);
            // Каждая новая вещь вырастает по очереди.
            if(pop){g.scale.setScalar(.001);growing.push({g,x,z,t:-gap*growing.length});}
        }
        for(let i=step;i<pieces.length;i++)root.remove(pieces[i]);   // не бывает в игре, только при проверке
        pieces.length=Math.min(pieces.length,step);
        onStep(step);shown=step;solids.splice(0,Infinity,...solid(step));
    }
    function update(dt,p,clock){
        onFrame(dt,p,clock?.night||0,shown);
        const b=globalThis.CityBuild?.builds?.[index];
        if(b&&(b.paid!==money[0]||shown<0)){const first=shown<0;money=[b.paid,b.goal];paint(...money);show(townSteps(b.paid,b.goal),!first);}
        for(let i=growing.length-1;i>=0;i--){
            const a=growing[i],was=a.t;a.t+=dt;if(a.t<0)continue;
            if(was<=0){globalThis.CityBuild?.show(a.x,a.z,index);dust.position.set(a.x,a.g.position.y+.1,a.z);dust.userData.t=0;dust.visible=true;}
            const u=Math.min(1,a.t/.75),k=1+2.2*(u-1)**3+1.2*(u-1)**2;a.g.scale.set(Math.max(.001,.6+.4*k),Math.max(.001,k),Math.max(.001,.6+.4*k));
            if(u>=1){a.g.scale.setScalar(1);growing.splice(i,1);}
        }
        if(dust.visible){
            const t=dust.userData.t+=dt,pos=dust.geometry.attributes.position;
            for(let i=0;i<24;i++){const a=i*2.4,r=.4+t*(.9+noise(i));pos.setXYZ(i,Math.cos(a)*r,t*(.5+noise(i+3)*.8),Math.sin(a)*r);}
            pos.needsUpdate=true;dust.material.opacity=Math.max(0,.55*(1-t/.9));if(t>.9)dust.visible=false;
        }
        globalThis.CityBuild?.near(p,board.position,index);
    }
    function pick(ray,limit){
        const hit=ray.intersectObject(board,true)[0];
        return hit&&hit.distance<=limit?{distance:hit.distance,tap(){globalThis.CityBuild?.open(index);}}:null;
    }
    return {update,pick,show,steps:steps.length,pieces,get shown(){return shown;},obstacles:solids,
        dispose(){gone=true;globalThis.CityBuild?.near(null,null,index);}};
}

// ---------- Парк ----------
// Места в мире. Пруд, пергола, конь и столы стоят на траве между старыми дорожками парка.
const TOWN_PARK={
    pond:{x:143.6,z:63.6,rx:3.45,rz:4.1},deck:{x0:144.2,x1:148.7,z:63.6,half:.8,h:.26},
    pergola:{x:166,z:57.5,w:5.4,d:2.6,h:2.55},horse:{x:163.6,z:66.2},
    tables:[[168.4,46.6,.12],[166.7,50.2,Math.PI/2-.06]],arch:{x:155,z:55.35,half:1.75},board:{x:148.6,z:56.1}
};
// Где трава и кусты не растут: стройки в своих файлах дописывают сюда (x,z,запас) → true.
const townClears=[];
// Трава не растёт в пруду, под перголой и вокруг коня.
function townBuildClear(x,z,m=0){
    if(typeof townShipClear==='function'&&townShipClear(x,z,m)||townClears.some(f=>f(x,z,m)))return true;
    if(x<138||x>172||z<54||z>70)return false;
    const {pond:p,pergola:g,horse:h}=TOWN_PARK;
    return ((x-p.x)/(p.rx+.75))**2+((z-p.z)/(p.rz+.75))**2<1||
        Math.abs(x-g.x)<g.w/2+.35&&Math.abs(z-g.z)<g.d/2+.35||Math.hypot(x-h.x,z-h.z)<2.6||
        Math.abs(x-g.x)<.75&&z>58.5&&z<61||x>148&&x<149.9&&Math.abs(z-p.z)<.8;
}
function townPondAt(x,z,grow=0){
    const p=TOWN_PARK.pond;return ((x-p.x)/(p.rx+grow))**2+((z-p.z)/(p.rz+grow))**2;
}
const townDeckAt=(x,z)=>{const d=TOWN_PARK.deck;return x>d.x0-.05&&x<d.x1+.15&&Math.abs(z-d.z)<d.half+.05;};
// Что мешает ходить при таком числе готовых шагов.
function townParkObstacles(step){
    const out=[],{pond:p,deck:d,pergola:g,horse:h,arch:a,board:b}=TOWN_PARK;
    out.push({x:b.x,z:b.z,hw:.75,hd:.12,rot:0});
    if(step<30)out.push({x:146.2,z:57.4,r:.8},{x:141,z:56.4,hw:1.2,hd:.4,rot:.1});
    if(step>=2)for(let i=0;i<30;i++){
        const t=i/30*Math.PI*2,x=p.x+Math.cos(t)*p.rx,z=p.z+Math.sin(t)*p.rz;
        if(step>=8&&x>p.x&&Math.abs(z-d.z)<d.half+.3)continue;
        out.push({x,z,r:.42});
    }
    if(step>=8){
        for(const s of [-1,1])out.push({x:(d.x0+d.x1)/2-.2,z:d.z+s*(d.half+.02),hw:(d.x1-d.x0)/2-.2,hd:.05,rot:0});
        out.push({x:d.x0-.02,z:d.z,hw:.05,hd:d.half,rot:0});
    }
    if(step>=15)for(const x of [-1,0,1])for(const s of [-1,1])out.push({x:g.x+x*(g.w/2-.15),z:g.z+s*(g.d/2-.15),r:.12});
    if(step>=19)for(const s of [-1,1])out.push({x:g.x+s*1.3,z:g.z-.82,hw:.85,hd:.24,rot:0});
    if(step>=21)out.push({x:h.x,z:h.z,r:1.75});
    TOWN_PARK.tables.forEach(([x,z,rot],i)=>{if(step>=25+i)out.push({x,z,hw:1.1,hd:1.5,rot});});
    if(step>=30)for(const s of [-1,1])out.push({x:a.x+s*a.half,z:a.z,r:.14});
    return out;
}

function createTownPark(kit){
    const {THREE,mobile,shared,tex,plants}=kit,tools=townTools(kit,'city/town-park.glb');
    const {at,gather,noise,placed,anchor}=tools;
    const T=TOWN_PARK,winter=!!globalThis.WorldWeather?.winter;
    const keep=t=>{shared.add(t);return t;};
    const lambert=o=>new THREE.MeshLambertMaterial(o);
    const flat=o=>{const m=lambert({polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,...o});return globalThis.WorldWeather?.liftOverSnow?.(m)||m;};
    const mat={
        wood:lambert({map:keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg')),color:0xa39782}),
        dark:lambert({map:keep(tex('furniture/tex/oak_veneer_01_Diffuse.jpg')),color:0x716a60}),
        stone:lambert({map:keep(tex('city/concrete.webp')),color:0xd9d3c6}),
        gravel:flat({map:keep(tex('models/ground-gravel.webp')),color:0xe2d8c6}),
        soil:flat({map:keep(tex('models/ground-dirt.webp')),color:0xb89a78,vertexColors:true}),
        sand:lambert({map:keep(tex('models/ground-gravel.webp')),color:0xe6c78d}),
        rope:lambert({color:0xd9503a}),
        leaf:lambert({color:0xffffff,side:THREE.DoubleSide}),
        reed:lambert({color:winter?0xa9946a:0x5f7c3a,side:THREE.DoubleSide}),
        cattail:lambert({color:0x5a3a22}),
        bulb:new THREE.MeshBasicMaterial({color:0xffe2a0}),
        cable:lambert({color:0x2c2c2a})
    };
    const time={value:0};
    // Вода пруда: рябь и отражение неба под острым углом. Зимой — лёд.
    const water=new THREE.MeshPhongMaterial({color:winter?0xbfd0d6:0x20433f,specular:winter?0x445055:0x8aa0a8,shininess:90});
    water.onBeforeCompile=sh=>{
        sh.uniforms.pondTime=time;sh.uniforms.pondDay=globalThis.WorldWeather?.uniforms?.wxDay||{value:1};
        sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 pondXZ;')
            .replace('#include <project_vertex>','#include <project_vertex>\npondXZ=(modelMatrix*vec4(transformed,1.)).xz;');
        sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 pondXZ;uniform float pondTime,pondDay;')
            .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
                ${winter?'':`vec2 q=pondXZ;float t=pondTime;
                vec2 slope=vec2(cos(q.x*5.1+q.y*2.3+t*1.3)*.5+cos(q.x*9.7-q.y*6.1-t*1.9)*.35,cos(q.y*4.7-q.x*2.9-t*1.1)*.5+cos(q.y*11.3+q.x*5.3+t*2.3)*.3)*.075;
                normal=normalize(normal+(viewMatrix*vec4(slope.x,0.,slope.y,0.)).xyz);`}`)
            .replace('#include <opaque_fragment>',`
                float fres=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);
                outgoingLight=mix(outgoingLight,mix(vec3(.02,.03,.06),vec3(.50,.62,.70),pondDay),${winter?'.25':'(.12+.72*fres)'});
                #include <opaque_fragment>`);
    };
    water.customProgramCacheKey=()=>'town-pond'+(winter?'-ice':'');
    if(winter)globalThis.WorldWeather?.liftOverSnow?.(water);   // лёд выше поднятого снегом дна

    // Плоская фигура на земле: рисунок в метрах мира, край чуть неровный.
    function patch(rx,rz,y,{inner=0,seed=1,n=60,x=0,z=0,wave=1}={}){
        const pos=[],uv=[],idx=[],col=[],nor=[];
        for(let i=0;i<=n;i++)for(const k of [0,1]){
            const t=(i%n)/n*Math.PI*2,r=k?1+wave*(.028*Math.sin(t*3+seed)+.012*Math.sin(t*7+seed*2)):inner;
            const px=Math.cos(t)*rx*r,pz=Math.sin(t)*rz*r;
            pos.push(px,y,pz);nor.push(0,1,0);uv.push((x+px)/2.2,(z+pz)/2.2);
            const c=k?1:.42;col.push(c,c,c);
            if(i<n&&k){const a=i*2;idx.push(a,a+2,a+1,a+1,a+2,a+3);}
        }
        const g=new THREE.BufferGeometry();
        for(const [name,list,size] of [['position',pos,3],['normal',nor,3],['uv',uv,2],['color',col,3]])g.setAttribute(name,new THREE.Float32BufferAttribute(list,size));
        g.setIndex(idx);return g;
    }
    const ground2=(geometry,material)=>{const m=new THREE.Mesh(geometry,material);m.receiveShadow=true;return m;};
    // Растения игры (Poly Haven) пачкой: [x,z,размер].
    function planting(kind,ax,az,spots,y=0){
        const t=plants?.get?.(kind);if(!t||!spots.length)return null;
        if(!t.geometry.boundingBox)t.geometry.computeBoundingBox();
        shared.add(t.material);shared.add(t.geometry);
        const im=new THREE.InstancedMesh(t.geometry,t.material,spots.length),low=t.geometry.boundingBox.min.y;
        spots.forEach(([x,z,s=1,up=0],i)=>im.setMatrixAt(i,at(x-ax,y+up-low*s,z-az,i*2.4,s)));
        im.computeBoundingSphere();im.receiveShadow=true;return im;
    }
    const bloom=winter?'wild_bush':'wild_flowers',bloomSize=winter?.3:1;
    // Плющ: листья одной пачкой, оттенки разные, среди них белые и розовые цветы.
    function ivy(spots){
        const shape=new THREE.Shape();shape.moveTo(0,-.5);shape.quadraticCurveTo(.55,-.35,.34,.05);shape.quadraticCurveTo(.2,.3,0,.6);
        shape.quadraticCurveTo(-.2,.3,-.34,.05);shape.quadraticCurveTo(-.55,-.35,0,-.5);
        const im=new THREE.InstancedMesh(new THREE.ShapeGeometry(shape,2),mat.leaf,spots.length),c=new THREE.Color();
        spots.forEach(([x,y,z],i)=>{
            const flower=!winter&&noise(i*7+13)>.93;
            im.setMatrixAt(i,at(x,y,z,noise(i)*6.3,(flower?.09:.1)+.06*noise(i+9),-.9+1.1*noise(i+5),noise(i+2)-.5));
            if(flower)c.set(noise(i+7)>.5?0xf3d3da:0xf2efe4);
            else if(winter)c.setHSL(.09,.22,.3+.2*noise(i+1));else c.setHSL(.25+.05*noise(i+1),.5,.07+.11*noise(i+4));
            im.setColorAt(i,c);
        });
        im.computeBoundingSphere();im.castShadow=!mobile;im.receiveShadow=true;return im;
    }
    const cloud=(n,seed,box)=>Array.from({length:n},(_,i)=>box(noise(i*2+seed),noise(i*2+1+seed),noise(i*5+seed+3)));

    const lampGlass=new THREE.MeshBasicMaterial({color:0xffe2a0,transparent:true,opacity:.75});
    const lanterns=list=>placed('lantern',list,{glass:lampGlass,cast:false});

    // ---------- шаги стройки: [якорь x, z, построить(группа)] ----------
    const P=T.pond,D=T.deck,G=T.pergola,H=T.horse,A=T.arch;
    const deckBoards=(from,to)=>g=>{const b=gather();for(let x=from;x<to-.01;x+=.15)b.box(.135,.045,D.half*2,x+.07-D.x1,D.h-.02,0,(noise(x*9)-.5)*.015);g.add(b.mesh(mat.wood));};
    const flowerArc=(from,to)=>g=>{
        const spots=[];for(let i=0;i<13;i++){const t=from+(to-from)*(i+.5)/13;for(const r of [1.22,1.58])spots.push([H.x+Math.cos(t+r)*r,H.z+Math.sin(t+r)*r,(.95+.35*noise(i+r*7))*bloomSize]);}
        const im=planting(bloom,H.x,H.z,spots,.05);if(im)g.add(im);
    };
    const steps=[
        // Пруд
        [P.x,P.z,g=>g.add(ground2(patch(P.rx+.3,P.rz+.3,.035,{x:P.x,z:P.z}),mat.soil))],
        ...[0,1,2,3].map(k=>[P.x+Math.cos((k+.5)*Math.PI/2)*P.rx,P.z+Math.sin((k+.5)*Math.PI/2)*P.rz,(g,ax,az)=>{
            const list=[];
            for(let i=0;i<13;i++){
                const j=k*13+i,t=j/52*Math.PI*2,r=1+.03*Math.sin(j*2.3),x=P.x+Math.cos(t)*P.rx*r,z=P.z+Math.sin(t)*P.rz*r;
                if(x>P.x&&Math.abs(z-D.z)<.62)continue;
                const s=.27+.13*noise(j);list.push(at(x-ax,.07,z-az,j*1.9,[s,s*(.75+.4*noise(j+4)),s]));
            }
            g.add(placed('stone',list));
        }]),
        [P.x,P.z,g=>g.add(ground2(patch(P.rx+.85,P.rz+.85,.025,{inner:.82,seed:3,x:P.x,z:P.z}),mat.gravel))],
        [P.x,P.z,g=>{const m=ground2(patch(P.rx+.02,P.rz+.02,.13,{seed:2,x:P.x,z:P.z}),water);m.userData.skipSunCast=true;g.add(m);}],
        // Мостки
        [D.x1,D.z,g=>{
            const b=gather();
            for(const x of [D.x0+.15,(D.x0+D.x1)/2,D.x1-.2])for(const s of [-1,1])b.add(new THREE.CylinderGeometry(.065,.075,x>D.x1-.5?.42:1.1,8),x-D.x1,x>D.x1-.5?.05:.42,s*(D.half-.02));
            for(const s of [-1,1])b.box(D.x1-D.x0,.1,.07,(D.x0-D.x1)/2,D.h-.1,s*(D.half-.14));
            g.add(b.mesh(mat.dark));
        }],
        [D.x1,D.z,deckBoards(D.x0+2.25,D.x1)],
        [D.x1,D.z,deckBoards(D.x0,D.x0+2.25)],
        [D.x1,D.z,g=>{
            const b=gather(),len=(D.x1-D.x0)/2-.05;
            for(const s of [-1,1]){b.box(len*2-.2,.06,.09,-len-.05,.98,s*(D.half-.02));b.box(len*2-.2,.045,.05,-len-.05,.64,s*(D.half-.02));b.box(.1,.85,.1,-.25,.62,s*(D.half-.02));}
            b.box(.09,.06,D.half*2+.1,D.x0-D.x1+.1,.98,0);b.box(.05,.045,D.half*2,D.x0-D.x1+.12,.64,0);
            g.add(b.mesh(mat.wood));
        }],
        // Кувшинки и камыш
        [P.x,P.z,g=>{
            const n=winter?0:20,pads=gather(),cups=gather();
            for(let i=0;i<n;i++){
                const t=2.1+noise(i)*2.5,r=.35+.45*noise(i+30),x=Math.cos(t)*P.rx*r,z=Math.sin(t)*P.rz*r,s=.17+.13*noise(i+60);
                pads.add(new THREE.CircleGeometry(s,14,.25,5.8),x,.142+.002*i,z,i*2.1,1,-Math.PI/2);
                if(i%4===0)for(let k=0;k<9;k++)cups.add(new THREE.SphereGeometry(.05,6,4),x+Math.cos(k*.7)*.055,.19+(k%2)*.02,z+Math.sin(k*.7)*.055,-k*.7,[1.25,.38,.6],0,.65);
            }
            if(n)g.add(pads.mesh(lambert({color:0x4c7433,side:THREE.DoubleSide}),false),cups.mesh(lambert({color:0xf4dfe4}),false));
        }],
        [P.x-1.5,P.z-2.6,(g,ax,az)=>{
            const blades=gather(),heads=gather();
            for(let c=0;c<3;c++){
                const t=[3.55,4.25,2.45][c],cx=P.x+Math.cos(t)*P.rx*.82-ax,cz=P.z+Math.sin(t)*P.rz*.82-az;
                for(let i=0;i<22;i++){
                    const j=c*22+i,h=.75+.7*noise(j),x=cx+(noise(j+3)-.5)*.75,z=cz+(noise(j+8)-.5)*.75,ry=noise(j+1)*6.3,lean=(noise(j+5)-.5)*.3;
                    const b=new THREE.PlaneGeometry(.035,h,1,3),p=b.attributes.position;b.translate(0,h/2,0);
                    for(let k=0;k<p.count;k++){const u=p.getY(k)/h;p.setX(k,p.getX(k)*(1-.85*u*u));p.setZ(k,u*u*h*.22);}
                    blades.add(b,x,.08,z,ry,1,lean);
                    if(i%5===0){heads.add(new THREE.CylinderGeometry(.024,.024,.17,7),x,.1+h*1.1,z);blades.box(.012,h*1.1,.012,x,.08+h*.55,z);}
                }
            }
            g.add(blades.mesh(mat.reed),heads.mesh(mat.cattail));
            const fern=planting('wild_fern',ax,az,[[140,60.4,.9],[139.7,66,1],[142,68.3,.85],[146.6,67,.8],[146.8,60.3,.8]]);if(fern)g.add(fern);
        }],
        // Дорожка к мосткам и скамейка у воды
        [149,D.z,g=>{
            const b=new THREE.PlaneGeometry(1.7,1.6);b.rotateX(-Math.PI/2);b.translate(0,.03,0);g.add(ground2(b,mat.gravel));
            bench(g,-.9,-3.75,-.55);
        }],
        // Пергола
        [G.x,G.z,g=>{const b=gather();for(const x of [-1,0,1])for(const s of [-1,1]){b.box(.14,G.h,.14,x*(G.w/2-.15),G.h/2,s*(G.d/2-.15));b.box(.22,.12,.22,x*(G.w/2-.15),.06,s*(G.d/2-.15));}g.add(b.mesh(mat.wood));}],
        [G.x,G.z,g=>{
            const b=gather();
            for(const s of [-1,1]){b.box(G.w+.5,.16,.08,0,G.h+.06,s*(G.d/2-.15));
                for(const x of [-1,0,1])for(const k of [-1,1])if(Math.abs(x+k)<2)b.box(.06,.62,.06,x*(G.w/2-.15)+k*.22,G.h-.24,s*(G.d/2-.15),0,0,-k*.78);}
            g.add(b.mesh(mat.wood));
        }],
        [G.x,G.z,g=>{const b=gather();for(let i=0;i<13;i++)b.box(.06,.13,G.d+.6,(i/12-.5)*(G.w+.3),G.h+.2,0);g.add(b.mesh(mat.wood));}],
        [G.x,G.z,g=>{
            const roof=cloud(mobile?900:1700,11,(a,b,c)=>[(a-.5)*(G.w+.5),G.h+.2+.2*c-.35*Math.max(0,Math.abs(b-.5)*2-.8),(b-.5)*(G.d+.7)]);
            const posts=cloud(mobile?260:460,77,(a,b,c)=>{const k=Math.floor(a*3)-1,s=b>.5?1:-1;return [k*(G.w/2-.15)+(c-.5)*.26,(1-(a*3%1)**2)*G.h,s*(G.d/2-.15)+((b*2%1)-.5)*.26];});
            g.add(ivy(roof.concat(posts)));
        }],
        [G.x,G.z,g=>{for(const s of [-1,1])bench(g,s*1.3,-.82,0);}],
        [G.x,G.z,g=>{
            const floor=new THREE.PlaneGeometry(G.w+.3,G.d+.3).rotateX(-Math.PI/2).translate(0,.03,0),path=new THREE.PlaneGeometry(1.5,2).rotateX(-Math.PI/2).translate(0,.028,2.35);
            for(const k of [floor,path]){const p=k.attributes.position,uv=k.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+G.x)/2.2,(p.getZ(i)+G.z)/2.2);}
            g.add(ground2(cityGeometry(THREE,[floor,path]),mat.gravel));
        }],
        // Клумба с конём
        [H.x,H.z,g=>{
            g.add(ground2(patch(2.5,2.5,.03,{inner:.6,seed:5,x:H.x,z:H.z}),mat.gravel),ground2(patch(1.8,1.8,.05,{seed:1,x:H.x,z:H.z}),mat.soil));
            const b=gather();b.box(1.5,.16,1.1,0,.1,0).box(1.2,.72,.8,0,.5,0).box(1.36,.1,.96,0,.9,0);g.add(b.mesh(mat.stone));
        }],
        [H.x,H.z,flowerArc(0,Math.PI)],
        [H.x,H.z,flowerArc(Math.PI,Math.PI*2)],
        [H.x,H.z,g=>g.add(placed('horse',[at(0,.95,0,-.35,8)]))],
        // Столы для пикника
        ...T.tables.map(([x,z,r])=>[x,z,g=>g.add(placed('table',[at(0,.01,0,r)]))]),
        // Фонарики на мостках, под перголой и у коня
        [G.x,G.z,(g,ax,az)=>{
            const y=G.h-.52,list=[at(-1.3,y,0),at(1.3,y,0)],hooks=gather();
            for(const x of [-1.3,1.3])hooks.box(.012,.2,.012,x,G.h+.06,0).box(.05,.05,G.d-.2,x,G.h+.14,0);
            for(const s of [-1,1])list.push(at(D.x0+.15-ax,1.01,D.z+s*(D.half-.02)-az));
            for(const s of [-1,1]){const x=H.x+s*2.1-ax,z=H.z-1.5-az;hooks.box(.09,1.1,.09,x,.55,z).box(.24,.04,.24,x,1.11,z);list.push(at(x,1.13,z));}
            g.add(hooks.mesh(mat.dark,false),lanterns(list));
        }],
        // Цветы вдоль дорожек
        [P.x,P.z,(g,ax,az)=>{
            const spots=[];
            for(let i=0;i<9;i++)spots.push([163+i*.7,59.9+.15*Math.sin(i*2),.9*bloomSize],[163+i*.7,60.25,1.05*bloomSize]);
            for(let i=0;i<14;i++){const t=.55+i*.17;spots.push([P.x+Math.cos(t)*(P.rx+.95),P.z+Math.sin(t)*(P.rz+.95),(.85+.3*noise(i))*bloomSize]);}
            const im=planting(bloom,ax,az,spots.filter(([x,z])=>Math.abs(x-G.x)>.95||z<59));if(im)g.add(im);
        }],
        // Гирлянда лампочек над столами и перголой
        [G.x,G.z,(g,ax,az)=>{
            const posts=gather(),bulbs=[],wire=gather();
            const line=(x0,y0,z0,x1,y1,z1)=>{const n=12;let last=null;for(let i=0;i<=n;i++){
                const t=i/n,p=[x0+(x1-x0)*t-ax,y0+(y1-y0)*t-1.5*t*(1-t),z0+(z1-z0)*t-az];
                if(i%2)bulbs.push(at(p[0],p[1]-.07,p[2]));
                if(last){const dx=p[0]-last[0],dy=p[1]-last[1],dz=p[2]-last[2],l=Math.hypot(dx,dy,dz);wire.box(.008,.008,l,(p[0]+last[0])/2,(p[1]+last[1])/2,(p[2]+last[2])/2,Math.atan2(dx,dz),-Math.asin(dy/l));}
                last=p;}};
            for(const [x,z] of [[164.9,48.2],[170,44.9]])posts.box(.1,2.9,.1,x-ax,1.45,z-az);
            line(164.9,2.85,48.2,170,2.85,44.9);line(164.9,2.85,48.2,G.x,G.h+.25,G.z-1.4);
            const im=new THREE.InstancedMesh(new THREE.SphereGeometry(.045,8,6),mat.bulb,bulbs.length);bulbs.forEach((m,i)=>im.setMatrixAt(i,m));im.computeBoundingSphere();
            g.add(posts.mesh(mat.wood),wire.mesh(mat.cable,false),im);
        }],
        // Арка из цветов у входа
        [A.x,A.z,g=>{
            const b=gather(),leaves=[],n=14;
            for(const s of [-1,1])for(const z of [-.22,.22])b.box(.09,2.2,.09,s*A.half,1.1,z);
            for(const z of [-.22,.22])for(let i=0;i<n;i++){const t=(i+.5)/n*Math.PI;b.box(A.half*Math.PI/n+.05,.08,.07,Math.cos(t)*A.half,2.2+Math.sin(t)*.8,z,0,0,Math.atan2(.8*Math.cos(t),-A.half*Math.sin(t)));}
            for(let i=0;i<(mobile?620:1200);i++){
                const t=noise(i*3)*1.7-.35,j=(noise(i+40)-.5)*.3,z=(noise(i+80)-.5)*.62;
                const y=t<0?2.2+t*6:t>1?2.2-(t-1)*6:2.2+Math.sin(t*Math.PI)*.82,x=t<0?A.half:t>1?-A.half:Math.cos(t*Math.PI)*A.half;
                leaves.push([x+j,Math.max(.1,y+(noise(i+20)-.5)*.2),z]);
            }
            g.add(b.mesh(mat.wood),ivy(leaves),lanterns([at(0,2.36,0)]));
        }]
    ];
    function bench(g,x,z,r){
        const b=gather(),c=Math.cos(r),s=Math.sin(r),put=(w,h,d,lx,y,lz,rx=0)=>b.box(w,h,d,x+lx*c+lz*s,y,z-lx*s+lz*c,r,rx);
        for(let i=0;i<4;i++)put(1.6,.035,.095,0,.45,-.16+i*.11);
        for(let i=0;i<3;i++)put(1.6,.1,.03,0,.6+i*.13,-.25-i*.03,-.2);
        for(const k of [-.62,.62]){put(.07,.45,.07,k,.225,.13);put(.07,.95,.06,k,.46,-.25,-.12);put(.07,.05,.42,k,.41,-.03);}
        g.add(b.mesh(mat.wood));
    }

    // ---------- площадка: щит с картинкой, песок, доски, цемент, колышки ----------
    const site=anchor(144,58);
    {
        const wood=gather(),L=(x,z)=>[x-144,z-58];
        const [bx,bz]=L(141,56.4);for(let r=0;r<4;r++)for(let i=0;i<4;i++)wood.box(2.3-.1*noise(r*4+i),.05,.17,bx+(noise(i+r)-.5)*.1,.05+r*.055,bz+(i-1.5)*.18,-.1);
        const heap=new THREE.ConeGeometry(1.05,.62,20,5),p=heap.attributes.position;
        for(let i=0;i<p.count;i++){const u=(p.getY(i)+.31)/.62,r=Math.hypot(p.getX(i),p.getZ(i));if(r>.01){const k=1+.12*Math.sin(Math.atan2(p.getZ(i),p.getX(i))*3)+.2*u*(1-u);p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*k);}p.setY(i,p.getY(i)-(u>.9?.09:0));}
        heap.computeVertexNormals();const [sx,sz]=L(146.2,57.4),sand=new THREE.Mesh(heap,mat.sand);sand.position.set(sx,.29,sz);sand.receiveShadow=true;sand.castShadow=!mobile;
        const [cx,cz]=L(148.2,59.6),bags=[];for(let i=0;i<5;i++)bags.push(at(cx+(i%2)*.5+(i>3?-.25:0),i>3?.36:Math.floor(i/2)*.18,cz+(noise(i)-.5)*.08,.1*i,1));
        site.add(wood.mesh(mat.wood),sand,placed('cement',bags));
    }
    const marks=anchor(P.x,P.z);
    {
        const pegs=gather(),rope=gather(),n=12;let last=null;
        for(let i=0;i<=n;i++){
            const t=i/n*Math.PI*2,x=Math.cos(t)*(P.rx+.25),z=Math.sin(t)*(P.rz+.25);
            if(i<n)pegs.box(.05,.62,.05,x,.3,z);
            if(last){const dx=x-last[0],dz=z-last[1];rope.box(.02,.05,Math.hypot(dx,dz),(x+last[0])/2,.5,(z+last[1])/2,Math.atan2(dx,dz));}
            last=[x,z];
        }
        marks.add(pegs.mesh(mat.wood),rope.mesh(mat.rope,false));
    }
    const view=townSite(kit,tools,{index:0,steps,place:T.board,wood:mat.wood,solid:townParkObstacles,
        onStep(step){marks.visible=step<5;site.visible=step<steps.length;},
        onFrame(dt,p,night,shown){
            time.value+=dt;
            lampGlass.color.setRGB(.55+.45*night,.5+.32*night,.4+.1*night);mat.bulb.color.setRGB(.8+.2*night,.76+.08*night,.62-.1*night);
            // Пруд появился прямо под жителем (монеты принёс друг): поставить на берег.
            if(p&&shown>=2&&townPondAt(p.x,p.z,-.25)<1&&!(shown>=8&&townDeckAt(p.x,p.z))){p.x=149.2;p.z=D.z;}
        }});
    return {...view,dispose(){tools.dispose();view.dispose();}};
}
if(typeof CityParts!=='undefined')CityParts.add('town',createTownPark);

// ---------- окно взноса ----------
if(typeof window!=='undefined'&&typeof document!=='undefined')globalThis.CityBuild=(()=>{
    const GIFTS='riverside.town.gifts.v1';
    let store=null,earth=null,dlg=null,pin=null,pinOf=-1,leading=-1,clock=0,drawn=null,aim=null,seen=0;
    const here=[],floors=[];   // here[i] — место щита, если житель рядом со стройкой i
    const uid=()=>typeof Account!=='undefined'&&Account.signedIn?Account.id:'guest';
    const ready=i=>!!TOWN_STAGES[i]?.id,full=i=>{const b=store?.builds[i];return !!b&&b.paid>=b.goal;};
    // Стройка, на которую сейчас собирают; -1 — всё нарисованное построено.
    const current=()=>TOWN_STAGES.findIndex((s,i)=>s.id&&!full(i));
    const park=()=>store?.builds[0];
    const coins=()=>earth?.family?.coins||0;
    const read=()=>{try{return JSON.parse(localStorage.getItem(GIFTS))||{};}catch{return {};}};
    // Подарок — вещь для дома каждому, кто помогал. Вещи раздаёт gifts.js.
    const gift=i=>full(i)&&store.builds[i].mine>0&&!!globalThis.WalkGifts?.add&&!read()[uid()]?.[TOWN_STAGES[i].id];
    function takeGift(){
        if(!gift(seen))return;
        const all=read(),s=TOWN_STAGES[seen];(all[uid()]||={})[s.id]=1;try{localStorage.setItem(GIFTS,JSON.stringify(all));}catch{return;}
        WalkGifts.add(s.gift);globalThis.GameAudio?.cue?.('item');render();
    }
    // Подарок взят, но ещё не стоит дома: окно показывает, что подарили, и ведёт домой поставить.
    const waiting=i=>!!read()[uid()]?.[TOWN_STAGES[i].id]&&!!globalThis.WalkGifts?.has?.(TOWN_STAGES[i].gift);
    function placeGift(){
        const id=TOWN_STAGES[seen].gift;if(!waiting(seen)||!globalThis.furnitureShop?.pickGift)return;
        close();document.getElementById('center')?.click();furnitureShop.pickGift(id);
    }
    function attach(e){
        if(store)return;
        earth=e;
        const signed=typeof Account!=='undefined'&&Account.client&&Account.signedIn;
        store=createTownStore({
            rpc:signed?(name,args)=>Account.client.rpc(name,args):null,
            pay:signed?(name,args)=>globalThis.Wallet.pay(name,args):null,
            coins:{get:coins,spend:n=>{earth.family.coins-=n;earth.touch?.();}},onChange:()=>render()});
        store.refresh();
    }
    function build(){
        dlg=document.createElement('section');dlg.id='town-build';dlg.hidden=true;dlg.setAttribute('role','dialog');dlg.setAttribute('aria-label','Общая стройка');
        dlg.innerHTML='<button type="button" class="tb-close" aria-label="Закрыть">✕</button><div class="tb-main"><img class="tb-pic" alt="">'+
            '<div class="tb-side"><div class="tb-row"></div><div class="tb-bar" role="progressbar" aria-valuemin="0"><i></i><img alt="" src="../ui/toys/spade.webp"></div><div class="tb-acts"></div></div></div>';
        dlg.querySelector('.tb-close').onclick=close;
        // Касания окна не должны двигать жителя.
        for(const n of ['pointerdown','click','touchstart','wheel'])dlg.addEventListener(n,ev=>ev.stopPropagation());
        dlg.querySelector('.tb-acts').onclick=ev=>{
            const b=ev.target.closest('button');if(!b)return;
            if(b.dataset.act==='go'){leading=current();close();return;}
            if(b.dataset.act==='gift'){takeGift();return;}
            if(b.dataset.act==='place'){placeGift();return;}
            if(b.dataset.give)give(+b.dataset.give,b);
        };
        addEventListener('keydown',ev=>{if(ev.key==='Escape'&&dlg&&!dlg.hidden)close();});
        document.body.append(dlg);
    }
    const no=b=>{b?.animate?.([{transform:'none'},{transform:'translateX(-6px)'},{transform:'translateX(6px)'},{transform:'none'}],{duration:220});};
    async function give(n,button){
        const i=seen,b=store.builds[i];
        if(i!==current()||!store.ready||store.busy||coins()<Math.min(n,b.goal-b.paid))return no(button);
        dlg.classList.add('busy');
        try{const res=await store.give(b.stage,n);globalThis.AnimLayers?.emote?.('laugh');dispatchEvent(new CustomEvent('town-build',{detail:{stage:b.stage,took:res.took,done:full(i)}}));}
        catch{no(button);store.refresh();}
        finally{dlg.classList.remove('busy');render();}
    }
    function render(){
        if(!dlg||dlg.hidden||!store)return;
        const b=store.builds[seen],now=current(),pic=i=>'<img alt="" src="'+TOWN_STAGES[i].picture+'">';
        const shot=dlg.querySelector('.tb-pic');if(shot.getAttribute('src')!==TOWN_STAGES[seen].picture)shot.src=TOWN_STAGES[seen].picture;
        dlg.querySelector('.tb-row').innerHTML=store.builds.map((x,i)=>'<span class="'+(full(i)?'done':i===now?'now':'later')+'">'+(full(i)?'✓':i===now?pic(i):'')+'</span>').join('');
        const bar=dlg.querySelector('.tb-bar'),share=Math.min(1,b.paid/b.goal);
        bar.setAttribute('aria-valuemax',b.goal);bar.setAttribute('aria-valuenow',b.paid);
        bar.querySelector('i').style.width=share*100+'%';bar.querySelector('img').style.left=share*100+'%';
        const coin='<img alt="" src="../ui/toys/coins.webp">';
        const left=b.goal-b.paid,sums=[...new Set([50,200,500].map(n=>Math.min(n,left)))];
        const html=gift(seen)?'<button type="button" data-act="gift" aria-label="Подарок"><img alt="" src="../ui/toys/chest.webp"></button>'
            :waiting(seen)?'<button type="button" class="tb-gift" data-act="place" aria-label="Поставить подарок"><span class="tb-thing"><img alt="" src="'+WalkGifts.picture(TOWN_STAGES[seen].gift)+'"><img alt="" src="icons/pics/gift.webp"></span>'+
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" fill="none" stroke="#2f7a52" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg><img alt="" src="../ui/toys/house.webp"></button>'
            :now<0?'<b class="tb-yes" aria-label="Построено"><img alt="" src="../ui/toys/cheer.webp"></b>'
            :seen===now&&here[now]?sums.map((n,i)=>'<button type="button" data-give="'+n+'"'+(coins()<n||!store.ready?' class="poor" aria-disabled="true"':'')+' aria-label="'+n+' ₵"><span class="tb-coins c'+(i+1)+'">'+coin.repeat(i+1)+'</span><b>'+n+'</b></button>').join('')
            // Стрелка к стройке; если открыта другая, рядом её картинка.
            :'<button type="button" class="tb-go" data-act="go" aria-label="Показать дорогу">'+(seen===now?'':pic(now))+'<img alt="" src="../ui/toys/map_pin.webp"></button>';
        const acts=dlg.querySelector('.tb-acts');if(drawn!==html){acts.innerHTML=html;drawn=html;}
    }
    // index — щит, которого коснулись; без него — стройка, на которую сейчас собирают.
    function open(index){
        if(!store)return;if(!dlg)build();
        const now=current();seen=ready(index)?index:now<0?TOWN_STAGES.findLastIndex(s=>s.id):now;
        dlg.hidden=false;drawn=null;store.refresh();render();
    }
    function close(){if(dlg)dlg.hidden=true;}
    // Зовёт стройка в мире каждый кадр: место жителя и щита. Стройку убрали из мира — p=null.
    function near(p,at,index=0){
        const was=here[index],far=p?Math.hypot(p.x-at.x,p.z-at.z):Infinity;here[index]=far<14?at:null;
        if(!!was!==!!here[index])render();
        if(!pin){pin=document.createElement('button');pin.type='button';pin.id='town-pin';pin.hidden=true;pin.onclick=()=>open(pinOf);document.body.append(pin);}
        const pay=index===current(),show=far<5.5&&(!dlg||dlg.hidden)&&!!store&&(pay||gift(index));
        if(show){pinOf=index;globalThis.WorldPins?.set(pin,{img:pay?'../ui/toys/coins.webp':'../ui/toys/chest.webp',label:'Общая стройка',soft:true,at:{x:at.x,y:at.y+2.55,z:at.z}});}
        if(pinOf===index&&pin.hidden===show)pin.hidden=!show;
        if(here[index]&&(clock+=1)%1800===0)store?.refresh();   // взносы друзей видны без перезахода
    }
    // Окно открыто — камера поворачивается к вещи, которая сейчас вырастает. Палец ребёнка важнее.
    function show(x,z,index){if(dlg&&!dlg.hidden&&index===seen)aim={x,z,t:2.2};}
    function turn(yaw,p,dt,touching){
        if(!aim)return yaw;
        aim.t-=dt;if(touching||aim.t<=0||!dlg||dlg.hidden){aim=null;return yaw;}
        const d=Math.atan2(aim.x-p.x,aim.z-p.z)-yaw;
        return yaw+Math.atan2(Math.sin(d),Math.cos(d))*-Math.expm1(-dt*3);
    }
    // Стрелки к стройке (goal-trail.js). true — указатель занят стройкой.
    function lead(trail,p){
        if(leading<0)return false;
        const s=TOWN_STAGES[leading].spot;
        if(Math.hypot(p.x-s.x,p.z-s.z)<3){leading=-1;trail.hide();return false;}
        trail.show(s,{picture:'../ui/toys/spade.webp'});trail.update(p);return true;
    }
    return {attach,open,close,near,lead,show,turn,refresh:()=>store?.refresh(),
        get builds(){return store?.builds;},get store(){return store;},
        // Для «Моей дороги» (my-road.js): доля собранного на парк и построен ли он.
        roadProgress:()=>{const b=park();return b?Math.min(1,b.paid/b.goal):0;},roadDone:()=>{const b=park();return !!b&&b.paid>=b.goal;},
        // Пол под ногами (city.floorAt): стройки добавляют сюда (x,z,шагов готово) → высота или null.
        addFloor:(index,at)=>floors.push([index,at]),
        floorAt(x,z){for(const [i,at] of floors){const b=store?.builds[i],y=b&&b.paid?at(x,z,townSteps(b.paid,b.goal)):null;if(y!=null)return y;}return null;}};
})();
// Доски мостков в парке.
globalThis.CityBuild?.addFloor(0,(x,z,step)=>step>=9&&townDeckAt(x,z)?cityPlan.level+TOWN_PARK.deck.h:null);
if(typeof module!=='undefined')module.exports={townClears,townTools,townSite,TOWN_STAGES,TOWN_COIN,TOWN_PARK,townSteps,createTownStore,townBuildClear,townPondAt,townDeckAt,townParkObstacles};
