'use strict';
(()=>{
    const standalone=matchMedia('(display-mode: standalone)');
    const android=/Android/.test(navigator.userAgent)||navigator.userAgentData?.platform==='Android';
    // Some Android tablets request the desktop version by default.
    const desktopTablet=/Linux.*Chrome\//.test(navigator.userAgent)&&navigator.maxTouchPoints>1;
    if(!android&&!desktopTablet&&!standalone.matches)return;
    if(window.isSecureContext&&'serviceWorker' in navigator){
        window.addEventListener('load',()=>{
            navigator.serviceWorker.register('./sw.js').catch(()=>{});
        },{once:true});
    }
    const panel=document.getElementById('home-install');
    const button=document.getElementById('install-game');
    const help=document.getElementById('install-help');
    const menu=document.getElementById('life-menu');
    let pending=null,installed=false;
    function update(){
        panel.hidden=installed||standalone.matches;
        help.hidden=true;
    }
    update();
    standalone.addEventListener?.('change',update);
    window.addEventListener('beforeinstallprompt',event=>{
        if(panel.hidden)return;
        event.preventDefault();
        pending=event;
        help.hidden=true;
    });
    window.addEventListener('appinstalled',()=>{
        installed=true;pending=null;update();
    });
    menu.addEventListener('toggle',()=>{help.hidden=true;});
    document.getElementById('settings-back').addEventListener('click',()=>{help.hidden=true;});
    button.addEventListener('click',async()=>{
        const prompt=pending;
        if(!prompt){
            help.hidden=!help.hidden;
            if(!help.hidden)help.scrollIntoView({block:'nearest'});
            return;
        }
        pending=null; // Chrome allows one attempt per event, including dismissal.
        button.disabled=true;
        try{
            await prompt.prompt();
            await prompt.userChoice;
        }catch{
            help.hidden=false;
            help.scrollIntoView({block:'nearest'});
        }finally{button.disabled=false;}
    });
})();
