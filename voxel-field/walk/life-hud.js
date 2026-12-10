'use strict';

function lifeHud(earth,garden,walkTo,react=()=>{}){
    const find=id=>document.getElementById(id);
    const panel=find('cell-actions'), list=find('action-list'),title=find('action-title');
    const goals=find('goals-panel'), profile=find('hero-panel');
    const family=earth.family, format=n=>n.toLocaleString('ru-RU');
    const goalsText=['Вскопай клетку','Посади овощи','Собери урожай'];
    const hero=ResidentChoice.selected;
    const names={resident:'Алёна',mark:'Марк',lina:'Лина',ilya:'Илья'};
    find('hero-name').textContent=names[hero];find('hero-face').src=(typeof ResidentFace!=='undefined'&&ResidentFace.portrait(hero))||'models/'+hero+'-portrait.jpg';
    let areaSeeds=false,cell=null,lastSecond=-1,lastRevision=-1,refreshMarkers=0;
    const pins=new Map();
    function close(){
        panel.hidden=true;cell=null;areaSeeds=false;
    }
    function announce(message){
        const hint=find('hint');hint.textContent=message;hint.hidden=false;
    }
    function row(label,detail,art,fn,disabled=false){
        const b=document.createElement('button'),small=document.createElement('small');
        b.type='button';b.setAttribute('data-art',art);b.append(label);small.textContent=detail;b.append(small);
        b.disabled=disabled;b.onclick=()=>{close();fn();};list.append(b);
    }
    function drawMenu(){
        const p=cell,bed=earth.bedAt(p.x,p.z);
        title.textContent=bed?(gardenCrops[bed.crop]?.name||'Грядка'):'Участок';
        list.replaceChildren();
        if(bed?.crop){
            const crop=gardenCrops[bed.crop],seconds=Math.max(0,Math.ceil((bed.planted+crop.seconds*1000-Date.now())/1000));
            if(seconds===0&&bed.covered)row('Собрать урожай','3 с · +1 в запасы · +5 опыта','confirm',()=>garden.startAt(p,'harvest'));
            else row('Растёт',seconds+' с до сбора','garden-seedling',()=>{},true);
        }else if(bed){
            for(const [id,c] of Object.entries(gardenCrops)){
                row((areaSeeds?'Засеять · ':'Посадить · ')+c.name,'₵ '+c.price+' за клетку · рост '+c.seconds+' с',id==='carrot'?'garden-carrot':'garden-seeds',areaSeeds?()=>garden.selectArea(id):()=>garden.startAt(p,id),family.coins<c.price);
            }
            if(!areaSeeds)row('Засеять площадь','Выбрать культуру','garden-planter',()=>{
                open(p,{clientX:menuPoint.x,clientY:menuPoint.y},true);
            });
        }else if(!earth.landscapeAt(p.x,p.z)&&earth.workable(p.x,p.z)){
            row('Вскопать','3 с · +2 опыта','garden-spade',()=>garden.startAt(p,'dig'));
            row('Вскопать площадь','Выделить клетки','garden-soil',()=>garden.selectArea('dig'));
        }
        row('Идти сюда','','arrow',()=>{garden.cancel();walkTo(p);});
    }
    let menuPoint;
    function open(p,event,area=false){
        areaSeeds=area;menuPoint={x:event.clientX,y:event.clientY};
        cell={x:Math.round(p.x),z:Math.round(p.z)};
        profile.hidden=goals.hidden=true;drawMenu();panel.hidden=false;
        const r=panel.getBoundingClientRect();
        panel.style.left=Math.max(8,Math.min(innerWidth-r.width-8,event.clientX-r.width/2))+'px';
        panel.style.top=Math.max(8,Math.min(innerHeight-r.height-8,event.clientY-r.height-12))+'px';
    }
    find('close-actions').onclick=close;
    document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target))close();
        if(!goals.contains(e.target)&&!find('goals-toggle').contains(e.target))goals.hidden=true;
        if(!profile.contains(e.target)&&!find('hero-toggle').contains(e.target))profile.hidden=true;
    },true);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){close();goals.hidden=profile.hidden=true;}});
    find('goals-toggle').onclick=()=>{goals.hidden=!goals.hidden;};
    find('hero-toggle').onclick=()=>{profile.hidden=!profile.hidden;if(!profile.hidden){find('food-note').textContent='';inventory();}};
    const phone=find('sale-phone');
    let visibleSatiety=-1;
    function inventory(){
        const satiety=earth.satiety(hero);visibleSatiety=satiety;
        find('satiety').textContent='Сытость · '+satiety+' / 100';
        const pantry=find('produce'),sales=find('sale-stock');
        pantry.replaceChildren();sales.replaceChildren();
        const items=Object.entries(foodStock).filter(([id])=>earth.quantity(id)>0);
        if(!items.length){pantry.textContent='Запасы пока пусты.';sales.textContent='Пока нечего продать.';}
        for(const [id,spec] of items){
            const count=earth.quantity(id),label=spec.name+' × '+count;
            const group=document.createElement('div');group.className='food-stack';
            const name=document.createElement('strong');name.textContent=label;group.append(name);
            const button=(parent,label,action,disabled=false)=>{
                const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=disabled;
                b.onclick=()=>{
                    const ok=earth.useFood(id,action,hero);
                    if(ok&&action==='eat')react(Object.hasOwn(fishStock,id)?'sad':'smile');
                    const result=action==='sell'?spec.name+' −1 · +₵ '+spec.sale:action==='cook'?'Готово. Рыба в запасах.':
                        Object.hasOwn(fishStock,id)?'Сырая рыба невкусная. Сытость +'+Math.min(5,100-satiety)+'.':'Вкусно! Сытость +'+Math.min(25,100-satiety)+'.';
                    find(action==='sell'?'sale-note':'food-note').textContent=ok?result:'Действие недоступно.';
                    inventory();
                };parent.append(b);
            };
            if(Object.hasOwn(fishStock,id)){
                button(group,'Приготовить','cook');
                button(group,'Съесть без готовки · +5','eat',satiety>=100);
            }else if(Object.hasOwn(family.cooked,id))button(group,'Съесть · +25','eat',satiety>=100);
            pantry.append(group);
            button(sales,label+' · Продать за ₵ '+spec.sale,'sell');
        }
    }
    function openPhone(){
        find('life-menu').open=false;inventory();find('sale-note').textContent='';phone.showModal();
    }
    find('open-phone').onclick=openPhone;find('menu-phone').onclick=openPhone;
    find('phone-close').onclick=()=>phone.close();
    const thought=find('hero-thought'), picture=find('thought-picture'), smile=find('harvest-smile');
    const reducedMotion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    const thoughtDuration=1650;
    let lastActivity='', lastThought=-Infinity, visibleUntil=0, greeted=false, previousPicked=family.picked;
    let motion=null;
    function showThought(art,time,point,celebrate=false){
        picture.setAttribute('data-art',art);
        smile.hidden=!celebrate;
        lastThought=time;
        visibleUntil=time+thoughtDuration;
        thought.hidden=false;
        thought.style.left=point.x+'px';
        thought.style.top=point.y+'px';
        motion?.cancel();
        const frames=reducedMotion?.matches ? [{opacity:0},{opacity:1,offset:.1},{opacity:1,offset:.86},{opacity:0}] : [
            {opacity:0,transform:'translate(-30%,-85%) scale(.76)'},
            {opacity:1,offset:.16,transform:'translate(-30%,-112%) scale(1.04)'},
            {opacity:1,offset:.26,transform:'translate(-30%,-110%) scale(1)'},
            {opacity:1,offset:.78,transform:'translate(-30%,-111%) scale(1)'},
            {opacity:0,transform:'translate(-30%,-132%) scale(.96)'}
        ];
        motion=thought.animate?.(frames,{duration:thoughtDuration,easing:'ease-out',fill:'both'});
    }
    function update(time,position,project,fishing){
        const action=garden.action;
        const activity=fishing?.biting?'fishing-float':action?.kind==='dig'?'garden-spade':action?.kind==='plant'?'garden-seeds':'';
        const harvested=family.picked>previousPicked && action?.kind==='harvest';
        if(harvested)react('smile');
        const newAction=activity && activity!==lastActivity;
        const shouldShow=newAction && (activity==='fishing-float'||lastThought===-Infinity||time-lastThought>2500);
        if(harvested||shouldShow||!greeted||time<visibleUntil){
            const point=project(position,2.15);
            if(point){
                if(harvested)showThought('harvest-'+action.crop,time,point,true);
                else if(shouldShow)showThought(activity,time,point);
                else if(!greeted){showThought('emotions-wave',time,point);lastThought=-Infinity;}
                greeted=true;
                thought.hidden=time>=visibleUntil;
                thought.style.left=point.x+'px';thought.style.top=point.y+'px';
            }else thought.hidden=true;
        }else thought.hidden=true;
        previousPicked=family.picked;
        lastActivity=activity;
        const sec=Math.floor(Date.now()/1000),changed=lastRevision!==earth.revision;
        if(changed){
            find('wallet').textContent='₵ '+format(family.coins);
            find('level').textContent='Ур. '+(1+Math.floor(family.xp/50));
            find('xp').value=family.xp%50;find('xp').title=family.xp%50+' / 50 опыта';
            const counts=[family.dug,family.sown,family.picked];
            const index=counts.findIndex(n=>n===0);
            find('goal-name').textContent=index<0?'Первые дела выполнены':goalsText[index];
            find('goals-list').replaceChildren(...goalsText.map((text,i)=>{
                const li=document.createElement('li');li.textContent=(counts[i]?'✓ ':'○ ')+text;return li;
            }));
            if(!profile.hidden||phone.open)inventory();
        }
        if(!profile.hidden&&lastSecond!==sec&&earth.satiety(hero)!==visibleSatiety)inventory();
        if(cell&&(changed||lastSecond!==sec))drawMenu();
        if(changed||lastSecond!==sec||time>=refreshMarkers){
            refreshMarkers=time+1200;
            const nearest=[...earth.beds.values()].filter(b=>b.covered&&earth.growth(b)>=1&&Math.hypot(b.x-position.x,b.z-position.z)<40)
                .sort((a,b)=>Math.hypot(a.x-position.x,a.z-position.z)-Math.hypot(b.x-position.x,b.z-position.z)).slice(0,8);
            const keep=new Set(nearest);
            for(const [b,el] of pins)if(!keep.has(b)){el.remove();pins.delete(b);}
            for(const b of nearest)if(!pins.has(b)){
                const el=document.createElement('button');el.className='harvest-pin';const image=document.createElement('img');image.src='models/harvest-'+b.crop+'.png';image.alt='';
                el.append(image);
                el.setAttribute('aria-label','Сбор урожая · '+gardenCrops[b.crop].name);
                el.onclick=()=>{close();garden.startAt(b,'harvest');};find('harvest-pins').append(el);pins.set(b,el);
            }
        }
        for(const [b,el] of pins){
            const point=project(b);el.hidden=!point;
            if(point){el.style.left=point.x+'px';el.style.top=point.y+'px';}
        }
        lastSecond=sec;lastRevision=earth.revision;
    }
    const audio=find('life-sound');
    function soundLabel(){
        audio.setAttribute('data-art',gardenSoundEnabled?'utility-sound':'utility-sound-off');
        audio.textContent=gardenSoundEnabled?'Звук включён':'Звук выключен';
        audio.setAttribute('aria-pressed',String(gardenSoundEnabled));
    }
    audio.onclick=()=>{
        gardenSoundEnabled=!gardenSoundEnabled;
        try{localStorage.setItem('riverside.garden.sound',String(gardenSoundEnabled));}catch{}
        soundLabel();
    };
    soundLabel();
    find('life-save').onclick=()=>{
        find('life-menu').open=false;
        announce(earth.save()?'Прогресс сохранён на этом устройстве.':'Браузер не разрешил сохранить прогресс.');
    };
    find('life-hud').hidden=false;
    return {open,update};
}
