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
        // Length of the built descent, excluding the flat continuation
        // across the working floor (which can itself be under grading).
        let slope=0;
        for(let i=0;i<=100;i++){
            const ramp=ctx.quarryRampAt(i/100);
            const x=vm.runInContext('quarryPoint',ctx)(ramp.a,ramp.r).x;
            if(ramp.y>pit.grade(x))slope++;
        }
        for(const leg of [...ctx.pitRoute(),...ctx.pitRoute(true)])for(const side of [-1.5,0,1.5]){
            let last;
            for(let s=0;s<=leg.line.length;s+=.5){
                const p=ctx.pitLineAt(leg.line,s),y=height(p.x+Math.cos(p.yaw)*side,p.z-Math.sin(p.yaw)*side);
                assert.ok(y>riverLevel+.3);
                if(last!==undefined){
                    assert.ok(Math.abs(y-last)<.24,[stage,leg.id,p.x,p.z,side,y-last].join());
                }
                last=y;
            }
        }
        assert.ok(slope>=previous,[stage,previous,slope].join());
        previous=slope;
    }
    assert.ok(previous>95);
});

test('Rescue requires sustained input and a clear exit, works on foot and in a truck',()=>{
    for(const vehicle of [false,true]){
        const check=ctx.pitRescue(),p={...Q.dig};
        for(let i=0;i<120;i++)assert.equal(check(.1,p,false,vehicle,()=>true),null);
        for(let i=0;i<80;i++)assert.equal(check(.1,p,true,vehicle,()=>false),null);
        let q;
        for(let i=0;i<20&&!q;i++)q=check(.1,p,true,vehicle,()=>true);
        assert.ok(q&&ctx.pitLineNear(ctx.pitRoute()[0].line,q.x,q.z).off<.01);
        for(let i=0;i<80;i++)assert.equal(check(.1,{...p,x:p.x+.1*i},true,vehicle,()=>true),null);
    }
});

test('Legacy money, ownership and unrelated terrain survive the new progress field',()=>{
    const key='riverside.walk.earth.v1',store=new Map([[key,JSON.stringify({family:{coins:712,pit_stone:1}})]]);
    const earth=open(store),pay=()=>['truck','dig','blast','fix','sort'].map(id=>ctx.pitPay(id,true));
    const wages=pay(),outside=[[333,72],[333,91],[310,95],[397,29],[330,40],[265,70]].map(([x,z])=>height(x,z));
    assert.equal(earth.pit.stage,0);
    assert.equal(earth.family.coins,712);
    assert.equal(earth.family.pit_stone,1);
    assert.ok(earth.pit.cut(ctx.pitHoles(),true));
    assert.ok(earth.save());
    const other=open();
    assert.equal(other.pit.stage,0);
    const restored=open(store);
    assert.equal(restored.pit.stage,3);
    assert.equal(restored.family.coins,712);
    assert.equal(restored.family.pit_stone,1);
    restored.pit.restore({stage:restored.pit.limit});
    assert.deepEqual(pay(),wages);
    assert.deepEqual([[333,72],[333,91],[310,95],[397,29],[330,40],[265,70]].map(([x,z])=>height(x,z)),outside);
    const r=restored.backhoeCut({x:410,z:84,yaw:0,width:.64,edge:4.7,travel:.15,capacity:.25});
    assert.ok(r.cut>0);
    assert.equal(at(Q.dig),Q.floor);
});

test('The advancing bench never fills in previously blasted sections of the wall',()=>{
    const pit=open().pit,holes=ctx.pitHoles();
    const points=[];
    for(const h of holes)for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
        const x=Math.floor(h.x)+i+.5,z=Math.floor(h.z)+j+.5;
        points.push({x,z,y:height(x,z)});
    }
    for(let i=0;i<pit.limit;i+=3){
        pit.cut(holes,true);
        for(const p of points){
            const y=height(p.x,p.z);
            assert.ok(y<=p.y+.0001,[pit.stage,p.x,p.z,p.y,y].join());
            p.y=y;
        }
    }
});
