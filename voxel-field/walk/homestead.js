'use strict';

// Свой участок для каждого игрока.
//
// Долина у реки поделена на 12 участков (4 столбца × 3 ряда). Новый игрок сначала
// выбирает, где жить: игра поднимает камеру над долиной, на земле видны границы
// участков, над каждым — подпись: свободен, занят (ник хозяина) или участок друга.
// Первый участок бесплатный. Потом соседние можно докупить у таблички «Продаётся»
// (land.js), всего не больше 4.
// Кнопка «Рядом с другом» показывает свободные участки, которые граничат с участком друга.
//
// Кто где живёт, хранится на сервере (таблица home_plots, supabase/home-plots.sql):
// два игрока не могут взять одно место. Без аккаунта (или пока таблицы нет)
// выбор хранится только на этом устройстве.
//
// На каждом участке есть площадка под дом: земля там плавно выровнена (shapeHomePlots),
// но не идеально ровно — остаются лёгкие холмики. Там же игрок появляется в игре.

const homePlotRules=Object.freeze({
    maxPlots:4,
    pad:6,          // половина стороны площадки под дом, м (площадка 12 × 12 м)
    blend:12,       // за сколько метров площадка плавно переходит в обычный склон
    slope:.05,      // самый большой уклон, который остаётся на площадке (5 см на метр)
    keepBumps:.35,  // какая доля холмиков остаётся на площадке…
    bump:.35,       // …но не выше 35 см
    dryMargin:1.4,  // площадка не ближе к воде: не ниже уровня реки + столько метров
});
// Здесь все появлялись до участков и могли построить дом.
const oldSpawn=Object.freeze({x:0,z:37,r:11});
const homePlotNames=[
    ['Западный луг','Сосновая опушка','Липовая аллея','Речной берег'],
    ['Дальний склон','Южный сад','Тихая заводь','Ивовый берег'],
    ['Старый лес','Холм у ручья','Нижний берег','Заречье'],
];
// Сетка участков. Границы — целые метры, клетки x0..x1, z0..z1 включительно.
function homePlotGrid(world){
    const X=[world.x,-50,-25,8,world.x+world.width-1],Z=[world.z,52,86,world.z+world.depth-1];
    const lots=[];
    for(let r=0;r<3;r++)for(let c=0;c<4;c++){
        const x0=X[c],x1=c<3?X[c+1]-1:X[4],z0=Z[r],z1=r<2?Z[r+1]-1:Z[3];
        lots.push({id:'home-'+c+'-'+r,c,r,name:homePlotNames[r][c],x0,x1,z0,z1,w:x1-x0+1,d:z1-z0+1});
    }
    return lots;
}

