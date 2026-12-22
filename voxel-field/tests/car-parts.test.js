'use strict';
// Every tuning part against every car: does it touch the body where it is bolted on, stay out of the glass, lamps,
// road and steered wheels, and does one whole set stay light enough for a tablet. Numbers: DEBUG_FIT=1 prints them.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const fitTool=require('../tools/car-fit.cjs');
const {T,c,triangles,caster,wheelOf,extraOf}=fitTool;
const walk=path.join(__dirname,'../walk');
for(const f of ['net-cars','garage','car-style','race-garage'])
    vm.runInContext(fs.readFileSync(path.join(walk,f+'.js'),'utf8'),c,{filename:f});
const style=c.CarStyle,sizes=vm.runInContext('netCarSize',c);
const models=Object.keys(style.fit),report={};
const LOCK=.55;                                     // full steering lock, car-physics.js

async function stand(model){
    const mesh=await fitTool.open(model),f=c.carSpec({model}).flip?-1:1;
    const [hw,hd]=sizes[model],car={mesh,model,key:'t',hw,hd,x:0,z:0,rot:0,v:0},record={hp:100};
    const scene=new T.Scene();scene.add(mesh);
    const ray=caster(triangles(mesh,f,o=>!wheelOf(o)&&!extraOf(o)));
    const garage=c.createCarGarage(T,{scene,earth:{family:{cars:{t:record}}},furniture:{items:[]},ground:()=>0});
    async function wear(look){
        for(const k of Object.keys(record))if(k!=='hp')delete record[k];
        Object.assign(record,look);garage.dress(car);await style.ready();garage.dress(car);
        const g=car.look.styleBody?.geometry;if(!g)return [];
        const a=g.attributes.position.array,out=[];
        for(let i=0;i<a.length;i+=3)out.push([a[i],a[i+1],a[i+2]]);
        return out;
    }
    return {car,mesh,f,ray,wear,record,garage,s:style.fit[model]};
}
const down=(ray,x,z)=>ray([x,4,z],[0,-1,0]);
const say=(model,k,v)=>(report[model]??={})[k]=typeof v==='number'?+v.toFixed(3):v;

