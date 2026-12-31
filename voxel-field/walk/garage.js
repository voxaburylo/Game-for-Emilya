'use strict';
// Гараж (17.12.2026): мебель для гаража, подъёмник, цвет ворот, поломки машины и ремонт с тюнингом.
//
// Мебель — модели Poly Haven (CC0, furniture/<id>/): тележка и ящик с инструментами, верстак, тиски,
// компрессор, сварка, насос, стеллажи, шина, канистра, масло, бочка, тачка, генератор, лампа.
// Подъёмник для машины собран здесь из простых форм (две стойки с лапами).
//
// Машина (street-cars.js) от сильного удара ломается: c.hp 100 → 0. Чем больше поломка, тем
// темнее и грязнее кузов, ниже 40 из-под капота идёт дым, ниже 35 машина еле едет.
// Если машина стоит в гараже (рядом с подъёмником, инструментами или воротами гаража),
// на панели появляется круглая кнопка с ключом. Она открывает окно гаража — только картинки:
// ремонт, цвет кузова, диски, мотор, подвеска, неон, спойлер. Всё сохраняется в
// earth.family.cars[ключ машины] (earth.js, carTune).
furnitureKinds.wallBack.push('steel_frame_shelves_02','worn_metal_rack','metal_office_desk');
furnitureKinds.tabletop.push('metal_tool_chest','bench_vice_01','oil_tin');
furnitureKinds.ceiling.push('hanging_industrial_lamp');
Object.assign(furnitureSpecial,{car_lift:250,tool_cart:60,metal_tool_chest:35,metal_office_desk:70,bench_vice_01:20,
    old_military_compressor:90,portable_welding_cart:80,tire_pump:15,industrial_storage_cart:45,steel_frame_shelves_02:40,
    worn_metal_rack:50,old_tyre:10,metal_jerrycan:10,oil_tin:5,barrel_03:15,hand_truck:25,portable_generator:70,
    hanging_industrial_lamp:30});

// Подъёмник: стойки по бокам (x = ±1,6 м), машина въезжает между ними вдоль Z.
const carLift={post:1.62,height:2.75};
Object.assign(globalThis.furnitureBuilds||(globalThis.furnitureBuilds={}),{
    car_lift(THREE,{metal}){
        const g=new THREE.Group();
        const blue=new THREE.MeshStandardMaterial({color:0x2d5d93,roughness:.42,metalness:.25});
        const steel=new THREE.MeshStandardMaterial({color:0x8d9296,roughness:.38,metalness:.85});
        const rubber=new THREE.MeshStandardMaterial({color:0x1d1e1f,roughness:.9});
        const yellow=new THREE.MeshStandardMaterial({color:0xe0b324,roughness:.5});
        const add=(geo,mat,x,y,z,parent=g)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;};
        const H=carLift.height,P=carLift.post;
        for(const s of [-1,1]){
            add(new THREE.BoxGeometry(.5,.02,.6),steel,s*P,.01,0);                         // плита в полу
            add(new THREE.BoxGeometry(.26,H,.3),blue,s*P,H/2,0);                           // стойка
            add(new THREE.BoxGeometry(.06,H-.3,.06),steel,s*(P-.16),H/2,0);                // направляющая
            add(new THREE.BoxGeometry(.12,.5,.16),yellow,s*(P+.18),1.1,0);                 // пульт
            add(new THREE.CylinderGeometry(.07,.07,.36,16),steel,s*(P+.05),H-.45,-.22);    // мотор
        }
        add(new THREE.BoxGeometry(2*P+.26,.16,.22),blue,0,H+.08,0);                        // перекладина
        // Лапы: каретка на стойке и две поворотные лапы с резиновыми пятками.
        const arms=new THREE.Group();arms.name='lift-arms';g.add(arms);
        for(const s of [-1,1]){
            add(new THREE.BoxGeometry(.2,.32,.34),steel,s*(P-.2),.2,0,arms);
            for(const e of [-1,1]){
                const arm=add(new THREE.BoxGeometry(.1,.07,1.15),steel,s*(P-.62),.09,e*.5,arms);
                arm.rotation.y=-s*e*.48;
                add(new THREE.CylinderGeometry(.075,.075,.06,16),rubber,s*(P-.9),.15,e*1.0,arms);
            }
        }
        return g;
    }
});
// Для общих столкновений (furniture.js solids): только стойки, середина свободна.
globalThis.carLiftSolids=(o,out)=>{
    if(o.id!=='car_lift')return false;
    const c=Math.cos(o.rot||0),s=Math.sin(o.rot||0);
    for(const side of [-1,1])out.push({x:o.x+c*side*carLift.post,z:o.z-s*side*carLift.post,hw:.2,hd:.22,rot:o.rot||0,tag:'furniture'});
    return true;
};

