'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {load,WALK}=require('../tools/harness');
const {ctx,field,world,riverLevel}=load();
for(const f of ['prices','turned-soil','earth','quarry-business','quarry-jobs','pit-work'])
    vm.runInContext(fs.readFileSync(path.join(WALK,f+'.js'),'utf8'),ctx);
const Q=vm.runInContext('quarryPlan',ctx),height=field.height,at=p=>height(p.x,p.z);
world.frontier=field;
function open(store=new Map()){
    ctx.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
    const earth=ctx.forestEarth(world,{district:true});
    earth.bindPlots({onChange(){},loaded:true,mine:new Set(),lots:[]});
    return earth;
}

test('JCB removes rock at the teeth, survives healing and a full save/reload',()=>{
    const store=new Map(),earth=open(store),{x,z}=Q.dig;
    assert.equal(at(Q.dig),14);
    const patches=[];earth.pit.onChange(b=>patches.push(b));
    const r=earth.backhoeCut({x,z,yaw:0,width:.64,edge:13.6,travel:.15,capacity:.25});
    assert.ok(r.cut>0&&height(x,z)<14);
    assert.equal(patches.length,0);
    earth.bladeCommit(true);
    assert.equal(patches.length,1);
    assert.equal(height(x+4,z),14);
    const y=height(x,z);
    field.ruts.heal(1);field.ruts.heal(100000);
    assert.equal(height(x,z),y);
    const pack=JSON.stringify(earth.pit.pack());
    assert.ok(pack.length<120);
    open();assert.equal(height(x,z),14);
    assert.equal(JSON.stringify(open(store).pit.pack()),pack);
    assert.equal(height(x,z),y);
});

test('Blasts cut all four holes, preserve the yard and stop at the design floor',()=>{
    const pit=open().pit,holes=ctx.pitHoles(),before=holes.map(at),yard=at(Q.scale),road=at(Q.parking);
    assert.equal(pit.cut([Q.parking,Q.scale]),false);
    assert.ok(pit.cut(holes,true));
    holes.forEach((h,i)=>assert.ok(at(h)<before[i]-.3));
    const snapshot=JSON.stringify(pit.pack()),ys=holes.map(at);
    pit.restore(JSON.parse(snapshot));assert.deepEqual(holes.map(at),ys);
    assert.ok(snapshot.length<3500);
    for(let n=0;n<pit.limit;n++)pit.cut(holes,true);
    assert.equal(pit.stage,pit.limit);
    assert.equal(pit.cut(holes,true),false);
    assert.equal(at(Q.dig),Q.floor);
    assert.ok(at(Q.pond)<riverLevel);
    assert.equal(at(Q.scale),yard);assert.equal(at(Q.parking),road);
    assert.equal(pit.pack().cuts.length,0);
    pit.restore({stage:-10,cuts:[NaN,Infinity,-1,0,Number.MAX_SAFE_INTEGER]});
    assert.equal(at(Q.dig),14);
});

test('The ramp gets longer and both wheel paths stay dry and continuous',()=>{
    const pit=open().pit;
    let previous=0;
    for(const stage of [0,7,14,43,75,84,116,139,159,pit.limit]){
        pit.restore({stage});
        let slope=0;
        for(const leg of ctx.pitRoute())for(const side of [-1.5,0,1.5]){
            let last;
            for(let s=0;s<=leg.line.length;s+=.5){
                const p=ctx.pitLineAt(leg.line,s),y=height(p.x+Math.cos(p.yaw)*side,p.z-Math.sin(p.yaw)*side);
                assert.ok(y>riverLevel+.3);
                if(last!==undefined){
                    assert.ok(Math.abs(y-last)<.24,[stage,leg.id,p.x,p.z,side,y-last].join());
                    if(leg.id==='up'&&!side&&y-last>.01)slope++;
                }
                last=y;
            }
        }
        assert.ok(slope>=previous-4,[stage,previous,slope].join());
        previous=slope;
    }
    assert.ok(previous>170);
});
