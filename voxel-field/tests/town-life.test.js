'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const ctx=vm.createContext({Math});
for(const file of ['city-models','city','clinic-room','city-venues','town-life','town-stories','town-passage','town-art']){
    vm.runInContext(fs.readFileSync(require.resolve('../walk/'+file+'.js'),'utf8'),ctx,{filename:file+'.js'});
}
const {T,plan,stories,passage}=vm.runInContext('({T:TownLife,plan:cityPlan,stories:TownStories,passage:TownPassage})',ctx);
// Townspeople have no errands at the post office or the police yet: only the rooms on their schedule.
const rooms=plan.layout.items.map(o=>({o,room:ctx.cityVenuePlan(o,plan)})).filter(a=>a.room&&!['post','police'].includes(a.o.s));
const town=T.build(plan);
const at=(r,m)=>T.sample(town,r,m);
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

test('Городские часы сохраняют время между запусками, работают и при отключённом хранилище',()=>{
    let now=1000;
    const data=new Map(),clock=()=>T.clock({getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},()=>now);
    const read=clock();
    assert.equal(T.time(read()),'07:15');
    now+=36*60*1000;
    assert.equal(read(),435+1440);
    assert.equal(clock()(),read());
    assert.equal(T.clock({},()=>now)(),435);
});

test('У каждого горожанина свой дом. Успевает позавтракать, дойти на смену или в школу и вернуться домой',()=>{
    assert.equal(town.length,8);
    assert.equal(new Set(town.map(r=>r.name)).size,town.length);
    assert.equal(new Set(town.map(r=>JSON.stringify(r.agenda[0].route[0]))).size,town.length);
    for(const r of town){
        assert.ok(r.trait&&r.job&&r.home&&r.line);
        assert.ok(at(r,60).indoors);
        assert.ok(r.agenda.find(a=>a.action==='Завтракает').at<r.agenda.find(a=>a.where===r.work).at);
        assert.ok(at(r,1439).indoors);
        assert.equal(gap(at(r,1439),at(r,1440)),0);
        for(const [i,a] of r.agenda.entries()){
            assert.ok(a.arrive<(r.agenda[i+1]?.at??1440),r.name+' '+a.action);
            assert.ok(gap(at(r,a.at),at(r,Math.max(0,a.at-.001)))<.01);
            assert.ok(gap(at(r,a.arrive),a.route.at(-1))<1e-6);
        }
    }
});

test('Маршруты на исходной карте обходят здания, фонтан, фонари и уличную мебель',()=>{
    const radius={lamp:.46,bin:.56,planter:.92,table:1.34,bench:.89,fountain:3.4,board:1.5,sign:.42};
    const props=plan.layout.items.filter(o=>radius[o.t]);
    // В открытых заведениях реальную границу задают простенки и мебель.
    const houses=plan.live.houses.filter(({item})=>!rooms.some(a=>a.o.id===item.id))
        .map(({item})=>({item,...plan.dims(item)}));
    for(const {room} of rooms)for(const o of room.obstacles){
        houses.push({item:{...o,r:o.rot},w:o.hw*2,d:o.hd*2});
    }
    for(const group of [town,T.build(plan,null,1)])for(const r of group)for(const a of r.agenda)for(let m=0;m<a.length+.2;m+=.2){
        const p=T.point(a.route,m);
        for(const {item,w,d} of houses){
            if(Math.abs(item.x-p.x)>w+d+1||Math.abs(item.z-p.z)>w+d+1)continue;
            if(plan.rectGap(item,w,d,p.x,p.z)<.29)assert.fail(r.name+' '+a.where+' '+item.id);
        }
        for(const o of props)if(gap(o,p)<radius[o.t])assert.fail(r.name+' '+a.where+' '+o.id);
    }
});

