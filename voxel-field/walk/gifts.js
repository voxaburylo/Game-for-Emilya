'use strict';
// Подарки (22.12.2026): вещи для дома, которые игра дарит, — из сундука дня (quests.js)
// и за собранную страницу альбома (album.js). Подарок ждёт, сколько угодно, пока его не поставят.
// Ставится бесплатно (furniture.js), монет за него не вернут, а если убрать —
// он снова ложится в подарки, поэтому потерять его нельзя.
const createGifts=store=>{
    let list={};
    const read=()=>{
        let saved=null;try{saved=store.load();}catch{}
        list={};
        for(const [id,n] of Object.entries(saved&&typeof saved==='object'?saved:{}))if(Number.isInteger(n)&&n>0)list[id]=n;
    };
    read();
    const changed=()=>{try{store.save(list);}catch{}store.changed?.();};
    return {
        has:id=>!!list[id],
        list:()=>Object.keys(list),
        count:id=>list[id]||0,
        add(id){if(!id)return;list[id]=(list[id]||0)+1;changed();},
        take(id){if(!list[id])return false;if(!--list[id])delete list[id];changed();return true;},
        picture:id=>'icons/furniture/'+id+'.webp'
    };
};
// Чем дарит сундук: за каждый полный круг из семи — следующая вещь, потом сначала.
const chestGifts=['toy_box','Rockingchair_01','wild_feeder','vintage_oil_lamp','pet_bed','ornate_mirror_01',
    'side_table_01','vintage_grandfather_clock_01','GreenChair_01','painted_wooden_bench','Ottoman_01','coffee_table_round_01'];

if(typeof window!=='undefined'&&typeof document!=='undefined'){
    const key='riverside.walk.gifts.v1';
    globalThis.WalkGifts=createGifts({
        load:()=>JSON.parse(localStorage.getItem(key)||'null'),
        save:list=>localStorage.setItem(key,JSON.stringify(list)),
        changed:()=>dispatchEvent(new CustomEvent('walk-gifts'))
    });
}
if(typeof module!=='undefined')module.exports={createGifts,chestGifts};
