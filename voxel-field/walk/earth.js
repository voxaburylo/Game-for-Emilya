'use strict';
// Half-metre soil cells. Heights and transported volumes are measured in metres and m³.
const gardenCrops=Object.freeze({
    lettuce:{name:'Салат',price:4,sale:7,seconds:60},
    wheat:{name:'Пшеница',price:8,sale:20,seconds:180},
    tomato:{name:'Томат',price:7,sale:16,seconds:145,view:0,size:0.82,habit:'bush'},
    carrot:{name:'Морковь',price:6,sale:12,seconds:110,view:1,size:0.52,habit:'root'},
    cabbage:{name:'Капуста',price:6,sale:13,seconds:120,view:2,size:0.6,habit:'rosette'},
    eggplant:{name:'Баклажан',price:9,sale:22,seconds:190,view:3,size:0.81,habit:'bush'},
    strawberry:{name:'Клубника',price:8,sale:17,seconds:145,view:4,size:0.56,habit:'rosette'},
    raspberry:{name:'Малина',price:12,sale:22,seconds:215,view:16,size:1.12,habit:'bush',regrows:true,seedArt:'seed-raspberry'},
    pumpkin:{name:'Тыква',price:12,sale:33,seconds:265,view:5,size:0.9,habit:'vine'},
    corn:{name:'Кукуруза',price:9,sale:23,seconds:205,view:6,size:1.18,habit:'stalk'},
    pepper:{name:'Сладкий перец',price:8,sale:19,seconds:170,view:7,size:0.73,habit:'bush'},
    sunflower:{name:'Подсолнечник',price:8,sale:20,seconds:180,view:8,size:1.2,habit:'stalk'},
    beet:{name:'Свёкла',price:5,sale:10,seconds:95,view:9,size:0.52,habit:'root'},
    cucumber:{name:'Огурец',price:7,sale:16,seconds:140,view:10,size:1.02,habit:'vine'},
    peas:{name:'Горох',price:6,sale:13,seconds:115,view:11,size:0.87,habit:'vine'},
    zucchini:{name:'Кабачок',price:8,sale:18,seconds:155,view:12,size:0.68,habit:'rosette'},
    garlic:{name:'Чеснок',price:5,sale:12,seconds:115,view:13,size:0.53,habit:'root'},
    watermelon:{name:'Арбуз',price:14,sale:39,seconds:300,view:14,size:0.88,habit:'vine'}
});
const pathMaterials=['dirtPath', 'boardPath', 'path', 'gravelPath', 'brickPath'];
const borderMaterials=['logEdge', 'boardEdge', 'wovenEdge', 'edge', 'cutEdge'];
const wallTools=Object.freeze({stoneWall:'stone',brickWall:'brick',whiteWall:'white-brick',agedWall:'aged-brick',removeWall:null});
const wallHeight=2.6,wallWidth=.16;
// Легковые, появившиеся 22.12.2026. Прежняя версия игры (забытая вкладка, кеш, откат сайта) их ключей
// не знает и при записи участка выбрасывает. Поэтому у них есть второй экземпляр в своей записи:
// чужую запись riverside.walk.* старая версия не трогает и сама возит на сервер (progress.js).
const newCarKey=/^offroad-[3-6]$/,newCarStore='riverside.walk.cars.v1';
const newCars=cars=>Object.fromEntries(Object.entries(cars||{}).filter(([id])=>newCarKey.test(id)));
function readNewCars(){
    try{const d=JSON.parse(localStorage.getItem(newCarStore));return d&&typeof d==='object'&&!Array.isArray(d)?newCars(d):{};}catch{return {};}
}
// Гараж (garage.js): поломка и тюнинг купленной машины сохраняются вместе с её стоянкой.
function carTune(c){
    const out={},color=v=>Number.isInteger(v)&&v>=0&&v<=0xffffff;
    if(Number.isFinite(c.hp))out.hp=Math.max(0,Math.min(100,Math.round(c.hp)));
    for(const k of ['paint','rim','neon'])if(color(c[k]))out[k]=c[k];
    if(Number.isInteger(c.engine)&&c.engine>0&&c.engine<=3)out.engine=c.engine;
    if(c.low===true)out.low=true;
    if(c.wing===true)out.wing=true;
    for(const k of ['bull','rack','snork','winch','flares','sliders','rear'])if(c[k]===true)out[k]=true;   // обвес
    // Шины 1–2, тормоза 1–2, подвеска -1/1, привод 0–2 (garage.js).
    for(const [k,lo,hi] of [['tyre',1,2],['brake',1,2],['lift',-1,1],['spring',-1,1],['drive',0,2]])if(Number.isInteger(c[k])&&c[k]>=lo&&c[k]<=hi&&(k==='drive'||c[k]))out[k]=c[k];
    // Гонки (race-garage.js): слики/дрифт-шины 1–2, облегчение 1–2, номер 1–99, что уже куплено.
    for(const [k,lo,hi] of [['race',1,2],['light',1,2],['num',1,99]])if(Number.isInteger(c[k])&&c[k]>=lo&&c[k]<=hi)out[k]=c[k];
    const styles={spoke:6,airfoil:4,nose:2,valance:2,hood:1,pipes:2,tint:2,lens:4,mats:3,covers:3,finish:2,second:4,decal:5};
    for(const [k,max] of Object.entries(styles))if(Number.isInteger(c[k])&&c[k]>0&&c[k]<=max)out[k]=c[k];
    if(Array.isArray(c.own))out.own=[...new Set(c.own.filter(s=>typeof s==='string'&&/^[a-z]{2,8}:-?[a-z0-9]{1,8}$/.test(s)))].slice(0,256);
    return out;
}
const projectKinds=Object.freeze({blueprint:'Комната',terrace:'Терраса',garage:'Гараж',cellar:'Погреб',balcony:'Балкон'});
const openDeck=kind=>kind==='terrace'||kind==='balcony';
function wallKey(x,z,axis){return axis+':'+x+','+z;}
// Refunds are rounded down, prices up: half of 5 ₵ gives back 2 ₵.
function priceRound(n){return n<0?-Math.floor(-n+1e-9):Math.ceil(n-1e-9);}
// Навыки (skills.js). Без skills.js всё работает как раньше.
// «Стройка»: скидка до 20% на то, что покупаешь; возврат за снос не меняется.
function buildPrice(cost){return cost>0?priceRound(cost*(globalThis.Skills?.bonus('build')??1)):cost;}
// «Огород и ферма»: грядки растут до 30% быстрее.
function cropSeconds(id){return Math.max(1,Math.round(gardenCrops[id].seconds*(globalThis.Skills?.bonus('garden')??1)));}
// Цена продажи сейчас: живой рынок и товар дня (economy.js) плюс навык «Торговля».
// Без economy.js — обычная цена с бонусом торговли.
function salePrice(id,ahead=0){
    const base=id==='log'?logSale:foodStock[id]?.sale??0;
    if(globalThis.Economy?.price)return globalThis.Economy.price(id,base,ahead);
    return Math.max(1,Math.round(base*(globalThis.Skills?.bonus('trade')??1)));
}
// Each edge has one address, independent of which adjacent tile was touched.
function nearestWallEdge(p){
    const x=Math.round(p.x),z=Math.round(p.z);
    if(Math.abs(p.x-x)>Math.abs(p.z-z))return {x:x+Number(p.x>x),z,axis:'z'};
    return {x,z:z+Number(p.z>z),axis:'x'};
}
function wallBounds(w){
    const alongX=w.axis==='x';
    const x=w.x-(alongX?0:.5),z=w.z-(alongX?.5:0);
    return {x,z,width:alongX?1:wallWidth,depth:alongX?wallWidth:1};
}
const foundationFinishes=Object.freeze({
    foundation:'stone',brickFoundation:'brick',whiteBrickFoundation:'white-brick',agedBrickFoundation:'aged-brick'
});
const foundationMaterials=Object.freeze({
    stone:{title:'Каменный фундамент',color:'#685c48',scale:.5,extension:'webp'},
    brick:{title:'Кирпичный фундамент',color:'#90462f',scale:.8,extension:'webp',relief:'large_red_bricks'},
    'white-brick':{title:'Фундамент из белёного кирпича',color:'#c7c3b8',scale:1,extension:'jpg'},
    'aged-brick':{title:'Фундамент из состаренного кирпича',color:'#9d6350',scale:.67,extension:'jpg'}
});
const floorMaterials=Object.freeze({
    'laminate-3':'Медовый ламинат',
    'laminate-8':'Тёмный ламинат',
    'laminate-4':'Серо-оливковый ламинат',
    'marble-2':'Серо-зелёный мрамор',
    'marble-4':'Кремовый мрамор',
    'marble-1':'Сиреневый мрамор',
    'marble-6':'Персиковый мрамор',
    ...Object.fromEntries(Object.entries(typeof decorFloors!=='undefined'?decorFloors:{}).map(([id,f])=>[decorFloorId(id),f.name]))
});
function foundationFinish(cell){
    return Object.hasOwn(foundationMaterials,cell.finish)?cell.finish:'stone';
}
// Building prices, per metre of wall or square metre of foundation and floor.
// Demolition gives back half; undo gives back everything.
const finishPrices=Object.freeze({stone:3,brick:4,'white-brick':4,'aged-brick':4});
const wallPrices=Object.freeze({stone:5,brick:6,'white-brick':6,'aged-brick':7});
const floorPrice=tool=>String(tool).startsWith('marble')?5:3;
const landscapePrices=Object.freeze({...Object.fromEntries(Object.entries(foundationFinishes).map(([tool,finish])=>[tool,finishPrices[finish]])),
    ...Object.fromEntries(Object.keys(floorMaterials).map(tool=>[tool,floorPrice(tool)])),dirtPath:4,boardPath:10,gravelPath:9,brickPath:18,logEdge:8,boardEdge:7,wovenEdge:5,cutEdge:12,path:12,tuft:4,cattail:8,meadow:8,rose:18,lavender:14,tulip:16,narcissus:14,anemone:15,ranunculus:20,willow:75,edge:6,unedge:2,clear:3,clearFlowers:3});
const fishStock={
    fish:{name:'Рыба',sale:12},perch:{name:'Окунь',sale:18},trout:{name:'Форель',sale:28},
    salmon:{name:'Сёмга',sale:32},catfish:{name:'Сом',sale:34},
    // Виды из мини-игры рыбалки (fishing-game.js).
    bream:{name:'Лещ',sale:20},carp:{name:'Карп',sale:26},pike:{name:'Щука',sale:30},zander:{name:'Судак',sale:30},roach:{name:'Плотва',sale:10},crucian:{name:'Карась',sale:14}
};
// Продукты фермы (farm.js) лежат в рюкзаке рядом с урожаем.
const farmGoods={egg:{name:'Яйцо',sale:6}};
// Gathered in the forest, not sown: eaten raw or sold.
const wildGoods={bilberry:{name:'Черника',sale:5,satiety:6},flowers:{name:'Полевые цветы',sale:3,satiety:0},
    apple:{name:'Яблоко',sale:4,satiety:8},pear:{name:'Груша',sale:5,satiety:8},
    // Грибы с «Грибной горы» (mushrooms.js): сырыми не едят, продают.
    porcini:{name:'Белый гриб',sale:14,satiety:0},boletus:{name:'Подосиновик',sale:10,satiety:0},chanterelle:{name:'Лисички',sale:4,satiety:0}};
// Сырыми можно съесть плоды и зелень, но не семена, грибы или яйца.
const freshFood={lettuce:7,tomato:8,carrot:9,cabbage:8,strawberry:7,raspberry:7,
    pepper:8,beet:8,cucumber:7,peas:7,watermelon:12};
