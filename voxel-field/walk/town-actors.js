'use strict';

// Вдали от героя остаются расписание и координаты. Загружаем модели
// по одной, только когда игрок подходит к жителю.
function createTownLife(THREE,{scene,city,collision,player,playerHeight,mobile,shadow,map,makeProp,prepare}){
    const store={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)};
    const now=TownLife.clock(store),notes=TownStories.notebook(store);
    const journal=TownArt.journal(store);
    let studio,apples;
    const surface=(x,z)=>globalThis.fishingPiers?.deckAt(x,z)??city.floorAt(x,z)??city.surface(x,z);
    let revision=-1,town,states,total,loading=false,check=0,active=[],rod,rain;
    const eye=new THREE.Vector3(),playerEyes=playerHeight?playerHeight*.91:1.48;
    const company=[],doors=[],up=new THREE.Vector3(0,1,0),hand=new THREE.Vector3(),along=new THREE.Vector3(),pole=new THREE.Vector3();
    function read(){
        total=now();
        const date=Math.floor(total/TownLife.day);
        if(revision!==cityPlan.revision||town?.[0].date!==date){
            town=TownLife.build(cityPlan,globalThis.fishingPiers?.piers,date);
            revision=cityPlan.revision;
        }
        states=town.map(r=>{
            const slot=company[r.i];
            if(slot?.actor?.body.visible&&(slot.delay||slot.pass)&&r.agenda.includes(slot.sample.at)){
                return slot.sample;
            }
            return TownLife.sample(town,r,total);
        });
        return {town,states,total};
    }
    read();
    // Горожане тоже записаны в общем мозге TownBrain: одно расписание мира знает,
    // где каждый житель (дворники, хутор, горожане). Место считает TownLife.
    if(typeof TownBrain!=='undefined')for(const r of town)TownBrain.role('town.'+r.i,{name:r.name,job:r.job,
        sample:t=>{
            if(revision!==cityPlan.revision||town[0].date!==Math.floor(t/TownLife.day))read();
            const s=TownLife.sample(town,town[r.i],t);
            return {...s,indoor:s.indoors,label:s.action,place:s.at.where,working:s.atWork};
        }});
    townPanel({read,notes,locate:i=>map.locate(()=>{
        const s=read().states[i];
        return {x:s.x,z:s.z,name:town[i].name+' · '+s.action};
    })});
    function canopy(i){
        const group=new THREE.Group(),fabric=new THREE.MeshLambertMaterial({color:
            [0x187568,0xb74355,0xe7a33c,0x5265aa,0x417a99,0x993f36,0xd36d94,0x56814a][i],side:THREE.DoubleSide});
        const top=new THREE.Mesh(new THREE.SphereGeometry(.71,12,5,0,Math.PI*2,0,1.44),fabric);
        top.scale.y=.49;
        const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.009,.012,1.24,8),new THREE.MeshLambertMaterial({color:0x43392f}));
        shaft.position.y=-.23;group.add(top,shaft);return group;
    }
    // Ноль модели находится на ручке. Вторая рука остаётся свободной для зонта.
    const gripAxis=new THREE.Vector3();
    function bag(kind){
        const order=kind==='order';
        const g=new THREE.Group();
        function part(geometry,color,y){
            const mesh=new THREE.Mesh(geometry,new THREE.MeshLambertMaterial({color}));
            mesh.position.y=y;g.add(mesh);return mesh;
        }
        part(new THREE.BoxGeometry(.19,.26,.32),order?0x98633e:0xd8a860,-.254);
        part(new THREE.BoxGeometry(.2,.049,.33),order?0x962f23:0x307759,-.145);
        const handle=part(new THREE.TorusGeometry(.104,.011,6,12,Math.PI),0x654932,-.104);
        handle.rotation.y=Math.PI/2;
        if(kind==='apples'){
            for(const side of [-1,1])for(const row of [-1,0,1]){
                const apple=part(new THREE.SphereGeometry(.049,8,6),row?0xca3421:0xfbad32,-.113);
                apple.position.set(.044*side,-.11,row*.093);
            }
        }else if(!order){
            const bread=part(new THREE.SphereGeometry(.05,10,7),0xbe772f,-.096);
            bread.scale.y=2.15;bread.rotation.x=-.36;bread.position.z=-.087;
            const leaves=part(new THREE.IcosahedronGeometry(.078,1),0x69a740,-.108);
            leaves.position.z=.066;
        }
        scene.add(g);return g;
    }
    function carry(slot,s,i){
        const {actor}=slot,{body}=actor;
        const giving=i===4&&(s.carry==='apples'||s.handoff);
        const side=giving?1:-1,grip=giving?actor.grip.r:actor.grip.l;
        const sway=s.walk&&!s.waiting?Math.sin(s.meters*4.2)*.073:0;
        const k=s.handoff;
        hand.set(side*(.34-.11*k),actor.height*.468+(.99-actor.height*.468)*k,-.105+sway-.505*k);
        body.localToWorld(hand);
        gripAxis.set(0,0,1).applyQuaternion(body.quaternion);
        along.set(-side*.38,-1,-.08).applyQuaternion(body.quaternion);
        pole.set(.6*side,-1,.6).applyQuaternion(body.quaternion);
        grip.reach(hand,gripAxis,along,pole,s.carry?1:k);
        grip.close(1,true);
        if(!s.carry)return;
        // Одна сумка даже во время паузы одного из собеседников.
        const parcel=s.carry==='apples'?(apples??=bag('apples')):(slot[s.carry]??=bag(s.carry));
        slot.bag=parcel;
        grip.point(parcel.position);
        parcel.quaternion.copy(body.quaternion);
        parcel.rotateX(-sway*1.6);
        parcel.visible=true;
    }
    function shower(dt,wet){
        const p=player.position;
        // Дождь и снег теперь везде рисует weather.js; эти капли — только если его нет.
        const show=wet&&typeof WorldWeather==='undefined'&&!city.busy&&p.x>3&&p.x<98&&p.z>-66&&p.z<82&&!cityPlan.liveAt(p.x,p.z,0)?.house;
        if(!show){if(rain)rain.visible=false;return;}
        if(!rain){
            const pos=new THREE.BufferAttribute(new Float32Array(6*(mobile?350:610)),3);
            for(let i=0;i<pos.count;i+=2)pos.setXYZ(i,(i*3.729%16)-8,i*5.19%10,(i*7.319%17)-8.5);
            rain=new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',pos),
                new THREE.LineBasicMaterial({color:0xd7e9f8,transparent:true,opacity:.54,depthWrite:false}));
            rain.frustumCulled=false;scene.add(rain);
        }
        rain.visible=true;rain.position.copy(p);
        const pos=rain.geometry.attributes.position;
        for(let i=0;i<pos.count;i+=2){
            const y=(pos.getY(i)-dt*12+10)%10;
            pos.setY(i,y);pos.setXYZ(i+1,pos.getX(i)+.04,y-.29,pos.getZ(i));
        }
        pos.needsUpdate=true;
    }
    function load(i){
        const r=town[i],look=PersonLook.citizen(PersonLook.presets[r.look],'town-'+r.i,r.i===6),slot=company[i]={};
        loading=true;
        loadForestActor('resident',r.i===6?1.4:PersonLook.BASES[look.base],look.base,look).then(actor=>{
            const body=actor.body;
            // Измеряем подошвы в исходной стойке до скрытия модели и подготовки GPU.
            slot.gait=createResidentGait(actor,{support:surface});
            body.name='citizen-'+i;body.visible=false;scene.add(body);shadow(body);
            slot.free=(x,z)=>collision.free(x,z,.31)&&!active.some(a=>{
                const other=company[a.i]?.actor?.body;
                return a.i!==i&&other?.visible&&Math.hypot(x-other.position.x,z-other.position.z)<.62;
            });
            const target={body,actor,height:actor.height,id:'town-'+i,name:r.name,model:look.base,
                portrait:'models/look-'+r.look+'.jpg?v=people7',citizen:true,joy:()=>Math.min(100,55+slot.goodwill),
                greeting:()=>TownStories.greeting(town[i],slot.sample,notes.read(i)),
                reply:topic=>TownStories.reply(town[i],slot.sample,notes.read(i),topic,slot.sample.at.lesson?journal.read(town,now()).pick:null),
                picture:i===1||i===6?()=>journal.read(town,now()):null,
                suggest(id){
                    if((i!==1&&i!==6)||!journal.choose(town,now(),id))return false;
                    notes.visit(i,town[i].date);
                    actor.react('smile');
                    return true;
                },
                act(kind){
                    notes.visit(i,town[i].date);
                    const t=Date.now();
                    if(t-slot.last<20000)return 0;
                    slot.last=t;const old=slot.goodwill;
                    slot.goodwill=Math.min(45,old+(kind==='joke'?8:4));return slot.goodwill-old;
                }};
            const uniform=careerUniform(THREE,actor);
            // Show the person only once the video card has built their surfaces
            // (gpu-warm.js prepareObject). Otherwise the first frame with them froze.
            return Promise.resolve(prepare&&prepare(body)).then(()=>{
                Object.assign(slot,{actor,target,uniform,last:0,goodwill:0,elapsed:0,delay:0});
            });
        }).catch(err=>{slot.retry=Date.now()+60000;console.warn('town',r.name,err);}).finally(()=>{loading=false;});
    }
    function select(talking){
        const p=player.position,near=[];
        for(const r of town){
            const slot=company[r.i],held=talking&&talking===slot?.target;
            const s=states[r.i];
            const d=Math.hypot(p.x-s.x,p.z-s.z);
            if(held||(!s.indoors&&d<(slot?.actor?.body.visible?40:34)))near.push({i:r.i,d,
                priority:held?-1:Math.max(0,d-(slot?.actor?.body.visible ? .6 : 0))});
        }
        near.sort((a,b)=>a.priority-b.priority);
        active=near.slice(0,mobile?4:6);
        for(const [i,c] of company.entries())if(c?.actor&&!active.some(a=>a.i===i))c.actor.body.visible=false;
        for(const {i} of active)if(!loading&&(!company[i]||company[i].retry<Date.now()))load(i);
    }
    function walkDog(slot,r,s,dt,held){
        if(!slot.dog){
            slot.dog={};
            loadForestActor('husky',.62,'husky-real').then(actor=>{
                const collar=new THREE.Mesh(new THREE.TorusGeometry(.066,.009,6,16),
                    new THREE.MeshLambertMaterial({color:r.dog.color}));
                collar.position.set(0,.43,-.205);collar.rotation.x=.75;
                actor.body.add(collar);
                actor.joints.BN_Neck_01_?.attach(collar);
                actor.body.name='town-dog-'+r.i;
                slot.dog=actor;actor.body.visible=false;scene.add(actor.body);shadow(actor.body);
            }).catch(err=>{slot.dog.retry=Date.now()+60000;console.warn('town dog',err);});
        }
        const dog=slot.dog;
        if(dog.retry<Date.now())slot.dog=null;
        if(!dog.body)return;
        const p=TownLife.companion(r,s);
        if(slot.pass)TownPassage.apply(slot.pass,p,Math.min(s.meters,s.at.length)-1.05);
        const body=dog.body;body.visible=true;
        body.position.set(p.x,surface(p.x,p.z),p.z);
        const turn=p.yaw-body.rotation.y;
        body.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*9));
        const anim=s.waiting||held?'idle':p.anim||(s.walk?'walk':'idle');
        dog.play(anim,anim==='walk'?27:19,dt);
        return body;
    }
    function update(dt,talking){
        if((check-=dt)<=0){
            read();select(talking);check=.32;
        }
        const stamp=now(),wet=TownLife.raining(stamp);
        shower(dt,wet);
        // Прохожий сдвигает створки, не открывая игроку меню заведения.
        doors.length=0;
        for(const door of city.doors)if(door.room){
            door.passer=false;
            doors.push(door);
        }
        studio?.hide();
        if(rod)rod.visible=false;
        for(const c of company){
            if(c?.dog?.body)c.dog.body.visible=false;
            if(c?.meal)c.meal.visible=false;
            if(c?.bag)c.bag.visible=false;
        }
        for(const {i,d} of active){
            const slot=company[i];
            if(!slot?.actor)continue;
            const {actor,target}=slot,body=actor.body,r=town[i],held=target===talking;
            // Короткая беседа не сдвигает человека с места. После неё
            // он продолжает по той же дорожке, понемногу наверстывая время.
            const paused=held||!!(talking&&slot.sample?.meeting&&company[r.friend]?.target===talking);
            if(paused)slot.delay=Math.max(0,stamp-slot.stamp);
            else if(!body.visible)slot.delay=0;
            else slot.delay=Math.max(0,slot.delay-dt*.18);
            const next=stamp-slot.delay,previous=slot.sample;
            let s=paused?previous:TownLife.sample(town,r,next);
            if(!paused&&body.visible&&next>=slot.stamp&&next-slot.stamp<.5){
                const nearby=Math.abs(body.position.y-player.position.y)<1.3;
                s=TownPassage.step(slot,s,previous,nearby?player.position:null,slot.free);
                if(s.waiting)slot.delay=stamp-slot.stamp;
                // Наверстать паузу за столиком или на остановке, не ускоряя следующий выход.
                else if(slot.delay&&!s.walk&&TownLife.sample(town,r,stamp).at===s.at)slot.delay=0;
            }else if(!paused)slot.pass=null;
            slot.stamp=stamp-slot.delay;
            slot.sample=s;
            const wasVisible=body.visible;
            body.visible=!s.indoors;
            if(!body.visible)continue;
            let room;
            for(const door of doors){
                if(Math.abs(s.x-door.x)<1.65&&Math.abs(s.z-door.z)<1.65)door.passer=true;
                if(door.room.plan.contains(s.x,s.z))room=door.room;
            }
            const sheltered=!!room;
            const working=room?.item.s===r.work&&s.minute<r.end;
            slot.uniform(working?(i===0?'doctor':i===2?'cook':''):'');
            const moved=Math.hypot(body.position.x-s.x,body.position.z-s.z);
            const first=!wasVisible||moved>2;
            body.position.set(s.x,surface(s.x,s.z),s.z);
            const peer=company[r.friend],together=!held&&s.meeting&&peer?.actor?.body.visible&&
                peer.sample?.meeting&&peer.target!==talking&&body.position.distanceToSquared(peer.actor.body.position)<5;
            if(d>7)slot.greeted=false;
            slot.hello=Math.max(0,(slot.hello||0)-dt);
            const lesson=s.at.lesson&&!s.walk,painting=lesson&&i===6;
            const showing=s.showing&&together;
            const watchingDog=s.at.dog&&!s.walk&&s.at.where!=='home'&&!held;
            if(!lesson&&!held&&!slot.greeted&&d<3.1&&!s.walk&&s.at.anim==='idle'&&!s.meeting&&!wet&&
                notes.read(i).days&&collision.clearInteraction(s.x,s.z,player.position.x,player.position.z)){
                slot.greeted=true;slot.hello=2;
            }
            const greeting=slot.hello>0&&!held&&!s.walk&&!s.meeting;
            const dog=s.at.dog&&walkDog(slot,r,s,dt,held);
            const yaw=held||greeting?Math.atan2(s.x-player.position.x,s.z-player.position.z):
                watchingDog&&dog?Math.atan2(s.x-dog.position.x,s.z-dog.position.z):
                showing?Math.sign(s.yaw)*1.89:s.yaw;
            // Дать опорной ноге время разгрузиться при повороте к собеседнику.
            const turn=yaw-body.rotation.y,angle=Math.atan2(Math.sin(turn),Math.cos(turn));
            const limit=s.walk&&!paused&&!s.waiting?8:5;
            body.rotation.y+=first?angle:THREE.MathUtils.clamp(angle*(1-Math.exp(-dt*10)),-limit*dt,limit*dt);
            const fish=!held&&!s.walk&&s.at.anim==='fish';
            if(fish){
                if(!rod){rod=fishingRod();scene.add(rod);}
                rod.visible=true;
            }
            const umbrella=wet&&!sheltered&&!fish;
            if(umbrella&&!slot.umbrella){
                slot.umbrella=canopy(i);slot.umbrella.position.set(.22,actor.height+.065,-.25);
                body.add(slot.umbrella);
            }
            if(slot.umbrella)slot.umbrella.visible=umbrella;
            const activity=s.tasting&&together?'eat':s.at.anim;
            const meal=!held&&!s.walk&&!umbrella&&['eat','drink'].includes(activity);
            if(meal&&slot.meal)slot.meal.visible=true;
            if(s.carry&&slot[s.carry])slot[s.carry].visible=true;
            slot.elapsed+=dt;
            // Вдали движения обновляются реже: 20 раз в секунду дальше 12 м, 10 — дальше 22 м.
            // Кто за кадром (resident-lod.js не рисует его), тот 4 раза в секунду: видна только тень.
            const view=actor.joints.hips?.userData.lodView;
            const every=d<=12?0:view?.hidden?.25:d>22?.1:.05;
            if(!lesson&&!showing&&!s.handoff&&s.carry!=='apples'&&!first&&every&&slot.elapsed<every)continue;
            // Партнёры смотрят друг на друга и по очереди реагируют на реплики.
            let focus=null;
            if(together){
                focus=eye.copy(peer.actor.body.position);eye.y+=peer.actor.height*(peer.sample.showing ? .68 : .91);
            }else if(held||greeting||s.waiting){
                focus=eye.copy(player.position);eye.y+=playerEyes;
            }else if(watchingDog&&dog){
                focus=eye.copy(dog.position);eye.y+=.48;
            }else if(lesson){
                const child=painting?s:states[6];
                if(child.at.lesson&&!child.walk)focus=eye.set(child.x-.55,body.position.y+.96,child.z-.10);
            }
            actor.life?.lookAt(focus);
            if(greeting&&!slot.waved){actor.gesture('wave');actor.react('smile');}
            slot.waved=greeting;
            if(together&&!umbrella&&!showing&&!meal&&!s.carry&&!s.handoff){
                const beat=Math.floor((s.minute-s.meetAt)/3);
                if(beat!==slot.beat&&beat%2===i%2){
                    if(beat<2)actor.gesture('wave');
                    else if(beat%5===i%2)actor.gesture('laugh');
                    actor.react('smile');
                }
                slot.beat=beat;
            }else slot.beat=null;
            const stepping=!paused&&s.handoff>0&&s.handoff<.625;
            const anim=held||s.waiting?'idle':s.walk||stepping?'walk':activity;
            // Темп зависит от пройденного пути, включая обход и наверстывание
            // паузы. Вдали и при передаче корзины с шагом назад оставляем клипы.
            const near=d<(mobile?6:10)+(slot.grounded?1.5:0);
            const ground=near&&!s.handoff&&(anim==='idle'||anim==='walk');
            if(slot.grounded&&(first||!ground))slot.gait.reset();
            if(ground){
                const pace=anim==='walk'?(first||!dt?r.speed:moved/dt):0;
                slot.gait.update(dt,pace);
            }else actor.play(anim,stepping?11:anim==='walk'?24*r.speed/1.4:24,slot.elapsed);
            slot.grounded=ground;
            slot.elapsed=0;
            if(painting||showing){
                studio??=townStudio(THREE,scene);
                studio.draw(actor,s,journal.read(town,stamp),!held&&!umbrella);
            }
            if(s.carry||s.handoff)carry(slot,s,i);
            if(fish)poseFishingRod(actor,rod,1);
            if(meal){
                const kind=activity;
                if(!slot[kind]){
                    slot[kind]=makeProp(kind==='drink'?'sip':'bite');
                    scene.add(slot[kind]);
                }
                slot.meal=slot[kind];
                poseMouthProp(actor,{kind,mouthProp:slot.meal,spot:{pose:'stand'},k:1,t:(stamp-s.at.arrive)*1.5%4});
            }
            if(slot.umbrella?.visible){
                body.updateMatrixWorld(true);
                hand.set(.22,actor.height*.69,-.25);body.localToWorld(hand);
                along.set(-.4,0,-1).applyQuaternion(body.quaternion);
                pole.set(.6,-1,.65).applyQuaternion(body.quaternion);
                actor.grip.r.reach(hand,up,along,pole);actor.grip.r.close(1,true);
            }
        }
    }
    return {update,get rainVisible(){return !!rain?.visible;},get minute(){return now()%TownLife.day;},targets:()=>company.filter(c=>c?.actor?.body.visible).map(c=>c.target)};
}
