'use strict';

// Жизнь за городом (20.12.2026): у дороги на «Сосновый бор», между дорогой и рекой,
// стоит хутор. Фермер Степан утром пашет поле на тракторе, днём чинит его,
// фермерша Галя кормит кур и собирает яйца, на мостках у реки сидят рыбаки.
// Часы общие с городом (TownLife.clock): одна минута = 1,5 с. Вдали считается только
// расписание, модели жителей грузятся, когда герой подходит ближе.
// С ними можно поговорить (касание) и помочь им — круглый значок-картинка рядом
// с жителем (дети не читают). За помощь — яйца, рыба, морковь и немного монет.
//
// Часть без THREE (её читают frontier.js, walk.js и тесты):
//   countryFarm               — где поле, двор, загон, курятник, стоянка трактора
//   countryFarmClear(x,z,m)   — тут не растут деревья и кусты (как litterDumpClear)
//   CountryLife               — расписание жителей: roles, sample(role,minute), plow(minute)
// createCountryLife(THREE,opts) — сами жители, трактор, поле, куры, значки помощи.
//
// Расписание жителей ведёт общий «мозг» города (town-brain.js, TownBrain.role),
// одно на весь мир: места и жители хутора записаны там как «country.…».

// Поле — к северу от дороги, двор — за полем (южнее, у дороги, стоят внедорожники street-cars.js, x −25).
const countryFarm=Object.freeze({
    field:Object.freeze({x0:-52,x1:-32,z0:-29,z1:-13}),
    yard:Object.freeze({x0:-48,x1:-31,z0:-41,z1:-30}),
    pen:Object.freeze({x0:-46,x1:-40.5,z0:-40,z1:-34.5,gate:[-37.8,-36.6]}),   // калитка на восточной стороне (z от…до)
    coop:Object.freeze({x:-44.9,z:-37.2,yaw:Math.PI/2}),                         // дверца смотрит на восток, внутрь загона
    park:Object.freeze({x:-36,z:-33.4,yaw:0}),                                   // трактор носом к полю (на юг)
    lanes:7,lane:2,headland:2
});
function countryFarmClear(x,z,m=0){
    const in_=(r,pad)=>x>r.x0-pad&&x<r.x1+pad&&z>r.z0-pad&&z<r.z1+pad;
    return in_(countryFarm.field,m+1.5)||in_(countryFarm.yard,m+.5);
}