const foodStock={...gardenCrops,...fishStock,...farmGoods,...wildGoods};
const cityMeals={
    cafe:[{name:'Омлет с томатом',price:12,gain:25},{name:'Тыквенный суп',price:16,gain:35},{name:'Овощное рагу',price:20,gain:45},
        {name:'Уха из окуня',price:22,gain:48},{name:'Жареные лисички',price:15,gain:31}],
    bakery:[{name:'Булочка',price:4,gain:8},{name:'Пирожок с яблоком',price:7,gain:15},{name:'Пирог с малиной',price:10,gain:22},
        {name:'Круассан',price:6,gain:12},{name:'Пицца',price:14,gain:30}],
    // Тележка в парке по сезонам (season-park.js). Глинтвейн детский: горячий ягодный морс.
    park:[{name:'Ягодный глинтвейн',price:5,gain:9},{name:'Какао',price:5,gain:9},{name:'Пряник',price:4,gain:8},{name:'Яблочный сок',price:4,gain:7},
        {name:'Булочка',price:4,gain:8},{name:'Мороженое',price:5,gain:9},{name:'Лимонад',price:4,gain:7},{name:'Чай с лимоном',price:4,gain:7}]
};
globalThis.cityMeals=cityMeals;   // меню кафе (venue-kitchen.js)
const kitchenRecipes={
    saladCooked:{name:'Овочевий салат',ingredients:{cucumber:1,tomato:1,lettuce:1},seconds:5,art:'kitchen-salad',color:0x619333,cold:true,level:1},
    compoteCooked:{name:'Компот з яблук і груш',ingredients:{apple:1,pear:1},seconds:6,art:'kitchen-bowl',color:0xc46723,pot:true,level:1},
    pancakesCooked:{name:'Млинці',ingredients:{wheat:1,egg:1},seconds:6,art:'kitchen-pan',color:0xe2a54b,level:2},
    dumplingsCooked:{name:'Вареники з капустою',ingredients:{wheat:1,cabbage:1},seconds:8,art:'kitchen-bowl',pot:true,color:0xffebbf,level:2},
    borschtCooked:{name:'Борщ',ingredients:{beet:1,cabbage:1,carrot:1},seconds:9,art:'kitchen-soup',pot:true,color:0x98122b,level:3},
    pizzaCooked:{name:'Піца з грибами',ingredients:{wheat:1,tomato:1,chanterelle:1},seconds:9,art:'kitchen-meal',color:0xea9734,level:3},
    pieCooked:{name:'Ягідний пиріг',ingredients:{wheat:1,egg:1,bilberry:1},seconds:10,art:'kitchen-meal',color:0xb46530,level:4},

    omeletCooked:{name:'Омлет с томатом',ingredients:{egg:2,tomato:1},seconds:5,art:'kitchen-eggs',color:0xffca44},
    stewCooked:{name:'Овощное рагу',ingredients:{carrot:1,tomato:1,cabbage:1},seconds:8,art:'kitchen-salad',color:0xd05b24},
    fishSoupCooked:{name:'Уха из окуня',ingredients:{perch:1,carrot:1},seconds:9,art:'kitchen-soup',color:0xe89d42,pot:true},
    pumpkinCooked:{name:'Тыквенный суп',ingredients:{pumpkin:1,carrot:1},seconds:8,art:'kitchen-soup',color:0xff8d17,pot:true},
    mushroomCooked:{name:'Жареные лисички',ingredients:{chanterelle:2},seconds:6,art:'kitchen-pan',color:0xd99434},
    jamCooked:{name:'Малиновое варенье',ingredients:{raspberry:2},seconds:8,art:'kitchen-bowl',color:0xac163b,pot:true}
};
for(const dish of Object.values(kitchenRecipes)){
    dish.sale=8+Object.entries(dish.ingredients).reduce((sum,[id,n])=>sum+n*foodStock[id].sale,0);
}
for(const [id,spec] of Object.entries(fishStock)){
    const name={fish:'Приготовленная рыба',perch:'Запечённый окунь',trout:'Запечённая форель',salmon:'Жареная сёмга',catfish:'Жареный сом',bream:'Жареный лещ',carp:'Запечённый карп',pike:'Котлеты из щуки',zander:'Жареный судак',roach:'Жареная плотва',crucian:'Карась в сметане'}[id];
    kitchenRecipes[id+'Cooked']={name,sale:spec.sale+8,ingredients:{[id]:1},seconds:7,art:'kitchen-salmon',color:0xe18c46,fish:true};
}
Object.assign(foodStock,kitchenRecipes);
const gardenTasks={
    dug:{label:'Вскопай клетку',bonus:10},
    sown:{label:'Посади овощи',bonus:15},
    picked:{label:'Собери урожай',bonus:25}
};
const gardenContract={cells:3,pay:globalThis.GameBalance?.jobs?.gardenContract??48};
function emptyFishStock(suffix=''){
    return Object.fromEntries(Object.keys(fishStock).map(id=>[id+suffix,0]));
}
const startingCoins=300;
// Брёвна от срубленных деревьев можно продать через телефон.
const logSale=4;
const handTools={
    spade:{name:'Лопата',price:12,use:'Вскопать землю'},
    rod:{name:'Удочка',price:16,use:'Рыбачить'},
    axe:{name:'Топор',price:18,use:'Рубить дерево'}
};
function forestEarth(world,{district=false,job=null}={}){
    const family={coins:startingCoins,starterBudget:true,buildBudget:true,workStart:null,xp:0,dug:0,sown:0,picked:0,harvest:Object.fromEntries([...Object.keys(gardenCrops),...Object.keys(farmGoods),...Object.keys(wildGoods)].map(id=>[id,0]))};
    family.tools={spade:false,rod:false,axe:false};
    const felled=new Set(),forest=new Map(),piles=new Map();
    let settling=null;
    // Монеты, еда, ягоды и рыба меняют числа на экране, но не землю и не дом. Счётчик landRevision их
    // не замечает: раньше из-за каждой ягоды заново строились дом, трава и карта тропинок (рывок до 80 мс).
    let purseEdits=0;
    const goodsChanged=()=>{purseEdits++;revision++;};
    function buyTool(id){
        if(!Object.hasOwn(handTools,id)||family.tools[id]||family.coins<handTools[id].price)return false;
        family.coins-=handTools[id].price;family.tools[id]=true;
        if(!save()){family.coins+=handTools[id].price;family.tools[id]=false;return false;}
        revision++;return true;
    }
    function pileAt(x,z){
        const pile=piles.get(Math.round(x)+','+Math.round(z));
        return pile&&pile!==settling?.pile?pile:null;
    }
    function settleLogs(dt){
        if(settling&&(settling.left-=dt)<=0){settling=null;revision++;}
    }
    function collectLogs(x,z){
        const pile=pileAt(x,z);
        if(!pile)return false;
        const key=pile.x+','+pile.z;
        // «Рубка дерева»: иногда в куче лишнее бревно.
        const logs=3+(globalThis.Skills?.lucky('wood')?1:0);
        piles.delete(key);family.logs+=logs;
        if(!save()){family.logs-=logs;piles.set(key,pile);return false;}
        globalThis.Skills?.addXp('wood',3);
        if(logs>3)globalThis.Skills?.cheer('🍀 Лишнее бревно!');
        revision++;return true;
    }
    // Брёвна на поделку (мастерская, wood-shop.js): списать всё сразу или ничего.
    function spendLogs(n){
        if(!Number.isSafeInteger(n)||n<1||family.logs<n)return false;
        family.logs-=n;
        if(!save()){family.logs+=n;return false;}
        revision++;return true;
    }
    for(const [x,z,type] of world.plants)if(type.startsWith('forest_'))forest.set(x+','+z,type);
    function treeAt(x,z){
        const key=x+','+z;
        if(landscape.get(key)?.type==='willow')return 'willow';
        if(felled.has(key))return null;
        return forest.get(key)||wildTree(x,z);
    }
    function wildTree(x,z){
        const p=world.frontier?.propAt(x,z);
        return p&&p.kind!==4?p.type:null;
    }
    function fellTree(x,z,type,yaw=0){
        if(!family.tools.axe||!type||treeAt(x,z)!==type||piles.has(x+','+z))return false;
        const key=x+','+z,willow=landscape.get(key);
        if(type==='willow')landscape.delete(key);else felled.add(key);
        const pile={x,z,yaw};piles.set(key,pile);
        if(!save()){
            if(type==='willow')landscape.set(key,willow);else felled.delete(key);
            piles.delete(key);return false;
        }
        settling={pile,left:.76};revision++;return true;
    }
    family.logs=0;
    family.fishUsed=emptyFishStock();
    family.cooked=Object.fromEntries(Object.keys(kitchenRecipes).map(id=>[id,0]));
    family.satiety={resident:45,mark:45,lina:45,ilya:45,elina:45,girl:45};
    family.mealTime={resident:0,mark:0,lina:0,ilya:0,elina:0,girl:0};
    // Короткая запись отдельно от большого сохранения участка. Время еды
    // меняется только при настоящем перекусе, за ним следят задания.
    const clocks=new Map(),clockKey=hero=>'riverside.walk.needs.v1.'+hero;
    function needs(hero){
        if(!clocks.has(hero)){
            let saved;
            try{saved=JSON.parse(localStorage.getItem(clockKey(hero)));}catch{}
            const read=(v,initial,max=100)=>Number.isFinite(v)?clamp(v,0,max):initial;
            clocks.set(hero,{
                elapsed:saved&&saved.meal===family.mealTime[hero]?read(saved.elapsed,0,6000):0,
                toilet:read(saved?.toilet,72),clean:read(saved?.clean,84),
                soiled:saved?.soiled==='pee'||saved?.soiled==='poo'?saved.soiled:null
            });
        }
        return clocks.get(hero);
    }
    function saveNeeds(hero){
        try{localStorage.setItem(clockKey(hero),JSON.stringify({...needs(hero),meal:family.mealTime[hero]}));}catch{}
    }
    // Единица сытости уходит за минуту игры: от полной до «хочу есть» 70 минут.
    function satiety(hero){
        return Math.max(0,family.satiety[hero]-Math.floor(needs(hero).elapsed/60));
    }
    // Любой перекус поднимает хотя бы до 50: поел — и минут двадцать есть не просит,
    // даже если был очень голоден и съел одну морковку.
    const fed=(before,gain)=>Math.min(100,Math.max(50,before+gain));
    function nutrition(id){
        if(!Object.hasOwn(foodStock,id))return 0;
        if(Object.hasOwn(fishStock,id))return 5;
        // Сложное блюдо сытнее: каждый следующий уровень рецепта даёт ещё 8.
        if(Object.hasOwn(family.cooked,id))return Math.round(globalThis.Skills?.bonus('cooking')??25)+8*((kitchenRecipes[id].level||1)-1);
        return wildGoods[id]?.satiety??freshFood[id]??0;
    }
    function snack(){
        return [...Object.keys(family.cooked),...Object.keys(wildGoods),...Object.keys(freshFood),
            ...Object.keys(fishStock)].find(id=>nutrition(id)>0&&quantity(id)>0);
    }
    const catchPrefix='riverside.walk.inventory.';
    let catches=emptyFishStock();
    function refreshCatches(){
        const totals=emptyFishStock();
        try{
            for(let i=0;i<localStorage.length;i++){
                const key=localStorage.key(i);
                if(!key?.startsWith(catchPrefix))continue;
                let record;
                try{record=JSON.parse(localStorage.getItem(key));}catch{continue;}
                if(record && Object.hasOwn(totals,record.item)&&Number.isSafeInteger(record.quantity)&&record.quantity>0)
                    totals[record.item]+=record.quantity;
            }
            if(!localStorage.getItem(catchPrefix+'legacy')){
                const old=Number(localStorage.getItem('riverside.walk.catch'));
                if(Number.isSafeInteger(old)&&old>0)totals.fish+=old;
            }
        }catch{return;}
        catches=totals;
    }
    refreshCatches();
    globalThis.addEventListener?.('storage',e=>{
        if(e.key===null||e.key.startsWith(catchPrefix)){refreshCatches();goodsChanged();}
    });
    function recordCatch(id){
        if(!family.tools.rod||!Object.hasOwn(fishStock,id))return false;
        const token=globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random();
        try{localStorage.setItem(catchPrefix+token,JSON.stringify({item:id,quantity:1,owner:ResidentChoice.selected}));}
        catch{return false;}
        catches[id]++;goodsChanged();return true;
    }
    // Покупка у другого игрока (лавки land.js): вещь просто появляется в рюкзаке.
    function receive(id,n=1){
        if(!(n>0)||!Number.isSafeInteger(n))return false;
        if(Object.hasOwn(fishStock,id)){
            const back=Math.min(n,family.fishUsed[id]);family.fishUsed[id]-=back;
            if(n>back){
                try{localStorage.setItem(catchPrefix+(globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random()),JSON.stringify({item:id,quantity:n-back,owner:ResidentChoice.selected}));}
                catch{family.fishUsed[id]+=back;return false;}
                catches[id]+=n-back;
            }
        }else if(Object.hasOwn(family.cooked,id))family.cooked[id]+=n;
        else if(Object.hasOwn(family.harvest,id))family.harvest[id]+=n;
        else return false;
        save();goodsChanged();return true;
    }
    function gather(id,n){
        if(!Object.hasOwn(wildGoods,id)||!(n>0))return false;
        family.harvest[id]+=n;
        if(!save()){family.harvest[id]-=n;return false;}
        goodsChanged();return true;
    }
    // Отдать урожай, ягоды или яйца без монет (обмен на рынке, market.js).
    function give(id,n){
        if(!Object.hasOwn(family.harvest,id)||!Number.isSafeInteger(n)||n<1||family.harvest[id]<n)return false;
        family.harvest[id]-=n;
        if(!save()){family.harvest[id]+=n;return false;}
        goodsChanged();return true;
    }
    function quantity(id){
        if(Object.hasOwn(handTools,id))return Number(family.tools[id]);
        if(id==='log')return family.logs;
        if(Object.hasOwn(fishStock,id))return Math.max(0,catches[id]-family.fishUsed[id]);
        return family.harvest[id]??family.cooked[id]??0;
    }
    // Use the exact recipe selected before the walk. Commit all ingredients
    // and portions together, only after cooking has finished.
    function canCook(id){
        return Object.hasOwn(kitchenRecipes,id)&&(globalThis.Skills?.level?.("cooking")??1)>=(kitchenRecipes[id].level||1)&&
            Object.entries(kitchenRecipes[id].ingredients).every(([key,n])=>quantity(key)>=n);
    }
    function cook(id,hero){
        if(!Object.hasOwn(family.satiety,hero)||!canCook(id))return false;
        const portions=globalThis.Skills?.lucky('cooking')?2:1;
        const ingredients=Object.entries(kitchenRecipes[id].ingredients);
        function apply(sign){
            for(const [key,n] of ingredients){
                if(Object.hasOwn(fishStock,key))family.fishUsed[key]+=n*sign;
                else family.harvest[key]-=n*sign;
            }
            family.cooked[id]+=portions*sign;
        }
        apply(1);
        if(!save()){apply(-1);return false;}
        goodsChanged();
        globalThis.Skills?.addXp('cooking',6);
        if(portions>1)globalThis.Skills?.cheer('🍀 Двойная порция!');
        return true;
    }
    // The depot belongs to the same save as inventory and cash. Decay is lazy,
    // so a closed tab needs neither timers nor a catch-up simulation.
    family.depot={};
    const localRecipes={
        cafe:['omeletCooked','pumpkinCooked','stewCooked','fishSoupCooked','mushroomCooked'],
        bakery:[{wheat:1},{wheat:1,apple:1},{wheat:1,raspberry:1},{wheat:1},{wheat:1,tomato:1}],
        park:[{raspberry:1,apple:1},{bilberry:1},{wheat:1},{apple:2},{wheat:1},{strawberry:1},{apple:1},{raspberry:1}]
    };
    const goods=['log',...Object.keys(foodStock).filter(id=>!kitchenRecipes[id]?.level)];
    function supply(id,now=Date.now()){
        const entry=family.depot[id];
        if(!entry)return 0;
        return Math.max(0,entry.n-Math.floor(Math.max(0,now-entry.time)/600000));
    }
    function adjustStock(id,delta){
        const now=Date.now(),n=supply(id,now);
        const time=n?now-(now-family.depot[id].time)%600000:now;
        family.depot={...family.depot,[id]:{n:Math.min(99,n+delta),time}};
    }
    function quote(id){
        if(!goods.includes(id))return null;
        const n=supply(id),target=id==='log'?6:3;
        const need=Math.max(0,target-n),base=salePrice(id);
        const premium=need?Math.ceil(base*.25*need/target):0;
        const buyer=id==='log'?'Стройка':['wheat','apple','raspberry'].includes(id)?'Пекарня':
            Object.hasOwn(fishStock,id)||Object.hasOwn(kitchenRecipes,id)||['egg','tomato','carrot','cabbage','pumpkin','chanterelle'].includes(id)?'Кафе':'Магазин';
        return {id,name:id==='log'?'Бревно':foodStock[id].name,buyer,n,need,price:base+premium,premium};
    }
    // Одна цена товара (21.12): телефон платит столько же, сколько заказ города у прилавка.
    // Если городу товара не хватает, доплата за дефицит идёт и при продаже через телефон.
    function sellPrice(id){const q=quote(id);return q?q.price:salePrice(id);}
    function orders(){
        return goods.map(quote).filter(q=>q.need).sort((a,b)=>
            Number(quantity(b.id)>0)-Number(quantity(a.id)>0)||b.premium-a.premium);
    }
    function timberPrice(){return Math.max(12,18-supply('log'));}
    function buyTimber(expected){
        const price=timberPrice();
        if(price!==expected||!supply('log'))return false;
        const before=family.depot;
        adjustStock('log',-1);family.logs++;
        if(pay(price))return true;
        family.logs--;family.depot=before;return false;
    }
    function mealOffer(style,index){
        const meal=cityMeals[style]?.[index];
        if(!meal)return null;
        const recipe=localRecipes[style]?.[index];
        if(!recipe)return {...meal,used:null};   // рынок (market.js) готовит не из запасов города
        const ready=typeof recipe==='string'&&supply(recipe)>0;
        const ingredients=typeof recipe==='string'?kitchenRecipes[recipe].ingredients:recipe;
        const used=ready?{[recipe]:1}:ingredients&&Object.entries(ingredients).every(([id,n])=>supply(id)>=n)?ingredients:null;
        return {...meal,used,price:used?Math.round(meal.price*.75):meal.price};
    }
    // Продажа сразу нескольких штук (22.12): сумма ровно та же, что если продавать по одной, —
    // цена так же понемногу падает, доплата за дефицит кончается, когда город получил своё.
    function saleTotal(id,count=1){
        const q=quote(id);
        if(!q)return count*salePrice(id);
        const target=id==='log'?6:3;let total=0;
        for(let i=0;i<count;i++){
            const base=salePrice(id,i),need=Math.max(0,target-q.n-i);
            total+=base+(need?Math.ceil(base*.25*need/target):0);
        }
        return total;
    }
    function sellMany(id,count,hero,expected=saleTotal(id,count)){
        const log=id==='log';
        if(!Number.isInteger(count)||count<1||quantity(id)<count||saleTotal(id,count)!==expected)return false;
        if(!log&&(!Object.hasOwn(foodStock,id)||!Object.hasOwn(family.satiety,hero)))return false;
        return takeSale(id,count,expected);
    }
    // Одна запись на всю продажу: либо проданы все штуки, либо ничего не изменилось.
    function takeSale(id,count,income){
        const log=id==='log',raw=Object.hasOwn(fishStock,id);
        const stack=raw?family.fishUsed:Object.hasOwn(family.cooked,id)?family.cooked:family.harvest;
        const depot=family.depot,coins=family.coins,before=log?family.logs:stack[id];
        const put=n=>{if(log)family.logs=n;else stack[id]=n;};
        adjustStock(id,count);put(before+(raw?count:-count));family.coins+=income;
        if(!save()){family.depot=depot;put(before);family.coins=coins;return false;}
        globalThis.Economy?.sold(id,count);
        globalThis.Skills?.addXp('trade',(log?1:2)*count);
        goodsChanged();return true;
    }
    function deliver(id,hero,expected,count=1){
        const q=quote(id);
        return !!q&&q.n+count<=99&&sellMany(id,count,hero,expected);
    }

    function useFood(id,action,hero,localPrice){
        if(action==='cook')return Object.hasOwn(fishStock,id)&&cook(id+'Cooked',hero);
        if(id==='log')return action==='sell'&&family.logs>0&&takeSale(id,1,localPrice??salePrice(id));
        if(!Object.hasOwn(foodStock,id)||!Object.hasOwn(family.satiety,hero)||quantity(id)<1)return false;
        if(action==='sell')return takeSale(id,1,localPrice??salePrice(id));
        if(action!=='eat'||!nutrition(id)||satiety(hero)>=100)return false;
        const raw=Object.hasOwn(fishStock,id),ready=Object.hasOwn(family.cooked,id);
        const stack=raw?family.fishUsed:ready?family.cooked:family.harvest;
        const before=stack[id],full=family.satiety[hero],time=family.mealTime[hero];
        stack[id]+=raw?1:-1;
        family.satiety[hero]=fed(satiety(hero),nutrition(id));
        family.mealTime[hero]=Math.max(time+1,Date.now());
        if(!save()){
            stack[id]=before;family.satiety[hero]=full;family.mealTime[hero]=time;
            return false;
        }
        needs(hero).elapsed=0;
        saveNeeds(hero);
        goodsChanged();return true;
    }
    const cols=2*(world.width-1)+1,rows=2*(world.depth-1)+1;
    const left=world.x-.5,top=world.z-.5,delta=new Float32Array(cols*rows);
    const changed=new Set(),beds=new Map(),landscape=new Map(),walls=new Map(),storage=job?.key||'riverside.walk.earth.v1';
    const water=riverLevel+.17;
    const grades=new Float32Array(cols*rows),graded=new Set();
    const scraped=new Set();   // клетки «x,z», где лопата трактора сдвигала землю (там голая земля)
    // Удельная масса рыхлого грунта в кг/м³. Пустая ячейка не требует записи.
    const bulk=new Map();
    const densityOf=k=>bulk.get(k)??1440;
    function mixDensity(a,va,b,vb){return va>0?(a*va+b*vb)/(va+vb):b;}
    function validDensity(v){return Number.isFinite(v)&&v>=1000&&v<=2300?v:1440;}
    const loose=new Float32Array(cols*rows);   // рыхлая (насыпная) земля поверх плотной, м — её сдвинула техника
    // 14.12.2026: сколько земли техника сдвинула в каждой точке сетки 0,5 м (м, сумма). Трава сходит
    // не от касания, а только там, где ковш правда срезал дёрн (>~3 см) или насыпал заметный слой.
    const disturb=new Float32Array(cols*rows);
    const BARE={paint:.012,grass:.045,loose:.03};
    const rocks=new Set(world.plants.filter(p=>p[2]==='wild_rock').map(p=>p[0]+','+p[1]));
    let pending=null,hole=null,revision=0,terrainRevision=0;
    const buildingChecks={};
    const blockedEdge='Спочатку перестав сходи або поручні.';
    const blockedFloor='Спочатку прибери меблі, сходи або поручні з цієї ділянки.';
    const rutDepth=new Map(),rutPending=new Map(),rutShear=new Map();let rutDirty=false,lastRutChange=null;
    // Время в игровых минутах (TownLife): колея затягивается за 1 игровые сутки, ямы и кучи
    // от техники — за 3. born — когда клетку тронули в последний раз, at — когда её уже «затянули» до.
    // Клетки без born получают его при первом healRuts (так и старые сохранения начинают зарастать).
    const RUT_SPAN=1440,PIT_SPAN=3*1440;
    const rutBorn=new Map(),pitRest=new Map(),pitBorn=new Map();
    const wild=world.frontier?.ruts;
    const pit=district&&typeof quarryDevelopment==='function'?world.frontier?.openPit?.():null;
    pit?.onChange(()=>revision++);  // wake parked suspension after the support changes
    const permits=new Set(),permitPrice=50;
    let plots=null,ownPlots=null,namespace='';
    function bindPlots(h){
        plots=h;
        const refresh=()=>{
            ownPlots=h.mine;
            namespace=JSON.stringify([h.room,h.server&&typeof Account!=='undefined'?Account.id:'local'])+'|';
            freeCache.fill(0);clearance.clear();
        };
        refresh();h.onChange(refresh);
    }
    function lotAt(x,z){
        return plots.lots.find(l=>x>=l.x0-.5&&x<l.x1+.5&&z>=l.z0-.5&&z<l.z1+.5);
    }
    // Разрешение даёт право двигать грунт техникой. Права на стройку не меняются.
    function access(x,z){
        if(!plots)return 'ok';
        if(!plots.loaded)return 'loading';
        const l=lotAt(x,z);
        if(!l)return !job&&typeof quarryDiggable==='function'&&quarryDiggable(x,z)?'ok':'outside';
        if(plots.ownerOf(l.id))return 'taken';
        return ownPlots.has(l.id)||permits.has(namespace+l.id)?'ok':'permit';
    }
    function offer(x,z){
        const status=access(x,z),lot=plots&&lotAt(x,z);
        if(status==='permit'&&!terrainFree(x,z))return {status:'blocked'};
        return {status,lot,price:permitPrice};
    }
    async function buyPermit(x,z,id,confirmed=()=>true){
        const h=plots,scope=namespace;
        if(!h||!id||lotAt(x,z)?.id!==id)return false;
        if(h.server)try{await h.load();}catch{return false;}
        if(!confirmed()||plots!==h||scope!==namespace||offer(x,z).status!=='permit')return false;
        const key=scope+id;
        permits.add(key);
        if(pay(permitPrice))return true;
        permits.delete(key);return false;
    }
    const outside=(x,z)=>wild&&!world.frontier.home(x,z);
    const tyreHistory=typeof createTrackHistory==='function'?createTrackHistory():null;
    function coords(i){return {x:left+(i%cols)*.5,z:top+Math.floor(i/cols)*.5};}
    function offset(x,z,samples=delta){
        const u=clamp(x-left,0,world.width-1.0001),v=clamp(z-top,0,world.depth-1.0001);
        const col=Math.floor(u),row=Math.floor(v),k=(2*row+1)*cols+2*col+1;
        const a=2*(u-col)-1,b=2*(v-row)-1,ax=Math.abs(a),az=Math.abs(b);
        const dx=Math.sign(a),dz=Math.sign(b)*cols;
        const corner=samples[k+dx+dz],middle=samples[k+(ax>=az?dx:dz)];
        return (1-Math.max(ax,az))*samples[k]+Math.abs(ax-az)*middle+Math.min(ax,az)*corner;
    }
    function gradeOffset(x,z){return graded.size?offset(x,z,grades):0;}
    let lastSave=null;
    // Клетки и стены из сохранения, которые в этом мире поставить нельзя (усадьба в районе ещё не
    // построена). Это не «снёс игрок»: net.js по ним ничего в общем доме не удаляет (22.12.2026).
    const unfit=new Set();
    // Один снимок для баланса и кассового отчёта. До успешной записи
    // наблюдатель не видит ни пробных списаний, ни их откатов.
    let wallet=null;
    function save(){
        rutCommit();
        try{
            // A tab left open on an older balance must never write it back over
            // a later purchase or claim made by another member of the family.
            if((localStorage.getItem(storage)??null)!==lastSave){
                // Игру открыли в другой вкладке: эта засыпает (progress.js), а не перезагружает
                // себя. 22.12: две вкладки перезагружали друг друга 5 раз в минуту.
                if(globalThis.Progress?.lostTab())return false;
                globalThis.location?.reload();return false;
            }
            const receipt=wallet?.preview();
            const state={family:receipt?{...family,wallet:receipt}:family,projects:[...projects.values()],shift:job?.state,permits:[...permits],excavation:wild?.packDigs?.(),piles:[...piles.values()],felled:[...felled],landscape:[...landscape.values()],walls:[...walls.values()],unfit:unfit.size?[...unfit]:undefined,beds:[...beds.values()].filter(b=>!b.remote),grades:Array.from(graded,k=>[k,grades[k]]),scraped:[...scraped],bare:Array.from(graded,k=>disturb[k]>.004?[k,+Math.min(49,disturb[k]).toFixed(3)]:null).filter(Boolean),ruts:[...rutDepth],rutBorn:[...rutBorn].map(([k,b])=>[k,+b[0].toFixed(1),+b[1].toFixed(1)]),pits:[...pitRest].map(([k,v])=>{const b=pitBorn.get(k);return b?[k,v,+b[0].toFixed(1),+b[1].toFixed(1)]:[k,v];}),wildRuts:wild?.pack(),loose:Array.from(graded,k=>loose[k]>0?[k,loose[k]]:null).filter(Boolean),bulk:[...bulk].filter(([k])=>loose[k]>0),settling:[...active],cells:Array.from(changed,k=>[k,delta[k]]),grid:[left,top,cols],pending};
            if(pit)state.quarry=pit.pack();
            const tyres=tyreHistory?.pack();
            // Деталь на примерке в гараже (garage.js) не сохраняется: на время записи машина как до примерки.
            const back=globalThis.carGarage?.hideTrial?.();
            let next,spare;try{next=JSON.stringify(tyres?.length?{...state,tyres}:state);if(!job)spare=JSON.stringify(newCars(family.cars));}finally{back?.();}
            try{localStorage.setItem(storage,next);}
            catch(err){
                // Detailed tread is expendable if this browser is out of space.
                if(!tyres?.length)throw err;
                const restore=globalThis.carGarage?.hideTrial?.();
                try{next=JSON.stringify(state);}finally{restore?.();}
                localStorage.setItem(storage,next);
            }
            lastSave=next;
            // Не поместилась — не страшно: сам участок уже записан, попробуем при следующей записи.
            if(spare&&spare!=='{}')try{if(localStorage.getItem(newCarStore)!==spare)localStorage.setItem(newCarStore,spare);}catch{}
            if(receipt){family.wallet=receipt;wallet.accept(receipt);}
            job?.publish();return true;
        }catch{return false;}
    }
    // One entry per completed gesture. Keep only the cells it changed.
    // An entry may touch several stores at once (a room is foundation, floor and walls);
    // a hook part runs code of its own, such as sliding furniture with a moved wall.
    const undoStack=[],redoStack=[];
    // Опыт «Стройки» даём один раз: построил → отменил → построил снова раньше качало навык бесплатно (22.12.2026).
    let undoneCost=0;
    function buildXp(cost){
        const fresh=cost-undoneCost;
        undoneCost=Math.max(0,undoneCost-Math.max(0,cost));
        if(cost>0&&fresh>0)globalThis.Skills?.addXp('build',Math.max(1,Math.round(fresh/3)));
    }
    function rememberParts(parts,cost,tool,checks={}){
        undoStack.push({parts,cost,tool,...checks});
        if(undoStack.length>40)undoStack.shift();
        redoStack.length=0;
    }
    function rememberBuild(target,edits,cost,tool){rememberParts([{target,edits}],cost,tool);}
    const bedConflict='Здесь грядка. Выбери свободное место рядом.';
    const foreignLand='🔒 Часть выделения на чужой земле.';
    // На полуметровой сетке высота на границе общая для двух или четырёх клеток.
    // Проверка строительства не зависит от разрешений на работу ковшом.
    function gradeConflict(x,z,checkBeds=false){
        const owns=globalThis.landOwns;
        if(!owns&&!(checkBeds&&beds.size))return null;
        for(let j=Math.ceil(z-.5);j<=z+.5;j++)for(let i=Math.ceil(x-.5);i<=x+.5;i++){
            if(owns&&!owns(i,j))return foreignLand;
            if(checkBeds&&beds.has(i+','+j))return 'Изменение затронет землю под грядкой.';
        }
        return null;
    }
    function replayBuild(redo=false){
        const from=redo?redoStack:undoStack,to=redo?undoStack:redoStack;
        // Вещь уже убрали или изменили с другого устройства — такую запись пропускаем.
        while(from.at(-1)?.stale?.(redo))from.pop();
        const action=from.at(-1);
        if(!action)return {reason:'История пуста.'};
        const blocked=action.reason?.(redo);
        if(blocked)return {reason:blocked};
        if(action.canReplay&&!action.canReplay())return {reason:'Проверь права на участок и предметы на стене.'};
        const {parts,cost,tool}=action;
        const source=redo?1:2,destination=redo?2:1;
        const refund=redo?-cost:cost;
        if(family.coins+refund<0)return {reason:(redo?'Для повтора':'Для отмены')+' нужно ₵ '+(-refund)+'.'};
        const moves=parts.some(p=>p.hook);
        for(const {target,edits} of parts){
            if(!edits)continue;
            // a door or window would lose its wall (a moved wall takes them along instead)
            if(target===walls&&!moves&&edits.some(change=>!change[destination]&&globalThis.wallOpenings?.has(change[0])))
                return {reason:'Сначала убери дверь или окно с этой стены.'};
            if(target===walls&&!moves&&buildingChecks.hungOn?.(edits.filter(c=>!c[destination]).map(c=>c[0])))
                return {reason:'Сначала убери вещь с этой стены.'};
            // Furniture has its own history. A later purchase must not lose
            // its support or become embedded in a rebuilt wall on undo/redo.
            if(!moves&&target===landscape&&buildingChecks.onCells){
                const removed=edits.filter(c=>c[source]?.type==='foundation'&&c[destination]?.type!=='foundation').map(c=>c[source]);
                if(removed.length&&buildingChecks.onCells(removed))return {reason:blockedFloor};
                if(edits.some(c=>c[source]?.type!=='foundation'&&c[destination]?.type==='foundation'&&
                    buildingChecks.blocksTile(c[destination].x,c[destination].z)))return {reason:blockedEdge};
            }
            if(!moves&&target===walls&&edits.some(c=>!c[source]&&c[destination]&&buildingChecks.blocksWall?.(c[destination])))
                return {reason:blockedEdge};
            for(const change of edits){
                const key=change[0];
                const current=target===grades?grades[key]:target.get(key);
                const owns=globalThis.landOwns,v=change[1]||change[2];
                if(owns&&target===landscape&&!owns(v.x,v.z))return {reason:foreignLand};
                if(owns&&target===walls&&!owns(v.x,v.z)&&
                    !(v.axis==='x'?owns(v.x,v.z-1):owns(v.x-1,v.z)))return {reason:foreignLand};
                if(target===landscape&&change[destination]&&beds.has(key))return {reason:bedConflict};
                if(!sameValue(current,change[source])||
                    (target===landscape&&change[destination]&&piles.has(key)))
                    return {reason:'Участок изменился после стройки.'};
                if(target===grades){
                    const {x,z}=coords(key);
                    const reason=gradeConflict(x,z,true);
                    if(reason)return {reason};
                    if((parts.length===1||tool==='level-land')&&!gradeable(x,z))return {reason:'На участке уже есть объекты.'};
                }
            }
        }
        function apply(column){
            for(const {target,edits,hook} of parts){
                if(hook){hook(column===2);continue;}
                for(const change of edits){
                    const key=change[0],value=change[column];
                    if(target===grades){
                        grades[key]=value;
                        if(value)graded.add(key);else {graded.delete(key);restoredSoil.add(key);}
                    }else if(value)target.set(key,value);
                    else target.delete(key);
                }
            }
        }
        apply(destination);family.coins+=refund;
        if(!save()){
            apply(source);family.coins-=refund;
            return {reason:'Не удалось сохранить изменение.'};
        }
        from.pop();to.push(action);
        if(cost>0&&tool!=='furniture'&&!tool?.startsWith('decor'))undoneCost=Math.max(0,undoneCost+(redo?-cost:cost));
        if(parts.some(p=>p.target===grades))terrainRevision++;
        revision++;
        return {tool,count:parts.reduce((n,p)=>n+(p.edits?.length||0),0),refund};
    }
    // Stored blocks and walls are replaced, never edited in place, except for paint
    // (decor.js writes cover and floorTint into them). Compare by content so that
    // undo still works after a wall was painted.
    function sameValue(a,b){
        if((a??null)===(b??null))return true;
        if(!a||!b||typeof a!=='object')return false;
        const strip=v=>{const {cover,floorTint,...rest}=v;return JSON.stringify(rest);};
        return strip(a)===strip(b);
    }
    function cellValue(cell){
        if(cell?.type!=='foundation')return 0;
        return finishPrices[foundationFinish(cell)]+(Object.hasOwn(floorMaterials,cell.floor)?floorPrice(cell.floor):0);
    }
    function wallValue(w){return w?wallPrices[w.material]??0:0;}
    // Only what was bought gives money back: houses built while building was free do not.
    function refundCell(cell){return cell?.paid?cellValue(cell)/2:0;}
    function refundWall(w){return w?.paid?wallValue(w)/2:0;}
    // Spending outside the build tools (furniture, paint). A negative amount is a refund.
    // The meal is eaten here. No inventory change or cooking quest credit.
    function orderMeal(style,index,hero,expected){
        if(!Object.hasOwn(cityMeals,style)||!Number.isInteger(index)||!Object.hasOwn(family.satiety,hero))return false;
        const meal=mealOffer(style,index),now=satiety(hero);
        if(!meal||now>=100||(expected!==undefined&&expected!==meal.price))return false;
        const beforeDepot=family.depot;
        for(const [id,n] of Object.entries(meal.used||{}))adjustStock(id,-n);
        const previous=family.satiety[hero],time=family.mealTime[hero];
        family.satiety[hero]=fed(now,meal.gain);
        family.mealTime[hero]=Math.max(time+1,Date.now());
        if(pay(meal.price)){
            needs(hero).elapsed=0;
            saveNeeds(hero);
            return true;
        }
        family.depot=beforeDepot;family.satiety[hero]=previous;family.mealTime[hero]=time;
        return false;
    }
    // Стройка и мебель не тратят последние 30 ₵, пока не куплены лопата, удочка и топор:
    // иначе ребёнок застрянет без денег на инструменты (было 11.12.2026).
    function buildKeep(){
        const t=family.tools||{};
        return t.spade&&t.rod&&t.axe?0:(globalThis.GameBalance?.keepCoins??30);
    }
    function buildShort(cost){return cost>0?Math.max(0,cost+buildKeep()-family.coins):0;}
    function buildReason(cost){
        const keep=buildKeep(),short=buildShort(cost);
        return keep&&family.coins>=cost?'Последние ₵ '+keep+' — на инструменты. Не хватает ₵ '+short+'.':'Не хватает ₵ '+short+'.';
    }
    function payBuild(amount){return buildShort(amount)>0?false:pay(amount);}
    // Сколько монет можно потратить на стройку: без последних 30 ₵ на инструменты.
    function buildPurse(){return Math.max(0,family.coins-buildKeep());}
    function pay(amount,land=amount>0){
        if(!Number.isSafeInteger(amount)||family.coins<amount||!Number.isSafeInteger(family.coins-amount))return false;
        family.coins-=amount;
        if(!save()){family.coins+=amount;return false;}
        // Покупка может сразу поставить что-то на землю (курятник, забор), заработок — нет.
        // Продажа мебели из дома тоже меняет дом: furniture.js передаёт land=true.
        if(land)revision++;else goodsChanged();
        return true;
    }
    function level(){return 1+Math.floor(family.xp/50);}
    function recordTask(key,xp){
        family[key]++;
        family.xp+=xp+(family[key]===1?gardenTasks[key].bonus:0);
        if(key==='picked'&&family.picked%3===0)family.xp+=15;
    }
    function workProgress(){
        // Считается и вскопанное, и собранное: когда все грядки заняты, копать негде, а заказ всё равно выполним.
        if(family.workStart===null)return 0;
        const picked=Number.isSafeInteger(family.workPicked)?Math.max(0,family.picked-family.workPicked):0;
        return Math.min(gardenContract.cells,family.dug-family.workStart+picked);
    }
    function takeWork(){
        if(family.workStart!==null)return false;
        family.workStart=family.dug;family.workPicked=family.picked;
        if(!save()){family.workStart=null;return false;}
        revision++;return true;
    }
    // Полная награда — несколько раз в день, дальше меньше (GameBalance.daily). День — по
    // часам планшета, счёт хранится в семье вместе с монетами.
    const today=()=>{const d=new Date();return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();};
    function dailyPay(key,amount){
        const rule=globalThis.GameBalance?.daily?.[key];
        if(!rule||(family.paid?.day===today()?family.paid[key]||0:0)<rule.full)return amount;
        return rule.after<1?Math.round(amount*rule.after):Math.min(amount,rule.after);
    }
    // Записать награду в счёт дня. Возвращает отмену на случай, если монеты не сохранились.
    function countPay(key){
        const before=family.paid,day=today();
        const old=before?.day===day?before:{day};
        family.paid={...old,[key]:(old[key]||0)+1};
        return ()=>{family.paid=before;};
    }
    function earnDaily(key,amount){
        const pays=dailyPay(key,amount);
        if(!pays)return 0;
        const undo=countPay(key);
        if(pay(-pays))return pays;
        undo();return -1;
    }
    function collectPay(){
        if(workProgress()!==gardenContract.cells)return false;
        const start=family.workStart,reward=dailyPay('garden',gardenContract.pay),undo=countPay('garden');
        family.workStart=null;family.coins+=reward;
        if(!save()){family.workStart=start;family.coins-=reward;undo();return false;}
        revision++;return reward;
    }
    // The spade changes delta only. Track its signed changes separately from
    // levelling and tyre ruts so removing one bed never undoes later grading.
    const restoredSoil=new Set();
    let retryDrop=false;
    function spadeEdit(){
        const before=new Map();
        function alter(k,amount){
            if(!before.has(k))before.set(k,changed.has(k)?delta[k]:null);
            delta[k]+=amount;changed.add(k);
        }
        function rollback(){
            for(const [k,v] of before){
                delta[k]=v??0;
                if(v===null)changed.delete(k);
            }
        }
        function added(k){return delta[k]-(before.get(k)??0);}
        // Sparse pairs of half-metre grid index and displacement in µm.
        function record(bed){
            if(!bed)return;
            // Round the endpoints separately so many throws into one pile
            // telescope back to its original height when the beds are filled.
            for(const [k,v] of before){
                const d=Math.round(delta[k]*1e6)-Math.round((v??0)*1e6);
                if(d)bed.spade.push([k,d]);
            }
        }
        return {alter,rollback,record,added};
    }
    function brush(x,z,radius){
        const points=[];
        for(let j=Math.max(1,Math.floor((z-top-radius)*2));j<=Math.min(rows-2,Math.ceil((z-top+radius)*2));j++){
            for(let i=Math.max(1,Math.floor((x-left-radius)*2));i<=Math.min(cols-2,Math.ceil((x-left+radius)*2));i++){
                const r=Math.hypot(left+i*.5-x,top+j*.5-z)/radius;
                if(r<1)points.push([j*cols+i,(1-r*r)**2]);
            }
        }
        return points;
    }
    // Мир может быть больше долины (усадьба в районе): править землю можно только в долине
    // и усадьбе, не ближе m метров к их краю (там земля сходится с лесом вокруг).
    function inHome(x,z,m){
        const f=world.frontier;if(!f||!world.estate)return true;
        return f.home(x-m,z-m)&&f.home(x+m,z-m)&&f.home(x-m,z+m)&&f.home(x+m,z+m);
    }
    function gradeable(x,z){
        if(x<left+2||z<top+2||x>left+(cols-1)*.5-2||z>top+(rows-1)*.5-2||!inHome(x,z,2))return false;
        if(surveyHeight(world,x,z)-gradeOffset(x,z)<water)return false;
        // Preserve the shared rim of occupied cells as well as their centres.
        for(let j=Math.ceil(z-1);j<=z+1;j++)for(let i=Math.ceil(x-1);i<=x+1;i++){
            const key=i+','+j;
            if(rocks.has(key)||treeAt(i,j))return false;
            if(Math.abs(x-i)<=.5&&Math.abs(z-j)<=.5&&(beds.has(key)||landscape.has(key)||piles.has(key)))return false;
        }
        return true;
    }
    function levelStroke(points,radius,height){
        const weights=new Map(),previous=new Map();
        const reach=radius+1.25;
        function dab(x,z){
            for(const [k] of brush(x,z,reach)){
                const p=coords(k),t=clamp((reach-Math.hypot(p.x-x,p.z-z))/1.25,0,1);
                const w=t*t*(3-2*t);
                if(w>(weights.get(k)||0))weights.set(k,w);
            }
        }
        for(let i=0;i<points.length;i++){
            const b=points[i],a=points[i-1]||b;
            const steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.4));
            for(let j=1;j<=steps;j++)dab(a.x+(b.x-a.x)*j/steps,a.z+(b.z-a.z)*j/steps);
        }
        // Проверяем весь мазок до правки высот. Невидимая полоса сглаживания
        // за кругом кисти обрывается на границе своего участка.
        if(globalThis.landOwns)for(const [k,w] of weights){
            const {x,z}=coords(k);
            if(!gradeConflict(x,z))continue;
            if(w===1)return 'foreign';
            weights.delete(k);
        }
        rutCommit();
        let eligible=false;
        for(const [k,w] of weights){
            const {x,z}=coords(k);
            if(!gradeable(x,z))continue;
            eligible=true;
            const change=(height-surveyHeight(world,x,z))*w;
            if(Math.abs(change)<.0001)continue;
            previous.set(k,grades[k]);grades[k]+=change;graded.add(k);
        }
        if(previous.size){
            const tracks=[];
            for(const k of previous.keys())if(rutDepth.has(k)){tracks.push([k,rutDepth.get(k),undefined]);rutDepth.delete(k);}
            if(!save()){
                for(const [k,d] of tracks)rutDepth.set(k,d);
                for(const [k,v] of previous){grades[k]=v;if(v===0)graded.delete(k);}
                return 'error';
            }
            const parts=[{target:grades,edits:Array.from(previous,([key,old])=>[key,old,grades[key]])}];
            if(tracks.length)parts.push({target:rutDepth,edits:tracks});
            rememberParts(parts,0,'level-land');
            terrainRevision++;revision++;
        }
        return eligible?'level':'blocked';
    }
    // ---------- Земля для техники: лопата трактора и ковш погрузчика (blade.js) ----------
    // Модель земли взята из LiveDirt (github.com/Mohith26/livedirt, MIT, © 2026 Mohith Gajjela),
    // app/src/sim/heightfield.ts, и переписана под нашу сетку 0,5 м:
    //  - земля из двух слоёв: плотная (как лежала) и рыхлая (loose) — то, что сдвинула техника;
    //  - срезанная плотная земля разрыхляется и становится больше по объёму (swell ×1,25);
    //  - рыхлая земля сползает, пока склон не станет ~34° (угол естественного откоса),
    //    течёт во все 8 соседей с настоящими расстояниями — кучи получаются круглыми, а не квадратными;
    //  - плотная стенка круче ~55° (ковш выкопал яму) обваливается и становится рыхлой.
    // Земля «живёт» каждый кадр (soilStep), но только там, где недавно что-то менялось.
    // Дороги, мосты, грядки, дорожки, дома, деревья и камни техника не трогает (как кисть «Выровнять землю»).
    // Обычная работа сохраняет прежний предел. Карьер режут слоями с одного
    // уровня, без «телепорта» кромки под машину. Вода ограничивает глубину.
    const SOIL={swell:1.25,dig:2.2,quarry:district?2.2:8,wet:1.2};
    // Передний свес JCB длиннее лезвия. Оставляем проезд выше воды
    // с запасом под колею, иначе можно заблокировать даже задний ход.
    // В обычном режиме остаётся возможность вырыть пруд.
    const quarryFloor=water+.18; // 35 см над рекой, из них до 22 см занимает мокрая колея
    // Игровая шкала. Плотный пласт труднее резать, но он держит более крутой
    // уступ. Плотность указана после разрыхления. Угол осыпи и подвижность зависят от структуры.
    const strata=[
        {material:'Дёрн',hardness:1,angle:52,density:1120,grain:'Комья дёрна',repose:36,flow:0.62,soft:0.45},
        {material:'Суглинок',hardness:1.25,angle:55,density:1440,grain:'Суглинок',repose:34,flow:0.78,soft:0.36},
        {material:'Песчаник',hardness:1.8,angle:62,density:1550,grain:'Песчаная крошка',repose:29,flow:1,soft:0.49},
        {material:'Скала',hardness:2.6,angle:69,density:2050,grain:'Щебень',repose:39,flow:0.53,soft:0.21}
    ];
    for(const s of strata){
        s.bank=.5*Math.tan(s.angle*Math.PI/180);
        s.run=.5*Math.tan(s.repose*Math.PI/180);
    }
    // Смесь в ковше сохраняет среднюю плотность, свойства меняются непрерывно.
    function property(rho,key){
        let i=0;
        while(i<2&&rho>strata[i+1].density)i++;
        const a=strata[i],b=strata[i+1];
        return a[key]+(b[key]-a[key])*clamp((rho-a.density)/(b.density-a.density),0,1);
    }
    const layer=depth=>job?strata[job.site.id==='stone'?3:2]:strata[depth<.45?0:depth<2.2?1:depth<5?2:3];
    let hasQuarry=false;
    function quarryAt(x,z){
        const h=surveyHeight(world,x,z),change=outside(x,z)?wild.digAt(x,z)?.delta||0:gradeOffset(x,z);
        const depth=Math.max(0,-change),limit=clamp(h-change-quarryFloor,0,SOIL.quarry);
        const fill=graded.size&&!outside(x,z)?offset(x,z,loose):0,rock=layer(fill-change);
        const density=fill>.015?densityOf(rutKey(x,z)):rock.density*SOIL.swell;
        return {depth,limit,waterDepth:Math.max(0,riverLevel-h),allowed:bladeFree(x,z),
            material:fill>.015?'Насыпь':rock.material,hardness:fill>.015?1:rock.hardness,density,
            structure:fill>.015?strata.reduce((a,b)=>Math.abs(b.density-density)<Math.abs(a.density-density)?b:a).grain:rock.material};
    }
    let bladeEdits=null;              // клетки, которые поменялись с последнего обновления экрана
    function bladeFree(x,z){return access(x,z)==='ok'&&(job?.dock(x,z)||terrainFree(x,z));}
    function terrainFree(x,z){
        if(job&&!job.workable(x,z))return false;
        if(outside(x,z)){
            if(!plots||!wildFree(x,z))return false;
            for(let j=Math.ceil(z-1);j<=z+1;j++)for(let i=Math.ceil(x-1);i<=x+1;i++){
                if(world.frontier.propAt(i,j)?.kind===4||treeAt(i,j)||piles.has(i+','+j))return false;
            }
            return true;
        }
        if(foundationAt(x,z))return false;
        if(!gradeable(x,z)||globalThis.fishingPiers?.deckAt?.(x,z)!=null)return false;
        if(typeof cityPlan!=='undefined'){
            if(cityPlan.deck?.(x,z)!=null)return false;
            if(cityPlan.near?.(x,z)?.some(q=>q.d<q.road.half+1.1))return false;
        }
        return true;
    }
    // Быстрые справки по клетке сетки: можно ли там двигать землю и какая там высота.
    const freeCache=new Int8Array(cols*rows),baseCache=new Float32Array(cols*rows).fill(NaN);
    const clearance=new Map();
    let cacheClock=0,cacheRevision=revision;
    function isFree(k){
        // В том числе между двумя проходами после стройки или посадки.
        if(cacheRevision!==revision){cacheRevision=revision;freeCache.fill(0);clearance.clear();baseCache.fill(NaN);}
        let f=freeCache[k];
        if(!f){const i=k%cols,j=(k-i)/cols;if(i<1||j<1||i>cols-2||j>rows-2)f=2;else{const p=coords(k);f=!outside(p.x,p.z)&&!job?.dock(p.x,p.z)&&bladeFree(p.x,p.z)?1:2;}freeCache[k]=f;}
        return f===1;
    }
    function floorAt(k,quarry){hk(k);return Math.max(baseCache[k]-(quarry?SOIL.quarry:SOIL.dig),quarry?quarryFloor:water-SOIL.wet);}
    function hk(k){
        let b=baseCache[k];
        if(b!==b){const p=coords(k);b=baseCache[k]=Math.fround(surveyHeight(world,p.x,p.z)-grades[k]);}
        return b+grades[k];
    }
    // Очередь изменившихся узлов и их соседей. Две удалённые кучи не
    // заставляют каждый кадр обсчитывать всю полосу земли между ними.
    const active=new Set(),neighbours=[1,-1,cols,-cols,cols+1,cols-1,1-cols,-cols-1];
    function wake(k){
        active.add(k);
        for(const d of neighbours)active.add(k+d);
    }
    function shift(k,d){
        if(!bladeEdits)bladeEdits=new Map();
        if(!bladeEdits.has(k))bladeEdits.set(k,grades[k]);
        if(!job){if(!pitRest.has(k))pitRest.set(k,grades[k]+(rutDepth.get(k)||0));pitBorn.delete(k);}
        grades[k]=Math.fround(grades[k]+d);graded.add(k);rutDepth.delete(k);rutPending.delete(k);rutShear.delete(k);rutBorn.delete(k);
        expose(k,d);
        wake(k);
    }
    function expose(k,d){
        disturb[k]+=Math.abs(d);
        if(grades[k]<-.75)hasQuarry=true;
        if(disturb[k]>BARE.grass||loose[k]>BARE.loose){const p=coords(k);scraped.add(Math.round(p.x)+','+Math.round(p.z));}
    }
    // Срезать d метров: сначала рыхлую землю, потом плотную. Возвращает объём, который стал рыхлым (м³).
    function biteDensity(k,d){
        const fill=Math.min(loose[k],d);
        return mixDensity(densityOf(k),fill,layer(loose[k]-grades[k]).density,(d-fill)*SOIL.swell);
    }
    function cutAt(k,d){
        const fromLoose=Math.min(loose[k],d),fromBank=d-fromLoose;
        loose[k]-=fromLoose;if(!loose[k])bulk.delete(k);
        shift(k,-d);
        return (fromLoose+fromBank*SOIL.swell)*.25;
    }
    // Один и тот же пласт под передним и задним ковшами. На рыхлый слой
    // уходит вдвое меньше хода зубьев, а из оставшегося хода режем породу.
    function quarryBite(k,work,hardness){
        const free=Math.min(loose[k],work*2);
        return free+(work-free*.5)/hardness;
    }
    // Долю последнего захвата считаем по рыхлому объёму. При одной
    // глубине зубьев насыпь и нетронутый грунт занимают разное место.
    function biteVolume(k,d){
        return (d+Math.max(0,d-loose[k])*(SOIL.swell-1))*.25;
    }
    function depthForRoom(k,volume){
        const room=Math.max(0,volume)*4;
        return Math.min(room,loose[k])+Math.max(0,room-loose[k])/SOIL.swell;
    }
    function cutForce(k,d,hardness){
        const top=Math.min(loose[k],d);
        return top*.4+(d-top)*hardness*hardness;
    }
    function putAt(k,d,density){
        bulk.set(k,mixDensity(densityOf(k),loose[k],density,d));
        loose[k]+=d;shift(k,d);
    }
    // У защищённых клеток оставляем место для откоса на своей стороне.
    // Высоту считаем относительно исходной земли, засыпать яму можно до края.
    function depositRoom(k,run){
        // Во время обвала сотни переносов попадают в одни и те же узлы.
        // Кешируем расстояние до препятствия, а не высоту меняющейся насыпи.
        let span=clearance.get(k);
        if(span===undefined){
            span=Infinity;
            for(let j=0;j<8;j++){
                const step=neighbours[j],distance=j<4?1:Math.SQRT2;
                for(let i=1;i<=8&&i*distance<span;i++){
                    if(!isFree(k+i*step)){span=i*distance;break;}
                }
            }
            clearance.set(k,span);
        }
        return Math.max(0,span*run-grades[k]);
    }
    // Насыпать объём рыхлой земли конусом вокруг точки; дальше она сама осыплется.
    function spill(x,z,volume,radius,density){
        if(!(volume>1e-6))return 0;
        const area=brush(x,z,radius).filter(([k])=>isFree(k));
        const sum=area.reduce((s,p)=>s+p[1],0);
        if(!sum)return 0;
        let placed=0;
        const run=property(density,'run');
        for(const [k,w] of area){
            const d=Math.min(volume*w/sum/.25,depositRoom(k,run));
            if(d>0){putAt(k,d,density);placed+=d*.25;}
        }
        // У самого борта свободный грунт может растечься на один узел
        // вбок. Не переносим его через забор или глубже на чужой участок.
        if(placed<volume-1e-8){
            const free=[];
            let room=0;
            for(const [k] of brush(x,z,radius+.35)){
                if(!isFree(k))continue;
                const d=Math.min(.65,depositRoom(k,run));
                if(d>0){free.push([k,d]);room+=d*.25;}
            }
            if(room>0){
                const fraction=Math.min(1,(volume-placed)/room);
                for(const [k,d] of free)putAt(k,d*fraction,density);
                placed+=room*fraction;
            }
        }
        return volume-placed<1e-9?volume:placed;
    }
    // Плотная стенка обрушается только в сторону выемки. Исходный
    // природный перепад сам по себе не может запустить оползень.
    // События только для отрисовки. Не влияют на массу, сохранение или шаг модели.
    const slides=[];
    function drainSlides(emit){for(const c of slides)emit(c);slides.length=0;}
    function relax(){
        let budget=Math.min(active.size,384),moved=false;
        for(const k of active){
            if(!budget--)break;
            active.delete(k);
            if(!isFree(k))continue;
            const h=hk(k),bank=h-loose[k],rock=layer(loose[k]-grades[k]);
            const rho=densityOf(k),wet=clamp(1-(h-water)/1.15,0,1);
            const repose=property(rho,'run')*(1-.22*wet);
            const flow=property(rho,'flow')*(1+.25*wet);
            let amount=0,to=-1,collapse=false;
            for(let q=0;q<neighbours.length;q++){
                const n=k+neighbours[q];
                if(!isFree(n))continue;
                const hn=hk(n),dist=q<4?1:Math.SQRT2;
                const slide=Math.min(loose[k],(h-hn-repose*dist)*.35*flow);
                if(slide>amount){
                    const room=grades[n]+slide<=repose?slide:Math.min(slide,depositRoom(n,repose));
                    if(room>amount){amount=room;to=n;collapse=false;}
                }
                if(disturb[n]<=BARE.paint||grades[n]>=0)continue;
                const natural=baseCache[k]-baseCache[n];
                const excess=bank-hn-Math.max(natural,rock.bank*dist*(1-.16*wet));
                if(excess<=.001)continue;
                // Ударившийся о дно грунт разрыхляется, поэтому подъём дна
                // при обвале больше, чем падение верхней точки.
                const fall=Math.min(bank-floorAt(k,true),excess/(1+SOIL.swell)*(.48/rock.hardness));
                if(fall>amount){amount=fall;to=n;collapse=true;}
            }
            if(amount<.00025)continue;
            // Один шаг равен 1/60 с. Сначала осыпается кромка, затем движется шлейф.
            amount=Math.min(amount,collapse?.095/rock.hardness:.105*flow);
            const density=collapse?rock.density:rho;
            if(amount>.012&&slides.length<24&&h>hk(to)){
                const p=coords(k),q=coords(to);
                slides.push({x:p.x,z:p.z,y:h,bottom:hk(to),dx:q.x-p.x,dz:q.z-p.z,density,amount});
            }
            if(!collapse){loose[k]-=amount;if(!loose[k])bulk.delete(k);}
            shift(k,-amount);
            putAt(to,collapse?amount*SOIL.swell:amount,density);
            moved=true;
        }
        return moved;
    }
    let soilTime=0;
    function soilStep(dt){
        if((cacheClock+=dt)>2){cacheClock=0;freeCache.fill(0);clearance.clear();baseCache.fill(NaN);}
        if(!active.size){soilTime=0;return false;}
        soilTime+=clamp(dt,0,.1)*60;
        let moved=false;
        while(soilTime>=1){
            soilTime-=1;
            if(relax())moved=true;
        }
        return moved;
    }
    // Один шаг ковша/лопаты. o: {x,z,yaw, width, reach (глубина полосы), edge (высота кромки), carry, hold, capacity}
    //  - земля выше кромки срезается: сначала в ковш (до hold), остальное лопата толкает перед собой валом;
    //  - ямы ниже кромки засыпаются тем, что в ковше/перед лопатой;
    //  - вал больше capacity ссыпается по бокам.
    // Возвращает объёмы в м³ рыхлого грунта, а также сопротивление резанию 0…1.
    // В неактивной усадьбе шаг сетки 1 м. Объём узла равен изменению
    // высоты, коренной грунт при срезе разрыхляется так же, как в долине.
    function remoteWork(x,z,radius,volume,edge,travel=0){
        const nodes=[];
        let sum=0;
        for(let a=Math.ceil(x-radius-.5)+.5;a<x+radius;a++)
            for(let b=Math.ceil(z-radius-.5)+.5;b<z+radius;b++){
                const w=radius-Math.hypot(x-a,z-b);
                if(w<=0||!outside(a,b)||!bladeFree(a,b))continue;
                sum+=w;nodes.push({a,b,w});
            }
        const dump=edge===undefined;
        const mining=!dump&&pit&&quarryDiggable(x,z),cuts=mining?[]:null;
        const bite=dump?0:surveyHeight(world,x,z)-edge;
        let moved=0;
        for(const {a,b,w} of nodes){
            const {delta=0,loose=0}=wild.digAt(a,b)||{};
            if(dump){
                const d=volume*w/sum;
                wild.grade(a,b,delta+d,loose+d);moved+=d;
            }else{
                const h=surveyHeight(world,a,b),room=volume-moved;
                const d=Math.min(bite,h-edge,h-quarryFloor,SOIL.quarry+delta,
                    travel*w/sum/layer(loose-delta).hardness,
                    Math.min(room,loose)+Math.max(0,room-loose)/SOIL.swell);
                if(d<=1e-7)continue;
                const top=Math.min(d,loose);
                if(mining){
                    if(top>0)wild.grade(a,b,delta-top,loose-top);
                    if(d>top)cuts.push({a,b,y:h-d-delta+top+wild.rutAt(a,b)});
                }else wild.grade(a,b,delta-d,loose-top);
                moved+=top+(d-top)*SOIL.swell;
            }
        }
        if(mining)pit.scoop(cuts,moved);
        return moved;
    }
    function bladePass(o){
        if(plots){
            const empty={carry:o.carry,cut:0,fill:0,spilled:0,berm:0,resistance:0};
            if(access(o.x,o.z)!=='ok')return empty;
            if(outside(o.x,o.z)){
                if(!bladeFree(o.x,o.z))return empty;
                const room=(o.hold??o.capacity)-o.carry;
                const cut=remoteWork(o.x,o.z,Math.max(1,o.width*.65),room,o.edge,(o.travel??.1)*o.width);
                return {...empty,cut,carry:o.carry+cut};
            }
        }
        const sx=Math.cos(o.yaw),sz=-Math.sin(o.yaw),fx=Math.sin(o.yaw),fz=Math.cos(o.yaw);
        const half=o.width/2,reach=o.reach||.5,edge=o.edge,canFill=o.fill!==false;
        let density=validDensity(o.density),carry=o.carry,cut=0,fill=0,spilled=0,berm=0,force=0;
        const hold=o.hold??o.capacity,quarry=o.quarry===true;
        const travel=clamp(o.travel??(quarry?0:.1),0,.15);
        if(!travel)return {carry,cut,fill,spilled,berm,resistance:0};
        const gradedPass=Number.isFinite(o.grade);
        const lip=[];
        let weights=0;
        const ahead=1.3;                  // вал земли перед лопатой: до 1,3 м впереди кромки
        const R=half+reach+ahead+.6,front=[];
        for(let j=Math.max(1,Math.floor((o.z-top-R)*2));j<=Math.min(rows-2,Math.ceil((o.z-top+R)*2));j++)
            for(let i=Math.max(1,Math.floor((o.x-left-R)*2));i<=Math.min(cols-2,Math.ceil((o.x-left+R)*2));i++){
                const k=j*cols+i,p=coords(k),dx=p.x-o.x,dz=p.z-o.z;
                const f=dx*fx+dz*fz,s=dx*sx+dz*sz;
                if(!o.bucket&&f>reach/2&&f<=reach/2+ahead&&Math.abs(s)<=half+.25){
                    // клетки перед лопатой: сюда ляжет вал; рыхлая земля на них — это и есть вал
                    if(isFree(k)){
                        const side=clamp((half+.25-Math.abs(s))/.4,0,1);
                        const w=Math.max(0,1-Math.abs(f-reach/2-.35)/.95)*side;
                        if(w>0){front.push([k,w]);weights+=w;}
                        berm+=loose[k]*.25*side;
                    }
                    continue;
                }
                if(f<-reach/2||f>reach/2||Math.abs(s)>half)continue;
                if(isFree(k))lip.push([k,gradedPass?1:Math.min(1,(half-Math.abs(s))/.35+.25),gradedPass?edge+o.grade*f:edge]);
            }
        // Сначала проверили, куда можно сдвинуть грунт. У препятствия с
        // заполненным ковшом нельзя срезать то, что затем некуда положить.
        // Share the last bite across the cutting width, independent of grid order.
        let fraction=1;
        if(o.bucket){
            let volume=0;
            for(const [k,soft,target] of lip){
                const depth=hk(k)-Math.max(target,floorAt(k,false));
                if(depth>.004)volume+=biteVolume(k,Math.min(depth,travel*1.2)*soft);
            }
            if(volume>0)fraction=clamp((hold-carry)/volume,0,1);
        }
        for(const [k,soft,target] of lip){
            const h=hk(k),floor=Math.max(target,floorAt(k,quarry));
            if(h>floor+.004){
                const hardness=quarry?layer(loose[k]-grades[k]).hardness:1;
                // У кромки сначала движется уже рыхлый вал, затем зубья
                // врезаются в плотную породу. Работа пропорциональна пути.
                const work=travel*1.2;
                const bite=quarry?quarryBite(k,work,hardness):work;
                let d=Math.min(h-floor,bite)*soft;
                if(fraction<1)d=depthForRoom(k,biteVolume(k,d)*fraction);
                if(!weights)d=Math.min(d,depthForRoom(k,hold-carry));
                if(d<=1e-6)continue;
                // В твёрдом слое меньше срез за тот же путь и больше
                // нагрузка на привод даже при полном заглублении.
                force+=cutForce(k,d,hardness);
                const rho=biteDensity(k,d),v=cutAt(k,d);
                density=mixDensity(density,carry,rho,v);
                carry+=v;cut+=v;
            }else if(canFill&&h<target-.004&&carry>0){
                const d=Math.min(target-h,carry/.25)*soft;
                putAt(k,d,density);carry-=d*.25;fill+=d*.25;
            }
        }
        if(carry>hold&&weights){
            // Боковой вал только из излишка. Если сбоку дом или дорога,
            // неразмещённый остаток остаётся перед ковшом.
            const extra=carry-hold,side=Math.min(extra,Math.max(0,carry+berm-o.capacity));
            // В узком забое сдвигаем отвал за колёсную полосу, иначе он
            // тут же осыпается обратно под ту же кромку.
            const offset=half+(quarry?1.35:.45);
            if(side>0)for(const sign of [-1,1]){
                spilled+=spill(o.x+sx*offset*sign,o.z+sz*offset*sign,side/2,.8,density);
            }
            const push=extra-spilled;
            if(push>0)for(const [k,w] of front)putAt(k,push*w/weights/.25,density);
            carry=hold;berm+=push;
        }
        const resistance=clamp(force/(1.2*strata[3].hardness*Math.max(.001,travel)*Math.max(1,lip.length)),0,1);
        return {carry,cut,fill,spilled,berm,resistance,density};
    }
    // Задний ковш JCB. (x,z) — середина ряда зубьев, edge — их высота в мире.
    // Срез зависит от пройденного зубьями пути. Полный ковш не толкает вал.
    function backhoeCut({x,z,yaw,width,edge,travel,capacity,carry=0,density}){
        density=validDensity(density);
        let cut=0,force=0,blocked=false;
        if(!(travel>0&&width>0&&carry<capacity))return {cut,carry,resistance:0,blocked};
        const fx=Math.sin(yaw),fz=Math.cos(yaw),half=width/2;
        for(const s of [-half,0,half]){
            if(!bladeFree(x+s*fz,z-s*fx))return {cut,carry,resistance:0,blocked:true};
        }
        if(outside(x,z)){
            cut=remoteWork(x,z,1,capacity-carry,edge,Math.min(travel,.15)*width*1.2);
            return {cut,carry:carry+cut,resistance:cut?.25:0,blocked:false};
        }
        // Узкая кромка может пройти между узлами сетки. Поперёк берём
        // перекрытие с полосой 0,5 м, вдоль делим работу между соседними рядами.
        const lip=[],r=half+.75;
        let sum=0;
        for(let j=Math.max(1,Math.ceil((z-top-r)*2));j<=Math.min(rows-2,Math.floor((z-top+r)*2));j++)
            for(let i=Math.max(1,Math.ceil((x-left-r)*2));i<=Math.min(cols-2,Math.floor((x-left+r)*2));i++){
                const dx=left+i*.5-x,dz=top+j*.5-z;
                const f=dx*fx+dz*fz,s=dx*fz-dz*fx;
                const a=Math.max(-half,s-.25),b=Math.min(half,s+.25);
                if(b<=a||Math.abs(f)>=.5)continue;
                const w=(b-a)*(1-2*Math.abs(f)),t=(a+b)/2;
                sum+=w;
                // Смотрим на поверхность под зубом до среза. Высокая стенка
                // рядом с ямой не попадает в ковш, идущий по воздуху.
                const depth=surveyHeight(world,x+t*fz,z-t*fx)-edge;
                if(depth>.004)lip.push({k:j*cols+i,w,depth});
            }
        // Нормировка сохраняет суммарное усилие при повороте к сетке.
        const work=1.2*Math.min(travel,.15)*width*2;
        let volume=0;
        for(const tooth of lip){
            const {k,w,depth}=tooth;
            if(!isFree(k)){blocked=true;continue;}
            const h=hk(k),floor=floorAt(k,true);
            if(h<=floor+.004){blocked=true;continue;}
            if(h<=edge+.004)continue;
            const hardness=layer(loose[k]-grades[k]).hardness;
            const d=Math.min(depth,h-Math.max(edge,floor),quarryBite(k,work*w/sum,hardness));
            if(d<=1e-6)continue;
            tooth.d=d;tooth.hardness=hardness;
            volume+=biteVolume(k,d);
        }
        // Последние литры набирают все зубья одновременно, иначе одна
        // стенка траншеи каждый раз ниже другой из-за порядка обхода сетки.
        const fraction=volume>0?Math.min(1,(capacity-carry)/volume):1;
        for(const {k,d,hardness} of lip){
            if(!d)continue;
            const bite=fraction<1?depthForRoom(k,biteVolume(k,d)*fraction):d;
            force+=cutForce(k,bite,hardness);
            const rho=biteDensity(k,bite),v=cutAt(k,bite);
            density=mixDensity(density,carry+cut,rho,v);
            cut+=v;
        }
        return {cut,density,carry:Math.min(capacity,carry+cut),
            resistance:clamp(force/(work*strata[3].hardness),0,1),blocked:blocked&&!cut};
    }
    // Высыпать ковш/лопату: земля ложится конусом и сама осыпается.
    function dumpBlade(x,z,volume,width,density){
        if(!(volume>1e-6))return 0;
        if(job?.dock(x,z)){job.receive(volume,job.feeder?.(x,z));return volume;}
        if(plots&&access(x,z)!=='ok')return 0;
        if(outside(x,z))return bladeFree(x,z)?remoteWork(x,z,Math.max(1,width*.6),volume):0;
        return spill(x,z,volume,Math.max(.8,Math.min(width/2,.5+Math.sqrt(volume)*.6)),validDensity(density));
    }
    // Ковш, осыпь и обе оси могут поменять рельеф между двумя кадрами.
    // Храним только последние прямоугольники. Если наблюдатель отстал
    // или пропустил правку другого типа, ему нужна полная синхронизация.
    const machineChanges=[];
    function rememberGround(keys){
        let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
        for(const k of keys){
            const {x,z}=coords(k);
            x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);
        }
        if(x0>x1)return null;
        // Запас для интерполяции, края следа и соседнего узла при обвале.
        const box={revision:terrainRevision+1,x0:x0-1,x1:x1+1,z0:z0-1,z1:z1+1};
        if(machineChanges.length===4)machineChanges.shift();
        machineChanges.push(box);
        return box;
    }
    function machineBoundsSince(previous,edit){
        const count=terrainRevision-previous;
        if(!(count>0&&count<=machineChanges.length)||edit!==undefined&&revision-edit!==count)return null;
        const first=machineChanges.length-count;
        if(machineChanges[first].revision!==previous+1||machineChanges[machineChanges.length-1].revision!==terrainRevision)return null;
        const box={...machineChanges[first]};
        for(let i=first+1;i<machineChanges.length;i++){
            const b=machineChanges[i];
            box.x0=Math.min(box.x0,b.x0);box.x1=Math.max(box.x1,b.x1);
            box.z0=Math.min(box.z0,b.z0);box.z1=Math.max(box.z1,b.z1);
        }
        box.revision=terrainRevision;
        return box;
    }
    // Обновить землю на экране и сохранить (зовут несколько раз в секунду, не каждый кадр).
    // Отмены у техники нет: земля после неё сама оседает, как настоящая.
    function bladeCommit(final){
        pit?.flush();
        wild?.commit();
        if(!bladeEdits?.size){if(final)save();return;}
        rememberGround(bladeEdits.keys());
        terrainRevision++;revision++;bladeEdits=null;
        if(final)save();
    }
    function bladeSave(){save();}
    // В сухом грунте колея ограничена 7 см, в размокшем — 22 см.
    // Отмены нет — как настоящие следы. Асфальт, мосты, садовые дорожки, грядки и дома защищены.
    // 14.12.2026 (из версии ChatGPT 1ea8f04): мягкий грунт. У воды и на рыхлой земле колёса
    // проваливаются глубже, колея сохраняется, трава в колее примята, а не содрана квадратами.
    function rutKey(x,z){return Math.round((z-top)*2)*cols+Math.round((x-left)*2);}
    function rutAt(x,z){
        if(outside(x,z))return wild.rutAt(x,z);
        if(!rutDepth.size||x<left||z<top||x>left+(cols-1)*.5||z>top+(rows-1)*.5)return 0;
        return rutDepth.get(rutKey(x,z))||0;
    }
    // Continuous damage across the half-metre mesh. Sample bare cuts and
    // compressed soil separately: grading alone must not flatten every blade.
    function grassWear(x,z){
        if(outside(x,z))return wild.grassWear(x,z);
        if(!graded.size&&!rutDepth.size)return 0;
        const cut=offset(x,z,disturb),fill=offset(x,z,loose);
        const bare=Math.max(0,(cut-.003)*26,fill*31);
        if(bare>=1||!rutDepth.size)return bare;
        const u=(x-left)*2,v=(z-top)*2,i=Math.floor(u),j=Math.floor(v);
        const k=j*cols+i,a=u-i,b=v-j;
        const depth=((rutDepth.get(k)||0)*(1-a)+(rutDepth.get(k+1)||0)*a)*(1-b)+
            ((rutDepth.get(k+cols)||0)*(1-a)+(rutDepth.get(k+cols+1)||0)*a)*b;
        return Math.max(bare,depth*93);
    }
    function pressedGrass(x,z){return grassWear(x,z)>.18;}
    function wildFree(x,z,indent=0){
        if(typeof racePavedAt==='function'&&racePavedAt(x,z))return false;
        if(!world.frontier.within(x,z)||Math.abs(x)>=4096||Math.abs(z)>=4096)return false;
        if(typeof cityPlan!=='undefined'&&(cityPlan.deck?.(x,z)!=null||cityPlan.paved?.(x,z)||
            cityPlan.near?.(x,z)?.some(q=>q.d<q.road.half+1.1)))return false;
        return globalThis.fishingPiers?.deckAt?.(x,z)==null&&surveyHeight(world,x,z)+indent>=water;
    }
    function dirtRoad(x,z){
        // Грунтовка автодрома (race-track.js) — тоже мягкая дорога: колёса оставляют колею.
        return (typeof cityPlan!=='undefined'?cityPlan.dirtAt?.(x,z):null)||(typeof raceDirtAt==='function'?raceDirtAt(x,z):null);
    }
    function rutFree(x,z,road=dirtRoad(x,z)){
        if(typeof pitClear==='function'&&pitClear(x,z)&&!quarryDiggable(x,z))return false;
        // Unlike bladeFree, tyres can compress unsurfaced roads. Do not
        // grant permission to dig there, or disturb buildings and piers.
        if(road)return globalThis.fishingPiers?.deckAt?.(x,z)==null&&
            (outside(x,z)?world.frontier.within(x,z):gradeable(x,z)&&!foundationAt(x,z));
        if(outside(x,z))return wildFree(x,z,rutAt(x,z));
        return terrainFree(x,z)&&globalThis.fishingPiers?.deckAt?.(x,z)==null&&
            !(typeof cityPlan!=='undefined'&&cityPlan.paved?.(x,z));
    }
    // Вмятина раскладывается на 4 ближние точки сетки 0,5 м по весам (как билинейный «мазок»),
    // поэтому желоб в земле идёт ровно по следу колеса, а не ступеньками от клетки к клетке.
    // В саму высоту земли (grades) вмятина попадает только в rutCommit — вместе с пересборкой
    // сетки земли. До этого ground() совпадает с тем, что нарисовано, и протектор не тонет.
    function rut(x,z,d,soft=0,spinYaw){
        // Limit plastic deformation locally. Even repeated traffic cannot
        // cut a deep trench into firm, dry ground.
        // На гоночной грунтовке колея мельче: машина не должна садиться на брюхо.
        const limit=Math.min(.22,.07+.15*Math.min(1,Math.max(0,(soft-.45)/.55))+(soft>.35?.04*soaked():0))*(typeof raceDirtAt==='function'&&raceDirtAt(x,z)?.55:1);
        if(!(d>0)||!rutFree(x,z))return 0;
        if(outside(x,z))return wild.press(x,z,d,limit,rutFree);
        const u=(x-left)*2,v=(z-top)*2,c0=Math.floor(u),r0=Math.floor(v),fu=u-c0,fv=v-r0;
        let got=0;
        for(const [dc,dr,w] of [[0,0,(1-fu)*(1-fv)],[1,0,fu*(1-fv)],[0,1,(1-fu)*fv],[1,1,fu*fv]]){
            const c=c0+dc,r=r0+dr;
            if(w<1e-4||c<0||r<0||c>=cols||r>=rows)continue;
            const k=r*cols+c,p=coords(k);
            if(!rutFree(p.x,p.z))continue;
            const had=rutDepth.get(k)||0;
            // A fresh cut gives under the first tyre. Subsequent passes
            // compress progressively less and do not turn a dry rut to mud.
            const exposed=disturb[k]>BARE.paint&&grades[k]<0;
            const hardness=exposed&&loose[k]<.02?layer(loose[k]-grades[k]).hardness:1;
            const yieldFactor=exposed?(1+1.8*Math.max(0,1-had/.035))/(hardness*hardness):1;
            const t=Math.min(d*w*yieldFactor*(soft?1-.82*had/limit:1),limit-had);
            if(t>1e-7){
                rutDepth.set(k,had+t);rutPending.set(k,(rutPending.get(k)||0)+t);rutDirty=true;
                // Only actual new compaction can displace mud. A wheel spinning
                // in an already saturated trench cannot manufacture more fill.
                if(soft>.55&&Number.isFinite(spinYaw)){
                    const to=k-Math.round(Math.sin(spinYaw))-cols*Math.round(Math.cos(spinYaw));
                    const old=rutShear.get(k);
                    rutShear.set(k,{to,amount:(old?.to===to?old.amount:0)+t*(soft-.55)});
                }
            }
            got+=w*(rutDepth.get(k)||0);
        }
        return got;
    }
    // A loaded tyre can shear a firm shoulder into the lower, already
    // excavated cell. No time integration here: only new tyre pressure
    // moves the edge. Keep tread history and conserve the bank volume.
    function yieldBank(k,press){
        if(press<.0002||loose[k]>.03)return;
        let drop=.10,to=-1;
        for(const d of [1,-1,cols,-cols]){
            const n=k+d;
            if(!(disturb[n]>BARE.paint&&grades[n]<-.035)||!isFree(n))continue;
            const diff=hk(k)-hk(n)-Math.max(0,baseCache[k]-baseCache[n]);
            if(diff>drop){drop=diff;to=n;}
        }
        if(to<0||!isFree(k))return;
        const fall=Math.min(press*2.4/layer(loose[k]-grades[k]).hardness,(drop-.10)*.25,Math.max(0,hk(k)-floorAt(k,true)));
        if(!fall)return;
        const top=Math.min(loose[k],fall),fill=top+(fall-top)*SOIL.swell;
        bulk.set(to,mixDensity(densityOf(to),loose[to],biteDensity(k,fall),fill));
        loose[k]-=top;grades[k]-=fall;expose(k,fall);
        grades[to]+=fill;loose[to]+=fill;expose(to,fill);
        graded.add(to);wake(to);wake(k);
    }
    function flushRuts(){
        if(!rutPending.size)return false;
        // колесо по рыхлой земле её уплотняет: рыхлый слой становится тоньше (обратно swell)
        for(const [k,t] of rutPending){
            const shear=rutShear.get(k);
            if(shear){
                const {to,amount}=shear;
                // Never push soil through a wall, into a garden, onto a road
                // or over a cliff. Stay within the changed half-metre halo.
                if(isFree(k)&&isFree(to)&&Math.abs(hk(to)-hk(k))<.38){
                    const fill=Math.min(amount,.085-loose[to]);
                    if(fill>0){
                        bulk.set(to,mixDensity(densityOf(to),loose[to],biteDensity(k,fill),fill));
                        grades[to]+=fill;loose[to]+=fill;graded.add(to);
                        expose(to,fill);expose(k,fill);wake(to);
                    }
                }
            }
            yieldBank(k,t);rutBorn.delete(k);
            grades[k]=Math.fround(grades[k]-t);graded.add(k);
            if(loose[k]>0){
                loose[k]=Math.max(0,loose[k]-t*1.5);
                if(!loose[k])bulk.delete(k);
            }
        }
        lastRutChange=rememberGround(rutPending.keys());
        rutPending.clear();rutShear.clear();return true;
    }
    // Отпечатки обновляются и после повторной загрузки. Читаем материал
    // под ними без повторного запроса высоты и проверки доступа к участку.
    function trackDensity(x,z){
        if(job)return job.site.density;
        if(outside(x,z))return 0;
        const k=rutKey(x,z);
        if(loose[k]>.015)return densityOf(k);
        return disturb[k]>BARE.paint?layer(loose[k]-grades[k]).density:0;
    }
    function soaked(){
        const wx=globalThis.WorldWeather?.uniforms;
        return wx?wx.wxWet.value*Math.max(0,1-3*wx.wxSnow.value):0;
    }
    function wheelSoftness(x,z){
        const road=dirtRoad(x,z);
        if(!rutFree(x,z,road))return 0;
        // Дождь размачивает землю (weather.js): грунтовка и луг раскисают, но не больше .5 —
        // иначе городская машина встанет посреди дороги. Под снегом земля мёрзлая.
        const rain=soaked();
        if(road)return Math.max(.21+.79*road.wet,Math.min(.5,.21+.79*road.wet+.27*rain));
        const k=rutKey(x,z),y=surveyHeight(world,x,z);
        // Estimate moisture from the undepressed surface. A rut is not
        // a source of water. Distinguish dry backfill from saturated banks.
        const depth=rutAt(x,z),surface=y+depth;
        const silt=Math.max(typeof bankMire==='function'?bankMire(x,z,surface-riverLevel):0,
            typeof bogZoneAt==='function'?bogZoneAt(x,z):0);   // болотца (bog.js)
        const wet=Math.max(silt,clamp(1-(surface-water)/1.15,0,1));
        const broken=outside(x,z)?0:Math.max(Math.min(1,loose[k]*5),disturb[k]>BARE.paint?.46:0);
        const compact=1-.65*Math.min(1,depth/.06);
        const looseFactor=broken&&loose[k]>.015?property(densityOf(k),'soft'):.36;
        const support=broken&&loose[k]<=.015?layer(loose[k]-grades[k]).hardness:1;
        const firm=Math.min(1,(.18+looseFactor*broken*compact*(1-wet))/support+.82*wet*wet);
        const base=Math.max(firm,Math.min(.5,firm+.3*rain));
        // Сухой песок у реки: колёса проваливаются и буксуют (сырой у воды держит лучше).
        const sand=sandAt(x,z,surface)*(1-wet);
        return sand?Math.max(base,.4+.45*sand):base;
    }
    function sandAt(x,z,surface=surveyHeight(world,x,z)){
        if(typeof sandMargin!=='function'||surface<=riverLevel+.05||dirtRoad(x,z))return 0;
        const beach=sandMargin(x,z,surface);
        return beach<0?Math.min(1,-beach*.8):0;
    }
    // Следы затягиваются (17.12.2026), а с 19.12 — по игровым часам (TownLife):
    // колея мелеет равномерно и пропадает за одни игровые сутки, ямы и кучи от техники
    // зарастают за трое суток (земля возвращается к высоте до техники, трава отрастает).
    // Время идёт и без игрока, поэтому после долгого перерыва всё уже заросло.
    // Вызывает walk.js раз в 20 с: now — игровые минуты. Совсем заросшие следы протектора
    // удаляются из памяти, чтобы сохранение и рисование не росли бесконечно.
    function fade(born,k,now,span){
        let b=born.get(k);
        if(!b){born.set(k,[now,now]);return 1;}
        const left=b[0]+span-now,was=b[0]+span-b[1];
        b[1]=now;
        return left<=0||was<=0?0:Math.min(1,left/was);
    }
    function healRuts(now){
        if(!Number.isFinite(now))return false;
        let changed=false;
        const keys=[];
        if(rutDepth.size){
            for(const [k,d] of rutDepth){
                if(rutPending.has(k))continue;
                const r=fade(rutBorn,k,now,RUT_SPAN);
                if(r>=1)continue;
                const next=r>0?d*r:0;
                grades[k]=Math.fround(grades[k]+(d-next));graded.add(k);
                if(next<=.0005){
                    grades[k]=Math.fround(grades[k]+next);
                    rutDepth.delete(k);rutShear.delete(k);rutBorn.delete(k);
                }else rutDepth.set(k,next);
                keys.push(k);
            }
            for(const k of rutBorn.keys())if(!rutDepth.has(k))rutBorn.delete(k);
        }
        if(!job&&pitRest.size){
            const bare=new Set();
            for(const [k,rest] of pitRest){
                if(active.has(k)||rutPending.has(k))continue;
                const r=fade(pitBorn,k,now,PIT_SPAN);
                if(r>=1)continue;
                // Колею на яме считаем отдельно: её затягивает код выше.
                const rut=rutDepth.get(k)||0,gap=grades[k]+rut-rest;
                grades[k]=Math.fround(rest-rut+gap*r);
                loose[k]*=r;disturb[k]*=r;
                if(r<=0){
                    grades[k]=Math.fround(rest-rut);loose[k]=0;disturb[k]=0;bulk.delete(k);
                    pitRest.delete(k);pitBorn.delete(k);
                    if(!grades[k]&&!rut)graded.delete(k);
                }
                if(disturb[k]<=BARE.grass&&loose[k]<=BARE.loose){const p=coords(k);bare.add(Math.round(p.x)+','+Math.round(p.z));}
                keys.push(k);
            }
            // Трава возвращается на метр земли, только когда заросли все клетки вокруг него.
            for(const c of bare){
                const [x,z]=c.split(',').map(Number);let still=false;
                for(const [k] of brush(x,z,.75))if(disturb[k]>BARE.grass||loose[k]>BARE.loose){still=true;break;}
                if(!still)scraped.delete(c);
            }
        }
        if(keys.length){lastRutChange=rememberGround(keys);terrainRevision++;revision++;changed=true;}
        if(wild?.heal?.(now,RUT_SPAN,PIT_SPAN))changed=true;
        if(changed&&tyreHistory)
            for(const [id,e] of tyreHistory.stamps)if(!rutAt(e.a.x,e.a.z)&&!rutAt(e.b.x,e.b.z))tyreHistory.stamps.delete(id);
        return changed;
    }
    function rutCommit(){
        const streamed=wild?.commit();
        if(!rutDirty)return !!streamed;
        rutDirty=false;flushRuts();terrainRevision++;revision++;return true;
    }
    // Дом и дорожки земли почти не двигают: им хватает полуметра до края долины. Огород и лопата
    // держатся от края за 3 м (31.12.2026: на своей полосе у края ребёнок не мог построить ничего).
    const buildable=(x,z)=>workable(x,z,null,.5);
    function workable(x,z,ignoreTree=null,rim=3){
        if(foundationAt(x,z))return false;
        if(piles.has(Math.round(x)+','+Math.round(z)))return false;
        if(x<left+rim||z<top+rim||x>left+(cols-1)*.5-rim||z>top+(rows-1)*.5-rim||!inHome(x,z,rim))return false;
        if(surveyHeight(world,x,z)<water||offset(x,z)<-.88)return false;
        return !world.plants.some(([px,pz,type])=>((type.startsWith('forest_')&&!felled.has(px+','+pz)&&ignoreTree!==px+','+pz)||type==='wild_rock')&&Math.hypot(px-x,pz-z)<1);
    }
    function scoop(x,z,pile,direction){
        if(globalThis.WorldWeather?.winter)return 0;
        if(retryDrop&&!deposit())return 0;
        if(!family.tools.spade||pending||!Number.isInteger(x)||!Number.isInteger(z)||
            !Number.isFinite(pile?.x)||!Number.isFinite(pile?.z)||bedAt(x,z)||landscapeAt(x,z)||!workable(x,z))return 0;
        if(!bedRoom()){globalThis.dispatchEvent?.(new CustomEvent('economy',{detail:{type:'bed-limit',limit:bedLimit()}}));return 0;}
        const edit=spadeEdit(),alter=edit.alter;
        let amount=0;
        const center=(z-top)*2*cols+(x-left)*2;
        // Four tiles share a corner sample and two share an edge. Cutting each
        // share makes one continuous tilled surface when neighbours are dug.
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
            const k=center+j*cols+i;
            const share=(i===0?1:.5)*(j===0?1:.5);
            const depth=i===0&&j===0?.21:.075;
            const d=Math.min(depth*share,Math.max(0,.98+delta[k]));
            alter(k,-d);amount+=d;
        }
        if(amount<.00001){edit.rollback();return 0;}
        // Most of the loosened bed rolls onto the shoulders of the furrow.
        // The spade itself carries a blade-sized slice (up to ten litres).
        const slice=Math.min(amount,.010/.25),ridge=amount-slice;
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
            if(i||j)alter(center+j*cols+i,ridge*(i&&j?.05:.20));
        }
        amount=slice;
        const bed={x,z,crop:null,planted:0,spade:[]};
        edit.record(bed);
        bed.relief=makeSoilField(bed,direction?.x??pile.x-x,direction?.z??pile.z-z,
            surveyHeight(world,x+.5,z)-surveyHeight(world,x-.5,z),surveyHeight(world,x,z+.5)-surveyHeight(world,x,z-.5));
        const key=x+','+z,xp=family.xp;
        beds.set(key,bed);recordTask('dug',2);
        pending={x:pile.x,z:pile.z,amount,bed:key};
        if(!save()){
            pending=null;beds.delete(key);edit.rollback();family.xp=xp;family.dug--;
            return 0;
        }
        if(turning){soilLooseness.delete(turning);deform(turning);}
        turning=bed;turnTime=0;soilLooseness.set(bed,0);
        globalThis.Skills?.addXp('garden',1);
        terrainRevision++;revision++;return amount*.25;
    }
    function deposit(fragments){
        if(!pending)return false;
        const savedThrow=pending,{x,z,amount}=savedThrow,bed=beds.get(savedThrow.bed);
        const edit=spadeEdit(),alter=edit.alter;
        const hits=(Array.isArray(fragments)?fragments:[]).filter(p=>Number.isFinite(p?.volume)&&p.volume>0&&
            Number.isFinite(p.x)&&Number.isFinite(p.z)&&brush(p.x,p.z,.46).length);
        if(!hits.length)hits.push({x,z,volume:amount*.25});
        const total=hits.reduce((s,p)=>s+p.volume,0);
        let mobile=new Set();
        for(const hit of hits){
            const area=brush(hit.x,hit.z,.46),sum=area.reduce((s,p)=>s+p[1],0);
            for(const [k,w] of area){alter(k,amount*(hit.volume/total)*w/sum);mobile.add(k);}
        }
        // Settle loose material at the actual points where the fragments stopped.
        for(let n=0;n<12 && mobile.size;n++){
            const next=new Set();
            for(const k of mobile){
                if(delta[k]<=.0001)continue;
                const p=coords(k),height=surveyHeight(world,p.x,p.z);
                let low=k,drop=.34;
                for(const d of [-1,1,-cols,cols]){
                    const dest=k+d,q=coords(dest);
                    if(q.x<=left+.5||q.z<=top+.5||q.x>=left+(cols-2)*.5||q.z>=top+(rows-2)*.5)continue;
                    const diff=height-surveyHeight(world,q.x,q.z);
                    if(diff>drop){drop=diff;low=dest;}
                }
                if(low!==k){
                    // Move only this throw's loose dirt, not an older bed's ridge.
                    const transfer=Math.min(delta[k],edit.added(k),(drop-.34)*.5);
                    if(transfer<=0)continue;
                    alter(k,-transfer);alter(low,transfer);next.add(k);next.add(low);
                }
            }
            mobile=next;
        }
        const size=bed?.spade?.length;
        if(size!==undefined)edit.record(bed);
        pending=null;
        if(!save()){
            if(size!==undefined)bed.spade.length=size;
            edit.rollback();pending=savedThrow;retryDrop=true;return false;
        }
        retryDrop=false;terrainRevision++;revision++;return true;
    }
    // A fine local surface supplies a real seed pocket inside the half-metre terrain grid.
    function holeOffset(x,z){
        if(!hole)return 0;
        const r=Math.hypot(x-hole.x,z-hole.z)/.19;
        if(r>=1)return 0;
        const hollow=-.13*(1-clamp(r/.81,0,1)**2)**2;
        const lip=.030*Math.max(0,1-Math.abs(r-.79)/.21);
        return hole.amount*(hollow+lip);
    }
    world.earth={offset:(x,z)=>offset(x,z)+gradeOffset(x,z)+soilHeight(bedAt(x,z),x,z)+holeOffset(x,z)};
    let imprintRevision=0;
    const dirtyPatches=new Set();
    let turning=null,turnTime=0;
    function deform(bed){dirtyPatches.add(bed);imprintRevision++;}
    function settleTurn(dt){
        if(!turning)return;
        turnTime=Math.min(1,turnTime+dt/.87);
        soilLooseness.set(turning,turnTime);deform(turning);
        if(turnTime===1){soilLooseness.delete(turning);turning=null;}
    }
    function footprint(x,z,yaw){
        const bed=bedAt(x,z);
        if(!bed||!pressSole(bed,x,z,yaw))return;
        deform(bed);save();
    }
    const flowerTypes=['meadow','rose','lavender','tuft','cattail','tulip','narcissus','anemone','ranunculus'];
    function landscapeAt(x,z){return landscape.get(Math.round(x)+','+Math.round(z));}
    function foundationAt(x,z){
        const cell=landscapeAt(x,z);
        return cell?.type==='foundation'?cell:null;
    }
    const onDeck=(part,deck)=>!!part&&Math.abs(part.deck-deck)<.01;
    function wallBase(x,z,axis,deck){
        const a=foundationAt(x,z),b=foundationAt(x-Number(axis==='z'),z-Number(axis==='x'));
        // A shared edge may border two different storeys. Older saves have no deck hint.
        if(Number.isFinite(deck)&&onDeck(b,deck)&&!onDeck(a,deck))return b;
        return a??b;
    }
    // Vehicle damage is a single, zero-cost build operation. A digging
    // permit is not ownership. Do not touch shared boundaries or openings.
    function breachWalls(contacts,height,mass,attached){
        if(!plots?.loaded||!Number.isFinite(height)||!(mass>0&&mass<=3))return [];
        function allowed(key,w){
            if(!plots.loaded||globalThis.wallOpenings?.has(key)||attached?.(key))return false;
            const {x,z,axis}=w;
            const a=lotAt(x,z),b=lotAt(x-Number(axis==='z'),z-Number(axis==='x'));
            return [a,b].every(l=>l&&ownPlots.has(l.id)&&!plots.ownerOf(l.id))&&
                onDeck(wallBase(x,z,axis,w.deck),w.deck);
        }
        const strength={stone:5.65,brick:4.25,'white-brick':4.6,'aged-brick':3.8};
        const edits=[],seen=new Set();
        let energy;
        for(const {key,speed} of contacts){
            const w=walls.get(key);
            if(!w||seen.has(key)||!allowed(key,w)||!Number.isFinite(speed)||speed<=0)continue;
            // Only the ground storey within reach of the bumper.
            if(w.deck-height>.85||w.deck-height<-.65)continue;
            const limit=strength[w.material];
            const normalEnergy=speed*speed*mass;
            if(!limit||normalEnergy<limit*limit)continue;
            energy??=normalEnergy;
            const work=.39*limit*limit;
            if(energy<work)break;
            energy-=work;seen.add(key);
            edits.push([key,w,null]);
            if(edits.length===3)break;
        }
        if(!edits.length)return [];
        for(const [key] of edits)walls.delete(key);
        if(!save()){
            for(const [key,w] of edits)walls.set(key,w);
            return [];
        }
        rememberBuild(walls,edits,0,'wallImpact');
        undoStack.at(-1).canReplay=()=>edits.every(([key,w])=>allowed(key,w));
        revision++;
        return edits.map(([,w])=>w);
    }
    function editWalls(anchor,end,tool,preview=false,slice=null){
        const alongX=anchor.axis==='x',axis=anchor.axis;
        const first=alongX?anchor.x:anchor.z;
        const from=Math.min(first,end),to=Math.max(first,end),edits=[];
        if(!Object.hasOwn(wallTools,tool)||!Number.isSafeInteger(end))return {reason:'Выбери край блока.'};
        const material=wallTools[tool];
        let deck=null;
        for(let n=from;n<=to;n++){
            const x=alongX?n:anchor.x,z=alongX?anchor.z:n,key=wallKey(x,z,axis);
            const old=walls.get(key),base=wallBase(x,z,axis,old?.deck??deck??anchor.deck);
            if(slice&&(slice.walls.has(key)||slice.hidden.has(base)))return {reason:'Сначала выбери этаж этой стены.'};
            if(!base||(deck!==null&&deck!==base.deck))return {reason:'Проведи стену по краю фундамента на одной высоте.'};
            deck=base.deck;
            if((old?.material??null)!==material){
                if(material&&!old&&buildingChecks.blocksWall?.({x,z,axis,deck,ceiling:base.ceiling}))return {reason:blockedEdge};
                if(!material&&globalThis.wallOpenings?.has(key)&&!buildingChecks.sellsDoor?.(key))return {reason:'Сначала убери дверь или окно с этой стены.'};
                edits.push([key,old,material?{x,z,axis,material,deck,paid:true,ceiling:old?.ceiling??base.ceiling,gate:old?.gate}:null]);
            }
        }
        // Картина, часы или штора на снесённой стене продаются вместе с ней, а не висят в воздухе.
        const hung=buildingChecks.hungOn?.(edits.filter(([,,wall])=>!wall).map(([key])=>key));
        // New sections cost their full price; a demolished one gives back half.
        const cost=buildPrice(priceRound(edits.reduce((sum,[,old,wall])=>sum+(wall?wallValue(wall):-refundWall(old)),0)))-(hung?.back||0);
        if(!preview&&edits.length){
            if(buildShort(cost))return {reason:buildReason(cost),cost};
            for(const [key,,wall] of edits){if(wall)walls.set(key,wall);else walls.delete(key);}
            family.coins-=cost;
            if(!save()){
                for(const [key,old] of edits){if(old)walls.set(key,old);else walls.delete(key);}
                family.coins+=cost;
                return {reason:'Не удалось сохранить стены.'};
            }
            hung?.hook(true);
            rememberParts(hung?[{target:walls,edits},{hook:hung.hook}]:[{target:walls,edits}],cost,tool);revision++;buildXp(cost);
        }
        const plan={deck,count:edits.length,cost,sold:hung?.ids};
        if(preview==='review')plan.changes=edits;
        return plan;
    }
    function wallMove(x,z,goalX,goalZ){
        if(!walls.size)return {x:goalX,z:goalZ};
        // Sweep one axis at a time to slide along the face and around its end.
        function limit(start,goal,across,axis){
            if(start===goal)return start;
            const radius=.22,forward=goal>start,moveX=axis==='z';
            let result=goal;
            for(let i=Math.floor(Math.min(start,goal)-1);i<=Math.ceil(Math.max(start,goal)+1);i++){
                for(let j=Math.floor(across-1);j<=Math.ceil(across+1);j++){
                    for(const direction of ['x','z']){
                        const w=walls.get(moveX?wallKey(i,j,direction):wallKey(j,i,direction));
                        if(!w)continue;
                        const b=wallBounds(w),center=moveX?b.x:b.z;
                        if(Math.abs(across-(moveX?b.z:b.x))>=(moveX?b.depth:b.width)/2+radius)continue;
                        const clearance=(moveX?b.width:b.depth)/2+radius;
                        if(forward&&start<center)result=Math.min(result,Math.max(start,center-clearance));
                        if(!forward&&start>center)result=Math.max(result,Math.min(start,center+clearance));
                    }
                }
            }
            return result;
        }
        const nextX=limit(x,goalX,z,'z');
        return {x:nextX,z:limit(z,goalZ,nextX,'x')};
    }
    // How high a new foundation stands over the ground (Sims-like low plinth).
    const plinth=.35;
    function planFoundation(cells,edits,finish,keepFinish=false,heightAt=(x,z)=>surveyHeight(world,x,z),kind,moving=false){
        let highest=-Infinity,lowest=Infinity,joining=null;
        for(const {x,z} of cells){
            const key=x+','+z,existing=landscape.get(key);
            if(globalThis.landOwns&&!globalThis.landOwns(x,z))return foreignLand;
            if(beds.has(key))return bedConflict;
            if(existing?.type!=='foundation'){
                if(!moving&&buildingChecks.blocksTile?.(x,z))return blockedEdge;
                if(existing||!buildable(x,z))return 'Для фундамента нужен свободный сухой участок.';
                for(const dx of [-.5,0,.5])for(const dz of [-.5,0,.5]){
                    const y=heightAt(x+dx,z+dz);
                    if(y<water)return 'Край фундамента попадает в воду.';
                    highest=Math.max(highest,y);lowest=Math.min(lowest,y);
                }
                edits.set(key,{x,z,type:'foundation',finish,paid:true});
            }else if(!keepFinish&&foundationFinish(existing)!==finish){
                edits.set(key,{...existing,finish});
            }
            for(const [dx,dz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){
                const neighbour=foundationAt(x+dx,z+dz);
                if(!neighbour)continue;
                if(joining!==null&&joining!==neighbour.deck)return 'Эти фундаменты стоят на разной высоте.';
                joining=neighbour.deck;
            }
        }
        if(edits.size&&kind==='cellar'&&(joining!==null||highest-lowest>.15))
            return 'Для погреба нужен отдельный сухой участок с местом под откосы.';
        // Балкон висит над склоном: у дома земля может быть близко (фундамент не выше 1,2 м), дальше уходит вниз.
        if(edits.size&&kind==='balcony'&&(joining===null||joining-lowest<1))
            return 'Пристрой балкон к полу дома там, где земля уходит вниз на 1 м.';
        const deck=joining??(highest+plinth);
        if(highest>deck-.12)return 'Грунт выше края фундамента. Сначала выровняй участок кистью.';
        // no towers: where the ground can't be levelled (trees, stones, paths nearby) a steep
        // slope would leave a foundation taller than a person on its low side
        if(kind!=='balcony'&&deck-lowest>1.2)return 'Здесь слишком крутой склон. Выбери место ровнее или выровняй землю кистью («Участок» → «Выровнять землю»).';
        for(const block of edits.values()){
            block.deck=deck;
            if(kind==='balcony')block.balcony=block.railed=true;
        }
        return null;
    }
    // При движении пальца достаточно цены. Снимок изменяемых мест нужен
    // только при открытии подтверждения и в момент нажатия кнопки.
    function decorationPreview(edits,cost,preview){
        const plan={count:edits.size,cost};
        if(preview==='review'){
            plan.changes=Array.from(edits,([key,next])=>[key,landscape.get(key),next]);
            plan.replaced=plan.changes.filter(([,old,next])=>old&&next&&
                (old.type!==next.type||old.type==='flowers'&&old.flowers!==next.flowers)).length;
        }
        return plan;
    }
    function decorate(cells,tool,preview=false){
        if(globalThis.WorldWeather?.winter&&(tool==='willow'||flowerTypes.includes(tool)))
            return {count:0,cost:0,reason:'❄️ Земля замерзла. Садити можна навесні.'};
        if(!Object.hasOwn(landscapePrices,tool))return {count:0,cost:0};
        const edits=new Map(),willows=new Set([...landscape.values()].filter(v=>v.type==='willow'));
        if(Object.hasOwn(foundationFinishes,tool)){
            // the ground under new foundation blocks is levelled first, as for «Фундамент под комнату»
            const xs=cells.map(c=>c.x),zs=cells.map(c=>c.z);
            const level=cells.length?planLevel(Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs)):{edits:[]};
            const reason=planFoundation(cells,edits,foundationFinishes[tool],false,level.heightAt);
            if(reason)return {count:0,cost:0,reason};
            if(preview){
                const first=edits.values().next().value||landscapeAt(cells[0]?.x,cells[0]?.z);
                const plan=decorationPreview(edits,buildPrice(edits.size*landscapePrices[tool]),preview);
                if(preview==='review')plan.grades=level.edits;
                return {...plan,deck:first?.deck};
            }
            if(level.edits.length&&[...edits.keys()].some(k=>!landscape.get(k))){
                const cost=buildPrice(edits.size*landscapePrices[tool]);
                const parts=[{target:grades,edits:level.edits},{target:landscape,edits:Array.from(edits,([key,value])=>[key,landscape.get(key)??null,value])}];
                const result=commit(parts,cost,tool);
                return result.reason?{count:0,cost,reason:result.reason}:{count:edits.size,cost};
            }
        }else for(const {x,z} of cells){
            const key=x+','+z,old=landscape.get(key);
            if(edits.has(key))continue;
            if(Object.hasOwn(floorMaterials,tool)){
                if(old?.type!=='foundation')return {count:0,cost:0,reason:'Выдели только клетки фундамента для укладки пола.'};
                if(old.floor!==tool)edits.set(key,{...old,floor:tool});
                continue;
            }
            if(tool==='clearFlowers'){
                if(old?.type==='flowers')edits.set(key,null);
                continue;
            }
            if(tool==='clear'){
                if(old?.type==='foundation'&&[wallKey(x,z,'x'),wallKey(x,z+1,'x'),wallKey(x,z,'z'),wallKey(x+1,z,'z')].some(k=>walls.has(k)))
                    return {count:0,cost:0,reason:'Сначала разбери стены у этого блока.'};
                if(old)edits.set(key,null);continue;
            }
            if(borderMaterials.includes(tool)||tool==='unedge'){
                if(old?.type!=='flowers')continue;
                const current=old.edged?(old.border||'edge'):null;
                const border=tool==='unedge'?null:tool;
                if(current!==border)edits.set(key,{...old,edged:!!border,border,paid:true});
                continue;
            }
            // Не продаём дорожку или клумбу с пропуском посередине.
            if(beds.has(key))return {count:0,cost:0,reason:bedConflict};
            if(old?.type==='foundation'||!buildable(x,z))continue;
            const type=pathMaterials.includes(tool)?'path':flowerTypes.includes(tool)?'flowers':tool;
            if(type==='willow'&&[...willows].some(v=>Math.hypot(x-v.x,z-v.z)<4))continue;
            if(old?.type===type){
                if(type==='path'&&(old.material||'path')===tool)continue;
                if(type==='flowers'&&old.flowers===tool)continue;
                if(type==='willow')continue;
            }
            const next={x,z,type,flowers:type==='flowers'?tool:null,edged:old?.edged===true&&type==='flowers',paid:true};
            if(type==='path')next.material=tool;
            if(next.edged)next.border=old.border||'edge';
            edits.set(key,next);
            if(type==='willow')willows.add(next);
        }
        if(tool==='clear'&&buildingChecks.onCells){
            const removed=Array.from(edits.keys(),k=>landscape.get(k)).filter(c=>c?.type==='foundation');
            if(removed.length&&buildingChecks.onCells(removed))return {count:0,cost:0,reason:blockedFloor};
        }
        // Clearing a foundation block gives back half of what the block and its floor cost.
        const cost=buildPrice(priceRound([...edits.keys()].reduce((sum,key)=>{
            const old=landscape.get(key);
            return sum+(tool==='clear'&&old?.type==='foundation'?-refundCell(old):landscapePrices[tool]);
        },0)));
        if(preview)return decorationPreview(edits,cost,preview);
        if(!edits.size||buildShort(cost))return {count:0,cost,reason:edits.size?buildReason(cost):undefined};
        const previous=new Map();
        for(const [key,value] of edits){
            previous.set(key,landscape.get(key));
            if(value)landscape.set(key,value);else landscape.delete(key);
        }
        family.coins-=cost;
        if(!save()){
            for(const [key,value] of previous){if(value)landscape.set(key,value);else landscape.delete(key);}
            family.coins+=cost;return {count:0,cost,error:true};
        }
        rememberBuild(landscape,Array.from(edits,([key,value])=>[key,previous.get(key),value]),cost,tool);
        revision++;buildXp(cost);return {count:edits.size,cost};
    }
    // ---------- rooms ----------
    // «Комната»: one rectangle becomes foundation, floor and four walls. Walls already
    // standing on its edge are shared, so two rooms side by side never get a double wall.
    const roomStyle=Object.freeze({foundation:'foundation',wall:'whiteWall',floor:'laminate-3'});
    function commit(parts,cost,tool){
        const set=column=>{
            for(const {target,edits,hook} of parts){
                if(hook){hook(column===2);continue;}
                for(const change of edits){
                    if(target===grades){grades[change[0]]=change[column];if(change[column])graded.add(change[0]);else {graded.delete(change[0]);restoredSoil.add(change[0]);}}
                    else if(change[column])target.set(change[0],change[column]);else target.delete(change[0]);
                }
            }
        };
        if(buildShort(cost))return {reason:buildReason(cost)};
        set(2);family.coins-=cost;
        if(!save()){set(1);family.coins+=cost;return {reason:'Не удалось сохранить стройку.'};}
        rememberParts(parts,cost,tool);revision++;buildXp(cost);
        globalThis.GameAudio?.placement();
        if(parts.some(p=>p.target===grades))terrainRevision++;
        return {cost,count:parts.reduce((n,p)=>n+(p.edits?.length||0),0)};
    }
    // The house goes up in two steps, as the player asked: part 'foundation' lays the
    // plinth (and levels the ground), part 'walls' puts the floor and walls on top of it.
    function planRoom(a,b,style=roomStyle,part='walls'){
        if(Object.hasOwn(projectKinds,part))return draft(a,b,part);
        const x0=Math.min(a.x,b.x),x1=Math.max(a.x,b.x),z0=Math.min(a.z,b.z),z1=Math.max(a.z,b.z);
        const width=x1-x0+1,depth=z1-z0+1,plan={width,depth,cost:0,count:0,x0,x1,z0,z1,part};
        if(width<2||depth<2)return {...plan,reason:(part==='foundation'?'Фундамент':'Комната')+' — хотя бы 2 × 2 м.'};
        if(width>12||depth>12)return {...plan,reason:'Слишком большая: не больше 12 × 12 м.'};
        const cells=[];
        for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++)cells.push({x,z});
        if(part==='walls'){
            if(cells.some(({x,z})=>beds.has(x+','+z)))return {...plan,reason:bedConflict};
            const first=foundationAt(x0,z0);
            for(const {x,z} of cells){
                const f=foundationAt(x,z);
                if(!f)return {...plan,deck:first?.deck,reason:'Сначала построй фундамент: «Фундамент под комнату».'};
                if(Math.abs(f.deck-first.deck)>.01)return {...plan,deck:first.deck,reason:'Фундамент здесь на разной высоте.'};
            }
        }
        const land=new Map(),level=part==='foundation'&&style.kind!=='balcony'?planLevel(x0,x1,z0,z1,style.kind==='cellar'):{edits:[],heightAt:undefined};
        const reason=planFoundation(cells,land,foundationFinishes[style.foundation],true,level.heightAt,style.kind);
        if(reason)return {...plan,reason};
        let cost=land.size*landscapePrices[style.foundation];
        if(part==='foundation'){
            if(!land.size)return {...plan,deck:foundationAt(x0,z0)?.deck,reason:'Здесь фундамент уже есть.'};
            const landEdits=Array.from(land,([key,value])=>[key,landscape.get(key)??null,value]);
            const parts=[{target:landscape,edits:landEdits}];
            if(level.edits.length)parts.unshift({target:grades,edits:level.edits});
            return {...plan,deck:land.values().next().value.deck,cost:buildPrice(cost),count:landEdits.length,parts};
        }
        const deck=land.values().next().value?.deck??foundationAt(x0,z0)?.deck;
        for(const {x,z} of cells){
            const key=x+','+z,cell=land.get(key)||landscape.get(key);
            if(cell.floor)continue;   // a floor that is already laid stays
            land.set(key,{...cell,floor:style.floor,...(style.ceiling?{ceiling:style.ceiling}:{})});cost+=floorPrice(style.floor);
        }
        if(style.kind==='garage'){
            const mid=Math.floor((x0+x1)/2);
            for(let x=mid-1;x<=mid+1;x++)if(walls.has(wallKey(x,z1+1,'x'))||foundationAt(x,z1+1))
                return {...plan,reason:'Оставь свободный въезд с южной стороны.'};
        }
        const material=wallTools[style.wall],wallEdits=[];
        const edge=(x,z,axis)=>{
            const key=wallKey(x,z,axis);if(walls.has(key))return;
            const wall={x,z,axis,material,deck,paid:true};
            if(style.ceiling)wall.ceiling=style.ceiling;
            if(style.kind==='garage'&&axis==='x'&&z===z1+1&&Math.abs(x-Math.floor((x0+x1)/2))<=1)wall.gate=true;
            wallEdits.push([key,null,wall]);cost+=wallValue(wall);
        };
        for(let x=x0;x<=x1;x++){edge(x,z0,'x');edge(x,z1+1,'x');}
        for(let z=z0;z<=z1;z++){edge(x0,z,'z');edge(x1+1,z,'z');}
        if(!openDeck(style.kind)&&wallEdits.some(([,,w])=>buildingChecks.blocksWall?.(w)))return {...plan,reason:blockedEdge};
        const landEdits=Array.from(land,([key,value])=>[key,landscape.get(key)??null,value]);
        const parts=[{target:landscape,edits:landEdits},{target:walls,edits:wallEdits}];
        if(level.edits.length&&landEdits.some(e=>!e[1]))parts.unshift({target:grades,edits:level.edits});
        return {...plan,deck,cost:buildPrice(cost),count:landEdits.length+wallEdits.length,parts};
    }
    // «Стены и пол» пальцем (22.12.2026): рамка сама прилипает к готовому фундаменту.
    // Касание — вся площадка под пальцем (до 12 × 12), протяжка мимо края — только то, что лежит на фундаменте.
    function snapRoom(a,b){
        if(a.x===b.x&&a.z===b.z){
            const cells=roomCells(a.x,a.z);if(!cells)return {a,b};
            const has=new Set(cells.map(c=>c.x+','+c.z)),row=(x0,x1,z)=>{for(let x=x0;x<=x1;x++)if(!has.has(x+','+z))return false;return true;};
            let best=null;
            for(let x0=a.x;x0>a.x-12&&has.has(x0+','+a.z);x0--)for(let x1=a.x;x1<x0+12&&has.has(x1+','+a.z);x1++){
                let z0=a.z,z1=a.z;
                while(z1-z0<11&&row(x0,x1,z0-1))z0--;
                while(z1-z0<11&&row(x0,x1,z1+1))z1++;
                const area=(x1-x0+1)*(z1-z0+1);
                if(!best||area>best.area)best={area,a:{x:x0,z:z0},b:{x:x1,z:z1}};
            }
            return best?{a:best.a,b:best.b}:{a,b};
        }
        const x0=Math.min(a.x,b.x),x1=Math.max(a.x,b.x),z0=Math.min(a.z,b.z),z1=Math.max(a.z,b.z);
        if((x1-x0+1)*(z1-z0+1)>900)return {a,b};
        // на разной высоте берём ту площадку, которой в рамке больше
        const decks=new Map();
        for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
            const f=foundationAt(x,z);if(!f)continue;
            const k=f.deck.toFixed(2),d=decks.get(k)||{n:0,x0:x,x1:x,z0:z,z1:z};
            d.n++;d.x0=Math.min(d.x0,x);d.x1=Math.max(d.x1,x);d.z0=Math.min(d.z0,z);d.z1=Math.max(d.z1,z);decks.set(k,d);
        }
        const d=[...decks.values()].sort((p,q)=>q.n-p.n)[0];
        if(!d)return {a,b};
        // углы остаются на своих сторонах: рамка не «перевернётся» под пальцем
        return {a:{x:a.x<=b.x?d.x0:d.x1,z:a.z<=b.z?d.z0:d.z1},b:{x:a.x<=b.x?d.x1:d.x0,z:a.z<=b.z?d.z1:d.z0}};
    }
    // As in the Sims, a house on a slope does not stand on a tall plinth: the ground under
    // the new room (and a soft strip around it) is levelled to the middle height first.
    // Ground that can't be touched (trees, rocks, paths, other houses) stays as it is.
    // Фундамент тянут пальцем: рамка останавливается у края участка, грядки, дерева или воды,
    // а не краснеет вся (31.12.2026). Берём самый большой свободный прямоугольник от первой клетки к пальцу.
    function fitLand(a,b){
        const free=(x,z)=>{
            if(globalThis.landOwns&&!globalThis.landOwns(x,z)||beds.has(x+','+z))return false;
            const old=landscape.get(x+','+z);
            if(old?.type==='foundation')return true;
            if(old||!buildable(x,z)||buildingChecks.blocksTile?.(x,z))return false;
            for(const dx of [-.5,0,.5])for(const dz of [-.5,0,.5])if(surveyHeight(world,x+dx,z+dz)<water)return false;
            return true;
        };
        const w=Math.min(12,Math.abs(b.x-a.x)+1),d=Math.min(12,Math.abs(b.z-a.z)+1),sx=b.x<a.x?-1:1,sz=b.z<a.z?-1:1;
        let run=w,best=null;
        for(let j=0;j<d&&run;j++){
            let n=0;while(n<run&&free(a.x+sx*n,a.z+sz*j))n++;
            run=n;
            // полоска в одну клетку — не комната: выбираем её, только если шире нельзя
            const score=run*(j+1)-(Math.min(run,j+1)<2?1000:0);
            if(run&&(!best||score>best.score))best={score,w:run,d:j+1};
        }
        if(!best||w>1&&d>1&&Math.min(best.w,best.d)<2)return {a,b};
        return {a,b:{x:a.x+sx*(best.w-1),z:a.z+sz*(best.d-1)}};
    }
    function planLevel(x0,x1,z0,z1,cellar=false){
        const none={edits:[],heightAt:(x,z)=>surveyHeight(world,x,z)};
        const samples=[];
        for(let z=z0-.5;z<=z1+.5;z+=.5)for(let x=x0-.5;x<=x1+.5;x+=.5)if(!foundationAt(x,z))samples.push(surveyHeight(world,x,z));
        if(!samples.length)return none;
        samples.sort((a,b)=>a-b);
        if(!cellar&&samples.at(-1)-samples[0]<.25)return none;   // flat enough already
        // joined to a house that already stands: level to just under its floor
        let joining=null;
        for(let z=z0-1;z<=z1+1;z++)for(let x=x0-1;x<=x1+1;x++){const f=foundationAt(x,z);if(f){joining=f.deck;break;}}
        const target=cellar?samples[samples.length>>1]-1.8:Math.max(joining!==null?joining-plinth:samples[samples.length>>1],water+.08),band=cellar?4:1.5,change=new Map(),edits=[];
        for(let j=Math.max(1,Math.floor((z0-.5-band-top)*2));j<=Math.min(rows-2,Math.ceil((z1+.5+band-top)*2));j++)
            for(let i=Math.max(1,Math.floor((x0-.5-band-left)*2));i<=Math.min(cols-2,Math.ceil((x1+.5+band-left)*2));i++){
                const k=j*cols+i,{x,z}=coords(k);
                const out=Math.max(x0-.5-x,x-x1-.5,z0-.5-z,z-z1-.5,0);
                if(out>=band||!gradeable(x,z)||gradeConflict(x,z))continue;
                const t=1-out/band,w=out?t*t*(3-2*t):1,d=(target-surveyHeight(world,x,z))*w;
                if(Math.abs(d)<.002)continue;
                const next=Math.fround(grades[k]+d);change.set(k,next-grades[k]);edits.push([k,grades[k],next]);
            }
        const key=(x,z)=>Math.round((z-top)*2)*cols+Math.round((x-left)*2);
        return {edits,heightAt:(x,z)=>surveyHeight(world,x,z)+(change.get(key(x,z))||0)};
    }
    // «Снести комнату»: the floor and foundation of the touched room go, and so do its
    // walls, except a wall it shares with a neighbouring room. Half the price comes back.
    function roomCells(x,z){
        const start=foundationAt(x,z);if(!start)return null;
        const step=(x,z)=>[[x,z-1,wallKey(x,z,'x')],[x,z+1,wallKey(x,z+1,'x')],[x-1,z,wallKey(x,z,'z')],[x+1,z,wallKey(x+1,z,'z')]];
        const seen=new Map([[start.x+','+start.z,start]]),queue=[start];
        while(queue.length){
            const c=queue.pop();
            for(const [nx,nz,k] of step(c.x,c.z)){
                if(walls.has(k))continue;
                const n=foundationAt(nx,nz),key=nx+','+nz;
                if(n&&!seen.has(key)&&Math.abs(n.deck-c.deck)<.01){seen.set(key,n);queue.push(n);}
            }
            if(seen.size>400)return null;
        }
        return [...seen.values()];
    }
    // Есть ли у дома хоть один склон, над которым встанет балкон 2 × 2: иначе картинка в меню закрыта.
    function balconyFits(){
        for(const c of landscape.values()){
            if(c.type!=='foundation'||c.balcony)continue;
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                if(foundationAt(c.x+dx,c.z+dz)||c.deck-surveyHeight(world,c.x+dx*2.5,c.z+dz*2.5)<.8)continue;
                for(const side of [0,-1]){
                    const x=c.x+(dx>0?1:dx<0?-2:side),z=c.z+(dz>0?1:dz<0?-2:side);
                    if(!planRoom({x,z},{x:x+1,z:z+1},{...roomStyle,kind:'balcony'},'foundation').reason)return true;
                }
            }
        }
        return false;
    }
    // «Второй этаж» (31.12.2026): высокая комната встаёт сбоку от готовой, вплотную, и сразу с лестницей.
    // На клетке участка может быть только один пол, поэтому место под ней закрыто стеной.
    // Сторону выбирает касание: берём ближайшую к пальцу, где всё помещается.
    const isStorey=(high,low)=>!!high&&!!low&&Math.abs(high.deck-low.deck-(low.ceiling??wallHeight))<.02;
    const lowSide=c=>[[0,1],[1,0],[0,-1],[-1,0]].some(([dx,dz])=>isStorey(c,foundationAt(c.x+dx,c.z+dz)));
    function planUpstairs(px,pz){
        const none={cost:0,count:0},rooms=[],seen=new Set();
        for(const c of landscape.values()){
            if(c.type!=='foundation'||c.balcony||!c.floor||seen.has(c))continue;
            if(globalThis.landOwns&&!globalThis.landOwns(c.x,c.z))continue;
            const cells=roomCells(c.x,c.z)||[c];for(const n of cells)seen.add(n);
            if(cells.some(lowSide))continue;   // третьего этажа нет
            rooms.push({cells,far:Math.min(...cells.map(n=>Math.hypot(n.x-px,n.z-pz)))});
        }
        if(!rooms.length)return {...none,reason:'Сначала построй фундамент и комнату.'};
        rooms.sort((a,b)=>a.far-b.far);
        let reason=null;
        for(const {cells} of rooms){
            const near=cells.reduce((a,b)=>Math.hypot(b.x-px,b.z-pz)<Math.hypot(a.x-px,a.z-pz)?b:a);
            const box=snapRoom(near,near),room={x0:box.a.x,x1:box.b.x,z0:box.a.z,z1:box.b.z},{x0,x1,z0,z1}=room;
            const sides=[{dx:0,dz:-1,d:pz-z0+.5},{dx:0,dz:1,d:z1+.5-pz},{dx:-1,dz:0,d:px-x0+.5},{dx:1,dz:0,d:x1+.5-px}].sort((a,b)=>a.d-b.d);
            for(const side of sides){
                const alongX=!!side.dz,from=alongX?x0:z0,to=alongX?x1:z1,goal=alongX?px:pz;
                // лестнице нужны три клетки и ещё одна, чтобы подойти к первой ступеньке
                if((alongX?z1-z0:x1-x0)<3||to-from<2){reason??='Для лестницы нужна комната хотя бы 4 × 4 м.';continue;}
                for(const depth of [4,3])for(let width=Math.min(5,to-from+1);width>=3;width--){
                    const starts=[];for(let a=from;a+width-1<=to;a++)starts.push(a);
                    starts.sort((a,b)=>Math.abs(a+(width-1)/2-goal)-Math.abs(b+(width-1)/2-goal));
                    for(const a of starts){
                        const plan=storeyPlan(room,side,a,width,depth,goal);
                        if(!plan.reason)return plan;
                        reason??=plan.reason;
                    }
                }
            }
        }
        return {...none,reason};
    }
    function storeyPlan(room,{dx,dz},a,width,depth,goal){
        const alongX=!!dz,b=a+width-1,line=dz<0?room.z0:dz>0?room.z1+1:dx<0?room.x0:room.x1+1;   // стена между этажами
        const inner=dx+dz<0?line:line-1,low=foundationAt(alongX?a:inner,alongX?inner:a),fail=reason=>({cost:0,count:0,reason});
        const deck=low.deck+(low.ceiling??wallHeight),far=line+(dx+dz<0?-depth:depth),c0=Math.min(line,far),c1=Math.max(line,far)-1;
        const x0=alongX?a:c0,x1=alongX?b:c1,z0=alongX?c0:a,z1=alongX?c1:b;
        const edge=n=>alongX?wallKey(n,line,'x'):wallKey(line,n,'z'),joint=[];
        for(let n=a;n<=b;n++)joint.push(edge(n));
        if(joint.some(k=>globalThis.wallOpenings?.has(k)))return fail('Сначала убери двери и окна этой комнаты.');
        if(buildingChecks.hungOn?.(joint))return fail('Сначала убери вещь с этой стены.');
        if([...projects.values()].some(p=>overlaps(p,{x0,x1,z0,z1})))return fail('Здесь уже есть чертёж.');
        const cells=[],land=new Map(),busy='Для второго этажа нужен свободный сухой участок.';
        for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
            if(landscape.has(x+','+z))return fail(busy);
            // другая комната рядом: её стена заняла бы место стены второго этажа
            for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const across=alongX?j===-dz&&z+j===inner:i===-dx&&x+i===inner;
                if(!across&&foundationAt(x+i,z+j))return fail(busy);
            }
            cells.push({x,z});
        }
        const level=planLevel(x0,x1,z0,z1),reason=planFoundation(cells,land,foundationFinish(low),true,level.heightAt);
        if(reason)return fail(reason);
        for(const cell of land.values()){cell.deck=deck;cell.floor=low.floor;if(low.floorTint)cell.floorTint=low.floorTint;}
        const like=joint.map(k=>walls.get(k)).find(Boolean)||[...walls.values()].find(w=>onDeck(w,low.deck)&&w.x>=room.x0&&w.x<=room.x1+1&&w.z>=room.z0&&w.z<=room.z1+1);
        const material=like?.material??wallTools[roomStyle.wall],wallEdits=[];
        // Лестница — та клетка стены, которая ближе к пальцу и где внизу свободно.
        const spots=[];for(let n=a;n<=b;n++)spots.push(n);
        spots.sort((p,q)=>Math.abs(p-goal)-Math.abs(q-goal));
        let stair,top;
        for(const n of spots){
            stair=buildingChecks.stairTo?.({x:alongX?n:line-.5,z:alongX?line-.5:n,dx,dz,y:low.deck,joint});
            if(stair!==null){top=n;break;}
        }
        if(top===undefined)return fail('Сначала убери мебель из этой комнаты.');
        const put=(x,z,axis)=>{
            const key=wallKey(x,z,axis),old=walls.get(key)??null,open=key===edge(top);
            if(old||!open)wallEdits.push([key,old,open?null:{x,z,axis,material,deck,paid:true}]);
        };
        for(let x=x0;x<=x1;x++){put(x,z0,'x');put(x,z1+1,'x');}
        for(let z=z0;z<=z1;z++){put(x0,z,'z');put(x1+1,z,'z');}
        const landEdits=Array.from(land,([key,value])=>[key,null,value]);
        const parts=[{target:landscape,edits:landEdits},{target:walls,edits:wallEdits}];
        if(level.edits.length)parts.unshift({target:grades,edits:level.edits});
        const cost=buildPrice(landEdits.reduce((n,e)=>n+cellValue(e[2]),0)+wallEdits.reduce((n,e)=>n+wallValue(e[2]),0))+(stair?.cost||0);
        return {x0,x1,z0,z1,width:x1-x0+1,depth:z1-z0+1,deck,room,base:low.deck,cost,count:landEdits.length+wallEdits.length,parts,stair,cells:landEdits.map(e=>e[2])};
    }
    function buildUpstairs(x,z){
        const plan=planUpstairs(x,z);
        if(plan.reason)return plan;
        const parts=plan.stair?[...plan.parts,{hook:plan.stair.hook}]:plan.parts,result=commit(parts,plan.cost,'upstairs');
        // вещи наверху не должны повиснуть в воздухе, если этаж отменить
        if(!result.reason)undoStack.at(-1).reason=redo=>!redo&&buildingChecks.onCells?.(plan.cells)?blockedFloor:null;
        return {...plan,...result};
    }
    function planRemoveRoom(x,z){
        const cells=roomCells(Math.round(x),Math.round(z));
        if(!cells)return {count:0,cost:0,reason:'Коснись пола комнаты, которую хочешь снести.'};
        if(globalThis.landOwns&&cells.some(c=>!globalThis.landOwns(c.x,c.z)))
            return {count:0,cost:0,reason:foreignLand};
        const inside=new Set(cells.map(c=>c.x+','+c.z)),landEdits=[],wallEdits=[];let cost=0;
        for(const c of cells){landEdits.push([c.x+','+c.z,c,null]);cost-=refundCell(c);}
        const seen=new Set();
        for(const c of cells)for(const [k,nx,nz] of [[wallKey(c.x,c.z,'x'),c.x,c.z-1],[wallKey(c.x,c.z+1,'x'),c.x,c.z+1],[wallKey(c.x,c.z,'z'),c.x-1,c.z],[wallKey(c.x+1,c.z,'z'),c.x+1,c.z]]){
            const w=walls.get(k),next=foundationAt(nx,nz);if(seen.has(k))continue;
            if(isStorey(next,c)&&(!w||onDeck(w,next.deck)))return {count:0,cost:0,reason:'Сначала снеси второй этаж.'};
            // Комната под этим этажом получает свою стену обратно, в том числе на месте лестницы.
            if(isStorey(c,next)&&(!w||onDeck(w,c.deck))){
                if(globalThis.wallOpenings?.has(k))return {count:0,cost:0,reason:'Сначала убери двери и окна этой комнаты.'};
                seen.add(k);
                const like=w??[...walls.values()].find(v=>onDeck(v,c.deck)&&[[v.x,v.z],v.axis==='x'?[v.x,v.z-1]:[v.x-1,v.z]].some(p=>inside.has(p.join())));
                const [i,j]=k.slice(2).split(',').map(Number),wall={x:i,z:j,axis:k[0],material:like?.material??wallTools[roomStyle.wall],deck:next.deck,paid:true};
                if(next.ceiling)wall.ceiling=next.ceiling;
                wallEdits.push([k,w??null,wall]);cost-=refundWall(w);continue;
            }
            if(!w)continue;seen.add(k);
            // Only a floor at this wall's height can support it after demolition.
            if(onDeck(foundationAt(nx,nz),w.deck)&&!inside.has(nx+','+nz))continue;
            if(globalThis.wallOpenings?.has(k)&&!buildingChecks.sellsDoor?.(k))return {count:0,cost:0,reason:'Сначала убери двери и окна этой комнаты.'};
            wallEdits.push([k,w,null]);cost-=refundWall(w);
        }
        if(globalThis.furnitureOnCells?.(cells))return {count:0,cost:0,reason:'Сначала убери мебель из этой комнаты.'};
        const hung=buildingChecks.hungOn?.(wallEdits.map(([key])=>key)),rails=buildingChecks.railsOn?.(cells);
        cost=priceRound(cost)-(hung?.back||0)-(rails?.back||0);
        const parts=[{target:walls,edits:wallEdits},{target:landscape,edits:landEdits}];
        if(hung)parts.push({hook:hung.hook});
        if(rails)parts.push({hook:rails.hook});
        const fill=fillPit(cells);if(fill.length)parts.push({target:grades,edits:fill});
        return {count:landEdits.length+wallEdits.length,cost,cells:cells.length,parts,sold:hung?.ids};
    }
    // Пол погреба: он вырыт ниже прежней земли.
    const underground=c=>c.deck<surveyHeight(world,c.x,c.z)-gradeOffset(c.x,c.z)-.7;
    // Снесли погреб — яма под ним засыпается до прежней земли (31.12.2026: оставалась дыра 1,8 м).
    // Землю под соседними постройками, грядками и на чужом участке не трогаем.
    function fillPit(cells){
        const gone=new Set(cells.map(c=>c.x+','+c.z)),edits=[],band=4;
        const xs=cells.map(c=>c.x),zs=cells.map(c=>c.z),x0=Math.min(...xs),x1=Math.max(...xs),z0=Math.min(...zs),z1=Math.max(...zs);
        if(!cells.every(underground))return edits;
        const busy=(x,z)=>{
            for(let j=Math.ceil(z-1);j<=z+1;j++)for(let i=Math.ceil(x-1);i<=x+1;i++)if(!gone.has(i+','+j)&&foundationAt(i,j))return true;
            return !!gradeConflict(x,z,true);
        };
        for(let j=Math.max(1,Math.floor((z0-.5-band-top)*2));j<=Math.min(rows-2,Math.ceil((z1+.5+band-top)*2));j++)
            for(let i=Math.max(1,Math.floor((x0-.5-band-left)*2));i<=Math.min(cols-2,Math.ceil((x1+.5+band-left)*2));i++){
                const k=j*cols+i;if(!(grades[k]<-.002))continue;
                const p=coords(k);if(!busy(p.x,p.z))edits.push([k,grades[k],0]);
            }
        return edits;
    }
    function removeRoom(x,z){
        const plan=planRemoveRoom(x,z);
        if(plan.reason||!plan.count)return plan;
        return {...plan,...commit(plan.parts,plan.cost,'removeRoom')};
    }
    // A drawing reserves no physical space. Validate the site again at each stage.
    const projects=new Map();
    const timber={get:()=>family.logs,set:(_,v)=>{family.logs=v;},delete:()=>{family.logs=0;}};
    const timberCost=p=>Math.ceil((p.x1-p.x0+1)*(p.z1-p.z0+1)/4);
    const overlaps=(p,q)=>p.x0<=q.x1&&q.x0<=p.x1&&p.z0<=q.z1&&q.z0<=p.z1;
    function draft(a,b,kind){
        const plan=planRoom(a,b,{...roomStyle,kind},'foundation');
        if(plan.reason)return plan;
        if(projects.size>=24)return {...plan,reason:'Сначала заверши один из 24 проектов.'};
        if([...projects.values()].some(p=>overlaps(p,plan)))return {...plan,reason:'Здесь уже есть чертёж.'};
        if(plan.count!==plan.width*plan.depth)return {...plan,reason:'Для чертежа выбери свободную землю.'};
        const {x0,x1,z0,z1,deck}=plan;
        if(kind==='garage'&&(plan.width<5||plan.depth<5))return {...plan,reason:'Для гаража нужно хотя бы 5 × 5 м.'};
        const project={x0,x1,z0,z1,deck,kind,ceiling:kind==='garage'?3.2:wallHeight,base:false,logs:0};
        return {...plan,cost:0,count:1,parts:[{target:projects,edits:[[x0+','+z0,null,project]]}]};
    }
    function quarryDiscount(){
        return (family.quarry_sand>0?5:0)+(family.quarry_stone>0?5:0);
    }
    function estimate(p){
        const a={x:p.x0,z:p.z0},b={x:p.x1,z:p.z1};
        const stage=p.base?'walls':'foundation';
        const plan=planRoom(a,b,{...roomStyle,kind:p.kind,ceiling:p.ceiling},stage);
        if(plan.reason)return plan;
        if(!p.base&&plan.count!==plan.width*plan.depth)return {reason:'Площадка занята.'};
        if(p.base&&plan.parts.find(part=>part.target===landscape).edits.length!==plan.width*plan.depth)
            return {reason:'Пол уже изменён. Сними чертёж, чтобы вернуть брёвна.'};
        if(!p.base&&quarryDiscount()){
            plan.discount=Math.floor(plan.cost*quarryDiscount()/100);
            plan.cost-=plan.discount;
        }
        if(p.base&&openDeck(p.kind)){
            const floor=plan.parts.find(part=>part.target===landscape);
            return {...plan,parts:[floor],count:floor.edits.length,cost:buildPrice(floor.edits.length*floorPrice(roomStyle.floor))};
        }
        return plan;
    }
    function projectAction(key,action,quote){
        const p=projects.get(key);
        if(!p)return {reason:'Чертёж уже закрыт.'};
        const record=(after,cost=0,parts=[],change=0)=>{
            const batch=[...parts,{target:projects,edits:[[key,p,after]]}];
            if(change)batch.push({target:timber,edits:[['logs',family.logs,family.logs+change]]});
            return commit(batch,cost,p.kind);
        };
        if(action==='cancel')return record(null,0,[],p.logs);
        const plan=estimate(p);
        if(plan.reason)return plan;
        if(action==='height'&&!p.base&&!openDeck(p.kind)&&p.kind!=='cellar'){
            return record({...p,ceiling:p.ceiling===3.6?2.6:p.ceiling===2.6?3.2:3.6});
        }
        const left=timberCost(p)-p.logs;
        if(action==='deliver'){
            const n=Math.min(left,family.logs);
            if(!n)return {reason:'Нет брёвен для доставки.'};
            return record({...p,logs:p.logs+n},0,[],-n);
        }
        if(action!=='build'||quote!==buildQuoteKey(plan))return {reason:'Смета изменилась. Проверь стоимость ещё раз.'};
        if(p.base&&left)return {reason:'Доставь оставшиеся брёвна.'};
        if(p.base&&openDeck(p.kind)){
            // настил готов: вокруг него сразу встают перила, как на картинке в меню
            const cells=plan.parts.find(part=>part.target===landscape).edits.map(([,,cell])=>cell);
            const hook=buildingChecks.rimRails?.(cells,p.deck,p.kind);
            if(hook)plan.parts.push({hook});
        }
        return record(p.base?null:{...p,deck:plan.deck,base:true},p.base?Math.max(0,plan.cost-p.logs*logSale):plan.cost,plan.parts);
    }
    function buildRoom(a,b,style=roomStyle,part='walls'){
        const plan=planRoom(a,b,style,part);
        if(plan.reason)return plan;
        if(!plan.count)return {...plan,reason:'Здесь уже стоит такая комната.'};
        return {...plan,...commit(plan.parts,plan.cost,part==='foundation'?'roomFoundation':part==='walls'?'room':part)};
    }
    // ---------- moving a wall ----------
    // A run is one straight side of a room: the sections in line with the touched one,
    // up to the corners or to where another wall meets it.
    function wallRun(key){
        const w=walls.get(key);if(!w)return null;
        const here=k=>onDeck(walls.get(k),w.deck);
        const axis=w.axis,line=axis==='x'?w.z:w.x,at=n=>here(axis==='x'?wallKey(n,line,'x'):wallKey(line,n,'z'));
        const junction=v=>axis==='x'?here(wallKey(v,line-1,'z'))||here(wallKey(v,line,'z'))
            :here(wallKey(line-1,v,'x'))||here(wallKey(line,v,'x'));
        let from=axis==='x'?w.x:w.z,to=from;
        while(at(from-1)&&!junction(from))from--;
        while(at(to+1)&&!junction(to+1))to++;
        return {axis,line,from,to,deck:w.deck};
    }
    // Slide a run by n metres across itself. The room grows (new foundation and floor
    // like the room's own) or shrinks (half of the removed blocks is given back); the
    // side walls at both ends are stretched or shortened to keep the room closed.
    function planMove(run,n){
        const {axis,line,from,to}=run,dir=Math.sign(n),target=line+n;
        const plan={run,n,cost:0,count:0,parts:[]};
        if(!n)return plan;
        const runKey=(a,l)=>axis==='x'?wallKey(a,l,'x'):wallKey(l,a,'z');
        const sideKey=(v,c)=>axis==='x'?wallKey(v,c,'z'):wallKey(c,v,'x');
        const xz=(a,c)=>axis==='x'?{x:a,z:c}:{x:c,z:a};
        const cellAt=(a,c)=>{const p=xz(a,c);return foundationAt(p.x,p.z);};
        const c0=dir>0?line:target,c1=dir>0?target-1:line-1,behind=dir>0?line-1:line;
        const runKeys=new Set();for(let a=from;a<=to;a++)runKeys.add(runKey(a,line));
        const wallMap=new Map(),land=new Map();
        const setWall=(key,value)=>{if(wallMap.has(key))wallMap.get(key)[2]=value;else wallMap.set(key,[key,walls.get(key)??null,value]);};
        let cost=0;
        for(let a=from;a<=to;a++){
            const key=runKey(a,line);
            if(!onDeck(walls.get(key),run.deck))return {...plan,reason:'Стена изменилась. Коснись её ещё раз.'};
            setWall(key,null);
        }
        // Сквозь другую стену не протащить: оставалась пристройка без боковых стен (22.12.2026).
        for(let a=from;a<=to;a++)for(let l=line+dir;l!==target;l+=dir)
            if(onDeck(walls.get(runKey(a,l)),run.deck))return {...plan,reason:'Внутри мешает другая стена.'};
        for(let a=from;a<=to;a++){
            const w=walls.get(runKey(a,line)),key=runKey(a,target),p=xz(a,target);
            if(walls.has(key)&&!onDeck(walls.get(key),run.deck))return {...plan,reason:'Здесь стена другого этажа.'};
            if(walls.has(key)&&!wallMap.has(key))continue;   // meets a wall that is already there
            setWall(key,{...w,x:p.x,z:p.z});
        }
        const grow=[];
        for(let a=from;a<=to;a++){
            const back=cellAt(a,behind),supported=onDeck(back,run.deck);
            for(let c=c0;c<=c1;c++){
                const cell=cellAt(a,c),p=xz(a,c),key=p.x+','+p.z;
                if(globalThis.landOwns&&!globalThis.landOwns(p.x,p.z))return {...plan,reason:foreignLand};
                if(cell&&!onDeck(cell,run.deck))return {...plan,reason:'Здесь фундамент другого этажа.'};
                if(!supported){
                    if(cell){land.set(key,[key,cell,null]);cost-=refundCell(cell);}
                }else if(!cell)grow.push({...p,from:back});
            }
        }
        if(grow.length){
            const fresh=new Map(),xs=grow.map(g=>g.x),zs=grow.map(g=>g.z);
            var level=planLevel(Math.min(...xs),Math.max(...xs),Math.min(...zs),Math.max(...zs));
            const reason=planFoundation(grow,fresh,foundationFinish(grow[0].from),false,level.heightAt,undefined,true);
            if(reason)return {...plan,reason};
            for(const g of grow){
                const key=g.x+','+g.z,cell={...fresh.get(key),finish:foundationFinish(g.from)};
                if(Math.abs(cell.deck-g.from.deck)>.01)return {...plan,reason:'Здесь земля на другой высоте.'};
                if(g.from.floor)cell.floor=g.from.floor;
                if(g.from.ceiling)cell.ceiling=g.from.ceiling;
                if(g.from.floorTint)cell.floorTint=g.from.floorTint;
                land.set(key,[key,null,cell]);cost+=cellValue(cell);
            }
        }
        for(const v of [from,to+1]){
            const back=walls.get(sideKey(v,behind)),extend=onDeck(back,run.deck);
            const ahead=onDeck(walls.get(sideKey(v,dir>0?line:line-1)),run.deck);
            for(let c=c0;c<=c1;c++){
                const key=sideKey(v,c),p=axis==='x'?{x:v,z:c}:{x:c,z:v};
                if(extend&&!ahead&&!walls.has(key)){const wall={...back,...p,paid:true};setWall(key,wall);cost+=wallValue(wall);}
                else if(ahead&&!extend&&onDeck(walls.get(key),run.deck)){
                    if(globalThis.wallOpenings?.has(key))return {...plan,reason:'Сначала убери дверь или окно с боковой стены.'};
                    setWall(key,null);cost-=refundWall(walls.get(key));
                }
            }
        }
        // Every wall left standing must keep a foundation block beside it.
        const finalCell=(x,z)=>{const k=x+','+z;return land.has(k)?land.get(k)[2]:foundationAt(x,z);};
        const finalWall=k=>wallMap.has(k)?!!wallMap.get(k)[2]:walls.has(k);
        for(const [key,,value] of wallMap.values()){
            if(!value)continue;
            const other=value.axis==='x'?[value.x,value.z-1]:[value.x-1,value.z];
            if(!onDeck(finalCell(value.x,value.z),value.deck)&&!onDeck(finalCell(...other),value.deck))return {...plan,reason:'Так стена окажется без фундамента.'};
        }
        for(const [key,,value] of land.values()){
            if(value)continue;
            const [x,z]=key.split(',').map(Number);
            for(const k of [wallKey(x,z,'x'),wallKey(x,z+1,'x'),wallKey(x,z,'z'),wallKey(x+1,z,'z')])
                if(finalWall(k)){
                    const w=wallMap.get(k)?.[2]||walls.get(k),other=w.axis==='x'?(w.z===z?[x,z-1]:[x,z+1]):(w.x===x?[x-1,z]:[x+1,z]);
                    if(!onDeck(finalCell(...other),w.deck))return {...plan,reason:'Внутри мешает другая стена.'};
                }
        }
        const wallEdits=[...wallMap.values()].filter(([,old,value])=>old!==value);
        const landEdits=[...land.values()];
        // Мебель у стены и на её пути едет внутрь комнаты. Не помещается — стену так не сдвинуть.
        const shift=buildingChecks.planShift?.(run,n,wallEdits,landEdits);
        if(shift===null)return {...plan,reason:'Сначала убери мебель из этой комнаты.'};
        plan.shift=shift;
        const hung=buildingChecks.hungOn?.(wallEdits.filter(([key,,value])=>!value&&!runKeys.has(key)).map(([key])=>key));
        plan.cost=buildPrice(priceRound(cost))-(hung?.back||0);plan.count=wallEdits.length+landEdits.length;
        plan.parts=[{target:landscape,edits:landEdits},{target:walls,edits:wallEdits}];
        if(hung)plan.parts.push({hook:hung.hook});
        if(level?.edits.length)plan.parts.unshift({target:grades,edits:level.edits});
        plan.deck=run.deck;
        // дом растёт (+) или уменьшается (−): по этому знаку рисуется подсказка
        plan.grows=grow.length?1:landEdits.length?-1:0;
        return plan;
    }
    function moveWall(run,n){
        const plan=planMove(run,n);
        if(plan.reason||!plan.n)return plan;
        // doors, windows and furniture by the wall travel with it
        if(plan.shift)plan.parts.push({hook:plan.shift});
        return {...plan,...commit(plan.parts,plan.cost,'moveWall')};
    }
    try{
        lastSave=localStorage.getItem(storage)??null;
        const data=JSON.parse(lastSave);
        job?.restore(data?.shift);
        const valid=n=>Number.isSafeInteger(n)&&n>=0;
        for(const p of Array.isArray(data?.projects)?data.projects.slice(0,24):[]){
            if(!p||![p.x0,p.x1,p.z0,p.z1].every(n=>Number.isInteger(n)&&Math.abs(n)<10000)||
                !Number.isFinite(p.deck)||!Object.hasOwn(projectKinds,p.kind)||![2.6,3.2,3.6].includes(p.ceiling)||typeof p.base!=='boolean'||
                ![p.x1-p.x0,p.z1-p.z0].every(n=>n>=1&&n<12)||!valid(p.logs)||p.logs>timberCost(p)||
                [...projects.values()].some(q=>overlaps(p,q)))continue;
            projects.set(p.x0+','+p.z0,p);
        }
        family.cars={};
        for(const [id,c] of Object.entries({...(job?{}:readNewCars()),...data?.family?.cars})){
            if(/^(urban-(west|east)-[0-3]|offroad-[0-6])$/.test(id)&&c&&[c.x,c.z,c.rot].every(Number.isFinite)&&
                Math.max(Math.abs(c.x),Math.abs(c.z))<10000)family.cars[id]={x:c.x,z:c.z,rot:c.rot,...carTune(c)};
        }
        // Тюнинг трактора, JCB и самосвала (garage.js): цвет и обвес.
        family.farm={};
        for(const k of ['tractor','jcb','tipper']){
            const f=data?.family?.farm?.[k];if(!f||typeof f!=='object')continue;
            const out={};
            if(Number.isInteger(f.paint)&&f.paint>=0&&f.paint<=0xffffff)out.paint=f.paint;
            for(const t of ['beacon','lamps','ballast'])if(f[t]===true)out[t]=true;
            if(Number.isFinite(f.hp)&&f.hp<100)out.hp=Math.max(0,Math.round(f.hp));
            if(f.tyre===1||f.tyre===2)out.tyre=f.tyre;
            if(Object.keys(out).length)family.farm[k]=out;
        }
        family.gateStyle=typeof data?.family?.gateStyle==='string'&&/^[a-z]{2,12}$/.test(data.family.gateStyle)?data.family.gateStyle:undefined;
        for(const id of Object.keys(handTools))family.tools[id]=data?.family?.tools?.[id]===true;
        for(const p of data?.piles||[]){
            if(p&&Number.isInteger(p.x)&&Number.isInteger(p.z)&&Number.isFinite(p.yaw)&&
                (world.frontier?world.frontier.within(p.x,p.z):p.x>=world.x&&p.z>=world.z&&p.x<world.x+world.width&&p.z<world.z+world.depth))
                piles.set(p.x+','+p.z,{x:p.x,z:p.z,yaw:p.yaw});
        }
        for(const key of data?.felled||[])if(typeof key==='string'){
            const [x,z]=key.split(',').map(Number);
            if(forest.has(key)||(Number.isInteger(x)&&Number.isInteger(z)&&wildTree(x,z)))felled.add(key);
        }
        for(const id of goods){
            const item=data?.family?.depot?.[id];
            if(item&&Number.isSafeInteger(item.n)&&item.n>0&&item.n<=99&&Number.isSafeInteger(item.time)&&item.time>0)
                family.depot[id]={n:item.n,time:Math.min(item.time,Date.now())};
        }
        for(const key of ['coins','logs','xp','dug','sown','picked','quarry_sand','quarry_stone','pit_sand','pit_stone']){
            if(valid(data?.family?.[key]))family[key]=data.family[key];
        }
        // Сохраняем имущество в той же записи, что и баланс, в том числе при
        // сохранении из экранов, где нет интерфейса недвижимости.
        if(data?.family?.properties&&typeof data.family.properties==='object'){
            const owned=data.family.properties;
            family.properties=typeof PropertyBook==='undefined'?owned:PropertyBook.restore(owned);
        }
        // Съёмные квартиры, мебель в них и дружба с соседями (apartments.js).
        if(data?.family?.flats)family.flats=typeof Apartments==='undefined'?data.family.flats:Apartments.restore(data.family.flats);
        if(data?.family?.wallet?.version===1)family.wallet=data.family.wallet;
        const work=data?.family?.propertyWork;
        if(valid(work?.orders)&&valid(work.nextOrder))family.propertyWork={orders:work.orders,nextOrder:work.nextOrder};
        // Old games allowed fishing without buying a rod. Keep it for families with a catch.
        if(data?.family?.tools?.rod===undefined && Object.values(catches).some(n=>n>0))family.tools.rod=true;
        if(data?.family && !data.family.starterBudget && !family.tools.spade && !family.tools.rod && !family.dug){
            family.coins=Math.max(family.coins,startingCoins);
        }
        // Building used to be free; games saved before it cost money get the new starting budget once.
        if(data?.family && !data.family.buildBudget)family.coins=Math.max(family.coins,startingCoins);
        if(valid(data?.family?.policePaidAt))family.policePaidAt=data.family.policePaidAt;
        if(data?.family?.professions?.version===1)family.professions=data.family.professions;
        const paid=data?.family?.paid;
        if(valid(paid?.day)){
            family.paid={day:paid.day};
            for(const key of Object.keys(globalThis.GameBalance?.daily||{}))if(valid(paid[key]))family.paid[key]=paid[key];
        }
        if(valid(data?.family?.workStart)&&data.family.workStart<=family.dug)family.workStart=data.family.workStart;
        if(valid(data?.family?.workPicked)&&data.family.workPicked<=family.picked)family.workPicked=data.family.workPicked;
        for(const crop of [...Object.keys(gardenCrops),...Object.keys(farmGoods),...Object.keys(wildGoods)]){
            if(valid(data?.family?.harvest?.[crop]))family.harvest[crop]=data.family.harvest[crop];
        }
        for(const group of ['fishUsed','cooked','satiety','mealTime']){
            for(const key of Object.keys(family[group])){
                const n=data?.family?.[group]?.[key];
                if(valid(n))family[group][key]=group==='satiety'?Math.min(100,n):n;
            }
        }
        // Номера клеток зависят от размера мира (у живущих в районе он больше долины).
        // Старые сохранения — по сетке долины; переводим номер через координаты.
        const V=world.valley||world,grid=Array.isArray(data?.grid)&&data.grid.length===3&&data.grid.every(Number.isFinite)?data.grid:[V.x-.5,V.z-.5,2*(V.width-1)+1];
        const same=grid[0]===left&&grid[1]===top&&grid[2]===cols;
        const remap=k=>{
            if(same||!Number.isInteger(k))return k;
            const i=Math.round((grid[0]+(k%grid[2])*.5-left)*2),j=Math.round((grid[1]+Math.floor(k/grid[2])*.5-top)*2);
            return i<0||j<0||i>=cols||j>=rows?-1:j*cols+i;
        };
        for(let [k,v] of data?.grades||[]){
            k=remap(k);
            if(Number.isInteger(k)&&k>=0&&k<grades.length&&Number.isFinite(v)){grades[k]=v;graded.add(k);}
        }
        for(const pair of Array.isArray(data?.ruts)?data.ruts:[]){
            if(!Array.isArray(pair))continue;
            const k=remap(pair[0]),d=pair[1];
            if(graded.has(k)&&Number.isFinite(d)&&d>0&&d<=.220001)rutDepth.set(k,Math.min(d,.22));
        }
        const born=(target,list,ok)=>{for(const r of Array.isArray(list)?list:[]){
            if(!Array.isArray(r))continue;const k=remap(r[0]);
            if(ok(k)&&Number.isFinite(r[1])&&Number.isFinite(r[2])&&r[2]>=r[1])target.set(k,[r[1],r[2]]);
        }};
        born(rutBorn,data?.rutBorn,k=>rutDepth.has(k));
        for(const r of Array.isArray(data?.pits)?data.pits:[]){
            if(!Array.isArray(r))continue;const k=remap(r[0]);
            if(!graded.has(k)||!Number.isFinite(r[1])||Math.abs(r[1])>50)continue;
            pitRest.set(k,r[1]);
            if(Number.isFinite(r[2])&&Number.isFinite(r[3])&&r[3]>=r[2])pitBorn.set(k,[r[2],r[3]]);
        }
        wild?.restore(data?.wildRuts,data?.excavation);
        pit?.restore(data?.quarry);
        if(Array.isArray(data?.permits))for(const key of data.permits)if(typeof key==='string')permits.add(key);
        tyreHistory?.restore(data?.tyres);
        for(let [k,v] of data?.loose||[]){k=remap(k);if(graded.has(k)&&Number.isFinite(v)&&v>0&&v<100)loose[k]=v;}
        if(Array.isArray(data?.bulk))for(const pair of data.bulk){
            if(!Array.isArray(pair))continue;
            const k=remap(pair[0]);
            if(graded.has(k)&&loose[k]>0)bulk.set(k,validDensity(pair[1]));
        }
        if(Array.isArray(data?.bare)){
            for(let [k,v] of data.bare){k=remap(k);if(Number.isInteger(k)&&k>=0&&k<disturb.length&&v>0&&v<50)disturb[k]=v;}
        }else{
            // старые сохранения: «голая земля» была целыми метрами вокруг любого касания —
            // оставляем голой только ту землю, где правда что-то срезано или насыпано
            const old=new Set((data?.scraped||[]).filter(c=>typeof c==='string'));
            for(const k of graded){const p=coords(k);if(old.has(Math.round(p.x)+','+Math.round(p.z)))disturb[k]=Math.abs(grades[k])+loose[k];}
        }
        for(const k of graded)if(grades[k]<-.75&&disturb[k]>BARE.paint){hasQuarry=true;break;}
        // Сохранения до 19.12: ямы и кучи техники без записи «как было» зарастают к исходной земле.
        if(!job&&!Array.isArray(data?.pits))for(const k of graded)if(disturb[k]>BARE.paint||loose[k]>0)pitRest.set(k,0);
        for(const saved of Array.isArray(data?.settling)?data.settling:[]){
            const k=remap(saved);
            if(Number.isInteger(k)&&k>=0&&k<grades.length)active.add(k);
        }
        for(const k of graded)if(disturb[k]>BARE.grass||loose[k]>BARE.loose){const p=coords(k);scraped.add(Math.round(p.x)+','+Math.round(p.z));}
        for(const pair of Array.isArray(data?.cells)?data.cells:[]){
            if(!Array.isArray(pair))continue;
            const k=remap(pair[0]),v=pair[1];
            if(Number.isInteger(k)&&k>=0&&k<delta.length&&Number.isFinite(v)&&v>=-1&&v<100){delta[k]=v;changed.add(k);}
        }
        for(const bed of Array.isArray(data?.beds)?data.beds:[]){
            if(Number.isInteger(bed?.x)&&Number.isInteger(bed.z)&&brush(bed.x,bed.z,.59).length){
                if(Object.hasOwn(bed,'spade')){
                    const moves=bed.spade;
                    if(Array.isArray(moves)&&moves.length&&moves.every(p=>Array.isArray(p)&&
                        Number.isInteger(p[0])&&p[0]>=0&&Number.isInteger(p[1])&&Math.abs(p[1])<=1e6)){
                        bed.spade=moves.map(([k,d])=>[remap(k),d]).filter(([k])=>k>=0&&k<delta.length);
                    }else delete bed.spade;
                }
                if(!Object.hasOwn(gardenCrops,bed.crop)||!Number.isFinite(bed.planted)){
                    bed.crop=null;bed.planted=0;
                    if(bed.covered)bed.covered=0;
                }else if(!Number.isFinite(bed.covered)||bed.covered<=0){
                    // An interrupted old planting could charge for the seed
                    // before storing its cover time. Keep its original age.
                    bed.covered=Math.max(1,bed.planted);
                }
                // Water advances planted, but never moves the cover time back.
                if(!bed.crop||!Number.isFinite(bed.watered)||bed.watered<Math.max(bed.planted,bed.covered))
                    delete bed.watered;
                cleanCare(bed);
                if(!Array.isArray(bed.relief)||bed.relief.length!==soilWidth*soilWidth||
                    !bed.relief.every(n=>Number.isFinite(n)&&Math.abs(n)<1500))bed.relief=makeSoilField(bed);
                beds.set(bed.x+','+bed.z,bed);
            }
        }
        for(const k of Array.isArray(data?.unfit)?data.unfit:[])if(typeof k==='string')unfit.add(k);
        if(Array.isArray(data?.landscape)){
            for(const b of data.landscape){
                if(Number.isInteger(b?.x)&&Number.isInteger(b.z)&&(['flowers','path','willow'].includes(b.type)||(b.type==='foundation'&&Number.isFinite(b.deck)&&b.x>=world.x&&b.z>=world.z&&b.x<world.x+world.width-1&&b.z<world.z+world.depth-1))&&!beds.has(b.x+','+b.z))
                    landscape.set(b.x+','+b.z,b);
                else if(b)unfit.add(b.x+','+b.z);
            }
        }
        for(const w of data?.walls||[]){
            if(!w||!Number.isInteger(w.x)||!Number.isInteger(w.z)||!['x','z'].includes(w.axis)||!Object.hasOwn(foundationMaterials,w.material)){if(w)unfit.add(w.x+','+w.z+','+w.axis);continue;}
            const base=wallBase(w.x,w.z,w.axis,w.deck);
            if(base)walls.set(wallKey(w.x,w.z,w.axis),{...w,deck:base.deck});
            else unfit.add(w.x+','+w.z+','+w.axis);
        }
        const p=data?.pending;
        if(p&&[p.x,p.z,p.amount].every(Number.isFinite)&&p.amount>0&&p.amount<5&&brush(p.x,p.z,.59).length){pending=p;deposit();}
    }catch{}
    // Удаляем из сохранения и общей комнаты только целый неизменённый садик.
    // Поля material, border и paid появляются у покупок, даже на тех же местах.
    const starterGarden=new Map();
    for(const [x,z] of [[-7,35],[-8,35],[-9,35],[-10,35],[-10,36],[-11,36],[-12,36],
        [-13,36],[-13,37],[-13,38],[-12,38],[-11,38],[-10,38],[-9,38]])starterGarden.set(x+','+z,['path',null]);
    for(let x=-12;x<=-11;x++)for(let z=33;z<=34;z++)starterGarden.set(x+','+z,['flowers','lavender']);
    for(let x=-9;x<=-8;x++)for(let z=36;z<=37;z++)starterGarden.set(x+','+z,['flowers','rose']);
    for(let x=-12;x<=-11;x++)starterGarden.set(x+','+37,['flowers','meadow']);
    starterGarden.set('-14,40',['willow',null]);
    function dropStarterGarden(){
        const originalFields=['x','z','type','flowers','edged'];
        for(const [k,[type,flowers]] of starterGarden){
            const b=landscape.get(k);
            if(b?.type!==type||b.flowers!==flowers||b.edged!==(type==='flowers')||
                Object.keys(b).some(field=>!originalFields.includes(field)))return 0;
        }
        for(const k of starterGarden.keys())landscape.delete(k);
        revision++;
        return starterGarden.size;
    }
    if(dropStarterGarden())save();
    function bedAt(x,z){return beds.get(Math.round(x)+','+Math.round(z));}
    // Грядок у дома не больше лимита (prices.js): 8 и ещё 6 за каждый купленный участок.
    // Старые грядки сверх лимита остаются, новые вскопать нельзя.
    function bedLimit(){
        if(job)return Infinity;
        const b=globalThis.GameBalance?.beds||{start:8,perLot:6};
        const owned=globalThis.riversideLand?.lots?.().home.filter(l=>l.owned).length||1;
        return b.start+b.perLot*Math.max(0,owned-1);
    }
    function ownBedCount(){let n=0;for(const b of beds.values())if(!b.remote)n++;return n;}
    function bedRoom(){return Math.max(0,bedLimit()-ownBedCount());}
    // Можно ли прямо сейчас вскопать новую грядку: есть лопата, место и не зима.
    function canDig(cells=1){return !!family.tools.spade&&!globalThis.WorldWeather?.winter&&bedRoom()>=cells;}
    // Грядки соседей и друзей (net.js): только показать. Помечены remote — не сохраняются
    // на этом устройстве, не считаются в лимит, уход за ними делает лишь хозяин (landOwns).
    // На месте своей грядки чужая не ставится.
    // Соседи присылают дом целиком при каждой правке (мебель, стены), с теми же грядками.
    // Те же чужие грядки на тех же местах — ничего не меняем: иначе вся земля долины,
    // маска огорода и берег пересчитывались заново (рывок 0,3 с на iPhone).
    let remoteSeen=null;
    function remoteSignature(list){
        const keys=new Set(),out=[];
        for(const raw of Array.isArray(list)?list:[]){
            if(!Number.isInteger(raw?.x)||!Number.isInteger(raw.z)||Math.abs(raw.x)>=10000||Math.abs(raw.z)>=10000)continue;
            const key=raw.x+','+raw.z,b=beds.get(key);
            if(keys.has(key)||b&&!b.remote)continue;
            keys.add(key);out.push(raw);
        }
        let remote=0;for(const b of beds.values())if(b.remote)remote++;
        return remote+'|'+JSON.stringify(out);
    }
    function setRemoteBeds(list){
        const seen=remoteSignature(list);
        if(seen===remoteSeen)return false;
        let changedAny=false;
        for(const [k,b] of beds)if(b.remote){beds.delete(k);changedAny=true;}
        for(const raw of Array.isArray(list)?list:[]){
            if(!Number.isInteger(raw?.x)||!Number.isInteger(raw.z)||Math.abs(raw.x)>=10000||Math.abs(raw.z)>=10000)continue;
            const key=raw.x+','+raw.z;
            if(beds.has(key)||!brush(raw.x,raw.z,.59).length)continue;
            const bed={x:raw.x,z:raw.z,crop:null,planted:0,remote:true};
            if(Object.hasOwn(gardenCrops,raw.crop)&&Number.isFinite(raw.planted)){
                bed.crop=raw.crop;bed.planted=raw.planted;
                bed.covered=Number.isFinite(raw.covered)&&raw.covered>0?raw.covered:Math.max(1,raw.planted);
                if(Number.isFinite(raw.watered)&&raw.watered>=Math.max(bed.planted,bed.covered))bed.watered=raw.watered;
            }
            for(const k of ['lag','weeds','bugs','fed','hard','dead','health'])if(Object.hasOwn(raw,k))bed[k]=raw[k];
            cleanCare(bed);
            bed.relief=makeSoilField(bed);
            beds.set(key,bed);changedAny=true;
        }
        if(changedAny){revision++;terrainRevision++;}
        remoteSeen=remoteSignature(list);
        return changedAny;
    }
    // Уход за грядкой (garden-care.js): сорняки, жуки, компост, здоровье, сухая земля.
    // lag — сколько мс растение «потеряло» (засуха, сорняки) или выиграло (компост, пчёлы).
    function cleanCare(bed){
        if(!Number.isFinite(bed.lag)||Math.abs(bed.lag)>864e5||!bed.crop)delete bed.lag;
        if(!Number.isInteger(bed.weeds)||bed.weeds<1||bed.weeds>3)delete bed.weeds;
        if(bed.bugs!==true||!bed.crop)delete bed.bugs;
        if(bed.fed!==true)delete bed.fed;
        if(bed.hard!==true||bed.crop)delete bed.hard;
        if(bed.dead!==true||!bed.crop)delete bed.dead;
        if(!Number.isFinite(bed.health)||bed.health<0||bed.health>=1||!bed.crop)delete bed.health;
    }
    const careKinds={weed:'Прополоть',bugs:'Собрать жуков',feed:'Компост',loosen:'Взрыхлить',clear:'Убрать сухое'};
    const compostPrice=3;
    // Одно дело ухода над грядкой; сохраняется сразу.
    function tend(x,z,kind){
        if(globalThis.WorldWeather?.winter)return false;
        const bed=bedAt(x,z);if(!bed||!careKinds[kind])return false;
        const before={...bed},coins=family.coins;
        if(kind==='weed'){if(!bed.weeds)return false;delete bed.weeds;}
        else if(kind==='bugs'){if(!bed.bugs)return false;delete bed.bugs;}
        else if(kind==='feed'){if(bed.fed||bed.dead||family.coins<compostPrice)return false;family.coins-=compostPrice;bed.fed=true;}
        else if(kind==='loosen'){if(!bed.hard)return false;delete bed.hard;}
        else if(kind==='clear'){if(!bed.dead)return false;Object.assign(bed,{crop:null,planted:0,covered:0});for(const k of ['dead','lag','health','bugs','watered','fed'])delete bed[k];bed.hard=true;}
        if(!save()){for(const k of Object.keys(bed))if(!(k in before))delete bed[k];Object.assign(bed,before);family.coins=coins;return false;}
        globalThis.Skills?.addXp('garden',kind==='feed'?1:2);
        revision++;return true;
    }
    // Косуля объела грядку (wildlife.js): урожай пропал, но земля осталась рыхлой —
    // можно сразу сеять снова. Малина остаётся кустом, съедены только ягоды.
    function graze(x,z){
        if(globalThis.WorldWeather?.winter)return null;
        const bed=bedAt(x,z);if(!bed?.crop||bed.dead||!bed.covered)return null;
        const before={...bed},crop=bed.crop;
        for(const k of ['watered','lag','health','bugs','fed','weeds'])delete bed[k];
        if(gardenCrops[crop].regrows)bed.planted=Date.now();
        else Object.assign(bed,{crop:null,planted:0,covered:0});
        if(!save()){for(const k of Object.keys(bed))if(!(k in before))delete bed[k];Object.assign(bed,before);return null;}
        revision++;return crop;
    }
    function openHole(x,z){
        if(globalThis.WorldWeather?.winter)return false;
        const bed=bedAt(x,z);
        if(!bed||bed.crop||hole)return false;
        hole={x,z,amount:0};revision++;return true;
    }
    function sowSeed(x,z,crop){
        if(globalThis.WorldWeather?.winter)return false;
        const bed=bedAt(x,z);
        const spec=Object.hasOwn(gardenCrops,crop)&&gardenCrops[crop];
        if(!hole||hole.x!==x||hole.z!==z||!bed||bed.crop||bed.hard||!spec||family.coins<spec.price)return false;
        const before={...bed},xp=family.xp;
        family.coins-=spec.price;recordTask('sown',3);
        // Commit the playable crop and payment together. The open hole is
        // transient animation state and may be interrupted at any frame.
        bed.crop=crop;bed.planted=bed.covered=Date.now();delete bed.watered;
        for(const k of ['lag','health','bugs','dead'])delete bed[k];
        if(!save()){
            if(!Object.hasOwn(before,'covered'))delete bed.covered;
            Object.assign(bed,before);
            family.coins+=spec.price;family.xp=xp;family.sown--;return false;
        }
        globalThis.Skills?.addXp('garden',1);
        revision++;return true;
    }
    function closeHole(){
        if(!hole)return;
        hole=null;revision++;
    }
    // Полив: политая грядка сразу подрастает на четверть срока. Снова полить можно,
    // когда земля подсохнет (через треть срока роста, но не раньше чем через 20 с).
    function waterWait(bed){
        const spec=gardenCrops[bed?.crop];if(!spec)return 0;
        return Math.max(0,(bed.watered||0)+Math.max(20,spec.seconds*.33)*1000-Date.now());
    }
    function waterBed(x,z){
        if(globalThis.WorldWeather?.winter)return false;
        const bed=bedAt(x,z);
        if(!bed?.crop||!bed.covered||bed.dead||growth(bed)>=1||waterWait(bed)>0)return false;
        const spec=gardenCrops[bed.crop],was={planted:bed.planted,watered:bed.watered};
        bed.watered=Date.now();bed.planted-=spec.seconds*1000*.25;
        if(!save()){Object.assign(bed,was);return false;}
        revision++;return true;
    }
    // Зимой растение не растёт (growingTime не считает зиму), но и не «сбрасывается»:
    // созревшая в субботу морковка в воскресенье остаётся спелой (T4 №10).
    function growth(bed,now=Date.now()){
        const age=globalThis.WorldWeather?.growingTime?.(bed.planted,now)??now-bed.planted;
        return bed.crop?clamp((age-(bed.lag||0))/(cropSeconds(bed.crop)*1000),0,1):0;
    }
    // Commit the whole selection together. The same cell can occur several
    // times along a touch gesture. Skip empty cells and count actual beds.
    function fillBeds(cells){
        if(!Array.isArray(cells)||!cells.length)return 0;
        const gone=new Set();
        for(const c of cells){
            if(!Number.isInteger(c?.x)||!Number.isInteger(c.z))continue;
            const bed=bedAt(c.x,c.z);if(bed)gone.add(bed);
        }
        if(!gone.size||gone.has(turning)||hole&&gone.has(bedAt(hole.x,hole.z)))return 0;
        if(retryDrop&&!deposit())return 0;
        if(pending)return 0;
        const original=[...beds],keys=[...changed],removed=new Map(),legacy=new Map();
        for(const bed of gone){
            beds.delete(bed.x+','+bed.z);
            if(bed.spade){
                for(const [k,d] of bed.spade)removed.set(k,(removed.get(k)||0)+d);
            }else{
                // Old saves know the sample positions but not which throw
                // deposited the dirt. Start with zero known displacement.
                const center=(bed.z-top)*2*cols+(bed.x-left)*2;
                for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)legacy.set(center+j*cols+i,0);
            }
        }
        if(legacy.size){
            for(const b of beds.values()){
                if(b.spade){
                    // Keep only the measured contributions of surviving beds,
                    // including overlapping throws on the same edge or corner.
                    for(const [k,d] of b.spade)if(legacy.has(k))legacy.set(k,legacy.get(k)+d);
                }else{
                    // An older neighbour still shares this unknown height.
                    const center=(b.z-top)*2*cols+(b.x-left)*2;
                    for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)legacy.delete(center+j*cols+i);
                }
            }
            for(const [k,keep] of legacy)if(changed.has(k))removed.set(k,delta[k]*1e6-keep);
        }
        const before=new Map();
        for(const [k,d] of removed){
            if(!changed.has(k))continue;
            before.set(k,delta[k]);
            const next=delta[k]-d/1e6;
            if(Math.abs(next)<.000001){delta[k]=0;changed.delete(k);}
            else delta[k]=next;
        }
        if(!save()){
            beds.clear();for(const [key,b] of original)beds.set(key,b);
            changed.clear();for(const k of keys)changed.add(k);
            for(const [k,v] of before)delta[k]=v;
            return 0;
        }
        for(const b of gone)dirtyPatches.delete(b);
        for(const k of before.keys())if(!changed.has(k))restoredSoil.add(k);
        terrainRevision++;revision++;return gone.size;
    }
    function harvest(x,z){
        // Спелое можно собрать и зимой — из-под снега.
        const bed=bedAt(x,z);
        if(!bed?.covered||bed.dead||growth(bed)<1)return false;
        const before={...bed},crop=bed.crop,xp=family.xp;
        // Компост: растёт быстрее и через раз даёт ещё один плод.
        const extra=(globalThis.Skills?.lucky('garden')?1:0)+(bed.fed&&Math.random()<.5?1:0);
        recordTask('picked',5);family.harvest[crop]+=1+extra;
        for(const k of ['watered','lag','health','bugs','fed'])delete bed[k];
        if(gardenCrops[crop].regrows)bed.planted=Date.now();
        // После урожая земля слёживается: перед новым посевом её надо взрыхлить.
        else Object.assign(bed,{crop:null,planted:0,covered:0,hard:true});
        if(!save()){
            for(const k of Object.keys(bed))if(!(k in before))delete bed[k];
            Object.assign(bed,before);family.xp=xp;family.picked--;family.harvest[crop]-=1+extra;return false;
        }
        globalThis.Skills?.addXp('garden',4);
        if(extra)globalThis.Skills?.cheer('🍀 Лишний урожай: '+gardenCrops[crop].name.toLowerCase()+' +1');
        revision++;return true;
    }
    return {roomAt:roomCells,pit,spendLogs,valleyTrees:()=>world.plants,give,dailyPay,earnDaily,buildingChecks,rememberParts,job,district,bindWallet(observer){wallet=observer;},bedLimit,bedRoom,canDig,buildShort,buildPurse,buildReason,payBuild,fillBeds,restoredSoil,dropStarterGarden,touch(){revision++;return save();},replayBuild,pay,orderMeal,mealOffer,deliver,quote,orders,supply,timberPrice,buyTimber,quarryDiscount,bindPlots,offer,buyPermit,projects,estimate,projectAction,timberCost,snapRoom,fitLand,planRoom,balconyFits,buildRoom,planRemoveRoom,planUpstairs,buildUpstairs,removeRoom,wallRun,planMove,moveWall,get canUndo(){return undoStack.length>0;},get canRedo(){return redoStack.length>0;},family,buyTool,get hasCaughtFish(){return Object.values(catches).some(n=>n>0);},piles,pileAt,settleLogs,collectLogs,felled,treeAt,fellTree,save,level,takeWork,workProgress,collectPay,harvest,tend,graze,compostPrice,gather,receive,recordCatch,quantity,sellPrice,saleTotal,sellMany,useFood:(id,action,hero)=>useFood(id,action,hero,action==='sell'?sellPrice(id):undefined),cook,canCook,satiety,nutrition,snack,needs,saveNeeds,water:waterBed,waterWait,footprint,settleTurn,dirtyPatches,get turningBed(){return turning;},get imprintRevision(){return imprintRevision;},cols,rows,underground,beds,bedAt,setRemoteBeds,ownBedCount,landscape,landscapeAt,foundationAt,walls,unfit,editWalls,breachWalls,wallMove,decorate,openHole,sowSeed,closeHole,holeOffset,get hole(){return hole;},growth,changed,graded,grades,gradeable,levelStroke,quarryAt,get hasQuarry(){return hasQuarry;},bladePass,backhoeCut,dumpBlade,bladeCommit,bladeSave,bladeFree,soilStep,drainSlides,densityOf,loose,disturb,BARE,rut,rutCommit,healRuts,rutAt,rutDepth,tyreHistory,get wildRevision(){return wild?.version;},get wildBounds(){return wild?.bounds;},machineBoundsSince,get lastRutChange(){return lastRutChange;},pressedGrass,grassWear,trackDensity,wheelSoftness,sandAt,dirtRoad,scraped,gradeOffset,coords,delta,offset,workable,scoop,deposit,get terrainRevision(){return terrainRevision;},get revision(){return revision;},get landRevision(){return revision-purseEdits;}};
}