// Площадки под дом. Вызывается один раз после shapeMeadow/softenBanks, до того как
// построены земля, деревья и всё остальное: правит world.heights (в полуметрах).
function shapeHomePlots(world){
    const R=homePlotRules,W=world.width,h=world.heights;
    const metres=(i,j)=>.5+.5*h[j*W+i];
    const cell=(x,z)=>[Math.round(x-world.x+.5),Math.round(z-world.z+.5)];
    const at=(x,z)=>{const [i,j]=cell(x,z);return i<0||j<0||i>=W||j>=world.depth?NaN:metres(i,j);};
    const wetLine=riverLevel+R.dryMargin;
    const plants=Array.isArray(world.plants)?world.plants:[];
    const blocking=t=>/^(forest_|wild_rock|wild_berry)/.test(t[2]);
    const bigPlants=plants.filter(blocking);
    const pads=[];
    for(const l of homePlotGrid(world)){
        // Ищем внутри участка сухой квадрат 12 × 12 м с самым маленьким перепадом высот.
        let best=null;
        const m=R.pad+2;
        for(let cz=l.z0+m;cz<=l.z1-m;cz+=2)for(let cx=l.x0+m;cx<=l.x1-m;cx+=2){
            let lo=Infinity,hi=-Infinity,ok=true;
            for(let dz=-R.pad-2;dz<=R.pad+2&&ok;dz+=2)for(let dx=-R.pad-2;dx<=R.pad+2;dx+=2){
                const v=at(cx+dx,cz+dz);if(!(v>wetLine)){ok=false;break;}
                lo=Math.min(lo,v);hi=Math.max(hi,v);
            }
            if(!ok)continue;
            // Деревья на площадке потом убираем, но лучше выбрать место, где их меньше.
            let trees=0;for(const t of bigPlants)if(Math.abs(t[0]-cx)<=R.pad&&Math.abs(t[1]-cz)<=R.pad)trees++;
            // При равном перепаде ближе к середине участка.
            const score=hi-lo+.25*trees+.02*Math.hypot(cx-(l.x0+l.x1)/2,cz-(l.z0+l.z1)/2);
            if(!best||score<best.score)best={x:cx,z:cz,score};
        }
        if(!best)continue;
        // Плоскость, которая лучше всего ложится на площадку (метод наименьших квадратов).
        let n=0,sx=0,sz=0,sh=0,sxx=0,szz=0,sxh=0,szh=0;
        for(let dz=-R.pad;dz<=R.pad;dz++)for(let dx=-R.pad;dx<=R.pad;dx++){
            const v=at(best.x+dx,best.z+dz);n++;sx+=dx;sz+=dz;sh+=v;sxx+=dx*dx;szz+=dz*dz;sxh+=dx*v;szh+=dz*v;
        }
        const a=sh/n,bx=(sxh-sx*a)/sxx,bz=(szh-sz*a)/szz;
        // Уклон уменьшаем до R.slope, но не меняем направление.
        const g=Math.hypot(bx,bz),k=g>R.slope?R.slope/g:1;
        pads.push({lot:l,x:best.x,z:best.z,a,bx,bz,k});
    }
    // Каждая площадка тянет землю к своей высоте; где площадки рядом, их влияние делится.
    const sumW=new Float32Array(h.length),sumT=new Float32Array(h.length),cover=new Float32Array(h.length);
    for(const p of pads){
        const reach=R.pad+R.blend;
        for(let z=p.z-reach;z<=p.z+reach;z++)for(let x=p.x-reach;x<=p.x+reach;x++){
            const [i,j]=cell(x,z);if(i<0||j<0||i>=W||j>=world.depth)continue;
            const dx=x-p.x,dz=z-p.z;
            // 1 на площадке, плавно до 0 к краю полосы перехода.
            const out=Math.max(0,Math.max(Math.abs(dx),Math.abs(dz))-R.pad)/R.blend;
            let w=1-Math.min(1,out);w=w*w*(3-2*w);
            const v=metres(i,j);
            // У воды землю не трогаем: берег и русло остаются как есть.
            w*=Math.min(1,Math.max(0,(v-riverLevel-.8)/1.5));
            // Старое место появления: тут игроки уже строили дома — землю под ними не двигаем.
            const old=Math.min(1,Math.max(0,(Math.hypot(x-oldSpawn.x,z-oldSpawn.z)-oldSpawn.r)/6));w*=old*old*(3-2*old);
            if(w<=0)continue;
            const plane=p.a+p.bx*dx+p.bz*dz,soft=p.a+(p.bx*dx+p.bz*dz)*p.k;
            // Холмики остаются, но не выше R.bump: площадка неровная, но удобная.
            const bump=R.bump*Math.tanh((v-plane)*R.keepBumps/R.bump);
            // Сама площадка важнее чужой полосы перехода: её высоту ничто не перебивает.
            const k=j*W+i,pull=out===0?w*20:w;
            cover[k]=Math.min(1,cover[k]+w);sumW[k]+=pull;sumT[k]+=pull*(soft+bump);
        }
    }
    const next=Float32Array.from(h);
    for(let k=0;k<h.length;k++){
        if(!sumW[k])continue;
        const v=.5+.5*h[k],c=cover[k];
        next[k]=(v+c*(sumT[k]/sumW[k]-v)-.5)*2;
    }
    for(let k=0;k<h.length;k++)h[k]=next[k];
    // Площадка под дом расчищена: деревья, камни и кусты черники с неё убираем (трава и цветы остаются).
    if(plants.length){
        const clear=t=>blocking(t)&&pads.some(p=>Math.abs(t[0]-p.x)<=R.pad+1&&Math.abs(t[1]-p.z)<=R.pad+1);
        world.plants=plants.filter(t=>!clear(t));
    }
    world.homePads=Object.fromEntries(pads.map(p=>[p.lot.id,{x:p.x,z:p.z}]));
    return world.homePads;
}