test('Врач после больницы заходит в кафе и рыбачит на восточных мостках. Расходы и смена учитываются однократно',()=>{
    const r=town[0];
    assert.equal(at(r,515).at.where,'hospital');
    const cafe=r.agenda.find(a=>a.where==='cafe');
    assert.equal(at(r,r.end).cash-at(r,r.end-.01).cash,r.pay);
    assert.ok(at(r,r.end).walk);
    assert.equal(at(r,cafe.arrive).cash-at(r,cafe.arrive-.01).cash,-4);
    assert.equal(at(r,1195).at.anim,'fish');
    assert.ok(!at(r,1195).walk);
    assert.equal(at(r,1195).x,6.6);
    assert.ok(T.raining(515)&&!T.raining(530));
    assert.notEqual(T.raining(490),T.raining(1440+490));
    for(const c of town){
        const reload=T.build(plan);
        assert.equal(at(c,12000).cash,T.sample(reload,reload[c.i],12000).cash);
        assert.equal(at(c,1440*30+530).cash,at(c,530).cash+30*c.daily);
        assert.equal(at(c,1439).cash,at(c,1440).cash);
        assert.ok(c.daily>=0);
    }
});

test('Дружба взаимна и растёт при встрече, когда оба уже на месте',()=>{
    for(const r of town){
        const f=town[r.friend],t=Math.max(r.meet.arrive,f.meet.arrive);
        assert.equal(f.friend,r.i);
        assert.ok(!at(r,t-.01).meeting);
        assert.ok(at(r,t+.01).meeting&&at(f,t+.01).meeting);
        assert.equal(at(r,t+.01).bond,at(f,t+.01).bond);
        assert.equal(at(r,t+.01).bond-at(r,t-.01).bond,3);
        assert.equal(at(r,t+1440*40).bond,100);
        assert.ok(gap(at(r,t+.01),at(f,t+.01))>1);
    }
});

test('Собаки идут за своими хозяевами и не перескакивают при развороте домой',()=>{
    const owners=town.filter(r=>r.agenda.some(a=>a.dog));
    assert.ok(owners.length>1);
    assert.equal(new Set(owners.map(r=>at(r,1202).at.where)).size,owners.length);
    for(const r of owners){
        const leg=r.agenda.find(a=>a.dog&&a.where==='home');
        const pet=m=>T.companion(r,at(r,m));
        assert.ok(gap(pet(leg.at-.001),pet(leg.at))<.01);
        for(let m=leg.at;m<leg.arrive;m+=.2)assert.ok(gap(pet(m),at(r,m))<=1.051);
    }
});

test('На двух дневных маршрутах горожане не проходят друг сквозь друга даже между тиками',()=>{
    // На каждом общем интервале относительная скорость постоянная.
    // Ищем минимум расстояния на всём интервале, в том числе у порога.
    function segments(r){
        const result=[];
        for(const [i,a] of r.agenda.entries()){
            let p=a.route[0],start=a.at;
            for(const q of a.route.slice(1)){
                const end=a.at+q.m/(r.speed*T.minuteMs/1000);
                result.push({p,start,end,x:(q.x-p.x)/(end-start),z:(q.z-p.z)/(end-start)});
                start=end;p=q;
            }
            if(a.action!=='Спит')result.push({p,start,end:r.agenda[i+1]?.at??T.day,x:0,z:0});
        }
        return result;
    }
    for(const group of [town,T.build(plan,null,1)]){
        const paths=group.map(segments);
        for(let i=0;i<paths.length;i++)for(let j=i+1;j<paths.length;j++){
            for(const a of paths[i])for(const b of paths[j]){
                const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
                if(start>end)continue;
                const dx=a.p.x+a.x*(start-a.start)-b.p.x-b.x*(start-b.start);
                const dz=a.p.z+a.z*(start-a.start)-b.p.z-b.z*(start-b.start);
                const vx=a.x-b.x,vz=a.z-b.z;
                const t=Math.max(0,Math.min(end-start,-(dx*vx+dz*vz)/(vx*vx+vz*vz||1)));
                const distance=Math.hypot(dx+vx*t,dz+vz*t);
                assert.ok(distance>=.59,group[i].name+' и '+group[j].name+' в '+T.time(start+t)+' — '+distance);
            }
        }
    }
});

