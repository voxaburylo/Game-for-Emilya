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
// Когда мест не хватает, есть другие такие же районы (hood.js): room — какой открыт сейчас.
// В чужом районе (H.visiting) своих участков нет: ходить и смотреть можно, занимать и строить — нет.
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
// world.valley — долина у реки (если мир расширен усадьбой в районе, world больше долины).
function homePlotGrid(world){
    const V=world.valley||world;
    const X=[V.x,-50,-25,8,V.x+V.width-1],Z=[V.z,52,86,V.z+V.depth-1];
    const lots=[];
    for(let r=0;r<3;r++)for(let c=0;c<4;c++){
        const x0=X[c],x1=c<3?X[c+1]-1:X[4],z0=Z[r],z1=r<2?Z[r+1]-1:Z[3];
        lots.push({id:'home-'+c+'-'+r,c,r,group:'home',place:'Долина у реки',name:homePlotNames[r][c],x0,x1,z0,z1,w:x1-x0+1,d:z1-z0+1});
    }
    return lots;
}

// Участки в районах. В каждом районе — «усадьба» 60 × 60 м из 4 участков (2 × 2 по 30 × 30 м)
// недалеко от площадки, где кончается дорога. Места подобраны заранее: сухо, не на дороге,
// не на участке под бизнес и не в городе. Порядок и координаты не менять: по ним хранятся
// участки игроков (id «d<номер>-<столбец>-<ряд>»).
const homeEstates=Object.freeze([
    {id:'d1',name:'Северные холмы',x0:7,z0:-293},
    {id:'d2',name:'Берег притока',x0:-149,z0:228},
    {id:'d3',name:'Дальние луга',x0:241,z0:-59},
    {id:'d4',name:'Ольховая слобода',x0:198,z0:117},
    {id:'d5',name:'Озёрный край',x0:23,z0:250},
    {id:'d6',name:'Западная ферма',x0:-286,z0:-42},
    {id:'d7',name:'Грибная гора',x0:-93,z0:-150},
    {id:'d8',name:'Горный перевал',x0:12,z0:-93},
].map(e=>Object.freeze({...e,x1:e.x0+59,z1:e.z0+59,cx:e.x0+30,cz:e.z0+30})));
const estatePlot=30;
function estateLots(e){
    const lots=[];
    for(let r=0;r<2;r++)for(let c=0;c<2;c++){
        const x0=e.x0+c*estatePlot,z0=e.z0+r*estatePlot,x1=x0+estatePlot-1,z1=z0+estatePlot-1;
        lots.push({id:e.id+'-'+c+'-'+r,c,r,group:e.id,place:e.name,name:'Участок '+(r*2+c+1),x0,x1,z0,z1,w:estatePlot,d:estatePlot,
            pad:{x:x0+15,z:z0+15}});
    }
    return lots;
}
// Все участки: долина и районы.
function allHomeLots(world){return [...homePlotGrid(world),...homeEstates.flatMap(estateLots)];}
const homeEstateOf=id=>homeEstates.find(e=>typeof id==='string'&&id.startsWith(e.id+'-'))||null;
const homeGroupOf=id=>homeEstateOf(id)?.id||'home';
// Площадки под дом у участков в районах — в середине участка (их знают все, даже кто
// живёт в другом месте: там не растут деревья).
function estatePadAt(x,z,margin=0){
    for(const e of homeEstates){
        if(x<e.x0-1-margin||x>e.x1+1+margin||z<e.z0-1-margin||z>e.z1+1+margin)continue;
        for(const l of estateLots(e))if(Math.abs(x-l.pad.x)<=homePlotRules.pad+1+margin&&Math.abs(z-l.pad.z)<=homePlotRules.pad+1+margin)return true;
    }
    return false;
}
// Где игрок живёт (запомнено на этом устройстве): нужно ещё до того, как построен мир.
function savedHomeEstate(){
    // В гостях достраиваем усадьбу друга, а не свою.
    if(globalThis.HomeHood?.visiting)return homeEstateOf(globalThis.HomeHood.at);
    try{
        const d=JSON.parse(localStorage.getItem('riverside.walk.homeplot.v1')||'{}');
        return homeEstateOf(d.home)||homeEstateOf((d.mine||[])[0])||null;
    }catch{return null;}
}

