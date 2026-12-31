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
// Память и обучение («мини-ИИ», тоже без нейросети):
//  - места: зверь запоминает, где его кормили (приходит туда сам) и где напугали
//    (обходит стороной); память со временем выветривается;
//  - привычки: где он чаще пасся и отдыхал, туда и возвращается — свои тропки;
//  - стадо и стая: заметил опасность один — убегают все рядом; у стада есть
//    вожак (олень), остальные держатся за ним; волки охотятся вдвоём;
//  - команды для ручных: «Ко мне», «Жди», трюк. Сначала зверь слушается плохо,
//    с каждым разом лучше, а угощение сразу после команды учит быстрее.
//
// Огород (19.12.2026): косуля и олень, если голодны, приходят к грядкам без
// забора и съедают капусту, морковь, салат… Прогнать — подбежать к ним; защитить
// навсегда — забор вокруг грядок (или кормушка с едой: туда им ходить приятнее).
//
// В дома, сквозь стены, курятник, забор и здания города звери не ходят
// (проверку даёт walk.js через setObstacles).
//
// Distances in metres, speeds in m/s. Stride is the distance travelled in one clip cycle.
// body — радиус туловища: настолько зверь держится от стен.
// Длина цикла по ходу опорной лапы в GLB, в метрах. У коротконогих
// животных тот же путь требует больше шагов, чем у волка.
const forestSpecies={
    // Хаски и косуля сделаны из моделей волка и оленя (husky-real.glb, deer-real.glb):
    // движения те же, шаг короче во столько раз, во сколько зверь меньше.
    husky:{walk:.98,run:3.2,stride:.44,gallop:1.64,fear:0,range:7,leg:1,rest:3,turn:3.8,space:1.5,browse:.12,frames:[20.8,11.2],sprite:7,span:1.9,body:.45},
    // Лошадь — реалистичная модель (models/horse-real.glb): шаг 1 с, галоп 0,96 с.
    horse:{walk:1.32,run:4.7,stride:.98,gallop:4.12,fear:2.7,range:9,leg:1.15,rest:8,turn:1.8,space:2.8,browse:.86,frames:[24,23],sprite:8,span:3.5,body:1.05},
    deer:{walk:1.02,run:3.65,stride:1.37,gallop:4.10,fear:6,range:8,leg:1,rest:6,turn:2.9,space:2.25,browse:.60,frames:[24,9.6],sprite:5,span:3.15,body:.8},
    // Олень — реалистичная модель (models/elk.glb): шаг 1 с, бег 0,4 с.
    stag:{walk:1.10,run:4.15,stride:1.53,gallop:4.59,fear:7,range:10,leg:1.25,rest:6,turn:2.4,space:2.6,browse:.67,frames:[24,9.6],sprite:9,span:3.25,body:.9},
    // Медведь (models/bear.glb): шаг 1,67 с, бег 0,53 с. На карте сверху не рисуется.
    bear:{walk:.95,run:3.6,stride:1.24,gallop:3.09,fear:5,range:11,leg:1.2,rest:7,turn:2.2,space:2.8,browse:.4,frames:[40,12.8],span:3.2,body:.95},
    fox:{walk:.86,run:2.95,stride:.53,gallop:1.09,fear:5,range:9,leg:1.1,rest:2.4,turn:3.9,space:1.5,browse:.45,frames:[25.6,13.6],sprite:6,span:1.9,body:.4},
    // Волк — реалистичная модель (models/wolf-real.glb): шаг 0,87 с, галоп 0,47 с.
    wolf:{walk:1.1,run:3.9,stride:.67,gallop:2.49,fear:8,range:12,leg:1.8,rest:2.8,turn:2.7,space:2.5,browse:.15,frames:[20.8,11.2],sprite:10,span:2.3,body:.6},
};
// Как зовут, чем угощать (сколько доверия даёт угощение), можно ли приручить.
// herd — с кем зверь держится вместе. trust — доверие при первой встрече.
// Хищники едят любую речную рыбу: и из старой рыбалки, и из мини-игры (fishStock в earth.js).
const riverFish=(trust,best=trust)=>({fish:trust,perch:trust,trout:trust,salmon:best,catfish:trust,
    bream:trust,carp:trust,pike:trust,zander:trust,roach:trust,crucian:trust});
const animalKinds={
    husky:{name:'Хаски',she:false,tame:true,trust:60,herd:[],food:{...riverFish(30),egg:20}},
    horse:{name:'Дикая лошадь',tameName:'Лошадь',she:true,tame:true,trust:0,herd:[],food:{carrot:25,apple:20,corn:18,pear:15,wheat:12,lettuce:10,cabbage:10,strawberry:15}},
    deer:{name:'Косуля',she:true,tame:true,trust:0,herd:['deer','stag'],food:{cabbage:22,lettuce:22,apple:20,carrot:18,pear:15,bilberry:12,raspberry:12}},
    stag:{name:'Олень',she:false,tame:true,trust:0,herd:['deer'],food:{cabbage:15,lettuce:15,apple:15,carrot:12,corn:12,pear:12}},
    fox:{name:'Лиса',she:true,tame:true,trust:0,herd:[],food:{egg:25,...riverFish(20)}},
    bear:{name:'Медведь',she:false,tame:false,trust:0,maxTrust:80,herd:[],food:{bilberry:20,raspberry:20,strawberry:15,...riverFish(20,25),apple:12,pear:12,corn:10}},
    wolf:{name:'Волк',she:false,tame:false,trust:0,maxTrust:60,herd:['wolf'],food:riverFish(15)},
};
// Трюк, которому можно научить ручного зверя. clip — своё движение модели (есть у лошади),
// иначе зверь кружится на месте.
const animalTricks={horse:{name:'Взбрыкни',clip:true,time:3.3},husky:{name:'Покрутись',time:2.4},
    deer:{name:'Покрутись',time:2.6},stag:{name:'Покрутись',time:2.8},fox:{name:'Покрутись',time:2.2}};
const animalCommands=['come','stay','trick'];
// Сколько живёт память (в минутах): кормушка, опасное место, привычка.
const placeMemory={food:20,danger:8,graze:90,rest:90};
// Набег на огород, в секундах игры: перерыв между набегами, сколько жуёт,
// сколько потом сыт; дальше range метров грядку не ищет.
const raidRules={gap:150,munch:7,full:300,range:70};
const forestHabitats=[
    ['husky',-10,38],['horse',-26,31],['deer',-33,60],['deer',-39,63],
    ['stag',-17,93],['wolf',-60,95],['fox',17,66],['fox',-65,39],
    ['bear',-48,108],['wolf',-66,101],
];
const wildlifeStorage='riverside.walk.animals.v1';
// Половина продольной и поперечной базы лап, предельный уклон пути (м/м).
// Нос и хвост не определяют плоскость опоры.
const animalStance={
    bear:[.42,.21,.78],stag:[.5,.14,.93],horse:[.54,.14,.68],deer:[.446,.125,.93],
    husky:[.221,.079,.90],wolf:[.335,.12,.90],fox:[.21,.08,.95]
};