const CountryLife=(()=>{
    const F=countryFarm,minuteMs=1500,day=1440;
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    // Места. yaw — куда смотрит житель, когда стоит на месте.
    const places={
        road:{x:-15.4,z:9.6,hidden:true},                 // ушёл по дороге к мосту (дома)
        lane:{x:-32.2,z:-30.6},                           // угол двора у поля
        tractor:{x:F.park.x+1.45,z:F.park.z-1.1,yaw:-Math.PI/2}, // у заднего колеса трактора
        lunch1:{x:-38.6,z:-31.2,yaw:Math.PI/2},
        lunch2:{x:-37.3,z:-31.2,yaw:-Math.PI/2},
        gateOut:{x:-39.5,z:-37.2},gateIn:{x:-41.5,z:-37.2},
        feed:{x:-42.4,z:-36.2,yaw:-Math.PI*.6},
        eggs:{x:-42.9,z:-37.6,yaw:-Math.PI/2},
        edgeN:{x:-31.2,z:-14.2,yaw:-Math.PI/2},edgeM:{x:-31.2,z:-20.5,yaw:-Math.PI/2},edgeS:{x:-31.2,z:-27,yaw:-Math.PI/2},
        bridge:{x:-11.5,z:15.2,hidden:true},
        bankN:{x:-5.6,z:21},bank45:{x:-5,z:40},bank60:{x:-4.6,z:58},bank80:{x:-4.8,z:80},bank95:{x:-6.4,z:94}
    };
    // Мостки: два у западного берега (z=45 и z=105). Третьи (z=75) — у врача из города.
    function pierPlaces(piers){
        for(const [id,z] of [['p45',45],['p105',105]]){
            const p=piers?.find(q=>Math.abs(q.z-z)<1);
            const root=p?{x:p.x0,z:p.z}:{x:z===45?-3.4:-6.15,z};
            const end=p?{x:p.end.x-(p.dir||1)*.15,z:p.z}:{x:root.x+5.5,z};
            places[id+'root']={x:root.x-.4,z:root.z};
            places[id]={x:end.x,z:end.z,yaw:Math.PI/2*(p?.dir||1),deck:p?.deck};
        }
    }
    // Дороги между местами (точки по пути). Ключ «откуда>куда», обратный путь — тот же наоборот.
    const via={
        'road>lane':[[-19.8,5],[-23.6,2.2],[-28.4,-2.4],[-31.1,-7.5],[-31.1,-22],[-31.4,-28.6]],
        'lane>gateOut':[[-34.2,-31.4],[-38.4,-35.2]],
        'lane>tractor':[[-33.8,-31.6]],
        'lane>lunch1':[[-35.5,-30.7]],'lane>lunch2':[[-35.5,-30.7]],
        'gateIn>feed':[],'gateIn>eggs':[],
        'lane>edgeN':[[-31.2,-24]],'lane>edgeM':[[-31.2,-24]],'lane>edgeS':[],
        'bridge>p45root':[[-8.2,17.6],[-5.6,21],[-5,40]],
        'bridge>p105root':[[-8.2,17.6],[-5.6,21],[-5,40],[-4.6,58],[-4.8,80],[-6.4,94],[-6.8,101]],
    };
    function route(from,to){
        if(from===to)return [{x:places[to].x,z:places[to].z}];
        if(from.startsWith('edge')&&to.startsWith('edge'))return [places[from],places[to]].map(p=>({x:p.x,z:p.z}));
        const key=from+'>'+to,back=to+'>'+from;
        let mid=via[key]||(via[back]?[...via[back]].reverse():null);
        // Пути через узлы: всё во дворе идёт через «lane», внутрь загона — через калитку.
        if(!mid){
            const hub=a=>a==='road'?'road':a.startsWith('p')&&a.length>2||a==='bridge'?'bridge':
                ['feed','eggs','gateIn'].includes(a)?'pen':'yard';
            const ha=hub(from),hb=hub(to);
            if(ha==='pen'&&hb!=='pen')return [...route(from,'gateIn'),...route('gateOut',to).slice(0)];
            if(hb==='pen'&&ha!=='pen')return [...route(from,'gateOut'),...route('gateIn',to)];
            if(ha==='road'&&hb==='yard'&&to!=='lane')return [...route(from,'lane'),...route('lane',to).slice(1)];
            if(hb==='road'&&ha==='yard'&&from!=='lane')return [...route(from,'lane'),...route('lane',to).slice(1)];
            if(from==='p45root'&&to==='p45'||from==='p105root'&&to==='p105')mid=[];
            else if(ha==='yard'&&hb==='yard'&&from!=='lane'&&to!=='lane'&&(via[from+'>lane']||via['lane>'+from]||via[to+'>lane']||via['lane>'+to]))
                return [...route(from,'lane'),...route('lane',to).slice(1)];
            else mid=[];
        }
        const pts=[places[from],...mid.map(([x,z])=>({x,z})),places[to]];
        return pts.map(p=>({x:p.x,z:p.z}));
    }
    function measure(pts){
        let m=0;const out=[];
        for(const [i,p] of pts.entries()){
            if(i)m+=dist(pts[i-1],p);
            if(!out.length||dist(out[out.length-1],p)>.001)out.push({x:p.x,z:p.z,m});
        }
        return out;
    }
    function point(r,m){
        for(let i=1;i<r.length;i++){
            const a=r[i-1],b=r[i];
            if(m>b.m&&i<r.length-1)continue;
            const t=Math.min(1,Math.max(0,(m-a.m)/((b.m-a.m)||1)));
            return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,yaw:Math.atan2(b.x-a.x,b.z-a.z)};
        }
        const p=r[r.length-1]||{x:0,z:0};return {x:p.x,z:p.z,yaw:0};
    }

    // Пахота: «змейкой» по полосам вдоль x, разворот полукругом на краю поля.
    // Два прохода (вспашка и боронование), затем назад на стоянку.
    function plowRoute(){
        // Со стоянки на северную полосу, потом полосами на юг.
        const f=F.field,xa=f.x1-F.headland,xb=f.x0+F.headland,pts=[{x:F.park.x,z:F.park.z},{x:F.park.x+.4,z:-30.2},{x:-33.2,z:-28.2}];
        const zs=Array.from({length:F.lanes},(_,k)=>f.z0+F.headland+k*F.lane);
        const lanes=[];
        function pass(order,flip=false){
            for(const [n,k] of order.entries()){
                const z=zs[k],east=(n%2===0)!==flip;
                const [s,e]=east?[xa,xb]:[xb,xa];       // нечётные полосы — обратно
                const start=pts.length;
                pts.push({x:s,z},{x:e,z});
                lanes.push({k,from:start,to:start+1});
                if(n<order.length-1){
                    const z2=zs[order[n+1]],cx=e+(east?-1:1)*.2,r=Math.abs(z2-z)/2,mz=(z+z2)/2;
                    for(let a=1;a<6;a++){const t=Math.PI*a/6;pts.push({x:cx+(east?-1:1)*Math.sin(t)*r,z:mz+(z-mz)*Math.cos(t)});}
                }
            }
        }
        const order=zs.map((_,k)=>k);
        pass(order);
        // Петля на краю поля и второй проход в обратном порядке (с запада на восток).
        const last=pts[pts.length-1];
        pts.push({x:last.x-1.1,z:last.z-.9},{x:last.x-1.9,z:last.z},{x:last.x-1.1,z:last.z+.9});
        pass([...order].reverse(),true);
        pts.push({x:-33.2,z:-28.2},{x:F.park.x+.4,z:-30.2},{x:F.park.x,z:F.park.z});
        const r=measure(pts);
        // Метры, на которых трактор проходит конец полосы первого прохода.
        const done=lanes.slice(0,F.lanes).map(l=>({k:l.k,m:r.find(p=>Math.abs(p.x-pts[l.to].x)<1e-6&&Math.abs(p.z-pts[l.to].z)<1e-6)?.m??0,
            start:r.find(p=>Math.abs(p.x-pts[l.from].x)<1e-6&&Math.abs(p.z-pts[l.from].z)<1e-6)?.m??0}));
        return {route:r,length:r[r.length-1].m,done,zs};
    }
    const plow=plowRoute();
    // Часы работы трактора: утром пашет, после обеда сеет (тот же путь медленнее).
    const drives=[{at:420,end:570,kind:'plow'},{at:840,end:1010,kind:'sow'}];

    const roles=[
        {id:'stepan',name:'Степан',job:'Фермер',art:'tractor',look:{name:'Степан',base:'ilya',height:1.8,
            shape:{weight:.7,face_fat:.4,jaw:.4,nose_size:.3,brows:.2},skin:'#e2b48e',hairStyle:4,hairColor:'#6d6a66',cloth:'#4a5a3a',
            makeup:{lip:0,lipColor:'#b0304a',blush:0,blushColor:'#e8807a',shadow:0,shadowColor:'#8a5a9a',liner:0},glasses:-1,hat:-1,earrings:-1,
            outfit:{suit:'male_worksuit01',shoes:'mindfront_shoes_biker_boots_male',hat:'elvs_male_flat_cap1',tint:{}}},
            agenda:[[0,'road','Спит'],[362,'lane','Идёт на работу'],[402,'tractor','Заводит трактор'],
                [420,'tractor','Пашет поле','drive'],[572,'edgeN','Смотрит на пашню'],[600,'edgeM','Проверяет землю','harvest'],[640,'edgeS','Проверяет землю','harvest'],
                [690,'lunch1','Обедает','eat'],[745,'tractor','Чинит трактор','repair'],
                [840,'tractor','Сеет','drive'],[1012,'tractor','Моет трактор','wash'],[1060,'lunch1','Отдыхает'],[1110,'road','Идёт домой']]},
        {id:'galya',name:'Галя',job:'Фермерша',art:'hen',look:{name:'Галя',base:'lina',height:1.64,
            shape:{weight:.55,face_fat:.35,cheeks:.4,nose_tip:.2},skin:'#efcbb0',hairStyle:35,hairColor:'#7a4a2a',cloth:'#9a3a3a',
            makeup:{lip:.3,lipColor:'#b0505a',blush:.4,blushColor:'#e8807a',shadow:0,shadowColor:'#8a5a9a',liner:0},glasses:-1,hat:-1,earrings:-1,
            outfit:{top:'janexx_old_female_sweater',bottom:'mindfront_female_trousers_1',shoes:'punkduck_winter_boots',tint:{}}},
            agenda:[[0,'road','Спит'],[355,'lane','Идёт на ферму'],[392,'feed','Кормит кур','plant'],[425,'eggs','Собирает яйца','harvest'],
                [470,'feed','Наливает воду курам','pick'],[505,'edgeS','Полет поле','harvest'],[560,'edgeM','Полет поле','harvest'],[620,'edgeN','Полет поле','harvest'],
                [690,'lunch2','Обедает','eat'],[745,'feed','Кормит кур','plant'],[790,'eggs','Собирает яйца','harvest'],
                [840,'lunch2','Отдыхает'],[900,'feed','Кормит кур','plant'],[960,'eggs','Собирает яйца','harvest'],[1020,'lunch2','Отдыхает'],[1100,'road','Идёт домой']]},
        {id:'petrovich',name:'Петрович',job:'Рыбак',art:'fish',look:{name:'Петрович',base:'mark',height:1.76,
            shape:{weight:.4,face_fat:.3,nose_length:.4,brows:-.3,face_long:.2},skin:'#e6bb98',hairStyle:21,hairColor:'#a8a8a8',cloth:'#3a4a5a',
            makeup:{lip:0,lipColor:'#b0304a',blush:0,blushColor:'#e8807a',shadow:0,shadowColor:'#8a5a9a',liner:0},glasses:-1,hat:-1,earrings:-1,
            outfit:{top:'toigo_fisherman_sweater',bottom:'cortu_cargo_pants',shoes:'toigo_ankle_boots_male',hat:'mindfront_fishing_hat_01',tint:{}}},
            agenda:[[0,'bridge','Спит'],[300,'p45root','Идёт на рыбалку'],[323,'p45','Рыбачит','fish'],[700,'bridge','Несёт улов домой'],
                [1000,'p45root','Идёт на вечернюю рыбалку'],[1023,'p45','Рыбачит','fish'],[1230,'bridge','Идёт домой']]},
        {id:'mitya',name:'Митя',job:'Юный рыбак',art:'fish',look:{name:'Митя',base:'ilya',height:1.5,
            shape:{weight:-.5,muscle:-.4,nose_tip:.5,face_long:-.2,cheeks:.3},skin:'#f2d2b8',hairStyle:28,hairColor:'#b5651d',cloth:'#2f5d9e',
            makeup:{lip:0,lipColor:'#b0304a',blush:.2,blushColor:'#e8807a',shadow:0,shadowColor:'#8a5a9a',liner:0},glasses:-1,hat:-1,earrings:-1,
            outfit:{top:'elvs_hooded_sweat_jacket1',bottom:'punkduck_male_classic_jeans',shoes:'punkduck_running_shoes_01',tint:{}}},
            agenda:[[0,'bridge','Спит'],[560,'p105root','Бежит на рыбалку'],[601,'p105','Рыбачит','fish'],[780,'bridge','Обедает дома'],
                [880,'p105root','Бежит на рыбалку'],[921,'p105','Рыбачит','fish'],[1150,'bridge','Идёт домой']]},
    ];
    // Зимой река подо льдом: рыбаки не удят, а гуляют у реки и помогают на хуторе.
    if(globalThis.WorldWeather?.winter){
        const day={
            petrovich:[[0,'bridge','Спит'],[420,'p45root','Идёт к реке'],[445,'p45','Смотрит на лёд'],[600,'lunch1','Идёт в гости к Степану'],
                [745,'p45root','Гуляет у реки'],[960,'bridge','Идёт домой']],
            mitya:[[0,'bridge','Спит'],[560,'p105root','Бежит к реке'],[601,'p105','Смотрит на лёд'],[690,'feed','Кормит кур','plant'],
                [860,'p105root','Гуляет у реки'],[1000,'bridge','Идёт домой']]
        };
        for(const r of roles)if(day[r.id])r.agenda=day[r.id];
    }
    const speeds={stepan:1.25,galya:1.15,petrovich:1.05,mitya:1.6};
    // Расписание считает общий мозг TownBrain (town-brain.js): места хутора и жители
    // записаны там под именами «country.…», как дворники и почтальон города.
    // Дороги между делами — через узлы хутора (route()), их кладём в via мозга.
    const brain=()=>globalThis.TownBrain;
    const pid=id=>'country.'+id;
    let built=null;
    function build(piers){
        const B=brain();
        if(!B)throw new Error('country-life.js: нужен town-brain.js');
        pierPlaces(piers);
        for(const [id,p] of Object.entries(places))B.place(pid(id),{x:p.x,z:p.z,yaw:p.yaw??0,indoor:!!p.hidden});
        built=roles.map(r=>{
            const speed=speeds[r.id],via={};
            r.agenda.forEach(([,where],i,list)=>{
                const prev=(list[i-1]||list[list.length-1])[1];
                if(prev!==where)via[pid(prev)+'>'+pid(where)]=route(prev,where).slice(1,-1).map(p=>[p.x,p.z]);
            });
            const role=B.get(B.role(pid(r.id),{name:r.name,job:r.job,speed,via,country:true,
                agenda:r.agenda.map(([at,where,action,anim='idle'])=>[at,pid(where),B.jobs['country-'+anim]?'country-'+anim:
                    B.job('country-'+anim,{anim,icon:r.art,label:action}),{label:action,anim}])}));
            // Когда дойдёт (минута города) — для проверки расписания.
            B.sample(role,0);const entries=role.compiled;
            const agenda=r.agenda.map(([at,where,action,anim='idle'],i)=>{
                const e=entries[i];
                return {at,where,action,anim,length:e.length,arrive:at+e.travel/(minuteMs/1000)};
            });
            return {...r,speed,agenda,brain:role};
        });
        return built;
    }
    // Где трактор и что с полем в эту минуту.
    function tractor(minute){
        for(const d of drives){
            if(minute<d.at||minute>=d.end)continue;
            const m=Math.min(plow.length,(minute-d.at)/(d.end-d.at-2)*plow.length);
            const p=point(plow.route,m),ahead=point(plow.route,Math.min(plow.length,m+.8));
            const moving=m<plow.length;
            return {x:p.x,z:p.z,yaw:moving?Math.atan2(ahead.x-p.x,ahead.z-p.z):F.park.yaw,moving,kind:d.kind,m};
        }
        return {x:F.park.x,z:F.park.z,yaw:F.park.yaw,moving:false,kind:null,m:0};
    }
    // Какие полосы сегодня свежевспаханы (0…1 для каждой полосы).
    function furrows(minute){
        const d=drives[0];
        return plow.done.map(l=>{
            if(minute<d.at)return 0;
            if(minute>=d.end)return 1;
            const m=(minute-d.at)/(d.end-d.at-2)*plow.length;
            return Math.min(1,Math.max(0,(m-l.start)/((l.m-l.start)||1)));
        });
    }
    function sample(r,minute){
        const b=brain().sample(r.brain,minute),e=r.agenda[r.brain.compiled.indexOf(b.entry)];
        const next=r.agenda[r.agenda.indexOf(e)+1];
        const walk=b.walk,place=places[e.where];
        // У мозга yaw идёт «от следующей точки к прошлой», у моделей хутора — по ходу.
        const p={x:b.x,z:b.z,yaw:walk?b.yaw+Math.PI:place.yaw??0};
        let job=walk?'walk':e.anim,driving=false;
        if(!walk&&e.anim==='drive'){
            const t=tractor(minute);
            if(t.kind){driving=true;Object.assign(p,{x:t.x,z:t.z,yaw:t.yaw});job='drive';}
            else job='repair';
        }
        if(!walk&&place.deck)p.deck=place.deck;
        return {...p,walk,job,driving,action:walk?(['road','bridge','lane'].includes(e.where)||e.where.endsWith('root')?e.action:'Идёт'):e.action,
            hidden:!walk&&!!place.hidden,at:e,next,minute,where:e.where};
    }
    return {places,roles,build,sample,tractor,furrows,plow,drives,route,point,minuteMs,day,get built(){return built;}};
})();

