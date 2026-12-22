'use strict';
(()=>{
    const byId=id=>document.getElementById(id);
    const menu=byId('life-menu'),panel=menu.querySelector('.life-card'),heading=byId('play-heading');
    const settings=byId('play-settings'),work=byId('open-work'),back=byId('settings-back'),summary=menu.querySelector('summary');
    // Страницы меню: главная (6 плиток), «Работа» и настройки .
    const pages={preferences:['Настройки',settings],work:['Работа',work]};
    let shown='';
    function page(name,focus=true){
        const from=pages[shown]?.[1];shown=name;
        for(const [key,[,button]] of Object.entries(pages)){
            menu.classList.toggle(key,key===name);button.setAttribute('aria-expanded',String(key===name));
        }
        heading.textContent=pages[name]?.[0]||'Меню';
        panel.scrollTop=0;
        if(focus)(name?back:from||settings).focus({preventScroll:true});
    }
    menu.addEventListener('toggle',()=>{
        if(!menu.open)page('',false);
        summary.setAttribute('aria-label',menu.open?'Закрыть меню':'Меню');
    });
    settings.onclick=()=>page('preferences');
    work.onclick=()=>page('work');
    back.onclick=()=>page('');
    byId('play-close').onclick=()=>{menu.open=false;summary.focus();};
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&menu.open&&shown&&!document.querySelector('dialog[open]')){
            e.preventDefault();page('');
        }
    },true);

    // Native modal keeps world taps, focus and Escape inside the confirmation.
    const dlg=document.createElement('dialog');dlg.id='item-view';
    dlg.setAttribute('aria-labelledby','item-heading');
    dlg.innerHTML='<header><h2 id="item-heading"></h2><button type="button" aria-label="Закрыть" autofocus>×</button></header>'+
        '<div class="item-model"><img alt=""><canvas hidden width="392" height="284" tabindex="0" aria-label="Повернуть предмет пальцем или стрелками"></canvas></div>'+
        '<div class="item-amount" hidden><div class="amount-picks"></div><div class="amount-step"><button type="button" aria-label="Меньше">−</button>'+
        '<input type="range" min="1" step="1" aria-label="Сколько продать"><button type="button" aria-label="Больше">+</button></div></div>'+
        '<p role="status"></p><footer><button type="button">Назад</button><button class="accept" type="button"></button></footer>';
    document.body.append(dlg);
    const canvas=dlg.querySelector('canvas'),photo=dlg.querySelector('img'),note=dlg.querySelector('p');
    const close=dlg.querySelector('header button'),[cancel,accept]=dlg.querySelectorAll('footer button');
    const amount=dlg.querySelector('.item-amount'),picks=amount.querySelector('.amount-picks');
    const range=amount.querySelector('input'),[less,more]=amount.querySelectorAll('.amount-step button');
    let current=null,stop;
    function finish(ok=false){
        const was=current;
        if(!was)return;
        current=null;stop?.();stop=null;
        if(dlg.open)dlg.close();
        if(ok)was.run();
    }
    dlg.addEventListener('cancel',e=>{e.preventDefault();finish();});
    dlg.addEventListener('close',()=>{if(!dlg.open)finish();});
    close.onclick=cancel.onclick=()=>finish();
    accept.onclick=()=>finish(true);
    function confirmItem({label,image,art,action,detail='',run,danger=false,model}){
        if(current)return;
        const request=current={run};
        amount.hidden=true;dlg.classList.toggle('danger',danger);
        byId('item-heading').textContent=label;
        const slot=photo.parentElement;
        if(art)slot.dataset.art=art;else slot.removeAttribute('data-art');
        photo.hidden=!image;if(image)photo.src=image;
        canvas.hidden=true;
        accept.textContent=action;accept.disabled=false;accept.classList.remove('short');
        note.textContent=detail;
        dlg.showModal();
        if(model)model().then(obj=>{
            if(current!==request||!dlg.open)return;
            stop=globalThis.ModelView?.view(canvas,obj);
            if(stop){photo.hidden=true;note.textContent='Проведи по предмету, чтобы повернуть';}
        }).catch(()=>{if(current===request)note.textContent='Показана картинка из каталога';});
    }
    globalThis.confirmItem=confirmItem;

    // Продать сразу много (22.12): то же окно, но с выбором количества — ползунок, −/+ и быстрые
    // кнопки 1 / 10 / 50 / «всё» (рюкзак). На зелёной кнопке всегда вся сумма. run(штук, сумма).
    function sellAmount({label,art,have,left=have,total,run}){
        if(current||have<1)return;
        let n=1,sum=0;
        confirmItem({label,art,action:'',run:()=>run(n,sum)});
        function set(value){
            n=Math.max(1,Math.min(have,Math.round(value)||1));sum=total(n);
            range.value=n;less.disabled=n<=1;more.disabled=n>=have;
            for(const b of picks.children)b.setAttribute('aria-pressed',String(+b.dataset.n===n));
            byId('item-heading').textContent=label+' × '+n;
            accept.textContent='Продать за ₵ '+sum;
            note.textContent='Останется '+(left-n)+(sum<n*total(1)?' · чем больше сразу, тем дешевле ↓':'');
        }
        range.max=have;amount.hidden=have<2;
        picks.replaceChildren(...[...[1,10,50].filter(k=>k<have),have].map(k=>{
            const b=document.createElement('button');b.type='button';b.dataset.n=k;b.textContent=k;
            if(k===have){b.className='all';b.setAttribute('aria-label','Продать всё: '+k);}
            b.onclick=()=>set(k);return b;
        }));
        range.oninput=()=>set(+range.value);
        less.onclick=()=>set(n-1);more.onclick=()=>set(n+1);
        set(1);
    }
    globalThis.sellAmount=sellAmount;
})();