// Проверяем не только намеченный маршрут. При повороте, испуге или после
// копки фактическая траектория между кадрами может пересечь другой склон.
function animalPassable(height,x,z,nx,nz,reach,limit,nose=reach){
    const dx=nx-x,dz=nz-z,d=Math.hypot(dx,dz);
    if(d<1e-7)return true;
    const steps=Math.ceil(d/.16),stride=d/steps;
    let y=height(x,z);
    for(let i=1;i<=steps;i++){
        const h=height(x+dx*i/steps,z+dz*i/steps);
        if(!(Math.abs(h-y)<=stride*limit+.014))return false;
        y=h;
    }
    // Контроль уступа перед передними лапами даже при маленьком dt.
    const ux=dx/d,uz=dz/d,r=Math.max(.19,reach);
    const ahead=height(nx+ux*r,nz+uz*r);
    if(!(Math.abs(ahead-y)<=r*limit+.035))return false;
    // Высокий выступ может задеть морду раньше, чем переднюю лапу.
    if(nose>r && height(nx+ux*nose,nz+uz*nose)-ahead>(nose-r)*limit+.08)return false;
    const side=(height(nx+uz*r,nz-ux*r)-height(nx-uz*r,nz+ux*r))*.5;
    return Math.hypot(ahead-y,side)<=r*limit+.045;
}

// Высота и вертикальная скорость принадлежат зверю, а не анимации.
// Пока лапы на земле, небольшой спуск не запускает падение каждый кадр.
function supportAnimal(a,height,yaw,front,side,dt,slopeHeight=height){
    const {x,z}=a,s=Math.sin(yaw),c=Math.cos(yaw);
    const center=height(x,z),d=Math.hypot(x-a.supportX,z-a.supportZ);
    const reset=!Number.isFinite(d)||d>1.2||!Number.isFinite(a.y);
    // На гребне центр выше обеих пар лап, в колее — ниже. Не принимаем
    // стену или дно обрыва за опору, даже если зверь стоит у самого края.
    const fore=slopeHeight(x+s*front,z+c*front),rear=slopeHeight(x-s*front,z-c*front);
    const right=slopeHeight(x+c*side,z-s*side),left=slopeHeight(x-c*side,z+s*side);
    const lengthOK=Math.max(Math.abs(fore-center),Math.abs(rear-center))<=front*1.15+.035;
    const widthOK=Math.max(Math.abs(right-center),Math.abs(left-center))<=side*1.15+.035;
    const along=lengthOK?(fore-rear)/(2*front):0;
    const across=widthOK?(right-left)/(2*side):0;
    const bend=(lengthOK?(fore+rear)*.5-center:0)+(widthOK?(left+right)*.5-center:0);
    // Настил или пол дома уже задаёт уровень опоры независимо от грунта.
    const deck=slopeHeight!==height&&Math.abs(slopeHeight(x,z)-center)>1e-4;
    const y=deck?center:center+clamp(bend,-front*.53,front*.68);
    a.supportX=x;a.supportZ=z;
    if(reset||a.y<=y||a.grounded&&a.y-y<=.025+d*1.12){
        a.y=y;a.vy=0;a.grounded=true;
    }else{
        // Точное интегрирование свободного падения с отсечкой при контакте.
        a.y+=a.vy*dt-4.905*dt*dt;a.vy-=9.81*dt;
        a.grounded=a.y<=y;
        if(a.grounded){a.y=y;a.vy=0;}
    }
    const pitch=Math.atan(Math.max(-1,Math.min(1,along)));
    const roll=-Math.atan(Math.max(-.85,Math.min(.85,across))*Math.cos(pitch));
    const k=reset?1:1-Math.exp(-dt*(a.grounded?21:4));
    a.pitch=reset?pitch:a.pitch+(pitch-a.pitch)*k;
    a.roll=reset?roll:a.roll+(roll-a.roll)*k;
    a.grade=along;
    a.bend=deck||!lengthOK?0:Math.abs(fore+rear-2*center)/(2*front);
}

