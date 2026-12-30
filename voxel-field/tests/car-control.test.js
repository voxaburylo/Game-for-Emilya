'use strict';
// Управление машиной (22.12.2026): стены, склоны, отпущенный газ, виляние, плавный показ, клавиша S.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {createCarPhysics}=require('../walk/car-physics.js');
const cannon=import(pathToFileURL(path.join(__dirname,'../walk/vendor/cannon-es.min.js')).href);
async function make({ground=()=>0,shapes=[],soft=.1,hz=60}={}){
    const P=createCarPhysics(await cannon,{ground,collision:{gather:()=>shapes},soft:()=>soft});
    const wheels=[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]]
        .map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front}));
    const car={model:'hatchback',x:0,z:0,rot:0,hw:.85,hd:2.05,v:0,steer:0,slip:0};
    P.attach(car,wheels);
    const run=(sec,gas,turn=0,each)=>{for(let i=0;i<sec*hz;i++){P.step(1/hz,gas,turn);each?.(car);}};
    return {P,car,run};
}
test('Чиркнула стену под 10° и 25° — скользит вдоль, а не прилипает',async()=>{
    for(const deg of [10,25]){
        const a=deg*Math.PI/180,m=await make({shapes:[{x:0,z:22,hw:40,hd:.3,rot:Math.PI/2-a}]});
        m.run(6,1);
        assert.ok(m.car.v>8&&!m.car.rescued,deg+'°: скорость '+m.car.v.toFixed(1));
        assert.ok(Math.abs(m.car.rot+a)<.15,'едет вдоль стены, поворот '+m.car.rot.toFixed(2));
    }
});
test('Отбойник из коротких кусков на дуге: машина едет вдоль него',async()=>{
    const R=40,shapes=[];
    for(let k=0;k<40;k++){const a=k*2/R;shapes.push({x:-R+Math.cos(a)*(R+2.5),z:Math.sin(a)*(R+2.5),hw:1.1,hd:.14,rot:-a+Math.PI/2,tag:'rail'});}
    const m=await make({shapes});m.run(5,1);
    const angle=Math.atan2(m.car.z,m.car.x+R);
    assert.ok(m.car.v>6&&angle*R>25,'проехала '+(angle*R).toFixed(1)+' м, скорость '+m.car.v.toFixed(1));
});
test('Сел в машину на склоне — её не подбрасывает',async()=>{
    for(const [gx,gz] of [[0,.4],[0,-.4],[.35,0],[-.35,0],[.25,.25]]){
        const ground=(x,z)=>gx*x+gz*z,m=await make({ground});let high=0;
        m.run(3,0,0,c=>high=Math.max(high,m.P.body.position.y-ground(c.x,c.z)));
        assert.ok(high<.5,'уклон '+[gx,gz]+': подскок до '+high.toFixed(2)+' м');
        assert.ok(Math.hypot(m.car.x,m.car.z)<.6,'уклон '+[gx,gz]+': стоит на месте');
    }
});
test('Трогается с места в горку 24° вперёд и назад, на траве тоже',async()=>{
    for(const gas of [1,-1])for(const soft of [.1,.35]){
        const m=await make({ground:(x,z)=>.44*z*gas,soft});m.run(1,0);
        const z=m.car.z;let back=0;m.run(3,gas,0,c=>back=Math.min(back,(c.z-z)*gas));
        assert.ok((m.car.z-z)*gas>2.5&&back>-.25,`газ ${gas}, рыхлость ${soft}: ${((m.car.z-z)*gas).toFixed(1)} м, откат ${back.toFixed(2)}`);
    }
});
test('Отпустил газ — машина останавливается сама, под горку тоже',async()=>{
    for(const g of [0,-.12]){
        const m=await make({ground:(x,z)=>g*z});
        while(m.car.v<10)m.run(1/60,1);
        const z=m.car.z;m.run(9,0);
        assert.ok(Math.abs(m.car.v)<.2&&m.car.z-z<48,`уклон ${g}: ${(m.car.z-z).toFixed(1)} м, ${m.car.v.toFixed(1)} м/с`);
    }
});
test('Виляние рулём на скорости не раскручивает машину',async()=>{
    for(const hz of [30,60]){
        const m=await make({hz});let i=0;
        while(m.car.v<12)m.run(1/hz,1);
        for(;i<6;i++)m.run(.7,1,i%2?1:-1);
        const rot=m.car.rot;let extra=0;m.run(1.5,1,0,c=>extra=Math.max(extra,Math.abs(Math.atan2(Math.sin(c.rot-rot),Math.cos(c.rot-rot)))));
        assert.ok(extra<.35,hz+' Гц: после виляния довернула на '+(extra*57.3).toFixed(0)+'°');
    }
});
test('На экране 100 Гц машина движется ровно, без кадров «стоп — рывок»',async()=>{
    const m=await make({hz:100});m.run(4,1);
    let last=m.P.pose().z,min=1e9,max=0;
    m.run(.5,1,0,()=>{const z=m.P.pose().z;min=Math.min(min,z-last);max=Math.max(max,z-last);last=z;});
    assert.ok(min>0&&max/min<1.5,'шаг кадра от '+min.toFixed(3)+' до '+max.toFixed(3));
});
test('Клавиша S: на ходу тормоз, со стоящей машиной — назад',()=>{
    const ctx=vm.createContext({Math,Number});
    vm.runInContext(fs.readFileSync(path.join(__dirname,'../walk/street-cars.js'),'utf8')+';this.createBackKey=createBackKey;',ctx);
    const k=ctx.createBackKey();
    for(let i=0;i<30;i++)assert.equal(k.update(true,8-i*.25,1/60),false);
    for(let i=0;i<8;i++)assert.equal(k.update(true,0,1/60),false,'сразу после остановки ещё стоит');
    for(let i=0;i<12;i++)k.update(true,0,1/60);
    assert.ok(k.active);k.update(false,-2,1/60);assert.ok(!k.active);
    for(let i=0;i<5;i++)k.update(true,0,1/60);
    assert.ok(k.active,'со стоящей машиной — сразу назад');
});