test('Открытые заведения посещают через дверь. Медик меняет кабинеты, друзья после работы встречаются снаружи',()=>{
    assert.equal(rooms.length,8);
    // The schedule targets the first venue of each type, not every branch.
    const destinations=rooms.filter(({o})=>plan.layout.items.find(item=>item.s===o.s)===o);
    assert.equal(destinations.length,5);
    for(const {o,room} of destinations){
        let visits=0;
        for(const r of town)for(const [i,a] of r.agenda.entries()){
            if(a.where!==o.s)continue;
            const p=at(r,a.arrive+.01);
            assert.ok(room.contains(p.x,p.z),r.name+' '+o.s);
            if(r.agenda[i-1].where!==o.s){
                assert.ok(a.route.some(p=>gap(p,room.threshold)<.01));
                visits++;
            }
            if(r.agenda[i+1].where!==o.s)assert.ok(r.agenda[i+1].route.some(p=>gap(p,room.threshold)<.01));
        }
        assert.ok(visits>=2);
    }
    const doc=town[0];
    assert.ok(gap(at(doc,515),at(doc,580))>4);
    assert.equal(at(doc,986).at.anim,'drink');
});

test('У кассы списывается ровно одна покупка, пакеты и заказы появляются на своём участке пути',()=>{
    for(const r of town.slice(1)){
        const a=r.agenda.find(a=>a.where==='shop'&&a.amount<0);
        const shelf=r.agenda[r.agenda.indexOf(a)-1];
        assert.ok(gap(shelf.route.at(-1),a.route.at(-1))>1);
        assert.equal(at(r,a.arrive+.1).cash-at(r,a.arrive-.1).cash,-6);
        assert.equal(at(r,a.arrive+1).cash,at(r,a.arrive+.1).cash);
        assert.equal(at(r,at(r,a.arrive+.1).next.at+.05).carry,'groceries');
    }
    assert.equal(at(town[2],502).carry,'order');
    assert.equal(at(town[7],697).carry,'order');
    assert.equal(at(town[7],735).carry,null);
});

test('На следующий день у всех пар новое место встречи. Дороги в обе стороны и касса укладываются в распорядок',()=>{
    for(let date=0;date<2;date++){
        const group=T.build(plan,null,date);
        for(const r of group){
            if(date)assert.notEqual(r.meet.place,town[r.i].meet.place);
            for(const [i,a] of r.agenda.entries()){
                assert.ok(a.arrive<(r.agenda[i+1]?.at??1440),r.name+' '+a.action);
                if(i)assert.ok(gap(r.agenda[i-1].route.at(-1),a.route[0])<.001);
            }
            const f=group[r.friend],m=Math.max(r.meet.arrive,f.meet.arrive)+date*T.day+5;
            const a=T.sample(group,r,m),b=T.sample(group,f,m);
            assert.ok(a.meeting&&b.meeting);
            assert.ok(gap(a,b)>1&&gap(a,b)<2);
            assert.equal(a.bond,b.bond);
            assert.equal(T.sample(group,r,date*T.day).cash,r.cash+date*r.daily);
        }
    }
});

test('Горожане помнят разные дни общения, узнают игрока после перезагрузки и не зависят от повреждённой записи',()=>{
    const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
    const a=stories.notebook(store);
    assert.equal(a.read(0).days,0);
    assert.ok(a.visit(0,0));
    assert.ok(!a.visit(0,0));
    assert.equal(a.read(1).days,0);
    const b=stories.notebook(store);
    assert.equal(b.read(0).days,1);
    assert.ok(!b.visit(0,0));
    assert.match(stories.greeting(town[0],at(town[0],600),b.read(0)),/снова/);
    b.visit(0,1);b.visit(0,4);
    assert.equal(stories.level(b.read(0).days),'Друзья');
    data.set([...data.keys()][0],'{');
    assert.equal(stories.notebook(store).read(0).days,0);
    assert.ok(stories.notebook({}).visit(1,0));
    assert.match(stories.reply(town[0],at(town[0],986),b.read(0)),/чай/);
    assert.match(stories.reply(town[0],at(town[0],1040),b.read(0)),/Света/);
    assert.match(stories.reply(town[0],at(town[0],1195),b.read(0)),/клёв/);
});

