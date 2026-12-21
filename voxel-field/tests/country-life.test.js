'use strict';
// Хутор за городом (walk/country-life.js): расписание жителей, путь трактора, место на карте.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
function load(){
    const ctx=vm.createContext({console,Math,Object,Array,Number,String,JSON});
    vm.runInContext(fs.readFileSync(path.join(ROOT,'walk/city-roads.js'),'utf8').replace(/^const (cityDirtRoads|cityRoads)\b/mg,'var $1'),ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT,'walk/town-brain.js'),'utf8'),ctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT,'walk/country-life.js'),'utf8')+';this.CountryLife=CountryLife;this.countryFarm=countryFarm;this.countryFarmClear=countryFarmClear;',ctx);
    return ctx;
}
const piers=[{x0:-3.4,z:45,dir:1,end:{x:2.1,z:45},deck:4.73},{x0:12.1,z:75,dir:-1,end:{x:6.6,z:75},deck:4.73},{x0:-6.15,z:105,dir:1,end:{x:-.65,z:105},deck:4.73}];

test('Жители успевают дойти до следующего дела, без прыжков',()=>{
    const {CountryLife}=load(),roles=CountryLife.build(piers);
    for(const r of roles)r.agenda.forEach((e,i)=>{
        const next=r.agenda[i+1];
        if(next)assert.ok(e.arrive<=next.at,`${r.id}: ${e.where} в ${e.at} приходит в ${e.arrive.toFixed(1)}, а дальше дело в ${next.at}`);
    });
    // Позиция меняется плавно: за 0,1 минуты (0,15 с) не больше 0,5 м.
    for(const r of roles){
        let prev=null;
        for(let m=0;m<1440;m+=.1){
            const s=CountryLife.sample(r,m);
            if(prev&&!prev.hidden&&!s.hidden&&!s.driving&&!prev.driving)
                assert.ok(Math.hypot(s.x-prev.x,s.z-prev.z)<.5,`${r.id} прыгает в минуту ${m.toFixed(1)}`);
            prev=s;
        }
    }
});

test('Трактор ездит по полю и двору, к вечеру стоит на стоянке',()=>{
    const {CountryLife,countryFarm:F}=load();
    const inside=(p,r,pad)=>p.x>r.x0-pad&&p.x<r.x1+pad&&p.z>r.z0-pad&&p.z<r.z1+pad;
    for(let m=0;m<1440;m+=.25){
        const t=CountryLife.tractor(m);
        assert.ok(inside(t,F.field,.5)||inside(t,F.yard,.5),`трактор вне поля в минуту ${m}: ${t.x.toFixed(1)},${t.z.toFixed(1)}`);
    }
    for(const d of CountryLife.drives){
        const end=CountryLife.tractor(d.end-1);
        assert.ok(Math.hypot(end.x-F.park.x,end.z-F.park.z)<.3,'к концу смены трактор вернулся на стоянку');
    }
    // Утром полосы пашни появляются по очереди и к концу вспашки готовы все.
    const before=CountryLife.furrows(400),mid=CountryLife.furrows(480),after=CountryLife.furrows(600);
    assert.ok(before.every(v=>v===0));
    assert.ok(mid.some(v=>v>0)&&mid.some(v=>v<1));
    assert.ok(after.every(v=>v===1));
});

test('Хутор не на дороге, не на стоянке внедорожников и не на участках игроков',()=>{
    const {countryFarm:F,countryFarmClear,cityDirtRoads}=load();
    for(const r of [F.field,F.yard]){
        for(const road of cityDirtRoads)for(const [x,z,,] of road.pts){
            const dx=Math.max(r.x0-x,0,x-r.x1),dz=Math.max(r.z0-z,0,z-r.z1);
            assert.ok(Math.hypot(dx,dz)>3,`дорога ${road.to} проходит по хутору у ${x},${z}`);
        }
        // Внедорожники у «Сельхозтехники» (street-cars.js) стоят на x = −25…−27, z = −18…−3.
        assert.ok(r.x1<-28.5||r.z1<-21,'двор не заезжает на стоянку внедорожников');
        assert.ok(r.z1<19,'долина участков игроков начинается с z = 19');
    }
    assert.ok(countryFarmClear(-42,-21));
    assert.ok(countryFarmClear(-40,-35));
    assert.ok(!countryFarmClear(-10,0));
});

test('Помощь: у каждого жителя есть значок и награда',()=>{
    const src=fs.readFileSync(path.join(ROOT,'walk/country-life.js'),'utf8');
    for(const art of ['seeds','tools','fish','egg','coins','cheer','spade','food'])
        assert.ok(fs.existsSync(path.join(ROOT,'ui/toys',art+'.webp')),art);
    assert.match(src,/earth\?\.receive\?\.\('egg'/);
    assert.match(src,/earth\?\.pay\?\.\(-/);
});

test('Хутор живёт в общем расписании города: жители записаны в TownBrain',()=>{
    const ctx=load(),{CountryLife}=ctx,roles=CountryLife.build(piers);
    const brain=vm.runInContext('TownBrain',ctx);
    for(const r of roles){
        assert.ok(brain.get('country.'+r.id),r.id);
        // В 8:00 Степан на тракторе, Петрович на мостках: и мозг, и хутор видят одно место.
        const b=brain.sample('country.'+r.id,480),s=CountryLife.sample(r,480);
        if(!s.driving)assert.ok(Math.hypot(b.x-s.x,b.z-s.z)<1e-6,r.id);
    }
    assert.equal(CountryLife.sample(roles.find(r=>r.id==='petrovich'),480).job,'fish');
});
