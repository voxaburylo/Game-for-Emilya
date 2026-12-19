'use strict';
// Плавный поворот героя и зверей (19.12.2026). Раньше угол менялся с постоянной
// скоростью: в первый и последний кадр поворота скорость прыгала 0 ↔ максимум,
// и всё тело «щёлкало». Проверяем: разгон без скачка, цель без перелёта.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const c=vm.createContext({Math,console});
const walk=fs.readFileSync(path.join(__dirname,'../walk/walk.js'),'utf8');
vm.runInContext('const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));'+walk.slice(walk.indexOf('function heroTurn()'),walk.indexOf('function typingInControl')),c);
const wild=fs.readFileSync(path.join(__dirname,'../walk/wildlife.js'),'utf8');
vm.runInContext(wild.slice(wild.indexOf('function easeYaw('),wild.indexOf('function supportAnimal(')),c);

function trace(step,target,dt,frames){
    let a=0,prev=0;const rates=[],angles=[];
    for(let i=0;i<frames;i++){const n=step(a,target,dt);rates.push((n-a)/dt);angles.push(n);a=n;}
    return {rates,angles};
}
for(const fps of [60,30,15]){
    test(`Герой: поворот на 90° и 180° без щелчка (${fps} к/с)`,()=>{
        for(const target of [Math.PI/2,Math.PI-.01,-Math.PI/2]){
            const turn=c.heroTurn(),dt=1/fps;
            const {rates,angles}=trace((a,t,d)=>turn.step(a,t,d),target,dt,Math.round(fps*1.2));
            // Разгон не больше 160 рад/с²: до 9 рад/с за 3–4 кадра (раньше за один).
            // Кадр прихода в цель (дальше угол стоит) не считаем: там скорость уже мала.
            let prev=0;rates.forEach((r,i)=>{
                const arrived=Math.abs(angles[i]-target)<1e-9;
                if(!arrived)assert.ok(Math.abs(r-prev)<=160*dt+1e-9,`скачок ${r-prev}`);
                else if(i&&Math.abs(angles[i-1]-target)>1e-9)assert.ok(Math.abs(r)<4.5,`последний кадр ${r} (раньше 9)`);
                prev=r;});
            assert.ok(Math.max(...rates.map(Math.abs))<=9+1e-9,'не быстрее прежних 9 рад/с');
            // Доходит до цели и не перелетает её.
            for(const a of angles)assert.ok(Math.sign(target)*(a-target)<=1e-9,'перелёт');
            assert.ok(Math.abs(angles.at(-1)-target)<.01,`не дошёл: ${angles.at(-1)} из ${target}`);
        }
    });
}
test('Герой: поворот на 90° занимает не дольше 0,4 с',()=>{
    const turn=c.heroTurn(),dt=1/60;let a=0,t=0;
    while(Math.abs(a-Math.PI/2)>.03&&t<2){a=turn.step(a,Math.PI/2,dt);t+=dt;}
    assert.ok(t<.4,`поворот ${t.toFixed(2)} с`);
});
test('Зверь: поворот разгоняется плавно и не перелетает цель',()=>{
    for(const max of [1.8,3.9]){
        const a={yaw:0},dt=1/60;let prev=0,yaw=0;
        for(let i=0;i<180;i++){
            const d=c.easeYaw(a,1.5-yaw,max,dt);yaw+=d;
            assert.ok(Math.abs(d/dt-prev)<=max*8*dt+1e-9,'скачок скорости поворота');
            assert.ok(yaw<=1.5+1e-9,'перелёт');prev=d/dt;
        }
        assert.ok(Math.abs(yaw-1.5)<.01,'дошёл до цели');
    }
});