function createCountryLife(THREE,{scene,camera,collision,player,mobile,shadow,ground,farm,earth,prepare}){
    const F=countryFarm,store={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)};
    const now=typeof TownLife!=='undefined'?TownLife.clock(store):()=>435+performance.now()/1500;
    const roles=CountryLife.build(globalThis.fishingPiers?.piers);
    const root=new THREE.Group();root.name='country-life';scene.add(root);
    const v=new THREE.Vector3();
    const saveKey='riverside.walk.country.v1';
    let saved={};try{saved=JSON.parse(localStorage.getItem(saveKey)||'{}')||{};}catch{}
    const keep=()=>{try{localStorage.setItem(saveKey,JSON.stringify(saved));}catch{}};

    // ---------- поле ----------
    // Пашня — сетка по рельефу с текстурой farm_soil (Poly Haven, CC0), как земля под лопатой.
    const loaderT=new THREE.TextureLoader();
    function soilTexture(url){
        const t=loaderT.load(url);
        t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
        return t;
    }
    const soilMap=soilTexture('models/ground-soil.webp'),dirtMap=soilTexture('models/ground-dirt.webp');
    // Сетка по рельефу. Треугольники идут колонками по x (с запада или с востока),
    // чтобы полосу можно было «дорисовывать» за трактором через drawRange.
    function drape(x0,x1,z0,z1,step,lift,material,fromEast=false){
        const nx=Math.max(1,Math.round((x1-x0)/step)),nz=Math.max(1,Math.round((z1-z0)/step));
        const pos=[],uv=[],uv1=[],index=[];
        for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){
            const x=x0+(x1-x0)*i/nx,z=z0+(z1-z0)*j/nz;
            pos.push(x,ground(x,z)+lift,z);uv.push(x/3.2,z/3.2);uv1.push(i/nx,j/nz);
        }
        const at=(i,j)=>j*(nx+1)+i;
        for(let c=0;c<nx;c++){
            const i=fromEast?nx-1-c:c;
            for(let j=0;j<nz;j++)index.push(at(i,j),at(i,j+1),at(i+1,j),at(i+1,j),at(i,j+1),at(i+1,j+1));
        }
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
        g.setAttribute('uv1',new THREE.Float32BufferAttribute(uv1,2));
        g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
        g.userData.columns=nx;g.userData.perColumn=nz*6;
        const m=new THREE.Mesh(g,material);m.receiveShadow=true;root.add(m);return m;
    }
    const f=F.field;
    // Край пашни не обрезан ровно: прозрачность тает к краю с неровной «бахромой» травы.
    function edgeMask(w,h,soft,seed){
        const c=document.createElement('canvas');c.width=w;c.height=h;
        const g=c.getContext('2d'),img=g.createImageData(w,h);
        const n=(x,y)=>{const v=Math.sin(x*12.9898+y*78.233+seed)*43758.5453;return v-Math.floor(v);};
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const ex=Math.min(x,w-1-x)/(w*soft[0]),ey=Math.min(y,h-1-y)/(h*soft[1]);
            const wob=.35*(Math.sin(x*.21+seed)+Math.cos(y*.17-seed))*.5+.5*(n(x>>2,y>>2)-.5);
            const a=Math.max(0,Math.min(1,Math.min(ex,ey)*1.25+wob*.35-.1));
            const i=(y*w+x)*4;img.data[i]=img.data[i+1]=img.data[i+2]=Math.round(a*a*(3-2*a)*255);img.data[i+3]=255;
        }
        g.putImageData(img,0,0);
        const t=new THREE.CanvasTexture(c);t.channel=1;return t;
    }
    // Невспаханное поле — сухая утоптанная земля (Poly Haven dirt), свежая пашня — тёмная farm_soil.
    const dry=new THREE.MeshLambertMaterial({map:dirtMap,color:0xc4b8a8,alphaMap:edgeMask(128,128,[.07,.08],1.7),transparent:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    drape(f.x0,f.x1,f.z0,f.z1,1,.03,dry).renderOrder=1;
    // Свежие борозды: полоса на каждый проход трактора, темнее и влажнее.
    // Чётные полосы трактор идёт с востока на запад, нечётные — обратно.
    const fresh=new THREE.MeshLambertMaterial({map:soilMap,color:0x6c5c52,alphaMap:edgeMask(128,16,[.03,.3],4.1),transparent:true,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});
    const strips=CountryLife.plow.zs.map((z,k)=>{
        const m=drape(f.x0+.4,f.x1-.4,z-F.lane/2,z+F.lane/2,.5,.05,fresh,k%2===0);
        m.visible=false;m.renderOrder=2;return m;
    });
    function showFurrows(minute){
        CountryLife.furrows(minute).forEach((t,i)=>{
            const s=strips[i],g=s.geometry;s.visible=t>0;
            if(t>0)g.setDrawRange(0,Math.max(1,Math.ceil(t*g.userData.columns))*g.userData.perColumn);
        });
    }

    // ---------- двор: курятник, загон, куры ----------
    const props=farm?.props;
    const pen=F.pen;
    const solids=[];
    if(props){
        const coop=props.coop();coop.position.set(F.coop.x,ground(F.coop.x,F.coop.z),F.coop.z);coop.rotation.y=F.coop.yaw;
        coop.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;}});root.add(coop);
        solids.push({x:F.coop.x+.15,z:F.coop.z,hw:.8,hd:1.05,rot:0});
        // Жердевой забор из пролётов по 1 м, на западе калитка (проход открыт).
        const {geometry,material}=props.fence('rustic'),spans=[];
        const W=pen.x1-pen.x0,D=pen.z1-pen.z0;
        for(let i=0;i<Math.round(W);i++){spans.push([pen.x0+i+.5,pen.z0,0],[pen.x0+i+.5,pen.z1,0]);}
        for(let i=0;i<Math.round(D);i++){
            const z=pen.z0+i+.5;
            if(z>pen.gate[0]&&z<pen.gate[1])continue;
            spans.push([pen.x0,z,Math.PI/2],[pen.x1,z,Math.PI/2]);
        }
        const mesh=new THREE.InstancedMesh(geometry,material,spans.length),o=new THREE.Object3D();
        spans.forEach(([x,z,r],i)=>{
            o.position.set(x,ground(x,z)-.02,z);o.rotation.set(0,r,0);
            o.scale.set(r?D/Math.round(D):W/Math.round(W),1,1);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);
        });
        mesh.castShadow=true;mesh.receiveShadow=true;mesh.computeBoundingSphere();root.add(mesh);
        const t=.08;
        solids.push({x:(pen.x0+pen.x1)/2,z:pen.z0,hw:W/2,hd:t},{x:(pen.x0+pen.x1)/2,z:pen.z1,hw:W/2,hd:t},{x:pen.x1,z:(pen.z0+pen.z1)/2,hw:t,hd:D/2},
            {x:pen.x0,z:(pen.z0+pen.gate[0])/2,hw:t,hd:(pen.gate[0]-pen.z0)/2},{x:pen.x0,z:(pen.gate[1]+pen.z1)/2,hw:t,hd:(pen.z1-pen.gate[1])/2});
    }
    const hens=[];
    if(props)for(let i=0;i<(mobile?4:6);i++){
        const model=props.hen(i);root.add(model);
        hens.push({model,x:pen.x0+1+Math.random()*(pen.x1-pen.x0-2),z:pen.z0+1+Math.random()*(pen.z1-pen.z0-2.6),
            heading:Math.random()*6.28,goal:null,wait:Math.random()*2,peck:0,phase:Math.random()*6,speed:0});
    }
    let henCall=null;   // {x,z,until}: куры бегут к тому, кто сыплет зерно
    function updateHens(dt,near){
        if(!near){for(const h of hens)h.model.visible=false;return;}
        const t=performance.now()/1000;
        for(const h of hens){
            h.model.visible=true;
            const call=henCall&&henCall.until>t?henCall:null;
            if(call){h.goal={x:call.x+Math.sin(h.phase*7)*.55,z:call.z+Math.cos(h.phase*5)*.55};h.wait=0;}
            if(!h.goal&&(h.wait-=dt)<=0){
                h.goal={x:pen.x0+.6+Math.random()*(pen.x1-pen.x0-1.2),z:pen.z0+.6+Math.random()*(pen.z1-pen.z0-2.4)};
            }
            let moving=false;
            if(h.goal){
                const dx=h.goal.x-h.x,dz=h.goal.z-h.z,d=Math.hypot(dx,dz);
                if(d<.12){h.goal=null;h.wait=1+Math.random()*4;h.peck=1.2;}
                else{
                    const sp=call?1.1:.45,step=Math.min(d,sp*dt);
                    h.x+=dx/d*step;h.z+=dz/d*step;moving=true;
                    const want=Math.atan2(dx,dz),turn=Math.atan2(Math.sin(want-h.heading),Math.cos(want-h.heading));
                    h.heading+=turn*Math.min(1,dt*8);
                }
            }
            h.x=Math.min(pen.x1-.35,Math.max(pen.x0+.35,h.x));h.z=Math.min(pen.z1-.35,Math.max(pen.z0+.35,h.z));
            if(h.peck>0)h.peck=Math.max(0,h.peck-dt);
            h.phase+=dt;
            h.model.position.set(h.x,ground(h.x,h.z),h.z);h.model.rotation.y=h.heading;
            props.animateHen(h,dt,moving,call?1.1:.45);
        }
    }

    // ---------- трактор Степана ----------
    // Та же модель, что продаёт «Сельхозтехника» (фотоскан David Brown 25D, CC BY), в том же масштабе.
    const TK=1.4,rig=new THREE.Group();rig.name='country-tractor';root.add(rig);
    new THREE.GLTFLoader().load('models/tractor.glb',m=>{
        const s=m.scene;s.scale.setScalar(.136*TK);s.updateMatrixWorld(true);
        const box=new THREE.Box3().setFromObject(s,true),c=box.getCenter(new THREE.Vector3());
        s.position.set(-c.x,-box.min.y,-c.z);
        s.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;}});
        rig.add(s);
        prepare?.(rig);
    },undefined,err=>console.warn('country tractor',err));
    const seat={x:0,z:-.5*TK,y:1.0*TK};
    let tractorDelay=0,tractorState=CountryLife.tractor(0),honked=0;
    function placeTractor(minute,dt){
        const t=CountryLife.tractor(minute),p=player.position;
        // Если герой стоит перед трактором, Степан останавливается и сигналит.
        const fx=Math.sin(t.yaw),fz=Math.cos(t.yaw),dx=p.x-t.x,dz=p.z-t.z,ahead=dx*fx+dz*fz,sideways=Math.abs(dx*fz-dz*fx);
        const blocked=t.moving&&ahead>0&&ahead<4.4&&sideways<1.8&&Math.abs(p.y-ground(t.x,t.z))<2;
        if(blocked&&performance.now()-honked>6000){honked=performance.now();horn();}
        tractorState={...t,blocked};
        const y=ground(t.x,t.z);
        const turn=t.yaw-rig.rotation.y,a=Math.atan2(Math.sin(turn),Math.cos(turn));
        if(dt>.5||rig.userData.first===undefined){rig.rotation.y=t.yaw;rig.userData.first=1;}
        else rig.rotation.y+=a*Math.min(1,dt*4);
        rig.position.set(t.x,y,t.z);
        // Наклон по склону вдоль корпуса.
        const L=1.8,front=ground(t.x+fx*L,t.z+fz*L),back=ground(t.x-fx*L,t.z-fz*L);
        rig.rotation.x=0;rig.rotation.order='YXZ';rig.rotation.x=-Math.atan2(front-back,2*L);
        return blocked;
    }
    // Гудок идёт через общий звук игры (game-audio.js): выключил «Звук» — фермер молчит.
    function horn(){
        try{
            const A=globalThis.GameAudio;
            if(!A?.enabled())return;
            const ctx=A.wake(),out=A.output;
            if(!ctx||!out)return;
            const tm=ctx.currentTime,g=ctx.createGain(),fl=ctx.createBiquadFilter();fl.type='lowpass';fl.frequency.value=1600;
            const d=Math.hypot(player.position.x-rig.position.x,player.position.z-rig.position.z);
            const loud=.07*Math.max(0,1-d/30);
            g.gain.setValueAtTime(0,tm);g.gain.linearRampToValueAtTime(loud,tm+.03);g.gain.setValueAtTime(loud,tm+.35);g.gain.linearRampToValueAtTime(0,tm+.42);
            for(const hz of [392,494]){const o=ctx.createOscillator();o.type='square';o.frequency.value=hz;o.connect(fl);o.start(tm);o.stop(tm+.45);}
            fl.connect(g);g.connect(out);
        }catch{}
    }
    // Твёрдое: курятник, забор загона, трактор.
    collision?.add((x0,z0,x1,z1,out)=>{
        if(x1<-58||x0>-26||z1<-45||z0>-8)return;
        for(const s of solids)out.push(s);
        out.push({x:rig.position.x,z:rig.position.z,hw:1.05,hd:2.05,rot:rig.rotation.y});
    });

    // ---------- жители ----------
    const people=roles.map(r=>({role:r,slot:null,sample:null,delay:0,last:0,loading:false,goodwill:0}));
    const stepan=people.find(c=>c.role.id==='stepan');
    let loading=false;
    function load(c){
        const look=c.role.look;
        loading=c.loading=true;
        const base=PersonLook.BASES[look.base]||1.75;
        loadForestActor('resident',look.height||base,look.base,look).then(actor=>{
            const body=actor.body;body.name='country-'+c.role.id;body.visible=false;root.add(body);
            const unshade=shadow?.(body);
            c.slot={actor,unshade,rod:null};
            c.target={body,actor,height:actor.height,id:'country-'+c.role.id,name:c.role.name,model:look.base,
                portrait:'../ui/toys/'+c.role.art+'.webp',citizen:true,
                joy:()=>Math.min(100,55+c.goodwill),
                greeting:()=>greeting(c),
                reply:topic=>reply(c,topic),
                act(kind){const tm=Date.now();if(tm-c.last<20000)return 0;c.last=tm;const old=c.goodwill;c.goodwill=Math.min(45,old+(kind==='joke'?8:4));return c.goodwill-old;}};
            return Promise.resolve(prepare?.(body));
        }).catch(err=>{c.retry=Date.now()+60000;console.warn('country',c.role.name,err);}).finally(()=>{loading=c.loading=false;});
    }
    const lines={
        stepan:{drive:'Пашу поле, чтобы посадить картошку и морковку!',repair:'Подкручу гайку, и трактор снова поедет. Поможешь?',
            eat:'Вкусный обед у Гали!',harvest:'Земля мягкая, хорошая.',wash:'Чистый трактор работает веселее.',idle:'Хороший сегодня день.'},
        galya:{plant:'Цып-цып-цып! Кушайте зёрнышки.',harvest:'Сколько яиц сегодня снесли курочки!',pick:'Курочкам нужна свежая водичка.',
            eat:'Приятного аппетита!',idle:'Курочки любят, когда с ними разговаривают.'},
        petrovich:{fish:'Тсс… Рыбка клюёт. Хочешь, поделюсь уловом?',idle:'Река сегодня спокойная.'},
        mitya:{fish:'Я уже поймал маленькую рыбку! А ты умеешь рыбачить?',idle:'Пойдём рыбачить вместе!'}
    };
    function greeting(c){
        const s=c.sample,l=lines[c.role.id];
        if(s?.driving)return l.drive;
        return l[s?.job]||l.idle||'Привет!';
    }
    function reply(c,topic){
        const s=c.sample;
        const list=[greeting(c),'Я '+c.role.job.toLowerCase()+'. Сейчас: '+(s?.action||'отдыхаю').toLowerCase()+'.','Приходи ещё, мне с тобой весело!'];
        return list[topic%list.length];
    }

    // ---------- значки «Помочь» ----------
    const css=document.createElement('style');css.textContent=`
.country-gift{position:fixed;left:0;top:0;z-index:7;width:46px;height:46px;margin:-23px 0 0 -23px;pointer-events:none;animation:country-gift 1.6s ease-out forwards}
@keyframes country-gift{from{transform:translateY(0) scale(.6);opacity:0}15%{opacity:1;transform:translateY(-10px) scale(1.1)}to{transform:translateY(-90px) scale(1);opacity:0}}
`;
    document.head.append(css);
    // Значок — общий «Помочь жителю» (ui/world-pins.js WorldPins.help): тот же, что у дворника в городе.
    const pin=document.createElement('button');pin.type='button';pin.className='country-pin';pin.hidden=true;
    document.body.append(pin);
    let pinFor=null,busy=null;
    function gift(art,x,y,delay=0){
        setTimeout(()=>{
            const img=document.createElement('img');img.className='country-gift';img.src='../ui/toys/'+art+'.webp';img.alt='';
            img.style.left=x+'px';img.style.top=y+'px';document.body.append(img);setTimeout(()=>img.remove(),1700);
        },delay);
    }
    // Что можно сделать вместе с жителем прямо сейчас.
    function helpFor(c){
        const s=c.sample;if(!s||s.walk||s.hidden)return null;
        const day=Math.floor(now()/CountryLife.day);
        const done=k=>!!saved[k];
        if(c.role.id==='galya'&&(s.job==='plant'||s.job==='pick'||s.job==='harvest')&&s.where!=='edgeN'&&s.where!=='edgeM'&&s.where!=='edgeS'){
            const k='galya-'+Math.floor(now()/120);  // раз в 2 игровых часа
            return saved[k]?null:{art:'seeds',key:k,anim:'plant',time:2.4,gifts:[['egg',2],['coins',3]],run:()=>{
                henCall={x:player.position.x,z:player.position.z,until:performance.now()/1000+6};
                earth?.receive?.('egg',2);earth?.pay?.(-3);
            },say:'Спасибо! Вот тебе яички.'};
        }
        if(c.role.id==='galya'&&s.job==='harvest'){
            const k='weed-'+Math.floor(now()/120);
            return saved[k]?null:{art:'spade',key:k,anim:'harvest',time:2.6,gifts:[['coins',4]],run:()=>earth?.pay?.(-4),say:'Вместе полоть быстрее!'};
        }
        if(c.role.id==='stepan'&&(s.job==='repair'||s.job==='wash')){
            const k='stepan-'+day;
            return done(k)?null:{art:'tools',key:k,anim:'dig',time:2.8,gifts:[['coins',6]],run:()=>{earth?.pay?.(-6);earth?.receive?.('carrot',2);},say:'Готово! Держи морковку за помощь.',extra:'carrot'};
        }
        if((c.role.id==='petrovich'||c.role.id==='mitya')&&s.job==='fish'){
            const k=c.role.id+'-'+day;
            const fish=c.role.id==='mitya'?'roach':'perch';
            return done(k)?null:{art:'fish',key:k,anim:'pick',time:1.8,gifts:[['fish',1]],run:()=>earth?.receive?.(fish,1),say:'Держи рыбку! Приходи завтра.'};
        }
        return null;
    }
    pin.onclick=()=>{
        const c=pinFor;if(!c||busy)return;
        const h=helpFor(c);if(!h)return;
        // Отметка «уже помог»: ключ содержит игровой день или двухчасовой отрезок. Старые убираем.
        const prefix=h.key.replace(/-\d+$/,'-');
        for(const k of Object.keys(saved))if(k.startsWith(prefix))delete saved[k];
        saved[h.key]=1;
        keep();
        busy={c,h,until:performance.now()/1000+h.time};
        globalThis.walkCountryHelp?.(h.anim,h.time,c.slot?.actor?.body.position);
        c.slot?.actor?.gesture?.('wave');c.slot?.actor?.react?.('smile');
        const r=pin.getBoundingClientRect(),x=r.left+r.width/2,y=r.top;
        h.run();
        h.gifts.forEach(([art,n],i)=>{for(let k=0;k<n;k++)gift(art,x+(k-(n-1)/2)*30+i*14,y,i*350+k*180);});
        if(h.extra)gift(h.extra==='carrot'?'food':h.extra,x+40,y,500);
        globalThis.KidHints?.speak?.(h.say);
        globalThis.Skills?.addXp?.(c.role.id==='stepan'?'craft':c.role.art==='fish'?'fishing':'garden',3);
        pin.hidden=true;
    };

    // ---------- кадр ----------
    let check=0,active=[];
    const surface=(x,z,s)=>s?.deck!=null?s.deck:ground(x,z);
    function update(dt,talking){
        const total=now(),minute=total%CountryLife.day,p=player.position;
        const dFarm=Math.hypot(p.x-(-35),p.z-(-15));
        const nearFarm=dFarm<70;
        root.visible=dFarm<150||people.some(c=>c.sample&&!c.sample.hidden&&Math.hypot(p.x-c.sample.x,p.z-c.sample.z)<60);
        // Поле и трактор видны издалека, куры — только вблизи.
        for(const c of people){
            const held=talking&&talking===c.target;
            const s=CountryLife.sample(c.role,minute-c.delay);
            // Беседа, помощь и герой перед трактором не сдвигают жителя с места (delay — в минутах
            // города), потом он понемногу догоняет расписание.
            const wait=held||busy?.c===c||c.role.id==='stepan'&&s.driving&&tractorState.blocked;
            if(wait)c.delay+=dt/1.5;
            else c.delay=Math.max(0,c.delay-dt/1.5*.35);
            c.sample=s;
        }
        // Трактор и борозды идут по часам Степана (с его задержкой).
        if(dFarm<150){const late=minute-stepan.delay;showFurrows(late);placeTractor(late,dt);}
        updateHens(dt,nearFarm&&dFarm<45);
        if((check-=dt)<=0){
            check=.4;
            active=people.filter(c=>c.sample&&!c.sample.hidden&&Math.hypot(p.x-c.sample.x,p.z-c.sample.z)<(c.slot?.actor?.body.visible?42:36))
                .sort((a,b)=>Math.hypot(p.x-a.sample.x,p.z-a.sample.z)-Math.hypot(p.x-b.sample.x,p.z-b.sample.z)).slice(0,mobile?3:4);
            for(const c of active)if(!c.slot&&!loading&&!(c.retry>Date.now()))load(c);
        }
        let pinNext=null,pinBest=4.2;
        for(const c of people){
            const actor=c.slot?.actor;if(!actor)continue;
            const body=actor.body,s=c.sample,on=active.includes(c)&&!s.hidden;
            body.visible=on;
            if(!on)c.shown=false;
            if(c.slot.rod)c.slot.rod.visible=false;
            if(!on)continue;
            const held=talking&&talking===c.target,helping=busy?.c===c;
            const d=Math.hypot(p.x-s.x,p.z-s.z);
            let x=s.x,z=s.z,y=surface(x,z,s),yaw=s.yaw;
            if(s.driving){
                rig.updateMatrixWorld(true);
                v.set(seat.x,seat.y,seat.z);rig.localToWorld(v);x=v.x;y=v.y-.48;z=v.z;yaw=rig.rotation.y;
                body.rotation.set(rig.rotation.x,0,0,'YXZ');
            }else body.rotation.x=0;
            if(held||helping)yaw=Math.atan2(p.x-x,p.z-z);
            body.position.set(x,y,z);
            const turn=yaw-body.rotation.y,a=Math.atan2(Math.sin(turn),Math.cos(turn));
            body.rotation.y+=d>30||s.driving?a:a*Math.min(1,dt*8);
            const anim=held?'idle':s.driving?'sit':s.walk?'walk':helping?busy.h.anim==='dig'?'harvest':'plant':
                s.job==='repair'?'harvest':s.job==='wash'?'wash':s.job;
            const name=actor.has?.(anim)?anim:'idle';
            c.anim=name;
            // Вдали анимация реже, как у горожан.
            c.acc=(c.acc||0)+dt;
            const every=d<14?0:d>26?.1:.05;
            // Только что появился или сменил дело вдали: сразу нужная поза (сидит в тракторе, а не стоит на нём).
            if(!c.shown||d>26&&name!==c.shownAnim){actor.play(name,24,Math.max(dt,.05),0);c.acc=0;}
            else if(!every||c.acc>=every){
                actor.play(name,name==='walk'?24*c.role.speed/1.3:24,c.acc);c.acc=0;
            }
            c.shown=true;c.shownAnim=name;
            if(s.job==='fish'&&!s.walk&&!held){
                c.slot.rod??=(()=>{const r=fishingRod();root.add(r);return r;})();
                c.slot.rod.visible=true;poseFishingRod(actor,c.slot.rod,1);
            }
            actor.life?.lookAt?.(d<5?v.set(p.x,p.y+1.5,p.z):null);
            if(!s.driving&&!s.walk&&!held&&d<pinBest&&helpFor(c)){pinBest=d;pinNext=c;}
        }
        if(busy&&performance.now()/1000>busy.until){
            const c=busy.c;busy=null;
            c.slot?.actor?.gesture?.('happy');
            globalThis.walkCountryHelp?.(null);
        }
        pinFor=busy?null:pinNext;
        if(pinFor&&camera&&globalThis.WorldPins){
            const b=pinFor.slot.actor.body,h=helpFor(pinFor);
            WorldPins.help(pin,{img:'../ui/toys/'+h.art+'.webp',label:'Помочь: '+pinFor.role.name,
                at:{x:b.position.x,y:b.position.y+pinFor.slot.actor.height+.45,z:b.position.z}});
            pin.hidden=false;
        }else pin.hidden=true;
    }
    return {update,
        targets:()=>people.filter(c=>c.slot?.actor?.body.visible&&c.target).map(c=>c.target),
        get people(){return people;},get tractor(){return tractorState;},hens,rig,
        debug:{now,setDelay:(id,d)=>{const c=people.find(c=>c.role.id===id);if(c)c.delay=d;}}};
}
