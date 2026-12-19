'use strict';
// Мини-игра «Сад» (garden-game.js): только правила и время, без картинок.
// Грядка: дёрн → вскопать лопатой → посеять → поливать, полоть, снимать жуков,
// подкормить компостом → собрать урожай → земля слежалась, снова вскопать.
// Дерево: саженец → растёт (поливать) → взрослое: отдых → цветёт → завязь → спелые плоды.
// Время настоящее: пока игры нет, сад растёт дальше (не больше 3 часов за раз).
const GardenSim=(()=>{
    const BEDS=6,TREES=3;
    // Овощи растут в 3 раза дольше, чем на огороде у дома: здесь за ними ухаживают.
    const SLOW=3;
    const fruitTrees={
        apple:{name:'Яблоня',fruit:'apple',price:40,grow:6*60,count:6},
        pear:{name:'Груша',fruit:'pear',price:50,grow:7*60,count:5},
    };
    // Сколько растений на грядке 1,2 × 1,2 м: крупным нужно больше места.
    const wide=new Set(['pumpkin','watermelon','zucchini']);
    const plantsIn=crop=>wide.has(crop)?2:4;
    const cycle={rest:40,bloom:50,fruit:90};

    function freshBed(i){return {soil:i<2?'dug':'grass',crop:null,growth:0,water:i<2?.6:0,dry:0,weeds:0,bugs:0,food:0,health:1,sown:0};}
    function freshTree(){return {kind:null,age:0,water:0,dry:0,health:1,phase:'grow',t:0,pruned:false,bugs:0,food:0,planted:0};}
    function create(now=Date.now()){
        return {v:1,time:now,beds:Array.from({length:BEDS},(_,i)=>freshBed(i)),trees:Array.from({length:TREES},freshTree),picked:0};
    }
    const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
    const num=(v,d=0)=>Number.isFinite(v)?v:d;
    // Чужие или старые сохранения: всё лишнее отбрасываем, недостающее — по умолчанию.
    function restore(raw,crops,now=Date.now()){
        const s=create(now);
        if(!raw||typeof raw!=='object'||raw.v!==1)return s;
        s.time=num(raw.time,now);s.picked=num(raw.picked);
        (Array.isArray(raw.beds)?raw.beds:[]).slice(0,BEDS).forEach((b,i)=>{
            if(!b||typeof b!=='object')return;
            const d=s.beds[i];
            d.soil=['grass','hard','dug'].includes(b.soil)?b.soil:d.soil;
            d.crop=b.crop&&crops[b.crop]?b.crop:null;
            for(const k of ['growth','water','food','health'])d[k]=clamp(num(b[k],d[k]),0,1);
            d.weeds=clamp(Math.round(num(b.weeds)),0,3);d.bugs=b.bugs?1:0;d.dry=Math.max(0,num(b.dry));d.sown=num(b.sown);
            if(!d.crop)d.growth=0;
        });
        (Array.isArray(raw.trees)?raw.trees:[]).slice(0,TREES).forEach((t,i)=>{
            if(!t||typeof t!=='object')return;
            const d=s.trees[i];
            d.kind=fruitTrees[t.kind]?t.kind:null;
            for(const k of ['age','water','health','food'])d[k]=clamp(num(t[k],d[k]),0,1);
            d.phase=['grow','rest','bloom','fruit','ripe'].includes(t.phase)?t.phase:'grow';
            d.t=Math.max(0,num(t.t));d.dry=Math.max(0,num(t.dry));d.pruned=!!t.pruned;d.bugs=t.bugs?1:0;d.planted=num(t.planted);
            if(!d.kind)Object.assign(d,freshTree());
        });
        return s;
    }

    // Секунды роста одного вида (навык «Огород» ускоряет, как и у дома).
    function seconds(crops,id,bonus=1){return Math.max(30,Math.round(crops[id].seconds*SLOW*bonus));}
    // На сколько секунд хватает полной лейки.
    const bedThirst=d=>Math.max(45,d*.4);

    function stepBed(b,dt,crops,rnd,bonus){
        if(b.soil!=='dug')return;
        const d=b.crop?seconds(crops,b.crop,bonus):0;
        b.water=Math.max(0,b.water-dt/(b.crop?bedThirst(d):150));
        // Сорняки лезут на любой вскопанной земле, в среднем раз в 2,5 минуты.
        if(b.weeds<3&&rnd()<dt/150)b.weeds++;
        if(!b.crop)return;
        if(b.growth<1){
            if(b.water>0){
                b.dry=0;
                let rate=1/d;
                if(b.food>0){rate*=1.4;b.food=Math.max(0,b.food-dt/(d*.7));}
                rate*=1-.2*b.weeds;
                if(b.bugs)rate*=.7;
                b.growth=Math.min(1,b.growth+rate*dt);
            }else b.dry+=dt;
            // Засохшая (больше 20 с без воды) и объеденная жуками грядка теряет урожай.
            if(b.dry>20)b.health=Math.max(.2,b.health-dt/400);
            if(b.bugs)b.health=Math.max(.2,b.health-dt/300);
            if(!b.bugs&&b.growth>.25&&b.growth<.95&&rnd()<dt/240)b.bugs=1;
        }
    }
    function stepTree(t,dt,rnd){
        if(!t.kind)return;
        const spec=fruitTrees[t.kind];
        // Взрослому дереву вода нужна реже, чем саженцу.
        t.water=Math.max(0,t.water-dt/(t.age<1?150:240));
        if(t.water<=0)t.dry+=dt;else t.dry=0;
        if(t.dry>30)t.health=Math.max(.3,t.health-dt/600);
        if(t.bugs)t.health=Math.max(.3,t.health-dt/400);
        if(t.age<1){
            if(t.water>0){
                let rate=1/spec.grow;
                if(t.food>0){rate*=1.4;t.food=Math.max(0,t.food-dt/(spec.grow*.6));}
                t.age=Math.min(1,t.age+rate*dt);
            }
            if(t.age>=1){t.phase='rest';t.t=0;}
            return;
        }
        if(t.phase==='ripe')return;
        // Плоды наливаются, только пока есть вода.
        if(t.phase==='fruit'&&t.water<=0)return;
        t.t+=dt;
        if(t.phase==='fruit'&&!t.bugs&&rnd()<dt/200)t.bugs=1;
        const next={rest:'bloom',bloom:'fruit',fruit:'ripe'};
        if(t.t>=cycle[t.phase]){t.t=0;t.phase=next[t.phase];}
    }
    // Время идёт шагами по 5 секунд; за один раз — не больше 3 часов.
    function tick(s,now,crops,rnd=Math.random,bonus=1){
        let left=Math.min(3*3600,Math.max(0,(now-s.time)/1000));
        s.time=now;
        let changed=left>0;
        while(left>0){
            const dt=Math.min(5,left);left-=dt;
            for(const b of s.beds)stepBed(b,dt,crops,rnd,bonus);
            for(const t of s.trees)stepTree(t,dt,rnd);
        }
        return changed;
    }

    const ripe=b=>!!b.crop&&b.growth>=1;
    function yieldOf(b){
        const n=plantsIn(b.crop),fed=b.food>0||b.fed?1.5:1;
        return Math.max(1,Math.round(n*fed*(.5+.5*b.health)));
    }
    function fruitOf(t){
        const spec=fruitTrees[t.kind];
        return Math.max(1,Math.round((spec.count+(t.pruned?3:0)+(t.food>0?2:0))*(.5+.5*t.health)));
    }
    // Что сейчас нужно грядке, по важности. Над грядкой видны 1–2 первых значка.
    function bedNeeds(b){
        const out=[];
        if(b.soil!=='dug'){out.push('dig');return out;}
        if(ripe(b)){out.push('harvest');return out;}
        if(b.bugs)out.push('bugs');
        if(b.crop&&b.water<.25)out.push('water');
        if(b.weeds>0)out.push('weed');
        if(!b.crop)out.push('seed');
        else if(b.food<=0&&!b.fed&&b.growth<.5)out.push('feed');
        return out;
    }
    function treeNeeds(t){
        if(!t.kind)return ['sapling'];
        const out=[];
        if(t.phase==='ripe')out.push('pick');
        if(t.bugs)out.push('bugs');
        if(t.water<.25&&(t.age<1||t.phase==='fruit'))out.push('water');
        if(t.age>=1&&!t.pruned&&(t.phase==='rest'||t.phase==='bloom'))out.push('prune');
        if(t.age<1&&t.food<=0)out.push('feed');
        return out;
    }

    // Действия. Возвращают false, если сейчас так нельзя; иначе — что получилось.
    function act(s,kind,i,action,arg){
        if(kind==='bed'){
            const b=s.beds[i];if(!b)return false;
            switch(action){
                case 'dig':if(b.soil==='dug')return false;Object.assign(b,{soil:'dug',weeds:0,water:Math.max(b.water,.2)});return true;
                case 'seed':if(b.soil!=='dug'||b.crop||!arg)return false;Object.assign(b,{crop:arg,growth:0,health:1,dry:0,bugs:0,fed:false,sown:s.time});return {plants:plantsIn(arg)};
                case 'water':if(b.soil!=='dug')return false;b.water=1;b.dry=0;return true;
                case 'weed':if(b.weeds<=0)return false;b.weeds--;return true;
                case 'bugs':if(!b.bugs)return false;b.bugs=0;return true;
                case 'feed':if(b.soil!=='dug'||b.food>0)return false;b.food=1;b.fed=true;return true;
                case 'harvest':{
                    if(!ripe(b))return false;
                    const got={crop:b.crop,n:yieldOf(b)};
                    Object.assign(b,{crop:null,growth:0,soil:'hard',bugs:0,health:1,fed:false,dry:0});
                    s.picked+=got.n;return got;
                }
            }
            return false;
        }
        const t=s.trees[i];if(!t)return false;
        switch(action){
            case 'sapling':if(t.kind||!fruitTrees[arg])return false;Object.assign(t,freshTree(),{kind:arg,water:.5,planted:s.time});return true;
            case 'water':t.water=1;t.dry=0;return !!t.kind;
            case 'bugs':if(!t.bugs)return false;t.bugs=0;return true;
            case 'feed':if(!t.kind||t.food>0)return false;t.food=1;return true;
            case 'prune':if(t.age<1||t.pruned||!(t.phase==='rest'||t.phase==='bloom'))return false;t.pruned=true;return true;
            case 'pick':{
                if(t.phase!=='ripe')return false;
                const got={fruit:fruitTrees[t.kind].fruit,n:fruitOf(t)};
                Object.assign(t,{phase:'rest',t:0,pruned:false,food:0,bugs:0,health:Math.min(1,t.health+.3)});
                s.picked+=got.n;return got;
            }
            case 'remove':if(!t.kind)return false;Object.assign(t,freshTree());return true;
        }
        return false;
    }
    return {BEDS,TREES,SLOW,fruitTrees,cycle,create,restore,tick,act,bedNeeds,treeNeeds,plantsIn,yieldOf,fruitOf,seconds,ripe};
})();
if(typeof module==='object'&&module.exports)module.exports=GardenSim;
globalThis.GardenSim=GardenSim;