function createWildlife(world,surface){
    const ground=surface||((x,z)=>surveyHeight(world,x,z));
    function support(a,dt){
        const [front,side]=animalStance[a.type];
        supportAnimal(a,ground,a.yaw,front,side,dt);
    }
    function passable(a,x,z,nx,nz){
        const [front,,limit]=animalStance[a.type];
        return animalPassable(ground,x,z,nx,nz,front,limit,a.spec.body);
    }
    // Длина тормозного пути v²/(2a) с запасом на один кадр. На спуске
    // нужно больше места. Проверка фактического шага остаётся обязательной.
    function brake(a,dt,distance,grade){
        const speed=a.velocity;
        if(dt<=0)return;
        // После начала торможения не разгоняемся снова между отсчётами.
        if(a.brakingFor===a.goal&&Math.cos(a.yaw-a.brakeYaw)>.96){
            a.velocity=Math.max(0,speed-a.decel*dt);
            return true;
        }
        a.brakingFor=null;
        if(speed<.45)return;
        const decel=9+clamp(grade,-.8,0)*4;
        const reach=Math.min(distance,speed*dt+speed*speed/(2*decel));
        const x=a.x+Math.sin(a.yaw)*reach,z=a.z+Math.cos(a.yaw)*reach;
        if(!passable(a,a.x,a.z,x,z)){
            a.brakingFor=a.goal;a.brakeYaw=a.yaw;a.decel=decel;
            a.velocity=Math.max(0,speed-decel*dt);
            return true;
        }
    }
    const trunks=new Map(),noFelled=new Set();
    const key=(x,z)=>Math.floor(x/4)+','+Math.floor(z/4);
    for(const [x,z,type] of world.plants){
        if(!type.startsWith('forest_'))continue;
        const k=key(x,z);if(!trunks.has(k))trunks.set(k,[]);trunks.get(k).push([x,z]);
    }
    // obstacles = {blocked(x,z,radius), cross(x0,z0,x1,z1)} — дома, стены, ферма, город.
    let obstacles=null;
    // Кормушки (wild-feeder.js) и рюкзак игрока: list() → [{x,z,has(ids),take(ids)}], pantry(id) → сколько есть.
    let feeders=()=>[],pantry=()=>0,notify=()=>{};
    // Огород игрока (walk.js): beds() → грядки без забора [{x,z,crop}], eat(bed) → съесть.
    let garden=null,clock=0,raidAt=-Infinity;
    const predator=a=>a.type==='wolf'||a.type==='bear';
    // Где живут люди (walk.js): 2 — город, 1 — двор игрока, 0 — дикая природа.
    const settled=(x,z)=>obstacles?.settled?.(x,z)||0;
    // Дом зверя — с запасом 8 м от улиц и дворов.
    const wildSpot=(x,z)=>!settled(x,z)&&!settled(x+8,z)&&!settled(x-8,z)&&!settled(x,z+8)&&!settled(x,z-8);
    // Куда зверю можно: ручной ходит с хозяином везде; дикий заходит во двор только
    // к кормушке или за угощением, а в город — никогда.
    const allowed=a=>a.tamed?2:a.intent==='feeder'||a.intent==='beg'||a.intent==='visit'||a.intent==='raid'?1:0;
    function clear(x,z,a=null){
        if(ground(x,z)<4.9)return false;
        // Дикий зверь не заходит на улицы и во дворы. Если он уже там оказался — может выйти.
        if(a&&settled(x,z)>allowed(a)&&settled(a.x,a.z)<=allowed(a))return false;
        if(world.frontier&&!world.frontier.home(x,z)){
            if(!world.frontier.within(x,z))return false;
            const moved=world.frontier.collide(x,z,obstacles?.felled||noFelled,x,z,a?.spec.body);
            if(moved.x!==x||moved.z!==z)return false;
        }else{
            if(!world.frontier&&(x<=world.x+1||x>=world.x+world.width-2||z<=world.z+1||z>=world.z+world.depth-2))return false;
            for(const dx of [-1,0,1])for(const dz of [-1,0,1]){
                const near=trunks.get(key(x+dx*4,z+dz*4));
                if(near)for(const [tx,tz] of near){
                    if((x-tx)**2+(z-tz)**2<Math.max(.85,(a?.spec.body||0)+.34)**2&&
                        !obstacles?.felled?.has(tx+','+tz))return false;
                }
            }
        }
        if(obstacles&&obstacles.blocked(x,z,a?a.spec.body:.5))return false;
        // A moving vehicle blocks a step, but must never trigger the
        // house-relocation routine. Allow a trapped animal to walk out.
        if(a&&obstacles?.traffic){
            const gap=obstacles.traffic(x,z,a.spec.body+.14)?.gap;
            if(gap<.08&&gap<=(obstacles.traffic(a.x,a.z,a.spec.body+.14)?.gap??Infinity))return false;
        }
        return true;
    }
    // Проверяем и середину зверя, и его морду (передний край туловища).
    function passage(a,x0,z0,x1,z1){
        if(!obstacles)return true;
        const d=Math.hypot(x1-x0,z1-z0);if(d<1e-6)return true;
        const fx=(x1-x0)/d*a.spec.body,fz=(z1-z0)/d*a.spec.body;
        return !obstacles.cross(x0,z0,x1,z1)&&!obstacles.cross(x0,z0,x1+fx,z1+fz);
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
            // память о местах: {x,z,kind,w,t}; навыки команд 0..1
            places:Array.isArray(mind.places)?mind.places.filter(p=>p&&placeMemory[p.kind]&&Number.isFinite(p.x)&&Number.isFinite(p.z)).slice(0,8):[],
            skills:Object.fromEntries(animalCommands.map(c=>[c,clamp(Number(mind.skills?.[c])||0,0,1)])),
            alarm:null,trickLeft:0,obeyedAt:0,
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
            const places=a.places.filter(p=>weight(p)>.05).map(p=>({x:Math.round(p.x*10)/10,z:Math.round(p.z*10)/10,kind:p.kind,w:Math.round(p.w*100)/100,t:p.t}));
            const skilled=animalCommands.some(c=>a.skills[c]>0);
            if(Math.round(a.trust)===a.kind.trust&&!a.tamed&&!a.name&&!places.length&&!skilled)continue;
            out[a.index]={trust:Math.round(a.trust),tamed:a.tamed,stay:a.stay,name:a.name||undefined,
                x:a.tamed?Math.round(a.x*10)/10:undefined,z:a.tamed?Math.round(a.z*10)/10:undefined,
                places:places.length?places:undefined,skills:skilled?Object.fromEntries(animalCommands.map(c=>[c,Math.round(a.skills[c]*100)/100])):undefined};
        }
        try{localStorage.setItem(wildlifeStorage,JSON.stringify(out));}catch{}
    }
    setInterval(save,15000);

    // ---------- память о местах ----------
    // Сила воспоминания тает со временем (за placeMemory минут — примерно втрое).
    function weight(p){return p.w*Math.exp(-(Date.now()-p.t)/(placeMemory[p.kind]*60000));}
    function remember(a,kind,x,z,add){
        let p=a.places.find(q=>q.kind===kind&&Math.hypot(q.x-x,q.z-z)<4);
        if(p){const w=weight(p);p.x+=(x-p.x)*.3;p.z+=(z-p.z)*.3;p.w=Math.min(1,w+add);p.t=Date.now();}
        else{
            a.places.push({x,z,kind,w:Math.min(1,add),t:Date.now()});
            if(a.places.length>8){a.places.sort((q,r)=>weight(r)-weight(q));a.places.length=8;}
        }
    }
    function strongest(a,kind,maxDistance=Infinity){
        let best=null,bw=.12;
        for(const p of a.places){if(p.kind!==kind)continue;const w=weight(p);if(w>bw&&Math.hypot(p.x-a.x,p.z-a.z)<maxDistance){bw=w;best=p;}}
        return best&&{p:best,w:bw};
    }
    // Насколько опасна точка для этого зверя (0 — спокойно, до 1 — очень).
    function danger(a,x,z){
        let d=0;
        for(const p of a.places)if(p.kind==='danger'){const r=Math.hypot(p.x-x,p.z-z);if(r<7)d=Math.max(d,weight(p)*(1-r/7));}
        return d;
    }

    function random(a){a.seed=a.seed*16807%2147483647;return a.seed/2147483647;}
    function rest(a,blocked=false){
        a.goal=null;a.velocity=0;a.brakingFor=null;
        a.wait=blocked?1+random(a):a.spec.rest*(.65+1.1*random(a))*(a.intent==='rest'?2+a.lazy*2:1);
        a.mood=!blocked&&(a.intent==='graze'||a.intent!=='rest'&&random(a)<a.spec.browse)?'browse':'idle';
        if(a.intent==='curious'||a.intent==='follow')a.mood='idle';
    }
    function free(a,x,z,goals){
        return animals.every(b=>{
            if(a===b||b.sleeping)return true;
            const r=(a.spec.space+b.spec.space)*.5;
            const distance=Math.hypot(x-b.x,z-b.z);
            // Neighbours already inside their preferred spacing can turn
            // and separate. Never move closer or choose a crowded goal.
            if(!goals&&a.intent==='yield'&&distance<=r)return distance>=Math.hypot(a.x-b.x,a.z-b.z);
            return distance>r &&
                (!goals||!b.goal||Math.hypot(x-b.goal.x,z-b.goal.z)>r+.6);
        });
    }
    function route(a,x,z,brave=false){
        if(!free(a,x,z,true))return false;
        if(!brave&&!a.tamed&&danger(a,x,z)>.25)return false;
        const distance=Math.hypot(x-a.x,z-a.z),steps=Math.ceil(distance/.8);
        let px0=a.x,pz0=a.z;
        for(let i=1;i<=steps;i++){
            const u=i/steps,px=a.x+(x-a.x)*u,pz=a.z+(z-a.z)*u;
            if(!passable(a,px0,pz0,px,pz)||!clear(px,pz,a)||!passage(a,px0,pz0,px,pz)||!free(a,px,pz,false))return false;
            px0=px;pz0=pz;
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
            if(route(a,x,z,mood==='run')){a.goal={x,z};a.mood=mood;return true;}
        }
        return false;
    }
    const near=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
    function mate(a){
        let best=null,d=Infinity;
        for(const b of animals)if(b!==a&&!b.sleeping&&a.kind.herd.includes(b.type)){const e=near(a,b);if(e<d){d=e;best=b;}}
        return best&&{b:best,d};
    }
    // Кормушка, к которой зверь пойдёт: в ней есть его еда, и он достаточно доверяет людям.
    function feederFor(a){
        if(a.trust<(predator(a)?45:25)&&!a.tamed)return null;
        const likes=Object.keys(a.kind.food);let best=null,bd=70;
        for(const f of feeders()){const d=Math.hypot(f.x-a.x,f.z-a.z);if(d<bd&&f.has(likes)){bd=d;best=f;}}
        return best&&{f:best,d:bd};
    }
    function eatAt(a,f){
        const id=f.take(Object.keys(a.kind.food).sort((p,q)=>a.kind.food[q]-a.kind.food[p]));
        a.goal=null;a.velocity=0;a.lookAt={x:f.x,z:f.z};
        if(!id){rest(a,true);return;}
        const max=a.kind.maxTrust||100;
        a.hunger=Math.max(0,a.hunger-.6);a.trust=Math.min(max,a.trust+a.kind.food[id]*.25);
        if(!a.tamed)remember(a,'food',a.x,a.z,.5);
        a.mood='browse';a.wait=7+random(a)*3;a.intent='feeder';a.eating=Date.now();
        notify(a,'feeder',id);save();
    }
    // Есть ли у игрока в рюкзаке что-то вкусное для этого зверя.
    const treatFor=a=>Object.keys(a.kind.food).some(id=>pantry(id)>0);
    // Грядка, которую зверь хочет объесть: ближайшая без забора, с его едой.
    // Ходят только травоядные дикие, голодные, по одному и не чаще раза в 2,5 мин.
    const grazers={deer:1,stag:1};
    function bedFor(a){
        if(!garden||!grazers[a.type]||a.tamed||a.hunger<.35||clock<(a.fullUntil||0))return null;
        if(clock-raidAt<raidRules.gap&&raidAt!==a.raidStart)return null;
        if(animals.some(b=>b!==a&&b.intent==='raid'&&!b.sleeping))return null;
        let best=null,bd=raidRules.range;
        for(const b of garden.beds()){
            if(!a.kind.food[b.crop]||danger(a,b.x,b.z)>.25)continue;
            const d=Math.hypot(b.x-a.x,b.z-a.z);if(d<bd){bd=d;best=b;}
        }
        return best&&{b:best,d:bd};
    }
    function finishRaid(a){
        const bed=a.raidBite;a.raidBite=null;
        if(!bed)return;
        const crop=Math.hypot(bed.x-a.x,bed.z-a.z)<a.spec.body+1.6?garden?.eat(bed,a):null;
        a.fullUntil=clock+raidRules.full;a.raidStart=null;
        if(crop){a.hunger=0;notify(a,'ate',crop);}
        a.intent='leave';
    }
    const preyFor=a=>animals.find(b=>(b.type==='deer'||b.type==='stag')&&!b.sleeping&&!b.tamed&&near(a,b)<18);
    // Главное решение зверя: что ему сейчас нужнее всего. У каждого варианта
    // есть «важность»; побеждает самый важный (с капелькой случайности).
    // Вожак стада: олень, если он рядом, иначе старшая из своих (с меньшим номером).
    function leader(a){
        let best=a;
        for(const b of animals){
            if(b===a||b.sleeping||b.tamed||!a.kind.herd.includes(b.type)||near(a,b)>25)continue;
            const rank=x=>(x.type==='stag'?0:1)*100+x.index;
            if(rank(b)<rank(best))best=b;
        }
        return best;
    }
    // Главное решение зверя: что ему сейчас нужнее всего. У каждого варианта
    // есть «важность»; побеждает самый важный (с капелькой случайности).
    function think(a,person,calm,still){
        if(a.raidBite){finishRaid(a);}
        if(!a.tamed&&(a.homeCheck=(a.homeCheck||0)-1)<=0){a.homeCheck=6;if(!wildSpot(a.home.x,a.home.z))rehome(a);}
        const s=a.spec,homeDistance=Math.hypot(a.x-a.home.x,a.z-a.home.z),dPerson=near(a,person);
        const choices=[];
        const add=(intent,score,target=null)=>choices.push([intent,score+random(a)*.25,target]);
        const feeder=(!a.tamed||a.stay)&&a.hunger>.25?feederFor(a):null;
        const raid=feeder?null:bedFor(a);
        const t=Date.now(),wantsTreat=(!a.tamed||a.stay)&&!predator(a)&&a.trust>=40&&a.hunger>.3&&dPerson<35&&t-(a.begAt||0)>90000&&treatFor(a);
        if(a.tamed&&!a.stay){if(dPerson>3.2)add('follow',3);}
        else if(homeDistance>s.range*.8)add('home',a.type==='wolf'&&preyFor(a)||feeder||raid||wantsTreat?.6:1.4+homeDistance/s.range);
        // Кормушка: голодный зверь, который доверяет людям, идёт туда поесть.
        if(feeder)add('feeder',1.5+a.hunger*1.2,feeder.f);
        // Огород без забора: голодная косуля идёт полакомиться (кормушка ей милее).
        if(raid)add('raid',1.3+a.hunger,raid.b);
        // Попросить угощение: зверь, который тебе доверяет, подходит, если у тебя есть его любимая еда.
        if(wantsTreat){
            if(!a.begSince||t-a.begSince<40000)add('beg',1.3+a.hunger*.8+(dPerson<20?1:0));
            else{a.begAt=t;a.begSince=0;}   // долго не угощали — обиделся и ушёл
        }
        // Привычки: пастись и отдыхать на своих любимых местах, если они недалеко.
        const graze=strongest(a,'graze',s.range*1.5),nap=strongest(a,'rest',s.range*1.5);
        add('graze',a.hunger*1.3,graze&&near(a,graze.p)>3.5&&random(a)<.4+graze.w*.5?graze.p:null);
        add('rest',a.tired*1.2+a.lazy*.25,nap&&near(a,nap.p)>3.5&&random(a)<.4+nap.w*.5?nap.p:null);
        // Кормушка: где угощали, туда тянет, особенно голодного. Идёт даже за пределы своих мест.
        const food=a.tamed?null:strongest(a,'food',s.range*3);
        if(food&&near(a,food.p)>3)add('visit',food.w*1.2+a.hunger*.9+(still&&Math.hypot(person.x-food.p.x,person.z-food.p.z)<6?.4:0),food.p);
        // Стадо: держаться за вожаком; вожак сам ходит к ближайшим своим.
        const boss=a.kind.herd.length?leader(a):a;
        if(boss!==a&&!a.tamed){const d=near(a,boss);if(d>4.5)add('herd',Math.min(1.1,.45+(d-4.5)/10),boss);}
        else{const m=mate(a);if(m&&m.d>8&&!a.tamed)add('herd',Math.min(1,(m.d-8)/10),m.b);}
        add('wander',.35+(1-a.lazy)*.2);
        // любопытство: подойти посмотреть на спокойного человека
        if(calm&&dPerson>3&&dPerson<16&&!a.tamed)add('curious',(a.curious+(still?.5:0))*(.15+a.trust/80)+(still?.35:0)-a.wary*.1);
        if(a.type==='husky'&&!a.tamed&&dPerson>4&&dPerson<12)add('curious',.9);
        // Волки: охотятся, а если охотится товарищ по стае — присоединяются.
        if(a.type==='wolf'&&preyFor(a)){
            const mateHunting=animals.some(b=>b!==a&&b.type==='wolf'&&b.intent==='hunt'&&near(a,b)<20);
            if(a.hunger>.5||mateHunting)add('hunt',Math.max(a.hunger,mateHunting?.8:0)*1.4);
        }
        // Забрёл на улицу или во двор — первым делом уходит обратно к себе в лес.
        // (кроме случая, когда он пришёл к кормушке или за угощением — тогда во двор можно).
        const invited=choices.some(c=>c[0]==='feeder'||c[0]==='beg'||c[0]==='visit'||c[0]==='raid');
        if(!a.tamed&&settled(a.x,a.z)>(invited?1:0))add('leave',5);
        choices.sort((p,q)=>q[1]-p[1]);
        const [intent,,target]=choices[0];a.intent=intent;a.lookAt=null;
        const toward=t=>Math.atan2(t.z-a.z,t.x-a.x);
        let ok=false;
        if(intent==='follow'){
            ok=head(a,toward(person),Math.min(dPerson-1.6-s.body,s.run*2),.9,dPerson>7?'run':'walk',person);
        }else if(intent==='leave'){
            ok=head(a,toward(a.home),3+random(a)*3,1.2,homeDistance>25?'run':'walk')||head(a,toward(a.home),2,2.6,'walk');
        }else if(intent==='home'){
            ok=head(a,toward(a.home),2+random(a)*3,1.5,'walk');
        }else if(intent==='herd'){
            const d=near(a,target);ok=head(a,toward(target),Math.min(d-2.5,5),1.1,d>14?'run':'walk',target);
        }else if(intent==='visit'||(intent==='graze'||intent==='rest')&&target){
            const d=near(a,target);ok=head(a,toward(target),Math.min(d,6),.7,'walk');
            if(!ok&&intent!=='visit')ok=false;
        }else if(intent==='feeder'){
            const d=near(a,target),reach=target.r+a.spec.body+.35;
            if(d<=reach+.5&&!obstacles?.cross(a.x,a.z,target.x,target.z)&&target.reachable?.(a)!==false){
                eatAt(a,target);return;
            }
            const back=Math.atan2(a.z-target.z,a.x-target.x);
            for(let i=0;i<8&&!ok;i++){
                // подойти к кормушке с ближней стороны, а издалека — шагами по 8 м
                const ang=back+(i%2?1:-1)*Math.ceil(i/2)*.45,x=target.x+Math.cos(ang)*reach,z=target.z+Math.sin(ang)*reach;
                const dd=Math.hypot(x-a.x,z-a.z);
                if(dd<=8){if(route(a,x,z)){a.goal={x,z};a.mood='walk';ok=true;}}
                else ok=head(a,Math.atan2(z-a.z,x-a.x),8,.8,'walk');
            }
        }else if(intent==='raid'){
            const d=near(a,target),reach=a.spec.body+.45;
            if(a.raidStart==null){a.raidStart=clock;raidAt=clock;}
            if(d<=reach+.6){
                // дошла: жуёт, а игрок успевает прибежать и прогнать
                a.raidBite={x:target.x,z:target.z,crop:target.crop};
                a.goal=null;a.velocity=0;a.mood='browse';a.lookAt={x:target.x,z:target.z};
                a.wait=raidRules.munch;notify(a,'raid',target.crop);return;
            }
            const back=Math.atan2(a.z-target.z,a.x-target.x);
            for(let i=0;i<8&&!ok;i++){
                const ang=back+(i%2?1:-1)*Math.ceil(i/2)*.5,x=target.x+Math.cos(ang)*reach,z=target.z+Math.sin(ang)*reach;
                const dd=Math.hypot(x-a.x,z-a.z);
                if(dd<=8){if(route(a,x,z)){a.goal={x,z};a.mood='walk';ok=true;}}
                else ok=head(a,Math.atan2(z-a.z,x-a.x),8,.8,'walk');
            }
            if(!ok&&(a.raidFails=(a.raidFails||0)+1)>4){a.raidFails=0;a.fullUntil=clock+60;}
            else if(ok)a.raidFails=0;
        }else if(intent==='beg'){
            if(dPerson<=a.spec.body+3.2){
                // пришёл и ждёт, глядя на тебя
                if(!a.begSince){a.begSince=Date.now();notify(a,'beg');}
                a.goal=null;a.velocity=0;a.mood='idle';a.lookAt=person;a.wait=3+random(a)*2;return;
            }
            ok=head(a,toward(person),Math.min(dPerson-1.8-s.body,7),.5,dPerson>14?'run':'walk',person);a.lookAt=person;
        }else if(intent==='curious'){
            ok=head(a,toward(person),Math.min(3.5,dPerson-2.1-s.body+(a.trust>60?.6:0)),.5,'walk',person);
            a.lookAt=person;
        }else if(intent==='hunt'){
            const prey=preyFor(a);
            if(prey){
                // второй волк заходит сбоку, чтобы зажать добычу
                const side=animals.some(b=>b!==a&&b.type==='wolf'&&b.intent==='hunt'&&b.index<a.index)?.9:0;
                ok=head(a,toward(prey)+side,Math.min(5,near(a,prey)-1),.6,'walk');
            }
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
    // Стадо: кто заметил опасность, тот поднимает тревогу — свои рядом тоже бегут.
    function raiseAlarm(a,threat){
        for(const b of animals){
            if(b===a||b.sleeping||b.tamed||b.alarm||b.alert>0)continue;
            if(!(a.kind.herd.includes(b.type)||b.type===a.type)||near(a,b)>16)continue;
            b.alarm={x:threat.x,z:threat.z,at:.25+random(b)*.6};
        }
    }
    function flee(a,threat){
        // Спугнули на огороде: недоела и долго не вернётся.
        if(a.raidBite||a.intent==='raid'){a.raidBite=null;a.raidStart=null;a.fullUntil=clock+raidRules.full;if(threat===person0)notify(a,'chased');}
        a.intent='flee';a.lookAt=null;
        if(!head(a,Math.atan2(a.z-threat.z,a.x-threat.x),4.5+random(a)*3.5,1.8,'run'))rest(a,true);
    }
    // Насколько близко зверь подпускает человека прямо сейчас.
    // Если стоять спокойно, звери подпускают гораздо ближе, а любопытные подходят сами.
    function fearRadius(a,running,still){
        if(a.tamed||!a.spec.fear||a.offering?.())return 0;
        const trust=Math.min(1,a.trust/(a.kind.maxTrust||100));
        return a.spec.fear*(1-trust*.85)*(running?1.6:still?.42:1)*(1.25-a.bold*.5)*(1+a.wary*.03);
    }

    // Дом зверя оказался в городе или во дворе (участок заняли, построили дом):
    // ищем ему ближайшее спокойное место в природе.
    function rehome(a){
        const {x:cx,z:cz}=a.home;
        for(let r=6;r<=120;r+=6)for(let k=0;k<16;k++){
            const angle=k/16*Math.PI*2+r*.37,x=cx+Math.cos(angle)*r,z=cz+Math.sin(angle)*r;
            if(!wildSpot(x,z))continue;
            if(!stable(a,x,z)||!clear(x,z,null))continue;
            a.home={x,z};return true;
        }
        return false;
    }
    // Reuse the existing animal rigs. Only relocate an off-screen animal;
    // habitat selection uses coordinates and species slot, never frame order.
    let region='';
    function stable(a,x,z){
        const [front,,limit]=animalStance[a.type],r=Math.max(.35,front);
        const dx=ground(x+r,z)-ground(x-r,z),dz=ground(x,z+r)-ground(x,z-r);
        return Math.hypot(dx,dz)<=2*r*limit;
    }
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
                if(d>=best||d<13||field.home(x,z)||!wildSpot(x,z)||!stable(a,x,z)||!clear(x,z,a))continue;
                bx=x;bz=z;best=d;id=k+','+j+':'+i;
            }
            if(a.habitat===id||(!a.habitat&&id==='home:'+i))return;
            a.habitat=id;a.home={x:bx,z:bz};a.x=bx;a.z=bz;a.supportX=undefined;
            a.seed=1+field.hash(bx,bz,90+i);rest(a);a.velocity=0;a.alert=0;
        });
    }
    // Если зверь оказался внутри дома (дом построили там, где он жил) или
    // ручной зверь сильно отстал, ставим его на свободное место рядом.
    function place(a,cx,cz,from=0){
        for(let r=from;r<16;r+=.75)for(let k=0;k<12;k++){
            const angle=k/12*Math.PI*2+r,x=cx+Math.cos(angle)*r,z=cz+Math.sin(angle)*r;
            if(stable(a,x,z)&&clear(x,z,a)&&free(a,x,z,false)){
                a.x=x;a.z=z;a.goal=null;a.velocity=0;a.supportX=undefined;
                if(obstacles&&obstacles.blocked(a.home.x,a.home.z,a.spec.body))a.home={x,z};
                return true;
            }
        }
        return false;
    }
    function giveWay(a,hazard,dt){
        a.yieldTime=Math.max(0,(a.yieldTime||0)-dt);
        if(!hazard){
            if(a.intent==='yield'&&!a.goal)a.intent='rest';
            return false;
        }
        if(a.goal&&a.intent==='yield'){
            if(hazard.urgent)a.mood='run';
            return true;
        }
        if(a.yieldTime>0&&!a.goal)return true;
        // Step sideways out of the swept lane. Prefer a clear escape
        // over a sharp U-turn. A penned animal can wait for the driver.
        const angle=Math.atan2(hazard.z,hazard.x);
        a.goal=a.lookAt=null;a.intent='yield';a.trickLeft=0;
        const mood=hazard.urgent?'run':'walk';
        for(const offset of [0,.6,-.6,Math.PI]){
            const d=offset===0?4.5:3;
            const x=a.x+Math.cos(angle+offset)*d,z=a.z+Math.sin(angle+offset)*d;
            if(!route(a,x,z,true))continue;
            a.goal={x,z};a.mood=mood;a.yieldTime=.35;a.wait=.9;
            return true;
        }
        a.velocity=0;a.mood='idle';a.yieldTime=.35;
        return true;
    }
    let last=null,personSpeed=0,person0=null;
    function update(dt,person){
        clock+=dt;person0=person;
        refreshHabitats(person);
        if(last&&dt>0)personSpeed+=(Math.hypot(person.x-last.x,person.z-last.z)/dt-personSpeed)*Math.min(1,dt*4);
        last={x:person.x,z:person.z};
        const running=personSpeed>2.4,calm=personSpeed<1.9,still=personSpeed<.35;
        for(const a of animals){
            if(a.tamed&&!a.stay&&Math.hypot(a.x-person.x,a.z-person.z)>30)place(a,person.x,person.z,4);
            a.anim=null;a.sleeping=Math.abs(a.x-person.x)>60||Math.abs(a.z-person.z)>60;
            if(a.sleeping){a.supportX=a.lastYaw=undefined;a.lead=a.bank=0;continue;}
            // раз в пару секунд: не построили ли дом прямо там, где стоит зверь
            if(obstacles&&(a.placed-=dt)<=0){a.placed=1;if(obstacles.blocked(a.x,a.z,a.spec.body))place(a,a.x,a.z,1);}
            const s=a.spec,moving=a.mood==='walk'||a.mood==='run';
            const yielding=giveWay(a,obstacles?.traffic?.(a.x,a.z,s.body+.14),dt);
            // A nearby invitation lasts until contact or cancellation. Traffic,
            // a predator or an alarm still takes priority over the invitation.
            if(a.offering&&!a.offering())a.offering=null;
            if(a.offering&&!yielding&&!a.alert&&!a.alarm){
                a.goal=null;a.velocity=0;a.lookAt=person;a.wait=Math.max(.4,a.wait);
                if(a.mood!=='browse')a.mood='idle';
            }
            // трюк по команде: лошадь взбрыкивает, остальные кружатся на месте
            if(a.trickLeft>0){
                a.trickLeft-=dt;a.goal=null;a.velocity=0;a.bank=a.lead=0;a.lastYaw=undefined;
                const trick=animalTricks[a.type];
                if(trick?.clip){a.mood='trick';a.rate=24;}
                else{a.yaw+=Math.PI*2/(trick?.time||2.5)*dt;a.mood='walk';a.phase=(a.phase+dt*.9)%1;a.rate=s.frames[0]*.9;}
                support(a,dt);
                if(a.trickLeft<=0){a.mood='idle';a.wait=1.5;a.trickLeft=0;}
                continue;
            }
            // привычки: где зверь подолгу пасётся или отдыхает, то место становится «своим»
            if((a.habitClock=(a.habitClock||0)+dt)>2){
                a.habitClock=0;
                if(a.mood==='browse'&&a.intent==='graze')remember(a,'graze',a.x,a.z,.04);
                if(a.mood==='idle'&&a.intent==='rest'&&!a.goal)remember(a,'rest',a.x,a.z,.04);
            }
            a.hunger=clamp(a.hunger+dt*(a.mood==='browse'?-1/18:1/200),0,1);
            a.tired=clamp(a.tired+dt*(a.mood==='run'?1/60:moving?1/260:-1/35),0,1);
            a.alert=Math.max(0,a.alert-dt);a.wary=Math.max(0,a.wary-dt*.2);
            let threat=null;
            if(a.alarm&&(a.alarm.at-=dt)<=0){if(a.alert===0)threat={x:a.alarm.x,z:a.alarm.z,alarm:true};a.alarm=null;}
            if(!yielding&&a.alert===0&&!threat){
                const d=Math.hypot(person.x-a.x,person.z-a.z),r=fearRadius(a,running,still);
                if(r&&d<r){threat=person;a.wary=Math.min(40,a.wary+8);a.trust=Math.max(0,a.trust-(running?3:1));}
                else if(r&&d<r*1.8&&!a.goal&&a.intent!=='curious')a.lookAt=person; // насторожился и смотрит
                if((a.type==='deer'||a.type==='stag')&&!a.tamed){
                    const wolf=animals.find(b=>(b.type==='wolf'||b.type==='bear')&&!b.sleeping&&b.trust<40&&Math.hypot(b.x-a.x,b.z-a.z)<9);
                    if(wolf)threat=wolf;
                }
            }
            if(yielding)a.alert=Math.max(a.alert,.7);
            else if(threat){
                a.alert=6+random(a)*4;flee(a,threat);
                // запомнить опасное место и предупредить своих
                if(!threat.alarm){remember(a,'danger',threat.x,threat.z,threat===person?(running?.5:.3):.35);raiseAlarm(a,threat);}
            }
            else if(a.tamed&&!a.stay&&!a.goal&&Math.hypot(a.x-person.x,a.z-person.z)>4.5)think(a,person,calm,still);
            else if(!a.goal&&(a.wait-=dt)<=0)think(a,person,calm,still);
            let gaze=0,travelled=0;
            if(a.goal){
                const dx=a.goal.x-a.x,dz=a.goal.z-a.z,d=Math.hypot(dx,dz);
                if(d<.14)rest(a);
                else{
                    const delta=Math.atan2(Math.sin(Math.atan2(dx,dz)-a.yaw),Math.cos(Math.atan2(dx,dz)-a.yaw));
                    a.yaw+=clamp(delta,-s.turn*dt,s.turn*dt);
                    const grade=a.grade||0;
                    const speed=(a.mood==='run'?s.run:s.walk)/(Math.hypot(1,grade)+.48*Math.max(0,grade));
                    const desired=Math.min(speed,Math.sqrt(4*d))*Math.max(0,Math.cos(delta));
                    const previous=a.velocity,braking=brake(a,dt,d,grade);
                    if(!braking)a.velocity+=(desired-a.velocity)*(1-Math.exp(-dt*4.5));
                    // Finish the turn before accelerating past a close bumper.
                    // Otherwise the first steps of a U-turn walk into the vehicle.
                    if(yielding&&Math.abs(delta)>.32)a.velocity=0;
                    const pace=braking&&!(yielding&&Math.abs(delta)>.32)?(previous+a.velocity)*.5:a.velocity;
                    const step=Math.min(d,pace*dt),x=a.x+Math.sin(a.yaw)*step,z=a.z+Math.cos(a.yaw)*step;
                    if(a.grounded===false)a.velocity=0;
                    else if(passable(a,a.x,a.z,x,z)&&clear(x,z,a)&&passage(a,a.x,a.z,x,z)&&free(a,x,z,false)){
                        travelled=step;
                        a.x=x;a.z=z;
                        if(braking&&!a.velocity)rest(a,true);
                    }else rest(a,true);
                }
            }else if(a.lookAt){
                // повернуться мордой к тому, на кого смотрит
                const want=Math.atan2(a.lookAt.x-a.x,a.lookAt.z-a.z);
                const delta=Math.atan2(Math.sin(want-a.yaw),Math.cos(want-a.yaw));
                // Небольшое движение рядом отслеживаем шеей. Для корма
                // и контакта с рукой сохраняем прежнее выравнивание морды.
                const watch=a.mood==='idle'&&!a.offering&&!a.alert;
                gaze=watch?clamp(delta,-.23,.23):0;
                a.yaw+=clamp(delta-gaze,-s.turn*.6*dt,s.turn*.6*dt);
                if(a.mood==='browse'&&a.intent!=='graze'&&a.intent!=='feeder'&&a.intent!=='raid')a.mood='idle';
            }
            // 14.12.2026: разворот на месте — зверь переступает ногами, а не крутится как на подставке.
            support(a,dt);
            const turned=Math.atan2(Math.sin(a.yaw-(a.lastYaw??a.yaw)),Math.cos(a.yaw-(a.lastYaw??a.yaw)));
            a.lastYaw=a.yaw;
            const spin=dt>0?turned/dt:0,turnRate=Math.abs(spin);
            // Сначала зверь поворачивает голову, затем переносит вес в поворот.
            // У каждой особи свой ритм. Не расходуем генератор поведения
            // на декоративные движения, чтобы не менять выбранный маршрут.
            a.attention=(a.attention??(a.index*2.371)%7)+dt;
            if(!a.goal&&!a.lookAt&&a.mood==='idle'&&!a.alert&&!a.offering){
                const t=a.attention%8;
                if(t<2.4)gaze=.18*Math.sin(Math.PI*t/2.4)**2;
                else if(t>4.4&&t<5.9)gaze=-.14*Math.sin(Math.PI*(t-4.4)/1.5)**2;
            }
            const lead=clamp(spin*.14+gaze,-.38,.38);
            const bank=clamp(spin*a.velocity*.022,-.13,.13);
            a.lead=(a.lead||0)+(lead-(a.lead||0))*(1-Math.exp(-dt*12));
            a.bank=(a.bank||0)+(bank-(a.bank||0))*(1-Math.exp(-dt*7));
            a.turning=(a.turning||0)+((turnRate>.2?1:0)-(a.turning||0))*Math.min(1,dt*8);
            const stepping=a.goal&&a.velocity<s.walk&&(yielding||a.turning>.3)||
                a.turning>.3&&a.mood!=='run'&&a.mood!=='trick'&&a.mood!=='sleep';
            // Пока зверь набирает скорость или тормозит, не замораживаем
            // галоп в воздухе. Гистерезис не даёт дёргаться на границе.
            const gallop=a.mood==='run'&&a.velocity>s.walk*(a.galloping?1.03:1.34);
            a.galloping=gallop;
            a.anim=stepping||a.mood==='run'&&!gallop?'walk':a.mood;
            const run=a.anim==='run',travel=run||a.anim==='walk';
            const pace=Math.max(dt>0?travelled/dt*Math.hypot(1,a.grade):0,stepping?Math.min(s.walk,.35+turnRate*s.span*.3):0);
            const frequency=travel?pace/(run?s.gallop:s.stride):a.mood==='browse'?.32:.24;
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
        return {graze:'щиплет траву',rest:'отдыхает',herd:'идёт к своим',wander:'гуляет',leave:'уходит в лес',curious:'разглядывает тебя',
            hunt:'выслеживает добычу',home:'возвращается к себе',follow:'идёт за тобой',flee:'убегает',
            visit:'идёт туда, где кормили',feeder:a.mood==='browse'?'ест из кормушки':'идёт к кормушке',
            beg:a.begSince?'просит угощение':'идёт к тебе за угощением',
            raid:a.raidBite?'ест с огорода':'идёт к огороду'}[a.intent]||'';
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
        const skill=globalThis.Skills?.bonus?.('animals')??1;
        a.trust=Math.min(max,a.trust+gain*(hungry?1.5:1)*skill);a.hunger=Math.max(0,a.hunger-.45);
        globalThis.Skills?.addXp?.('animals',4);
        // запомнит, что здесь кормят, и будет сюда возвращаться
        if(!a.tamed)remember(a,'food',a.x,a.z,.5);
        // угощение сразу после выполненной команды — лучшая награда: команда учится быстрее
        let praised='';
        if(a.tamed&&a.obeyedAt&&Date.now()-a.obeyedAt<10000){
            a.skills[a.lastCommand]=Math.min(1,a.skills[a.lastCommand]+.12);a.obeyedAt=0;
            praised=' '+title(a)+' поняла: за команду дают вкусное!';
            if(!a.kind.she)praised=' '+title(a)+' понял: за команду дают вкусное!';
        }
        a.goal=null;a.velocity=0;a.mood='browse';a.intent='graze';a.wait=2.5;a.alert=0;a.wary=0;a.begAt=Date.now();a.begSince=0;
        save();
        if(praised){save();return 'Ням!'+praised;}
        if(a.trust>=max&&a.kind.tame&&!a.tamed)return 'Ням! '+title(a)+' тебе полностью доверяет. Можно приручить!';
        if(!a.kind.tame&&a.trust>=max)return title(a)+' больше не боится тебя, но остаётся диким: его не приручить.';
        return 'Ням! Доверие выросло'+(hungry?' (голодный зверь радуется угощению сильнее)':'')+'.';
    }
    function pet(a){
        if(a.trust<35&&!a.tamed)return he(a,'Она пока не даётся погладить. Сначала угости её.','Он пока не даётся погладить. Сначала угости его.');
        const t=Date.now();
        if(t-a.petTime<15000)return title(a)+' довольно фыркает.';
        a.petTime=t;a.trust=Math.min(a.kind.maxTrust||100,a.trust+5);globalThis.Skills?.addXp?.('animals',2);a.goal=null;a.velocity=0;a.mood='idle';a.wait=3;
        save();return title(a)+' тянется к руке. Доверие +5.';
    }
    function tame(a,person){
        if(!a.kind.tame)return 'Этого зверя не приручить.';
        if(a.trust<100)return 'Нужно полное доверие. Ещё угощай и гладь.';
        a.tamed=true;a.stay=null;a.home={x:person.x,z:person.z};a.intent='follow';save();
        globalThis.Skills?.addXp?.('animals',25);
        return he(a,title(a)+' теперь твоя! Она будет ходить за тобой.',title(a)+' теперь твой! Он будет ходить за тобой.');
    }
    function stay(a,on){
        a.stay=on?{x:Math.round(a.x),z:Math.round(a.z)}:null;
        if(on){a.home={x:a.x,z:a.z};a.goal=null;a.velocity=0;a.intent='rest';}
        save();
        return on?title(a)+' ждёт здесь.':title(a)+' снова идёт за тобой.';
    }
    // Команды ручному зверю. Слушается тем лучше, чем лучше выучил команду;
    // каждое выполнение чуть-чуть учит, а угощение сразу после — сильно.
    function command(a,cmd,person){
        if(!a.tamed||!animalCommands.includes(cmd))return '';
        const skill=a.skills[cmd],chance=.3+.7*skill;
        if(random(a)>chance){
            a.skills[cmd]=Math.min(1,skill+.02);a.goal=null;a.mood='idle';a.lookAt=person;a.wait=2;save();
            return he(a,title(a)+' смотрит на тебя и не понимает. Повтори ещё.',title(a)+' смотрит на тебя и не понимает. Повтори ещё.');
        }
        a.skills[cmd]=Math.min(1,skill+.06);a.lastCommand=cmd;a.obeyedAt=Date.now();
        globalThis.Skills?.addXp?.('animals',3);
        let text='';
        if(cmd==='come'){
            a.stay=null;a.intent='follow';a.lookAt=null;
            const d=near(a,person);
            if(!head(a,Math.atan2(person.z-a.z,person.x-a.x),Math.max(.5,d-1.6-a.spec.body),.6,d>4?'run':'walk',person))place(a,person.x,person.z,2);
            text=title(a)+' бежит к тебе!';
        }else if(cmd==='stay'){
            text=stay(a,true);
        }else if(cmd==='trick'){
            const trick=animalTricks[a.type];if(!trick)return '';
            a.trickLeft=trick.time;text=title(a)+': «'+trick.name+'» — получилось!';
        }
        save();
        return text+' Угости сейчас — запомнит лучше.';
    }
    const trickName=a=>animalTricks[a.type]?.name||'';
    // Что зверь помнит — для окна зверя.
    function memories(a){
        const out=[];
        if(strongest(a,'food'))out.push(he(a,'помнит, где её кормили','помнит, где его кормили'));
        if(a.places.some(p=>p.kind==='danger'&&weight(p)>.15))out.push(he(a,'обходит место, где её напугали','обходит место, где его напугали'));
        if(strongest(a,'graze')||strongest(a,'rest'))out.push('есть любимые места');
        if(a.kind.herd.length&&!a.tamed){const b=leader(a);if(b!==a)out.push('держится за '+(b.type==='stag'?'оленем':'вожаком'));else if(animals.some(c=>c!==a&&!c.sleeping&&a.kind.herd.includes(c.type)&&near(a,c)<25))out.push('ведёт стадо');}
        return out;
    }
    function release(a){
        a.tamed=false;a.stay=null;a.trust=60;a.home={x:a.x,z:a.z};save();
        return title(a)+' снова на воле.';
    }
    function rename(a,name){a.name=String(name||'').replace(/[<>&"]/g,'').trim().slice(0,24);save();}
    return {animals,update,setObstacles(o){obstacles=o;},save,
        setFeeders(fn){feeders=fn;},setGarden(g){garden=g;},setPantry(fn){pantry=fn;},onNotice(fn){notify=fn;},
        title,feeling,doing,needs,feed,pet,tame,stay,release,rename,command,trickName,memories,
        commands:animalCommands};
}
