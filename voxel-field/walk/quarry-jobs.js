'use strict';

// Концы существующих грунтовок. Участки жителей и их права не меняются.
const quarrySites=[
    {id:'sand',name:'Песчаный карьер',place:'Берег притока',x:-128,z:168,product:'Песок',rate:8,density:1550},
    {id:'stone',name:'Каменный карьер',place:'Горный перевал',x:63,z:-120,product:'Щебень',rate:12,density:2050}
];
function quarryJob(site){
    const key='riverside.quarry.'+site.id+'.v1';
    const steps=[1,2,3],facilities=['Приёмка','Грохот','Конвейер','Отгрузка'];
    const state={delivered:0,remainder:0,blade:{},fleet:{drive:'jcb',jcb:{owned:true,x:0,z:-3,yaw:0}}};
    function restore(data){
        if(!data)return;
        if(Number.isSafeInteger(data.delivered)&&data.delivered>=0)state.delivered=data.delivered;
        if(Number.isFinite(data.remainder)&&Math.abs(data.remainder)<=.5)state.remainder=data.remainder;
        if(data.blade&&typeof data.blade==='object')state.blade=data.blade;
        if(data.fleet?.jcb?.owned&&[data.fleet.jcb.x,data.fleet.jcb.z,data.fleet.jcb.yaw].every(Number.isFinite))state.fleet=data.fleet;
    }
    // Учёт в миллилитрах. Перед выгрузкой в приёмник грунт уже в ковше.
    // Оплата только за сданные партии. Одна порция может перейти на следующий заказ.
    function status(ml=state.delivered){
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
    function receive(volume){
        if(!Number.isFinite(volume)||volume<=0)return;
        const exact=volume*1e6+state.remainder,rounded=Math.round(exact);
        state.remainder=exact-rounded;
        state.delivered+=rounded;
    }
    // Район читает только количество отгруженного материала. Сетка карьера,
    // колеи и положение машины нужны лишь при загрузке самой смены.
    let published;
    function publish(){
        if(published===state.delivered)return;
        try{
            localStorage.setItem(key+'.total',String(state.delivered));
            published=state.delivered;
        }catch{} // При нехватке места повторим запись при следующем сохранении.
    }
    function total(){
        try{
            const ml=Number(localStorage.getItem(key+'.total'));
            return Number.isSafeInteger(ml)&&ml>0?ml:0;
        }catch{return 0;}
    }
    return {key,state,site,restore,status,receive,publish,total,
        dock:(x,z)=>Math.abs(x)<=5&&z>=-13&&z<=-6,
        workable:(x,z)=>Math.abs(x)<=13&&z>=-1&&z<=14};
}

// Счётчик оплаченных смен сохраняется в одной записи с семейным кошельком.
// Повторное возвращение и две открытые вкладки не дублируют награду.
function collectQuarryPay(earth){
    let paid=0;
    for(const site of quarrySites){
        const job=quarryJob(site);
        const ml=job.total();
        if(!ml)continue;
        const key='quarry_'+site.id,prev=earth.family[key]||0;
        const sum=job.status(ml).earned;
        if(sum<=prev)continue;
        earth.family[key]=sum;
        if(earth.pay(prev-sum))paid+=sum-prev;
        else earth.family[key]=prev;
    }
    return paid;
}
