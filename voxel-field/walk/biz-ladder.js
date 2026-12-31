'use strict';
// Лестница своего бизнеса (19.12.2026): шесть ступенек от корзинки у калитки
// до большой компании. Цены и условия — GameBalance.ladder в prices.js.
//
// Ступеньки 1–3 (корзинка, лавка у дороги, хорошая лавка с продавцом) живут в land.js.
// Ступеньки 4–6 (дело в городе, расширение, компания) регистрирует property.js:
//   globalThis.BizLadder ? BizLadder.register(id,api) : (globalThis.__bizLadderQueue??=[]).push([id,api])
//   BizLadder.register('city'|'grow'|'company', {done:()=>bool, progress:()=>0..1, open:()=>void})
// Продажи считаем все вместе: BizLadder.addSold(n, откуда). Событие window 'biz-ladder'
// {type:'sold'|'stage', stage, sold} — для заданий и празднования.

const bizLadderSteps=[
    {id:'basket',pic:'icons/garden/harvest.webp',name:'Корзинка у калитки'},
    {id:'stall',pic:'market',name:'Лавка у дороги'},
    {id:'seller',pic:'models/mark-portrait.jpg',name:'Лавка с продавцом'},
    {id:'city',pic:'house',name:'Дело в городе'},
    {id:'grow',pic:'loader',name:'Расширение'},
    {id:'company',pic:'medal',name:'Большая компания'}
];

// Чистая логика: без DOM, чтобы её проверял node --test.
function createLadder({store,steps,emit=()=>{}}={}){
    const rules=new Map((steps||[]).map(s=>[s.id,s]));
    const list=bizLadderSteps.map(s=>({...s,...(rules.get(s.id)||{})}));
    const checks=new Map();
    let data={sold:0,stage:0,best:0};
    try{const d=store?.load();if(d&&Number.isSafeInteger(d.sold)&&d.sold>=0)data={sold:d.sold,stage:Math.max(0,Math.min(list.length,d.stage|0)),best:Math.min(list.length,Math.max(d.stage|0,d.best|0,0))};}catch{}
    const save=()=>{try{store?.save(data);}catch{}};
    const index=id=>list.findIndex(s=>s.id===id);
    const isDone=i=>{try{return !!checks.get(list[i].id)?.done?.();}catch{return false;}};
    // Ступень = номер самой высокой пройденной. Позднее «засчитывает» ранние:
    // у старых сохранений может быть лавка без корзинки — ничего не отнимаем.
    function stage(){
        for(let i=list.length-1;i>=0;i--)if(isDone(i))return i+1;
        return 0;
    }
    function check(){
        const now=stage();
        if(now!==data.stage){data.stage=now;save();}
        // Праздник только за новую высоту: уволил и снова нанял продавца — второй раз не поздравляем.
        if(now>data.best){data.best=now;save();emit({type:'stage',stage:now,step:list[now-1]?.id,sold:data.sold});}
        return now;
    }
    function need(id){const s=list[index(id)];return s?s.need||0:0;}
    // Можно ли открыть ступеньку: уже открыта — да; иначе нужно продать need вещей.
    // Звёзды для 5–6 проверяет сам property.js (через register).
    function can(id){
        const i=index(id);if(i<0)return true;
        if(isDone(i))return true;
        return data.sold>=need(id);
    }
    function addSold(n=1){
        n=Math.floor(n);if(!(n>0))return data.sold;
        data.sold+=n;save();emit({type:'sold',sold:data.sold,stage:data.stage});
        check();return data.sold;
    }
    // Старое сохранение: продажи, которые были до лестницы.
    function seed(n){n=Math.floor(n);if(n>data.sold){data.sold=n;save();}}
    function register(id,api){if(index(id)>=0&&api){checks.set(id,api);check();}}
    function progress(id){
        const i=index(id);if(i<0)return 0;
        if(isDone(i))return 1;
        const own=checks.get(id)?.progress;
        if(own&&list[i].stars){try{return Math.max(0,Math.min(1,+own()||0));}catch{return 0;}}
        const n=need(id);return n?Math.min(1,data.sold/n):1;
    }
    function view(){
        const at=stage();
        // Своя цена ступеньки (property-menu.js) важнее примерной из prices.js:
        // ребёнок видит одну и ту же цену здесь и в окне дела. −1 — бесплатно, цену не рисуем.
        const priceOf=s=>{try{const v=checks.get(s.id)?.price?.();return v>0?Math.round(v):v===-1?0:s.price;}catch{return s.price;}};
        const own=(s,k)=>{try{return checks.get(s.id)?.[k]?.();}catch{return null;}};
        return list.map((s,i)=>({...s,pic:own(s,'pic')||s.pic,cash:own(s,'cash')||0,price:priceOf(s),done:i<at||isDone(i),next:i===at,locked:i>at,progress:progress(s.id),
            open:checks.get(s.id)?.open||null}));
    }
    return {list,stage,check,can,need,addSold,seed,register,progress,view,
        get sold(){return data.sold;},get seen(){return data.stage;}};
}

