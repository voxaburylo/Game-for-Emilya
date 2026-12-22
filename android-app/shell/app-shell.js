'use strict';
// Мостик между игрой и телефоном. Есть только в приложении, на сайт не попадает.
(()=>{
    const {registerPlugin,Capacitor}=globalThis.capacitorExports||{};
    if(!Capacitor?.isNativePlatform())return;
    const App=registerPlugin('App'),Share=registerPlugin('Share'),AppUpdate=registerPlugin('AppUpdate');
    const quiet=p=>p?.catch?.(()=>{});

    // «Установить игру» внутри установленной игры не нужно.
    const css=document.createElement('style');
    css.textContent='#home-install{display:none!important}';
    document.head.append(css);

    // В окне приложения нет системного «Поделиться», даём игре настоящее.
    if(!navigator.share)navigator.share=({title,text,url}={})=>Share.share({title,text,url});

    // Кнопка «Назад» телефона: закрывает верхнее окно, потом меню, потом сворачивает игру.
    App.addListener('backButton',()=>{
        const open=[...document.querySelectorAll('dialog[open]')].pop();
        if(open){
            // Как клавиша Esc: окно само решает, можно ли его закрыть.
            if(open.dispatchEvent(new Event('cancel',{cancelable:true})))open.close();
            return;
        }
        const menu=document.querySelector('details#life-menu[open]');
        if(menu){menu.removeAttribute('open');return;}
        if(!/\/walk\/(index\.html)?$/.test(location.pathname)){history.back();return;}
        quiet(App.minimizeApp());
    });

    // Приглашение друга открывает ту же комнату.
    const enter=url=>{
        let room;
        try{room=new URL(url).searchParams.get('room');}catch{return;}
        room=(room||'').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40);
        if(room&&room!==new URLSearchParams(location.search).get('room'))location.replace('/walk/index.html?room='+room);
    };
    App.addListener('appUrlOpen',({url})=>enter(url));

    const once=key=>{if(sessionStorage.getItem(key))return false;sessionStorage.setItem(key,'1');return true;};
    if(once('app-started')){
        quiet(App.getLaunchUrl().then(r=>{if(r?.url)enter(r.url);}));
        // Новая версия в магазине: полноэкранное окно Google Play до начала игры.
        // Без интернета, при отказе или не из магазина игра просто запускается.
        // 2 — обновление есть, 3 — прошлое обновление прервали.
        quiet(AppUpdate.getAppUpdateInfo().then(i=>{
            if(i.updateAvailability===3||i.updateAvailability===2&&i.immediateUpdateAllowed)return AppUpdate.performImmediateUpdate();
        }));
    }
})();
