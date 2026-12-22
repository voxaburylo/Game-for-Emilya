'use strict';

// Концы существующих грунтовок. Участки жителей и их права не меняются.
const quarrySites=[
    {id:'sand',name:'Песчаный карьер',place:'Берег притока',x:-128,z:168,product:'Песок',rate:8,density:1550},
    {id:'stone',name:'Каменный карьер',place:'Горный перевал',x:63,z:-120,product:'Щебень',rate:12,density:2050}
];
const quarryRoutes=[
    {id:'mill',name:'Бетонный завод',rate:3,length:110},
    {id:'port',name:'Речной причал',rate:5,length:185}
];
function quarryJob(site){
    const key='riverside.quarry.'+site.id+'.v1';
    const steps=[1,2,3],facilities=['Приёмка','Грохот','Конвейер','Отгрузка'];
    const state={delivered:0,remainder:0,line:[0,0,0],lights:false,mill:0,port:0,trip:null,blade:{},fleet:{drive:'jcb',jcb:{owned:true,x:0,z:-3,yaw:0}}};
    let legacy=false;
    function restore(data){
        if(!data)return;
        if(Number.isSafeInteger(data.delivered)&&data.delivered>=0)state.delivered=data.delivered;
        if(Number.isFinite(data.remainder)&&Math.abs(data.remainder)<=.5)state.remainder=data.remainder;
        state.lights=data.lights===true;
        let limit=Math.floor(state.delivered/1e6);
        const b=data.business;
        if(b?.version===1){
            const integer=(value,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>0?Math.min(max,value):0;
            state.business={version:1,owned:b.owned===true,stage:b.owned===true?integer(b.stage,5):0,
                cash:integer(b.cash),payout:integer(b.payout),sold:integer(b.sold,Math.floor(state.delivered/100000)),
                cleanSold:integer(b.cleanSold),packedSold:integer(b.packedSold),orders:integer(b.orders),prepaid:integer(b.prepaid),advance:integer(b.advance)};
            limit=Math.floor((state.delivered-state.business.sold*100000)/1e6);
        }else legacy=!!(data.fleet?.jcb?.owned||data.delivered||data.blade?.carry);
        const level=status().level;
        for(let i=0;i<3;i++){
            if(i===1&&state.business){
                state.business.cleanSold=Math.min(limit,state.business.cleanSold);
                limit-=state.business.cleanSold;
            }
            if(i===2&&state.business){
                state.business.packedSold=Math.min(limit,state.business.packedSold);
                limit-=state.business.packedSold;
            }
            const v=data.line?.[i];
            limit=state.line[i]=i<level&&Number.isSafeInteger(v)&&v>=0?Math.min(limit,v):0;
        }
        for(const r of quarryRoutes){
            const value=data[r.id];
            state[r.id]=Number.isSafeInteger(value)&&value>0?Math.min(limit,value):0;
            limit-=state[r.id];
        }
        const t=data.trip;
        if(t&&depart(t.id)){
            const trip=state.trip;
            trip.weighed=t.weighed===true;
            trip.cargo=Number.isInteger(t.cargo)&&t.cargo>0?Math.min(trip.cargo,t.cargo):trip.cargo;
            trip.m=Number.isFinite(t.m)?Math.max(0,Math.min(trip.weighed?route().length:18,t.m)):0;
            trip.lane=Number.isFinite(t.lane)?Math.max(-1.6,Math.min(1.6,t.lane)):0;
        }
        if(data.blade&&typeof data.blade==='object')state.blade=data.blade;
        if(data.fleet?.jcb?.owned&&[data.fleet.jcb.x,data.fleet.jcb.z,data.fleet.jcb.yaw].every(Number.isFinite))state.fleet=data.fleet;
    }
    // Учёт в миллилитрах. Перед выгрузкой в приёмник грунт уже в ковше.
    // Оплата только за сданные партии. Одна порция может перейти на следующий заказ.
    function status(ml=state.delivered){
        if(state.business){
            const b=state.business,level=Math.min(3,Math.max(0,b.stage-1));
            return {level,done:b.orders,earned:b.cash,building:facilities[level],next:facilities[level+1]};
        }
        let done=0,earned=0;
        for(const volume of steps){
            if(ml<volume*1e6)break;
            ml-=volume*1e6;earned+=volume*(site.rate+done*2);done++;
        }
        if(done===steps.length){
            const extra=Math.floor(ml/4e6);
            ml-=extra*4e6;earned+=extra*4*(site.rate+6);done+=extra;
        }
        const level=Math.min(done,steps.length),target=steps[level]||4;
        return {done,level,earned,target,progress:ml/1e6,pay:target*(site.rate+level*2),
            building:facilities[level],next:facilities[level+1]};
    }
    function receive(volume,feed=false){
        if(!Number.isFinite(volume)||volume<=0)return;
        // On the blue grate only process newly completed cubic metres.
        // Full batches deliberately left at the green store stay available.
        const waitingBefore=feed?available(1):0;
        const exact=volume*1e6+state.remainder,rounded=Math.round(exact);
        state.remainder=exact-rounded;
        state.delivered+=rounded;
        if(feed){
            const ready=available(1)-waitingBefore;
            if(ready>0){state.line[0]+=ready;job.onWash?.();}
        }
    }
    // Накопительный счётчик целых кубов после каждой операции.
    // Неполный куб остаётся на приёмке до следующей выгрузки.
    function available(step){
        if(!Number.isInteger(step)||step<1||step>status().level)return 0;
        const b=state.business;
        const input=step===1?Math.floor((state.delivered-(b?.sold||0)*100000)/1e6):
            state.line[step-2]-(step===2?b?.cleanSold||0:b?.packedSold||0);
        return input-state.line[step-1];
    }
    function process(step){
        const count=available(step);
        if(count)state.line[step-1]+=count;
        return count;
    }
    function bonus(saved=false){
        if(!saved)return state.line[2]*2;
        try{
            const n=Number(localStorage.getItem(key+'.shipped'));
            const ml=total();
            return ml>=6e6&&Number.isSafeInteger(n)&&n>0?2*Math.min(n,Math.floor(ml/1e6)):0;
        }catch{return 0;}
    }
    // Перевозка — отдельный заказ после отгрузки. Одна машина на площадку.
    const route=(id=state.trip?.id)=>quarryRoutes.find(r=>r.id===id);
    const waiting=()=>state.line[2]-state.mill-state.port;
    const capacity=()=>state.business?.stage===5?6:4;
    function depart(id){
        if(state.trip||!route(id)||waiting()<1)return false;
        state.trip={id,cargo:Math.min(capacity(),waiting()),m:0,lane:0,weighed:false};
        return true;
    }
    function weigh(){
        const t=state.trip;
        if(!t||t.weighed||t.m!==18||Math.abs(t.lane)>1)return false;
        t.weighed=true;
        return true;
    }
    function quoteSale(bags,value){
        const b=state.business;
        // Аванс старых смен мог быть больше нынешней цены: тогда 0, а не минус.
        return Math.max(0,value-(b.prepaid?Math.round(b.advance*Math.min(b.prepaid,bags)/b.prepaid):0));
    }
    function credit(bags,pay){
        const b=state.business;
        if(b.prepaid){
            const n=Math.min(bags,b.prepaid);
            b.advance-=Math.round(b.advance*n/b.prepaid);
            b.prepaid-=n;
        }
        b.cash+=pay;
    }
    function tripPay(id,cargo){
        return state.business?quoteSale(cargo*10,cargo*(quarryPrices(site).load+route(id).rate)):cargo*route(id).rate;
    }
    function deliver(){
        const t=state.trip;
        if(!t?.weighed||t.m!==route().length||Math.abs(t.lane)>1||waiting()<t.cargo)return 0;
        const pay=tripPay(t.id,t.cargo);
        if(state.business)credit(t.cargo*10,pay);
        state[t.id]+=t.cargo;
        state.trip=null;
        return pay;
    }
    function freight(saved=false){
        const sum=quarryRoutes.reduce((s,r)=>s+state[r.id]*r.rate,0);
        if(!saved)return sum;
        try{
            const n=Number(localStorage.getItem(key+'.freight'));
            return Number.isSafeInteger(n)&&n>0?Math.min(n,bonus(true)/2*5):0;
        }catch{return 0;}
    }
    // Отдельные счётчики нужны только старым сменам. У новых касса, товар
    // и накопительная выплата сохраняются одной записью вместе с рельефом.
    let published,shipped,transport;
    function publish(){
        if(state.business)return;
        const pay=freight();
        if(published===state.delivered&&shipped===state.line[2]&&transport===pay)return;
        try{
            localStorage.setItem(key+'.total',String(state.delivered));
            localStorage.setItem(key+'.shipped',String(state.line[2]));
            if(pay||transport)localStorage.setItem(key+'.freight',String(pay));
            transport=pay;
            published=state.delivered;shipped=state.line[2];
        }catch{} // При нехватке места повторим запись при следующем сохранении.
    }
    function total(){
        try{
            const ml=Number(localStorage.getItem(key+'.total'));
            return Number.isSafeInteger(ml)&&ml>0?ml:0;
        }catch{return 0;}
    }
    const feeder=(x,z)=>state.business?.stage>=2&&Math.abs(x-11)<=2.9&&z>=-5&&z<=-1.1;
    const job={feeder,key,state,site,restore,status,receive,publish,total,available,process,bonus,route,waiting,capacity,depart,weigh,deliver,freight,
        get legacy(){return legacy;},quoteSale,credit,tripPay,
        dock:(x,z)=>Math.abs(x)<=5&&z>=-13&&z<=-6||feeder(x,z),
        outlet:(x,z)=>Math.abs(x)<=4.4&&z<=-19.3,
        workable:(x,z)=>Math.abs(x)<=13&&z>=-1&&z<=14};
    return job;
}

// Счётчик оплаченных смен сохраняется в одной записи с семейным кошельком.
// Повторное возвращение и две открытые вкладки не дублируют награду.
function collectQuarryPay(earth){
    let paid=0;
    for(const site of quarrySites){
        const job=quarryJob(site);
        const ml=job.total();
        const b=typeof quarryRecord==='function'?quarryRecord(job.key)?.business:null;
        if(!ml&&!b)continue;
        const key='quarry_'+site.id,prev=earth.family[key]||0;
        const sum=b?b.payout:job.status(ml).earned+job.bonus(true)+job.freight(true);
        if(!Number.isSafeInteger(sum))continue;
        if(sum<=prev)continue;
        earth.family[key]=sum;
        if(earth.pay(prev-sum))paid+=sum-prev;
        else earth.family[key]=prev;
    }
    return paid;
}
