'use strict';

// День, ночь и погода (19.12.2026).
//
// Время — городские часы TownLife (одна игровая минута = 1,5 с, сутки ≈ 36 минут).
// Они идут и когда игра закрыта, поэтому утро, вечер и погода — одни и те же
// при каждом входе. Погода на каждые игровые сутки выбирается «случайно», но
// по номеру дня, а сезон — по настоящему календарю: зимой чаще снег, летом дождь.
//
// Что меняется:
//  - свет: солнце, небо, дымка; ночью «солнце» становится луной (голубой свет),
//    на небе звёзды и луна; на рассвете и закате свет тёплый;
//  - пасмурно: солнце слабее, на небе настоящие тучи, они медленно плывут;
//  - утренний туман, дымка в дождь и снегопад: даль видно хуже;
//  - небо — фото Poly Haven (walk/sky/): день, закат, ночь, тучи; лишние не загружаются;
//  - дождь и снег: частицы двигает видеокарта (в коде нет цикла по каплям),
//    на телефоне и планшете частиц меньше;
//  - земля темнеет от дождя и белеет от снега (снег копится и тает);
//  - фонари в городе светятся в темноте.
//
// Направление солнца не меняется: тени деревьев посчитаны заранее (garden-light.js),
// и пересчитывать их каждые несколько минут слишком тяжело для телефона.
// Приём «бесконечного» дождя (капли в коробке вокруг камеры, движение в шейдере) —
// известная техника из статьи Soledad Penades «Rendering snow with shaders»
// (soledadpenades.com/articles/three-js-tutorials/rendering-snow-with-shaders/), код свой.
//
// Проверка: адрес с ?hour=22 (час игры) и ?weather=rain|snow|clear|cloudy|fog.
const WorldWeather=(()=>{
    const day=1440;
    const query=(()=>{try{return new URLSearchParams(globalThis.location?.search||'');}catch{return new URLSearchParams('');}})();
    // One calendar per play session. A thaw must never drop the player through the ice mid-step.
    // Свой игровой год (20.12, по просьбе «зима слишком долгая»): за одну настоящую неделю
    // проходят все времена года. Год начинается в понедельник 00:00 по Киеву (UTC+2):
    // пн–вт весна, ср–чт лето, пт–сб осень, воскресенье зима. Чтобы сделать год длиннее,
    // поменяй число дней в gameYear (например 8,8,8,6 — год за месяц).
    const gameYear=[['spring',2],['summer',2],['autumn',2],['winter',1]];
    const seasonMonths={spring:[2,3,4],summer:[5,6,7],autumn:[8,9,10],winter:[11,0,1]};
    const DAY_MS=864e5,yearEpoch=Date.UTC(2026,0,5)-7200000;   // понедельник 5 января 2026
    const yearMs=gameYear.reduce((a,[,d])=>a+d*DAY_MS,0);
    const winterFrom=gameYear.slice(0,gameYear.findIndex(([n])=>n==='winter')).reduce((a,[,d])=>a+d*DAY_MS,0);
    const winterMs=gameYear.find(([n])=>n==='winter')[1]*DAY_MS;
    function gameMonth(ms){
        let t=((ms-yearEpoch)%yearMs+yearMs)%yearMs;
        for(const [name,days] of gameYear){
            const len=days*DAY_MS;
            if(t<len)return seasonMonths[name][Math.min(2,Math.floor(3*t/len))];
            t-=len;
        }
        return 0;
    }
    const seasons=['winter','spring','summer','autumn'];
    const preview=seasons.indexOf(query.get('season'));
    const calendarMonth=preview<0?gameMonth(Date.now()):preview*3;
    const season=seasons[Math.floor(((calendarMonth+1)%12)/3)];
    const winter=season==='winter',autumn=season==='autumn';

    // Зимой огород не растёт: из срока роста вычитается всё зимнее время между start и end.
    function winterBefore(ms){
        const n=Math.floor((ms-yearEpoch)/yearMs),r=ms-yearEpoch-n*yearMs;
        return n*winterMs+Math.max(0,Math.min(winterMs,r-winterFrom));
    }
    function growingTime(start,end){
        if(preview>=0)return end-start;
        return end-start-Math.max(0,winterBefore(end)-winterBefore(start));
    }

    // Same bark tile as tools/forest-normals.js. Filter the shared index once,
    // including shadow passes and distant copies, without touching the file.
    function winterTree(model){
        const uv=model.attributes.uv,indices=model.index.array,wood=[];
        const bark=i=>uv.getX(i)<1/7&&uv.getY(i)>6/7;
        for(let k=0;k<indices.length;k+=3){
            const a=indices[k],b=indices[k+1],c=indices[k+2];
            if(bark(a)&&bark(b)&&bark(c))wood.push(a,b,c);
        }
        if(wood.length)model.setIndex(wood);
    }

    // The valley and all streamed tiles use the same shoreline attribute.
    // Work in world coordinates so the frost never slides with the camera.
    function patchIce(shader){
        shader.uniforms.wxSnow=uniforms.wxSnow;
        const vary='varying vec2 iceXZ; varying float iceDepth;\n';
        shader.vertexShader=vary+'attribute float riverBed;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
            #include <begin_vertex>
            iceXZ=(modelMatrix*vec4(position,1.)).xz;
            iceDepth=riverBed;`);
        // Лёд разный, как на настоящей реке: тёмный прозрачный и белый мутный участки,
        // сеть трещин (ячейки Вороного), пузырьки воздуха, полосы снега, которые намело ветром,
        // и белая кромка у берега. Всё считается в шейдере, без новых картинок.
        shader.fragmentShader=vary+`uniform float wxSnow;
            float iceH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
            vec2 iceH2(vec2 p){return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453);}
            float iceN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
                return mix(mix(iceH(i),iceH(i+vec2(1,0)),f.x),mix(iceH(i+vec2(0,1)),iceH(i+vec2(1,1)),f.x),f.y);}
            float iceF(vec2 p){return .55*iceN(p)+.3*iceN(p*2.03+7.1)+.15*iceN(p*4.1+3.7);}
            // расстояние до ближайшей трещины между ячейками
            vec2 iceCell(vec2 p){vec2 i=floor(p),f=fract(p);float d1=8.,d2=8.;
                for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);vec2 r=o+iceH2(i+o)-f;float d=dot(r,r);
                    if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d;}
                return vec2(sqrt(d2)-sqrt(d1),iceH(i+floor(f+.5)));}
            float iceSnow=0.;
            `+shader.fragmentShader.replace('#include <color_fragment>',`
            #include <color_fragment>
            if(iceDepth<=0.)discard;
            vec2 p=iceXZ;
            float iceNear=1.-smoothstep(6.,26.,length(vViewPosition));
            float iceBig=iceF(p*.09);
            float iceCloud=iceF(p*.45+iceBig*1.7);
            // тёмный чистый лёд (видно глубину) или белый мутный
            float iceClear=smoothstep(.4,.6,iceBig)*smoothstep(.02,.25,iceDepth);
            vec3 iceCol=mix(vec3(.42,.58,.67),vec3(.68,.8,.87),iceCloud);
            iceCol=mix(iceCol,mix(vec3(.08,.2,.27),vec3(.16,.32,.4),iceCloud),iceClear);
            // крупные и мелкие трещины, внутри льда светлые, тонкие
            vec2 iceC1=iceCell(p*.35+vec2(iceBig*.6,0.)),iceC2=iceCell(p*1.3+11.);
            float iceCrack=(1.-smoothstep(0.,.035,iceC1.x))*.85+(1.-smoothstep(0.,.05,iceC2.x))*.45*iceNear;
            iceCol=mix(iceCol,mix(vec3(.9,.95,1.),vec3(.55,.7,.78),iceClear*.5),clamp(iceCrack,0.,1.)*(.55+.45*iceClear));
            // пузырьки: белые точки в тёмном льду
            vec2 iceBp=p*7.,iceBi=floor(iceBp);vec2 iceBo=iceH2(iceBi);float iceBub=step(.86,iceH(iceBi+3.1))*(1.-smoothstep(.04,.11,length(fract(iceBp)-iceBo*.6-.2)));
            iceCol=mix(iceCol,vec3(.93,.97,1.),iceBub*iceClear*iceNear*.8);
            // снег: полосы, которые намело ветром, и белая кромка у берега
            float iceDrift=iceF(vec2(p.x*.32+p.y*.12,p.y*.6-p.x*.2));
            iceSnow=smoothstep(.6-.1*wxSnow,.7-.1*wxSnow,iceDrift+.08*iceCloud);
            float iceRim=1.-smoothstep(.02,.28,iceDepth+.14*(iceCloud-.5));
            iceSnow=clamp(max(iceSnow,iceRim),0.,1.);
            vec3 iceSnowCol=mix(vec3(.8,.86,.95),vec3(.96,.97,1.),iceF(p*1.7));
            diffuseColor.rgb=mix(iceCol,iceSnowCol,iceSnow);`).replace('#include <specularmap_fragment>',`
            #include <specularmap_fragment>
            specularStrength*=(1.-.9*iceSnow)*(.6+.6*iceClear);`);
    }

    const forced=query.get('weather');
    const forcedHour=Number.parseFloat(query.get('hour'));
    const hash=n=>{const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);};
    const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
    // Доля снега среди осадков по настоящему месяцу (северное полушарие, как в Украине).
    function snowShare(month){
        return [1,1,.35,.05,0,0,0,0,0,.05,.3,1][month]??0;
    }
    // Осадки одного игрового дня: 0–2 «эпизода» с началом, длиной, силой и видом.
    const days=new Map();
    function plan(d,month){
        const key=d+':'+month;
        if(days.has(key))return days.get(key);
        const r=hash(d*1.31+.17),episodes=[];
        const count=r<.38?0:r<.8?1:2;
        for(let i=0;i<count;i++){
            const s=hash(d*7.7+i*3.1+.5);
            episodes.push({start:120+s*1140,length:50+hash(d*2.3+i*9.1)*170,
                power:.45+.55*hash(d*5.9+i*1.7),snow:hash(d*4.4+i*6.3+month)<snowShare(month)});
        }
        // Туманное утро: чаще осенью, реже летом.
        const foggy=[.2,.2,.22,.18,.12,.08,.06,.1,.22,.34,.36,.28][month]??.15;
        const plan={episodes,cloud:count?.35+.4*hash(d*3.7):.15*hash(d*8.3),
            fog:hash(d*6.1+.9)<foggy?.55+.45*hash(d*2.9+.2):0};
        if(days.size>8)days.clear();
        days.set(key,plan);return plan;
    }
    // Погода в момент total (игровые минуты от начала часов).
    function at(total,month=calendarMonth){
        if(forced==='clear')return {rain:0,snow:0,cloud:0,fog:0};
        if(forced==='cloudy')return {rain:0,snow:0,cloud:.8,fog:0};
        if(forced==='rain')return {rain:.9,snow:0,cloud:.9,fog:0};
        if(forced==='snow')return {rain:0,snow:.9,cloud:.85,fog:0};
        if(forced==='fog')return {rain:0,snow:0,cloud:.35,fog:1};
        const d=Math.floor(total/day);
        let rain=0,snow=0;
        // Облачность дня плавно перетекает в следующий день за первые три часа.
        let cloud=plan(d-1,month).cloud+(plan(d,month).cloud-plan(d-1,month).cloud)*smooth(0,180,total-d*day);
        for(const dd of [d-1,d]){
            const p=plan(dd,month),t=total-dd*day;
            for(const e of p.episodes){
                const a=smooth(e.start-25,e.start+15,t)*(1-smooth(e.start+e.length-15,e.start+e.length+25,t));
                const sky=smooth(e.start-90,e.start,t)*(1-smooth(e.start+e.length,e.start+e.length+80,t));
                cloud=Math.max(cloud,.9*sky);
                if(e.snow)snow=Math.max(snow,a*e.power);else rain=Math.max(rain,a*e.power);
            }
        }
        const m=total-d*day;
        const fog=plan(d,month).fog*smooth(230,330,m)*(1-smooth(470,630,m))*(1-Math.max(rain,snow));
        return {rain,snow,cloud,fog};
    }
    // Снег на земле и мокрая земля: копятся во время осадков и сходят после.
    function ground(state,w,minutes,month,light){
        const cold=snowShare(month);
        state.snow+=w.snow*minutes/50;
        // Тает быстрее днём, под дождём и не зимой. Зимой сохраняется плотный покров.
        const melt=(cold>.5?1/1300:cold>.2?1/500:1/90)*(.4+1.2*light)+w.rain/40;
        if(w.snow<.05)state.snow-=melt*minutes;
        state.snow=Math.max(cold===1?.9:0,Math.min(1,state.snow));
        state.wet+=w.rain*minutes/18;
        if(w.rain<.05)state.wet-=minutes/(state.snow>.1?400:150)*(.5+light);
        state.wet=Math.max(0,Math.min(1,state.wet));
    }
    // Сколько светит солнце: 0 ночью, 1 днём. Восход ~6:00, закат ~20:00.
    function daylight(minute){
        const e=Math.sin(Math.PI*(minute-360)/840);
        return {e,light:smooth(-.1,.28,e)};
    }

    // Шейдерные вставки: земля и трава белеют от снега, темнеют от дождя.
    const uniforms={wxSnow:{value:winter?.9:0},wxWet:{value:0},wxDay:{value:1}};
    // Объёмный снег (20.12): рельеф и узор из фото-текстуры снега Poly Haven «Snow 02»
    // (Rob Tuytel, CC0, плитка 2×2 м). Она лежит в зелёном и синем каналах той же
    // картинки soil-detail-snow.webp, что и зерно земли (красный канал), — у земли
    // на ПК заняты все 16 слотов текстур, нового слота нет. Снег приподнимает землю
    // на несколько сантиметров, во впадинах голубоватый, крупные намёты ловят свет
    // луны и солнца, в свете вспыхивают искры. Рельеф — только в WebGL 2 (dFdx).
    // Дороги, плитка и колея лежат на 3–5 см над землёй. В снег земля поднимается на 7 см
    // (patchGround ниже) и проступала сквозь асфальт рваными белыми пятнами, которые
    // мигали при движении камеры. liftOverSnow поднимает такую ленту вместе со снегом.
    function liftOverSnow(m){
        const own=m.onBeforeCompile,key=m.customProgramCacheKey;
        const plain=!Object.prototype.hasOwnProperty.call(m,'onBeforeCompile'),merge=globalThis.StaticMerge;
        const mergeable=plain||!!merge?.shaderKind?.(m);
        m.onBeforeCompile=function(shader,...args){
            own?.call(this,shader,...args);
            shader.uniforms.wxSnow=uniforms.wxSnow;
            shader.vertexShader='uniform float wxSnow;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\ntransformed.y+=wxSnow*.085;');
        };
        // Подъём в координатах куска: склейке (static-merge.js) можно при сдвиге и повороте вокруг вертикали.
        if(mergeable)merge?.shader?.(m,'yaw');
        m.customProgramCacheKey=function(){return (key?key.call(this):'')+'-over-snow';};
        return m;
    }
    function patchGround(shader){
        Object.assign(shader.uniforms,uniforms);
        const tex=!!shader.uniforms.soilDetail;
        // Сугробы — бугры: вершины земли поднимаются на 3–8 см по крупному узору
        // снега (тот же, что даёт рельеф в пикселях), поэтому снег не похож на краску.
        const lift=tex?`
            #if __VERSION__ >= 300
            float wxDriftV=texture2D(soilDetail,wxXZ*.043+.31).g;
            #else
            float wxDriftV=.5;
            #endif
            transformed.y+=wxSnow*(.035+.048*wxDriftV)*smoothstep(.35,.8,objectNormal.y);   // не выше ~8 см: ленты дорог подняты на wxSnow*.085 (liftOverSnow)`:
            'transformed.y+=wxSnow*.07*smoothstep(.35,.8,objectNormal.y);';
        const vDecl=tex&&!/uniform sampler2D soilDetail/.test(shader.vertexShader)?'uniform sampler2D soilDetail;\n':'';
        shader.vertexShader='uniform float wxSnow;varying vec2 wxXZ;\n'+vDecl+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            wxXZ=(modelMatrix*vec4(transformed,1.)).xz;
            ${lift}`);
        shader.fragmentShader='uniform float wxSnow,wxWet,wxDay;varying vec2 wxXZ;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        float wxSpark=0.;
        {
            float wxUp=clamp(dot(normal,viewMatrix[1].xyz),0.,1.);
            diffuseColor.rgb*=1.-.34*wxWet*wxUp;
            float wxFlat=${winter?'smoothstep(.04,.52,wxUp)':'smoothstep(.3,.75,wxUp)'};
            ${autumn?`
            float grassTint=smoothstep(.0,.055,diffuseColor.g-diffuseColor.r*.78);
            diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.58,.88,.63),grassTint*wxFlat);`:''}
            // No snow (wxSnow is one value for the whole frame): wxCover is 0 below, so
            // skip the 4 snow texture reads the ground used to do in every pixel.
            if(wxSnow>=.01){
            ${tex?`
            vec3 wxFine=texture2D(soilDetail,wxXZ*.5).rgb;
            float wxDrift=texture2D(soilDetail,wxXZ*.043+.31).g;
            // Разный снег, чтобы узор не повторялся: крупные пятна (~90 м) решают, где пушистый
            // свежий снег, где наст с волнами от ветра, где снег плотный и сероватый.
            vec2 wxMacro=texture2D(soilDetail,wxXZ*.0113+.71).rg;
            vec3 wxCrust=texture2D(soilDetail,mat2(.8,-.6,.6,.8)*wxXZ*.23+.17).rgb;
            float wxWind=smoothstep(.35,.75,wxMacro.y);
            wxFine=mix(wxFine,wxCrust,.45+.4*wxWind);`:`
            vec3 wxFine=vec3(.5);float wxDrift=.5;vec2 wxMacro=vec2(.5);float wxWind=.5;`}
            // Тонкий снег сначала ложится во впадины, на буграх видна земля.
            float wxCover=clamp((wxSnow*1.35*wxFlat+(wxDrift-.5)*.5*(1.-wxSnow)-.05)*3.,0.,1.)*step(.01,wxSnow);
            if(wxCover>0.){
                vec3 snowCol=vec3(.86,.89,.94)*mix(.88,1.05,wxFine.b);
                snowCol*=mix(.9,1.03,wxMacro.x);                                     // плотный сероватый и свежий белый
                snowCol*=mix(vec3(.74,.83,1.),vec3(1.),smoothstep(.12,.72,wxFine.g)); // голубые тени во впадинах
                snowCol*=mix(vec3(.86,.9,1.),vec3(1.),smoothstep(.15,.8,wxDrift));    // и в низинах между намётами
                diffuseColor.rgb=mix(diffuseColor.rgb,snowCol,wxCover);
                #if __VERSION__ >= 300
                // Рельеф снега: высота в метрах, нормаль по экранным производным.
                float wxH=(wxFine.g*(.03+.05*wxWind)+wxDrift*.3)*wxCover;
                vec3 wxSx=dFdx(-vViewPosition),wxSy=dFdy(-vViewPosition);
                vec3 wxR1=cross(wxSy,normal),wxR2=cross(normal,wxSx);
                float wxDet=dot(wxSx,wxR1);
                vec3 wxGrad=sign(wxDet)*(dFdx(wxH)*wxR1+dFdy(wxH)*wxR2);
                normal=normalize(abs(wxDet)*normal-wxGrad);
                #endif
                // Искры: редкие крупинки, которые вспыхивают при повороте камеры.
                vec3 wxEye=normalize(vViewPosition);
                vec2 wxCell=floor(wxXZ*55.);
                float wxSeed=fract(sin(dot(wxCell+floor(wxEye.xz*9.),vec2(12.9898,78.233)))*43758.5453);
                wxSpark=step(.996,wxSeed)*wxCover*(1.-smoothstep(6.,22.,length(vViewPosition)))*(.15+.85*wxDay);
            }
            }
        }
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(.85,.9,1.)*wxSpark*.9;`);
    }

    // Отдельно от карты грунта. Тонкая плёнка высыхает быстрее луж.
    const surface={wxFilm:{value:0},wxCap:{value:winter?.9:0},wxRain:{value:0},wxPhase:{value:0}};
    // Те же Snow 02 (Poly Haven, CC0) и панорама, что уже загружены миром.
    const capDetail={value:null},wetSky={value:null};
    const coated=new WeakSet();
    function patchSurface(m,roof=true){
        if(!m||coated.has(m))return m;
        coated.add(m);
        const base=m.onBeforeCompile,key=m.customProgramCacheKey();
        m.customProgramCacheKey=()=>key+(roof?'-wx-roof':'-wx-paint');
        m.onBeforeCompile=function(sh,...args){
            base.call(this,sh,...args);
            sh.uniforms.wxFilm=surface.wxFilm;
            sh.uniforms.wxCap=surface.wxCap;
            sh.uniforms.wxSun=uniforms.wxDay;
            if(roof){
                sh.uniforms.wxDetail=capDetail;
                sh.uniforms.wxSkyMap=wetSky;
                sh.fragmentShader='uniform sampler2D wxDetail;uniform samplerCube wxSkyMap;\n'+sh.fragmentShader;
            }
            sh.fragmentShader='uniform float wxFilm,wxCap,wxSun;\n'+sh.fragmentShader
                .replace('#include <emissivemap_fragment>',`
                    float wxSlope=dot(normal,viewMatrix[1].xyz);
                    float wxCoat=0.;
                    ${roof?`if(wxCap>.001){
                        vec2 xz=(cameraPosition-vViewPosition*mat3(viewMatrix)).xz;
                        vec2 crust=texture2D(wxDetail,xz*.5).gb;
                        float grain=dot(diffuseColor.rgb,vec3(.21,.72,.07))+.8*(crust.x-.5);
                        wxCoat=smoothstep(.22,.76,wxSlope+.19*(grain-.26)+.4*(wxCap-.6))*min(1.,wxCap*1.24);
                        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.81,.86,.94)*(.65+.46*crust.y+.22*grain),wxCoat);
                    }`:''}
                    float wxShine=wxFilm*(1.-wxCoat)*smoothstep(-.2,.66,wxSlope);
                    #include <emissivemap_fragment>`)
                .replace('#include <opaque_fragment>',`
                    if(wxShine>.001){
                        float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
                        vec3 sheen=vec3(.5,.64,.78);
                        ${roof?`vec3 dir=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
                        sheen=textureCube(wxSkyMap,vec3(-dir.x,abs(dir.y),dir.z)).rgb;
                        // Rain falls from a grey sky: a blue reflection turned red roofs purple.
                        sheen=mix(vec3(dot(sheen,vec3(.21,.72,.07))),sheen,.2);`:''}
                        outgoingLight=mix(outgoingLight*(1.-.12*wxShine),sheen*wxSun,(.065+.42*rim*rim)*wxShine);
                    }
                    #include <opaque_fragment>`);
            if(m.isMeshStandardMaterial)sh.fragmentShader=sh.fragmentShader.replace('#include <lights_physical_fragment>',`
                roughnessFactor=mix(roughnessFactor,.16,wxShine*.86);
                roughnessFactor=mix(roughnessFactor,.92,wxCoat);
                #include <lights_physical_fragment>`);
        };
        return m;
    }

    // Круги остаются на поверхности при движении камеры. Фаза повторяется
    // через целое число волн, центры и время удара разные в каждой ячейке.
    function patchPuddle(sh,asphalt){
        sh.uniforms.wxRain=surface.wxRain;sh.uniforms.wxPhase=surface.wxPhase;
        const insert=asphalt?'// wx-puddle':'#include <opaque_fragment>';
        const mask=asphalt?'puddle*wet':'1.';
        const xy=asphalt?'vMapUv*4.':'vPuddle*1.8';
        sh.fragmentShader='uniform float wxRain,wxPhase;\n'+sh.fragmentShader.replace(insert,`
            if(wxRain>.005 && vViewPosition.z<14. && ${mask}>.03){
                vec2 tile=${xy};
                float seed=fract(sin(dot(floor(tile),vec2(127.1,311.7)))*43758.5453);
                vec3 h=fract(seed*vec3(29.,73.,1.));
                float age=fract(wxPhase+h.z);
                float r=length(fract(tile)-.5+(h.xy-.5)*.36);
                float edge=1.-smoothstep(.008,.044,abs(r-.29*age));
                float ring=edge*(1.-age)*smoothstep(0.,.11,age)*(1.-smoothstep(6.,14.,vViewPosition.z));
                outgoingLight+=vec3(.52,.63,.75)*ring*wxRain*${mask};
            }
            ${insert}`);
    }

    // Снег на камнях и пнях под открытым небом.
    // amount — сколько снега держится: на листьях овощей меньше, чтобы урожай было видно.
    function patchSnow(m,amount=1){
        if(!m||m.userData.snowCap)return m;
        m.userData.snowCap=true;
        const own=m.onBeforeCompile,key=m.customProgramCacheKey;
        m.onBeforeCompile=function(shader,...args){
            own?.call(this,shader,...args);
            shader.uniforms.wxSnow=uniforms.wxSnow;
            shader.vertexShader='varying vec3 wxAt;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                {vec4 wxP=vec4(transformed,1.);
                #ifdef USE_INSTANCING
                wxP=instanceMatrix*wxP;
                #endif
                wxAt=(modelMatrix*wxP).xyz;}`);
            shader.fragmentShader='uniform float wxSnow;varying vec3 wxAt;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
            if(wxSnow>.01){
                float wxUp=dot(normal,viewMatrix[1].xyz);
                float wxEdge=.5+.25*sin(wxAt.x*23.+sin(wxAt.z*17.)*1.7)+.25*sin(wxAt.z*29.+sin(wxAt.x*13.)*1.9);
                float wxCap=smoothstep(.3,.62,wxUp+(wxEdge-.5)*.35)*min(1.,wxSnow*1.3)*${amount.toFixed(2)};
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.88,.94)*(.94+.08*wxEdge),wxCap);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.77,.85),(1.-wxCap)*.16*wxSnow);   // иней на боках
            }
            #include <emissivemap_fragment>`);
        };
        m.customProgramCacheKey=function(){return (key?key.call(this):'')+'-snow-cap'+(amount===1?'':amount);};
        return m;
    }
    function patchGrass(shader){
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader='uniform float wxSnow,wxWet;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
            diffuseColor.rgb*=1.-.25*wxWet;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.81,.86),clamp(wxSnow*.9,0.,.85));
        #include <emissivemap_fragment>`);
    }

    function mist(minute,cloud){
        return smooth(290,380,minute)*(1-smooth(380,550,minute))*(1-.55*cloud);
    }
    function create(THREE,{scene,renderer,camera,sun,probe,mobile=false,lamps=()=>[],ground:height=()=>0,grain=null}){
        const clock=typeof TownLife!=='undefined'?TownLife.clock(localStorage):(()=>{const t0=Date.now();return ()=>720+(Date.now()-t0)/1500;})();
        const shiftClock=Number.isFinite(forcedHour)?forcedHour*60-clock()%day:0;
        const now=()=>clock()+shiftClock;
        capDetail.value=grain;wetSky.value=scene.background;
        const hemi=scene.children.find(l=>l.isHemisphereLight);
        const base={sunColor:sun.color.clone(),sun:sun.intensity,probe:probe?.intensity??0,hemi:hemi?.intensity??0,
            hemiColor:hemi?.color.clone(),fog:scene.fog?.color.clone(),exposure:renderer.toneMappingExposure};
        const moonColor=new THREE.Color(0x9db4ff),dawnColor=new THREE.Color(0xff9d5c);
        // Дымка — цвет неба у горизонта на каждом фото (линейные числа).
        const duskFog=new THREE.Color(),duskWarm=new THREE.Color(.50,.27,.15),duskCool=new THREE.Color(.155,.125,.16),nightFog=new THREE.Color(.0105,.018,.036),
            cloudFog=new THREE.Color(.31,.33,.36),mistFog=new THREE.Color(.47,.45,.45);
        const month=calendarMonth;

        // ---------- небо: закат, ночь и тучи поверх дневного фото ----------
        // Каждый слой — свой куб из фото Poly Haven (walk/sky/CREDITS.md). Он загружается, только
        // когда скоро понадобится, и уходит из видеопамяти, когда долго не нужен. Пока фото
        // едет, вместо него ровный цвет дымки, потом оно плавно проявляется.
        const sunDir=sun.position.clone().sub(sun.target.position).normalize();
        const domeU={sunDir:{value:sunDir},haze:{value:new THREE.Color()},hazeUp:{value:.05},
            dayMap:{value:scene.background?.isCubeTexture?scene.background:null},dayA:{value:0},dayPower:{value:1},
            duskMap:{value:null},duskA:{value:0},duskOn:{value:0},duskTint:{value:new THREE.Color(1,1,1)},
            nightMap:{value:null},nightA:{value:0},nightOn:{value:0},
            cloudMap:{value:null},cloudA:{value:0},cloudOn:{value:0},cloudTint:{value:new THREE.Color(1,1,1)},
            drift:{value:new THREE.Vector3()},stars:{value:0},moon:{value:0},moonMap:{value:null}};
        const dome=new THREE.Mesh(new THREE.SphereGeometry(150,24,12),new THREE.ShaderMaterial({
            uniforms:domeU,side:THREE.BackSide,depthWrite:false,depthTest:true,fog:false,toneMapped:false,
            blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
            vertexShader:`varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
            fragmentShader:`uniform samplerCube dayMap,duskMap,nightMap,cloudMap;uniform sampler2D moonMap;
                uniform vec3 sunDir,haze,duskTint,cloudTint,drift;varying vec3 vDir;
                uniform float hazeUp,dayA,dayPower,duskA,duskOn,nightA,nightOn,cloudA,cloudOn,stars,moon;
                float h3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
                vec3 look(samplerCube map,vec3 d){return textureCube(map,vec3(-d.x,d.yz)).rgb;}
                // Облака плывут по плоскости над головой: у горизонта медленно, вверху быстрее.
                // Две копии со сдвигом сменяют друг друга, поэтому прыжка нет.
                vec3 flow(samplerCube map,vec3 d,float k){
                    vec3 wind=vec3(.8,0.,.6)*k*max(d.y,0.);
                    return mix(look(map,d+wind*drift.x),look(map,d+wind*drift.y),drift.z);
                }
                void main(){
                    vec3 d=normalize(vDir);
                    float up=clamp(d.y,0.,1.);
                    vec3 col=vec3(0.);float a=0.;
                    if(dayA>.001){
                        // У солнца облака стоят на месте: оно на фото и не должно уплыть.
                        col=flow(dayMap,d,.13*smoothstep(.25,.75,length(d-sunDir)))*dayPower;a=1.;
                    }
                    if(duskA>.001){
                        vec3 c=mix(haze,look(duskMap,d)*duskTint,duskOn);
                        col=mix(col,c,duskA);a=mix(a,1.,duskA);
                    }
                    float moonR=length(d-normalize(vec3(sunDir.x,.26,sunDir.z)));
                    if(nightA>.001){
                        vec3 c=mix(haze,look(nightMap,d),nightOn);
                        if(stars>.001 && up>.02){
                            // Звёзды-точки: много слабых, мало ярких, у ярких лёгкий оттенок.
                            vec2 tile=d.xz/(1.+up)*170.;
                            float seed=h3(vec3(floor(tile),1.)),lum=fract(seed*57.3);
                            vec2 dotPos=fract(tile)-.5+.6*(fract(seed*vec2(13.,31.))-.5);
                            lum=.10+.9*lum*lum*lum*lum*lum;
                            c+=mix(vec3(1.,.86,.7),vec3(.75,.86,1.),fract(seed*91.7))*stars*lum*step(.955,seed)*smoothstep(.02,.3,up)*
                                (1.-smoothstep(.03,.12+.12*lum,length(dotPos)));
                        }
                        if(moon>.001){
                            vec3 m=normalize(vec3(sunDir.x,.26,sunDir.z)),side=normalize(cross(m,vec3(0.,1.,0.)));
                            vec2 at=vec2(dot(d,side),dot(d,cross(side,m)))/.025;
                            float disc=moon*(1.-smoothstep(.94,1.,length(at)))*step(0.,dot(d,m));
                            c=mix(c,texture2D(moonMap,at/2.1+.5).rgb*1.05,disc);
                            c+=(1.-disc)*moon*(vec3(.30,.34,.42)*.5/(1.+900.*moonR*moonR)+vec3(.024,.031,.05)/(1.+22.*moonR*moonR));
                        }
                        col=mix(col,c,nightA);a=mix(a,1.,nightA);
                    }
                    if(cloudA>.001){
                        vec3 photo=mix(vec3(.27),flow(cloudMap,d,.42),cloudOn);
                        // Тучи не «проступают» разом по всему небу, а собираются пятнами.
                        float cover=smoothstep(0.,.55,cloudA*1.6-1.05*clamp(photo.g*1.7,0.,1.));
                        vec3 c=photo*cloudTint+moon*nightA*vec3(.05,.06,.09)*photo/(.35+14.*moonR*moonR);
                        col=mix(col,c,cover);a=mix(a,1.,cover);
                    }
                    // Внизу небо растворяется в той же дымке, что и дальняя земля.
                    float low=1.-smoothstep(-.01,hazeUp,d.y);
                    low*=low;
                    if(a>.001){col=mix(col/a,haze,low);a=mix(a,1.,low*step(.02,duskA+nightA+cloudA));}
                    // Зерно в четверть тона убирает полосы на плавных переходах.
                    gl_FragColor=vec4(max(col,0.),a);
                    #include <colorspace_fragment>
                    gl_FragColor.rgb+=(h3(d*917.)-.5)/255.;
                }`}));
        dome.frustumCulled=false;dome.renderOrder=1000;dome.name='weather-sky';
        scene.add(dome);
        const photos={dusk:{},night:{},cloud:{}};
        let skyLoads=0;
        async function loadSky(name){
            const dir=`sky/${mobile?512:1024}/${name}/`,files=['px','nx','py','ny','pz','nz'].map(f=>dir+f+'.jpg?v=3');
            let images=null;
            if(typeof createImageBitmap==='function')
                images=await Promise.all(files.map(async f=>{
                    const r=await fetch(f);
                    if(!r.ok)throw new Error(f);
                    return createImageBitmap(await r.blob(),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
                })).catch(()=>null);
            images||=await Promise.all(files.map(f=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=f;})));
            const t=new THREE.CubeTexture(images);
            t.colorSpace=THREE.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.needsUpdate=true;
            // Картинка уже в видеокарте — копия в памяти не нужна.
            t.onUpdate=()=>{t.onUpdate=null;for(const i of images)i.close?.();};
            renderer.initTexture?.(t);
            return t;
        }
        function skyPhoto(name,need,dt){
            const p=photos[name];
            if(need){
                p.idle=0;
                if(!p.map&&!p.busy&&!(p.wait>0)&&typeof Image!=='undefined'){
                    p.busy=true;skyLoads++;
                    loadSky(name).then(t=>{p.map=t;},()=>{p.wait=30;}).finally(()=>{p.busy=false;skyLoads--;});
                }
                if(p.wait>0)p.wait-=dt;
            }else if(p.map&&(p.idle+=dt)>90){
                p.map.dispose();p.map=null;
            }
            domeU[name+'Map'].value=p.map||null;
            const on=domeU[name+'On'];
            on.value=p.map?Math.min(1,on.value+dt*.7):0;
        }
        if(typeof Image!=='undefined'){
            const t=new THREE.TextureLoader().load('sky/moon.jpg?v=1');
            t.colorSpace=THREE.SRGBColorSpace;domeU.moonMap.value=t;
        }

        // ---------- дождь и снег ----------
        const box=new THREE.Vector3(mobile?18:28,mobile?14:16,mobile?18:28);
        // Капля — узкая полоска из 4 вершин (верх/низ, лево/право), снежинка — точка.
        function field(count,drops){
            const n=drops?4:1,pos=new Float32Array(count*n*3),end=new Float32Array(count*n),side=new Float32Array(count*n);
            const index=drops?new Uint16Array(count*6):null;
            for(let i=0;i<count;i++){
                const x=hash(i*1.7)*box.x,y=hash(i*2.9+.3)*box.y,z=hash(i*4.1+.7)*box.z;
                for(let j=0;j<n;j++){const k=i*n+j;pos.set([x,y,z],k*3);end[k]=j>>1;side[k]=j&1?1:-1;}
                if(index)index.set([0,1,2,2,1,3].map(v=>v+i*4),i*6);
            }
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('wxEnd',new THREE.BufferAttribute(end,1));
            if(drops){g.setAttribute('wxSide',new THREE.BufferAttribute(side,1));g.setIndex(new THREE.BufferAttribute(index,1));}
            return g;
        }
        const bounds=Array.from({length:8},()=>new THREE.Vector4());
        const ceilings=new Float32Array(8);
        const coverCount={value:0};
        const air=new THREE.Color(1,1,1);   // капли и снежинки освещены небом: ночью тёмные, а не белые
        const fallU=()=>({bounds:{value:bounds},ceilings:{value:ceilings},coverCount,
            shift:{value:new THREE.Vector3()},cam:{value:new THREE.Vector3()},size:{value:box},
            amount:{value:0},vel:{value:new THREE.Vector3(0,-1,0)},len:{value:.85},scale:{value:1},air:{value:air}});
        const wrap=`uniform vec3 shift,cam,size,vel;uniform float amount,len,scale;attribute float wxEnd;varying float vA;
            uniform vec4 bounds[8];uniform float ceilings[8];uniform int coverCount;
            void shelter(vec3 p){
                for(int i=0;i<8;i++){
                    if(i>=coverCount)break;
                    vec4 b=bounds[i];
                    if(p.y<ceilings[i]&&all(greaterThanEqual(p.xz,b.xy))&&all(lessThanEqual(p.xz,b.zw)))vA=0.;
                }
            }
            vec3 place(){
                vec3 o=cam-size*.5;
                vec3 p=o+mod(position+shift-o,size);
                float seed=fract(position.x*7.13+position.z*3.71);
                vA=smoothstep(seed,seed+.065,amount*1.065)*(1.-smoothstep(.3,.5,length((p.xz-cam.xz)/size.xz)));
                return p;
            }`;
        const rainU=fallU();
        const rain=new THREE.Mesh(field(mobile?2000:4200,true),new THREE.ShaderMaterial({uniforms:rainU,transparent:true,depthWrite:false,fog:false,toneMapped:false,side:THREE.DoubleSide,
            vertexShader:wrap+`attribute float wxSide;varying float vSide,vEnd;void main(){vec3 p=place();float drop=fract(position.y*1.317);
                vec3 tip=p+vel*len*(.25+.75*drop);shelter(tip);p=mix(p,tip,wxEnd);
                vec3 eye=cameraPosition-p;float far=length(eye);
                // Не тоньше пикселя: далёкая капля бледнеет, а не рябит.
                float wide=.0042+.0034*drop,seen=max(wide,far*.62/scale);
                p+=normalize(cross(vel,eye))*seen*wxSide;vSide=wxSide;vEnd=wxEnd;
                gl_Position=vA<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);
                vA*=(.45+.55*drop)*pow(wide/seen,.6)*smoothstep(1.,3.6,far);}`,
            fragmentShader:`uniform vec3 air;varying float vA,vSide,vEnd;void main(){
                float a=vA*(1.-vSide*vSide)*smoothstep(0.,.7,vEnd)*(1.-smoothstep(.9,1.,vEnd));
                gl_FragColor=vec4(air,.85*a);
                #include <colorspace_fragment>
            }`}));
        rain.name='weather-rain';
        const snowU=fallU();
        const snow=new THREE.Points(field(mobile?2600:5000,false),new THREE.ShaderMaterial({uniforms:snowU,transparent:true,depthWrite:false,fog:false,toneMapped:false,
            vertexShader:wrap+`uniform float time;void main(){vec3 p=place();float s=fract(position.y*5.3);
                p.x+=sin(time*.9+s*40.)*.35;p.z+=cos(time*.7+s*31.)*.35;shelter(p);
                vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
                float size=scale*(.03+.085*s*s)/max(.5,-mv.z),least=max(1.5,scale*.0052);
                gl_PointSize=clamp(size,least,scale*.06);
                // Вблизи снежинка не в фокусе: крупнее, мягче и прозрачнее.
                vA*=smoothstep(.35,2.2,-mv.z)*(.6+.4*s)*min(1.,.45+size/least*.55);if(vA<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
            fragmentShader:`uniform vec3 air;varying float vA;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;
                gl_FragColor=vec4(min(vec3(1.),air*1.55),vA*.92*(1.-smoothstep(.12,.5,r)));
                #include <colorspace_fragment>
            }`}));
        snowU.time={value:0};
        for(const m of [rain,snow]){m.frustumCulled=false;m.visible=false;m.renderOrder=5;scene.add(m);}

        // ---------- следы ног на снегу ----------
        // Каждый шаг жителя оставляет вмятину: одна плоская картинка на шаг, все шаги —
        // один вызов рисования. Вмятина затемняет снег под собой (голубая тень), а со
        // временем и под новым снегом исчезает. Высота следа = земля + слой снега,
        // посчитанный так же, как в шейдере земли (зелёный канал soil-detail-snow).
        let snowPix=null;
        try{
            const img=grain?.image;
            if(img?.width&&typeof document!=='undefined'){
                const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
                const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
                snowPix={w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data};
            }
        }catch{snowPix=null;}
        function snowLift(x,z){
            let d=.5;
            if(snowPix){
                const u=x*.043+.31,v=z*.043+.31,fx=u-Math.floor(u),fz=v-Math.floor(v);
                const px=Math.min(snowPix.w-1,Math.floor(fx*snowPix.w)),py=Math.min(snowPix.h-1,Math.floor((1-fz)*snowPix.h));
                d=snowPix.d[(py*snowPix.w+px)*4+1]/255;
            }
            // Как в шейдере: на крутом склоне снег тоньше (smoothstep(.35,.8,normal.y)).
            let up=1;
            if(typeof height==='function'){
                const gx=(height(x+.5,z)-height(x-.5,z)),gz=(height(x,z+.5)-height(x,z-.5));
                up=smooth(.35,.8,1/Math.hypot(gx,gz,1));
            }
            return uniforms.wxSnow.value*(.035+.048*d)*up;
        }
        const PRINTS=mobile?90:160;
        const printGeo=new THREE.PlaneGeometry(.13,.29).rotateX(-Math.PI/2);
        const born=new THREE.InstancedBufferAttribute(new Float32Array(PRINTS).fill(-1e9),1);
        printGeo.setAttribute('printBorn',born);
        const printU={now:{value:0},span:{value:360},snow:uniforms.wxSnow};
        const prints=new THREE.InstancedMesh(printGeo,new THREE.ShaderMaterial({uniforms:printU,transparent:true,depthWrite:false,
            polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4,
            blending:THREE.CustomBlending,blendSrc:THREE.DstColorFactor,blendDst:THREE.ZeroFactor,
            vertexShader:`attribute float printBorn;uniform float now,span,snow;varying vec2 vUv;varying float vFade;
                void main(){vUv=uv;float age=now-printBorn;
                    vFade=(1.-smoothstep(span*.55,span,age))*step(0.,age)*smoothstep(.15,.4,snow);
                    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
                    if(vFade<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
            fragmentShader:`varying vec2 vUv;varying float vFade;
                void main(){
                    vec2 q=(vUv-.5)*2.;
                    float toe=length((q-vec2(0.,.36))/vec2(.92,.6)),heel=length((q-vec2(0.,-.5))/vec2(.72,.42));
                    float d=min(toe,heel);
                    float a=(1.-smoothstep(.7,1.,d))*vFade;
                    // дно вмятины голубое и темнее у пятки и носка
                    vec3 tint=mix(vec3(.62,.7,.86),vec3(.76,.82,.93),smoothstep(.2,.8,d));
                    gl_FragColor=vec4(mix(vec3(1.),tint,a),1.);
                }`}),PRINTS);
        prints.frustumCulled=false;prints.renderOrder=2;prints.name='snow-prints';
        prints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        for(let i=0;i<PRINTS;i++)prints.setMatrixAt(i,new THREE.Matrix4().makeTranslation(0,-1e4,0));
        scene.add(prints);
        let printNext=0,printFoot=1,lastStep=null;
        const stepM=new THREE.Matrix4(),stepQ=new THREE.Quaternion(),stepS=new THREE.Vector3(1,1,1),stepP=new THREE.Vector3(),upAxis=new THREE.Vector3(0,1,0);
        function footstep(player,total){
            const p=player.position;
            if(!lastStep){lastStep={x:p.x,z:p.z};return;}
            const dx=p.x-lastStep.x,dz=p.z-lastStep.z,d=Math.hypot(dx,dz);
            if(d>3){lastStep={x:p.x,z:p.z};return;}   // телепорт
            if(d<.4)return;
            const yaw=Math.atan2(dx,dz);
            lastStep={x:p.x,z:p.z};printFoot=-printFoot;
            const x=p.x+Math.cos(yaw)*.11*printFoot,z=p.z-Math.sin(yaw)*.11*printFoot;
            stepP.set(x,height(x,z)+snowLift(x,z)+.012,z);
            stepQ.setFromAxisAngle(upAxis,yaw+(Math.random()-.5)*.12);
            prints.setMatrixAt(printNext,stepM.compose(stepP,stepQ,stepS));
            born.setX(printNext,total);born.needsUpdate=true;prints.instanceMatrix.needsUpdate=true;
            printNext=(printNext+1)%PRINTS;
        }

        // ---------- фонари ----------
        let glowPoints=null,lampSig='';
        const lampLight=globalThis.NightLamps?.create(THREE,{scene,camera,height,mobile});   // свет на земле, стенах и людях (night-lamps.js)
        const glowU={scale:{value:1},on:{value:0}};
        function buildLamps(){
            const list=lamps(),bright=list.filter(o=>!o.ownHalo);   // у фонарей в парках ореол свой
            const sig=list.length+':'+list.reduce((a,o)=>(a*31+o.x*7+o.z+(o.small?o.head.y+1:0))%1e9,0);
            if(sig===lampSig)return;
            lampSig=sig;
            if(glowPoints){scene.remove(glowPoints);glowPoints.geometry.dispose();glowPoints=null;}
            if(!list.length){lampLight?.set([]);return;}
            const pos=new Float32Array(list.length*3);
            // Свет там, где у фонаря лампа: над дорогой у столба, внутри чугунного (city-real.js).
            list.forEach((o,i)=>{const h=o.head||{x:o.x,y:3.3,z:o.z};pos.set([h.x,height(o.x,o.z)+h.y,h.z],i*3);});
            lampLight?.set(list.map((o,i)=>({x:pos[i*3],y:pos[i*3+1],z:pos[i*3+2],pole:!!o.pole,small:!!o.small})));
            if(!bright.length)return;
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(list.flatMap((o,i)=>o.ownHalo?[]:[...pos.subarray(i*3,i*3+3)])),3));
            g.setAttribute('halo',new THREE.Float32BufferAttribute(bright.map(o=>o.small?.8:2.8),1));
            glowPoints=new THREE.Points(g,new THREE.ShaderMaterial({uniforms:glowU,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,
                vertexShader:`uniform float scale;attribute float halo;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=scale*halo/max(1.,-mv.z);}`,
                fragmentShader:`uniform float on;void main(){float r=length(gl_PointCoord-.5)*2.;float a=on*(pow(max(0.,1.-r),2.)*.75+smoothstep(.22,.1,r)*.6);gl_FragColor=vec4(mix(vec3(1.,.66,.32),vec3(1.,.9,.7),smoothstep(.3,.08,r)),a);}`}));
            glowPoints.frustumCulled=false;scene.add(glowPoints);
        }

        // ---------- состояние ----------
        const state={season,snow:winter?.9:0,wet:0,w:{rain:0,snow:0,cloud:0,fog:0},haze:0,fog:0,minute:720,total:0,light:1};
        {
            // Снег и лужи за последние двое суток, чтобы при входе земля была как надо.
            const t=now();
            for(let s=t-2*day;s<t;s+=10)ground(state,at(s,month),10,month,daylight(s%day).light);
        }
        let lastTotal=now(),tick=0,lampCheck=0,started=false;
        const show={rain:0,snow:0,cloud:0,fog:0,light:1,dusk:0,mist:0,e:1};
        let driftT=0;
        const tmpColor=new THREE.Color(),tmp2=new THREE.Color();
        function update(dt,{indoors=false,time=0,player=null,onFoot=false}={}){
            const total=now();
            if((tick-=dt)<=0){
                tick=.5;
                const w=at(total,month);
                state.w=w;state.total=total;state.minute=total%day;
                const minutes=Math.max(0,Math.min(60,total-lastTotal));lastTotal=total;
                ground(state,w,minutes,month,state.light);
                uniforms.wxSnow.value=state.snow;uniforms.wxWet.value=state.wet;
            }
            // Плавно, чтобы смена была незаметной (в первом кадре — сразу как есть).
            const k=started?1-Math.exp(-dt*.8):1;started=true;
            for(const key of ['rain','snow','cloud','fog'])show[key]+=((state.w[key]||0)-show[key])*k;
            const dayNow=daylight(state.minute);
            const dawn=mist(state.minute,show.cloud);
            show.light+=(dayNow.light-show.light)*k;
            show.dusk+=(1-smooth(0,.36,Math.abs(dayNow.e))-show.dusk)*k;
            show.mist+=(dawn-show.mist)*k;
            show.e+=(dayNow.e-show.e)*k;
            const light=show.light;
            state.mist=show.mist;state.fog=show.fog;
            // Насколько близко видно (walk.js приближает дымку): утро, дождь, снегопад, туман.
            state.haze=1-(1-show.mist)*(1-.7*show.rain)*(1-.8*show.snow)*(1-show.fog);
            const cap=surface.wxCap,film=surface.wxFilm;
            cap.value+=(state.snow*(1-.95*show.rain)-cap.value)*(k===1?1:1-Math.exp(-dt*.38));
            film.value+=(Math.max(show.rain,Math.pow(state.wet,3)*.72)-film.value)*k;
            surface.wxRain.value=show.rain*(.12+.88*light);
            surface.wxPhase.value=(surface.wxPhase.value+dt*1.42)%1;
            state.light=light;
            uniforms.wxDay.value=(.12+.88*light)*(1-.5*show.cloud);
            const dusk=show.dusk*(1-.6*show.cloud);   // рассвет и закат
            const night=1-light,cloud=Math.max(show.cloud,.8*show.fog);
            // Солнце днём, луна ночью — один и тот же свет с той же стороны (тени не пересчитываются).
            const moon=.46*(1-.6*cloud);
            sun.intensity=base.sun*light*(1-.72*cloud)+moon*night;
            sun.color.copy(base.sunColor).lerp(dawnColor,.55*dusk*light).lerp(moonColor,night);
            if(probe)probe.intensity=base.probe*(.27+.73*light)*(1+.18*cloud*light);
            if(hemi){hemi.intensity=base.hemi*(.45+.55*light);hemi.color.copy(base.hemiColor).lerp(moonColor,.6*night);}
            renderer.toneMappingExposure=base.exposure*(1+.35*night);
            // Веса фото: закат у самого горизонта солнца, потом ночь, поверх — тучи.
            const duskA=1-smooth(.02,.34,Math.abs(show.e+.02)),nightA=smooth(.02,.3,-show.e);
            const cloudA=smooth(.12,.85,cloud),veil=cloudA*.92;
            // Свет туч: днём полный, на закате тёплый и тусклый, ночью почти чёрно-синий.
            const cloudTint=domeU.cloudTint.value.setRGB(1,1,1);
            cloudTint.lerp(tmp2.setRGB(.62,.46,.45),duskA).lerp(tmp2.setRGB(.05,.062,.095),nightA);
            cloudTint.multiplyScalar(1-.16*show.rain);
            // На закате горизонт у солнца золотой, а с другой стороны сизый: дымка берёт цвет той
            // стороны, куда смотрит камера.
            if(duskA>0){
                const m=camera.matrixWorld.elements,flat=Math.hypot(m[8],m[10])*Math.hypot(sunDir.x,sunDir.z)||1;
                duskFog.copy(duskCool).lerp(duskWarm,smooth(.1,1,-(m[8]*sunDir.x+m[10]*sunDir.z)/flat));
            }
            if(scene.fog){
                tmpColor.copy(base.fog).lerp(mistFog,.3*state.mist*(1-duskA)).lerp(duskFog,duskA).lerp(nightFog,nightA);
                tmp2.copy(cloudFog).multiply(cloudTint);tmpColor.lerp(tmp2,veil);
                scene.fog.color.copy(tmpColor);
            }
            scene.backgroundIntensity=.12+.88*light*(1-.12*cloud);
            domeU.haze.value.copy(tmpColor);
            domeU.hazeUp.value=.05+.16*state.haze+.75*show.fog;
            domeU.duskA.value=duskA;domeU.nightA.value=nightA;domeU.cloudA.value=cloudA;
            // Рассвет холоднее и розовее заката.
            domeU.duskTint.value.setRGB(.98,.84,.8);
            if(state.minute<720)domeU.duskTint.value.setRGB(.95,.86,.95);
            domeU.stars.value=smooth(.25,.9,nightA)*(1-cloud)*(indoors?0:1);
            domeU.moon.value=smooth(.35,.95,nightA);
            // На компьютере плывут и дневные облака; телефон в ясный день небо вторым слоем не рисует.
            domeU.dayA.value=!mobile&&domeU.dayMap.value&&light>.02?1:0;
            domeU.dayPower.value=scene.backgroundIntensity;
            driftT=(driftT+dt/150)%1;
            {const a=driftT,b=(a+.5)%1;domeU.drift.value.set(a-.5,b-.5,.5-.5*Math.cos(2*Math.PI*a+Math.PI));}
            skyPhoto('dusk',Math.abs(show.e)<.4||Math.abs(dayNow.e)<.4,dt);
            skyPhoto('night',show.e<.12||dayNow.e<.12,dt);
            skyPhoto('cloud',cloud>.1||(state.w.cloud||0)>.1||(state.w.fog||0)>.1,dt);
            dome.position.copy(camera.position);
            dome.visible=!indoors&&(domeU.dayA.value>0||duskA>.002||nightA>.002||cloudA>.002)||indoors&&duskA+nightA+cloudA>.002;
            air.copy(tmpColor).multiplyScalar(1.7).lerp(tmp2.setRGB(1,1,1),.35*light*(1-.4*cloud)+.035);
            // Осадки
            coverCount.value=0;
            if(!indoors&&Math.max(show.rain,show.snow)>.02){
                const c=camera.position,range=box.x*.5+1;
                for(const r of globalThis.walkRoofs?.shelters||[]){
                    if(c.x<r.x0-range||c.x>r.x1+range||c.z<r.z0-range||c.z>r.z1+range)continue;
                    const i=coverCount.value++;
                    bounds[i].set(r.x0-.6,r.z0-.6,r.x1+.6,r.z1+.6);
                    ceilings[i]=r.top;
                    if(coverCount.value===bounds.length)break;
                }
            }
            const h=renderer.domElement.height||600;
            for(const [mesh,u,amount,speed,wind] of [[rain,rainU,show.rain,11,1.4],[snow,snowU,show.snow,1.3,.5]]){
                mesh.visible=!indoors&&amount>.02;
                if(!mesh.visible)continue;
                u.amount.value=Math.min(1,amount*1.1);
                u.cam.value.copy(camera.position);
                // Сдвиг считаем здесь в двойной точности и сворачиваем в размер коробки — без «прыжков».
                const s=u.shift.value;
                s.y=((s.y-speed*dt)%box.y+box.y)%box.y;
                s.x=((s.x+wind*dt)%box.x+box.x)%box.x;
                s.z=((s.z+wind*.35*dt)%box.z+box.z)%box.z;
                u.vel.value.set(wind,-speed,wind*.35).normalize();
                u.scale.value=h/2;
            }
            snowU.time.value=time%(200*Math.PI);
            // Фонари загораются в сумерках.
            if((lampCheck-=dt)<=0){lampCheck=5;buildLamps();}
            glowU.on.value=smooth(.15,.75,night+.35*cloud);
            glowU.scale.value=h;
            globalThis.YardGround?.glow(glowU.on.value);
            lampLight?.update(glowU.on.value,{indoors,head:globalThis.carHeadlight});
            if(glowPoints)glowPoints.visible=glowU.on.value>.01;
            // Следы: только пешком по снегу на улице. Пока идёт снег, их заметает быстрее.
            printU.now.value=state.total;
            printU.span.value=360/(1+3*show.snow);
            if(player&&onFoot&&!indoors&&uniforms.wxSnow.value>.2)footstep(player,state.total);
            else lastStep=null;
            return state;
        }
        return {update,snowLift,prints,state,get skyBusy(){return skyLoads>0||['dusk','night','cloud'].some(n=>photos[n].map&&domeU[n+'On'].value<1);},get minute(){return state.minute;},get total(){return now();},
            get raining(){return show.rain>.2;},get snowing(){return show.snow>.2;},get night(){return state.light<.35;},now};
    }
    // Для TownLife (зонтики у горожан): идёт ли дождь в момент total.
    function raining(total){const w=at(total);return w.rain>.3;}
    return {season,month:calendarMonth,winter,autumn,growingTime,winterTree,patchIce,at,daylight,plan,create,mist,patchGround,patchSnow,patchPuddle,patchSurface,surface,liftOverSnow,patchGrass,raining,uniforms,day};
})();
globalThis.WorldWeather=WorldWeather;   // другие файлы спрашивают globalThis.WorldWeather
if(typeof module!=='undefined')module.exports=WorldWeather;