// The same action drives the skinned 3D model and the illustrated fallback.
// Снимок выбранных клеток. Выращенные растения удаляются только по явному выбору.
function gardenAreaPlan(earth,tool,cells,includeCrops=false){
    if(globalThis.WorldWeather?.winter&&tool!=='fillBeds'&&tool!=='harvest')return {items:[],planted:0,cost:0,skipped:cells.length};
    const items=[],seed=gardenCrops[tool];
    let planted=0;
    for(const {x,z} of cells){
        if(globalThis.landOwns&&!globalThis.landOwns(x,z))continue;
        const bed=earth.bedAt(x,z);
        if(tool==='dig'){
            if(!earth.family.tools.spade||bed||earth.landscapeAt(x,z)||!earth.workable(x,z))continue;
        }else if(tool==='fillBeds'){
            if(!bed)continue;
            if(bed.crop){planted++;if(!includeCrops)continue;}
        }else if(tool==='water'){
            if(!bed?.crop||!bed.covered||bed.dead||earth.growth(bed)>=1||earth.waterWait(bed))continue;
        }else if(tool==='harvest'){
            if(!bed?.crop||!bed.covered||bed.dead||earth.growth(bed)<1)continue;
        }else if(!seed||!bed||bed.crop||bed.hard)continue;
        items.push({x,z,tool,bed,crop:bed?.crop,planted:bed?.planted});
    }
    // Лимит грядок: вскопать можно не больше, чем осталось места.
    if(tool==='dig'&&earth.bedRoom)items.length=Math.min(items.length,earth.bedRoom());
    return {items,planted,cost:items.length*(seed?.price||0),skipped:cells.length-items.length};
}

