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
test('Колея мелеет по 2 мм и совсем исчезает, а земля возвращается',()=>{
    const {x,z}=spot();
    const deep=ruts.rutAt(x,z);
    assert.ok(deep>0);
    const v=ruts.version;
    assert.equal(ruts.heal(.002),true);
    assert.ok(ruts.version>v,'земля должна перерисоваться');
    assert.ok(Math.abs(ruts.rutAt(x,z)-(deep-.002))<1e-9);
    for(let i=0;i<200&&ruts.rutAt(x,z)>0;i++)ruts.heal(.002);
    assert.equal(ruts.rutAt(x,z),0);
    assert.equal(ruts.pack().length,0,'заросшие следы не хранятся');
    assert.equal(ruts.heal(.002),false,'нечего затягивать — ничего не пересчитываем');
});