for(const model of models)test(model+': parts sit on the body and leave glass, lamps, road and wheels free',async()=>{
    const {car,ray,wear,s}=await stand(model),[hw,hd]=sizes[model];
    // ---- spoilers ----
    for(const look of [{airfoil:1},{airfoil:2},{airfoil:3},{airfoil:4},{wing:true}]){
        const id='air-'+(look.airfoil||5),v=await wear(look),part=caster(triangles(car.look.styleBody,1,undefined,true));
        for(const [x,y,z] of v){
            assert.ok(Math.abs(x)<hw+.06,id+' is wider than the car');
            assert.ok(-z<Math.max(hd,...s.back.rows.flatMap(q=>q.filter((_,i)=>i%2)))+.14,id+' sticks out behind');
        }
        // Where it is bolted: a grid under each foot, or the whole edge for the low lip. From the panel up to the part.
        const spots=[];
        if(look.airfoil===1){for(let i=-7;i<=7;i++)for(const dz of [.015,.045])spots.push([i/8*s.edge.at(-1)[0],-s.edge[Math.abs(i)][1]+dz]);}
        else for(const side of [-1,1])for(const dx of [-.02,0,.02])for(const dz of [-.05,0,.05])spots.push([side*(s.deck[2]+dx),-s.deck[0]+dz]);
        let near=0,sunk=0,glass=0;const touch=new Map();
        for(const [x,z] of spots){
            const h=down(ray,x,z);if(!h)continue;
            const q=part([x,h.y-.2,z],[0,1,0],.45);if(!q)continue;
            const key=Math.sign(x)*(look.airfoil===1?Math.abs(x):1)+'/'+z;near++;touch.set(key,Math.min(touch.get(key)??9,q.y-h.y));sunk=Math.max(sunk,h.y-q.y);
        }
        const gap=Math.max(...touch.values());
        // Rear window: no point of the part below or against the glass.
        for(const [x,y,z] of v){const h=down(ray,x,z);if(h&&y-h.y<.012&&/glass|window|steklo|stecl/i.test(h.mat))glass++;}
        assert.ok(near>8,id+' has no feet on the deck: '+near);
        say(model,id,`gap ${(gap*1000).toFixed(0)} mm, sunk ${(sunk*1000).toFixed(0)} mm`);
        assert.ok(gap<.03,`${id} floats ${gap}`);
        assert.ok(sunk<.06,`${id} sinks ${sunk}`);
        assert.equal(glass,0,id+' stands in the rear glass');
    }
    // ---- bumpers and lips ----
    for(const [look,line,sign] of [[{nose:1},s.front,1],[{nose:2},s.front,1],[{valance:1},s.back,-1],[{valance:2},s.back,-1]]){
        const [[k,n]]=Object.entries(look),id=k+'-'+n;let v=await wear(look);
        // Along the bumper, look inwards through the whole height of the part: how far is the bodywork behind its back edge?
        const tall=Math.min(1.3,Math.max(1,car.rig.wheels[0].baseR/.31)),y0=Math.min(...v.map(q=>q[1])),y1=Math.max(...v.map(q=>q[1]));
        let worst=0,poke=0,loose=0;
        for(let i=-9;i<=9;i++){
            let best=9;
            for(let y=y1-.01;y>y0+.02;y-=.02){
                const dy=y-line.y,p=style.outline(line,i/10,dy,.3),q=style.outline(line,i/10,dy,0),d=[0,1,2].map(k=>(q[k]-p[k])/.3);
                const h=ray([p[0],p[1],p[2]*sign],[d[0],d[1],d[2]*sign],.6),g=h?h.t-.3:.3;
                best=Math.min(best,g-(line.plate&&Math.abs(i)<(sign>0?9.5:6.5)?.16:.04)*tall);poke=Math.min(poke,g);
            }
            worst=Math.max(worst,best);if(best>.03)loose++;
        }
        say(model,id,`gap ${(Math.max(0,worst)*1000).toFixed(0)} mm, free places ${loose}/19, body pokes ${(-poke*1000).toFixed(0)} mm`);
        assert.ok(poke>-.05,`${id}: the body pokes through by ${poke}`);
        assert.equal(loose,0,`${id} floats ${worst}`);
        if(line.plate)assert.ok(v.filter(q=>Math.abs(q[0])<.2&&q[1]>line.plate+.03).length===0,id+' covers the number plate');
        const ys=v.map(q=>q[1]),top=Math.max(...ys),bottom=Math.min(...ys);
        assert.ok(bottom>.1,id+' drags on the road');
        if(sign>0)assert.ok(top<s.lamp[1]-.06,`${id} covers the headlights ${top}`);
        assert.ok(Math.max(...v.map(q=>Math.abs(q[0])))<hw+.09,id+' is wider than the car');
        // Wheels at full lock and straight, in the frame of each wheel.
        const nearest=()=>{
            let free=9;const rise=car.look.styleBody.position.y;
            for(const w of car.rig.wheels){
                const f=c.carSpec(car).flip?-1:1,px=w.pivot.position.x*f,pz=w.pivot.position.z*f;
                if(Math.sign(pz)!==sign)continue;
                const half=style.socket(T,w).half*w.pivot.scale.x;
                for(const a of w.front?[-LOCK,0,LOCK]:[0])for(const [x,y,z] of v){
                    const X=(x-px)*Math.cos(a)-(z-pz)*Math.sin(a),Z=(x-px)*Math.sin(a)+(z-pz)*Math.cos(a);
                    free=Math.min(free,Math.max(Math.abs(X)-half,Math.hypot(Z,y+rise-w.hub)-w.radius));
                }
            }
            return free;
        };
        const free=nearest();
        say(model,id+' wheel clearance',free);
        for(const [name,tyres] of [['mud tyres',{tyre:2}],['mud tyres, low springs',{tyre:2,lift:-1}],['drift tyres',{race:2,lift:-1,pipes:0,...(k==='nose'?{valance:1}:{})}]]){
            v=await wear({...look,...tyres});const q=nearest();say(model,id+' clearance, '+name,q);
            assert.ok(q>0,`${id} touches ${name}: ${q}`);
        }
        assert.ok(free>0,`${id} touches a wheel: ${free}`);
    }
    // ---- hood scoop ----
    {
        const v=await wear({hood:1});let gap=0,sunk=0;
        const edge=v.filter(([,y,z],i)=>{const h=down(ray,v[i][0],z);return h&&y-h.y<.03;});
        for(const [x,y,z] of edge){const d=y-down(ray,x,z).y;gap=Math.max(gap,d);sunk=Math.min(sunk,d);}
        for(const [x,,z] of v){const h=down(ray,x,z);assert.ok(h&&!/glass|window|steklo|stecl/i.test(h.mat),'the scoop is over the windscreen');}
        const base=v.reduce((a,q)=>Math.min(a,q[1]-down(ray,q[0],q[2]).y),9);
        say(model,'hood',`base ${(base*1000).toFixed(0)} mm`);
        assert.ok(base<.02&&base>-.045,'hood scoop '+base);
        assert.ok(Math.max(...v.map(q=>q[1]))<style.fit[model].belt+.36);
    }
    // ---- exhaust ----
    for(const pipes of [1,2])for(const valance of [0,1,2]){
        const all=await wear({pipes,...(valance?{valance}:{})}),skin=valance?(await wear({valance})).length:0;
        const v=all.slice(skin);
        const low=Math.min(...v.map(q=>q[1])),out=Math.max(...v.map(q=>-q[2]))-Math.max(...s.back.rows[0].filter((_,i)=>i%2));
        say(model,`pipes-${pipes}/${valance}`,`ground ${low.toFixed(2)} m, behind bumper ${(out*100).toFixed(0)} cm`);
        assert.ok(low>.15,'pipes above the road even with lowered springs '+low);
        assert.ok(out>-.14&&out<.14,'pipes end at the bumper '+out);
    }
});

