'use strict';

// Вдали от героя остаются расписание и координаты. Загружаем модели
// по одной, только когда игрок подходит к жителю.
function createTownLife(THREE,{scene,city,player,mobile,shadow,map,makeProp}){
    const now=TownLife.clock({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v)});
    const surface=(x,z)=>globalThis.fishingPiers?.deckAt(x,z)??city.surface(x,z);
    let revision=-1,town,states,total,loading=false,check=0,active=[],rod,rain;
    const company=[],up=new THREE.Vector3(0,1,0),hand=new THREE.Vector3(),along=new THREE.Vector3(),pole=new THREE.Vector3();
    function read(){
        if(revision!==cityPlan.revision){
            town=TownLife.build(cityPlan,globalThis.fishingPiers?.piers);
            revision=cityPlan.revision;
        }
        total=now();
        states=town.map(r=>TownLife.sample(town,r,total));
        return {town,states,total};
    }
    read();
    townPanel({read,locate:i=>map.locate(()=>{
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
    function shower(dt,wet){
        const p=player.position;
        const show=wet&&!city.busy&&p.x>3&&p.x<98&&p.z>-66&&p.z<82&&!cityPlan.liveAt(p.x,p.z,0)?.house;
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
        const r=town[i],look=PersonLook.presets[r.look],slot=company[i]={};
        loading=true;
        loadForestActor('resident',r.i===6?1.4:PersonLook.BASES[look.base],look.base,look).then(actor=>{
            const body=actor.body;
            body.name='citizen-'+i;body.visible=false;scene.add(body);shadow(body);
            const target={body,actor,height:actor.height,id:'town-'+i,name:r.name,model:look.base,
                portrait:'models/look-'+r.look+'.jpg?v=people5',citizen:true,joy:()=>Math.min(100,55+slot.goodwill),
                greeting:()=>r.job+' · '+slot.sample.action,
                reply:()=>slot.sample.meeting?'Мы как раз встретились! Мой друг — '+town[r.friend].name+'.':
                    slot.sample.at.where==='pier'?'Тише… кажется, клюёт!':slot.sample.walk?'Сейчас иду по делам. '+r.line:r.line,
                act(kind){
                    const t=Date.now();
                    if(t-slot.last<20000)return 0;
                    slot.last=t;const old=slot.goodwill;
                    slot.goodwill=Math.min(45,old+(kind==='joke'?8:4));return slot.goodwill-old;
                }};
            Object.assign(slot,{actor,target,last:0,goodwill:0,elapsed:0,delay:0});
        }).catch(err=>{slot.retry=Date.now()+60000;console.warn('town',r.name,err);}).finally(()=>{loading=false;});
    }
    function select(talking){
        const p=player.position,near=[];
        for(const r of town){
            const s=states[r.i],slot=company[r.i],held=talking&&talking===slot?.target;
            const d=Math.hypot(p.x-s.x,p.z-s.z);
            if(held||(!s.indoors&&d<(slot?.actor?.body.visible?40:34)))near.push({i:r.i,d:held?-1:d});
        }
        near.sort((a,b)=>a.d-b.d);
        active=near.slice(0,mobile?4:6);
        for(const [i,c] of company.entries())if(c?.actor&&!active.some(a=>a.i===i))c.actor.body.visible=false;
        for(const {i} of active)if(!loading&&(!company[i]||company[i].retry<Date.now()))load(i);
    }
    function walkDog(slot,r,s,dt){
        if(!slot.dog){
            slot.dog={};
            loadForestActor('husky',.62).then(actor=>{
                slot.dog=actor;actor.body.visible=false;scene.add(actor.body);shadow(actor.body);
            }).catch(err=>{slot.dog.retry=Date.now()+60000;console.warn('town dog',err);});
        }
        const dog=slot.dog;
        if(dog.retry<Date.now())slot.dog=null;
        if(!dog.body)return;
        const p=TownLife.companion(r,s);
        const body=dog.body;body.visible=true;
        body.position.set(p.x,surface(p.x,p.z),p.z);
        body.rotation.y=p.yaw;
        dog.play(s.walk?'walk':'idle',s.walk?27:19,dt);
    }
    function update(dt,talking){
        if((check-=dt)<=0){
            read();select(talking);check=.32;
        }
        const stamp=now(),wet=TownLife.raining(stamp);
        shower(dt,wet);
        if(rod)rod.visible=false;
        for(const c of company){
            if(c?.dog?.body)c.dog.body.visible=false;
            if(c?.meal)c.meal.visible=false;
        }
        for(const {i,d} of active){
            const slot=company[i];
            if(!slot?.actor)continue;
            const {actor,target}=slot,body=actor.body,r=town[i],held=target===talking;
            // Короткая беседа не сдвигает человека с места. После неё
            // он продолжает по той же дорожке, понемногу наверстывая время.
            if(held)slot.delay=Math.max(0,stamp-slot.stamp);
            else if(!body.visible)slot.delay=0;
            else slot.delay=Math.max(0,slot.delay-dt*.18);
            slot.stamp=stamp-slot.delay;
            const s=slot.sample=TownLife.sample(town,r,slot.stamp);
            body.visible=!s.indoors;
            if(!body.visible)continue;
            const first=!slot.placed||Math.hypot(body.position.x-s.x,body.position.z-s.z)>2;
            slot.placed=true;
            body.position.set(s.x,surface(s.x,s.z),s.z);
            const yaw=held?Math.atan2(s.x-player.position.x,s.z-player.position.z):s.yaw;
            const turn=yaw-body.rotation.y;
            body.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(first?1:1-Math.exp(-dt*10));
            const fish=!held&&!s.walk&&s.at.anim==='fish';
            if(s.at.dog)walkDog(slot,r,s,dt);
            if(fish){
                if(!rod){rod=fishingRod();scene.add(rod);}
                rod.visible=true;
            }
            if(wet&&!fish&&!slot.umbrella){
                slot.umbrella=canopy(i);slot.umbrella.position.set(.22,actor.height+.065,-.25);
                body.add(slot.umbrella);
            }
            if(slot.umbrella)slot.umbrella.visible=wet&&!fish;
            const meal=!held&&!s.walk&&!wet&&['eat','drink'].includes(s.at.anim);
            if(meal&&slot.meal)slot.meal.visible=true;
            slot.elapsed+=dt;
            if(!first&&d>12&&slot.elapsed<(d>22?.1:.05))continue;
            const anim=held?'idle':s.walk?'walk':s.meeting&&Math.floor(stamp/4+i)%4===0?'wave':s.at.anim;
            actor.play(anim,anim==='walk'?24*r.speed/1.4:24,slot.elapsed);
            slot.elapsed=0;
            if(fish)poseFishingRod(actor,rod,1);
            if(meal){
                const kind=s.at.anim;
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
    return {update,targets:()=>company.filter(c=>c?.actor?.body.visible).map(c=>c.target)};
}
