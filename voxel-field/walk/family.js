'use strict';

// Семьи и дети.
//  - Семья: двое друзей с аккаунтами. Один зовёт («👪» у друга в окне «Друзья»), второй
//    соглашается. У семьи общая фамилия (видна над головой) и общие дети. Выйти можно в любой
//    момент. Все правила проверяет сервер (supabase/family.sql).
//  - Дети: жители, которыми управляет игра. Малыша приносит аист, когда в доме стоит детская
//    кроватка; ребёнка постарше можно взять в «Детском доме». Дети растут за несколько
//    настоящих дней, если о них заботиться: малыш → карапуз → ребёнок → подросток.
//  - «Мини-мозг» ребёнка (без нейросетей, как у зверей в wildlife.js): у каждого дела своя
//    «важность» из потребностей (сытость, бодрость, веселье, внимание), любимых занятий,
//    характера и привычек; побеждает самое важное плюс немного случайности. Ребёнок
//    запоминает, что с ним делали родители и в какое время, кто из родителей обычно
//    соглашается поиграть, и от этого меняются его любимые занятия, умения и характер.
//  - Ребёнком «управляет» один из родителей, который сейчас в доме (у кого меньше id), и
//    рассылает другому через приватный канал семьи, где дети и что делают. Второй родитель
//    просит его о делах (покормить, поиграть) через тот же канал.
// Для других файлов: window.Family — kids(), sendKid(), kidHome(), surname; события
//   'riverside:school' (школа → мозг), 'riverside:kid-arrived', 'riverside:joy', 'riverside:hug'.

const KID_STAGES={
    baby:{name:'малыш',h:.56,head:1.42,speed:0,next:'toddler',need:20,hours:12},
    toddler:{name:'карапуз',h:.9,head:1.3,speed:.75,next:'child',need:70,hours:36},
    child:{name:'ребёнок',h:1.25,head:1.17,speed:1.15,next:'teen',need:170,hours:96},
    teen:{name:'подросток',h:1.58,head:1.05,speed:1.35,next:null}
};
const KID_LIKES={sport:'⚽ спорт',reading:'📖 книжки',craft:'🎨 рисование',music:'🎵 музыка',nature:'🌳 природа',math:'🧩 головоломки'};
const KID_TRAITS={
    active:{n:'Активный',f:'Активная',i:'⚡',like:'sport'},curious:{n:'Любознательный',f:'Любознательная',i:'🔎',like:'reading'},
    creative:{n:'Творческий',f:'Творческая',i:'🎨',like:'craft'},musical:{n:'Музыкальный',f:'Музыкальная',i:'🎵',like:'music'},
    nature:{n:'Любит природу',f:'Любит природу',i:'🌿',like:'nature'},smart:{n:'Сообразительный',f:'Сообразительная',i:'🧠',like:'math'},
    social:{n:'Общительный',f:'Общительная',i:'🤝'},cheerful:{n:'Весёлый',f:'Весёлая',i:'😄'},calm:{n:'Спокойный',f:'Спокойная',i:'🍃'}
};
// черты героя (mood.js) → похожая черта ребёнка
const KID_TRAIT_FROM={cheerful:'cheerful',nature:'nature',social:'social',cook:'creative',creative:'creative',active:'active',sporty:'active',
    bookworm:'curious',curious:'curious',smart:'smart',music:'musical',musical:'musical',calm:'calm',lazy:'calm',gardener:'nature',fisher:'nature'};
// дела с родителем: e — значок, like — какое занятие развивает, need — что прибавляет
const KID_ACTS={
    feed:{e:'🍎',n:'Покормить',need:{food:45},stages:['baby','toddler','child','teen']},
    hug:{e:'🤗',n:'Обнять',need:{love:28},stages:['baby','toddler','child','teen']},
    rock:{e:'🤱',n:'Покачать',need:{love:15,energy:12},stages:['baby']},
    sing:{e:'🎵',n:'Спеть песенку',like:'music',stages:['baby','toddler']},
    read:{e:'📖',n:'Почитать',like:'reading',stages:['toddler','child','teen']},
    blocks:{e:'🧱',n:'Кубики',like:'math',stages:['toddler']},
    ball:{e:'⚽',n:'Мяч',like:'sport',stages:['toddler','child','teen'],run:true},
    draw:{e:'🎨',n:'Рисовать',like:'craft',stages:['toddler','child','teen']},
    music:{e:'🎸',n:'Музыка',like:'music',stages:['child','teen']},
    puzzle:{e:'🧩',n:'Головоломка',like:'math',stages:['child','teen']},
    walk:{e:'🌳',n:'Гулять вместе',like:'nature',stages:['toddler','child','teen']},
    talk:{e:'💬',n:'Поговорить',need:{love:22},stages:['toddler','child','teen']},
    joke:{e:'😆',n:'Пошутить',need:{fun:28,love:8},stages:['toddler','child','teen']},
    cheer:{e:'💗',n:'Подбодрить',need:{love:24,fun:8},stages:['toddler','child','teen']},
    sleep:{e:'😴',n:'Уложить спать',stages:['baby','toddler','child']}
};
const KID_SOLO={toddler:['ball','blocks','draw'],child:['ball','draw','read','puzzle','music'],teen:['ball','draw','read','puzzle','music']};