for(const model of models)test(model+': rims are centred in the tyre and end inside it',async()=>{
    const {car,wear,record,garage}=await stand(model);
    for(let spoke=1;spoke<=6;spoke++){
        await wear({spoke});
        assert.equal(new Set(car.rig.wheels.map(w=>w.face.geometry)).size<=2,true,'the four wheels share their meshes');
        for(const w of car.rig.wheels){
            const k=style.socket(T,w),a=w.face.geometry.attributes.position,rims=style.part('rim-'+spoke).list.reduce((n,p)=>n+p.geo.attributes.position.count,0);
            let y=[9,-9],z=[9,-9],x=[9,-9],r=0;
            for(let i=0;i<rims;i++){
                const X=a.getX(i),Y=a.getY(i),Z=a.getZ(i);x=[Math.min(x[0],X),Math.max(x[1],X)];y=[Math.min(y[0],Y),Math.max(y[1],Y)];z=[Math.min(z[0],Z),Math.max(z[1],Z)];r=Math.max(r,Math.hypot(Y,Z));
            }
            assert.ok(Math.abs(y[0]+y[1])<.006&&Math.abs(z[0]+z[1])<.006,'off centre');
            assert.ok(r<k.R*.84&&r>k.bore*k.R*.99,`radius ${r} bore ${k.bore*k.R}`);
            assert.ok(k.face+x[1]<k.half+.02,`rim-${spoke} pokes out of the tyre by ${k.face+x[1]-k.half}`);
            assert.ok(k.face+x[0]>-k.half-.005,`rim-${spoke} pokes out inside`);
            assert.equal(w.face.position.y+w.face.position.z,0);
            say(model,'rim-'+spoke,`edge ${((k.face+x[1]-k.half)*1000).toFixed(0)} mm from the tyre side, radius ${(r/k.R).toFixed(2)} R`);
        }
    }
    // Slicks and mud tyres change the tyre, not the rim; taking the rim off brings the factory wheel back.
    await wear({spoke:2,race:1,valance:1});for(const w of car.rig.wheels)assert.ok(!w.sport?.visible,'two rims in one wheel');
    await wear({spoke:2,brake:2});assert.ok(car.rig.wheels.every(w=>w.brake.children.length===1&&w.brake.children[0].name==='style-brake'));
    delete record.spoke;garage.dress(car);
    assert.ok(car.rig.wheels.every(w=>!w.face&&w.m.visible&&w.brake.children.length===2));
    car.rig.wheels[0].m.traverse(o=>assert.ok(o.visible));
});

