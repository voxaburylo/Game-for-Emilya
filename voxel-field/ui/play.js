'use strict';
(()=>{
    const byId=id=>document.getElementById(id);
    const menu=byId('life-menu'),panel=menu.querySelector('.life-card'),heading=byId('play-heading');
    const settings=byId('play-settings'),back=byId('settings-back'),summary=menu.querySelector('summary');
    function page(on,focus=true){
        menu.classList.toggle('preferences',on);
        heading.textContent=on?'Настройки':'Меню';
        settings.setAttribute('aria-expanded',String(on));
        panel.scrollTop=0;
        if(focus)(on?back:settings).focus({preventScroll:true});
    }
    menu.addEventListener('toggle',()=>{
        if(!menu.open)page(false,false);
        summary.setAttribute('aria-label',menu.open?'Закрыть меню':'Меню');
    });
    settings.onclick=()=>page(true);
    back.onclick=()=>page(false);
    byId('play-close').onclick=()=>{menu.open=false;summary.focus();};
    document.addEventListener('keydown',e=>{
        if(e.key==='Escape'&&menu.open&&menu.classList.contains('preferences')&&!document.querySelector('dialog[open]')){
            e.preventDefault();page(false);
        }
    },true);

    // Native modal keeps world taps, focus and Escape inside the confirmation.
    const dlg=document.createElement('dialog');dlg.id='item-view';
    dlg.setAttribute('aria-labelledby','item-heading');
    dlg.innerHTML='<header><h2 id="item-heading"></h2><button type="button" aria-label="Закрыть" autofocus>×</button></header>'+
        '<div class="item-model"><img alt=""><canvas hidden width="392" height="284" tabindex="0" aria-label="Повернуть предмет пальцем или стрелками"></canvas></div>'+
        '<p role="status"></p><footer><button type="button">Назад</button><button class="accept" type="button"></button></footer>';
    document.body.append(dlg);
    const canvas=dlg.querySelector('canvas'),photo=dlg.querySelector('img'),note=dlg.querySelector('p');
    const [close,cancel,accept]=dlg.querySelectorAll('button');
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
        dlg.classList.toggle('danger',danger);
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
})();
