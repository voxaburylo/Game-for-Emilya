'use strict';
// Loads the game's terrain, town plan and roads in Node, without a browser.
const fs=require('fs'),path=require('path'),vm=require('vm');
const WALK=path.join(__dirname,'..','walk');
function load({roads=true,drives=true,drainage=true}={}){
    const ctx={console,Math,JSON};vm.createContext(ctx);
    ctx.raceMud=require(path.join(WALK,'car-physics.js')).raceMud;   // общая формула грязи
    const run=f=>vm.runInContext(fs.readFileSync(path.join(WALK,f),'utf8'),ctx,{filename:f});
    vm.runInContext('const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));',ctx);
    if(roads&&fs.existsSync(path.join(WALK,'city-roads.js')))run('city-roads.js');
    else vm.runInContext('const cityDirtRoads=[];',ctx);
    if(Array.isArray(drives))vm.runInContext('const plotDrives='+JSON.stringify(drives),ctx);
    else if(drives)run('plot-drives.js');
    run('city-models.js');
    run('city-east.js');
    run('city.js');
    if(fs.existsSync(path.join(WALK,'quarry-ground.js')))run('quarry-ground.js');
    if(drainage)run('slope-grid.js');
    run('frontier.js');
    run('river.js');
    run('bog.js');
    run('race-events.js');
    run('race-track.js');
    run('homestead.js');
    const world=JSON.parse(fs.readFileSync(path.join(WALK,'valley.json'),'utf8'));
    vm.runInContext('shapeMeadow',ctx)(world);vm.runInContext('softenBanks',ctx)(world);
    vm.runInContext('shapeHomePlots',ctx)(world);
    vm.runInContext('cityPlan',ctx).levelHomeRoads(world);
    const field=vm.runInContext('createFrontier',ctx)(world);
    const plan=vm.runInContext('cityPlan',ctx),riverLevel=vm.runInContext('riverLevel',ctx);
    // District centres exactly as districts.js places them (moved off water).
    const src=fs.readFileSync(path.join(WALK,'districts.js'),'utf8');
    const D=[...src.matchAll(/\{name:'([^']+)',x:(-?\d+),z:(-?\d+)([^}]*)\}/g)].map(m=>({name:m[1],x:+m[2],z:+m[3],home:/home:true/.test(m[4]),city:/city:true/.test(m[4])}));
    const wet=(x,z)=>field.mapHeight(x,z)<riverLevel+.2;
    for(const d of D){
        if(d.home||!wet(d.x,d.z))continue;
        found:for(let r=6;r<90;r+=6)for(let a=0;a<12;a++){
            const x=d.x+Math.cos(a/12*Math.PI*2)*r,z=d.z+Math.sin(a/12*Math.PI*2)*r;
            if(field.within(x,z)&&!wet(x,z)){d.x=Math.round(x);d.z=Math.round(z);break found;}
        }
    }
    return {field,plan,riverLevel,D,world,ctx};
}
module.exports={load,WALK};
