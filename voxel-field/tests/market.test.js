'use strict';
// Городской рынок (walk/market.js): каждый день другой, монет не платит никогда, накрутить на нём нельзя,
// проходы между прилавками свободны, покупка сохраняется вместе с аккаунтом.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const read=f=>fs.readFileSync(path.join(WALK,f),'utf8');
const seasons=['spring','summer','autumn','winter'];

function setup(coins=1000){
    const {ctx,world}=load(),values=new Map();
    let full=false;
    ctx.localStorage={getItem:k=>values.get(k)??null,setItem(k,v){if(full&&k.includes('market'))throw Error('нет места');values.set(k,v);}};
    for(const f of ['prices','turned-soil','earth','property','market'])vm.runInContext(read(f+'.js'),ctx,{filename:f+'.js'});
    const earth=ctx.walkEarth=ctx.forestEarth(world);earth.family.coins=coins;
    return {ctx,earth,values,M:ctx.CityMarket,D:ctx.MarketDays,hero:Object.keys(earth.family.satiety)[0],break:v=>{full=v;},run:c=>vm.runInContext(c,ctx)};
}

test('За 12 дней подряд гость привозит все 12 редких вещей, «завтра» не обманывает',()=>{
    const {D}=setup();
    const seen=new Set();
    for(let day=20800;day<20812;day++){
        const p=D.plan(day,'summer');seen.add(p.rare.id);
        assert.equal(p.tomorrow.id,D.plan(day+1,'summer').rare.id);
    }
    assert.equal(seen.size,12);
    assert.equal(D.rares.length,12);
});

test('План дня один и тот же весь день, а соседние дни отличаются',()=>{
    const {D}=setup();
    for(const s of seasons){
        assert.equal(JSON.stringify(D.plan(20810,s)),JSON.stringify(D.plan(20810,s)));
        for(let day=20800;day<20840;day++){
            const p=D.plan(day,s),kinds=p.stalls.map(x=>x.kind);
            assert.equal(p.stalls.length,p.fair?8:6);
            assert.equal(new Set(kinds).size,kinds.length,'прилавки не повторяются');
            assert.equal(p.stalls.filter(x=>x.taste).length,1,'проба ровно на одном прилавке');
            for(const k of ['fruit','veg','bakery'])assert.ok(kinds.includes(k));
            if(s==='winter'){assert.ok(p.fair);assert.ok(kinds.includes('tea'),'зимой есть горячий чай');}
            assert.notEqual(JSON.stringify(p.stalls),JSON.stringify(D.plan(day+1,s).stalls));
        }
    }
});

test('Все вещи, картинки и модели рынка есть на месте',()=>{
    const {D,run}=setup(),catalog=JSON.parse(read('furniture/catalog.json')),crops=run('gardenCrops'),food=run('foodStock');
    for(const id of [...D.rares.map(r=>r.id),...Object.keys(D.crafts)]){
        assert.ok(catalog.find(c=>c.id===id&&c.market),'нет в каталоге: '+id);
        assert.ok(fs.existsSync(path.join(WALK,'furniture',id,id+'.glb')),id);
        assert.ok(fs.existsSync(path.join(WALK,'icons/furniture',id+'.webp')),id);
    }
    for(const t of D.treats)assert.ok(fs.existsSync(path.join(WALK,t.img)),t.img);
    for(const k of Object.values(D.kinds)){
        assert.ok(fs.existsSync(path.join(WALK,k.pic)),k.pic);
        for(const t of k.treats||[])assert.ok(D.treats.some(x=>x.id===t),t);
    }
    for(const list of Object.values(D.seasonCrops))for(const id of list){assert.ok(crops[id],id);assert.ok(fs.existsSync(path.join(WALK,'models/harvest-'+id+'.png')),id);}
    for(const list of Object.values(D.wants))for(const id of list){assert.ok(food[id],id);if(id!=='egg')assert.ok(fs.existsSync(path.join(WALK,'models/harvest-'+id+'.png')),id);}
});