// Мир для игрока, который живёт в районе: к долине у реки добавляется его усадьба.
// world становится прямоугольником, который покрывает и долину, и усадьбу; высоты берутся
// из той же земли (frontier), так что на краю усадьбы нет ступеньки. Рисуется, копается
// и строится только внутри долины и усадьбы (world.live), остальное — как и раньше, лес.
function expandHomeWorld(world,estate){
    const V=Object.freeze({x:world.x,z:world.z,width:world.width,depth:world.depth});
    world.valley=V;world.estate=null;   // пока null: probe ниже видит только долину
    if(!estate)return world;
    const probe=createFrontier(world);   // долина как раньше, вокруг — обычная земля
    const x=Math.min(V.x,estate.x0),z=Math.min(V.z,estate.z0);
    const width=Math.max(V.x+V.width,estate.x1+2)-x,depth=Math.max(V.z+V.depth,estate.z1+2)-z;
    const heights=new Float32Array(width*depth),turf=new Array(width*depth),trail=new Array(depth);
    const inValley=(i,j)=>i>=0&&j>=0&&i<V.width&&j<V.depth;
    for(let j=0;j<depth;j++){
        const vj=j+z-V.z;trail[j]=vj>=0&&vj<V.depth?world.trail[vj]:-1e4;
        for(let i=0;i<width;i++){
            const vi=i+x-V.x,k=j*width+i;
            if(inValley(vi,vj)){heights[k]=world.heights[vj*V.width+vi];turf[k]=world.turf[vj*V.width+vi];continue;}
            const cx=x+i,cz=z+j,inside=cx>=estate.x0&&cx<=estate.x1&&cz>=estate.z0&&cz<=estate.z1;
            // Между долиной и усадьбой высоты не нужны (там земля из frontier) — не считаем.
            const vx=x-.5+i,vz=z-.5+j,edge=vx>=estate.x0-1.5&&vx<=estate.x1+1.5&&vz>=estate.z0-1.5&&vz<=estate.z1+1.5;
            heights[k]=edge?(probe.mapHeight(vx,vz)-.5)*2:20;
            turf[k]=inside?(probe.hash(cx,cz,88)%5?'1':'2'):'0';
        }
    }
    // Деревья, камни и подлесок усадьбы — те же, что росли бы тут в лесу.
    const plants=[...world.plants];
    for(let gz=Math.floor(estate.z0/8);gz<=Math.floor(estate.z1/8);gz++)for(let gx=Math.floor(estate.x0/8);gx<=Math.floor(estate.x1/8);gx++){
        const p=probe.prop(gx,gz);
        for(const t of p?[p,...probe.extras(gx,gz)]:probe.extras(gx,gz))
            if(t.x>=estate.x0+1&&t.x<=estate.x1-1&&t.z>=estate.z0+1&&t.z<=estate.z1-1)plants.push([t.x,t.z,t.type,t.turn]);
    }
    // Legacy saves retain their original forage. New estates reserve all
    // four plots and the shared drive, including after switching districts.
    if(!world.accessTerrain)for(let cz=estate.z0+1;cz<estate.z1;cz++)for(let cx=estate.x0+1;cx<estate.x1;cx++){
        const r=probe.hash(cx,cz,77)%100,y=probe.mapHeight(cx,cz);
        if(y<riverLevel+.5||y>35||r>=14)continue;
        const kind=r<6?'wild_grass':r<9?'wild_heather':r<11?'wild_fern':r<13?'wild_flowers':'wild_rock';
        if(kind==='wild_rock'&&probe.hash(cx,cz,79)%4)continue;
        plants.push([cx,cz,kind,probe.hash(cx,cz,78)%4]);
    }
    Object.assign(world,{x,z,width,depth,heights,turf:turf.join(''),trail,plants,estate});
    // Какие клетки (между вершинами i..i+1, j..j+1) рисует и правит сама игра.
    const live=new Uint8Array(width*depth);
    for(let j=0;j<depth-1;j++)for(let i=0;i<width-1;i++){
        const cx=x+i,cz=z+j;
        if(inValley(i+x-V.x,j+z-V.z)&&i+x-V.x<V.width-1&&j+z-V.z<V.depth-1||cx>=estate.x0&&cx<=estate.x1&&cz>=estate.z0&&cz<=estate.z1)live[j*width+i]=1;
    }
    world.live=live;
    return world;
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
        pads.push(fitPad(at,l,best.x,best.z));
    }
    applyPads(world,pads,()=>1);
    world.homePads={...world.homePads,...Object.fromEntries(pads.map(p=>[p.lot.id,{x:p.x,z:p.z}]))};
    return world.homePads;
}

// Плоскость, которая лучше всего ложится на площадку (метод наименьших квадратов).
function fitPad(at,l,x,z){
    const R=homePlotRules;
    let n=0,sx=0,sz=0,sh=0,sxx=0,szz=0,sxh=0,szh=0;
    for(let dz=-R.pad;dz<=R.pad;dz++)for(let dx=-R.pad;dx<=R.pad;dx++){
        const v=at(x+dx,z+dz);n++;sx+=dx;sz+=dz;sh+=v;sxx+=dx*dx;szz+=dz*dz;sxh+=dx*v;szh+=dz*v;
    }
    const a=sh/n,bx=(sxh-sx*a)/sxx,bz=(szh-sz*a)/szz;
    // Уклон уменьшаем до R.slope, но не меняем направление.
    const g=Math.hypot(bx,bz),k=g>R.slope?R.slope/g:1;
    return {lot:l,x,z,a,bx,bz,k};
}
// Каждая площадка тянет землю к своей высоте. edge(x,z) — доля 0…1: на краю усадьбы 0,
// чтобы земля там совпала с лесом вокруг.
function applyPads(world,pads,edge){
    const R=homePlotRules,W=world.width,h=world.heights;
    const metres=(i,j)=>.5+.5*h[j*W+i];
    const cell=(x,z)=>[Math.round(x-world.x+.5),Math.round(z-world.z+.5)];
    const plants=Array.isArray(world.plants)?world.plants:[];
    const blocking=t=>/^(forest_|wild_rock|wild_berry)/.test(t[2]);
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
            w*=Math.min(1,Math.max(0,(v-riverLevel-.8)/1.5))*edge(x,z);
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
}

// Площадки под дом на участках усадьбы в районе (после expandHomeWorld): в середине участка.
function shapeEstatePads(world){
    const E=world.estate;if(!E)return;
    const W=world.width,h=world.heights;
    const at=(x,z)=>{const i=Math.round(x-world.x+.5),j=Math.round(z-world.z+.5);return .5+.5*h[j*W+i];};
    const pads=estateLots(E).map(l=>fitPad(at,l,l.pad.x,l.pad.z));
    const s=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
    if(world.accessTerrain)levelLots(world,pads);
    else applyPads(world,pads,(x,z)=>s(Math.min(x-E.x0+.5,E.x1+.5-x,z-E.z0+.5,E.z1+.5-z)/7));
    world.homePads={...world.homePads,...Object.fromEntries(pads.map(p=>[p.lot.id,{x:p.x,z:p.z}]))};
}

