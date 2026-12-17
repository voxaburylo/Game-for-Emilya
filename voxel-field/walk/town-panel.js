'use strict';

function townPanel({read,locate,notes}){
    const dialog=document.createElement('dialog');
    dialog.id='town-directory';dialog.setAttribute('aria-labelledby','town-heading');
    dialog.innerHTML=`<header><button type="button" aria-label="Назад" hidden>‹</button>
        <div><h2 id="town-heading">Горожане</h2><small></small></div>
        <button type="button" aria-label="Закрыть">×</button></header><section></section>`;
    document.body.append(dialog);
    const entry=document.getElementById('town-open'),[back,close]=dialog.querySelectorAll('button');
    const heading=dialog.querySelector('h2'),clock=dialog.querySelector('small'),content=dialog.querySelector('section');
    let selected=null,rows=[],timer,schedule;
    const create=(tag,text,cls)=>{
        const el=document.createElement(tag);
        if(cls)el.className=cls;
        if(text!=null)el.textContent=text;
        return el;
    };
    function portrait(r){
        const image=create('img');image.src='models/look-'+r.look+'.jpg?v=people5';image.alt='';
        return image;
    }
    function status(s){
        return s.walk?s.action:s.at.place+' · '+s.action;
    }
    function open(index=null){
        selected=index;
        const {town}=read();
        schedule=town;
        content.replaceChildren();back.hidden=index===null;
        if(index===null){
            heading.textContent='Горожане';
            rows=town.map(r=>{
                const row=create('button',null,'town-row'),label=create('span');
                label.append(create('b',r.name+' · '+r.job),create('small'));
                row.append(portrait(r),label,create('i','›'));
                row.onclick=()=>open(r.i);content.append(row);
                return row.querySelector('small');
            });
        }else{
            const r=town[index],friend=town[r.friend];
            heading.textContent=r.name;
            const intro=create('div',null,'town-intro'),info=create('div');
            info.append(create('b',r.job+' · '+r.trait),create('small',r.home),create('small',null,'town-money'),create('small',null,'town-you'));
            intro.append(portrait(r),info);
            const now=create('div',null,'town-now');
            now.append(create('b'),create('small'));
            const map=create('button','Показать на карте','town-map');
            map.onclick=()=>{dialog.close();locate(index);};
            const bond=create('button',null,'town-bond');
            bond.append(portrait(friend),create('span'),create('i','›'));
            bond.onclick=()=>open(r.friend);
            content.append(intro,now,map,bond,create('h3','Распорядок дня'));
            content.append(create('small','Время выхода → прибытие','town-key'));
            rows=r.agenda.map(a=>{
                const row=create('div',null,'town-line');
                const arrival=TownLife.time(Math.ceil(a.arrive));
                const when=create('time',TownLife.time(a.at));
                if(a.length)when.append(create('small','→ '+arrival));
                row.append(when,create('span',a.action+(a.length?' · '+a.place:'')));
                if(a.amount)row.append(create('small','−'+Math.abs(a.amount)+' ₵'));
                content.append(row);return row;
            });
        }
        refresh();
        if(!dialog.open)dialog.showModal();
        content.scrollTop=0;
        (index===null?close:back).focus({preventScroll:true});
    }
    function refresh(){
        const {town,states,total}=read();
        if(schedule!==town){open(selected);return;}
        clock.textContent='День '+(1+Math.floor(total/1440))+' · '+TownLife.time(total)+' · '+(TownLife.raining(total)?'Дождь':'Ясно');
        if(selected===null){
            rows.forEach((row,i)=>{const t=status(states[i]);if(row.textContent!==t)row.textContent=t;});
            return;
        }
        const r=town[selected],s=states[selected];
        content.querySelector('.town-money').textContent=s.cash+' ₵  ·  '+(r.i===6?'Карманные':'За смену')+' +'+r.pay+' ₵';
        const entry=notes.read(r.i);
        const progress=entry.days===0?'Поговори при встрече':
            entry.days===1?'Ещё два дня до дружбы':entry.days===2?'Ещё день до дружбы':
            entry.days<7?'Дней общения '+entry.days+' из 7':'Рады тебе каждый день';
        const you=content.querySelector('.town-you');
        you.textContent=TownStories.level(entry.days)+' · '+progress;
        content.querySelector('.town-now b').textContent=status(s);
        const next=s.next||r.agenda[1];
        content.querySelector('.town-now small').textContent=s.waiting?'Дальше · '+s.at.place:s.walk?
            'Прибытие в '+TownLife.time(Math.ceil(s.at.arrive))+' · '+s.at.action:
            (!s.next?'Завтра в ':'Дальше в ')+TownLife.time(next.at)+' · '+next.action;
        content.querySelector('.town-bond span').textContent=town[r.friend].name+' · Дружба '+s.bond+'/100';
        rows.forEach((row,i)=>row.classList.toggle('current',s.at===r.agenda[i]));
    }
    entry.onclick=()=>{
        document.getElementById('life-menu').open=false;
        open();clearInterval(timer);timer=setInterval(refresh,1000);
    };
    back.onclick=()=>open();close.onclick=()=>dialog.close();
    dialog.oncancel=e=>{if(selected!==null){e.preventDefault();open();}};
    dialog.onclose=()=>clearInterval(timer);
}
