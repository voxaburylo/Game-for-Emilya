'use strict';
// Рыбалка — отдельная мини-игра. Открывается, когда житель подошёл к воде.
// Вид из-за плеча: рука держит удочку и крутит катушку, видно леску и поплавок.
// Касание воды — заброс; поплавок сам покажет поклёвку; кнопка с крючком — подсечка;
// держать кнопку с катушкой — подматывать (следи за кольцом натяжения, иначе леска лопнет).

// Dimensions in metres from the base, independent of the position of the bail.
function fishingPail(THREE){
    const root=new THREE.Group(),body=new THREE.Group();
    root.add(body);
    const metal=new THREE.MeshStandardMaterial({color:0xd5d9cf,metalness:.69,roughness:.28});
    const enamel=new THREE.MeshStandardMaterial({color:0x208984,metalness:.18,roughness:.27});
    const cream=new THREE.MeshStandardMaterial({color:0xffe7b4,roughness:.35});
    function part(geo,mat){
        const obj=new THREE.Mesh(geo,mat);
        obj.castShadow=obj.receiveShadow=true;body.add(obj);
        return obj;
    }
    function lathe(points,mat){
        return part(new THREE.LatheGeometry(points.map(([x,y])=>new THREE.Vector2(x,y)),48),mat);
    }
    // The inner wall returns inside the rolled lip, down past the waterline.
    lathe([[0,.005],[.118,.005],[.125,.012],[.15,.287],[.15,.294],[.144,.294],
        [.144,.287],[.119,.018],[0,.018]],enamel);
    lathe([[.124,.018],[.128,.02],[.128,.029],[.126,.031]],metal);
    lathe([[.123,.004],[.124,0],[.128,.001],[.129,.01],[.126,.014]],metal);
    lathe([[.143,.29],[.147,.286],[.153,.287],[.156,.292],[.155,.297],[.151,.3],[.144,.299],[.141,.295],[.143,.29]],metal);
    lathe([[.143,.201],[.145,.22]],cream);
    lathe([[.142,.19],[.1425,.194]],cream);
    for(const sign of [-1,1]){
        const lug=part(new THREE.CylinderGeometry(.019,.019,.014,16),metal);
        lug.rotation.z=Math.PI/2;lug.position.set(.149*sign,.254,0);
        const pin=part(new THREE.SphereGeometry(.009,12,8),cream);
        pin.position.set(.157*sign,.254,0);
    }
    const path=new THREE.CatmullRomCurve3([[-.158,0,0],[-.157,.057,0],[-.112,.137,0],[-.063,.16,0],
        [0,.16,0],[.063,.16,0],[.112,.137,0],[.157,.057,0],[.158,0,0]].map(v=>new THREE.Vector3(...v)));
    const wire=part(new THREE.TubeGeometry(path,40,.0038,8,false),metal);
    wire.position.y=.254;wire.rotation.x=-.98;
    const grip=lathe([[.004,-.066],[.012,-.066],[.015,-.06],[.017,0],[.015,.06],[.012,.066],[.004,.066]],
        new THREE.MeshStandardMaterial({color:0xc57838,roughness:.55}));
    grip.rotation.z=Math.PI/2;
    grip.position.set(0,.254+.16*Math.cos(.98),-.16*Math.sin(.98));
    const water=part(new THREE.CircleGeometry(.14,48),new THREE.MeshStandardMaterial({
        color:0x438e96,roughness:.12,metalness:.45}));
    water.castShadow=false;water.rotation.x=-Math.PI/2;water.position.y=.231;
    const ripple=part(new THREE.RingGeometry(.93,1,40),new THREE.MeshBasicMaterial({
        color:0xc6fffa,transparent:true,depthWrite:false}));
    ripple.rotation.x=-Math.PI/2;ripple.position.y=water.position.y+.001;
    ripple.visible=ripple.castShadow=ripple.receiveShadow=false;
    body.rotation.y=-.25;
    let age=1;
    function update(dt){
        if(age>=1)return;
        age=Math.min(1,age+dt/.62);
        body.rotation.z=Math.sin(age*13)*.035*(1-age)**2;
        ripple.visible=age<1;ripple.scale.setScalar(.015+.12*age);
        ripple.material.opacity=.85*(1-age);
    }
    return {root,water,update,splash(){age=0;}};
}

// Один контроллер на сессию. Снасть и обе руки движутся вместе, аниматор
// меняет только позу, не переключая состояния рыбы, наживки или подмотки.
function createAnglerPose(THREE,actor,holder,stand){
    const j=actor?.joints,{smoothstep:step,clamp}=THREE.MathUtils;
    const axis=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),right=new THREE.Vector3(),forward=new THREE.Vector3();
    const parent=new THREE.Quaternion(),rotation=new THREE.Quaternion();
    const gaze=new THREE.Vector3(),sight=new THREE.Vector3(),head=new THREE.Vector3();
    const size=actor?actor.height/1.72:1;
    let elapsed=0,heading=0,load=0,wind=0,blend=0,strike=0,focus=0,lastState='';
    function turn(bone,direction,angle){
        axis.copy(direction).applyQuaternion(bone.parent.getWorldQuaternion(parent).invert());
        bone.quaternion.premultiply(rotation.setFromAxisAngle(axis,angle));
    }
    function update(dt,G,gear,held,reel,visibleFloat){
        const casting=G.state==='casting',fight=G.state==='fight',retrieve=G.state==='retrieve';
        const bite=G.state==='bite',waiting=G.state==='waiting';
        const target=casting?G.cast.target:fight?G.fish.pos:retrieve?G.hook:bite||waiting?G.floatPos:null;
        const reach=target?Math.atan2(stand.x-target.x,Math.max(.7,stand.z-target.z)):0;
        const ease=1-Math.exp(-dt*10);
        heading+=(clamp(reach,-1.1,1.1)-heading)*(1-Math.exp(-dt*13));
        right.set(Math.cos(heading),0,-Math.sin(heading));
        forward.set(-Math.sin(heading),0,-Math.cos(heading));
        elapsed+=dt;
        const raise=step(elapsed,0,.36),idle=.012*Math.sin(3.1*elapsed);
        // Разгон до отпускания лески на 0,38 с, проводка вперёд, возврат.
        const t=casting?G.t:0;
        const back=step(t,0,.26)-step(t,.26,.485);
        const send=step(t,.27,.51)-step(t,.51,.85);
        if(fight&&lastState!=='fight')strike=1;
        strike*=Math.exp(-dt*7);
        lastState=G.state;
        load+=((fight?clamp(G.tension/gear.rod.power,0,1):0)-load)*ease;
        wind+=((held&&(fight||retrieve)?1:0)-wind)*ease;
        const pulse=wind*Math.sin(G.reelTurns*Math.PI*2);
        const pull=.125*load+.07*strike;
        const pitch=.63+idle-.33*(1-raise)+.70*back-.28*send+pull*2.8-.075*wind+.025*pulse;
        const bend=fight?Math.min(1.1,load*1.3):(bite&&G.bite?.ready ? .08 : .02+.12*back+.24*send);
        if(!actor){
            holder.position.set(stand.x+.25,stand.y+1.1,stand.z-.3);
            holder.rotation.set(pitch-Math.PI/2,heading,0,'YXZ');
            return bend;
        }
        // Сначала плечи и взгляд, затем обе кисти. keepPose восстанавливает
        // исходный клип перед следующим кадром, поэтому наклон не накапливается.
        actor.play('fish',24,dt,undefined,true);
        turn(j.spine,up,.40*heading-.15*back+.09*send);
        turn(j.spine,right,pull+.092*back-.115*send-.045*wind+.012*pulse);
        turn(j.neck,up,.41*heading+.10*back-.065*send);
        turn(j.neck,right,-.75*pull-.055*back+.06*send-.04*wind);
        // Корпус направлен к месту заброса. После схода лески следим
        // за дугой поплавка, затем за его погружением, крючком или рыбой.
        const look=visibleFloat&&(waiting||bite||casting&&t>.38)?visibleFloat:target;
        focus+=((look?1:0)-focus)*ease;
        if(focus>.001){
            j.head.getWorldPosition(head);
            if(look){
                sight.subVectors(look,head).normalize();
                gaze.lerp(sight,1-Math.exp(-dt*16)).normalize();
            }
            aimWorkHead(actor,head.add(gaze),focus);
        }
        placeGardenSpade(holder,j);
        holder.position.addScaledVector(forward,size*(.095*send-.05*back-.065*load+.014*pulse));
        holder.position.y+=size*(.135*back-.057*send+.098*load-.12*(1-raise)-.036*wind);
        holder.rotation.set(pitch-Math.PI/2,heading,0,'YXZ');
        // При замахе поддерживаем рукоять. После заброса перехватываем
        // катушку и следуем за её реальной ручкой, включая пробуксовку.
        blend+=((fight||retrieve||waiting||bite?1:0)-blend)*ease;
        poseFishingGrip(actor,holder,reel?.knob,step(blend,0,1));
        return bend;
    }
    return {update};
}

