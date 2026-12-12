'use strict';
// Трактор и прицеп.
//
// У начала дороги из дома в город (у «Сосновый бор») стоит площадка «Сельхозтехника»:
// там продаются трактор и прицеп. Подойди — появится кнопка, в окне можно купить.
// Купленный трактор остаётся там, где ты его оставил (сохраняется в браузере).
//
// Езда: подойди к своему трактору → «Сесть в трактор». На телефоне и планшете вместо джойстика
// появляются большие кнопки: слева руль ◀ ▶, справа педали «Газ» и «Тормоз» (держишь «Тормоз»
// стоя — едешь назад). На компьютере — W/S и A/D (или стрелки). «Выйти» — житель спрыгивает рядом.
// Трактор не проезжает сквозь дома, деревья, заборы и мебель и не заезжает в реку.
//
// Прицеп: подъедь задом к прицепу (сцепка ближе 2,5 м) → «Прицепить». С прицепом:
//  - мусор у дороги, мимо которого проезжаешь (ближе 3 м), сам грузится в прицеп (до 20 штук);
//  - пешком можно высыпать в прицеп мешок с мусором;
//  - заехал на свалку за городом — прицеп разгружается, ₵ 4 за штуку (как за мешок).
//
// Модели — Sketchfab, CC BY 4.0 (авторы в models/CREDITS.md):
//  трактор David Brown 25D (Lassi Kaukonen, фотоскан), прицеп (Mehdi Shahsavan).
// Цены — первая прикидка, их легко поменять ниже.
const tractorRules=Object.freeze({
    tractorPrice:400,trailerPrice:120,
    capacity:20,          // сколько штук мусора помещается в прицеп
    maxSpeed:6,           // м/с вперёд (≈ 22 км/ч)
    reverseSpeed:2.4,     // м/с назад
    // Площадка «Сельхозтехника»: у начала грунтовой дороги к «Сосновый бор».
    dealer:{x:-25,z:11,yaw:1.57}
});

