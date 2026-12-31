'use strict';
// Живая заставка: настоящие кадры игры на «Ультра» — домик, река, фонтан, гонки, карьер (tools/loading-film).
// Сначала всегда видна обычная картинка; ролик проявляется, когда уже играет.
// Не вышло (экономия трафика, старый браузер) — остаётся картинка, игра этого не ждёт.
// Настоящий 4K берёт только компьютер с большим экраном и быстрой связью: на обычном экране лишних точек не видно.
globalThis.loadingArt=(()=>{
    const net=navigator.connection,scr=globalThis.screen||{},ua=navigator.userAgent||'';
    const mobile=/Android|iPad|iPhone|iPod|Mobile/.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
    const live=!matchMedia('(prefers-reduced-motion: reduce)').matches&&!net?.saveData&&!/2g|3g/.test(net?.effectiveType||'');
    const big=!mobile&&Math.max(scr.width||0,scr.height||0)*(globalThis.devicePixelRatio||1)>=2560&&
        !(navigator.deviceMemory<8)&&!(net?.downlink<8);
    return {mobile,live,size:big?'-4k':''};
})();
(()=>{
    const box=document.getElementById('status'),video=box?.querySelector('.valley-live');
    if(!video)return;
    let gone=false;
    function drop(){
        if(gone)return;
        gone=true;watch.disconnect();
        // Отдаём память видео до того, как начнётся игра.
        video.pause();video.removeAttribute('src');video.load();video.remove();
    }
    const watch=new MutationObserver(()=>{if(box.hidden)drop();});
    watch.observe(box,{attributes:true,attributeFilter:['hidden']});
    if(!loadingArt.live){drop();return;}
    const tall=matchMedia('(max-aspect-ratio: 9/10)');
    function pick(){
        if(gone)return;
        video.classList.remove('on');
        video.src=tall.matches?'loading-river.mp4?v=3':'loading-valley'+loadingArt.size+'.mp4?v=3';
        video.play()?.catch?.(()=>{});
    }
    video.addEventListener('playing',()=>video.classList.add('on'));
    tall.addEventListener?.('change',pick);
    pick();
})();