test('Курьер обходит игрока с доступной стороны и возвращается на маршрут при 15, 30 и 60 Гц',()=>{
    const player={x:54,z:11.65},r=town[7];
    for(const hz of [15,30,60])for(const side of [1,-1]){
        const slot={},free=(x,z)=>(z-player.z)*side>=-.001;
        let prev=at(r,696);
        for(let i=1;i<=hz*5;i++){
            const s=passage.step(slot,at(r,696+i/hz/1.5),prev,player,free);
            assert.ok(!s.waiting&&free(s.x,s.z)&&gap(s,player)>=.62);
            assert.ok(gap(s,prev)<2.2/hz);
            prev=s;
        }
        assert.ok(gap(prev,at(r,696+5/1.5))<1e-6);
    }
});

test('В проходе без места для обхода житель ждёт, затем продолжает с того же места',()=>{
    const r=town[0],player={x:78,z:13},slot={};
    let m=479,prev=at(r,m);
    for(let i=0;i<120;i++){
        const s=passage.step(slot,at(r,m+.02),prev,player,()=>false);
        if(!s.waiting)m+=.02;
        assert.ok(gap(s,player)>=.62);
        prev=s;
    }
    assert.ok(prev.waiting);
    const next=passage.step(slot,at(r,m+.02),prev,{x:76,z:13},()=>true);
    assert.ok(!next.waiting&&gap(prev,next)>.03&&gap(prev,next)<.05);
});

test('Вопросы про день и мечту у каждого жителя получают разные личные ответы',()=>{
    const dreams=new Set();
    for(const r of town){
        const s=at(r,Math.max(r.meet.arrive,town[r.friend].meet.arrive)+1);
        const replies=[0,1,2].map(i=>stories.reply(r,s,{days:1},i));
        assert.equal(new Set(replies).size,3);
        assert.notEqual(stories.reply({...r,date:1},s,{days:1},1),replies[1]);
        dreams.add(replies[2]);
    }
    assert.equal(dreams.size,8);
});

test('Собака не оказывается в ногах хозяина на выходе, во время остановки или при развороте',()=>{
    for(const group of [town,T.build(plan,null,1)]){
        const owners=group.filter(r=>r.dog);
        assert.equal(new Set(owners.map(r=>r.dog.name)).size,3);
        for(const r of owners){
            const legs=r.agenda.filter(a=>a.dog),start=legs[0].at,home=legs[1];
            let prev;
            const props=plan.layout.items.filter(o=>['lamp','bin','bench','planter'].includes(o.t));
            const actions=new Set();
            for(let t=start;t<home.arrive;t+=.04){
                const s=T.sample(group,r,r.date*T.day+t),p=T.companion(r,s);
                if(prev)assert.ok(gap(p,prev)<.19,r.name+' скачок в '+t);
                assert.ok(gap(p,s)>.54,r.name+' пересечение в '+t);
                if(!s.walk){
                    actions.add(p.anim);
                    for(const o of props)assert.ok(gap(p,o)>(o.t==='bench'?1:.56));
                }
                prev=p;
            }
            for(const anim of ['walk','browse','idle'])assert.ok(actions.has(anim));
            assert.equal(T.sample(group,r,r.date*T.day+home.arrive+4).at.action,'Кормит собаку');
        }
    }
});

