'use strict';
// Мусор и свалка.
// Немного мусора лежит вдоль грунтовых дорог и на тропах леса «Сосновый бор». Коснись
// мусора: житель подходит и кладёт его в мешок (до 5 штук). Мешок относят к урне в городе
// (₵ 5 за штуку) или на свалку за городом (₵ 6 за штуку). На доске объявлений есть
// подработка «Уборка»: сдай 5 штук и получи ещё ₵ 30. Убранный мусор понемногу
// появляется снова (каждое место — через 10–20 минут).
// Модели — Poly Haven (CC0), сжатые до маленьких GLB в walk/litter/.
const litterBagSize=5,litterBinPay=globalThis.GameBalance?.jobs?.litterBin??5,litterDumpPay=globalThis.GameBalance?.jobs?.litterDump??6,litterJobNeed=5,litterJobPay=globalThis.GameBalance?.jobs?.litterJob??30;
// Свалка: на ровном месте у грунтовой дороги к «Ольховая слобода», ~60 м к северу от города.
const litterDump={x:84,z:60,w:11,d:8,r:2.27};
// Внутри площадки свалки (плюс запас m метров) не растут деревья, кусты и трава.
function litterDumpClear(x,z,m=0){
    const D=litterDump,dx=x-D.x,dz=z-D.z,c=Math.cos(D.r),s=Math.sin(D.r);
    const u=dx*c-dz*s,v=dx*s+dz*c;
    return Math.abs(u)<D.w/2+1+m&&Math.abs(v)<D.d/2+2.5+m;
}

