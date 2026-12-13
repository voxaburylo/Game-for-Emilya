'use strict';
// Рыбалка — отдельная мини-игра. Открывается, когда житель подошёл к воде.
// Вид из-за плеча: рука держит удочку и крутит катушку, видно леску и поплавок.
// Касание воды — заброс; поплавок сам покажет поклёвку; кнопка с крючком — подсечка;
// держать кнопку с катушкой — подматывать (следи за кольцом натяжения, иначе леска лопнет).

// A separate batch for the posts keeps the boards out of the refraction pass.
function simpleFishingPier(THREE,scene,deckY,under,economy){
    const wood=economy?new THREE.MeshLambertMaterial({color:0x6b5137}):
        new THREE.MeshStandardMaterial({color:0x6b5137,roughness:.9});
    const boards=new THREE.InstancedMesh(new THREE.BoxGeometry(1.8,.05,.18),wood,26);
    const posts=new THREE.InstancedMesh(new THREE.CylinderGeometry(.08,.09,3,10),wood,6);
    const m=new THREE.Matrix4();
    for(let i=0;i<26;i++)boards.setMatrixAt(i,m.makeTranslation(0,deckY-.025,-.8+i*.21));
    let i=0;
    for(const x of [-.8,.8])for(const z of [-.7,2,5])posts.setMatrixAt(i++,m.makeTranslation(x,deckY-1.5,z));
    posts.layers.enable(under);
    boards.castShadow=boards.receiveShadow=!economy;
    scene.add(boards,posts);
    return ()=>{boards.dispose();posts.dispose();wood.dispose();};
}

// Only the detached angler can be reused. Never keep the fishing scene,
// renderer or a second copy of a resident alive just to speed up a return.
function fishingAnglerSlot(){
    let last=null;
    return {
        take(key){
            const slot=last;last=null;
            if(!slot||slot.key!==key||performance.now()-slot.at>30000)return null;
            const actor=slot.ref.deref();
            return actor&&!actor.body.parent?actor:null;
        },
        put(key,actor){
            if(key&&actor&&!actor.body.parent&&typeof WeakRef==='function')
                last={key,ref:new WeakRef(actor),at:performance.now()};
        }
    };
}

// Low-cost geometry and drawing resolution are separate decisions. A busy
// main world can leave an otherwise capable phone in walkEconomy on entry.
function fishingDisplay(mode,mobile,economy,caps,device,dpr){
    const dense=!!caps.isWebGL2&&caps.maxTextureSize>=4096&&mobile&&dpr>=2.5&&
        !(device.deviceMemory<=3)&&!(device.hardwareConcurrency<4);
    return {dense,mode:economy&&!(dense&&mode==='auto')?'eco':mode};
}

