'use strict';
// Пекарня и кафе (walk/venue-kitchen.js): пекарь печёт и кладёт на прилавок, не ходит сквозь
// прилавок, печь и стол; в кафе гость садится и получает кофе; меню пекарни совпадает с ценами.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {THREE:T,context:c}=require('../tools/actor-harness');
c.performance??=performance;c.setTimeout??=setTimeout;
const walk=f=>fs.readFileSync(path.join(__dirname,'../walk',f),'utf8');
vm.runInContext(walk('venue-kitchen.js'),c,{filename:'venue-kitchen.js'});
// План комнаты — та же функция, что у игры (city-venues.js), с поворотом P.rot.
vm.runInContext(walk('city-venues.js'),c,{filename:'city-venues.js'});
const P={rot:(x,z,r)=>[x*Math.cos(r)+z*Math.sin(r),-x*Math.sin(r)+z*Math.cos(r)]};
const bakery={t:'building',s:'bakery',x:37,z:-2.5,r:0,w:6.6,d:7,h:4.4,id:'b'};
const cafe={t:'building',s:'cafe',x:82,z:-3,r:0,w:10,d:8,h:4.6,id:'c'};
async function open(o){
    const plan=c.cityVenuePlan(o,P),inside=new T.Group();
    const crew=c.VenueCrew[o.s](T,{inside,plan,item:o,shared:new Set(),details:null,mobile:false});
    return {plan,inside,crew};
}
const wait=async f=>{for(let i=0;i<400&&!f();i++)await new Promise(r=>setTimeout(r,25));};
const local=(o,v)=>({x:v.x,z:v.z});

test('Печь и стол пекарни — твёрдые и не залезают на прилавок и полки',()=>{
    const plan=c.cityVenuePlan(bakery,P);
    const counter=plan.props[0];
    const solids=plan.obstacles.slice(-2);
    assert.equal(plan.obstacles.filter(o=>o.id==='b').length>=2,true);
    for(const s of solids){
        const u=s.x-bakery.x,v=s.z-bakery.z;
        assert.ok(Math.abs(u)+s.hw<=bakery.w/2-.2,'в стене '+u);
        // Не пересекает прилавок
        assert.ok(Math.abs(u)-s.hw>=counter.w/2-.01||Math.abs(v-counter.z)-s.hd>=counter.d/2,'на прилавке '+u+','+v);
        // Не пересекает задние полки
        for(const a of plan.props.filter(a=>a.model==='wooden_display_shelves_01'))
            assert.ok(Math.abs(u-a.x)>=s.hw+a.w/2-.01||Math.abs(v-a.z)>=s.hd+a.d/2-.01,'в полке '+u);
    }
});

test('Пекарь месит, печёт, кладёт хлеб на прилавок и не ходит сквозь мебель',async()=>{
    const {plan,crew}=await open(bakery);
    await wait(()=>crew.state.baker);
    assert.ok(crew.state.baker,'пекарь загрузился');
    const counter=plan.props[0],Z=bakery.d/2;
    let oven=false,cooked=0;
    const solids=plan.obstacles.slice(-2).map(s=>({u:s.x-bakery.x,v:s.z-bakery.z,hw:s.hw,hd:s.hd}));
    for(let t=0;t<90;t+=1/20){
        crew.update(1/20,0,2.6);
        if(t%3<1/20)await new Promise(r=>setTimeout(r,1));   // догрузить хлеб (асинхронно)
        const st=crew.state;oven||=st.oven;cooked=Math.max(cooked,st.fresh);
        for(const w of crew.people){
            const u=w.x,v=w.z;
            assert.ok(!(Math.abs(u)<counter.w/2+.12&&Math.abs(v-counter.z)<counter.d/2+.12),`в прилавке ${u.toFixed(2)},${v.toFixed(2)}`);
            for(const s of solids)assert.ok(!(Math.abs(u-s.u)<s.hw+.1&&Math.abs(v-s.v)<s.hd+.1),`в печи/столе ${u.toFixed(2)},${v.toFixed(2)}`);
            assert.ok(Math.abs(u)<bakery.w/2-.2&&v<Z+.5&&v>-Z+.2,`в стене ${u},${v}`);
        }
    }
    assert.ok(oven,'хлеб побывал в печи');
    assert.ok(cooked>=1,'на прилавке появилась выпечка');
});

test('Кафе: гость садится, официант приносит кофе',async()=>{
    const {crew}=await open(cafe);
    await wait(()=>crew.state.barista);
    let seated=false,cup=false;
    for(let t=0;t<60;t+=1/20){
        crew.update(1/20,-3,2.5);
        if(t%2<1/20)await new Promise(r=>setTimeout(r,1));
        seated||=crew.state.guest;cup||=crew.state.cup;
    }
    assert.ok(seated,'гость сел');
    assert.ok(cup,'кофе на столике');
});

test('Меню пекарни: пять блюд, у каждого рецепт из местных продуктов и картинка',()=>{
    const earth=walk('earth.js');
    const meals=/bakery:\[(\{name:[^\]]*)\]/.exec(earth)[1].match(/name:'/g).length;
    const recipes=/bakery:\[(\{wheat[^\]]*)\]/.exec(earth)[1].match(/\{/g).length;
    assert.equal(meals,5);assert.equal(recipes,5);
    assert.equal(JSON.stringify(c.VenueKitchen.bakeryMenu.map(m=>m[1])),'[0,1,2,3,4]');
    for(const id of new Set([...c.VenueKitchen.bakeryMenu.map(m=>m[0]),...c.VenueKitchen.bakes.map(b=>b[0]),'coffee']))
        assert.ok(fs.existsSync(path.join(__dirname,'../walk/icons/food',id+'.webp')),'нет картинки '+id);
});