test('Гоночный разгон: 60 км/ч за 4 с, потолок хэтчбека 80–95, переключает передачи',async()=>{
    const m=await make();let t=0,gears=new Set();
    m.run(25,1,0,c=>{if(c.v<16.7)t+=1/60;gears.add(c.gear);});
    assert.ok(t<4.2,'60 км/ч за '+t.toFixed(1)+' с');
    assert.ok(m.car.v>22&&m.car.v<26.5,'потолок '+(m.car.v*3.6).toFixed(0)+' км/ч');
    assert.ok(gears.size>=4);
});
test('Поворот на скорости: шины держат больше 8 м/с², боком не срывает',async()=>{
    const m=await make();while(m.car.v<15)m.run(1/60,1);
    let rot=m.car.rot,best=0,slide=0;
    m.run(1.5,.6,1,c=>{const d=c.rot-rot;rot=c.rot;best+=Math.abs(Math.atan2(Math.sin(d),Math.cos(d))*60*c.v)/90;slide=Math.max(slide,c.drift);});
    assert.ok(best>8&&slide<.35,best.toFixed(1)+' м/с², занос '+(slide*57.3).toFixed(0)+'°');
});
test('Тормоз с 60 км/ч — не дальше 22 м, ручник в повороте разворачивает',async()=>{
    const m=await make();while(m.car.v<16.7)m.run(1/60,1);
    const z=m.car.z;for(let i=0;i<240;i++)m.P.step(1/60,0,0,true);
    assert.ok(m.car.z-z<22&&Math.abs(m.car.v)<.2,(m.car.z-z).toFixed(1)+' м');
    const turned=async hand=>{const n=await make();while(n.car.v<13)n.run(1/60,1);const r=n.car.rot;for(let i=0;i<60;i++)n.P.step(1/60,0,1,hand,hand);return Math.abs(n.car.rot-r);};
    const plain=await turned(false),hand=await turned(true);
    assert.ok(hand>plain+.25,'поворот за 1 с: ручник '+hand.toFixed(2)+', без него '+plain.toFixed(2));
});
test('Тонкий отбойник на 100 км/ч не пролетает насквозь',async()=>{
    for(const deg of [15,35,60,90]){
        const a=deg*Math.PI/180,m=await make({shapes:[{x:0,z:22,hw:60,hd:.14,rot:Math.PI/2-a}]});
        m.P.body.velocity.z=28;
        // сторона стены: до удара отрицательная, после — тоже
        const side=()=>m.car.x*Math.cos(a)+(m.car.z-22)*Math.sin(a);
        m.run(3,1);
        assert.ok(side()<0&&Number.isFinite(m.car.x),deg+'°: сторона '+side().toFixed(1));
    }
});
test('Карта высот под машиной совпадает с землёй после переезда на 60 м',async()=>{
    const ground=(x,z)=>.25*Math.sin(x*.4)+.3*Math.sin(z*.3),m=await make({ground});
    m.run(7,1,.1);
    for(let i=0;i<60&&!m.P.pose().wheels.every(w=>w.contact);i++)m.run(1/60,1,.1);   // на бугре машина подлетает — ждём, пока сядет
    const q=m.P.pose();
    assert.ok(m.car.z>50&&Math.abs(q.y-ground(m.car.x,m.car.z))<.35,'высота '+q.y.toFixed(2)+' земля '+ground(m.car.x,m.car.z).toFixed(2));
});

test('Упёрлась в отбойник под газом — возвращается на дорогу, а не за отбойник',async()=>{
    // Дорога вдоль z, отбойник на x=7; за ним свободный луг.
    const free=(x,z,r)=>Math.abs(x-7)>.14+r;
    const wall=[{x:7,z:0,hw:.14,hd:60,rot:0,tag:'rail'}];
    const {load}=require('../tools/harness'),{ctx}=load();
    const T=vm.runInContext('raceTracks',ctx),ring=T.ring,p=ring.line[40];
    const spots=ctx.raceHome(p.x+p.tz*6,p.z-p.tx*6,0,'ring');
    assert.ok(spots.length&&spots.every(s=>ctx.raceNear(s.x,s.z,'ring').dist<.5),'места на середине дороги');
    assert.ok(Math.abs(Math.sin(spots[0].yaw-Math.atan2(ring.line[42].tx,ring.line[42].tz)))<.01,'носом по ходу');
    const P=createCarPhysics(await cannon,{ground:()=>0,collision:{gather:()=>wall,free},soft:()=>.1,home:(x,z)=>[{x:0,z:z+4,yaw:0}]});
    const car={model:'hatchback',x:3,z:0,rot:Math.PI/2,hw:.85,hd:2.05,v:0,steer:0,slip:0};
    P.attach(car,[[.75,1.3,true],[-.75,1.3,true],[.75,-1.25,false],[-.75,-1.25,false]].map(([x,z,front])=>({pivot:{position:{x,y:.31,z}},hub:.31,radius:.31,front})));
    let far=0;for(let i=0;i<60*7;i++){P.step(1/60,1,0);far=Math.max(far,car.x);}
    assert.ok(car.rescued>=1&&far<7,'спасений '+(car.rescued||0)+', дальше всего x='+far.toFixed(1));
});
