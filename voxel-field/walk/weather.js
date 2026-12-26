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
//  - пасмурно: солнце слабее, небо серее;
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
// Проверка: адрес с ?hour=22 (час игры) и ?weather=rain|snow|clear|cloudy.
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
        const plan={episodes,cloud:count?.35+.4*hash(d*3.7):.15*hash(d*8.3)};
        if(days.size>8)days.clear();
        days.set(key,plan);return plan;
    }
    // Погода в момент total (игровые минуты от начала часов).
    function at(total,month=calendarMonth){
        if(forced==='clear')return {rain:0,snow:0,cloud:0};
        if(forced==='cloudy')return {rain:0,snow:0,cloud:.8};
        if(forced==='rain')return {rain:.9,snow:0,cloud:.9};
        if(forced==='snow')return {rain:0,snow:.9,cloud:.85};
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
        return {rain,snow,cloud};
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
    const uniforms={wxSnow:{value:winter?.9:0},wxWet:{value:0},wxDay:{value:1},wxRain:{value:0},wxPhase:{value:0},wxCover:{value:winter?.9:0},wxFilm:{value:0}};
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
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(.85,.9,1.)*wxSpark*.9;`);
    }
    // Снег на вещах, которые лежат под открытым небом (камни, пни, брёвна, мусор):
    // белая шапка сверху с неровным краем, бока остаются как были.
    // Only exterior materials. Reuse normal and sky light, no extra reflection pass.
    function roofFinish(m){
        if(!m||m.userData.snowCap)return m;
        m.userData.snowCap=true;
        const compile=m.onBeforeCompile,key=m.customProgramCacheKey;
        m.onBeforeCompile=function(shader,...args){
            compile?.call(this,shader,...args);
            shader.uniforms.wxSnow=uniforms.wxCover;
            shader.uniforms.wxFilm=uniforms.wxFilm;
            shader.uniforms.wxDay=uniforms.wxDay;
            shader.fragmentShader='uniform float wxSnow,wxFilm,wxDay;\n'+shader.fragmentShader
                .replace('#include <emissivemap_fragment>',`
                if(wxSnow>.01){
                    float wxCap=smoothstep(.19,.55,dot(normal,viewMatrix[1].xyz))*min(1.,wxSnow*1.16);
                    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.86,.92),wxCap);
                }
                #include <emissivemap_fragment>`)
                .replace('#include <opaque_fragment>',`
                if(wxFilm>.01){
                    float film=wxFilm*(1.-wxSnow)*smoothstep(.05,.65,dot(normal,viewMatrix[1].xyz));
                    float edge=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
                    outgoingLight=outgoingLight*(1.-.23*film)+vec3(.65,.78,.94)*wxDay*film*(.035+.46*edge*edge*edge);
                }
                #include <opaque_fragment>`);
        };
        m.customProgramCacheKey=function(){return (key?.call(this)||"")+'-roof-film';};
        return m;
    }
    function mist(minute,cloud){
        return smooth(290,380,minute)*(1-smooth(380,550,minute))*(1-.55*cloud);
    }
    function patchSnow(m){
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
                float wxCap=smoothstep(.3,.62,wxUp+(wxEdge-.5)*.35)*min(1.,wxSnow*1.3);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.84,.88,.94)*(.94+.08*wxEdge),wxCap);
                diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.77,.85),(1.-wxCap)*.16*wxSnow);   // иней на боках
            }
            #include <emissivemap_fragment>`);
        };
        m.customProgramCacheKey=function(){return (key?key.call(this):'')+'-snow-cap';};
        return m;
    }
    function patchGrass(shader){
        Object.assign(shader.uniforms,uniforms);
        shader.fragmentShader='uniform float wxSnow,wxWet;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',`
            diffuseColor.rgb*=1.-.25*wxWet;
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.81,.86),clamp(wxSnow*.9,0.,.85));
        #include <emissivemap_fragment>`);
    }

    function create(THREE,{scene,renderer,camera,sun,probe,mobile=false,lamps=()=>[],ground:height=()=>0,grain=null}){
        const clock=typeof TownLife!=='undefined'?TownLife.clock(localStorage):(()=>{const t0=Date.now();return ()=>720+(Date.now()-t0)/1500;})();
        const shiftClock=Number.isFinite(forcedHour)?forcedHour*60-clock()%day:0;
        const now=()=>clock()+shiftClock;
        const hemi=scene.children.find(l=>l.isHemisphereLight);
        const base={sunColor:sun.color.clone(),sun:sun.intensity,probe:probe?.intensity??0,hemi:hemi?.intensity??0,
            hemiColor:hemi?.color.clone(),fog:scene.fog?.color.clone(),exposure:renderer.toneMappingExposure};
        const moonColor=new THREE.Color(0x9db4ff),dawnColor=new THREE.Color(0xff9d5c);
        const nightFog=new THREE.Color(0x1d2738),dawnFog=new THREE.Color(0xc9a68f),greyFog=new THREE.Color(0x9ca2aa);
        const month=calendarMonth;

        // ---------- небо поверх фото: ночь, закат, тучи, звёзды, луна ----------
        const sunDir=sun.position.clone().normalize();
        const domeU={tint:{value:new THREE.Color()},tintA:{value:0},glow:{value:new THREE.Color(0xff8a4c)},glowA:{value:0},
            stars:{value:0},moon:{value:0},sunDir:{value:sunDir}};
        const dome=new THREE.Mesh(new THREE.SphereGeometry(150,24,12),new THREE.ShaderMaterial({
            uniforms:domeU,side:THREE.BackSide,depthWrite:false,depthTest:false,fog:false,
            blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
            vertexShader:`varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
            fragmentShader:`uniform vec3 tint,glow,sunDir;uniform float tintA,glowA,stars,moon;varying vec3 vDir;
                float h3(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}
                void main(){
                    vec3 d=normalize(vDir);
                    float up=clamp(d.y,0.,1.);
                    vec3 col=mix(tint,vec3(.045,.084,.16),stars*(1.-smoothstep(.0,.42,up))*.54);float a=tintA;
                    // закат: тёплая полоса у горизонта, сильнее со стороны солнца
                    float side=.55+.45*dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(sunDir.x,0.,sunDir.z)));
                    float band=glowA*side*(1.-smoothstep(0.,.45,up));
                    vec3 horizon=mix(glow,vec3(.84,.29,.41),smoothstep(.04,.32,up));
                    col=mix(col,horizon,band/max(a+band,1e-3));a=max(a,band);
                    vec3 c=floor(d*260.);float s=h3(c);
                    float radius=length(fract(d*260.)-.5);
                    float star=stars*step(.994,s)*smoothstep(.02,.25,up)*(1.-smoothstep(.1,.52,radius))*(.5+.5*h3(c+3.1));
                    float m=moon*smoothstep(.99942,.99954,dot(d,sunDir));
                    if(m>0.){
                        vec3 q=(d-sunDir)*31.;
                        float maria=length(q-vec3(.22,.16,-.23))+.09*sin(11.*q.x+q.y*7.);
                        m*=.78+.14*smoothstep(.24,.55,maria)+.08*(1.-dot(q,q));
                    }
                    float halo=moon*.25*smoothstep(.97,.9995,dot(d,sunDir));
                    vec3 light=vec3(.9,.93,1.)*max(star,m)+vec3(.55,.62,.8)*halo;
                    gl_FragColor=vec4(col*(1.-max(star,m))+light,clamp(a+max(star,m)+halo,0.,1.));
                }`}));
        dome.frustumCulled=false;dome.renderOrder=-1000;dome.name='weather-sky';
        scene.add(dome);

        // ---------- дождь и снег ----------
        const box=new THREE.Vector3(mobile?24:34,18,mobile?24:34);
        function field(count,lines){
            const pos=new Float32Array(count*(lines?2:1)*3),end=new Float32Array(count*(lines?2:1));
            for(let i=0;i<count;i++){
                const x=hash(i*1.7)*box.x,y=hash(i*2.9+.3)*box.y,z=hash(i*4.1+.7)*box.z;
                for(let j=0;j<(lines?2:1);j++){const k=i*(lines?2:1)+j;pos.set([x,y,z],k*3);end[k]=j;}
            }
            const g=new THREE.BufferGeometry();
            g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('wxEnd',new THREE.BufferAttribute(end,1));
            return g;
        }
        const bounds=Array.from({length:8},()=>new THREE.Vector4());
        const ceilings=new Float32Array(8);
        const coverCount={value:0};
        const fallU=()=>({bounds:{value:bounds},ceilings:{value:ceilings},coverCount,
            shift:{value:new THREE.Vector3()},cam:{value:new THREE.Vector3()},size:{value:box},
            amount:{value:0},vel:{value:new THREE.Vector3(0,-1,0)},len:{value:.85},scale:{value:1}});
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
                vA=smoothstep(seed*.94,seed*.94+.06,amount)*(1.-smoothstep(.3,.5,length((p.xz-cam.xz)/size.xz)));
                return p;
            }`;
        const rainU=fallU();
        const rain=new THREE.LineSegments(field(mobile?1400:3200,true),new THREE.ShaderMaterial({uniforms:rainU,transparent:true,depthWrite:false,fog:false,
            vertexShader:wrap+`void main(){vec3 p=place();float q=fract(position.y*7.17);
                vec3 tip=p+vel*len*(.22+.91*q);
                shelter(tip);p=mix(p,tip,wxEnd);
                // Cull both endpoints together before the tail alpha gradient.
                gl_Position=vA<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);
                vA*=(.46+.48*q)*(.44+.56*wxEnd);}`,
            fragmentShader:`varying float vA;void main(){gl_FragColor=vec4(.8,.86,.92,.6*vA);}`}));
        const snowU=fallU();
        const snow=new THREE.Points(field(mobile?1300:3000,false),new THREE.ShaderMaterial({uniforms:snowU,transparent:true,depthWrite:false,fog:false,
            vertexShader:wrap+`uniform float time;void main(){vec3 p=place();float s=fract(position.y*5.3);
                p.x+=sin(time*.9+s*40.)*.35;p.z+=cos(time*.7+s*31.)*.35;shelter(p);
                vec4 mv=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
                gl_PointSize=clamp(scale*(.033+.098*s*s)/max(.5,-mv.z),1.2,15.);if(vA<.01)gl_Position=vec4(2.,2.,2.,1.);}`,
            fragmentShader:`varying float vA;void main(){float r=length(gl_PointCoord-.5);if(r>.5)discard;gl_FragColor=vec4(.96,.97,1.,vA*.9*(1.-smoothstep(.2,.5,r)));}`}));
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
            const sig=list.length+':'+list.reduce((a,o)=>(a*31+o.x*7+o.z)%1e9,0);
            if(sig===lampSig)return;
            lampSig=sig;
            if(glowPoints){scene.remove(glowPoints);glowPoints.geometry.dispose();glowPoints=null;}
            if(!list.length){lampLight?.set([]);return;}
            const pos=new Float32Array(list.length*3);
            // Свет там, где у фонаря лампа: над дорогой у столба, внутри чугунного (city-real.js).
            list.forEach((o,i)=>{const h=o.head||{x:o.x,y:3.3,z:o.z};pos.set([h.x,height(o.x,o.z)+h.y,h.z],i*3);});
            lampLight?.set(list.map((o,i)=>({x:pos[i*3],y:pos[i*3+1],z:pos[i*3+2],pole:!!o.pole})));
            if(!bright.length)return;
            const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(list.flatMap((o,i)=>o.ownHalo?[]:[...pos.subarray(i*3,i*3+3)])),3));
            glowPoints=new THREE.Points(g,new THREE.ShaderMaterial({uniforms:glowU,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,
                vertexShader:`uniform float scale;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=scale*2.8/max(1.,-mv.z);}`,
                fragmentShader:`uniform float on;void main(){float r=length(gl_PointCoord-.5)*2.;float a=on*(pow(max(0.,1.-r),2.)*.75+smoothstep(.22,.1,r)*.6);gl_FragColor=vec4(mix(vec3(1.,.66,.32),vec3(1.,.9,.7),smoothstep(.3,.08,r)),a);}`}));
            glowPoints.frustumCulled=false;scene.add(glowPoints);
        }

        // ---------- состояние ----------
        const state={season,snow:winter?.9:0,wet:0,w:{rain:0,snow:0,cloud:0},minute:720,total:0,light:1};
        {
            // Снег и лужи за последние двое суток, чтобы при входе земля была как надо.
            const t=now();
            for(let s=t-2*day;s<t;s+=10)ground(state,at(s,month),10,month,daylight(s%day).light);
        }
        let lastTotal=now(),tick=0,lampCheck=0,started=false;
        const show={rain:0,snow:0,cloud:0};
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
            for(const key of ['rain','snow','cloud'])show[key]+=(state.w[key]-show[key])*k;
            const {e,light}=daylight(total%day);
            uniforms.wxRain.value=show.rain;
            uniforms.wxPhase.value=(time*1.6)%1024;
            uniforms.wxFilm.value+=(Math.max(state.wet,show.rain*.7)-uniforms.wxFilm.value)*k;
            uniforms.wxCover.value+=(state.snow*(1-.95*show.rain)-uniforms.wxCover.value)*k;
            state.mist=mist(total%day,show.cloud);
            state.light=light;
            uniforms.wxDay.value=(.12+.88*light)*(1-.5*show.cloud);
            const dusk=Math.max(0,1-Math.abs(e)/.3)*(1-.6*show.cloud);   // рассвет и закат
            const night=1-light,cloud=show.cloud;
            // Солнце днём, луна ночью — один и тот же свет с той же стороны (тени не пересчитываются).
            const moon=.46*(1-.6*cloud);
            sun.intensity=base.sun*light*(1-.72*cloud)+moon*night;
            sun.color.copy(base.sunColor).lerp(dawnColor,.55*dusk*light).lerp(moonColor,night);
            if(probe)probe.intensity=base.probe*(.27+.73*light)*(1+.18*cloud*light);
            if(hemi){hemi.intensity=base.hemi*(.45+.55*light);hemi.color.copy(base.hemiColor).lerp(moonColor,.6*night);}
            renderer.toneMappingExposure=base.exposure*(1+.35*night);
            if(scene.fog){
                tmpColor.copy(base.fog).lerp(greyFog,.7*cloud).lerp(dawnFog,.45*dusk*light).lerp(nightFog,night);
                scene.fog.color.copy(tmpColor).lerp(dawnFog,.23*state.mist);
            }
            scene.backgroundIntensity=.12+.88*light*(1-.25*cloud);
            // Небо: ночью тёмно-синее со звёздами и луной, в тучах серое, на закате тёплое у горизонта.
            tmp2.set(0x0b1426);
            domeU.tint.value.copy(tmpColor).lerp(tmp2,night*.85);
            domeU.tintA.value=Math.min(.92,.82*night+.7*cloud*light);
            domeU.glowA.value=.85*dusk;
            domeU.stars.value=smooth(.6,.95,night)*(1-cloud)*(indoors?0:1);
            domeU.moon.value=night*(1-.8*cloud);
            dome.position.copy(camera.position);
            dome.visible=domeU.tintA.value>.01||domeU.glowA.value>.01||domeU.stars.value>.01;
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
            const pr=renderer.getPixelRatio(),h=renderer.domElement.height||600;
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
                u.scale.value=h*pr/2;
            }
            snowU.time.value=time%(200*Math.PI);
            // Фонари загораются в сумерках.
            if((lampCheck-=dt)<=0){lampCheck=5;buildLamps();}
            glowU.on.value=smooth(.15,.75,night+.35*cloud);
            glowU.scale.value=h;
            lampLight?.update(glowU.on.value,{indoors,head:globalThis.carHeadlight});
            if(glowPoints)glowPoints.visible=glowU.on.value>.01;
            // Следы: только пешком по снегу на улице. Пока идёт снег, их заметает быстрее.
            printU.now.value=state.total;
            printU.span.value=360/(1+3*show.snow);
            if(player&&onFoot&&!indoors&&uniforms.wxSnow.value>.2)footstep(player,state.total);
            else lastStep=null;
            return state;
        }
        return {update,snowLift,prints,state,get minute(){return state.minute;},get total(){return now();},
            get raining(){return show.rain>.2;},get snowing(){return show.snow>.2;},get night(){return state.light<.35;},now};
    }
    // Для TownLife (зонтики у горожан): идёт ли дождь в момент total.
    function raining(total){const w=at(total);return w.rain>.3;}
    return {season,month:calendarMonth,winter,autumn,growingTime,winterTree,patchIce,at,daylight,plan,create,mist,roofFinish,patchGround,patchSnow,liftOverSnow,patchGrass,raining,uniforms,day};
})();
globalThis.WorldWeather=WorldWeather;   // другие файлы спрашивают globalThis.WorldWeather
if(typeof module!=='undefined')module.exports=WorldWeather;
