'use strict';
// Новые кварталы города (22.12.2026): двор с многоэтажками, парк по сезонам, улица заведений,
// парк аттракционов, рынок и Дом культуры. Здесь только места, ровная земля, улицы, аллеи,
// фонари и деревья; сами здания и парки — отдельные части (city-parts.js).
// Карта с пояснениями: project-files/city-expand/карта.md.
// r: куда смотрит вход (0 — на юг, +z). Место quarry — большой карьер (quarry-ground.js): его не застраивать.
const cityLots=Object.freeze({
    culture:{x:124.5,z:-8,w:18,d:20,r:0},
    apt:{x:190,z:29.5,w:37,d:37,r:-Math.PI/2},
    season:{x:195,z:68,w:26,d:34,r:-Math.PI/2},
    biz:{x:222,z:70,w:27,d:26,r:0},
    fun:{x:260,z:92,w:50,d:40,r:Math.PI},
    market:{x:92,z:84,w:26,d:18,r:Math.PI},
    // Нынешний парк с фонтаном: общая стройка города добавляет своё между его дорожками.
    town:{x:157,z:60,w:40,d:32,r:0,open:true},
    // Запас под следующие общие стройки: ровно, без деревьев, но с травой.
    spare1:{x:142,z:-4.5,w:14,d:9,r:0,bare:true},
    spare2:{x:171,z:90,w:12,d:14,r:-Math.PI/2,bare:true},
    spare3:{x:246,z:60,w:12,d:9,r:0,bare:true},
    // Канатная дорога (town-rope.js): нижняя станция, верхняя на вершине и всё вместе для загрузки.
    ropeLow:{x:161.2,z:-1.5,w:11,d:11,r:0,bare:true},
    ropeTop:{x:191,z:-35.5,w:12,d:12,r:0,bare:true,hill:true},
    rope:{x:176,z:-19,w:42,d:46,r:0,open:true},
    // Каменный замок в долине у дороги на Ольховую слободу (town-castle.js). y — своя высота площадки.
    castle:{x:116,z:173,w:28,d:28,r:Math.PI,bare:true,y:11.9},
    // Указатели и гирлянды (city-ways.js) стоят по всему городу; площадка — во дворе квартала apt.
    ways:{x:165,z:50,w:210,d:110,r:0,open:true},
    yard:{x:187,z:29,w:14,d:10,r:-Math.PI/2,open:true},
    // Перед воротами аттракционов без деревьев: их видно с аллеи.
    gate:{x:260,z:66,w:15,d:11,r:0,bare:true},
    // Большой карьер (quarry-ground.js, quarry-world.js): двор и яма. Землю и деревья ведёт сам.
    quarry:{x:372,z:84,w:100,d:100,r:0,reserved:true},
});
// Ровные площадки: x0, x1, z0, z1 и за сколько метров они переходят в обычный склон.
const cityEastPads=Object.freeze([
    [115,134,-18,3,8],[168,210,7.5,48,12],[180,208.5,50,86,12],[207,237,56,83,11],[236,262,66,73,8],[235,285,72,112,5],[79,105,75,93,8],
    [135,151,-12,0,8],[165,177,83,97,8],[240,252,55.5,66,8],[155.5,166.8,-7,4.2,4],[101.5,130.5,157,187.5,7,11.9],
].map(([x0,x1,z0,z1,blend,y])=>Object.freeze({x0,x1,z0,z1,blend,y})));
const cityEastGap=(p,x,z)=>Math.hypot(Math.max(p.x0-x,0,x-p.x1),Math.max(p.z0-z,0,z-p.z1));
// Расстояние до ближайшей площадки новых кварталов.
function cityEastNear(x,z){
    let best=Infinity;
    if(x>60&&x<310&&z>-60&&z<200)for(const p of cityEastPads)best=Math.min(best,cityEastGap(p,x,z));
    return best;
}
function cityEastGround(x,z,h,level){
    if(x<60||x>310||z<-60||z>200)return h;
    for(const p of cityEastPads){
        const gap=cityEastGap(p,x,z);if(gap>=p.blend)continue;
        const t=gap/p.blend;h+=((p.y??level)-h)*(1-t*t*(3-2*t));
    }
    return h;
}
// Пол Дома культуры ровный и после того, как к нему подвели дороги (city.js, shape).
const cityHallPad=Object.freeze({x0:115.2,x1:133.7,z0:-17.2,z1:-2});
function cityHallGround(x,z,h,level){
    const gap=cityEastGap(cityHallPad,x,z),t=gap/.9;
    return t>=1?h:h+(level-h)*(1-t*t*(3-2*t));
}
// Внутри участка (парк, рынок, дом): там ничего не растёт само. busy — без запасных мест.
const cityLotList=Object.entries(cityLots).filter(([,l])=>!l.reserved&&!l.open);
// Под канатной дорогой деревья не растут: расстояние до её оси.
const cityRope=Object.freeze({x0:161.5,z0:-2,x1:191,z1:-35.5,clear:2.6});
function cityRopeGap(x,z){
    const r=cityRope,dx=r.x1-r.x0,dz=r.z1-r.z0,t=Math.max(0,Math.min(1,((x-r.x0)*dx+(z-r.z0)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-r.x0-dx*t,z-r.z0-dz*t);
}
function cityLotAt(x,z,m=0,busy=false){
    if(x<60||x>310||z<-60||z>200)return null;
    for(const [id,l] of cityLotList)if(!(busy&&l.bare)&&Math.abs(x-l.x)<l.w/2+m&&Math.abs(z-l.z)<l.d/2+m)return id;
    if(!busy&&cityRopeGap(x,z)<cityRope.clear+m)return 'rope';
    return null;
}
// Кварталы выходят по очереди. l.east — сумма уже добавленных: 1 — двор, аллея и парк аттракционов,
// 2 — дорожки к рынку, 4 — Дом культуры, 8 — дорожки к общим стройкам: замок, канатная дорога, домик на дереве, обсерватория. Рынок и Дом культуры появляются вместе со своим кодом.
function extendCityEast(l,{dims,smoothLine,styles,has=()=>true}){
    if(!l.park||!l.streets)return l;
    const want=1|(has('market')?2:0)|(styles.culture?4:0)|(has('castle')?8:0),todo=want&~(l.east|0);
    // Пока парка по сезонам нет, через его лужайку к аллее ведёт простая дорожка.
    const through=l.items.some(o=>o.id==='east-through');
    if(!todo&&!(through&&has('season')))return l;
    // Свои постройки разработчика на этих местах не трогаем.
    const own=/^(sin-|park-|dt-|rl-|urban-|south-|north-|biz-)/;
    if(!l.east&&l.items.some(o=>{
        if(o.id.startsWith('east-')||o.id.startsWith('apt-')||o.id==='culture')return true;
        if(own.test(o.id))return false;
        if(o.t==='road')return smoothLine(o.pts).some(p=>cityLotAt(p.x,p.z,1));
        const s=['building','area','model'].includes(o.t)?dims(o):{w:0,d:0};
        return cityLotAt(o.x,o.z,Math.hypot(s.w,s.d)/2);
    }))return l;
    const items=l.items.filter(o=>!(o.id==='east-through'&&has('season'))),plants=l.plants.filter(([,x,z])=>!cityLotAt(x,z));let n=0,group='';
    const add=(t,x,z,r=0,more={})=>items.push({id:'east-'+group+(++n),t,x,z,r,...more});
    const road=(id,k,pts)=>items.push({id:'east-'+id,t:'road',k,pts});
    const area=(x,z,w,d,k='pavers',r=0)=>add('area',x,z,r,{w,d,k});
    const plant=(...list)=>{for(const p of list)plants.push(p);};

    if(todo&1){
        if(!has('season'))items.push({id:'east-through',t:'area',k:'pavers',x:195.2,z:70,w:26.4,d:3.4,r:0});
        // Двор с многоэтажками за Виконкомівською: улица, стоянка, дорожки к подъездам.
        road('street','lane',[[159.4,10.2],[165.5,6.4],[170.4,8],[172,13],[172,47]]);
        road('street2','lane',[[171.2,9.4],[172.6,3],[172.8,-1]]);
        for(const [i,x,z,r,w,d,h,wall] of [[0,186,16,0,20,10,17,'brick_wall_001'],[1,186,42,Math.PI,20,10,17,'beige_wall_001'],[2,203,28,-Math.PI/2,16,11,30,'white_stucco']])
            items.push({id:'apt-'+i,t:'building',s:'house',name:'Новий двір',x,z,r,w,d,h,wall});
        items.push({id:'east-parking',t:'area',k:'asphalt',x:177.2,z:28,w:10.4,d:5.4,r:Math.PI/2});
        area(185.2,22.4,21.2,2.6);area(185.2,35.6,21.2,2.6);area(195.9,28,3,17.8);
        for(const [z,d] of [[16,8],[41.6,9.2]])area(175.1,z,1.5,d);
        for(const [x,z] of [[174.6,20.6],[174.6,38.2],[169.3,28],[169.3,44]])add('lamp',x,z);
        for(const [x,z] of [[183.5,24.4],[191.5,24.4],[183.5,33.4],[191.5,33.4]]){
            const up=z<28;add('bench',x,z,up?0:Math.PI);add('bin',x+1.5,z);
            if(x<187)plant(['birch',x-2.4,z+(up?1.3:-1.3)]);
            plant(['flowers',x+2.1,z+(up?.9:-.9)],['bush',x+2.7,z+(up?.6:-.6)]);
    }
    add('lamp',187.7,24.3);
    add('container',168.6,40,Math.PI/2);
    plant(['birch',193.3,31.9],['birch',193.3,26.2]);
    for(const z of [6.6,49.6])for(const x of [183,188,193])plant([x%4?'spruce':'birch',x,z-(z>40?.4:0)]);

    // От нынешнего парка — ко входу парка по сезонам.
    road('season','path',[[174.5,62],[177.5,66.4],[182,70]]);
    road('yard','path',[[172,47],[174,50.3],[177.57,51.37]]);
    for(const [x,z] of [[179.6,65.4],[180.4,73.2]])add('lamp',x,z);
    add('bench',178.4,71.6,2.2);add('bin',179.7,72.4);

    // Аллея: каток — улица заведений — аттракционы.
    area(222,70,28,7.6,'cobble');
    for(const x of [217.5,226.5])for(const s of [-1,1]){add('lamp',x,70+s*3.1);}
    for(const [x,s] of [[213,1],[222,-1],[231,1]]){add('bench',x,70+s*.6,s>0?0:Math.PI);add('planter',x-1.7,70+s*.6);add('planter',x+1.7,70+s*.6);}
    for(const [x,s] of [[210.4,-1],[219.4,1],[234,-1]])add('bin',x,70+s*2.9);
    area(245.5,69.6,19,3.4);area(260,69.8,10,4.4,'cobble');
    for(const x of [240,248,254.2])add('lamp',x,67.4);
    for(const x of [244,251.4]){add('bench',x,67.6);add('bin',x+1.4,67.5);}
    for(const x of [238,242,246,250])plant(['oak',x,65.7],['flowers',x+1.4,66.9],['bush',x-1.5,66.2]);

    }
    if(todo&2){
        group='m';n=0;
        // Дорожка к рынку: от южной улицы и от дороги на Ольховую слободу.
        road('market','path',[[78.4,68.3],[81.2,68.5],[85,70.4],[92,74.8]]);
        road('market2','path',[[92,74.8],[99,73.2],[104.6,70.2]]);
        for(const [x,z] of [[88.9,70.9],[96.5,72.1]])add('lamp',x,z);
        for(const x of [81,87,97.5,103])plant([x%2?'birch':'oak',x,94.4],['bush',x+1.8,94.2]);

    }
    if(todo&4){
        group='c';n=0;
        // К Дому культуры.
        items.push({id:'culture',t:'building',s:'culture',name:'Будинок культури',x:124.5,z:-10,r:0,w:18,d:14,h:6.4});
        // Площадка у входа: плитка под портиком, лавочки, вазоны и урна.
        area(124.5,-.2,17,5.5);
        for(const s of [-1,1]){
            add('lamp',124.5+s*7.6,1.6);plant(['birch',124.5+s*10.2,-1.4],['bush',124.5+s*9.6,.8]);
            add('bench',124.5+s*5.6,1.2,Math.PI);add('planter',124.5+s*7.4,-1.8);
        }
        add('bin',124.5-4,1.2);
    }
    if(todo&8){
        group='t';n=0;
        // От дороги по лугу к воротам замка, от двора к канатной дороге и к домику на дереве.
        road('castle','path',[[93.4,150],[99,151.4],[107,152],[113,154.2],[116,157.6]]);
        area(116,158.8,5.4,3,'cobble');
        road('rope','path',[[165.2,6.4],[162,5],[159.6,3],[158.4,1.5]]);
        for(const [x,z] of [[97,153.6],[105,149.8],[111.6,157.2],[120.4,156.8]])add('lamp',x,z);
        road('tree','path',[[143.6,9.6],[143.2,5.4],[142.4,2.4],[142.2,.6]]);
        // Напротив обсерватории аллея расступается: дуб, куст и урна стояли бы прямо на тропинке.
        for(let i=plants.length-1;i>=0;i--)if(plants[i][0]!=='flowers'&&Math.hypot(plants[i][1]-245.6,plants[i][2]-65.8)<1.6)plants.splice(i,1);
        const bin=items.findIndex(o=>o.t==='bin'&&Math.hypot(o.x-245.4,o.z-67.5)<.2);if(bin>=0)items[bin]={...items[bin],x:242.5};
        road('sky','path',[[246.55,68.4],[246.5,66.4],[246,63.4]]);
        add('bench',101.6,153.9,Math.PI);add('bin',103.2,154);
    }
    return {...l,items,plants,east:(l.east|0)|want};
}
