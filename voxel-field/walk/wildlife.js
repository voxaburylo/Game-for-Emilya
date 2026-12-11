'use strict';
// Звери леса и их «мозг».
//
// У каждого зверя свой характер (смелый/пугливый, любопытный, ленивый) и свои
// потребности: голод, усталость, желание быть рядом со своими. Раз в несколько
// секунд зверь «думает»: оценивает, что ему сейчас нужнее всего (поесть,
// отдохнуть, догнать своих, погулять, посмотреть на человека, убежать),
// и выбирает самое важное. Так поведение у всех разное и живое, без
// платных нейросетей и без интернета.
//
// Доверие: зверь помнит, как ты с ним обходишься. Угощение и поглаживание
// поднимают доверие, бег рядом пугает. При полном доверии зверя можно
// приручить: он ходит за тобой или ждёт, где скажешь.
//
// В дома, сквозь стены, курятник, забор и здания города звери не ходят
// (проверку даёт walk.js через setObstacles).
//
// Distances in metres, speeds in m/s. Stride is the distance travelled in one clip cycle.
// body — радиус туловища: настолько зверь держится от стен.
const forestSpecies={
    husky:{walk:1.05,run:3.2,stride:.94,gallop:1.55,fear:0,range:7,leg:1,rest:3,turn:3.8,space:1.5,browse:.22,frames:[25.6,13.6],sprite:7,span:1.9,body:.45},
    // Лошадь — реалистичная модель (models/horse-real.glb): шаг 1 с, галоп 0,96 с.
    horse:{walk:1.32,run:4.7,stride:1.32,gallop:4.5,fear:2.7,range:9,leg:1.15,rest:8,turn:1.8,space:2.8,browse:.86,frames:[24,23],sprite:8,span:3.5,body:1.05},
    deer:{walk:1.02,run:3.65,stride:1.28,gallop:2.4,fear:6,range:8,leg:1,rest:6,turn:2.9,space:2.25,browse:.70,frames:[28,12.8],sprite:5,span:3.15,body:.8},
    // Олень — реалистичная модель (models/elk.glb): шаг 1 с, бег 0,4 с.
    stag:{walk:1.10,run:4.15,stride:1.10,gallop:1.66,fear:7,range:10,leg:1.25,rest:6,turn:2.4,space:2.6,browse:.67,frames:[24,9.6],sprite:9,span:3.25,body:.9},
    // Медведь (models/bear.glb): шаг 1,67 с, бег 0,53 с. На карте сверху не рисуется.
    bear:{walk:.95,run:3.6,stride:1.58,gallop:1.92,fear:5,range:11,leg:1.2,rest:7,turn:2.2,space:2.8,browse:.4,frames:[40,12.8],span:3.2,body:.95},
    fox:{walk:.86,run:2.95,stride:.75,gallop:1.42,fear:5,range:9,leg:1.1,rest:2.4,turn:3.9,space:1.5,browse:.45,frames:[25.6,13.6],sprite:6,span:1.9,body:.4},
    wolf:{walk:1.27,run:3.9,stride:1.2,gallop:2.05,fear:8,range:12,leg:1.8,rest:2.8,turn:2.7,space:2.5,browse:.15,frames:[25.6,13.6],sprite:10,span:2.3,body:.6},
};
// Как зовут, чем угощать (сколько доверия даёт угощение), можно ли приручить.
// herd — с кем зверь держится вместе. trust — доверие при первой встрече.
const animalKinds={
    husky:{name:'Хаски',she:false,tame:true,trust:60,herd:[],food:{fish:30,perch:30,trout:30,salmon:30,catfish:30,egg:20}},
    horse:{name:'Дикая лошадь',tameName:'Лошадь',she:true,tame:true,trust:0,herd:[],food:{carrot:25,corn:18,wheat:12,lettuce:10,cabbage:10,strawberry:15}},
    deer:{name:'Косуля',she:true,tame:true,trust:0,herd:['deer','stag'],food:{cabbage:22,lettuce:22,carrot:18,bilberry:12,raspberry:12}},
    stag:{name:'Олень',she:false,tame:true,trust:0,herd:['deer'],food:{cabbage:15,lettuce:15,carrot:12,corn:12}},
    fox:{name:'Лиса',she:true,tame:true,trust:0,herd:[],food:{egg:25,fish:20,perch:20,trout:20,salmon:20,catfish:20}},
    bear:{name:'Медведь',she:false,tame:false,trust:0,maxTrust:80,herd:[],food:{bilberry:20,raspberry:20,strawberry:15,fish:20,perch:20,trout:20,salmon:25,catfish:20,corn:10}},
    wolf:{name:'Волк',she:false,tame:false,trust:0,maxTrust:60,herd:[],food:{fish:15,perch:15,trout:15,salmon:15,catfish:15}},
};
const forestHabitats=[
    ['husky',-10,38],['horse',-26,31],['deer',-33,60],['deer',-39,63],
    ['stag',-17,93],['wolf',-60,95],['fox',17,66],['fox',-65,39],
    ['bear',-48,108],
];
const wildlifeStorage='riverside.walk.animals.v1';
function createWildlife(world){
    const ground=(x,z)=>surveyHeight(world,x,z);
    const trunks=new Map(),noFelled=new Set();
    const key=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    for(const [x,z,type] of world.plants){
        if(!type.startsWith('forest_'))continue;
        const k=key(x,z);if(!trunks.has(k))trunks.set(k,[]);trunks.get(k).push([x,z]);
    }
    // obstacles = {blocked(x,z,radius), cross(x0,z0,x1,z1)} — дома, стены, ферма, город.
    let obstacles=null;
    function clear(x,z,a=null){
        if(ground(x,z)<4.9)return false;
        if(world.frontier&&!world.frontier.home(x,z)){
            if(!world.frontier.within(x,z))return false;
            const moved=world.frontier.collide(x,z,noFelled);
            if(moved.x!==x||moved.z!==z)return false;
        }else{
            if(!world.frontier&&(x<=world.x+1||x>=world.x+world.width-2||z<=world.z+1||z>=world.z+world.depth-2))return false;
            for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
                const near=trunks.get(key(x+dx*4,z+dz*4));
                if(near&&near.some(([tx,tz])=>(x-tx)**2+(z-tz)**2<.85**2))return false;
            }
        }
        if(obstacles&&obstacles.blocked(x,z,a?a.spec.body:.5))return false;
        return true;
    }
    // Проверяем и середину зверя, и его морду (передний край туловища).
    function passage(a,x0,z0,x1,z1){
        if(!obstacles)return true;
        const d=Math.hypot(x1-x0,z1-z0);if(d<1e-6)return true;
        const fx=(x1-x0)/d*a.spec.body,fz=(z1-z0)/d*a.spec.body;
        return !obstacles.cross(x0,z0,x1,z1)&&!obstacles.cross(x0+fx,z0+fz,x1+fx,z1+fz);
    }

    let saved={};
    try{saved=JSON.parse(localStorage.getItem(wildlifeStorage))||{};}catch{}
    const animals=forestHabitats.map(([type,x,z],i)=>{
        const kind=animalKinds[type],mind=saved[i]||{};
        const a={
            type,x,z,home:{x,z},spec:forestSpecies[type],kind,index:i,seed:937+i*1831,yaw:(i*2.3)%6.28,
            velocity:0,wait:1.2+(i*3.07)%7,alert:0,goal:null,mood:'idle',phase:i*.12,rate:24,
            // потребности: 0 — всё хорошо, 1 — очень надо
            hunger:((i*.37)%1)*.6,tired:((i*.61)%1)*.5,
            trust:Number.isFinite(mind.trust)?mind.trust:kind.trust,tamed:!!mind.tamed,stay:mind.stay||null,
            name:typeof mind.name==='string'?mind.name.slice(0,24):'',
            wary:0,intent:'rest',lookAt:null,petTime:0,placed:0,
        };
        // характер у каждого свой и не меняется между заходами в игру
        let s=a.seed;const r=()=>(s=s*16807%2147483647)/2147483647;
        a.bold=r();a.curious=r();a.lazy=r();
        if(a.tamed&&Number.isFinite(mind.x)&&Number.isFinite(mind.z)){a.x=mind.x;a.z=mind.z;a.home={x:a.x,z:a.z};}
        return a;
    });
    function save(){
        const out={};
        for(const a of animals){
            if(Math.round(a.trust)===a.kind.trust&&!a.tamed&&!a.name)continue;
            out[a.index]={trust:Math.round(a.trust),tamed:a.tamed,stay:a.stay,name:a.name||undefined,
                x:a.tamed?Math.round(a.x*10)/10:undefined,z:a.tamed?Math.round(a.z*10)/10:undefined};
        }
        try{localStorage.setItem(wildlifeStorage,JSON.stringify(out));}catch{}
    }
    setInterval(()=>{if(animals.some(a=>a.tamed))save();},15000);

    function random(a){a.seed=a.seed*16807%2147483647;return a.seed/2147483647;}
    function rest(a,blocked=false){
        a.goal=null;a.velocity=0;
        a.wait=blocked?1+random(a):a.spec.rest*(.65+1.1*random(a))*(a.intent==='rest'?2+a.lazy*2:1);
        a.mood=!blocked&&(a.intent==='graze'||a.intent!=='rest'&&random(a)<a.spec.browse)?'browse':'idle';
        if(a.intent==='curious'||a.intent==='follow')a.mood='idle';
    }
    function free(a,x,z,goals){
        return animals.every(b=>{
            if(a===b||b.sleeping)return true;
            const r=(a.spec.space+b.spec.space)*.5;
            return Math.hypot(x-b.x,z-b.z)>r &&
                (!goals||!b.goal||Math.hypot(x-b.goal.x,z-b.goal.z)>r+.6);
        });
    }
    function route(a,x,z){
        if(!free(a,x,z,true))return false;
        const distance=Math.hypot(x-a.x,z-a.z),steps=Math.ceil(distance/.8);
        let last=ground(a.x,a.z),px0=a.x,pz0=a.z;
        for(let i=1;i<=steps;i++){
            const u=i/steps,px=a.x+(x-a.x)*u,pz=a.z+(z-a.z)*u;
            const y=ground(px,pz);
            if(!clear(px,pz,a)||!passage(a,px0,pz0,px,pz)||Math.abs(y-last)>distance/steps*1.12+.035||!free(a,px,pz,false))return false;
            last=y;px0=px;pz0=pz;
        }
        return true;
    }
    // Пойти в сторону angle; если путь закрыт (дом, забор), пробуем обойти под другим углом.
    // keep — не подходить к этой точке (к игроку) ближе, чем на радиус туловища + 1.3 м.
    function head(a,angle,distance,spread,mood,keep=null){
        if(!(distance>.4))return false;
        for(let i=0;i<8;i++){
            const turn=angle+(random(a)-.5)*spread*(1+i*.35),d=distance*(1-i*.06);
            const x=a.x+Math.cos(turn)*d,z=a.z+Math.sin(turn)*d;
            if(keep&&Math.hypot(x-keep.x,z-keep.z)<a.spec.body+1.3)continue;
            if(route(a,x,z)){a.goal={x,z};a.mood=mood;return true;}
        }
        return false;
    }
    const near=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    function mate(a){
        let best=null,d=Infinity;
        for(const b of animals)if(b!==a&&!b.sleeping&&a.kind.herd.includes(b.type)){const e=near(a,b);if(e<d){d=e;best=b;}}
        return best&&{b:best,d};
    }
    const preyFor=a=>animals.find(b=>(b.type==='deer'||b.type==='stag')&&!b.sleeping&&!b.tamed&&near(a,b)<18);
    // Главное решение зверя: что ему сейчас нужнее всего. У каждого варианта
    // есть «важность»; побеждает самый важный (с капелькой случайности).
    function think(a,person,calm,still){
        const s=a.spec,homeDistance=Math.hypot(a.x-a.home.x,a.z-a.home.z),dPerson=near(a,person);
        const choices=[];
        const add=(intent,score)=>choices.push([intent,score+random(a)*.25]);
        if(a.tamed&&!a.stay){if(dPerson>3.2)add('follow',3);}
        else if(homeDistance>s.range*.8)add('home',1.4+homeDistance/s.range);
        add('graze',a.hunger*1.3);
        add('rest',a.tired*1.2+a.lazy*.25);
        const m=mate(a);if(m&&m.d>6)add('herd',Math.min(1.2,(m.d-6)/8));
        add('wander',.35+(1-a.lazy)*.2);
        // любопытство: подойти посмотреть на спокойного человека
        if(calm&&dPerson>3&&dPerson<16&&!a.tamed)add('curious',(a.curious+(still?.5:0))*(.15+a.trust/80)+(still?.35:0)-a.wary*.1);
        if(a.type==='husky'&&!a.tamed&&dPerson>4&&dPerson<12)add('curious',.9);
        if(a.type==='wolf'&&a.hunger>.5&&preyFor(a))add('hunt',a.hunger*1.4);
        choices.sort((p,q)=>q[1]-p[1]);
        const intent=choices[0][0];a.intent=intent;a.lookAt=null;
        const toward=t=>Math.atan2(t.z-a.z,t.x-a.x);
        let ok=false;
        if(intent==='follow'){
            ok=head(a,toward(person),Math.min(dPerson-1.6-s.body,s.run*2),.9,dPerson>7?'run':'walk',person);
        }else if(intent==='home'){
            ok=head(a,toward(a.home),2+random(a)*3,1.5,'walk');
        }else if(intent==='herd'){
            ok=head(a,toward(m.b),Math.min(m.d-3,4.5),1.1,m.d>14?'run':'walk');
        }else if(intent==='curious'){
            ok=head(a,toward(person),Math.min(3.5,dPerson-2.1-s.body+(a.trust>60?.6:0)),.5,'walk',person);
            a.lookAt=person;
        }else if(intent==='hunt'){
            const prey=preyFor(a);
            if(prey)ok=head(a,toward(prey),Math.min(5,near(a,prey)-1),.6,'walk');
            a.hunger=Math.max(0,a.hunger-.15);
        }else if(intent==='wander'){
            for(let i=0;i<10&&!ok;i++){
                const angle=random(a)*Math.PI*2,d=(1.8+random(a)*3.8)*s.leg;
                const x=a.x+Math.cos(angle)*d,z=a.z+Math.sin(angle)*d;
                if(!a.tamed&&homeDistance<=s.range&&Math.hypot(x-a.home.x,z-a.home.z)>s.range)continue;
                if(route(a,x,z)){a.goal={x,z};a.mood='walk';ok=true;}
            }
        }
        if(!ok){rest(a,intent!=='graze'&&intent!=='rest');if(intent==='curious')a.lookAt=person;}
    }
    function flee(a,threat){
        a.intent='flee';a.lookAt=null;
        if(!head(a,Math.atan2(a.z-threat.z,a.x-threat.x),4.5+random(a)*3.5,1.8,'run'))rest(a,true);
    }
    // Насколько близко зверь подпускает человека прямо сейчас.
    // Если стоять спокойно, звери подпускают гораздо ближе, а любопытные подходят сами.
    function fearRadius(a,running,still){
        if(a.tamed||!a.spec.fear)return 0;
        const trust=Math.min(1,a.trust/(a.kind.maxTrust||100));
        return a.spec.fear*(1-trust*.85)*(running?1.6:still?.42:1)*(1.25-a.bold*.5)*(1+a.wary*.03);
    }

    // Reuse the existing animal rigs. Only relocate an off-screen animal;
    // habitat selection uses coordinates and species slot, never frame order.
    let region='';
    function refreshHabitats(person){
        const field=world.frontier;if(!field)return;
        const gx=Math.floor(person.x/32),gz=Math.floor(person.z/32),key=gx+','+gz;
        if(key===region)return;region=key;
        animals.forEach((a,i)=>{
            if(i<2||a.tamed||a.trust>=30||Math.hypot(a.x-person.x,a.z-person.z)<58)return;
            const [,homeX,homeZ]=forestHabitats[i];
            let bx=homeX,bz=homeZ,best=Math.hypot(bx-person.x,bz-person.z),id='home:'+i;
            const cx=Math.floor(person.x/96),cz=Math.floor(person.z/96);
            for(let j=cz-1;j<=cz+1;j++)for(let k=cx-1;k<=cx+1;k++){
                const x=k*96+9+field.hash(k,j,70+i)%78,z=j*96+9+field.hash(k,j,97+i)%78;
                const d=Math.hypot(x-person.x,z-person.z);
                if(d>=best||d<13||field.home(x,z)||!clear(x,z,a))continue;
                bx=x;bz=z;best=d;id=k+','+j+':'+i;
            }
            if(a.habitat===id||(!a.habitat&&id==='home:'+i))return;
            a.habitat=id;a.home={x:bx,z:bz};a.x=bx;a.z=bz;
            a.seed=1+field.hash(bx,bz,90+i);rest(a);a.velocity=0;a.alert=0;
        });
    }
    // Если зверь оказался внутри дома (дом построили там, где он жил) или
    // ручной зверь сильно отстал, ставим его на свободное место рядом.
    function place(a,cx,cz,from=0){
        for(let r=from;r<16;r+=.75)for(let k=0;k<12;k++){
            const angle=k/12*Math.PI*2+r,x=cx+Math.cos(angle)*r,z=cz+Math.sin(angle)*r;
            if(clear(x,z,a)&&free(a,x,z,false)){
                a.x=x;a.z=z;a.goal=null;a.velocity=0;
                if(obstacles&&obstacles.blocked(a.home.x,a.home.z,a.spec.body))a.home={x,z};
                return true;
            }
        }
        return false;
    }
    let last=null,personSpeed=0;
    function update(dt,person){
        refreshHabitats(person);
        if(last&&dt>0)personSpeed+=(Math.hypot(person.x-last.x,person.z-last.z)/dt-personSpeed)*Math.min(1,dt*4);
        last={x:person.x,z:person.z};
        const running=personSpeed>2.4,calm=personSpeed<1.9,still=personSpeed<.35;
        for(const a of animals){
            if(a.tamed&&!a.stay&&Math.hypot(a.x-person.x,a.z-person.z)>30)place(a,person.x,person.z,4);
            a.sleeping=Math.abs(a.x-person.x)>60||Math.abs(a.z-person.z)>60;
            if(a.sleeping)continue;
            // раз в пару секунд: не построили ли дом прямо там, где стоит зверь
            if(obstacles&&(a.placed-=dt)<=0){a.placed=1;if(obstacles.blocked(a.x,a.z,a.spec.body))place(a,a.x,a.z,1);}
            const s=a.spec,moving=a.mood==='walk'||a.mood==='run';
            a.hunger=clamp(a.hunger+dt*(a.mood==='browse'?-1/18:1/200),0,1);
            a.tired=clamp(a.tired+dt*(a.mood==='run'?1/60:moving?1/260:-1/35),0,1);
            a.alert=Math.max(0,a.alert-dt);a.wary=Math.max(0,a.wary-dt*.2);
            let threat=null;
            if(a.alert===0){
                const d=Math.hypot(person.x-a.x,person.z-a.z),r=fearRadius(a,running,still);
                if(r&&d<r){threat=person;a.wary=Math.min(40,a.wary+8);a.trust=Math.max(0,a.trust-(running?3:1));}
                else if(r&&d<r*1.8&&!a.goal&&a.intent!=='curious')a.lookAt=person; // насторожился и смотрит
                if((a.type==='deer'||a.type==='stag')&&!a.tamed){
                    const wolf=animals.find(b=>(b.type==='wolf'||b.type==='bear')&&!b.sleeping&&b.trust<40&&Math.hypot(b.x-a.x,b.z-a.z)<9);
                    if(wolf)threat=wolf;
                }
            }
            if(threat){a.alert=6+random(a)*4;flee(a,threat);}
            else if(a.tamed&&!a.stay&&!a.goal&&Math.hypot(a.x-person.x,a.z-person.z)>4.5)think(a,person,calm,still);
            else if(!a.goal&&(a.wait-=dt)<=0)think(a,person,calm,still);
            if(a.goal){
                const dx=a.goal.x-a.x,dz=a.goal.z-a.z,d=Math.hypot(dx,dz);
                if(d<.14)rest(a);
                else{
                    const delta=Math.atan2(Math.sin(Math.atan2(dx,dz)-a.yaw),Math.cos(Math.atan2(dx,dz)-a.yaw));
                    a.yaw+=clamp(delta,-s.turn*dt,s.turn*dt);
                    const speed=a.mood==='run'?s.run:s.walk;
                    const desired=Math.min(speed,Math.sqrt(4*d))*Math.max(0,Math.cos(delta));
                    a.velocity+=(desired-a.velocity)*(1-Math.exp(-dt*4.5));
                    const step=Math.min(d,a.velocity*dt),x=a.x+Math.sin(a.yaw)*step,z=a.z+Math.cos(a.yaw)*step;
                    if(clear(x,z,a)&&passage(a,a.x,a.z,x,z)&&free(a,x,z,false)){a.x=x;a.z=z;}
                    else rest(a,true);
                }
            }else if(a.lookAt){
                // повернуться мордой к тому, на кого смотрит
                const want=Math.atan2(a.lookAt.x-a.x,a.lookAt.z-a.z);
                const delta=Math.atan2(Math.sin(want-a.yaw),Math.cos(want-a.yaw));
                a.yaw+=clamp(delta,-s.turn*.6*dt,s.turn*.6*dt);
                if(a.mood==='browse'&&a.intent!=='graze')a.mood='idle';
            }
            const run=a.mood==='run',travel=run||a.mood==='walk';
            const frequency=travel?a.velocity/(run?s.gallop:s.stride):a.mood==='browse'?.32:.24;
            a.phase=(a.phase+dt*frequency)%1;
            a.rate=travel?s.frames[Number(run)]*frequency:24;
        }
    }

    // ---------- что игрок может сделать со зверем ----------
    const he=(a,f,m)=>a.kind.she?f:m;
    const title=a=>a.name||(a.tamed&&a.kind.tameName)||a.kind.name;
    function feeling(a){
        if(a.tamed)return a.stay?'Ждёт тебя здесь':he(a,'Твоя! Ходит за тобой','Твой! Ходит за тобой');
        if(a.intent==='flee'&&a.mood==='run')return he(a,'Испугалась и убегает','Испугался и убегает');
        const t=a.trust/(a.kind.maxTrust||100);
        if(t<.2)return he(a,'Дикая, боится людей','Дикий, боится людей');
        if(t<.5)return he(a,'Насторожена, но любопытна','Насторожен, но любопытен');
        if(t<.85)return 'Уже немного доверяет тебе';
        return he(a,'Почти ручная','Почти ручной');
    }
    function doing(a){
        return {graze:'щиплет траву',rest:'отдыхает',herd:'идёт к своим',wander:'гуляет',curious:'разглядывает тебя',
            hunt:'выслеживает добычу',home:'возвращается к себе',follow:'идёт за тобой',flee:'убегает'}[a.intent]||'';
    }
    function needs(a){
        const list=[];
        if(a.hunger>.6)list.push(he(a,'голодна','голоден'));
        if(a.tired>.6)list.push(he(a,'устала','устал'));
        return list;
    }
    // Угостить: id — продукт из рюкзака. Возвращает текст для игрока.
    function feed(a,id){
        const gain=a.kind.food[id];if(!gain)return title(a)+' такое не ест.';
        const max=a.kind.maxTrust||100,hungry=a.hunger>.5;
        a.trust=Math.min(max,a.trust+gain*(hungry?1.5:1));a.hunger=Math.max(0,a.hunger-.45);
        a.goal=null;a.velocity=0;a.mood='browse';a.intent='graze';a.wait=2.5;a.alert=0;a.wary=0;
        save();
        if(a.trust>=max&&a.kind.tame&&!a.tamed)return 'Ням! '+title(a)+' тебе полностью доверяет. Можно приручить!';
        if(!a.kind.tame&&a.trust>=max)return title(a)+' больше не боится тебя, но остаётся диким: его не приручить.';
        return 'Ням! Доверие выросло'+(hungry?' (голодный зверь радуется угощению сильнее)':'')+'.';
    }
    function pet(a){
        if(a.trust<35&&!a.tamed)return he(a,'Она пока не даётся погладить. Сначала угости её.','Он пока не даётся погладить. Сначала угости его.');
        const t=Date.now();
        if(t-a.petTime<15000)return title(a)+' довольно фыркает.';
        a.petTime=t;a.trust=Math.min(a.kind.maxTrust||100,a.trust+5);a.goal=null;a.velocity=0;a.mood='idle';a.wait=3;
        save();return title(a)+' тянется к руке. Доверие +5.';
    }
    function tame(a,person){
        if(!a.kind.tame)return 'Этого зверя не приручить.';
        if(a.trust<100)return 'Нужно полное доверие. Ещё угощай и гладь.';
        a.tamed=true;a.stay=null;a.home={x:person.x,z:person.z};a.intent='follow';save();
        return he(a,title(a)+' теперь твоя! Она будет ходить за тобой.',title(a)+' теперь твой! Он будет ходить за тобой.');
    }
    function stay(a,on){
        a.stay=on?{x:Math.round(a.x),z:Math.round(a.z)}:null;
        if(on){a.home={x:a.x,z:a.z};a.goal=null;a.velocity=0;a.intent='rest';}
        save();
        return on?title(a)+' ждёт здесь.':title(a)+' снова идёт за тобой.';
    }
    function release(a){
        a.tamed=false;a.stay=null;a.trust=60;a.home={x:a.x,z:a.z};save();
        return title(a)+' снова на воле.';
    }
    function rename(a,name){a.name=String(name||'').replace(/[<>&"]/g,'').trim().slice(0,24);save();}
    return {animals,update,setObstacles(o){obstacles=o;},save,
        title,feeling,doing,needs,feed,pet,tame,stay,release,rename};
}
