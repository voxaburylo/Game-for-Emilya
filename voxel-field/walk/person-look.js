'use strict';
// Внешность жителя из редактора (people.html): хранится в браузере и передаётся другим игрокам.
if(typeof Assets==='undefined')var Assets={need:name=>Promise.resolve(name)};
const SL={
 expression:[['smile','Улыбка',0,1,.02,'лёгкая','широкая'],['browLift','Подъём бровей',0,1,.02,'обычно','выше']],
 body:[['height','Рост',1.50,1.95,.01,'ниже','выше'],['weight','Полнота',-1,1,.02,'худее','полнее',1.35],['muscle','Мышцы',-1,1,.02,'мягче','рельефнее'],['bust','Грудь',-1,1,.02,'меньше','больше',1,'girl']],
 face:[['face_fat','Округлость лица',-1,1,.02,'худое','круглое'],['face_long','Длина лица',-1,1,.02,'короче','длиннее'],['cheeks','Щёки',-1,1,.02,'впалые','пухлые',1.3],['cheekbones','Скулы',-1,1,.02,'мягкие','высокие',1.3],['chin','Подбородок',-1,1,.02,'скошен','вперёд',1.3],['chin_width','Ширина подбородка',-1,1,.02,'узкий','широкий',1.3],['jaw','Челюсть',-1,1,.02,'мягкая','широкая',1.3]],
 nose:[['nose_size','Размер',-1,1,.02,'меньше','больше',1.3],['nose_width','Ширина',-1,1,.02,'уже','шире',1.3],['nose_length','Длина',-1,1,.02,'короче','длиннее',1.3],['nose_tip','Кончик',-1,1,.02,'вниз','курносый',1.4],['nose_hump','Горбинка',-1,1,.02,'прямой','с горбинкой',1.4],['nose_nostrils','Ноздри',-1,1,.02,'узкие','широкие',1.3],['nose_depth','Выступает',-1,1,.02,'плоский','вперёд',1.3]],
 lips:[['lips_upper','Верхняя губа',-1,1,.02,'тоньше','пухлее',1.4],['lips_lower','Нижняя губа',-1,1,.02,'тоньше','пухлее',1.4],['mouth_width','Ширина рта',-1,1,.02,'уже','шире',1.3],['mouth_corners','Уголки рта',-1,1,.02,'грустные','весёлые',1.4],['cupid','Изгиб губ',-1,1,.02,'ровный','чёткий',1.4]],
 eyes:[['eyes_size','Размер глаз',-1,1,.02,'меньше','больше',1.8],['eyes_angle','Наклон глаз',-1,1,.02,'вниз','вверх',1.6],['brows','Брови',-1,1,.02,'ниже','выше',1.4]]
};
const PersonLook=(()=>{
    const KEY='riverside.look';
    // Старое имя шаблона. Внутренний ключ elina нужен для сохранений и сетевой игры.
    const emiliaName='Эмилия';
    const legacyName=(s,name=s?.name)=>s?.base==='elina'&&name==='Элина'&&s.customName!==true;
    // Раньше редактор копировал имя шаблона в ник гостя. Учётные записи не затрагиваем.
    function legacyGuest(nick){
        try{
            const look=JSON.parse(localStorage.getItem(KEY)||'null');
            return legacyName(look)&&nick===look.name&&!localStorage.getItem('riverside.account');
        }catch{return false;}
    }
    const BASES={resident:1.66,lina:1.68,mark:1.82,ilya:1.78,elina:1.20};
    const controls=new Map(Object.values(SL).flat().map(d=>[d[0],d]));
    const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:null;
    const num=(v,lo,hi,def)=>Number.isFinite(+v)&&v!==null&&v!==''?Math.min(hi,Math.max(lo,+v)):def;
    const int=(v,hi)=>Number.isInteger(v)&&v>=-1&&v<=hi?v:-1;
    const slug=v=>typeof v==='string'&&/^[a-z0-9_\-]{1,64}$/i.test(v)?v:null;
    // Внешность могла прийти от другого игрока: оставляем только понятные числа, цвета и имена вещей.
    function clean(s){
        if(!s||typeof s!=='object'||!Object.hasOwn(BASES,s.base))return null;
        const name=String(s.name||'').replace(/[\u0000-\u001f<>&"'`]/g,'').trim().slice(0,16);
        if(s.base==='elina')return {
            name:legacyName(s,name)?emiliaName:name,...(s.customName===true&&name==='Элина'?{customName:true}:{}),
            base:s.base,height:num(s.height,1.08,1.32,BASES.elina),
            shape:{smile:num(s.shape?.smile,0,1,0),browLift:num(s.shape?.browLift,0,1,0)},
            skin:color(s.skin),hairColor:color(s.hairColor),eyeColor:color(s.eyeColor),cloth:color(s.cloth),
            trim:color(s.trim),veil:s.veil!==false,outfit:null,
            ...(s.costume==='rumi'?{costume:'rumi'}:{})
        };
        const shape={};
        if(s.shape&&typeof s.shape==='object')for(const [k,v] of Object.entries(s.shape).slice(0,60)){
            const d=controls.get(k);
            if(!d||k==='height')continue;
            const n=num(v,d[2],d[3],0);
            if(n)shape[k]=n;
        }
        const m=s.makeup||{};
        const makeup={lip:num(m.lip,0,1,0),lipColor:color(m.lipColor)||'#b0304a',blush:num(m.blush,0,1,0),blushColor:color(m.blushColor)||'#e8807a',
            shadow:num(m.shadow,0,1,0),shadowColor:color(m.shadowColor)||'#8a5a9a',liner:num(m.liner,0,1,0)};
        let outfit=null;
        if(s.outfit&&typeof s.outfit==='object'){
            outfit={tint:{}};
            for(const k of ['suit','top','bottom','dress','shoes','glasses','hat'])outfit[k]=slug(s.outfit[k]);
            if(s.outfit.tint&&typeof s.outfit.tint==='object')for(const [k,v] of Object.entries(s.outfit.tint).slice(0,10))if(slug(k)&&color(v))outfit.tint[k]=v;
        }
        return {name,base:s.base,height:num(s.height,1.4,2.1,BASES[s.base]),shape,
            ...(color(s.eyeColor)?{eyeColor:s.eyeColor}:{}),skin:color(s.skin),hairStyle:int(s.hairStyle,500),hairColor:color(s.hairColor),cloth:color(s.cloth),makeup,
            glasses:int(s.glasses,500),hat:int(s.hat,500),earrings:int(s.earrings,500),outfit};
    }
    // Путь общий для предварительной загрузки, редактора и игрового персонажа.
    function modelPath(model,look){
        if(model==='girl'){
            const mobile=typeof mobileGraphics==='function'&&mobileGraphics();
            const mode=typeof savedGraphicsMode==='function'?savedGraphicsMode():'auto';
            return mode==='eco'||(mobile&&mode!=='ultra')?'models/girl-mobile.glb?v=adelina1':'models/girl.glb?v=adelina1';
        }
        if(model==='elina'){
            const outfit=look?.base===model&&look.costume==='rumi'?'elina-rumi':'elina';
            // Куртка перекрашена отдельно от платья: у неё своя версия файла.
            return 'models/'+outfit+'.glb?v='+(outfit==='elina-rumi'?'people6':'people5');
        }
        return 'models/'+model+'.glb';
    }
    function outfitSpec(o){
        if(!o)return {};
        const mh=(o.dress?[o.dress]:o.suit?[o.suit]:[o.top,o.bottom]).concat([o.shoes,o.glasses,o.hat]).filter(Boolean);
        const tint={};for(const k of mh)if(o.tint?.[k])tint[k]=o.tint[k];
        return {mh,tint};
    }
    function applyShape(p,shape){
        for(const n of p.names)p.set(n,0);
        // Мимика добавляется поверх форм тела. В старых сохранениях таких ключей нет.
        for(const [key] of SL.expression)p.set(key,0);
        for(const [k,v] of Object.entries(shape))p.set(k,v*(controls.get(k)?.[7]||1));
    }
    async function apply(p,s){
        if(p.elina){p.elina.apply(s);return;}
        applyShape(p,s.shape);
        s.skin?p.skinTone(s.skin):p.resetSkin();
        p.eyeColor?.(s.eyeColor);p.hair(s.hairColor);p.cloth(s.cloth);
        p.makeup({...s.makeup});
        await p.wardrobe({hair:s.hairStyle,hat:s.hat,glasses:s.glasses,ears:s.earrings});
        await p.dress(outfitSpec(s.outfit));
    }
    const eyes=['#395f85','#638fa5','#708587','#477366','#626b49','#896342','#613e2a','#392826'];
    const tones=['#f6dcc8','#efcfb2','#e3b994','#d6a47c','#c58d62','#a96f47','#8e5a38','#70452b'];
    const hair=['#251b16','#3a2418','#5b3a24','#704327','#8a5a34','#a65e39','#b07a46','#d8b071'];
    const outfits=[
        ['#a3cfea','#bec9d8'],['#ffb1a6','#b7c4e2'],['#91d6b0','#c0c5cc'],
        ['#ffcb86','#b7c3d6'],['#ddb7f4','#cbcbe0'],['#8ababa','#d3c2ad']
    ];
    const dresses=[['#c45c85','#f0d8d0'],['#728ebe','#fdf4e2'],['#63aab3','#ffe1bb'],
        ['#9187d7','#f2e7fb'],['#b8504b','#f6dec0'],['#6db687','#fdf4e2']];
    const bodyKeys=new Set(SL.body.map(([key])=>key));
    const choose=(a,rng)=>a[Math.floor(rng()*a.length)];
    const other=(a,prev,rng)=>choose(a.filter(x=>x!==prev),rng);
    const step=n=>Math.round(n*50)/50;

    // Один профіль для пов'язаних рис. Не складаємо крайні значення сусідніх повзунків.
    function features(rng){
        const delta=limit=>step((rng()*2-1)*limit);
        const round=delta(.38),length=delta(.32),lips=delta(.26);
        return {face_fat:round,face_long:step(-round*.6+delta(.1)),cheeks:step(round*.6+delta(.12)),
            cheekbones:delta(.26),chin:delta(.24),jaw:delta(.26),chin_width:delta(.18),
            nose_length:length,nose_size:step(length*.5+delta(.1)),nose_width:delta(.26),nose_tip:delta(.22),
            lips_upper:lips,lips_lower:step(lips*.7+delta(.12)),mouth_width:delta(.2),mouth_corners:step(rng()*.2),
            eyes_size:delta(.18),eyes_angle:delta(.16),brows:delta(.2)};
    }
    // Змінюємо лише копію чернетки. Вік, ім'я, аксесуари та закріплені частини зберігаються.
    function roll(source,part='all',locks={},rng=Math.random){
        const s=JSON.parse(JSON.stringify(source)),child=s.base==='elina',female=['resident','lina'].includes(s.base);
        const change=k=>!locks[k]&&(part==='all'||part===k);
        if(change('face')){
            // Найсвітліший тон на цих атласах виглядає крейдяним, а на темному атласі mark світлі тони вибілюють губи.
            s.skin=other(tones.slice(s.base==='mark'?4:1),s.skin,rng);
            s.eyeColor=other(eyes,s.eyeColor,rng);
            if(!child){
                for(const k in s.shape)if(!bodyKeys.has(k))delete s.shape[k];
                Object.assign(s.shape,features(rng));
                s.makeup=clean({base:s.base,makeup:female?{lip:.12,blush:.08}:null}).makeup;
            }
            s.shape.smile=step(.08+rng()*.34);
            s.shape.browLift=step(rng()*.16);
        }
        if(change('body')){
            const low=child?110:female?156:167;
            const height=low+Math.floor(rng()*21);
            s.height=(height===Math.round(100*s.height)?low+(height-low+1)%21:height)/100;
            if(!child){
                s.shape.weight=step(rng()*.68-.32);
                s.shape.muscle=step(rng()*.54-.22);
                if(female)s.shape.bust=step(rng()*.32-.16);
            }
        }
        if(change('hair')){
            s.hairColor=other(hair,s.hairColor,rng);
            if(!child)s.hairStyle=other(female?[-1,6,7,8,9,11,12,14,15,16,19,24,27,30,33,34,35]:[-1,0,1,2,3,4,5,18],s.hairStyle,rng);
        }
        if(change('cloth')){
            if(child){
                // Фіксований сценічний костюм не має палітри сукні.
                const jacket=s.costume!=='rumi';
                s.veil=rng()<.25;
                [s.cloth,s.trim]=choose(dresses.filter(([c])=>c!==s.cloth),rng);
                if(jacket&&rng()<.3)s.costume='rumi';
                else delete s.costume;
            }else{
                const [top,pants]=choose(outfits.filter(([c])=>c!==s.cloth),rng);
                const suits=female?['female_casualsuit01','female_casualsuit02']:['male_casualsuit01','male_casualsuit02','male_casualsuit04','male_casualsuit05'];
                const prev=s.outfit||{},kit=other([...suits,'knit',...(female?['dress']:[])],prev.suit||(prev.dress?'dress':prev.top?'knit':''),rng);
                const o={suit:null,dress:null,top:null,bottom:null,shoes:'punkduck_tennis_shoes',
                    glasses:prev.glasses||null,hat:prev.hat||null,tint:{}};
                for(const k of [o.hat,o.glasses])if(k&&prev.tint?.[k])o.tint[k]=prev.tint[k];
                if(kit==='knit'){
                    o.top='mindfront_knitted_sweater_01';o.bottom='elvs_jeans_straight_leg';
                    o.tint[o.bottom]=pants;
                }else if(kit==='dress'){
                    o.dress='toigo_shift_dress';o.shoes='toigo_ballet_flats';
                }else o.suit=kit;
                o.tint[o.suit||o.top||o.dress]=top;
                s.cloth=top;s.outfit=o;
            }
        }
        return s;
    }

    // Ідентичність залежить лише від постійного ключа, незалежно від дня й порядку завантаження.
    function citizen(source,key,child=false){
        if(!source||source.base==='elina')return source;
        let seed=2166136261;
        for(const c of key)seed=Math.imul(seed^c.charCodeAt(0),16777619);
        const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        const shape={...source.shape};
        for(const [k,v] of Object.entries(features(rng)))shape[k]=step((shape[k]||0)*.5+v*.9);
        if(child){
            shape.cheeks=step(.2+rng()*.14);shape.face_long=-.22;shape.chin=-.16;
            shape.eyes_size=step(.1+rng()*.1);shape.muscle=0;shape.bust=0;
        }
        return {...source,shape,eyeColor:choose(eyes,rng),...(child?{makeup:{}}:{})};
    }
    function mine(){try{return clean(JSON.parse(localStorage.getItem(KEY)||'null'));}catch{return null;}}
    function save(s){try{localStorage.setItem(KEY,JSON.stringify(clean(s)));}catch{}}
    // Во сколько раз житель выше или ниже обычного роста своей модели.
    const ratio=s=>s.height/BASES[s.base];
    // Готовые жители для экрана «За кого играть?» (те же, что в редакторе). Портреты: models/look-<номер>.jpg.
    const presets=[{"name": "Катя", "base": "resident", "height": 1.62, "shape": {"weight": -0.3, "nose_tip": 0.6, "lips_upper": 0.5, "eyes_size": 0.5, "cheeks": 0.3}, "skin": "#efcfb2", "hairStyle": 11, "hairColor": "#8c3b1e", "cloth": "#3a8a5a", "makeup": {"lip": 0.6, "lipColor": "#d8506a", "blush": 0.6, "blushColor": "#f09aa0", "shadow": 0, "shadowColor": "#8a5a9a", "liner": 0}, "glasses": -1, "hat": -1, "earrings": -1, "outfit": {"dress": "toigo_halter_dress_knee_length", "shoes": "toigo_ballet_flats", "tint": {}}}, {"name": "Света", "base": "lina", "height": 1.7, "shape": {"weight": 0.45, "bust": 0.4, "lips_lower": 0.6, "face_fat": 0.3, "nose_size": -0.3}, "skin": "#e3b994", "hairStyle": 35, "hairColor": "#5b3a24", "cloth": "#8a2a3a", "makeup": {"lip": 0.85, "lipColor": "#8a2440", "blush": 0, "blushColor": "#e8807a", "shadow": 0.7, "shadowColor": "#6a5040", "liner": 0.8}, "glasses": -1, "hat": -1, "earrings": -1, "outfit": {"top": "toigo_basic_tucked_t-shirt", "bottom": "punkduck_female_tight_jeans", "shoes": "punkduck_tennis_shoes", "tint": {"toigo_basic_tucked_t-shirt": "#d8a0a0"}}}, {"name": "Дима", "base": "mark", "height": 1.8, "shape": {"weight": 1, "face_fat": 0.6, "cheeks": 0.6, "nose_size": 0.3}, "skin": "#c58d62", "hairStyle": 4, "hairColor": "#16110e", "cloth": "#3a8a5a", "makeup": {"lip": 0, "lipColor": "#b0304a", "blush": 0, "blushColor": "#e8807a", "shadow": 0, "shadowColor": "#8a5a9a", "liner": 0}, "glasses": -1, "hat": -1, "earrings": -1, "outfit": {"suit": "male_casualsuit01", "shoes": "shoes01", "tint": {}}}, {"name": "Артём", "base": "ilya", "height": 1.88, "shape": {"muscle": 1, "weight": 0.2, "jaw": 0.7, "chin": 0.4, "nose_hump": 0.7, "nose_size": 0.3}, "skin": "#d6a47c", "hairStyle": 3, "hairColor": "#3a2418", "cloth": "#2a2a2e", "makeup": {"lip": 0, "lipColor": "#b0304a", "blush": 0, "blushColor": "#e8807a", "shadow": 0, "shadowColor": "#8a5a9a", "liner": 0}, "glasses": -1, "hat": -1, "earrings": -1, "outfit": {"top": "toigo_fisherman_sweater", "bottom": "cortu_cargo_pants", "shoes": "toigo_ankle_boots_male", "tint": {}}}, {"name": "Зарина", "base": "lina", "height": 1.66, "shape": {"lips_upper": 0.8, "lips_lower": 0.8, "nose_width": 0.5, "cheekbones": 0.6, "eyes_size": 0.4}, "skin": "#70452b", "hairStyle": 16, "hairColor": "#16110e", "cloth": "#d8a23a", "makeup": {"lip": 0.5, "lipColor": "#8a3a48", "blush": 0, "blushColor": "#e8807a", "shadow": 0.6, "shadowColor": "#d0a050", "liner": 0.6}, "glasses": -1, "hat": -1, "earrings": 13, "outfit": {"dress": "toigo_dress_with_tiered_skirt", "shoes": "toigo_flats", "tint": {}}}, {"name": "Олег", "base": "ilya", "height": 1.76, "shape": {"weight": 0.8, "face_fat": 0.5, "nose_length": 0.4, "brows": -0.4}, "skin": "#efcfb2", "hairStyle": 4, "hairColor": "#9a9aa0", "cloth": "#7a8a9a", "makeup": {"lip": 0, "lipColor": "#b0304a", "blush": 0, "blushColor": "#e8807a", "shadow": 0, "shadowColor": "#8a5a9a", "liner": 0}, "glasses": 2, "hat": -1, "earrings": -1, "outfit": {"suit": "male_casualsuit05", "shoes": "shoes03", "tint": {}}}, {"name": "Ника", "base": "resident", "height": 1.68, "shape": {"weight": 0.15, "nose_tip": 0.3, "mouth_corners": 0.6, "cupid": 0.6}, "skin": "#8e5a38", "hairStyle": 33, "hairColor": "#3a2418", "cloth": "#e07a3a", "makeup": {"lip": 0.6, "lipColor": "#c86048", "blush": 0.5, "blushColor": "#d8705a", "shadow": 0.5, "shadowColor": "#b08060", "liner": 0}, "glasses": -1, "hat": -1, "earrings": -1, "outfit": {"top": "elvs_ruffle_sleeve_peasant_blouse_1", "bottom": "elvs_jeans_bootcut", "shoes": "dressupdoc_sandals1", "tint": {}}}, {"name": "Ваня", "base": "mark", "height": 1.72, "shape": {"weight": -0.6, "muscle": -0.3, "nose_tip": 0.5, "face_long": 0.4}, "skin": "#efcfb2", "hairStyle": 28, "hairColor": "#a8532c", "cloth": "#2f5d9e", "makeup": {"lip": 0, "lipColor": "#b0304a", "blush": 0, "blushColor": "#e8807a", "shadow": 0, "shadowColor": "#8a5a9a", "liner": 0}, "glasses": -1, "hat": -1, "earrings": -1, "outfit": {"top": "elvs_hooded_sweat_jacket1", "bottom": "punkduck_male_classic_jeans", "shoes": "punkduck_running_shoes_01", "tint": {}}}];
    return {clean,roll,citizen,eyes,apply,applyShape,mine,save,modelPath,ratio,outfitSpec,BASES,presets,emiliaName,legacyGuest};
})();
