'use strict';

// Сумісні зі звичайними збереженнями. Комплект не додає окремого
// стану персонажа й не змінює каталог випадкової зовнішності.
const OutfitSets=(()=>{
    const uniform='toigo_wool_pants',oxfords='mindfront_shoes_oxford_male';
    const workBoots='mindfront_shoes_biker_boots_male';
    const sets=[
        ['school','Школа',{top:'school_shirt',bottom:uniform,shoes:oxfords},
            ['#a1c8e9','#f3e8d6','#cdbce7']],
        ['sport','Спорт',{top:'sport_shirt',bottom:'sport_pants',shoes:'punkduck_running_shoes_01'},
            ['#cf3848','#2a83ce','#189477']],
        ['party','Свято',{suit:'party_suit',shoes:oxfords},
            ['#802d49','#293c66','#29615c']],
        ['rain','Дощ',{top:'rain_jacket',bottom:uniform,shoes:'rain_boots',hat:'rain_hat'},
            ['#f4b82c','#2389ad','#c74633']],
        ['beach','Літо й пляж',{top:'beach_shirt',bottom:'mindfront_male_swimming_trunks_01',shoes:'elvs_male_flip_flop_sandals1',hat:'mindfront_fishing_hat_01'},
            ['#16aeb7','#f58256','#4f73be']],
        ['sleep','Піжама',{top:'sleep_shirt',bottom:'sleep_pants',shoes:'sleep_shoes'},
            ['#9e8bcb','#75adcc','#dd8b90']],
        ['farm','Ферма',{suit:'farm_suit',shoes:workBoots,hat:'field_hat'},
            ['#3e6591','#717a46','#a56540']],
        ['garage','Механік',{top:'garage_shirt',bottom:'garage_pants',shoes:workBoots,hat:'garage_cap'},
            ['#344d68','#596257','#77403c']],
        ['chef','Кухар',{top:'chef_shirt',bottom:uniform,shoes:'punkduck_tennis_shoes',hat:'chef_cap'},
            ['#f8f4ec','#34404b','#822c3c']],
        ['doctor','Лікар',{top:'doctor_shirt',bottom:'doctor_pants',shoes:'punkduck_tennis_shoes'},
            ['#309c98','#557bc0','#9973b8']]
    ].map(([id,label,items,colors])=>({id,label,items,colors}));
    function outfit(set,index,glasses=null){
        const color=set.colors[index],o={...set.items,glasses,tint:{}};
        for(const slug of Object.values(set.items)){
            if(slug.startsWith(set.id+'_'))o.tint[slug]=color;
        }
        return o;
    }
    function selected(set,o){
        if(!o||!['suit','dress','top','bottom','hat','shoes'].every(k=>(o[k]||null)===(set.items[k]||null)))return -1;
        return set.colors.findIndex((_,i)=>{
            const {tint}=outfit(set,i);
            return Object.values(set.items).every(k=>o.tint?.[k]===tint[k]);
        });
    }
    return {sets,outfit,selected};
})();
