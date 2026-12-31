'use strict';
// Дикие птицы вокруг игрока.
//
// Воробьи сидят на деревьях и крышах, слетают на землю клевать. Голуби ходят по
// площади города «Центр». Вороны бродят по полям и каркают с верхушек деревьев.
// Кряквы плавают парами по реке и ныряют головой под воду. Иногда над головой
// пролетает стая скворцов. Если подойти близко (или бежать), птицы вспархивают
// и улетают на дерево, на крышу или совсем.
//
// Птицы живут только рядом с игроком (в радиусе REACH): дальние улетают и
// исчезают, новые прилетают издалека. Так их немного и телефон не тормозит.
// Формы и окраска — bird-shapes.js. Ближние к игроку воробьи (зарянки), голуби и
// вороны рисуются настоящими 3D-моделями (creature-models.js), дальние — кодом.
//
// Distances in metres, speeds in m/s, times in seconds.
function createBirds(THREE,scene,{ground,riverLevel,waterHeight,earth,mobile,treeMeshes,call,models}){
    const REACH=mobile?34:46;
    // fear: how close a walking player may come; flap: wing beats per second.
    const habits={
        sparrow:{fear:3.2,flap:13,amp:.95,speed:5.5,walk:0,hop:.12,cap:mobile?12:20,talk:[1.5,5]},
        starling:{fear:5,flap:9,amp:.8,speed:12,walk:0,hop:0,cap:mobile?12:22,talk:[4,9]},
        pigeon:{fear:2.4,flap:7,amp:.85,speed:7,walk:.38,hop:0,cap:mobile?8:14,talk:[5,14]},
        crow:{fear:7,flap:4.2,amp:.75,speed:7.5,walk:.45,hop:0,cap:mobile?4:6,talk:[6,16]},
        drake:{fear:4,flap:7.5,amp:.8,speed:10,walk:0,hop:0,cap:mobile?3:4,talk:[8,20]},
        duck:{fear:4,flap:7.5,amp:.8,speed:10,walk:0,hop:0,cap:mobile?3:4,talk:[8,20]}
    };
    // How many birds of a kind get a real model, and how far from the player.
    const real=mobile?{sparrow:{n:4,reach:14},pigeon:{n:4,reach:18},crow:{n:2,reach:22}}
        :{sparrow:{n:10,reach:26},pigeon:{n:10,reach:30},crow:{n:5,reach:40}};
    const meshes={},birds=[],groups=[];
    const matrix=new THREE.Matrix4(),quat=new THREE.Quaternion(),euler=new THREE.Euler(0,0,0,'YXZ'),
        at=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
    for(const kind of Object.keys(habits)){
        const geo=makeBirdGeometry(kind,mobile),cap=habits[kind].cap;
        geo.setAttribute('pose',new THREE.InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(THREE.DynamicDrawUsage));
        const mesh=new THREE.InstancedMesh(geo,makeBirdMaterial(kind,geo),cap);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);mesh.count=0;mesh.frustumCulled=false;
        mesh.castShadow=!mobile;mesh.receiveShadow=false;
        if(!mobile)mesh.customDepthMaterial=makeBirdDepthMaterial(kind,geo);
        mesh.name='birds-'+kind;scene.add(mesh);
        meshes[kind]={mesh,pose:geo.attributes.pose,used:0};
    }
    const rand=(a,b)=>a+Math.random()*(b-a);
    const pick=list=>list[Math.floor(Math.random()*list.length)];
    const water=(x,z)=>ground(x,z)<riverLevel-.22;
    // Open ground where a bird may stand: not water, not inside a house, not a steep slope.
    function landable(x,z){
        const h=ground(x,z);
        if(h<riverLevel+.04)return false;
        if(earth?.foundationAt?.(x,z))return false;
        return Math.abs(ground(x+.7,z)-h)<.45&&Math.abs(ground(x-.7,z)-h)<.45&&
            Math.abs(ground(x,z+.7)-h)<.45&&Math.abs(ground(x,z-.7)-h)<.45;
    }
    function standY(x,z){
        // town streets and squares lie a little above the ground (cobbles, asphalt)
        if(typeof cityPlan!=='undefined'){const d=cityPlan.deck?.(x,z);if(d!=null)return d;return ground(x,z)+(cityPlan.lift?.(x,z)||0);}
        return ground(x,z);
    }

    // ---------- perches: tree crowns and roof ridges near the player ----------
    let perches=[],perchClock=0;
    const box=new THREE.Box3(),ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
    function findPerches(p){
        const out=[];
        for(const mesh of treeMeshes){
            const g=mesh.geometry;if(!g.boundingBox)g.computeBoundingBox();
            const top=g.boundingBox.max.y,wide=(g.boundingBox.max.x-g.boundingBox.min.x)*.5,e=mesh.instanceMatrix.array;
            for(let i=0;i<mesh.count;i++){
                const o=i*16,x=e[o+12],z=e[o+14];
                if(Math.abs(x-p.x)>REACH||Math.abs(z-p.z)>REACH)continue;
                const scale=Math.hypot(e[o],e[o+1],e[o+2]);if(scale<.2)continue;   // felled
                out.push({tree:true,x,z,y:e[o+13]+top*scale,r:wide*scale,h:top*scale});
            }
        }
        // Roofs of the player's houses and of the town: the ridge, found by a ray from above.
        const roofs=[];
        const own=scene.getObjectByName('roofs');if(own&&own.visible)own.children.forEach(c=>{if(c.visible)roofs.push(c);});
        if(typeof cityPlan!=='undefined')for(const b of cityPlan.buildings){
            if(Math.abs((b.x0+b.x1)/2-p.x)>REACH||Math.abs((b.z0+b.z1)/2-p.z)>REACH)continue;
            out.push({roof:true,box:b});
        }
        for(const c of roofs){
            box.setFromObject(c);if(box.isEmpty())continue;
            const cx=(box.min.x+box.max.x)/2,cz=(box.min.z+box.max.z)/2;
            if(Math.abs(cx-p.x)>REACH||Math.abs(cz-p.z)>REACH)continue;
            out.push({roof:true,obj:c,x0:box.min.x,x1:box.max.x,z0:box.min.z,z1:box.max.z,top:box.max.y});
        }
        return out;
    }
    let cityObjects=null;
    function townRoofs(){
        if(cityObjects?.every(o=>o.parent))return cityObjects;
        cityObjects=[];scene.traverse(o=>{if(o.userData?.cityItem&&!o.userData.anim)cityObjects.push(o);});
        return cityObjects;
    }
    // A spot to sit on a perch: the outer crown of a tree or the ridge of a roof.
    function seat(perch){
        if(perch.tree){
            const a=Math.random()*Math.PI*2,r=perch.r*rand(.25,.55);
            return {x:perch.x+Math.cos(a)*r,y:perch.y-perch.h*rand(.04,.16),z:perch.z+Math.sin(a)*r,high:true};
        }
        let x0,x1,z0,z1,targets;
        if(perch.box){const b=perch.box;x0=b.x0;x1=b.x1;z0=b.z0;z1=b.z1;targets=townRoofs();}
        else{x0=perch.x0;x1=perch.x1;z0=perch.z0;z1=perch.z1;targets=[perch.obj];}
        const along=(x1-x0)>(z1-z0);
        for(let k=0;k<3;k++){
            const t=rand(.2,.8),x=along?x0+(x1-x0)*t:(x0+x1)/2,z=along?(z0+z1)/2:z0+(z1-z0)*t;
            ray.set(at.set(x,80,z),down);ray.far=100;
            const hit=ray.intersectObjects(targets,true)[0];
            if(hit&&hit.point.y>ground(x,z)+1.5)return {x,y:hit.point.y,z,high:true,face:along?(Math.random()<.5?0:Math.PI):(Math.random()<.5?Math.PI/2:-Math.PI/2)};
        }
        return null;
    }
    function nearestPerch(x,z,away,kinds){
        let best=null,score=Infinity;
        for(const q of perches){
            if(kinds==='tree'&&!q.tree)continue;
            const px=q.tree?q.x:q.box?(q.box.x0+q.box.x1)/2:(q.x0+q.x1)/2,pz=q.tree?q.z:q.box?(q.box.z0+q.box.z1)/2:(q.z0+q.z1)/2;
            const d=Math.hypot(px-x,pz-z);if(d<4||d>28)continue;
            // prefer perches away from the player
            const s=d-(away?Math.hypot(px-away.x,pz-away.z)*.8:0)+Math.random()*6;
            if(s<score){score=s;best=q;}
        }
        return best;
    }

    // ---------- birds ----------
    function addBird(kind,group,x,y,z){
        const b={kind,group,x,y,z,yaw:Math.random()*6.28,pitch:0,state:'stand',timer:rand(.5,3),
            spread:0,flap:0,flapPhase:Math.random()*6,head:0,look:0,lookGoal:0,peck:0,high:false,
            path:null,dab:0,talk:rand(...habits[kind].talk),hopY:0};
        birds.push(b);group.birds.push(b);return b;
    }
    function removeGroup(g){
        for(const b of g.birds){const i=birds.indexOf(b);if(i>=0)birds.splice(i,1);}
        const i=groups.indexOf(g);if(i>=0)groups.splice(i,1);
    }
    // A flight along a curve: up from the start, over a high point, down to the goal.
    function fly(b,to,opts={}){
        const from={x:b.x,y:b.y,z:b.z},d=Math.hypot(to.x-from.x,to.z-from.z);
        const lift=opts.lift??Math.min(9,2+d*.25);
        const mid={x:(from.x+to.x)/2,y:Math.max(from.y,to.y)+lift,z:(from.z+to.z)/2};
        const len=d+lift*1.6+Math.abs(to.y-from.y);
        b.path={from,mid,to,t:0,dur:Math.max(.8,len/(habits[b.kind].speed*rand(.85,1.1))),land:to.land};
        b.state='fly';b.high=!!to.high;b.face=to.face;
    }
    function bezier(P,t,out){
        const u=1-t;out.x=u*u*P.from.x+2*u*t*P.mid.x+t*t*P.to.x;out.y=u*u*P.from.y+2*u*t*P.mid.y+t*t*P.to.y;out.z=u*u*P.from.z+2*u*t*P.mid.z+t*t*P.to.z;return out;
    }
    const cur={x:0,y:0,z:0},nxt={x:0,y:0,z:0};
    // Where a scared bird goes: a perch away from the player, or far away.
    function escape(b,p){
        const H=habits[b.kind];
        if(b.kind==='drake'||b.kind==='duck'){
            // ducks fly off low along the river and land on the water further away
            for(let k=0;k<12;k++){
                const a=Math.atan2(b.z-p.z,b.x-p.x)+rand(-1,1),r=rand(14,26),x=b.x+Math.cos(a)*r,z=b.z+Math.sin(a)*r;
                if(water(x,z)&&water(x+1,z)&&water(x-1,z)){fly(b,{x,y:riverLevel,z,land:'water'},{lift:3});return;}
            }
            leave(b,p);return;
        }
        const perch=Math.random()<.8?nearestPerch(b.x,b.z,p):null,spot=perch&&seat(perch);
        if(spot&&Math.hypot(spot.x-p.x,spot.z-p.z)>H.fear+2){fly(b,{...spot,land:'perch'});return;}
        // a patch of ground further away
        for(let k=0;k<8;k++){
            const a=Math.atan2(b.z-p.z,b.x-p.x)+rand(-.9,.9),r=rand(10,18),x=b.x+Math.cos(a)*r,z=b.z+Math.sin(a)*r;
            if(landable(x,z)&&Math.hypot(x-p.x,z-p.z)<REACH-6){fly(b,{x,y:standY(x,z),z,land:'ground'});return;}
        }
        leave(b,p);
    }
    function leave(b,p){
        const a=Math.atan2(b.z-p.z,b.x-p.x)+rand(-.5,.5),r=REACH+25;
        fly(b,{x:p.x+Math.cos(a)*r,y:ground(b.x,b.z)+rand(14,24),z:p.z+Math.sin(a)*r,land:'gone'},{lift:6});
    }
    function scare(g,p,source){
        for(const b of g.birds)if(b.state!=='fly'&&b.state!=='gone'){
            b.scared=b===source?.01:rand(.05,.45);   // the others follow a moment later
        }
        call(g.kind==='crow'?'crow':g.kind==='pigeon'?'wings':g.kind==='drake'||g.kind==='duck'?'duck':'sparrow',g.birds[0]||source,p,1);
    }

    // ---------- groups: where birds appear ----------
    function spotNear(p,min,max,test,tries=16){
        for(let k=0;k<tries;k++){
            const a=Math.random()*6.283,r=rand(min,max),x=p.x+Math.cos(a)*r,z=p.z+Math.sin(a)*r;
            if(test(x,z))return {x,z};
        }
        return null;
    }
    function free(kind){let n=0;for(const b of birds)if(b.kind===kind)n++;return habits[kind].cap-n;}
    // New birds arrive by air from beyond the edge of sight (or sit there already at the start).
    function spawn(kind,count,home,p,arrive){
        count=Math.min(count,free(kind));if(count<=0)return null;
        const g={kind,birds:[],home};groups.push(g);
        const a=Math.random()*6.283;
        for(let i=0;i<count;i++){
            let goal=null;
            if(home.water){
                const s=spotNear(home,0,3,water,10)||home;goal={x:s.x,y:riverLevel,z:s.z,land:'water'};
            }else if(home.perch&&Math.random()<(kind==='pigeon'?.35:.65)){
                const s=seat(home.perch);if(s)goal={...s,land:'perch'};
            }
            if(!goal){const s=spotNear(home,0,home.spread||3,landable,10);if(!s)continue;goal={x:s.x,y:standY(s.x,s.z),z:s.z,land:'ground'};}
            const b=addBird(kind,g,goal.x,goal.y,goal.z);
            if(arrive){
                b.x=p.x+Math.cos(a)*(REACH+15)+rand(-3,3);b.z=p.z+Math.sin(a)*(REACH+15)+rand(-3,3);b.y=ground(b.x,b.z)+rand(12,18);
                fly(b,goal,{lift:2});b.path.dur*=rand(1,1.25);
            }else{land(b,goal.land,goal);}
        }
        return g;
    }
    function land(b,how,spot){
        b.x=spot.x;b.y=spot.y;b.z=spot.z;b.path=null;b.spread=Math.min(b.spread,1);
        b.hopY=0;b.walk=0;b.dab=0;b.goalYaw=null;
        b.state=how==='water'?'swim':'stand';b.high=how==='perch';b.timer=rand(1,4);
        if(spot.face!=null)b.yaw=spot.face+rand(-.3,.3);
    }
    let city=null;
    function cityCenter(){
        if(city===null)city=typeof cityPlan!=='undefined'?cityPlan.square:false;
        return city;
    }
    let plan=0,flockClock=mobile?30:18;
    function populate(p,first){
        perches=findPerches(p);
        const near=(g,r)=>g.home&&Math.hypot(g.home.x-p.x,g.home.z-p.z)<r;
        // drop groups that the player left far behind
        for(const g of groups.slice()){
            if(g.sky)continue;
            if(g.birds.every(b=>Math.hypot(b.x-p.x,b.z-p.z)>REACH+12)||!g.birds.length||globalThis.WorldWeather?.winter&&(g.kind==='drake'||g.kind==='duck'))removeGroup(g);
        }
        const count=kind=>groups.filter(g=>g.kind===kind&&!g.sky).length;
        const sq=cityCenter(),inTown=sq&&Math.hypot((sq.x0+sq.x1)/2-p.x,(sq.z0+sq.z1)/2-p.z)<REACH+20;
        // pigeons: on the town square
        if(inTown&&count('pigeon')<(mobile?1:2)){
            const home={x:rand(sq.x0+2,sq.x1-2),z:rand(sq.z0+2,sq.z1-2),spread:4};
            home.perch=perches.find(q=>q.box&&Math.hypot((q.box.x0+q.box.x1)/2-home.x,(q.box.z0+q.box.z1)/2-home.z)<25);
            spawn('pigeon',Math.round(rand(4,8)),home,p,!first);
        }
        // sparrows: by trees and houses
        const trees=perches.filter(q=>q.tree&&Math.hypot(q.x-p.x,q.z-p.z)>(first?4:12));
        if(count('sparrow')<(mobile?1:2)){
            const perch=trees.length?pick(trees):perches.find(q=>q.roof);
            if(perch){
                const x=perch.tree?perch.x:perch.box?(perch.box.x0+perch.box.x1)/2:(perch.x0+perch.x1)/2;
                const z=perch.tree?perch.z:perch.box?(perch.box.z0+perch.box.z1)/2:(perch.z0+perch.z1)/2;
                const s=spotNear({x,z},1.5,5,landable,8)||{x,z};
                spawn('sparrow',Math.round(rand(3,6)),{x:s.x,z:s.z,perch,spread:2.5},p,!first);
            }
        }
        // crows: on open fields, away from town
        if(!inTown&&count('crow')<1&&Math.random()<.6){
            const s=spotNear(p,14,REACH-8,(x,z)=>landable(x,z)&&!(typeof cityPlan!=='undefined'&&cityPlan.paved?.(x,z)));
            if(s){s.perch=nearestPerch(s.x,s.z,null,'tree');s.spread=4;spawn('crow',Math.round(rand(2,3)),s,p,!first);}
        }
        // ducks: a pair or two on the river
        // Зимой река подо льдом, утки улетают на юг и не плавают по льду.
        if(!globalThis.WorldWeather?.winter&&count('drake')+count('duck')<(mobile?1:2)){
            const s=spotNear(p,8,REACH-6,(x,z)=>water(x,z)&&water(x+1.5,z)&&water(x-1.5,z)&&water(x,z+1.5)&&water(x,z-1.5),24);
            if(s){
                s.water=true;const g=spawn('drake',1,s,p,!first);
                if(g){const b=addBird('duck',g,s.x+rand(-1,1),riverLevel,s.z+rand(-1,1));
                    if(!water(b.x,b.z)){b.x=s.x;b.z=s.z;}
                    if(!first){const d=g.birds[0];b.x=d.x+1;b.z=d.z+.5;b.y=d.y;if(d.path)fly(b,{x:s.x,y:riverLevel,z:s.z,land:'water'},{lift:2});else land(b,'water',{x:b.x,y:riverLevel,z:b.z});}
                    else land(b,'water',{x:b.x,y:riverLevel,z:b.z});
                    if(Math.random()<.5){const b2=addBird(Math.random()<.5?'duck':'drake',g,s.x,riverLevel,s.z);land(b2,'water',{x:s.x-rand(.6,1.2),y:riverLevel,z:s.z+rand(-1,1)});if(!water(b2.x,b2.z))removeBird(b2);}
                }
            }
        }
    }
    function removeBird(b){
        const i=birds.indexOf(b);if(i>=0)birds.splice(i,1);
        if(b.group){const j=b.group.birds.indexOf(b);if(j>=0)b.group.birds.splice(j,1);}
    }
    // A flock of starlings crossing the sky high over the player.
    function skyFlock(p){
        const n=Math.min(free('starling'),Math.round(rand(mobile?6:9,mobile?11:18)));if(n<4)return;
        const g={kind:'starling',birds:[],sky:true};groups.push(g);
        const a=Math.random()*6.283,side=rand(-14,14),h=ground(p.x,p.z)+rand(10,17),L=REACH+40;
        const sx=Math.cos(a),sz=Math.sin(a),ox=-sz*side,oz=sx*side;
        for(let i=0;i<n;i++){
            const jx=rand(-5,5),jy=rand(-2,2),jz=rand(-4,4);
            const b=addBird('starling',g,p.x-sx*L+ox+jx,h+jy,p.z-sz*L+oz+jz);
            b.state='fly';b.high=true;
            b.path={from:{x:b.x,y:b.y,z:b.z},mid:{x:p.x+ox+jx*1.4,y:h+jy+rand(-1,3),z:p.z+oz+jz*1.4},to:{x:p.x+sx*L+ox+jx,y:h+jy,z:p.z+sz*L+oz+jz},
                t:0,dur:L*2/habits.starling.speed,land:'gone'};
        }
    }

    // ---------- every frame ----------
    function update(dt,t,p,pace){
        if(dt<=0)return;dt=Math.min(dt,.1);
        perchClock-=dt;
        if(perchClock<=0){perchClock=plan===0?0:2.5;populate(p,plan===0);plan++;}
        flockClock-=dt;if(flockClock<=0){flockClock=rand(mobile?45:30,mobile?90:70);skyFlock(p);}
        const running=pace>3.2;
        for(let i=birds.length-1;i>=0;i--){
            const b=birds[i],H=habits[b.kind],dx=b.x-p.x,dz=b.z-p.z,dist=Math.hypot(dx,dz);
            // ---- fear ----
            if(b.state==='swim'&&!water(b.x,b.z))escape(b,p);
            if(b.state==='stand'&&!b.high){
                const y=standY(b.x,b.z);
                if(y!==b.y||earth?.foundationAt?.(b.x,b.z)){
                    if(!landable(b.x,b.z)){escape(b,p);}
                    else b.y=y;
                }
            }
            if(b.state!=='fly'){
                const height=b.y-ground(b.x,b.z);
                const fear=(b.high?Math.max(1.5,H.fear*.55-height*.25):H.fear)*(running?1.7:1);
                if(dist<fear&&b.scared==null&&!(b.state==='swim'&&dist>fear*.6&&Math.random()<.5))scare(b.group,p,b);
                if(b.scared!=null){b.scared-=dt;if(b.scared<=0){b.scared=null;escape(b,p);}}
            }
            if(b.state==='fly'){
                const P=b.path;P.t=Math.min(1,P.t+dt/P.dur);
                bezier(P,P.t,cur);bezier(P,Math.min(1,P.t+.02),nxt);
                const vx=nxt.x-cur.x,vy=nxt.y-cur.y,vz=nxt.z-cur.z,h=Math.hypot(vx,vz);
                if(h>1e-5)b.yaw=Math.atan2(vx,vz);
                const climb=Math.atan2(vy,h+1e-5);
                b.pitch+=(-climb*.6-b.pitch)*Math.min(1,dt*6);
                b.x=cur.x;b.y=cur.y;b.z=cur.z;
                b.spread=Math.min(1,b.spread+dt*6);
                // flap while climbing, glide on the way down, beat again to land
                const gliding=climb<-.12&&P.t<.88&&b.kind!=='sparrow';
                const beat=gliding?0:H.amp;
                b.flapAmp=(b.flapAmp??H.amp)+(beat-(b.flapAmp??H.amp))*Math.min(1,dt*5);
                b.flapPhase+=dt*H.flap*6.283*(P.t>.9?1.2:1);
                b.flap=.15+b.flapAmp*Math.sin(b.flapPhase)+(gliding?.08:0);
                if(b.kind==='sparrow'){ // little birds fly in bursts: flap, fold, flap
                    const burst=Math.sin(t*3+b.flapPhase*.02)>-.3;
                    if(!burst&&P.t<.85){b.flap=.1;b.spread=Math.max(.15,b.spread-dt*10);}
                }
                if(P.t>=1){
                    if(P.land==='gone'){removeBird(b);if(b.group&&!b.group.birds.length)removeGroup(b.group);continue;}
                    land(b,P.land,P.to);b.yaw+=rand(-.4,.4);
                }
            }else{
                // ---- on the ground, a perch or the water ----
                b.spread=Math.max(0,b.spread-dt*4);b.flap*=Math.max(0,1-dt*8);
                b.pitch+=((b.dab>0?1.45:0)-b.pitch)*Math.min(1,dt*(b.dab>0?3:4));
                b.timer-=dt;
                if(b.state==='swim'){
                    // paddle slowly, now and then tip up to feed (tail in the air)
                    if(b.dab>0)b.dab-=dt;
                    else if(b.timer<=0){
                        b.timer=rand(2,6);
                        if(Math.random()<.3)b.dab=rand(1.5,3);
                        else b.goalYaw=b.yaw+rand(-1.5,1.5);
                    }
                    if(b.goalYaw!=null)b.yaw+=(b.goalYaw-b.yaw)*Math.min(1,dt*1.2);
                    if(b.dab<=0){
                        const sp=.18,nx=b.x+Math.sin(b.yaw)*sp*dt,nz=b.z+Math.cos(b.yaw)*sp*dt;
                        if(water(nx,nz)&&water(nx+Math.sin(b.yaw)*.8,nz+Math.cos(b.yaw)*.8)){b.x=nx;b.z=nz;}else b.goalYaw=b.yaw+Math.PI*rand(.6,1.2);
                    }
                    // keep a little away from the partner
                    for(const o of b.group.birds)if(o!==b&&o.state==='swim'){const ox=b.x-o.x,oz=b.z-o.z,d=Math.hypot(ox,oz);if(d<.7&&d>1e-3){
                        const x=b.x+ox/d*.2*dt,z=b.z+oz/d*.2*dt;
                        if(water(x,z)){b.x=x;b.z=z;}
                    }}
                    b.y=(waterHeight?.(b.x,b.z,t)??riverLevel)-.035+Math.sin(t*1.3+b.flapPhase)*.008;
                    b.head+=((b.timer%3<.4?.35:0)-b.head)*Math.min(1,dt*4);
                }else{
                    if(b.timer<=0){
                        b.timer=rand(.8,3);
                        const r=Math.random();
                        if(b.high){
                            // on a branch or a ridge: look around, sometimes fly down to feed
                            b.peck=0;b.lookGoal=rand(-1,1);
                            if(r<.12&&b.kind!=='crow'||r<.05){
                                const s=spotNear(b,1,6,landable,6);
                                if(s&&Math.hypot(s.x-p.x,s.z-p.z)>H.fear*1.5)fly(b,{x:s.x,y:standY(s.x,s.z),z:s.z,land:'ground'});
                            }
                        }else{
                            if(r<.45){b.peck=rand(.6,1.6);b.lookGoal=0;}
                            else if(r<.85){b.walk=rand(.5,1.6);b.yaw+=rand(-1.4,1.4);b.peck=0;}
                            else {b.lookGoal=rand(-1,1);b.peck=0;}
                            // back up to the tree now and then
                            if(r>.96&&b.group.home?.perch){const s=seat(b.group.home.perch);if(s)fly(b,{...s,land:'perch'});}
                            // stay near home
                            const home=b.group.home;
                            if(home&&Math.hypot(b.x-home.x,b.z-home.z)>(home.spread||3)+2)b.yaw=Math.atan2(home.x-b.x,home.z-b.z);
                        }
                    }
                    if(b.state==='fly')continue;
                    // pecking: quick dips of the head
                    if(b.peck>0){b.peck-=dt;b.head=.95*Math.max(0,Math.sin(t*(b.kind==='sparrow'?14:9)+b.flapPhase))+.35;}
                    else b.head+=(0-b.head)*Math.min(1,dt*8);
                    b.look+=(b.lookGoal-b.look)*Math.min(1,dt*(b.kind==='sparrow'?14:5));
                    if(Math.random()<dt*(b.kind==='sparrow'?1.5:.5))b.lookGoal=rand(-1,1)*(b.high?1:.6);
                    // walking (pigeons and crows strut with the head bobbing, sparrows hop)
                    b.hopY=0;
                    if(b.walk>0&&!b.high){
                        b.walk-=dt;
                        const sp=H.walk||H.hop*5,nx=b.x+Math.sin(b.yaw)*sp*dt,nz=b.z+Math.cos(b.yaw)*sp*dt;
                        if(landable(nx,nz)){b.x=nx;b.z=nz;b.y=standY(nx,nz);}else{b.walk=0;b.yaw+=Math.PI*.7;}
                        if(H.walk)b.head=.18*Math.sin(t*12+b.flapPhase);
                        else{b.hopY=.035*Math.abs(Math.sin(t*9+b.flapPhase));}
                    }
                }
                b.talk-=dt;
                if(b.talk<=0){b.talk=rand(...H.talk);if(dist<REACH)call(b.kind,b,p,0);}
            }
        }
        // ---- real models for the nearest birds ----
        for(const b of birds)b.real=false;
        if(models)for(const kind in real){
            if(!models.ready(kind))continue;
            const L=real[kind],flies=models.flies(kind),near=[];
            for(const b of birds){
                if(b.kind!==kind||(b.state==='fly'&&!flies))continue;
                const d=Math.hypot(b.x-p.x,b.z-p.z);
                if(d<L.reach+(b.__model?3:0))near.push([d,b]);
            }
            near.sort((a,c)=>a[0]-c[0]);
            for(let i=0;i<near.length&&i<L.n;i++){
                const b=near[i][1],c=models.take(kind,b);if(!c)break;
                b.real=true;
                c.root.position.set(b.x,b.y,b.z);
                c.root.rotation.set(b.state==='fly'?b.pitch:0,b.yaw,0);
                // what the bird is doing → which clip plays
                let role='idle',speed=1;
                if(b.state==='fly'){
                    const since=b.path?b.path.t*b.path.dur:1;
                    role=since<.35&&kind==='sparrow'?'takeoff':'fly';
                    speed=kind==='sparrow'?1.3:1.1;
                }else if(b.peck>0)role='peck';
                else if(b.walk>0&&!b.high){role='walk';speed=kind==='pigeon'?1.6:1.2;}
                else if(Math.abs(b.look)>.6)role='look';
                c.hold=(c.hold||0)-dt;
                if(role!==c.role&&(c.hold<=0||role==='fly'||role==='takeoff'||c.role==='fly'||c.role==='takeoff')){models.play(c,role,{speed});c.hold=.7;}
                else if(c.role===role)c.actions[role].timeScale=speed;
            }
            models.sweep(kind,dt);
        }
        // ---- write the instances ----
        for(const k in meshes)meshes[k].used=0;
        for(const b of birds){
            if(b.real)continue;
            const M=meshes[b.kind];if(M.used>=M.mesh.instanceMatrix.count)continue;
            const i=M.used++;
            euler.set(b.pitch+(b.state==='fly'?birdKinds[b.kind].tilt:0),b.yaw,0);quat.setFromEuler(euler);
            matrix.compose(at.set(b.x,b.y+b.hopY,b.z),quat,one);M.mesh.setMatrixAt(i,matrix);
            M.pose.setXYZW(i,b.flap,b.spread,b.head,b.look);
        }
        for(const k in meshes){
            const M=meshes[k];M.mesh.count=M.used;
            if(M.used){M.mesh.instanceMatrix.needsUpdate=true;M.pose.needsUpdate=true;}
        }
    }
    return {update,get birds(){return birds;},get groups(){return groups;},get perches(){return perches;},forget(){cityObjects=null;},skyFlock};
}
