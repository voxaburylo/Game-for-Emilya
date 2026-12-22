'use strict';

// У гостей своя шкала радости. У детей и других игроков уже есть состояние
// в family.js и mood.js. В чате передаём только номер заготовленной реплики.
const SocialTalk=(()=>{
    const residents=typeof ResidentChoice!=='undefined'&&ResidentChoice.names||{resident:'Алёна',mark:'Марк',lina:'Лина',ilya:'Илья',elina:'Эмилия'};
    const actions={
        joke:{title:'Пошутить',icon:'laugh',gain:12,gesture:'laugh',lines:[
            ['Как корова отвечает на звонок? Му-алло!','Ха-ха! А кот скажет «мяу-алло»!'],
            ['Зачем рыбе зонтик? Чтобы не промокнуть!','Хи-хи! Ей ещё и сапожки нужны!'],
            ['Какой чай пьют коты? Мурмеладный!','Ха-ха! С мышиным печеньем?']]},
        talk:{title:'Как дела?',icon:'chat',gain:5,gesture:'wave',lines:[
            ['Как у тебя дела?','Хорошо! Смотри, облако похоже на зайца.'],
            ['Что сегодня было интересного?','На речке утята плыли друг за другом!'],
            ['О чём мечтаешь?','Построить домик на дереве. А ты?']]},
        cheer:{title:'Подбодрить',icon:'cheer',gain:10,gesture:'happy',lines:[
            ['У тебя всё получится! Я рядом.','Спасибо! Теперь мне смелее.'],
            ['Если будет трудно, попробуем вместе!','Вместе точно справимся!']]},
        wave:{title:'Помахать',icon:'wave',gain:4,gesture:'wave',lines:[
            ['Привет!','Привет! Как здорово, что мы встретились!'],['Вот и я!','А я тебя уже жду!']]},
        praise:{title:'Похвалить',icon:'stars',gain:8,gesture:'happy',lines:[
            ['Ты умеешь дружить!','Мне так приятно это слышать!'],['У тебя отличные идеи!','Спасибо! А давай ещё что-нибудь придумаем!']]},
        riddle:{title:'Загадка',icon:'help',gain:7,gesture:'laugh',lines:[
            ['Кто зимой белый, а летом серый?','Заяц!'],['Что идёт без ног и стучит по крыше?','Дождик!']]},
        thanks:{title:'Спасибо',icon:'bouquet',gain:6,gesture:'happy',lines:[
            ['Спасибо, что ты рядом!','И тебе спасибо!'],['Спасибо за дружбу!','Мне так хорошо с тобой!']]}
    };
    const puzzles=[
        {line:'Кто мурлычет и умывается лапкой?',hint:'Подсказка — любит спать на подоконнике.',answer:'cat',
            choices:[['Собака','dog'],['Кошка','cat'],['Курица','hen']]},
        {line:'У кого есть чешуя, хвост и плавники?',hint:'Ищи в реке!',answer:'fish',
            choices:[['Рыба','fish'],['Кошка','cat'],['Собака','dog']]},
        {line:'Что за круглый фрукт растёт на дереве?',hint:'Из него делают вкусный сок.',answer:'apple',
            choices:[['Мяч','ball_game'],['Яйцо','egg'],['Яблоко','apple']]}
    ];
    function guestMood(store,now=Date.now){
        // Персональное состояние, независимое от выбора героя и сохранения мира.
        const cache=new Map(),key='riverside.guest.joy.v1.';
        function read(model){
            if(!Object.hasOwn(residents,model))throw new RangeError('Unknown guest');
            if(!cache.has(model)){
                let s;
                try{s=JSON.parse(store.getItem(key+model));}catch{}
                if(!s||!Number.isFinite(s.joy)||s.joy<0||s.joy>100||!Number.isFinite(s.at)||s.at>now())s={joy:55,at:0};
                cache.set(model,s);
            }
            return cache.get(model);
        }
        function joy(model){
            const s=read(model);
            return Math.round(55+(s.joy-55)*Math.exp(-Math.max(0,now()-s.at)/7200000));
        }
        function act(model,kind){
            const action=actions[kind],s=read(model),before=joy(model);
            const gain=s.last===kind&&now()-s.at<20000?0:action.gain;
            Object.assign(s,{joy:Math.min(100,before+gain),at:now(),last:kind});
            try{store.setItem(key+model,JSON.stringify(s));}catch{}
            return s.joy-before;
        }
        return {joy,act};
    }
    // Нажатие выбирает ближайшее к камере тело вдоль луча, независимо от
    // порядка жителей в списке. Земля перед персонажем закрывает его.
    function pick(THREE,ray,targets,limit=Infinity){
        let closest=null;
        const near=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3();
        for(const t of targets){
            if(!t.body.visible)continue;
            const h=t.height,r=Math.max(.19,Math.min(.31,h*.19));
            a.copy(t.body.position);b.copy(a);a.y+=r;b.y+=h-r;
            const d2=ray.distanceSqToSegment(a,b,near);
            if(d2>r*r)continue;
            const d=near.distanceTo(ray.origin)-Math.sqrt(r*r-d2);
            if(d<limit){limit=d;closest=t;}
        }
        return closest;
    }
    // Одно подтверждение на одну конкретную реплику. Удалённый игрок
    // сам применяет эффект. Его еда, энергия и шкала радости остаются у него.
    function connect({send,find,receive,confirm,now=Date.now}){
        let seq=0,pending=null,next=0;
        const seen=new Map();
        function say(id,kind,variant){
            const item={id,kind,seq:++seq,until:now()+6000};
            pending=item;send(id,{kind,variant,seq:item.seq});
        }
        function incoming(id,msg){
            const t=find(id);
            if(!t||!msg||!Number.isSafeInteger(msg.seq)||msg.seq<=0)return;
            if(msg.ack===true){
                if(pending?.id!==id||msg.seq!==pending.seq||now()>pending.until||
                    !Number.isInteger(msg.delta)||msg.delta<0||msg.delta>100)return;
                const done=pending;pending=null;confirm(t,done.kind,msg.delta);return;
            }
            if(typeof msg.kind!=='string'||!Object.hasOwn(actions,msg.kind)||!Number.isInteger(msg.variant))return;
            const phrase=actions[msg.kind].lines[msg.variant]?.[0];
            if(!phrase||msg.seq<=(seen.get(id)||0)||now()<next)return;
            seen.set(id,msg.seq);next=now()+2500;
            const delta=receive(t,msg.kind,phrase);
            send(id,{seq:msg.seq,ack:true,delta});
        }
        return {incoming,say,cancel(){pending=null;}};
    }
    let secondEye;
    function eyePoint(t,point){
        const j=t.actor?.joints;
        if(j?.eyel&&j.eyer){
            // У Эмилии шарнир головы расположен ниже глаз.
            secondEye??=point.clone();
            return j.eyel.getWorldPosition(point).lerp(j.eyer.getWorldPosition(secondEye),.5);
        }
        if(j?.head)return j.head.getWorldPosition(point);
        point.copy(t.body.position);point.y+=.89*t.height;
        return point;
    }
    function focus(hero,people,last,collision,guest){
        const p=hero.position,fx=-Math.sin(hero.rotation.y),fz=-Math.cos(hero.rotation.y);
        let best=Infinity,chosen=null;
        for(const t of people){
            if(t.sleeping||!t.body.visible)continue;
            const q=t.body.position,dx=q.x-p.x,dz=q.z-p.z,d=Math.hypot(dx,dz);
            if(d<=.12||d>=7||Math.abs(q.y-p.y)>1.6)continue;
            const facing=(dx*fx+dz*fz)/d;
            if(facing<=-.2)continue;
            // Сохраняем зрительный контакт, когда два человека идут рядом.
            // Идентификатор стабилен и при пересоздании сетевой записи.
            const same=last&&last.id===t.id;
            const score=d+.55*(1-facing)-(same ? .7 : 0);
            if(score>=best)continue;
            const margin=t===guest?.36:t.stage==='baby'?.86:0;
            const k=Math.max(0,1-margin/d);
            if(!collision.clearInteraction(p.x,p.z,p.x+dx*k,p.z+dz*k))continue;
            best=score;chosen=t;
        }
        return chosen;
    }
    return {residents,actions,puzzles,guestMood,pick,connect,focus,eyePoint};
})();

