'use strict';
// Меньше подсказок: нижняя подсказка (#hint) сама прячется через несколько секунд,
// а обучающие подсказки («Коснись…», «Нажми…», «Протяни…») показываются
// не больше 2 раз за всё время на этом устройстве.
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
    function check(){
        const text=(hint.textContent||'').trim();
        if(hint.hidden||!text){last='';clearTimeout(timer);return;}
        if(text===last)return;last=text;clearTimeout(timer);
        if(lesson.test(text)){
            const count=seen[text];
            const n=Number.isSafeInteger(count)&&count>0?count:0;
            if(n>=TIMES){hint.hidden=true;return;}
            seen[text]=n+1;try{localStorage.setItem(KEY,JSON.stringify(seen));}catch{}
        }
        const ms=Math.min(8000,Math.max(3500,2500+text.length*45));
        // Пока игра грузится или открыто окно выбора, подсказку не видно: время ещё не идёт.
        const busy=()=>{const st=document.getElementById('status');return (st&&!st.hidden)||document.body.classList.contains('home-picking')||!!document.querySelector('dialog[open]');};
        const wait=()=>{timer=setTimeout(()=>{if(busy())return wait();timer=setTimeout(()=>{if(hint.textContent.trim()===text){hint.hidden=true;last='';}},ms);},busy()?500:0);};
        wait();
    }
    new MutationObserver(check).observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
    check();
})();