// Картинки вариантов тюнинга (дети не читают — всё видно по рисунку).
function tyreArt(n){
    // 0 гладкая дорожная, 1 мелкие шашки, 2 крупные грунтозацепы.
    const lugs=n?Array.from({length:n===2?12:18},(_,i)=>{const a=i/(n===2?12:18)*Math.PI*2,r=19,c=Math.cos(a),s=Math.sin(a),w=n===2?4.5:2.6,h=n===2?4:2.4;
        return `<rect x="${(24+c*r-w/2).toFixed(1)}" y="${(24+s*r-h/2).toFixed(1)}" width="${w}" height="${h}" rx="1" fill="#2a2a2a" transform="rotate(${(a*180/Math.PI).toFixed(0)} ${(24+c*r).toFixed(1)} ${(24+s*r).toFixed(1)})"/>`;}).join(''):'';
    return `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="${n===2?18:n?19:20}" fill="#262626"/>${lugs}<circle cx="24" cy="24" r="${n===2?10:11}" fill="#c9cdd1"/><circle cx="24" cy="24" r="3" fill="#666"/>${n===2?'<path d="M30 40c2-3 6-3 8 0s-3 5-5 4" fill="#7a5530"/>':''}</svg>`;
}
function brakeArt(n){
    const col=['#8c8f93','#c4202a','#e2a51e'][n];
    return `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" fill="#9a9ea2"/><circle cx="24" cy="24" r="6" fill="#55595d"/>${n?[0,60,120,180,240,300].map(a=>`<circle cx="${(24+12*Math.cos(a*Math.PI/180)).toFixed(1)}" cy="${(24+12*Math.sin(a*Math.PI/180)).toFixed(1)}" r="1.6" fill="#55595d"/>`).join(''):''}<path d="M${n===2?6:9} 14a20 20 0 0 1 ${n===2?14:11}-10l4 8a11 11 0 0 0-8 6Z" fill="${col}" stroke="#0005" stroke-width="1.2"/></svg>`;
}
function driveArt(n){
    // Машина сверху: колёса с моторчиками-стрелками; 2 — ещё и замок посередине.
    const on=['#9aa','#f08a24'],w=(x,y,a)=>`<rect x="${x}" y="${y}" width="7" height="12" rx="2" fill="${a?on[1]:'#333'}"/>`;
    const front=true,rear=n>=1;
    return `<svg viewBox="0 0 48 48"><rect x="14" y="6" width="20" height="36" rx="7" fill="#3f86d8"/>${w(6,8,front)}${w(35,8,front)}${w(6,28,rear)}${w(35,28,rear)}<path d="M24 14v20" stroke="#fff" stroke-width="2.5"/>${n===2?'<rect x="18.5" y="21" width="11" height="9" rx="2" fill="#f2c230" stroke="#6b4a06" stroke-width="1.4"/><path d="M20.5 21v-3a3.5 3.5 0 0 1 7 0v3" stroke="#6b4a06" stroke-width="2" fill="none"/>':''}</svg>`;
}
// T5-fix (21.12): жёсткость подвески картинкой, а не словом — пружина под колесом:
// мягкая — длинная и редкая, стандарт — средняя, спорт — короткая и частая.
function springArt(i){
    const turns=[3,4,5][i],h=[30,24,18][i],top=40-h-4,step=h/turns;
    let d=`M14 ${top}`;for(let k=0;k<turns;k++){const y=top+k*step;d+=` L34 ${(y+step/2).toFixed(1)} L14 ${(y+step).toFixed(1)}`;}
    return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="${top-5}" width="32" height="5" rx="2" fill="#3f86d8"/><path d="${d}" stroke="${['#5aa469','#e0a526','#d2452f'][i]}" stroke-width="2.6" fill="none" stroke-linejoin="round"/><circle cx="24" cy="42" r="5.5" fill="#222"/><circle cx="24" cy="42" r="2" fill="#aaa"/></svg>`;
}
function liftArt(n){
    const y=n<0?24:n>0?14:19,arrow=n>0?'<path d="M42 20V6m-5 5 5-5 5 5" stroke="#2f6b45" stroke-width="3" fill="none" stroke-linecap="round"/>':n<0?'<path d="M42 4v14m-5-5 5 5 5-5" stroke="#2f6b45" stroke-width="3" fill="none" stroke-linecap="round"/>':'';
    return `<svg viewBox="0 0 48 48"><path d="M4 ${y+8}c2-6 7-9 12-9h8c5 0 9 3 12 9v4H4Z" fill="#3f86d8"/><path d="M12 ${y+12}V35M30 ${y+12}V35" stroke="#888" stroke-width="2.5"/><circle cx="12" cy="38" r="${n>0?7:5.5}" fill="#222"/><circle cx="30" cy="38" r="${n>0?7:5.5}" fill="#222"/>${arrow}</svg>`;
}
// Картинки обвеса (вкладка «Обвес»): машина сбоку, деталь выделена цветом.
function kitArt(k){
    const car='<path d="M4 30c1-5 5-8 10-8h4l5-7h12l4 7h3c3 0 4 2 4 5v5H4Z" fill="#7d8a94"/><path d="M24 16h10l3 6H21Z" fill="#cfe3ee"/><circle cx="13" cy="37" r="5.5" fill="#222"/><circle cx="37" cy="37" r="5.5" fill="#222"/>';
    const hi='#f08a24';
    const part={
        bull:`<path d="M45 34V25h2v9" stroke="${hi}" stroke-width="3" fill="none"/><path d="M42 24h6" stroke="${hi}" stroke-width="3"/><circle cx="45" cy="21" r="2.6" fill="#fff6c8" stroke="${hi}" stroke-width="1.5"/>`,
        rack:`<path d="M20 12h17" stroke="${hi}" stroke-width="3"/><path d="M23 12v3M34 12v3" stroke="${hi}" stroke-width="2.5"/><rect x="34" y="8" width="6" height="3.5" rx="1" fill="#fff6c8" stroke="${hi}" stroke-width="1.2"/>`,
        snork:`<path d="M38 26c1-5 1-9-1-13V8" stroke="${hi}" stroke-width="3.5" fill="none" stroke-linecap="round"/><rect x="34" y="4" width="7" height="5" rx="1.5" fill="${hi}"/>`,
        flares:`<path d="M7 37a6 6 0 0 1 12 0M31 37a6 6 0 0 1 12 0" stroke="${hi}" stroke-width="3.5" fill="none"/>`,
        sliders:`<path d="M18 33h14" stroke="${hi}" stroke-width="3.5" stroke-linecap="round"/>`,
        rear:`<rect x="1" y="29" width="6" height="4" fill="${hi}"/><circle cx="3" cy="22" r="4.5" fill="#222" stroke="${hi}" stroke-width="1.5"/>`,
        winch:`<rect x="43" y="28" width="5" height="6" rx="1.5" fill="${hi}"/><path d="M48 31c3 0 0 7-2 6" stroke="#555" stroke-width="1.6" fill="none"/>`,
    }[k];
    return `<svg viewBox="0 0 50 48">${car}${part}</svg>`;
}
// Картинки для трактора: трактор сбоку, деталь выделена.
function farmArt(k){
    const tr='<path d="M8 30h22l2-9h8l3 9h3v5H8Z" fill="#c0392b"/><path d="M30 21h-6v9" stroke="#333" stroke-width="2" fill="none"/><path d="M14 30v-6h8v6" fill="#a52f24"/><circle cx="36" cy="37" r="8" fill="#222"/><circle cx="36" cy="37" r="3.5" fill="#999"/><circle cx="12" cy="39" r="5" fill="#222"/><circle cx="12" cy="39" r="2" fill="#999"/>';
    const hi='#f08a24';
    const part={
        beacon:`<path d="M27 21V9h13v12" stroke="#333" stroke-width="2" fill="none"/><rect x="31" y="3" width="6" height="6" rx="2" fill="${hi}"/><path d="M28 4l-4-2M40 4l4-2M34 1V-2" stroke="${hi}" stroke-width="1.8"/>`,
        lamps:`<path d="M27 21V9h13v12" stroke="#333" stroke-width="2" fill="none"/><rect x="38" y="7" width="7" height="5" rx="1" fill="#fff6c8" stroke="${hi}" stroke-width="1.4"/><path d="M46 9h3" stroke="#fff6c8" stroke-width="2"/>`,
        ballast:`<rect x="2" y="27" width="6" height="9" rx="1" fill="${hi}"/><path d="M4 27v9M6 27v9" stroke="#8a4a10" stroke-width=".8"/>`,
    }[k];
    return `<svg viewBox="0 0 50 48">${tr}${part}</svg>`;
}
// Колёса трактора: обычные, широкие, сдвоенные (вид спереди).
function farmTyreArt(n){
    const w=n?12:9,tyre=x=>`<rect x="${x}" y="8" width="${w}" height="32" rx="4" fill="#222"/>${[12,18,24,30,36].map(y=>`<path d="M${x} ${y}h${w}" stroke="#555" stroke-width="2"/>`).join('')}`;
    const xs=n===2?[8,8+w+2]:[24-w/2];
    return `<svg viewBox="0 0 48 48"><path d="M${n===2?34:30} 24h14" stroke="#888" stroke-width="3"/>${xs.map(tyre).join('')}</svg>`;
}
// Примерка в гараже: запись машины до детали и возврат к ней (тот же объект — его держат earth.js и net-cars.js).
function snapshotRecord(r){return JSON.parse(JSON.stringify(r||{}));}
function restoreRecord(r,r0){for(const k of Object.keys(r))delete r[k];Object.assign(r,snapshotRecord(r0));return r;}
function createCarGarage(T,{scene,earth,furniture,collision,ground}){
    const garageTools=new Set(['car_lift','tool_cart','metal_tool_chest','metal_office_desk','old_military_compressor','portable_welding_cart','tire_pump','bench_vice_01']);
    const paints=[0xf2f2ee,0x1d1f22,0x9aa2a8,0xc0221d,0xe0702a,0xf2c230,0x2f8a3c,0x2c5fb5,0x7cc6e6,0x7a3aa0,0xe86aa8,0x5a3a22];
    const rims=[0xb8b8b8,0x151515,0xd4a636,0xb3261e,0x2b5fb3,0xf0f0f0];
    const neons=[0x2fa4ff,0xff3fb4,0x3dff6a,0xff8c1a,0xb05cff];
    const prices={paint:30,rim:25,engine:[0,60,120,200],tyre:[0,45,80],brake:[0,40,90],lift:{'-1':40,'0':0,'1':70},drive:[0,90,150],neon:35,wing:50,bull:60,rack:70,snork:55,winch:50,flares:40,sliders:45,rear:65,beacon:30,lamps:35,ballast:40};
    // Средняя яркость краски в текстуре каждой модели (линейная), чтобы новый цвет не был темнее/светлее.
    const paintRef={hatchback:.09,Hybrid:.7,suv:.55};
    const texLoader=new T.TextureLoader(),masks={};
    const mask=model=>masks[model]??=(()=>{const t=texLoader.load('city/cars/'+model+'-paint.webp');t.flipY=false;return t;})();
    const bodyNames=['Hybrid','Hatchback','SUV_Body','kuzov','CarPaint'],wheelNames=['Rim','Wheels3','SUV_Wheels','disk'];
    let open=false,current=null,tab='fix',working=0,ui=null,dash=null,picking='';
    // Примерка (D3): платная деталь сначала ставится на машину бесплатно. Зелёная галочка — купить,
    // красный крестик — машина возвращается как была. trial = {what, price, r0 (запись до примерки), before (полоски до)}.
    let trial=null;
    // Дополнения окна гаража (race-garage.js): свои вкладки, вид машины и «уже куплено».
    const plugins=()=>globalThis.garagePlugins||[];
    const owns=(r,what)=>!!r&&plugins().some(x=>x.owns?.(r,what));
    // Чужая машина по сети (net-cars.js) приносит свой тюнинг в c.netTune.
    const record=c=>c.netTune||(c.farm?((earth.family.farm??={})[c.farm]??={}):c.rent?(c.rentTune??={}):earth.family.cars?.[c.key]);

    // ---------- вид машины ----------
    function tuneShader(mat,{mask:m,ref,rim,atlasGlass}){
        const coat=!rim&&scene?.background?.isCubeTexture&&mat.isMeshStandardMaterial;
        // Модели без картинки (вездеход niva): красим весь материал ровно.
        const flat=!mat.map;if(flat)m=null;
        const u={color:{value:new T.Color(1,1,1)},on:{value:0},dirt:{value:0}};
        if(m)u.mask=m;
        mat.userData.tune=u;
        mat.onBeforeCompile=sh=>{
            sh.uniforms.tuneColor=u.color;sh.uniforms.tuneOn=u.on;sh.uniforms.tuneDirt=u.dirt;
            if(m)sh.uniforms.tuneMask={value:m};
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 tuneColor;uniform float tuneOn,tuneDirt;'+(m?'uniform sampler2D tuneMask;':''))
                .replace('#include <map_fragment>',`#include <map_fragment>
                {
                    float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
                    float k=${coat?'coatMask':flat?'1.':m?'texture2D(tuneMask,vMapUv).r':'smoothstep(.05,.16,l)'};
                    diffuseColor.rgb=mix(diffuseColor.rgb,tuneColor*${flat?'1.':`pow(clamp(l/${ref.toFixed(3)},0.,1.6),.85)`},k*tuneOn);
                    // style-paint
                    float n=fract(sin(dot(floor(${flat?'gl_FragCoord.xy*.5':'vMapUv*360.'}),vec2(12.9898,78.233)))*43758.5453);
                    diffuseColor.rgb*=1.-tuneDirt*(${rim?'.15':'.32'}+.25*step(.85,n));
                }`);
            if(!coat&&atlasGlass&&m&&ref===paintRef.hatchback){
                // No environment cube in the workshop studio or on some devices.
                sh.fragmentShader=sh.fragmentShader.replace('// style-paint',`
                    if(k<.25&&l>.16&&abs(diffuseColor.r-diffuseColor.b)<.12)
                        diffuseColor.rgb=mix(vec3(.018,.036,.052),vec3(.145,.21,.25),l);
                    // style-paint`);
            }
            if(coat){
                // Берём уже загруженную панораму. Отражение лака усиливается на скользящих углах,
                // в тени и ночью не светится. На старых моделях окна входят в атлас кузова.
                sh.uniforms.carSky={value:scene.background};
                sh.uniforms.carFilm=globalThis.WorldWeather?.surface?.wxFilm||{value:0};
                sh.uniforms.carDay=globalThis.WorldWeather?.uniforms?.wxDay||{value:1};
                sh.fragmentShader='uniform samplerCube carSky; uniform float carDay,carFilm;\n'+sh.fragmentShader
                    .replace('#include <map_fragment>',`#include <map_fragment>
                    float coatMask=${m?'texture2D(tuneMask,vMapUv).r':'1.'};
                    float carGlass=${atlasGlass?`(1.-coatMask)*smoothstep(.12,.48,diffuseColor.g)*
                        (1.-smoothstep(.05,.18,abs(diffuseColor.r-diffuseColor.b)+abs(diffuseColor.r-diffuseColor.g)))`:'0.'};
                    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.018,.033,.046),carGlass*.96);`)
                    .replace('#include <opaque_fragment>',`
                    vec3 eyeDir=normalize(vViewPosition);
                    vec3 ray=inverseTransformDirection(reflect(-eyeDir,normal),viewMatrix);
                    vec3 skyLight=textureCube(carSky,vec3(-ray.x,ray.yz)).rgb*carDay;
                    float grazing=pow(1.-clamp(dot(eyeDir,normal),0.,1.),4.);
                    float rainCoat=carFilm*smoothstep(-.1,.65,dot(normal,viewMatrix[1].xyz));
                    float gloss=(.058+.29*grazing+rainCoat*(.12+.22*grazing))*coatMask+(.24+.32*grazing)*carGlass;
                    outgoingLight=mix(outgoingLight,skyLight,gloss*smoothstep(-.12,.32,ray.y)*(1.-.84*tuneDirt));
                    #include <opaque_fragment>`);
            }
        };
        mat.customProgramCacheKey=()=>'car-tune-'+(coat?'coat':'')+(atlasGlass?'glass':'')+(flat?'flat':m?'body':'rim')+ref;
        if(!rim&&!coat)globalThis.WorldWeather?.patchSurface?.(mat,false);
        return u;
    }
    function own(c){
        // Свои материалы у купленной машины: остальные машины города их делят.
        if(c.look)return c.look;
        const look={body:[],rim:[],lowered:false,wing:null,neon:null,smoke:[]};
        c.mesh.traverse(o=>{
            if(!o.isMesh)return;
            const name=o.material?.name;
            if(bodyNames.includes(name)){o.material=o.material.clone();look.body.push(tuneShader(o.material,{mask:o.material.map?mask(c.model):null,ref:paintRef[c.model]||.5,atlasGlass:c.model==='hatchback'||c.model==='suv'}));}
            else if(wheelNames.includes(name)){o.material=o.material.clone();look.rim.push(tuneShader(o.material,{ref:.32,rim:true}));}
        });
        globalThis.CarStyle?.prepare(T,c,look,bodyNames);
        c.look=look;
        return look;
    }
    function dress(c){
        if(c?.farm)return dressFarm(c);
        if(!c?.mesh)return;
        globalThis.VehicleFinish?.apply(c.mesh,c.model);
        if(!record(c))return;
        const r=record(c),look=own(c);
        r.hp??=100;
        for(const u of look.body){u.on.value=r.paint!==undefined?1:0;if(r.paint!==undefined)u.color.value.setHex(r.paint);u.dirt.value=(1-r.hp/100)*.8;}
        for(const u of look.rim){u.on.value=r.rim!==undefined?1:0;if(r.rim!==undefined)u.color.value.setHex(r.rim);u.dirt.value=(1-r.hp/100)*.5;}
        if(r.low){r.lift=-1;delete r.low;}   // старое «ниже» (17.12) — теперь подвеска -1
        offroad(c,look,r);
        wing(c,look,!!r.wing&&!r.airfoil&&!globalThis.CarStyle?.fit[c.model],r.paint);   // у машин с замерами спойлер ставит car-style.js
        rearTrim(c,look,r);
        kit(c,look,r);
        neon(c,look,r.neon);
        for(const x of plugins())x.dress?.(c,look,r,T);
        c.boost=boostOf(c);
    }
    // ---------- шины, подвеска, тормоза, привод ----------
    // Шины крупнее → колесо и кузов выше; лифт поднимает только кузов; «ниже» опускает.
    const tyreScale=[1,1.07,1.14],liftRise={'-1':-.05,'0':0,'1':.1};
    const rubber=new T.MeshStandardMaterial({color:0x151515,roughness:.97});
    const caliperMat=[null,new T.MeshStandardMaterial({color:0xc4202a,roughness:.45,metalness:.2}),new T.MeshStandardMaterial({color:0xe2a51e,roughness:.4,metalness:.3})];
    const discMat=new T.MeshStandardMaterial({color:0x8a8d90,roughness:.35,metalness:.85});
    function offroad(c,look,r){
        const race=r.race||0,tyre=race?0:r.tyre||0,lift=r.lift||0,brakes=r.brake||0,drive=r.drive??(carSpec(c).awd?1:0),light=r.light||0;
        // Колёса у стоящей в городе машины ещё не на своих осях — соберём их (как при посадке).
        if(!c.rig&&typeof carRig==='function')c.rig=carRig(T,c);
        const wheels=c.rig?.wheels;if(!wheels)return;
        const k=tyreScale[tyre];
        for(const w of wheels){
            w.baseHub??=w.hub;w.baseR??=w.radius;
            w.radius=w.baseR*k;w.hub=w.baseHub+w.baseR*(k-1);
            w.pivot.scale.set(k*(tyre===2?1.1:tyre?1.05:race===1?1.14:race===2?1.06:1),k,k);   // грязевая шина и слик шире
            if(!c.driven)w.pivot.position.y=w.hub;
            lugs(w,tyre);
            racingWheel(w,race,rims.includes(r.rim)?r.rim:(race===2?0xba8839:0x949ba5));
            if(w.brake?.userData.real&&!r.spoke){c.mesh.remove(w.brake);w.brake=null;}   // настоящий суппорт за сквозными спицами (car-style.js)
            caliper(c,w,brakes,!!race&&w.m.isMesh);
        }
        // У спорткаров арки вплотную к колесу: под большие шины кузов поднимается сильнее, иначе шина лезет в крыло.
        const rise=wheels[0].baseR*(k-1)*(carSpec(c).tight?2.1:1)+liftRise[lift];
        if(Math.abs(rise-(look.rise||0))>1e-4){
            const d=rise-(look.rise||0);look.rise=rise;
            const skip=new Set([look.neon,...wheels.map(w=>w.pivot),...wheels.map(w=>w.brake)]);
            for(const o of c.mesh.children)if(!skip.has(o)&&!o.name.startsWith('wheel'))o.position.y+=d;
        }
        const was=c.tune;
        const kitOn=Object.fromEntries(['snork','bull','winch','rear','sliders','rack','flares','wing'].map(k=>[k,!!r[k]]));
        c.tune={tyre,lift,spring:r.spring||0,brakes,drive,rise,...kitOn,race,light};
        // Шины, подвеска, привод, обвес, гоночные шины и облегчение меняют физику — машину собирают заново (physics.stale).
        if(was&&['tyre','lift','spring','drive','bull','winch','rear','sliders','rack','flares','wing','race','light'].some(k=>was[k]!==c.tune[k]))c.tuneRev=(c.tuneRev||0)+1;
    }
    // Рисунок протектора: грунты на беговой дорожке шины (крутятся вместе с колесом).
    function lugs(w,tyre){
        const old=w.pivot.getObjectByName('lugs');
        if(old?.userData.tyre===tyre)return;
        if(old){w.pivot.remove(old);old.geometry.dispose();}
        if(!tyre)return;
        const b=partBox(T,w.m),width=(b.max.x-b.min.x)*.92,R=w.baseR;
        // Грязевые: два ряда крупных шашек «ёлочкой» и плечевые блоки на боковине.
        // Вездеходные: частые мелкие шашки. Высота небольшая, чтобы шина не выглядела шестерёнкой.
        const n=tyre===2?26:40,h=tyre===2?.026:.013,len=tyre===2?.058:.034,rows=tyre===2?3:2;
        const mesh=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rubber,n*rows);
        const o=new T.Object3D();
        for(let i=0;i<n*rows;i++){
            const row=i%rows,a=(Math.floor(i/rows)+(row===1?.5:0))/n*Math.PI*2;
            if(row<2){
                const side=row?1:-1;
                o.position.set(side*.24*width,Math.cos(a)*(R+h/2-.008),Math.sin(a)*(R+h/2-.008));
                o.rotation.set(-a,side*(tyre===2?.35:.2),0);
                o.scale.set(width*(tyre===2?.44:.42),h,len);
            }else{
                // плечо шины: блок на краю, чуть спускается на боковину
                const side=Math.floor(i/rows)%2?1:-1;
                o.position.set(side*.5*width,Math.cos(a)*(R-.02),Math.sin(a)*(R-.02));
                o.rotation.set(-a,0,0);
                o.scale.set(.03,.06,len*.9);
            }
            o.updateMatrix();mesh.setMatrixAt(i,o.matrix);
        }
        mesh.name='lugs';mesh.userData.tyre=tyre;mesh.castShadow=true;
        w.pivot.add(mesh);
    }
    // У трёх городских машин спицы просто нарисованы на боковине.
    // Для гонки собираем объёмный диск и скруглённую шину. Одна сетка на колесо.
    const raceRims=new Map();
    const rimFinish=new T.MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.44});
    function racingWheel(w,race,color){
        if(!w.m.isMesh)return; // У внедорожников свои детальные колёса из нескольких частей.
        w.m.visible=!race;
        if(!race){if(w.sport)w.sport.visible=false;return;}
        const key=race+':'+color;
        if(!raceRims.has(key)){
            const positions=[],normals=[],colors=[],indices=[];
            function merge(g,paint){
                const {position,normal}=g.attributes,base=positions.length/3,c=new T.Color(paint);
                positions.push(...position.array);normals.push(...normal.array);
                for(let i=0;i<position.count;i++)colors.push(c.r,c.g,c.b);
                for(const i of g.index.array)indices.push(base+i);
                g.dispose();
            }
            const lathe=(pts,paint)=>merge(new T.LatheGeometry(pts.map(([r,x])=>new T.Vector2(r,x)),36).rotateZ(-Math.PI/2),paint);
            // Нормированные размеры по радиусу колеса. Две канавки для дрифта, гладкий слик для кольца.
            const tread=race===2?[[1,-.17],[.963,-.16],[.963,-.135],[1,-.125],[1,.125],[.963,.135],[.963,.16],[1,.17]]:[];
            lathe([[.67,-.39],[.84,-.425],[.97,-.37],[1,-.31],...tread,[1,.31],[.97,.37],[.84,.425],[.67,.39],[.67,-.39]],0x242528);
            lathe([[.67,-.39],[.705,-.4],[.705,.405],[.68,.435],[.63,.42],[.63,-.39],[.67,-.39]],color);
            lathe([[0,.26],[.17,.26],[.17,.4],[.13,.45],[0,.45]],0x575b61);
            for(let i=0;i<5;i++){
                const a=i*Math.PI*2/5;
                for(const side of [-1,1]){
                    merge(new T.BoxGeometry(.10,.56,.065).rotateX(side*.22).translate(.35,.398,side*.075).rotateX(a),color);
                }
                merge(new T.CylinderGeometry(.026,.026,.05,6).rotateZ(Math.PI/2).translate(.438,.102,0).rotateX(a),0xd6d7d6);
            }
            const g=new T.BufferGeometry();
            g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
            g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
            g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);
            raceRims.set(key,g);
        }
        const geometry=raceRims.get(key);
        if(!w.sport){
            w.sport=new T.Mesh(geometry,rimFinish);w.sport.name='wheel-sport';
            w.sport.castShadow=w.sport.receiveShadow=true;
            const box=partBox(T,w.m);
            w.sport.scale.set((box.max.x-box.min.x)/.85,w.baseR,w.baseR);
            if(w.pivot.position.x<0)w.sport.rotation.y=Math.PI;
            w.pivot.add(w.sport);
        }
        w.sport.geometry=geometry;w.sport.visible=true;
    }
    // Тормоза: диск и цветной суппорт за спицами. Не крутятся — висят рядом с колесом (syncBrakes).
    function caliper(c,w,level,sport){
        if(w.brake?.userData.level===level&&w.brake.userData.sport===sport)return;
        if(w.brake){c.mesh.remove(w.brake);for(const o of w.brake.children)o.geometry.dispose();w.brake=null;}
        if(!level&&!sport)return;
        const R=w.baseR,g=new T.Group(),bb=partBox(T,w.m),half=(bb.max.x-bb.min.x)/2,inner=Math.sign(w.pivot.position.x||1)*(sport?.16*R:half-.075);
        const disc=new T.Mesh(new T.CylinderGeometry(R*.58,R*.58,.025,24),discMat);disc.rotation.z=Math.PI/2;g.add(disc);
        const cal=new T.Mesh(new T.BoxGeometry(.06,R*(level===2?.42:.32),R*(level===2?.3:.22)),caliperMat[level]||discMat);
        cal.position.set(0,R*.4,-R*.28);cal.rotation.x=.6;g.add(cal);
        g.userData={level,sport};
        g.children.forEach(o=>o.position.x+=inner);
        w.brake=g;c.mesh.add(g);syncBrakes(c);
    }
    function syncBrakes(c){
        for(const w of c.rig?.wheels||[])if(w.brake){
            w.brake.position.set(w.pivot.position.x,w.pivot.position.y,w.pivot.position.z);
            w.brake.rotation.y=w.pivot.rotation.y;w.brake.scale.setScalar(w.pivot.scale.y);
        }
    }
    function boostOf(c){
        const r=record(c);if(!r)return 1;
        const hp=r.hp??100;
        // Побитая машина теряет немного тяги. Раньше оставалось 25%, и внедорожник полз 10 км/ч, пока его не починишь.
        return (1+[0,.15,.3,.5][r.engine||0])*(hp<=0?.8:hp<35?.9:1);
    }
    // Задняя часть городской модели: утопленные насадки, рёбра диффузора и номер.
    // Только у гоночного хэтчбека, привязка к его бамперу, а не к колёсам.
    function rearTrim(c,look,r){
        if(c.model!=='hatchback')return;
        if(!r.race||r.pipes||r.valance){if(look.trim)look.trim.visible=false;return;}
        if(!look.trim){
            const g=look.trim=new T.Group();g.userData.kit='diffuser';
            g.position.y=look.rise||0;
            const fins=new T.InstancedMesh(new T.BoxGeometry(1,1,1),kitDark,6),o=new T.Object3D();
            for(let i=0;i<6;i++){
                o.position.set(i?(i-3)*.176:0,i?.225:.305,i?-1.765:-1.736);
                o.rotation.x=i?.15:0;o.scale.set(i?.021:1.46,i?.11:.14,i?.32:.3);
                o.updateMatrix();fins.setMatrixAt(i,o.matrix);
            }
            g.add(fins);
            const tail=new T.LatheGeometry([[.051,-.1],[.065,-.1],[.065,.1],[.054,.1],[.051,-.1]].map(p=>new T.Vector2(...p)),20);
            tail.rotateX(-Math.PI/2);
            const pipes=new T.InstancedMesh(tail,kitChrome,2);
            for(let i=0;i<2;i++)pipes.setMatrixAt(i,new T.Matrix4().makeTranslation(i?.558:-.558,.294,-1.828));
            g.add(pipes);
            const plate=document.createElement('canvas');plate.width=320;plate.height=80;
            const tex=new T.CanvasTexture(plate);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
            const backing=new T.BoxGeometry(.54,.136,.059);
            // Номер только на задней грани. На торцах оставляем тёмный кант.
            const uv=backing.attributes.uv;
            for(let i=0;i<20;i++)uv.setXY(i,0,0);
            const tag=new T.Mesh(backing,new T.MeshStandardMaterial({map:tex,roughness:.48}));
            tag.rotation.x=-.23;tag.position.set(0,.684,-1.885);g.add(tag);
            look.plate=tex;c.mesh.add(g);
        }
        look.trim.visible=true;
        if(look.tag===(r.num||0))return;
        look.tag=r.num||0;
        const ctx=look.plate.image.getContext('2d');
        ctx.fillStyle='#171c23';ctx.fillRect(0,0,320,80);ctx.fillStyle='#ebece6';ctx.fillRect(6,6,308,68);
        ctx.fillStyle='#1c4e9d';ctx.fillRect(6,6,30,68);ctx.fillStyle='#f9ce31';ctx.fillRect(10,29,22,8);
        ctx.font='bold 18px sans-serif';ctx.fillStyle='#fff';ctx.fillText('UA',8,62);
        ctx.fillStyle='#171c23';ctx.font='bold 56px sans-serif';ctx.textAlign='center';
        ctx.fillText('RV '+String(look.tag).padStart(2,'0')+' GT',175,61);
        look.plate.needsUpdate=true;
    }
    // Спойлер: над задним краем крыши/багажника, высота найдена по точкам кузова.
    function wing(c,look,on,color){
        if(!on){if(look.wing)look.wing.visible=false;return;}
        if(!look.wing){
            const sign=carSpec(c).flip?-1:1,rear=-sign*c.hd;
            let top=.9;
            c.mesh.updateMatrixWorld(true);
            c.mesh.traverse(o=>{
                if(!o.isMesh||!bodyNames.includes(o.material?.name))return;
                const p=o.geometry.attributes.position,v=new T.Vector3();
                for(let i=0;i<p.count;i+=3){
                    v.fromBufferAttribute(p,i);o.localToWorld(v);c.mesh.worldToLocal(v);
                    if(Math.abs(v.x)<.45&&Math.abs(v.z-rear)<.32)top=Math.max(top,v.y);
                }
            });
            const g=new T.Group(),mat=new T.MeshStandardMaterial({color:0x1b1c1e,roughness:.35,metalness:.2});
            // Крыло с выпуклым профилем, торцевые пластины и наклонные стойки.
            const span=Math.min(.94,c.hw*.79),profile=new T.Shape();
            profile.moveTo(-.15,0);profile.quadraticCurveTo(.02,-.068,.145,-.018);
            profile.quadraticCurveTo(.17,.018,.11,.014);profile.lineTo(-.15,0);
            const blade=new T.Mesh(new T.ExtrudeGeometry(profile,{depth:2*span,bevelEnabled:false,curveSegments:6}),kitDark);
            blade.geometry.translate(0,0,-span);blade.rotation.y=-sign*Math.PI/2;blade.position.y=.238;g.add(blade);
            for(const s of [-1,1]){
                const strut=box(.035,.29,.092,kitSteel);strut.position.set(s*span*.64,.08,0);strut.rotation.x=-sign*.25;g.add(strut);
                const end=box(.022,.134,.33,mat);end.position.set(s*span,.222,0);end.rotation.x=sign*.12;g.add(end);
            }
            g.userData.kit='wing';
            g.position.set(0,top-.02,rear+sign*.22);
            g.traverse(o=>{if(o.isMesh)o.castShadow=true;});
            c.mesh.add(g);look.wing=g;look.wingMat=mat;
        }
        look.wing.visible=true;
        look.wingMat.color.setHex(color??0x1b1c1e);
    }
    // Неон: мягкое светящееся пятно на земле под машиной (без настоящего света — так быстрее).
    let glowTex=null;
    function neon(c,look,color){
        if(!color){if(look.neon)look.neon.visible=false;return;}
        if(!look.neon){
            if(!glowTex){
                const cv=document.createElement('canvas');cv.width=cv.height=128;
                const x=cv.getContext('2d'),g=x.createRadialGradient(64,64,6,64,64,64);
                g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.55,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');
                x.fillStyle=g;x.fillRect(0,0,128,128);glowTex=new T.CanvasTexture(cv);
            }
            const m=new T.Mesh(new T.PlaneGeometry(c.hw*2+1.8,c.hd*2+1.6),new T.MeshBasicMaterial({map:glowTex,transparent:true,depthWrite:false,opacity:.85,toneMapped:false}));
            m.rotation.x=-Math.PI/2;m.position.y=.13;m.renderOrder=2;
            // Светящиеся трубки под порогами — их видно и днём.
            const tube=new T.MeshBasicMaterial({toneMapped:false});
            for(const s of [-1,1]){
                // Плоскость повёрнута: её ось Y идёт вдоль машины, ось Z — вверх.
                const t=new T.Mesh(new T.CylinderGeometry(.025,.025,c.hd*1.5,8),tube);
                t.position.set(s*(c.hw-.18),0,.06);m.add(t);
            }
            m.userData.tube=tube;
            c.mesh.add(m);look.neon=m;
        }
        look.neon.visible=true;look.neon.material.color.setHex(color);look.neon.userData.tube.color.setHex(color);
    }

    // ---------- обвес для бездорожья: кенгурятник, багажник с фарами, шноркель, лебёдка ----------
    // Детали собираются по форме кузова (точки корпуса), поэтому садятся на любую машину.
    const kitSteel=new T.MeshStandardMaterial({color:0x1c1d1f,roughness:.42,metalness:.35});
    const kitMetal=new T.MeshStandardMaterial({color:0x8d9196,roughness:.3,metalness:.7});
    const kitLamp=new T.MeshStandardMaterial({color:0xf4f1e6,emissive:0xfff2d2,emissiveIntensity:.85,roughness:.12});
    const kitRope=new T.MeshStandardMaterial({color:0x5a5f66,roughness:.8});
    function shape(c){
        // Точки кузова в координатах машины; u — «вперёд» (у перевёрнутых моделей ось z наоборот).
        const f=carSpec(c).flip?-1:1,pts=[],v=new T.Vector3();
        c.mesh.updateMatrixWorld(true);
        const inv=new T.Matrix4().copy(c.mesh.matrixWorld).invert();
        const skip=o=>{for(let q=o;q&&q!==c.mesh;q=q.parent)if(q.userData?.kit||q===c.look?.neon||q.name.startsWith('wheel')||q.name.startsWith('hub')||q.name==='lugs')return true;return false;};
        c.mesh.traverse(o=>{
            if(!o.isMesh||o.isInstancedMesh||skip(o)||c.rig?.wheels?.some(w=>w.brake===o.parent))return;
            const a=o.geometry.attributes.position,m=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld),st=Math.max(1,Math.floor(a.count/6000));
            for(let i=0;i<a.count;i+=st){v.fromBufferAttribute(a,i).applyMatrix4(m);pts.push(v.x,v.y,v.z*f);}
        });
        const each=(fn)=>{for(let i=0;i<pts.length;i+=3)fn(pts[i],pts[i+1],pts[i+2]);};
        let U=-9;each((x,y,u)=>{if(u>U)U=u;});
        let roofY=0;each((x,y,u)=>{if(Math.abs(x)<.35&&y>roofY)roofY=y;});
        let ur0=9,ur1=-9,roofW=0;each((x,y,u)=>{if(y>roofY-.06&&Math.abs(x)<.5){ur0=Math.min(ur0,u);ur1=Math.max(ur1,u);}if(y>roofY-.12)roofW=Math.max(roofW,Math.abs(x));});
        let hoodY=0;each((x,y,u)=>{if(u>U-1.25&&u<U-.55&&Math.abs(x)<.4&&y>hoodY)hoodY=y;});
        // Перед посередине (бампер) и низ бампера: у некоторых машин дальше всех выступают крылья.
        let Uc=-9;each((x,y,u)=>{if(Math.abs(x)<.5&&y<hoodY&&u>Uc)Uc=u;});if(Uc<U-.5)Uc=U;
        let yLo=9;each((x,y,u)=>{if(u>Uc-.3&&Math.abs(x)<.6)yLo=Math.min(yLo,y);});if(yLo>hoodY-.3)yLo=hoodY-.6;
        let fW=0;each((x,y,u)=>{if(u>U-1.2&&u<U-.5&&y>.35&&y<hoodY+.05)fW=Math.max(fW,Math.abs(x));});
        let fTop=0;each((x,y,u)=>{if(u>U-1.1&&u<U-.6&&Math.abs(x)>fW-.2&&y>fTop)fTop=y;});
        // Где начинается лобовое стекло (кузов сбоку поднимается выше капота).
        let cowl=ur1;
        for(let u=U-.6;u>ur1;u-=.05){let top=0;each((x,y,uu)=>{if(Math.abs(uu-u)<.04&&Math.abs(x)>fW-.35&&y>top)top=y;});if(top>hoodY+.18){cowl=u;break;}}
        // Самая выступающая точка борта на этой высоте и в этом месте.
        const side=(u0,y0)=>{let w=0;each((x,y,u)=>{if(Math.abs(u-u0)<.1&&Math.abs(y-y0)<.1)w=Math.max(w,Math.abs(x));});return w||fW;};
        const at=(x,y,u)=>new T.Vector3(x,y,u*f);
        // Зад посередине: самая задняя точка и низ заднего бампера.
        let Rr=9;each((x,y,u)=>{if(Math.abs(x)<.5&&y<hoodY&&u<Rr)Rr=u;});
        let yLoR=9;each((x,y,u)=>{if(u<Rr+.3&&Math.abs(x)<.6)yLoR=Math.min(yLoR,y);});if(yLoR>hoodY-.3)yLoR=yLo;
        const rearInfo={R:Rr,yLo:yLoR};
        return {rearInfo,f,U:Uc,Uw:U,roofY,ur0,ur1,roofW,hoodY,yLo,fW,fTop,cowl,side,at};
    }
    const tube=(pts,r,mat=kitSteel)=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts,false,'catmullrom',.2),Math.max(8,pts.length*10),r,10,false),mat);
    const box=(w,h,d,mat=kitSteel)=>new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    const cyl=(r,len,mat=kitSteel,seg=18)=>new T.Mesh(new T.CylinderGeometry(r,r,len,seg),mat);
    // Мелкие детали обвеса. Локально +z — вперёд по машине; place() ставит узел на кузов.
    const kitChrome=new T.MeshStandardMaterial({color:0xc9ccd0,roughness:.22,metalness:.55});
    const kitReflect=new T.MeshStandardMaterial({color:0xe6e6e2,roughness:.08,metalness:.4,emissive:0x8a8678,emissiveIntensity:.35});
    const kitRed=new T.MeshStandardMaterial({color:0xb3201c,roughness:.6});
    const kitDark=new T.MeshStandardMaterial({color:0x0d0e0f,roughness:.75});
    const place=(S,o,x,y,u)=>{o.position.copy(S.at(x,y,u));if(S.f<0)o.rotation.y+=Math.PI;return o;};
    // Круглая фара: корпус-чаша, хромовый ободок, отражатель и светящееся стекло.
    function roundLamp(r=.07){
        const g=new T.Group();
        const cup=new T.Mesh(new T.SphereGeometry(r,20,10,0,Math.PI*2,0,Math.PI/2),kitSteel);cup.rotation.x=-Math.PI/2;cup.scale.z=.8;g.add(cup);
        const rim=new T.Mesh(new T.TorusGeometry(r*.97,r*.11,8,28),kitChrome);rim.position.z=.004;g.add(rim);
        const refl=new T.Mesh(new T.CylinderGeometry(r*.9,r*.55,r*.35,24,1,true),kitReflect);refl.rotation.x=Math.PI/2;refl.position.z=-r*.1;g.add(refl);
        const lens=new T.Mesh(new T.CircleGeometry(r*.88,28),kitLamp);lens.position.z=.006;g.add(lens);
        const bulb=new T.Mesh(new T.SphereGeometry(r*.18,10,8),kitLamp);bulb.position.z=-r*.12;g.add(bulb);
        const ear=box(.018,r*.7,.03);ear.position.set(0,-r*1.05,-r*.3);g.add(ear);
        return g;
    }
    // Светодиодная балка: алюминиевый корпус с рёбрами, два ряда светодиодов, кронштейны по краям.
    function ledBar(len){
        const g=new T.Group(),h=.085,d=.075;
        const body=box(len,h,d);g.add(body);
        const fins=Math.round(len/.035);
        for(let i=0;i<fins;i++){const f=box(.008,h*.8,.025);f.position.set(-len/2+.02+(len-.04)*i/(fins-1),0,-d/2-.01);g.add(f);}
        const face=box(len-.03,h-.018,.004,kitDark);face.position.z=d/2+.001;g.add(face);
        const n=Math.max(4,Math.round(len/.06)),geo=new T.CylinderGeometry(.016,.016,.006,12);
        for(let row=0;row<2;row++)for(let i=0;i<n;i++){
            const led=new T.Mesh(geo,kitLamp);led.rotation.x=Math.PI/2;
            led.position.set(-len/2+.04+(len-.08)*i/(n-1),row?-.019:.019,d/2+.004);g.add(led);
            const cup=new T.Mesh(new T.RingGeometry(.016,.024,14),kitReflect);cup.position.copy(led.position);cup.position.z+=.001;g.add(cup);
        }
        for(const s of [-1,1]){const end=new T.Mesh(new T.CylinderGeometry(h/2+.004,h/2+.004,.022,16),kitSteel);end.rotation.z=Math.PI/2;end.position.x=s*(len/2+.008);g.add(end);
            const br=box(.012,.11,.05,kitMetal);br.position.set(s*(len/2+.022),-.04,0);g.add(br);}
        return g;
    }
    // Колёса машины в координатах кузова (для арок и порогов).
    function wheelSpots(c,S){
        if(!c.rig&&typeof carRig==='function')c.rig=carRig(T,c);
        return (c.rig?.wheels||[]).map(w=>({x:w.pivot.position.x,u:w.pivot.position.z*S.f,y:(w.baseHub??w.hub)+(c.look?.shapeRise||0),r:w.baseR??w.radius,front:w.front}));
    }
    const kitBuild={
        bull(S){
            const g=new T.Group(),yb=S.yLo+.14,yt=Math.max(yb+.32,S.hoodY-.06),ym=(yb+yt)/2,U=S.U,w=.42;
            // главная дуга, нижняя поперечина, вертикальные прутья решётки
            g.add(tube([S.at(-w,yb,U+.05),S.at(-w,yt-.09,U+.09),S.at(-w+.09,yt,U+.11),S.at(w-.09,yt,U+.11),S.at(w,yt-.09,U+.09),S.at(w,yb,U+.05)],.034));
            g.add(tube([S.at(-w,ym,U+.075),S.at(w,ym,U+.075)],.026));
            for(const x of [-.14,0,.14])g.add(tube([S.at(x,ym,U+.078),S.at(x,yt-.01,U+.1)],.017));
            // боковые «крылья» вокруг фар машины
            for(const s of [-1,1]){
                g.add(tube([S.at(s*w,yb+.03,U+.05),S.at(s*(w+.16),yb+.06,U+.01),S.at(s*(S.fW*.82),yb+.12,U-.12),S.at(s*(S.fW-.05),yb+.16,U-.28)],.028));
                g.add(tube([S.at(s*w,ym-.02,U+.07),S.at(s*(w+.18),ym-.04,U+.02),S.at(s*(S.fW*.8),yb+.13,U-.12)],.022));
                // фары с кронштейном на верхней дуге
                const lamp=place(S,roundLamp(.075),s*.22,yt+.1,U+.12);g.add(lamp);
                const post=box(.03,.07,.03);post.position.copy(S.at(s*.22,yt+.035,U+.11));g.add(post);
                // площадка крепления к раме
                const plate=box(.12,.16,.02,kitSteel);plate.position.copy(S.at(s*(w-.02),yb+.02,U-.02));g.add(plate);
                for(const dy of [-.05,.05]){const bolt=new T.Mesh(new T.CylinderGeometry(.012,.012,.02,8),kitChrome);bolt.rotation.x=Math.PI/2;bolt.position.copy(S.at(s*(w-.02),yb+.02+dy,U-.008));g.add(bolt);}
            }
            // защита бампера снизу с отверстиями под буксировку
            const skid=box(2*w-.04,.14,.012);skid.position.copy(S.at(0,yb+.03,U+.055));skid.rotation.x=S.f*.18;g.add(skid);
            for(const s of [-1,1]){const eye=new T.Mesh(new T.TorusGeometry(.03,.01,8,16),kitRed);eye.position.copy(S.at(s*.26,yb-.02,U+.07));g.add(eye);}
            return g;
        },
        winch(S){
            const g=new T.Group(),y=S.yLo+.2,u=S.U+.07;
            const W=place(S,new T.Group(),0,y,u);g.add(W);
            // барабан с намотанным тросом (кольца витков)
            const drum=cyl(.055,.3,kitRope);drum.rotation.z=Math.PI/2;W.add(drum);
            for(let i=0;i<10;i++){const coil=new T.Mesh(new T.TorusGeometry(.058,.007,6,20),kitRope);coil.rotation.y=Math.PI/2;coil.position.x=-.13+i*.029;W.add(coil);}
            for(const s of [-1,1]){
                const end=box(.06,.17,.15);end.position.x=s*.18;W.add(end);
                const cap=new T.Mesh(new T.CylinderGeometry(.075,.075,.012,20),kitSteel);cap.rotation.z=Math.PI/2;cap.position.x=s*.152;W.add(cap);
            }
            // мотор с рёбрами и редуктор с рычагом сцепления
            const motor=cyl(.068,.17);motor.rotation.z=Math.PI/2;motor.position.x=.3;W.add(motor);
            for(let i=0;i<5;i++){const rib=new T.Mesh(new T.TorusGeometry(.068,.006,6,18),kitSteel);rib.rotation.y=Math.PI/2;rib.position.x=.24+i*.03;W.add(rib);}
            const gear=box(.09,.15,.13);gear.position.x=-.26;W.add(gear);
            const lever=box(.018,.08,.018,kitRed);lever.position.set(-.26,.1,.03);lever.rotation.z=.4;W.add(lever);
            // роликовый клюз: рамка и четыре ролика
            const fl=new T.Group();fl.position.z=.1;W.add(fl);
            const frame=box(.28,.13,.025);fl.add(frame);
            const hole=box(.17,.05,.03,kitDark);hole.position.z=.003;fl.add(hole);
            for(const yy of [-.035,.035]){const r=cyl(.014,.2,kitChrome,10);r.rotation.z=Math.PI/2;r.position.set(0,yy,.016);fl.add(r);}
            for(const xx of [-.095,.095]){const r=cyl(.014,.09,kitChrome,10);r.position.set(xx,0,.016);fl.add(r);}
            // трос к крюку и крюк с красной петлёй
            const rope=cyl(.006,.06,kitRope,6);rope.rotation.x=Math.PI/2;rope.position.set(0,0,.14);W.add(rope);
            const hook=new T.Mesh(new T.TorusGeometry(.03,.009,8,16,Math.PI*1.4),kitChrome);hook.position.set(0,-.03,.18);hook.rotation.set(0,Math.PI/2,Math.PI*.8);W.add(hook);
            const strap=new T.Mesh(new T.TorusGeometry(.022,.006,6,12),kitRed);strap.position.set(0,.005,.18);W.add(strap);
            return g;
        },
        rack(S){
            const g=new T.Group(),y=S.roofY+.1,w=Math.max(.45,S.roofW-.1),u0=S.ur0+.08,u1=S.ur1-.04;
            // корзина: нижняя рама, верхний бортик на стойках, поперечины-настил
            for(const s of [-1,1]){
                g.add(tube([S.at(s*w,y,u0),S.at(s*w,y,u1)],.016));
                g.add(tube([S.at(s*(w+.01),y+.09,u0+.02),S.at(s*(w+.01),y+.09,u1-.06)],.013));
                const n=Math.max(3,Math.round((u1-u0)/.25));
                for(let i=0;i<=n;i++){const up=box(.016,.09,.016);up.position.copy(S.at(s*(w+.005),y+.045,u0+.02+(u1-u0-.08)*i/n));g.add(up);}
                // опоры на водостоки крыши с резиновыми подушками
                for(const u of [u0+.08,(u0+u1)/2,u1-.1]){
                    const foot=box(.05,.09,.08);foot.position.copy(S.at(s*w,y-.05,u));g.add(foot);
                    const pad=box(.06,.014,.09,kitDark);pad.position.copy(S.at(s*w,y-.095,u));g.add(pad);
                }
            }
            for(const u of [u0,u1])g.add(tube([S.at(-w,y,u),S.at(w,y,u)],.016));
            g.add(tube([S.at(-w,y+.09,u0+.02),S.at(w,y+.09,u0+.02)],.013));
            const n=Math.max(3,Math.round((u1-u0)/.16));
            for(let i=1;i<n;i++){const sl=box(2*w,.01,.035);sl.position.copy(S.at(0,y,u0+(u1-u0)*i/n));g.add(sl);}
            // обтекатель спереди и светодиодная балка на кронштейнах
            const fair=box(2*w,.06,.012);fair.position.copy(S.at(0,y+.025,u1+.012));fair.rotation.x=-S.f*.6;g.add(fair);
            g.add(place(S,ledBar(2*w-.08),0,y+.1,u1+.04));
            // запаска и канистра в корзине — бездорожье
            const spare=new T.Mesh(new T.TorusGeometry(.2,.075,10,24),kitDark);spare.rotation.x=Math.PI/2;spare.position.copy(S.at(-w*.35,y+.08,(u0+u1)/2-.15));g.add(spare);
            const can=box(.16,.24,.3,new T.MeshStandardMaterial({color:0x3f5a2a,roughness:.55}));can.position.copy(S.at(w*.5,y+.13,(u0+u1)/2-.25));g.add(can);
            const capc=cyl(.02,.03,kitDark,8);capc.position.copy(S.at(w*.5,y+.26,(u0+u1)/2-.15));g.add(capc);
            return g;
        },
        flares(S,c){
            // Расширители арок: широкая чёрная пластиковая полоса по краю каждой арки.
            const g=new T.Group(),mat=new T.MeshStandardMaterial({color:0x17181a,roughness:.8});
            for(const w of wheelSpots(c,S)){
                const R=w.r*1.12,sh=new T.Shape();
                sh.absarc(0,0,R+.085,0,Math.PI,false);sh.absarc(0,0,R,Math.PI,0,true);
                const geo=new T.ExtrudeGeometry(sh,{depth:.075,bevelEnabled:true,bevelThickness:.012,bevelSize:.01,bevelSegments:2,curveSegments:24});
                const m=new T.Mesh(geo,mat),side=Math.sign(w.x)||1;
                const x0=Math.max(S.side(w.u,w.y+R*.6),Math.abs(w.x)+.05)-.03;
                m.rotation.y=side*Math.PI/2;m.position.copy(S.at(side*x0,w.y,w.u));
                g.add(m);
                // болты по дуге
                for(let i=1;i<6;i++){const a=Math.PI*i/6,b=new T.Mesh(new T.CylinderGeometry(.009,.009,.01,6),kitChrome);
                    b.rotation.z=Math.PI/2;b.position.copy(S.at(side*(x0+.09),w.y+Math.sin(a)*(R+.045),w.u+Math.cos(a)*(R+.045)));g.add(b);}
            }
            return g;
        },
        sliders(S,c){
            // Пороги-трубы между колёсами: две трубы и опоры к кузову, сверху рифлёная ступенька.
            const g=new T.Group(),ws=wheelSpots(c,S);if(!ws.length)return g;
            const fu=Math.min(...ws.filter(w=>w.front).map(w=>w.u-w.r*1.15)),ru=Math.max(...ws.filter(w=>!w.front).map(w=>w.u+w.r*1.15));
            for(const s of [-1,1]){
                let y=9;const mid=(fu+ru)/2;
                const x=S.side(mid,ws[0].y)+.02;
                for(let t=0;t<=1;t+=.25){const u=ru+(fu-ru)*t;y=Math.min(y,Math.max(ws[0].y-.15,.25));}
                const a=S.at(s*(x+.04),y,ru+.05),b=S.at(s*(x+.04),y,fu-.05);
                g.add(tube([a,b],.034));
                g.add(tube([S.at(s*(x-.1),y-.06,ru+.02),S.at(s*(x-.1),y-.06,fu-.02)],.022));
                const step=box(.12,.012,fu-ru-.2,new T.MeshStandardMaterial({color:0x2a2c2e,roughness:.4,metalness:.5}));
                step.position.copy(S.at(s*(x-.03),y+.03,mid));g.add(step);
                for(let i=0;i<3;i++){const u=ru+.15+(fu-ru-.3)*i/2,leg=box(.14,.03,.05);leg.position.copy(S.at(s*(x-.05),y-.01,u));g.add(leg);}
                for(const u of [ru+.05,fu-.05]){const cap=new T.Mesh(new T.SphereGeometry(.034,12,8),kitSteel);cap.position.copy(S.at(s*(x+.04),y,u));g.add(cap);}
            }
            return g;
        },
        rear(S,c){
            // Силовой задний бампер: стальной брус, проушины, фонари и откидной кронштейн с запаской.
            const g=new T.Group(),pts=[];
            let R=9,yLo=9;
            const ws=wheelSpots(c,S),rearU=ws.length?Math.min(...ws.map(w=>w.u)):-1;
            // самая задняя точка кузова посередине и низ бампера
            c.mesh.updateMatrixWorld(true);
            R=Math.min(rearU-.5,-(S.Uw||2)+.4);
            const sh=S.rearInfo;if(sh){R=sh.R;yLo=sh.yLo;}else yLo=(ws[0]?.y||.4)-.05;
            const w=Math.max(.6,S.fW-.12),y=Math.max(yLo+.12,(ws[0]?.y||.5)-.1);R+=.1;   // брус наполовину под кузовом
            const bar=box(2*w,.17,.15);bar.position.copy(S.at(0,y,R-.08));g.add(bar);
            const top=box(2*w-.06,.012,.16,new T.MeshStandardMaterial({color:0x2a2c2e,roughness:.4,metalness:.5}));top.position.copy(S.at(0,y+.09,R-.08));g.add(top);
            for(const s of [-1,1]){
                const shackle=new T.Mesh(new T.TorusGeometry(.03,.01,8,16),kitRed);shackle.position.copy(S.at(s*(w-.22),y-.04,R-.17));shackle.rotation.y=Math.PI/2;g.add(shackle);
                const lamp=box(.08,.05,.01,new T.MeshStandardMaterial({color:0x7a0d0d,emissive:0x6a0000,emissiveIntensity:.5,roughness:.2}));lamp.position.copy(S.at(s*(w-.08),y+.02,R-.16));g.add(lamp);
            }
            const hitch=box(.07,.07,.12,kitMetal);hitch.position.copy(S.at(0,y-.05,R-.18));g.add(hitch);
            // кронштейн запаски: стойка от бампера и колесо, повёрнутое назад
            const px=-(w-.3);
            const post=box(.05,.55,.05);post.position.copy(S.at(px,y+.33,R-.2));g.add(post);
            const arm=box(.05,.05,.12);arm.position.copy(S.at(px,y+.55,R-.18));g.add(arm);
            const tyre=new T.Mesh(new T.TorusGeometry(.24,.09,12,28),kitDark);tyre.position.copy(S.at(px,y+.5,R-.24));g.add(tyre);
            const rim=new T.Mesh(new T.CylinderGeometry(.17,.17,.08,20),kitMetal);rim.rotation.x=Math.PI/2;rim.position.copy(tyre.position);g.add(rim);
            return g;
        },
        snork(S){
            const g=new T.Group(),s=-1,u0=S.Uw-.95,uc=S.cowl,u1=S.ur1-.06;
            const yA=S.fTop-.2,yB=S.fTop+.02,yC=(S.fTop+S.roofY)/2,yD=S.roofY+.06;
            const uC=(uc+u1)/2+.04;
            const pts=[S.at(s*(S.side(u0,yA)+.04),yA,u0),S.at(s*(S.side(uc+.18,yB)+.05),yB,uc+.18),
                S.at(s*(S.side(uC,yC)+.05),yC,uC),S.at(s*(S.side(u1,S.roofY-.05)+.06),yD,u1)];
            const snorkMat=new T.MeshStandardMaterial({color:0x151617,roughness:.62});
            g.add(tube(pts,.047,snorkMat));
            // фланец у крыла и хомуты-кронштейны к стойке
            const flange=new T.Mesh(new T.CylinderGeometry(.075,.075,.02,20),snorkMat);flange.position.copy(pts[0]);flange.rotation.z=Math.PI/2;g.add(flange);
            for(const t of [.45,.7,.88]){
                const curve=new T.CatmullRomCurve3(pts,false,'catmullrom',.2),p=curve.getPoint(t);
                const clamp=new T.Mesh(new T.TorusGeometry(.052,.01,6,16),kitChrome);clamp.position.copy(p);clamp.lookAt(p.clone().add(curve.getTangent(t)));g.add(clamp);
                const arm=box(.06,.02,.04);arm.position.copy(p);arm.position.x-=s*.05;g.add(arm);
            }
            // «голова»-воздухозаборник: скошенный корпус с решёткой
            const top=pts[3];
            const head=new T.Group();head.position.set(top.x,yD+.08,top.z);if(S.f<0)head.rotation.y=Math.PI;g.add(head);
            const hb=new T.Mesh(new T.CylinderGeometry(.058,.05,.13,18),snorkMat);head.add(hb);
            const hood=box(.12,.11,.17,snorkMat);hood.position.set(0,.03,.05);hood.rotation.x=-.25;head.add(hood);
            const grill=box(.1,.08,.006,kitDark);grill.position.set(0,.02,.14);grill.rotation.x=-.25;head.add(grill);
            for(let i=0;i<5;i++){const slat=box(.1,.006,.01,snorkMat);slat.position.set(0,-.012+i*.016,.143+i*.004);slat.rotation.x=-.25;head.add(slat);}
            return g;
        },
    };
    function kit(c,look,r){
        look.kit??={};
        for(const k of Object.keys(kitBuild)){
            if(!r[k]){if(look.kit[k])look.kit[k].visible=false;continue;}
            if(!look.kit[k]){
                if(!look.shape){look.shape=shape(c);look.shapeRise=look.rise||0;}
                const g=kitBuild[k](look.shape,c);g.position.y+=(look.rise||0)-look.shapeRise;
                g.userData.kit=k;g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.userData.kit=k;}});
                c.mesh.add(g);look.kit[k]=g;
            }
            look.kit[k].visible=true;
        }
    }

    // ---------- трактор, погрузчик JCB, самосвал ----------
    // Окно то же, вкладки свои: цвет, мигалка, рабочие фары, балласт. Тюнинг — earth.family.farm[машина].
    const farmTabs=['fix','paint','tyre','farmkit'],farmKits={tractor:['beacon','lamps','ballast'],jcb:['beacon','lamps'],tipper:['beacon','lamps']};
    function farmShader(mat){
        // Краска на скане одной картинкой: перекрашиваем только яркие цветные места (красное у трактора, жёлтое у JCB),
        // серый металл, чёрные шины и стекло остаются как были.
        const u={color:{value:new T.Color(1,1,1)},on:{value:0},dirt:{value:0}};
        const prev=mat.onBeforeCompile,prevKey=mat.customProgramCacheKey?.()||'';
        mat.onBeforeCompile=(sh,r)=>{
            prev?.call(mat,sh,r);   // свой шейдер шин трактора (грязь, протектор) сохраняем
            sh.uniforms.tuneColor=u.color;sh.uniforms.tuneOn=u.on;sh.uniforms.tuneDirt=u.dirt;
            sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 tuneColor;uniform float tuneOn,tuneDirt;')
                .replace('#include <color_fragment>',`#include <color_fragment>
                // после цвета вершин: самосвал раскрашен ими, а не картинкой
                if(tuneOn>.5){
                    vec3 c=diffuseColor.rgb;float hi=max(c.r,max(c.g,c.b)),lo=min(c.r,min(c.g,c.b));
                    float sat=(hi-lo)/max(hi,1e-4),k=smoothstep(.2,.42,sat)*smoothstep(.03,.08,hi);
                    float l=dot(c,vec3(.2126,.7152,.0722));
                    diffuseColor.rgb=mix(c,tuneColor*clamp(l/.18,.25,1.5),k);
                }
                diffuseColor.rgb*=1.-tuneDirt*.45;`).replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
                // Скан трактора светится своей картинкой (emissiveMap) — красим и её.
                if(tuneOn>.5){
                    vec3 c=totalEmissiveRadiance;float hi=max(c.r,max(c.g,c.b)),lo=min(c.r,min(c.g,c.b));
                    float k=smoothstep(.2,.42,(hi-lo)/max(hi,1e-4))*smoothstep(.03,.08,hi);
                    float l=dot(c,vec3(.2126,.7152,.0722));
                    totalEmissiveRadiance=mix(c,tuneColor*clamp(l/.15,.3,1.6),k);
                }
                totalEmissiveRadiance*=1.-tuneDirt*.45;`);
        };
        mat.customProgramCacheKey=()=>'farm-tune-'+prevKey;
        return u;
    }
    function dressFarm(c){
        const r=record(c);
        if(!c.look){
            const look={body:[],farm:true,smoke:[]};
            // У скана трактора у одной сетки бывает несколько материалов (массив).
            const own=m=>{if(!m.userData.farmTune){m=m.clone();m.userData.farmTune=farmShader(m);}look.body.push(m.userData.farmTune);return m;};
            c.mesh.traverse(o=>{
                if(!o.isMesh||o.userData.kit||!o.material)return;
                o.material=Array.isArray(o.material)?o.material.map(own):own(o.material);
            });
            c.look=look;
        }
        for(const u of c.look.body){u.on.value=r.paint!==undefined?1:0;if(r.paint!==undefined)u.color.value.setHex(r.paint);}
        for(const u of c.look.body)u.dirt.value=(1-(r.hp??100)/100)*.8;
        farmTyres(c,r.tyre||0);
        farmKit(c,c.look,r);
        c.boost=1;
    }

    // Шины трактора: 1 — широкие, 2 — широкие и сдвоенные задние колёса (как у настоящих тракторов в поле).
    function farmTyres(c,level){
        const ws=c.mesh.userData.wheels;if(!ws)return;
        if(c.look.tyre===level)return;c.look.tyre=level;
        for(const w of ws){
            w.o.scale.x=level?1.22:1;
            for(const t of w.o.children.filter(o=>o.userData.twin))w.o.remove(t);
            if(level===2&&!w.front){
                // Ширина шины — по точкам самой сетки (в осях ступицы).
                let lo=Infinity,hi=-Infinity;
                for(const m of w.o.children)if(m.isMesh&&!m.userData.kit){
                    m.geometry.computeBoundingBox();const bb=m.geometry.boundingBox;
                    lo=Math.min(lo,bb.min.x*m.scale.x+m.position.x);hi=Math.max(hi,bb.max.x*m.scale.x+m.position.x);
                }
                const width=Math.min(.6,Math.max(.2,hi-lo)),side=Math.sign(w.x||1);
                for(const m of w.o.children.filter(o=>o.isMesh)){
                    const t=m.clone();t.userData.twin=true;t.position.x+=side*width*1.04;w.o.add(t);
                }
            }
        }
    }
    const beaconMat=new T.MeshStandardMaterial({color:0xff8a1c,emissive:0xff6a00,emissiveIntensity:.6,roughness:.2,transparent:true,opacity:.9});
    const beaconFlash=new T.MeshBasicMaterial({color:0xffd28a,transparent:true,opacity:.9,toneMapped:false,side:T.DoubleSide,depthWrite:false});
    const farmBuild={
        beacon(S,c){
            const g=new T.Group(),top=S.cab?S.roofY+.02:S.arch.top+.05,u=S.cab?(S.ur0+S.ur1)/2:S.arch.u;
            const x=S.cab?0:S.arch.x*.55;
            const base=cyl(.07,.04);base.position.copy(S.at(x,top+.02,u));g.add(base);
            const dome=new T.Mesh(new T.CylinderGeometry(.055,.065,.12,18),beaconMat);dome.position.copy(S.at(x,top+.1,u));g.add(dome);
            const cap=new T.Mesh(new T.SphereGeometry(.055,14,8,0,Math.PI*2,0,Math.PI/2),beaconMat);cap.position.copy(S.at(x,top+.16,u));g.add(cap);
            // вращающийся отблеск внутри
            const spin=new T.Group();spin.position.copy(S.at(x,top+.1,u));
            const fl=new T.Mesh(new T.PlaneGeometry(.11,.1),beaconFlash);fl.position.z=.02;spin.add(fl);g.add(spin);
            g.userData.spin=spin;
            return g;
        },
        lamps(S){
            const g=new T.Group(),y=S.cab?S.roofY+.06:S.arch.top-.02,u=S.cab?S.ur1-.02:S.arch.u+.05,w=S.cab?Math.max(.35,S.roofW-.12):S.arch.x;
            for(const s of [-1,1])for(const dx of S.cab?[0,-.22]:[0]){
                const lamp=new T.Group(),housing=box(.15,.12,.08);lamp.add(housing);
                const lens=box(.12,.09,.006,kitLamp);lens.position.z=.042;lamp.add(lens);
                lamp.position.copy(S.at(s*(w+dx*1),y,u));if(S.f<0)lamp.rotation.y=Math.PI;lamp.rotation.x=.12;g.add(lamp);
                const arm=box(.03,.08,.03);arm.position.copy(S.at(s*(w+dx),y-.08,u-.02));g.add(arm);
            }
            return g;
        },
        ballast(S){
            // Грузы на передний брус: стопка чугунных плит.
            const g=new T.Group(),y=Math.max(S.yLo+.25,S.hoodY*.45),u=S.U+.06;
            const iron=new T.MeshStandardMaterial({color:0x2c2f33,roughness:.6,metalness:.4});
            for(let i=0;i<6;i++){const plate=box(.07,.34,.3,iron);plate.position.copy(S.at(-.24+i*.096,y,u));g.add(plate);}
            const bar=box(.66,.05,.06,kitMetal);bar.position.copy(S.at(0,y+.2,u));g.add(bar);
            const frame=box(.5,.1,.22);frame.position.copy(S.at(0,y-.2,u-.08));g.add(frame);
            return g;
        },
    };
    // Крыша кабины JCB/самосвала: стрела экскаватора выше кабины, поэтому ищем крышу только над сиденьем.
    function cabRoof(c,S){
        const v=new T.Vector3(),pts=[];
        c.mesh.updateMatrixWorld(true);
        const inv=new T.Matrix4().copy(c.mesh.matrixWorld).invert();
        c.mesh.traverse(o=>{
            if(!o.isMesh||o.userData.kit)return;
            const a=o.geometry.attributes.position,m=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld),st=Math.max(1,Math.floor(a.count/6000));
            for(let i=0;i<a.count;i+=st){v.fromBufferAttribute(a,i).applyMatrix4(m);if(Math.abs(v.z*S.f)<1.1&&Math.abs(v.x)<.95)pts.push(v.x,v.y,v.z*S.f);}
        });
        let top=0;for(let i=0;i<pts.length;i+=3)if(Math.abs(pts[i])<.4)top=Math.max(top,pts[i+1]);
        let u0=9,u1=-9,w=0;
        for(let i=0;i<pts.length;i+=3)if(pts[i+1]>top-.08){u0=Math.min(u0,pts[i+2]);u1=Math.max(u1,pts[i+2]);w=Math.max(w,Math.abs(pts[i]));}
        Object.assign(S,{roofY:top,ur0:u0,ur1:u1,roofW:w});
    }
    // Дуга безопасности для открытого трактора (без кабины): на неё ставим мигалку и фары.
    function arch(c,S){
        const ws=c.mesh.userData.wheels||[],rear=ws.filter(w=>!w.front);
        const rx=rear.length?Math.max(...rear.map(w=>Math.abs(w.x)))-.08:S.fW-.1,rz=rear.length?rear[0].z*S.f:S.ur0;
        const ry=rear.length?rear[0].y+rear[0].r:S.hoodY,top=Math.max(S.roofY+.55,ry+1.05),u=rz-.18;
        const g=new T.Group();
        g.add(tube([S.at(-rx,ry-.05,u),S.at(-rx,top-.12,u),S.at(-rx+.12,top,u),S.at(rx-.12,top,u),S.at(rx,top-.12,u),S.at(rx,ry-.05,u)],.04));
        return {g,top,u,x:rx};
    }
    function farmKit(c,look,r){
        look.kit??={};
        const items=farmKits[c.farm]||[];
        const need=items.some(k=>r[k]);
        if(need&&!look.shape){
            look.shape=shape(c);
            const S=look.shape;S.cab=c.farm!=='tractor';
            if(S.cab)cabRoof(c,S);
            if(!S.cab){const a=arch(c,S);S.arch=a;a.g.userData.kit='arch';a.g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.userData.kit='arch';}});c.mesh.add(a.g);look.kit.arch=a.g;}
        }
        if(look.kit.arch)look.kit.arch.visible=!!(r.beacon||r.lamps);
        for(const k of items){
            if(!r[k]){if(look.kit[k])look.kit[k].visible=false;continue;}
            if(!look.kit[k]){
                const g=farmBuild[k](look.shape,c);
                g.userData.kit=k;g.traverse(o=>{if(o.isMesh){o.castShadow=k!=='beacon';o.userData.kit=k;}});
                c.mesh.add(g);look.kit[k]=g;
            }
            look.kit[k].visible=true;
        }
    }
    const fleet=new Map();let farmNow=null;
    function farmProxy(tr,k){
        let c=fleet.get(k);
        const b=tr.objects?.[k];if(!b)return null;
        if(!c||c.mesh!==b){
            const st=()=>tr.state[k];
            c={farm:k,key:'farm-'+k,model:'farm-'+k,mesh:b,impact:0};
            Object.defineProperties(c,{hd:{get:()=>(tr.box?.len||4)/2},hw:{get:()=>(tr.box?.width||2)/2},x:{get:()=>st().x},z:{get:()=>st().z},rot:{get:()=>st().yaw},v:{get:()=>tr.driving&&tr.machine===k?tr.speed:0}});
            fleet.set(k,c);
        }
        return c;
    }
    // Каждый кадр из walk.js: свой вид купленной технике, окно гаража за рулём.
    function farm(tr,dt){
        if(!tr?.objects)return;
        const tuned=earth.family.farm||{};
        for(const k in farmKits){
            const b=tr.objects[k];
            if(!b||b.userData.ready===false||!b.userData.wheels&&k!=='tipper'||!tuned[k]||!Object.keys(tuned[k]).length)continue;
            const c=farmProxy(tr,k);if(!c.dressed){c.dressed=true;dress(c);}
            const spin=c.look?.kit?.beacon?.userData.spin;if(spin&&c.look.kit.beacon.visible)spin.rotation.y+=dt*7;
        }
        const c=tr.driving&&farmKits[tr.machine]?farmProxy(tr,tr.machine):null;
        if(c){
            farmNow=c;
            const hit=tr.takeImpact?.()||0;if(hit)c.impact=Math.max(c.impact||0,hit);
            drive(c,dt,true);
            const hp=record(c).hp??100;tr.power=hp<=0?.8:hp<35?.9:1;   // как у легковых (boostOf): побитый трактор едет, а не ползёт
        }
        else if(farmNow){drive(farmNow,dt,false);farmNow=null;}
    }
    // Камера при открытом окне у трактора (у легковых её ставит street-cars.js).
    function farmView(camera){
        if(!open||!current?.farm)return false;
        const v=view(current,camera.fov);if(!v)return false;
        camera.position.set(v.eye.x,v.eye.y,v.eye.z);camera.lookAt(v.aim.x,v.aim.y,v.aim.z);
        return true;
    }
    // Дым из-под капота у сильно побитой машины.
    let smokeTex=null;
    function smoke(c,dt){
        const r=record(c),look=c.look;if(!r||!look)return;
        const hp=r.hp??100;
        if(!smokeTex){
            const cv=document.createElement('canvas');cv.width=cv.height=64;
            const x=cv.getContext('2d'),g=x.createRadialGradient(32,32,2,32,32,32);
            g.addColorStop(0,'rgba(55,55,55,.9)');g.addColorStop(1,'rgba(55,55,55,0)');x.fillStyle=g;x.fillRect(0,0,64,64);
            smokeTex=new T.CanvasTexture(cv);
        }
        const sign=carSpec(c).flip?-1:1;
        look.puff=(look.puff||0)-dt;
        if(hp<40&&look.puff<=0&&look.smoke.length<14){
            look.puff=.18+hp/120;
            const s=new T.Sprite(new T.SpriteMaterial({map:smokeTex,transparent:true,depthWrite:false,opacity:.7}));
            const p=carPoint(c,(Math.random()-.5)*.6,sign*(c.hd-.55));
            s.position.set(p.x,c.mesh.position.y+1.05,p.z);s.scale.setScalar(.5);s.userData.age=0;
            scene.add(s);look.smoke.push(s);
        }
        for(const s of [...look.smoke]){
            s.userData.age+=dt;s.position.y+=dt*.7;s.scale.setScalar(.5+s.userData.age*1.1);
            s.material.opacity=.7*(1-s.userData.age/2.2);
            if(s.userData.age>2.2){scene.remove(s);s.material.dispose();look.smoke.splice(look.smoke.indexOf(s),1);}
        }
    }

    // ---------- где гараж ----------
    // Общие гаражи вне дома (бокс на автодроме, race-life.js) — те же подъёмники и инструменты.
    const garageItems=()=>[...(furniture.items||[]),...(globalThis.publicGarageItems||[])];
    function liftUnder(c){
        for(const o of garageItems()){
            if(o.id!=='car_lift'||!o.obj?.visible)continue;
            const dx=c.x-o.x,dz=c.z-o.z,cs=Math.cos(o.rot||0),sn=Math.sin(o.rot||0);
            if(Math.abs(dx*cs-dz*sn)<1&&Math.abs(dx*sn+dz*cs)<2.4)return o;
        }
        return null;
    }
    function inGarage(c){
        // Общий бокс автодрома — только на самом подъёмнике: иначе ключ мелькал бы на трассе рядом.
        if(liftUnder(c))return true;
        for(const o of garageItems())if(!o.public&&garageTools.has(o.id)&&o.obj?.visible&&Math.hypot(c.x-o.x,c.z-o.z)<5.5)return true;
        for(const w of earth.walls.values())if(w.gate&&Math.hypot(c.x-(w.x+.5),c.z-w.z)<7)return true;
        return false;
    }

    // ---------- окно гаража ----------
    const css=document.createElement('style');
    css.textContent=`
#garage-key{position:fixed;z-index:91;left:50%;margin-left:-37px;bottom:calc(84px + env(safe-area-inset-bottom));width:74px;height:74px;border-radius:50%;
 border:3px solid #fff;background:#d8892b;box-shadow:0 6px 18px #0005;display:grid;place-items:center;padding:0;animation:garage-pulse 1.6s infinite}
#garage-key svg{width:44px;height:44px}
@keyframes garage-pulse{50%{transform:scale(1.08)}}
/* Телефон лёжа: ключ не закрывает саму машину, встаёт в ряд между рулём и педалями. */
@media (max-height:500px){#garage-key{left:236px;margin-left:0;bottom:calc(14px + env(safe-area-inset-bottom));width:66px;height:66px}}
#garage-hp{position:fixed;z-index:90;left:max(12px,env(safe-area-inset-left));top:calc(max(10px,env(safe-area-inset-top)) + 64px);display:flex;gap:6px;align-items:center;
 background:#14271ddb;border-radius:14px;padding:6px 9px;pointer-events:none}
#garage-hp svg{width:24px;height:24px}#garage-hp i{display:block;width:84px;height:12px;border-radius:7px;background:#ffffff33;overflow:hidden}
#garage-hp b{display:block;height:100%;border-radius:7px;transition:width .4s,background .4s}
#garage-ui{position:fixed;z-index:95;left:50%;transform:translateX(-50%);bottom:0;width:min(100vw,760px);box-sizing:border-box;background:#fbfaf5f7;
 border-radius:22px 22px 0 0;box-shadow:0 -8px 28px #0004;padding:10px 12px max(12px,env(safe-area-inset-bottom));font:700 15px system-ui;color:#24302a}
#garage-ui[hidden],#garage-key[hidden],#garage-hp[hidden]{display:none}
body:has(#race-hud:not([hidden])) #garage-hp{display:none}
#garage-ui .gu-springs{display:flex;gap:6px;flex-basis:100%;max-width:368px}
#garage-ui .gu-springs button{flex:1;min-height:52px;padding:3px;border-radius:12px;background:white;border:2px solid #dfe3d6;font-size:14px;display:grid;place-items:center}
#garage-ui .gu-springs button svg{width:42px;height:42px}
#garage-ui .gu-springs button[aria-pressed=true]{border-color:#3d7a52;background:#e6f1e8;color:#205934}
#garage-ui .gu-body{max-height:calc(100dvh - 120px - env(safe-area-inset-bottom));overflow-y:auto;overscroll-behavior:contain}
#garage-ui .gu-top{display:flex;gap:8px;align-items:center}
#garage-ui .gu-top{flex-wrap:wrap}
#garage-ui .gu-tabs{display:flex;flex-wrap:wrap;gap:6px;flex:1}
#garage-ui button{font:inherit;color:inherit;cursor:pointer}
#garage-ui .gu-tabs button{flex:0 0 auto;width:58px;height:58px;border-radius:16px;border:2px solid #dfe3d6;background:#fff;display:grid;place-items:center;padding:0}
#garage-ui .gu-tabs button svg{width:36px;height:36px}
#garage-ui .gu-tabs button[aria-pressed=true]{border-color:#3d7a52;background:#e6f1e8;box-shadow:0 0 0 2px #3d7a52}
#garage-ui .gu-close{width:50px;height:50px;border-radius:50%;border:0;background:#eef1e8;font-size:24px}
#garage-ui .gu-coins{background:#f3e2a9;border-radius:12px;padding:6px 10px;white-space:nowrap}
#garage-ui .gu-body{display:flex;gap:10px;flex-wrap:wrap;justify-content:center;padding:14px 2px 22px;min-height:96px;align-items:center}
#garage-ui .gu-stats{flex-basis:100%;display:flex;justify-content:center;gap:18px;margin-bottom:2px}#garage-ui .gu-stats span{display:flex;align-items:center;gap:6px}#garage-ui .gu-stats svg{width:28px;height:28px}#garage-ui .gu-stats i{display:flex;gap:3px}#garage-ui .gu-stats b{width:12px;height:12px;border-radius:3px;background:#d9dcd5;transition:background .3s}#garage-ui .gu-stats b.on{background:#3d9a5a}
#garage-ui .gu-dot{width:58px;height:58px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 2px #cfd6c6;padding:0;position:relative}
#garage-ui .gu-dot[aria-pressed=true]{box-shadow:0 0 0 4px #3d7a52}
#garage-ui .gu-dot small,#garage-ui .gu-big small{position:absolute;left:50%;transform:translateX(-50%);bottom:-18px;font-size:12px;color:#2f6b45;white-space:nowrap}
#garage-ui .gu-big{position:relative;min-width:92px;height:84px;border-radius:18px;border:2px solid #dfe3d6;background:#fff;display:grid;place-items:center;padding:4px 10px}
#garage-ui .gu-big svg{width:54px;height:54px}
#garage-ui .gu-big:has(.gu-pic){padding:3px;min-width:0;height:auto;overflow:visible}
#garage-ui .gu-big .gu-pic{display:block;width:116px;height:81px;object-fit:cover;border-radius:14px;pointer-events:none;user-select:none}
#garage-ui .gu-big.gu-sm .gu-pic{width:84px;height:59px;border-radius:11px}
@media (max-width:620px){#garage-ui .gu-big .gu-pic{width:100px;height:70px}#garage-ui .gu-big.gu-sm .gu-pic{width:72px;height:51px}#garage-ui .gu-body:has(.gu-pic){gap:20px 6px}}
#garage-ui .gu-body:has(.gu-pic){gap:22px 8px}
#garage-ui .gu-badge{position:absolute;right:4px;top:4px;width:30px;height:30px;border-radius:50%;background:#fffffff0;box-shadow:0 1px 4px #0003;display:grid;place-items:center}
#garage-ui .gu-badge svg{width:24px;height:24px}
#garage-ui .gu-tabs button.gu-photo{overflow:hidden;padding:0}
#garage-ui .gu-tabs button .gu-pic{width:100%;height:100%;object-fit:cover;pointer-events:none}
#garage-ui .gu-pic.gu-zoom{transform:scale(1.7);transform-origin:50% 58%;clip-path:inset(23.9% 20.6% 17.3% 20.6% round 8px)}
#garage-ui .gu-big[aria-pressed=true]{border-color:#3d7a52;box-shadow:0 0 0 3px #3d7a52}
#garage-ui .gu-short{animation:garage-no .4s}
#garage-ui .gu-try{flex-basis:100%;display:flex;justify-content:center;gap:22px;margin:2px 0 4px}
#garage-ui .gu-try button{width:76px;height:58px;border-radius:16px;border:0;display:grid;place-items:center;position:relative;box-shadow:0 2px 6px #0003;cursor:pointer}
#garage-ui .gu-try button svg{width:36px;height:36px}
#garage-ui .gu-try [data-trial=yes]{background:#3d9a5a}#garage-ui .gu-try [data-trial=no]{background:#d2473a}
#garage-ui .gu-try small{position:absolute;bottom:-17px;left:0;right:0;text-align:center;font-weight:800;color:#2f6b45}
#garage-ui .gu-try small svg{width:15px;height:15px}
@media (max-width:620px){#garage-ui .gu-stats{gap:8px}#garage-ui .gu-stats b{width:10px;height:10px}#garage-ui .gu-stats svg{width:24px;height:24px}#garage-ui .gu-stats em svg{width:15px;height:15px}}
#garage-ui .gu-try .gu-poor{filter:grayscale(.6) brightness(.9)}#garage-ui .gu-try .gu-poor small{color:#d2473a}
#garage-ui .gu-big.gu-trying{outline:3px dashed #3d9a5a;outline-offset:2px}
#garage-ui .gu-stats b.gain{background:#7fd38f;box-shadow:0 0 0 2px #3d9a5a inset}#garage-ui .gu-stats b.lost{background:#f3c2bc;box-shadow:0 0 0 2px #d2473a inset}
#garage-ui .gu-stats em{width:18px;height:18px;display:grid;place-items:center}#garage-ui .gu-stats em svg{width:18px;height:18px}
@keyframes garage-no{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
#garage-ui .gu-bar{width:min(70vw,320px);height:22px;border-radius:12px;background:#e3e6dc;overflow:hidden}
#garage-ui .gu-bar b{display:block;height:100%;border-radius:12px}
#garage-ui .gu-off{background:repeating-linear-gradient(45deg,#fff 0 8px,#e5e5e5 8px 16px)}
#garage-ui .gu-off:after{content:'';position:absolute;left:8px;right:8px;top:50%;height:4px;background:#c4432f;transform:rotate(-45deg);border-radius:2px}
#garage-ui .gu-spin svg{animation:garage-spin .7s linear infinite}@keyframes garage-spin{to{transform:rotate(360deg)}}
#garage-ui .gu-tabs button[hidden]{display:none!important}
body.garage-open #autoDash,body.garage-open #car-drive,body.garage-open #tractor-drive,body.garage-open #tractor-keys,body.garage-open #blade-lever,body.garage-open #tractor-speed{display:none!important}
@media (max-width:620px){#garage-ui .gu-tabs{order:3;flex-basis:100%;display:grid;grid-template-columns:repeat(8,1fr);gap:5px}#garage-ui .gu-coins{margin-left:auto}
 #garage-ui .gu-tabs button{width:auto;height:auto;aspect-ratio:1;border-radius:11px}#garage-ui .gu-tabs button svg{width:30px;height:30px}}
/* Телефон лёжа: все разделы видны, но мельче, и окно не выше 3/4 экрана — машину видно. */
@media (max-height:500px){#garage-ui{padding:6px 10px max(6px,env(safe-area-inset-bottom))}
 #garage-ui{width:auto;max-width:none;left:max(6px,env(safe-area-inset-left));right:max(6px,env(safe-area-inset-right));transform:none}
 #garage-ui .gu-top{flex-wrap:nowrap;gap:8px}#garage-ui .gu-tabs{gap:4px;min-width:0;flex-wrap:nowrap}
 #garage-ui .gu-tabs button{flex:1 1 0;min-width:0;max-width:44px;width:auto;height:42px;border-radius:11px}#garage-ui .gu-tabs button svg{width:28px;height:28px}
 #garage-ui .gu-close{flex:none;width:46px;height:46px}
 #garage-ui .gu-body{max-height:calc(70dvh - 60px);min-height:0;padding:4px 2px 20px;gap:4px 8px}
 #garage-ui .gu-body:has(.gu-pic){gap:20px 8px}#garage-ui .gu-stats{margin-bottom:-14px}
 #garage-ui .gu-big .gu-pic{width:84px;height:59px}#garage-ui .gu-big.gu-sm .gu-pic{width:66px;height:46px}
 #garage-ui .gu-try{flex-basis:auto;gap:12px;margin:0}#garage-ui .gu-try button{width:66px;height:42px;padding:0}#garage-ui .gu-try button>svg{width:28px;height:28px}#garage-ui .gu-body:has(.gu-try) .gu-stats{flex:1 1 calc(100% - 176px);justify-content:flex-start;margin-bottom:0}
 #garage-ui .style-menu{max-width:none!important;margin-bottom:-12px}#garage-ui .style-menu button{height:38px}#garage-ui .style-menu img{height:36px!important}
 #garage-ui .gu-big:not(:has(.gu-pic)){height:64px!important;padding:0 8px}#garage-ui .gu-springs{flex-basis:auto}}
body.garage-open :is(#goals-toggle,#hero-toggle,#pad,#jump,#hint,#hud-activity){visibility:hidden!important}
`;
    document.head.append(css);
    const wrench='<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M31 6a10 10 0 0 0-9.3 13.6L7.5 33.8a3.6 3.6 0 0 0 5.1 5.1l14.2-14.2A10 10 0 0 0 40.6 15l-6 6-6.3-1.4-1.4-6.3 6-6A10 10 0 0 0 31 6Z" fill="#fff" stroke="#3a2a18" stroke-width="2.2" stroke-linejoin="round"/></svg>';
    const ICONS={
        fix:wrench.replace('#fff','#f4c45a'),
        paint:'<svg viewBox="0 0 48 48"><path d="M10 30c0-9 6-20 14-20s14 11 14 20a14 14 0 0 1-28 0Z" fill="#e2493b"/><circle cx="18" cy="28" r="4" fill="#3f86d8"/><circle cx="30" cy="27" r="4" fill="#f2c230"/><circle cx="24" cy="36" r="4" fill="#2f8a3c"/></svg>',
        rim:'<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#222"/><circle cx="24" cy="24" r="13" fill="#c9cdd1"/><g stroke="#7d8388" stroke-width="3.2">'+[0,72,144,216,288].map(a=>`<path d="M24 24 L${(24+12*Math.cos(a*Math.PI/180)).toFixed(1)} ${(24+12*Math.sin(a*Math.PI/180)).toFixed(1)}"/>`).join('')+'</g><circle cx="24" cy="24" r="3.5" fill="#555"/></svg>',
        engine:'<svg viewBox="0 0 48 48"><path d="M24 4c4 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-1-8 2-13 2-18Z" fill="#f08a24"/><path d="M24 22c2 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4 1-6 1-9Z" fill="#ffd34a"/></svg>',
        low:'<svg viewBox="0 0 48 48"><path d="M6 28c2-6 8-9 14-9h8c6 0 11 3 14 9v4H6Z" fill="#3f86d8"/><circle cx="14" cy="34" r="5" fill="#222"/><circle cx="34" cy="34" r="5" fill="#222"/><path d="M24 4v10m-5-5 5 5 5-5" stroke="#2f6b45" stroke-width="3.5" fill="none" stroke-linecap="round"/></svg>',
        neon:'<svg viewBox="0 0 48 48"><ellipse cx="24" cy="36" rx="20" ry="7" fill="#ff3fb4" opacity=".6"/><path d="M6 26c2-6 8-9 14-9h8c6 0 11 3 14 9v4H6Z" fill="#555"/><circle cx="14" cy="31" r="4.5" fill="#222"/><circle cx="34" cy="31" r="4.5" fill="#222"/></svg>',
        wing:'<svg viewBox="0 0 48 48"><path d="M4 32c2-6 8-9 14-9h10c6 0 11 3 14 9v4H4Z" fill="#3f86d8"/><path d="M30 14h16v4H30z" fill="#222"/><path d="M36 18v6m6-6v6" stroke="#222" stroke-width="3"/></svg>',
    };
    const coinSvg='<svg viewBox="0 0 24 24" width="18" height="18" style="vertical-align:-3px"><circle cx="12" cy="12" r="10" fill="#e9b93a" stroke="#a87a12" stroke-width="2"/><text x="12" y="16.5" font-size="12" text-anchor="middle" fill="#6b4a06" font-weight="800">₵</text></svg>';
    // Шины, тормоза, привод — картинки рисуются вместе с вариантами (tyreArt, brakeArt, driveArt).
    ICONS.tyre=tyreArt(2);ICONS.kit=kitArt('bull');ICONS.farmkit=farmArt('beacon');ICONS.brake=brakeArt(1);ICONS.drive=driveArt(2);
    const order=['fix','paint','rim','tyre','engine','brake','low','drive','kit','farmkit','neon','wing'];
    for(const x of plugins())for(const [k,t] of Object.entries(x.tabs||{})){order.push(k);ICONS[k]=t.icon;}
    const tabNames={...Object.fromEntries(plugins().flatMap(x=>Object.entries(x.tabs||{}).map(([k,t])=>[k,t.name]))),fix:'Ремонт',paint:'Цвет',rim:'Диски',tyre:'Шины',engine:'Мотор',brake:'Тормоза',low:'Подвеска',drive:'Привод',kit:'Обвес',farmkit:'Обвес',neon:'Неон',wing:'Спойлер'};
    // Keep the visual workshop next to paint, even on narrow screens.
    if(order.includes('looks'))order.splice(1,0,...order.splice(order.indexOf('looks'),1));
    function build(){
        if(ui)return;
        ui=document.createElement('section');ui.id='garage-ui';ui.hidden=true;ui.setAttribute('aria-label','Гараж');
        ui.innerHTML=`<div class="gu-top"><div class="gu-tabs">${order.map(k=>`<button type="button" data-tab="${k}" aria-label="${tabNames[k]}">${ICONS[k]}</button>`).join('')}</div>
<span class="gu-coins"></span><button type="button" class="gu-close" aria-label="Закрыть">✕</button></div><div class="gu-body"></div>`;
        document.body.append(ui);
        dash=document.createElement('div');
        dash.innerHTML=`<button type="button" id="garage-key" hidden aria-label="Гараж">${wrench}</button>
<div id="garage-hp" hidden>${wrench.replace('#fff','#f4c45a')}<i><b></b></i></div>`;
        document.body.append(dash);
        dash.querySelector('#garage-key').onclick=()=>show(true);
        ui.querySelector('.gu-close').onclick=()=>show(false);
        ui.addEventListener('click',e=>{
            const b=e.target.closest('button');if(!b)return;
            if(b.dataset.tab){if(b.dataset.tab!==tab)cancelTrial(false);tab=b.dataset.tab;render();return;}
            if(b.dataset.trial){b.dataset.trial==='yes'?buyTrial(b):cancelTrial();return;}
            if(b.dataset.pick!==undefined)pick(b,b.dataset.pick);
        });
    }
    function show(on){
        build();
        if(!on)cancelTrial(false);
        open=!!on&&!!current;ui.hidden=!open;
        document.body.classList.toggle('garage-open',open);
        if(open)render();
    }
    // Уже купленную деталь можно поставить снова бесплатно (наборы в race-garage.js).
    const dot=(color,on,price,val)=>(price=owns(current&&record(current),val)?0:price,0)||`<button type="button" class="gu-dot" style="background:#${color.toString(16).padStart(6,'0')}" data-pick="${val}" aria-pressed="${on}">${price?`<small>₵ ${price}</small>`:''}</button>`;
    const big=(svg,on,price,val,extra='')=>(price=owns(current&&record(current),val)?0:price,0)||`<button type="button" class="gu-big ${extra}${trial?.what===val?' gu-trying':''}" data-pick="${val}" aria-pressed="${on}">${svg}${price?`<small>₵ ${price}</small>`:''}</button>`;
    const flames=n=>`<svg viewBox="0 0 ${Math.max(1,n)*20} 48">${Array.from({length:Math.max(1,n)},(_,i)=>`<g transform="translate(${i*20-14},0) scale(.85)">${n?ICONS.engine.replace(/<\/?svg[^>]*>/g,''):'<circle cx="24" cy="26" r="8" fill="#bbb"/>'}</g>`).join('')}</svg>`;
    // Картинки вариантов — настоящие 3D-снимки машины игрока (garage-thumbs/<модель>/, снято в игре
    // фотостудией tools/garage-thumbs, трактор/JCB/самосвал — farm-<машина>). Какие снимки есть — garage-thumbs/index.json;
    // нет снимка (новая машина ещё не снята) — прежний рисунок.
    let thumbIndex=null;
    const thumbModels=new Set(['hatchback','Hybrid','suv','niva','zhiguli','muscle','coupe','supercar','farm-tractor','farm-jcb','farm-tipper']);
    if(typeof fetch==='function')fetch('garage-thumbs/index.json?v=5').then(r=>r.ok?r.json():null).then(j=>{if(j){thumbIndex=j;tabModel=undefined;if(open)render();}}).catch(()=>{});
    const hasPics=c=>!!c&&(thumbIndex?!!thumbIndex[c.model]:thumbModels.has(c.model));
    const hasPic=(model,id)=>thumbIndex?!!thumbIndex[model]?.includes(id):thumbModels.has(model);
    // G2: снимки колеса (шины, диски, тормоза, гоночная резина) — крупно: на маленькой плитке видно само колесо, а не всю машину.
    const wheelShot=(model,id)=>!model.startsWith('farm-')&&/^(tyre|rim|brake|race)-/.test(id);
    const thumb=(model,id)=>`<img class="gu-pic${wheelShot(model,id)?' gu-zoom':''}" src="garage-thumbs/${model}/${id}.webp?v=1" alt="" draggable="false" decoding="async">`;
    const pic=(id,svg)=>hasPics(current)&&hasPic(current.model,id)?thumb(current.model,id):svg;
    const hex=c=>c.toString(16).padStart(6,'0');
    const swatch=(id,color,on,price,val,off)=>hasPics(current)&&hasPic(current.model,id)?big(thumb(current.model,id),on,price,val,'gu-sm'):
        off?dot(color,on,price,val).replace('class="gu-dot"','class="gu-dot gu-off"'):dot(color,on,price,val);
    const tabPics={farmkit:'kit-beacon',paint:'paint-c0221d',rim:'rim-2',tyre:'tyre-2',engine:'engine-3',brake:'brake-2',low:'lift-1',drive:'drive-2',kit:'kit-bull',neon:'neon-ff3fb4',wing:'wing-1'};
    let tabModel=null;
    function tabIcons(){
        const m=hasPics(current)?current.model:null;
        if(m===tabModel)return;tabModel=m;
        const pics={...tabPics,...Object.fromEntries(plugins().flatMap(x=>Object.entries(x.tabs||{}).filter(([,t])=>t.pic).map(([k,t])=>[k,t.pic])))};
        for(const b of ui.querySelectorAll('[data-tab]')){
            const k=b.dataset.tab;
            const has=!!(m&&pics[k]&&hasPic(m,pics[k]));
            b.innerHTML=has?thumb(m,pics[k]):ICONS[k];b.classList.toggle('gu-photo',has);
        }
    }
    function render(){
        if(!ui||!current)return;
        tabIcons();
        const r=record(current),coins=earth.family.coins;
        ui.querySelector('.gu-coins').innerHTML=coinSvg+' '+coins;
        // Прокатную машину только чинят: купленный для неё тюнинг пропал бы после выхода из игры.
        const tabs=current.rent?['fix']:current.farm?farmTabs:order.filter(k=>k!=='farmkit');
        if(!tabs.includes(tab))tab=tabs[0];
        for(const b of ui.querySelectorAll('[data-tab]')){b.setAttribute('aria-pressed',String(b.dataset.tab===tab));b.hidden=!tabs.includes(b.dataset.tab);}
        const body=ui.querySelector('.gu-body'),hp=r.hp??100;
        if(tab==='fix'){
            const cost=repairCost(r);
            body.innerHTML=`<div class="gu-bar"><b style="width:${hp}%;background:${hpColor(hp)}"></b></div>`+
                (working?big(wrench.replace('#fff','#f4c45a'),false,0,'','gu-spin'):hp<100?big(wrench.replace('#fff','#f4c45a'),false,cost,'fix'):big('<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#3d9a5a"/><path d="m14 24 7 7 13-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',true,0,''));
        }else if(tab==='paint')body.innerHTML=swatch('base',0xcccccc,r.paint===undefined,0,'paint:-',true)+paints.map(c=>swatch('paint-'+hex(c),c,r.paint===c,prices.paint,'paint:'+c)).join('');
        else if(tab==='rim')body.innerHTML=rims.map((c,i)=>swatch('rim-'+i,c,i?r.rim===c:r.rim===undefined,i?prices.rim:0,'rim:'+(i?c:'-'))).join('');
        else if(tab==='engine')body.innerHTML=[0,1,2,3].map(n=>big(pic('engine-'+n,flames(n)),(r.engine||0)===n,n>(r.engine||0)?prices.engine[n]-prices.engine[r.engine||0]:0,'engine:'+n)).join('');
        else if(tab==='low'){
            body.innerHTML=[-1,0,1].map(n=>big(pic('lift-'+n,liftArt(n)),(r.lift||0)===n,prices.lift[n],'lift:'+n)).join('')+
                '<div class="gu-springs" role="group" aria-label="Жорсткість підвіски">'+
                ['М’яка','Стандарт','Спорт'].map((text,i)=>`<button type="button" data-pick="spring:${i-1}" aria-pressed="${(r.spring||0)===i-1}" aria-label="${text}" title="${text}">${springArt(i)}</button>`).join('')+'</div>';
        }
        else if(tab==='tyre'&&current.farm)body.innerHTML=[0,1,2].map(n=>big(pic('tyre-'+n,farmTyreArt(n)),(r.tyre||0)===n,n>(r.tyre||0)?prices.tyre[n]:0,'tyre:'+n)).join('');
        else if(tab==='tyre')body.innerHTML=[0,1,2].map(n=>big(pic('tyre-'+n,tyreArt(n)),!r.race&&(r.tyre||0)===n,n>(r.tyre||0)?prices.tyre[n]:0,'tyre:'+n)).join('');
        else if(tab==='brake')body.innerHTML=[0,1,2].map(n=>big(pic('brake-'+n,brakeArt(n)),(r.brake||0)===n,n>(r.brake||0)?prices.brake[n]-prices.brake[r.brake||0]:0,'brake:'+n)).join('');
        else if(tab==='drive'){const d=r.drive??(carSpec(current).awd?1:0);body.innerHTML=[0,1,2].map(n=>big(pic('drive-'+n,driveArt(n)),d===n,n>d?prices.drive[n]-prices.drive[d]:0,'drive:'+n)).join('');}
        else if(tab==='farmkit')body.innerHTML=farmKits[current.farm].map(k=>big(pic('kit-'+k,farmArt(k)),!!r[k],r[k]?0:prices[k],'kit:'+k)).join('');
        else if(tab==='kit')body.innerHTML=['bull','winch','rack','snork','flares','sliders','rear'].map(k=>big(pic('kit-'+k,kitArt(k)),!!r[k],r[k]?0:prices[k],'kit:'+k)).join('');
        else if(tab==='neon')body.innerHTML=swatch('neon-0',0xcccccc,!r.neon,0,'neon:0',true)+neons.map(c=>swatch('neon-'+hex(c),c,r.neon===c,prices.neon,'neon:'+c)).join('');
        else if(plugin(tab))plugin(tab).render(body,api(r));
        else if(tab==='wing')body.innerHTML=big(pic('wing-0',ICONS.wing.replace(/<path d="M30[^>]*\/><path d="M36[^>]*\/>/,'')),!r.wing&&!r.airfoil,0,'wing:0')+big(pic('wing-1',ICONS.wing),!!r.wing&&!r.airfoil,prices.wing,'wing:1');
        if(!current.farm&&tab!=='looks'&&tab!=='fix'&&tab!=='paint'&&tab!=='rim'&&tab!=='neon')body.insertAdjacentHTML('afterbegin',statsHTML(current));
        body.insertAdjacentHTML('afterbegin',trialHTML());
    }

    // Три полоски-картинки: скорость, проходимость, устойчивость (как деталь меняет машину).
    const STAT_ICONS=[
        '<svg viewBox="0 0 32 32"><path d="M4 22a12 12 0 0 1 24 0" stroke="#3a4a52" stroke-width="3" fill="none"/><path d="M16 22l7-8" stroke="#e2493b" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="22" r="2.5" fill="#3a4a52"/></svg>',
        '<svg viewBox="0 0 32 32"><path d="M2 26l9-14 6 8 4-5 9 11Z" fill="#7a8a5a"/><circle cx="11" cy="24" r="4.5" fill="#222"/><circle cx="22" cy="21" r="4.5" fill="#222"/></svg>',
        '<svg viewBox="0 0 32 32"><path d="M3 27h26" stroke="#3a4a52" stroke-width="2.5"/><g transform="rotate(-12 16 18)"><path d="M6 20c1-4 4-6 8-6h4c4 0 7 2 8 6v3H6Z" fill="#3f86d8"/><circle cx="11" cy="23" r="3" fill="#222"/><circle cx="21" cy="23" r="3" fill="#222"/></g></svg>'];
    function stats(c){
        if(typeof tuneOf!=='function')return null;
        const r=record(c),t=tuneOf(c),spec=carSpec(c),m=(typeof carMass!=='undefined'&&carMass[c.model])||1200;
        const clamp=v=>Math.max(0,Math.min(1,v));
        const speed=clamp(((1+[0,.15,.3,.5][r.engine||0])*t.top*m/(m*(t.mass||1)+t.extra)-.8)/.75+.2+((spec.fast||1.16)-1.16)*.5+(t.race===1?.1:0));   // облегчение и слики — быстрее
        const off=clamp((1-t.soft/.5)*.4+(t.rwd?0:t.drive)*.17+(t.lift>0?.15:t.lift<0?-.12:0)+(r.snork?.08:0)+(r.sliders?.05:0)+(r.flares?.03:0)+(spec.awd?.05:0));
        const steady=clamp(.75-(t.roll-.05)*6+(t.brakes-1)*.35+(r.wing?.08:0)+((t.grip||1)-1)*1.5+((spec.grip||.98)-.98)*1.5-(t.rwd?.35:0));   // слики держат, дрифт-шины скользят
        return [speed,off,steady];
    }
    const ARROW={up:'<svg viewBox="0 0 18 18"><path d="M9 2 16 11H11v5H7v-5H2Z" fill="#3d9a5a"/></svg>',down:'<svg viewBox="0 0 18 18"><path d="M9 16 2 7h5V2h4v5h5Z" fill="#d2473a"/></svg>'};
    function statsHTML(c,before=trial?.before){
        const v=stats(c);if(!v)return '';
        // Примерка: зелёные клетки — прибавилось, красные — убавилось, стрелка вверх/вниз.
        const cell=(x,b,k)=>{const on=x>k/5+.05,was=b==null?on:b>k/5+.05;return on&&!was?'on gain':!on&&was?'lost':on?'on':'';};
        return '<div class="gu-stats">'+v.map((x,i)=>{const b=before?.[i],d=b==null?0:x-b;
            return `<span>${STAT_ICONS[i]}<i>${[0,1,2,3,4].map(k=>`<b class="${cell(x,b,k)}"></b>`).join('')}</i>${Math.abs(d)>.02?`<em>${d>0?ARROW.up:ARROW.down}</em>`:''}</span>`;}).join('')+'</div>';
    }
    function trialHTML(){
        if(!trial)return '';
        const tick='<svg viewBox="0 0 48 48"><path d="m11 25 9 9 17-19" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        const cross='<svg viewBox="0 0 48 48"><path d="M14 14 34 34M34 14 14 34" stroke="#fff" stroke-width="6" stroke-linecap="round"/></svg>';
        const poor=earth.family.coins<trial.price?' gu-poor':'';
        return `<div class="gu-try"><button type="button" data-trial="no" aria-label="Не треба">${cross}</button><button type="button" data-trial="yes" class="${poor.trim()}" aria-label="Купити">${tick}<small>${coinSvg} ${trial.price}</small></button></div>`;
    }
    const hpColor=hp=>hp>66?'#3d9a5a':hp>33?'#e0a12a':'#d2473a';
    const repairCost=r=>Math.max(5,Math.ceil((100-(r.hp??100))*.8));
    const plugin=k=>plugins().find(x=>x.tabs?.[k])?.tabs[k];
    const api=r=>({car:current,r,big,dot,charge,coins:earth.family.coins,prices,earth,T,pic,thumb,hasPic,hasPics:()=>hasPics(current),
        apply(){dress(current);save();render();},render,trying:()=>trial});
    const shake=b=>{globalThis.GameAudio?.cue?.('error');b.classList.remove('gu-short');void b.offsetWidth;b.classList.add('gu-short');};
    function charge(b,price){
        if(picking!=='shuffle'&&(!price||owns(current&&record(current),picking)))return true;
        if(picking!=='fix'&&!current.netTune){
            // Примерка: деньги спишет галочка. Запоминаем машину до детали, чтобы крестик вернул её.
            trial={what:picking,price,r0:snapshotRecord(record(current)),before:stats(current)};
            return true;
        }
        if(earth.family.coins<price||!earth.pay(price)){shake(b);return false;}
        return true;
    }
    const save=()=>{if(!trial)earth.save();};   // примерку не сохраняем: закрыл игру — детали нет
    function cancelTrial(redraw=true){
        if(!trial)return;
        const t=trial,r=current&&record(current);trial=null;
        if(r){restoreRecord(r,t.r0);dress(current);}
        if(redraw)render();
    }
    function buyTrial(b){
        const t=trial;if(!t)return;
        // earth.pay saves synchronously. Commit the look and the debit in
        // that same write, restoring the preview on failure.
        trial=null;
        if(t.price?(earth.family.coins<t.price||!earth.pay(t.price)):earth.save()===false){
            trial=t;shake(b);return;
        }
        render();
    }
    if(typeof addEventListener==='function')addEventListener('pagehide',()=>cancelTrial(false));
    // Для earth.save(): на время записи — машина без примеряемой детали, потом примерка обратно.
    function hideTrial(){
        const t=trial,r=t&&current&&record(current);if(!r)return null;
        const keep=snapshotRecord(r);restoreRecord(r,t.r0);
        return ()=>restoreRecord(r,keep);
    }
    function pick(b,what){
        const c=current,r=record(c);if(!c||!r||working)return;
        if(trial){
            if(trial.what===what&&what!=='shuffle'){
                if(plugin(tab)?.explicit)return;
                return buyTrial(b);
            }
            cancelTrial();
        }
        const [k,v]=what.split(':');
        picking=what;
        const own=plugins().find(x=>x.pick&&x.handles?.(k));
        if(own)return own.pick(b,k,v,api(r));
        if(k==='spring'){
            if(c.farm||!['-1','0','1'].includes(v)||+v===(r.spring||0))return;
            if(+v)r.spring=+v;else delete r.spring;
            dress(c);save();render();return;
        }
        const raced=k==='tyre'&&!!r.race;
        if(k==='fix'){
            if(!charge(b,repairCost(r)))return;
            working=2.6;render();return;
        }
        if(k==='kit'){
            // Деталь ставится за монеты, снимается бесплатно.
            if(!r[v]&&!charge(b,prices[v]))return;
            if(r[v])delete r[v];else{r[v]=true;globalThis.CarStyle?.yield(r,v,c.model);}
            dress(c);save();render();return;
        }
        if(['tyre','brake','lift','drive'].includes(k)){
            const n=+v,def=k==='drive'&&carSpec(c).awd?1:0,now=r[k]??def;
            if(n===now&&!raced)return;
            // Шины меняются целиком (платим за новые), тормоза и привод — доплата до уровня выше.
            const price=k==='lift'?prices.lift[n]:k==='tyre'?prices.tyre[n]:Math.max(0,prices[k][n]-prices[k][now]);
            if(!charge(b,price))return;
            if(raced)delete r.race;
            if(n===def)delete r[k];else r[k]=n;
            dress(c);save();render();return;
        }
        const val=v==='-'||v==='0'?undefined:k==='engine'?+v:k==='wing'?true:+v;
        const same=r[k]===val||(!r[k]&&!val);
        if(same&&!(k==='wing'&&r.airfoil))return;
        const price=same?0:val===undefined?0:k==='engine'?Math.max(0,prices.engine[val]-prices.engine[r.engine||0]):prices[k];
        if(!charge(b,price))return;
        if(k==='wing'){delete r.airfoil;if(val)globalThis.CarStyle?.yield(r,'wing',c.model);}
        if(val===undefined)delete r[k];else r[k]=val;
        dress(c);save();render();
    }

    // ---------- каждый кадр, пока игрок за рулём ----------
    let raise=0;
    function drive(c,dt,seated){
        if(trial&&current!==c)cancelTrial(false);
        current=c;build();
        const r=record(c);if(!r)return;
        if(!c.look)dress(c);
        r.hp??=100;
        // Удар: чем быстрее, тем сильнее поломка (лёгкий толчок не считается).
        if(c.impact){
            // T5 (21.12): один удар о дерево снимал половину полоски — для ребёнка слишком строго.
            // Теперь толчок до ~11 км/ч не ломает совсем, а самый сильный удар снимает не больше пятой части.
            let dmg=Math.min(20,Math.max(0,(c.impact-(c.farm?2:3))*(c.farm?4.5:3.5)));c.impact=0;
            // Защита: кенгурятник/лебёдка берут удар спереди, силовой бампер — сзади, пороги — сбоку и снизу.
            if(!c.farm){const front=(c.v||0)>=0;dmg*=front&&(r.bull||r.winch)?.45:!front&&r.rear?.45:r.sliders?.8:1;}
            // В гонке машина мнётся, но мотор не слабеет (ниже 35 тяга падает): иначе после трёх ударов об отбойник не догнать никого.
            if(globalThis.RaceTrack?.active)dmg=Math.min(dmg,Math.max(0,r.hp-40));
            if(dmg>0){r.hp=Math.max(0,r.hp-dmg);dress(c);earth.save();}
        }
        if(working>0){
            working-=dt;
            if(working<=0){working=0;r.hp=100;dress(c);earth.save();render();}
        }
        // Машина на подъёмнике едет вверх, пока её чинят.
        const lift=liftUnder(c),want=working>0&&lift?1.15:0;
        raise+=(want-raise)*(1-Math.exp(-2.2*dt));
        if(lift){const arms=lift.obj.getObjectByName('lift-arms');if(arms)arms.position.y=raise;}
        if(raise>.002)c.mesh.position.y+=raise;
        syncBrakes(c);
        c.raised=raise;   // для проверки
        smoke(c,dt);
        const here=seated&&Math.abs(c.v)<.4&&inGarage(c);
        dash.querySelector('#garage-key').hidden=open||!here;
        const bar=dash.querySelector('#garage-hp');
        bar.hidden=!seated||open||!!c.farm||r.hp>=60;   // машина цела — полоска не занимает экран
        const fill=bar.querySelector('b');fill.style.width=r.hp+'%';fill.style.background=hpColor(r.hp);
        if(open&&(!here&&!working))show(false);
        if(!seated){current=null;dash.querySelector('#garage-key').hidden=true;bar.hidden=true;if(open)show(false);}
    }
    // Камера, пока открыто окно: сбоку спереди, чтобы видеть цвет и колёса.
    let camNow=null;
    const focusOf=what=>{const [k,v]=what.split(':');
        if(k==='look')return {spoke:'wheel',airfoil:'rear',valance:'rear',pipes:'rear',nose:'front',hood:'front',lens:'front'}[v]||null;
        if(['tyre','rim','brake','race'].includes(k))return 'wheel';
        if(k==='engine'||k==='wing'||k==='kit'&&v==='rear')return 'rear';
        if(k==='kit'&&v!=='sliders'&&v!=='rack')return 'front';
        return null;};
    // Окно закрывает низ экрана (на телефоне стоя — больше половины), поэтому смотрим ниже машины:
    // она поднимается в середину свободной части. top — где начинается окно (доля экрана), fov — угол камеры.
    function underWindow(v,top,fov){
        const d=Math.hypot(v.eye.x-v.aim.x,v.eye.y-v.aim.y,v.eye.z-v.aim.z);
        v.aim.y-=d*(1-Math.max(.35,Math.min(1,top)))*Math.tan(fov*Math.PI/360);
        return v;
    }
    function view(c,fov=50){
        if(!open){camNow=null;return null;}
        // На узком экране (телефон стоя) камера дальше, чтобы машина влезла целиком.
        const far=(innerWidth<innerHeight?1.75:1)*(c.farm?1.45:1),sign=carSpec(c).flip?-1:1,eye=carPoint(c,3.6*far,sign*3.6*far),y=c.mesh.position.y-(c.raised||0);
        let want={eye:{x:eye.x,y:y+1.9*far,z:eye.z},aim:{x:c.x,y:y+.7,z:c.z}};
        // Бокс автодрома: смотрим с открытой стороны навеса, под балкой, вдоль машины между стойками подъёмника.
        const shed=typeof raceLifeEye==='function'&&raceLifeEye(c,{...want.eye},y),out=shed?raceLifePitPoint(raceLifeBays[1].u,-2):null;
        if(shed){
            const back=[1,-1].map(k=>carPoint(c,0,k*3)).sort((a,b)=>Math.hypot(a.x-out.x,a.z-out.z)-Math.hypot(b.x-out.x,b.z-out.z))[0];
            const fx=(back.x-c.x)/3,fz=(back.z-c.z)/3,mid=raceLifePitPoint(0,4),k=Math.sign((mid.x-c.x)*fz-(mid.z-c.z)*fx)||1;
            want.eye={x:c.x+fx*4.7*far+fz*k*1.9*far,y:y+1.9*far,z:c.z+fz*4.7*far-fx*k*1.9*far};
        }
        // Примерка: камера подъезжает к детали — к колесу, к мотору сзади, к обвесу спереди.
        const spot=trial&&focusOf(trial.what);
        if(spot){
            const hd=c.hd||2,hw=c.hw||.9,f=innerWidth<innerHeight?1.45:1,z=spot==='rear'?-sign:sign;
            const at=spot==='wheel'?carPoint(c,hw,z*hd*.62):carPoint(c,0,z*hd*.9);
            const from=spot==='wheel'?carPoint(c,hw+2.3*f,z*(hd*.62+1.5*f)):carPoint(c,2.2*f,z*(hd+2.8*f));
            want={eye:{x:from.x,y:y+(spot==='wheel'?.95:1.55)*f,z:from.z},aim:{x:at.x,y:y+(spot==='wheel'?.35:.75),z:at.z}};
        }
        if(shed)raceLifeEye(c,want.eye,y);
        underWindow(want,ui.getBoundingClientRect().top/innerHeight,fov);
        // Плавный полёт камеры между видами.
        const k=camNow&&camNow.c===c?.14:1;camNow??={c,eye:{...want.eye},aim:{...want.aim}};camNow.c=c;
        for(const p of ['eye','aim'])for(const a of ['x','y','z'])camNow[p][a]+=(want[p][a]-camNow[p][a])*k;
        return {eye:{...camNow.eye},aim:{...camNow.aim}};
    }
    // Ворота гаража: карточки для меню стройки (build-menu.js, раздел «Гараж»).
    const gateNames={steel:'Серые',white:'Белые',graphite:'Графит',red:'Красные',green:'Зелёные',blue:'Синие',wood:'Дуб'};
    function gateArt(id){
        const look=globalThis.garageGateStyles?.[id],fill=look==='oak'?'#b78a55':'#'+look[0].toString(16).padStart(6,'0');
        const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 86 68"><rect width="86" height="68" fill="#d9d2c5"/><rect x="10" y="8" width="66" height="60" fill="#5b5148"/><rect x="14" y="12" width="58" height="56" fill="${fill}"/>${[22,32,42,52,62].map(y=>`<path d="M14 ${y}h58" stroke="#0004" stroke-width="1.4"/>`).join('')}<rect x="38" y="56" width="10" height="2.4" rx="1" fill="#283840"/></svg>`;
        return 'data:image/svg+xml,'+encodeURIComponent(svg);
    }
    function gateItems(){
        const now=earth.family.gateStyle||'steel';
        return Object.keys(gateNames).map(id=>({id:'gate:'+id,label:gateNames[id],img:gateArt(id),price:id==='steel'||id===now?'':'₵ 20',on:id===now,
            run(){
                if(id===now)return;
                if(id!=='steel'&&(earth.family.coins<20||!earth.pay(20)))return;
                if(id==='steel')delete earth.family.gateStyle;else earth.family.gateStyle=id;
                earth.save();
            }}));
    }
    return {dress,drive,view,farm,farmView,gateItems,close:()=>show(false),get open(){return open;},inGarage,prices,
        savedLook:c=>trial&&current===c?trial.r0:record(c),get current(){return current;},get trial(){return trial;},buyTrial,cancelTrial,hideTrial,record,shape,bodyNames,underWindow,focusOf};
}
