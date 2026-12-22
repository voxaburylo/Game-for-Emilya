'use strict';
// Спокойный экран: подсказки не висят над игрой.
// 1) Подсказка внизу (#hint) уходит, как только житель пошёл (джойстик или клавиши):
//    раз ребёнок уже играет, совет ему больше не нужен.
// 2) На компьютере с мышью джойстик не нужен — там ходят клавишами и кликом.
// 3) Кнопки камеры стройки не висят над окном «Все разделы».
(()=>{
    const body=document.body,hint=document.getElementById('hint');
    let shownAt=0,shownText='';
    // Совет про джойстик на компьютере без джойстика только путает.
    const padTip=/^Джойстик/;
    // Первую подсказку пишет сама страница (index.html), без изменений: её проверяем и сразу.
    const noPadTip=()=>{if(hint&&!hint.hidden&&body.classList.contains('calm-mouse')&&padTip.test(hint.textContent.trim())){hint.hidden=true;return true;}return false;};
    if(hint)new MutationObserver(()=>{
        if(noPadTip())return;
        const t=hint.textContent;
        if(hint.hidden){shownAt=0;shownText='';}else if(!shownAt||t!==shownText){shownAt=performance.now();shownText=t;}
    })
        .observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
    const building=()=>body.classList.contains('bm-open')||
        !!document.querySelector('#build-bar:not([hidden]),#furn-bar:not([hidden]),#furn-shelf:not([hidden]),#decor-bar:not([hidden]),#build-review:not([hidden])');
    function walked(){
        if(!hint||hint.hidden||!shownAt||building())return;
        // Дать хотя бы мгновение увидеть подсказку, прежде чем убрать её.
        if(performance.now()-shownAt<1200)return;
        hint.hidden=true;
    }
    document.getElementById('pad')?.addEventListener('pointerdown',walked,{passive:true});
    // Коснулся игры — подсказка своё сделала. Новая подсказка на это касание появится после него.
    document.getElementById('scene')?.addEventListener?.('pointerdown',walked,{passive:true,capture:true});
    const moveKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
    addEventListener('keydown',e=>{
        if(!moveKeys.has(e.code)||e.target?.closest?.('input,textarea,select,[contenteditable]'))return;
        walked();
    },{passive:true});

    // Мышь без сенсорного экрана: прячем джойстик.
    const touch=matchMedia('(any-pointer:coarse)'),mouse=matchMedia('(hover:hover) and (pointer:fine)');
    const sync=()=>{body.classList.toggle('calm-mouse',mouse.matches&&!touch.matches&&!(navigator.maxTouchPoints>0));noPadTip();};
    sync();touch.addEventListener?.('change',sync);mouse.addEventListener?.('change',sync);

    // Окно «Все разделы» открыто поверх игры: камеру стройки показываем только в самой стройке.
    const menu=document.getElementById('landscape-menu');
    function catalog(){
        const on=!!menu&&!menu.hidden&&menu.getClientRects().length>0&&getComputedStyle(menu).visibility!=='hidden';
        body.classList.toggle('calm-catalog',on);
    }
    let queued=false;
    const later=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;catalog();});};
    if(menu){new MutationObserver(later).observe(body,{attributes:true,attributeFilter:['class','hidden'],subtree:true});catalog();}
})();