const FishingGame=(()=>{
    const anglers=fishingAnglerSlot();
    let session=null;
    function useEconomy(mode=graphicsMode()){
        return mode==='eco'||mode==='auto'&&(limitedGraphicsDevice()||globalThis.walkEconomy?.());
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
        bucket:svg('<path d="M10 16h28l-3 24a3 3 0 01-3 2.6H16A3 3 0 0113 40z" fill="#8a5a33"/><path d="M10 16h28" stroke="#5a3a20" stroke-width="3" stroke-linecap="round"/><path d="M11.5 25h25M12.6 34h22.8" stroke="#3d3d3d" stroke-width="2.2"/><path d="M12 16c0-13 24-13 24 0" fill="none" stroke="#4a4a4a" stroke-width="2.2"/><path d="M19 15c3-5 9-6 13-3-3 4-9 5-13 3zM19 15l-4-3 0 6" fill="#9fb7a8"/>'),
        fishRod:svg('<path d="M5 44L41 6" stroke="#6b4a2b" stroke-width="3.2" stroke-linecap="round"/><circle cx="12" cy="37" r="3.2" fill="#3b3f44"/><path d="M41 6v13" stroke="#5d6b72" stroke-width="1.2"/><path d="M14 30c6-9 19-11 27-4-7 8-20 9-27 4z" fill="#3f8a5f"/><path d="M14 30c6-9 19-11 27-4" fill="none" stroke="#2b6544" stroke-width="1.2"/><path d="M15 30l-7-6 1 12z" fill="#2f7a52"/><path d="M24 25l4-5 4 4" fill="#2f7a52"/><circle cx="35" cy="26" r="1.7" fill="#fff"/><circle cx="35.4" cy="26" r=".8" fill="#123"/>')
    };
    const weatherIcon={sunny:'sun',cloudy:'cloud',rain:'rain',morning:'morning',evening:'evening'};

    // ---------- звуки (синтез, без файлов) ----------
    function sounds(){
        let ctx=null,disposed=false;
        const ac=()=>{if(disposed)return null;if(!ctx){try{ctx=new (window.AudioContext||window.webkitAudioContext)();}catch{}}if(ctx?.state==='suspended')ctx.resume().catch(()=>{});return ctx;};
        function noise(dur,f0,f1,vol,q=1){
            const c=ac();if(!c)return;
            const len=Math.max(1,dur*c.sampleRate|0),buf=c.createBuffer(1,len,c.sampleRate),d=buf.getChannelData(0);
            for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2);
            const src=c.createBufferSource();src.buffer=buf;
            const f=c.createBiquadFilter();f.type='bandpass';f.Q.value=q;f.frequency.setValueAtTime(f0,c.currentTime);f.frequency.exponentialRampToValueAtTime(Math.max(40,f1),c.currentTime+dur);
            const g=c.createGain();g.gain.value=vol;src.connect(f).connect(g).connect(c.destination);src.start();
        }
        function click(freq=2400,vol=.05){
            const c=ac();if(!c)return;const o=c.createOscillator(),g=c.createGain();
            o.type='square';o.frequency.value=freq;g.gain.setValueAtTime(vol,c.currentTime);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.025);
            o.connect(g).connect(c.destination);o.start();o.stop(c.currentTime+.03);
        }
        let ambience=null;
        return {
            wake:ac,
            splash:(s=1)=>noise(.35+.3*s,1800,300,.25*s,.7),
            plop:()=>noise(.18,900,400,.18,2),
            cast:()=>noise(.4,3000,600,.08,4),
            click,
            drag:()=>{click(3600,.035);setTimeout(()=>click(3400,.03),18);},
            snap:()=>{noise(.12,4000,2500,.35,8);},
            dispose(){
                if(disposed)return;
                disposed=true;  // delayed reel clicks must not reopen audio
                ambience?.stop();ambience=null;
                if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});
                ctx=null;
            },
            ambient(rain){
                if(ambience||!ac())return;
                const a=new Audio('sounds/river-loop.mp3');a.loop=true;a.volume=rain?.16:.11;a.play().catch(()=>{});
                let r=null;if(rain){r=new Audio('sounds/wind-loop.mp3');r.loop=true;r.volume=.18;r.play().catch(()=>{});}
                ambience={stop(){a.pause();r?.pause();}};
            }
        };
    }

    // Only for privately created tackle. Fish and actor models can share resources.
    function disposeTackle(group){
        const owned=new Set();
        group.traverse(o=>{
            if(o.geometry)owned.add(o.geometry);
            if(o.skeleton)owned.add(o.skeleton);
            if(o.material)for(const mat of [].concat(o.material)){
                owned.add(mat);
                for(const value of Object.values(mat))if(value?.isTexture)owned.add(value);
            }
        });
        for(const item of owned)item.dispose();
    }

    // The walk owns this promise. Dropping the destination releases it without
    // creating a hidden canvas, a WebGL context, an audio context or a timer.
    function anglerRequest(opts,economy,prepared){
        const hero=opts.hero||globalThis.walkHero?.model||(typeof ResidentChoice==='object'?ResidentChoice.selected:null)||'resident';
        let key=null;
        if(economy)try{
            key=JSON.stringify([hero,opts.look||null,typeof ResidentFace==='object'?ResidentFace.read(hero):null]);
        }catch{} // Custom looks that cannot be serialised never share an actor.
        if(key&&prepared?.key===key&&!prepared.failed&&!prepared.claimed){
            prepared.claimed=true;
            return prepared;
        }
        const recent=anglers.take(key);
        const request={key,recent:!!recent};
        request.model=Promise.resolve(recent||loadForestActor('resident',1.72,hero,opts.look||null))
            .catch(error=>{request.failed=true;console.warn('fishing actor',error);return null;});
        return request;
    }
    function approachActor(opts){
        if(session||!useEconomy()||navigator.connection?.saveData)return null;
        return anglerRequest(opts,true);
    }
    async function open(opts={}){
        if(session)return;
        // A failed setup must not leave a transparent overlay blocking the map.
        // Only close the session which initiated the failing async operation.
        const owner={};
        try{return await prepare(opts,owner);}
        catch(error){
            if(session?.owner===owner)session.close();
            throw error;
        }
    }
    async function prepare(opts,owner){
        const started=performance.now();
        let timing=new URLSearchParams(location.search).get('diag')==='1'
            ?{approachMs:opts.approachMs??null,place:opts.place==='pier'?'pier':'bank',readyMs:null,renderMs:null}:null;
        function recordEntry(cancelled){
            if(!timing)return;
            const detail={...timing,cancelled,elapsedMs:Math.round(performance.now()-started)};
            timing=null;
            window.dispatchEvent(new CustomEvent('fishing-entry',{detail}));
        }
        const earth=opts.earth;
        const weatherId=opts.weather||FishingWeather.pick();
        const W=FishingWeather[weatherId];
        const S=sounds();
        const root=document.createElement('div');root.id='fishing-game';
        root.innerHTML=`<canvas></canvas>
            <div class="fg-wait"></div>
            <button class="fg-btn fg-close" aria-label="Выйти">${icons.close}<span>Выйти</span></button>
            <div class="fg-top">
                <span class="fg-weather" title="Погода">${icons[weatherIcon[weatherId]]}</span>
                <button class="fg-btn fg-shop" aria-label="Магазин снастей">${icons.box}</button>
            </div>
            <button class="fg-btn fg-bucket" aria-label="Ведро с рыбой">${icons.bucket}<b></b></button>
            <div class="fg-bucket-panel" hidden></div>
            <div class="fg-alert" hidden>!</div>
            <div class="fg-coach" hidden><span class="fg-hand"></span><em></em></div>
            <div class="fg-meter" hidden><span class="fg-dist"></span></div>
            <button class="fg-action" aria-label="Подсечка" hidden>
                <svg class="fg-ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" class="fg-ring-bg"/><circle cx="50" cy="50" r="45" class="fg-ring-val"/></svg>
                <span class="fg-ic"></span>
            </button>
            <div class="fg-tip" hidden><span class="fg-finger"></span><em>Нажми на воду</em></div>
            <div class="fg-flash" hidden></div>
            <section class="fg-card" hidden></section>
            <section class="fg-shop-panel" hidden></section>`;
        const $=s=>root.querySelector(s);
        const canvas=$('canvas');
        const mode=graphicsMode(),mobile=mobileViewport(),limited=limitedGraphicsDevice();
        let economy=useEconomy(mode);
        // Give the browser a paint opportunity before requesting a second GL context.
        const loading={owner,close:cancelLoading};
        let renderer;
        function releaseRenderer(){
            // A lost context can throw during disposal. Still restore the map.
            try{renderer?.dispose();}catch{}
            try{renderer?.forceContextLoss?.();}catch{}
        }
        function escapeLoading(e){if(e.code==='Escape')cancelLoading();}
        function cancelLoading(){
            if(session!==loading)return;
            removeEventListener('keydown',escapeLoading,true);
            session=null;root.remove();releaseRenderer();recordEntry(true);opts.onClose?.();
        }
        session=loading;
        globalThis.walkAmbience?.silenceRiver?.();
        $('.fg-close').onclick=cancelLoading;
        addEventListener('keydown',escapeLoading,true);
        document.body.appendChild(root);
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        if(session!==loading)return;
        removeEventListener('keydown',escapeLoading,true);
        renderer=new THREE.WebGLRenderer({canvas,antialias:!economy,
            powerPreference:economy?'low-power':'high-performance'});
        if(timing)timing.contextMs=Math.round(performance.now()-started);
        economy=economy||!renderer.capabilities.isWebGL2;
        enableLegacySkinning(THREE,renderer);
        const display=fishingDisplay(mode,mobile,economy,renderer.capabilities,globalThis.navigator||{},window.devicePixelRatio);
        const quality=renderQuality(window.devicePixelRatio,mobile,limited||economy,
            renderer.capabilities.maxTextureSize,display.dense);
        renderer.outputColorSpace=THREE.SRGBColorSpace;
        renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1;
        renderer.shadowMap.enabled=!economy;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
        const scene=new THREE.Scene();
        const camera=new THREE.PerspectiveCamera(52,1,.05,1500);
        camera.layers.enable(1);
        // Где стоит житель в игре: на мостках (place:'pier') или на берегу с камышом (по умолчанию).
        const onPier=opts.place==='pier';
        const world=createFishingWorld(THREE,{renderer,scene,camera,weather:W,
            economy,detail:display.dense&&display.mode!=='eco',shore:onPier?4:1,land:!onPier});
        const UNDER=world.UNDER;
        const current={owner,close};
        session=current;
        let actor=null,actorKey=null;
        let releasePier=null,raf=0,zoomTimer=0,sizeWatch=null,zoomed=[],keys=null,release=null;
        const releaseEvents=['pointerup','pointercancel','blur'];
        // A slow connection must not hold up the first cast. Keep the original
        // downloads in the asset cache for the next visit.
        function bounded(task,fallback,ms=800){
            let timer;
            return Promise.race([task,new Promise(resolve=>{
                timer=setTimeout(()=>resolve(null),ms);
            })]).finally(()=>clearTimeout(timer)).then(value=>value??(session===current?fallback():null));
        }
        window.dispatchEvent(new Event('fishing-start'));
        // Переход: основной мир плавно приближается к воде, пока грузится рыбалка; потом рыбалка проявляется.
        zoomed=economy?[]:[...document.querySelectorAll('canvas')].filter(c=>!root.contains(c)&&c.getBoundingClientRect().width>100&&getComputedStyle(c).visibility!=='hidden');
        const zx=opts.at?.x??innerWidth/2,zy=opts.at?.y??innerHeight*.55;
        const restore=zoomed.map(c=>[c,{transformOrigin:c.style.transformOrigin,transition:c.style.transition,
            transform:c.style.transform,filter:c.style.filter}]);
        for(const c of zoomed){c.style.transformOrigin=zx+'px '+zy+'px';c.style.transition='transform 1.1s cubic-bezier(.45,0,.2,1),filter 1.1s';
            requestAnimationFrame(()=>{if(session!==current)return;c.style.transform='scale(1.7)';c.style.filter='blur(2px) brightness(.9)';});}
        function unzoom(){for(const [c,style] of restore.splice(0))Object.assign(c.style,style);}
        function reveal(){
            if(timing)timing.castAvailableMs=Math.round(performance.now()-started);
            globalThis.FishingGame.active=true;
            root.classList.add('fg-in');
            zoomTimer=setTimeout(unzoom,700);
        }

        function applyScale(){
            renderer.setDrawingBufferSize(root.clientWidth,root.clientHeight,quality.ratio);
            world.resize(canvas.width,canvas.height);
        }
        // ResizeObserver also reports its initial dimensions. Reallocating the
        // canvas on that notification wipes the first frame on some phones.
        let width=0,height=0;
        function resize(){
            if(session!==current)return;
            const w=root.clientWidth,h=root.clientHeight;
            if(!w||!h||w===width&&h===height)return;
            width=w;height=h;
            quality.configure(display.mode,w,h,window.devicePixelRatio);applyScale();
            camera.aspect=w/Math.max(1,h);
            // Узкий экран (телефон стоя) — шире угол, чтобы поместились рука и поплавок.
            camera.fov=w/h<.8?68:w/h<1.2?60:52;camera.updateProjectionMatrix();
        }
        resize();addEventListener('resize',resize);
        sizeWatch=new ResizeObserver(resize);sizeWatch.observe(root);

        // ---------- мостки, на которых стоит житель ----------
        const deckY=onPier?.62:world.landHeight(0,.35),stand=new THREE.Vector3(0,deckY,.35);
        const pierReady=(async()=>{
            if(!onPier)return;
            if(!economy)try{
                // Bound download AND decode. An unavailable embedded texture
                // must not leave the pier waiting forever.
                let expired=false;
                const pier=await bounded(pierBuffer().then(buf=>{
                    if(expired||!buf||session!==current)return null;
                    return new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf.slice(0),'fishing/',g=>ok(g.scene),no));
                }),()=>{expired=true;return null;});
                if(session!==current)return;
                if(!pier)throw new Error('pier');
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
                scene.add(wrap);return;
            }catch(e){if(session!==current)return;}
            if(session===current)releasePier=simpleFishingPier(THREE,scene,deckY,UNDER,economy);
        })();
        // Камыш и стрелолист у кромки воды — те же модели, что растут у реки в игре (models/reeds).
        const reedSway={value:0};
        const reedsReady=onPier||economy?Promise.resolve():(async()=>{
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
            if(session!==current)return;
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

        // ---------- житель ----------
        const request=anglerRequest(opts,economy,opts.approachActor);
        actorKey=request.key;
        if(timing){
            timing.reusedAngler=request.recent;
            timing.startedOnApproach=request===opts.approachActor;
        }
        const actorP=request.model.then(a=>{
            if(!a)return;
            if(session!==current)return;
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
        async function buildGear(){
            const token=++gearToken;
            gear=FishingTackle.current();
            const next=economy?FishingTackle.makeRod(THREE,gear.rod,true):await bounded(FishingTackle.models.rod(THREE,gear.rod,gear.reel),()=>FishingTackle.makeRod(THREE,gear.rod));
            if(session!==current||token!==gearToken)return;
            if(rod){rodHolder.remove(rod);disposeTackle(rod);}
            rod=next;
            if(rod.userData.real){reelApi=rod.userData;}
            else{
                const reel=FishingTackle.makeReel(THREE,gear.reel,economy);
                reel.position.copy(rod.userData.reelSeat);reel.rotation.set(0,Math.PI,0);rod.add(reel);
                rod.position.y=-.17;reelApi=reel.userData;
                const tipLocal=rod.userData.tip;rod.userData.tipWorld=out=>rod.localToWorld(out.copy(tipLocal));
            }
            rod.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            rodHolder.add(rod);
        }
        const floatP=Promise.all([economy?FishingTackle.makeFloat(THREE,true):bounded(FishingTackle.models.float(THREE),()=>FishingTackle.makeFloat(THREE)),
            economy?FishingTackle.makeLure(THREE):bounded(FishingTackle.models.lure(THREE),()=>FishingTackle.makeLure(THREE))]).then(([fl,lu])=>{
            if(session!==current)return;
            float=fl;
            if(economy){
                // Keep the red tip and the line attachment readable at low resolution.
                float.scale.setScalar(2.5);
                float.userData.top.multiplyScalar(2.5);float.userData.bottom.multiplyScalar(2.5);
            }
            scene.add(float);float.visible=false;
            lure=lu;lure.traverse(o=>o.layers?.enable(UNDER));scene.add(lure);lure.visible=false;
        });
        const lineGeo=new THREE.BufferGeometry().setFromPoints(Array.from({length:40},()=>new THREE.Vector3()));
        const line=new THREE.Line(lineGeo,new THREE.LineBasicMaterial({color:0xeef6f2,transparent:true,opacity:.85}));line.frustumCulled=false;scene.add(line);
        const underGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]);
        const underLine=new THREE.Line(underGeo,new THREE.LineBasicMaterial({color:0xcfe0d8,transparent:true,opacity:economy?.15:.4}));underLine.layers.set(UNDER);underLine.frustumCulled=false;scene.add(underLine);
        const baitBall=new THREE.Mesh(new THREE.SphereGeometry(.012,8,6),new THREE.MeshStandardMaterial({color:0xa0524a,roughness:.7}));baitBall.layers.set(UNDER);scene.add(baitBall);
        const gearP=buildGear();

        // ---------- рыбы у мостков ----------
        const fishes=[];
        const area={x0:-14,x1:14,z0:-34,z1:-2};
        async function spawnFish(id,kg){
            const model=await FishModels.get(id);
            if(session!==current)return;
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
        function stock(){
            const ids=Array.from({length:7},(_,i)=>FishSpecies.roll(i<4?gear.baitId:['worm','bread','lure'][i%3],weatherId));
            // Start two bait-compatible fish now, spread the rest over later frames.
            const pending=ids.map(id=>[id,FishSpecies.weight(id)]);
            return ()=>{
                for(const pair of pending.splice(0,economy?1:2))spawnFish(...pair).catch(e=>console.warn('fish',e));
                return pending.length;
            };
        }
        const addFish=stock();
        let pendingFish=economy?7:addFish(),firstFrame=true;

        // ---------- состояние игры ----------
        const G={state:'ready',t:0,cast:null,hook:new THREE.Vector3(),floatPos:new THREE.Vector3(),floatVel:0,floatTilt:1,lineOut:0,
            bite:null,fish:null,tension:0,slack:0,reeling:false,reelTurns:0,lastClick:0,rodAim:new THREE.Vector3(0,0,-1),rodRaise:.0,
            lureDepth:0,shake:0,caught:null,splashes:[]};
        const tipW=new THREE.Vector3(),gripW=new THREE.Vector3(),tmp=new THREE.Vector3(),tmp2=new THREE.Vector3(),q=new THREE.Quaternion();
        const ui={action:$('.fg-action'),ic:$('.fg-ic'),ring:$('.fg-ring-val'),meter:$('.fg-meter'),dist:$('.fg-dist'),tip:$('.fg-tip'),flash:$('.fg-flash'),card:$('.fg-card'),shop:$('.fg-shop-panel'),today:$('.fg-bucket'),bucketPanel:$('.fg-bucket-panel'),alert:$('.fg-alert'),coach:$('.fg-coach')};
        const RING=2*Math.PI*45;ui.ring.style.strokeDasharray=RING;
        function setAction(kind){
            ui.action.hidden=!kind;ui.action.dataset.kind=kind||'';
            if(kind==='back'){ui.ic.textContent='↩';ui.action.setAttribute('aria-label','Забросить заново');}
            if(kind==='hook'){ui.ic.innerHTML=icons.hook;ui.action.setAttribute('aria-label','Подсечка');}
            if(kind==='reel'){ui.ic.innerHTML=icons.reel;ui.action.setAttribute('aria-label','Подматывать');}
        }
        function flash(icon,cls=''){
            ui.flash.innerHTML=icons[icon]||icon;ui.flash.className='fg-flash '+cls;ui.flash.hidden=false;
            clearTimeout(flash.t);flash.t=setTimeout(()=>ui.flash.hidden=true,1300);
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
            gear=FishingTackle.current();
            const from=stand.clone();from.y=0;
            const dir=p.clone().sub(from);dir.y=0;
            let d=dir.length();if(d<2.5){dir.setLength(2.5);d=2.5;}
            if(d>gear.rod.cast){dir.setLength(gear.rod.cast);d=gear.rod.cast;}
            // Чуть неточно, как у настоящего заброса.
            const spread=d*.04;
            const target=from.clone().add(dir).add(new THREE.Vector3((Math.random()-.5)*spread,0,(Math.random()-.5)*spread));
            target.z=Math.min(target.z,-2.2);
            FishingTackle.useBait();
            G.state='casting';G.t=0;G.cast={target,dist:d,lure:gear.bait.needs==='lure'};
            S.cast();hideTip();
        }
        // ---------- ввод ----------
        let pressing=false;
        canvas.addEventListener('pointerdown',e=>{
            S.wake();S.ambient(W.rain>0);
            if(G.state==='ready'){
                const p=waterPoint(e);
                castTo(p&&p.z<stand.z-1.2?p:new THREE.Vector3(stand.x,0,stand.z-6));
                return;
            }
            if(G.state==='bite'&&G.bite?.ready){
                // Касание воды во время ожидания — подсечка (на телефоне удобно жать куда угодно).
                strike();return;
            }
            if(G.state==='fight'||G.state==='retrieve'){pressing=true;}
        });
        release=()=>{pressing=false;};
        for(const name of releaseEvents)addEventListener(name,release,true);
        document.addEventListener('visibilitychange',release);
        canvas.addEventListener('webglcontextlost',close);
        ui.action.addEventListener('pointerdown',e=>{e.stopPropagation();S.wake();
            if(ui.action.dataset.kind==='back'||ui.action.dataset.kind==='hook')strike();
            else pressing=true;
        });
        keys=e=>{
            // Пока рыбачим, клавиши не доходят до основной игры (житель не уходит).
            e.stopImmediatePropagation();
            if(e.code==='Space'||e.code==='Enter'){
                e.preventDefault();
                if(e.type==='keydown'){if(G.state==='fight'||G.state==='retrieve')pressing=true;else if(G.state==='waiting'||G.state==='bite')strike();}
                else pressing=false;
            }
            if(e.code==='Escape'&&e.type==='keydown')close();
        };
        addEventListener('keydown',keys,true);addEventListener('keyup',keys,true);
        $('.fg-close').onclick=()=>close();
        $('.fg-shop').onclick=()=>openShop('rod');

        // ---------- поклёвка ----------
        // Сценарии движения поплавка: dip — глубина погружения (м), tilt — 1 стоит / 0 лежит, drift — увод.
        const biteScripts={
            jerk:[{t:.0,dip:.012},{t:.12,dip:0},{t:.5,dip:.018},{t:.62,dip:0},{t:1.1,dip:.02},{t:1.2,dip:0,ready:true},{t:1.35,dip:.14,go:1},{t:2.5,dip:.16,go:1,end:true}],
            slow:[{t:0,dip:.006},{t:.6,dip:.0},{t:1.2,dip:.01},{t:1.8,dip:.02,go:.3,ready:true},{t:3.6,dip:.12,go:.6},{t:4.4,dip:.14,go:.6,end:true}],
            lift:[{t:0,dip:.004},{t:.5,dip:-.008},{t:1,dip:-.02,tilt:.6,ready:true},{t:1.8,dip:-.03,tilt:.05},{t:3.1,dip:.01,tilt:.2,go:.3,end:true}],
            take:[{t:0,dip:.01},{t:.25,dip:.0},{t:.45,dip:.16,go:1.4,ready:true},{t:1.7,dip:.2,go:1.6,end:true}]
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
            if(G.state==='bite')return;
            // Вернуть снасть можно отдельной кнопкой во время ожидания.
            G.bite=null;reelIn(true);
        }
        function hooked(f){
            G.state='fight';G.fish=f;f.state='hooked';G.bite=null;
            f.stamina=1;f.burst=0;f.runDir=new THREE.Vector3(Math.random()-.5,0,-1).normalize();
            const s=FishSpecies[f.id];
            f.pull=f.kg*s.power;// кгс на рывке
            G.lineOut=Math.max(G.lineOut,f.pos.distanceTo(tipW));G.tension=f.pull*.6;
            setAction('reel');ui.meter.hidden=false;
            world.ring(G.floatPos.x,G.floatPos.z,1.4);S.splash(.6);
            if(!G.cast.lure)float.visible=true;
            G.shake=.35;
        }
        function reelIn(lostBait){
            G.state='ready';G.bite=null;G.fish=null;G.cast=null;float.visible=false;lure.visible=false;
            setAction(null);ui.meter.hidden=true;G.tension=0;
            for(const f of fishes)if(f.state!=='roam')f.state='roam';
        }

        // ---------- карточка улова ----------
        let showcase=null;
        function landed(f){
            G.state='caught';setAction(null);ui.meter.hidden=true;float.visible=false;lure.visible=false;
            const s=FishSpecies[f.id];
            const record=FishingTackle.record(f.id,f.kg);
            // Рыба крупным планом перед камерой.
            const offer={fish:f,t:0};
            showcase=offer;f.model.traverse(o=>o.layers.enableAll());
            ui.card.innerHTML=`<div class="fg-card-name">${s.name}${record?' <span class="fg-record">★</span>':''}</div>
                <div class="fg-card-kg">${f.kg.toFixed(2).replace('.',',')} <small>кг</small></div>
                <div class="fg-save-error" hidden role="alert">Не удалось сохранить рыбу. Попробуй ещё раз.</div>
                <div class="fg-card-row"><button class="fg-keep" aria-label="В садок">${icons.keep}<span>Забрать</span></button><button class="fg-release" aria-label="Отпустить">${icons.release}<span>Отпустить</span></button></div>`;
            ui.card.hidden=false;
            ui.card.querySelector('.fg-keep').onclick=()=>finishCatch(offer,true);
            ui.card.querySelector('.fg-release').onclick=()=>finishCatch(offer,false);
            S.splash(.4);
            globalThis.Skills?.addXp?.('fishing',4+Math.round(f.kg*3));
        }
        function finishCatch(offer,keep){
            if(session!==current||offer!==showcase||offer.saving)return;
            const f=offer.fish;
            if(keep&&earth?.recordCatch){
                const id=(typeof fishStock==='object'&&Object.hasOwn(fishStock,f.id))?f.id:'fish';
                // The inventory is authoritative. A failed write leaves the same
                // fish available for retry, without duplicating it in today's list.
                offer.saving=true;
                let saved=false;
                try{saved=earth.recordCatch(id);}catch(error){console.warn('catch save',error);}
                if(!saved){
                    offer.saving=false;
                    ui.card.querySelector('.fg-save-error').hidden=false;
                    return;
                }
            }
            showcase=null;ui.card.hidden=true;
            if(keep){
                FishingTackle.addToday(f.id,f.kg);
                // Рыба летит в ведро на мостках.
                if(bucket3d){flights.push({model:f.model,from:f.model.position.clone(),q:f.model.quaternion.clone(),s0:f.model.scale.x,t:0});f.model=null;}
                else renderToday();
            }else{
                globalThis.Skills?.addXp?.('fishing',2);
                world.ring(f.pos.x,f.pos.z,1.2);
            }
            if(f.model)scene.remove(f.model);fishes.splice(fishes.indexOf(f),1);
            // Вместо пойманной подплывает новая.
            const id=FishSpecies.roll(gear.baitId,weatherId);spawnFish(id,FishSpecies.weight(id));
            reelIn();
        }

        // ---------- магазин снастей ----------
        const previews={};
        function preview(kind,id){
            const key=kind+id;if(previews[key])return previews[key];
            const sc=new THREE.Scene();sc.environment=scene.environment;
            sc.add(new THREE.HemisphereLight(0xffffff,0x445544,1.2));const dl=new THREE.DirectionalLight(0xffffff,2);dl.position.set(1,2,3);sc.add(dl);
            const cam=new THREE.PerspectiveCamera(30,1,.01,20);
            let obj;
            if(kind==='rod'){obj=FishingTackle.makeRod(THREE,FishingTackle.rods[id]);obj.rotation.z=-Math.PI/4;cam.position.set(0,0,2.6);obj.position.set(-.55,-.55,0);}
            else if(kind==='reel'){obj=FishingTackle.makeReel(THREE,FishingTackle.reels[id]);obj.rotation.set(.3,-.9,0);cam.position.set(0,0,.55);obj.position.set(-.02,-.02,-.11);}
            else {const b=FishingTackle.baits[id];
                if(id==='lure'){obj=FishingTackle.makeLure(THREE);obj.scale.setScalar(4);obj.rotation.set(.4,.3,.6);}
                else{obj=new THREE.Group();const m=new THREE.MeshStandardMaterial({color:b.color,roughness:id==='corn'?.4:.7});
                    for(let i=0;i<(id==='worm'?1:5);i++){
                        let g;if(id==='worm'){const pts=[];for(let k=0;k<20;k++)pts.push(new THREE.Vector3(Math.sin(k*.6)*.08,k*.012-.12,Math.cos(k*.5)*.04));g=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),40,.012,8);}
                        else if(id==='bread'){g=new THREE.DodecahedronGeometry(.05,1);}
                        else if(id==='corn'){g=new THREE.SphereGeometry(.035,12,10);g.scale(1,.8,.7);}
                        else {g=new THREE.CapsuleGeometry(.012,.04,4,8);}
                        const me=new THREE.Mesh(g,m);me.position.set((i%3-1)*.07,Math.floor(i/3)*.06-.03,0);me.rotation.z=i*.7;obj.add(me);}
                }
                cam.position.set(0,0,.7);}
            sc.add(obj);cam.lookAt(0,0,0);
            const rt=new THREE.WebGLRenderTarget(256,256,{samples:economy?0:4});
            const previous=renderer.getRenderTarget(),background=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
            const px=new Uint8Array(256*256*4);
            try{
                renderer.setRenderTarget(rt);renderer.setClearColor(0x000000,0);renderer.clear();renderer.render(sc,cam);
                renderer.readRenderTargetPixels(rt,0,0,256,256,px);
            }finally{
                renderer.setRenderTarget(previous);renderer.setClearColor(background,alpha);
                rt.dispose();disposeTackle(obj);
            }
            const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');const img=g.createImageData(256,256);
            for(let y=0;y<256;y++)img.data.set(px.subarray((255-y)*1024,(256-y)*1024),y*1024);
            g.putImageData(img,0,0);
            return previews[key]=c.toDataURL();
        }
        let shopTab='rod';
        function openShop(tab=shopTab){
            shopTab=tab;const st=FishingTackle.state;
            const list=tab==='rod'?FishingTackle.rods:tab==='reel'?FishingTackle.reels:FishingTackle.baits;
            const bars=(v,max)=>`<span class="fg-bar"><i style="width:${Math.min(100,v/max*100)}%"></i></span>`;
            const coins=earth?.family?.coins;
            ui.shop.innerHTML=`<header><div class="fg-tabs">
                    <button data-tab="rod" aria-pressed="${tab==='rod'}"><img src="${preview('rod','carbon')}" alt="Удочки"></button>
                    <button data-tab="reel" aria-pressed="${tab==='reel'}"><img src="${preview('reel','r2000')}" alt="Катушки"></button>
                    <button data-tab="bait" aria-pressed="${tab==='bait'}"><img src="${preview('bait','worm')}" alt="Наживка"></button></div>
                    <span class="fg-coins">${icons.coin}<b>${coins??'—'}</b></span>
                    <button class="fg-btn fg-shop-close" aria-label="Закрыть">${icons.close}</button></header>
                <div class="fg-grid">${Object.entries(list).map(([id,it])=>{
                    const own=tab==='bait'?(st.baits[id]||0):FishingTackle.owned(tab,id);
                    const on=st[tab]===id;
                    const stat=tab==='rod'?`${bars(it.power,18)}${bars(it.cast,34)}`:tab==='reel'?`${bars(it.speed,.8)}${bars(it.drag,1)}`:'';
                    const lock=tab==='bait'&&it.needs==='lure'&&!FishingTackle.rods[st.rod].lure;
                    return `<button class="fg-item${on?' on':''}${lock?' lock':''}" data-id="${id}">
                        <img src="${preview(tab,id)}" alt="">
                        <span class="fg-item-name">${it.name}</span>${stat?`<span class="fg-stats">${stat}</span>`:''}
                        <span class="fg-price">${tab==='bait'?(own?`<b class="fg-count">×${own}</b>`:''):''}${(tab==='bait'||!own)?(it.price?`${icons.coin}${it.price}`:''):(on?icons.keep:'')}</span>
                    </button>`;}).join('')}</div>`;
            ui.shop.hidden=false;
            ui.shop.querySelector('.fg-shop-close').onclick=()=>{ui.shop.hidden=true;};
            ui.shop.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>openShop(b.dataset.tab));
            ui.shop.querySelectorAll('.fg-item').forEach(b=>b.onclick=()=>{
                const id=b.dataset.id;
                if(tab!=='bait'&&FishingTackle.owned(tab,id)){FishingTackle.choose(tab,id);}
                else if(tab==='bait'&&(st.baits[id]||0)>0&&!b.classList.contains('on')){FishingTackle.choose('bait',id);}
                else{const r=FishingTackle.buy(tab,id,earth);if(r!==true){b.classList.add('shake');setTimeout(()=>b.classList.remove('shake'),500);return;}S.click(1800,.08);}
                if(G.state==='ready')buildGear();
                openShop(tab);
            });
        }

        // ---------- подсказка ----------
        function showTip(){}
        function hideTip(){ui.tip.hidden=true;}

        // ---------- ведро на мостках ----------
        let bucket3d=null;const flights=[];
        const bucketPos=new THREE.Vector3(stand.x+.5,0,stand.z-(onPier?.62:.1));bucketPos.y=onPier?deckY:world.landHeight(bucketPos.x,bucketPos.z);
        const bucketReady=economy?null:fetch('fishing/wooden_bucket_01.glb').then(r=>r.ok?r.arrayBuffer():null).then(buf=>buf&&new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf,'fishing/',ok,no))).then(g=>{
            if(!g||session!==current)return;const b=g.scene;const box=new THREE.Box3().setFromObject(b),h=box.max.y-box.min.y;
            b.scale.setScalar(.34/h);b.position.copy(bucketPos);b.position.y-=box.min.y*.34/h;b.rotation.y=.6;
            b.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;}});
            // Вода внутри ведра.
            const water=new THREE.Mesh(new THREE.CircleGeometry(.125,24),new THREE.MeshStandardMaterial({color:0x2b3a33,roughness:.15,metalness:.1}));
            water.rotation.x=-Math.PI/2;water.position.set(bucketPos.x,bucketPos.y+.27,bucketPos.z);
            bucket3d=new THREE.Group();bucket3d.add(b,water);scene.add(bucket3d);
        }).catch(()=>{});
        function stepFlights(dt){
            for(let i=flights.length-1;i>=0;i--){
                const fl=flights[i];fl.t+=dt/.75;const k=Math.min(1,fl.t);
                const to=tmp.set(bucketPos.x,bucketPos.y+.3,bucketPos.z);
                fl.model.position.lerpVectors(fl.from,to,k);fl.model.position.y+=Math.sin(k*Math.PI)*.6;
                fl.model.scale.setScalar(fl.s0*(1-.6*k));fl.model.rotateZ(dt*6);
                if(k>=1){scene.remove(fl.model);flights.splice(i,1);S.splash(.35);bucketBump=1;renderToday();
                    ui.today.classList.remove('fg-got');void ui.today.offsetWidth;ui.today.classList.add('fg-got');}
            }
            if(bucket3d){bucketBump=Math.max(0,bucketBump-dt*2.5);bucket3d.rotation.z=Math.sin(bucketBump*18)*bucketBump*.05;}
        }
        let bucketBump=0;
        ui.today.addEventListener('pointerdown',e=>e.stopPropagation());
        ui.today.addEventListener('click',()=>{ui.bucketPanel.hidden=!ui.bucketPanel.hidden;});
        ui.bucketPanel.addEventListener('pointerdown',e=>{e.stopPropagation();ui.bucketPanel.hidden=true;});
        renderToday();

        // ---------- подсказки без слов ----------
        const scr=new THREE.Vector3();
        function toScreen(v){scr.copy(v).project(camera);return {x:(scr.x+1)/2*root.clientWidth,y:(1-scr.y)/2*root.clientHeight,ok:scr.z<1};}
        function coach(){
            const busy=!ui.card.hidden||!ui.shop.hidden||!ui.bucketPanel.hidden;
            // 1) Куда бросать: палец над водой.
            const tapWater=G.state==='ready'&&!busy;
            ui.tip.hidden=!tapWater;
            // 2) Клюёт: «!» над поплавком (всегда).
            const ready=G.state==='bite'&&G.bite?.ready&&!G.cast?.lure;
            if(G.state==='waiting'||G.state==='bite'){
                const kind=ready?'hook':'back';
                if(ui.action.dataset.kind!==kind)setAction(kind);
                ui.action.hidden=G.state==='bite'&&!ready;
            }
            if(ready&&float){const p=toScreen(tmp.copy(float.position).add(tmp2.set(0,.55,0)));ui.alert.hidden=!p.ok;ui.alert.style.transform=`translate(${p.x}px,${p.y}px)`;}
            else ui.alert.hidden=true;
            // 3) Что нажать: рука на большой кнопке.
            let mode=null,word='';
            if(ready){mode='tap';word='Подсекай!';}
            else if(G.state==='waiting'||G.state==='bite'){mode='wait';word='👀 Жди клёва';}
            else if(G.state==='fight'&&ui.action.dataset.level==='red'){mode='wait';word='✋ Отпусти';}
            else if((G.state==='fight'||G.state==='retrieve')&&!pressing){mode='hold';word='Держи';}
            ui.coach.hidden=!mode||busy;
            if(mode){ui.coach.dataset.mode=mode;if(ui.coach.querySelector('em').textContent!==word)ui.coach.querySelector('em').textContent=word;}
        }

        if(opts.debug)globalThis.__fg={G,fishes,startBite,hooked,world,camera,get rod(){return rod;},get actor(){return actor;},get reel(){return reelApi;},THREE,scene,get time(){return time;}};
        // Рыбы доплывают сами, ждать их не нужно.
        try{await Promise.all([pierReady,bounded(actorP,()=>null),gearP,floatP]);}
        catch(error){
            if(session!==current)return;
            close();throw error;
        }
        if(session!==current)return;
        // Render only the visible passes. Compiling every material here also
        // blocks entry on hidden fish and attachments.
        if(timing)timing.readyMs=Math.round(performance.now()-started);

        // ---------- кадр ----------
        let last=performance.now(),time=0;
        const camPos=new THREE.Vector3(),camLook=new THREE.Vector3(),camInit={v:false};
        function frame(now){
            if(session!==current)return;
            try{draw(now);}catch(error){
                close();console.error('fishing frame',error);return;
            }
            if(session===current)raf=requestAnimationFrame(frame);
        }
        function draw(now){
            if(timing&&timing.renderMs!==null)recordEntry(false);
            const frameTime=Math.max(0,(now-last)/1000);
            if(frameTime>.5)quality.reset();
            else quality.sample(frameTime);
            if(renderer.getPixelRatio()!==quality.ratio)applyScale();
            const dt=Math.min(globalThis.__fgDtMax||.05,frameTime);last=now;time+=dt;
            if(!firstFrame&&pendingFish&&(!economy||time>(7-pendingFish)*.18))pendingFish=addFish();
            firstFrame=false;
            world.update(time);reedSway.value=time;
            stepGame(dt);
            stepFish(dt);
            poseHero(dt);
            placeLine();
            placeCamera(dt);
            if(showcase)showCatch(dt);
            stepFlights(dt);coach();
            world.renderUnder();
            renderer.render(scene,camera);
            if(!root.classList.contains('fg-in'))reveal();
            if(timing)timing.renderMs=Math.round(performance.now()-started);
        }

        function stepGame(dt){
            G.t+=dt;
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
                G.floatPos.x+=W.wind*.03*dt;G.floatPos.z+=W.wind*.012*dt;
                let dip=0,tilt=G.floatTilt;
                if(G.state==='bite'){
                    const b=G.bite;b.t+=dt;const sc=b.script;
                    let i=0;while(i<sc.length-1&&sc[i+1].t<=b.t)i++;
                    const a=sc[i],n=sc[Math.min(i+1,sc.length-1)],u=n.t>a.t?Math.min(1,(b.t-a.t)/(n.t-a.t)):1;
                    b.dip+=(a.dip+(n.dip-a.dip)*u-b.dip)*Math.min(1,dt*18);
                    if(a.tilt!==undefined)b.tilt+=(a.tilt-b.tilt)*Math.min(1,dt*3);
                    if(a.go)G.floatPos.addScaledVector(b.dir,a.go*.35*dt);
                    if(a.ready&&!b.ready){b.ready=true;if(a.dip>.05||sc===biteScripts.take)S.plop();}
                    if(!a.ready&&a.go)b.ready=true;
                    if(a.ready)b.ready=true;
                    dip=b.dip;tilt=Math.min(tilt,b.tilt);
                    if(a.end&&b.t>a.t+.4){// не подсёк — рыба съела наживку и ушла
                        b.fish.state='roam';b.fish.interest=-6;G.bite=null;G.state='waiting';flash('release','fg-miss');
                    }
                    if(Math.floor(b.t*8)!==Math.floor((b.t-dt)*8)&&dip>.01)world.ring(G.floatPos.x,G.floatPos.z,.5);
                    ui.action.classList.toggle('pulse',!!b.ready);
                }else ui.action.classList.remove('pulse');
                const target=surf(G.floatPos.x,G.floatPos.z)-dip;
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
        function attract(at){
            const baitId=gear.baitId;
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
            const minWait=moving?1.2:2;
            if(time-G.waitStart<minWait)return;
            let best=null,bd=1e9;
            for(const f of fishes){
                if(f.state==='flee')continue;
                const like=FishSpecies[f.id].baits[baitId]||0;if(like<=0)continue;
                const d=f.pos.distanceTo(G.hook);if(d<bd&&f.interest>=0){bd=d;best=f;}
            }
            if(!best)return;
            // Ближайшая рыба плывёт к крючку; у крючка решает — клевать или нет.
            if(best.state!=='approach'){best.state='approach';}
            if(bd<.35+best.len*.4){
                const s=FishSpecies[best.id];const skill=globalThis.Skills?.bonus?.('fishing')??1;
                const chance=(.45+(s.baits[baitId]||.2))*(s.when[weatherId]||1)*.8*dt/skill;
                // Долго без поклёвки — рыба решается (чтобы ожидание не тянулось больше ~10 секунд).
                const impatient=time-G.waitStart>8;
                if(impatient||Math.random()<chance){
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
            if(G.tension>rp.power*(1+.05*Math.random())&&f.runPower>1.1){return lost('snap');}
            // Рыба двигается: сила рыбы против натяжения.
            const toTip=tmp.copy(tipW).sub(f.pos);toTip.y=0;const hd=toTip.length();toTip.normalize();
            const want=tmp2.copy(f.runDir).multiplyScalar(s.speed*(.5+.9*tired)*f.runPower);
            const towards=Math.max(0,G.tension-pull*.6)/Math.max(1,f.kg)*.25;
            f.vel.lerp(want.addScaledVector(toTip,towards+(G.lineOut<dist?1.2:0)),Math.min(1,dt*3));
            if(dist>G.lineOut+.3)f.vel.addScaledVector(toTip,(dist-G.lineOut)*2);
            f.pos.addScaledVector(f.vel,dt);
            f.pos.z=Math.min(f.pos.z,-1.5);f.pos.x=Math.max(-22,Math.min(22,f.pos.x));
            const floor=world.bedHeight(f.pos.x,f.pos.z)+.15;
            const wantY=f.diving?floor+.2:Math.max(floor+.1,-.35-.25*f.stamina);
            if(hd<6)f.pos.y+=(Math.max(floor,-.1-.12*f.stamina)-f.pos.y)*Math.min(1,dt*1.6);// уставшая рыба у самых мостков показывается у поверхности
            else f.pos.y+=(wantY-f.pos.y)*Math.min(1,dt*.8);
            f.pos.y=Math.min(f.pos.y,-.08);
            f.heading=Math.atan2(f.vel.x,f.vel.z);
            // Прыжок над водой.
            if(f.jump){
                const j=f.jump;j.t+=dt;const u=j.t/j.dur;
                if(u<1){f.pos.y=Math.sin(u*Math.PI)*(.35+f.len*.5);f.pos.addScaledVector(j.dir,dt*2);if(j.t-dt<=0){world.ring(f.pos.x,f.pos.z,1.6);S.splash(.8);}}
                else{f.jump=null;world.ring(f.pos.x,f.pos.z,2);S.splash(1);G.shake=.3;}
            }
            // Устаёт тем быстрее, чем сильнее натяжение.
            f.stamina=Math.max(0,f.stamina-dt*(.04+.11*G.tension/Math.max(1.5,f.pull))/(.6+s.power*.5));
            // Слабина: рыба может сойти.
            if(stretch<-1.2&&!reeling){G.slack+=dt;if(G.slack>3.2&&Math.random()<dt*1.2)return lost('slack');}else G.slack=Math.max(0,G.slack-dt);
            // Поплавок едет за рыбой.
            if(!G.cast.lure){G.floatPos.lerp(tmp.set(f.pos.x,0,f.pos.z+.3),Math.min(1,dt*4));float.position.set(G.floatPos.x,world.surface(G.floatPos.x,G.floatPos.z,time)-.05,G.floatPos.z);float.rotation.set(.9,0,0);}
            G.hook.copy(f.pos);
            if(Math.random()<dt*(f.pos.y>-.3?2.5:.4))world.ring(f.pos.x,f.pos.z,.4+.6*f.runPower*(f.pos.y>-.3?1:.3));
            // Подвёл к мосткам — вываживание закончено.
            ui.dist.textContent=Math.max(1,Math.round(hd))+' м';
            const k=Math.min(1,G.tension/rp.power);
            ui.ring.style.strokeDashoffset=RING*(1-k);
            ui.action.dataset.level=k>.85?'red':k>.6?'amber':'green';
            if(hd<2.4&&(f.stamina<.45||f.kg<1)){landed(f);}
        }
        function lost(why){
            const f=G.fish;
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
                    sw.swimTime.value+=dt*(2+f.runPower*4);sw.swimAmp.value=.09;sw.turn.value=Math.sin(time*9)*.25*f.runPower;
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
                    sw.swimTime.value+=dt*(1.2+v*9);sw.swimAmp.value=.03+v*.08;
                    // Изредка рыба «играет» у поверхности — круги на воде.
                    if(Math.random()<dt*.004)world.ring(f.pos.x,f.pos.z,.7);
                }
                f.model.position.copy(f.pos);
                f.model.rotation.set(0,f.heading-Math.PI/2,0);
                if(f.jump)f.model.rotation.z=Math.cos(f.jump.t/f.jump.dur*Math.PI)*.6;
            }
        }

        // Frame the catch above the left shoulder, in camera space after camera motion.
        function showCatch(dt){
            const f=showcase.fish;showcase.t+=dt;
            const tall=camera.aspect<1,halfY=Math.tan(camera.fov*Math.PI/360);
            const width=Math.min(tall?.60:.42,.74/camera.aspect);
            const distance=Math.max(.68,f.len/(2*halfY*camera.aspect*width));
            const x=tall?.20:.38,y=tall?.44:.23;
            tmp.set(x*halfY*camera.aspect,y*halfY,-1).multiplyScalar(distance);
            f.pos.copy(tmp.applyQuaternion(camera.quaternion)).add(camera.position);
            f.model.position.copy(f.pos);
            f.model.quaternion.copy(camera.quaternion);
            f.model.rotateY(Math.PI+Math.sin(showcase.t*.8)*.5);
            f.model.rotateZ(Math.sin(showcase.t*6)*.08);
        }

        // ---------- поза жителя и удочка ----------
        const aim=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
        let raise=0,castSwing=0,armBlend=0;
        function poseHero(dt){
            const fighting=G.state==='fight';
            const reeling=pressing&&(fighting||G.state==='retrieve');
            if(actor){
                actor.play(reeling?'fish':'fish',24,dt);
            }
            // Куда смотрит удилище: на поплавок/рыбу, в бою — выше.
            const targetPt=G.state==='casting'?G.cast.target:(G.state==='fight'?G.fish.pos:(G.state==='waiting'||G.state==='bite')?G.floatPos:(G.state==='retrieve'?G.hook:tmp.set(stand.x+.3,0,stand.z-8)));
            aim.copy(targetPt).sub(stand);aim.y=0;aim.normalize();
            const wantRaise=fighting?.55+.35*Math.min(1,G.tension/gear.rod.power):G.state==='bite'?.2:.05;
            raise+=(wantRaise-raise)*Math.min(1,dt*4);
            // Замах при забросе: назад и резко вперёд.
            if(G.state==='casting'){const k=G.t/.85;castSwing=k<.45?-Math.sin(k/.45*Math.PI/2)*1.0:-1+Math.min(1,(k-.45)/.2)*1.6;}
            else castSwing+=(0-castSwing)*Math.min(1,dt*5);
            if(actor){
                placeGardenSpade(rodHolder,actor.joints);
                // Наводим удилище: хват на месте, направление — к цели и вверх.
                const pitch=.62+raise*.6+castSwing*.6;
                const dir=tmp.copy(aim).multiplyScalar(Math.cos(pitch)).add(tmp2.set(0,Math.sin(pitch),0)).normalize();
                // Удилище вдоль dir, катушка висит вниз (локальная −Z смотрит к земле).
                const down=tmp2.set(0,-1,0).addScaledVector(dir,dir.y).normalize();
                const zA=down.clone().negate(),xA=new THREE.Vector3().crossVectors(dir,zA).normalize();zA.crossVectors(xA,dir);
                rodHolder.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xA,dir,zA));
                const want=(fighting||G.state==='retrieve'||G.state==='waiting'||G.state==='bite')?1:0;
                armBlend+=(want-armBlend)*(1-Math.exp(-dt*10));
                poseFishingGrip(actor,rodHolder,reelApi?.knob,armBlend);
            }else{
                rodHolder.position.set(stand.x+.25,stand.y+1.1,stand.z-.3);
                rodHolder.quaternion.setFromUnitVectors(up,tmp.copy(aim).multiplyScalar(.6).add(tmp2.set(0,.8,0)).normalize());
            }
            // Изгиб удилища от натяжения.
            const bendAmt=fighting?Math.min(1.1,G.tension/gear.rod.power*1.3):G.state==='bite'&&G.bite?.ready?.08:.02+(G.state==='casting'&&G.t<.5?.25:0);
            rodHolder.updateMatrixWorld(true);
            if(!rod)return;const toLine=tmp.copy(G.state==='fight'?G.fish.pos:G.floatPos);
            rod.worldToLocal(toLine);toLine.y=0;
            rod.userData.bend(bendAmt,toLine.lengthSq()>0?toLine:new THREE.Vector3(0,0,1));
            rod.updateMatrixWorld(true);
            rod.userData.tipWorld(tipW);
            gripW.set(0,0,0);rodHolder.localToWorld(gripW);
        }

        // ---------- леска ----------
        function placeLine(){
            const pts=lineGeo.attributes.position;const n=pts.count;
            let end=null,sag=0;
            if(G.state==='casting'){
                const k=Math.min(1,Math.max(0,(G.t-.38)/.47));
                const c=G.cast.target;
                end=tmp.copy(tipW).lerp(c,k);end.y+=Math.sin(k*Math.PI)*(2+G.cast.dist*.12);if(k>=1)end.y=c.y;
                float.visible=!G.cast.lure&&k>0;float.position.copy(end);float.rotation.set(1.3,0,0);
                lure.visible=G.cast.lure&&k>0;lure.position.copy(end);
                sag=.2;
            }else if(G.state==='waiting'||G.state==='bite'){end=tmp.copy(float.position).add(tmp2.set(0,(float.userData.top?float.userData.top.y:.11)*.95,0));sag=.25+W.wind*.2;}
            else if(G.state==='retrieve'){end=tmp.copy(G.hook);end.y=0;sag=pressing?.05:.25;}
            else if(G.state==='fight'){end=tmp.copy(G.cast.lure?G.fish.pos:float.position);if(G.cast.lure)end.y=Math.max(end.y,0);sag=Math.max(0,.4-G.tension*.15);}
            else {end=tmp.copy(tipW).add(tmp2.set(0,-.35,0));sag=0;}
            for(let i=0;i<n;i++){
                const t=i/(n-1);
                const x=tipW.x+(end.x-tipW.x)*t,z=tipW.z+(end.z-tipW.z)*t;
                let y=tipW.y+(end.y-tipW.y)*t-sag*4*t*(1-t)*Math.min(1,tipW.distanceTo(end)*.15);
                // Леска лежит на воде, а не уходит под неё.
                if(G.state!=='casting'&&G.state!=='ready'&&y<.01)y=.01;
                if(G.state==='fight'&&G.shake>0)y+=Math.sin(time*80+t*12)*.01*G.shake*t;
                pts.setXYZ(i,x,y,z);
            }
            pts.needsUpdate=true;
            line.visible=true;
            // Под водой: от поплавка до крючка с наживкой.
            const showUnder=G.state==='waiting'||G.state==='bite';
            underLine.visible=baitBall.visible=showUnder;
            if(showUnder){
                const u=underGeo.attributes.position;u.setXYZ(0,float.position.x,float.position.y-.06,float.position.z);u.setXYZ(1,G.hook.x,G.hook.y,G.hook.z);u.needsUpdate=true;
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
            const k=Math.min(1,dt*3);
            camPos.lerp(want,k);camLook.lerp(look,Math.min(1,dt*(fight?3:2)));
            camera.position.copy(camPos);
            if(G.shake>0)camera.position.add(new THREE.Vector3(Math.sin(time*50),Math.sin(time*43),0).multiplyScalar(.008*G.shake));
            camera.lookAt(camLook);
        }

        function close(){
            if(session!==current)return;
            recordEntry(true);
            cancelAnimationFrame(raf);clearTimeout(zoomTimer);
            for(const name of releaseEvents)removeEventListener(name,release,true);
            document.removeEventListener('visibilitychange',release);
            canvas.removeEventListener('webglcontextlost',close);
            sizeWatch?.disconnect();removeEventListener('resize',resize);removeEventListener('keydown',keys,true);removeEventListener('keyup',keys,true);
            clearTimeout(flash.t);
            root.remove();session=null;globalThis.FishingGame.active=false;unzoom();
            if(opts.debug&&globalThis.__fg?.scene===scene)delete globalThis.__fg;
            try{S.dispose();}catch{}
            try{releasePier?.();}catch{}
            try{world.dispose();}catch{}
            releaseRenderer();
            if(actor&&actorKey&&root.classList.contains('fg-in')){
                actor.body.removeFromParent();
                anglers.put(actorKey,actor);
            }
            opts.onClose?.();
        }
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
    function preload(pier=false){
        if(useEconomy())return Promise.resolve();
        if(pier)pierBuffer();
        if(preloaded)return preloaded;
        const W=FishingWeather[FishingWeather.pick()];
        const img=u=>new Promise(r=>{const i=new Image();i.onload=i.onerror=()=>r(i);i.src=u;keep.push(i);});
        const keep=[];
        preloaded=Promise.all([
            img('fishing/sky-'+W.sky+'.jpg'),img('fishing/bed-diff.jpg'),img('fishing/bed-nor.jpg'),img('models/water-normals.jpg'),
            FishingTackle.prefetch()
        ]).catch(()=>null);
        preloaded.keep=keep;
        return preloaded;
    }
    // Тихо скачать файлы рыбалки в кеш браузера, ничего не разбирая (без рывков в игре).
    let warmed=false;
    function warm(){
        if(warmed||preloaded||useEconomy())return;warmed=true;
        // Prioritise the three shared tackle files. Do not parse every fish
        // species and a 2.7 MB pier on a tap near the bank.
        if(!navigator.connection?.saveData)FishingTackle.prefetch().catch(()=>{});
    }
    let pierBuf=null;
    function pierBuffer(){return pierBuf??=fetch('fishing/pier.glb').then(r=>r.ok?r.arrayBuffer():null).catch(()=>null);}
    return {open,offer,approachActor,hideOffer,preload,warm,active:false,get offering(){return !!offerEl;},get open_(){return !!session;}};
})();
globalThis.FishingGame=FishingGame;