function sameGardenPlan(a,b){
    return a.cost===b.cost&&a.planted===b.planted&&a.items.length===b.items.length&&
        a.items.every(({x,z,bed,crop,planted},i)=>{
            const v=b.items[i];
            return v.x===x&&v.z===z&&v.bed===bed&&v.crop===crop&&v.planted===planted;
        });
}

// Chromium может поглотить первый click после протяжки. Принимаем только
// отдельное касание самой кнопки, без переноса пальца с участка или повтора.
function bindPlotButtons(panel){
    let press=null,nativeButton=null;
    const button=e=>e.target.closest('button');
    panel.addEventListener('pointerdown',e=>{
        const b=button(e);
        nativeButton=e.pointerType!=='touch'&&e.isPrimary?b:null;
        press=e.isPrimary&&e.pointerType==='touch'&&b&&!b.disabled?
            {b,id:e.pointerId,x:e.clientX,y:e.clientY}:null;
    });
    panel.addEventListener('pointermove',e=>{
        if(press?.id===e.pointerId&&Math.hypot(press.x-e.clientX,press.y-e.clientY)>10)press=null;
    });
    panel.addEventListener('pointercancel',()=>{press=nativeButton=null;});
    panel.addEventListener('pointerup',e=>{
        if(e.pointerType!=='touch')return;
        const start=press;press=null;
        if(!start||start.id!==e.pointerId||button(e)!==start.b||panel.hidden||
            Math.hypot(start.x-e.clientX,start.y-e.clientY)>10)return;
        if(document.elementFromPoint(e.clientX,e.clientY)?.closest('button')===start.b)start.b.click();
    });
    panel.addEventListener('click',e=>{
        // После pointerup на карте браузер может направить click в появившуюся
        // под пальцем кнопку. Для мыши и пера проверяем начало нажатия.
        // Клавиатура, ассистивный ввод и наш click() имеют detail === 0.
        if(!e.detail)return;
        const allow=nativeButton&&button(e)===nativeButton&&e.pointerType!=='touch';
        nativeButton=null;
        if(!allow){e.preventDefault();e.stopImmediatePropagation();}
    },true);
}

