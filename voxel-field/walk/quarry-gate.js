'use strict';
function quarryGate({earth,scene,ground,wages}){
    const style=document.createElement('style');
    style.textContent=`
#q-enter,#q-offer button{border:0;border-radius:15px;padding:12px 16px;font:700 15px system-ui;background:#216746;color:#fff;min-height:46px}
#q-enter{position:fixed;top:36%;left:50%;transform:translate(-50%,-50%);z-index:5;white-space:nowrap;box-shadow:0 3px 14px #142b2145}
body:has(dialog[open],#life-menu[open],#goals-panel:not([hidden]),#hero-panel:not([hidden]),#build-bar:not([hidden])) #q-enter{display:none}
#q-offer{box-sizing:border-box;width:min(350px,92vw);border:0;background:#fffdf4;color:#18392c;border-radius:22px;padding:22px;font:15px/1.45 system-ui}
#q-offer::backdrop{background:#172d23a1}#q-offer h2{font-size:22px;margin:4px 0}#q-offer small{font-weight:700;color:#75633d}
#q-offer footer{display:flex;gap:8px}#q-offer button:last-child{background:#e7ece2;color:#234431}
#q-offer [data-start]{flex:1}`;
    document.head.append(style);
    const enter=document.createElement('button'),modal=document.createElement('dialog');
    enter.hidden=true;enter.id='q-enter';modal.id='q-offer';
    modal.innerHTML='<small></small><h2></h2><b></b><p></p><footer><button data-start>Начать смену</button><button>Назад</button></footer>';
    document.body.append(enter,modal);
    const signs=[];
    let near,clock=1;
    function open(site){
        const job=quarryJob(site);
        const s=job.status(job.total());
        modal.querySelector('small').textContent=site.place+' · '+s.building;
        modal.querySelector('h2').textContent=site.name;
        modal.querySelector('b').textContent=site.product+' · '+Math.floor(s.progress*100)/100+' / '+s.target+' м³ · ₵ '+s.pay;
        modal.querySelector('p').textContent='Погрузчик выдадут на месте. Набери грунт и высыпь на зелёную решётку. '+(s.next?'За этот заказ построим '+s.next.toLowerCase()+'.':'Приёмка работает по высшей ставке.');
        modal.querySelector('button:last-child').onclick=()=>modal.close();
        modal.querySelector('[data-start]').onclick=()=>{
            if(!earth.save()){modal.querySelector('p').textContent='Не удалось сохранить игру. Проверь свободное место.';return;}
            try{sessionStorage.setItem('riverside.quarry.return',location.search);}catch{}
            location.assign('quarry.html?site='+site.id);
        };
        modal.showModal();
    }
    enter.onclick=()=>{if(near)open(near);};
    function sign(site){
        const c=document.createElement('canvas');c.width=512;c.height=128;
        const ctx=c.getContext('2d');ctx.fillStyle='#194735';ctx.fillRect(0,0,512,128);
        ctx.fillStyle='#ffd060';ctx.fillRect(0,114,512,14);
        ctx.fillStyle='white';ctx.font='bold 43px system-ui';ctx.textAlign='center';ctx.fillText(site.name,256,73,475);
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
        const label=new THREE.Sprite(new THREE.SpriteMaterial({map:tex}));
        label.position.set(site.x,ground(site.x,site.z)+3.6,site.z);label.scale.set(4,1,1);scene.add(label);
        return label;
    }
    function update(p,driving,dt){
        if((clock+=dt)<.3)return;
        clock=0;near=null;
        quarrySites.forEach((site,i)=>{
            const d=(p.x-site.x)**2+(p.z-site.z)**2;
            if(d<45*45&&!signs[i])signs[i]=sign(site);
            if(signs[i])signs[i].visible=d<45*45&&d>36;
            if(d<36)near=site;
        });
        enter.hidden=!near||driving;
        if(near)enter.textContent=near.name+' ›';
    }
    function receipt(sum){
        if(!sum)return;
        const tip=document.getElementById('hint');
        if(!tip)return;
        const text='Смена оплачена · +₵ '+sum;
        tip.textContent=text;tip.hidden=false;
        setTimeout(()=>{if(tip.textContent===(globalThis.ukTr||String)(text))tip.hidden=true;},3600);
    }
    receipt(wages);
    addEventListener('pageshow',e=>{if(e.persisted)receipt(collectQuarryPay(earth));});
    return {update,open};
}