const FishingGame=(()=>{
    let session=null,resting=null,prepared=null;
    // A single short-lived berth. Never share a scene across saves, outfits or shores.
    function sceneKey(opts,weather){
        return JSON.stringify([weather,opts.place,opts.hero||globalThis.walkHero?.model,opts.look,opts.bank,!!opts.debug,
            savedGraphicsMode(),mobileGraphics()]);
    }
    function prepare(place){
        if(session||resting)return;
        const sky=FishingWeather[FishingWeather.pick()].sky;
        if(prepared?.sky===sky&&prepared.place===place)return;
        clearTimeout(prepared?.timer);
        const images=new Map();
        for(const url of ['fishing/sky-'+sky+'.jpg','fishing/bed-diff.jpg','fishing/bed-nor.jpg','models/water-normals.jpg',
            ...(place==='pier'?[]:['models/ground-grass.webp'])]){
            const image=new Image();image.decoding='async';image.src=url;images.set(url,image);
            image.decode?.().catch(()=>{});
        }
        if(place==='pier')pierBuffer();
        const gear=FishingTackle.current();
        const kit=prepared={sky,place,images,rod:gear.rod,reel:gear.reel};
        kit.timer=setTimeout(()=>{if(prepared===kit)prepared=null;},20000);
        FishingTackle.prefetch().then(()=>{
            if(prepared!==kit)return;
            kit.rodModel=FishingTackle.models.rod(THREE,gear.rod,gear.reel);
            kit.float=FishingTackle.models.float(THREE);
            kit.lure=FishingTackle.models.lure(THREE);
        }).catch(()=>{});
    }
    const svg=(body,vb='0 0 48 48')=>`<svg viewBox="${vb}" aria-hidden="true">${body}</svg>`;
    const icons={
        close:svg('<path d="M14 14l20 20M34 14L14 34" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>'),
        box:svg('<rect x="7" y="18" width="34" height="20" rx="4" fill="#3f6b52"/><rect x="7" y="18" width="34" height="7" rx="3" fill="#2f5240"/><path d="M18 18v-4a2 2 0 012-2h8a2 2 0 012 2v4" fill="none" stroke="#2f5240" stroke-width="3"/><rect x="21" y="22" width="6" height="5" rx="1.5" fill="#e8a92e"/>'),
        hook:svg('<path d="M30 7v20a9 9 0 11-18 0v-3" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round"/><path d="M12 24l-4 5h7z" fill="currentColor"/><circle cx="30" cy="7" r="3" fill="none" stroke="currentColor" stroke-width="2.5"/>'),
        reel:svg('<circle cx="24" cy="24" r="12" fill="none" stroke="currentColor" stroke-width="4"/><circle cx="24" cy="24" r="4" fill="currentColor"/><path d="M24 24l13-9" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><circle cx="38" cy="14" r="4.5" fill="currentColor"/>'),
        coin:svg('<circle cx="24" cy="24" r="17" fill="#e8a92e"/><circle cx="24" cy="24" r="12.5" fill="none" stroke="#b97c12" stroke-width="2.5"/><path d="M27 17a7 7 0 100 14" fill="none" stroke="#8a5a08" stroke-width="3.2" stroke-linecap="round"/>'),
        keep:svg('<path d="M10 25l9 9 19-20" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
        release:svg('<path d="M8 30c6 6 26 6 32-6M8 30l-1-9M8 30l9-2" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M22 14c5-5 13-3 15 3-6 4-12 3-15-3zM22 14l-5-3 1 6" fill="currentColor"/>'),
        snap:svg('<path d="M6 30c8-2 12-10 16-10M42 18c-8 2-12 10-16 10" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M22 14l2 6 2-6M22 34l2-6 2 6" stroke="#ff6a3d" stroke-width="3" fill="none" stroke-linecap="round"/>'),
        sun:svg('<circle cx="24" cy="24" r="8" fill="#f4c542"/><g stroke="#f4c542" stroke-width="3.5" stroke-linecap="round"><path d="M24 6v5M24 37v5M6 24h5M37 24h5M11 11l3.5 3.5M33.5 33.5L37 37M37 11l-3.5 3.5M14.5 33.5L11 37"/></g>'),
        cloud:svg('<circle cx="17" cy="19" r="6" fill="#f4c542"/><path d="M14 36h20a7 7 0 000-14 9 9 0 00-17 2 6 6 0 00-3 12z" fill="#eef2f5" stroke="#9fb0bc" stroke-width="2"/>'),
        rain:svg('<path d="M12 28h22a7 7 0 000-14 9 9 0 00-17 2 6 6 0 00-5 12z" fill="#d6dde3" stroke="#8495a3" stroke-width="2"/><path d="M16 33l-2 6M24 33l-2 6M32 33l-2 6" stroke="#4d8cc9" stroke-width="3" stroke-linecap="round"/>'),
        morning:svg('<path d="M6 32h36" stroke="#9fb0bc" stroke-width="3" stroke-linecap="round"/><path d="M14 32a10 10 0 0120 0" fill="#f6a65a"/><path d="M8 38h32" stroke="#c9d3da" stroke-width="3" stroke-linecap="round"/>'),
        evening:svg('<path d="M30 10a14 14 0 1010 21A12 12 0 0130 10z" fill="#c9b6e8"/>'),
        bucket:svg('<path d="M10 16h28l-3 24a3 3 0 01-3 2.6H16A3 3 0 0113 40z" fill="#208984"/><path d="M10 16h28" stroke="#c2d3ce" stroke-width="3" stroke-linecap="round"/><path d="M11.5 25h25M12.6 34h22.8" stroke="#ffe7b4" stroke-width="2.2"/><path d="M12 16c0-13 24-13 24 0" fill="none" stroke="#4a4a4a" stroke-width="2.2"/><path d="M19 15c3-5 9-6 13-3-3 4-9 5-13 3zM19 15l-4-3 0 6" fill="#9fb7a8"/>'),
        fishRod:svg('<path d="M5 44L41 6" stroke="#6b4a2b" stroke-width="3.2" stroke-linecap="round"/><circle cx="12" cy="37" r="3.2" fill="#3b3f44"/><path d="M41 6v13" stroke="#5d6b72" stroke-width="1.2"/><path d="M14 30c6-9 19-11 27-4-7 8-20 9-27 4z" fill="#3f8a5f"/><path d="M14 30c6-9 19-11 27-4" fill="none" stroke="#2b6544" stroke-width="1.2"/><path d="M15 30l-7-6 1 12z" fill="#2f7a52"/><path d="M24 25l4-5 4 4" fill="#2f7a52"/><circle cx="35" cy="26" r="1.7" fill="#fff"/><circle cx="35.4" cy="26" r=".8" fill="#123"/>')
    };
    icons.goal=svg('<circle cx="24" cy="24" r="17" fill="#fff" stroke="#d8432c" stroke-width="5"/><circle cx="24" cy="24" r="9" fill="none" stroke="#d8432c" stroke-width="5"/><circle cx="24" cy="24" r="3" fill="#d8432c"/>');
    const weatherIcon={sunny:'sun',cloudy:'cloud',rain:'rain',morning:'morning',evening:'evening',night:'evening',wetnight:'rain'};

    // ---------- звуки (синтез, без файлов) ----------
    function sounds(){
        const bus=globalThis.GameAudio;
        const shake=(dur,from,to,vol,q=1,delay=0)=>bus?.burst(from,to,dur,vol,{q,delay,type:'noise',attack:.008});
        function splash(s=1){
            shake(.45+.37*s,1720,370,.38*s,.7);
            shake(.31,3800,1270,.12*s,1,.087);
            bus?.burst(170,72,.22,.11*s);
        }
        function click(freq=2400,vol=.05,delay=0){
            shake(.045,freq*.85,freq*.4,vol*2,1.3,delay);
            bus?.burst(freq*.47,freq*.32,.028,vol*.7,{delay,attack:.002});
        }
        return {
            wake:()=>bus?.wake(),splash,click,
            plop(){
                shake(.2,1380,390,.18);
                bus?.burst(330,660,.126,.087,{delay:.013});
                bus?.burst(486,813,.085,.046,{delay:.09});
            },
            cast:()=>shake(.43,3700,460,.15,2.1),
            drag:()=>{click(3050,.04);click(2470,.032,.021);},
            snap:()=>{shake(.14,4200,1350,.29,3);bus?.burst(924,311,.09,.067);},
            ambient(on,rain){if(bus)bus.fishing=on?{rain}:null;}
        };
    }

    async function open(opts={}){
        if(session)return;
        const earth=opts.earth;
        const weatherId=opts.weather||FishingWeather.pick();
        const W=FishingWeather[weatherId];
        const key=sceneKey(opts,weatherId);
        if(resting){
            const old=resting;resting=null;clearTimeout(old.timer);
            if(old.key===key&&old.earth===earth&&old.valid())return old.resume(opts);
            old.dispose();
        }
        const kit=prepared;prepared=null;clearTimeout(kit?.timer);
        const S=sounds();
        const root=document.createElement('div');root.id='fishing-game';
        root.innerHTML=`<canvas></canvas>
            <div class="fg-wait"></div>
            <button class="fg-btn fg-close" aria-label="Вийти">${icons.close}</button>
            <div class="fg-top">
                <span class="fg-weather" title="Погода">${icons[weatherIcon[weatherId]]}</span>
                <button class="fg-btn fg-bait" aria-label="Наживка"><i></i><b></b></button>
                <button class="fg-btn fg-shop" aria-label="Крамниця снастей">${icons.box}</button>
            </div>
            <button class="fg-btn fg-bucket" aria-label="Відро з рибою">${icons.bucket}<b></b></button>
            <div class="fg-bucket-panel" hidden></div>
            <button class="fg-btn fg-goals" aria-label="Цілі">${icons.goal}<b></b></button>
            <div class="fg-goals-panel" hidden></div>
            <div class="fg-boss" hidden><img alt=""><span><i></i></span></div>
            <div class="fg-cheer" hidden></div>
            <div class="fg-alert" hidden>!</div>
            <div class="fg-coach" hidden><span class="fg-hand"></span><em></em></div>
            <i class="fg-flybait" hidden></i>
            <div class="fg-meter" hidden><span class="fg-dist"></span></div>
            <button class="fg-action" aria-label="Підсікти" hidden>
                <svg class="fg-ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" class="fg-ring-bg"/><circle cx="50" cy="50" r="45" class="fg-ring-val"/></svg>
                <span class="fg-ic"></span>
            </button>
            <div class="fg-step" hidden><i class="fg-pic"></i><em></em></div>
            <div class="fg-tip" hidden><span class="fg-finger"></span><em>Торкнися води</em></div>
            <div class="fg-flash" hidden></div>
            <section class="fg-card" hidden></section>
            <section class="fg-shop-panel" hidden></section>`;
        document.body.appendChild(root);
        const $=s=>root.querySelector(s);
        const canvas=$('canvas');
        const scene=new THREE.Scene();
        const camera=new THREE.PerspectiveCamera(52,1,.05,1500);
        camera.layers.enable(1);
        // Где стоит житель в игре: на мостках (place:'pier') или на берегу с камышом (по умолчанию).
        const onPier=opts.place==='pier';
        const mobile=mobileGraphics();
        let renderer,resolution,world;
        try{
            renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
            enableLegacySkinning(THREE,renderer);
            resolution=sceneResolution(renderer,root,mobile,savedGraphicsMode());
            renderer.outputColorSpace=THREE.SRGBColorSpace;
            renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
            renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
            world=createFishingWorld(THREE,{renderer,scene,camera,weather:W,images:kit?.images,shore:onPier?4:1,land:!onPier});
        }catch(error){
            // An invisible overlay must never intercept taps after a failed allocation.
            root.remove();
            renderer?.dispose();
            renderer?.forceContextLoss?.();
            throw error;
        }
        const UNDER=world.UNDER;
        let raf=0,drawn=false,disposed=false,unzoomTimer;
        const current={close};
        session=current;
        // Переход: основной мир плавно приближается к воде, пока грузится рыбалка; потом рыбалка проявляется.
        const zoomed=[...document.querySelectorAll('canvas')].filter(c=>!root.contains(c)&&c.getBoundingClientRect().width>100&&getComputedStyle(c).visibility!=='hidden');
        const zx=opts.at?.x??innerWidth/2,zy=opts.at?.y??innerHeight*.55;
        const styles=zoomed.map(c=>({filter:c.style.filter,transform:c.style.transform,
            transformOrigin:c.style.transformOrigin,transition:c.style.transition}));
        let zoomActive=true;
        for(const c of zoomed){c.style.transformOrigin=zx+'px '+zy+'px';c.style.transition='transform .45s ease-out';
            requestAnimationFrame(()=>{if(!zoomActive)return;c.style.transform='scale(1.24)';});}
        function unzoom(){
            if(!zoomActive)return;
            zoomActive=false;
            zoomed.forEach((c,i)=>Object.assign(c.style,styles[i]));
        }
        function reveal(){
            globalThis.FishingGame.active=true;
            root.classList.add('fg-in');
            unzoomTimer=setTimeout(unzoom,320);
        }

        const gl=renderer.getContext();
        function resizeWater(){
            world.resize(gl.drawingBufferWidth,gl.drawingBufferHeight);
        }
        function resize(){
            const w=root.clientWidth,h=root.clientHeight;
            resolution.resize();
            if(!w||!h)return;
            camera.aspect=w/h;
            // Узкий экран (телефон стоя) — шире угол, чтобы поместились рука и поплавок.
            camera.fov=w/h<.8?68:w/h<1.2?60:52;camera.updateProjectionMatrix();
            resizeWater();
        }
        const onResize=mobile?tabletResize(root,resize):resize;
        resize();

        // ---------- мостки, на которых стоит житель ----------
        const deckY=onPier?.62:world.landHeight(0,.35),stand=new THREE.Vector3(0,deckY,.35);
        let pierDeck;
        const pierReady=(async()=>{
            if(!onPier)return;
            try{
                const buf=await pierBuffer();if(!buf)throw new Error('pier');
                const {scene:pier}=await new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf.slice(0),'fishing/',ok,no));
                const box=new THREE.Box3().setFromObject(pier),size=box.getSize(new THREE.Vector3());
                const wrap=new THREE.Group();wrap.add(pier);
                if(size.x>size.z)pier.rotation.y=Math.PI/2;
                wrap.updateMatrixWorld(true);
                // Мостки в настоящих метрах. Ищем высоту настила лучом сверху.
                const b2=new THREE.Box3().setFromObject(wrap),cx=(b2.min.x+b2.max.x)/2;
                const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
                const deckAt=z=>{ray.set(new THREE.Vector3(cx,b2.max.y+1,z),down);const h=ray.intersectObject(wrap,true).filter(x=>x.face&&x.face.normal.y>.3);return h.length?h[h.length-1].point.y:null;};
                // Верх настила = самое частое значение высоты по длине мостков.
                const hs=[];for(let z=b2.min.z+.5;z<b2.max.z-.5;z+=.5){ray.set(new THREE.Vector3(cx,b2.max.y+1,z),down);const h=ray.intersectObject(wrap,true).find(x=>x.face&&Math.abs(x.face.normal.y)>.5);if(h)hs.push({z,y:h.point.y});}
                const ys=hs.map(h=>Math.round(h.y*10)/10),count={};ys.forEach(y=>count[y]=(count[y]||0)+1);
                const top=+Object.keys(count).sort((x,y)=>count[y]-count[x])[0];
                const flat=hs.filter(h=>Math.abs(h.y-top)<.12);
                // Край над водой — тот конец ровного настила, где нет спуска к берегу.
                const zA=flat[0].z,zB=flat[flat.length-1].z;
                const lowA=hs.filter(h=>h.z<zA).length,lowB=hs.filter(h=>h.z>zB).length;
                const flip=lowA<lowB;// спуск сзади (у +z) — так и надо
                if(flip){pier.rotation.y+=Math.PI;wrap.updateMatrixWorld(true);}
                const edge=flip?-zB:zA;
                wrap.position.set(-cx,deckY-top,-.9-edge);
                wrap.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;o.layers.enable(UNDER);}});
                scene.add(wrap);pierDeck=wrap;
            }catch(e){
                // Нет модели — простые мостки из досок.
                const wood=new THREE.MeshStandardMaterial({color:0x6b5137,roughness:.9});
                for(let i=0;i<26;i++){const b=new THREE.Mesh(new THREE.BoxGeometry(1.8,.05,.18),wood);b.position.set(0,deckY-.025,-.8+i*.21);b.castShadow=b.receiveShadow=true;scene.add(b);}
                for(const x of [-.8,.8])for(const z of [-.7,2,5]){const p=new THREE.Mesh(new THREE.CylinderGeometry(.08,.09,3,10),wood);p.position.set(x,deckY-1.5,z);p.layers.enable(UNDER);scene.add(p);}
            }
        })();
        // Камыш и стрелолист у кромки воды — те же модели, что растут у реки в игре (models/reeds).
        const reedSway={value:0};
        if(!onPier)(async()=>{
            const load=async name=>{
                const buf=await fetch('models/reeds/'+name+'.mesh').then(r=>r.ok?r.arrayBuffer():null);if(!buf)return null;
                const [count,indices]=new Uint32Array(buf,0,2),data=new Float32Array(buf,8,count*8),g=new THREE.BufferGeometry();
                const packed=new THREE.InterleavedBuffer(data,8);
                g.setAttribute('position',new THREE.InterleavedBufferAttribute(packed,3,0));
                g.setAttribute('normal',new THREE.InterleavedBufferAttribute(packed,3,3));
                g.setAttribute('uv',new THREE.InterleavedBufferAttribute(packed,2,6));
                g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf,8+count*32,indices),1));
                const map=await new THREE.TextureLoader().loadAsync('models/reeds/'+name+'.webp');map.colorSpace=THREE.SRGBColorSpace;map.flipY=false;
                const mat=new THREE.MeshStandardMaterial({map,side:THREE.DoubleSide,alphaTest:.4,roughness:.85});
                // Лёгкое покачивание на ветру.
                mat.onBeforeCompile=sh=>{sh.uniforms.sway=reedSway;sh.vertexShader='uniform float sway;\n'+sh.vertexShader.replace('#include <begin_vertex>',
                    '#include <begin_vertex>\nfloat h=position.y*position.y;vec4 wp=instanceMatrix*vec4(0.,0.,0.,1.);transformed.x+=h*.09*sin(sway*1.7+wp.x*.8+wp.z*.5);transformed.z+=h*.05*sin(sway*1.3+wp.x*.6);');};
                return {g,mat};
            };
            const [sedge,arrow]=await Promise.all([load('sedge-1'),load('arrowhead-2')]);
            const rnd=(i,k)=>{const v=Math.sin(i*127.1+k*311.7)*43758.5453;return v-Math.floor(v);};
            const place=(kind,count,scale,inWater)=>{
                if(!kind)return;const m=new THREE.InstancedMesh(kind.g,kind.mat,count);const o=new THREE.Object3D();let n=0;
                for(let i=0;i<count*3&&n<count;i++){
                    const r0=rnd(i,inWater?3:1),x=(r0<.5?-1:1)*(1.3+Math.pow(rnd(i,11),1.7)*16);// гуще рядом с жителем, перед ним — чисто, чтобы видеть поплавок
                    // Вдоль кромки воды: где дно чуть ниже/выше уровня воды.
                    let z=0;for(let t=0;t<20;t++){const y=world.bedHeight(x,z);z-=(y-(inWater?-.22:.06))*2.2;}
                    z+=(rnd(i,7)-.5)*(inWater?1.2:.7);
                    o.position.set(x,Math.max(world.bedHeight(x,z),-.5),z);o.rotation.set(0,rnd(i,5)*6.28,0);
                    o.scale.setScalar(scale*(.75+.5*rnd(i,9)));o.updateMatrix();m.setMatrixAt(n++,o.matrix);
                }
                m.count=n;m.castShadow=true;m.layers.enable(UNDER);scene.add(m);
            };
            place(sedge,46,1.3,false);place(sedge,18,1.15,true);place(arrow,26,1.6,true);
        })().catch(e=>console.warn('reeds',e));

        // Кувшинки по бокам мостков (и немного у берега) — те же, что растут на реке в игре.
        // Перед жителем вода чистая, чтобы было видно поплавок.
        if(typeof bankFlowerGeometry==='function')try{
            const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
            const kinds=[[bankFlowerGeometry(THREE,'lily'),onPier?16:8],[bankFlowerGeometry(THREE,'waterBloom'),onPier?6:3]];
            const rnd=(i,k)=>{const v=Math.sin(i*91.7+k*47.3)*24634.6345;return v-Math.floor(v);};
            const o=new THREE.Object3D();
            kinds.forEach(([geo,count],kind)=>{
                const m=new THREE.InstancedMesh(geo,mat,count);let n=0;
                for(let i=0;i<count*6&&n<count;i++){
                    const side=rnd(i,kind+1)<.5?-1:1;
                    const x=side*(onPier?1.35+rnd(i,3)*3.6:2.6+rnd(i,3)*5);
                    const z=onPier?.8-rnd(i,4)*4.6:-1-rnd(i,4)*3.5;
                    if(world.bedHeight(x,z)>-.28)continue;// только над водой, не на берегу
                    const bloom=kind===1;
                    o.position.set(x,.012,z);o.rotation.set(0,rnd(i,5)*6.28,0);
                    o.scale.setScalar((bloom?1.1:1.3)*(.8+.5*rnd(i,9)));o.updateMatrix();m.setMatrixAt(n++,o.matrix);
                }
                m.count=n;m.receiveShadow=true;scene.add(m);
            });
        }catch(e){console.warn('lilies',e);}

        // ---------- житель ----------
        const hero=opts.hero||globalThis.walkHero?.model||(typeof ResidentChoice==='object'?ResidentChoice.selected:null)||'resident';
        let actor=null;
        // Всё грузится одновременно (житель, снасти, мостки) — так вход быстрее.
        const actorP=loadForestActor('resident',1.72,hero,opts.look||null).then(a=>{
            if(disposed){a.dispose?.();return;}
            actor=a;
            actor.body.position.copy(stand);actor.body.rotation.y=0;
            actor.body.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            scene.add(actor.body);actor.play('fish',24,.016);
        }).catch(e=>console.warn('fishing actor',e));

        // ---------- снасти ----------
        let gear=FishingTackle.current();
        let rod=null,reelApi=null,float,lure;
        const rodHolder=new THREE.Group();scene.add(rodHolder);
        let gearToken=0;
        // Приватні моделі снастей та мініатюр. Оточення і бібліотека риб спільні.
        function disposeGear(root){
            const resources=new Set();
            root.traverse(o=>{
                if(o.geometry)resources.add(o.geometry);
                if(o.skeleton)resources.add(o.skeleton);
                if(!o.material)return;
                for(const m of Array.isArray(o.material)?o.material:[o.material]){
                    if(resources.has(m))continue;
                    resources.add(m);
                    for(const [key,v] of Object.entries(m))if(v?.isTexture&&key!=='envMap')resources.add(v);
                }
            });
            for(const r of resources)r.dispose();
        }
        function syncGear(){
            const next=FishingTackle.current();
            if(next.rod!==gear.rod||next.reel!==gear.reel)buildGear();
            else gear=next;
            updateBaitButton();styleFloat();ensureMonster();
        }
        async function buildGear(){
            const token=++gearToken;
            gear=FishingTackle.current();
            const ready=token===1&&kit&&kit.rod===gear.rod&&kit.reel===gear.reel&&kit.rodModel;
            const next=await (ready||FishingTackle.models.rod(THREE,gear.rod,gear.reel));
            if(token!==gearToken||session!==current){disposeGear(next);return;}
            if(rod){rodHolder.remove(rod);disposeGear(rod);}
            rod=next;
            if(rod.userData.real){reelApi=rod.userData;}
            else{
                const reel=FishingTackle.makeReel(THREE,gear.reel);
                reel.position.copy(rod.userData.reelSeat);reel.rotation.set(0,Math.PI,0);rod.add(reel);
                rod.position.y=-.17;reelApi=reel.userData;
                const tipLocal=rod.userData.tip;rod.userData.tipWorld=out=>rod.localToWorld(out.copy(tipLocal));
            }
            rod.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            rodHolder.add(rod);
        }
        const floatP=Promise.all([kit?.float||FishingTackle.models.float(THREE),kit?.lure||FishingTackle.models.lure(THREE)]).then(([fl,lu])=>{
            float=fl;
            // Крепления лески уже учитывают исходный масштаб модели.
            if(mobile){
                const scale=1.55;
                float.scale.multiplyScalar(scale);
                float.userData.top.multiplyScalar(scale);
                float.userData.bottom.multiplyScalar(scale);
            }
            float.userData.base={scale:float.scale.x,top:float.userData.top.clone(),bottom:float.userData.bottom.clone()};
            styleFloat();
            scene.add(float);float.visible=false;
            lure=lu;lure.traverse(o=>o.layers?.enable(UNDER));scene.add(lure);lure.visible=false;
        });
        // Вид поплавка из магазина: размер и цвет антенны.
        function styleFloat(){
            if(!float?.userData.base)return;
            const f=gear.float,b=float.userData.base;
            float.scale.setScalar(b.scale*f.size);
            float.userData.top.copy(b.top).multiplyScalar(f.size);float.userData.bottom.copy(b.bottom).multiplyScalar(f.size);
            // Цветной колпачок на антенне — по нему видно, какой поплавок стоит.
            let cap=float.getObjectByName('float-cap');
            if(!cap){const k=1/b.scale;
                cap=new THREE.Mesh(new THREE.CylinderGeometry(.0045*k,.0045*k,.028*k,10),new THREE.MeshStandardMaterial({roughness:.35}));
                cap.name='float-cap';cap.position.copy(b.top).multiplyScalar(k);cap.position.y-=.012*k;cap.castShadow=true;float.add(cap);}
            cap.material.color.setHex(f.tint);cap.material.emissive.setHex(f.tint).multiplyScalar(.35);
        }
        const lineGeo=new THREE.BufferGeometry().setFromPoints(Array.from({length:40},()=>new THREE.Vector3()));
        const line=new THREE.Line(lineGeo,new THREE.LineBasicMaterial({color:0xeef6f2,transparent:true,opacity:.85}));line.frustumCulled=false;scene.add(line);
        const underGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);
        const underLine=new THREE.Line(underGeo,new THREE.LineBasicMaterial({color:0xcfe0d8,transparent:true,opacity:.5}));underLine.layers.set(UNDER);underLine.frustumCulled=false;scene.add(underLine);
        const baitBall=new THREE.Mesh(new THREE.SphereGeometry(.012,8,6),new THREE.MeshStandardMaterial({color:0xa0524a,roughness:.7}));baitBall.layers.set(UNDER);scene.add(baitBall);
        const gearP=buildGear();

        // ---------- рыбы у мостков ----------
        const fishes=[];
        const area={x0:-14,x1:14,z0:-34,z1:-2};
        async function spawnFish(id,kg,replace=null,cast=null){
            const model=await FishModels.get(id);
            if(replace){
                const i=fishes.indexOf(replace);
                if(i<0||G.cast!==cast)return;
                scene.remove(replace.model);replace.model.traverse?.(releaseFishMaterial);fishes.splice(i,1);
            }
            const len=FishSpecies.length(id,kg);
            model.scale.setScalar(len);
            model.traverse(o=>{o.layers.set(UNDER);});
            scene.add(model);
            const f={id,kg,len,model,pos:new THREE.Vector3(),vel:new THREE.Vector3(),heading:Math.random()*6.28,target:new THREE.Vector3(),wait:0,phase:Math.random()*10,interest:0,state:'roam'};
            f.pos.set(area.x0+Math.random()*(area.x1-area.x0),-1,area.z0+Math.random()*(area.z1-area.z0));
            f.pos.y=fishDepth(f);
            pickTarget(f);fishes.push(f);return f;
        }
        function fishDepth(f,x=f.pos.x,z=f.pos.z){
            const floor=world.bedHeight(x,z)+.12+f.len*.15;
            const deepPref=FishSpecies[f.id].deep;
            return Math.min(-.25-f.len*.2,floor+(-.3-floor)*(1-deepPref)*.8);
        }
        function pickTarget(f){
            f.target.set(area.x0+Math.random()*(area.x1-area.x0),0,area.z0+Math.random()*(area.z1-area.z0));
            f.target.y=fishDepth(f,f.target.x,f.target.z);f.wait=0;
        }
        // Стайка: несколько рыб того, что клюёт на текущую наживку, плюс случайные.
        let beginStock;
        const stockReady=new Promise(resolve=>{beginStock=resolve;}).then(async()=>{
            const initial=gear.baitId==='livebait'?'worm':gear.baitId;
            const ids=Array.from({length:7},(_,i)=>FishSpecies.roll(i<4?initial:['worm','bread','lure'][i%3],weatherId));
            for(const id of ids){
                if(disposed)return;
                await spawnFish(id,FishSpecies.weight(id));
                await new Promise(resolve=>setTimeout(resolve,85));
            }
        }).catch(e=>console.warn('fish stock',e));

        // ---------- состояние игры ----------
        const G={state:'ready',t:0,cast:null,hook:new THREE.Vector3(),floatPos:new THREE.Vector3(),floatVel:0,floatTilt:1,lineOut:0,
            bite:null,fish:null,tension:0,slack:0,reeling:false,reelTurns:0,lastClick:0,rodAim:new THREE.Vector3(0,0,-1),rodRaise:.0,
            lureDepth:0,shake:0,caught:null,splashes:[]};
        const tipW=new THREE.Vector3(),tmp=new THREE.Vector3(),tmp2=new THREE.Vector3();
        const ui={action:$('.fg-action'),ic:$('.fg-ic'),ring:$('.fg-ring-val'),meter:$('.fg-meter'),dist:$('.fg-dist'),tip:$('.fg-tip'),flash:$('.fg-flash'),card:$('.fg-card'),shop:$('.fg-shop-panel'),today:$('.fg-bucket'),bucketPanel:$('.fg-bucket-panel'),alert:$('.fg-alert'),coach:$('.fg-coach'),step:$('.fg-step'),goals:$('.fg-goals-panel'),flybait:$('.fg-flybait')};
        const RING=2*Math.PI*45;ui.ring.style.strokeDasharray=RING;
        function setAction(kind){
            ui.action.classList.remove('pulse');
            delete ui.action.dataset.level;
            ui.ring.style.strokeDashoffset=RING;
            ui.action.hidden=!kind;ui.action.dataset.kind=kind||'';
            if(kind==='hook'){ui.ic.innerHTML=statIcons.bite;ui.action.setAttribute('aria-label','Підсікти');}
            if(kind==='reel'){ui.ic.innerHTML=icons.reel;ui.action.setAttribute('aria-label','Підмотати');}
        }
        // Короткая надпись над кнопками (сама прячется).
        function say(t,pic='again'){const st=ui.step;st.dataset.say='1';st.querySelector('.fg-pic').dataset.pic=pic;st.className='fg-step';st.querySelector('em').textContent=t;st.hidden=false;clearTimeout(say.t);say.t=setTimeout(()=>{delete st.dataset.say;},2600);}
        // «−1» у кнопки наживки — видно, что червяк потрачен.
        function baitPop(t){const b=$('.fg-bait');const el=document.createElement('span');el.className='fg-pop';el.textContent=t;b.appendChild(el);setTimeout(()=>el.remove(),1200);}
        function flash(icon,cls=''){
            ui.flash.innerHTML=icons[icon]||icon;ui.flash.className='fg-flash '+cls;ui.flash.hidden=false;
            clearTimeout(flash.t);flash.t=setTimeout(()=>ui.flash.hidden=true,1300);
        }
        function updateBaitButton(){
            const b=$('.fg-bait');const c=FishingTackle.current();
            b.querySelector('i').style.background='center/contain no-repeat url("'+preview('bait',c.baitId)+'")';
            b.querySelector('b').textContent=c.bait.keep?'':c.baitLeft;
        }
        function renderToday(){
            const st=FishingTackle.state;const day=Math.floor(Date.now()/864e5);
            const list=st.today.day===day?st.today.list:[];
            const kgs=st.today.day===day?(st.today.kg||[]):[];
            ui.today.querySelector('b').textContent=list.length||'';
            ui.today.classList.toggle('fg-empty',!list.length);
            ui.bucketPanel.innerHTML=list.length?list.map((id,i)=>`<span class="fg-bucket-fish"><img src="models/catch-${id}.webp" alt=""><small>${kgs[i]!=null?String(kgs[i]).replace('.',','):''}</small></span>`).join('')
                :`<span class="fg-bucket-empty">${icons.bucket}</span>`;
        }
        renderToday();

        // ---------- заброс ----------
        const ray=new THREE.Raycaster(),ndc=new THREE.Vector2(),waterPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
        function waterPoint(e){
            const r=canvas.getBoundingClientRect();
            ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
            ray.setFromCamera(ndc,camera);
            const p=new THREE.Vector3();
            return ray.ray.intersectPlane(waterPlane,p)?p:null;
        }
        function castTo(p){
            if(G.state!=='ready')return;
            gear=FishingTackle.current();ensureMonster();
            if(gear.baitLeft<=0&&!gear.bait.keep){openShop('bait');return;}
            const from=stand.clone();from.y=0;
            const dir=p.clone().sub(from);dir.y=0;
            let d=dir.length();if(d<2.5){dir.setLength(2.5);d=2.5;}
            const reach=gear.rod.cast+(gear.bait.needs==='lure'?0:gear.float.cast);if(d>reach){dir.setLength(reach);d=reach;}
            // Чуть неточно, как у настоящего заброса.
            const spread=d*.04;
            const target=from.clone().add(dir).add(new THREE.Vector3((Math.random()-.5)*spread,0,(Math.random()-.5)*spread));
            target.z=Math.min(target.z,-2.2);
            if(!FishingTackle.useBait()){openShop('bait');return;}
            updateBaitButton();flyBait();if(!gear.bait.keep)baitPop('−1');
            G.state='casting';G.t=0;G.cast={target,dist:d,lure:gear.bait.needs==='lure'};
            G.nibble=null;G.bareHook=false;// новая наживка на крючке (раньше флаг не сбрасывался — после промаха рыба больше не клевала)
            S.cast();hideTip();
        }
        // ---------- ввод ----------
        let pressing=false,held=null;
        function menuOpen(){return !ui.shop.hidden||!ui.goals.hidden||!ui.bucketPanel.hidden;}
        function hideMenus(){
            release();
            ui.shop.hidden=ui.goals.hidden=ui.bucketPanel.hidden=true;
        }
        function pull(id){
            if(pressing||menuOpen())return;
            // A premature tap during the first tiny dips must not spend a child's bait.
            if(G.state==='bite'&&G.bite&&!G.bite.ready)return;
            if(G.state==='waiting'||G.state==='bite')strike();
            if(G.state==='fight'||G.state==='retrieve'){held=id;pressing=true;}
        }
        canvas.addEventListener('pointerdown',e=>{
            if(menuOpen()||pressing)return;
            S.wake();
            if(G.state==='ready'){const p=waterPoint(e);if(p&&p.z<stand.z-1.2)castTo(p);return;}
            pull(e.pointerId);
        });
        function release(e){
            if(e?.pointerId!=null&&e.pointerId!==held)return;
            pressing=false;held=null;
        }
        ui.action.addEventListener('pointerdown',e=>{e.stopPropagation();S.wake();pull(e.pointerId);});
        const keys=e=>{
            e.stopImmediatePropagation();
            if(e.code==='Escape'&&e.type==='keydown'){
                if(menuOpen())hideMenus();else close();
                return;
            }
            if(menuOpen())return;
            if(e.code==='Space'||e.code==='Enter'){
                e.preventDefault();
                if(e.type==='keydown'){if(!e.repeat)pull(e.code);}
                else if(held===e.code)release();
            }
        };
        function listen(){
            addEventListener('resize',onResize);
            document.addEventListener('visibilitychange',resolution.reset);
            addEventListener('pointerup',release);
            addEventListener('pointercancel',release);
            addEventListener('blur',release);
            document.addEventListener('visibilitychange',release);
            canvas.addEventListener('webglcontextlost',close);
            addEventListener('keydown',keys,true);addEventListener('keyup',keys,true);
        }
        listen();
        $('.fg-close').onclick=()=>close();
        $('.fg-shop').onclick=()=>openShop('rod');
        $('.fg-bait').onclick=()=>openShop('bait');
        $('.fg-goals').onclick=e=>{e.stopPropagation();if(ui.goals.hidden)openGoals();else ui.goals.hidden=true;};
        ui.goals.onclick=()=>{ui.goals.hidden=true;};

        // ---------- поклёвка ----------
        // Сценарии движения поплавка: dip — глубина погружения (м), tilt — 1 стоит / 0 лежит, drift — увод.
        const biteScripts={
            jerk:[{t:.0,dip:.012},{t:.12,dip:0},{t:.5,dip:.018},{t:.62,dip:0},{t:1.1,dip:.02},{t:1.2,dip:0,ready:true},{t:1.35,dip:.14,go:1},{t:2.5,dip:.16,go:1,end:true}],
            slow:[{t:0,dip:.006},{t:.6,dip:.0},{t:1.2,dip:.01},{t:1.8,dip:.02,go:.3,ready:true},{t:3.6,dip:.12,go:.6},{t:4.4,dip:.14,go:.6,end:true}],
            lift:[{t:0,dip:.004},{t:.5,dip:-.008},{t:1,dip:-.02,tilt:.6,ready:true},{t:1.8,dip:-.03,tilt:.05},{t:3.1,dip:.01,tilt:.2,go:.3,end:true}],
            take:[{t:0,dip:.01},{t:.25,dip:.0},{t:.45,dip:.16,go:1.4,ready:true},{t:1.7,dip:.2,go:1.6,end:true}],
            // плотва: частые мелкие тычки, потом резко топит
            quick:[{t:0,dip:.008},{t:.15,dip:0},{t:.3,dip:.01},{t:.45,dip:0},{t:.6,dip:.012},{t:.75,dip:0},{t:.95,dip:.1,go:.6,ready:true},{t:1.9,dip:.12,go:.6,end:true}],
            // окунь: смело топит и тащит в сторону
            drown:[{t:0,dip:.015},{t:.3,dip:.005},{t:.55,dip:.13,go:.9,ready:true},{t:2.3,dip:.15,go:1,end:true}],
            // карась: поплавок качается, ложится и поднимается, потом медленно уходит
            sway:[{t:0,dip:.004,tilt:.8},{t:.6,dip:-.004,tilt:1},{t:1.2,dip:.006,tilt:.7},{t:1.9,dip:-.015,tilt:.25,ready:true},{t:2.8,dip:.08,tilt:.6,go:.4},{t:4,dip:.1,go:.5,end:true}],
            // мелочь: дёргает, но не берёт — подсекать не надо
            nibble:[{t:0,dip:.006},{t:.12,dip:0},{t:.35,dip:.008},{t:.5,dip:0},{t:.8,dip:.005},{t:.95,dip:0},{t:1.3,dip:.004,end:true,small:true}]
        };
        function startBite(f){
            const s=FishSpecies[f.id];
            G.state='bite';G.bite={fish:f,t:0,script:biteScripts[s.bite],ready:false,dir:new THREE.Vector3(Math.random()-.5,0,-.5-Math.random()*.5).normalize(),dip:0,tilt:1};
            f.state='bite';
        }
        function strike(){
            if(G.state==='bite'&&G.bite.ready){
                hooked(G.bite.fish);return;
            }
            // Рано или впустую: рыба пугается, наживку надо проверить.
            if(G.state==='bite'){G.bite.fish.state='flee';G.bite.fish.interest=0;flash('release','fg-miss');}
            G.bite=null;reelIn(true);
        }
        function hooked(f){
            G.state='fight';G.fish=f;f.state='hooked';G.bite=null;
            G.slack=0;G.overload=0;f.stamina=1;f.burst=0;f.runDir=new THREE.Vector3(Math.random()-.5,0,-1).normalize();
            const s=FishSpecies[f.id];
            // кгс на рывке. Очень большую рыбу слабой удочкой тянуть трудно, но можно: предел — чуть сильнее лески.
            f.pull=Math.min(f.kg*s.power,gear.rod.power*1.1);
            if(s.monster){f.pull=gear.rod.power*.6;f.boss=true;showBoss(f);G.shake=.8;S.splash(1);}
            G.lineOut=Math.max(G.lineOut,f.pos.distanceTo(tipW));G.tension=f.pull*.6;
            setAction('reel');ui.meter.hidden=false;
            world.ring(G.floatPos.x,G.floatPos.z,1.4);S.splash(.6);
            if(!G.cast.lure)float.visible=true;
            G.shake=.35;
        }
        function reelIn(lostBait){
            release();G.bareHook=false;
            G.state='ready';G.bite=null;G.nibble=null;G.fish=null;G.cast=null;float.visible=false;lure.visible=false;
            setAction(null);ui.meter.hidden=true;G.tension=0;
            for(const f of fishes)if(f.state!=='roam')f.state='roam';
            syncGear();
        }

        // ---------- карточка улова ----------
        let showcase=null;
        // Первый трофей дня — полная награда, следующие меньше (GameBalance.daily.monster).
        const trophyPay=s=>earth?.dailyPay?.('monster',s.reward)??s.reward;
        // У вузькому вікні лишаємо місце для плеча ліворуч і картки знизу.
        function catchFrame(aspect,fov,len){
            const depth=Math.min(1.2,.6+len*.9),height=2*depth*Math.tan(fov*Math.PI/360);
            const narrow=aspect<.8;
            return {depth,x:narrow?.12*height*aspect:0,y:height*.09,
                size:Math.min(len,height*Math.min(.72,aspect*(narrow?.6:.82)))};
        }
        function landed(f){
            release();
            G.state='caught';setAction(null);ui.meter.hidden=true;float.visible=false;lure.visible=false;
            const s=FishSpecies[f.id];
            const record=FishingTackle.record(f.id,f.kg);
            // Рыба крупным планом перед камерой.
            showcase={fish:f,t:0};f.model.traverse(o=>o.layers.enableAll());
            hideBoss();if(s.monster)cheer();
            ui.card.classList.toggle('fg-monster',!!s.monster);
            ui.card.innerHTML=`${s.monster?'<div class="fg-card-wow">★ ★ ★</div>':''}<div class="fg-card-name">${s.name}${record?' <span class="fg-record">★</span>':''}</div>
                <div class="fg-card-kg">${f.kg.toFixed(2).replace('.',',')} <small>кг</small></div>
                ${s.monster?`<div class="fg-card-reward">${icons.coin}<b>+${trophyPay(s)}</b></div>`:''}
                <div class="fg-card-row"><button class="fg-keep" aria-label="${s.monster?'Отримати монети':'У відро'}">${s.monster?icons.coin:icons.bucket}<i>${icons.keep}</i></button><button class="fg-release" aria-label="Відпустити"><img src="${fishPic(f.id)}" alt="">${statIcons.wave}</button></div>`;
            ui.card.hidden=false;
            ui.card.querySelector('.fg-keep').onclick=()=>finishCatch(true);
            ui.card.querySelector('.fg-release').onclick=()=>finishCatch(false);
            S.splash(.4);
            globalThis.Skills?.addXp?.('fishing',4+Math.round(f.kg*3));
        }
        // Забрать или отпустить рыбу с карточки: рюкзак, ведро, монеты, цели.
        function settleCatch(keep){
            const f=showcase.fish;
            const sp=FishSpecies[f.id];
            if(sp.monster){
                // Трофей: в ведро не влезет — монеты и запись в целях; рыбу отпускаем.
                if(keep&&earth?.family){
                    let n=sp.reward;
                    if(earth.earnDaily)n=earth.earnDaily('monster',n);else{earth.family.coins+=n;earth.save?.();}
                    if(n>0)coinPop(n);
                }
                keep=false;
            }
            if(keep){
                // В рюкзак — своим видом (виды есть в fishStock, earth.js); незнакомый — как «Рыба».
                const id=(typeof fishStock==='object'&&Object.hasOwn(fishStock,f.id))?f.id:'fish';
                if(earth?.recordCatch?.(id)===false){
                    ui.card.querySelector('.fg-card-name').textContent='↻ Не збережено. Спробуй ще раз';
                    return false;
                }
                FishingTackle.addToday(f.id,f.kg);
                // Рыба летит в ведро на мостках.
                flights.push({model:f.model,from:f.model.position.clone(),s0:f.model.scale.x,t:0});f.model=null;
            }else{
                globalThis.Skills?.addXp?.('fishing',2);
                world.ring(f.pos.x,f.pos.z,1.2);
            }
            showcase=null;ui.card.hidden=true;
            if(f.model){scene.remove(f.model);f.model.traverse?.(releaseFishMaterial);}fishes.splice(fishes.indexOf(f),1);
            checkGoals();
        }
        // The geometry and maps belong to FishModels, only the swim material is per fish.
        function releaseFishMaterial(o){if(o.isMesh)o.material.dispose();}
        function finishCatch(keep){
            if(!showcase)return;
            if(settleCatch(keep)===false)return;
            // Вместо пойманной подплывает новая.
            const bait=FishingTackle.current().baitId;
            if(bait==='livebait')ensureMonster();
            else{const id=FishSpecies.roll(bait,weatherId);spawnFish(id,FishSpecies.weight(id));}
            reelIn();
        }

        // ---------- пойманную рыбу видно сквозь воду ----------
        // Сквозь мутную воду рыба почти не видна, поэтому поверх воды рисуем её
        // полупрозрачную копию с голубоватым оттенком воды. Чем глубже рыба, тем копия бледнее.
        let ghost=null,ghostOf=null;
        function fishGhost(f){
            const m=f&&f.model;
            if(ghostOf!==m){
                if(ghost){scene.remove(ghost);ghost.traverse(o=>{if(o.isMesh)o.material.dispose();});ghost=null;}
                ghostOf=m;
                if(m){
                    ghost=m.clone(true);
                    ghost.traverse(o=>{o.layers.set(0);if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;o.material.depthWrite=false;
                        o.material.color=new THREE.Color(.95,1.05,1.05);o.material.emissive=new THREE.Color(.05,.08,.08);o.material.opacity=0;o.renderOrder=5;o.castShadow=false;o.frustumCulled=false;}});
                    scene.add(ghost);
                }
            }
            if(!ghost)return;
            // Копия лежит сплющенной прямо у поверхности: иначе её закрывает сама вода.
            ghost.position.copy(m.position);ghost.position.y=Math.max(m.position.y,.015);
            ghost.quaternion.copy(m.quaternion);ghost.scale.set(m.scale.x,m.scale.y*.12,m.scale.z);
            const depth=Math.max(0,-m.position.y);
            const a=(G.clear||0)*.75*Math.max(0,1-depth/1.2);
            ghost.visible=a>.02;ghost.traverse(o=>{if(o.isMesh)o.material.opacity=a;});
        }

        // ---------- рыба-монстр ----------
        // На живца (особая удочка) в реке всегда ходит один монстр.
        function ensureMonster(){
            if(FishingTackle.current().baitId!=='livebait')return;
            if(ensureMonster.busy||fishes.some(f=>FishSpecies[f.id].monster))return ensureMonster.busy;
            const ids=Object.keys(FishSpecies).filter(k=>FishSpecies[k]?.monster&&!FishSpecies[k].hidden);
            const id=ids[Math.random()*ids.length|0];if(!id)return;
            // Модель грузится не сразу: пока грузится, второго монстра не запускаем.
            ensureMonster.busy=spawnFish(id,FishSpecies.weight(id)).finally(()=>{ensureMonster.busy=null;});
            return ensureMonster.busy;
        }
        const fishPic=id=>'models/catch-'+id+'.webp';
        function showBoss(f){const b=$('.fg-boss');b.querySelector('img').src=fishPic(f.id);b.hidden=false;bossBar(f);}
        function bossBar(f){$('.fg-boss i').style.width=Math.round(f.stamina*100)+'%';}
        function hideBoss(){$('.fg-boss').hidden=true;}
        // Праздник: звёзды и конфетти на весь экран.
        function cheer(){
            const c=$('.fg-cheer');c.innerHTML='';
            const colors=['#ffd23d','#ff6b3d','#3fd27a','#4fb4ff','#ff5fa8'];
            for(let i=0;i<46;i++){const e=document.createElement('i');e.style.left=Math.random()*100+'%';e.style.background=colors[i%5];
                e.style.animationDelay=(Math.random()*.6).toFixed(2)+'s';e.style.animationDuration=(1.6+Math.random()*1.4).toFixed(2)+'s';e.style.transform=`rotate(${Math.random()*360|0}deg)`;c.appendChild(e);}
            c.hidden=false;clearTimeout(cheer.t);cheer.t=setTimeout(()=>{c.hidden=true;c.innerHTML='';},3600);
            S.splash(1);
        }
        function coinPop(n){const el=document.createElement('div');el.className='fg-coinpop';el.innerHTML=`${icons.coin}<b>+${n}</b>`;root.appendChild(el);setTimeout(()=>el.remove(),1800);}

        // ---------- цели рыбалки (картинки, без чтения) ----------
        const normalIds=Object.keys(FishSpecies).filter(k=>FishSpecies[k]?.name&&!FishSpecies[k].monster);
        const goals=[
            {id:'first',  pics:['perch'],            need:()=>1,              have:st=>total(st),                      reward:10},
            {id:'ten',    pics:['roach','perch','bream'],need:()=>10,         have:st=>total(st),                      reward:30},
            {id:'big',    pics:['carp'],kg:2,         need:()=>1,              have:st=>(st.biggest||0)>=2?1:0,          reward:25},
            {id:'kinds5', pics:['pike','zander','trout'],need:()=>5,          have:st=>kinds(st),                      reward:40},
            {id:'all',    pics:normalIds.slice(0,4), need:()=>normalIds.length,have:st=>kinds(st),                      reward:100},
            {id:'pike',   pics:['pike'],             need:()=>1,              have:st=>(st.caught?.pike||0),           reward:20},
            {id:'sturgeon',pics:['sturgeon'],monster:1,need:()=>1,            have:st=>(st.caught?.sturgeon||0),       reward:50},
            {id:'crocodile',pics:['crocodile'],monster:1,need:()=>1,          have:st=>(st.caught?.crocodile||0),      reward:100,hidden:()=>!FishSpecies.crocodile||FishSpecies.crocodile.hidden},
        ];
        function total(st){return Object.entries(st.caught||{}).reduce((a,[k,n])=>a+(FishSpecies[k]?.monster?0:n),0);}
        function kinds(st){return normalIds.filter(k=>st.caught?.[k]).length;}
        function checkGoals(){
            const st=FishingTackle.state;st.goals??={};let got=0;
            for(const g of goals){if(g.hidden?.()||st.goals[g.id])continue;if(g.have(st)>=g.need()){st.goals[g.id]=1;got+=g.reward;}}
            if(got){if(earth?.family){earth.family.coins+=got;earth.save?.();}FishingTackle.save();coinPop(got);
                const b=$('.fg-goals');b.classList.remove('fg-got');void b.offsetWidth;b.classList.add('fg-got');}
            goalBadge();
        }
        function goalBadge(){const st=FishingTackle.state;const left=goals.filter(g=>!g.hidden?.()&&!st.goals?.[g.id]).length;$('.fg-goals b').textContent=left||'';}
        function openGoals(){
            hideMenus();
            const st=FishingTackle.state;const p=ui.goals;
            p.innerHTML=goals.filter(g=>!g.hidden?.()).map(g=>{
                const done=!!st.goals?.[g.id],need=g.need(),have=Math.min(need,g.have(st));
                const pics=g.pics.map((id,i)=>`<img src="${fishPic(id)}" alt="" style="--i:${i}">`).join('');
                return `<div class="fg-goal${done?' done':''}${g.monster?' monster':''}">
                    <div class="fg-goal-pics n${g.pics.length}">${pics}${g.kg?`<span class="fg-goal-kg">${g.kg} кг</span>`:''}</div>
                    <div class="fg-goal-bar"><i style="width:${have/need*100}%"></i><span>${have}/${need}</span></div>
                    <div class="fg-goal-prize">${done?icons.keep:`${icons.coin}<b>${g.reward}</b>`}</div></div>`;}).join('');
            p.hidden=false;
        }
        goalBadge();

        // ---------- магазин снастей ----------
        const previews={};
        function preview(kind,id){
            const key=kind+id;if(previews[key])return previews[key];
            const sc=new THREE.Scene();sc.environment=scene.environment;
            sc.add(new THREE.HemisphereLight(0xffffff,0x445544,1.2));const dl=new THREE.DirectionalLight(0xffffff,2);dl.position.set(1,2,3);sc.add(dl);
            const cam=new THREE.PerspectiveCamera(30,1,.01,20);
            let obj;
            if(kind==='rod'){obj=FishingTackle.makeRod(THREE,FishingTackle.rods[id]);obj.rotation.z=-Math.PI/4;cam.position.set(0,0,2.6);obj.position.set(-.55,-.55,0);}
            else if(kind==='float'){const f=FishingTackle.floats[id];obj=FishingTackle.makeFloat(THREE);obj.scale.setScalar(4.2*f.size);obj.rotation.z=-.35;
                obj.traverse(o=>{if(o.isMesh&&o.material.color&&o.material.color.r>.8&&o.material.color.g<.4){o.material=o.material.clone();o.material.color.setHex(f.tint);o.material.emissive?.setHex(f.tint).multiplyScalar(.3);}});
                cam.position.set(0,0,1.6);obj.position.set(0,-.12,0);}
            else if(kind==='reel'){obj=FishingTackle.makeReel(THREE,FishingTackle.reels[id]);obj.rotation.set(.3,-.9,0);cam.position.set(0,0,.55);obj.position.set(-.02,-.02,-.11);}
            else {const b=FishingTackle.baits[id];
                if(id==='lure'){obj=FishingTackle.makeLure(THREE);obj.scale.setScalar(4);obj.rotation.set(.4,.3,.6);}
                else{obj=new THREE.Group();const m=new THREE.MeshStandardMaterial({color:b.color,roughness:id==='corn'?.4:.7});
                    for(let i=0;i<(id==='worm'||id==='livebait'?1:5);i++){
                        let g;if(id==='worm'){const pts=[];for(let k=0;k<20;k++)pts.push(new THREE.Vector3(Math.sin(k*.6)*.08,k*.012-.12,Math.cos(k*.5)*.04));g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),40,.012,8);}
                        else if(id==='bread'){g=new THREE.DodecahedronGeometry(.05,1);}
                        else if(id==='corn'){g=new THREE.SphereGeometry(.035,12,10);g.scale(1,.8,.7);}
                        else if(id==='livebait'){g=new THREE.SphereGeometry(.05,16,10);g.scale(2.2,.8,.45);}
                        else {g=new THREE.CapsuleGeometry(.012,.04,4,8);}
                        const me=new THREE.Mesh(g,m);if(id!=='worm'&&id!=='livebait')me.position.set((i%3-1)*.07,Math.floor(i/3)*.06-.03,0);me.rotation.z=i*.7;obj.add(me);}
                }
                cam.position.set(0,0,.7);}
            sc.add(obj);cam.lookAt(0,0,0);
            const rt=new THREE.WebGLRenderTarget(256,256,{samples:4});
            const target=renderer.getRenderTarget(),color=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
            const px=new Uint8Array(256*256*4);
            try{
                renderer.setRenderTarget(rt);renderer.setClearColor(0x000000,0);renderer.clear();renderer.render(sc,cam);
                renderer.readRenderTargetPixels(rt,0,0,256,256,px);
            }finally{
                renderer.setRenderTarget(target);renderer.setClearColor(color,alpha);rt.dispose();disposeGear(obj);
            }
            const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');const img=g.createImageData(256,256);
            for(let y=0;y<256;y++)img.data.set(px.subarray((255-y)*1024,(256-y)*1024),y*1024);
            g.putImageData(img,0,0);
            return previews[key]=c.toDataURL();
        }
        let shopTab='rod';
        // Полоски товара с картинкой: что именно он делает лучше.
        const statIcons={
            fish:svg('<path d="M6 24c7-11 22-12 30-1l7-6v14l-7-6c-8 11-23 10-30-1z" fill="#3f8a5f"/><circle cx="15" cy="22" r="2" fill="#fff"/>'),
            far:svg('<path d="M6 34C14 10 30 10 38 26" fill="none" stroke="#2f6f9e" stroke-width="4.5" stroke-linecap="round" stroke-dasharray="7 6"/><path d="M30 25l9 5 3-10z" fill="#2f6f9e"/>'),
            fast:svg('<path d="M38 16a16 16 0 10 2 12" fill="none" stroke="#2f7a52" stroke-width="5" stroke-linecap="round"/><path d="M29 17h12V5z" fill="#2f7a52"/>'),
            smooth:svg('<path d="M24 5l15 6v11c0 10-6 17-15 21C15 39 9 32 9 22V11z" fill="#e8a92e"/><path d="M17 24l5 5 10-11" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>'),
            bite:svg('<path d="M24 6v8" stroke="#22362b" stroke-width="3"/><path d="M24 13c7 0 10 7 10 13H14c0-6 3-13 10-13z" fill="#ff4b3a"/><path d="M14 26h20c0 7-4 12-10 12s-10-5-10-12z" fill="#dfe6e2"/>'),
            wave:svg('<path d="M4 20q7-8 13 0t13 0 14 0M4 33q7-8 13 0t13 0 14 0" fill="none" stroke="#2f86c4" stroke-width="4.5" stroke-linecap="round"/>')
        };
        // Самая большая рыба, которую удочка держит уверенно.
        const rodFish={bamboo:['perch',.55],carbon:['bream',.7],spin:['pike',.85],carp:['catfish',1],monster:['sturgeon',1.1]};
        function openShop(tab=shopTab,hint){
            hideMenus();
            shopTab=tab;const st=FishingTackle.state;
            const list=tab==='rod'?FishingTackle.rods:tab==='reel'?FishingTackle.reels:tab==='float'?FishingTackle.floats:FishingTackle.baits;
            const bars=(icon,v,max)=>`<span class="fg-stat">${statIcons[icon]}<span class="fg-bar"><i style="width:${Math.min(100,v/max*100)}%"></i></span></span>`;
            const wearing=tab==='bait'?FishingTackle.current().baitId:st[tab];
            const coins=earth?.family?.coins;
            ui.shop.innerHTML=`<header><div class="fg-tabs">
                    <button data-tab="rod" aria-label="Вудки" aria-pressed="${tab==='rod'}"><img src="${preview('rod','carbon')}" alt=""></button>
                    <button data-tab="reel" aria-label="Котушки" aria-pressed="${tab==='reel'}"><img src="${preview('reel','r2000')}" alt=""></button>
                    <button data-tab="float" aria-label="Поплавці" aria-pressed="${tab==='float'}"><img src="${preview('float','std')}" alt=""></button>
                    <button data-tab="bait" aria-label="Наживка" aria-pressed="${tab==='bait'}"><img src="${preview('bait','worm')}" alt=""></button></div>
                    <span class="fg-coins">${icons.coin}<b>${coins??'—'}</b></span>
                    <button class="fg-btn fg-shop-close" aria-label="Закрити">${icons.close}</button></header>
                <div class="fg-grid">${Object.entries(list).map(([id,it])=>{
                    const own=tab==='bait'?(st.baits[id]||0):FishingTackle.owned(tab,id);
                    const on=wearing===id;
                    const stat=tab==='rod'?`${bars('fish',it.power,18)}${bars('far',it.cast,34)}`:tab==='reel'?`${bars('fast',it.speed,.8)}${bars('smooth',it.drag,1)}`:tab==='float'?`${bars('bite',it.sense,1.5)}${bars('wave',it.calm,1.8)}`:'';
                    const lock=tab==='bait'&&!FishingTackle.rodFor(id);
                    const poor=(tab==='bait'||!own)&&coins!=null&&it.price>coins,mine=tab!=='bait'&&own&&!on;
                    const need=tab==='bait'&&it.needs?Object.keys(FishingTackle.rods).find(r=>FishingTackle.rods[r][it.needs]):null;
                    const big=tab==='rod'&&rodFish[id];
                    return `<button class="fg-item${on?' on':''}${lock?' lock':''}${poor?' poor':''}${mine?' mine':''}${hint?.includes(id)?' need':''}" data-id="${id}">
                        <img src="${preview(tab,id)}" alt="">${big?`<img class="fg-rod-fish" style="--s:${big[1]}" src="${fishPic(big[0])}" alt="">`:''}${need?`<img class="fg-need-rod" src="${preview('rod',need)}" alt="">`:''}
                        <span class="fg-item-name">${it.name}</span>${stat?`<span class="fg-stats">${stat}</span>`:''}
                        <span class="fg-price">${tab==='bait'?(own?`<b class="fg-count">×${own}</b>`:''):''}${(tab==='bait'||!own)?(it.price?`${icons.coin}${it.price}`:''):(on||mine?icons.keep:'')}</span>
                    </button>`;}).join('')}</div>`;
            ui.shop.hidden=false;
            ui.shop.querySelector('.fg-shop-close').onclick=()=>{ui.shop.hidden=true;};
            ui.shop.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>openShop(b.dataset.tab));
            ui.shop.querySelectorAll('.fg-item').forEach(b=>b.onclick=()=>{
                const id=b.dataset.id;
                // Наживка для другой удочки: показываем, какая удочка к ней нужна.
                if(b.classList.contains('lock')){openShop('rod',Object.keys(FishingTackle.rods).filter(r=>FishingTackle.fits(id,r)));
                    ui.shop.querySelector('.need')?.scrollIntoView({block:'nearest'});return;}
                if(tab!=='bait'&&FishingTackle.owned(tab,id)){FishingTackle.choose(tab,id);}
                else if(tab==='bait'&&(st.baits[id]||0)>0&&!b.classList.contains('on')){FishingTackle.choose('bait',id);}
                else{const r=FishingTackle.buy(tab,id,earth);if(r!==true){const all=[b,ui.shop.querySelector('.fg-coins')];all.forEach(e=>{e.classList.remove('shake');void e.offsetWidth;e.classList.add('shake');});setTimeout(()=>all.forEach(e=>e.classList.remove('shake')),900);return;}S.click(1800,.08);}
                if(G.state==='ready')syncGear();else updateBaitButton();
                openShop(tab);
            });
        }

        // ---------- подсказка ----------
        function showTip(){}
        function hideTip(){ui.tip.hidden=true;}

        // ---------- ведро на мостках ----------
        const pail=fishingPail(THREE),bucket3d=pail.root,flights=[];
        const bucketPos=new THREE.Vector3(stand.x+.5,0,stand.z-(onPier?.62:.1));bucketPos.y=onPier?deckY:world.landHeight(bucketPos.x,bucketPos.z);
        const bucketReady=pierReady.then(()=>{
            if(pierDeck){
                pierDeck.updateMatrixWorld(true);
                const ray=new THREE.Raycaster(new THREE.Vector3(bucketPos.x,deckY+.12,bucketPos.z),new THREE.Vector3(0,-1,0),0,.24);
                const hit=ray.intersectObject(pierDeck,true)[0];
                if(hit)bucketPos.y=hit.point.y;
            }
            bucket3d.position.copy(bucketPos);scene.add(bucket3d);
        });
        function stepFlights(dt){
            for(let i=flights.length-1;i>=0;i--){
                const fl=flights[i];fl.t+=dt/.75;const k=Math.min(1,fl.t);
                const to=tmp.set(bucketPos.x,bucketPos.y+pail.water.position.y-.03,bucketPos.z);
                fl.model.position.lerpVectors(fl.from,to,k);fl.model.position.y+=Math.sin(k*Math.PI)*.6;
                fl.model.scale.setScalar(fl.s0*(1-.86*k*k));fl.model.rotateZ(dt*6);
                if(k>=1){scene.remove(fl.model);fl.model.traverse(releaseFishMaterial);flights.splice(i,1);S.splash(.35);pail.splash();renderToday();
                    ui.today.classList.remove('fg-got');void ui.today.offsetWidth;ui.today.classList.add('fg-got');}
            }
            pail.update(dt);
        }
        ui.today.addEventListener('pointerdown',e=>e.stopPropagation());
        ui.today.addEventListener('click',()=>{const show=ui.bucketPanel.hidden;hideMenus();ui.bucketPanel.hidden=!show;});
        ui.bucketPanel.addEventListener('pointerdown',e=>{e.stopPropagation();ui.bucketPanel.hidden=true;});
        renderToday();

        // ---------- подсказки без слов ----------
        const scr=new THREE.Vector3();
        function toScreen(v){scr.copy(v).project(camera);return {x:(scr.x+1)/2*root.clientWidth,y:(1-scr.y)/2*root.clientHeight,ok:scr.z<1};}
        // Наживка «прыгает» с кнопки наживки на крючок у кончика удилища.
        function flyBait(){
            const b=$('.fg-bait').getBoundingClientRect(),r=root.getBoundingClientRect();
            const to=toScreen(tipW);if(!to.ok)return;
            const el=ui.flybait;el.style.background=$('.fg-bait i').style.background;el.hidden=false;
            el.animate([{transform:`translate(${b.left+b.width/2-r.left}px,${b.top+b.height/2-r.top}px) scale(1.4)`},
                {transform:`translate(${(b.left+to.x)/2}px,${Math.min(b.top,to.y)-60}px) scale(1.1)`},
                {transform:`translate(${to.x}px,${to.y}px) scale(.5)`,opacity:.2}],{duration:520,easing:'ease-in'}).onfinish=()=>{el.hidden=true;};
        }
        function coach(){
            stepHint();
            const busy=!ui.card.hidden||menuOpen();
            // 1) Куда бросать: палец над водой.
            const tapWater=G.state==='ready'&&!busy&&!ui.step.dataset.say;
            ui.tip.hidden=!tapWater;
            // 2) Клюёт: «!» над поплавком (всегда).
            const ready=G.state==='bite'&&G.bite?.ready&&!G.cast?.lure;
            if(!busy&&ready&&float){const p=toScreen(tmp.copy(float.position).add(tmp2.set(0,.55,0)));ui.alert.hidden=!p.ok;ui.alert.style.transform=`translate(${p.x}px,${p.y}px)`;}
            else ui.alert.hidden=true;
            // 3) Что нажать: рука на большой кнопке.
            let mode=null,word='';
            if(G.state==='fight'&&pressing&&ui.action.dataset.level==='red'){mode='lift';word='Відпусти';}
            else if(ready){mode='tap';word='Підсікай!';}
            else if((G.state==='fight'||G.state==='retrieve')&&!pressing&&ui.action.dataset.level!=='red'){mode='hold';word='Тримай і крути котушку';}
            ui.coach.hidden=!mode||busy;
            if(mode){ui.coach.dataset.mode=mode;if(ui.coach.querySelector('em').textContent!==word)ui.coach.querySelector('em').textContent=word;}
        }

        // Подсказка «что делать сейчас» — всегда, крупно, по шагам.
        function stepHint(){
            const st=ui.step;if(st.dataset.say)return;
            const busy=!ui.card.hidden||menuOpen()||!globalThis.FishingGame.active;
            let n='',t='',cls='';
            const bite=G.state==='bite'&&G.bite?.ready;
            if(G.state==='ready'){const g=FishingTackle.current();if(g.baitLeft<=0&&!g.bait.keep){n='!';t='Немає наживки. Торкнися її вгорі';cls='warn';}else{n='1';t='Торкнися води, щоб закинути';}}
            else if(G.state==='waiting'){n='2';t=G.bareHook?'Наживку з’їли…':G.nibble?'Зачекай ще трохи':'Чекай, поки поплавець пірне';}
            else if(bite){n='3';t='Клює! Натисни!';cls='hot';}
            else if(G.state==='bite'){n='2';t='Зачекай, поки пірне';}
            else if(G.state==='fight'){const red=ui.action.dataset.level==='red';n='4';t=red?'Відпусти кнопку!':pressing?'Крути! Стеж за колом':'Тримай і тягни рибу';cls=red?'hot':'';}
            else if(G.state==='retrieve'){n='2';t='Тримай і веди блешню';}
            st.hidden=busy||!t;
            let pic={'1':'tap','2':G.state==='retrieve'?'hold':'wait','3':'bite','4':'hold','!':'nobait'}[n]||'';
            if(ui.action.dataset.level==='red'&&G.state==='fight')pic='stop';
            if(st.querySelector('em').textContent!==t){st.querySelector('em').textContent=t;}
            const pe=st.querySelector('.fg-pic');if(pe.dataset.pic!==pic)pe.dataset.pic=pic;
            st.className='fg-step'+(cls?' '+cls:'');
        }
        function expose(){if(opts.debug)globalThis.__fg={G,fishes,startBite,hooked,world,camera,get rod(){return rod;},get actor(){return actor;},get reel(){return reelApi;},THREE,scene,get time(){return time;}};}expose();
        // Рыбы доплывают сами, ждать их не нужно.
        try{await Promise.all([bucketReady,actorP,gearP,floatP]);}
        catch(error){close();throw error;}
        if(session!==current)return;
        updateBaitButton();

        // ---------- кадр ----------
        let last=performance.now(),time=0;
        const camPos=new THREE.Vector3(),camLook=new THREE.Vector3(),camInit={v:false};
        function frame(now){
            if(session!==current)return;
            if(gl.isContextLost()){close();return;}
            raf=requestAnimationFrame(frame);
            const frameTime=(now-last)/1000;
            if(!document.hidden&&resolution.pace(frameTime))resizeWater();
            const dt=menuOpen()?0:Math.min(globalThis.__fgDtMax||.05,frameTime);last=now;time+=dt;
            world.update(time,drawn);reedSway.value=time;
            // Пойманную рыбу видно в воде: вода над ней светлеет, плавно.
            {const f=G.state==='fight'?G.fish:null;const want=f?1:0;G.clear=(G.clear||0)+(want-(G.clear||0))*Math.min(1,dt*3);
             if(f)G.clearAt=f;const c=G.clearAt;if(c)world.clearSpot(c.pos.x,c.pos.z,Math.max(1.4,c.len*1.6),G.clear);
             fishGhost(f);}
            if(dt>0){stepGame(dt);stepFish(dt);}
            poseHero(dt);
            placeLine();
            placeCamera(dt);
            stepFlights(dt);coach();
            world.renderUnder();
            renderer.render(scene,camera);
            if(!drawn){
                drawn=true;reveal();
                setTimeout(beginStock,160);
            }
        }

        function stepGame(dt){
            G.t+=dt;
            if(G.state==='waiting'&&G.bareHook&&time>=G.pullOut){
                reelIn(true);say('Риба з’їла наживку. Закинь ще раз!','eaten');return;
            }
            if(G.state==='casting'){
                const c=G.cast,dur=.85;
                const k=Math.min(1,G.t/dur);
                if(G.t>=dur){
                    if(c.lure){G.state='retrieve';G.hook.copy(c.target);G.hook.y=-.1;G.lureDepth=0;lure.visible=true;setAction('reel');ui.meter.hidden=false;}
                    else{G.state='waiting';G.floatPos.copy(c.target);G.floatVel=0;G.floatTilt=0;G.t=0;float.visible=true;setAction('hook');}
                    G.lineOut=c.target.distanceTo(tipW)+.6;
                    world.ring(c.target.x,c.target.z,1);S.plop();G.waitStart=time;attract(c.target);
                }
            }
            const surf=(x,z)=>world.surface(x,z,time);
            if(G.state==='waiting'||G.state==='bite'){
                // Поплавок встаёт, когда грузило уходит вниз; дрейфует по ветру.
                G.floatTilt=Math.min(1,G.floatTilt+dt*.8);
                const fl=gear.float;
                G.floatPos.x+=W.wind*.03*dt/fl.calm;G.floatPos.z+=W.wind*.012*dt/fl.calm;
                let dip=0,tilt=G.floatTilt;
                if(G.state==='bite'){
                    const b=G.bite;b.t+=dt;const sc=b.script;
                    let i=0;while(i<sc.length-1&&sc[i+1].t<=b.t)i++;
                    const a=sc[i],n=sc[Math.min(i+1,sc.length-1)],u=n.t>a.t?Math.min(1,(b.t-a.t)/(n.t-a.t)):1;
                    b.dip+=(a.dip+(n.dip-a.dip)*u-b.dip)*Math.min(1,dt*18);
                    if(a.tilt!==undefined)b.tilt+=(a.tilt-b.tilt)*Math.min(1,dt*3);
                    if(a.go)G.floatPos.addScaledVector(b.dir,a.go*.35*dt);
                    if(a.ready&&!b.ready){b.ready=true;S.plop();}
                    if(!a.ready&&a.go)b.ready=true;
                    if(a.ready)b.ready=true;
                    dip=b.dip;tilt=Math.min(tilt,b.tilt);
                    if(a.end&&b.t>a.t+1.05){// не подсёк — рыба съела наживку и ушла
                        b.fish.state='roam';b.fish.interest=-6;G.bite=null;G.state='waiting';flash('release','fg-miss');
                        if(!gear.bait.keep){G.bareHook=true;G.pullOut=time+1.4;}
                    }
                    if(Math.floor(b.t*8)!==Math.floor((b.t-dt)*8)&&dip>.01)world.ring(G.floatPos.x,G.floatPos.z,.5);
                    const signal=!!G.bite&&b.ready;
                    if(signal!==ui.action.classList.contains('pulse')){
                        ui.action.classList.toggle('pulse',signal);
                        ui.ic.innerHTML=signal?icons.hook:statIcons.bite;
                    }
                }else{ui.action.classList.remove('pulse');
                    // Мелочь теребит наживку: поплавок чуть дёргается, но подсекать рано.
                    const nb=G.nibble;
                    if(nb){nb.t+=dt;const sc=biteScripts.nibble;let i=0;while(i<sc.length-1&&sc[i+1].t<=nb.t)i++;
                        const a=sc[i],n=sc[Math.min(i+1,sc.length-1)],u=n.t>a.t?Math.min(1,(nb.t-a.t)/(n.t-a.t)):1;
                        nb.dip+=(a.dip+(n.dip-a.dip)*u-nb.dip)*Math.min(1,dt*18);dip=nb.dip;
                        if(Math.floor(nb.t*6)!==Math.floor((nb.t-dt)*6)&&dip>.004)world.ring(G.floatPos.x,G.floatPos.z,.25);
                        if(a.end)G.nibble=null;}
                }
                // Лёгкий поплавок показывает поклёвку сильнее, но на ветру и волне «пляшет» сам.
                const jiggle=(Math.sin(time*6.1)+Math.sin(time*9.7+1.3))*W.wind*.0045/fl.calm;
                const target=surf(G.floatPos.x,G.floatPos.z)-dip*fl.sense-jiggle;
                const off=float.position.y-target;
                G.floatVel+=(-off*60-G.floatVel*6)*dt;
                float.position.set(G.floatPos.x,float.position.y+G.floatVel*dt,G.floatPos.z);
                if(Math.abs(float.position.y-target)>.3)float.position.y=target;
                // Наклон: лежит → стоит; плюс качка от волн.
                const sx=(surf(G.floatPos.x+.1,G.floatPos.z)-surf(G.floatPos.x-.1,G.floatPos.z))*3;
                const sz=(surf(G.floatPos.x,G.floatPos.z+.1)-surf(G.floatPos.x,G.floatPos.z-.1))*3;
                float.rotation.set(-sz+(1-tilt)*1.45,0,sx);
                G.hook.set(G.floatPos.x,Math.max(world.bedHeight(G.floatPos.x,G.floatPos.z)+.08,-1.1),G.floatPos.z+.1);
                if(G.state==='waiting')maybeBite(dt);
            }
            if(G.state==='retrieve'){
                // Блесна: тонет, при подмотке идёт к берегу и «играет».
                const reelSpeed=pressing?gear.reel.speed*2.4:0;
                G.lureDepth=Math.min(G.lureDepth+dt*(pressing?.1:.45),Math.min(1.8,-world.bedHeight(G.hook.x,G.hook.z)-.15));
                if(pressing){G.reelTurns+=dt*2.4;reelApi.spin(dt*2.4);G.lureDepth=Math.max(.25,G.lureDepth-dt*.5);}
                const toTip=tmp.copy(stand).sub(G.hook);toTip.y=0;const d=toTip.length();
                if(d>0.01)G.hook.addScaledVector(toTip.normalize(),reelSpeed*dt);
                G.hook.y=-G.lureDepth;
                lure.position.copy(G.hook);lure.rotation.set(Math.sin(time*14)*.6,Math.atan2(toTip.x,toTip.z),Math.PI/2);
                G.lineOut=G.hook.distanceTo(tipW);
                ui.dist.textContent=Math.round(d)+' м';
                if(d<2.6){reelIn();}
                else maybeBite(dt,true);
            }
            if(G.state==='fight')fight(dt);
            if(G.shake>0)G.shake=Math.max(0,G.shake-dt);
        }
        // Всплеск наживки привлекает рыбу: пара рыб, которым она нравится, подплывает поближе.
        async function attract(at){
            const baitId=gear.baitId,cast=G.cast;
            // Наживку можна змінити після появи зграйки. Не збільшуємо кількість моделей.
            if(baitId==='livebait'&&ensureMonster.busy){
                await ensureMonster.busy;
                if(G.cast!==cast)return;
            }
            if(baitId!=='livebait'&&!fishes.some(f=>FishSpecies[f.id].baits[baitId])){
                await stockReady;
                if(G.cast!==cast)return;
                if(!fishes.some(f=>FishSpecies[f.id].baits[baitId])){
                    const old=fishes.find(f=>!FishSpecies[f.id].monster);
                    if(!old)return;
                    const id=FishSpecies.roll(baitId,weatherId);
                    await spawnFish(id,FishSpecies.weight(id),old,cast);
                    if(G.cast!==cast)return;
                }
            }
            const fans=fishes.filter(f=>f.state!=='flee'&&(FishSpecies[f.id].baits[baitId]||0)>0)
                .sort((a,b)=>a.pos.distanceTo(at)-b.pos.distanceTo(at)).slice(0,2);
            for(const f of fans){
                if(f.pos.distanceTo(at)<3.5)continue;
                const a=Math.random()*Math.PI*2,r=2+Math.random()*1.5;
                f.pos.set(at.x+Math.cos(a)*r,Math.max(world.bedHeight(at.x,at.z)+.3,-1.2),Math.min(-2,at.z+Math.sin(a)*r));
                f.interest=0;
            }
        }
        // Рыба подходит к наживке: ближайшая, кому нравится эта наживка.
        function maybeBite(dt,moving){
            const baitId=gear.baitId;
            if(G.bareHook)return;
            const minWait=moving?1.2:2;
            if(time-G.waitStart<minWait)return;
            let best=null,bd=1e9;
            for(const f of fishes){
                if(f.state==='flee')continue;
                const like=FishSpecies[f.id].baits[baitId]||0;if(like<=0)continue;
                const d=f.pos.distanceTo(G.hook);if(d<bd&&f.interest>=0){bd=d;best=f;}
            }
            if(!moving&&!G.nibble&&time-G.waitStart<7&&time-(G.lastNibble||0)>4&&Math.random()<.18*dt){G.nibble={t:0,dip:0};G.lastNibble=time;}
            if(!best)return;
            // Ближайшая рыба плывёт к крючку; у крючка решает — клевать или нет.
            if(best.state!=='approach'){best.state='approach';}
            if(bd<.35+best.len*.4){
                const s=FishSpecies[best.id];const skill=globalThis.Skills?.bonus?.('fishing')??1;
                const chance=(.45+(s.baits[baitId]||.2))*(s.when[weatherId]||1)*.8*dt/skill;
                // Долго без поклёвки — рыба решается (чтобы ожидание не тянулось больше ~10 секунд).
                const impatient=time-G.waitStart>(s.monster?14:8);
                if(!G.nibble&&(impatient||Math.random()<chance)){
                    if(moving){hookedLure(best);}else startBite(best);
                }
            }
        }
        function hookedLure(f){
            // На блесне хватка резкая: если в этот момент подматываешь — засекается сама.
            if(pressing||Math.random()<.4){G.cast.lure=true;hooked(f);G.shake=.5;S.plop();}
            else{f.state='flee';f.interest=-5;flash('release','fg-miss');}
        }

        // ---------- вываживание ----------
        function fight(dt){
            const f=G.fish,s=FishSpecies[f.id];
            const r=gear.reel,rp=gear.rod;
            // Рыба: рывки в стороны и от берега, со временем устаёт.
            f.burst-=dt;
            if(f.burst<=0){
                f.burst=.8+Math.random()*2.2*(1-f.stamina*.3);
                const away=new THREE.Vector3(f.pos.x-stand.x,0,f.pos.z-stand.z).normalize();
                const side=new THREE.Vector3(-away.z,0,away.x).multiplyScalar(Math.random()<.5?-1:1);
                f.runDir.copy(away).multiplyScalar(.4+Math.random()*.8).addScaledVector(side,.6+Math.random()).normalize();
                f.runPower=.5+Math.random()*.9;
                f.diving=Math.random()<.5;
                if(s.jump&&f.stamina>.35&&Math.random()<.22*s.jump&&f.pos.distanceTo(stand)>5)f.jump={t:0,dur:.75+f.len*.4,from:f.pos.clone(),dir:f.runDir.clone()};
            }
            const tired=.25+.75*f.stamina;
            const pull=f.pull*f.runPower*tired;// кгс
            // Подмотка: катушка тянет леску, если натяжение меньше тормоза; иначе тормоз отдаёт леску.
            const reeling=pressing;
            const dragLimit=rp.power*.78*(.85+.15*r.drag);
            const turnRate=reeling?2.6:0;
            if(reeling){reelApi.spin(dt*turnRate*(G.tension>dragLimit?.2:1));G.reelTurns+=dt*turnRate;}
            const dist=f.pos.distanceTo(tipW);
            // Натяжение: рыба тянет от удилища + подмотка + удилище пружинит.
            const stretch=dist-G.lineOut;
            let tension=Math.max(0,stretch)*7+(reeling?pull*.55+1.2:pull*.35);
            if(stretch<-1)tension=Math.max(0,tension-(-stretch-1)*2);
            // Плохой тормоз дёргается.
            tension*=1+(1-r.drag)*.3*Math.sin(time*23)*(reeling?1:.4);
            G.tension+=(tension-G.tension)*Math.min(1,dt*8);
            if(G.tension>dragLimit){
                // Тормоз отдаёт леску: треск фрикциона.
                const give=(G.tension-dragLimit)*.25*dt;G.lineOut+=give+pull*.05*dt;
                if(time-G.lastClick>.05){S.drag();G.lastClick=time;}
                G.tension=dragLimit+(G.tension-dragLimit)*.5;
            }else if(reeling){G.lineOut=Math.max(1.2,G.lineOut-r.speed*turnRate*dt*(1-.5*G.tension/dragLimit));if(time-G.lastClick>.11){S.click(2600,.025);G.lastClick=time;}}
            // Обрыв: рывок сильнее, чем держит снасть.
            // Brief surges are recoverable. Letting go eases drag immediately.
            const overload=reeling&&G.tension>rp.power&&f.runPower>1.1;
            G.overload=Math.max(0,G.overload+(overload?dt:-2*dt));
            if(G.overload>.7)return lost('snap');
            // Рыба двигается: сила рыбы против натяжения.
            const toTip=tmp.copy(tipW).sub(f.pos);toTip.y=0;const hd=toTip.length();toTip.normalize();
            const want=tmp2.copy(f.runDir).multiplyScalar(s.speed*(.5+.9*tired)*f.runPower);
            const towards=Math.max(0,G.tension-pull*.6)/Math.max(1,f.kg)*.25;
            f.vel.lerp(want.addScaledVector(toTip,towards+(G.lineOut<dist?1.2:0)),Math.min(1,dt*3));
            if(dist>G.lineOut+.3)f.vel.addScaledVector(toTip,(dist-G.lineOut)*2);
            f.pos.addScaledVector(f.vel,dt);
            f.pos.z=Math.min(f.pos.z,-1.5);f.pos.x=Math.max(-22,Math.min(22,f.pos.x));
            const floor=world.bedHeight(f.pos.x,f.pos.z)+.15;
            const wantY=Math.max(floor+.1,f.diving?-.75:-.22-.18*f.stamina);// держится ближе к поверхности — её видно
            if(hd<6)f.pos.y+=(Math.max(floor,-.1-.12*f.stamina)-f.pos.y)*Math.min(1,dt*1.6);// уставшая рыба у самых мостков показывается у поверхности
            else f.pos.y+=(wantY-f.pos.y)*Math.min(1,dt*1.2);
            f.pos.y=Math.min(f.pos.y,-.08);
            f.heading=Math.atan2(f.vel.x,f.vel.z);
            // Прыжок над водой.
            if(f.jump){
                const j=f.jump;j.t+=dt;const u=j.t/j.dur;
                if(u<1){f.pos.y=Math.sin(u*Math.PI)*(.35+f.len*.5);f.pos.addScaledVector(j.dir,dt*2);if(j.t-dt<=0){world.ring(f.pos.x,f.pos.z,1.6);S.splash(.8);}}
                else{f.jump=null;world.ring(f.pos.x,f.pos.z,2);S.splash(1);G.shake=.3;}
            }
            // Устаёт тем быстрее, чем сильнее натяжение.
            f.stamina=Math.max(0,f.stamina-dt*(.04+.11*G.tension/Math.max(1.5,f.pull))/(.6+s.power*.5)/(s.monster?2.6:1));
            if(f.boss){bossBar(f);if(f.burst>2.9-dt&&f.runPower>1)G.shake=Math.max(G.shake,.35);}
            // Слабина: рыба может сойти.
            if(stretch<-1.2&&!reeling){G.slack+=dt;if(G.slack>5)return lost('slack');}else G.slack=Math.max(0,G.slack-dt);
            // Поплавок едет за рыбой.
            if(!G.cast.lure){G.floatPos.lerp(tmp.set(f.pos.x,0,f.pos.z+.3),Math.min(1,dt*4));float.position.set(G.floatPos.x,world.surface(G.floatPos.x,G.floatPos.z,time)-.05,G.floatPos.z);float.rotation.set(.9,0,0);}
            G.hook.copy(f.pos);
            if(Math.random()<dt*(f.pos.y>-.3?2.5:.4))world.ring(f.pos.x,f.pos.z,.4+.6*f.runPower*(f.pos.y>-.3?1:.3));
            // Подвёл к мосткам — вываживание закончено.
            ui.dist.textContent=Math.max(1,Math.round(hd))+' м';
            const k=Math.min(1,G.tension/rp.power);
            ui.ring.style.strokeDashoffset=RING*(1-k);
            ui.action.dataset.level=k>.85?'red':k>.6?'amber':'green';
            if(hd<(f.boss?3.6:2.4)&&(f.stamina<(f.boss?.25:.45)||f.kg<1)){landed(f);}
        }
        function lost(why){
            const f=G.fish;hideBoss();
            f.state='flee';f.interest=-10;f.vel.set((Math.random()-.5)*2,0,-3);
            if(why==='snap'){S.snap();flash('snap','fg-bad');FishingTackle.loseBait(gear.baitId);}
            else flash('release','fg-miss');
            world.ring(f.pos.x,f.pos.z,1.5);
            reelIn();
        }

        // ---------- стайка ----------
        function stepFish(dt){
            for(const f of fishes){
                const sw=f.model.userData.swim;
                if(f===G.fish&&G.state==='fight'){
                    const effort=f.runPower*(.35+.65*f.stamina);
                    sw.swimTime.value+=dt*(1.25+effort*2.7);
                    sw.swimAmp.value+=(.055+.052*effort-sw.swimAmp.value)*Math.min(1,dt*8);
                    sw.turn.value=Math.sin(time*7+f.phase)*.24*effort;
                }else if(showcase?.fish===f){
                    sw.swimTime.value+=dt*3;sw.swimAmp.value=.05;sw.turn.value=Math.sin(time*5)*.3;
                    continue;
                }else{
                    // Спокойное плавание: к цели, медленно, с остановками; иногда поднимается к поверхности.
                    let goal=f.target;
                    if(f.state==='approach'||f.state==='bite')goal=G.hook;
                    const to=tmp.copy(goal).sub(f.pos);const d=to.length();
                    let speed=f.state==='flee'?1.8:f.state==='approach'?Math.min(1.2,.4+d*.12):.28+.1*Math.sin(time*.3+f.phase);
                    if(f.state==='bite')speed=d>.2?.25:0;
                    if(d<.5&&f.state==='roam'){f.wait+=dt;speed=0;if(f.wait>2+Math.random()*4)pickTarget(f);}
                    if(f.state==='flee'&&f.pos.distanceTo(stand)>18){f.state='roam';pickTarget(f);}
                    if(f.interest<0)f.interest=Math.min(0,f.interest+dt);
                    const want=to.normalize().multiplyScalar(speed);
                    f.vel.lerp(want,Math.min(1,dt*1.2));
                    f.pos.addScaledVector(f.vel,dt);
                    const fl=world.bedHeight(f.pos.x,f.pos.z)+.1;
                    if(f.pos.y<fl)f.pos.y=fl;if(f.pos.y>-.15)f.pos.y=-.15;
                    const v=Math.hypot(f.vel.x,f.vel.z);
                    if(v>.02){const h=Math.atan2(f.vel.x,f.vel.z);let dh=h-f.heading;dh=Math.atan2(Math.sin(dh),Math.cos(dh));f.heading+=dh*Math.min(1,dt*2.5);sw.turn.value=dh*.6;}
                    sw.swimTime.value+=dt*(.85+Math.min(3.8,v*3));
                    sw.swimAmp.value+=(.026+Math.min(.09,v*.066)-sw.swimAmp.value)*Math.min(1,dt*7);
                    // Изредка рыба «играет» у поверхности — круги на воде.
                    if(Math.random()<dt*.004)world.ring(f.pos.x,f.pos.z,.7);
                }
                f.model.position.copy(f.pos);
                f.model.rotation.set(0,f.heading-Math.PI/2,0);
                if(f.jump)f.model.rotation.z=Math.cos(f.jump.t/f.jump.dur*Math.PI)*.6;
            }
            if(showcase){
                const f=showcase.fish;showcase.t+=dt;
                // Поднять к камере и показать боком.
                if(showcase.aspect!==camera.aspect){
                    showcase.aspect=camera.aspect;
                    showcase.frame=catchFrame(camera.aspect,camera.fov,f.len);
                }
                const {x,y,depth,size}=showcase.frame;
                const p=tmp.copy(camera.position).add(tmp2.set(x,y,-depth).applyQuaternion(camera.quaternion));
                f.model.scale.setScalar(size);
                f.pos.lerp(p,Math.min(1,dt*5));f.model.position.copy(f.pos);
                f.model.quaternion.copy(camera.quaternion);f.model.rotateY(Math.PI+Math.sin(showcase.t*.8)*.5);f.model.rotateZ(Math.sin(showcase.t*6)*.08);
            }
        }

        // ---------- поза жителя и удочка ----------
        const pose=createAnglerPose(THREE,actor,rodHolder,stand);
        function poseHero(dt){
            const bendAmt=pose.update(dt,G,gear,pressing,reelApi,float.visible?float.position:lure.visible?lure.position:null);
            rodHolder.updateMatrixWorld(true);
            if(!rod)return;
            const toLine=tmp.copy(G.state==='fight'?G.fish.pos:G.state==='casting'?G.cast.target:
                G.state==='retrieve'?G.hook:G.floatPos);
            rod.worldToLocal(toLine);toLine.y=0;
            rod.userData.bend(bendAmt,toLine);
            rod.updateMatrixWorld(true);
            rod.userData.tipWorld(tipW);
        }

        // ---------- леска ----------
        const launch=new THREE.Vector3();
        function placeLine(){
            const pts=lineGeo.attributes.position;const n=pts.count;
            let end=null,sag=0;
            if(G.state==='casting'){
                const k=Math.min(1,Math.max(0,(G.t-.38)/.47));
                const c=G.cast.target;
                // После схода с кончика поплавок уже не повторяет движение запястья.
                if(k===0)launch.copy(tipW);
                end=tmp.copy(launch).lerp(c,k);
                end.y+=4*k*(1-k)*(2+G.cast.dist*.12);
                float.visible=!G.cast.lure&&k>0;float.position.copy(end);float.rotation.set(1.3,0,0);
                lure.visible=G.cast.lure&&k>0;lure.position.copy(end);
                sag=.2;
            }else if(G.state==='waiting'||G.state==='bite'){
                end=tmp.copy(float.userData.top).applyQuaternion(float.quaternion).add(float.position);
                sag=.25+W.wind*.2;
            }
            else if(G.state==='retrieve'){end=tmp.copy(G.hook);end.y=0;sag=pressing?.05:.25;}
            else if(G.state==='fight'){end=G.cast.lure?tmp.copy(G.fish.pos):tmp.copy(float.userData.top).applyQuaternion(float.quaternion).add(float.position);sag=Math.max(0,.4-G.tension*.15);}
            else {
                end=tmp.copy(tipW);end.y-=.42;
                float.visible=G.state==='ready'&&gear.bait.needs!=='lure';
                if(float.visible){
                    float.rotation.set(0,0,.07*Math.sin(time*2));
                    float.position.copy(end).sub(tmp2.copy(float.userData.top).applyQuaternion(float.quaternion));
                }
                sag=0;
            }
            sag*=Math.min(1,tipW.distanceTo(end)*.15);
            for(let i=0;i<n;i++){
                const t=i/(n-1);
                const x=tipW.x+(end.x-tipW.x)*t,z=tipW.z+(end.z-tipW.z)*t;
                let y=tipW.y+(end.y-tipW.y)*t-sag*4*t*(1-t);
                // Леска лежит на воде, а не уходит под неё.
                if(i>0&&i<n-1&&G.state!=='casting'&&G.state!=='ready'&&y<.01)y=.01;
                if(G.state==='fight'&&G.shake>0)y+=Math.sin(time*80+t*12)*.04*G.shake*t*(1-t);
                pts.setXYZ(i,x,y,z);
            }
            pts.needsUpdate=true;
            line.visible=true;
            // Под водой: от поплавка до крючка с наживкой.
            const showUnder=G.state==='waiting'||G.state==='bite';
            underLine.visible=baitBall.visible=showUnder;
            if(showUnder){
                const bottom=tmp2.copy(float.userData.bottom).applyQuaternion(float.quaternion).add(float.position);
                const u=underGeo.attributes.position;u.setXYZ(0,bottom.x,bottom.y,bottom.z);u.setXYZ(1,G.hook.x,G.hook.y,G.hook.z);u.needsUpdate=true;
                baitBall.position.copy(G.hook);baitBall.material.color.setHex(gear.bait.color);
            }
        }

        // ---------- камера из-за плеча ----------
        const shoulder=new THREE.Vector3();
        function placeCamera(dt){
            if(actor&&actor.joints.upperarmr)actor.joints.upperarmr.getWorldPosition(shoulder);else shoulder.set(stand.x+.2,stand.y+1.45,stand.z);
            const fight=G.state==='fight';
            const focus=fight?G.fish.pos:(G.state==='waiting'||G.state==='bite')?G.floatPos:G.state==='retrieve'?G.hook:G.state==='casting'?G.cast.target:tmp.set(stand.x+.6,0,stand.z-9);
            const fwd=tmp2.copy(focus).sub(shoulder);fwd.y=0;let far=fwd.length();
            if(far<2.5){fwd.set(.05,0,-1);far=8;}// цель у самых ног — смотрим просто на воду
            fwd.normalize();
            const right=new THREE.Vector3(-fwd.z,0,fwd.x);
            const narrow=camera.aspect<.8;
            // За плечом справа, чуть выше головы; на узком экране — дальше, чтобы были видны рука и катушка.
            const back=narrow?1.75:1.0,side=narrow?.3:.55,lift=narrow?.55:.32;
            const want=shoulder.clone().addScaledVector(fwd,-back).addScaledVector(right,side).add(new THREE.Vector3(0,lift,0));
            const look=shoulder.clone().addScaledVector(fwd,Math.min(far,12)*.9).add(new THREE.Vector3(0,-.6-Math.min(far,14)*.04,0));
            if(focus.y>-.6&&fight)look.y=Math.max(look.y,focus.y-.4);
            if(!camInit.v){camPos.copy(want).add(tmp.set(0,1.6,0)).addScaledVector(fwd,-2.4);camLook.copy(look);camInit.v=true;}// первый кадр — чуть дальше и выше, камера «подлетает»
            const k=1-Math.exp(-dt*5);
            camPos.lerp(want,k);camLook.lerp(look,Math.min(1,dt*(fight?3:2)));
            camera.position.copy(camPos);
            if(G.shake>0)camera.position.add(new THREE.Vector3(Math.sin(time*50),Math.sin(time*43),0).multiplyScalar(.008*G.shake));
            camera.lookAt(camLook);
        }

        function close(){
            if(session!==current)return;
            // Вышли, не нажав кнопку на карточке улова (✕, Escape, сбой графики): рыба всё равно наша.
            if(showcase&&settleCatch(true)===false&&!gl.isContextLost())return;
            cancelAnimationFrame(raf);
            canvas.removeEventListener('webglcontextlost',close);
            removeEventListener('pointerup',release);
            removeEventListener('pointercancel',release);
            removeEventListener('blur',release);
            document.removeEventListener('visibilitychange',release);
            if(opts.debug)delete globalThis.__fg;
            document.removeEventListener('visibilitychange',resolution.reset);
            removeEventListener('resize',onResize);onResize.cancel?.();
            removeEventListener('keydown',keys,true);removeEventListener('keyup',keys,true);
            S.ambient(false);
            clearTimeout(unzoomTimer);release();
            // Reuse only a clean scene. An unfinished cast or award must never resume.
            if(drawn&&G.state==='ready'&&!flights.length&&!menuOpen()&&!gl.isContextLost()&&gearToken===1&&!document.hidden){
                resting={key,earth,resume,dispose,valid:()=>!gl.isContextLost(),timer:setTimeout(expire,30000)};
                document.addEventListener('visibilitychange',expire);
            }else dispose();
            root.remove();session=null;globalThis.FishingGame.active=false;unzoom();
            opts.onClose?.();
        }
        function expire(){
            if(resting?.dispose!==dispose)return;
            clearTimeout(resting.timer);resting=null;dispose();
        }
        function dispose(){
            document.removeEventListener('visibilitychange',expire);
            disposed=true;beginStock();
            try{
                actor?.dispose?.();
                disposeGear(scene);
                world.dispose();
            }catch(e){console.warn('fishing dispose',e);}
            finally{renderer.dispose();renderer.forceContextLoss?.();}
        }
        function resume(next){
            document.removeEventListener('visibilitychange',expire);
            opts=next;session=current;drawn=false;camInit.v=false;
            root.classList.remove('fg-in');document.body.appendChild(root);
            expose();resolution.reset();resize();syncGear();renderToday();goalBadge();
            listen();
            S.ambient(true,W.rain>0);
            last=performance.now();raf=requestAnimationFrame(frame);
            return {close};
        }
        S.ambient(true,W.rain>0);
        raf=requestAnimationFrame(frame);
        return {close};
    }
    // Значок «рыба с удочкой» на месте касания воды. Нажали — идём рыбачить.
    let offerEl=null,offerTimer=0;
    function offer(x,y,go){
        hideOffer();
        const b=document.createElement('button');b.type='button';b.className='fg-offer';b.setAttribute('aria-label','Рыбалка');
        b.innerHTML=icons.fishRod;
        const w=innerWidth,h=innerHeight;
        b.style.left=Math.max(44,Math.min(w-44,x))+'px';b.style.top=Math.max(70,Math.min(h-60,y-46))+'px';
        b.addEventListener('pointerdown',e=>e.stopPropagation());
        b.addEventListener('click',e=>{e.stopPropagation();hideOffer();go();});
        document.body.appendChild(b);offerEl=b;
        offerTimer=setTimeout(hideOffer,5000);
    }
    function hideOffer(){clearTimeout(offerTimer);offerEl?.remove();offerEl=null;}
    // Заранее скачать и разобрать модели и картинки рыбалки, чтобы вход был почти мгновенным.
    let preloaded=null;
    function preload(){
        if(preloaded)return preloaded;
        const W=FishingWeather[FishingWeather.pick()];
        const img=u=>new Promise(r=>{const i=new Image();i.onload=i.onerror=()=>r(i);i.src=u;keep.push(i);});
        const keep=[];
        const fishIds=Object.keys(FishSpecies).filter(k=>typeof FishSpecies[k]==='object'&&FishSpecies[k].name);
        preloaded=Promise.all([
            img('fishing/sky-'+W.sky+'.jpg'),img('fishing/bed-diff.jpg'),img('fishing/bed-nor.jpg'),img('models/water-normals.jpg'),
            pierBuffer(),FishingTackle.prefetch(),
            ...fishIds.map(id=>FishModels.get(id).catch(()=>null))
        ]).catch(()=>null);
        preloaded.keep=keep;
        return preloaded;
    }
    // Тихо скачать файлы рыбалки в кеш браузера, ничего не разбирая (без рывков в игре).
    let warmed=false;
    function warm(){
        if(warmed||preloaded)return;warmed=true;
        const W=FishingWeather[FishingWeather.pick()];
        const fishIds=Object.keys(FishSpecies).filter(k=>typeof FishSpecies[k]==='object'&&FishSpecies[k].name);
        const urls=['fishing/sky-'+W.sky+'.jpg','fishing/bed-diff.jpg','fishing/bed-nor.jpg','models/water-normals.jpg','fishing/pier.glb','fishing/rod.glb','fishing/float.glb','fishing/lure.glb',...new Set(fishIds.map(id=>'fishing/fish-'+(FishSpecies[id].from||id)+'.glb'))];
        (async()=>{for(const u of urls){try{await fetch(u,{priority:'low'}).then(r=>r.arrayBuffer());}catch{}}})();
    }
    let pierBuf=null;
    function pierBuffer(){return pierBuf??=fetch('fishing/pier.glb').then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);}
    return {open,offer,hideOffer,preload,warm,prepare,active:false,get offering(){return !!offerEl;},get open_(){return !!session;}};
})();
globalThis.FishingGame=FishingGame;
