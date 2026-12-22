// G2: стройка без чтения. Пока выбран «Фундамент», «Стены и пол» или чертёж (гараж, терраса…) и рамку ещё не тянут,
// по экрану ползёт рука и рисует пунктирный прямоугольник: «проведи пальцем от угла до угла».
// Когда фундамент готов, а стен на нём ещё нет, мигает кнопка «Меню» в полоске стройки —
// там уже мигает плитка «Стены и пол» (build-menu.js roomPath).
// Своя мелочь в 40 строк: готовые «подсказки-жесты» (intro.js, shepherd) — это окна с текстом, детям не подходят.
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
@media (prefers-reduced-motion:reduce){#kid-drag i{animation:none;width:170px;height:120px}#kid-drag b{animation:none;transform:translate(170px,120px)}#kid-drag.kid-tap b{animation:none;transform:none}}
#kid-drag.kid-tap i{display:none}
#kid-drag.kid-tap b{left:50%;top:50%;margin:-6px 0 0 -14px;animation:kid-tap 1.4s ease-in-out infinite}
@keyframes kid-tap{0%,100%{transform:translateY(14px) scale(1.12)}45%,60%{transform:translateY(0) scale(.92)}}
#build-catalog.kid-next{animation:kid-next 1.2s ease-in-out infinite}
@keyframes kid-next{50%{box-shadow:0 0 0 4px #4f9a6c,0 0 14px #4f9a6c;transform:scale(1.08)}}`;
    document.head.append(css);
    const hand=document.createElement('div');hand.id='kid-drag';hand.hidden=true;hand.setAttribute('aria-hidden','true');
    hand.innerHTML='<i></i><b><svg viewBox="0 0 24 24"><path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10l.5-.1V8.5a1.5 1.5 0 0 1 3 0v1.8a1.5 1.5 0 0 1 3 .4v4.6c0 3.4-2.4 6.2-5.8 6.2h-.6c-2 0-3.5-.9-4.6-2.5L4.6 15a1.5 1.5 0 0 1 2.3-1.9L9 15z"/></svg></b>';
    document.body.append(hand);
    const visible=e=>!!e&&!e.hidden&&e.getClientRects().length>0;
    const tool=()=>$('#landscape-menu button[data-tool][aria-pressed="true"]')?.dataset.tool;
    // Фундамент без пола: стены и пол ещё не поставлены.
    const bareFoundation=()=>{const l=globalThis.walkEarth?.landscape;if(!l)return false;for(const c of l.values())if(c?.type==='foundation'&&!c.floor)return true;return false;};
    // «Стены и пол» на готовом фундаменте ставятся одним касанием: рука стучит по его середине.
    function place(t){
        const bare=[];
        if(t==='room')for(const c of globalThis.walkEarth?.landscape?.values()||[])if(c?.type==='foundation'&&!c.floor)bare.push(c);
        const mid=k=>bare.reduce((n,c)=>n+c[k],0)/bare.length;
        const at=bare.length?globalThis.buildScreen?.(mid('x'),bare[0].deck,mid('z')):null;
        const on=!!at&&at.x>30&&at.y>90&&at.x<innerWidth-30&&at.y<innerHeight-130;
        hand.classList.toggle('kid-tap',on);
        hand.style.left=on?at.x+'px':'';hand.style.top=on?at.y+'px':'';
    }
    let tried='';   // инструмент, в котором ребёнок уже начал тянуть, — руку больше не показываем
    $('#scene')?.addEventListener('pointerdown',()=>{tried=tool()||'';hand.hidden=true;},true);
    function sync(){
        const t=tool(),bar=visible($('#build-bar')),busy=visible($('#plot-size'))||visible($('#build-review'))||document.body.classList.contains('bm-open')||!!document.querySelector('dialog[open]');
        if(t!==tried&&tried&&t)tried='';
        const room=['roomFoundation','room','blueprint','terrace','garage','cellar','balcony'].includes(t);
        hand.hidden=!(bar&&room&&!busy&&tried!==t);
        if(!hand.hidden)place(t);
        $('#build-catalog')?.classList.toggle('kid-next',bar&&!busy&&t==='roomFoundation'&&tried===t&&bareFoundation());
    }
    setInterval(sync,300);
    globalThis.kidGuide={sync,bareFoundation};
})();