function createLitter(THREE,scene,{earth,ground,field,city,collision,pickupRoute,message,react,guide=()=>{}}){
    const storage='riverside.walk.litter.v1',hintKey='riverside.walk.litter.hint';
    const loader=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    const kinds={
        bag:{url:'litter/bag.glb',scale:.75,name:'мешок с мусором'},
        box:{url:'litter/box.glb',scale:.9,name:'старая коробка'},
        can:{url:'litter/can.glb',scale:1.7,name:'ржавая банка'},
        bottle:{url:'litter/bottle.glb',scale:1.35,name:'пластиковая бутылка'},
        tyre:{url:'litter/tyre.glb',scale:.9,lie:true,name:'старая шина'},
        rim:{url:'litter/rim.glb',scale:1,lie:true},
        tv:{url:'litter/tv.glb',scale:1},
        cans:{url:'litter/cans.glb',scale:1}
    };
    const looseKinds=['bag','bottle','box','can','bottle','bag','tyre','can'];
    const hash=(a,b,c=0)=>{let h=(a*374761393+b*668265263+c*2147483647)|0;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};

    // ---------- модели: грузятся один раз, каждая штука — копия ----------
    const ready=new Map(),waiting=new Map();
    function model(kind,cb){
        if(ready.has(kind))return cb(ready.get(kind));
        if(waiting.has(kind))return waiting.get(kind).push(cb);
        waiting.set(kind,[cb]);
        const done=g=>{ready.set(kind,g);for(const f of waiting.get(kind))f(g);waiting.delete(kind);};
        if(!loader)return done(null);
        loader.load(kinds[kind].url,g=>{
            const s=g.scene,K=kinds[kind];
            if(K.lie)s.rotation.x=-Math.PI/2;
            s.scale.setScalar(K.scale);s.updateMatrixWorld(true);
            // Ставим на землю: низ модели на y=0, центр над точкой.
            const box=new THREE.Box3().setFromObject(s),c=box.getCenter(new THREE.Vector3());
            const wrap=new THREE.Group();s.position.set(-c.x,-box.min.y,-c.z);wrap.add(s);
            wrap.userData.size=box.getSize(new THREE.Vector3());
            s.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;for(const m of [].concat(o.material))globalThis.WorldWeather?.patchSnow?.(m);}});
            done(wrap);
        },undefined,()=>done(null));
    }
    function place(kind,x,z,ry,parent,lift=0,scale=1){
        const g=new THREE.Group();g.position.set(x,ground(x,z)+lift,z);g.rotation.y=ry;g.scale.setScalar(scale);parent.add(g);
        model(kind,m=>{if(m)g.add(m.clone());});
        return g;
    }

    // ---------- где лежит мусор ----------
    const pad=typeof cityPlan!=='undefined'?cityPlan.pad:null;
    const inTown=(x,z)=>pad&&x>pad.x0-4&&x<pad.x1+4&&z>pad.z0-4&&z<pad.z1+4;
    const nearDump=(x,z)=>Math.hypot(x-litterDump.x,z-litterDump.z)<14;
    const dry=(x,z)=>ground(x,z)>(typeof riverLevel==='number'?riverLevel:4.38)+.5;
    const freeSpot=(x,z)=>dry(x,z)&&!inTown(x,z)&&!nearDump(x,z)&&!earth.foundationAt?.(x,z)&&(!collision||collision.free(x,z,.55));
    const spots=[];
    // Вдоль грунтовых дорог: каждые ~30 м, у края дороги (там нет травы, мусор хорошо видно).
    const roads=typeof cityDirtRoads==='undefined'?[]:cityDirtRoads;
    const roadCand=[];
    roads.forEach((r,ri)=>{
        for(let i=8;i<r.pts.length-4;i+=20){
            const p=r.pts[i],q=r.pts[i+1];if(p[3]||q[3])continue;
            const dx=q[0]-p[0],dz=q[1]-p[1],l=Math.hypot(dx,dz)||1,side=hash(ri,i)<.5?-1:1,off=1.05+hash(i,ri,3)*.45;
            const x=+(p[0]-dz/l*side*off).toFixed(2),z=+(p[1]+dx/l*side*off).toFixed(2);
            roadCand.push({x,z,d:Math.hypot(x-30,z-20)});
        }
    });
    roadCand.sort((a,b)=>a.d-b.d);
    for(const c of roadCand){if(spots.length>=12)break;if(freeSpot(c.x,c.z)&&spots.every(s=>Math.hypot(s.x-c.x,s.z-c.z)>14))spots.push({x:c.x,z:c.z,where:'road'});}
    // Лес «Сосновый бор»: прямо у лесных троп, чтобы мусор было видно, когда идёшь по тропе.
    let forestCount=0;
    (field?.trails||[]).forEach((t,ti)=>{
        for(let u=t.from+8;u<t.to-4&&forestCount<8;u+=11+Math.floor(hash(ti,u)*5)){
            const side=hash(u,ti,4)<.5?-1:1,off=(.55+hash(ti,u,6)*.3)*side,c=t.f(u),slope=t.d(u),n=Math.hypot(1,slope);
            // Сдвиг поперёк тропы (по нормали к линии).
            const along=t.along==='z',v=c+off/n,w=u-off*slope/n;
            const x=+(along?v:w).toFixed(2),z=+(along?w:v).toFixed(2);
            if(freeSpot(x,z)&&spots.every(s=>Math.hypot(s.x-x,s.z-z)>9)){spots.push({x,z,where:'forest'});forestCount++;}
        }
    });
    spots.forEach((s,i)=>{s.key=Math.round(s.x)+','+Math.round(s.z);s.i=i;});

    // ---------- сохранение ----------
    let st={};
    try{st=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    st.picked=st.picked&&typeof st.picked==='object'?st.picked:{};
    st.times=st.times&&typeof st.times==='object'?st.times:{};
    st.bag=Array.isArray(st.bag)?st.bag.filter(k=>kinds[k]).slice(0,litterBagSize):[];
    if(st.job&&!(st.job.got>=0))st.job=null;
    function save(){try{localStorage.setItem(storage,JSON.stringify(st));}catch{}}
    const regrow=s=>(10+10*hash(s.i,st.times[s.key]||0,9))*60000;
    const present=s=>!(st.picked[s.key]&&Date.now()-st.picked[s.key]<regrow(s));
    const kindOf=s=>looseKinds[Math.floor(hash(s.i,st.times[s.key]||0,5)*looseKinds.length)];

    const root=new THREE.Group();root.name='litter';scene.add(root);
    function show(s){
        if(s.obj){root.remove(s.obj);s.obj=null;}
        if(!present(s))return;
        s.kind=kindOf(s);
        s.obj=place(s.kind,s.x,s.z,hash(s.i,7)*Math.PI*2,root,.03);
        s.obj.userData.litter=s;
    }
    spots.forEach(show);

    // ---------- свалка ----------
    const D=litterDump,dump=new THREE.Group();dump.name='dump';scene.add(dump);
    const cs=Math.cos(D.r),sn=Math.sin(D.r);
    const toWorld=(u,v)=>({x:D.x+u*cs+v*sn,z:D.z-u*sn+v*cs});
    const texLoader=new THREE.TextureLoader();
    function tex(url,rep){const t=texLoader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;if(rep)t.repeat.set(rep,rep);return t;}
    let refreshSign,dumpBuilt=false,gate=toWorld(0,D.d/2+1.2);
    const solids=[];
    function buildDump(){
        dumpBuilt=true;
        // Площадка: гравий и утоптанная земля по форме холма.
        const nx=26,nz=20,geo=new THREE.PlaneGeometry(D.w+.6,D.d+.6,nx,nz);geo.rotateX(-Math.PI/2);
        const pos=geo.attributes.position;
        for(let i=0;i<pos.count;i++){const w=toWorld(pos.getX(i),pos.getZ(i));pos.setXYZ(i,w.x,ground(w.x,w.z)+.04,w.z);}
        geo.computeVertexNormals();
        const padMat=new THREE.MeshStandardMaterial({map:tex('models/ground-gravel.webp'),roughness:1,color:0xe0d6c4,polygonOffset:true,polygonOffsetFactor:-2});
        padMat.map.repeat.set(4,3);
        const floor=new THREE.Mesh(geo,padMat);floor.receiveShadow=true;dump.add(floor);
        // Деревянный забор вокруг, ворота со стороны дороги.
        const wood=new THREE.MeshStandardMaterial({map:tex('decor/brown_planks_05.jpg'),roughness:.9,color:0x9a8a78});
        const post=new THREE.BoxGeometry(.12,1.3,.12),rail=new THREE.BoxGeometry(1,.14,.04);
        const posts=[],rails=[];
        const hw=D.w/2,hd=D.d/2,gateHalf=1.6;
        const edges=[[[-hw,-hd],[hw,-hd]],[[hw,-hd],[hw,hd]],[[hw,hd],[gateHalf,hd]],[[-gateHalf,hd],[-hw,hd]],[[-hw,hd],[-hw,-hd]]];
        for(const [[u0,v0],[u1,v1]] of edges){
            const len=Math.hypot(u1-u0,v1-v0),n=Math.max(1,Math.round(len/2));
            for(let k=0;k<=n;k++){const t=k/n,w=toWorld(u0+(u1-u0)*t,v0+(v1-v0)*t);posts.push([w.x,ground(w.x,w.z)+.6,w.z]);}
            for(let k=0;k<n;k++){
                const a=toWorld(u0+(u1-u0)*k/n,v0+(v1-v0)*k/n),b=toWorld(u0+(u1-u0)*(k+1)/n,v0+(v1-v0)*(k+1)/n);
                const ya=ground(a.x,a.z),yb=ground(b.x,b.z),l=Math.hypot(b.x-a.x,b.z-a.z);
                for(const h of [.45,.95])rails.push({x:(a.x+b.x)/2,y:(ya+yb)/2+h,z:(a.z+b.z)/2,l,ry:Math.atan2(-(b.z-a.z),b.x-a.x),tilt:Math.atan2(yb-ya,l)});
            }
            solids.push({u:(u0+u1)/2,v:(v0+v1)/2,hw:Math.abs(u1-u0)/2+.08,hd:Math.abs(v1-v0)/2+.08});
        }
        const pm=new THREE.InstancedMesh(post,wood,posts.length);
        posts.forEach((p,i)=>pm.setMatrixAt(i,new THREE.Matrix4().makeTranslation(p[0],p[1],p[2])));
        const rm=new THREE.InstancedMesh(rail,wood,rails.length),q=new THREE.Quaternion(),e=new THREE.Euler();
        rails.forEach((r,i)=>{e.set(0,r.ry,r.tilt,'YXZ');q.setFromEuler(e);rm.setMatrixAt(i,new THREE.Matrix4().compose(new THREE.Vector3(r.x,r.y,r.z),q,new THREE.Vector3(r.l,1,1)));});
        pm.castShadow=rm.castShadow=true;dump.add(pm,rm);
        // Кучи: горка земли с мешками, шины стопками, коробки, старые телевизоры, диски, бачки.
        const mounds=[[-2.6,-1.5,2.4,.9],[1.9,-1.9,1.7,.5]];
        const moundAt=(u,v)=>{let h=0;for(const [mu,mv,r,mh] of mounds){const d=Math.hypot(u-mu,v-mv)/r;if(d<1)h=Math.max(h,mh*(1-d*d));}return h;};
        {
            const mg=new THREE.PlaneGeometry(D.w,D.d,40,30);mg.rotateX(-Math.PI/2);const mp=mg.attributes.position;
            for(let i=0;i<mp.count;i++){const u=mp.getX(i),v=mp.getZ(i),w=toWorld(u,v),h=moundAt(u,v);mp.setXYZ(i,w.x,ground(w.x,w.z)+(h>0?h+.05:-.3),w.z);}
            mg.computeVertexNormals();
            const mm=new THREE.MeshStandardMaterial({map:tex('models/ground-dirt.webp'),roughness:1,color:0xa89a86});mm.map.repeat.set(5,4);
            for(const m of [padMat,mm,wood])globalThis.WorldWeather?.patchSnow?.(m);
            const mound=new THREE.Mesh(mg,mm);mound.receiveShadow=true;dump.add(mound);
        }
        const piles=[];
        for(let i=0;i<18;i++){const a=hash(i,11)*Math.PI*2,r=Math.sqrt(hash(i,12))*2;piles.push(['bag',-2.6+Math.cos(a)*r,-1.5+Math.sin(a)*r*.85,0,1.15]);}
        for(let i=0;i<5;i++){const a=hash(i,21)*Math.PI*2,r=Math.sqrt(hash(i,22))*1.6;piles.push([['box','tv','box','rim','bottle'][i],1.9+Math.cos(a)*r,-1.9+Math.sin(a)*r*.8]);}
        for(let k=0;k<4;k++)piles.push(['tyre',4.2,-2.6,k*.15]);
        for(let k=0;k<3;k++)piles.push(['tyre',4.4,-1.2,k*.15]);
        piles.push(['rim',3.4,-.4],['tv',-.2,-3.2],['box',-.9,-3.3],['box',-.8,-3.2,.34],['cans',4.3,2.2],['bottle',-.6,-.4],['can',.6,-.5],['bag',4.3,.8],['bag',4.6,1.3]);
        piles.forEach(([k,u,v,lift=0,sc=1],i)=>{const w=toWorld(u,v);place(k,w.x,w.z,hash(i,3)*Math.PI*2+D.r,dump,lift+moundAt(u,v)*.9,sc);});
        for(const [u,v,r] of [[-2.6,-1.5,2.2],[1.9,-1.9,1.5],[4.2,-2.6,.45],[4.4,-1.2,.45],[-.6,-3.2,.5],[4.3,2.2,.9]])solids.push({u,v,r});
        // Табличка у ворот.
        const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
        WalkSigns.board(g,'bin','Свалка',['Сдай мусор здесь']);
        const st2=new THREE.CanvasTexture(c);st2.colorSpace=THREE.SRGBColorSpace;
        const sw=toWorld(-2.6,D.d/2+.4),sign=new THREE.Group();
        const board=new THREE.Mesh(new THREE.BoxGeometry(1.7,.85,.05),[wood,wood,wood,wood,new THREE.MeshStandardMaterial({map:st2,roughness:.9}),wood]);
        board.position.y=1.45;sign.add(board);
        for(const s of [-.7,.7]){const p=new THREE.Mesh(new THREE.BoxGeometry(.09,1.6,.09),wood);p.position.set(s,.8,-.04);sign.add(p);}
        sign.position.set(sw.x,ground(sw.x,sw.z),sw.z);sign.rotation.y=D.r;sign.traverse(o=>{if(o.isMesh)o.castShadow=true;});dump.add(sign);refreshSign=WalkSigns.anchor(sign,ground,earth,wood);
        solids.push({u:-2.6,v:D.d/2+.4,hw:.9,hd:.15});
    }
    if(collision)collision.add((x0,z0,x1,z1,out)=>{
        if(!dumpBuilt||x1<D.x-12||x0>D.x+12||z1<D.z-12||z0>D.z+12)return;
        for(const s of solids){const w=toWorld(s.u,s.v);out.push(s.r?{x:w.x,z:w.z,r:s.r}:{x:w.x,z:w.z,hw:s.hw,hd:s.hd,rot:D.r});}
    });

    // ---------- куда сдавать: урны города и ворота свалки ----------
    function bins(){
        const items=typeof cityPlan!=='undefined'&&cityPlan.layout?cityPlan.layout.items:[];
        return items.filter(o=>o.t==='bin').map(o=>({x:o.x,z:o.z}));
    }
    const ringGeo=new THREE.RingGeometry(.55,.72,40);ringGeo.rotateX(-Math.PI/2);
    const ringMat=new THREE.MeshBasicMaterial({color:0xffe08a,side:THREE.DoubleSide,transparent:true,opacity:.85,depthWrite:false});
    const rings=[];
    function ringAt(i,x,z,big){
        let r=rings[i];
        if(!r){r=new THREE.Mesh(ringGeo,ringMat);r.renderOrder=3;scene.add(r);rings[i]=r;}
        r.visible=true;r.position.set(x,(city?.surface?city.surface(x,z):ground(x,z))+.2,z);r.scale.setScalar(big?2.2:1);
    }

    // ---------- значок мешка на экране ----------
    const chip=document.createElement('button');chip.type='button';chip.id='litter-bag';chip.className='ui-chip';
    chip.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 86px);z-index:6;border-radius:999px;min-height:34px;padding:5px 13px;font-size:14px';
    document.body.append(chip);
    // Указатель (стрелки на земле, goal-trail.js): к ближней урне или свалке, а с пустым мешком — к мусору.
    const binPic='../ui/toys/bin.webp',bagPic='../ui/toys/bag.webp';
    let here=null,led=false;
    function dropSpot(p){
        let best={x:gate.x,z:gate.z},d=Math.hypot(gate.x-p.x,gate.z-p.z);
        for(const b of bins()){const g=Math.hypot(b.x-p.x,b.z-p.z);if(g<d){d=g;best=b;}}
        return {x:best.x,z:best.z};
    }
    function lead(){
        if(!here)return;
        if(st.bag.length)return guide(dropSpot(here),binPic,1.4);
        const s=nearest(here.x,here.z,Infinity);
        if(s)guide({x:s.x,z:s.z},bagPic,2);
    }
    chip.onclick=()=>{const menu=document.getElementById('life-menu');if(menu)menu.open=false;lead();tell();};
    const tell=()=>message(st.bag.length?'В мешке '+st.bag.length+' из '+litterBagSize+'. Отнеси к урне в городе (₵ '+litterBinPay+' за штуку) или на свалку у дороги на «Ольховая слобода» (₵ '+litterDumpPay+'). Место сдачи отмечено жёлтым кругом.':'Мешок пустой.');
    function renderChip(){chip.style.display=st.bag.length||st.job?'':'none';chip.textContent=st.bag.length+' / '+litterBagSize;
        chip.setAttribute?.('data-full',String(st.bag.length>=litterBagSize));
        chip.title='Мешок с мусором '+st.bag.length+' / '+litterBagSize+(st.job?' · уборка '+st.job.got+' / '+litterJobNeed:'');chip.setAttribute?.('aria-label',chip.title);}
    renderChip();

    // ---------- подработка «Уборка» на доске объявлений ----------
    const row=document.createElement('div');row.className='cb-job';row.id='litter-job';
    row.innerHTML='<b>🧹</b><span>Уборка мусора<small></small></span><button type="button"></button>';
    const note=row.querySelector('small'),button=row.querySelector('button');
    button.style.cssText='margin-left:auto;border:0;border-radius:999px;padding:9px 14px;min-height:40px;background:#2f6f4f;color:#fff;font:700 14px system-ui';
    const body=city?.board?.querySelector('.cb-body');
    if(body){const after=body.querySelector('#odd-job');body.insertBefore(row,after?after.nextSibling:body.firstChild);}
    function renderJob(){
        if(!st.job){note.textContent='собери и сдай '+litterJobNeed+' штук мусора · ₵ '+litterJobPay+' сверху';button.textContent='Взять';button.disabled=false;}
        else{note.textContent='сдано '+st.job.got+' из '+litterJobNeed+' · мусор у дорог и в лесу';button.textContent='В работе';button.disabled=true;}
        renderChip();
    }
    button.onclick=()=>{
        if(st.job)return;
        st.job={got:0};save();renderJob();city.board.close?.();
        message('Уборка: найди '+litterJobNeed+' штук мусора у грунтовых дорог или в лесу «Сосновый бор» и сдай в урну или на свалку.');
    };
    renderJob();

    // load — сколько штук сдаёт прицеп трактора (tractor.js); без него сдаётся мешок.
    function deliver(where,load){
        const n=load===undefined?st.bag.length:load,each=where==='dump'?litterDumpPay:litterBinPay;
        if(!n||!earth.pay(-n*each))return false;
        if(load===undefined){st.bag=[];led=false;guide(null,binPic);}
        let text=(load===undefined?'Мусор сдан: ':'Прицеп разгружен: ')+n+' шт. · +₵ '+n*each;
        if(st.job){
            st.job.got=Math.min(litterJobNeed,st.job.got+n);
            if(st.job.got>=litterJobNeed&&earth.pay(-litterJobPay)){
                st.job=null;text+='. Уборка выполнена! Ещё +₵ '+litterJobPay+'. Можно взять снова на доске объявлений.';
                globalThis.Skills?.addXp?.('social',3);
            }
        }
        st.delivered=(st.delivered||0)+n;save();renderJob();
        globalThis.Skills?.addXp?.('social',n);
        message(text+(where==='dump'?' Спасибо, что помогаешь держать округу в чистоте!':''));react?.('smile');
        return true;
    }
    // ---------- для трактора с прицепом (tractor.js) ----------
    // Подобрать весь мусор в радиусе r от точки (не больше max штук); вернуть, что подобрали.
    function grabNear(x,z,r,max){
        const out=[];
        for(const s of spots){
            if(out.length>=max)break;
            if(!s.obj||Math.hypot(s.x-x,s.z-z)>r)continue;
            out.push(s.kind);st.picked[s.key]=Date.now();st.times[s.key]=(st.times[s.key]||0)+1;
            root.remove(s.obj);s.obj=null;if(pending===s)pending=null;
        }
        if(out.length)save();
        return out;
    }
    // Забрать только то, что помещается в прицеп. Без лимита отдаём весь мешок.
    function takeBag(max=st.bag.length){
        const taken=st.bag.splice(0,max);
        if(taken.length&&st.bag.length<litterBagSize){led=false;guide(null,binPic);}
        if(taken.length){save();renderChip();}
        return taken;
    }

    // ---------- касание и подбор ----------
    let pending=null,picking=null,approach=null,hinted=false;
    try{hinted=!!localStorage.getItem(hintKey);}catch{}
    function nearest(x,z,limit){let best=null,d=limit;for(const s of spots){if(!s.obj)continue;const g=Math.hypot(s.x-x,s.z-z);if(g<d){d=g;best=s;}}return best;}
    function tap(ray,hit,from,visible){
        const objs=spots.filter(s=>s.obj).map(s=>s.obj);
        const direct=ray.intersectObjects(objs,true)[0];
        let s=null;
        if(direct&&(!hit||direct.distance<hit.distance+.5)){
            if(visible&&!visible(direct.distance))return false;
            let o=direct.object;while(o&&!o.userData.litter)o=o.parent;s=o?.userData.litter||null;
        }else if(hit&&!visible)s=nearest(hit.point.x,hit.point.z,.8); // Рядом с деревом нужно попасть в сам предмет.
        if(!s)return false;
        if(st.bag.length>=litterBagSize){message('Мешок полон. Отнеси мусор к урне в городе или на свалку.');lead();return true;}
        approach=pickupRoute(from,s.x,s.z,.41);
        pending=approach?s:null;picking=null;
        return true;
    }
    let lastCheck=0,lastNear=0;
    function update(p,dt,busy){
        refreshSign?.();
        here=p;
        // Мешок полон — стрелки сами ведут к урне (в меню заглядывать не нужно).
        if(!led&&!picking&&st.bag.length>=litterBagSize){led=true;lead();}
        const now=Date.now();
        // Мусор возвращается: раз в 5 секунд проверяем, не пора ли.
        if(now-lastCheck>5000){lastCheck=now;for(const s of spots)if(!s.obj&&present(s))show(s);}
        // Издалека свалка тонет в дымке: не рисуем её зря.
        const away=Math.hypot(p.x-D.x,p.z-D.z);
        if(!dumpBuilt&&away<130)buildDump();
        dump.visible=away<(scene.fog?.far??100)+30;
        if(!hinted&&!busy){const s=nearest(p.x,p.z,3);if(s){hinted=true;try{localStorage.setItem(hintKey,'1');}catch{}message('Тут кто-то бросил мусор. Коснись его, чтобы поднять в мешок.');}}
        if(pending!==null||picking){
            const state=approach(p,busy);
            if(state==='cancel'||pending!==null&&!pending.obj){pending=picking=null;}
            else if(pending!==null&&state==='here'){
                const {x,z}=pending;
                picking={s:pending,phase:0,done:false,yaw:Math.atan2(x-p.x,z-p.z)+Math.PI};
                pending=null;
            }
        }
        if(picking){
            picking.phase=Math.min(1,picking.phase+dt/1.8);
            if(!picking.done&&picking.phase>.5){
                picking.done=true;const s=picking.s;
                if(s.obj&&st.bag.length<litterBagSize){
                    st.bag.push(s.kind);st.picked[s.key]=now;st.times[s.key]=(st.times[s.key]||0)+1;save();
                    root.remove(s.obj);s.obj=null;renderChip();
                    message('Поднято: '+(kinds[s.kind].name||'мусор')+' · в мешке '+st.bag.length+'/'+litterBagSize+(st.bag.length>=litterBagSize?'. Мешок полон, неси к урне или на свалку.':''));
                }
            }
            if(picking.phase>=1)picking=null;
        }
        // Жёлтые круги у урн и у ворот свалки, пока в мешке что-то есть.
        let ri=0;
        if(st.bag.length){
            const pulse=.6+.3*Math.sin(now/250);ringMat.opacity=pulse;
            for(const b of bins()){
                if(Math.hypot(p.x-b.x,p.z-b.z)<60)ringAt(ri++,b.x,b.z,false);
                if(Math.hypot(p.x-b.x,p.z-b.z)<1.5&&now-lastNear>800){lastNear=now;deliver('bin');}
            }
            ringAt(ri++,gate.x,gate.z,true);
            if(Math.hypot(p.x-gate.x,p.z-gate.z)<2&&now-lastNear>800){lastNear=now;deliver('dump');}
            if(Math.hypot(p.x-D.x,p.z-D.z)<Math.max(D.w,D.d)/2&&now-lastNear>800){lastNear=now;deliver('dump');}
        }
        for(let i=ri;i<rings.length;i++)rings[i].visible=false;
    }
    return {tap,update,cancel(){pending=null;picking=null;},get picking(){return picking;},spots,dump:D,
        get bag(){return st.bag.length;},get job(){return st.job;},
        grabNear,takeBag,deliverLoad:n=>deliver('dump',n),model,gate:()=>gate};
}