// Сравниваем содержимое редактируемых клеток, а не общий счётчик
// изменений мира. Удалённый посев на другой грядке не отменяет стройку.
function buildQuoteKey(plan){
    return JSON.stringify([plan.cost,plan.count,plan.deck,plan.changes,plan.grades,
        plan.parts?.map(part=>part.edits)]);
}

function gardenWork(world,earth,poses,position,walkTo,interruptFishing,overlay,barkRadius,collision,currentTarget){
    const hint=document.querySelector('#hint');
    const cancelArea=document.querySelector('#area-cancel');
    const menu=document.querySelector('#landscape-menu'),design=document.querySelector('#design'),badge=document.querySelector('#plot-size');
    menu.hidden=true;
    const drawing=()=>Object.hasOwn(projectKinds,mode);
    const tools=[...Object.keys(projectKinds),...Object.keys(landscapePrices),...Object.keys(wallTools),'room','roomFoundation','removeRoom','upstairs'];
    const cornerButton=document.querySelector('#corner-mode');
    const brushControls=document.querySelector('#level-controls'),sizeInput=document.querySelector('#level-size');
    const resetHeight=document.querySelector('#level-reset');
    let stroke=null,targetHeight=null,wallLine=null,roomMove=null,roomRemoval=null,upstairs=null,handleRevision=-1,slice=null,handles=[];
    resetHeight.onclick=()=>{
        cancel();targetHeight=null;
        message('Коснись свободной земли на нужной высоте.');
    };
    let singleCell=false,byCorners=false;
    let mode='walk',job=null,flying=null,queue=[],selection=null,done=0,skipped=0;
    const ground=(x,z)=>surveyHeight(world,x,z);
    const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
    function message(s){hint.textContent=s;hint.hidden=!s;}
    const review=document.querySelector('#build-review'),quote=document.querySelector('#build-quote');
    const applyBuild=document.querySelector('#build-apply'),discardBuild=document.querySelector('#build-discard');
    const includeRow=document.querySelector('#plot-crops');
    const progress=document.querySelector('#garden-progress'),workLabel=progress.querySelector('span');
    const stopWork=document.querySelector('#garden-stop');
    bindPlotButtons(review);bindPlotButtons(progress);bindPlotButtons(cancelArea);bindPlotButtons(cornerButton);
    let awaitingBuild=false,pendingArea=null,pendingBuild=null,batch=null,parked=null;
    function closeReview(){
        awaitingBuild=false;pendingBuild=null;review.hidden=true;review.classList.remove('remove-review');
        if(pendingArea){
            pendingArea=null;includeRow.setAttribute('aria-pressed','false');includeRow.hidden=true;
            review.classList.remove('plot-review');updateCornerButton();cancelArea.hidden=false;
        }
    }
    function cancel(){
        closeReview();progress.hidden=true;batch=null;parked=null;
        if(wallLine){wallLine=null;overlay.previewWall(null);}
        roomMove=null;roomRemoval=null;upstairs=null;overlay.previewWall(null);
        applyBuild.disabled=false;
        if(stroke){stroke=null;overlay.showBrush(null);}
        if(job?.volume&&!flying)earth.deposit();
        earth.closeHole();if(selection)overlay.cancel();badge.hidden=true;
        job=null;queue=[];selection=null;done=skipped=0;
    }
    // Рамка уже ждёт ✓, а ребёнок тянет заново: новая рамка сменяет старую без нажатия ✕ (22.12.2026).
    // Прежний выбор держим в parked: простое касание или щипок двумя пальцами его возвращает.
    function parkReview(){
        const k={mode,selection,wallLine,roomMove};
        return k.selection||k.wallLine||k.roomMove?k:null;
    }
    const untouched=()=>selection?selection.a.x===selection.b.x&&selection.a.z===selection.b.z:
        wallLine?wallLine.end===(wallLine.anchor.axis==='x'?wallLine.anchor.x:wallLine.anchor.z):!roomMove?.n;
    function unpark(){
        const k=parked;cancel();
        if(!k||k.mode!==mode)return false;
        if(k.selection){
            selection=k.selection;overlay.begin(selection.a);overlay.drag(selection.b);updateBadge();
        }else if(k.wallLine){
            const {anchor,end}=k.wallLine;wallLine={anchor,end:null};
            updateWallLine(anchor.axis==='x'?{x:end,z:anchor.z}:{x:anchor.x,z:end});
        }else{
            const {run,n}=k.roomMove,at=run.line+n-.5;roomMove={run,n:null,plan:null};
            updateRoomMove(run.axis==='x'?{x:run.from,z:at}:{x:at,z:run.from});
        }
        finish(null);return true;
    }
    // Жест прервали (второй палец — камера): возвращаем прежнюю рамку, если она была.
    function abort(){if(parked&&!awaitingBuild)unpark();else cancel();}
    function cancelPreview(){
        if(awaitingBuild||roomMove||roomRemoval||upstairs||wallLine||selection)cancel();
    }
    // Стройка и грядки есть только на своей долине. Вдали от неё режим не включаем вовсе:
    // раньше поверх игры оставались ряды кнопок, а каждое касание повторяло одну и ту же подсказку.
    function tooFar(){
        if(!world.frontier)return false;
        const p=position(),r=25;
        return ![[0,0],[r,0],[-r,0],[0,r],[0,-r],[r,r],[r,-r],[-r,r],[-r,-r]].some(([dx,dz])=>world.frontier.home(p.x+dx,p.z+dz));
    }
    let deferHandles=false;
    function selectMode(value){
        if(value!=='walk'&&value!=='axe'&&tooFar()){
            selectMode('walk');message('Строить и сажать можно на своём участке.');return false;
        }
        // У старой лейки не должно оставаться перехода к следующей грядке:
        // этот переход прервал бы уже начатую стройку.
        globalThis.objectActs?.cancelWater?.();
        cancel();interruptFishing();
        if(!globalThis.objectActs?.busy)walkTo(null);
        singleCell=false;byCorners=false;mode=value;
        targetHeight=null;brushControls.hidden=value!=='level-land';
        updateCornerButton();
        cancelArea.hidden=value==='walk'||tools.includes(value);
        // Круглый значок ✕ внизу справа. Слова остаются в подписи для экранного диктора.
        cancelArea.title=value==='level-land'?'Готово':value==='axe'?'Убрать топор':'Отменить выделение';
        cancelArea.setAttribute('aria-label',cancelArea.title);
        design.setAttribute('aria-pressed',String(tools.includes(value)));
        menu.hidden=true;design.setAttribute('aria-expanded','false');
        for(const option of menu.querySelectorAll('button[data-tool]'))option.setAttribute('aria-pressed',String(value===option.dataset.tool));
        design.textContent=tools.includes(value)?'Готово':'Предметы';
        syncBuildBar();
        if(value!=='walk')document.dispatchEvent(new CustomEvent('ui-mode',{detail:'build'}));
        handleRevision=-1;deferHandles=false;
        // T3 №8: стройка ещё открыта (мебель, свёрнутое меню) — подсказку про рыбалку не показываем
        if(value==='walk'&&(document.querySelector('#build-bar')?.hidden===false||['furn-bar','decor-bar'].some(id=>document.getElementById(id)?.hidden===false)||globalThis.buildDocked||globalThis.buildMenu?.open)){hint.hidden=true;return;}
        if(globalThis.kidGuide?.active&&!drawing()&&(value==='roomFoundation'||value==='room')){message('');return;}
        // Второй этаж предлагаем сразу, без лишнего касания; касание другой стороны дома его переносит.
        if(value==='upstairs'){
            const p=globalThis.buildAhead?.()||position();
            if(start({x:p.x,z:p.z}))finish(null);
            return;
        }
        message(drawing()?'Протяни прямоугольник на своей земле. Коснись готового чертежа для доставки и стройки.':value==='roomFoundation'?'Шаг 1: протяни пальцем от угла до угла или просто коснись земли — получится фундамент.':value==='room'?'Шаг 2: коснись фундамента — встанут стены и пол. Стену можно подвинуть: потяни за стрелку.':value==='removeRoom'?'Коснись пола комнаты — она подсветится, и можно будет снести её целиком.':value==='removeWall'?'Коснись стены для сноса одной секции или протяни вдоль стены для сноса ряда.':Object.hasOwn(wallTools,value)?'Коснись края блока или протяни вдоль него.':Object.hasOwn(floorMaterials,value)?'Коснись блока фундамента или выдели площадь для укладки пола.':Object.hasOwn(foundationFinishes,value)?'Коснись клетки для одного блока или протяни до противоположного угла фундамента.':value==='level-land'?'Начни мазок на нужной высоте. Проведи кистью и отпусти, чтобы выровнять землю.':value==='walk'?'':
            borderMaterials.includes(value)||value==='unedge'?'Выбери клумбу для бордюра.':tools.includes(value)?'Коснись земли или выдели участок для оформления.':value==='dig'?'Коснись клетки или протяни палец, чтобы вскопать грядку.':'Выдели вскопанные клетки для посева.');
    }
    function updateCornerButton(){
        // Рамку тянут пальцем или касаются двух углов: и то и другое работает без кнопки словами,
        // а на телефоне она стояла под кнопками камеры.
        cornerButton.hidden=true;
        cornerButton.setAttribute('aria-pressed',String(byCorners));
    }
    cornerButton.onclick=()=>{
        cancel();byCorners=!byCorners;updateCornerButton();
        message(byCorners?'Коснись двух противоположных углов участка.':'Протяни от первой клетки до последней.');
    };
    const toolLabels=new Map();
    function labelTools(root=menu){for(const option of root.querySelectorAll('button[data-tool]')){
        const tool=option.dataset.tool,price=landscapePrices[tool]??wallPrices[wallTools[tool]];
        if(price){
            const cost=document.createElement('small');
            cost.textContent='₵ '+price+(Object.hasOwn(wallTools,tool)?' за метр':Object.hasOwn(foundationFinishes,tool)||Object.hasOwn(floorMaterials,tool)?' за м²':'');
            option.append(cost);
        }
        if(root!==menu)toolLabels.set(tool,option.querySelector('span').textContent);
    }}
    labelTools();
    // decor.js добавляет свои полы позже: без имени у них пропадала полоска «Отменить» и цена (22.12.2026).
    globalThis.labelBuildTools=labelTools;
    const pages=Array.from(menu.querySelectorAll('[data-page]'));
    const catalogBack=document.querySelector('#catalog-back'),catalogTitle=document.querySelector('#catalog-title');
    const shopNote=document.querySelector('#tool-shop-note');
    const buildBar=document.querySelector('#build-bar'),activeLabel=document.querySelector('#build-active');
    const undoButton=document.querySelector('#build-undo'),redoButton=document.querySelector('#build-redo');
    const demolishButton=document.querySelector('#build-demolish'),demolishRoom=document.querySelector('#build-demolish-room'),catalogButton=document.querySelector('#build-catalog');
    const tabs=document.querySelector('#build-tabs');
    const buildPageSet=new Set(['rooms','foundations','walls','floors','laminate','marble','sitework']);
    // Pages added later (wallpaper, extra floors) join the build catalog with data-build.
    const buildPages={has:k=>buildPageSet.has(k)||menu.querySelector(`[data-page="${k}"]`)?.dataset.build==='1'};
    for(const button of menu.querySelectorAll('[data-tool]'))toolLabels.set(button.dataset.tool,button.querySelector('span').textContent);
    toolLabels.set('wallImpact','Повреждение стены');
    toolLabels.set('decorWall','Обои');toolLabels.set('decorFloor','Покрасить пол');toolLabels.set('roof','Крыша');
    toolLabels.set('furniture','Мебель');toolLabels.set('level-land','Выровнять землю');toolLabels.set('moveWall','Сдвиг стены');toolLabels.set('removeWall','Снести стену');
    const yardTools=new Map(Array.from(menu.querySelectorAll('[data-parent="garden"] [data-tool]'),button=>
        [button.dataset.tool,button.closest('[data-page]').dataset.page]));
    let currentPage=null,lastBuildPage='rooms';
    // The build strip shows in every building state: catalog, a tool on site, furniture, paint.
    const panelShown=id=>{const el=document.getElementById(id);return !!el&&!el.hidden;};
    // build-menu.js: «свернуть» оставляет режим стройки включённым (globalThis.buildDocked)
    const furnishing=()=>panelShown('furn-shelf')||panelShown('furn-bar')||panelShown('decor-bar')||!!globalThis.buildDocked;
    let lastFurnishing=false;
    function syncBuildBar(){
        const catalogOpen=!menu.hidden;
        const onSite=toolLabels.has(mode);
        const visible=catalogOpen?buildPages.has(currentPage?.dataset.page):onSite||furnishing();
        buildBar.hidden=!visible;tabs.hidden=!(visible&&catalogOpen);
        buildBar.classList.toggle('yard-tools',!catalogOpen&&yardTools.has(mode));
        if(!visible)return;
        activeLabel.textContent=catalogOpen?'Режим строительства':toolLabels.get(mode)||'Обстановка';
        undoButton.disabled=!earth.canUndo;redoButton.disabled=!earth.canRedo;
        catalogButton.setAttribute('aria-expanded',String(catalogOpen));
        catalogButton.disabled=catalogOpen;
        demolishButton.setAttribute('aria-pressed',String(!catalogOpen&&mode==='removeWall'));
        demolishRoom?.setAttribute('aria-pressed',String(!catalogOpen&&mode==='removeRoom'));
        design.textContent='Готово';
    }
    globalThis.syncBuildBar=syncBuildBar;
    function historyAction(redo){
        if(buildBar.hidden)return;
        if(globalThis.furnitureShop?.cancelHeld?.())return;
        if(awaitingBuild||selection||wallLine||roomMove||roomRemoval||upstairs||stroke){discardBuild.click();return;}
        cancel();
        const result=earth.replayBuild(redo);
        const money=result.refund>0?' · вернули ₵ '+result.refund:result.refund<0?' · ₵ '+(-result.refund):'';
        // Почему не отменилось — картинкой над стрелками, а не только словами
        if(result.reason){
            const r=(redo?redoButton:undoButton).getBoundingClientRect?.();
            showWhy(result.reason);if(r?.width)globalThis.movePlotBadge?.({clientX:r.left-20,clientY:r.top-70});
        }
        const feedback=result.reason||((redo?'Повторено · ':'Отменено · ')+toolLabels.get(result.tool)+money);
        message(feedback);syncBuildBar();
        if(!menu.hidden)activeLabel.textContent=feedback;
    }
    undoButton.onclick=()=>historyAction(false);redoButton.onclick=()=>historyAction(true);
    demolishButton.onclick=()=>selectMode('removeWall');
    if(demolishRoom)demolishRoom.onclick=()=>selectMode('removeRoom');
    catalogButton.onclick=()=>{
        if(!menu.hidden)return;
        const gardenPage=yardTools.get(mode);
        if(gardenPage){selectMode('walk');showPage(gardenPage);return;}
        cancel();showPage('building');
    };
    function showPage(key,focusKey){
        if(awaitingBuild)cancel();
        if(key==='building')key=lastBuildPage;
        const pages=Array.from(menu.querySelectorAll('[data-page]'));
        currentPage=pages.find(p=>p.dataset.page===key);
        if(!currentPage)return;
        for(const page of pages)page.hidden=page!==currentPage;
        shopNote.hidden=true;catalogTitle.textContent=currentPage.dataset.title;
        catalogBack.hidden=!currentPage.dataset.parent;
        menu.hidden=false;menu.scrollTop=0;design.setAttribute('aria-expanded','true');
        for(const button of currentPage.querySelectorAll('[data-hand-tool]')){
            const id=button.dataset.handTool,owned=earth.family.tools[id];
            button.querySelector('small').textContent=owned?handTools[id].use:('Купить · ₵ '+handTools[id].price);
        }
        if(key==='beds'){
            const dig=currentPage.querySelector('[data-area="dig"]');
            dig.querySelector('small').textContent=!earth.family.tools.spade?'Нужна лопата':earth.level()<2?'По одной':'Выделить';
        }
        if(key==='planting'&&globalThis.WorldWeather?.winter){
            for(const option of currentPage.querySelectorAll('[data-tool]')){
                if(option.disabled||option.dataset.tool==='clearFlowers')continue;
                option.disabled=true;
                option.querySelector('span').textContent+=' ❄️';
            }
        }
        if(key==='beds'&&globalThis.WorldWeather?.winter){
            for(const option of currentPage.querySelectorAll('[data-area]')){
                if(option.dataset.area==='fillBeds')continue;
                option.disabled=true;option.querySelector('small').textContent='❄️ Навесні';
            }
        }
        if(key==='seeds')for(const option of currentPage.querySelectorAll('[data-seed]')){
            option.disabled=!!globalThis.WorldWeather?.winter||earth.family.coins<gardenCrops[option.dataset.seed].price;
        }
        if(buildPages.has(key)){
            lastBuildPage=key;
            let top=currentPage;while(top.dataset.parent&&top.dataset.parent!=='building')top=menu.querySelector(`[data-page="${top.dataset.parent}"]`)||{dataset:{}};
            const category=top.dataset?.page||key;
            for(const tab of tabs.querySelectorAll('button'))
                tab.setAttribute('aria-current',tab.dataset.buildTab===category?'page':'false');
            catalogTitle.textContent=category===key?'Строительство дома':(tabs.querySelector(`[data-build-tab="${category}"]`)?.textContent||'')+' / '+currentPage.dataset.title;
        }
        design.textContent='Предметы';syncBuildBar();
        (currentPage.querySelector(focusKey?'[data-open="'+focusKey+'"]':'button')||catalogBack).focus();
    }
    const seeds=pages.find(p=>p.dataset.page==='seeds');
    if(seeds)for(const [id,crop] of Object.entries(gardenCrops)){
        const button=document.createElement('button'),label=document.createElement('span'),cost=document.createElement('small');
        button.type='button';button.dataset.seed=id;button.setAttribute('data-art',crop.seedArt||'harvest-'+id);
        label.textContent=crop.name;cost.textContent=globalThis.WorldWeather?.winter?'❄️ Навесні':'₵ '+crop.price+' · '+cropSeconds(id)+' с';button.append(label,cost);seeds.append(button);
    }
    function closeCatalog(){
        menu.hidden=true;design.setAttribute('aria-expanded','false');design.textContent='Предметы';syncBuildBar();design.focus();
    }
    menu.addEventListener('catalog-root',()=>{
        selectMode('walk');
        showPage('root');
    });
    function catalogUp(){
        if(currentPage?.dataset.parent==='garden'){showPage('root','garden');return;}
        if(currentPage?.dataset.parent==='building')showPage('root','building');
        else if(currentPage?.dataset.parent)showPage(currentPage.dataset.parent,currentPage.dataset.page);
        else closeCatalog();
    }
    catalogBack.onclick=catalogUp;document.querySelector('#catalog-close').onclick=closeCatalog;
    document.addEventListener('keydown',e=>{
        if(e.defaultPrevented||document.querySelector('dialog[open]'))return;
        if(e.key==='Escape'&&awaitingBuild){e.preventDefault();discardBuild.click();return;}
        if(e.key==='Escape'&&!menu.hidden){e.preventDefault();catalogUp();return;}
        if(e.key==='Escape'&&batch){e.preventDefault();stopWork.click();return;}
        if(e.key==='Escape'&&!cancelArea.hidden){e.preventDefault();cancelArea.click();return;}
        if(buildBar.hidden||e.target.closest?.('input,textarea,select,[contenteditable=true]'))return;
        if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='KeyZ'||e.code==='KeyY')){
            e.preventDefault();
            const redo=e.code==='KeyY'||e.shiftKey;
            if(redo?earth.canRedo:earth.canUndo)historyAction(redo);
        }
    });
    design.onclick=()=>{
        if(!buildBar.hidden){selectMode('walk');return;}
        if(!menu.hidden){closeCatalog();return;}
        if(tools.includes(mode)){selectMode('walk');return;}
        selectMode('walk');showPage('root');
    };
    function useTool(id){
        if(!earth.family.tools[id])return;
        if(globalThis.WorldWeather?.winter&&(id==='rod'||id==='spade')){
            selectMode('walk');
            message(id==='rod'?'❄️ Річка замерзла до весни.':'❄️ Земля замерзла до весни.');return;
        }
        if(id==='rod'){
            selectMode('walk');message('Коснись воды рядом с берегом, чтобы забросить удочку.');return;
        }
        if(selectMode(id==='spade'?'dig':'axe')===false)return;
        singleCell=id==='axe'||earth.level()<2;updateCornerButton();
        message(id==='axe'?'Коснись дерева, которое хочешь срубить.':singleCell?'Коснись клетки, которую нужно вскопать.':'Коснись клетки или протяни до противоположного угла.');
    }
    // G2: «Мои чертежи» картинками. Постройка — снимок того, что будет; два шага — фундамент → стены
    // (сделанный с галочкой, текущий в зелёной рамке); брёвна — полоска с картинкой брёвен; кнопки —
    // плитки: ✓ с монеткой «построить», брёвна «+N» «доставить», ↕ «высота», ✕ «снять». Слова — мелкая подпись.
    function showProjects(focus){
        const dlg=document.createElement('dialog');
        dlg.id='house-plans';
        dlg.style.cssText='width:min(400px,92vw);max-height:80dvh;overflow:auto;border:0;border-radius:20px;background:#fffaf0;color:#263f34;padding:14px;box-sizing:border-box';
        document.body.append(dlg);
        dlg.onclose=()=>dlg.remove();
        const toy=n=>'../ui/toys/'+n+'.webp',room=n=>'icons/rooms/'+n+'.webp';
        const el=(tag,cls,parent,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;parent?.append(e);return e;};
        const img=(src,cls,parent)=>{const e=el('img',cls,parent);e.src=src;e.alt='';e.draggable=false;return e;};
        // плитка-кнопка: картинка, крупная цифра рядом и мелкая подпись снизу
        const tile=(parent,{pic,mark,num,label,kind='',click})=>{
            const b=el('button','hp-tile '+kind,parent);b.type='button';b.setAttribute('aria-label',label+(num?' '+num:''));
            const top=el('span','hp-top',b);
            if(mark)el('i','hp-mark',top,mark);
            if(pic)img(pic,'',top);
            if(num!==undefined&&num!=='')el('b','',top,num);
            el('small','',b,label);
            b.onclick=click;return b;
        };
        function render(note=''){
            dlg.replaceChildren();
            const head=el('div','hp-head',dlg);
            img(room('projects'),'hp-title-pic',head);
            el('h2','',head,'Мои чертежи');
            const wallet=el('span','hp-have',head);
            img(toy('coins'),'',wallet);el('b','',wallet,String(earth.family.coins));
            img(toy('logs'),'',wallet);el('b','',wallet,String(earth.family.logs));
            const close=el('button','hp-close',head,'✕');close.type='button';close.setAttribute('aria-label','Закрыть');close.onclick=()=>dlg.close();
            if(note){const n=el('p','hp-note',dlg);el('span','',n,note);}
            if(!earth.projects.size){const e=el('p','hp-empty',dlg);img(room('blueprint'),'',e);el('span','',e,'Выбери «Чертёж» и протяни от угла до угла на свободной земле.');}
            for(const [key,p] of [...earth.projects].sort(([a],[b])=>Number(b===focus)-Number(a===focus))){
                const card=el('section','hp-card'+(key===focus?' hp-focus':''),dlg);
                const plan=earth.estimate(p),total=earth.timberCost(p);
                const name=projectKinds[p.kind],pic=room(p.kind==='blueprint'?'room':p.kind);
                const here=position(),distance=Math.round(Math.hypot(here.x-(p.x0+p.x1)/2,here.z-(p.z0+p.z1)/2));
                const w=p.x1-p.x0+1,d=p.z1-p.z0+1;
                const top=el('div','hp-what',card);
                img(pic,'hp-big',top);
                const facts=el('div','hp-facts',top);
                el('b','hp-name',facts,name);
                const size=el('span','hp-size',facts);el('i','',size);el('b','hp-w',size,String(w));el('b','hp-d',size,String(d));
                const far=el('span','hp-far',facts);img(toy('map_pin'),'',far);el('b','',far,distance+' м');
                // два шага: фундамент → стены (или настил)
                const steps=el('div','hp-steps',card);
                const step=(src,label,state)=>{const s=el('span','hp-step '+state,steps);img(src,'',s);if(state==='done')el('i','hp-ok',s,'✓');el('small','',s,label);};
                step(room('roomFoundation'),'Фундамент',p.base?'done':'now');
                el('span','hp-arrow',steps,'→');
                step(pic,openDeck(p.kind)?'Настил':'Стены и пол',p.base?'now':'later');
                // брёвна: картинка и полоска
                const logs=el('div','hp-logs',card);img(toy('logs'),'',logs);
                const bar=el('span','hp-bar',logs);el('i','',bar).style.width=Math.round(100*Math.min(1,p.logs/Math.max(1,total)))+'%';
                el('b','',logs,p.logs+'/'+total);
                const act=action=>{
                    const result=earth.projectAction(key,action,buildQuoteKey(plan));
                    syncBuildBar();
                    // Дом готов: окно больше не нужно, показываем саму постройку.
                    if(action==='build'&&!result.reason&&!earth.projects.has(key)){
                        dlg.close();globalThis.buildFrame?.(p.x0,p.x1,p.z0,p.z1,openDeck(p.kind)?1:3);message('Проект завершён.');return;
                    }
                    render(result.reason||(action==='height'?'Высота изменена.':action==='cancel'?'Чертёж снят. Брёвна возвращены.':action==='deliver'?'Брёвна доставлены.':p.base?'Проект завершён.':'Фундамент готов.'));
                };
                if(plan.reason){const r=el('p','hp-bad',card);el('i','hp-no',r);el('span','',r,plan.reason);}
                const row=el('div','hp-row',card);
                if(!plan.reason){
                    const due=p.base?Math.max(0,plan.cost-p.logs*logSale):plan.cost;
                    const needLogs=p.base&&p.logs<total,short=due>earth.family.coins;
                    const build=tile(row,{pic:toy('coins'),mark:'✓',num:String(due),label:'Построить',kind:'hp-go',click:()=>act('build')});
                    if(needLogs||short){build.disabled=true;build.classList.add('hp-off');}
                    if(needLogs)build.querySelector('.hp-mark').textContent='✕';
                    if(p.logs<total){
                        const n=Math.min(total-p.logs,earth.family.logs);
                        if(n)tile(row,{pic:toy('logs'),num:'+'+n,label:'Доставить',kind:'hp-logs-go',click:()=>act('deliver')});
                        // Брёвен нет: касание топора ведёт за ними — к дереву или в лавку за топором.
                        else tile(row,{pic:toy('axe'),num:'−'+(total-p.logs),label:'Брёвна',kind:'hp-need',click:()=>{dlg.close();if(earth.family.tools.axe)useTool('axe');else showPage('tools');}});
                    }
                    if(!p.base&&!openDeck(p.kind)&&p.kind!=='cellar')tile(row,{mark:'↕',num:p.ceiling+' м',label:'Высота',kind:'hp-height',click:()=>act('height')});
                    if(plan.discount)el('small','hp-small',card,'Скидка карьера уже учтена · −₵ '+plan.discount);
                }
                const cancel=tile(row,{mark:'✕',label:'Снять чертёж',kind:'hp-cancel',click:()=>{
                    cancel.classList.add('hp-sure');cancel.querySelector('small').textContent=p.base?'Оставить фундамент и снять план?':'Подтвердить снятие?';cancel.onclick=()=>act('cancel');}});
            }
        }
        render();dlg.showModal();
    }
    menu.onclick=e=>{
        const option=e.target.closest('button');
        if(!option||option.disabled)return;
        const {open,tool,action,seed}=option.dataset;
        if(option.dataset.buildTab){showPage(option.dataset.buildTab);return;}
        if(open==='bag')return;
        if(open){showPage(open);return;}
        if(option.dataset.area){
            if(option.dataset.area==='dig'){
                if(!earth.family.tools.spade){showPage('tools');return;}
                if(earth.level()<2){useTool('spade');return;}
            }
            selectArea(option.dataset.area);return;
        }
        if(action==='projects'){cancel();showProjects();return;}
        if(tool){selectMode(tool);return;}
        if(option.dataset.handTool){
            const id=option.dataset.handTool,spec=handTools[id];
            if(earth.family.tools[id]){useTool(id);return;}
            if(globalThis.confirmItem&&earth.family.coins>=spec.price){
                const picture=id==='rod'?'rod_shop':id;
                confirmItem({label:spec.name,image:'../ui/toys/'+picture+'.webp',action:'Купить · ₵ '+spec.price,
                    detail:'У тебя ₵ '+earth.family.coins,run:purchase});
            }else purchase();
            return;
            function purchase(){
                if(earth.buyTool(id)){globalThis.GameAudio?.cue?.('item');useTool(id);return;}
                globalThis.GameAudio?.cue?.('error');
                shopNote.textContent=earth.family.coins<handTools[id].price?'Не хватает ₵ '+(handTools[id].price-earth.family.coins)+'. Заработать без инструментов: собери чернику в лесу и продай её из рюкзака или разнеси письма — доска объявлений в городе.':'Покупка не сохранена.';
                shopNote.hidden=false;
            }
        }
        if(action==='level-land'){selectMode(action);return;}
        if(seed){
            if(globalThis.WorldWeather?.winter)return;
            if(selectMode(seed)===false)return;
            singleCell=earth.level()<3;updateCornerButton();
            message(singleCell?'Коснись пустой грядки для посева.':'Коснись пустой грядки или выдели участок для посева.');
        }
    };
    cancelArea.onclick=()=>selectMode('walk');
    // Furniture, doors and paint take the screen taps: put the build tool down, or a tap
    // on a wall would grab the wall instead of placing the door.
    document.addEventListener('ui-mode',e=>{if((e.detail==='furniture'||e.detail==='decor')&&mode!=='walk')selectMode('walk');});
    function cell(p){return {x:Math.round(p.x),z:Math.round(p.z)};}
    // «Стены и пол»: рамка прилипает к фундаменту, остальные инструменты берут углы как есть
    // Больше 12 × 12 построить нельзя: рамка просто останавливается, а не краснеет с текстом.
    const corners=()=>{
        const {a,b}=mode==='room'&&earth.snapRoom?earth.snapRoom(selection.a,selection.b):selection;
        const end={x:clamp(b.x,a.x-11,a.x+11),z:clamp(b.z,a.z-11,a.z+11)};
        return mode!=='room'&&earth.fitLand?earth.fitLand(a,end):{a,b:end};
    };
    const slab=()=>drawing()||mode==='roomFoundation'||Object.hasOwn(foundationFinishes,mode);
    const roomPart=()=>drawing()?mode:mode==='roomFoundation'?'foundation':'walls';
    function priceText(cost){return cost>0?'₵ '+cost:cost<0?'вернётся ₵ '+(-cost):'бесплатно';}
    function updateBadge(){
        const {a,b}=slab()?corners():selection;
        if(drawing()||mode==='room'||mode==='roomFoundation'){
            const at=corners(),plan=earth.planRoom(at.a,at.b,undefined,roomPart());
            overlay.frame?.(at.a,at.b);
            overlay.previewFoundation(plan.deck??(ground(a.x,a.z)+.35),!!plan.reason);
            overlay.previewWall(plan.reason||openDeck(mode)||mode==='roomFoundation'?null:roomOutline(plan));
            plotBadge.show(badge,{w:plan.width,d:plan.depth,cost:plan.cost,coins:earth.buildPurse(),
                more:!!plan.reason&&(plan.width<2||plan.depth<2),bad:!!plan.reason,reason:plan.reason,foundation:/фундамент/.test(plan.reason||'')&&!/уже есть|другого этажа/.test(plan.reason)});
            return;
        }
        const plan=tools.includes(mode)?earth.decorate(cells(),mode,true):null;
        if(Object.hasOwn(foundationFinishes,mode))overlay.frame?.(a,b);
        if(Object.hasOwn(foundationFinishes,mode))overlay.previewFoundation(plan.deck??(ground(a.x,a.z)+1),!!plan.reason);
        const cost=plan?.cost||null;
        plotBadge.show(badge,{w:Math.abs(b.x-a.x)+1,d:Math.abs(b.z-a.z)+1,bad:!!plan?.reason,reason:plan?.reason,cost,coins:earth.buildPurse()});
    }
    // Ghost walls: the outline of a planned room, or a run of wall at its new place.
    function roomOutline(plan){
        const {x0,x1,z0,z1,deck}=plan,t=wallWidth;
        return [{x:(x0+x1)/2,z:z0-.5,width:x1-x0+1+t,depth:t,deck},{x:(x0+x1)/2,z:z1+.5,width:x1-x0+1+t,depth:t,deck},
            {x:x0-.5,z:(z0+z1)/2,width:t,depth:z1-z0+1,deck},{x:x1+.5,z:(z0+z1)/2,width:t,depth:z1-z0+1,deck}];
    }
    function runBox(run,line){
        const mid=(run.from+run.to)/2,length=run.to-run.from+1;
        return run.axis==='x'?{x:mid,z:line-.5,width:length,depth:wallWidth,deck:run.deck}:{x:line-.5,z:mid,width:wallWidth,depth:length,deck:run.deck};
    }
    function updateRoomMove(p){
        const {run}=roomMove,q=p.grip||p;
        // Стена идёт ровно за пальцем от того места, где её взяли. Раньше сдвиг считался по земле
        // за стеной, и дальняя стена прыгала на 2 м от первого же касания (22.12.2026).
        const n=Math.round((run.axis==='x'?q.z:q.x)-(roomMove.from??run.line-.5));
        if(n===roomMove.n&&roomMove.plan)return;
        roomMove.n=n;roomMove.plan=earth.planMove(run,n);
        const plan=roomMove.plan,box=runBox(run,run.line+n);
        overlay.previewWall(n?{...box,invalid:!!plan.reason}:{...box});
        plotBadge.show(badge,n?{shift:Math.abs(n)*(plan.grows??0),by:Math.abs(n),bad:!!plan.reason,reason:plan.reason,cost:plan.cost,coins:earth.buildPurse()}:{shift:0});
    }
    // Arrows in the middle of every straight wall while the «Комната» tool is on.
    function updateHandles(){
        // раздел «Крыша» открыт — стрелки сдвига стен не рисуем поверх крыши
        if(mode!=='room'||roomMove||selection||awaitingBuild||globalThis.buildMenu?.roofOpen||(deferHandles&&globalThis.kidGuide?.active)){handles=[];if(handleRevision!==-2){overlay.showHandles?.(null);handleRevision=-2;}return;}
        if(handleRevision===earth.revision)return;
        handleRevision=earth.revision;
        const seen=new Set(),list=[];
        for(const [key,w] of earth.walls){
            if(seen.has(key)||slice?.walls.has(key))continue;
            if(world.frontier&&!world.frontier.home(w.x,w.z))continue;
            const run=earth.wallRun(key);if(!run)continue;
            for(let a=run.from;a<=run.to;a++)seen.add(run.axis==='x'?wallKey(a,run.line,'x'):wallKey(run.line,a,'z'));
            const box=runBox(run,run.line);
            list.push({x:box.x,z:box.z,deck:run.deck,axis:run.axis,key});
        }
        handles=list;overlay.showHandles?.(list);
    }
    function updateWallLine(p){
        // Стена идёт туда, куда ведут пальцем. Раньше направление бралось только из первой
        // точки, и от боковой стены вставала одна секция поперёк (22.12.2026).
        const s=wallLine.start,dx=Math.abs(p.x-s.x),dz=Math.abs(p.z-s.z),old=wallLine.anchor;
        const axis=dx>dz?'x':'z',grabbed=mode==='removeWall'&&earth.walls.has(wallKey(old.x,old.z,old.axis));
        if(axis!==old.axis&&!grabbed&&Math.max(dx,dz)>.6&&Math.max(dx,dz)>1.2*Math.min(dx,dz)){
            wallLine.anchor=axis==='x'?{x:Math.round(s.x),z:Math.round(s.z+.5),axis,deck:old.deck}:{x:Math.round(s.x+.5),z:Math.round(s.z),axis,deck:old.deck};
            wallLine.reach=null;
        }
        const a=wallLine.anchor,alongX=a.axis==='x',reach=Math.round(alongX?p.x:p.z),first=alongX?a.x:a.z;
        if(reach===wallLine.reach)return;
        wallLine.reach=wallLine.end=reach;
        // Провели чуть дальше дома: ставим (или сносим) до края фундамента, а не отказываем.
        for(let e=reach;;e-=Math.sign(e-first)){
            const reason=earth.editWalls(a,e,mode,true,slice).reason;
            if(!/фундамент/.test(reason||'')){wallLine.end=e;break;}
            if(e===first)break;
        }
        const end=wallLine.end,plan=earth.editWalls(a,end,mode,true,slice),b=wallBounds(a);
        const start=alongX?a.x:a.z,length=Math.abs(end-start)+1;
        if(alongX){b.x=(start+end)/2;b.width=length;}else{b.z=(start+end)/2;b.depth=length;}
        overlay.previewWall({...b,deck:plan.deck??ground(b.x,b.z),invalid:!!plan.reason,remove:mode==='removeWall'});
        plotBadge.show(badge,{len:length,cost:plan.cost,coins:earth.buildPurse(),bad:!!plan.reason,reason:plan.reason,foundation:!!plan.reason&&/фундамент/.test(plan.reason)});
    }
    function begin(p){
        if(mode==='walk'||!p)return false;
        if(awaitingBuild){
            if(pendingArea||!tools.includes(mode))return false;
            if(world.frontier&&!world.frontier.home(p.x,p.z)||globalThis.landOwns&&!globalThis.landOwns(p.x,p.z))return false;
            const keep=parkReview();
            closeReview();const ok=start(p);
            if(keep){if(ok)parked=keep;else{parked=keep;unpark();}}
            return ok;
        }
        return start(p);
    }
    function start(p){
        const near=mode==='upstairs';   // касание рядом с домом, землю под этажом проверит planUpstairs
        if(!near&&world.frontier&&!world.frontier.home(p.x,p.z)){message('Для стройки и посадок вернись на свой участок через карту мира.');return false;}
        if(!near&&globalThis.landOwns&&!globalThis.landOwns(p.x,p.z)){message('🔒 Эта земля ещё не твоя. Купи её у таблички «Продаётся».');return false;}
        // «Комната»: a touch on a wall, or on the floor or foundation right beside it,
        // grabs that whole side of the room to move it.
        if(drawing()){
            const {x,z}=cell(p);
            for(const [key,q] of earth.projects)if(x>=q.x0&&x<=q.x1&&z>=q.z0&&z<=q.z1){
                cancel();showProjects(key);return false;
            }
        }
        // Стрелка на стене (p.handle) — сразу эта стена, даже если палец попал рядом с ней
        const edge=mode==='room'?(p.handle&&earth.walls.get(p.handle))||nearestWallEdge(p):null;
        const edgeKey=edge&&wallKey(edge.x,edge.z,edge.axis);
        const nearWall=edge&&!slice?.walls.has(edgeKey)&&earth.walls.has(edgeKey)&&(p.width!==undefined||
            (edge.axis==='x'?Math.abs(p.z-(edge.z-.5)):Math.abs(p.x-(edge.x-.5)))<.35);
        if(nearWall){
            cancel();walkTo(null);interruptFishing();
            const run=earth.wallRun(wallKey(edge.x,edge.z,edge.axis));
            if(!run){message('Коснись стены или протяни комнату по земле.');return false;}
            roomMove={run,n:null,plan:null,from:p.grip?(run.axis==='x'?p.grip.z:p.grip.x):undefined};
            updateRoomMove(p);badge.hidden=false;hint.hidden=true;return true;
        }
        if(mode==='removeRoom'){
            cancel();walkTo(null);interruptFishing();
            const plan=earth.planRemoveRoom(p.x,p.z);
            if(plan.reason||!plan.count){message(plan.reason||'Здесь нет комнаты.');if(plan.reason)showWhy(plan.reason);return false;}
            roomRemoval={x:p.x,z:p.z,plan};
            // the walls that will go are shown as ghosts
            const t=wallWidth;
            overlay.previewWall(plan.parts[0].edits.map(([,w])=>w.axis==='x'?{x:w.x,z:w.z-.5,width:1+t,depth:t,deck:w.deck,remove:true}:{x:w.x-.5,z:w.z,width:t,depth:1+t,deck:w.deck,remove:true}).concat(
                plan.parts[1].edits.map(([,c])=>({x:c.x,z:c.z,width:1,depth:1,height:.05,deck:c.deck+.02,remove:true}))));
            return true;
        }
        if(mode==='upstairs'){
            cancel();walkTo(null);interruptFishing();
            const plan=earth.planUpstairs(p.x,p.z);
            if(plan.reason){message(plan.reason);showWhy(plan.reason);return false;}
            upstairs={x:p.x,z:p.z,plan};
            const {room}=plan;globalThis.buildFrame?.(Math.min(room.x0,plan.x0),Math.max(room.x1,plan.x1),Math.min(room.z0,plan.z0),Math.max(room.z1,plan.z1));
            overlay.previewWall([...roomOutline({...plan,deck:plan.base}),...roomOutline(plan)]);
            return true;
        }
        if(Object.hasOwn(wallTools,mode)){
            cancel();walkTo(null);interruptFishing();
            wallLine={anchor:{...nearestWallEdge(p),deck:p.y},start:{x:p.x,z:p.z},end:null};
            updateWallLine(p);badge.hidden=false;hint.hidden=true;return true;
        }
        if(mode==='level-land'){
            cancel();walkTo(null);interruptFishing();
            if(!earth.gradeable(p.x,p.z)){message('Начни мазок на свободной сухой земле.');return false;}
            const radius=Number(sizeInput.value)||2;
            stroke={points:[{x:p.x,z:p.z}],height:targetHeight??ground(p.x,p.z),radius};
            overlay.showBrush(stroke);hint.hidden=true;return true;
        }
        if(selection?.awaitingCorner){
            selection.awaitingCorner=false;selection.secondCorner=true;
            drag(p);hint.hidden=true;return true;
        }
        cancel();walkTo(null);interruptFishing();
        selection={a:cell(p),b:cell(p),awaitingCorner:false,secondCorner:false};
        overlay.begin(selection.a);updateBadge();badge.hidden=false;hint.hidden=true;return true;
    }
    function drag(p){
        if(wallLine&&p){updateWallLine(p);return;}
        if(roomMove&&p){updateRoomMove(p);return;}
        if(stroke&&p){
            const last=stroke.points[stroke.points.length-1];
            if(Math.hypot(last.x-p.x,last.z-p.z)>.09){
                stroke.points.push({x:p.x,z:p.z});overlay.showBrush(stroke);
            }
            return;
        }
        if(!selection||!p||singleCell)return;
        const b=cell(p);
        if(b.x===selection.b.x&&b.z===selection.b.z)return;
        selection.b=b;selection.room=null;overlay.drag(b);updateBadge();
    }
    // Пол одним касанием: рамка ложится на всю комнату. Протянул пальцем или не хватает монет — как раньше, по клеткам.
    function wholeRoom(){
        if(!Object.hasOwn(floorMaterials,mode)||selection.room||selection.a.x!==selection.b.x||selection.a.z!==selection.b.z)return;
        const list=earth.roomAt?.(selection.a.x,selection.a.z);if(!list||list.length<2)return;
        const xs=list.map(c=>c.x),zs=list.map(c=>c.z),was={...selection};
        selection.a={x:Math.min(...xs),z:Math.min(...zs)};selection.b={x:Math.max(...xs),z:Math.max(...zs)};
        selection.room=new Set(list.map(c=>c.x+','+c.z));
        const plan=earth.decorate(cells(),mode,'review');
        if(offLand()||plan.reason||!plan.count||earth.buildShort(plan.cost)>0){selection=was;return;}
        overlay.frame?.(selection.a,selection.b);updateBadge();
    }
    function cells(){
        if(!selection)return [];
        const {a,b}=slab()?corners():selection,out=[];
        const dx=b.x>=a.x?1:-1,dz=b.z>=a.z?1:-1;
        for(let z=a.z;dz*(z-b.z)<=0;z+=dz){
            const even=Math.abs(z-a.z)%2===0;
            for(let i=0;i<=Math.abs(b.x-a.x);i++)out.push({x:even?a.x+i*dx:b.x-i*dx,z});
        }
        return selection.room?out.filter(c=>selection.room.has(c.x+','+c.z)):out;
    }
    // Покупка земли (land.js): строить можно только на своих участках.
    function offLand(){
        const owns=globalThis.landOwns;if(!owns)return false;
        const rect=(x0,z0,x1,z1)=>{
            for(let z=Math.min(z0,z1);z<=Math.max(z0,z1);z++)for(let x=Math.min(x0,x1);x<=Math.max(x0,x1);x++)if(!owns(x,z))return true;
            return false;
        };
        // Стена — край между двумя клетками: годится, если хотя бы одна из них своя.
        const edge=(axis,line,from,to)=>{
            for(let a=Math.min(from,to);a<=Math.max(from,to);a++)
                if(axis==='x'?!owns(a,line-1)&&!owns(a,line):!owns(line-1,a)&&!owns(line,a))return true;
            return false;
        };
        if(roomMove?.run&&roomMove.n){const r=roomMove.run;return edge(r.axis,r.line+roomMove.n,r.from,r.to);}
        if(wallLine){
            const a=wallLine.anchor,e=wallLine.end??(a.axis==='x'?a.x:a.z);
            return a.axis==='x'?edge('x',a.z,a.x,e):edge('z',a.x,a.z,e);
        }
        if(selection){const {a,b}=slab()?corners():selection;return rect(a.x,a.z,b.x,b.z);}
        return false;
    }
    function reviewGarden(plan,changed=false){
        const count=plan.items.length,missing=plan.cost-earth.family.coins;
        if(!count&&!(mode==='fillBeds'&&plan.planted)){
            cancel();
            message(mode==='dig'?(earth.bedRoom&&!earth.bedRoom()?'🥕 '+earth.ownBedCount()+' / '+earth.bedLimit()+' · Больше грядок — купи ещё участок.':'Здесь нет свободной земли.'):mode==='fillBeds'?'Здесь нет грядок.':
                mode==='water'?'Здесь нет грядок, которым нужен полив.':mode==='harvest'?'Здесь пока нечего собирать.':'Для посева нужны пустые грядки.');
            return;
        }
        const name=mode==='dig'?'Вскопать':mode==='fillBeds'?'Засыпать':mode==='water'?'Полить':mode==='harvest'?'Собрать':'Посеять';
        const details=[gardenCrops[mode]?.name||name,'клеток '+count+' из '+(count+plan.skipped)];
        if(plan.cost)details.push(priceText(plan.cost));
        if(missing>0)details.push('не хватает ₵ '+missing);
        if(changed)details.unshift('Участок изменился');
        quote.textContent=details.join(' · ');
        includeRow.hidden=mode!=='fillBeds'||!plan.planted;
        includeRow.textContent='Убрать и растения ('+plan.planted+')';
        applyBuild.disabled=!count||missing>0;
        applyBuild.querySelector('span').textContent=name;
        overlay.previewCells(plan.items,mode==='fillBeds');
        pendingArea=plan;awaitingBuild=true;badge.hidden=true;hint.hidden=true;
        cornerButton.hidden=cancelArea.hidden=true;
        review.classList.add('plot-review');review.hidden=false;
    }
    includeRow.onclick=()=>{
        if(!pendingArea||mode!=='fillBeds')return;
        const remove=includeRow.getAttribute('aria-pressed')!=='true';
        includeRow.setAttribute('aria-pressed',String(remove));
        reviewGarden(gardenAreaPlan(earth,mode,cells(),remove));
    };
    // Место для комнаты под касанием: 5 × 5, а если не влезает (край участка, грядка, монеты) — 4 × 4 и 3 × 3.
    function tapRoom(at){
        // Первое касание оставляет деньги на стены, дверь и кровать. Рамка по-прежнему любого размера.
        const sizes=globalThis.kidGuide?.goal==='roomFoundation' ? [3] : [5,4,3];
        for(const size of sizes)for(const [dx,dz] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
            const half=size>>1,x=at.x-half+dx,z=at.z-half+dz,a={x,z},b={x:x+size-1,z:z+size-1};
            const plan=earth.planRoom(a,b,undefined,'foundation');
            if(!plan.reason&&!earth.buildShort(plan.cost))return {a,b,plan};
        }
        return null;
    }
    function runGarden(plan){
        const tool=mode;
        overlay.finish();selection=null;
        selectMode('walk');
        if(tool==='fillBeds'){
            const count=earth.fillBeds(plan.items);
            message(count?'Засыпано грядок: '+count+'.':'Не получилось засыпать. Дождись окончания работы и попробуй ещё раз.');
            return;
        }
        if(tool==='water'){
            const beds=plan.items.map(v=>v.bed);
            if(globalThis.objectActs){globalThis.objectActs.water(beds);return;}
            let count=0;
            for(const b of beds){
                if(!earth.water(b.x,b.z)){message('Не удалось сохранить полив. Полито грядок: '+count);return;}
                count++;
            }
            message('Полито грядок: '+count);return;
        }
        const acts=globalThis.objectActs;
        if(acts?.schedule){
            acts.schedule(queuedGardenLabel(tool)+' · '+plan.items.length,()=>{
                const fresh=gardenAreaPlan(earth,tool,plan.items);
                if(!sameGardenPlan(plan,fresh)||fresh.cost>earth.family.coins){
                    message('Задание пропущено. Проверь грядки и баланс.');return;
                }
                startBatch(plan,tool);
            });
        }else startBatch(plan,tool);
    }
    function queuedGardenLabel(tool){
        return tool==='harvest'?'Собрать урожай':tool==='dig'?'Вскопать':gardenCrops[tool]?.name||'Посадить';
    }
    function startBatch(plan,tool){
        queue=plan.items;skipped=plan.skipped;
        if(queue.length+skipped>1){
            batch={tool,total:queue.length};
            updateWork();
        }
        hint.hidden=true;
    }
    function updateWork(){
        if(!batch)return;
        const number=batch.total-queue.length;
        const title=batch.tool==='dig'?'Копаю':batch.tool==='harvest'?'Собираю':'Сею';
        workLabel.textContent=title+' · '+Math.max(1,number)+' из '+batch.total;
        progress.hidden=false;
    }
    stopWork.onclick=()=>{
        const count=done+Number(!!(job?.volume||job?.sown||job?.picked));
        selectMode('walk');message('Остановлено. Готово клеток: '+count+'.');
    };
    function skipBlocked(){
        if(!job||job.started)return;
        const old=job;job=null;
        if(!old.tool)return;
        // Преграда могла появиться уже после расчёта. Пробуем другой край грядки.
        if(!old.retry&&currentBed(old)&&choose(old.x,old.z,old.tool,old.stand))return;
        skipped++;
    }
    function currentBed(work){
        const {x,z,bed,tool}=work;
        return (!globalThis.landOwns||globalThis.landOwns(x,z))&&earth.bedAt(x,z)===bed&&
            (tool==='dig'?!earth.landscapeAt(x,z):tool==='harvest'?
                bed?.crop===work.crop&&bed.planted===work.planted&&bed.covered&&!work.picked:!!bed&&!bed.crop);
    }
    function affordable(tool,count){
        const price=gardenCrops[tool]?.price;
        if(!price||earth.family.coins>=price*count)return true;
        const completed=done;
        cancel();walkTo(null);
        message('Не хватает монет на оставшийся посев. Посажено: '+completed+'.');
        return false;
    }
    function currentBuildPlan(){
        if(roomRemoval)return earth.planRemoveRoom(roomRemoval.x,roomRemoval.z);
        if(upstairs)return earth.planUpstairs(upstairs.x,upstairs.z);
        if(roomMove)return earth.planMove(roomMove.run,roomMove.n);
        if(wallLine)return earth.editWalls(wallLine.anchor,wallLine.end,mode,'review',slice);
        if(drawing()||mode==='room'||mode==='roomFoundation'){const at=corners();return earth.planRoom(at.a,at.b,undefined,roomPart());}
        return earth.decorate(cells(),mode,'review');
    }
    function reviewDecoration(plan,changed=false){
        const {a,b}=slab()?corners():selection,width=Math.abs(b.x-a.x)+1,depth=Math.abs(b.z-a.z)+1;
        const label=(toolLabels.get(mode)||'Участок')+' · '+width+' × '+depth;
        reviewBuild(plan,label+(plan.count<width*depth?' · клеток '+plan.count:''),changed);
    }
    // Почему нельзя — картинкой у пальца на пару секунд (диван с ⊘, дверь с ⊘, фундамент с ⊘)
    function showWhy(reason){
        plotBadge.show(badge,{bad:true,reason,foundation:/^Сначала построй фундамент/.test(reason)});badge.hidden=false;
        clearTimeout(reviewBuild.t);reviewBuild.t=setTimeout(()=>{if(!selection&&!wallLine&&!roomMove)badge.hidden=true;},2600);
    }
    function reviewBuild(plan,extent,changed=false){
        if(offLand()){cancel();message('🔒 Часть выделения на чужой земле. Купи этот участок у таблички «Продаётся».');return;}
        if(plan.reason&&/хотя бы\s*\d+\s*×/.test(plan.reason)){
            // T3 №11: «слишком мало» — картинкой у пальца (нужный размер зелёной рамкой и палец «тяни»), без текста
            cancel();hint.hidden=true;plotBadge.show(badge,{w:plan.width,d:plan.depth,bad:true,reason:plan.reason});badge.hidden=false;
            clearTimeout(reviewBuild.t);reviewBuild.t=setTimeout(()=>{if(!selection)badge.hidden=true;},2600);
            return;
        }
        if(plan.reason||!plan.count){
            cancel();message(plan.reason||'На выбранном участке ничего не изменится.');
            if(plan.reason)showWhy(plan.reason);
            return;
        }
        // The price is shown before buying. Without enough money the button stays grey.
        const short=plan.cost>0?earth.buildShort(plan.cost):0;
        const removing=['removeWall','clear','unedge','removeRoom','clearFlowers'].includes(mode);
        const caption=drawing()?'Сохранить':plan.replaced?'Заменить':roomMove?'Подвинуть':mode==='clearFlowers'?'Убрать цветы':removing?'Снести':Object.hasOwn(floorMaterials,mode)?'Уложить':Object.hasOwn(wallTools,mode)||Object.hasOwn(foundationFinishes,mode)||drawing()||mode==='room'||mode==='roomFoundation'||mode==='upstairs'?'Построить':'Применить';
        pendingBuild=buildQuoteKey(plan);
        const coins=removing&&plan.cost&&quote.prepend;   // цену сноса показывает монетка, второй раз словами не пишем
        quote.textContent=(changed?'Участок изменился. ':'')+extent+(coins?'':' · '+priceText(plan.cost))+
            (plan.replaced?' · замена на '+plan.replaced+' кл.':'')+(short>0?' · не хватает ₵ '+short:'');
        // Снос: монетка с «+» (вернут) или без (платно) — понятно без чтения.
        if(coins){
            const coin=document.createElement('span');coin.innerHTML=plotBadge.view({cost:plan.cost,coins:earth.buildPurse()}).html;
            coin.setAttribute('aria-hidden','true');coin.className='quote-coin';
            // вместе со стеной уходят двери, окна и картины — показываем их
            for(const [id,n] of Object.entries((plan.sold||[]).reduce((m,id)=>(m[id]=(m[id]||0)+1,m),{})).slice(0,4)){
                const img=document.createElement('img');img.src='icons/furniture/'+id+'.webp';img.alt='';img.onerror=()=>img.remove();coin.append(img);
                if(n>1){const b=document.createElement('b');b.textContent='×'+n;coin.append(b);}
            }
            quote.prepend(coin,' ');
        }
        applyBuild.disabled=short>0;
        applyBuild.querySelector('span').textContent=caption;
        review.classList.toggle('remove-review',removing||!!plan.replaced);
        awaitingBuild=true;badge.hidden=true;hint.hidden=true;review.hidden=false;
    }
    applyBuild.onclick=()=>{
        if(!awaitingBuild||applyBuild.disabled)return;
        if(offLand()){cancel();message('Выбери участок на своей земле.');return;}
        if(pendingArea){
            const live=gardenAreaPlan(earth,mode,cells(),includeRow.getAttribute('aria-pressed')==='true');
            if(!sameGardenPlan(pendingArea,live)||live.cost>earth.family.coins){
                includeRow.setAttribute('aria-pressed','false');
                reviewGarden(gardenAreaPlan(earth,mode,cells()),true);return;
            }
            runGarden(live);return;
        }
        const live=currentBuildPlan();
        if(live.reason||!live.count||buildQuoteKey(live)!==pendingBuild||earth.buildShort(live.cost)>0){
            if(selection&&!drawing()&&mode!=='room'&&mode!=='roomFoundation')reviewDecoration(live,true);
            else{cancel();message(live.reason||'Участок изменился. Выбери место заново.');}
            return;
        }
        closeReview();finish(null,true);
    };
    discardBuild.onclick=()=>{
        cancel();message('Выделение снято. Можно выбрать другой участок.');
    };
    function finish(p,approved=false){
        if(awaitingBuild)return;
        if(parked&&!approved){
            if(p)drag(p);
            if(untouched()){unpark();return;}
            parked=null;
        }
        if(roomRemoval){
            const {x,z,plan}=roomRemoval;
            if(!approved){
                if(!p||Math.hypot(x-p.x,z-p.z)>.45){cancel();message('Коснись пола комнаты для сноса.');return;}
                reviewBuild(plan,'Снести комнату '+plan.cells+' м²');return;
            }
            roomRemoval=null;overlay.previewWall(null);
            const result=earth.removeRoom(x,z);syncBuildBar();
            message(result.reason||'Комната снесена'+(result.cost<0?' · вернули ₵ '+(-result.cost):'')+'.');
            return;
        }
        if(upstairs){
            const {x,z,plan}=upstairs;
            if(!approved){reviewBuild(plan,'Второй этаж '+plan.width+' × '+plan.depth+' м');return;}
            upstairs=null;overlay.previewWall(null);
            const result=earth.buildUpstairs(x,z);syncBuildBar();
            if(!result.reason)globalThis.showStorey?.(result);
            message(result.reason||'Второй этаж готов · потрачено ₵ '+result.cost+'.');
            return;
        }
        if(roomMove){
            if(p)updateRoomMove(p);
            if(!roomMove.n){cancel();message('Потяни стену в сторону, чтобы комната стала больше или меньше.');return;}
            if(!approved){reviewBuild(roomMove.plan,'Сдвиг стены на '+Math.abs(roomMove.n)+' м');return;}
            const result=earth.moveWall(roomMove.run,roomMove.n);
            roomMove=null;overlay.previewWall(null);badge.hidden=true;syncBuildBar();
            message(result.reason||'Стена сдвинута'+(result.cost>0?' · потрачено ₵ '+result.cost:result.cost<0?' · вернули ₵ '+(-result.cost):'')+'.');
            return;
        }
        if((drawing()||mode==='room'||mode==='roomFoundation')&&selection&&!selection.awaitingCorner){
            drag(p);
            const {a,b}=corners(),part=roomPart(),name=drawing()?'Чертёж':part==='foundation'?'Фундамент':'Комната';
            if(!approved){
                const plan=earth.planRoom(a,b,undefined,part);
                if(plan.reason&&plan.width<2&&plan.depth<2){
                    // Просто коснулся земли: предлагаем подходящую площадку под пальцем
                    const spot=mode==='roomFoundation'&&tapRoom(a);
                    if(!spot){cancel();message('Протяни пальцем от одного угла до другого.');return;}
                    selection.a=spot.a;selection.b=spot.b;overlay.frame?.(spot.a,spot.b);updateBadge();
                    reviewBuild(spot.plan,name+' '+spot.plan.width+' × '+spot.plan.depth+' м');return;
                }
                reviewBuild(plan,name+' '+plan.width+' × '+plan.depth+' м');return;
            }
            overlay.finish();selection=null;badge.hidden=true;overlay.previewWall(null);
            const result=earth.buildRoom(a,b,undefined,part);syncBuildBar();
            if(drawing()&&!result.reason){showProjects(result.x0+','+result.z0);return;}
            // T3 №11: фундамент готов — сразу берём «Стены и пол» (шаг 2), искать в меню не надо
            if(part==='foundation'&&!result.reason&&!drawing()){selectMode('room');return;}
            // Четыре стрелки переноса стен появятся при повторном выборе инструмента.
            if(!result.reason&&globalThis.kidGuide?.active&&mode==='room'){deferHandles=true;return;}
            message(result.reason||name+' '+result.width+' × '+result.depth+' м готов'+(part==='foundation'?'':'а')+' · потрачено ₵ '+result.cost+'.');
            return;
        }
        if(wallLine){
            if(p)updateWallLine(p);
            if(!approved){
                const plan=currentBuildPlan();
                reviewBuild(plan,'Секций: '+(plan.count||0));return;
            }
            const result=earth.editWalls(wallLine.anchor,wallLine.end,mode,false,slice);
            wallLine=null;overlay.previewWall(null);badge.hidden=true;syncBuildBar();
            message(result.reason||(result.count?(mode==='removeWall'?'Снято секций: ':'Готово секций: ')+result.count+'.':'На этом краю ничего не изменилось.'));
            return;
        }
        if(stroke){
            drag(p);
            const result=earth.levelStroke(stroke.points,stroke.radius,stroke.height);
            if(result==='level')targetHeight=stroke.height;
            stroke=null;overlay.showBrush(null);syncBuildBar();
            message(result==='level'?'Площадка выровнена. Продолжай на той же высоте.':
                result==='foreign'?'Кисть зашла на чужой участок. Проведи её по своей земле.':
                result==='blocked'?'Выбери свободную землю.':'Мазок не сохранился. Попробуй ещё раз.');
            return;
        }
        if(!selection||selection.awaitingCorner)return;
        drag(p);
        if(byCorners&&!selection.secondCorner&&selection.a.x===selection.b.x&&selection.a.z===selection.b.z){
            selection.awaitingCorner=true;message('Первый угол выбран. Коснись противоположного угла.');return;
        }
        if(!approved)wholeRoom();
        const list=cells();
        if(!tools.includes(mode)){
            if(offLand()){cancel();message('Выдели только свою землю.');return;}
            const plan=gardenAreaPlan(earth,mode,list);
            if(plan.items.length&&singleCell)runGarden(plan);
            else reviewGarden(plan);
            return;
        }
        if(!approved){
            reviewDecoration(earth.decorate(list,mode,'review'));
            return;
        }
        overlay.finish();selection=null;badge.hidden=true;
        const slab=Object.hasOwn(foundationFinishes,mode)&&list.some(c=>earth.landscapeAt(c.x,c.z)?.type!=='foundation');
        const change=earth.decorate(list,mode);syncBuildBar();
        // Новый фундамент из раздела «Фундамент» тоже ведёт дальше, к «Стенам и полу» (R1 №3)
        if(slab&&change.count&&!change.reason&&!change.error){selectMode('room');return;}
        if(change.reason)message(change.reason);
        else if(change.error)message('Не удалось сохранить изменения.');
        else if(Object.hasOwn(floorMaterials,mode))message(change.count?'Покрытие уложено. Клеток: '+change.count+'.':'На участке уже уложено это покрытие.');
        else if(Object.hasOwn(foundationFinishes,mode))message(change.count?'Готово блоков: '+change.count+'.':'Здесь уже есть фундамент с такой кладкой.');
        else if(change.count)message('Клеток: '+change.count+(change.cost<0?' · вернули ₵ '+(-change.cost):' · Потрачено ₵ '+change.cost));
        else if(change.cost)message('Для участка нужно ₵ '+change.cost+'.');
        else message(borderMaterials.includes(mode)||mode==='unedge'?'Выдели клумбу с цветами.':'На выбранных клетках ничего не изменилось.');
        return;
    }
    function choose(x,z,tool,avoid=null){
        if(globalThis.WorldWeather?.winter&&tool!=='harvest')return false;
        const digging=tool==='dig',harvesting=tool==='harvest';
        const bed=earth.bedAt(x,z);
        if(globalThis.landOwns&&!globalThis.landOwns(x,z))return false;
        if(digging&&(!earth.family.tools.spade||bed||earth.landscapeAt(x,z)||!earth.workable(x,z)))return false;
        if(!digging&&!harvesting&&(!bed||bed.crop||!gardenCrops[tool]))return false;
        if(harvesting&&(!bed?.covered||earth.growth(bed)<1))return false;
        const surface=ground(x,z),best=careSpot(x,z,digging,avoid);
        if(best){
            const {pitch,roll,yaw,stand,floor,angle}=best;
            const pile={x:x+Math.cos(angle)*.46,z:z-Math.sin(angle)*.46};
            job={x,z,bed,tool,planted:bed?.planted,retry:!!avoid,kind:digging?'dig':harvesting?'harvest':'plant',crop:harvesting?bed.crop:tool,yaw,stand,pile,time:0,duration:digging?2.8:harvesting?2.85:2.7,
                started:false,volume:0,pitch,roll,floor,surface,maxDepth:0};
            job.target=walkTo(stand);job.closest=Infinity;job.stalled=0;
            hint.hidden=true;return true;
        }
        return false;
    }
    // Спільний підхід до грядки для посіву, збирання та догляду.
    function careSpot(x,z,digging=false,avoid=null){
        const p=position();
        const reachPoint=digging?poses.digImpact.toe:poses.plantRelease.origin;
        const ly=reachPoint[1],approach=Math.atan2(x-p.x,z-p.z);
        const surface=ground(x,z);
        // Read the hillside at the rim, outside the hollow left by the spade.
        const gx=(ground(x+.65,z)-ground(x-.65,z))/1.3,gz=(ground(x,z+.65)-ground(x,z-.65))/1.3;
        const spots=[];
        for(let side=0;side<12;side++){
            const angle=approach+side*Math.PI/6,dx=Math.sin(angle),dz=Math.cos(angle);
            let pitch=0,roll=0,yaw,stand,floor;
            for(let i=0;i<5;i++){
                const reach=tiltedPoint(reachPoint,pitch,roll),r=Math.hypot(reach.x,reach.z);
                yaw=angle-Math.atan2(reach.x,reach.z);
                stand={x:x-r*dx,z:z-r*dz};floor=ground(stand.x,stand.z);
                if(i===4)break;
                const sy=Math.sin(yaw),cy=Math.cos(yaw),span=.56;
                // The torso follows the hillside; the ankles handle the smaller
                // bumps and the lip directly under each foot.
                const fx=.65*gx+.35*(ground(stand.x+.28,stand.z)-ground(stand.x-.28,stand.z))/span;
                const fz=.65*gz+.35*(ground(stand.x,stand.z+.28)-ground(stand.x,stand.z-.28))/span;
                roll=clamp(Math.atan(fx*cy-fz*sy),-.30,.30);
                pitch=digging?clamp(pitch+(surface-floor+ly-reach.y)/Math.max(.25,-reach.z),-.60,.60)
                    :clamp(-Math.atan(fx*sy+fz*cy),-.45,.45);
            }
            if(!earth.workable(stand.x,stand.z)||Math.abs(floor-surface)>.55)continue;
            // Prefer an uphill reach and a level pair of feet. On level ground
            // the shortest accessible approach wins.
            const score=.045*(1-Math.cos(angle-approach))-.85*(gx*dx+gz*dz)
                +.19*Math.abs(roll)+.16*Math.abs(surface-floor);
            if(avoid&&Math.hypot(stand.x-avoid.x,stand.z-avoid.z)<.5)continue;
            spots.push({score,pitch,roll,yaw,stand,floor,angle});
        }
        // Обычно подходит первая точка. Проверяем, что свободны и ноги, и путь инструмента.
        spots.sort((a,b)=>a.score-b.score);
        return spots.find(({stand})=>!collision||collision.clearReach(stand.x,stand.z,x,z));
    }
    function update(dt,level=null){
        if(slice!==level){slice=level;handleRevision=-1;}
        updateHandles();overlay.update(dt);
        const f=furnishing();if(f!==lastFurnishing||(f&&buildBar.hidden&&menu.hidden)){lastFurnishing=f;syncBuildBar();}earth.settleTurn(dt);earth.settleLogs(dt);
        if(flying){flying.update(dt);if(flying.settled){earth.deposit(flying.deposits);flying=null;}}
        if(!job&&!flying){
            while(queue.length&&!job){
                const v=queue.shift();updateWork();
                if(batch&&!currentBed(v)){skipped++;continue;}
                if(!affordable(v.tool,queue.length+1))return;
                if(!choose(v.x,v.z,v.tool))skipped++;
            }
            if(!job&&(done||skipped)){
                batch=null;progress.hidden=true;
                message('Готово клеток: '+done+(skipped?' · Пропущено: '+skipped:''));
                done=skipped=0;
            }
        }
        if(!job)return;
        const p=position();
        if(!job.started){
            const distance=Math.hypot(p.x-job.stand.x,p.z-job.stand.z);
            if(job.tool){
                const target=currentTarget?.();
                if(currentTarget&&target!==job.target&&(target||distance>.035)){cancel();return;}
                if(!currentBed(job)){job=null;skipped++;walkTo(null);return;}
                if(!affordable(job.tool,queue.length+1))return;
                if(distance<job.closest-.06){job.closest=distance;job.stalled=0;}
                else job.stalled+=dt;
                // Если персонаж скользит вдоль препятствия, он движется, но не приближается.
                if(job.stalled>5){walkTo(null);skipBlocked();return;}
            }
            if(distance>.035)return;
            walkTo(null);
            if(job.tool&&collision&&!collision.clearReach(p.x,p.z,job.x,job.z)){skipBlocked();return;}
            if(job.kind==='plant'&&!earth.openHole(job.x,job.z)){job=null;skipped++;return;}
            job.started=true;return;
        }
        job.time=Math.min(job.duration,job.time+dt);
    }
    function tiltedPoint(v,pitch,roll){
        const c=Math.cos(roll),s=Math.sin(roll),y=v[0]*s+v[1]*c;
        return {x:v[0]*c-v[1]*s,y:y*Math.cos(pitch)-v[2]*Math.sin(pitch),
            z:y*Math.sin(pitch)+v[2]*Math.cos(pitch)};
    }
    function worldPoint(v){
        const r=tiltedPoint(v,job.pitch,job.roll),c=Math.cos(job.yaw),s=Math.sin(job.yaw),p=position();
        return {x:p.x+r.x*c+r.z*s,y:job.floor+r.y,z:p.z-r.x*s+r.z*c};
    }
    // Called after posing the character. In 3D the samples are live joint/tool
    // positions. The Canvas view uses the markers exported from the same clips.
    function interact(toe,bowl,pinch){
        if(!job?.started)return;
        if(job.kind==='pickup'){
            if(!job.finished&&job.time>=job.duration*.52){
                job.finished=true;
                message(earth.collectLogs(job.x,job.z)?'Брёвна у тебя. Сделай из них мебель в мастерской у дома.':'Не удалось подобрать брёвна.');
            }
            if(job.time>=job.duration)job=null;
            return;
        }
        if(job.kind==='chop'){
            if(job.time>=2.78&&!job.finished){
                job.finished=true;
                // Поделка у пенька (wood-shop.js): те же удары топором, но дерева нет.
                if(job.craft){job.craft();return;}
                job.felled=earth.fellTree(job.x,job.z,job.tree,job.yaw);
                if(job.felled)globalThis.Skills?.addXp('wood',5);
                message(job.felled?'Коснись брёвен после падения, чтобы подобрать их.':'Не удалось собрать древесину.');
            }
            if(job.time>=job.duration)job=null;
            return;
        }
        const t=job.time/job.duration;
        if(!job.volume&&!job.sown&&!job.picked){
            if(!currentBed(job)){earth.closeHole();job=null;skipped++;return;}
            if(!affordable(job.tool,queue.length+1))return;
        }
        if(job.kind==='dig'){
            if(t>=.36&&t<=.63&&!job.volume){
                const point=toe||worldPoint(t<.44?poses.digTouch.toe:poses.digImpact.toe);
                if(Math.hypot(point.x-job.x,point.z-job.z)<.42)
                    job.maxDepth=Math.max(job.maxDepth,ground(point.x,point.z)-point.y);
            }
            if(!job.cut&&t>=.58&&job.maxDepth>=.14){
                job.volume=earth.scoop(job.x,job.z,job.pile,{x:Math.sin(job.yaw),z:Math.cos(job.yaw)});job.cut=true;
            }
            if(job.volume&&!job.thrown&&t>=.75){
                const origin=poses.digThrow.origin,axis=poses.digThrow.axis;
                const start=bowl||worldPoint(poses.digThrow.bowl||origin.map((n,i)=>n+axis[i]*.91));
                flying=createClodFlight(start,job.pile,job.volume,ground);job.thrown=true;
            }
        }else if(job.kind==='harvest'){
            if(t>=.65&&!job.picked&&earth.bedAt(job.x,job.z)?.crop===job.crop){
                job.picked=earth.harvest(job.x,job.z);
            }
        }else{
            const hole=earth.hole;
            if(hole){
                hole.amount=smooth((t-.12)/.24)*(1-smooth((t-.62)/.19));
                if(t>=.50&&!job.seed){
                    const from=pinch||worldPoint(poses.plantRelease.origin);
                    job.seed={from:{x:from.x,y:from.y,z:from.z},time:job.time};
                    job.sown=earth.sowSeed(job.x,job.z,job.crop);
                }
                if(t>=.81)earth.closeHole();
            }
        }
        if(t>=1){
            if(job.kind==='harvest'&&job.picked){
                if(batch)done++;
                else message(gardenCrops[job.crop].name+' +1 · в запасах семьи');
            }else if(job.volume||job.sown)done++;
            else skipped++;
            earth.closeHole();job=null;
        }
    }
    function pickup(p){
        if(globalThis.objectActs?.schedule)return globalThis.objectActs.schedule('Подобрать брёвна',()=>startPickup(p));
        return startPickup(p);
    }
    function startPickup(p){
        const pile=earth.pileAt(p.x,p.z);if(!pile)return false;
        selectMode('walk');
        const pos=position(),a=Math.atan2(pile.x-pos.x,pile.z-pos.z);
        const stand={x:pile.x-.50*Math.sin(a),z:pile.z-.50*Math.cos(a)};
        job={x:pile.x,z:pile.z,kind:'pickup',stand,yaw:a+Math.PI,time:0,duration:1.3,
            pitch:0,roll:0,floor:ground(stand.x,stand.z),surface:ground(pile.x,pile.z)};
        walkTo(stand);return true;
    }
    function chop(p){
        if(globalThis.objectActs?.schedule)return globalThis.objectActs.schedule('Срубить дерево',()=>startChop(p));
        return startChop(p);
    }
    function startChop(p){
        if(!earth.family.tools.axe)return false;
        const tree=p&&earth.treeAt(p.x,p.z);
        if(!tree){message('Выбери дерево со стволом.');return false;}
        selectMode('walk');
        const pos=position(),approach=Math.atan2(p.x-pos.x,p.z-pos.z);
        const key=p.x+','+p.z;
        for(let i=0;i<16;i++){
            const a=approach+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8;
            const bark=barkRadius?.(p,a)??(tree==='forest_birch'?.13:.29);
            const distance=.78+bark;
            const stand={x:p.x-distance*Math.sin(a)+.13*Math.cos(a),z:p.z-distance*Math.cos(a)-.13*Math.sin(a)};
            const outside=world.frontier&&!world.frontier.home(p.x,p.z);
            if(outside?(!world.frontier.within(stand.x,stand.z)||ground(stand.x,stand.z)<riverLevel):!earth.workable(stand.x,stand.z,key))continue;
            if(Math.abs(ground(stand.x,stand.z)-ground(p.x,p.z))>.65)continue;
            job={...p,tree,kind:'chop',stand,yaw:a+Math.PI,pitch:0,roll:0,floor:ground(stand.x,stand.z),time:0,duration:3.6};
            walkTo(stand);message('Рубка дерева');return true;
        }
        message('У этого ствола нет места для рубки.');return false;
    }
    // Мастерская (wood-shop.js): подойти к пеньку и трижды ударить топором, потом done().
    function craft(p){
        if(globalThis.objectActs?.schedule)return globalThis.objectActs.schedule('Мастерит',()=>startCraft(p))??true;
        return startCraft(p);
    }
    function startCraft({x,z,done}){
        const pos=position(),approach=Math.atan2(x-pos.x,z-pos.z);
        for(let i=0;i<16;i++){
            const a=approach+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8,distance=.93;
            const stand={x:x-distance*Math.sin(a)+.13*Math.cos(a),z:z-distance*Math.cos(a)-.13*Math.sin(a)};
            if(collision&&!collision.free(stand.x,stand.z,.25))continue;
            if(Math.abs(ground(stand.x,stand.z)-ground(x,z))>.4)continue;
            selectMode('walk');
            job={x,z,kind:'chop',craft:done,stand,yaw:a+Math.PI,pitch:0,roll:0,floor:ground(stand.x,stand.z),time:0,duration:3.6};
            walkTo(stand);return true;
        }
        message('У пенька нет места. Отодвинь вещи.');return false;
    }
    // Куда смотреть камере при выделении на огороде: весь огород (соседние
    // свои грядки) вокруг клетки из меню или ближайший к жителю огород.
    function gardenView(p){
        if(!gardenTools.has(mode)&&!gardenCrops[mode])return null;
        const mine=b=>b&&!b.remote&&(!globalThis.landOwns||globalThis.landOwns(b.x,b.z));
        let first=areaFocus&&earth.bedAt(areaFocus.x,areaFocus.z);
        if(!mine(first)){
            first=null;let best=30*30;
            for(const b of earth.beds.values()){
                if(!mine(b))continue;
                const d=(b.x-p.x)**2+(b.z-p.z)**2;
                if(d<best){best=d;first=b;}
            }
            // Новый огород на траве: смотрим на клетку из меню.
            if(areaFocus&&(!first||mode==='dig'))return {x:areaFocus.x,z:areaFocus.z,span:6};
            if(!first)return null;
        }
        const plot=[first],seen=new Set(plot);
        for(let i=0;i<plot.length&&plot.length<400;i++){
            const b=plot[i];
            for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                const n=earth.bedAt(b.x+dx,b.z+dz);
                if(mine(n)&&!seen.has(n)){seen.add(n);plot.push(n);}
            }
        }
        let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
        for(const b of plot){minX=Math.min(minX,b.x);maxX=Math.max(maxX,b.x);minZ=Math.min(minZ,b.z);maxZ=Math.max(maxZ,b.z);}
        return {x:(minX+maxX)/2,z:(minZ+maxZ)/2,span:Math.max(maxX-minX,maxZ-minZ)+4};
    }
    function startAt(p,tool){
        if(globalThis.WorldWeather?.winter&&tool!=='harvest')return;
        const acts=globalThis.objectActs;
        const point={x:p.x,z:p.z};
        const run=()=>startCell(point,tool);
        if(acts?.schedule)return acts.schedule(queuedGardenLabel(tool),run);
        run();
    }
    function startCell(p,tool){
        if(tool==='dig'&&!earth.family.tools.spade)return;
        selectMode('walk');
        queue=[{...cell(p),tool}];
    }
    // Сделать дело сразу на нескольких грядках (значок над огородом, garden-care.js).
    function runCells(tool,cells){
        const plan=gardenAreaPlan(earth,tool,cells);
        if(!plan.items.length||plan.cost>earth.family.coins)return false;
        const acts=globalThis.objectActs;
        if(acts?.schedule)return acts.schedule(queuedGardenLabel(tool)+' · '+plan.items.length,()=>{
            const fresh=gardenAreaPlan(earth,tool,plan.items);
            if(fresh.items.length&&fresh.cost<=earth.family.coins)startBatch(fresh,tool);
        })!==false;
        startBatch(plan,tool);
        return true;
    }
    // Клетка, с которой начали выделение огорода (меню грядки). Камера стройки
    // летит к огороду, а не к дому (gardenView).
    let areaFocus=null;
    const gardenTools=new Set(['dig','water','harvest','fillBeds']);
    function selectArea(tool,at){
        if(globalThis.WorldWeather?.winter&&tool!=='fillBeds'&&tool!=='harvest'){message('❄️ Земля замерзла. Грядки відпочивають до весни.');return;}
        if(tool==='dig'&&!earth.family.tools.spade)return;
        const required=tool==='dig'?2:gardenCrops[tool]?3:1;
        if(earth.level()<required){message('Доступно с уровня '+required+'.');return;}
        if(selectMode(tool)===false)return;
        byCorners=true;updateCornerButton();
        areaFocus=at?{x:Math.round(at.x),z:Math.round(at.z)}:null;
        message('Протяни палец по участку или коснись двух противоположных углов.');
    }
    return {pickup,chop,craft,get crafting(){return !!job?.craft;},careSpot,runCells,gardenView,useTool,cancelPreview,skipBlocked,resumeWalk:()=>selectMode('walk'),get wrecking(){return mode==='removeRoom'&&!awaitingBuild;},get wallMode(){return Object.hasOwn(wallTools,mode)||(mode==='room'&&!selection&&!roomMove&&!awaitingBuild);},get axeMode(){return mode==='axe';},showPage,closeCatalog,startAt,selectArea,begin,drag,finish,cells,update,interact,cancel,abort,get handles(){return handles;},get selection(){return awaitingBuild?null:wallLine||roomMove||roomRemoval||upstairs||stroke||selection;},get building(){return tools.includes(mode)||mode==='level-land'||!menu.hidden||!!globalThis.buildDocked;},get enabled(){return menu.hidden&&mode!=='walk'&&mode!=='axe';},get working(){return !!(job||queue.length||flying);},get action(){return job?.started?job:null;},get flying(){return flying;}};
}