// Кто какой участок занял. Работает и без сети (тогда всё в localStorage).
function createHomestead({world}){
    const storage='riverside.walk.homeplot.v1';
    const lots=homePlotGrid(world),byId=new Map(lots.map(l=>[l.id,l]));
    const params=new URLSearchParams(location.search);
    const room=(params.get('room')||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';
    const acc=typeof Account!=='undefined'?Account:null;
    let server=!!(acc&&acc.client&&acc.signedIn);
    const owners=new Map();   // plot → {uid,nick}
    let local=[],homeId=null;
    try{const d=JSON.parse(localStorage.getItem(storage)||'{}');local=d.mine||[];homeId=d.home||null;}catch{}
    local=local.filter(id=>byId.has(id));
    const listeners=new Set();
    const changed=()=>{for(const f of listeners)try{f();}catch(e){console.warn(e);}};
    let loaded=!server;
    const me=()=>acc?.id||null;
    function mine(){
        if(!server)return new Set(local);
        const s=new Set();for(const [id,o] of owners)if(o.uid===me())s.add(id);return s;
    }
    const neighbours=(a,b)=>Math.abs(a.c-b.c)+Math.abs(a.r-b.r)===1;
    function ownerOf(id){const o=owners.get(id);return o&&o.uid!==me()?o:null;}
    const taken=id=>!!ownerOf(id)||mine().has(id);
    function saveLocal(){try{localStorage.setItem(storage,JSON.stringify({mine:local,home:homeId}));}catch{}}
    async function load(){
        if(!server){loaded=true;return;}
        const {data,error}=await acc.client.rpc('home_plot_list',{p_room:room});
        if(error){
            // Таблицы ещё нет (SQL не вставлен) — играем с выбором на этом устройстве.
            if(error.code==='PGRST202'||error.code==='42883'||error.code==='42P01'||/does not exist|schema cache/i.test(error.message||'')){
                console.warn('homestead: участки только на этом устройстве',error.message);
                server=false;loaded=true;changed();return;
            }
            // Иначе это сбой связи: не решаем, что участка нет, а спросим ещё раз.
            throw new Error(error.message||'нет связи');
        }
        owners.clear();
        for(const r of data||[])if(byId.has(r.plot))owners.set(r.plot,{uid:r.owner,nick:r.nick||'?'});
        loaded=true;changed();
    }
    async function claim(id){
        const l=byId.get(id);if(!l)return {ok:false,why:'Нет такого участка.'};
        const have=mine();
        if(have.has(id))return {ok:true};
        // Первый участок — «дом»: здесь игрок появляется, даже когда докупит соседние.
        const first=!have.size;
        if(taken(id))return {ok:false,why:'Этот участок уже занят.'};
        if(have.size>=homePlotRules.maxPlots)return {ok:false,why:'Больше '+homePlotRules.maxPlots+' участков взять нельзя.'};
        if(have.size&&![...have].some(o=>neighbours(byId.get(o),l)))return {ok:false,why:'Докупать можно только соседний участок.'};
        if(!server){local.push(id);if(first)homeId=id;saveLocal();changed();return {ok:true};}
        const {data,error}=await acc.client.rpc('claim_home_plot',{p_room:room,p_plot:id});
        if(data&&first){homeId=id;saveLocal();}
        await load();
        if(error)return {ok:false,why:error.message};
        return data?{ok:true}:{ok:false,why:'Этот участок только что занял другой игрок.'};
    }
    // Старое сохранение без сети: участки, где уже что-то построено, остаются твоими.
    function grantLocal(ids){
        if(server)return;
        let added=false;for(const id of ids)if(byId.has(id)&&!local.includes(id)){local.push(id);added=true;}
        if(added){saveLocal();changed();}
    }
    function spawn(){
        const have=[...mine()];if(!have.length)return null;
        const id=have.includes(homeId)?homeId:have.sort()[0],pad=world.homePads?.[id],l=byId.get(id);
        return pad?{x:pad.x,z:pad.z}:{x:Math.round((l.x0+l.x1)/2),z:Math.round((l.z0+l.z1)/2)};
    }
    // Свободные участки рядом с участками друзей.
    function nearFriends(friendIds){
        const out=new Map();
        for(const [id,o] of owners){
            if(!friendIds?.has(o.uid))continue;
            const l=byId.get(id);
            for(const n of lots)if(neighbours(l,n)&&!taken(n.id))out.set(n.id,o.nick);
        }
        return out;
    }
    // Первый ответ сервера: при сбое связи спрашиваем ещё 3 раза. Если связи так и нет,
    // loaded остаётся false — игра не предлагает выбрать новый участок, а ждёт ответа.
    const ready=(async()=>{
        for(const wait of [0,1500,4000,8000]){
            if(wait)await new Promise(r=>setTimeout(r,wait));
            try{await load();return;}catch(e){console.warn('homestead: нет ответа сервера',e.message);}
        }
    })();
    // Пока игра открыта, раз в минуту (а пока нет первого ответа — раз в 15 с) узнаём, кто ещё поселился.
    setInterval(()=>{if(server&&!document.hidden&&loaded)load().catch(()=>{});},60000);
    setInterval(()=>{if(server&&!loaded&&!document.hidden)load().catch(()=>{});},15000);
    return {lots,byId,room,ready,load,claim,grantLocal,spawn,nearFriends,neighbours,ownerOf,taken,
        get mine(){return mine();},get loaded(){return loaded;},get server(){return server;},
        get canClaim(){return !!(acc&&acc.signedIn);},
        onChange(f){listeners.add(f);return ()=>listeners.delete(f);}};
}

// Окно «Где ты будешь жить?»: камера над долиной, границы участков на земле и подписи.
function createHomePicker(THREE,scene,{homestead,world,ground,message,go,friendIds}){
    const H=homestead,lots=H.lots;
    const css=document.createElement('style');css.textContent=`
#home-pick{position:fixed;inset:0;z-index:20;pointer-events:none;font-family:system-ui}
#home-pick[hidden]{display:none}
body.home-picking :is(#hint,#district-chip,#net-badge,#land-act,#mood-bubble){display:none!important}
#home-pick .hp-top{pointer-events:auto;position:absolute;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top));
 width:min(560px,94vw);box-sizing:border-box;padding:10px 14px;border-radius:14px;background:#fbfaf3f0;color:#24302a;box-shadow:0 3px 12px #0004;text-align:center}
#home-pick .hp-top h2{margin:0 0 2px;font-size:18px}#home-pick .hp-top p{margin:0;font-size:13px;color:#4d5a50;line-height:1.35}
#home-pick .hp-top .hp-tabs{display:flex;gap:6px;justify-content:center;margin-top:8px;flex-wrap:wrap}
#home-pick button{font:600 13px system-ui;border-radius:999px;border:1px solid #cfd6c6;background:#eef1e8;color:#24302a;min-height:34px;padding:4px 12px;cursor:pointer}
#home-pick button[aria-pressed=true]{background:#2f6f4f;color:#fff;border-color:#2f6f4f}
#home-pick .hp-tags{position:absolute;inset:0}
#home-pick .hp-tags button{pointer-events:auto;font-size:12px!important;min-height:0!important;position:absolute;transform:translate(-50%,-50%);white-space:nowrap;box-shadow:0 2px 6px #0004;border:2px solid #fff;line-height:1.15;padding:5px 11px}
#home-pick .hp-tags button small{display:block;font-weight:500;font-size:11px}
#home-pick .hp-tags .free{background:#e9f6e4;color:#1f4d2c}
#home-pick .hp-tags .friend-near{background:#fff3c4;color:#5a4410}
#home-pick .hp-tags .taken{background:#e6e2dc;color:#6a625a;cursor:default}
#home-pick .hp-tags .friend{background:#2f8f4e;color:#fff;cursor:default}
#home-pick .hp-tags .mine{background:#2a6fdb;color:#fff}
#home-pick .hp-tags .sel{outline:3px solid #f6c544;outline-offset:1px}
#home-pick .hp-tags .dim{opacity:.45}
#home-pick .hp-bottom{pointer-events:auto;position:absolute;left:50%;transform:translateX(-50%);bottom:max(14px,env(safe-area-inset-bottom));
 width:min(480px,94vw);box-sizing:border-box;padding:12px 14px;border-radius:14px;background:#fbfaf3f2;color:#24302a;box-shadow:0 3px 12px #0004;display:flex;flex-direction:column;gap:8px}
#home-pick .hp-bottom p{margin:0;font-size:14px;line-height:1.35}
#home-pick .hp-bottom .hp-row{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
#home-pick .hp-go{background:#2f6f4f!important;color:#fff!important;border-color:#2f6f4f!important;font-size:15px!important;min-height:42px!important;padding:6px 18px!important}
#home-pick .hp-go:disabled{background:#b9c2b5!important;border-color:#b9c2b5!important}
@media (max-width:560px){#home-pick .hp-tags button small{display:none}#home-pick .hp-tags button{padding:3px 8px!important;font-size:11px!important}}
#home-pick small.hp-note{color:#6b776d;font-size:12px}`;
    document.head.append(css);
    const box=document.createElement('div');box.id='home-pick';box.hidden=true;
    box.innerHTML=`<div class="hp-top"><h2>🏡 Где ты будешь жить?</h2><p>Выбери свободный участок в долине у реки. Первый участок — бесплатно.</p><div class="hp-tabs"><button type="button" class="hp-all" aria-pressed="true">Все участки</button><button type="button" class="hp-friends" aria-pressed="false">👫 Рядом с другом</button></div></div>
<div class="hp-tags"></div><div class="hp-bottom"><p class="hp-info"></p><small class="hp-note" hidden></small><div class="hp-row"><button type="button" class="hp-later">Посмотрю сам</button><button type="button" class="hp-go" disabled>Поселиться здесь</button></div></div>`;
    document.body.append(box);
    const tags=box.querySelector('.hp-tags'),info=box.querySelector('.hp-info'),goBtn=box.querySelector('.hp-go'),note=box.querySelector('.hp-note');
    const allBtn=box.querySelector('.hp-all'),friendsBtn=box.querySelector('.hp-friends');
    let open=false,selected=null,friendMode=false,busy=false,blend=0;
    // Границы участков на земле: светлые линии чуть над травой.
    const lines=new THREE.Group();lines.visible=false;scene.add(lines);
    const lineMats={free:0x8fe39a,mine:0x5aa2ff,taken:0xbdb6ac,friend:0x2fbf62,'friend-near':0xffd34d};
    function lotLine(l,color){
        const pts=[],step=1;
        const add=(x,z)=>pts.push(new THREE.Vector3(x,ground(x,z)+.25,z));
        const x0=l.x0-.5,x1=l.x1+.5,z0=l.z0-.5,z1=l.z1+.5;
        for(let x=x0;x<x1;x+=step)add(x,z0);for(let z=z0;z<z1;z+=step)add(x1,z);
        for(let x=x1;x>x0;x-=step)add(x,z1);for(let z=z1;z>=z0;z-=step)add(x0,z);
        const g=new THREE.BufferGeometry().setFromPoints(pts);
        const m=new THREE.LineBasicMaterial({color,transparent:true,opacity:.95,depthTest:false});
        const line=new THREE.Line(g,m);line.renderOrder=10;return line;
    }
    function kind(l){
        if(H.mine.has(l.id))return 'mine';
        const o=H.ownerOf(l.id);
        if(o)return friendIds()?.has(o.uid)?'friend':'taken';
        if(friendMode&&H.nearFriends(friendIds()).has(l.id))return 'friend-near';
        return 'free';
    }
    const buttons=new Map();
    function paint(){
        lines.clear();tags.innerHTML='';buttons.clear();
        const near=H.nearFriends(friendIds());
        for(const l of lots){
            const k=kind(l),o=H.ownerOf(l.id);
            lines.add(lotLine(l,lineMats[k]));
            const b=document.createElement('button');b.type='button';b.className=k;
            const title=document.createElement('span');title.textContent=l.name;
            const sub=document.createElement('small');
            sub.textContent=k==='mine'?'твой участок':o?(k==='friend'?'друг: ':'занят: ')+o.nick:near.has(l.id)?'рядом с '+near.get(l.id):'свободен · '+l.w+'×'+l.d+' м';
            b.append(title,sub);
            if(friendMode&&k==='free')b.classList.add('dim');
            if(selected===l.id)b.classList.add('sel');
            b.onclick=()=>{if(k==='free'||k==='friend-near'){selected=l.id;paint();}};
            tags.append(b);buttons.set(l.id,b);
        }
        const l=selected&&H.byId.get(selected);
        if(l&&H.taken(l.id)){selected=null;}
        if(selected){
            info.textContent='Участок «'+l.name+'», '+l.w+' × '+l.d+' м. Здесь будет твой дом, огород и всё, что построишь.';
            goBtn.disabled=busy;goBtn.textContent=busy?'Минутку…':'Поселиться здесь';
        }else{
            const friendsHere=near.size;
            info.textContent=friendMode?(friendIds()?.size?(friendsHere?'Жёлтым отмечены свободные участки рядом с друзьями. Нажми на любой.':'Рядом с друзьями свободных участков нет. Выбери любой зелёный.'):'У тебя пока нет друзей в игре. Добавь их в окне друзей, а сейчас выбери любой свободный участок.'):
                'Нажми на зелёную подпись свободного участка. Синим — твой, серым — занятые.';
            goBtn.disabled=true;goBtn.textContent='Поселиться здесь';
        }
        note.hidden=H.server;
        note.textContent=H.canClaim?'Участок запомнится только на этом устройстве.':'Ты играешь без аккаунта: участок запомнится только на этом устройстве, и его может занять другой игрок.';
    }
    allBtn.onclick=()=>{friendMode=false;allBtn.setAttribute('aria-pressed','true');friendsBtn.setAttribute('aria-pressed','false');paint();};
    friendsBtn.onclick=()=>{friendMode=true;allBtn.setAttribute('aria-pressed','false');friendsBtn.setAttribute('aria-pressed','true');paint();};
    goBtn.onclick=async()=>{
        if(!selected||busy)return;
        busy=true;paint();
        const id=selected,res=await H.claim(id);busy=false;
        if(!res.ok){message?.(res.why||'Не получилось занять участок.');selected=null;paint();return;}
        const l=H.byId.get(id);close();
        const s=H.spawn();if(s)go(s.x,s.z);
        message?.('Участок «'+l.name+'» твой! Здесь можно копать, сажать и строить.');
    };
    box.querySelector('.hp-later').onclick=()=>close();
    // Пока своего участка нет, сверху висит кнопка, чтобы открыть выбор снова («Посмотрю сам»).
    const chip=document.createElement('button');chip.type='button';chip.id='home-pick-chip';chip.className='ui-chip ui-btn--primary';
    chip.textContent='🏡 Выбрать участок';chip.hidden=true;chip.onclick=()=>show();document.body.append(chip);
    const chipCss=document.createElement('style');chipCss.textContent=`#home-pick-chip{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 84px);z-index:6;
 min-height:38px;padding:6px 16px;border-radius:999px;border:0;background:#2f6f4f;color:#fff;font:700 14px system-ui;box-shadow:0 2px 8px #0004;cursor:pointer}
@media (max-width:560px){#home-pick-chip{left:10px;transform:none;top:calc(max(10px,env(safe-area-inset-top)) + 140px)}}
#home-pick-chip[hidden]{display:none!important}
body:is(.home-picking,.city-dev) #home-pick-chip{display:none!important}`;document.head.append(chipCss);
    function chipState(){chip.hidden=open||!H.loaded||H.mine.size>0;}
    H.onChange(chipState);
    let off=null;
    function show(){
        if(open)return;open=true;box.hidden=false;document.body.classList.add('home-picking');lines.visible=true;selected=null;
        off=H.onChange(paint);paint();chipState();H.load().catch(()=>{});
    }
    function close(){if(!open)return;open=false;box.hidden=true;document.body.classList.remove('home-picking');lines.visible=false;off?.();off=null;chipState();}
    // Камера над долиной. Вызывается каждый кадр после обычной камеры.
    const cx=world.x+world.width/2,cz=world.z+world.depth/2,look=new THREE.Vector3(),from=new THREE.Vector3(),v=new THREE.Vector3();
    let far=null,fog=null;
    function view(camera,dt,host){
        blend+=((open?1:0)-blend)*Math.min(1,dt*3);
        if(blend<.002){
            if(far!==null){camera.far=far;camera.updateProjectionMatrix();far=null;if(fog&&scene.fog){scene.fog.near=fog[0];scene.fog.far=fog[1];}fog=null;}
            return;
        }
        const wide=Math.max(1,Math.min(2.4,1.2/camera.aspect));
        if(far===null){far=camera.far;camera.far=Math.max(far,700);camera.updateProjectionMatrix();if(scene.fog)fog=[scene.fog.near,scene.fog.far];}
        // Туман сверху прячет долину: пока выбираем участок, он уходит далеко.
        if(fog&&scene.fog){const t=blend*blend;scene.fog.near=fog[0]+(200*wide-fog[0])*t;scene.fog.far=fog[1]+(380*wide-fog[1])*t;}
        // Почти сверху, чтобы холмы не наезжали подписями друг на друга; на узком экране — выше.
                from.set(cx,ground(cx,cz)+112*wide,cz+40*wide);look.set(cx,ground(cx,cz),cz+6);
        const s=blend*blend*(3-2*blend);
        camera.position.lerp(from,s);
        const q=camera.quaternion.clone();camera.lookAt(look);camera.quaternion.copy(q.slerp(camera.quaternion,s));
        camera.updateMatrixWorld();
        if(!open)return;
        const w=host.clientWidth,h=host.clientHeight;
        for(const l of lots){
            const b=buttons.get(l.id);if(!b)continue;
            // Подпись — посередине участка (если там вода — над площадкой под дом).
            let p={x:(l.x0+l.x1)/2,z:(l.z0+l.z1)/2};
            if(ground(p.x,p.z)<riverLevel+.3&&world.homePads?.[l.id])p=world.homePads[l.id];
            v.set(p.x,ground(p.x,p.z)+1,p.z).project(camera);
            b.style.left=((v.x+1)/2*w)+'px';b.style.top=((1-v.y)/2*h)+'px';
        }
        unclutter();
    }
    // Подписи участков не должны налезать друг на друга (на телефоне они близко):
    // если две подписи перекрываются, верхнюю сдвигаем вверх, нижнюю — вниз.
    function unclutter(){
        const items=[];
        for(const b of buttons.values()){
            const x=parseFloat(b.style.left),y=parseFloat(b.style.top);if(!isFinite(x)||!isFinite(y))continue;
            items.push({b,x,y,w:b.offsetWidth+4,h:b.offsetHeight+4});
        }
        for(let pass=0;pass<6;pass++){
            let moved=false;
            for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++){
                const a=items[i],c=items[j];
                const ox=(a.w+c.w)/2-Math.abs(a.x-c.x),oy=(a.h+c.h)/2-Math.abs(a.y-c.y);
                if(ox<=0||oy<=0)continue;
                const s=oy/2+.5,up=a.y<=c.y?a:c,down=up===a?c:a;up.y-=s;down.y+=s;moved=true;
            }
            if(!moved)break;
        }
        for(const it of items)it.b.style.top=it.y+'px';
    }
    return {show,close,view,chipState,get open(){return open;}};
}
