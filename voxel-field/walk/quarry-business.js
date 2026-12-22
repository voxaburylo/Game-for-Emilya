'use strict';

// Prices are in family coins. Material stays in integer millilitres up to the sale.
function quarryPrices(site){
    const rock=site.id==='stone';
    // Цены материала — GameBalance.quarry (prices.js); без него те же числа.
    const sale=globalThis.GameBalance?.quarry?.[rock?'stone':'sand']||
        (rock?{bag:3,hired:1,clean:40,packed:48,load:56}:{bag:2,hired:1,clean:28,packed:34,load:40});
    return {...sale,land:rock?90:60,prices:rock?[54,156,234,340,470]:[36,108,168,240,320]};
}
function quarryDeed(earth,site){
    const k='pit_'+site.id;
    if(earth.family[k]===1||quarryEstablished(quarryRecord(quarryJob(site).key)))return false;
    const prev=earth.family[k];
    earth.family[k]=1;
    if(earth.pay(quarryPrices(site).land))return true;
    if(prev===undefined)delete earth.family[k];else earth.family[k]=prev;
    return false;
}
function quarryRecord(key){
    try{return JSON.parse(localStorage.getItem(key)||'null')?.shift;}catch{return null;}
}
function quarryEstablished(s){
    return s?.business?s.business.owned===true:!!(s?.fleet?.jcb?.owned||s?.delivered||s?.blade?.carry);
}
function quarryBusiness(job,earth){
    const {site,state:s}=job,price=quarryPrices(site),rock=site.id==='stone';
    const landKey='pit_'+site.id;
    let deed=false;
    try{deed=JSON.parse(localStorage.getItem('riverside.walk.earth.v1'))?.family?.[landKey]===1;}catch{}
    const before=job.status();
    if(!s.business){
        const old=job.legacy;
        const paid=Math.round(s.delivered/1e6-before.progress);
        const remaining=Math.max(0,paid-s.port-s.mill);
        // Old jobs paid on receipt. Preserve that claim, discount the advance on
        // the remaining stock once, and leave the original trip and cargo intact.
        s.business={version:1,owned:deed||old,stage:old?1+before.level:0,cash:0,
            payout:old?before.earned+job.bonus()+job.freight():0,sold:0,cleanSold:0,packedSold:0,orders:0,
            prepaid:remaining*10,advance:paid?Math.round(before.earned*remaining/paid)+job.waiting()*2:0};
    }
    const b=s.business;
    s.fleet.jcb.owned=b.stage>=1;
    if(deed)b.owned=true;
    const upgrades=[
        ['loader','Екскаватор-навантажувач','Ківш до 1 м³ · як 40 повних лопат'],
        [rock?'tools':'water',rock?'Дробарка':'Мийка піску',(rock?'Сортування':'Промивання')+' · ₵ '+price.clean+' за м³'],
        ['bag','Стрічка та фасування','Пакувати партії · ₵ '+price.packed+' за м³'],
        ['trailer','Бункер і самоскид','Власні рейси · від ₵ '+(price.load+3)+' за м³'],
        ['trailer','Збільшений кузов','До 6 м³ за рейс замість 4 м³']
    ];
    function next(){
        if(!b.owned)return {stage:-1,pic:'house',name:'Купити кар’єр',cost:price.land,detail:'Краща ціна та власна техніка'};
        if(b.stage>=upgrades.length)return null;
        const [pic,name,detail]=upgrades[b.stage];
        return {stage:b.stage,pic,name,detail,cost:price.prices[b.stage]};
    }
    const raw=()=>s.delivered-b.sold*100000;
    const clean=()=>s.line[0]-s.line[1]-b.cleanSold;
    const packed=()=>s.line[1]-s.line[2]-b.packedSold;
    const stock=()=>[Math.floor(raw()/100000)-10*s.line[0],clean(),packed()];
    const rates=()=>[b.owned?price.bag:price.hired,price.clean,price.packed];
    // One contract at a time. Players can always sell loose material instead.
    function order(){
        const i=b.orders%3;
        const kind=b.stage>=3&&i===2?2:b.stage>=2&&i!==0?1:0;
        const title=kind===2?'Будівельний магазин':kind===1?(rock?'Дорожня служба':'Майстерня скла'):
            (rock?['Садові доріжки','Ремонт двору','Паркінг']:['Пісочниця','Садівники','Волейбольний майданчик'])[i];
        const units=kind?1+Number(b.stage>=4&&i===2):[3,5,8][i]*(b.stage?2:1);
        return {title,kind,units,bonus:Math.ceil(rates()[kind]*units*.25)};
    }
    function offer(kind,contract=false){
        if(![0,1,2].includes(kind))return null;
        const o=order(),count=stock()[kind];
        const units=contract?o.units:count;
        if(!Number.isSafeInteger(count)||count<1||units>count||contract&&o.kind!==kind)return null;
        const bags=units*(kind?10:1);
        return {units,bags,pay:job.quoteSale(bags,Math.floor(units*rates()[kind])+(contract?o.bonus:0))};
    }
    // One durable save for both sides of every transaction. Keep the live fleet
    // and blade objects by reference when rolling back a failed write.
    function commit(change){
        const previous={...b},line=s.line.slice();
        change();
        s.fleet.jcb.owned=b.stage>=1;
        if(earth.save())return true;
        Object.assign(b,previous);s.fleet.jcb.owned=b.stage>=1;s.line=line;return false;
    }
    function buy(stage){
        const item=next();
        if(!item||item.stage!==stage||item.cost>b.cash)return false;
        return commit(()=>{b.cash-=item.cost;if(b.owned)b.stage++;else b.owned=true;});
    }
    function sell(kind,contract=false){
        const deal=offer(kind,contract);
        if(!deal)return false;
        return commit(()=>{
            if(kind===0)b.sold+=deal.units;
            if(kind===1)b.cleanSold+=deal.units;
            if(kind===2)b.packedSold+=deal.units;
            if(contract)b.orders++;
            job.credit(deal.bags,deal.pay);
        });
    }
    function transfer(){
        if(!b.cash)return false;
        return commit(()=>{b.payout+=b.cash;b.cash=0;});
    }
    function process(step){
        if(!job.available(step))return 0;
        let count=0;
        return commit(()=>{count=job.process(step);})?count:0;
    }
    // Each stroke takes actual material out of the same terrain grid as the loader.
    function dig(x,z,h){
        if(![x,z,h].every(Number.isFinite)||!job.workable(x,z)||job.dock(x,z))return 0;
        const {cut}=earth.backhoeCut({x,z,yaw:0,width:.46,edge:h-.32,travel:.15,capacity:.025});
        if(cut>0){job.receive(cut);earth.bladeCommit(false);}
        return cut;
    }
    return {b,price,next,order,offer,buy,sell,stock,transfer,process,dig,
        rawML:()=>raw()-s.line[0]*1e6,product:rock?['Щебінь','Сортований','У мішках']:['Пісок','Митий пісок','У мішках']};
}