if(typeof window!=='undefined'&&typeof document!=='undefined'){
    const storage='riverside.walk.bizladder.v1';
    const store={load:()=>JSON.parse(localStorage.getItem(storage)||'null'),save:d=>localStorage.setItem(storage,JSON.stringify(d))};
    let ready=false;
    const ladder=createLadder({store,steps:globalThis.GameBalance?.ladder?.steps,
        emit:d=>{dispatchEvent(new CustomEvent('biz-ladder',{detail:d}));if(ready&&d.type==='stage')cheer(d.stage);if(dlg?.open)draw();}});
    // Продажи из старых сохранений лавок (до лестницы).
    try{
        const land=JSON.parse(localStorage.getItem('riverside.walk.land.v1')||'null');
        let n=0;for(const s of Object.values(land?.shops||{}))n+=Math.max(0,s?.sold|0);
        ladder.seed(n);
    }catch{}

    const art=n=>{const img=document.createElement('img');img.alt='';img.src=n.includes('/')?n:'../ui/toys/'+n+'.webp';return img;};
    const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
    const css=document.createElement('style');css.textContent=`
#biz-ladder{border:0;border-radius:20px;padding:0;width:min(520px,96vw);max-height:92dvh;background:#fbfaf3;color:#24302a;overflow:auto}
#biz-ladder::backdrop{background:#14231bcc}
#biz-ladder header{position:sticky!important;top:0;z-index:2;background:#fbfaf3!important;box-shadow:none!important;display:flex;align-items:center;gap:10px;padding:12px 12px 4px 16px}
#biz-ladder header img{width:40px;height:40px}
#biz-ladder h2{flex:1;margin:0;font:800 19px system-ui}
#biz-ladder header button{width:44px;height:44px;border:0;border-radius:50%;background:#eef1e8;font-size:24px;color:#24302a}
#biz-ladder ol{list-style:none;margin:0;padding:8px 12px 16px;display:flex;flex-direction:column-reverse;gap:8px}
#biz-ladder li button{width:100%;display:grid;grid-template-columns:64px minmax(0,1fr) auto;align-items:center;gap:10px;
 padding:8px 12px;border-radius:16px;border:2px solid #dfe3d6;background:#fff;color:#24302a;text-align:left;font:700 15px system-ui;min-height:76px}
#biz-ladder li img{width:60px;height:60px;object-fit:contain;border-radius:12px}
#biz-ladder li .bl-mark{font-size:26px;width:28px;text-align:center}
#biz-ladder li.done button{background:#e9f5e1;border-color:#9fcf86}
#biz-ladder li.next button{border-color:#f2b417;box-shadow:0 0 0 3px #f2b41755;animation:bl-glow 1.6s ease-in-out infinite alternate}
#biz-ladder li.locked button{opacity:.55;filter:grayscale(.8)}
#biz-ladder .bl-need{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;margin-top:6px;font:700 14px system-ui;color:#5a6670}
#biz-ladder .bl-need img{width:24px;height:24px}
#biz-ladder .bl-need span{white-space:nowrap}
#biz-ladder .bl-sum{display:inline-flex;align-items:center;gap:6px}
#biz-ladder .bl-cash{display:flex;width:fit-content;align-items:center;gap:5px;margin-top:5px;padding:2px 10px 2px 4px;border-radius:14px;background:#ffedbc;color:#6d451a;font:800 14px system-ui}
#biz-ladder .bl-cash img{width:24px;height:24px}
#biz-ladder li img[src*='places/']{object-fit:cover}
#biz-ladder .bl-bar{flex:1;height:10px;border-radius:5px;background:#eee6d1;overflow:hidden;min-width:50px}
#biz-ladder .bl-bar b{display:block;height:100%;background:#f2b417;border-radius:5px}
@keyframes bl-glow{to{box-shadow:0 0 0 7px #f2b41733}}
@media(prefers-reduced-motion:reduce){#biz-ladder li.next button{animation:none}}
#bl-cheer{border:none;padding:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;position:fixed;inset:0;z-index:40;display:grid;place-items:center;pointer-events:none;background:#14231b88}
#bl-cheer div{background:#fbfaf3;border-radius:28px;padding:24px 30px;text-align:center;box-shadow:0 10px 40px #0007;animation:bl-pop .5s ease-out}
#bl-cheer img{width:140px;height:140px;display:block;margin:0 auto}
#bl-cheer b{font:800 40px system-ui;color:#f2b417}
@keyframes bl-pop{from{transform:scale(.4);opacity:0}}
@media(prefers-reduced-motion:reduce){#bl-cheer div{animation:none}}`;
    document.head.append(css);
    const dlg=el('dialog');dlg.id='biz-ladder';dlg.setAttribute('aria-label','Мой бизнес');
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
    document.body.append(dlg);

    function tap(s){
        if(s.locked)return;
        if(s.open){dlg.close();try{s.open();}catch(e){console.warn('biz-ladder open',e);}return;}
        const land=globalThis.riversideLand;
        if(s.id==='basket'&&land?.basket){dlg.close();land.basket.open();return;}
        if(s.id==='stall'&&land?.showBizLot){dlg.close();land.showBizLot();return;}
        if(s.id==='seller'&&land?.openShop){dlg.close();land.openShop();}
    }
    function draw(){
        const coins=globalThis.riversideLand?.coins??null;
        dlg.innerHTML='';
        const head=el('header');head.append(art('market'),el('h2',null,'Мой бизнес'));
        const x=el('button',null,'×');x.type='button';x.setAttribute('aria-label','Закрыть');x.onclick=()=>dlg.close();head.append(x);
        const ol=el('ol');
        for(const s of ladder.view()){
            const li=el('li',s.done?'done':s.next?'next':'locked'),b=el('button');b.type='button';
            b.title=s.name;b.setAttribute('aria-label',s.name+(s.done?' — есть':s.locked?' — закрыто':''));
            const mid=el('span');mid.append(el('span',null,s.name));
            if(s.next){
                const need=el('div','bl-need');
                if(s.stars){need.append(art('stars'));}else if(s.need){need.append(art('bag'),el('span',null,Math.min(ladder.sold,s.need)+'/'+s.need));}
                if(s.need||s.stars){const bar=el('div','bl-bar'),fill=el('b');fill.style.width=Math.round(s.progress*100)+'%';bar.append(fill);need.append(bar);}
                if(s.price){const sum=el("span","bl-sum");sum.append(art("coins"),s.price+" ₵");need.append(sum);if(coins!==null&&coins<s.price)sum.style.color="#c0392b";}
                mid.append(need);
            }
            // Касса своих дел видна прямо на ступеньке: ребёнок знает, где ждут монеты.
            if(s.cash>0){const till=el('div','bl-cash');till.append(art('coins'),el('span',null,'+'+s.cash));mid.append(till);}
            b.append(art(s.pic),mid,el('span','bl-mark',s.done?'✓':s.locked?'🔒':'›'));
            b.onclick=()=>tap(s);li.append(b);ol.append(li);
        }
        dlg.append(head,ol);
    }
    function open(){ladder.check();draw();if(!dlg.open)dlg.showModal();dlg.querySelector('li.next')?.scrollIntoView({block:'center'});}
    function cheer(n){
        const s=ladder.list[n-1];if(!s)return;
        document.getElementById('bl-cheer')?.remove();
        const w=el('div');w.id='bl-cheer';const card=el('div');card.append(art(s.pic),el('b',null,'★ '+n));w.append(card);
        // A manual popover shares the browser top layer with modal dialogs.
        const fallback=()=>Array.from(document.querySelectorAll('dialog[open]')).pop()||document.body;
        if(w.showPopover){
            w.popover='manual';document.body.append(w);w.showPopover();
        }else fallback().append(w);
        setTimeout(()=>w.remove(),2600);
    }
    function addTile(){
        const card=document.querySelector('#life-menu>.life-card');
        if(!card||document.getElementById('biz-ladder-open'))return !!card;
        const b=el('button',null,'Бизнес');b.type='button';b.id='biz-ladder-open';b.dataset.art='town-market';b.style.setProperty('--sheet','url(../ui/toys/abacus.webp)');b.title='Мой бизнес';
        b.onclick=()=>{const m=document.getElementById('life-menu');if(m)m.open=false;open();};
        card.append(b);return true;
    }
    if(!addTile())addEventListener('DOMContentLoaded',addTile,{once:true});
    ladder.open=open;
    globalThis.BizLadder=ladder;
    // Кто загрузился раньше, складывал [id, api] в очередь.
    for(const item of globalThis.__bizLadderQueue||[])if(Array.isArray(item))ladder.register(item[0],item[1]);
    globalThis.__bizLadderQueue={push:item=>{if(Array.isArray(item))ladder.register(item[0],item[1]);}};
    setTimeout(()=>{ladder.check();ready=true;},4000);
}
if(typeof module!=='undefined')module.exports={createLadder,bizLadderSteps};