test('Parts that share a place replace each other and stay paid for',async()=>{
    const {car,wear}=await stand('niva');
    const alone=await wear({bull:true}),both=await wear({bull:true,nose:2});
    assert.equal(both.length,alone.length,'a cosmetic bumper is not drawn inside the bull bar');
    assert.equal((await wear({rear:true,valance:2})).length,0);
    assert.equal((await wear({airfoil:3,wing:true})).length,(await wear({airfoil:3})).length);
    assert.ok(!car.look.wing);
    const r={bull:true,winch:true,own:[]};
    style.plan(r,{nose:2}).apply(r);
    assert.ok(!r.bull&&!r.winch&&r.own.includes('kit:bull')&&r.own.includes('kit:winch'));
    r.bull=true;style.yield(r,'bull');
    assert.ok(!r.nose&&r.own.includes('nose:2'));
    assert.equal(style.plan(r,{nose:2}).cost,0);
    // A roof rack and a spoiler meet on the niva, but not on a pickup or a saloon.
    const lip=(await wear({airfoil:1})).length;
    assert.equal((await wear({rack:true,wing:true})).length,lip);
    for(const [model,meet] of [['niva',1],['suv',1],['hatchback',1],['Hybrid',0],['raptor',0],['canyon',0]]){
        const q={rack:true,own:[]};style.plan(q,{airfoil:3},model).apply(q);assert.equal(!q.rack,!!meet,model);
        const w={airfoil:3,wing:true,own:[]};style.yield(w,'rack',model);assert.equal(!w.airfoil&&!w.wing,!!meet,model);
    }
});

test('A car dressed before the parts arrive keeps its look, then gets them; a car that left does not',async()=>{
    // A second context, so that nothing is loaded yet.
    const {car,garage,record}=await stand('hatchback');
    const code=fs.readFileSync(path.join(walk,'car-style.js'),'utf8'),keep=c.CarStyle,plug=c.garagePlugins.slice();
    c.garagePlugins.splice(c.garagePlugins.findIndex(p=>p.tabs?.looks),1);
    vm.runInContext(code,c);const fresh=c.CarStyle;
    try{
        Object.assign(record,{spoke:3,airfoil:2});car.look=null;garage.dress(car);
        assert.ok(fresh.pending()&&!car.look.styleBody&&car.rig.wheels.every(w=>!w.face&&w.m.visible));
        await fresh.ready();
        assert.ok(car.look.styleBody&&car.rig.wheels.every(w=>w.face&&!w.m.visible));
        fresh.release(car.look);
    }finally{c.CarStyle=keep;c.garagePlugins.length=0;c.garagePlugins.push(...plug);}
});

test('Budgets: one file, few triangles, two draws for a kit and one per wheel',async()=>{
    const file=path.join(walk,'city/tuning/parts.glb');
    assert.ok(fs.statSync(file).size<2*1024*1024);
    await style.load(T);
    const count=id=>style.part(id).list.reduce((n,p)=>n+(p.geo.index?.count??p.geo.attributes.position.count)/3,0);
    for(let i=1;i<=6;i++)assert.ok(count('rim-'+i)<=6000,`rim-${i} ${count('rim-'+i)}`);
    for(const id of ['nose-1','nose-2','back-1','back-2','air-1','air-2','air-3','air-4','air-5','scoop','tip','tyre-road','tyre-mud','tyre-slick','caliper'])assert.ok(count(id)<=3400,id+' '+count(id));
    const {car,wear}=await stand('suv');
    await wear({spoke:3,airfoil:4,nose:2,valance:2,hood:1,pipes:2,brake:2});
    let extra=0;car.mesh.traverse(o=>{if(o.isMesh&&/^style-/.test(o.name))extra++;});
    assert.equal(extra,1+4+4);
    assert.ok(car.look.styleBody.geometry.index.count/3<13000);
});

test('Every part has a credit and nothing carries a brand',()=>{
    const text=fs.readFileSync(path.join(walk,'city/tuning/CREDITS.txt'),'utf8');
    for(const id of ['rim-1','rim-2','rim-3','rim-4','rim-5','rim-6','air-1','air-2','air-3','air-4','air-5','nose-1','nose-2','back-1','back-2','scoop','tip','caliper','tyre-road'])assert.ok(text.includes(id),id);
    assert.match(text,/CC BY 4\.0/);
    const glb=fs.readFileSync(path.join(walk,'city/tuning/parts.glb')),json=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    assert.ok(!json.images&&!json.textures,'no pictures, so no logos');
});
test.after(()=>{if(process.env.DEBUG_FIT)console.log(JSON.stringify(report,null,1));});
