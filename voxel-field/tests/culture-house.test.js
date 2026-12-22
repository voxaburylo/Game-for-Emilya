'use strict';
// Дом культуры (walk/culture-games.js, culture-house.js): программа по дням, награда один раз в день,
// пропущенный день ничего не отнимает, раскраски замкнуты, ко всем занятиям можно дойти от двери.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const WALK=path.join(__dirname,'../walk'),walk=f=>fs.readFileSync(path.join(WALK,f),'utf8');
function game(){
    const data={},paid=[];
    const c={console,Math,JSON,Date,setTimeout,clearTimeout,localStorage:{getItem:k=>data[k]??null,setItem:(k,v)=>{data[k]=String(v);}},
        walkEarth:{pay:n=>{paid.push(-n);return true;}},GameBalance:{jobs:{culture:10}}};
    vm.createContext(c);
    for(const f of ['culture-games.js','culture-house.js'])vm.runInContext(walk(f),c,{filename:f});
    return {G:c.CultureGames,H:c.CultureHouse,c,data,paid};
}
const day=(n,h=12)=>new Date(2026,11,20+n,h);   // 20.12.2026 — воскресенье
const P={rot:(x,z,r)=>[x*Math.cos(r)+z*Math.sin(r),-x*Math.sin(r)+z*Math.cos(r)]};
const item={t:'building',s:'culture',id:'culture',x:124.5,z:-10,r:0,w:18,d:14,h:6.4};

test('Каждый день недели — другое представление, раскраска и картинки',()=>{
    const {G}=game(),week=[0,1,2,3,4,5,6].map(n=>G.programme(day(n)));
    assert.equal(new Set(week.map(p=>p.show.id)).size,7);
    assert.equal(new Set(week.map(p=>p.template)).size,7);
    for(let i=0;i<7;i++){
        assert.equal(new Set(week[i].pairs).size,6);
        if(i)assert.notDeepEqual([...week[i].pairs].sort(),[...week[i-1].pairs].sort());
    }
    assert.equal(G.programme(day(1,8)).key,G.programme(day(1,22)).key);
});

test('Награда — один раз в день за занятие, кубок за восемь отметок, пропуск ничего не отнимает',()=>{
    const {G,paid}=game();
    assert.equal(G.finish('club',day(0)).coins,10);
    assert.equal(G.finish('club',day(0,20)).coins,0);
    assert.equal(G.finish('нет такого',day(0)).coins,0);
    for(const id of ['cinema','stage','play'])G.finish(id,day(0));
    assert.equal(paid.length,4);assert.equal(G.cups(G.load()),0);
    // Две недели не играл: отметки на месте.
    let cup=false;for(const id of G.ACTS)cup=G.finish(id,day(14)).cup||cup;
    assert.ok(cup);assert.equal(G.cups(G.load()),1);
    assert.equal(G.load().days,2);
});

test('Испорченная память не ломает вход',()=>{
    for(const bad of ['{','null','[]','{"art":5,"done":null}']){
        const {G,data}=game();data[G.KEY]=bad;
        assert.equal(G.visit(day(0)).days,1);assert.equal(G.finish('play',day(0)).coins,10);
    }
});

test('Заливка не вытекает за контур и её можно перекрасить',()=>{
    const {G}=game(),n=20,px=new Uint8ClampedArray(n*n*4).fill(255);
    for(let i=5;i<15;i++)for(const [x,y] of [[i,5],[i,14],[5,i],[14,i]])px.fill(0,(y*n+x)*4,(y*n+x)*4+3);
    assert.equal(G.flood(px,n,10,10,[200,60,60]),64);
    assert.equal(G.flood(px,n,10,10,[60,160,80]),64);
    assert.equal(G.flood(px,n,5,5,[1,2,3]),0);
    assert.equal(G.flood(px,n,0,0,[200,200,60]),n*n-100);
    for(const k of G.colors){const s=[1,3,5].reduce((a,i)=>a+parseInt(k.slice(i,i+2),16),0);assert.ok(s>250,k+' темнее контура');}
});

test('Картинки и мультфильмы на месте',()=>{
    const {G}=game(),has=src=>assert.ok(fs.existsSync(path.join(WALK,src)),src);
    for(const s of G.shows){has(s.icon);assert.ok(s.people.length===3&&s.tune.length>8);}
    for(const id of G.ACTS){has(G.icons[id]);assert.ok(G.names[id]);}
    for(const f of G.films){has(f.src);has(f.poster);}
    for(let n=0;n<20;n++)for(const p of G.programme(day(n)).pairs)has('../ui/toys/'+p+'.webp');
    for(const f of ['props.glb','velvet.webp','icons/cup.webp'])has('culture/'+f);
});

test('От двери можно дойти до каждого занятия, на сцену — по ступенькам',()=>{
    const {H,c}=game();vm.runInContext(walk('city-details.js').split('function createCityDetails')[0]+walk('city-venues.js'),c);
    const plan=c.cityVenuePlan(item,P);assert.ok(plan.culture);
    const R=.28,step=.1,free=(u,v)=>plan.obstacles.every(o=>{
        const x=o.x-item.x,z=o.z-item.z;
        return o.r!=null&&o.hw==null?Math.hypot(u-x,v-z)>=o.r+R:Math.max(Math.abs(u-x)-o.hw,0)**2+Math.max(Math.abs(v-z)-o.hd,0)**2>=R*R;
    });
    const key=(i,j)=>i+','+j,seen=new Set([key(0,75)]),queue=[[0,75]];
    assert.ok(free(0,7.5),'дверь закрыта');
    while(queue.length){
        const [i,j]=queue.pop();
        for(const [a,b] of [[i+1,j],[i-1,j],[i,j+1],[i,j-1]]){
            const u=a*step,v=b*step;if(Math.abs(u)>9||v<-7||v>8||seen.has(key(a,b))||!free(u,v))continue;
            // Подъём не выше ступеньки.
            if(Math.abs(H.lift(u,v)-H.lift(i*step,j*step))>.2)continue;
            seen.add(key(a,b));queue.push([a,b]);
        }
    }
    for(const [id,s] of Object.entries(H.spots)){
        const p=s.from||s;assert.ok(seen.has(key(Math.round(p.x/step),Math.round(p.z/step))),'не дойти: '+id);
    }
    assert.equal(H.lift(0,-5),.5);assert.equal(H.lift(0,2),0);
    assert.ok(seen.has(key(70,-35)),'не зайти к шарикам');
});

test('На сцене видно, чья очередь: ухо — показ, ладонь — твой ход; ранние нажатия не пропадают молча',()=>{
    const src=walk('culture-games.js');
    assert.match(src,/icons\/pics\/\$\{mine\?'hands':'ear'\}\.webp/);
    for(const f of ['hands','ear'])assert.ok(fs.existsSync(path.join(WALK,'icons/pics/'+f+'.webp')));
    assert.match(src,/listen=false;whose\(false\)/);assert.match(src,/listen=true;whose\(true\)/);
    assert.match(src,/if\(!listen\)\{turn\.classList/);
});
