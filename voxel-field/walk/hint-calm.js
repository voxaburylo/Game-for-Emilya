'use strict';
// Меньше подсказок: нижняя подсказка (#hint) сама прячется через несколько секунд,
// а обучающие подсказки («Коснись…», «Нажми…», «Протяни…») показываются
// не больше 2 раз за всё время на этом устройстве, а опытному игроку (уровень 5 и выше) —
// никогда: все уроки лежат в ☰ → «Как играть». Нажатие на подсказку убирает её сразу.
(()=>{
    const hint=document.getElementById('hint');if(!hint)return;
    const KEY='riverside.hints.seen',TIMES=2,SKILLED=5;
    // Игра на украинском переводит подсказку на лету (ui/uk.js), поэтому
    // обучающие подсказки узнаём и по-русски, и по-украински.
    const lesson=/^(Джойстик|Коснись|Торкнися|Нажми|Натисни|Протяни|Протягни|Проведи|Начни мазок|Почни мазок|Свайп|Шаг \d|Крок \d)/;
    let seen={};
    try{
        const saved=JSON.parse(localStorage.getItem(KEY));
        if(saved&&typeof saved==='object'&&!Array.isArray(saved))seen=saved;
    }catch{}
    const level=()=>+(document.getElementById('level')?.textContent||'').replace(/\D/g,'')||0;
    let last='',timer=0;
    // The panel may have opened after the hint appeared. Only count time when
    // the hint can actually be read, including on return from a background tab.
    function obscured(){
        if(document.hidden||document.body.classList.contains('home-picking')||
            document.querySelector('#status:not([hidden]),dialog[open],#life-menu[open]'))return true;
        const style=getComputedStyle(hint);
        return style.visibility!=='visible'||style.display==='none';
    }
    globalThis.hintObscured=obscured;
    function check(){
        const text=(hint.textContent||'').trim();
        if(hint.hidden||!text){last='';clearTimeout(timer);return;}
        if(text===last)return;last=text;clearTimeout(timer);
        if(lesson.test(text)){
            if(level()>=SKILLED){hint.hidden=true;return;}
            const count=seen[text];
            const n=Number.isSafeInteger(count)&&count>0?count:0;
            if(n>=TIMES){hint.hidden=true;return;}
            seen[text]=n+1;try{localStorage.setItem(KEY,JSON.stringify(seen));}catch{}
        }
        let remaining=Math.min(5000,Math.max(2500,1500+text.length*45));
        function tick(){
            if(hint.hidden||hint.textContent.trim()!==text)return;
            if(!obscured()&&!hint.matches(':focus-visible'))remaining-=500;
            if(remaining>0)timer=setTimeout(tick,500);
            else{hint.hidden=true;last='';}
        }
        timer=setTimeout(tick,500);
    }
    new MutationObserver(check).observe(hint,{attributes:true,attributeFilter:['hidden'],childList:true,characterData:true,subtree:true});
    hint.addEventListener?.('click',()=>{hint.hidden=true;});
    check();
})();