test('Один рисунок на день. Ника начинает с фона, вечером Света показывает выбранный рисунок',()=>{
    const art=vm.runInContext('TownArt',ctx),data=new Map();
    const store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
    const album=art.journal(store);
    assert.ok(!album.read(town,570).started);
    assert.ok(!album.choose(town,570,'wrong'));
    assert.ok(album.choose(town,570,'cat'));
    const lesson=town[6].agenda.find(a=>a.lesson);
    assert.equal(lesson.place,town[1].agenda.find(a=>a.lesson).place);
    assert.equal(album.read(town,lesson.arrive).stage,0);
    assert.equal(album.read(town,603).stage,3);
    assert.ok(album.choose(town,603,'dog'));
    const reloaded=art.journal(store);
    assert.ok(!reloaded.choose(town,613,'cat'));
    const evening=reloaded.read(town,1044);
    assert.equal(evening.subject,'dog');
    assert.equal(evening.stage,4);
    assert.ok(evening.done&&at(town[1],1044).meeting);
    const tomorrow=T.build(plan,null,1),next=reloaded.read(tomorrow,1440+600);
    assert.ok(!next.done&&next.fountain&&!evening.fountain);
    assert.equal(next.pick,null);
    assert.ok(reloaded.choose(tomorrow,1440+600,'cat'));
    assert.equal(reloaded.read(tomorrow,1440+601).subject,'cat');
    data.set([...data.keys()][0],'{');
    assert.equal(art.journal(store).read(town,603).pick,null);
    assert.ok(art.journal({}).choose(town,603,'dog'));
});

test('Вечерние встречи связывают рисунок, угощение и передачу яблок с распорядком обеих пар',()=>{
    for(let date=0;date<2;date++){
        const group=T.build(plan,null,date);
        const read=(i,m)=>T.sample(group,group[i],date*T.day+m);
        for(const i of [1,3,4,6]){
            const r=group[i],met=Math.max(r.meet.arrive,group[r.friend].meet.arrive);
            assert.ok(read(i,met+3).meeting);
            if(i===1||i===6){
                assert.ok(read(i,met+3).showing);
                assert.ok(!read(i,met-.1).showing);
            }
            if(i===3){
                assert.ok(!read(i,met+1).tasting);
                assert.ok(read(i,met+6).tasting);
                assert.ok(!read(i,met+10).tasting);
            }
            if(i===4){
                for(let j=0;j<=60;j++){
                    const a=read(4,met+j*.1),b=read(5,met+j*.1);
                    assert.equal([a,b].filter(s=>s.carry==='apples').length,1);
                    assert.equal(a.handoff,b.handoff);
                    assert.ok(gap(a,b)>1.2);
                    if(j===40)assert.ok(a.handoff>.99);
                }
                assert.equal(read(4,met+3).carry,'apples');
                assert.equal(read(5,met+5).carry,'apples');
                const home=group[5].agenda.find(a=>a.action==='Забирает собаку');
                assert.equal(read(5,home.at+.35).carry,'apples');
                assert.equal(read(5,home.arrive+.2).carry,null);
            }
        }
    }
});

test('Нет двойников: пекарь, бариста, продавец и врач во время смены не стоят вторыми рядом с работником заведения',()=>{
    // Без работников заведений (как в этом тесте) горожане стоят сами.
    for(const r of town)assert.equal(r.behind,false,r.job);
    ctx.VenueCrew={shop(){},bakery(){},cafe(){}};
    ctx.createClinicStaff=()=>{};
    try{
        const staffed=T.build(plan);
        const jobs=[...staffed.filter(r=>r.behind).map(r=>r.work)].sort();
        assert.deepEqual(jobs,['bakery','cafe','hospital','shop']);
        for(const r of staffed.filter(r=>r.behind)){
            const shifts=r.agenda.filter(a=>a.where===r.work);
            assert.ok(shifts.length);
            for(const a of shifts){
                const s=T.sample(staffed,r,Math.ceil(a.arrive)+.5);
                if(s.at!==a)continue;
                assert.ok(s.atWork&&s.indoors,r.job+' '+a.action);
            }
            // По дороге на работу и на обеде горожанина видно.
            const lunch=r.agenda.find(a=>a.action==='Обедает');
            if(lunch)assert.equal(T.sample(staffed,r,Math.ceil(lunch.arrive)+.5).indoors,false);
        }
        // Школьница, курьер, учительница и пожарный работают как раньше.
        for(const r of staffed.filter(r=>!r.behind))assert.ok(!['shop','bakery','cafe','hospital'].includes(r.work));
    }finally{delete ctx.VenueCrew;delete ctx.createClinicStaff;}
});
