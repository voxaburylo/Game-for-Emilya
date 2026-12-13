'use strict';
// A returning Safari tab can stay alive across releases. Never interrupt a save
// or an action. Offer a new navigation only when the player opens the menu.
(()=>{
    const menu=document.getElementById('life-menu'),link=document.getElementById('release-update');
    const current=document.getElementById('loading-version')?.textContent;
    if(!menu||!link||!current)return;
    function newer(version){
        const pattern=/^v(\d+)\.(\d+)(?:-rc(\d+))?$/;
        const a=pattern.exec(version),b=pattern.exec(current);
        if(!a||!b)return false;
        for(let i=1;i<=3;i++){
            const left=Number(a[i]??Infinity),right=Number(b[i]??Infinity);
            if(left!==right)return left>right;
        }
        return false;
    }
    let last=0;
    async function check(){
        if(document.hidden||Date.now()-last<60000)return;
        last=Date.now();
        try{
            const response=await fetch('./index.html',{cache:'no-store'});
            if(!response.ok)return;
            const version=(await response.text()).match(/id="loading-version">([^<]+)</)?.[1];
            if(!newer(version))return;
            const url=new URL(location.href);
            url.searchParams.set('v',version.slice(1));
            link.href=url.href;
            link.textContent='Обновить игру до '+version;
            link.hidden=false;
        }catch{/* Allow offline play. */}
    }
    menu.addEventListener('toggle',()=>{if(menu.open)check();});
    window.addEventListener('pageshow',e=>{if(e.persisted)check();});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
})();
