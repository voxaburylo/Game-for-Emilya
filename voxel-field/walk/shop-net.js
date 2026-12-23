'use strict';

// Лавки игроков на сервере (supabase/biz-shops.sql), чтобы их видели все в комнате.
// Только разговор с базой; что рисовать и как торговать — в land.js.
// Без аккаунта или без таблицы на сервере on() === false, и лавки живут на устройстве, как раньше.
function createShopNet({room}={}){
    const acc=typeof Account!=='undefined'?Account:null;
    if(!room){
        const params=new URLSearchParams(location.search);
        room=globalThis.HomeHood?.shops||(params.get('room')||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';
    }
    let missing=false;  // таблицы на сервере нет (SQL не вставлен)
    const on=()=>!missing&&!!(acc?.client&&acc.signedIn&&acc.id);
    const noTable=e=>e&&(e.code==='PGRST202'||e.code==='42883'||e.code==='42P01'||/does not exist|schema cache|Could not find the function/i.test(e.message||''));
    async function call(fn,args){
        if(!on())throw new Error('no account');
        const {data,error}=await acc.client.rpc(fn,{p_room:room,...args});
        if(noTable(error)){missing=true;console.warn('shop-net: shops stay on this device',error.message);throw new Error('no table');}
        if(error)throw new Error(error.message||'нет связи');
        return data;
    }
    // Ник и товары приходят из чужих игр: оставляем только простой короткий текст и целые числа.
    const safeNick=t=>String(t||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||'?';
    const counts=(o,max)=>{
        const out={};
        if(o&&typeof o==='object'&&!Array.isArray(o))for(const [k,v] of Object.entries(o))
            if(/^[A-Za-z]{1,30}$/.test(k)&&Number.isSafeInteger(v)&&v>0)out[k]=Math.min(max,v);
        return out;
    };
    const clean=r=>r&&typeof r.lot==='string'?{lot:r.lot,owner:String(r.owner||''),nick:safeNick(r.nick),
        kind:['veg','fish','food'].includes(r.kind)?r.kind:null,level:Math.max(0,Math.min(2,r.level|0)),
        stock:counts(r.stock,80),prices:counts(r.prices,500),till:Math.max(0,r.till|0),sold:Math.max(0,r.sold|0)}:null;
    return {
        room,on,get me(){return acc?.id||null;},
        // null — не получилось (нет связи или таблицы): тогда ничего не меняем.
        async list(){try{return (await call('biz_shop_list',{})||[]).map(clean).filter(Boolean);}catch{return null;}},
        claim:lot=>call('biz_shop_claim',{p_lot:lot}).then(Boolean),
        open:(lot,kind,level)=>call('biz_shop_open',{p_lot:lot,p_kind:kind,p_level:level|0}).then(clean),
        stock:(lot,item,delta,price)=>call('biz_shop_stock',{p_lot:lot,p_item:item,p_delta:delta|0,p_price:price|0}).then(clean),
        take:lot=>call('biz_shop_take',{p_lot:lot}).then(r=>({n:Math.max(0,r?.n|0),serverPaid:r?.server_paid===true})),
        buy:(lot,item,price)=>call('biz_shop_buy',{p_lot:lot,p_item:item,p_price:price|0})
            .then(r=>({price:Math.max(0,r?.price|0),serverPaid:r?.server_paid===true,shop:clean(r?.shop)})),
    };
}