// Кто какой участок занял. Работает и без сети (тогда всё в localStorage).
function createHomestead({world}){
    const storage='riverside.walk.homeplot.v1';
    const lots=allHomeLots(world),byId=new Map(lots.map(l=>[l.id,l]));
    const hood=globalThis.HomeHood,visiting=!!hood?.visiting;
    const room=hood?.room||(new URLSearchParams(location.search).get('room')||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';
    const acc=typeof Account!=='undefined'?Account:null;
    let server=!!(acc&&acc.client&&(acc.signedIn||visiting));   // кто где живёт, видит и гость
    const owners=new Map();   // plot → {uid,nick}
    let local=[],homeId=null;
    try{const d=JSON.parse(localStorage.getItem(storage)||'{}');local=d.mine||[];homeId=d.home||null;}catch{}
    local=visiting?[]:local.filter(id=>byId.has(id));
    const listeners=new Set();
    const changed=()=>{for(const f of listeners)try{f();}catch(e){console.warn(e);}};
    let loaded=!server,settled=!server,moving=false;   // settled — участок гостя уже переехал на аккаунт (moveIn)
    const me=()=>acc?.id||null;
    function mine(){
        if(!server)return new Set(local);
        if(visiting)return new Set();
        const s=new Set();for(const [id,o] of owners)if(o.uid===me())s.add(id);return s;
    }
    // Соседние — только в одной и той же долине или усадьбе.
    const neighbours=(a,b)=>a.group===b.group&&Math.abs(a.c-b.c)+Math.abs(a.r-b.r)===1;
    function ownerOf(id){const o=owners.get(id);return o&&o.uid!==me()?o:null;}
    const taken=id=>!!ownerOf(id)||mine().has(id);
    function saveLocal(){
        if(visiting)return true;
        try{localStorage.setItem(storage,JSON.stringify({mine:local,home:homeId}));return true;}
        catch{return false;}
    }
    async function load(){
        if(!server){loaded=true;return;}
        await hood?.check?.();
        const {data,error}=await acc.client.rpc('home_plot_list',{p_room:room});
        if(error){
            // Таблицы ещё нет (SQL не вставлен) — играем с выбором на этом устройстве.
            if(error.code==='PGRST202'||error.code==='42883'||error.code==='42P01'||/does not exist|schema cache/i.test(error.message||'')){
                console.warn('homestead: участки только на этом устройстве',error.message);
                server=false;loaded=settled=true;changed();return;
            }
            // Иначе это сбой связи: не решаем, что участка нет, а спросим ещё раз.
            throw new Error(error.message||'нет связи');
        }
        owners.clear();
        for(const r of data||[])if(byId.has(r.plot))owners.set(r.plot,{uid:r.owner,nick:r.nick||'?'});
        // Свободных мест нет, а своего участка ещё нет: сервер даст другой район, игра перезапустится там.
        if(!visiting&&!mine().size&&lots.every(l=>owners.has(l.id))&&await hood?.rejoin?.())return;
        loaded=true;
        if(visiting)settled=true;
        if(!settled&&!moving){moving=true;try{await moveIn();}catch(e){console.warn('homestead',e);}finally{moving=false;settled=true;}}
        hood?.remember?.(mine());
        changed();
    }
    async function claim(id){
        const l=byId.get(id);if(!l)return {ok:false,why:'Нет такого участка.'};
        if(visiting)return {ok:false,why:'🏡 Ты в гостях.'};
        const have=mine();
        if(have.has(id))return {ok:true};
        // Первый участок — «дом»: здесь игрок появляется, даже когда докупит соседние.
        const first=!have.size;
        if(taken(id))return {ok:false,why:'Этот участок уже занят.'};
        if(have.size>=homePlotRules.maxPlots)return {ok:false,why:'Больше '+homePlotRules.maxPlots+' участков взять нельзя.'};
        if(have.size&&![...have].some(o=>neighbours(byId.get(o),l)))return {ok:false,why:'Докупать можно только соседний участок.'};
        if(!server){
            const previous=homeId;
            local.push(id);if(first)homeId=id;
            if(!saveLocal()){
                local.pop();homeId=previous;
                return {ok:false,why:'Не удалось сохранить участок.'};
            }
            changed();return {ok:true};
        }
        const {data,error}=await acc.client.rpc('claim_home_plot',{p_room:room,p_plot:id});
        if(data&&first){homeId=id;saveLocal();}
        await load();
        // Сервер ещё не знает участков в районах (не вставлен supabase/home-plots-districts.sql).
        if(error&&l.group!=='home'&&/нет такого участка|check constraint|home_plots_plot_check/i.test(error.message||''))
            return {ok:false,why:'Участки в районах заработают, когда на сервере обновят список участков. Пока выбери участок в долине у реки.'};
        if(error)return {ok:false,why:error.message};
        return data?{ok:true}:{ok:false,why:'Этот участок только что занял другой игрок.'};
    }
    // Старое сохранение без сети: участки, где уже что-то построено, остаются твоими.
    function grantLocal(ids){
        if(server||visiting)return;
        let added=false;for(const id of ids)if(byId.has(id)&&!local.includes(id)){local.push(id);added=true;}
        if(added){saveLocal();changed();}
    }
    // Гость создал аккаунт: участок, где стоит его дом, записываем на аккаунт. Раньше участок снова
    // становился «свободным», и на месте дома мог поселиться другой (22.12).
    async function moveIn(){
        if(!server||mine().size||!local.length)return;
        const wanted=[homeId,...local].filter((id,i,all)=>all.indexOf(id)===i&&local.includes(id)&&!ownerOf(id));
        // Соседние участки сервер отдаёт только рядом со своим, поэтому несколько кругов.
        for(let again=true;again&&wanted.length;){
            again=false;
            for(const id of [...wanted])if(!mine().size||[...mine()].some(o=>neighbours(byId.get(o),byId.get(id)))){
                const r=await claim(id);wanted.splice(wanted.indexOf(id),1);
                if(r.ok)again=true;
            }
        }
        if(mine().size){local=[];saveLocal();}
    }
    const homeOf=have=>have.includes(homeId)?homeId:[...have].sort()[0];
    // Дом в районе, а мир построен без его усадьбы (участок выбран только что или на
    // другом устройстве): игру нужно перезапустить, чтобы там можно было строить.
    function needsReload(){
        const have=[...mine()];if(visiting||!have.length)return false;
        const e=homeEstateOf(homeOf(have));
        return (e?.id||null)!==(world.estate?.id||null);
    }
    // Запоминаем на устройстве, где дом: по этому строится мир при следующем запуске.
    function rememberHome(){
        const have=[...mine()];if(!have.length)return;
        homeId=homeOf(have);saveLocal();
    }
    function spawn(){
        const have=[...mine()];
        // В гостях появляемся у друга, к которому шли, а по ссылке без участка — у первого соседа.
        if(visiting)return spotOf(byId.has(hood.at)?hood.at:[...owners.keys()].sort()[0]);
        return have.length?spotOf(homeOf(have)):null;
    }
    function spotOf(id){
        const l=byId.get(id);if(!l)return null;
        const pad=world.homePads?.[id]||l.pad;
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
    const again=()=>server&&!document.hidden?load().then(()=>true,()=>false):true;
    if(globalThis.Calm)Calm.every(()=>loaded?60000:15000,again);   // с разбросом (calm.js)
    else setInterval(again,30000);
    // Где на карте стоит свой 🏠: в гостях — на своём участке, нажатие ведёт домой.
    const pin=()=>visiting?spotOf([homeId,...(hood.plots||[])].find(id=>byId.has(id))||'home-1-0'):spawn();
    return {lots,byId,room,ready,visiting,pin,spotOf,load,claim,grantLocal,spawn,nearFriends,neighbours,ownerOf,taken,needsReload,rememberHome,
        get mine(){return mine();},get loaded(){return loaded&&settled;},get server(){return server;},
        get canClaim(){return !!(acc&&acc.signedIn);},
        onChange(f){listeners.add(f);return ()=>listeners.delete(f);}};
}

// Окно «Где ты будешь жить?»: сверху ряд мест (долина у реки и районы), камера над
// выбранным местом, границы участков на земле и подписи.
function createHomePicker(THREE,scene,{homestead,world,ground,message,go,friendIds}){
    const H=homestead,lots=H.lots,V=world.valley||world;
    const places=[{id:'home',name:'Долина у реки',emoji:'🏞️',cx:V.x+V.width/2,cz:V.z+V.depth/2,big:true},
        ...homeEstates.map(e=>({id:e.id,name:e.name,emoji:'🌲',cx:e.cx,cz:e.cz,big:false}))];
    const placeLots=id=>lots.filter(l=>l.group===id);
    const css=document.createElement('style');css.textContent=`
#home-pick{position:fixed;inset:0;z-index:20;pointer-events:none;font-family:system-ui}
#home-pick[hidden]{display:none}
body.home-picking :is(#hint,#district-chip,#net-badge,#land-act,#mood-bubble){display:none!important}
#home-pick .hp-top{pointer-events:auto;position:absolute;left:50%;transform:translateX(-50%);top:max(10px,env(safe-area-inset-top));
 width:min(640px,96vw);box-sizing:border-box;padding:10px 12px 8px;border-radius:14px;background:#fbfaf3f0;color:#24302a;box-shadow:0 3px 12px #0004;text-align:center}
#home-pick .hp-top h2{margin:0 0 2px;font-size:18px}#home-pick .hp-top p{margin:0;font-size:13px;color:#4d5a50;line-height:1.35}
#home-pick .hp-row-places{display:flex;gap:6px;align-items:stretch;margin-top:8px}
#home-pick .hp-friends{flex:0 0 auto;align-self:stretch}
#home-pick .hp-places{flex:1;min-width:0;display:flex;gap:6px;padding:2px 2px 4px;overflow-x:auto;scrollbar-width:thin;-webkit-overflow-scrolling:touch}
#home-pick .hp-places button{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;line-height:1.15;padding:5px 11px}
#home-pick .hp-places button small{font-weight:500;font-size:11px;opacity:.85}
#home-pick .hp-places button.none{opacity:.55}
#home-pick .hp-places button.has-mine{box-shadow:inset 0 0 0 2px #2a6fdb}
#home-pick .hp-places button.has-friend{box-shadow:inset 0 0 0 2px #2f8f4e}
#home-pick button{font:600 13px system-ui;border-radius:999px;border:1px solid #cfd6c6;background:#eef1e8;color:#24302a;min-height:34px;padding:4px 12px;cursor:pointer}
#home-pick button[aria-pressed=true]{background:#2f6f4f;color:#fff;border-color:#2f6f4f}
#home-pick .hp-tags{position:absolute;inset:0}
#home-pick .hp-tags button{pointer-events:auto;font-size:12px!important;min-height:0!important;position:absolute;transform:translate(-50%,-50%);white-space:nowrap;box-shadow:0 2px 6px #0004;border:2px solid #fff;line-height:1.15;padding:5px 11px}
#home-pick .hp-tags button small{display:block;font-weight:500;font-size:11px}
#home-pick .hp-tags .free{background:#3fae5b;color:#fff}
#home-pick .hp-tags .free::before{content:'✚ '}#home-pick .hp-tags .mine::before{content:'🏠 '}#home-pick .hp-tags .taken::before{content:'🔒 '}#home-pick .hp-tags .friend::before{content:'💚 '}#home-pick .hp-tags .friend-near::before{content:'👫 '}
#home-pick .hp-top p{display:none}
#home-pick .hp-go[hidden]{display:none!important}
#home-pick .hp-go:not([hidden]){animation:hp-pulse 1.2s ease-in-out infinite}
@keyframes hp-pulse{50%{transform:scale(1.06)}}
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
@media (max-width:560px){#home-pick .hp-tags button small{display:none}#home-pick .hp-tags button{padding:3px 8px!important;font-size:11px!important}
 #home-pick .hp-top p{display:none}#home-pick .hp-top h2{font-size:16px}#home-pick .hp-bottom{padding:10px 12px}#home-pick .hp-bottom p{font-size:13px}}
@media (max-width:560px),(max-height:460px){#home-pick .hp-friends span{display:none}}
@media (max-height:460px){#home-pick .hp-tags button small{display:none}#home-pick .hp-tags button{padding:3px 8px!important;font-size:11px!important}#home-pick .hp-places button small{display:none}#home-pick .hp-row-places{margin-top:4px}#home-pick .hp-top p{display:none}#home-pick .hp-top{padding:6px 10px}#home-pick .hp-top h2{font-size:15px}
 #home-pick .hp-bottom{flex-direction:row;align-items:center;padding:8px 10px;width:min(640px,96vw)}#home-pick .hp-bottom p{font-size:12px;flex:1}#home-pick small.hp-note{display:none}}
#home-pick small.hp-note{color:#6b776d;font-size:12px}`;
    document.head.append(css);
    const box=document.createElement('div');box.id='home-pick';box.hidden=true;
    box.innerHTML=`<div class="hp-top"><h2>🏡 Где ты будешь жить?</h2><p>Выбери место: долину у реки или любой район. Потом нажми на свободный участок. Первый участок — бесплатно.</p>
<div class="hp-row-places"><button type="button" class="hp-friends" aria-pressed="false">👫<span> Рядом с другом</span></button><div class="hp-places" role="tablist" aria-label="Места"></div></div></div>
<div class="hp-tags"></div><div class="hp-bottom"><p class="hp-info"></p><small class="hp-note" hidden></small><div class="hp-row"><button type="button" class="hp-later" title="Посмотрю сам">👀 Посмотрю сам</button><button type="button" class="hp-go" hidden>✓ 🏠 Поселиться здесь</button></div></div>`;
    document.body.append(box);
    const tags=box.querySelector('.hp-tags'),info=box.querySelector('.hp-info'),goBtn=box.querySelector('.hp-go'),note=box.querySelector('.hp-note');
    const placesBox=box.querySelector('.hp-places'),friendsBtn=box.querySelector('.hp-friends');
    const top=box.querySelector('.hp-top'),bottom=box.querySelector('.hp-bottom');
    let open=false,selected=null,friendMode=false,busy=false,blend=0,place=places[0];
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
    function kind(l,near){
        if(H.mine.has(l.id))return 'mine';
        const o=H.ownerOf(l.id);
        if(o)return friendIds()?.has(o.uid)?'friend':'taken';
        if(friendMode&&near.has(l.id))return 'friend-near';
        return 'free';
    }
    // Ряд мест сверху: сколько там свободно, где твой участок и где живут друзья.
    function paintPlaces(near){
        placesBox.innerHTML='';
        for(const pl of places){
            const ls=placeLots(pl.id),free=ls.filter(l=>!H.taken(l.id)).length;
            const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');
            b.setAttribute('aria-pressed',pl===place?'true':'false');
            const t=document.createElement('span');t.textContent=pl.emoji+' '+pl.name;
            const sub=document.createElement('small');
            const mineHere=ls.some(l=>H.mine.has(l.id)),friendHere=ls.some(l=>{const o=H.ownerOf(l.id);return o&&friendIds()?.has(o.uid);});
            sub.textContent=mineHere?'твой участок':friendMode&&ls.some(l=>near.has(l.id))?'рядом с другом':free?'свободно '+free+' из '+ls.length:'всё занято';
            if(!free&&!mineHere)b.classList.add('none');
            if(mineHere)b.classList.add('has-mine');else if(friendHere)b.classList.add('has-friend');
            b.append(t,sub);
            b.onclick=()=>{if(place!==pl){place=pl;selected=null;paint();}b.scrollIntoView?.({inline:'nearest',block:'nearest'});};
            placesBox.append(b);
            if(pl===place)requestAnimationFrame(()=>{const r=b.getBoundingClientRect(),q=placesBox.getBoundingClientRect();if(r.left<q.left||r.right>q.right)placesBox.scrollLeft+=r.left-q.left-(q.width-r.width)/2;});
        }
    }
    const buttons=new Map();
    function paint(){
        lines.clear();tags.innerHTML='';buttons.clear();
        const near=H.nearFriends(friendIds());
        paintPlaces(near);
        for(const l of placeLots(place.id)){
            const k=kind(l,near),o=H.ownerOf(l.id);
            lines.add(lotLine(l,lineMats[k]));
            const b=document.createElement('button');b.type='button';b.className=k;
            const title=document.createElement('span');title.textContent=l.name;
            const sub=document.createElement('small');
            // 21.12 (T1): вид участка — значком (✚ свободен, 🏠 твой, 🔒 занят, 💚 друг), без размеров в метрах.
            sub.textContent=k==='mine'?'':o?o.nick:near.has(l.id)?near.get(l.id):'';
            b.title=k==='mine'?'Твой участок':o?(k==='friend'?'Друг: ':'Занят: ')+o.nick:'Свободен · '+l.w+'×'+l.d+' м';
            b.append(title,sub);
            if(friendMode&&k==='free')b.classList.add('dim');
            if(selected===l.id)b.classList.add('sel');
            b.onclick=()=>{if(k==='free'||k==='friend-near'){selected=l.id;paint();}};
            tags.append(b);buttons.set(l.id,b);
        }
        const l=selected&&H.byId.get(selected);
        if(l&&H.taken(l.id)){selected=null;}
        if(selected){
            info.textContent=(l.group==='home'?'Участок «'+l.name+'» в долине у реки':l.name+' в районе «'+l.place+'»')+', '+l.w+' × '+l.d+' м. Здесь будет твой дом, огород и всё, что построишь.';
            goBtn.disabled=busy;goBtn.hidden=false;goBtn.textContent=busy?'⏳':'✓ 🏠 Поселиться здесь';
        }else{
            const friendsHere=near.size;
            info.textContent=friendMode?(friendIds()?.size?(friendsHere?'Жёлтым отмечены свободные участки рядом с друзьями. Выбери место сверху и нажми на участок.':'Рядом с друзьями свободных участков нет. Выбери любой зелёный.'):'У тебя пока нет друзей в игре. Добавь их в окне друзей, а сейчас выбери любой свободный участок.'):
                placeLots(place.id).some(x=>!H.taken(x.id))?'👆 ✚ Нажми на зелёный участок':'🔒 Здесь всё занято. Выбери другое место сверху.';
            goBtn.disabled=true;goBtn.hidden=true;
        }
        note.hidden=H.server;
        note.textContent=H.canClaim?'Участок запомнится только на этом устройстве.':'Ты играешь без аккаунта: участок запомнится только на этом устройстве, и его может занять другой игрок.';
    }
    // Рядом с друзьями здесь места нет, а в районе друга есть: переезжаем туда выбирать участок.
    async function moveToFriend(){
        const hood=globalThis.HomeHood;
        if(busy||!hood?.works||H.mine.size)return;
        try{
            const f=(await hood.friends()).find(f=>f.free>0&&f.room!==H.room);
            if(!f||!open||!friendMode)return;
            sessionStorage.setItem(FRIEND,'1');
            if(!await hood.rejoin({p_room:null,p_friend:f.friend}))sessionStorage.removeItem(FRIEND);
        }catch(e){console.warn('homestead',e);}
    }
    const FRIEND='riverside.pick.friend';
    friendsBtn.onclick=()=>{
        friendMode=!friendMode;friendsBtn.setAttribute('aria-pressed',String(friendMode));
        // Сразу показываем место, где рядом с другом есть свободный участок.
        if(friendMode){const near=H.nearFriends(friendIds());if(!near.size)moveToFriend();const pl=places.find(p=>placeLots(p.id).some(l=>near.has(l.id)));if(pl&&!placeLots(place.id).some(l=>near.has(l.id))){place=pl;selected=null;}}
        paint();
    };
    goBtn.onclick=async()=>{
        if(!selected||busy)return;
        busy=true;paint();
        const id=selected,res=await H.claim(id);busy=false;
        if(!res.ok){message?.(res.why||'Не получилось занять участок.');selected=null;paint();return;}
        const l=H.byId.get(id);close();
        const s=H.spawn();if(s)go(s.x,s.z);
        message?.('Участок «'+l.name+'»'+(l.group==='home'?'':' в районе «'+l.place+'»')+' твой! Здесь можно копать, сажать и строить.');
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
    function chipState(){chip.hidden=open||H.visiting||!H.loaded||H.mine.size>0;}
    H.onChange(chipState);
    let off=null;
    function show(){
        if(open||H.visiting)return;open=true;box.hidden=false;document.body.classList.add('home-picking');lines.visible=true;selected=null;
        // Начинаем с места, где твой участок; если его нет — с долины, если там есть место, иначе с района.
        place=places.find(p=>placeLots(p.id).some(l=>H.mine.has(l.id)))||places.find(p=>placeLots(p.id).some(l=>!H.taken(l.id)))||places[0];
        aimReady=false;
        off=H.onChange(paint);paint();chipState();H.load().catch(()=>{});
        // Переехали в район друга: сразу показываем места рядом с ним (список друзей приходит не сразу).
        let again=null;try{again=sessionStorage.getItem(FRIEND);sessionStorage.removeItem(FRIEND);}catch{}
        if(again){let n=0;const t=setInterval(()=>{if(!open||friendMode||++n>40)clearInterval(t);else if(H.nearFriends(friendIds()).size){clearInterval(t);friendsBtn.onclick();}},250);}
    }
    function close(){if(!open)return;open=false;box.hidden=true;document.body.classList.remove('home-picking');lines.visible=false;off?.();off=null;chipState();}
    // Камера над выбранным местом. Вызывается каждый кадр после обычной камеры.
    const look=new THREE.Vector3(),from=new THREE.Vector3(),v=new THREE.Vector3(),aim=new THREE.Vector3(),aimLook=new THREE.Vector3();
    let far=null,fog=null,aimReady=false;
    // 21.12 (T1): сверху камера видит дальше, чем подгружена земля, и за краем была серая пустота
    // с висящими дорогами. Пока открыт выбор, под миром лежит широкая равнина цвета травы.
    const tint=typeof frontierTint==='function'?frontierTint((typeof riverLevel==='number'?riverLevel:4.38)+3,0):[106,139,76];
    const underlay=new THREE.Mesh(new THREE.PlaneGeometry(6000,6000),new THREE.MeshLambertMaterial({color:new THREE.Color(tint[0]/255*.85,tint[1]/255*.85,tint[2]/255*.85),fog:false}));
    underlay.rotation.x=-Math.PI/2;underlay.position.y=(typeof riverLevel==='number'?riverLevel:4.38)-.8;underlay.visible=false;underlay.renderOrder=-1;scene.add(underlay);
    function view(camera,dt,host){
        blend+=((open?1:0)-blend)*Math.min(1,dt*3);
        underlay.visible=blend>=.002;
        if(blend<.002){
            if(far!==null){camera.far=far;camera.updateProjectionMatrix();far=null;if(fog&&scene.fog){scene.fog.near=fog[0];scene.fog.far=fog[1];}fog=null;}
            return;
        }
        const wide=Math.max(1,Math.min(2.4,1.2/camera.aspect));
        if(far===null){far=camera.far;camera.far=Math.max(far,700);camera.updateProjectionMatrix();if(scene.fog)fog=[scene.fog.near,scene.fog.far];}
        // Туман сверху прячет землю: пока выбираем участок, он уходит далеко.
        if(fog&&scene.fog){const t=blend*blend;scene.fog.near=fog[0]+(200*wide-fog[0])*t;scene.fog.far=fog[1]+(380*wide-fog[1])*t;}
        // Почти сверху, чтобы холмы не наезжали подписями друг на друга; на узком экране — выше.
        const cx=place.cx,cz=place.cz;
        // Высота — по самому высокому месту: на холмистом участке камера не врезается в склон.
        if(place.top===undefined){let t=-Infinity,sum=0,n=0;for(const l of placeLots(place.id))for(const [x,z] of [[l.x0,l.z0],[l.x1,l.z0],[l.x0,l.z1],[l.x1,l.z1],[(l.x0+l.x1)/2,(l.z0+l.z1)/2]]){const y=ground(x,z);t=Math.max(t,y);sum+=y;n++;}place.top=t;place.mid=sum/n;}
        const gy=place.big?ground(cx,cz):place.mid,lift=place.big?0:Math.max(0,place.top-place.mid);
        // Сверху окно с местами: смотрим чуть севернее середины, чтобы подписи не прятались под ним.
        if(place.big){from.set(cx,gy+124*wide,cz+38*wide);look.set(cx,gy,cz-3);}
        else{from.set(cx,gy+lift+60*wide,cz+20*wide);look.set(cx,gy,cz-2);}
        // Между местами камера перелетает плавно.
        if(!aimReady){aim.copy(from);aimLook.copy(look);aimReady=true;}
        const k=Math.min(1,dt*2.5);aim.lerp(from,k);aimLook.lerp(look,k);
        const s=blend*blend*(3-2*blend);
        camera.position.lerp(aim,s);
        const q=camera.quaternion.clone();camera.lookAt(aimLook);camera.quaternion.copy(q.slerp(camera.quaternion,s));
        camera.updateMatrixWorld();
        if(!open)return;
        const w=host.clientWidth,h=host.clientHeight;
        const lo=top.getBoundingClientRect().bottom+6,hi=bottom.getBoundingClientRect().top-6;
        const tagsList=[];
        for(const l of placeLots(place.id)){
            const b=buttons.get(l.id);if(!b)continue;
            // Подпись — посередине участка (если там вода — над площадкой под дом).
            let p={x:(l.x0+l.x1)/2,z:(l.z0+l.z1)/2};
            if(ground(p.x,p.z)<riverLevel+.3&&(world.homePads?.[l.id]||l.pad))p=world.homePads?.[l.id]||l.pad;
            v.set(p.x,ground(p.x,p.z)+1,p.z).project(camera);
            if(!b._w){b._w=b.offsetWidth;b._h=b.offsetHeight;}
            tagsList.push({b,x:(v.x+1)/2*w,y:(1-v.y)/2*h,w:b._w+6,h:b._h+4,hidden:v.z>=1});
        }
        // Подписи не налезают друг на друга и не уходят под окна сверху и снизу:
        // раздвигаем пересекающиеся пары по той оси, где нужно сдвинуть меньше.
        const fit=t=>{t.x=Math.max(t.w/2+4,Math.min(w-t.w/2-4,t.x));t.y=Math.max(lo+t.h/2,Math.min(hi-t.h/2,t.y));};
        tagsList.forEach(fit);
        for(let n=0;n<30;n++){
            let moved=false;
            for(let i=0;i<tagsList.length;i++)for(let j=i+1;j<tagsList.length;j++){
                const a=tagsList[i],c=tagsList[j];
                const ox=(a.w+c.w)/2-Math.abs(a.x-c.x),oy=(a.h+c.h)/2-Math.abs(a.y-c.y);
                if(ox<=0||oy<=0)continue;
                moved=true;
                if(ox<oy*1.6){const d=(ox/2+.5)*(a.x<c.x?-1:1);a.x+=d;c.x-=d;}
                else{const d=(oy/2+.5)*(a.y<c.y?-1:1);a.y+=d;c.y-=d;}
                fit(a);fit(c);
            }
            if(!moved)break;
        }
        for(const t of tagsList){t.b.style.left=t.x+'px';t.b.style.top=t.y+'px';t.b.style.visibility=t.hidden?'hidden':'';}
    }
    // Куда грузить лес и землю, пока открыт выбор (место может быть далеко от жителя).
    const focus=()=>open?{x:place.cx,z:place.cz}:null;
    return {show,close,view,chipState,focus,get open(){return open;}};
}

// The old ground is part of a saved house. Never infer an empty lot from a
// missing avatar, a failed read, or an owner list which has not loaded yet.
function freshTerrain(){
    if(globalThis.HomeHood?.visiting)return false;
    try{
        const save=localStorage.getItem('riverside.walk.earth.v1');
        if(save!=null)return JSON.parse(save)?.accessTerrain===1;
        for(let i=0;i<localStorage.length;i++){
            if(/^riverside\.walk\.(house\.|furniture\.|farm\.|stakes\.|homeplot\.)/.test(localStorage.key(i)))return false;
        }
        return true;
    }catch{return false;}
}
function prepareAccess(world){
    if(world.accessTerrain)return;
    world.accessTerrain=1;
    // Shared lanes follow plot boundaries. Approach the northern estates
    // from the same bank, even if another district square looks closer.
    function lane(id,start,waypoints){
        const samples=cityPlan.smoothLine([[start.x,start.z],...waypoints]);
        const rise=({d1:5,d2:2,d8:3.98})[id]||0;
        for(const [i,q] of samples.entries()){
            const t=Math.max(0,Math.min(1,(i-5)/(id==='d8'?48:68)));
            q.y=start.y+rise*t*t*(3-2*t);q.wet=0;
        }
        if(id==='valley-east')for(const q of samples){
            const t=Math.max(0,Math.min(1,(q.z-11)/7));q.y+=(9.3-q.y)*t*t*(3-2*t);
        }
        cityPlan.accessRoad({access:true,kind:'dirt',half:2.15,core:3.5,blend:8.5,to:id,samples});
    }
    const links=[[2,-1],[5,-1],[10,48],[1,-1],[7,143],[6,-1],[8,69],[2,-1]];
    for(const [i,e] of homeEstates.entries()){
        const [r,j]=links[i],p=cityPlan.roads[r].samples.at(j),x=e.cx-.5,z=e.cz-.5;
        const east=Math.abs(p.x-x)>Math.abs(p.z-z);
        const dx=east?Math.sign(p.x-x):0,dz=east?0:Math.sign(p.z-z);
        // The southern pair in d8 already fronts north-4. Its occupied
        // city block must not be crossed by the northern approach.
        if(e.id==='d1')lane(e.id,p,[[67,-137],[65,-165],[70,-191],[68,-214],[59,-237],[42,-246],[x,-256],[x,-282]]);
        else if(e.id==='d2')lane(e.id,p,[[-135,181],[-145,196],[-147,218],[-151,241],[-145,z],[-129,z],[-100,z]]);
        else if(e.id==='d8')lane(e.id,p,[[51,-116],[30,-109],[24,-102],[28,-95],[40,-95],[60,-95]]);
        else lane(e.id,p,[[x+30*dx,z+30*dz],[x-19*dx,z-19*dz]]);
    }
    // The last river lot was too steep for the old automatic pad search.
    world.homePads['home-2-2']??={x:-16,z:102};
    const west=cityPlan.samples[0];
    for(const x of [-50.5,-25.5]){
        const arc=Array.from({length:11},(_,i)=>[x+6-6*Math.sin(i*Math.PI/20),west.z+6-6*Math.cos(i*Math.PI/20)]);
        lane('valley'+x,west,[...arc,[x,108]]);
    }
    lane('valley-east',cityPlan.samples.find(p=>p.x>=16.5),[[17,108]]);
    // Round the foot of the western ridge outside the pads, leaving the
    // river strip and the rim vertices shared with streamed chunks intact.
    for(let j=1;j<world.depth-1;j++)for(let i=1;i<world.width-1;i++){
        const x=world.x+i-.5,k=j*world.width+i;
        if(x>-12)continue;
        const t=Math.min(1,i/9,j/8,(world.depth-1-j)/9,(-12-x)/9);
        hLower(world.heights,k,t*t*(3-2*t));
    }
    function hLower(h,k,w){
        const y=.5+.5*h[k];if(y>10)h[k]-=2*w*(y-10)*.88;
    }
    levelLots(world,Object.entries(world.homePads).map(([id,p])=>({...p,lot:{id}})));
    world.plants=world.plants.filter(([x,z])=>!cityPlan.paved(x,z));
}
function levelLots(world,pads){
    const h=world.heights;
    for(const p of pads){
        const lane=cityPlan.drives.find(r=>r.to===p.lot.id.split('-')[0]);
        const y=lane?.to==='d8'&&p.lot.r===1?9.3:(lane?.samples.at(-1).y??(p.x>0?9.3:9.1));
        for(let dz=-16;dz<=16;dz++)for(let dx=-16;dx<=16;dx++){
            const i=p.x+dx-world.x,j=p.z+dz-world.z;
            if(i<0||j<0||i>=world.width||j>=world.depth)continue;
            const x=i+world.x-.5,z=j+world.z-.5,e=world.estate;
            const edge=e?Math.min(x-e.x0+.5,e.x1+.5-x,z-e.z0+.5,e.z1+.5-z):Math.min(i,j,world.width-1-i,world.depth-1-j);
            const k=j*world.width+i,v=.5+.5*h[k];
            if(v<riverLevel+.25||edge<=0)continue;
            const d=Math.max(Math.abs(x-p.x),Math.abs(z-p.z));
            const t=Math.max(0,Math.min(1,(15-d)/8.5,edge/1.5));
            h[k]+=(y-v)*2*t*t*(3-2*t);
        }
    }
}
