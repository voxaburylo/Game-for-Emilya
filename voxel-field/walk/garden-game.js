'use strict';
// Мини-игра «Сад»: свой сад на весь экран, как рыбалка (fishing-game.js).
// Правила и время — garden-sim.js. Здесь только картинка и касания.
// Шесть грядок и три места под плодовые деревья. Над грядкой всплывает значок того,
// что ей сейчас нужно: лопата, семена, лейка, сорняк, жук, компост, корзина.
// Нажал значок — инструмент сам делает дело. Читать ничего не нужно.
// Овощи рисует тот же код, что и огород у дома (garden-plants.js), деревья растут
// по-настоящему — ez-tree (MIT, vendor/ez-tree.min.js), листья и кора — фото.
// Модели инструментов — Poly Haven (CC0), garden/.
const GardenGame=(()=>{
    const STORE='riverside.walk.garden.v1';
    let session=null;
    const svg=(body)=>`<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
    // Картинки значков: крупно, цветно, без слов.
    const icons={
        close:svg('<path d="M14 14l20 20M34 14L14 34" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/>'),
        coin:svg('<circle cx="24" cy="24" r="17" fill="#e8a92e"/><circle cx="24" cy="24" r="12.5" fill="none" stroke="#b97c12" stroke-width="2.5"/><path d="M27 17a7 7 0 100 14" fill="none" stroke="#8a5a08" stroke-width="3.2" stroke-linecap="round"/>'),
        dig:svg('<path d="M30 6l-9 22" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/><path d="M26 4h9" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/><path d="M16 26l10 4-4 12c-1 3-6 3-8 1l-3-3c-2-2-1-5 1-7z" fill="#9aa6ad" stroke="#5c676d" stroke-width="2"/><path d="M6 44c6-4 14-4 20 0" stroke="#6b4a2b" stroke-width="3" fill="none" stroke-linecap="round"/>'),
        seed:svg('<path d="M12 8h24l-2 34H14z" fill="#e9d6a3" stroke="#a07c3c" stroke-width="2"/><path d="M12 8l12 6 12-6" fill="#d6bd7c" stroke="#a07c3c" stroke-width="2" stroke-linejoin="round"/><circle cx="24" cy="27" r="7" fill="#6fae3f"/><path d="M24 34v-9m0 0c-3-4-7-4-8-2m8 2c3-4 7-4 8-2" stroke="#2f6b1e" stroke-width="2.2" fill="none" stroke-linecap="round"/>'),
        water:svg('<path d="M8 22h22v16a3 3 0 01-3 3H11a3 3 0 01-3-3z" fill="#6f8f9c" stroke="#3f5963" stroke-width="2"/><path d="M30 26l10-8" stroke="#3f5963" stroke-width="4" stroke-linecap="round"/><path d="M12 22c0-7 14-7 14 0" fill="none" stroke="#3f5963" stroke-width="3"/><path d="M41 24l-2 5M44 28l-2 5M38 30l-2 5" stroke="#3aa3e8" stroke-width="2.6" stroke-linecap="round"/>'),
        weed:svg('<path d="M24 44V24" stroke="#7a4b2a" stroke-width="2.5"/><path d="M24 30c-8-1-12-7-12-13 7 0 12 5 12 13zM24 26c6-2 10-8 9-14-6 1-10 6-9 14z" fill="#5d9a34" stroke="#2f5d1a" stroke-width="1.6"/><path d="M14 44c4-3 16-3 20 0" stroke="#6b4a2b" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M36 30l6-6M38 22l4 0M40 34l4 1" stroke="#e5484d" stroke-width="3" stroke-linecap="round"/>'),
        bugs:svg('<ellipse cx="24" cy="27" rx="11" ry="14" fill="#e9b43a" stroke="#4a3206" stroke-width="2"/><path d="M24 13v28M18 18v20M30 18v20" stroke="#2b2008" stroke-width="2.6"/><circle cx="24" cy="12" r="5" fill="#c46a2a" stroke="#4a3206" stroke-width="2"/><path d="M13 22l-6-3M13 30H6M14 37l-6 3M35 22l6-3M35 30h7M34 37l6 3" stroke="#2b2008" stroke-width="2.2" stroke-linecap="round"/>'),
        feed:svg('<path d="M12 12h24l3 30H9z" fill="#3f7d3a" stroke="#244a21" stroke-width="2"/><path d="M12 12c4-4 20-4 24 0" fill="#2f6330" stroke="#244a21" stroke-width="2"/><path d="M24 22c-5 0-8 4-8 9 5 0 8-4 8-9zm0 0c5 0 8 4 8 9-5 0-8-4-8-9z" fill="#a6d26a"/><path d="M24 22v14" stroke="#e7f5cf" stroke-width="2"/>'),
        harvest:svg('<path d="M7 22h34l-4 19a3 3 0 01-3 2H14a3 3 0 01-3-2z" fill="#b5803f" stroke="#6b4a1f" stroke-width="2"/><path d="M11 30h26M12 36h24" stroke="#6b4a1f" stroke-width="1.6"/><path d="M14 22c0-10 20-10 20 0" fill="none" stroke="#6b4a1f" stroke-width="3"/><circle cx="18" cy="20" r="5" fill="#e0412f"/><circle cx="28" cy="19" r="5" fill="#f08a24"/><path d="M23 18l3-6" stroke="#3c8a2a" stroke-width="2.6" stroke-linecap="round"/>'),
        sapling:svg('<path d="M24 42V22" stroke="#7a4b2a" stroke-width="3.5"/><circle cx="24" cy="17" r="11" fill="#5d9a34" stroke="#2f5d1a" stroke-width="2"/><circle cx="19" cy="16" r="2.6" fill="#e0412f"/><circle cx="29" cy="20" r="2.6" fill="#e0412f"/><path d="M12 44c4-3 20-3 24 0" stroke="#6b4a2b" stroke-width="3" fill="none" stroke-linecap="round"/>'),
        pick:svg('<path d="M24 8c-2-3-5-4-7-3" stroke="#3c8a2a" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M24 11c-7-5-17 0-15 11 2 10 9 16 15 12 6 4 13-2 15-12 2-11-8-16-15-11z" fill="#d7372a" stroke="#7a1b12" stroke-width="2"/><path d="M15 18c1-2 3-3 5-3" stroke="#fff8" stroke-width="2.4" stroke-linecap="round"/>'),
        prune:svg('<path d="M10 38l14-14M24 24l14-14" stroke="#5c676d" stroke-width="0"/><path d="M8 40c-3-3-1-8 3-8s5 4 3 7l-6 1z" fill="#e5484d" stroke="#8a1f22" stroke-width="2"/><path d="M40 40c3-3 1-8-3-8s-5 4-3 7l6 1z" fill="#e5484d" stroke="#8a1f22" stroke-width="2"/><path d="M13 33L30 8M35 33L18 8" stroke="#9aa6ad" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="21" r="2.6" fill="#5c676d"/>'),
        basket:svg('<path d="M7 20h34l-4 20a3 3 0 01-3 2H14a3 3 0 01-3-2z" fill="#b5803f" stroke="#6b4a1f" stroke-width="2"/><path d="M11 28h26M12 34h24" stroke="#6b4a1f" stroke-width="1.6"/><path d="M14 20c0-10 20-10 20 0" fill="none" stroke="#6b4a1f" stroke-width="3"/>'),
        hand:svg('<path d="M20 44c-4-3-9-9-11-13-1-3 2-5 4-3l4 4V10a3 3 0 016 0v12-3a3 3 0 016 0v3-1a3 3 0 016 0v2a3 3 0 016 0v9c0 6-3 10-6 12z" fill="#fde3c8" stroke="#7a4b2a" stroke-width="2.2" stroke-linejoin="round"/>'),
    };
    // Значок действия → картинка (у грядки и у дерева одни и те же).
    const needArt={dig:'dig',seed:'seed',water:'water',weed:'weed',bugs:'bugs',feed:'feed',harvest:'harvest',sapling:'sapling',pick:'pick',prune:'prune'};
    const COMPOST=3;

    // ---------- звуки: синтез и файлы игры ----------
    function sounds(){
        let ctx=null;
        const ac=()=>{if(!ctx){try{ctx=new (window.AudioContext||window.webkitAudioContext)();}catch{}}if(ctx?.state==='suspended')ctx.resume();return ctx;};
        function noise(dur,f0,f1,vol,q=1){
            const c=ac();if(!c)return;
            const len=Math.max(1,dur*c.sampleRate|0),buf=c.createBuffer(1,len,c.sampleRate),d=buf.getChannelData(0);
            for(let i=0;i<len;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/len,1.2);
            const src=c.createBufferSource();src.buffer=buf;
            const f=c.createBiquadFilter();f.type='bandpass';f.Q.value=q;f.frequency.setValueAtTime(f0,c.currentTime);f.frequency.exponentialRampToValueAtTime(Math.max(40,f1),c.currentTime+dur);
            const g=c.createGain();g.gain.value=vol;src.connect(f).connect(g).connect(c.destination);src.start();
        }
        function tone(freq,dur=.12,vol=.06,type='sine'){
            const c=ac();if(!c)return;const o=c.createOscillator(),g=c.createGain();
            o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(vol,c.currentTime);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+dur);
            o.connect(g).connect(c.destination);o.start();o.stop(c.currentTime+dur+.02);
        }
        const files={};
        function play(name,vol=.5){
            try{const a=files[name]||(files[name]=new Audio('sounds/'+name+'.mp3'));a.volume=vol;a.currentTime=0;a.play().catch(()=>{});}catch{}
        }
        let wind=null,birdTimer=0;
        return {
            wake:ac,
            water:()=>noise(1.3,2600,1400,.16,.6),
            dig:()=>{play('steps-dirt',.7);setTimeout(()=>noise(.25,500,180,.25,1.4),260);},
            pop:()=>{tone(520,.08,.07,'triangle');setTimeout(()=>tone(780,.1,.06,'triangle'),70);},
            seed:()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1800+Math.random()*900,.03,.025,'square'),i*90);},
            coin:()=>{tone(988,.09,.06);setTimeout(()=>tone(1319,.18,.06),90);},
            no:()=>{tone(220,.16,.06,'triangle');setTimeout(()=>tone(180,.2,.06,'triangle'),130);},
            rustle:()=>noise(.45,3800,1600,.12,.8),
            ambient(on){
                if(!on){wind?.pause();wind=null;clearTimeout(birdTimer);return;}
                if(wind)return;
                try{wind=new Audio('sounds/wind-loop.mp3');wind.loop=true;wind.volume=.12;wind.play().catch(()=>{});}catch{}
                const bird=()=>{play('bird',.35);birdTimer=setTimeout(bird,9000+Math.random()*14000);};
                birdTimer=setTimeout(bird,2500);
            }
        };
    }

    const crops=()=>typeof gardenCrops==='object'?gardenCrops:{};
    const owner=()=>typeof ResidentChoice==='object'&&ResidentChoice?.selected?':'+ResidentChoice.selected:'';
    function loadState(){
        let raw=null;try{raw=JSON.parse(localStorage.getItem(STORE+owner())||'null');}catch{}
        const s=GardenSim.restore(raw,crops());
        if(raw&&Number.isFinite(raw.time))s.time=raw.time;
        s.coach=Number.isFinite(raw?.coach)?raw.coach:0;
        return s;
    }
    function saveState(s){try{localStorage.setItem(STORE+owner(),JSON.stringify(s));}catch{}}

    // Модели Poly Haven: разобрать один раз за игру, потом брать копии.
    const modelCache={};
    function model(name,base='garden/'){
        return modelCache[base+name]??=new Promise(ok=>{
            try{new THREE.GLTFLoader().load(base+name+'.glb',g=>ok(g.scene),undefined,()=>ok(null));}catch{ok(null);}
        });
    }

    async function open(opts={}){
        if(session)return;
        if(typeof GardenSim!=='object'||typeof THREE!=='object')return;
        const earth=opts.earth||globalThis.walkEarth||null;
        const S=sounds();S.wake();
        const state=loadState();
        const bonus=()=>globalThis.Skills?.bonus?.('garden')??1;
        GardenSim.tick(state,Date.now(),crops(),Math.random,bonus());

        const root=document.createElement('div');root.id='garden-game';
        root.innerHTML=`<canvas></canvas>
            <div class="gg-wait"></div>
            <button class="gg-btn gg-close" aria-label="Выйти">${icons.close}</button>
            <div class="gg-top"><span class="gg-coins">${icons.coin}<b></b></span><span class="gg-basket">${icons.basket}<b>0</b></span></div>
            <div class="gg-bubbles"></div>
            <div class="gg-coach" hidden>${icons.hand}</div>
            <section class="gg-sheet" hidden><div class="gg-grid"></div></section>`;
        document.body.appendChild(root);
        const $=s=>root.querySelector(s);
        const canvas=$('canvas');
        const scene=new THREE.Scene();
        const camera=new THREE.PerspectiveCamera(48,1,.05,600);
        const mobile=typeof mobileGraphics==='function'?mobileGraphics():false;
        let renderer,resolution;
        try{
            renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
            resolution=typeof sceneResolution==='function'?sceneResolution(renderer,root,mobile,savedGraphicsMode()):
                {resize(){renderer.setPixelRatio(Math.min(2,devicePixelRatio));renderer.setSize(root.clientWidth,root.clientHeight,false);},reset(){},pace(){return false;}};
            renderer.outputColorSpace=THREE.SRGBColorSpace;
            renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
            renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
        }catch(error){
            root.remove();renderer?.dispose();renderer?.forceContextLoss?.();
            throw error;
        }
        const current={close};session=current;
        let raf=0,time=0,last=0;

        // ---------- небо, свет, газон ----------
        const skyDir='sky/'+(mobile?'512':'1024')+'/';
        const sky=new THREE.CubeTextureLoader().setPath(skyDir).load(['px.jpg','nx.jpg','py.jpg','ny.jpg','pz.jpg','nz.jpg']);
        sky.colorSpace=THREE.SRGBColorSpace;
        scene.background=sky;scene.environment=sky;
        scene.fog=new THREE.Fog(0xc4ccd6,30,110);
        const hemi=new THREE.HemisphereLight(0xcfe3ff,0x5a4a32,1.15);scene.add(hemi);
        const sun=new THREE.DirectionalLight(0xfff1dc,2.6);
        sun.position.set(-6,11,5);sun.castShadow=true;
        sun.shadow.mapSize.set(mobile?1024:2048,mobile?1024:2048);
        Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:1,far:30});sun.shadow.bias=-.0004;sun.shadow.normalBias=.02;
        scene.add(sun,sun.target);
        const tex=(url,rep=1,srgb=true)=>{const t=new THREE.TextureLoader().load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(rep,rep);if(srgb)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;};
        const lawnMap=tex('models/ground-grass.webp',22);
        const lawn=new THREE.Mesh(new THREE.PlaneGeometry(80,80),new THREE.MeshStandardMaterial({map:lawnMap,roughness:1,envMapIntensity:.4,color:0xb8cc92}));
        lawn.rotation.x=-Math.PI/2;lawn.receiveShadow=true;scene.add(lawn);
        // Дорожка между рядами грядок.
        const pathMat=new THREE.MeshStandardMaterial({map:tex('models/ground-dirt.webp',1),roughness:1});
        pathMat.map.repeat.set(6,1);
        const path=new THREE.Mesh(new THREE.PlaneGeometry(9,.7),pathMat);path.rotation.x=-Math.PI/2;path.position.set(0,.004,.4);path.receiveShadow=true;scene.add(path);

        // ---------- раскладка сада ----------
        const BED=1.2,BED_Y=.12;
        const bedPos=[[-1.7,1.25],[0,1.25],[1.7,1.25],[-1.7,-.45],[0,-.45],[1.7,-.45]];
        const treePos=[[-2.7,-2.9],[0,-3.1],[2.7,-2.9]];
        const inBed=(x,z)=>bedPos.findIndex(([bx,bz])=>Math.abs(x-bx)<=BED/2&&Math.abs(z-bz)<=BED/2);
        const ground=(x,z)=>inBed(x,z)>=0?BED_Y:0;

        // Грядка: рамка из досок и земля сверху. Цвет земли — от влажности.
        const soilMap=tex('models/ground-soil.webp',1.2),grassMap=tex('models/ground-grass.webp',1.2),plankMap=tex('models/path-planks.webp',1);
        const plankMat=new THREE.MeshStandardMaterial({map:plankMap,roughness:.95,color:0xb9a58c});
        const beds=bedPos.map(([x,z],i)=>{
            const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
            const top=new THREE.Mesh(new THREE.PlaneGeometry(BED-.06,BED-.06,8,8),new THREE.MeshStandardMaterial({map:soilMap,roughness:1}));
            top.rotation.x=-Math.PI/2;top.position.y=BED_Y-.01;top.receiveShadow=true;top.userData.bed=i;g.add(top);
            // Лёгкие бугорки, чтобы вскопанная земля не была плоской.
            const p=top.geometry.attributes.position;
            for(let k=0;k<p.count;k++){const u=p.getX(k),v=p.getY(k),edge=Math.min(BED/2-Math.abs(u),BED/2-Math.abs(v));p.setZ(k,edge<.08?0:.012*Math.sin(u*31+i)*Math.cos(v*27-i));}
            top.geometry.computeVertexNormals();
            for(const [w,d,px,pz] of [[BED,.05,0,BED/2-.025],[BED,.05,0,-BED/2+.025],[.05,BED-.1,BED/2-.025,0],[.05,BED-.1,-BED/2+.025,0]]){
                const b=new THREE.Mesh(new THREE.BoxGeometry(w,BED_Y+.04,d),plankMat);b.position.set(px,(BED_Y+.04)/2-.02,pz);b.castShadow=b.receiveShadow=true;g.add(b);
            }
            const hit=new THREE.Mesh(new THREE.BoxGeometry(BED,.9,BED),new THREE.MeshBasicMaterial({visible:false}));hit.position.y=.45;hit.userData.bed=i;g.add(hit);
            return {group:g,top,hit,weeds:[],bugs:[],x,z};
        });
        // Настоящая трава травинками — та же, что на лугах в игре (grass-blades.js).
        const bare=(x,z)=>Math.abs(z-.4)<.4&&Math.abs(x)<4.6||bedPos.some(([bx,bz])=>Math.abs(x-bx)<BED/2+.06&&Math.abs(z-bz)<BED/2+.06)||
            treePos.some(([tx,tz])=>Math.hypot(x-tx,z-tz)<.68);
        let grass=null;
        try{if(typeof createGrassBlades==='function')grass=createGrassBlades(THREE,{scene,mobile,ground:()=>0,walker:{value:{x:0,y:-99,z:0}},budgetMs:mobile?3:5,
            allow:()=>1,pressed:bare,
            // В саду газон пониже и пореже (скошен), за забором — луг.
            rootCover:(x,z)=>Math.abs(x)<5&&z>-5.2&&z<3.4?.5:1});}catch(e){console.warn('garden grass',e);}
        // Места под деревья: круг вскопанной земли.
        const holeMat=new THREE.MeshStandardMaterial({map:tex('models/ground-soil.webp',.8),roughness:1,color:0x8a7a68});
        const trees=treePos.map(([x,z],i)=>{
            const hole=new THREE.Mesh(new THREE.CircleGeometry(.6,24),holeMat);hole.rotation.x=-Math.PI/2;hole.position.set(x,.006,z);hole.receiveShadow=true;scene.add(hole);
            const hit=new THREE.Mesh(new THREE.CylinderGeometry(1.2,1.2,4,10),new THREE.MeshBasicMaterial({visible:false}));hit.position.set(x,2,z);hit.userData.tree=i;scene.add(hit);
            return {x,z,hole,hit,obj:null,key:'',fruitSpots:[],top:1};
        });

        // Забор вокруг сада — тот же жердевой забор, что строят у дома (farm.js, fence-rustic.js).
        if(typeof fenceStyles==='object'&&fenceStyles.rustic){
            try{
                const {geometry,material}=fenceStyles.rustic.build({tex:u=>{const t=new THREE.TextureLoader().load(u);t.colorSpace=THREE.SRGBColorSpace;return t;}});
                const spots=[];
                // Ближней к камере стороны нет: забор не загораживает грядки.
                for(let x=-5;x<5;x++)spots.push([x+.5,-5.2,0]);
                for(let z=-5.2;z<2.8;z++){spots.push([-5,z+.5,Math.PI/2]);spots.push([5,z+.5,Math.PI/2]);}
                const fence=new THREE.InstancedMesh(geometry,material,spots.length),o=new THREE.Object3D();
                spots.forEach(([x,z,r],k)=>{o.position.set(x*1,0,z);o.rotation.set(0,r,0);o.updateMatrix();fence.setMatrixAt(k,o.matrix);});
                fence.castShadow=true;fence.receiveShadow=true;scene.add(fence);
            }catch{}
        }

        // ---------- овощи: тот же код, что на огороде у дома ----------
        const plantBeds=new Map();
        const plantEarth={beds:plantBeds,revision:0,imprintRevision:0,growth:b=>b.g,bedAt:()=>null,landscapeAt:()=>null,offset:()=>0,gradeOffset:()=>0};
        let plants=null;
        try{plants=createGardenPlants(THREE,scene,{x:-40,z:-40,width:80,depth:80,turf:null},ground,plantEarth,true,null);}catch(e){console.warn('garden plants',e);}
        const spotsOf=n=>n===2?[[-.28,0],[.28,0]]:[[-.28,-.28],[.28,-.28],[-.28,.28],[.28,.28]];
        function syncPlants(){
            plantBeds.clear();
            state.beds.forEach((b,i)=>{
                if(!b.crop)return;
                const [bx,bz]=bedPos[i];
                spotsOf(GardenSim.plantsIn(b.crop)).forEach(([dx,dz],k)=>{
                    plantBeds.set(i+':'+k,{x:bx+dx,z:bz+dz,crop:b.crop,covered:b.sown||1,planted:b.sown||1,g:b.growth});
                });
            });
            plantEarth.revision++;
        }

        // ---------- сорняки и жуки ----------
        let weedParts=[];
        model('weed').then(m=>{
            if(!m||session!==current)return;
            m.updateMatrixWorld(true);
            m.traverse(o=>{
                if(!o.isMesh)return;
                const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);g.computeBoundingBox();
                const b=g.boundingBox;g.translate(-(b.min.x+b.max.x)/2,-b.min.y,-(b.min.z+b.max.z)/2);
                weedParts.push({geometry:g,material:o.material});
            });
            refresh();
        });
        const bugTex=(()=>{const c=document.createElement('canvas');c.width=64;c.height=64;const g=c.getContext('2d');
            g.fillStyle='#e8b43a';g.fillRect(0,0,64,64);g.fillStyle='#231a08';for(const x of [10,22,32,42,54])g.fillRect(x-2,0,4,64);
            const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
        const bugGeo=new THREE.SphereGeometry(1,12,8,0,Math.PI*2,0,Math.PI/2);
        const bugMat=new THREE.MeshStandardMaterial({map:bugTex,roughness:.35});
        const headGeo=new THREE.SphereGeometry(.45,8,6),headMat=new THREE.MeshStandardMaterial({color:0xb5622a,roughness:.5});
        function makeBug(){
            const g=new THREE.Group(),body=new THREE.Mesh(bugGeo,bugMat),head=new THREE.Mesh(headGeo,headMat);
            body.scale.set(.016,.014,.021);head.scale.setScalar(.016);head.position.set(0,.004,.021);
            g.add(body,head);g.traverse(o=>{if(o.isMesh)o.castShadow=true;});return g;
        }

        // ---------- деревья: ez-tree растёт вместе с садом ----------
        globalThis.EzTreeBase='garden/';
        const treeLook={
            apple:{leaf:0xffffff,bark:0x9a8b7c},
            pear:{leaf:0xf2ffe0,bark:0xa89888},
        };
        function treeStage(t){
            if(!t.kind)return '';
            if(t.age<1)return t.kind+':'+Math.min(9,Math.floor(t.age*10));
            return t.kind+':adult';
        }
        function buildTree(i,t){
            const slot=trees[i];
            if(slot.obj){scene.remove(slot.obj);slot.obj.traverse(o=>{o.geometry?.dispose?.();});slot.obj=null;}
            slot.fruitSpots=[];
            if(!t.kind||typeof EzTree!=='object')return;
            const a=t.age>=1?1:Math.floor(t.age*10)/10;
            const tree=new EzTree.Tree();
            tree.options.copy(JSON.parse(JSON.stringify(EzTree.TreePreset['Oak Small'])));
            const o=tree.options,f=.25+.75*a,look=treeLook[t.kind];
            o.seed=1000+i*77+(t.kind==='pear'?13:0);
            o.leaves.type='aspen';o.leaves.tint=look.leaf;o.bark.tint=look.bark;o.bark.type='oak';
            o.leaves.size=2.6+.6*a;o.leaves.count=a<.2?5:a<.6?9:14;o.leaves.alphaTest=.45;
            o.branch.levels=a<.3?1:a<.7?2:3;
            for(const k of [0,1,2,3]){o.branch.length[k]*=f*(k===0?.75:1);o.branch.radius[k]*=f;}
            o.branch.start[1]=.42;
            if(t.kind==='pear'){o.branch.angle[1]=40;o.branch.length[0]*=1.12;}
            else{o.branch.angle[1]=62;o.branch.children[0]=5;}
            tree.generate();
            const s=.09;tree.scale.setScalar(s);tree.position.set(slot.x,0,slot.z);
            tree.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
            scene.add(tree);slot.obj=tree;
            // Где висят плоды: середины листьев в нижней и средней части кроны.
            const p=tree.leavesMesh.geometry?.attributes?.position;
            tree.updateMatrixWorld(true);
            if(p){
                const v=new THREE.Vector3(),pts=[];let topY=0;
                for(let k=0;k<p.count;k+=4){v.set(0,0,0);for(let q=0;q<4;q++)v.x+=p.getX(k+q)/4,v.y+=p.getY(k+q)/4,v.z+=p.getZ(k+q)/4;tree.localToWorld(v);pts.push(v.clone());topY=Math.max(topY,v.y);}
                slot.top=topY;
                // Снаружи кроны, чтобы плоды было видно, а не в гуще листьев.
                const out=q=>Math.hypot(q.x-slot.x,q.z-slot.z);
                // Больше всего — на стороне, которая смотрит на игрока (к камере, +z).
                const face=q=>out(q)+.8*(q.z-slot.z);
                const want=pts.filter(q=>q.y>topY*.3&&q.y<topY*.85).sort((a,b)=>face(b)-face(a)).slice(0,Math.max(24,pts.length*.3|0))
                    .sort((a,b)=>a.x-b.x);
                const step=Math.max(1,Math.floor(want.length/24));
                for(let k=0;k<want.length&&slot.fruitSpots.length<24;k+=step){
                    // Чуть наружу от ствола: плод висит на краю кроны, а не прячется в листьях.
                    const q=want[k],dx=q.x-slot.x,dz=q.z-slot.z,l=Math.hypot(dx,dz)||1;
                    slot.fruitSpots.push(q.clone().add(new THREE.Vector3(dx/l*.2,-.1,dz/l*.2+.12)));
                }
            }else slot.top=2.5;
        }
        // Лес за садом: несколько деревьев ez-tree, повторённых по кругу (одна геометрия на вид).
        function backdrop(){
            if(typeof EzTree!=='object')return;
            const make=(name,seed,tint)=>{
                const t=new EzTree.Tree();t.options.copy(JSON.parse(JSON.stringify(EzTree.TreePreset[name])));
                t.options.seed=seed;t.options.leaves.type='aspen';t.options.bark.type='oak';if(tint)t.options.leaves.tint=tint;
                t.generate();return t;
            };
            const put=(src,x,z,s,r)=>{
                const g=new THREE.Group();
                for(const m of [src.branchesMesh,src.leavesMesh])g.add(new THREE.Mesh(m.geometry,m.material));
                g.scale.setScalar(s);g.position.set(x,0,z);g.rotation.y=r;scene.add(g);
            };
            // Живая изгородь из кустов позади сада и высокие деревья ещё дальше.
            const bushes=['Bush 1','Bush 2','Bush 3'].map((n,k)=>make(n,700+k*13,[0xffffff,0xe6f2d0,0xd8ecc0][k]));
            const tall=[make('Oak Medium',811),make('Aspen Medium',822)];
            const nb=mobile?18:30;
            for(let k=0;k<nb;k++){
                const a=Math.PI*(1.0+k/(nb-1)),r=11.5+((k*5)%3)*.9;
                put(bushes[k%3],Math.cos(a)*r*1.25,Math.sin(a)*r*.85-1.5,.1+((k*7)%4)*.02,k*1.7);
            }
            const nt=mobile?8:14;
            for(let k=0;k<nt;k++){
                const a=Math.PI*(1.05+.9*k/(nt-1)),r=19+((k*3)%4)*2;
                put(tall[k%2],Math.cos(a)*r*1.3,Math.sin(a)*r*.9-2,.09+((k*5)%3)*.02,k*2.3);
            }
        }
        try{backdrop();}catch(e){console.warn('garden backdrop',e);}
        // Плоды и цветы: по одной группе мешей на всё.
        const fruitMesh={};
        for(const kind of ['apple','pear']){
            model(kind,'market/').then(m=>{
                if(!m||session!==current)return;
                let src=null;m.traverse(o=>{if(o.isMesh&&!src)src=o;});if(!src)return;
                const geo=src.geometry.clone();geo.computeBoundingBox();const b=geo.boundingBox,s=.13/Math.max(b.max.y-b.min.y,1e-4);
                geo.translate(-(b.min.x+b.max.x)/2,-(b.min.y+b.max.y)/2,-(b.min.z+b.max.z)/2);geo.scale(s,s,s);
                const im=new THREE.InstancedMesh(geo,src.material,72);im.count=0;im.castShadow=true;im.frustumCulled=false;
                im.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(72*3),3);
                scene.add(im);fruitMesh[kind]=im;refresh();
            });
        }
        const blossomTex=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
            for(let k=0;k<5;k++){const a=k/5*Math.PI*2;g.fillStyle='#fff6f8';g.beginPath();g.ellipse(32+Math.cos(a)*13,32+Math.sin(a)*13,11,8,a,0,Math.PI*2);g.fill();}
            g.fillStyle='#f2b5c4';g.beginPath();g.arc(32,32,6,0,Math.PI*2);g.fill();g.fillStyle='#e8c040';g.beginPath();g.arc(32,32,3,0,Math.PI*2);g.fill();
            const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
        const blossoms=new THREE.InstancedMesh(new THREE.PlaneGeometry(.07,.07),new THREE.MeshStandardMaterial({map:blossomTex,alphaTest:.4,side:THREE.DoubleSide,roughness:.8}),120);
        blossoms.count=0;blossoms.frustumCulled=false;scene.add(blossoms);
        const tmpO=new THREE.Object3D(),tmpC=new THREE.Color();
        function syncFruit(){
            for(const m of Object.values(fruitMesh))m.count=0;
            blossoms.count=0;
            state.trees.forEach((t,i)=>{
                const slot=trees[i];
                if(!t.kind||t.age<1)return;
                if(t.phase==='bloom'){
                    for(const [k,p] of slot.fruitSpots.entries()){
                        for(const d of [0,1]){
                            if(blossoms.count>=120)break;
                            tmpO.position.copy(p).add(new THREE.Vector3((d-.5)*.1,.06+d*.03,((k*7)%3-1)*.05));
                            tmpO.rotation.set(k,k*2.3+d,0);tmpO.scale.setScalar(1);tmpO.updateMatrix();blossoms.setMatrixAt(blossoms.count++,tmpO.matrix);
                        }
                    }
                }
                const m=fruitMesh[GardenSim.fruitTrees[t.kind].fruit];
                if(!m||(t.phase!=='fruit'&&t.phase!=='ripe'))return;
                const n=Math.min(slot.fruitSpots.length,GardenSim.fruitOf(t)+2);
                const grow=t.phase==='ripe'?1:.35+.55*Math.min(1,t.t/GardenSim.cycle.fruit);
                const ripeK=t.phase==='ripe'?1:Math.min(1,t.t/GardenSim.cycle.fruit)*.5;
                tmpC.setRGB(.55+.45*ripeK,.9+.1*ripeK,.35+.65*ripeK);
                for(let k=0;k<n;k++){
                    tmpO.position.copy(slot.fruitSpots[k]);tmpO.rotation.set(0,k*1.7,(k%3-1)*.3);tmpO.scale.setScalar(grow);tmpO.updateMatrix();
                    m.setMatrixAt(m.count,tmpO.matrix);m.setColorAt(m.count,tmpC);m.count++;
                }
            });
            for(const m of Object.values(fruitMesh)){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
            blossoms.instanceMatrix.needsUpdate=true;
        }

        // ---------- украшения: мешок компоста, корзина, лейка у забора ----------
        const decor={};
        const place=(name,x,z,ry=0,s=1)=>model(name).then(m=>{
            if(!m||session!==current)return null;
            const o=m.clone();o.position.set(x,0,z);o.rotation.y=ry;o.scale.setScalar(s);
            o.traverse(q=>{if(q.isMesh){q.castShadow=true;q.receiveShadow=true;}});scene.add(o);decor[name]=o;return o;
        });
        place('compost',-3.9,2.2,.5);place('basket',3.7,2.2,-.4);place('watering-can',3.1,2.5,.8);

        // ---------- инструменты: сам делает дело над грядкой ----------
        const toolOf={dig:'spade',seed:'trowel',water:'watering-can',weed:'gloves',bugs:'gloves',feed:'compost',harvest:'basket',sapling:'spade',pick:'basket',prune:'gloves'};
        const tools={};
        // Инструменты в настоящих размерах, длинная сторона вверх, низ на нуле.
        async function tool(name){
            if(tools[name])return tools[name];
            const m=await model(name);if(!m)return null;
            const o=m.clone();o.traverse(q=>{if(q.isMesh)q.castShadow=true;});
            const wrap=new THREE.Group(),inner=new THREE.Group();inner.add(o);wrap.add(inner);
            const box=new THREE.Box3().setFromObject(o),size=box.getSize(new THREE.Vector3());
            if(size.z>size.y*1.5)inner.rotation.x=-Math.PI/2;
            inner.updateMatrixWorld(true);
            const b2=new THREE.Box3().setFromObject(inner),c=b2.getCenter(new THREE.Vector3());
            inner.position.set(-c.x,-b2.min.y,-c.z);
            if(name==='compost')wrap.scale.setScalar(.6);
            wrap.visible=false;scene.add(wrap);
            return tools[name]=wrap;
        }
        const busy=new Set();
        const fx=[];      // частицы: вода, земля, семена
        const partGeo=new THREE.SphereGeometry(1,6,4);
        const partMat={water:new THREE.MeshStandardMaterial({color:0x9fd0ff,transparent:true,opacity:.75,roughness:.1}),
            soil:new THREE.MeshStandardMaterial({color:0x4a3524,roughness:1}),seed:new THREE.MeshStandardMaterial({color:0xe6cf8a,roughness:.7}),
            compost:new THREE.MeshStandardMaterial({color:0x2e2418,roughness:1})};
        function burst(kind,x,y,z,n,spread=.5){
            for(let k=0;k<n;k++){
                const m=new THREE.Mesh(partGeo,partMat[kind]);
                const r=kind==='water'?.008:kind==='seed'?.009:.018;m.scale.set(r,kind==='water'?r*2.2:r,r);
                m.position.set(x+(Math.random()-.5)*spread*.3,y,z+(Math.random()-.5)*spread*.3);scene.add(m);
                const up=kind==='soil'||kind==='compost'?1.2+Math.random():0;
                fx.push({m,v:new THREE.Vector3((Math.random()-.5)*spread,up,(Math.random()-.5)*spread),life:1.4,floor:BED_Y});
            }
        }
        // Движение инструмента: путь из ключевых точек за seconds секунд.
        const moves=[];
        function animate(obj,seconds,step,done){moves.push({obj,t:0,seconds,step,done});}
        async function perform(kind,i,action,arg){
            const key=kind+i;
            if(busy.has(key))return;
            const target=kind==='bed'?{x:bedPos[i][0],z:bedPos[i][1],y:BED_Y}:{x:treePos[i][0],z:treePos[i][1],y:0};
            // Сначала проверяем, можно ли (и хватает ли монет), потом показываем.
            const price=action==='seed'?(crops()[arg]?.price||0)*GardenSim.plantsIn(arg):action==='sapling'?GardenSim.fruitTrees[arg]?.price||0:action==='feed'?COMPOST:0;
            if(price&&earth&&(earth.family?.coins??0)<price){S.no();shake($('.gg-coins'));return;}
            busy.add(key);
            const t=await tool(toolOf[action]);
            const finish=()=>{
                busy.delete(key);
                if(price&&earth&&!earth.pay(price)){S.no();shake($('.gg-coins'));return;}
                const got=GardenSim.act(state,kind,i,action,arg);
                if(!got){if(price&&earth){earth.family.coins+=price;earth.touch?.();}return;}
                state.coach=(state.coach||0)+1;
                if(got&&got.n)collect(got.crop||got.fruit,got.n,target);
                if(action==='dig')globalThis.Skills?.addXp?.('garden',1);
                saveState(state);refresh();
            };
            if(!t){finish();return;}
            const ox=target.x+(kind==='bed'?.35:.55),oz=target.z+(kind==='bed'?.25:.5);
            t.visible=true;t.position.set(ox,target.y+.6,oz);t.rotation.set(0,0,0);t.scale.x=t.scale.y=t.scale.z=(toolOf[action]==='compost'?.6:1);
            const base=t.scale.x;
            if(action==='water'){
                S.water();
                animate(t,1.6,(u)=>{t.position.set(ox-.15,target.y+.45+.05*Math.sin(u*9),oz);t.rotation.set(0,Math.PI*.75,-Math.min(1,u*4)*.75*(1-Math.max(0,u-.85)*6));
                    if(u>.15&&u<.85&&Math.random()<.9)burst('water',target.x+(Math.random()-.5)*.6,target.y+.45,target.z+(Math.random()-.5)*.6,2,.2);},finish);
            }else if(action==='dig'||action==='sapling'){
                S.dig();setTimeout(()=>S.dig(),650);
                animate(t,1.4,(u)=>{const k=(u*2)%1,d=Math.sin(k*Math.PI);t.position.set(target.x+(u<.5?-.25:.25),target.y+.35-.3*d,target.z);t.rotation.set(-.3*d,0,.15);
                    if(Math.abs(k-.5)<.04)burst('soil',t.position.x,target.y+.02,target.z,6,.6);},finish);
            }else if(action==='seed'){
                S.seed();
                animate(t,1.3,(u)=>{t.position.set(target.x-.3+.6*u,target.y+.12+.06*Math.sin(u*20),target.z+(u<.5?-.28:.28));t.rotation.set(.6,0,0);
                    if(Math.random()<.35)burst('seed',t.position.x,target.y+.15,t.position.z,1,.05);},finish);
            }else if(action==='feed'){
                animate(t,1.4,(u)=>{t.position.set(target.x+.4,target.y+.5,target.z+.2);t.rotation.set(0,0,Math.min(1,u*3)*1.2*(1-Math.max(0,u-.8)*5));
                    if(u>.25&&u<.8)burst('compost',target.x+(Math.random()-.5)*.8,target.y+.35,target.z+(Math.random()-.5)*.8,2,.1);},finish);
            }else if(action==='weed'||action==='bugs'){
                S.rustle();
                const list=action==='weed'?beds[i].weeds.filter(w=>w.visible):beds[i].bugs.filter(w=>w.visible);
                const victim=action==='weed'?list[list.length-1]:null;
                const bugsGo=action==='bugs'?list.slice():[];
                animate(t,1.1,(u)=>{
                    const p=victim?victim.position:new THREE.Vector3(target.x,target.y+.1,target.z);
                    t.position.set(p.x+.05,target.y+.25-.15*Math.sin(Math.min(1,u*2)*Math.PI/2)+Math.max(0,u-.5)*.8,p.z+.05);t.rotation.set(-.6,0,0);
                    if(victim&&u>.5){victim.position.y=target.y+(u-.5)*.8;victim.rotation.z=(u-.5)*2;}
                    for(const b of bugsGo)if(u>.4){b.position.y+=.02;b.position.x+=.01;}
                },()=>{S.pop();finish();});
            }else if(action==='prune'){
                S.rustle();
                const top=trees[i].top||2;
                animate(t,1.2,(u)=>{t.position.set(target.x+.5*Math.cos(u*6),top*.7,target.z+.5*Math.sin(u*6)+.4);t.rotation.set(0,u*6,0);
                    if(Math.random()<.2)burst('seed',t.position.x,t.position.y,t.position.z,1,.3);},()=>{S.pop();finish();});
            }else{
                // Урожай: корзина подъезжает к грядке/дереву.
                animate(t,1.1,(u)=>{t.position.set(target.x+.2,target.y+.05+.15*Math.sin(u*Math.PI),target.z+.55);t.rotation.set(0,.4,0);},()=>{S.pop();finish();});
            }
            moves[moves.length-1].after=()=>{t.visible=false;t.scale.setScalar(base);};
        }
        function shake(el){el?.classList.remove('gg-shake');void el?.offsetWidth;el?.classList.add('gg-shake');}

        // Урожай летит картинками в корзину сверху и кладётся в рюкзак.
        let basketCount=0;
        function collect(id,n,at){
            const ok=earth?.stash?earth.stash(id,n):false;
            if(!ok&&earth)earth.gather?.(id,n);
            basketCount+=n;
            S.coin();
            const v=new THREE.Vector3(at.x,at.y+.5,at.z).project(camera);
            const r=root.getBoundingClientRect(),sx=(v.x+1)/2*r.width,sy=(1-v.y)/2*r.height;
            const dest=$('.gg-basket').getBoundingClientRect();
            for(let k=0;k<Math.min(n,8);k++){
                const img=document.createElement('img');img.className='gg-fly';img.src='models/harvest-'+id+'.png';img.alt='';
                img.style.left=sx+(k%4-1.5)*22+'px';img.style.top=sy-(k>>2)*20+'px';root.appendChild(img);
                setTimeout(()=>{img.style.transform=`translate(${dest.left+dest.width/2-sx-(k%4-1.5)*22}px,${dest.top+dest.height/2-sy+(k>>2)*20}px) scale(.5)`;img.style.opacity='.2';},60+k*90);
                setTimeout(()=>img.remove(),1200+k*90);
            }
            setTimeout(()=>{$('.gg-basket b').textContent=basketCount;shake($('.gg-basket'));},900);
        }

        // ---------- картинка сада по состоянию ----------
        const soilDry=new THREE.Color(1.12,1.04,.92),soilWet=new THREE.Color(.62,.6,.58),tmpCol=new THREE.Color();
        function refresh(){
            state.beds.forEach((b,i)=>{
                const v=beds[i],top=v.top;
                if(b.soil==='grass'){top.material.map=grassMap;top.material.color.setRGB(.9,.95,.85);}
                else{
                    top.material.map=soilMap;
                    tmpCol.copy(soilDry).lerp(soilWet,Math.min(1,b.water*1.3));
                    if(b.soil==='hard')tmpCol.multiplyScalar(1.12);
                    top.material.color.copy(tmpCol);
                }
                top.material.needsUpdate=true;
                // Сорняки: до трёх кустиков в своих местах.
                while(weedParts.length&&v.weeds.length<3){
                    const k=v.weeds.length,part=weedParts[(i+k*2)%weedParts.length];
                    const w=new THREE.Mesh(part.geometry,part.material);w.castShadow=true;
                    const spot=[[-.42,.12],[.4,-.36],[.05,.43]][k];
                    w.position.set(v.x+spot[0],BED_Y-.005,v.z+spot[1]);w.rotation.y=i*1.3+k*2.1;w.scale.setScalar(2.2);w.userData.home=w.position.clone();
                    scene.add(w);v.weeds.push(w);
                }
                v.weeds.forEach((w,k)=>{const on=k<b.weeds;if(on&&!w.visible){w.position.copy(w.userData.home);w.rotation.z=0;}w.visible=on;});
                // Жуки сидят на листьях.
                if(b.bugs&&!v.bugs.length){
                    const spots=spotsOf(b.crop?GardenSim.plantsIn(b.crop):4);
                    for(let k=0;k<5;k++){const bug=makeBug(),s=spots[k%spots.length];bug.userData.home=new THREE.Vector3(v.x+s[0]+(k*.07%.12)-.05,BED_Y+.08+.14*Math.min(1,b.growth)*(.6+.4*((k*3)%2)),v.z+s[1]+((k*5)%3-1)*.05);bug.position.copy(bug.userData.home);scene.add(bug);v.bugs.push(bug);}
                }
                if(!b.bugs&&v.bugs.length){for(const bug of v.bugs)scene.remove(bug);v.bugs.length=0;}
            });
            state.trees.forEach((t,i)=>{
                const k=treeStage(t);
                if(k!==trees[i].key){trees[i].key=k;buildTree(i,t);}
                trees[i].hole.material=holeMat;
            });
            syncPlants();syncFruit();
            drawBubbles();
            $('.gg-coins b').textContent=earth?.family?earth.family.coins:'';
        }

        // ---------- значки-пузырьки над грядками и деревьями ----------
        const bubbles=$('.gg-bubbles');
        const bubbleEls=new Map();
        function needsOf(kind,i){return kind==='bed'?GardenSim.bedNeeds(state.beds[i]):GardenSim.treeNeeds(state.trees[i]);}
        function drawBubbles(){
            const want=new Set();
            const add=(kind,i)=>{
                const list=needsOf(kind,i).slice(0,2);
                list.forEach((need,k)=>{
                    const id=kind+i+':'+k;want.add(id);
                    let el=bubbleEls.get(id);
                    if(!el){
                        el=document.createElement('button');el.type='button';el.className='gg-bubble';
                        el.addEventListener('pointerdown',e=>e.stopPropagation());
                        el.addEventListener('click',e=>{e.stopPropagation();S.wake();press(el.dataset.kind,+el.dataset.i,el.dataset.need,el);});
                        bubbles.appendChild(el);bubbleEls.set(id,el);
                    }
                    if(el.dataset.need!==need){el.dataset.need=need;el.innerHTML=icons[needArt[need]];el.setAttribute('aria-label',need);el.classList.remove('gg-pop');void el.offsetWidth;el.classList.add('gg-pop');}
                    el.dataset.kind=kind;el.dataset.i=i;el.dataset.k=k;
                    el.classList.toggle('gg-main',k===0);
                    el.classList.toggle('gg-small',k>0);
                });
            };
            state.beds.forEach((_,i)=>add('bed',i));
            state.trees.forEach((_,i)=>add('tree',i));
            for(const [id,el] of bubbleEls)if(!want.has(id)){el.remove();bubbleEls.delete(id);}
        }
        const proj=new THREE.Vector3();
        function placeBubbles(){
            const r=root.getBoundingClientRect();
            let coachEl=null;
            for(const el of bubbleEls.values()){
                const kind=el.dataset.kind,i=+el.dataset.i,k=+el.dataset.k;
                if(kind==='bed'){const b=state.beds[i];proj.set(bedPos[i][0],BED_Y+.3+(b.crop?.35*Math.min(1,b.growth+.2):0),bedPos[i][1]);}
                else{const t=trees[i];proj.set(t.x,t.obj?Math.min(2.2,(t.top||1)*.75):.6,t.z);}
                proj.project(camera);
                const x=(proj.x+1)/2*r.width+(k?34:0),y=(1-proj.y)/2*r.height+(k?-10:0);
                const off=proj.z>1||x<-40||x>r.width+40;
                el.style.transform=`translate(${x|0}px,${y|0}px)`;el.hidden=off;
                if(!coachEl&&!off&&k===0&&(state.coach||0)<3)coachEl=el;
            }
            const coach=$('.gg-coach');
            if(coachEl&&!sheetOpen){coach.hidden=false;const tr=coachEl.style.transform;coach.style.transform=tr+' translate(18px,26px)';}
            else coach.hidden=true;
        }

        // ---------- выбор семян и саженцев ----------
        const sheet=$('.gg-sheet'),grid=$('.gg-grid');
        let sheetOpen=false;
        function openSheet(kind,i){
            grid.innerHTML='';sheetOpen=true;
            const items=kind==='bed'?Object.entries(crops()).map(([id,c])=>({id,price:c.price*GardenSim.plantsIn(id),art:'models/harvest-'+id+'.png',name:c.name}))
                :Object.entries(GardenSim.fruitTrees).map(([id,c])=>({id,price:c.price,art:'models/harvest-'+c.fruit+'.png',name:c.name,tree:true}));
            const coins=earth?.family?earth.family.coins:Infinity;
            for(const it of items){
                const b=document.createElement('button');b.type='button';b.className='gg-tile'+(it.tree?' gg-tree':'');b.setAttribute('aria-label',it.name);b.title=it.name;
                b.innerHTML=`<img src="${it.art}" alt=""><span>${icons.coin}<b>${it.price}</b></span>`;
                if(coins<it.price)b.classList.add('gg-poor');
                b.addEventListener('click',()=>{
                    if(coins<it.price){S.no();shake(b);return;}
                    closeSheet();perform(kind,i,kind==='bed'?'seed':'sapling',it.id);
                });
                grid.appendChild(b);
            }
            sheet.hidden=false;
        }
        function closeSheet(){sheet.hidden=true;sheetOpen=false;}
        sheet.addEventListener('pointerdown',e=>{if(e.target===sheet){e.stopPropagation();closeSheet();}});

        function press(kind,i,need,el){
            if(need==='seed'||need==='sapling'){openSheet(kind,i);return;}
            perform(kind,i,need);
            if(el){el.classList.add('gg-gone');}
        }

        // ---------- касания: грядка/дерево — первое дело; провести — сдвинуть камеру ----------
        const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
        const targets=[...beds.map(b=>b.hit),...trees.map(t=>t.hit)];
        let down=null,pan=0,panGoal=0;
        canvas.addEventListener('pointerdown',e=>{S.wake();down={x:e.clientX,y:e.clientY,pan:panGoal,moved:false};});
        addEventListener('pointermove',onMove);
        function onMove(e){
            if(!down)return;
            const dx=e.clientX-down.x;
            if(Math.abs(dx)>12)down.moved=true;
            if(down.moved){panGoal=Math.max(-panLimit(),Math.min(panLimit(),down.pan-dx/root.clientWidth*panSpan()));}
        }
        addEventListener('pointerup',onUp);
        function onUp(e){
            if(!down)return;
            const moved=down.moved;down=null;
            if(moved||sheetOpen||e.target!==canvas)return;
            const r=canvas.getBoundingClientRect();
            ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
            ray.setFromCamera(ndc,camera);
            const hit=ray.intersectObjects(targets,false)[0];if(!hit)return;
            const kind=hit.object.userData.bed!==undefined?'bed':'tree',i=kind==='bed'?hit.object.userData.bed:hit.object.userData.tree;
            const need=needsOf(kind,i)[0];
            if(need)press(kind,i,need,null);
        }
        const narrow=()=>camera.aspect<.9;
        const panLimit=()=>narrow()?1.9:camera.aspect<1.4?1.2:.4;
        const panSpan=()=>narrow()?4:6;

        // ---------- камера ----------
        function resize(){
            const w=root.clientWidth,h=root.clientHeight;
            resolution.resize();
            if(!w||!h)return;
            camera.aspect=w/h;
            camera.fov=camera.aspect<.9?58:camera.aspect<1.4?52:46;
            camera.updateProjectionMatrix();
        }
        const onResize=mobile&&typeof tabletResize==='function'?tabletResize(root,resize):resize;
        resize();addEventListener('resize',onResize);
        document.addEventListener('visibilitychange',resolution.reset);
        const camLook=new THREE.Vector3();
        function placeCamera(dt,first){
            const dc=opts.debug&&globalThis.__ggCam;
            if(dc){camera.position.set(...dc.pos);camera.lookAt(...dc.look);return;}
            pan+=(panGoal-pan)*Math.min(1,dt*6);
            // Телефон стоя: камера выше и ближе, грядки крупнее, по саду можно водить пальцем.
            const n=narrow(),height=n?7.2:camera.aspect<1.4?5.6:4.6,back=n?5.6:camera.aspect<1.4?7:6.6;
            camera.position.set(pan,height,back);
            if(n)camLook.set(pan,0,-.3);else camLook.set(pan,.9,-1.6);
            camera.lookAt(camLook);
            if(first)camera.updateMatrixWorld();
        }

        // ---------- выход ----------
        $('.gg-close').addEventListener('click',close);
        const keys=e=>{if(e.code==='Escape'){if(sheetOpen)closeSheet();else close();}e.stopPropagation();};
        addEventListener('keydown',keys,true);
        canvas.addEventListener('webglcontextlost',close);

        // ---------- кадр ----------
        let tickAt=0,saveAt=0;
        function frame(now){
            raf=requestAnimationFrame(frame);
            const dt=last?Math.min(.1,(now-last)/1000):0;last=now;time+=dt;
            if(!document.hidden)resolution.pace?.(dt);
            // Каждую секунду — время сада; картинка обновляется, если что-то поменялось.
            if(time-tickAt>1){
                tickAt=time;
                const before=JSON.stringify([state.beds.map(b=>[b.soil,b.crop,Math.round(b.growth*40),Math.round(b.water*8),b.weeds,b.bugs,b.food>0]),state.trees.map(t=>[t.kind,Math.floor(t.age*10),t.phase,Math.round(t.water*8),t.bugs,t.pruned,Math.round(t.t/10)])]);
                GardenSim.tick(state,Date.now(),crops(),Math.random,bonus());
                const after=JSON.stringify([state.beds.map(b=>[b.soil,b.crop,Math.round(b.growth*40),Math.round(b.water*8),b.weeds,b.bugs,b.food>0]),state.trees.map(t=>[t.kind,Math.floor(t.age*10),t.phase,Math.round(t.water*8),t.bugs,t.pruned,Math.round(t.t/10)])]);
                if(before!==after)refresh();else syncPlants();
                if(time-saveAt>5){saveAt=time;saveState(state);}
            }
            for(let k=moves.length-1;k>=0;k--){
                const m=moves[k];m.t+=dt;const u=Math.min(1,m.t/m.seconds);m.step(u);
                if(u>=1){moves.splice(k,1);m.after?.();m.done?.();}
            }
            for(let k=fx.length-1;k>=0;k--){
                const p=fx[k];p.life-=dt;p.v.y-=9.8*dt;p.m.position.addScaledVector(p.v,dt);
                if(p.m.position.y<p.floor){p.m.position.y=p.floor;p.v.set(0,0,0);}
                if(p.life<=0){scene.remove(p.m);fx.splice(k,1);}
            }
            // Жуки ползают по листьям.
            for(const v of beds)for(const [k,bug] of v.bugs.entries()){const h=bug.userData.home;bug.position.x=h.x+.03*Math.sin(time*.9+k);bug.position.z=h.z+.03*Math.cos(time*.7+k*2);bug.rotation.y=time*.8+k;}
            if(typeof fieldWind==='object')fieldWind.update(time);
            plants?.update(pan,-.5,time,null);
            grass?.update(pan,-.5);
            for(const t of trees)t.obj?.update?.(time);
            placeCamera(dt,false);
            renderer.render(scene,camera);
            placeBubbles();
        }

        function close(){
            if(session!==current)return;
            cancelAnimationFrame(raf);
            saveState(state);
            removeEventListener('pointermove',onMove);removeEventListener('pointerup',onUp);
            removeEventListener('keydown',keys,true);
            removeEventListener('resize',onResize);onResize.cancel?.();
            document.removeEventListener('visibilitychange',resolution.reset);
            canvas.removeEventListener('webglcontextlost',close);
            S.ambient(false);
            try{renderer.dispose();renderer.forceContextLoss?.();}catch{}
            root.remove();session=null;globalThis.GardenGame.active=false;
            if(opts.debug)delete globalThis.__gg;
            earth?.touch?.();
            opts.onClose?.();
        }

        refresh();placeCamera(0,true);
        try{renderer.compile(scene,camera);}catch{}
        raf=requestAnimationFrame(frame);
        // Показываем сад, когда первый кадр готов.
        requestAnimationFrame(()=>requestAnimationFrame(()=>{root.classList.add('gg-in');globalThis.GardenGame.active=true;S.ambient(true);}));
        if(opts.debug)globalThis.__gg={state,scene,camera,refresh,perform,press,beds,trees,GardenSim,setPan:v=>{panGoal=pan=v;},
            grow(sec){state.time-=sec*1000;GardenSim.tick(state,Date.now(),crops(),Math.random,bonus());refresh();}};
        return {close};
    }

    // Плитка «Сад» в меню ☰.
    function bindMenu(){
        const b=document.getElementById('menu-garden');
        if(!b||b.dataset.bound)return;
        b.dataset.bound='1';
        b.addEventListener('click',()=>{
            const menu=document.getElementById('life-menu');if(menu)menu.open=false;
            open({earth:globalThis.walkEarth}).catch(e=>console.warn('garden',e));
        });
    }
    if(typeof document==='object'){
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindMenu);else bindMenu();
    }
    return {open,active:false,get open_(){return !!session;}};
})();
globalThis.GardenGame=GardenGame;