function createSocial(THREE,{scene,camera,person,chosen,family,net,dine,citizens=()=>[],collision,floor,riverLevel,limit,load,shadow,blocked,leaving,stop}){
    const {residents,guestMood,actions}=SocialTalk;
    const hero=person.body,p=hero.position,point=new THREE.Vector3(),eye=new THREE.Vector3();
    const localPerson={body:hero,actor:person,height:person.height};
    const moods=guestMood({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)});
    const cache=new Map();
    let guest=null,active=null,generation=0,lastReward=-Infinity,lastCheck=0;
    const otherTargets=()=>[...(family?.socialTargets()||[]),...(net.socialTargets?.()||[]),...citizens()];
    const targets=()=>guest?[guest,...otherTargets()]:otherTargets();
    function near(t){
        if(!t?.body.visible)return false;
        const q=t.body.position,d=Math.hypot(q.x-p.x,q.z-p.z);
        if(d>3.6||Math.abs(q.y-p.y)>1.25)return false;
        // Заканчиваем проверку перед самим гостем или краем колыбели.
        const margin=t===guest ? .36 : t.stage==='baby' ? .86 : 0;
        const k=d>margin?1-margin/d:0;
        return collision.clearInteraction(p.x,p.z,p.x+(q.x-p.x)*k,p.z+(q.z-p.z)*k);
    }
    collision.add((x0,z0,x1,z1,out)=>{
        if(!guest)return;
        const {x,z}=guest.body.position;
        if(x>x0-.3&&x<x1+.3&&z>z0-.3&&z<z1+.3)out.push({x,z,r:.26});
    });
    function spot(){
        const v=p.clone().sub(camera.position);v.y=0;v.normalize();
        const others=otherTargets(),axis=new THREE.Vector3(0,1,0);
        for(const a of [.74,-.74,0,1.4,-1.4,2,-2]){
            const d=v.clone().applyAxisAngle(axis,a).multiplyScalar(2.05);
            const x=d.x+p.x,z=d.z+p.z,y=floor(x,z);
            if(Math.max(Math.abs(x),Math.abs(z))>=limit||y<riverLevel||Math.abs(y-p.y)>.5)continue;
            if(!collision.free(x,z,.42)||!collision.clearInteraction(p.x,p.z,x,z))continue;
            if(others.some(t=>Math.hypot(x-t.body.position.x,z-t.body.position.z)<.8))continue;
            if([floor(x+.22,z),floor(x-.22,z),floor(x,z+.22),floor(x,z-.22)].some(h=>Math.abs(h-y)>.15))continue;
            return {x,y,z,yaw:Math.atan2(d.x,d.z)};
        }
    }
    function goodbye(){
        if(!guest)return;
        scene.remove(guest.body);guest.unshade();guest=null;
        ui.companyLabel(false);
    }
    async function invite(model){
        const token=++generation;
        ui.loading(residents[model]);
        try{
            if(!cache.has(model))cache.set(model,load(model).catch(err=>{cache.delete(model);throw err;}));
            const actor=await cache.get(model);
            if(token!==generation||!ui.open)return;
            const pos=!blocked()&&spot();
            if(!pos){ui.invites('Здесь тесно. Выйди на свободное место.');return;}
            goodbye();
            const body=actor.body;
            body.name='guest-'+model;
            body.position.set(pos.x,pos.y,pos.z);body.rotation.y=pos.yaw;
            scene.add(body);actor.play('idle',24,.02);actor.gesture('wave');
            guest={id:'guest:'+model,model,name:residents[model],actor,body,height:actor.height,
                unshade:shadow(body),joy:()=>moods.joy(model),act:kind=>moods.act(model,kind)};
            ui.companyLabel(true);ui.close();update(0);
        }catch(err){
            if(token===generation)ui.invites('Не удалось позвать. Попробуй ещё раз.');
            console.warn('guest',err);
        }
    }
    function face(body,target,dt){
        const angle=Math.atan2(body.position.x-target.x,body.position.z-target.z)-body.rotation.y;
        const step=dt*6;
        body.rotation.y+=Math.max(-step,Math.min(step,Math.atan2(Math.sin(angle),Math.cos(angle))));
    }
    function reward(){
        if(performance.now()-lastReward<20000)return;
        lastReward=performance.now();
        globalThis.Mood?.happen('social');
        globalThis.Skills?.addXp?.('social',1);
    }
    let lastReceived=-Infinity;
    const link=SocialTalk.connect({
        send:(id,m)=>net.sendSocial(id,m),
        find:id=>{
            if(blocked()||document.hidden)return;
            const t=net.socialTargets().find(o=>o.pid===id&&o.canTalk);
            if(near(t))return t;
        },
        receive(t,kind,phrase){
            const before=Math.round(globalThis.Mood?.joy||0);
            if(performance.now()-lastReceived>=20000){
                lastReceived=performance.now();globalThis.Mood?.happen('social');
            }
            person.react('smile');person.gesture(actions[kind].gesture);
            if(active?.pid===t.pid)ui.exchange('',phrase);
            else walkNotice(t.name,phrase,5000);
            return Math.max(0,Math.round(globalThis.Mood?.joy||0)-before);
        },
        confirm(t,kind,delta){
            if(active?.pid!==t.pid)return;
            reward();t.actor.gesture(actions[kind].gesture);t.actor.react('smile');
            ui.receipt(delta);
        }
    });
    net.onSocial?.(link.incoming);
    function focus(t){
        if(blocked())return;
        if(!near(t)){
            if(ui.open)ui.invites('Подойди к гостю поближе.');
            else walkNotice('Подойди поближе',t.name);
            return;
        }
        if(t.pid&&!t.canTalk){walkNotice(t.name,'У этого игрока пока нет кнопок общения.');return;}
        stop();active=t;lastCheck=0;ui.start(t);
    }
    function current(){
        if(!active||blocked())return null;
        const t=active===guest?guest:otherTargets().find(o=>o.id===active.id);
        return near(t)?t:null;
    }
    function tap(caster,limit){
        if(blocked())return false;
        const list=targets();if(!list.length)return false;
        const t=SocialTalk.pick(THREE,caster.ray,list,limit);
        if(t)focus(t);
        return !!t;
    }
    const ui=socialPanel({chosen,invite,current,reward,link,person,focus,
        company(){
            if(blocked()){walkNotice('Сначала закончи своё дело','Затем можно позвать гостя.');return;}
            stop();ui.invites();
        },
        guest:()=>guest,
        dismiss(){goodbye();ui.close();},
        end(){active=null;generation++;link.cancel();stop();}
    });
    family?.useSocialMenu();
    const pin=document.createElement('button');
    pin.type='button';pin.id='chat-pin';pin.hidden=true;pin.append(WalkPanels.picture('chat'));
    pin.onclick=()=>{if(guest)focus(guest);};
    document.body.append(pin);
    function update(dt){
        if(guest){
            const q=guest.body.position,d=Math.hypot(q.x-p.x,q.z-p.z);
            if(leaving()||d>16||(!guest.dining&&Math.abs(q.y-floor(q.x,q.z))>.35))goodbye();
        }
        if(active){
            if((lastCheck-=dt)<=0){
                const t=current();lastCheck=.2;
                if(!t)ui.close();
                else {active=t;if(t.kid)ui.refresh(t);}
            }
            if(active){
                face(hero,active.body.position,dt);
                person.life?.lookAt(SocialTalk.eyePoint(active,eye));
            }
        }
        if(!guest){if(!pin.hidden)pin.hidden=true;return;}
        const q=guest.body.position;
        guest.dining=dine?.(guest.actor,guest.body,dt);
        if(guest.dining){pin.hidden=true;return;}
        face(guest.body,p,dt);
        if(guest.actor.life){
            guest.actor.life.lookAt(SocialTalk.eyePoint(localPerson,eye));guest.actor.life.mood=(guest.joy()-55)/50;
        }
        guest.actor.play('idle',24,dt);
        if(ui.open||blocked()||Math.hypot(q.x-p.x,q.z-p.z)>3.6){pin.hidden=true;return;}
        camera.updateMatrixWorld();
        point.copy(q);point.y+=guest.height+.12;point.project(camera);
        const x=(point.x+1)*innerWidth/2,y=(1-point.y)*innerHeight/2;
        pin.hidden=Math.abs(point.z)>1||x<26||x>innerWidth-26||y<116||y>innerHeight-75;
        if(!pin.hidden){
            pin.style.transform='translate('+Math.round(x-22)+'px,'+Math.round(y-44)+'px)';
            const label='Поговорить · '+guest.name;
            if(pin.ariaLabel!==label)pin.ariaLabel=label;
        }
    }
    function occupant(seat){
        const other=targets().find(t=>{
            const p=t.body.position;
            return t.body.visible&&Math.abs(p.y-seat.y)<1.35&&Math.hypot(p.x-seat.x,p.z-seat.z)<.46;
        });
        return other?.name||(other?'Кто-то':'');
    }
    // Значок «Помочь» над жителем (town-crowd.js): открыть разговор и сразу помочь.
    function help(t){
        focus(t);
        if(active===t&&ui.open)ui.helpOut(t);
    }
    return {tap,update,occupant,help,focus:last=>SocialTalk.focus(hero,targets(),last,collision,guest),get talking(){return active;},get open(){return ui.open;}};
}

