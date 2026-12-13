'use strict';
// Count a lesson only when it can be seen. A profile picker, loading screen
// or open panel must not consume the two available views.
(()=>{
    const hint=document.getElementById('hint');if(!hint)return;
    const KEY='riverside.hints.seen',TIMES=2;
    const lesson=/^(Джойстик|Коснись|Нажми|Протяни|Проведи|Начни мазок|Свайп|Шаг \d)/;
    let seen={};
    try{
        const saved=JSON.parse(localStorage.getItem(KEY));
        if(saved&&typeof saved==='object'&&!Array.isArray(saved))seen=saved;
    }catch{}
    let last='',timer=0;
    function busy(){
        const st=document.getElementById('status');
        return document.hidden||(st&&!st.hidden)||document.body.classList.contains('home-picking')||
            document.querySelector('dialog[open],#fishing-game,#goals-panel:not([hidden]),#life-menu[open],#cell-actions:not([hidden]),#hero-panel:not([hidden])');
    }
    function check(){
        const text=(hint.textContent||'').trim();
        if(hint.hidden||!text){last='';clearTimeout(timer);return;}
        if(text===last)return;last=text;clearTimeout(timer);
        const current=()=>!hint.hidden&&last===text&&hint.textContent.trim()===text;
        const ms=Math.min(8000,Math.max(3500,2500+text.length*45));
        function hide(){
            if(!current())return;
            if(busy()){timer=setTimeout(hide,500);return;}
            hint.hidden=true;last='';
        }
        function show(){
            if(!current())return;
            if(busy()){timer=setTimeout(show,500);return;}
            if(lesson.test(text)){
                const count=seen[text];
                const n=Number.isSafeInteger(count)&&count>0?count:0;
                if(n>=TIMES){hint.hidden=true;last='';return;}
                seen[text]=n+1;try{localStorage.setItem(KEY,JSON.stringify(seen));}catch{}
            }
            timer=setTimeout(hide,ms);
        }
        show();
    }
    new MutationObserver(check).observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
    check();
})();