function createFamily(THREE,scene,{earth,floor,collision,heights,player,approachPartner,client:testClient,me:testMe}){
    // Этот модуль даёт игроку роль родителя. Семья аккаунта остаётся у взрослых героев.
    if(typeof ResidentChoice!=='undefined'&&['elina','girl'].includes(ResidentChoice.selected))return null;
    const A=typeof Account!=='undefined'?Account:null;
    const client=testClient||A?.client||null,me=testMe||(A?.signedIn&&A.id)||null;
    const params=new URLSearchParams(location.search);
    const room=(params.get('room')||'riverside').toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,40)||'riverside';
    const safe=(t,n=16,d='')=>String(t||'').replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,n)||d;
    const okId=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v);
    const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
    const pick=a=>a[Math.floor(Math.random()*a.length)];
    const now=()=>Date.now(),t0=now;
    const g=(kid,m,f)=>kid.sex==='f'?f:m;

    // ---------- состояние ----------
    let fam=null;            // {id,surname,secret,rev}
    let members=new Map();   // uid -> {nick,traits,look}
    let invitesIn=new Map(); // uid -> {nick,surname}
    let invitesOut=new Map();
    let data={kids:{},home:null,crib:null,stork:null};
    let loaded=false,channel=null,channelTopic='',present=new Map(); // uid -> room
    let dirty=false,lastSave=0;
    const live=new Map();    // kid id -> {x,z,yaw,anim,tx,tz,actor,tag,bubble,...} — только на этом устройстве

    const isHost=()=>{
        if(!fam||!me)return false;
        const here=[me,...[...present].filter(([u,r])=>u!==me&&r===room&&members.has(u)).map(([u])=>u)].sort();
        return here[0]===me;
    };
    const atHome=()=>!!data.home&&data.home.room===room;

    // ---------- загрузка с сервера ----------
    let loading=null,again=false;
    function load(){
        if(!me||!client)return;
        if(loading){again=true;return loading;}
        loading=(async()=>{
            try{
                const [{data:ms,error},{data:inv}]=await Promise.all([
                    client.from('family_members').select('uid,family_id,traits,look'),
                    client.from('family_invites').select('from_uid,to_uid,surname')]);
                if(error)throw error;
                const mine=(ms||[]).find(m=>m.uid===me);
                const ids=new Set([...(ms||[]).map(m=>m.uid),...(inv||[]).flatMap(i=>[i.from_uid,i.to_uid])]);ids.delete(me);
                const names=new Map();
                if(ids.size){const {data:ps}=await client.from('profiles').select('id,nick').in('id',[...ids]);for(const p of ps||[])names.set(p.id,safe(p.nick,16,'Игрок'));}
                const hadFamily=!!fam;
                if(mine){
                    const {data:f}=await client.from('families').select('id,surname,secret,kids,rev').eq('id',mine.family_id).maybeSingle();
                    if(f){
                        const fresh=!fam||fam.id!==f.id;
                        fam={id:f.id,surname:safe(f.surname),secret:f.secret,rev:f.rev};
                        mergeData(f.kids,fresh);
                        if(loaded&&!hadFamily)toast(`🎉 Теперь вы семья ${fam.surname}!`);
                    }
                }else{
                    if(fam&&loaded)toast('Ты больше не в семье');
                    fam=null;data={kids:{},home:null,crib:null,stork:null};clearKids();
                }
                members=new Map();
                for(const m of ms||[])if(fam&&m.family_id===fam.id)members.set(m.uid,{nick:m.uid===me?'Я':names.get(m.uid)||'Игрок',traits:Array.isArray(m.traits)?m.traits.slice(0,3):[],look:m.look});
                const oldIn=new Set(invitesIn.keys());invitesIn=new Map();invitesOut=new Map();
                for(const i of inv||[]){
                    if(i.to_uid===me){invitesIn.set(i.from_uid,{nick:names.get(i.from_uid)||'Игрок',surname:safe(i.surname)});
                        if(loaded&&!oldIn.has(i.from_uid))toast(`👪 ${names.get(i.from_uid)||'Игрок'} зовёт тебя в семью ${safe(i.surname)}`);}
                    else invitesOut.set(i.to_uid,{nick:names.get(i.to_uid)||'Игрок',surname:safe(i.surname)});
                }
                joinChannel();
                if(fam)shareMe();
                loaded=true;
            }catch(e){console.warn('family',e);}
            finally{loading=null;paint();if(again){again=false;load();}}
        })();
        return loading;
    }
    // Данные с сервера: дети, у которых там запись новее, берутся оттуда.
    function mergeData(server,fresh){
        const s=server&&typeof server==='object'?server:{};
        const kids=s.kids&&typeof s.kids==='object'?s.kids:{};
        const next={kids:{},home:s.home||null,crib:s.crib||null,stork:s.stork||null};
        for(const [id,k] of Object.entries(kids)){const c=cleanKid(id,k);if(c)next.kids[id]=c;}
        if(!fresh){
            for(const [id,k] of Object.entries(data.kids))if(!next.kids[id]||next.kids[id].t<k.t)next.kids[id]=k;
            if((data.t||0)>(s.t||0)){next.home=data.home;next.crib=data.crib;next.stork=data.stork;}
        }
        next.t=Math.max(s.t||0,data.t||0);
        data=next;
        for(const k of Object.values(data.kids))catchUp(k);
        for(const id of [...live.keys()])if(!data.kids[id])dropLive(id);
        placeCrib();
    }
    function cleanKid(id,k){
        if(!/^k[a-z0-9]{4,12}$/.test(id)||!k||typeof k!=='object'||!KID_STAGES[k.stage])return null;
        const num=(v,lo,hi,d)=>Number.isFinite(+v)?clamp(+v,lo,hi):d;
        const likes={},skills={},habits={};
        for(const l of Object.keys(KID_LIKES)){likes[l]=num(k.likes?.[l],0,1,.2);skills[l]=num(k.skills?.[l],0,10,0);}
        for(const a of Object.keys(KID_ACTS)){const h=k.habits?.[a];if(Array.isArray(h)&&h.length===6)habits[a]=h.map(v=>num(v,0,20,0));}
        const needs={};for(const n of ['food','energy','fun','love'])needs[n]=num(k.needs?.[n],0,100,70);
        const asks={};
        if(k.asks&&typeof k.asks==='object')for(const [u,v] of Object.entries(k.asks).slice(0,4))if(okId(u)&&v&&typeof v==='object'){
            asks[u]={};for(const a of Object.keys(KID_ACTS))if(Array.isArray(v[a]))asks[u][a]=[num(v[a][0],0,99,0),num(v[a][1],0,99,0)];
        }
        const bond={};if(k.bond&&typeof k.bond==='object')for(const [u,v] of Object.entries(k.bond).slice(0,4))if(okId(u))bond[u]=num(v,0,100,30);
        return {id,name:safe(k.name,16,'Малыш'),sex:k.sex==='f'?'f':'m',stage:k.stage,born:num(k.born,0,9e15,now()),grew:num(k.grew,0,9e15,now()),
            growth:num(k.growth,0,1e6,0),adopted:!!k.adopted,named:!!k.named,
            look:typeof PersonLook!=='undefined'&&k.look?PersonLook.clean(k.look):null,base:['resident','lina','mark','ilya'].includes(k.base)?k.base:(k.sex==='f'?'lina':'mark'),
            traits:(Array.isArray(k.traits)?k.traits:[]).filter(t=>KID_TRAITS[t]).slice(0,3),
            needs,likes,skills,habits,asks,bond,firsts:(Array.isArray(k.firsts)?k.firsts:[]).filter(a=>typeof a==='string').slice(0,30),
            memory:(Array.isArray(k.memory)?k.memory:[]).slice(-24).map(m=>({t:num(m?.t,0,9e15,0),s:safe(m?.s,90,'…')})),
            last:num(k.last,0,9e15,now()),t:num(k.t,0,9e15,0)};
    }
    // пока никого не было: потребности чуть убывают (не больше чем за 12 часов и втрое медленнее)
    function catchUp(k){
        const h=Math.min(12,Math.max(0,(now()-k.last)/3.6e6));
        if(h>.02){decay(k,h/3);k.last=now();}
    }
    function decay(k,hours){
        const calm=k.traits.includes('calm'),social=k.traits.includes('social');
        const rate={food:9,energy:6,fun:calm?7:10,love:social?9:7};
        for(const n in rate)k.needs[n]=Math.max(15,k.needs[n]-rate[n]*hours);   // ниже 15 не падает: ребёнку грустно, но не плохо
    }

    // Сохранить: перед записью берём то, что на сервере, и смешиваем (вдруг второй родитель тоже менял).
    async function save(){
        if(!fam||!dirty)return;
        dirty=false;lastSave=now();
        try{
            const {data:f}=await client.from('families').select('kids,rev').eq('id',fam.id).maybeSingle();
            if(f&&f.rev!==fam.rev)mergeData(f.kids,false);
            const body={kids:data.kids,home:data.home,crib:data.crib,stork:data.stork,t:data.t||0};
            const {data:rev,error}=await client.rpc('save_family_kids',{p_kids:JSON.parse(JSON.stringify(body,(k,v)=>k==='live'?undefined:v))});
            if(error)throw error;
            if(rev>0)fam.rev=rev;
            send('saved',{rev});
        }catch(e){console.warn('family save',e);dirty=true;}
    }
    const touch=k=>{if(k)k.t=now();dirty=true;};
    setInterval(()=>{if(dirty&&now()-lastSave>4000)save();},2000);
    addEventListener('pagehide',()=>{if(dirty)save();});

    // Свои черты (mood.js) и внешность — чтобы малыш был похож на обоих родителей.
    let sharedMe='';
    function shareMe(){
        const traits=(typeof Mood!=='undefined'&&Mood.traits?.())||[];
        const look=typeof PersonLook!=='undefined'?PersonLook.mine():null;
        const key=JSON.stringify([traits,look]);if(key===sharedMe)return;sharedMe=key;
        client.rpc('set_family_me',{p_traits:traits.slice(0,3),p_look:look}).then(()=>{},()=>{});
    }

    // ---------- канал семьи ----------
    function joinChannel(){
        const topic=fam?`family:${fam.id}:${fam.secret}`:'';
        if(topic===channelTopic)return;
        if(channel)client.removeChannel(channel);
        channel=null;channelTopic=topic;present=new Map();
        if(!topic)return;
        const ch=client.channel(topic,{config:{private:true,broadcast:{self:false},presence:{key:me}}});
        ch.on('broadcast',{event:'m'},({payload})=>{if(channel===ch)onMessage(payload||{});});
        ch.on('presence',{event:'sync'},()=>{
            present=new Map();
            for(const [u,list] of Object.entries(ch.presenceState()))present.set(u,safe(list?.[0]?.room,40,''));
        });
        ch.subscribe(status=>{if(status==='SUBSCRIBED')ch.track({room});});
        channel=ch;
    }
    const send=(t,p={})=>{if(channel)channel.send({type:'broadcast',event:'m',payload:{...p,t,from:me}});};
    function onMessage(m){
        if(!okId(m.from)||!members.has(m.from))return;
        if(m.t==='saved'&&Number.isInteger(m.rev)&&m.rev!==fam?.rev)load();
        else if(m.t==='pos'&&Array.isArray(m.kids)&&!isHost()&&atHome()){
            for(const p of m.kids.slice(0,6)){
                const k=data.kids[p?.id];if(!k)continue;
                const L=liveOf(k);
                if(!Number.isFinite(p.x)||!Number.isFinite(p.z))continue;
                if(L.x===undefined||Math.hypot(p.x-L.x,p.z-L.z)>3){
                    L.x=p.x;L.z=p.z;L.yaw=p.yaw||0;L.gait?.reset();
                }
                // У второго родителя проходим отрезок равномерно с небольшим
                // запасом на разброс времени доставки, без рывка в начале пакета.
                L.remaining=posPeriod+.04;
                Object.assign(L,{tx:p.x,tz:p.z,tyaw:+p.yaw||0,anim:['idle','walk','run'].includes(p.anim)?p.anim:'idle',lying:!!p.lying,asleep:!!p.asleep,act:KID_ACTS[p.act]?p.act:null,remote:true});
                if(typeof p.say==='string'&&p.say!==L.said){
                    L.said=p.say;if(p.say)say(k,safe(p.say,60));
                }
            }
        }else if(m.t==='state'&&m.kids&&typeof m.kids==='object'&&!isHost()){
            for(const [id,raw] of Object.entries(m.kids).slice(0,6)){const c=cleanKid(id,raw);if(c&&(!data.kids[id]||data.kids[id].t<=c.t)){data.kids[id]=c;}}
            for(const k of Object.values(data.kids))refreshActor(k);
            paintCard(true);
        }else if(m.t==='act'&&isHost()){
            const k=data.kids[m.kid];if(k&&KID_ACTS[m.act])doAct(k,m.act,m.from);
        }else if(m.t==='hug'){
            const nick=members.get(m.from)?.nick||'Игрок';
            hearts(m.from);toast(`🤗 ${nick} обнимает тебя`);
            joy('Обнимашки!');
            dispatchEvent(new CustomEvent('riverside:hug',{detail:{withUid:m.from,kind:m.kind==='hand'?'hand':'hug',x:m.x,z:m.z}}));
        }else if(m.t==='newkid'&&m.kid&&data.kids[m.kid]&&!data.kids[m.kid].named){
            askName(data.kids[m.kid]);
        }
    }
    if(me&&client){
        const notices=client.channel('notice:'+me,{config:{private:true}});
        notices.on('broadcast',{event:'family'},()=>load());
        notices.subscribe();
        load();setInterval(load,90000);
        setInterval(()=>{if(fam)shareMe();},30000);
    }

    // ---------- действия семьи ----------
    const said={sent:'Приглашение отправлено',not_friends:'Сначала подружитесь',taken:'Этот игрок уже в семье',full:'В семье уже двое взрослых',
        bad_name:'Фамилия: от 2 до 16 букв',too_many:'Слишком много приглашений. Подожди ответа.',bad:'Не получилось',
        family:'🎉 Теперь вы семья!',declined:'Приглашение отклонено',gone:'Приглашение уже не действует'};
    async function rpc(name,args){
        const {data:r,error}=await client.rpc(name,args);
        if(error){console.warn(name,error);toast('Нет связи с сервером. Попробуй ещё раз.');return null;}
        if(typeof r==='string'&&said[r])toast(said[r]);
        return r;
    }
    async function invite(uid,surname){if(!okId(uid))return;await rpc('invite_to_family',{target:uid,p_surname:safe(surname)});load();}
    async function answer(uid,yes){invitesIn.delete(uid);paint();await rpc('answer_family_invite',{other:uid,yes});load();}
    async function leave(){await rpc('leave_family',{});toast('Ты вышел(ла) из семьи');load();}
    // Only the player who pressed the button approaches. Network messages
    // never move the recipient. Recheck distance and walls on arrival.
    let waitingHug=null;
    function hug(uid,arrived=false){
        const p=partnerNear(uid);if(!p){toast('Подойди поближе');return;}
        const here=player(),dx=here.x-p.x,dz=here.z-p.z,d=Math.hypot(dx,dz);
        if(d>.49){
            const active=!arrived&&approachPartner?.(p.x+.395*dx/d,p.z+.395*dz/d);
            if(active){waitingHug={uid,active,until:now()+7000};panel.close();}
            else toast('Подойди поближе');
            return;
        }
        if(d<.19||collision?.clearInteraction&&!collision.clearInteraction(here.x,here.z,p.x,p.z)){
            toast('Подойди поближе');return;
        }
        if(panel.open)panel.close();
        send('hug',{kind:'hug',x:here.x,z:here.z});hearts(uid);toast('🤗 Обнимашки!');joy('Обнимашки!');
        dispatchEvent(new CustomEvent('riverside:hug',{detail:{withUid:uid,kind:'hug',x:p.x,z:p.z}}));
        globalThis.Skills?.addXp?.('social',2);
    }
    function partnerNear(uid){
        const ps=typeof window.riversidePeople==='function'?window.riversidePeople():[];
        const p=player();return ps.find(o=>o.uid===uid&&Math.hypot(o.x-p.x,o.z-p.z)<4)||null;
    }
    const joy=(text,kind='social')=>dispatchEvent(new CustomEvent('riverside:joy',{detail:{kind,text}}));

    // ---------- дом, кроватка, аист, детский дом ----------
    function homePoint(){
        if(data.crib)return {x:data.crib.x+Math.sin(data.crib.rot)*1.1,z:data.crib.z+Math.cos(data.crib.rot)*1.1};
        if(data.home)return {x:data.home.x,z:data.home.z};
        return null;
    }
    function setHomeHere(){
        const p=player();data.home={room,x:+p.x.toFixed(2),z:+p.z.toFixed(2)};data.t=now();dirty=true;
    }
    function putCrib(){
        if(!fam)return;
        const p=player();
        const x=p.x+Math.sin(p.yaw)*1.3,z=p.z+Math.cos(p.yaw)*1.3;
        if(collision&&!collision.free(x,z,.55)){toast('Здесь тесно. Встань туда, где больше места.');return;}
        if(data.home&&data.home.room!==room){toast('Дети живут в другом доме. Сначала перейди туда.');return;}
        data.crib={x:+x.toFixed(2),z:+z.toFixed(2),rot:+(p.yaw+Math.PI).toFixed(3)};
        data.home={room,x:+x.toFixed(2),z:+z.toFixed(2)};data.t=now();dirty=true;placeCrib();
        toast('🛏️ Детская кроватка стоит');paint();
    }
    function callStork(){
        if(!fam||!data.crib||Object.keys(data.kids).length>=4||data.stork)return;
        data.stork={at:now()+3*60e3};data.t=now();dirty=true;
        toast('🕊️ Аист уже летит! Малыш появится через пару минут.');paint();
    }
    function makeKid({sex,stage,name,adopted}){
        const id='k'+Math.random().toString(36).slice(2,10);
        const ps=[...members.values()];
        const parentTraits=ps.map(m=>(m.traits||[]).map(t=>KID_TRAIT_FROM[t]).filter(Boolean));
        if(members.has(me))parentTraits[ps.findIndex(m=>m.nick==='Я')]=((typeof Mood!=='undefined'&&Mood.traits?.())||[]).map(t=>KID_TRAIT_FROM[t]).filter(Boolean);
        const traits=[];
        if(!adopted)for(const list of parentTraits){const t=list.length?pick(list):null;if(t&&!traits.includes(t))traits.push(t);}
        while(traits.length<1){const t=pick(Object.keys(KID_TRAITS));if(!traits.includes(t))traits.push(t);}
        const likes={};for(const l of Object.keys(KID_LIKES))likes[l]=.12+Math.random()*.22;
        for(const t of traits)if(KID_TRAITS[t].like)likes[KID_TRAITS[t].like]+=.2;
        const skills={};for(const l of Object.keys(KID_LIKES))skills[l]=stage==='child'?Math.random()*1.5:0;
        const base=sex==='f'?pick(['resident','lina']):pick(['mark','ilya']);
        const look=adopted?randomLook(base,sex):childLook(base,sex);
        const bond={};for(const u of members.keys())bond[u]=adopted?20:40;
        const k={id,name:safe(name,16,sex==='f'?'Малышка':'Малыш'),sex,stage,born:now(),grew:now(),growth:0,adopted:!!adopted,named:!!name,
            look,base,traits,needs:{food:80,energy:80,fun:70,love:70},likes,skills,habits:{},asks:{},bond,firsts:[],memory:[],last:now(),t:now()};
        remember(k,adopted?`${g(k,'Пришёл','Пришла')} в семью ${fam.surname}`:`${g(k,'Родился','Родилась')}! Аист принёс ${g(k,'его','её')} в семью ${fam.surname}`);
        data.kids[id]=k;if(!data.home)setHomeHere();data.t=now();dirty=true;
        return k;
    }
    function checkStork(){
        if(!data.stork||now()<data.stork.at||!isHost()||!atHome())return;
        data.stork=null;
        const k=makeKid({sex:Math.random()<.5?'f':'m',stage:'baby',adopted:false});
        toast(`🕊️ Аист принёс ${k.sex==='f'?'девочку':'мальчика'}!`);
        send('newkid',{kid:k.id});askName(k);save();paint();
    }
    function adopt(sex,stage,name){
        if(!fam||Object.keys(data.kids).length>=4)return;
        if(data.home&&data.home.room!==room){toast('Дети живут в другом доме. Сначала перейди туда.');return;}
        const k=makeKid({sex,stage,name,adopted:true});
        toast(`🏡 ${k.name} теперь живёт с вами!`);save();paint();
    }
    // Внешность малыша: тело и лицо — среднее между родителями, цвет кожи смешан, волосы от одного из них.
    function childLook(base,sex){
        if(typeof PersonLook==='undefined')return null;
        const looks=[];
        for(const [u,m] of members){const l=u===me?PersonLook.mine():PersonLook.clean(m.look);if(l)looks.push(l);}
        if(!looks.length)return randomLook(base,sex);
        const shape={};const keys=new Set(looks.flatMap(l=>Object.keys(l.shape||{})));
        for(const key of keys)if(key!=='bust'&&key!=='weight'&&key!=='muscle')shape[key]=clamp(looks.reduce((s,l)=>s+(l.shape?.[key]||0),0)/looks.length*.85+(Math.random()-.5)*.12,-1,1);
        const skins=looks.map(l=>l.skin).filter(Boolean);
        const same=looks.filter(l=>(l.base==='resident'||l.base==='lina')===(sex==='f'));
        const hairFrom=pick(looks);
        return PersonLook.clean({base,height:PersonLook.BASES[base],shape,skin:skins.length?mixHex(skins):null,
            hairColor:hairFrom.hairColor,hairStyle:same.length?pick(same).hairStyle:-1,cloth:pick(looks).cloth,makeup:{},glasses:-1,hat:-1,earrings:-1,outfit:kidOutfit(sex)});
    }
    // Детская одежда из гардероба MakeHuman (CC0/CC-BY, уже есть в walk/mh): свитер или поло, джинсы, кроссовки.
    function kidOutfit(sex){
        const tops=sex==='f'?['mindfront_knitted_sweater_01','mindfront_knitted_sweater_02','toigo_fisherman_sweater']:['elvs_hooded_sweat_jacket1','mindfront_knitted_sweater_02','toigo_fisherman_sweater'];
        const bottoms=sex==='f'?['punkduck_female_tight_jeans','elvs_jeans_straight_leg']:['punkduck_male_classic_jeans','cortu_cargo_pants'];
        const top=pick(tops),bottom=pick(bottoms),shoes=sex==='f'?'punkduck_tennis_shoes':'punkduck_comfortable_sneakers';
        return {top,bottom,shoes,tint:{[top]:pick(['#e7a9b6','#9fc3e6','#f2d27a','#a8d5a2','#c9b4e3','#f0a774','#ffffff'])}};
    }
    function randomLook(base,sex){
        if(typeof PersonLook==='undefined')return null;
        const shape={};for(const k of ['face_fat','face_long','cheeks','nose_size','nose_tip','lips_upper','eyes_size'])shape[k]=(Math.random()-.5)*.5;
        return PersonLook.clean({base,height:PersonLook.BASES[base],shape,skin:pick(['#f1d3bf','#e7c1a4','#d7a785','#b98563','#8d5a3b']),
            hairColor:pick(['#2b1d14','#4a3020','#7a5432','#b08850','#d8bd84','#8c3b1e']),hairStyle:-1,makeup:{},glasses:-1,hat:-1,earrings:-1,outfit:kidOutfit(sex||(base==='resident'||base==='lina'?'f':'m'))});
    }
    function mixHex(list){
        const c=[0,0,0];for(const h of list)for(let i=0;i<3;i++)c[i]+=parseInt(h.slice(1+i*2,3+i*2),16);
        return '#'+c.map(v=>Math.round(v/list.length).toString(16).padStart(2,'0')).join('');
    }

    // ---------- «мини-мозг» ребёнка ----------
    const bin=()=>Math.floor(new Date().getHours()/4);
    function remember(k,s){k.memory.push({t:now(),s:safe(s,90)});if(k.memory.length>24)k.memory.shift();}
    function learnLike(k,like,amount){
        if(!like)return;
        for(const l in k.likes){
            if(l===like)k.likes[l]=clamp(k.likes[l]+amount*(1-k.likes[l]),0,1);
            else if(amount>0)k.likes[l]=clamp(k.likes[l]-amount*.12*k.likes[l],0,1);
        }
    }
    function habit(k,act){
        const h=k.habits[act]||(k.habits[act]=[0,0,0,0,0,0]);
        h[bin()]=Math.min(20,h[bin()]+1);
        for(const a in k.habits)if(a!==act)k.habits[a][bin()]*=.97;
    }
    const habitBonus=(k,act)=>Math.min(.3,(k.habits[act]?.[bin()]||0)/12);
    const traitLike=(k,like)=>k.traits.some(t=>KID_TRAITS[t].like===like)?.18:0;
    const acceptRate=(k,uid,act)=>{const a=k.asks[uid]?.[act];return a?(a[0]+1)/(a[0]+a[1]+2):.6;};
    const wellbeing=n=>(n.food+n.energy+n.fun+n.love)/4;
    function mood(k){
        const avg=wellbeing(k.needs);
        return avg>75?'😄':avg>55?'🙂':avg>38?'😐':'😟';
    }
    const kidAge=k=>{const d=(now()-k.born)/864e5;return 'в семье '+(d<1?Math.max(1,Math.round(d*24))+' ч':Math.floor(d)+' дн.');};

    // Родитель что-то делает с ребёнком. Если не управляешь ребёнком сам — просишь того, кто управляет.
    // The local parent can have only one free hand for a companion. Keep this
    // visual link out of saves and out of the shared movement controller.
    let companion=null;
    function act(k,a){
        if(!KID_ACTS[a]?.stages.includes(k.stage))return;
        if((a==='walk'||a==='hug')&&k.stage!=='baby'&&!live.get(k.id)?.sleep){
            companion={id:k.id,kind:a==='walk'?'hand':'hug',until:now()+(a==='walk'?120000:6000)};
        }else if(companion?.id===k.id)companion=null;
        if(!isHost()){send('act',{kid:k.id,act:a});localReact(k,a);return;}
        return doAct(k,a,me);
    }
    function localReact(k,a){const L=live.get(k.id);if(L)L.act=a;globalThis.Skills?.addXp?.('social',2);joy(KID_ACTS[a].e+' '+k.name);}
    function doAct(k,a,uid){
        const A=KID_ACTS[a],L=liveOf(k),nick=uid===me?null:(members.get(uid)?.nick||'родитель');
        if(!A?.stages?.includes(k.stage)||L.sleep)return;
        if(a==='joke'||a==='cheer'||a==='talk'){
            if(L.busy?.act===a&&L.busy.until>now())return L.say;
            L.path=null;
        }
        const who=uid===me?'Мама или папа':nick;
        const asked=L.waiting&&L.waiting.act===a&&(L.waiting.uid===uid||!L.waiting.uid);
        // ребёнок запоминает, кто обычно соглашается
        if(L.waiting&&L.waiting.uid===uid){const r=k.asks[uid]||(k.asks[uid]={});const v=r[L.waiting.act]||(r[L.waiting.act]=[0,0]);v[asked?0:1]++;}
        L.waiting=null;
        k.bond[uid]=clamp((k.bond[uid]??30)+(asked?4:2)*(k.traits.includes('social')?1.3:1),0,100);
        for(const [n,v] of Object.entries(A.need||{}))k.needs[n]=clamp(k.needs[n]+v,0,100);
        let line;
        if(A.like){
            const like=k.likes[A.like],cheer=k.traits.includes('cheerful')?1.25:1;
            k.needs.fun=clamp(k.needs.fun+(14+22*like)*cheer,0,100);k.needs.love=clamp(k.needs.love+8,0,100);k.needs.energy=clamp(k.needs.energy-4,0,100);
            learnLike(k,A.like,.05*(asked?1.6:1)*(1+traitLike(k,A.like)*2));
            k.skills[A.like]=clamp(k.skills[A.like]+.12*(1+like),0,10);
            line=k.stage==='baby'?pick(['Агу! 😊','*улыбается*','*тянет ручки*']):
                like>.6?pick(['Ура! Моё любимое!','Ещё! Ещё!','Обожаю!']):
                like>.3?pick(['Давай!','Здорово!','Мне нравится!']):pick(['Ну… ладно','Может, во что-то другое?','Хм, попробую']);
            if(a==='walk'){
                for(const other of live.values())if(other.follow?.uid===uid)other.follow=null;
                L.busy=null;L.path=null;L.arrive=null;L.follow={uid,until:now()+120e3};
                line=pick(['Пошли! Я с тобой!','А куда пойдём?']);
            }
        }else if(a==='sleep'){L.plan=null;startSleep(k,L);line=k.stage==='baby'?'*зевает*':'Спокойной ночи…';}
        else if(a==='feed')line=k.stage==='baby'?'*чмок-чмок*':pick(['Вкусно!','Спасибо!','Ням!']);
        else if(a==='hug'||a==='rock')line=k.stage==='baby'?'*улыбается*':pick(['Люблю тебя!','Обнимашки!','Тепло…']);
        else if(a==='joke')line=pick(['Ха-ха! Ещё одну!', 'Хи-хи! Вот это да!']);
        else if(a==='cheer')line='Ура! Попробую ещё раз!';
        else if(a==='talk')line=k.needs.food<35?'Хочу перекусить.':k.needs.energy<35?'Хочется спать.':
            k.needs.fun<35?'Давай поиграем!':pick(['Здорово! А как у тебя?', 'Хочу рассказать тебе про свой день!']);
        if(asked&&k.stage!=='baby')line='Спасибо, что согласился(ась)! '+line;
        if(!k.firsts.includes(a)&&a!=='feed'&&a!=='sleep'){k.firsts.push(a);remember(k,`Впервые: ${A.n.toLowerCase()}${nick?' с '+nick:''} ${A.e}`);}
        else if(Math.random()<.25)remember(k,`${A.e} ${A.n}${nick?' с '+nick:''}`);
        habit(k,a);
        k.growth+=A.like?3:2;
        if(a!=='walk')L.follow=null;
        if(a==='hug'){L.path=null;L.arrive=null;}
        if(a!=='sleep'&&a!=='walk'){L.busy={act:a,until:now()+(A.run?9000:6000),face:uid};L.plan=null;}
        say(k,line);L.act=a;
        if(a==='hug'&&k.stage!=='baby')L.actor?.gesture?.('hug');
        if(a==='joke'||a==='cheer'){L.actor?.gesture?.(a==='joke'?'laugh':'happy');L.actor?.react?.('smile');}
        if(uid===me){globalThis.Skills?.addXp?.('social',2);joy(`${A.e} ${k.name}: ${line}`);}
        touch(k);grow(k);sendState();paintCard(true);
        return line;
    }
    // Взросление: нужно и время, и забота.
    function grow(k){
        const S=KID_STAGES[k.stage];if(!S.next)return;
        if(k.growth<S.need||(now()-k.grew)/3.6e6<S.hours)return;
        k.stage=S.next;k.grew=now();k.growth=0;
        // характер складывается из того, что ребёнок любит
        const top=Object.entries(k.likes).sort((a,b)=>b[1]-a[1])[0];
        const fromLike=Object.keys(KID_TRAITS).find(t=>KID_TRAITS[t].like===top[0]);
        const bondAvg=Object.values(k.bond).reduce((s,v)=>s+v,0)/Math.max(1,Object.values(k.bond).length);
        const earned=top[1]>.45?fromLike:bondAvg>70?'social':k.needs.fun>70?'cheerful':null;
        if(earned&&!k.traits.includes(earned)){
            if(k.traits.length>=3){const weakest=k.traits.map(t=>[t,KID_TRAITS[t].like?k.likes[KID_TRAITS[t].like]:.4]).sort((a,b)=>a[1]-b[1])[0][0];k.traits=k.traits.filter(t=>t!==weakest);}
            k.traits.push(earned);
            remember(k,`Стал${g(k,'','а')} ${(g(k,KID_TRAITS[earned].n,KID_TRAITS[earned].f)).toLowerCase()} ${KID_TRAITS[earned].i}`);
        }
        remember(k,`🎉 Подрос${g(k,'','ла')}: теперь ${KID_STAGES[k.stage].name}`);
        toast(`🎉 ${k.name} подрос${g(k,'','ла')}! Теперь ${KID_STAGES[k.stage].name}`);
        const L=live.get(k.id);if(L){L.lying=false;L.sleep=null;}
        refreshActor(k);touch(k);
    }
    function startSleep(k,L){
        const bed=bedFor(k);
        L.sleep={until:now()+90e3,bed};
        if(bed&&k.stage!=='baby')goTo(k,L,bed.x,bed.z);
    }
    function bedFor(k){
        const babyThere=Object.values(data.kids).some(o=>o.stage==='baby'&&o!==k);
        if(data.crib&&(k.stage==='baby'||(k.stage==='toddler'&&!babyThere)))return {x:data.crib.x,z:data.crib.z,rot:data.crib.rot,y:.5,crib:true};
        let items=[];try{items=JSON.parse(localStorage.getItem('riverside.walk.furniture.v1')||'[]');}catch{}
        const h=homePoint();
        const beds=items.filter(i=>['GothicBed_01','old_bed_frame','vintage_day_bed','Sofa_01','sofa_02','sofa_03','painted_wooden_sofa'].includes(i.id)&&h&&Math.hypot(i.x-h.x,i.z-h.z)<25);
        beds.sort((a,b)=>Math.hypot(a.x-h.x,a.z-h.z)-Math.hypot(b.x-h.x,b.z-h.z));
        const b=beds.find(b=>/Bed|bed/.test(b.id))||beds[0];
        return b?{x:b.x,z:b.z,rot:b.rot||0,y:/sofa|Sofa/.test(b.id)?.45:.6}:null;
    }

    // Думает раз в пару секунд: выбирает самое важное дело.
    function think(k,L){
        const p=player(),home=homePoint();if(!home)return;
        const t=now();
        if(L.sleep){
            if(k.needs.energy>=99||t>L.sleep.until){L.sleep=null;L.lying=false;say(k,k.stage==='baby'?'*проснулся*':'Доброе утро!');}
            return;
        }
        if(L.busy&&t<L.busy.until)return;
        L.busy=null;
        if(L.waiting&&t>L.waiting.until){
            const r=k.asks[L.waiting.uid]||(k.asks[L.waiting.uid]={});const v=r[L.waiting.act]||(r[L.waiting.act]=[0,0]);v[1]++;
            k.needs.love=clamp(k.needs.love-3,0,100);say(k,pick(['Ну ладно…','Тогда я сам'+g(k,'','а')+' поиграю','Эх…']));L.waiting=null;L.askCool=t+40e3;touch(k);
        }
        if(L.waiting)return;
        const n=k.needs,night=new Date().getHours()>=21||new Date().getHours()<7;
        if(k.stage==='baby'){
            if(n.energy<35||(night&&n.energy<80))startSleep(k,L);
            else if(t>(L.askCool||0)&&(n.food<40||n.love<40)){say(k,n.food<40?'Уа-уа! 🍼':'Уа… 🤱');L.askCool=t+20e3;}
            return;
        }
        if(L.follow){
            if(t>L.follow.until){L.follow=null;say(k,'Было здорово! Пойду домой');remember(k,'🌳 Гулял'+g(k,'','а')+' вместе с родителем');}
            else if(L.follow.uid===me||partnerPos(L.follow.uid))return;
        }
        const near=Math.hypot(p.x-home.x,p.z-home.z)<30?{uid:me,...p}:null;
        const canAsk=t>(L.askCool||0)&&!!pickParent(k,'hug',near);
        const options=[];
        const noise=()=>(Math.random()-.5)*.3;
        options.push({do:'sleep',score:(100-n.energy)/60+(night&&k.stage!=='teen'?.6:0)+noise()});
        if(canAsk){
            options.push({do:'ask',act:'feed',score:(100-n.food)/62+noise()});
            options.push({do:'ask',act:'hug',score:(100-n.love)/75*(k.traits.includes('social')?1.25:1)+noise()});
        }else if(t>(L.askCool||0)&&(n.food<35||n.love<35)){say(k,n.food<35?'Хочу кушать…':'Скучаю…');L.askCool=t+60e3;}
        for(const a of KID_SOLO[k.stage]||[]){
            const like=KID_ACTS[a].like,base=.25+k.likes[like]*.8+habitBonus(k,a)+traitLike(k,like)+(100-n.fun)/220;
            options.push({do:'solo',act:a,score:base*.85+noise()});
            if(near&&canAsk)options.push({do:'ask',act:a,score:base*(.55+.6*acceptRate(k,me,a))+((k.bond[me]??30)/300)+noise()});
        }
        options.push({do:'wander',score:.35+(k.traits.includes('nature')?.2:0)+(k.traits.includes('active')?.1:0)+noise()});
        const best=options.sort((a,b)=>b.score-a.score)[0];
        if(best.do==='sleep'&&best.score>.7)startSleep(k,L);
        else if(best.do==='ask'){
            // зовёт ближайшего родителя (того, кто чаще соглашается)
            const who=pickParent(k,best.act,near);
            if(!who)return;
            goTo(k,L,who.x+.8,who.z+.5);
            L.waiting={act:best.act,uid:who.uid,until:t+30e3};
            const A=KID_ACTS[best.act];
            say(k,best.act==='feed'?pick(['Я проголодал'+g(k,'ся','ась')+' 🍎','Можно покушать?']):best.act==='hug'?pick(['Обними меня! 🤗','Пойдём обнимемся?'])
                :pick([`Поиграем? ${A.e}`,`Давай ${A.n.toLowerCase()}? ${A.e}`,`Хочу ${A.n.toLowerCase()}! ${A.e}`]));
            touch(k);
        }else if(best.do==='solo'){
            const A=KID_ACTS[best.act];
            L.busy={act:best.act,until:t+15e3};L.act=best.act;
            const spot=randomSpot(home,4);goTo(k,L,spot.x,spot.z);
            n.fun=clamp(n.fun+10*(k.traits.includes('cheerful')?1.25:1),0,100);
            learnLike(k,A.like,.012);k.skills[A.like]=clamp(k.skills[A.like]+.04*(1+k.likes[A.like]),0,10);habit(k,best.act);k.growth+=.5;
            if(Math.random()<.35)say(k,pick([`${A.e} Сам${g(k,'','а')} играю`,`${A.e} Как интересно!`,A.e]));
            if(Math.random()<.08)remember(k,`${A.e} Сам${g(k,'','а')}: ${A.n.toLowerCase()}`);
            touch(k);grow(k);
        }else{
            const spot=randomSpot(home,6);goTo(k,L,spot.x,spot.z);L.act=null;
        }
    }
    function pickParent(k,act,near){
        const list=[];
        if(near)list.push(near);
        for(const u of members.keys())if(u!==me&&present.get(u)===room){const q=partnerPos(u);if(q)list.push({uid:u,...q});}
        if(!list.length)return null;
        return list.sort((a,b)=>(acceptRate(k,b.uid,act)+(k.bond[b.uid]??30)/200)-(acceptRate(k,a.uid,act)+(k.bond[a.uid]??30)/200))[0];
    }
    function partnerPos(uid){
        const ps=typeof window.riversidePeople==='function'?window.riversidePeople():[];
        const o=ps.find(o=>o.uid===uid);return o?{x:o.x,z:o.z,yaw:o.yaw}:null;
    }
    function randomSpot(c,r){
        for(let i=0;i<8;i++){const a=Math.random()*Math.PI*2,d=1+Math.random()*r,x=c.x+Math.cos(a)*d,z=c.z+Math.sin(a)*d;if(!collision||collision.free(x,z,.2))return {x,z};}
        return {x:c.x,z:c.z};
    }
    function goTo(k,L,x,z,run=false){
        L.path=collision?collision.route(L.x,L.z,x,z,.18):[{x,z}];L.run=run;
    }

    // ---------- 3D: дети, кроватка, облачка ----------
    function liveOf(k){
        let L=live.get(k.id);
        if(!L){
            const h=homePoint()||player();
            L={x:h.x+(Math.random()-.5),z:h.z+(Math.random()-.5),yaw:0,anim:'idle',path:null,think:Math.random()*2,actor:null,actorKey:'',tag:null,tagKey:'',bubble:null,bubbleUntil:0};
            live.set(k.id,L);
        }
        return L;
    }
    function dropLive(id){const L=live.get(id);if(!L)return;if(L.holder)scene.remove(L.holder);if(L.tag)scene.remove(L.tag);if(L.bubble)scene.remove(L.bubble);live.delete(id);}
    function clearKids(){for(const id of [...live.keys()])dropLive(id);placeCrib();}
    function refreshActor(k){
        if(!atHome())return;
        const L=liveOf(k),key=k.stage+'|'+k.base+'|'+JSON.stringify(k.look);
        if(L.actorKey===key)return;L.actorKey=key;
        if(typeof loadForestActor!=='function')return;
        const S=KID_STAGES[k.stage];
        const look=k.look&&k.look.base===k.base?k.look:null;
        loadForestActor('resident',S.h,k.base,look).then(actor=>{
            if(L.actorKey!==key||live.get(k.id)!==L){return;}
            if(L.holder)scene.remove(L.holder);
            // Меряем жителя уже в позе и подгоняем под рост ребёнка: ноги на полу, рост как у возраста.
            const holder=new THREE.Group();holder.name='kid';holder.add(actor.body);
            for(let i=0;i<4;i++)actor.play('idle',24,.033);
            if(actor.joints.head)actor.joints.head.scale.setScalar(S.head);
            holder.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(actor.body,true),tall=box.max.y-box.min.y;
            if(tall>.05&&Number.isFinite(tall)){const s=S.h/tall;actor.body.scale.multiplyScalar(s);actor.body.position.y=-box.min.y*s;}
            // Длины ног измеряем в стойке уже после подгонки роста и до позы на кровати.
            holder.updateMatrixWorld(true);
            const gait=k.stage==='baby'?null:createResidentGait(actor,{root:holder,support:floor,falling:false});
            L.holder=holder;L.actor=actor;L.head=actor.joints.head;L.headScale=S.head;
            L.gait=gait;
            if(k.stage==='baby'){
                const blanket=new THREE.Mesh(new THREE.BoxGeometry(.3,S.h*.6,.1),new THREE.MeshStandardMaterial({color:k.sex==='f'?0xe9c9cf:0xc6d6e6,roughness:.95}));
                blanket.position.set(0,S.h*.3,.07);blanket.castShadow=true;blanket.name='blanket';L.blanket=blanket;
            }else L.blanket=null;
            scene.add(holder);
        }).catch(e=>console.warn('kid',e));
    }
    function textSprite(text,{bg='rgba(251,250,245,.94)',ink='#24302a',w=320,size=26}={}){
        const c=document.createElement('canvas');c.width=w;c.height=72;const ctx=c.getContext('2d');
        ctx.font=`700 ${size}px system-ui`;
        const tw=Math.min(w-4,ctx.measureText(text).width+30);
        ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect((w-tw)/2,8,tw,50,25);ctx.fill();
        ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,w/2,34,tw-22);
        const s=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.CanvasTexture(c),depthTest:false,transparent:true}));
        s.scale.set(w/256*1.05,.3,1);s.renderOrder=11;return s;
    }
    function say(k,text){
        if(!text)return;
        const L=liveOf(k);L.say=text;L.sayAt=now();
        if(!atHome())return;
        if(L.bubble)scene.remove(L.bubble);
        L.bubble=textSprite(text,{bg:'rgba(255,255,255,.97)',w:420,size:24});L.bubbleUntil=now()+4500;scene.add(L.bubble);
    }
    // сердечки над головой при обнимашках
    const heartsList=[];
    function hearts(uid){
        const q=uid===me?player():partnerPos(uid)||player();
        for(const pos of [player(),q]){const s=textSprite('💗',{bg:'rgba(0,0,0,0)',w:96,size:44});s.scale.set(.45,.34,1);s.position.set(pos.x,floor(pos.x,pos.z)+2.2,pos.z);scene.add(s);heartsList.push({s,until:now()+2500});}
    }

    // Детская кроватка: деревянная, дуб из того же набора текстур Poly Haven, что и мебель.
    let crib=null,cribKey='';
    function cribModel(){
        const tl=new THREE.TextureLoader(),m=new THREE.MeshStandardMaterial({roughness:.8});
        const tex=(f,srgb)=>{const t=tl.load('furniture/tex/oak_veneer_01_'+f+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1,2);if(srgb)t.colorSpace=THREE.SRGBColorSpace;return t;};
        m.map=tex('Diffuse',1);m.normalMap=tex('nor_gl');m.roughnessMap=tex('Rough');
        const grp=new THREE.Group();grp.name='kid-crib';
        const box=(w,h,d,x,y,z,mat=m)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);b.position.set(x,y,z);b.castShadow=true;b.receiveShadow=true;grp.add(b);return b;};
        const W=.72,L=1.3,H=.95;
        for(const sx of [-1,1])for(const sz of [-1,1])box(.05,H,.05,sx*(W/2-.025),H/2,sz*(L/2-.025));
        for(const sz of [-1,1]){box(W,.05,.035,0,H-.025,sz*(L/2-.02));box(W,.05,.035,0,.32,sz*(L/2-.02));for(let i=-3;i<=3;i++)box(.025,H-.37,.02,i*.085,(H+.32)/2,sz*(L/2-.02));}
        for(const sx of [-1,1]){box(.035,.05,L,sx*(W/2-.02),H-.025,0);box(.035,.05,L,sx*(W/2-.02),.32,0);for(let i=-6;i<=6;i++)box(.02,H-.37,.025,sx*(W/2-.02),(H+.32)/2,i*.09);}
        box(W-.06,.04,L-.06,0,.34,0);
        box(W-.08,.1,L-.08,0,.41,0,new THREE.MeshStandardMaterial({color:0xf3efe6,roughness:.95}));
        box(.36,.05,.24,0,.48,-L/2+.2,new THREE.MeshStandardMaterial({color:0xfaf8f2,roughness:.95}));
        return grp;
    }
    function placeCrib(){
        const want=data.crib&&atHome()?JSON.stringify(data.crib):'';
        if(want===cribKey)return;cribKey=want;
        if(crib){scene.remove(crib);crib=null;}
        if(!want)return;
        crib=cribModel();const c=data.crib;
        crib.position.set(c.x,floor(c.x,c.z),c.z);crib.rotation.y=c.rot;scene.add(crib);
    }
    if(collision)collision.add((x0,z0,x1,z1,out)=>{
        const c=data.crib;if(!c||!atHome()||c.x<x0-1||c.x>x1+1||c.z<z0-1||c.z>z1+1)return;
        out.push({x:c.x,z:c.z,hw:.38,hd:.67,rot:c.rot});
    });

    // ---------- каждый кадр ----------
    const posPeriod=.25;
    let posTimer=0,stateTimer=0;
    function sendState(){if(isHost()&&channel){const kids={};for(const [id,k] of Object.entries(data.kids))kids[id]=k;send('state',{kids});}}
    function update(dt){
        const t=now();
        for(let i=heartsList.length-1;i>=0;i--){const h=heartsList[i];h.s.position.y+=dt*.3;if(t>h.until){scene.remove(h.s);heartsList.splice(i,1);}}
        if(!fam)return;
        if(waitingHug){
            const {uid,active,until}=waitingHug;
            if(t>until||!members.has(uid))waitingHug=null;
            else{
                const state=active();
                if(state!=='moving')waitingHug=null;
                if(state==='arrived')hug(uid,true);
            }
        }
        const host=isHost(),home=atHome();
        placeCrib();
        // потребности убывают у того, кто «ведёт» детей (или у любого, если дети в другом доме)
        if(host){
            for(const k of Object.values(data.kids)){const L=liveOf(k);decay(k,dt/3600*(L.sleep?.3:1));if(L.sleep)k.needs.energy=clamp(k.needs.energy+dt*1.4,0,100);k.last=t;}
            checkStork();
            if(t-lastSave>60e3&&Object.keys(data.kids).length&&!dirty){for(const k of Object.values(data.kids))k.t=t;dirty=true;}
        }
        if(!home)return;
        for(const k of Object.values(data.kids)){
            const L=liveOf(k);refreshActor(k);
            const oldX=L.x,oldZ=L.z,wasLying=L.lying;
            if(host&&!L.remote){
                L.think-=dt;if(L.think<=0){L.think=2+Math.random()*1.5;think(k,L);}
                companionRoute(k,L,dt);
                stepKid(k,L,dt);
            }else{
                if(host)L.remote=false;
                if(L.tx!==undefined){
                    const q=L.remaining>0?Math.min(1,dt/L.remaining):1;
                    L.remaining=Math.max(0,L.remaining-dt);
                    L.x+=(L.tx-L.x)*q;L.z+=(L.tz-L.z)*q;
                    const d=L.tyaw-L.yaw;L.yaw+=Math.atan2(Math.sin(d),Math.cos(d))*q;
                }
            }
            // На пути может оказаться стена. У второго игрока позиция приходит
            // порциями. Шаг в обоих случаях зависит от пройденного расстояния.
            const speed=dt>0&&!wasLying?Math.hypot(L.x-oldX,L.z-oldZ)/dt:0;
            drawKid(k,L,dt,speed);
        }
        if(host){
            posTimer-=dt;
            if(posTimer<=0&&channel&&present.size>1){
                posTimer=posPeriod;
                send('pos',{kids:Object.values(data.kids).slice(0,6).map(k=>{const L=live.get(k.id)||{};return {id:k.id,x:+(L.x||0).toFixed(2),z:+(L.z||0).toFixed(2),yaw:+(L.yaw||0).toFixed(2),anim:L.anim,lying:!!L.lying,asleep:!!L.sleep,act:L.act||null,say:L.say&&t-L.sayAt<4000?L.say:''};})});
            }
            stateTimer-=dt;if(stateTimer<=0){stateTimer=6;if(present.size>1)sendState();}
        }
        paintCard();
    }
    // Refresh just the destination. Move through the existing route and
    // collision code, never warp a child across a wall to make a pose fit.
    function companionRoute(k,L,dt){
        const hug=L.busy?.act==='hug'&&L.busy.until>now();
        const uid=hug?L.busy.face:L.follow?.uid;
        if(!uid||L.sleep||(!hug&&L.follow.until<=now()))return;
        const q=uid===me?player():partnerPos(uid);
        if(!q)return;
        const yaw=q.yaw??0,c=Math.cos(yaw),s=Math.sin(yaw);
        const offset=hug?0:.52+.05*KID_STAGES[k.stage].h;
        const ahead=hug?.38:.05;
        const x=q.x+offset*c-ahead*s,z=q.z-offset*s-ahead*c;
        const d=Math.hypot(x-L.x,z-L.z);
        if(d<.075){
            L.path=null;
            const turn=yaw+(hug?0:Math.PI)-L.yaw;
            L.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*9);
        }else if(d<1.5&&(!collision?.clearReach||collision.clearReach(L.x,L.z,x,z))){
            L.path=[{x,z,paired:true}];L.run=!hug&&d>.39;
        }else if((L.nextRoute||0)<=now()){
            L.nextRoute=now()+550;goTo(k,L,x,z,true);
        }
    }
    function stepKid(k,L,dt){
        const S=KID_STAGES[k.stage];L.anim='idle';
        if(k.stage==='baby'){
            const c=data.crib;
            if(c){L.x=c.x;L.z=c.z;L.yaw=c.rot;}
            L.lying=true;return;
        }
        if(L.sleep){
            const b=L.sleep.bed;
            if(b&&Math.hypot(b.x-L.x,b.z-L.z)<1.6){L.x=b.x;L.z=b.z;L.yaw=b.rot;L.lying=true;L.path=null;return;}
            if(!b&&!L.path?.length){L.anim='idle';if(t0()>(L.zzz||0)){say(k,'💤');L.zzz=t0()+8000;}return;}
        }
        if(L.busy&&!L.path?.length){
            const face=L.busy.face===me?player():L.busy.face?partnerPos(L.busy.face):null;
            if(face)L.yaw=Math.atan2(face.x-L.x,face.z-L.z);
            if(KID_ACTS[L.busy.act]?.run){L.yaw+=dt*1.8;const v=S.speed*1.5*dt;move(L,L.x+Math.sin(L.yaw)*v,L.z+Math.cos(L.yaw)*v);L.anim='run';}
            return;
        }
        const next=L.path?.[0];
        if(!next){
            if(L.waiting){const q=L.waiting.uid===me?player():partnerPos(L.waiting.uid);if(q)L.yaw=Math.atan2(q.x-L.x,q.z-L.z);}
            return;
        }
        const dx=next.x-L.x,dz=next.z-L.z,d=Math.hypot(dx,dz);
        if(d<(next.paired?.03:.15)){L.path.shift();if(!L.path.length&&L.arrive){dispatchEvent(new CustomEvent('riverside:kid-arrived',{detail:{childId:k.id,label:L.arrive}}));L.arrive=null;}return;}
        const speed=S.speed*(L.run?2:1)*(k.traits.includes('active')?1.12:1),v=Math.min(d,speed*dt);
        const ox=L.x,oz=L.z;move(L,L.x+dx/d*v,L.z+dz/d*v);
        if(Math.hypot(L.x-ox,L.z-oz)<v*.2){L.stuck=(L.stuck||0)+dt;if(L.stuck>3){L.path=null;L.stuck=0;return;}}else L.stuck=0;
        let dy=Math.atan2(dx,dz)-L.yaw;dy=Math.atan2(Math.sin(dy),Math.cos(dy));L.yaw+=dy*Math.min(1,dt*8);
        L.anim=L.run?'run':'walk';
    }
    function move(L,x,z){
        if(collision){const r=collision.move(L.x,L.z,x,z,.18);L.x=r.x;L.z=r.z;}else{L.x=x;L.z=z;}
    }
    const tmpA=new THREE.Vector3(),tmpB=new THREE.Vector3();
    function drawKid(k,L,dt,speed){
        const S=KID_STAGES[k.stage],y0=floor(L.x,L.z);
        if(L.actor){
            const b=L.holder;
            if(L.lying){
                L.gait?.reset();
                const top=L.sleep?.bed?L.sleep.bed.y:k.stage==='baby'&&data.crib?.5:.06;
                L.actor.life?.rest?.(1);
                L.actor.play('idle',10,dt);
                if(L.head)L.head.scale.setScalar(L.headScale||1);
                b.rotation.set(-Math.PI/2,0,0);b.rotation.order='YXZ';b.rotation.y=L.yaw;
                // середина тела (между головой и ногами) — ровно над серединой кровати
                b.position.set(L.x,y0+top,L.z);b.updateMatrixWorld(true);
                const j=L.actor.joints,h=j.head.getWorldPosition(tmpA),f=j.footl.getWorldPosition(tmpB);
                b.position.x+=L.x-(h.x+f.x)/2;b.position.z+=L.z-(h.z+f.z)/2;
                if(L.blanket&&L.blanket.parent!==b)b.add(L.blanket);
            }else{
                // Направление пути задано от +Z, житель в модели смотрит вдоль −Z.
                b.rotation.set(0,L.yaw+Math.PI,0);b.position.set(L.x,y0,L.z);
                if(L.gait)L.gait.update(dt,speed);
                else L.actor.play('idle',10,dt);
                if(L.head)L.head.scale.setScalar(L.headScale||1);
                if(L.blanket&&L.blanket.parent===b)b.remove(L.blanket);
            }
        }
        const top=L.lying?y0+1.1:y0+S.h+.38;
        const label=`${mood(k)} ${k.name}`;
        if(L.tagKey!==label){if(L.tag)scene.remove(L.tag);L.tag=textSprite(label,{w:300,size:26});L.tag.scale.multiplyScalar(.8);L.tagKey=label;scene.add(L.tag);}
        L.tag.position.set(L.x,top,L.z);
        if(L.bubble){L.bubble.position.set(L.x,top+.32,L.z);if(now()>L.bubbleUntil){scene.remove(L.bubble);L.bubble=null;}}
    }

    // ---------- окна ----------
    const css=document.createElement('style');css.textContent=`
#family-panel{box-sizing:border-box;position:fixed;inset:0;margin:auto;z-index:40;width:min(420px,calc(100vw - 20px));max-height:min(680px,calc(100dvh - 20px));overflow:auto;
  padding:16px;border:0;border-radius:var(--ui-radius,18px);background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);font:15px system-ui;box-shadow:0 10px 40px #0005}
#family-panel::backdrop{background:#0004}
#family-panel h2{margin:0;font-size:20px}#family-panel h3{margin:16px 0 6px;font-size:13px;color:var(--ui-muted,#5d6f62);text-transform:uppercase;letter-spacing:.04em}
#family-panel .head{display:flex;justify-content:space-between;align-items:center;gap:8px}
#family-panel .row{display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--ui-line,#e2dccb)}
#family-panel .row>span{flex:1;min-width:0}
#family-panel .kid{border:1px solid var(--ui-line,#e2dccb);border-radius:14px;padding:10px 12px;margin:8px 0;background:#fff}
#family-panel .kid b{font-size:16px}#family-panel .kid small{color:var(--ui-muted,#5d6f62)}
#family-panel .bars{display:grid;grid-template-columns:auto 1fr;gap:3px 8px;margin:8px 0;font-size:13px;align-items:center}
#family-panel .bar{height:8px;border-radius:5px;background:#e9e5d8;overflow:hidden}#family-panel .bar i{display:block;height:100%;background:var(--ui-primary,#2f7a52)}
#family-panel .chips{display:flex;flex-wrap:wrap;gap:5px;margin:6px 0}
#family-panel .chip{padding:3px 9px;border-radius:999px;background:var(--ui-primary-soft,#e1f0e3);font-size:13px}
#family-panel .diary{margin:6px 0 0;padding:0 0 0 16px;font-size:13px;color:#46564b}
#family-panel .note{color:var(--ui-muted,#5d6f62);font-size:13px;margin:8px 0;padding:9px 11px;border-radius:12px;background:#eef3e8}
#family-panel .actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
#family-panel input,#family-panel select{min-height:40px;border-radius:10px;border:1px solid var(--ui-line-strong,#d3cbb5);padding:0 10px;font:15px system-ui;min-width:0}
#family-panel form{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
#kid-card{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(max(12px,env(safe-area-inset-bottom)) + 70px);z-index:8;max-width:min(560px,calc(100vw - 20px));
  padding:8px 10px;border-radius:16px;background:var(--ui-paper,#fffbf2);color:var(--ui-ink,#22362b);box-shadow:var(--ui-shadow,0 4px 18px #0004);font:600 14px system-ui}
#kid-card .who{display:flex;align-items:center;gap:8px;margin-bottom:6px}
#kid-card .who span{flex:1}
#kid-card .acts{display:flex;flex-wrap:wrap;gap:5px;justify-content:center}
#kid-card button{min-height:38px;padding:5px 10px;border-radius:12px;border:1px solid var(--ui-line-strong,#d3cbb5);background:#fff;font:700 13px system-ui;color:inherit}
#kid-card button.want{background:#fff2c9;border-color:var(--ui-gold,#e8a92e);box-shadow:0 0 0 2px #e8a92e66}
`;
    document.head.append(css);
    const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids.filter(x=>x!=null&&x!==false));return n;};
    const btn=(text,onclick,cls='')=>el('button',{type:'button',className:'ui-btn '+cls,onclick},text);

    function toast(text){walkFeedback(panel,text,4000);}

    const panel=el('dialog',{id:'family-panel'});panel.setAttribute('aria-label','Семья');document.body.append(panel);
    panel.addEventListener('click',e=>{if(e.target===panel)panel.close();});
    let view={page:'main'};
    function open(v={page:'main'}){view=v;if(!panel.open)panel.showModal();paint(true);}
    let painted='';
    function paint(force){
        if(!panel.open||view.page==='name')return;
        const sig=JSON.stringify([view,fam,[...members],[...invitesIn],[...invitesOut],data.crib,data.stork,Object.values(data.kids).map(k=>[k.t,k.stage,k.name])]);
        if(sig===painted&&force!==true)return;painted=sig;
        const close=el('button',{type:'button',className:'ui-icon-btn',onclick:()=>panel.close()},'×');close.setAttribute('aria-label','Закрыть');
        if(!me){panel.replaceChildren(el('div',{className:'head'},el('h2',{},'👪 Семья'),close),el('p',{className:'note'},'Семью можно создать только с аккаунтом.'));return;}
        if(view.page==='invite'){
            const f=el('form');const input=el('input',{placeholder:'Фамилия семьи',maxLength:16,required:true,value:''});input.setAttribute('aria-label','Фамилия семьи');
            f.append(input,el('button',{type:'submit',className:'ui-btn ui-btn--primary'},'👪 Позвать'));
            f.onsubmit=e=>{e.preventDefault();const s=safe(input.value);if(s.length<2){toast('Фамилия: от 2 до 16 букв');return;}invite(view.uid,s);open();};
            panel.replaceChildren(el('div',{className:'head'},el('h2',{},`👪 Позвать ${view.nick} в семью`),close),
                el('p',{},'Придумайте вместе фамилию семьи. Она будет видна у вас обоих над головой.'),f,
                el('p',{className:'note'},'Друг сам решает, согласиться или нет. Из семьи можно выйти в любой момент.'),btn('Назад',()=>open()));
            setTimeout(()=>input.focus(),50);return;
        }
        if(view.page==='adopt'){
            const f=el('form');
            const sex=el('select',{},el('option',{value:'f'},'Девочка'),el('option',{value:'m'},'Мальчик'));
            const age=el('select',{},el('option',{value:'toddler'},'Карапуз (2–4 года)'),el('option',{value:'child'},'Ребёнок (6–10 лет)'));
            const name=el('input',{placeholder:'Имя',maxLength:16,required:true});name.setAttribute('aria-label','Имя');
            f.append(sex,age,name,el('button',{type:'submit',className:'ui-btn ui-btn--primary'},'🏡 Взять домой'));
            f.onsubmit=e=>{e.preventDefault();const n=safe(name.value);if(n.length<2){toast('Имя: от 2 букв');return;}adopt(sex.value,age.value,n);open();};
            panel.replaceChildren(el('div',{className:'head'},el('h2',{},'🏡 Детский дом'),close),
                el('p',{},'Здесь живут дети, которые очень ждут свою семью. Выберите, кого возьмёте домой, и дайте имя.'),f,
                el('p',{className:'note'},'Ребёнок будет жить там, где вы сейчас. Своего характера у него пока немного, он сложится от того, чем вы будете вместе заниматься.'),btn('Назад',()=>open()));
            return;
        }
        if(view.page==='kid'&&data.kids[view.id]){const k=data.kids[view.id];const school=typeof School!=='undefined'&&School.openDiary&&(k.stage==='child'||k.stage==='teen')?btn('📒 Школьный дневник',()=>{panel.close();School.openDiary(k.id);}):null;panel.replaceChildren(el('div',{className:'head'},el('h2',{},'👶 '+k.name),close),...kidDetails(k),el('div',{className:'actions'},school,btn('Назад',()=>open())));return;}
        const parts=[];
        if(invitesIn.size){
            parts.push(el('h3',{},'Зовут в семью'));
            for(const [u,i] of invitesIn)parts.push(el('div',{className:'row'},el('span',{},`${i.nick} — семья ${i.surname}`),btn('Да',()=>answer(u,true),'ui-btn--primary'),btn('Нет',()=>answer(u,false))));
        }
        if(!fam){
            panel.replaceChildren(el('div',{className:'head'},el('h2',{},'👪 Семья'),close),...parts,
                el('p',{className:'note'},'Чтобы создать семью, открой «Друзья» и нажми 👪 рядом с другом. Вместе вы придумаете фамилию, будете вместе заботиться о детях: малыша принесёт аист, а ребёнка постарше можно взять в Детском доме.'),
                ...(invitesOut.size?[el('h3',{},'Ждём ответа'),...[...invitesOut.values()].map(i=>el('div',{className:'row'},el('span',{},i.nick),el('small',{},'ждём')))]:[]));
            return;
        }
        parts.push(el('h3',{},'Взрослые'));
        for(const [u,m] of members){
            if(u===me){parts.push(el('div',{className:'row'},el('span',{},'Ты')));continue;}
            const here=present.get(u)===room,b=btn('🤗 Обнять',()=>hug(u));b.disabled=!here;
            parts.push(el('div',{className:'row'},el('span',{},`${m.nick} ${here?'🟢':present.has(u)?'🟡 в другом месте':'⚪ не в игре'}`),b));
        }
        if(members.size<2)parts.push(el('p',{className:'note'},'В семье пока один взрослый. Можно позвать друга: «Друзья» → 👪.'));
        const kids=Object.values(data.kids);
        parts.push(el('h3',{},`Дети (${kids.length} из 4)`));
        if(!kids.length)parts.push(el('p',{className:'note'},'Детей пока нет. Поставьте детскую кроватку и позовите аиста, или загляните в Детский дом.'));
        for(const k of kids){
            const card=el('div',{className:'kid'},el('b',{},`${mood(k)} ${k.name}`),' ',el('small',{},`${KID_STAGES[k.stage].name} · ${kidAge(k)}`),bars(k),
                el('div',{className:'chips'},...k.traits.map(t=>el('span',{className:'chip'},KID_TRAITS[t].i+' '+g(k,KID_TRAITS[t].n,KID_TRAITS[t].f)))),
                btn('Подробнее',()=>open({page:'kid',id:k.id})));
            parts.push(card);
        }
        if(data.home&&data.home.room!==room)parts.push(el('p',{className:'note'},'Дети живут в другом доме (другая комната игры). Они там, где стоит кроватка.'));
        if(data.stork)parts.push(el('p',{className:'note'},'🕊️ Аист уже летит! Малыш появится скоро, когда кто-то из вас будет дома.'));
        const acts=el('div',{className:'actions'});
        acts.append(btn(data.crib?'🛏️ Перенести кроватку сюда':'🛏️ Поставить кроватку',putCrib));
        if(kids.length<4){
            const s=btn('🕊️ Позвать аиста',callStork,'ui-btn--primary');s.disabled=!data.crib||!!data.stork||!atHome();
            if(!data.crib)s.title='Сначала поставьте кроватку';
            acts.append(s,btn('🏡 Детский дом',()=>open({page:'adopt'})));
        }
        parts.push(acts);
        const leaveBtn=btn('Выйти из семьи',()=>{leaveBtn.replaceWith(el('span',{},'Точно? '),btn('Да, выйти',()=>{leave();panel.close();},'ui-btn--danger'));});
        parts.push(el('h3',{},' '),leaveBtn);
        panel.replaceChildren(el('div',{className:'head'},el('h2',{},'👪 Семья '+fam.surname),close),...parts);
    }
    setInterval(()=>{if(panel.open)paint();},3000);
    function bars(k){
        const b=el('div',{className:'bars'});
        for(const [n,label] of [['food','🍎 Сытость'],['energy','😴 Бодрость'],['fun','🎈 Веселье'],['love','💗 Внимание']])
            b.append(el('span',{},label),el('div',{className:'bar'},el('i',{style:`width:${Math.round(k.needs[n])}%`})));
        return b;
    }
    function kidDetails(k){
        const likes=Object.entries(k.likes).sort((a,b)=>b[1]-a[1]);
        const skills=Object.entries(k.skills).filter(s=>s[1]>=.5).sort((a,b)=>b[1]-a[1]);
        const parentNick=u=>u===me?'ты':members.get(u)?.nick||'второй родитель';
        const fav=Object.entries(k.bond).sort((a,b)=>b[1]-a[1])[0];
        return [el('p',{},`${k.sex==='f'?'Девочка':'Мальчик'}, ${KID_STAGES[k.stage].name}, ${kidAge(k)}${k.adopted?' · из Детского дома':''}`),bars(k),
            el('h3',{},'Характер'),el('div',{className:'chips'},...k.traits.map(t=>el('span',{className:'chip'},KID_TRAITS[t].i+' '+g(k,KID_TRAITS[t].n,KID_TRAITS[t].f)))),
            el('h3',{},'Больше всего любит'),el('div',{className:'chips'},...likes.slice(0,3).map(([l,v])=>el('span',{className:'chip'},`${KID_LIKES[l]} ${'❤'.repeat(Math.max(1,Math.round(v*3)))}`))),
            el('h3',{},'Умения'),skills.length?el('div',{className:'chips'},...skills.map(([l,v])=>el('span',{className:'chip'},`${KID_LIKES[l]}: ${v.toFixed(1)}`))):el('p',{className:'note'},'Пока учится. Занимайтесь вместе, и умения появятся.'),
            fav?el('p',{},`💗 Любимый взрослый: ${parentNick(fav[0])}`):null,
            el('h3',{},'Дневник (что запомнил'+g(k,'','а')+')'),el('ol',{className:'diary',reversed:true},...k.memory.slice(-8).reverse().map(m=>el('li',{},`${new Date(m.t).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}: ${m.s}`))),
            el('p',{className:'note'},'Ребёнок сам выбирает, чем заняться. Чем чаще вы делаете с ним что-то, тем больше ему это нравится, и тем лучше получается. Он запоминает, кто из родителей обычно соглашается поиграть, и в какое время вы обычно что-то делаете.')];
    }
    // как назвать малыша (кто первый увидел окошко, тот и даёт имя)
    function askName(k){
        const f=el('form');const name=el('input',{placeholder:'Имя малыша',maxLength:16,required:true});
        f.append(name,el('button',{type:'submit',className:'ui-btn ui-btn--primary'},'Готово'));
        f.onsubmit=e=>{e.preventDefault();const n=safe(name.value);if(n.length<2)return;
            if(data.kids[k.id]){data.kids[k.id].name=n;data.kids[k.id].named=true;touch(data.kids[k.id]);save();}panel.close();};
        view={page:'name'};if(!panel.open)panel.showModal();
        panel.replaceChildren(el('div',{className:'head'},el('h2',{},`🕊️ Аист принёс ${k.sex==='f'?'девочку':'мальчика'}!`)),
            el('p',{},'Как назовёте малыша?'),f,el('p',{className:'note'},'Малыш спит в кроватке. Кормите, качайте и пойте ему песенки, и он подрастёт.'));
        setTimeout(()=>name.focus(),50);
    }

    // Карточка ребёнка, когда стоишь рядом: кнопки дел.
    const card=el('div',{id:'kid-card',hidden:true});document.body.append(card);
    let cardKid=null,cardSig='';
    function nearestKid(){
        if(!atHome())return null;
        const p=player();let best=null,bd=2.6;
        for(const k of Object.values(data.kids)){const L=live.get(k.id);if(!L)continue;const d=Math.hypot(L.x-p.x,L.z-p.z);if(d<bd){bd=d;best=k;}}
        return best;
    }
    // Новое меню выбирает по касанию. Старым страницам оставляем карточку.
    let tapToTalk=false;
    function socialTargets(){
        if(!atHome())return [];
        const list=[];
        for(const k of Object.values(data.kids)){
            const L=live.get(k.id);
            if(!L?.holder)continue;
            list.push({id:'kid:'+k.id,kid:true,body:L.holder,actor:L.actor,model:k.base,name:k.name,
                height:KID_STAGES[k.stage].h,stage:k.stage,sleeping:!!(L.remote?L.asleep:L.sleep),want:L.waiting?.act,
                reply:L.remote?L.say:'',replyAt:L.sayAt||0,
                joy:()=>Math.round(wellbeing(k.needs)),
                choices:()=>Object.keys(KID_ACTS).filter(id=>KID_ACTS[id].stages.includes(k.stage)),
                act:id=>act(k,id),details:()=>open({page:'kid',id:k.id})});
        }
        return list;
    }
    function paintCard(force){
        if(tapToTalk)return;
        const k=nearestKid();
        if(!k||panel.open){if(!card.hidden){card.hidden=true;cardSig='';}cardKid=null;return;}
        const L=live.get(k.id);
        const sig=JSON.stringify([k.id,k.stage,k.name,mood(k),L?.waiting?.act,L?.sleep?1:0]);
        if(sig===cardSig&&force!==true&&!card.hidden)return;cardSig=sig;cardKid=k;
        const want=L?.waiting?.act;
        const acts=Object.entries(KID_ACTS).filter(([,A])=>A.stages.includes(k.stage)).map(([a,A])=>{
            const b=el('button',{type:'button',onclick:()=>act(k,a)},`${a==='feed'&&k.stage==='baby'?'🍼':A.e} ${A.n}`);
            if(a===want)b.className='want';return b;
        });
        const more=el('button',{type:'button',onclick:()=>open({page:'kid',id:k.id})},'ℹ️');more.setAttribute('aria-label','Подробнее');
        card.replaceChildren(el('div',{className:'who'},el('span',{},`${mood(k)} ${k.name} · ${KID_STAGES[k.stage].name}${L?.sleep?' · спит 💤':''}`),more),el('div',{className:'acts'},...acts));
        card.hidden=false;
    }

    // ---------- школа и другие файлы ----------
    addEventListener('riverside:school',e=>{
        const d=e.detail||{},k=data.kids[d.childId];if(!k||!KID_LIKES[d.subject])return;
        const grade=d.grade==null?3:clamp(Math.round(+d.grade||3),1,5);
        learnLike(k,d.subject,(grade-3)*.03+(d.homeworkDone?.03:0));
        k.skills[d.subject]=clamp(k.skills[d.subject]+grade*.06+(d.homeworkDone?.15:0),0,10);
        k.growth+=1+(d.homeworkDone?1:0);
        if(grade>=4||d.homeworkDone)remember(k,`🏫 ${grade} по предмету «${KID_LIKES[d.subject].slice(2)}»${d.homeworkDone?', домашку делали вместе':''}`);
        touch(k);grow(k);
    });

    // ---------- для других файлов ----------
    const api={
        get surname(){return fam?.surname||'';},
        get id(){return fam?.id||null;},
        get sig(){return JSON.stringify([fam?.id,members.size,invitesIn.size,invitesOut.size]);},
        companion(){
            if(!companion||now()>companion.until||!fam||!atHome())return null;
            const L=live.get(companion.id);
            if(!L?.actor||L.sleep||L.asleep||L.lying||!L.holder?.visible)return null;
            if(!L.remote&&(companion.kind==='hand'?L.follow?.uid!==me:L.busy?.act!=='hug'||L.busy.face!==me))return null;
            return {actor:L.actor,kind:companion.kind};
        },
        update,open,socialTargets,useSocialMenu(){tapToTalk=true;card.hidden=true;},
        kids:()=>Object.values(data.kids).map(k=>{const L=live.get(k.id)||{};return {id:k.id,name:k.name,sex:k.sex,stage:k.stage,ageDays:(now()-k.born)/864e5,
            x:L.x,z:L.z,busy:!!(L.busy||L.sleep||L.follow),traits:[...k.traits],likes:{...k.likes},skills:{...k.skills}};}),
        sendKid(id,{x,z,label}={}){const k=data.kids[id];if(!k||!isHost()||k.stage==='baby'||!Number.isFinite(x)||!Number.isFinite(z))return false;
            const L=liveOf(k);L.follow=null;L.sleep=null;L.lying=false;L.busy={act:null,until:now()+30*60e3};goTo(k,L,x,z);L.arrive=label||'point';return true;},
        kidHome(id){const k=data.kids[id],h=homePoint();if(!k||!h)return false;const L=liveOf(k);L.follow=null;L.busy=null;goTo(k,L,h.x,h.z);L.arrive='home';return true;},
        // для окна «Друзья»
        friendButtons(uid,nick){
            if(!me||!okId(uid))return [];
            if(members.has(uid))return [el('span',{title:'Твоя семья'},'👪')];
            if(fam&&members.size>=2)return [];
            if(invitesOut.has(uid))return [el('small',{className:'empty'},'👪 ждём')];
            const b=el('button',{type:'button',onclick:()=>{
                if(fam){invite(uid,fam.surname);}else open({page:'invite',uid,nick:safe(nick,16,'Игрок')});
            }},'👪');b.title=fam?'Позвать в семью':'Создать семью';b.setAttribute('aria-label',b.title);
            return [b];
        },
        panelTop(){
            if(!me)return [];
            const b=el('button',{type:'button',className:'main',style:'width:100%;margin:10px 0 0;min-height:40px;border-radius:12px',onclick:()=>open()},
                fam?`👪 Семья ${fam.surname}${Object.keys(data.kids).length?' · дети: '+Object.keys(data.kids).length:''}`:invitesIn.size?`👪 Зовут в семью (${invitesIn.size})`:'👪 Семья');
            return [b];
        }
    };
    window.Family=api;
    return api;
}
