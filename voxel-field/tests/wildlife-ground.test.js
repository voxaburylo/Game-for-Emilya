'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {context:c,THREE,noop}=require('../tools/actor-harness');
c.Image=class{set src(value){this.height=1;queueMicrotask(()=>this.onload());}};
c.setInterval=noop;
vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/wildlife.js'),'utf8'),c);
const player={x:-12,z:-12};
function chase(height){
    c.surveyHeight=(_,x,z)=>height(x,z);
    const herd=c.createWildlife({plants:[],x:-80,z:-80,width:160,depth:160});
    const bear=herd.animals.find(a=>a.type==='bear');
    herd.animals.splice(0,herd.animals.length,bear);
    Object.assign(bear,{x:0,z:0,yaw:0,mood:'run',velocity:3.6,alert:10,wait:10,goal:{x:0,z:8}});
    return {bear,tick:dt=>herd.update(dt,player)};
}
test('A running bear stops before both ledges and cliffs, even with a stale goal',()=>{
    for(const fps of [15,30,60])for(const rise of [2,-2]){
        const {bear,tick}=chase((x,z)=>z>=2?9+rise:9);
        for(let i=0;i<fps*.75;i++)tick(1/fps);
        assert.ok(bear.z>.75 && bear.z<(rise>0?1.06:1.59),'z = '+bear.z+' at '+fps+' fps');
        assert.equal(bear.goal,null);
        assert.equal(bear.velocity,0);
    }
    // A narrow crest entirely between two frame positions.
    assert.equal(c.animalPassable((x,z)=>z>.2&&z<.4?11:9,0,0,0,.6,.42,.78),false);
});
test('Moving along a slope maintains contact and uphill travel slows down',()=>{
    function travel(slope){
        const {bear,tick}=chase((x,z)=>10+slope*z+.2*x);
        for(let i=0;i<30;i++){
            tick(1/30);
            assert.ok(bear.grounded);
            assert.ok(Math.abs(bear.y-10-slope*bear.z)<1e-6);
            assert.ok(Math.abs(bear.pitch-Math.atan(slope))<1e-6 && bear.roll<0);
        }
        return bear.z;
    }
    const level=travel(0),up=travel(.5),down=travel(-.5);
    assert.ok(up>1 && up<down && down<level);
});
test('Support removed underfoot causes a fall, contact arrests it, relocation starts grounded',()=>{
    for(const fps of [15,30,60]){
        const a={x:0,z:0};
        let y=9;
        const tick=()=>c.supportAnimal(a,()=>y,0,.42,.21,1/fps);
        tick();y=7;
        for(let i=0;i<fps/5;i++)tick();
        assert.ok(!a.grounded && Math.abs(a.y-8.8038)<1e-6 && Math.abs(a.vy+1.962)<1e-6);
        for(let i=0;i<fps;i++){tick();assert.ok(a.y>=7);}
        assert.ok(a.grounded && a.y===7 && a.vy===0);
        a.z=50;y=5;tick();
        assert.ok(a.grounded && a.y===5);
    }
});
const load=(type,h)=>c.loadForestActor(type,h,({stag:'elk',horse:'horse-real',wolf:'wolf-real',deer:'deer-real',husky:'husky-real'})[type]||type);
test('Bear and elk GLBs stay over their collision centre throughout travel clips',async()=>{
    for(const [type,h] of [['bear',1.25],['stag',2.2]]){
        const actor=await load(type,h);
        for(const name of ['walk','run'])for(const phase of [0,.35,.65,.97]){
            actor.play(name,24,.9,phase);
            actor.body.updateMatrixWorld(true);
            const centre=new THREE.Box3().setFromObject(actor.body,true).getCenter(new THREE.Vector3());
            assert.ok(Math.hypot(centre.x,centre.z)<.65,type+' '+name+' '+phase+' z='+centre.z);
        }
    }
});
for(const [surface,ground] of [
    ['combined slope',(x,z)=>8+.35*x+.52*z],
    ['crest',(x,z)=>8-.58*Math.abs(z)],
    ['trough',(x,z)=>8+.58*Math.abs(z)]
])test('Skinned animal geometry contacts the '+surface+' through the gait cycle',async()=>{
    const v=new THREE.Vector3();
    const stance=vm.runInContext('animalStance',c);
    for(const [type,h] of Object.entries({bear:1.25,deer:1.43,stag:2.2,horse:1.85,wolf:1,husky:.66,fox:.57})){
        const actor=await load(type,h),a={x:0,z:0};
        c.supportAnimal(a,ground,0,stance[type][0],stance[type][1],.1);
        actor.body.rotation.set(a.pitch,Math.PI,a.roll,'YXZ');
        for(const name of ['idle','walk','run']){
            let contact=false,flight=false;
            for(let j=0;j<12;j++){
                actor.body.position.y=a.y;
                actor.play(name,24,j===0?.9:1/30,j/12);
                a.anim=name;actor.plantFeet(ground,a);
                actor.body.updateMatrixWorld(true);
                let gap=Infinity;
                const paws=[Infinity,Infinity,Infinity,Infinity];
                actor.body.traverse(mesh=>{
                    if(!mesh.isSkinnedMesh)return;
                    for(let i=0;i<mesh.geometry.attributes.position.count;i++){
                        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
                        const above=v.y-ground(v.x,v.z);
                        gap=Math.min(gap,above);
                        if(name==='idle'){
                            const q=(v.x<0?2:0)+(v.z<0?1:0);
                            paws[q]=Math.min(paws[q],above);
                        }
                    }
                });
                assert.ok(gap>-.045 && (name==='run'||gap<.04),type+' '+name+' gap='+gap);
                if(name==='idle')assert.ok(Math.max(...paws)<.07,type+' standing gaps '+paws);
                if(gap<.04)contact=true;
                if(gap>.06)flight=true;
            }
            assert.ok(contact,type+' '+name+' needs a support phase');
            if(name==='run'&&type==='bear')assert.ok(flight,'gallop should have a flight phase');
        }
    }
});
test('Braking before a fresh drop is progressive and uses more distance downhill',()=>{
    function stop(fps,slope){
        const {bear,tick}=chase((x,z)=>12+slope*z-(z>=3?2:0));
        let startedAt,steps=0;
        for(let i=0;i<fps*2 && bear.goal;i++){
            const before=bear.velocity;
            tick(1/fps);
            if(bear.brakingFor)startedAt??=bear.z;
            if(startedAt!=null){
                assert.ok(bear.velocity<=before+1e-8);
                assert.ok((before-bear.velocity)*fps<=9.01);
                steps++;
            }
        }
        assert.ok(steps>=fps*.3 && bear.velocity===0 && bear.z<2.59);
        return bear.z-startedAt;
    }
    for(const fps of [15,30,60])assert.ok(stop(fps,-.3)>stop(fps,0));
});
test('A high ledge does not pitch a stationary bear into the drop or lift a pet through a deck',()=>{
    const bear={x:0,z:0},cat={x:0,z:0};
    c.supportAnimal(bear,(x,z)=>z>.3?5:9,0,.42,.21,1/30);
    assert.ok(bear.pitch===0&&bear.y===9&&bear.grounded);
    c.supportAnimal(cat,()=>9,0,.2,.08,1/30,()=>8.94);
    assert.equal(cat.y,9);
});