function restTool(tool,body,pose){
    const y=new THREE.Vector3().fromArray(pose.axis),x=new THREE.Vector3().fromArray(pose.right);
    tool.position.fromArray(pose.origin);body.localToWorld(tool.position);
    tool.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,new THREE.Vector3().crossVectors(x,y)));
    tool.quaternion.premultiply(body.quaternion);
}

// Земля долины целиком пересчитывается после каждой правки (колея затянулась, сосед
// посадил грядку). THREE.computeVertexNormals/computeBoundingSphere читают каждую вершину
// через getX/fromBufferAttribute: на iPhone это сотни миллисекунд (чёрный ящик 23.12,
// «Персонаж и действия» 302 мс). Те же формулы в том же порядке прямо по массивам дают
// побитно те же нормали и границы (tests/land-refresh.test.js).
function attributeView(a){
    if(!a||a.normalized)return null;
    if(a.isInterleavedBufferAttribute)return {array:a.data.array,stride:a.data.stride,offset:a.offset};
    return a.array?{array:a.array,stride:a.itemSize,offset:0}:null;
}
function landVertexNormals(geometry){
    const position=geometry.attributes.position,index=geometry.index;
    if(!position)return;
    let normal=geometry.attributes.normal;
    if(!normal){normal=new THREE.BufferAttribute(new Float32Array(position.count*3),3);geometry.setAttribute('normal',normal);}
    const P=attributeView(position),N=attributeView(normal);
    if(!P||!N||!index||normal.itemSize!==3){geometry.computeVertexNormals();return;}
    const p=P.array,ps=P.stride,po=P.offset,n=N.array,ns=N.stride,no=N.offset,ix=index.array,count=index.count,total=normal.count;
    for(let i=0;i<total;i++){const k=i*ns+no;n[k]=n[k+1]=n[k+2]=0;}
    for(let i=0;i<count;i+=3){
        const a=ix[i],b=ix[i+1],c=ix[i+2];
        const ka=a*ps+po,kb=b*ps+po,kc=c*ps+po;
        const bx=p[kb],by=p[kb+1],bz=p[kb+2];
        const cbx=p[kc]-bx,cby=p[kc+1]-by,cbz=p[kc+2]-bz;
        const abx=p[ka]-bx,aby=p[ka+1]-by,abz=p[ka+2]-bz;
        const x=cby*abz-cbz*aby,y=cbz*abx-cbx*abz,z=cbx*aby-cby*abx;
        // Как в three: сначала читаем все три нормали, потом пишем (вырожденный треугольник).
        const na=a*ns+no,nb=b*ns+no,nc=c*ns+no;
        const ax0=n[na]+x,ay0=n[na+1]+y,az0=n[na+2]+z;
        const bx0=n[nb]+x,by0=n[nb+1]+y,bz0=n[nb+2]+z;
        const cx0=n[nc]+x,cy0=n[nc+1]+y,cz0=n[nc+2]+z;
        n[na]=ax0;n[na+1]=ay0;n[na+2]=az0;
        n[nb]=bx0;n[nb+1]=by0;n[nb+2]=bz0;
        n[nc]=cx0;n[nc+1]=cy0;n[nc+2]=cz0;
    }
    for(let i=0;i<total;i++){
        const k=i*ns+no,x=n[k],y=n[k+1],z=n[k+2];
        const s=1/(Math.sqrt(x*x+y*y+z*z)||1);
        n[k]=x*s;n[k+1]=y*s;n[k+2]=z*s;
    }
    normal.needsUpdate=true;
}
function landBounds(geometry){
    const position=geometry.attributes.position,P=attributeView(position);
    if(!P||geometry.morphAttributes.position){geometry.computeBoundingSphere();geometry.computeBoundingBox();return;}
    const p=P.array,ps=P.stride,po=P.offset,total=position.count;
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    for(let i=0;i<total;i++){
        const k=i*ps+po,x=p[k],y=p[k+1],z=p[k+2];
        x0=Math.min(x0,x);y0=Math.min(y0,y);z0=Math.min(z0,z);
        x1=Math.max(x1,x);y1=Math.max(y1,y);z1=Math.max(z1,z);
    }
    const box=geometry.boundingBox||(geometry.boundingBox=new THREE.Box3());
    box.min.set(x0,y0,z0);box.max.set(x1,y1,z1);
    const sphere=geometry.boundingSphere||(geometry.boundingSphere=new THREE.Sphere());
    const center=box.getCenter(sphere.center);
    let radius=0;
    for(let i=0;i<total;i++){
        const k=i*ps+po,dx=center.x-p[k],dy=center.y-p[k+1],dz=center.z-p[k+2];
        radius=Math.max(radius,dx*dx+dy*dy+dz*dz);
    }
    sphere.radius=Math.sqrt(radius);
}
// Новый список треугольников. Если длина и тип те же, пишем в старый буфер видеокарты
// (без нового выделения). Иначе старые буферы освобождаем (dispose) и ставим новый индекс.
function landIndex(geometry,indices){
    const old=geometry.index;
    let wide=false;for(let i=indices.length-1;i>=0;i--)if(indices[i]>=65535){wide=true;break;}
    if(old&&!old.isInterleavedBufferAttribute&&old.count===indices.length&&(old.array instanceof Uint32Array)===wide&&
        (wide||old.array instanceof Uint16Array)){
        old.array.set(indices);old.needsUpdate=true;return false;
    }
    geometry.dispose();geometry.setIndex(indices);return true;
}
function gardenSoilVisuals(scene,earth,land,pixels,texture,world,ground,undergrowth){
    const clods=createClodVisuals(THREE,scene);
    const toe=new THREE.Vector3(),bowl=new THREE.Vector3(),pinch=new THREE.Vector3();
    const seed=new THREE.Mesh(new THREE.SphereGeometry(1,8,6),new THREE.MeshLambertMaterial({color:0xe8bc68}));
    seed.scale.set(.019,.012,.025);seed.visible=false;scene.add(seed);
    // A radial insert gives the fingers a small hollow to work in. Only this
    // patch changes shape during planting; the surrounding field stays still.
    const count=32,rings=[0,.07,.14,.17,.19,.205],xyz=[],rgb=[],tri=[];
    rings.forEach((r,j)=>{
        for(let i=0;i<count;i++){
            const angle=i*Math.PI*2/count;xyz.push(r*Math.cos(angle),0,r*Math.sin(angle));
            const shade=.75+.1*Math.sin(i*17+j*5);rgb.push(.21*shade,.107*shade,.05*shade);
            if(j>0){
                const a=(j-1)*count+i,b=(j-1)*count+(i+1)%count;
                tri.push(a,b+count,a+count);if(j>1)tri.push(a,b,b+count);
            }
        }
    });
    const geom=new THREE.BufferGeometry(),points=new THREE.Float32BufferAttribute(xyz,3);
    geom.setAttribute('position',points);geom.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));geom.setIndex(tri);
    const pocket=new THREE.Mesh(geom,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1}));
    pocket.frustumCulled=false;pocket.visible=false;scene.add(pocket);
    const baseline=new Float32Array(points.count);
    let revision=-1,lastHole=null,lastTerrain=-1;
    const hidden=new Map(),removed=new THREE.Matrix4().makeScale(0,0,0);
    const patchStarts=new Map();
    const baseCount=land.geometry.attributes.position.count;
    let seenImprint=-1;
    // The green byte reserves 255 for an open planting hole. With no hole,
    // 0..120 describes the shade beneath an occupied bed, zero on bare soil.
    function canopy(b){
        if(!b?.crop||!b.covered)return 0;
        // Тень под всходом маленькая и растёт вместе с растением (шагами, чтобы не слать картинку зря).
        const grown=earth.growth?Math.ceil(earth.growth(b)*8)/8:1;
        return Math.min(120,Math.round(112*(gardenCrops[b.crop].size||.41)*(.15+.85*grown)));
    }
    function shadeBeds(){
        let changedShade=false;
        for(const b of earth.beds.values()){
            const k=4*((b.z-world.z)*world.width+b.x-world.x)+1;
            const value=canopy(b);
            if(pixels[k]!==255&&pixels[k]!==value){pixels[k]=value;changedShade=true;}
            // 255 — рыхлая грядка, 200 — слежалась после урожая (ground-paint.js рисует корочку).
            const loose=b.hard?200:255;
            if(pixels[k-1]&&pixels[k-1]!==loose){pixels[k-1]=loose;changedShade=true;}
        }
        if(changedShade)texture.needsUpdate=true;
    }
    let shadeTick=0;
    function refresh(){
        for(const [key,entries] of undergrowth){
            const [x,z]=key.split(',').map(Number);
            const covered=earth.beds.has(key)||earth.landscape.has(key)||earth.scraped.has(key)||Math.abs(earth.gradeOffset(x,z))>.025;
            if(covered&&!hidden.has(key)){
                const original=[];
                for(const [mesh,index] of entries){
                    const matrix=new THREE.Matrix4();mesh.getMatrixAt(index,matrix);original.push(matrix);
                    mesh.setMatrixAt(index,removed);mesh.instanceMatrix.needsUpdate=true;
                }
                hidden.set(key,original);
            }else if(!covered&&hidden.has(key)){
                entries.forEach(([mesh,index],i)=>{mesh.setMatrixAt(index,hidden.get(key)[i]);mesh.instanceMatrix.needsUpdate=true;});
                hidden.delete(key);
            }
        }
        shadeBeds();
        if(lastTerrain===earth.terrainRevision)return;
        lastTerrain=earth.terrainRevision;
        for(let k=0;k<pixels.length;k+=4)pixels[k]=0;
        for(const b of patchStarts.keys())if(!earth.bedAt(b.x,b.z)){
            pixels[4*((b.z-world.z)*world.width+b.x-world.x)+1]=0;
        }
        for(const b of earth.beds.values()){
            const k=4*((b.z-world.z)*world.width+b.x-world.x);
            pixels[k]=b.hard?200:255;
            pixels[k+2]=Math.round((furrowAngle(b)/(2*Math.PI)+.5)*255);
        }
        const geometry=land.geometry,old=geometry.attributes.position;
        const total=baseCount+earth.beds.size*soilWidth*soilWidth;
        // Буферы видеокарты пересоздаём, только если меняется их размер: иначе после
        // каждой правки вся земля заново выделялась и грузилась в видеокарту.
        let rebuilt=total!==old.count;
        if(rebuilt){
            geometry.dispose();
            const xyz=new Float32Array(total*3),uv=new Float32Array(total*2);
            xyz.set(old.array.subarray(0,baseCount*3));uv.set(geometry.attributes.uv.array.subarray(0,baseCount*2));
            geometry.setAttribute('position',new THREE.BufferAttribute(xyz,3));
            geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
            geometry.setAttribute('soilChurn',soilSurfaceAttribute(THREE,total));
            geometry.deleteAttribute('normal');
        }
        const vertices=geometry.attributes.position;
        let start=baseCount;
        const edited=new Set([...earth.changed,...earth.graded]);
        // Scattered dirt can settle beyond the filled bed's own perimeter.
        for(const k of earth.restoredSoil||[])edited.add(k);
        earth.restoredSoil?.clear();
        // The original terrain predates bed lift on older saves. Re-sample
        // shared corners when a bed appears or disappears, even without edits.
        function touchBed(bed){
            const k=2*((bed.z-world.z)*earth.cols+bed.x-world.x);
            for(let j=0;j<=2;j++)for(let i=0;i<=2;i++)edited.add(k+j*earth.cols+i);
        }
        for(const bed of patchStarts.keys())if(!earth.bedAt(bed.x,bed.z))touchBed(bed);
        patchStarts.clear();
        const patches=new Map();
        for(const bed of earth.beds.values()){
            touchBed(bed);
            patches.set((bed.z-world.z)*(world.width-1)+bed.x-world.x,start);
            patchStarts.set(bed,start);
            for(let j=0;j<=soilSteps;j++)for(let i=0;i<=soilSteps;i++){
                const x=bed.x-.5+i/soilSteps,z=bed.z-.5+j/soilSteps;
                vertices.setXYZ(start,x,ground(x,z)-earth.holeOffset(x,z),z);
                geometry.attributes.soilChurn.setX(start,soilHeight(bed,x,z));
                geometry.attributes.uv.setXY(start,(x-world.x+.5)/(world.width-1),1-(z-world.z+.5)/(world.depth-1));
                start++;
            }
        }
        for(const k of edited){
            const p=earth.coords(k);vertices.setY(k,ground(p.x,p.z)-earth.holeOffset(p.x,p.z));
            // Only machinery exposes strata. Levelling and wheel ruts also
            // change grades, but should not turn a lawn into bare rock.
            const cut=earth.disturb[k]>earth.BARE.paint?Math.max(0,-earth.grades[k]):0;
            const fill=earth.loose[k];
            if(!cut&&fill>.001&&earth.densityOf){
                // Отрицательный Y — покрытие осыпью. Взвешиваем зернистость
                // до интерполяции, чтобы по кромке щебня не возникала полоса песка.
                const weight=Math.min(1,fill/.10);
                const grain=Math.max(0,Math.min(1,(earth.densityOf(k)-1440)/610));
                geometry.attributes.soilChurn.setXY(k,weight*grain,-weight);
            }else{
                // Под осыпью дно остаётся на той же глубине. При смене
                // знака Y на каждом камешке получаются ромбы на склоне.
                geometry.attributes.soilChurn.setXY(k,cut?Math.min(1,fill):0,Math.min(1,cut/8));
            }
        }
        // Only disturbed terrain needs half-metre triangles. Undisturbed meadow
        // keeps its coarse mesh, with a shared midpoint at each refined edge.
        const fine=new Set(),w=world.width-1,h=world.depth-1,stride=earth.cols;
        // Older saves may have beds without half-metre edits. Their local
        // vertices must still be indexed for drawing and ground picking.
        for(const cell of patches.keys())fine.add(cell);
        for(const k of edited){
            const i=Math.floor(k%stride/2),j=Math.floor(Math.floor(k/stride)/2);
            for(let z=Math.max(0,j-1);z<=Math.min(h-1,j+1);z++)
                for(let x=Math.max(0,i-1);x<=Math.min(w-1,i+1);x++)fine.add(z*w+x);
        }
        if(fine.size){
            const indices=[],offsets=new Uint32Array(w*h+1);
            // A single midpoint cannot follow a curved ridge. Use exactly the
            // neighbour's perimeter vertices, in reverse winding. The caller
            // supplies both corners from the refreshed half-metre base grid.
            function border(edge,cell,mid,first,step){
                const patch=patches.get(cell);
                if(patch===undefined){edge.push(mid);return;}
                for(let n=1;n<soilSteps;n++)edge.push(patch+first+n*step);
            }
            for(let j=0;j<h;j++)for(let i=0;i<w;i++){
                const cell=j*w+i,k=(j*stride+i)*2,sw=k+2*stride,se=sw+2,ne=k+2;
                offsets[cell]=indices.length;
                if(world.live&&!world.live[j*world.width+i])continue;   // лес вокруг рисует frontier
                const start=patches.get(cell);
                if(start!==undefined){
                    for(let v=0;v<soilSteps;v++)for(let u=0;u<soilSteps;u++){
                        const a=start+v*soilWidth+u,b=a+1,c=a+soilWidth,d=c+1;
                        if((u<soilSteps/2)===(v<soilSteps/2))indices.push(a,c,d,a,d,b);
                        else indices.push(a,c,b,b,c,d);
                    }
                    continue;
                }
                const full=fine.has(cell);
                const west=full||(i>0&&fine.has(cell-1)),east=full||(i+1<w&&fine.has(cell+1));
                const north=full||fine.has(cell-w),south=full||fine.has(cell+w);
                if(!west&&!east&&!north&&!south){indices.push(k,sw,ne,ne,sw,se);continue;}
                const edge=[k];
                if(west)border(edge,i>0?cell-1:-1,k+stride,soilSteps,soilWidth);
                edge.push(sw);
                if(south)border(edge,cell+w,sw+1,0,1);
                edge.push(se);
                if(east)border(edge,i+1<w?cell+1:-1,ne+stride,soilSteps*soilWidth,-soilWidth);
                edge.push(ne);
                if(north)border(edge,cell-w,k+1,soilWidth*soilWidth-1,-1);
                for(let n=0;n<edge.length;n++)indices.push(k+stride+1,edge[n],edge[(n+1)%edge.length]);
            }
            offsets[w*h]=indices.length;land.userData.cellOffsets=offsets;
            if(landIndex(geometry,indices))rebuilt=true;
        }
        if(!rebuilt&&earth.beds.size)geometry.attributes.uv.needsUpdate=true;
        geometry.attributes.soilChurn.needsUpdate=true;vertices.needsUpdate=true;landVertexNormals(geometry);
        landBounds(geometry);texture.needsUpdate=true;
    }
    function holeSurface(h){
        if(lastHole!==h){
            if(lastHole)pixels[4*((lastHole.z-world.z)*world.width+lastHole.x-world.x)+1]=canopy(earth.bedAt(lastHole.x,lastHole.z));
            if(h){
                pixels[4*((h.z-world.z)*world.width+h.x-world.x)+1]=255;
                pocket.position.set(h.x,0,h.z);
                for(let i=0;i<points.count;i++){
                    const x=h.x+xyz[i*3],z=h.z+xyz[i*3+2];
                    baseline[i]=ground(x,z)-earth.holeOffset(x,z);
                }
            }
            lastHole=h;texture.needsUpdate=true;
        }
        pocket.visible=!!h;if(!h)return;
        for(let i=0;i<points.count;i++)points.setY(i,baseline[i]+earth.holeOffset(h.x+xyz[i*3],h.z+xyz[i*3+2])+.001);
        points.needsUpdate=true;geom.computeVertexNormals();
    }
    return {update(garden,spade,joints){
        const work=garden.action,isDig=work?.kind==='dig';
        if(work){
            spade.localToWorld(toe.set(0,1.04,0));spade.localToWorld(bowl.set(0,.91,.035));
            joints.seedr.getWorldPosition(pinch);
            garden.interact(toe,{x:bowl.x,y:bowl.y,z:bowl.z,quaternion:spade.quaternion.clone()},pinch);
        }
        if(revision!==earth.revision){refresh();revision=earth.revision;}
        else if(++shadeTick>=300){shadeTick=0;shadeBeds();}   // растение подросло — тень под ним тоже
        if(seenImprint!==earth.imprintRevision){
            seenImprint=earth.imprintRevision;
            for(const bed of earth.dirtyPatches){
                const start=patchStarts.get(bed);if(start===undefined)continue;
                const pos=land.geometry.attributes.position,norm=land.geometry.attributes.normal;
                for(let j=0;j<=soilSteps;j++)for(let i=0;i<=soilSteps;i++){
                    const k=start+j*soilWidth+i,x=pos.getX(k),z=pos.getZ(k),step=.03;
                    pos.setY(k,ground(x,z)-earth.holeOffset(x,z));land.geometry.attributes.soilChurn.setX(k,soilHeight(bed,x,z));
                    const dx=ground(x-step,z)-ground(x+step,z),dz=ground(x,z-step)-ground(x,z+step);
                    const length=Math.hypot(dx,2*step,dz);norm.setXYZ(k,dx/length,2*step/length,dz/length);
                }
                pos.needsUpdate=norm.needsUpdate=land.geometry.attributes.soilChurn.needsUpdate=true;
            }
            earth.dirtyPatches.clear();
        }
        holeSurface(earth.hole);
        clods.draw(garden.flying,isDig&&work.volume&&!work.thrown?
            {x:bowl.x,y:bowl.y,z:bowl.z,volume:work.volume,quaternion:spade.quaternion}:null);
        const t=work?work.time/work.duration:0;
        seed.visible=work?.kind==='plant'&&t>.11&&t<.73;
        if(seed.visible){
            seed.position.copy(pinch);
            if(work.seed){
                const start=work.seed.from,age=work.time-work.seed.time,bottom=ground(work.x,work.z)+.012;
                const duration=Math.sqrt(2*Math.max(.008,start.y-bottom)/9.81),u=clamp(age/duration,0,1);
                seed.position.set(start.x+(work.x-start.x)*u,
                    Math.max(Math.min(start.y,bottom),start.y-.5*9.81*age*age),start.z+(work.z-start.z)*u);
            }
        }
    }};
}
