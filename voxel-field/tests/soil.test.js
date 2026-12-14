'use strict';
// Земля под ковшом (14.12.2026): касание не сдирает траву, ковш набирает землю, можно вырыть яму.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {load,WALK}=require('../tools/harness');
const {ctx,world}=load();
for(const f of ['turned-soil.js','earth.js'])vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
function fresh(){
    const store=new Map();
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    return ctx.forestEarth(world);
}
const sh=(x,z)=>ctx.surveyHeight(world,x,z);
// Ровное свободное место на лугу, подальше от реки.
function spot(earth){
    for(let z=world.z+8;z<world.z+world.depth-8;z+=1)for(let x=world.x+8;x<world.x+world.width-8;x+=1){
        let ok=true,h=sh(x,z);
        for(let d=-4;d<=4&&ok;d+=.5)for(let e=-4;e<=4&&ok;e+=.5)ok=earth.bladeFree(x+d,z+e)&&Math.abs(sh(x+d,z+e)-h)<.25;
        if(ok&&h>4.38+1)return {x,z,h};
    }
    throw new Error('нет места');
}
function drive(earth,p,edge,meters,o={}){
    let carry=o.carry||0;
    for(let s=0;s<meters/.1;s++){
        const r=earth.bladePass({x:p.x-2+s*.1,z:p.z,yaw:Math.PI/2,width:2.4,reach:.55,edge:edge(p.x-2+s*.1),carry,hold:o.hold??1,capacity:(o.hold??1)+3.5,fill:o.fill});
        carry=r.carry;earth.soilStep(1/60);
    }
    for(let i=0;i<600;i++)earth.soilStep(1/60);
    return carry;
}
test('лёгкое касание ковшом не делает пятно голой земли',()=>{
    const earth=fresh(),p=spot(earth);
    const h0=x=>Math.min(sh(x,p.z-1.2),sh(x,p.z),sh(x,p.z+1.2));
    const line=new Map();for(let x=p.x-3;x<=p.x+3;x+=.1)line.set(x.toFixed(1),h0(x));
    drive(earth,p,x=>line.get(x.toFixed(1))-.01,4);
    assert.ok(earth.scraped.size<=2,'трава не должна сходить пятном: '+earth.scraped.size+' '+Math.max(...earth.disturb).toFixed(3));
});
test('ковш с зубьями в грунте набирает землю',()=>{
    const earth=fresh(),p=spot(earth);
    const carry=drive(earth,p,()=>p.h-.12,4,{fill:false});
    assert.ok(carry>.5,'набрали '+carry.toFixed(2)+' м³');
    assert.ok(earth.scraped.size>0&&earth.scraped.size<=20,'голая полоса, а не огромное пятно: '+earth.scraped.size);
});
test('можно вырыть яму глубже метра, стенки осыпаются до откоса',()=>{
    const earth=fresh(),p=spot(earth);
    for(let pass=1;pass<=8;pass++)drive(earth,p,()=>p.h-.2*pass,4,{hold:99,fill:false});
    const bottom=sh(p.x,p.z);
    assert.ok(p.h-bottom>1,'глубина '+(p.h-bottom).toFixed(2));
    // откос не круче ~55°: перепад между соседними точками 0,5 м не больше ~0,72 м
    for(let x=p.x-4;x<=p.x+4;x+=.5){const a=sh(x,p.z+2),b=sh(x,p.z+2.5);assert.ok(Math.abs(a-b)<.8,'стенка '+(a-b).toFixed(2));}
});