function createTractor(THREE,scene,{ground,collision,litter,limit,message,react,coins,pay}){
    const R=tractorRules,storage='riverside.walk.tractor.v1';
    const wet=(x,z)=>ground(x,z)<(typeof riverLevel==='number'?riverLevel:4.38)+.12;
    // Размеры. Настоящий David Brown 25D совсем маленький (2,9 м), рядом с жителем он смотрелся
    // игрушечным, поэтому трактор увеличен в 1,4 раза (~4 × 2,1 м), прицеп — в 1,45 раза (~3,6 × 2,5 м).
    const TK=1.4,PK=1.45;
    const T={scale:.136*TK,len:2.9*TK,width:1.5*TK,hitch:-1.5*TK,seat:{x:0,z:-.5*TK,y:1.0*TK}};
    const P={scale:.005*PK,len:2.5*PK,width:1.7*PK,tongue:1.25*PK};

    // ---------- сохранение ----------
    let st={};
    try{st=JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{}
    const D=R.dealer;
    const fwd=(yaw,d)=>({x:Math.sin(yaw)*d,z:Math.cos(yaw)*d});
    const side=(yaw,d)=>({x:-Math.cos(yaw)*d,z:Math.sin(yaw)*d});   // вправо от направления yaw
    function dealerSpot(which){
        const s=side(D.yaw,which==='trailer'?4.4:-1.2);
        return {x:D.x+s.x,z:D.z+s.z,yaw:D.yaw};
    }
    const okPos=o=>o&&[o.x,o.z,o.yaw].every(Number.isFinite);
    st.tractor=okPos(st.tractor)?st.tractor:{...dealerSpot('tractor'),owned:false};
    st.trailer=okPos(st.trailer)?st.trailer:{...dealerSpot('trailer'),owned:false};
    st.load=Array.isArray(st.load)?st.load.slice(0,R.capacity):[];
    function save(){try{localStorage.setItem(storage,JSON.stringify(st));}catch{}}

    // ---------- модели ----------
    const root=new THREE.Group();root.name='tractor';scene.add(root);
    const loader=THREE.GLTFLoader?new THREE.GLTFLoader():null;
    function holder(url,scale,yawFix){
        const g=new THREE.Group();root.add(g);
        const inner=new THREE.Group();inner.rotation.y=yawFix;g.add(inner);
        loader?.load(url,m=>{
            const s=m.scene;s.scale.setScalar(scale);s.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(s),c=box.getCenter(new THREE.Vector3());
            s.position.set(-c.x,-box.min.y,-c.z);
            s.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;}});
            inner.add(s);g.userData.ready=true;
        });
        return g;
    }
    // У трактора нос модели смотрит в +Z, у прицепа дышло в −X (поворачиваем дышлом в +Z).
    const tractor=holder('models/tractor.glb',T.scale,0);tractor.userData.vehicle='tractor';
    const trailer=holder("models/trailer.glb",P.scale,Math.PI/2);trailer.userData.vehicle='trailer';

    // Мусор, который лежит в прицепе (копии моделей из litter.js).
    const cargo=new THREE.Group();trailer.add(cargo);
    function showCargo(){
        cargo.clear();
        st.load.forEach((k,i)=>{
            const g=new THREE.Group();
            const col=i%4,row=Math.floor(i/4)%4,layer=Math.floor(i/16);
            g.position.set((-.45+col*.3)*PK,(.42+layer*.2+(i%3)*.03)*PK,(-.75+row*.3)*PK);
            g.rotation.y=i*1.7;g.scale.setScalar(.72*PK);cargo.add(g);
            litter?.model?.(k,m=>{if(m)g.add(m.clone());});
        });
    }
    showCargo();

    // Табличка «Сельхозтехника» с ценами.
    function signTexture(lines){
        const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
        g.fillStyle='#f4efe2';g.fillRect(0,0,512,256);g.strokeStyle='#2f6f4f';g.lineWidth=14;g.strokeRect(7,7,498,242);
        g.fillStyle='#24302a';g.textAlign='center';
        g.font='800 56px system-ui';g.fillText(lines[0],256,82);
        g.font='700 40px system-ui';lines.slice(1).forEach((t,i)=>g.fillText(t,256,150+i*56));
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
    }
    const sign=new THREE.Group();root.add(sign);
    const board=new THREE.Mesh(new THREE.PlaneGeometry(1.6,.8),new THREE.MeshLambertMaterial({map:signTexture(['Сельхозтехника','Трактор · ₵ '+R.tractorPrice,'Прицеп · ₵ '+R.trailerPrice]),side:THREE.DoubleSide}));
    board.position.y=1.55;sign.add(board);
    const postMat=new THREE.MeshLambertMaterial({color:0x5a4632});
    for(const x of [-.7,.7]){const post=new THREE.Mesh(new THREE.BoxGeometry(.08,1.95,.08),postMat);post.position.set(x,.97,0);post.castShadow=true;sign.add(post);}
    {const s=side(D.yaw,-3.4),f=fwd(D.yaw,2.2);sign.position.set(D.x+s.x+f.x,ground(D.x+s.x+f.x,D.z+s.z+f.z),D.z+s.z+f.z);sign.rotation.y=D.yaw;}

    // ---------- поставить машину на землю (наклон по колёсам) ----------
    const e=new THREE.Euler(0,0,0,'YXZ');
    function settle(obj,o,len,width){
        const f=fwd(o.yaw,len*.42),s=side(o.yaw,width*.42);
        const yf=ground(o.x+f.x,o.z+f.z),yb=ground(o.x-f.x,o.z-f.z),yl=ground(o.x-s.x,o.z-s.z),yr=ground(o.x+s.x,o.z+s.z);
        const pitch=Math.atan2(yb-yf,len*.84),roll=Math.atan2(yr-yl,width*.84);
        const y=Math.max((yf+yb)/2,(yl+yr)/2);
        obj.position.set(o.x,y,o.z);
        e.set(pitch,o.yaw,roll);obj.quaternion.setFromEuler(e);
    }
    function place(){
        tractor.visible=true;trailer.visible=true;
        settle(tractor,st.tractor,T.len,T.width);settle(trailer,st.trailer,P.len,P.width);
    }
    place();

    // ---------- столкновения: стоящие трактор и прицеп твёрдые ----------
    let driving=false;
    collision?.add((x0,z0,x1,z1,out)=>{
        if(driving)return;   // за рулём сам трактор себе не мешает
        for(const [o,l,w] of [[st.tractor,T.len,T.width],[st.trailer,P.len,P.width]]){
            if(o.x+3<x0||o.x-3>x1||o.z+3<z0||o.z-3>z1)continue;
            out.push({x:o.x,z:o.z,hw:w/2,hd:l/2,rot:o.yaw});
        }
    });
    // Свободно ли место для машины: проверяем три круга вдоль корпуса.
    function clear(o,len,width){
        for(const k of [-.3,0,.3]){
            const f=fwd(o.yaw,len*k);
            const x=o.x+f.x,z=o.z+f.z;
            if(Math.abs(x)>limit||Math.abs(z)>limit)return false;
            if(collision&&!collision.free(x,z,width*.42))return false;
        }
        const nose=fwd(o.yaw,len*.5);
        if(wet(o.x+nose.x,o.z+nose.z)||wet(o.x-nose.x,o.z-nose.z))return false;
        return true;
    }

    // ---------- езда ----------
    const car={v:0,steer:0,hitched:!!st.trailer.hitched};
    function hitchPoint(){const h=fwd(st.tractor.yaw,T.hitch);return {x:st.tractor.x+h.x,z:st.tractor.z+h.z};}
    function tonguePoint(){const h=fwd(st.trailer.yaw,P.tongue);return {x:st.trailer.x+h.x,z:st.trailer.z+h.z};}
    // Прицеп тянется за сцепкой: дышло всегда упирается в сцепку трактора.
    function towTrailer(){
        const h=hitchPoint();
        let dx=h.x-st.trailer.x,dz=h.z-st.trailer.z;const d=Math.hypot(dx,dz)||1;
        st.trailer.x=h.x-dx/d*P.tongue;st.trailer.z=h.z-dz/d*P.tongue;
        st.trailer.yaw=Math.atan2(dx,dz);
    }
    if(car.hitched)towTrailer();   // после перезагрузки прицеп снова стоит за сцепкой
    let bumpTold=0,clock=0,wetTold=0;
    function drive(dt,throttle,steerIn){
        const o=st.tractor;
        throttle=Math.max(-1,Math.min(1,throttle));steerIn=Math.max(-1,Math.min(1,steerIn));
        // Газ / тормоз / задний ход.
        const want=throttle>0?throttle*R.maxSpeed:throttle<0?throttle*R.reverseSpeed:0;
        const braking=Math.sign(want)!==Math.sign(car.v)&&Math.abs(car.v)>.05;
        const rate=braking?7:want===0?3.2:2.6;
        const dv=want-car.v;car.v+=Math.sign(dv)*Math.min(Math.abs(dv),rate*dt);
        // Руль поворачивается плавно.
        car.steer+=(steerIn*.62-car.steer)*Math.min(1,dt*5);
        if(Math.abs(car.v)<.01)return {dx:0,dz:0};
        // Вправо: yaw уменьшается (см. side()).
        const yawRate=-car.v/(1.9*TK)*Math.tan(car.steer);
        const next={x:o.x+Math.sin(o.yaw)*car.v*dt,z:o.z+Math.cos(o.yaw)*car.v*dt,yaw:o.yaw+yawRate*dt};
        if(!clear(next,T.len,T.width)){
            const nose=fwd(next.yaw,T.len*.5*Math.sign(car.v));
            const now=performance.now();
            if(wet(next.x+nose.x,next.z+nose.z)){if(now-wetTold>4000){wetTold=now;message('Тракторы не плавают: дальше река.');}}
            else if(now-bumpTold>3000){bumpTold=now;message('Впереди препятствие. Сдай назад или поверни.');}
            car.v=0;return {dx:0,dz:0};
        }
        const old={...st.trailer};
        const ox=o.x,oz=o.z;
        Object.assign(o,next);
        if(car.hitched){
            towTrailer();
            if(!clear(st.trailer,P.len,P.width*.8)&&clear(old,P.len,P.width*.8)){
                // Прицеп упёрся: откатываемся назад.
                o.x=ox;o.z=oz;o.yaw=next.yaw-yawRate*dt;Object.assign(st.trailer,old);car.v=0;
                const now=performance.now();if(now-bumpTold>3000){bumpTold=now;message('Прицеп за что-то зацепился. Поверни или сдай назад.');}
                return {dx:0,dz:0};
            }
        }
        return {dx:o.x-ox,dz:o.z-oz};
    }

    // ---------- кнопки и окно ----------
    const css=document.createElement('style');css.textContent=`
#tractor-bar{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 132px);z-index:6;display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:94vw}
#tractor-bar[hidden]{display:none}
#tractor-bar button{border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:#fbfaf3;color:#24302a;font:700 15px var(--ui-font,system-ui);box-shadow:0 3px 12px #0004;white-space:nowrap}
#tractor-bar button.main{background:#2f7a52;color:#fff}
body.driving #land-act{display:none}
#tractor-speed{position:fixed;left:50%;transform:translateX(-50%);bottom:max(12px,env(safe-area-inset-bottom));z-index:6;background:#203b32dc;color:#fff;border-radius:12px;padding:6px 12px;font:700 14px var(--ui-font,system-ui);pointer-events:none;white-space:nowrap}
/* Управление трактором пальцами: руль слева, педали справа (как в играх-гонках).
   Кнопки можно жать одновременно (газ + поворот). Размер растёт на планшете. */
body.driving #pad{display:none}
#tractor-drive{--k:clamp(62px,12vmin,96px);position:fixed;inset:auto 0 0 0;z-index:6;pointer-events:none;
 -webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
#tractor-drive[hidden]{display:none}
#tractor-drive button{position:absolute;pointer-events:auto;touch-action:none;border:3px solid #fffc;color:#fff;
 font:800 calc(var(--k)*.2) var(--ui-font,system-ui);display:grid;place-items:center;padding:0;box-shadow:0 4px 14px #0005;
 background:#213b36b0;-webkit-tap-highlight-color:transparent}
#tractor-drive button.on{background:#2f7a52;transform:scale(.94)}
#tractor-drive .steer{width:var(--k);height:var(--k);border-radius:50%;font-size:calc(var(--k)*.42);
 bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px)}
#tractor-drive .left{left:max(14px,env(safe-area-inset-left))}
#tractor-drive .right{left:calc(max(14px,env(safe-area-inset-left)) + var(--k) + 14px)}
#tractor-drive .gas{right:max(14px,env(safe-area-inset-right));bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px);
 width:calc(var(--k)*1.05);height:calc(var(--k)*1.55);border-radius:18px;background:#2f6f4fc8}
#tractor-drive .brake{right:calc(max(14px,env(safe-area-inset-right)) + var(--k)*1.05 + 12px);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px);
 width:var(--k);height:calc(var(--k)*1.1);border-radius:18px;background:#8a3a2bc0;line-height:1.1;text-align:center}
#tractor-drive .gas.on{background:#3fa06b}#tractor-drive .brake.on{background:#b5523f}
#tractor-drive small{display:block;font-size:calc(var(--k)*.15);font-weight:700;opacity:.9}
body.driving #hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 58px + var(--tk,96px)*1.6 + 12px)}
@media(max-height:460px){body.driving #hint{bottom:calc(max(12px,env(safe-area-inset-bottom)) + 44px);max-width:44vw}}
#tractor-speed[hidden]{display:none}
#tractor-dialog{border:0;border-radius:16px;padding:0;width:min(420px,94vw);background:#fbfaf3;color:#24302a}
#tractor-dialog::backdrop{background:#14231bcc}
#tractor-dialog header{position:static!important;display:flex;align-items:center;gap:8px;padding:12px 12px 6px 16px;background:none!important;box-shadow:none!important}
#tractor-dialog h2{margin:0;font-size:19px;flex:1}
#tractor-dialog header button{width:40px;height:40px;padding:0;border-radius:50%;font-size:22px;background:#eef1e8;border:0;color:#24302a}
#tractor-dialog .td-body{padding:4px 16px 16px;display:flex;flex-direction:column;gap:10px;font-size:15px;line-height:1.4}
#tractor-dialog p{margin:0}#tractor-dialog small{color:#6b776d}
#tractor-dialog .td-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #dfe3d6;font:600 14px var(--ui-font,system-ui);color:#24302a;text-align:left;width:100%}
#tractor-dialog .td-row b{font-size:26px}#tractor-dialog .td-row span{flex:1}#tractor-dialog .td-row span small{display:block;font-weight:500}
#tractor-dialog .td-row i{font-style:normal;font-weight:800;color:#8a6d1f;white-space:nowrap}
#tractor-dialog button.td-row:disabled{opacity:.5}`;
    document.head.append(css);
    const bar=document.createElement('div');bar.id='tractor-bar';bar.hidden=true;document.body.append(bar);
    const speedo=document.createElement('div');speedo.id='tractor-speed';speedo.hidden=true;document.body.append(speedo);
    // Кнопки езды для телефона и планшета. Держишь — работает, отпустил — перестаёт.
    const pedals={gas:false,brake:false,left:false,right:false};
    const drivePad=document.createElement('div');drivePad.id='tractor-drive';drivePad.hidden=true;
    drivePad.innerHTML='<button type="button" class="steer left" data-k="left" aria-label="Руль влево">◀</button>'+
        '<button type="button" class="steer right" data-k="right" aria-label="Руль вправо">▶</button>'+
        '<button type="button" class="brake" data-k="brake" aria-label="Тормоз и задний ход">Тормоз<small>и назад</small></button>'+
        '<button type="button" class="gas" data-k="gas" aria-label="Газ">Газ<small>▲</small></button>';
    document.body.append(drivePad);
    for(const b of drivePad.querySelectorAll('button')){
        const k=b.dataset.k;
        const set=(on,ev)=>{pedals[k]=on;b.classList.toggle('on',on);if(ev){ev.preventDefault();ev.stopPropagation();}};
        b.addEventListener('pointerdown',ev=>{try{b.setPointerCapture(ev.pointerId);}catch{}set(true,ev);});
        for(const t of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(t,ev=>set(false,ev));
        b.addEventListener('contextmenu',ev=>ev.preventDefault());
    }
    function releasePedals(){for(const k in pedals)pedals[k]=false;drivePad.querySelectorAll('.on').forEach(b=>b.classList.remove('on'));}
    const dlg=document.createElement('dialog');dlg.id='tractor-dialog';dlg.setAttribute('aria-label','Сельхозтехника');document.body.append(dlg);
    dlg.addEventListener('click',ev=>{if(ev.target===dlg)dlg.close();});
    const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
    function openShop(){
        dlg.innerHTML='<header><h2>🚜 Сельхозтехника</h2><button type="button" aria-label="Закрыть">×</button></header><div class="td-body"></div>';
        dlg.querySelector('header button').onclick=()=>dlg.close();
        const body=dlg.querySelector('.td-body');
        body.append(el('p',null,'Настоящий старый трактор и прицеп к нему. На тракторе можно ездить, а в прицепе — вывозить мусор на свалку за городом.'));
        const row=(emoji,name,note,price,owned,buy)=>{
            const b=el('button','td-row');b.type='button';
            b.append(el('b',null,emoji));const t=el('span',null,name);t.append(el('small',null,note));b.append(t);
            b.append(el('i',null,owned?'уже твой':'₵ '+price));
            b.disabled=owned||coins()<price;
            b.onclick=()=>{
                if(owned)return;
                if(!pay(price)){message('Не хватает ₵ '+Math.max(0,price-coins())+'.');return;}
                buy();save();react?.('smile');openShop();render(true);
            };
            body.append(b);
        };
        row('🚜','Трактор','садись и катайся по округе',R.tractorPrice,st.tractor.owned,()=>{st.tractor.owned=true;message('Трактор твой! Нажми «Сесть в трактор».');});
        row('🛒','Прицеп','возить мусор на свалку (до '+R.capacity+' штук), ₵ 4 за штуку',R.trailerPrice,st.trailer.owned,()=>{st.trailer.owned=true;message(st.tractor.owned?'Прицеп твой! Сядь в трактор и подъедь задом к прицепу.':'Прицеп твой! Без трактора его не сдвинуть.');});
        if(coins()<Math.min(st.tractor.owned?Infinity:R.tractorPrice,st.trailer.owned?Infinity:R.trailerPrice))
            body.append(el('small',null,'Не хватает монет. Заработать можно на доске объявлений в городе, черникой в лесу или уборкой мусора.'));
        if(!dlg.open)dlg.showModal();
    }
    let actions=[],lastKey='';
    function setActions(list){
        const key=list.map(a=>a.label).join('|');
        actions=list;
        if(key===lastKey)return;lastKey=key;
        bar.innerHTML='';
        for(const a of list){const b=el('button',a.main?'main':'',a.label);b.type='button';b.onclick=()=>{const cur=actions.find(x=>x.label===a.label);cur?.run();};bar.append(b);}
        bar.hidden=!list.length;
    }

    // Сесть / выйти.
    let api=null,resident=null,exitAt=null;
    function enter(){
        if(!st.tractor.owned||driving)return;
        driving=true;car.v=0;car.steer=0;document.body.classList.add('driving');releasePedals();drivePad.hidden=false;
        engine.start();
        message('Поехали! Справа педали: держи «Газ», чтобы ехать, и «Тормоз», чтобы остановиться или ехать назад. Слева руль ◀ ▶.'+(st.trailer.owned&&!car.hitched?' Подъедь задом к прицепу, чтобы прицепить.':''));
        render(true);
    }
    function exit(){
        if(!driving)return;
        const o=st.tractor;
        // Слезаем слева, если там свободно, иначе справа, сзади или спереди.
        const spots=[side(o.yaw,-1.6),side(o.yaw,1.6),fwd(o.yaw,-2.9),fwd(o.yaw,2.9)];
        exitAt=null;
        for(const s of spots){const x=o.x+s.x,z=o.z+s.z;if(!wet(x,z)&&(!collision||collision.free(x,z,.3))){exitAt={x,z};break;}}
        if(!exitAt){message('Здесь негде слезть. Отъедь на свободное место.');return;}
        driving=false;car.v=0;document.body.classList.remove('driving');engine.stop();releasePedals();drivePad.hidden=true;
        st.trailer.hitched=car.hitched;save();render(true);
        return exitAt;
    }
    function hitch(){
        if(!driving||car.hitched)return;
        car.hitched=true;st.trailer.hitched=true;towTrailer();save();
        message('Прицеп прицеплен. Проезжай мимо мусора у дорог — он сам грузится в прицеп. Разгрузка на свалке у дороги на «Ольховая слобода».');
    }
    function unhitch(){if(!car.hitched)return;car.hitched=false;st.trailer.hitched=false;save();message('Прицеп отцеплен.');}
    function pourBag(){
        const room=R.capacity-st.load.length;if(room<=0){message('Прицеп полный. Вези на свалку.');return;}
        const b=litter?.takeBag?.()||[];
        st.load.push(...b.slice(0,room));save();showCargo();
        message('Мешок высыпан в прицеп · в прицепе '+st.load.length+'/'+R.capacity+'.');
    }

    // ---------- что показывать на кнопках ----------
    function near(p,o,r){return Math.hypot(p.x-o.x,p.z-o.z)<r;}
    function render(force){
        if(force)lastKey='#';
        const p=resident?.position;if(!p)return;
        const list=[];
        if(driving){
            list.push({label:'⬅ Выйти из трактора',run:()=>api.onExit?.(exit())});
            if(st.trailer.owned&&!car.hitched){
                const h=hitchPoint(),t=tonguePoint();
                if(Math.hypot(h.x-t.x,h.z-t.z)<2.5)list.push({label:'🔗 Прицепить прицеп',main:true,run:hitch});
            }
            if(car.hitched&&Math.abs(car.v)<.3)list.push({label:'Отцепить прицеп',run:unhitch});
        }else{
            const atDealer=near(p,D,7);
            if(near(p,st.tractor,3.8)&&st.tractor.owned)list.push({label:'🚜 Сесть в трактор',main:true,run:enter});
            if(st.trailer.owned&&(litter?.bag||0)>0&&near(p,st.trailer,3.5))list.push({label:'🗑 Высыпать мешок в прицеп',run:pourBag});
            if(atDealer&&(!st.tractor.owned||!st.trailer.owned))list.push({label:'🛒 Сельхозтехника',run:openShop});
        }
        setActions(list);
    }

    // ---------- звук мотора (синтез, без файлов) ----------
    const engine=(()=>{
        let ctx=null,osc=null,osc2=null,gain=null,filter=null;
        return {
            start(){
                try{
                    ctx=ctx||new (globalThis.AudioContext||globalThis.webkitAudioContext)();ctx.resume?.();
                    gain=ctx.createGain();gain.gain.value=0;filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=320;
                    osc=ctx.createOscillator();osc.type='sawtooth';osc2=ctx.createOscillator();osc2.type='square';
                    osc.connect(filter);osc2.connect(filter);filter.connect(gain);gain.connect(ctx.destination);
                    osc.start();osc2.start();gain.gain.setTargetAtTime(.05,ctx.currentTime,.3);
                }catch{}
            },
            set(load){if(!osc)return;const t=ctx.currentTime;osc.frequency.setTargetAtTime(32+load*30,t,.15);osc2.frequency.setTargetAtTime(16+load*15,t,.15);gain.gain.setTargetAtTime(.035+load*.03,t,.2);},
            stop(){if(!osc)return;const o1=osc,o2=osc2,g=gain;g.gain.setTargetAtTime(0,ctx.currentTime,.15);setTimeout(()=>{try{o1.stop();o2.stop();g.disconnect();}catch{}},700);osc=osc2=gain=null;}
        };
    })();

    // ---------- каждый кадр ----------
    let grabTold=0;
    function update(dt,res,input){
        resident=res;
        clock+=dt;
        let moved={dx:0,dz:0};
        if(driving){
            // Педали и руль на экране + джойстик/клавиши (W A S D, стрелки) на компьютере.
            const throttle=(pedals.gas?1:0)-(pedals.brake?1:0)+input.forward;
            const steer=(pedals.right?1:0)-(pedals.left?1:0)+input.right;
            moved=drive(dt,throttle,steer);
            engine.set(Math.min(1,Math.abs(car.v)/R.maxSpeed));
            speedo.hidden=false;speedo.textContent='🚜 '+Math.round(Math.abs(car.v)*3.6)+' км/ч'+(car.hitched?' · прицеп '+st.load.length+'/'+R.capacity:'');
            // Мусор у дороги грузится в прицеп сам.
            if(car.hitched&&litter?.grabNear&&st.load.length<R.capacity){
                const got=[...litter.grabNear(st.tractor.x,st.tractor.z,3,R.capacity-st.load.length),
                    ...litter.grabNear(st.trailer.x,st.trailer.z,3,R.capacity-st.load.length)];
                if(got.length){st.load.push(...got);save();showCargo();message('В прицеп: +'+got.length+' · всего '+st.load.length+'/'+R.capacity+(st.load.length>=R.capacity?'. Прицеп полный, вези на свалку!':''));}
            }
            // Свалка: прицеп разгружается.
            if(car.hitched&&st.load.length&&litter?.dump){
                const d=litter.dump,g=litter.gate?.();
                const atDump=Math.hypot(st.trailer.x-d.x,st.trailer.z-d.z)<Math.max(d.w,d.d)/2+1||(g&&Math.hypot(st.trailer.x-g.x,st.trailer.z-g.z)<4);
                if(atDump&&Math.abs(car.v)<2.5){const n=st.load.length;if(litter.deliverLoad(n)){st.load=[];save();showCargo();}}
            }
            if(clock>1){clock=0;save();}
        }else speedo.hidden=true;
        if(clock>.25||driving){if(!driving)clock=0;render();}
        place();
        return moved;
    }
    // Где сидит житель: сиденье трактора в мире.
    const seatV=new THREE.Vector3();
    function seat(){
        seatV.set(T.seat.x,T.seat.y,T.seat.z);tractor.localToWorld(seatV);
        return {x:seatV.x,z:seatV.z,y:seatV.y,yaw:st.tractor.yaw,pitch:tractor.rotation.x};
    }
    // Нажали на трактор/прицеп/табличку пешком — то же, что кнопка.
    function tap(ray){
        if(driving)return false;
        const hit=ray.intersectObjects([tractor,trailer,sign],true)[0];
        if(!hit||hit.distance>40)return false;
        let o=hit.object;while(o&&!o.userData.vehicle&&o!==sign)o=o.parent;
        const p=resident?.position;
        if(o===sign||!st.tractor.owned&&o===tractor||!st.trailer.owned&&o===trailer){openShop();return true;}
        if(o===tractor){
            if(p&&near(p,st.tractor,3.8)){enter();return true;}
            api.walkTo?.(st.tractor.x+side(st.tractor.yaw,-1.7).x,st.tractor.z+side(st.tractor.yaw,-1.7).z);
            message('Подойди к трактору и нажми «Сесть в трактор».');return true;
        }
        if(o===trailer){message(st.load.length?'В прицепе '+st.load.length+' из '+R.capacity+'. Вези на свалку за городом.':'Прицеп пустой. Прицепи его к трактору.');return true;}
        return false;
    }
    api={update,seat,tap,enter,exit,openShop,
        get driving(){return driving;},get speed(){return car.v;},get hitched(){return car.hitched;},
        get state(){return st;},rules:R,objects:{tractor,trailer,sign},
        // для проверки: поместится ли трактор, высота земли
        fits:(x,z,yaw)=>clear({x,z,yaw},T.len,T.width),heightAt:ground,
        // для проверки: поставить трактор (и прицеп за ним) в точку
        put(x,z,yaw){st.tractor.x=x;st.tractor.z=z;st.tractor.yaw=yaw;if(car.hitched)towTrailer();save();place();}};
    return api;
}
