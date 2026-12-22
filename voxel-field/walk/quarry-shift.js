'use strict';

function quarryShift({job,business:biz,hands,store,keys,message,inspect,setHand,isHand,park,works}){
    const {b,product}=biz,rock=job.site.id==='stone';
    const el=id=>document.getElementById(id);
    const info=el('info'),order=el('order'),feedback=el('feedback'),checkout=el('checkout');
    const text=(e,t)=>{if(e.textContent!==t)e.textContent=t;};
    const liters=()=>Math.floor(biz.rawML()/1000);
    const format=(kind,units)=>kind?units+' м³':units*100+' л';
    const cash=n=>'₵ '+n;
    const error='Не вдалося зберегти. Перевір вільне місце.';
    const machines=[rock?'Дробарка':'Мийка','Фасування','Бункер'];
    const pause=()=>{keys.clear();hands.held=false;};
    function report(ok,s){
        feedback.textContent=ok?s:error;
        refresh();
    }
    function sell(kind,contract=false){
        const quote=biz.offer(kind,contract);
        if(!quote)return;
        const ok=biz.sell(kind,contract);
        const s=(contract?'Замовлення виконано':'Продано '+format(kind,quote.units))+' · +'+cash(quote.pay);
        if(info.open)report(ok,s);else message(ok?s:error);
        update();
    }
    function row(label,sub,pic,value,fn){
        const btn=document.createElement('button');
        btn.className='card';btn.type='button';
        const img=new Image();img.src='../ui/toys/'+pic+'.webp';img.alt='';
        const span=document.createElement('span'),small=document.createElement('small'),strong=document.createElement('strong');
        small.textContent=sub;strong.textContent=value;
        span.append(label,small);btn.append(img,span,strong);btn.onclick=fn;
        el('stockroom').append(btn);
    }
    function refresh(){
        const item=biz.next(),stock=biz.stock();
        text(el('pit-name'),rock?'Кам’яний кар’єр':'Піщаний кар’єр');
        text(el('pit-role'),(b.owned?'Власний кар’єр':'Робота за наймом')+' · угод '+b.orders);
        text(el('cash'),cash(b.cash));
        const upgrade=el('upgrade'),buy=el('buy');
        upgrade.hidden=!item;
        if(item){
            upgrade.querySelector('img').src='../ui/toys/'+item.pic+'.webp';
            text(upgrade.querySelector('b'),item.name+' · '+cash(item.cost));
            text(upgrade.querySelector('small'),item.detail);
            const bar=upgrade.querySelector('progress');bar.max=item.cost;bar.value=b.cash;
            bar.setAttribute('aria-label',item.name);
            buy.disabled=b.cash<item.cost;
            text(buy,buy.disabled?'Ще '+cash(item.cost-b.cash):'Купити за '+cash(item.cost));
            buy.onclick=()=>{
                const ok=biz.buy(item.stage);
                if(ok){
                    const car=job.state.fleet.jcb;
                    // Move clear of the construction site before adding its collision box.
                    if((item.stage===1||item.stage===2)&&car.x>5&&car.z<-2&&car.z>-15)park(false);
                    works.level(job.status().level);
                    if(item.stage===0){setHand(false);info.close();message('Трактор придбано!');}
                    else if(item.stage>0&&item.stage<=3){info.close();inspect(item.stage);}
                }
                report(ok,'Придбано · '+item.name);
            };
        }
        const o=biz.order(),deal=el('deal'),q=biz.offer(o.kind,true);
        deal.disabled=!q;
        const sub=document.createElement('small');
        sub.textContent=product[o.kind]+' · '+format(o.kind,o.units)+' · бонус '+cash(o.bonus);
        deal.querySelector('span').replaceChildren(o.title,sub);
        text(deal.querySelector('strong'),q?'+'+cash(q.pay):(o.kind?stock[o.kind]+' / '+o.units:Math.min(liters(),o.units*100)+' / '+o.units*100+' л'));
        deal.onclick=()=>sell(o.kind,true);
        const list=el('stockroom');list.replaceChildren();
        for(const kind of [0,1,2]){
            const quote=biz.offer(kind);
            if(quote)row('Продати · '+product[kind],format(kind,quote.units)+' без замовлення',
                'coins','+'+cash(quote.pay),()=>sell(kind));
        }
        for(const step of [1,2,3]){
            const amount=job.available(step);
            if(amount)row(machines[step-1]+' · '+amount+' м³',step===1?product[1]:step===2?'Фасування в мішки':'Для доставки',
                step===1&&!rock?'water':step===2?'bag':'trailer','Запустити ›',()=>inspect(step));
        }
        text(el('supplies'),product[0]+' · '+liters()+' л'+(liters()<100?' / 100 л':''));
        const trips=el('trips');trips.hidden=!job.waiting();
        text(trips.querySelector('span'),job.state.trip?'Продовжити рейс':'Доставка · '+job.waiting()+' м³');
        for(const id of ['switch','reset','gate-view'])el(id).hidden=!b.stage;
        text(el('switch').querySelector('span'),isHand()?'Сісти в екскаватор':'Взяти лопату');
        const tool=el('switch').querySelector('img'),src=isHand()?'icons/machines/jcb.webp':'../ui/toys/spade.webp';
        if(tool.getAttribute('src')!==src)tool.src=src;
    }
    function update(){
        const item=biz.next(),raw=liters();
        text(order.querySelector('span'),'Каса · '+cash(b.cash)+'  ›');
        const width=(item?Math.min(1,b.cash/item.cost):1)*100+'%';
        if(order.querySelector('i').style.width!==width)order.querySelector('i').style.width=width;
        el('hand-pad').hidden=!isHand();
        if(!isHand())return;
        const sale=biz.offer(0),deal=biz.order().kind===0&&biz.offer(0,true);
        el('sell').disabled=!sale;
        text(el('sell').querySelector('small'),sale?'+'+cash((deal||sale).pay):raw+' / 100 л');
    }
    function cue(){
        const item=biz.next();
        if(item&&b.cash>=item.cost)return '↑ '+item.name+' · відкрий касу';
        const o=biz.order();
        if(!o.kind&&biz.offer(0,true))return o.title+' · '+liters()+' л · продай із бонусом!';
        if(liters()<100)return 'Торкнися землі або утримуй «Копати»';
        if(!o.kind)return o.title+' · '+liters()+' / '+o.units*100+' л · бонус '+cash(o.bonus);
        return product[0]+' · '+liters()+' л'+(item?'  •  '+item.name+' '+cash(item.cost):'');
    }
    function exit(){
        if(checkout.open)return;
        pause();info.close();
        text(el('take-note'),b.cash?'У касі '+cash(b.cash)+'. Залиш гроші на техніку або забери їх до сім’ї.':'Техніка, запаси й прогрес збережуться.');
        el('save-error').textContent='';
        el('take').hidden=!b.cash;
        text(el('take').querySelector('span'),'Забрати до сім’ї · '+cash(b.cash));
        text(el('keep').querySelector('span'),b.cash?'Залишити в касі й вийти':'У район');
        checkout.showModal();
    }
    let leaving=false;
    function finish(take){
        if(leaving)return;
        if(!(take?biz.transfer():store())){text(el('save-error'),error);return;}
        leaving=true;
        let query='';
        try{query=sessionStorage.getItem('riverside.quarry.return')||'';}catch{}
        location.replace('./'+(query.startsWith('?')?query:''));
    }
    order.onclick=()=>{pause();feedback.textContent='';refresh();info.showModal();};
    el('resume').onclick=()=>info.close();
    el('switch').onclick=()=>{setHand(!isHand());info.close();};
    el('reset').onclick=()=>{park(false);info.close();};
    el('gate-view').onclick=()=>{park(true);info.close();};
    el('sell').onclick=()=>sell(0,biz.order().kind===0&&!!biz.offer(0,true));
    el('leave').onclick=exit;
    el('stay').onclick=()=>checkout.close();
    el('take').onclick=()=>finish(true);
    el('keep').onclick=()=>finish(false);
    const dig=el('dig');
    let active=null;
    dig.onpointerdown=e=>{
        if(e.button>0||active!==null)return;
        e.preventDefault();active=e.pointerId;dig.setPointerCapture(active);hands.held=true;
    };
    const release=()=>{active=null;hands.held=false;};
    dig.onpointerup=dig.onpointercancel=dig.onlostpointercapture=e=>{if(active===e.pointerId)release();};
    dig.onclick=e=>{if(!e.detail){hands.held=true;hands.held=false;}};
    addEventListener('blur',release);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
    return {update,cue,exit,get exiting(){return checkout.open;}};
}
