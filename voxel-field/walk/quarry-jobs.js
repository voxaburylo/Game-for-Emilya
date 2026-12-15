'use strict';

// Концы существующих грунтовок. Участки жителей и их права не меняются.
const quarrySites=[
    {id:'sand',name:'Песчаный карьер',place:'Берег притока',x:-128,z:168,product:'Песок',rate:8,density:1550},
    {id:'stone',name:'Каменный карьер',place:'Горный перевал',x:63,z:-120,product:'Щебень',rate:12,density:2050}
];
function quarryJob(site){
    const key='riverside.quarry.'+site.id+'.v1';
    const steps=[1,2,3],facilities=['Приёмка','Грохот','Конвейер','Отгрузка'];
    const state={delivered:0,remainder:0,line:[0,0,0],lights:false,blade:{},fleet:{drive:'jcb',jcb:{owned:true,x:0,z:-3,yaw:0}}};
    function restore(data){
        if(!data)return;
        if(Number.isSafeInteger(data.delivered)&&data.delivered>=0)state.delivered=data.delivered;
        if(Number.isFinite(data.remainder)&&Math.abs(data.remainder)<=.5)state.remainder=data.remainder;
        state.lights=data.lights===true;
        let limit=Math.floor(state.delivered/1e6);
        const level=status().level;
        for(let i=0;i<3;i++){
            const v=data.line?.[i];
            limit=state.line[i]=i<level&&Number.isSafeInteger(v)&&v>=0?Math.min(limit,v):0;
        }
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
    // Накопительный счётчик целых кубов после каждой операции.
    // Неполный куб остаётся на приёмке до следующей выгрузки.
    function available(step){
        if(!Number.isInteger(step)||step<1||step>status().level)return 0;
        return (step===1?Math.floor(state.delivered/1e6):state.line[step-2])-state.line[step-1];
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
    // Район читает только количество отгруженного материала. Сетка карьера,
    // колеи и положение машины нужны лишь при загрузке самой смены.
    let published,shipped;
    function publish(){
        if(published===state.delivered&&shipped===state.line[2])return;
        try{
            localStorage.setItem(key+'.total',String(state.delivered));
            localStorage.setItem(key+'.shipped',String(state.line[2]));
            published=state.delivered;shipped=state.line[2];
        }catch{} // При нехватке места повторим запись при следующем сохранении.
    }
    function total(){
        try{
            const ml=Number(localStorage.getItem(key+'.total'));
            return Number.isSafeInteger(ml)&&ml>0?ml:0;
        }catch{return 0;}
    }
    return {key,state,site,restore,status,receive,publish,total,available,process,bonus,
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
        const sum=job.status(ml).earned+job.bonus(true);
        if(sum<=prev)continue;
        earth.family[key]=sum;
        if(earth.pay(prev-sum))paid+=sum-prev;
        else earth.family[key]=prev;
    }
    return paid;
}
