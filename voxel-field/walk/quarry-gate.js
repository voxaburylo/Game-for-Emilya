'use strict';
function quarryGate({earth,scene,ground,wages}){
    const style=document.createElement('style');
    style.textContent=`
#q-offer button{border:0;border-radius:15px;padding:12px 16px;font:700 15px system-ui;background:#216746;color:#fff;min-height:46px}
body:has(dialog[open],#life-menu[open],#goals-panel:not([hidden]),#hero-panel:not([hidden]),#build-bar:not([hidden])) #q-enter{display:none}
#q-offer{box-sizing:border-box;width:min(350px,92vw);border:0;background:#fffdf4;color:#18392c;border-radius:22px;padding:22px;font:15px/1.45 system-ui}
#q-offer::backdrop{background:#172d23a1}#q-offer h2{font-size:22px;margin:4px 0}#q-offer small{font-weight:700;color:#75633d}
#q-offer footer{display:flex;gap:8px}#q-offer button:last-child{background:#e7ece2;color:#234431}
#q-offer [data-start],#q-offer [data-buy]{display:flex;align-items:center;gap:10px;text-align:left}
#q-offer button img{float:none;margin:0;width:50px;height:50px;object-fit:contain;border-radius:10px}
#q-offer button b{margin-left:auto;font-size:18px;white-space:nowrap}
#q-offer [data-start]{flex:1}
#q-offer [data-buy]{background:#ffcd68;color:#483312;margin-bottom:9px;width:100%}
#q-offer [data-buy]:disabled{background:#ede6d6;color:#685e50}
#q-offer img{width:53px;height:53px;float:right;margin:0 0 4px 5px}
#q-offer button[hidden]{display:none!important}`;
    document.head.append(style);
    const enter=document.createElement('button'),modal=document.createElement('dialog');
    enter.hidden=true;enter.id='q-enter';enter.className='main';modal.id='q-offer';
    modal.innerHTML='<img alt="" src="icons/machines/jcb.webp"><small></small><h2></h2><b></b><p></p><button data-buy><img alt="" src="icons/machines/jcb.webp"><span></span><b></b></button><footer><button data-start><img alt="" src="../ui/toys/spade.webp"><span></span></button><button>Назад</button></footer>';
    document.body.append(enter,modal);
    const signs=[];
    let near,clock=1,refreshBalance;
    function describe(site){
        const saved=quarryRecord(quarryJob(site).key),business=saved?.business;
        const owned=earth.family['pit_'+site.id]===1||quarryEstablished(saved);
        return {site,price:quarryPrices(site),owned,business,loader:business?business.stage>=1:!!saved?.fleet?.jcb?.owned};
    }
    function open(site){
        const {price,owned,business,loader}=describe(site);
        const buy=modal.querySelector('[data-buy]'),start=modal.querySelector('[data-start]');
        const note=modal.querySelector('p');
        modal.querySelector('small').textContent=site.place+' · '+(owned?'Власний кар’єр':'Ділянка на продаж');
        modal.querySelector('h2').textContent=site.name;
        note.textContent=owned?(!loader?'Копай лопатою, продавай матеріал і накопичуй на трактор.':
            'Продай сировину або перероби її для дорожчих замовлень.'):
            'Почни з лопати. Власник отримує ₵ '+price.bag+' за 100 л і може купувати техніку. За наймом — ₵ '+price.hired+'.';
        buy.hidden=owned;
        let previous;
        refreshBalance=()=>{
            const coins=earth.family.coins;
            if(coins===previous)return;
            previous=coins;
            modal.querySelector('h2+b').textContent='У сім’ї ₵ '+coins+' · У касі ₵ '+(business?.cash||0);
            buy.disabled=coins<price.land;
            buy.querySelector('span').textContent=buy.disabled?'Ще ₵ '+(price.land-coins):'Купити кар’єр';
            buy.querySelector('b').textContent='₵ '+price.land;
        };
        refreshBalance();
        start.querySelector('span').textContent=owned?'До кар’єру':'Працювати за наймом';
        function visit(){
            try{
                sessionStorage.setItem('riverside.quarry.return',location.search);
                sessionStorage.setItem('riverside.return',JSON.stringify({x:site.x,y:ground(site.x,site.z),z:site.z,r:0}));
            }catch{}
            const local=location.search&&new URLSearchParams(location.search).get('online')==='0';
            modal.close();location.assign('quarry.html?site='+site.id+(local?'&online=0':''));
        }
        buy.onclick=()=>{
            if(owned||buy.disabled)return;
            if(!quarryDeed(earth,site)){note.textContent='Купівлю не збережено. Перевір баланс і вільне місце.';return;}
            buy.disabled=true;visit();
        };
        modal.querySelector('button:last-child').onclick=()=>modal.close();
        modal.querySelector('[data-start]').onclick=()=>{
            if(!earth.save()){modal.querySelector('p').textContent='Не удалось сохранить игру. Проверь свободное место.';return;}
            visit();
        };
        modal.showModal();
    }
    enter.onclick=()=>{if(near)open(near);};
    function sign(site){
        const c=document.createElement('canvas');c.width=512;c.height=128;
        const ctx=c.getContext('2d');ctx.fillStyle='#194735';ctx.fillRect(0,0,512,128);
        ctx.fillStyle='#ffd060';ctx.fillRect(0,114,512,14);
        ctx.fillStyle='white';ctx.font='bold 43px system-ui';ctx.textAlign='center';ctx.fillText(site.name,308,73,380);
        const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
        // Экскаватор на табличке: что здесь карьер, видно и без чтения.
        const pic=new Image();pic.onload=()=>{ctx.drawImage(pic,6,6,102,102);tex.needsUpdate=true;};pic.src='icons/machines/jcb.webp';
        const label=new THREE.Sprite(new THREE.SpriteMaterial({map:tex}));
        label.position.set(site.x,ground(site.x,site.z)+3.6,site.z);label.scale.set(4,1,1);scene.add(label);
        return label;
    }
    function update(p,driving,dt){
        if(modal.open)refreshBalance();
        if((clock+=dt)<.3)return;
        clock=0;near=null;
        quarrySites.forEach((site,i)=>{
            const d=(p.x-site.x)**2+(p.z-site.z)**2;
            if(d<45*45&&!signs[i])signs[i]=sign(site);
            if(signs[i])signs[i].visible=d<45*45&&d>36;
            if(d<36)near=site;
        });
        enter.hidden=!near||driving;
        if(near)WorldPins.set(enter,{img:'icons/machines/jcb.webp',label:near.name,soft:true,at:{x:p.x,y:p.y+2.9,z:p.z}});   // над героем: виден, даже если карьер за спиной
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
    return {update,open,list:()=>quarrySites.map(describe)};
}
