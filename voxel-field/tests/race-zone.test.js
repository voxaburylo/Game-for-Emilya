'use strict';
// Автодром занимает память, только пока герой на нём (zones.js): уехал — разобран, приехал — такой же.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const T=require('../walk/three.min.js');
const read=f=>fs.readFileSync(path.join(__dirname,'../walk',f+'.js'),'utf8');
test('автодром строится при входе, исчезает при выходе и возвращается таким же',async()=>{
    const canvas=new Proxy({},{get:(o,k)=>o[k]||(()=>{})});
    const hud={children:[{},{},{},{}],style:{},querySelector(){return this;},getContext:()=>canvas};
    let pictures=0,gather=null;
    const ctx=vm.createContext({console,Math,performance,Promise,URLSearchParams,localStorage:{getItem:()=>null,setItem(){}},location:{search:''},
        document:{body:{append(){}},createElement:()=>hud},addEventListener(){}});
    ctx.globalThis=ctx;
    for(const f of ['race-events','race-track','far-memory'])vm.runInContext(read(f),ctx);
    vm.runInContext('globalThis.make=createRaceTrack;globalThis.freeModel=freeModel;',ctx);
    const scene=new T.Scene(),rt=ctx.make(T,scene,{ground:()=>13,texture:async()=>{pictures++;return new T.Texture();},
        collision:{add:f=>{gather=f;}},autos:{car:null,place(){}},earth:{}});
    const root=scene.getObjectByName('race-track'),at={x:235,z:-208};
    const look=()=>{const out=[];gather(0,-400,600,0,out);let n=0;root.traverse(o=>{if(o.isMesh)n++;});return [n,out.length];};
    const settle=()=>new Promise(r=>setTimeout(r,5));
    rt.setAway(true);rt.update(.016,at);
    assert.deepEqual(look(),[0,0]);assert.equal(pictures,0,'дома картинок дорог нет');assert.ok(rt.ready);
    rt.setAway(false);assert.equal(rt.ready,false,'экран загрузки ждёт');
    rt.update(.016,at);await settle();
    assert.ok(rt.ready);
    const first=look();assert.ok(first[0]>5&&first[1]>5,first.join());assert.ok(pictures>0);
    let freed=0;root.traverse(o=>o.geometry?.addEventListener('dispose',()=>freed++));
    rt.setAway(true);rt.update(.016,at);
    assert.deepEqual(look(),[0,0]);assert.ok(freed>5);
    rt.setAway(false);rt.update(.016,at);await settle();
    assert.deepEqual(look(),first);
});
