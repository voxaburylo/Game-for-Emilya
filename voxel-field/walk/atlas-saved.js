'use strict';

// В 2D ферма, плодовый сад и торговля не запускаются. Читаем их объекты
// по запросу открытой карты, не загружая модели и не изменяя сохранения.
function savedAtlasSources(world){
    function stored(key,decode){
        let previous,value;
        return ()=>{
            let raw=null;
            try{raw=localStorage.getItem(key);}catch{}
            if(raw!==previous){
                let data=null;
                try{data=JSON.parse(raw);}catch{}
                value=decode(data);
                previous=raw;
            }
            return value;
        };
    }
    const list=items=>Array.isArray(items)?items:[];
    const cell=p=>Number.isSafeInteger(p?.x)&&Number.isSafeInteger(p.z);
    const farm=stored('riverside.walk.farm.v1',data=>{
        const coops=list(data?.coops).filter(cell).map(({x,z,yaw})=>({x,z,yaw:Number.isInteger(yaw)?yaw&3:0}));
        const fences=new Map();
        for(const f of list(data?.fences)){
            if(!cell(f)||(f.axis!=='x'&&f.axis!=='z'))continue;
            fences.set(wallKey(f.x,f.z,f.axis),f);
        }
        return {coops,fences};
    });
    const trees=stored('riverside.walk.orchard.v1',data=>list(data).filter(t=>
        Number.isFinite(t?.x)&&Number.isFinite(t.z)&&typeof t.kind==='string'&&Object.hasOwn(orchardKinds,t.kind)));
    const shops=landRules.shops;
    const estate=stored('riverside.walk.land.v1',data=>{
        const wanted=new Set(list(data?.owned).filter(id=>{
            if(typeof id!=='string')return false;
            const kind=data.shops?.[id]?.kind;
            return typeof kind==='string'&&Object.hasOwn(shops,kind);
        }));
        const business=[];
        if(wanted.size)for(const lot of businessLots(world,(x,z)=>surveyHeight(world,x,z),wanted))
            if(wanted.has(lot.id))business.push({...lot,shop:data.shops[lot.id]});
        return {business};
    });
    return {
        farm:{get coops(){return farm().coops;},get fences(){return farm().fences;}},
        orchard:{get trees(){return trees();}},
        estate:{lots:estate},shops,piers:fishingPierLayout(world)
    };
}
