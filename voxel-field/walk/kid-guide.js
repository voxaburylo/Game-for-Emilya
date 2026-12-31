// Маршрут определяется по настоящей стройке. Отмена, возврат и перезагрузка
// не расходуют монеты и не продвигают отдельный счётчик заданий.
function firstHomeGoal(earth,shop){
    if(!earth.walls.size){
        for(const c of earth.landscape.values())if(c.type==='foundation'&&!c.floor)return 'room';
        return 'roomFoundation';
    }
    if(!shop.hasDoor&&earth.buildPurse()>=shop.priceOf('door_oak_panel'))return 'door_oak_panel';
    if(shop.furnished)return 'done';
    return ['old_bed_frame','SchoolChair_01'].find(id=>shop.priceOf(id)<=earth.buildPurse());
}

(()=>{
    const $=s=>document.querySelector(s);
    const css=document.createElement('style');
    css.textContent=`
#kid-drag{position:fixed;left:50%;top:42%;width:170px;height:120px;margin:-60px 0 0 -85px;z-index:4;pointer-events:none}
#kid-drag[hidden]{display:none}
#kid-drag i{position:absolute;left:0;top:0;border:3px dashed #fff;border-radius:6px;box-shadow:0 0 0 2px #2f6b4588;background:#ffffff22;animation:kid-box 2.4s ease-in-out infinite}
#kid-drag b{position:absolute;left:0;top:0;width:54px;height:54px;margin:-8px 0 0 -14px;animation:kid-hand 2.4s ease-in-out infinite;filter:drop-shadow(0 3px 4px #0006)}
#kid-drag b svg{width:100%;height:100%;fill:#fff;stroke:#254838;stroke-width:1.3}
@keyframes kid-box{0%,12%{width:0;height:0;opacity:0}15%{opacity:1}70%,88%{width:170px;height:120px;opacity:1}100%{width:170px;height:120px;opacity:0}}
@keyframes kid-hand{0%,12%{transform:translate(0,0) scale(1.15)}18%{transform:translate(0,0) scale(1)}70%,88%{transform:translate(170px,120px)}100%{transform:translate(170px,120px);opacity:0}}
@media (prefers-reduced-motion:reduce){#kid-drag i{animation:none;width:170px;height:120px}#kid-drag b{animation:none;transform:translate(170px,120px)}#kid-drag.kid-tap b{transform:none}}
#kid-drag.kid-tap i{display:none}
#kid-drag.kid-tap b{left:50%;top:50%;margin:-6px 0 0 -14px;animation:kid-tap 1.4s ease-in-out infinite}
@keyframes kid-tap{0%,100%{transform:translateY(14px) scale(1.12)}45%,60%{transform:translateY(0) scale(.92)}}
#build-catalog.kid-next{animation:kid-next 1.2s ease-in-out infinite}
@keyframes kid-next{50%{box-shadow:0 0 0 4px #4f9a6c,0 0 14px #4f9a6c;transform:scale(1.08)}}
/* Один жёлтый указатель. В диалогах он находится на самой кнопке, в мире не перехватывает касания. */
.kid-choice{position:relative}
html body .account-box .acc-col>.account-guest:first-child{margin:0 0 15px}
html body .account-box .acc-col>.kid-choice:first-child{background:#fff1c4!important;border-color:#dfa12a!important}
.kid-choice::after,#kid-arrow i{content:"";display:block;width:32px;height:30px;clip-path:polygon(32% 0,68% 0,68% 46%,100% 46%,50% 100%,0 46%,32% 46%);background:#ffcf40}
.kid-choice::after{position:absolute;pointer-events:none;right:12px;top:calc(50% - 15px);transform:rotate(90deg);background:#ffbe25}
#kid-arrow{position:fixed;z-index:55;pointer-events:none;display:grid;justify-items:center;filter:drop-shadow(0 2px 2px #39260099);transform:translate(-50%,-100%)}
#kid-arrow[hidden],#kid-arrow img[hidden]{display:none}
#kid-arrow img{width:50px;height:50px;object-fit:contain}
#kid-arrow.up{transform:translateX(-50%)}#kid-arrow.up i{order:-1;transform:rotate(180deg)}
html body .kid-target{outline:3px solid #ffca33!important;outline-offset:1px;animation:none!important}
#kid-drag.kid-point i{display:block;left:50%;top:50%;width:38px;height:38px;margin:-22px;border:3px solid #ffcf40;border-radius:50%;animation:none}
#kid-arrow.corner{transform:translate(-50%,-50%) rotate(45deg)}
#kid-arrow.corner i{width:23px;height:23px}
#item-view .kid-choice::after{width:20px;height:20px;top:calc(50% - 10px);right:6px}
html body:has(#build-bar:not([hidden])) #life-hud #goals-toggle[data-art]{display:none}
@media(max-width:480px){
    body:has(#build-camera:not([hidden])) #net-lost{top:calc(var(--hud-top,10px) + 118px);left:34px}
    body:has(#quest-toast:not([hidden])) #net-lost{visibility:hidden}
}
body.kid-pointing #bm .bm-arrow{visibility:hidden!important}
body.kid-pointing #bm .bm-blink{animation:none}
@media(min-height:620px){#home-pick.kid-map .hp-tags button{min-height:32px!important}}
#home-pick.kid-map:has(.hp-tags :is(.free,.friend-near)) .hp-info{display:none}
@media(prefers-reduced-motion:reduce){#kid-drag.kid-tap b{animation:none}}
@media(prefers-reduced-motion:no-preference){
    #kid-arrow{animation:kid-bob 1.25s ease-in-out infinite}
    .kid-choice::after{animation:kid-slide 1.25s ease-in-out infinite}
}
@keyframes kid-bob{50%{translate:0 -6px}}
@keyframes kid-slide{50%{translate:-7px 0}}
`;
    document.head.append(css);
    const hand=document.createElement('div');hand.id='kid-drag';hand.hidden=true;hand.setAttribute('aria-hidden','true');
    hand.innerHTML='<i></i><b><svg viewBox="0 0 24 24"><path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10l.5-.1V8.5a1.5 1.5 0 0 1 3 0v1.8a1.5 1.5 0 0 1 3 .4v4.6c0 3.4-2.4 6.2-5.8 6.2h-.6c-2 0-3.5-.9-4.6-2.5L4.6 15a1.5 1.5 0 0 1 2.3-1.9L9 15z"/></svg></b>';
    document.body.append(hand);
    const visible=e=>!!e&&!e.hidden&&e.getClientRects().length>0;
    const tool=()=>$('#landscape-menu button[data-tool][aria-pressed="true"]')?.dataset.tool;
    // Фундамент без пола: стены и пол ещё не поставлены.
    const bareFoundation=()=>{const l=globalThis.walkEarth?.landscape;if(!l)return false;for(const c of l.values())if(c?.type==='foundation'&&!c.floor)return true;return false;};
    // «Стены и пол» на готовом фундаменте ставятся одним касанием: рука стучит по его середине.
    function place(t,spot){
        const bare=[];
        if(t==='room')for(const c of globalThis.walkEarth?.landscape?.values()||[])if(c?.type==='foundation'&&!c.floor)bare.push(c);
        const mid=k=>bare.reduce((n,c)=>n+c[k],0)/bare.length;
        const at=spot||(bare.length?globalThis.buildScreen?.(mid('x'),bare[0].deck,mid('z')):null);
        hand.classList.toggle('kid-point',!!spot);
        const on=!!at&&at.x>30&&at.y>90&&at.x<innerWidth-30&&at.y<innerHeight-130;
        hand.classList.toggle('kid-tap',on);
        hand.style.left=on?at.x+'px':'';hand.style.top=on?at.y+'px':'';
    }
    const arrow=document.createElement('div');arrow.id='kid-arrow';arrow.hidden=true;arrow.setAttribute('aria-hidden','true');
    arrow.innerHTML='<img alt="" hidden><i></i>';document.body.append(arrow);
    const picture=arrow.firstChild;
    let next=null,placing=false,shownCard=null;
    function mark(el,pic){
        if(el!==next){next?.classList.remove('kid-target');next=el;next?.classList.add('kid-target');}
        arrow.hidden=!el;
        if(!el)return;
        const r=el.getBoundingClientRect(),corner=!!el.closest('#bm,#landscape-menu,#build-review');
        // Участок у самой шапки: стрелка встаёт под ним, а не на кнопки районов.
        const roof=el.closest('.hp-tags')?$('#home-pick .hp-top').getBoundingClientRect().bottom+38:100,up=!corner&&r.top<roof;
        arrow.classList.toggle('corner',corner);
        arrow.classList.toggle('up',up);
        arrow.style.left=(corner?r.right-10:r.left+r.width/2)+'px';
        arrow.style.top=(corner?r.top+7:up?r.bottom+6:r.top-5)+'px';
        picture.hidden=!pic;
        if(pic&&picture.getAttribute('src')!==pic)picture.src=pic;
    }
    // Только первый участок. Короткая отметка переживает обязательную перезагрузку
    // при выборе другого района, не попадает в облако и не смешивает аккаунты.
    const key='riverside.first-room';
    let stamp=null;
    try{stamp=JSON.parse(sessionStorage.getItem(key));}catch{}
    const owner=()=>typeof Account==='undefined'?null:Account.id;
    function remember(value){
        stamp=value;
        try{if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key);}catch{}
    }
    function claimed(id){
        const e=globalThis.walkEarth;
        if(e&&!e.walls.size&&!e.landscape.size&&!e.family.xp)remember({id,owner:owner(),until:Date.now()+600000});
    }
    function active(){
        const h=globalThis.Homestead;
        return stamp&&Date.now()<stamp.until&&h?.loaded&&!h.visiting&&stamp.owner===owner()&&h.mine.has(stamp.id);
    }
    // Под палец — свободная земля вокруг героя. Координаты пересчитываются при повороте камеры.
    let spots;
    function site(earth){
        const p=globalThis.walkResident.position,x=Math.round(p.x),z=Math.round(p.z);
        if(!spots||spots.x!==x||spots.z!==z||spots.revision!==earth.revision){
            spots={x,z,revision:earth.revision,points:[]};
            for(const [a,b] of [[0,3],[3,0],[0,-3],[-3,0],[0,2],[2,0],[0,-2],[-2,0]]){
                const plan=earth.planRoom({x:x+a-1,z:z+b-1},{x:x+a+1,z:z+b+1},undefined,'foundation');
                if(!plan.reason&&!earth.buildShort(plan.cost))spots.points.push({x:x+a,z:z+b,y:plan.deck});
            }
        }
        for(const c of spots.points){
            const at=globalThis.buildScreen?.(c.x,c.y,c.z);
            if(at&&at.x>40&&at.x<innerWidth-40&&at.y>130&&at.y<innerHeight-125&&$('#scene').contains(document.elementFromPoint(at.x,at.y)))return at;
        }
    }
    function catalogGoal(goal){
        const build=goal==='roomFoundation'||goal==='room',door=goal==='door_oak_panel';
        const tab=build||door?'build':'furn',cat=build?'room':door?'doors':'bedroom';
        if(globalThis.buildMenu.tab!==tab)return $('#bm button[data-tab="'+tab+'"]');
        const category=$('#bm [data-cat="'+cat+'"]');
        const el=category?.getAttribute('aria-selected')==='true'?$('#bm [data-item="'+goal+'"]'):category;
        if(el&&el!==shownCard){
            shownCard=el;el.scrollIntoView({block:'nearest',inline:'nearest'});
        }
        return el;
    }
    function aim(el,pic){
        if(!visible(el)||el.disabled)return;
        const r=el.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        if(el.contains(at))return {el,pic};
    }
    function guide(t,bar){
        const h=globalThis.Homestead;
        if(!h?.loaded||h.visiting||visible($('#status')))return;
        if(document.body.classList.contains('home-picking')&&!h.mine.size){
            const box=$('#home-pick');
            if(visible($('.hp-go')))return aim($('.hp-go'));
            const free=[...box.querySelectorAll('.hp-tags :is(.free,.friend-near)')].filter(visible);
            if(free.length)return aim(free.sort((a,b)=>a.offsetTop-b.offsetTop)[0]);
            const available=$('.hp-places button:not(.none)');
            available?.scrollIntoView({block:'nearest',inline:'nearest'});
            return aim(available);
        }
        if(!active()){shownCard=null;return;}
        const earth=globalThis.walkEarth,shop=globalThis.furnitureShop;
        if(!earth||!shop)return;
        const goal=firstHomeGoal(earth,shop);
        const dlg=$('dialog[open]');
        if(dlg){
            if(dlg.id==='item-view'&&dlg.querySelector('img')?.getAttribute('src')?.endsWith('/'+goal+'.webp')&&!dlg.classList.contains('danger'))
                return {choice:dlg.querySelector('.accept')};
            return;
        }
        if(!goal||visible($('#hint'))||globalThis.walkPanelOpen?.()||visible($('#quest-toast'))||$('.quest-coin-fly')||placing||visible($('#plot-size')))return;
        if(visible($('#build-review'))){
            if(t===goal)return aim($('#build-apply').disabled?$('#build-discard'):$('#build-apply'));
            return;
        }
        if(visible($('#furn-bar'))){
            const ok=$('#furn-bar [data-f=place]');
            if(visible(ok)&&shop.placing===goal)return aim(ok);
            return;
        }
        if(goal==='done'){
            if(globalThis.buildMenu?.open)return aim($('#bm [data-act=close]'));
            if(bar)return aim($('#design'));
            remember(null);return;
        }
        if(globalThis.buildMenu?.open)return aim(catalogGoal(goal));
        shownCard=null;
        if(visible($('#landscape-menu'))){
            const tab=goal==='old_bed_frame'||goal==='SchoolChair_01'?'furniture':'building';
            return aim($('.shelf-root [data-shelf-tab="'+tab+'"]'));
        }
        if(bar&&t===goal){
            if(t==='room')return {tap:true};
            if(t==='roomFoundation'){
                const at=site(earth);
                return at?{at}:aim($('#build-camera [data-cam=home]'));
            }
        }
        if(!bar){
            const p=globalThis.walkResident?.position,home=h.spawn();
            if(t&&t!=='walk'||!p||!home||Math.hypot(p.x-home.x,p.z-home.z)>12)return;
        }
        const pic=goal==='roomFoundation'||goal==='room'?'../ui/toys/house.webp':'icons/furniture/'+goal+'.webp';
        return aim($(bar?'#build-catalog':'#design'),pic);
    }
    let tried='',choice=null;
    $('#scene')?.addEventListener('pointerdown',()=>{tried=tool()||'';placing=true;hand.hidden=true;},true);
    for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{placing=false;},true);
    function sync(){
        const t=tool(),bar=visible($('#build-bar')),busy=visible($('#plot-size'))||visible($('#build-review'))||document.body.classList.contains('bm-open')||!!$('dialog[open]');
        if(stamp&&Date.now()>=stamp.until)remember(null);
        const step=stamp||document.body.classList.contains('home-picking')?guide(t,bar):null;
        if(choice!==step?.choice){choice?.classList.remove('kid-choice');choice=step?.choice;choice?.classList.add('kid-choice');}
        mark(step?.el,step?.pic);
        document.body.classList.toggle('kid-pointing',!!step);
        if(t!==tried&&tried&&t)tried='';
        const room=['roomFoundation','room','blueprint','terrace','garage','cellar','balcony'].includes(t);
        const guided=!!step||active()&&['roomFoundation','room'].includes(t);
        hand.hidden=!(bar&&room&&!busy&&!placing&&(guided?step?.tap||step?.at:tried!==t&&!(t==='room'&&globalThis.walkEarth?.walls.size&&!bareFoundation())));
        // дом уже стоит и пустого фундамента нет — рамку тянуть незачем, хватает стрелок на стенах
        if(!hand.hidden)place(t,step?.at);
        $('#build-catalog')?.classList.toggle('kid-next',!step&&bar&&!busy&&t==='roomFoundation'&&tried===t&&bareFoundation());
    }
    setInterval(sync,300);
    globalThis.kidGuide={sync,bareFoundation,claimed,get active(){return !!active();},get goal(){return active()?firstHomeGoal(globalThis.walkEarth,globalThis.furnitureShop):null;}};
})();