function socialPanel({chosen,company,invite,guest,dismiss,current,person,link,reward,focus,end}){
    const {actions,residents}=SocialTalk;
    const kids={
        feed:['Покормить','apple'],hug:['Обнять','cheer'],rock:['Покачать','teddy'],sing:['Спеть','music'],
        read:['Почитать','book'],blocks:['Кубики','blocks'],ball:['Мяч','ball_game'],draw:['Рисовать','pencil'],
        music:['Музыка','music'],puzzle:['Задачка','abacus'],walk:['Гулять','garden'],sleep:['Спать','sleep'],
        games:['Играть','blocks'],details:['О ребёнке','grin'],
        go:['В школу','backpack'],homework:['Домашка','homework']
    };
    function button(text,fn){
        const b=document.createElement('button');
        b.type='button';b.textContent=text;b.onclick=fn;
        return b;
    }
    const menu=document.getElementById('life-menu');
    const entry=button('',()=>{menu.open=false;company();});
    entry.id='menu-company';entry.setAttribute('aria-haspopup','dialog');
    // 21.12 (T8): не «в гости» — так на карте называется поход к другу. Здесь горожане приходят к тебе.
    function companyLabel(on){entry.replaceChildren(WalkPanels.picture('chat'),on?'Гости у меня':'Позвать к себе');}
    companyLabel(false);
    // «Позвать к себе» живёт в телефоне, рядом с «Горожанами».
    (document.getElementById('phone-people')||menu.querySelector('.life-card')).append(entry);
    const box=document.createElement('dialog');
    box.id='social';box.setAttribute('aria-labelledby','talk-name');
    box.innerHTML=`<div class="talk-head">
        <button type="button" aria-label="Назад" class="talk-back" hidden>‹</button>
        <img class="talk-face" alt="" hidden>
        <div><h2 id="talk-name"></h2>
        <div class="talk-score" hidden><span></span><progress max="100"></progress><b></b><strong role="status"></strong></div></div>
        <button type="button" aria-label="Закрыть" class="talk-close" autofocus>×</button>
        </div>
        <div class="talk-lines" aria-live="polite" aria-atomic="true"><p hidden></p><p></p></div>
        <div class="talk-choices"></div>`;
    document.body.append(box);
    const get=s=>box.querySelector(s),back=get('.talk-back'),closeButton=get('.talk-close');
    const name=get('h2'),face=get('.talk-face'),score=get('.talk-score'),bar=get('progress');
    const mine=get('p'),theirs=get('p:last-child'),choices=get('.talk-choices');
    let timer,remoteTimeout,waitingForChild=null,page=0,lock=0,signature='';
    const sequence=new Map();
    let speaker;
    function say(actor,text,seconds){
        speaker?.speak?.('');
        speaker=actor?.expression;
        speaker?.speak?.(text,seconds);
    }
    function clear(){
        say(null);
        clearTimeout(timer);clearTimeout(remoteTimeout);waitingForChild=null;link.cancel();
    }
    function close(){
        if(!box.open)return;
        clear();box.close();end();
    }
    closeButton.onclick=close;
    box.oncancel=e=>{e.preventDefault();close();};
    // На телефоне за pointerup на персонаже браузер присылает click по
    // уже открытому фону. Закрывать можно только новым касанием фона.
    let backdrop=false;
    box.onpointerdown=e=>{backdrop=e.target===box;};
    box.onclick=e=>{
        if(!backdrop)return;
        backdrop=false;
        const r=box.getBoundingClientRect();
        if(e.target===box&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))close();
    };
    function show(){
        backdrop=false;
        if(!box.open)box.showModal();
        box.scrollTop=0;
    }
    function portrait(model){
        return 'models/'+(Object.hasOwn(residents,model)?model:'resident')+'-portrait.jpg?v=people6';
    }
    function exchange(line,reply){
        clearTimeout(timer);
        mine.hidden=!line;mine.textContent=line;
        theirs.textContent=reply;
    }
    function tile(text,art,fn,id,model){
        const b=button(text,fn);
        if(model){
            const img=document.createElement('img');img.alt='';img.src=portrait(model);
            b.prepend(img);b.dataset.invite=model;
        }else{
            if(art)b.prepend(WalkPanels.picture(art));
            b.dataset.social=id;
        }
        choices.append(b);return b;
    }
    function invites(message){
        box.dataset.view='invite';choices.classList.remove('games','two','three');choices.replaceChildren();
        face.hidden=score.hidden=back.hidden=true;
        name.textContent='Кого позовём?';
        exchange('',message||'Выбери жителя. Когда он придёт, нажми на него.');
        for(const [model,label] of Object.entries(residents)){
            if(model===chosen)continue;
            const t=guest(),here=t?.model===model;
            const b=tile(label,null,()=>here?focus(t):invite(model),null,model);
            if(here){b.classList.add('here');b.append(' · тут');}
        }
        if(guest())tile('Проводить гостя','wave',dismiss,'bye');
        show();
    }
    function loading(label){
        choices.replaceChildren();name.textContent='Зовём в гости…';exchange('',label);
    }
    function meter(t,delta=0){
        score.hidden=!t.joy;
        if(!t.joy)return;
        const title=t.kid?'Настроение':'Радость';
        score.firstElementChild.textContent=title;
        bar.setAttribute('aria-label',title+' · '+t.name);
        bar.value=t.joy();get('.talk-score b').textContent=bar.value;
        get('.talk-score strong').textContent=delta>0?'+'+delta:'';
    }
    function receipt(delta){
        clearTimeout(remoteTimeout);
        theirs.textContent=delta>0?'Радость собеседника +'+delta:'Доставлено!';
    }
    const lessonOf=t=>t.kid&&t.school?.()||'';
    const primary=t=>t.stage==='baby'?['hug','feed','sing']:['joke','talk','cheer'];
    function render(t){
        choices.replaceChildren();
        back.hidden=page===0;face.hidden=page!==0;
        const main=primary(t);
        let list=page===0?[...main,'more']:['wave','praise','riddle','thanks'];
        if(t.picture){
            if(!page)list[2]='picture';
            else list.push('cheer');
        }else if(t.help){
            // Уличный работник занят делом (town-crowd.js): «Помочь» вместо «Подбодрить», а оно — на второй странице.
            if(!page)list[2]='help';
            else list.push('cheer');
        }
        let wanted=t.want;
        if(t.kid&&page){
            const all=t.choices().filter(k=>!main.includes(k));
            const care=['feed','hug','rock','sleep'];
            const games=all.filter(k=>!care.includes(k));
            if(page===3&&games.length)list=games;
            else{
                list=all.filter(k=>care.includes(k));
                if(games.length)list.push('games');
                if(games.includes(wanted))wanted='games';
                list.push('details');
            }
        }else if(t.kid&&wanted&&!main.includes(wanted))wanted='more';
        // Пора в школу или ждёт домашка (school.js): большая плитка сразу на первой странице.
        const lesson=t.kid&&!page&&!t.sleeping?t.school?.():null;
        if(lesson)list[2]=lesson;
        if(t.sleeping)list=['details'];
        const tiles=list.length-Number(list.includes('details'));
        choices.classList.toggle('games',page===3);
        choices.classList.toggle('three',tiles===3||tiles===6);
        choices.classList.toggle('two',tiles===2);
        for(const id of list){
            if(id==='picture'){
                tile('Рисунок','pencil',()=>picture(t),'picture');continue;
            }
            if(id==='help'){
                tile('Помочь',t.help?.icon||'help',()=>helpOut(t),'help');continue;
            }
            if(id==='more'){
                tile('Ещё',null,()=>navigate(1),'more').classList.toggle('wanted',wanted===id);continue;
            }
            const a=actions[id],[title,art]=a?[a.title,a.icon]:kids[id];
            const b=tile(title,art,()=>id===lesson?(close(),t.goSchool()):id==='games'?navigate(3):play(id),id);
            if(id===lesson)b.classList.add('wanted');
            if(t.picture&&id==='cheer')b.classList.add('extra-cheer');
            if(wanted===id)b.classList.add('wanted');
        }
        signature=[t.stage,t.sleeping,t.want,lessonOf(t)].join();
        box.scrollTop=0;
    }
    // Ника и Света видят один рисунок. Пока идёт урок, можно предложить
    // другой сюжет. После урока остаётся готовая работа.
    function picture(t){
        if(current()!==t){close();return;}
        clear();page=4;
        const art=t.picture(),canvas=document.createElement('canvas');
        canvas.className='town-sketch';canvas.setAttribute('role','img');
        canvas.setAttribute('aria-label',(art.subject==='cat'?'Котёнок':'Щенок')+(art.fountain?' у фонтана':' в сквере'));
        TownArt.paint(canvas,art,4);
        choices.replaceChildren(canvas);
        back.hidden=false;face.hidden=true;
        const subject=art.subject==='cat'?'котёнок':'щенок';
        exchange('',art.done?'Рисунок Ники готов! '+(art.fountain?'У фонтана':'В сквере')+' гуляет '+subject+'.':
            art.pick?'Хорошая идея! На рисунке будет '+subject+'.':
            art.started?'Кого добавим на картину?':'Кого нарисуем на уроке? Вот эскиз.');
        if(!art.done){
            for(const [id,title] of [['cat','Котёнок'],['dog','Щенок']]){
                const b=tile(title,id,()=>{
                    if(current()!==t){close();return;}
                    t.suggest(id);picture(t);
                    const selected=choices.querySelector('[data-social='+id+']');
                    (selected||back).focus({preventScroll:true});
                },id);
                b.classList.add('art-choice');
                b.classList.toggle('wanted',art.pick===id);
                b.setAttribute('aria-pressed',String(art.pick===id));
            }
        }
        box.scrollTop=0;
        back.focus({preventScroll:true});
    }
    function helpOut(t){
        if(current()!==t||!t.helpOut){close();return;}
        if(performance.now()<lock)return;
        lock=performance.now()+900;
        clear();
        const before=t.joy(),{gain,line}=t.helpOut();
        person.gesture(t.help?.gesture==='wave'?'wave':'pick');person.react('smile');
        if(gain>0)reward();
        meter(t,t.joy()-before);
        exchange('',line);
        say(t.actor,line);
        globalThis.KidHints?.speak?.(line);
        render(t);
    }
    function navigate(n){
        const t=current();if(!t){close();return;}
        page=n;render(t);
        (n?back:choices.querySelector('[data-social=more]'))?.focus({preventScroll:true});
    }
    back.onclick=()=>{
        if(page===4){
            const t=current();if(!t){close();return;}
            navigate(0);exchange('',t.greeting());
            choices.querySelector('[data-social=picture]')?.focus({preventScroll:true});
        }else if(page===2){exchange('','Ещё поиграем?');navigate(1);}
        else navigate(page===3?1:0);
    };
    function start(t){
        clear();lock=0;page=0;box.dataset.view='talk';name.textContent=t.name;
        face.src=t.portrait||portrait(t.model);
        meter(t);render(t);
        exchange('',t.citizen?t.greeting():t.sleeping?'Тихонько, я сплю…':t.pid?'Что скажем?':t.stage==='baby'?'Агу!':'Привет! Давай поболтаем?');
        if(!t.sleeping&&!t.pid&&!t.kid)say(t.actor,theirs.textContent);
        show();
    }
    function refresh(t){
        if([t.stage,t.sleeping,t.want,lessonOf(t)].join()!==signature)render(t);
        if(waitingForChild!==null&&t.reply&&t.replyAt>waitingForChild){
            clearTimeout(timer);clearTimeout(remoteTimeout);waitingForChild=null;
            theirs.textContent=t.reply;globalThis.KidHints?.speak?.(t.reply);
        }
        if(bar.value!==t.joy())meter(t,t.joy()-bar.value);
    }
    // Гость задаёт загадку. За ошибку нет штрафа, можно взять подсказку.
    // В комнате с игроками ответ остаётся за самим собеседником.
    let puzzleIndex=0;
    function puzzle(){
        const puzzles=SocialTalk.puzzles,p=puzzles[puzzleIndex];
        page=2;meter(guest());choices.replaceChildren();exchange('',p.line);
        globalThis.KidHints?.speak?.(p.line);
        for(const [name,icon] of p.choices){
            tile(name,icon,()=>{
                const t=current();
                if(!t||t!==guest()){close();return;}
                if(icon!==p.answer){
                    exchange(name+'?',p.hint);globalThis.KidHints?.speak?.(p.hint);return;
                }
                puzzleIndex=(puzzleIndex+1)%puzzles.length;
                const gain=t.act('riddle');
                if(gain>0)reward();
                navigate(1);meter(t,gain);
                exchange(name+'!','Верно! Отлично играешь!');
                t.actor.gesture('happy');t.actor.react('smile');person.gesture('happy');
                globalThis.KidHints?.speak?.('Верно!');
            },icon);
        }
        tile('Подсказка','help',()=>{
            exchange('',p.line+' '+p.hint);globalThis.KidHints?.speak?.(p.hint);
        },'hint');
        back.focus({preventScroll:true});
    }
    function play(kind){
        const t=current();if(!t){close();return;}
        if(kind==='details'){close();t.details();return;}
        if(performance.now()<lock||t.sleeping)return;
        lock=performance.now()+900;
        clear();
        if(kind==='riddle'&&t===guest()){puzzle();return;}
        const key=t.citizen?t.id+'-'+kind:kind;
        const a=actions[kind],index=sequence.get(key)||0;
        const [line,answer]=a?a.lines[index]:['',''];
        if(a)sequence.set(key,(index+1)%a.lines.length);
        if(t.pid){
            exchange(line,'Отправляем…');
            remoteTimeout=setTimeout(()=>{theirs.textContent='Ответа пока нет.';},6000);
            link.say(t.pid,kind,index);
        }else{
            const before=t.joy();
            let reply=answer;
            if(t.kid){
                if(!t.choices().includes(kind))return;
                reply=t.act(kind);
                if(!reply){
                    waitingForChild=t.replyAt;reply='Ждём ответа…';
                    remoteTimeout=setTimeout(()=>{waitingForChild=null;theirs.textContent='Ответа пока нет.';},6000);
                }
                if(kind==='hug')person.gesture('hug');
                refresh(t);
            }else{
                const gain=t.act(kind);
                if(gain>0)reward();
                if(t.citizen&&kind==='talk')reply=t.reply(index);
                else if(kind==='talk'&&index===0&&before>=75)reply='У меня отличное настроение! А у тебя?';
            }
            meter(t,t.joy()-before);
            exchange(line,line?'…':reply);
            if(line)say(person,line,.48);
            timer=setTimeout(()=>{
                theirs.textContent=reply;
                if(!t.kid){t.actor.gesture(a.gesture);t.actor.react('smile');say(t.actor,reply);}
                globalThis.KidHints?.speak?.(line?line+' '+reply:reply);
            },line?480:0);
        }
        if(a){
            person.gesture(kind==='wave'||kind==='talk'?'wave':kind==='joke'?'laugh':'happy');
            person.react('smile');
        }
    }
    return {companyLabel,invites,loading,exchange,receipt,close,start,refresh,helpOut,get open(){return box.open;}};
}
