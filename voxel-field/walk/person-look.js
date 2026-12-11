'use strict';
// Внешность жителя из редактора (people.html): хранится в браузере и передаётся другим игрокам.
if(typeof Assets==='undefined')var Assets={need:name=>Promise.resolve(name)};
const SL={
 body:[['height','Рост',1.50,1.95,.01,'ниже','выше'],['weight','Полнота',-1,1,.02,'худее','полнее',1.35],['muscle','Мышцы',-1,1,.02,'мягче','рельефнее'],['bust','Грудь',-1,1,.02,'меньше','больше',1,'girl']],
 face:[['face_fat','Округлость лица',-1,1,.02,'худое','круглое'],['face_long','Длина лица',-1,1,.02,'короче','длиннее'],['cheeks','Щёки',-1,1,.02,'впалые','пухлые',1.3],['cheekbones','Скулы',-1,1,.02,'мягкие','высокие',1.3],['chin','Подбородок',-1,1,.02,'скошен','вперёд',1.3],['chin_width','Ширина подбородка',-1,1,.02,'узкий','широкий',1.3],['jaw','Челюсть',-1,1,.02,'мягкая','широкая',1.3]],
 nose:[['nose_size','Размер',-1,1,.02,'меньше','больше',1.3],['nose_width','Ширина',-1,1,.02,'уже','шире',1.3],['nose_length','Длина',-1,1,.02,'короче','длиннее',1.3],['nose_tip','Кончик',-1,1,.02,'вниз','курносый',1.4],['nose_hump','Горбинка',-1,1,.02,'прямой','с горбинкой',1.4],['nose_nostrils','Ноздри',-1,1,.02,'узкие','широкие',1.3],['nose_depth','Выступает',-1,1,.02,'плоский','вперёд',1.3]],
 lips:[['lips_upper','Верхняя губа',-1,1,.02,'тоньше','пухлее',1.4],['lips_lower','Нижняя губа',-1,1,.02,'тоньше','пухлее',1.4],['mouth_width','Ширина рта',-1,1,.02,'уже','шире',1.3],['mouth_corners','Уголки рта',-1,1,.02,'грустные','весёлые',1.4],['cupid','Изгиб губ',-1,1,.02,'ровный','чёткий',1.4]],
 eyes:[['eyes_size','Размер глаз',-1,1,.02,'меньше','больше',1.8],['eyes_angle','Наклон глаз',-1,1,.02,'вниз','вверх',1.6],['brows','Брови',-1,1,.02,'ниже','выше',1.4]]
};
const PersonLook=(()=>{
    const KEY='riverside.look';
    const BASES={resident:1.66,lina:1.68,mark:1.82,ilya:1.78};
    const scale={};for(const d of Object.values(SL).flat())scale[d[0]]=d[7]||1;
    const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:null;
    const num=(v,lo,hi,def)=>Number.isFinite(+v)&&v!==null&&v!==''?Math.min(hi,Math.max(lo,+v)):def;
    const int=(v,hi)=>Number.isInteger(v)&&v>=-1&&v<=hi?v:-1;
    const slug=v=>typeof v==='string'&&/^[a-z0-9_\-]{1,64}$/i.test(v)?v:null;
    // Внешность могла прийти от другого игрока: оставляем только понятные числа, цвета и имена вещей.
    function clean(s){
        if(!s||typeof s!=='object'||!BASES[s.base])return null;
        const shape={};
        if(s.shape&&typeof s.shape==='object')for(const [k,v] of Object.entries(s.shape).slice(0,60))if(scale[k]&&k!=='height'){const n=num(v,-1,1,0);if(n)shape[k]=n;}
        const m=s.makeup||{};
        const makeup={lip:num(m.lip,0,1,0),lipColor:color(m.lipColor)||'#b0304a',blush:num(m.blush,0,1,0),blushColor:color(m.blushColor)||'#e8807a',
            shadow:num(m.shadow,0,1,0),shadowColor:color(m.shadowColor)||'#8a5a9a',liner:num(m.liner,0,1,0)};
        let outfit=null;
        if(s.outfit&&typeof s.outfit==='object'){
            outfit={tint:{}};
            for(const k of ['suit','top','bottom','dress','shoes','glasses','hat'])outfit[k]=slug(s.outfit[k]);
            if(s.outfit.tint&&typeof s.outfit.tint==='object')for(const [k,v] of Object.entries(s.outfit.tint).slice(0,10))if(slug(k)&&color(v))outfit.tint[k]=v;
        }
        return {name:String(s.name||'').replace(/[\u0000-\u001f<>&"'`]/g,'').trim().slice(0,16),base:s.base,height:num(s.height,1.4,2.1,BASES[s.base]),shape,
            skin:color(s.skin),hairStyle:int(s.hairStyle,500),hairColor:color(s.hairColor),cloth:color(s.cloth),makeup,
            glasses:int(s.glasses,500),hat:int(s.hat,500),earrings:int(s.earrings,500),outfit};
    }
    function outfitSpec(o){
        if(!o)return {};
        const mh=(o.dress?[o.dress]:o.suit?[o.suit]:[o.top,o.bottom]).concat([o.shoes,o.glasses,o.hat]).filter(Boolean);
        const tint={};for(const k of mh)if(o.tint?.[k])tint[k]=o.tint[k];
        return {mh,tint};
    }
    async function apply(p,s){
        for(const n of p.names)p.set(n,0);
        for(const [k,v] of Object.entries(s.shape))p.set(k,v*(scale[k]||1));
        s.skin?p.skinTone(s.skin):p.resetSkin();
        p.hair(s.hairColor);p.cloth(s.cloth);
        p.makeup({...s.makeup});
        await p.wardrobe({hair:s.hairStyle,hat:s.hat,glasses:s.glasses,ears:s.earrings});
        await p.dress(outfitSpec(s.outfit));
    }
    function mine(){try{return clean(JSON.parse(localStorage.getItem(KEY)||'null'));}catch{return null;}}
    function save(s){try{localStorage.setItem(KEY,JSON.stringify(clean(s)));}catch{}}
    // Во сколько раз житель выше или ниже обычного роста своей модели.
    const ratio=s=>s.height/BASES[s.base];
    return {clean,apply,mine,save,ratio,outfitSpec,BASES};
})();
