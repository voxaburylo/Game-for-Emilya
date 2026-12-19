'use strict';
// Следы колёс затягиваются со временем (frontier ruts.heal, earth.healRuts).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {load}=require('../tools/harness');
const {field}=load();
const ruts=field.ruts;
// Точка за краем долины, где можно оставить колею.
function spot(){
    for(let x=-300;x<300;x+=7)for(let z=-300;z<300;z+=7){
        if(field.home(x,z)||!field.within(x,z))continue;
        const before=ruts.rutAt(x,z);
        if(ruts.press(x,z,.05,.07,()=>true)>0){ruts.commit();if(ruts.rutAt(x,z)>before)return {x,z};}
    }
    throw new Error('нет места для колеи');
}
test('Колея за краем долины исчезает ровно за одни игровые сутки',()=>{
    const {x,z}=spot();
    const deep=ruts.rutAt(x,z);
    assert.ok(deep>0);
    const t0=1000;
    assert.equal(ruts.heal(t0),false,'в первый раз только запоминаем время');
    const v=ruts.version;
    assert.equal(ruts.heal(t0+720),true);
    assert.ok(ruts.version>v,'земля должна перерисоваться');
    assert.ok(Math.abs(ruts.rutAt(x,z)-deep/2)<1e-6,'через полсуток — половина глубины');
    ruts.heal(t0+1440);
    assert.equal(ruts.rutAt(x,z),0);
    assert.equal(ruts.pack().length,0,'заросшие следы не хранятся');
    assert.equal(ruts.heal(t0+1500),false,'нечего затягивать — ничего не пересчитываем');
});
test('Время следа сохраняется: после загрузки колея не начинает зарастать заново',()=>{
    const {x,z}=spot();
    const deep=ruts.rutAt(x,z);
    ruts.heal(5000);ruts.heal(5000+360);
    const saved=ruts.pack();
    assert.ok(saved.some(r=>r.length===4),'в сохранении есть время');
    ruts.restore(saved,[]);
    ruts.heal(5000+1440);
    assert.equal(ruts.rutAt(x,z),0,'через сутки после следа его нет и после загрузки');
    assert.ok(deep>0);
});
