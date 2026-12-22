'use strict';

// Многоэтажки во дворе (22.12.2026): какие квартиры есть, сколько стоят, кто соседи.
// Здесь только числа и правила, без графики — их проверяет tests/apartments.test.js.
//   покупка   — та же «Недвижимость» (property.js): квартиры дописаны в её каталог;
//   съём      — family.flats.homes[key].until: заплатил за день или неделю и живёшь;
//   мебель, обои, пол — family.flats.homes[key]; остаются, даже если съём закончился;
//   соседи    — раз в день кому-то нужна помощь: сердечки, а за дружбу подарок в квартиру.
const Apartments=(()=>{
    const DAY=24*60*60*1000,HELP_PAY=8,WEEK=6;
    // Размер комнаты внутри дома. Дверь всегда в середине стены +Z.
    const kinds={
        studio:{name:'Студія',w:8.6,d:6.4,price:1200,day:40,rent:8,art:'../walk/icons/flats/studio.webp'},
        two:{name:'Двокімнатна квартира',w:11.4,d:8.2,price:2400,day:70,rent:13,art:'../walk/icons/flats/two.webp'},
        family:{name:'Сімейна квартира',w:15,d:9.2,price:4200,day:110,rent:20,art:'../walk/icons/flats/family.webp'},
        loft:{name:'Квартира під дахом',w:15,d:9.8,price:9000,day:200,rent:36,art:'../walk/icons/flats/loft.webp'}
    };
    // left/right: на этаже слева и справа от лифта. Строка — вид квартиры, число — сосед.
    const blocks=[
        {id:'apt-0',name:'Цегляний будинок',wall:'brick',floors:[
            {left:0,right:'studio'},{left:'studio',right:1},{left:2,right:'two'},{left:'family',right:3},{left:4,right:'two'}]},
        {id:'apt-1',name:'Панельний будинок',wall:'panel',floors:[
            {left:'studio',right:5},{left:6,right:'two'},{left:'two',right:7},{left:8,right:'family'},{left:'studio',right:9}]},
        {id:'apt-2',name:'Новий високий будинок',wall:'tower',floors:[
            {left:10,right:11},{left:'studio',right:12},{left:13,right:'two'},{left:'two',right:14},{left:'family',right:15},
            {left:16,right:'two'},{left:'family',right:17},{left:18,right:'family'},{left:'loft',right:19}]}
    ];
    // Внешности: 0, 1, 4, 6 — женские, 2, 3, 5, 7 — мужские; 5 — седой, для дедушек.
    const faces=[1,5,0,2,6,3,4,5,0,7,1,3,6,2,4,7,1,5,0,2];
    // face — номер внешности (models/look-N.jpg и образ жителя из редактора).
    const neighbours=['Тітка Оля','Дід Микола','Софійка','Пан Андрій','Бабуся Ганна','Марко','Тітка Леся','Дід Степан','Настя','Пан Петро',
        'Іринка','Тарас','Пані Віра','Остап','Тітка Галя','Дмитрик','Пані Юля','Дід Іван','Катруся','Пан Олег']
        .map((name,i)=>({id:i,name,face:faces[i]}));
    const flats={};
    for(const b of blocks)b.floors.forEach((f,i)=>{
        for(const side of ['left','right']){
            const v=f[side];
            if(typeof v==='number'){Object.assign(neighbours[v],{block:b.id,floor:i+1,side});continue;}
            const K=kinds[v],key=b.id.replace('-','')+'f'+(i+1)+side[0];
            // Выше этаж — красивее вид и чуть дороже.
            flats[key]={key,block:b.id,floor:i+1,side,kind:v,price:Math.round(K.price*(1+i*.03)/10)*10,day:K.day,w:K.w,d:K.d};
        }
    });
    const block=id=>blocks.find(b=>b.id===id)||null;
    // Записи для каталога «Недвижимости». dayShare: сданная квартира окупается за месяц, а не за два дня.
    const catalog={};
    for(const f of Object.values(flats)){
        const K=kinds[f.kind];
        catalog[f.key]={name:K.name,art:K.art,num:f.floor,place:block(f.block).name+', '+f.floor+' поверх',price:f.price,rent:K.rent,
            addressId:f.block,block:f.block,floor:f.floor,dayShare:.035,growShare:.035,detail:'Меблі, шпалери й підлогу обираєш сам.'};
    }

    // Подарки соседей: вещи из каталога мебели, их ставят в квартиру бесплатно.
    const gifts={3:['wall_clock','desk_lamp_arm_01','painted_wooden_stool','hanging_picture_frame_02','side_table_01'],
        6:['Rockingchair_01','GreenChair_01','ornate_mirror_01','painted_wooden_nightstand','Ottoman_01'],
        10:['vintage_grandfather_clock_01','Television_01','mid_century_lounge_chair','chinese_cabinet','Chandelier_01']};
    const goods=['apple','carrot','tomato','egg','cucumber','strawberry'];

    const int=(n,max=1e9)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
    const word=(s,max=40)=>typeof s==='string'&&s.length>0&&s.length<=max&&/^[\w-]+$/.test(s);
    function home(d){
        const out={until:int(d?.until,1e14)?d.until:0,items:null,paper:null,floor:null};
        if(word(d?.paper))out.paper=d.paper;
        if(word(d?.floor))out.floor=d.floor;
        if(Array.isArray(d?.items))out.items=d.items.slice(0,60).filter(i=>Array.isArray(i)&&word(i[0],60)&&[i[1],i[2],i[3]].every(Number.isFinite)&&
            Math.abs(i[1])<9&&Math.abs(i[2])<9).map(i=>[i[0],+i[1].toFixed(2),+i[2].toFixed(2),+i[3].toFixed(3),int(i[4],1e4)?i[4]:0]);
        return out;
    }
    function restore(d){
        const s={v:1,homes:{},hearts:{},day:'',done:[],task:null,gifts:[]};
        if(!d||typeof d!=='object')return s;
        for(const key of Object.keys(flats))if(d.homes?.[key])s.homes[key]=home(d.homes[key]);
        for(const n of neighbours)if(int(d.hearts?.[n.id],999))s.hearts[n.id]=d.hearts[n.id];
        if(typeof d.day==='string')s.day=d.day.slice(0,10);
        if(Array.isArray(d.done))s.done=[...new Set(d.done.filter(i=>neighbours[i]))];
        const t=d.task;
        if(t&&neighbours[t.who]&&['mail','cat'].includes(t.kind)&&int(t.floor,20))s.task={who:t.who,kind:t.kind,floor:t.floor,have:t.have===true};
        if(Array.isArray(d.gifts))s.gifts=d.gifts.filter(g=>word(g,60)).slice(0,60);
        return s;
    }
    const today=now=>{const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
    const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);h^=h>>>15;h=Math.imul(h,2246822507);return (h^h>>>13)>>>0;};
    // Кому сегодня нужна помощь: по трое в каждом доме, у каждого своё дело.
    // Одно дело в доме — письмо, одно — потерянный кот: их можно сделать и с пустым рюкзаком.
    function asks(day){
        const out={};
        for(const b of blocks){
            const list=neighbours.filter(n=>n.block===b.id).sort((p,q)=>hash(day+'/'+p.id)-hash(day+'/'+q.id)).slice(0,3);
            list.forEach((n,i)=>{
                const h=hash(day+'#'+n.id);
                if(i===0)out[n.id]={kind:'mail',floor:1};
                else if(i===1){const floors=b.floors.length,step=1+h%(floors-1);out[n.id]={kind:'cat',floor:(n.floor-1+step)%floors+1};}
                else out[n.id]={kind:'goods',item:goods[h%goods.length],n:1+(h>>>4)%2};
            });
        }
        return out;
    }

    function create(earth,clock=Date.now){
        const family=earth.family;
        const fail=why=>({ok:false,why});
        const state=()=>family.flats||(family.flats=restore(null));
        // Изменение и монеты — одной записью. Не сохранилось — всё как было.
        function commit(cost,change){
            if(cost>family.coins)return fail('coins');
            const old=JSON.stringify(state()),harvest={...family.harvest};
            change(state());
            if(earth.pay(cost))return {ok:true,amount:-cost};
            family.flats=restore(JSON.parse(old));Object.assign(family.harvest,harvest);
            return fail('save');
        }
        const ensure=(s,key)=>s.homes[key]||(s.homes[key]=home(null));
        const owned=key=>{const p=family.properties?.[key];return !!p&&typeof p==='object';};
        // own — купил, let — купил и сдал, lease — снимает, ended — съём закончился, '' — чужая.
        function access(key){
            if(!flats[key])return '';
            if(owned(key))return family.properties[key].letOut?'let':'own';
            const until=state().homes[key]?.until||0;
            return until>clock()?'lease':until?'ended':'';
        }
        const lives=key=>['own','lease'].includes(access(key));
        const leaseCost=(key,days)=>flats[key].day*(days===7?WEEK:days);
        function lease(key,days){
            if(!flats[key]||![1,7].includes(days))return fail('what');
            if(owned(key))return fail('own');
            return commit(leaseCost(key,days),s=>{const h=ensure(s,key);h.until=Math.max(clock(),h.until)+days*DAY;});
        }
        const left=key=>Math.max(0,(state().homes[key]?.until||0)-clock());
        const look=key=>state().homes[key]||home(null);
        function finish(key,part,id,cost){
            if(!lives(key)||!['paper','floor'].includes(part)||!word(id))return fail('what');
            return commit(cost,s=>{ensure(s,key)[part]=id;});
        }
        // Весь список мебели квартиры одной записью. cost может быть отрицательным: вещь продана.
        function furnish(key,items,cost=0,gift=null){
            if(!lives(key))return fail('what');
            if(gift&&!state().gifts.includes(gift))return fail('what');
            return commit(cost,s=>{
                ensure(s,key).items=home({items}).items;
                if(gift)s.gifts.splice(s.gifts.indexOf(gift),1);
            });
        }
        // Вещь из подарков снова в коробку.
        function putBack(key,items,id){
            if(!lives(key))return fail('what');
            return commit(0,s=>{ensure(s,key).items=home({items}).items;s.gifts.push(id);});
        }

        // ---------- соседи ----------
        function fresh(){
            const s=state(),day=today(clock());
            if(s.day!==day){s.day=day;s.done=[];s.task=null;}
            return s;
        }
        function ask(id){
            const s=fresh();
            return s.done.includes(id)?null:asks(s.day)[id]||null;
        }
        const hearts=id=>state().hearts[id]||0;
        const task=()=>fresh().task;
        function thank(s,id){
            s.done.push(id);
            const n=s.hearts[id]=(s.hearts[id]||0)+1;
            const gift=gifts[n]?.[id%gifts[n].length];
            if(gift)s.gifts.push(gift);
            return gift||null;
        }
        function accept(id){
            const a=ask(id);
            if(!a||a.kind==='goods')return fail('what');
            return commit(0,s=>{s.task={who:id,kind:a.kind,floor:a.floor,have:false};});
        }
        // Письмо у ящиков или кот на чужом этаже.
        function found(kind){
            const t=task();
            if(!t||t.kind!==kind||t.have)return fail('what');
            return commit(0,s=>{s.task.have=true;});
        }
        function give(id){
            const a=ask(id),t=task();
            if(!a)return fail('what');
            if(a.kind==='goods'){
                if((family.harvest?.[a.item]||0)<a.n)return fail('goods');
            }else if(!t||t.who!==id||!t.have)return fail('what');
            let gift=null;
            const pay=HELP_PAY+(a.kind==='goods'?a.n*4:0);
            const r=commit(-pay,s=>{
                if(a.kind==='goods')family.harvest[a.item]-=a.n;else s.task=null;
                gift=thank(s,id);
            });
            return r.ok?{...r,gift,hearts:hearts(id)}:r;
        }
        return {access,lives,lease,leaseCost,left,look,finish,furnish,putBack,ask,accept,found,give,hearts,task,get gifts(){return state().gifts;}};
    }
    return {DAY,kinds,blocks,block,flats,catalog,neighbours,goods,gifts,restore,asks,today,create};
})();