test('Перепродать овощи с рынка с выгодой нельзя: ни в городе, ни в своей лавке, ни блюдом',()=>{
    const {D,run}=setup(),food=run('foodStock'),recipes=run('kitchenRecipes');
    // Самая высокая цена: товар дня ×1,5, навык «Торговля» ×1,25, доплата города за нехватку ×1,25.
    const eco=Number(/hotBonus:([\d.]+)/.exec(read('economy.js'))[1]);
    const trade=1+Number(/bonus:t=>1\+\.25\*t/.test(read('skills.js'))?.25:NaN);
    // Своя лавка: лучшая наценка × лучшее место × лучший уровень × нехватка.
    const land=read('land.js'),top=(re)=>Math.max(...[...land.matchAll(re)].map(m=>Number(m[1])));
    const shop=top(/markup:([\d.]+)/g)*Math.max(1.3,1.25)*top(/speed:[\d.]+,price:([\d.]+)/g)*1.1;
    const most=Math.max(eco*trade*1.25,shop);
    assert.ok(most>2&&most<4,'множитель '+most);
    const sold=new Set(Object.values(D.seasonCrops).flat());
    for(const id of sold)assert.ok(D.cropPrice(food[id].sale)>Math.ceil(food[id].sale*most)+1,id);
    // Блюдо, где хотя бы один овощ куплен на рынке: покупной овощ стоит дороже, чем прибавка от всего блюда сверх его остальных частей.
    for(const [id,r] of Object.entries(recipes)){
        const parts=Object.entries(r.ingredients);
        if(!parts.every(([i])=>sold.has(i)))continue;
        const cost=parts.reduce((s,[i,n])=>s+n*D.cropPrice(food[i].sale),0);
        assert.ok(cost>Math.ceil(r.sale*most),id+' '+cost);
    }
});

test('Никакое действие на рынке не прибавляет монет',()=>{
    const {D,M,earth,hero,run}=setup();
    earth.family.satiety[hero]=10;
    let had=earth.family.coins;
    const check=what=>{assert.ok(earth.family.coins<=had,what);had=earth.family.coins;};
    for(let day=20800;day<20812;day++){
        const p=D.plan(day,'summer');
        M.taste(hero,day);check('проба');
        for(const s of p.stalls){
            for(const t of s.treats){M.eat(t,hero);check(t);}
            for(const c of s.crops){M.buyCrop(c);check(c);}
            for(const c of s.crafts){M.buyItem(c,D.crafts[c].price);check(c);}
        }
        earth.receive(p.rare.want,8);
        M.swap(p.rare);check('обмен');
        M.buyItem(p.rare.id,p.rare.price);check('вещь');
    }
    // Купленная вещь дома бесплатна, значит и вернуть за неё монеты нельзя.
    assert.match(read('furniture.js'),/it\?\.market\)return 0/);
    assert.ok(run('CityMarket').list.length>8);
});

test('Покупка: вещь одна, монеты уходят один раз, без места в памяти деньги возвращаются',()=>{
    const s=setup(200);
    assert.equal(s.M.buyItem('garden_gnome',90),true);
    assert.equal(s.earth.family.coins,110);
    assert.equal(s.M.buyItem('garden_gnome',90),false,'второй раз не продают');
    assert.equal(s.M.buyItem('treasure_chest',200),false,'не хватает монет');
    assert.equal(s.M.buyItem('Sofa_01',5),false,'чужая вещь');
    assert.equal(s.earth.family.coins,110);
    s.break(true);
    assert.equal(s.M.buyItem('lambis_shell',60),false);
    assert.equal(s.earth.family.coins,110);
    assert.equal(s.M.owned('lambis_shell'),false);
    s.break(false);
    s.M.reload();
    assert.deepEqual([...s.M.list],['garden_gnome'],'после перезагрузки вещь на месте');
});

test('Обмен: берут ровно сколько просили, при нехватке и ошибке ничего не пропадает',()=>{
    const s=setup(),rare={...s.D.plan(20800,'summer').rare,want:'egg'},{n}=s.M.swapNeed(rare);
    assert.ok(n>=3&&n<=8);
    s.earth.receive('egg',n-1);
    assert.equal(s.M.swap(rare),false);
    assert.equal(s.earth.quantity('egg'),n-1);
    s.earth.receive('egg',3);
    s.break(true);
    assert.equal(s.M.swap(rare),false);
    assert.equal(s.earth.quantity('egg'),n+2,'яйца вернулись');
    s.break(false);
    assert.equal(s.M.swap(rare),true);
    assert.equal(s.earth.quantity('egg'),2);
    assert.equal(s.earth.family.coins,1000);
});

test('Проба бесплатная и только раз в день; битое сохранение рынок не ломает',()=>{
    const s=setup();
    assert.equal(s.M.taste(s.hero,20800),true);
    assert.equal(s.M.taste(s.hero,20800),false);
    assert.equal(s.M.taste(s.hero,20801),true);
    assert.equal(s.earth.family.coins,1000);
    for(const bad of ['{','null','{"owned":5}','{"owned":["x","chess_set","chess_set"],"taste":"a"}']){
        s.values.set(s.M.KEY,bad);s.M.reload();
        assert.ok(s.M.list.length<=1);
    }
    assert.deepEqual([...s.M.list],['chess_set']);
});

test('К каждому прилавку и к гостю можно пройти от входа, вход свободен',()=>{
    const {ctx}=setup(),M=ctx.MarketMap,gate={x:0,z:9};
    assert.ok(M.clear({x:0,z:10},{x:0,z:6}),'вход');
    for(const s of M.slots)for(const side of [-1,0,1]){
        const to=M.front(s,side),way=M.path(gate,to);
        assert.ok(way.length,'нет пути '+JSON.stringify(to));
        let at=gate;
        for(const p of way){assert.ok(M.clear(at,p),'сквозь прилавок');at=p;}
    }
    // Всё стоит внутри участка 26 × 18.
    for(const o of M.solids()){assert.ok(Math.abs(o.x)+(o.hw??o.r)<=13);assert.ok(Math.abs(o.z)+(o.hd??o.r)<=9);}
});

test('Страница рынка в альбоме: 12 редких вещей, картинки и подарок существуют, находка попадает в альбом',()=>{
    const s=setup(),page=s.D.page,catalog=JSON.parse(read('furniture/catalog.json')),seen=[];
    assert.deepEqual([...page.items],[...s.D.rares.map(r=>r.id)]);
    for(const id of page.items)assert.ok(fs.existsSync(path.join(WALK,page.art(id))),id);
    assert.ok(fs.existsSync(path.join(WALK,page.pic)));
    assert.ok(catalog.some(c=>c.id===page.gift&&!c.market),'подарок — обычная мебель');
    assert.ok(fs.existsSync(path.join(WALK,page.art(page.gift))));
    s.ctx.findAlbum={collect:(p,id)=>seen.push(p+':'+id)};
    s.M.buyItem('chess_set',100);s.M.buyItem('jug_01',25);
    assert.deepEqual(seen,['market:chess_set'],'обычный кувшин в альбом не идёт');
});

// 22.12: рынок снимал свою группу с участка раньше, чем city-parts.js успевал её освободить,
// и каждый приход в центр оставлял в видеокарте около 10 МБ.
test('Герой ушёл с рынка: все сетки и картинки рынка освобождаются',()=>{
    const {ctx}=setup(),three=require('../walk/three.min.js');
    const THREE={...three,TextureLoader:class{load(){return new three.Texture();}}};
    // Рисование надписей на холсте и значки на экране здесь не важны.
    const any=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:any(),set:()=>true,apply:()=>any()});
    ctx.THREE=THREE;ctx.Image=class{};ctx.document={createElement:()=>any(),createElementNS:()=>any(),querySelector:()=>null,getElementById:()=>null,body:any(),head:any()};
    for(const f of ['venue-goods','city-parts'])vm.runInContext(read(f+'.js'),ctx,{filename:f+'.js'});
    vm.runInContext(`CityParts.add('market',kit=>createCityMarket(kit.THREE,kit));globalThis.makeParts=createCityParts;`,ctx);
    const scene=new THREE.Scene(),lot={x:92,z:84,w:26,d:18,r:Math.PI};
    const parts=ctx.makeParts(THREE,{scene,mobile:true,shared:new Set(),lots:{market:lot},ground:()=>0});
    parts.update(1,{x:92,z:84});
    const own=new Set();
    scene.traverse(o=>{
        if(o.geometry)own.add(o.geometry);
        for(const m of [o.material].flat())if(m){own.add(m);for(const v of Object.values(m))if(v?.isTexture)own.add(v);}
    });
    assert.ok(own.size>20,'рынок построен: '+own.size);
    const left=new Set(own);for(const x of own)x.addEventListener('dispose',()=>left.delete(x));
    parts.update(1,{x:400,z:84});
    assert.equal(scene.children.length,0);
    assert.deepEqual([...left].map(x=>x.type||x.name||'картинка'),[]);
});
