'use strict';

// Loads are cubic metres, like the existing backhoe and tipper.
const pitOrders=[
    ['🪨',.05,298,81],['🏗️',.10,220,74],['🌼',.20,220,-12],
    ['🏘️',.35,150,90],['🏙️',.50,64,4]
];
function pitShift(earth,owns=()=>false){
    let order,dug=0,loaded=0,weighed=false,bucket=0,volume=0;
    function start(index,rig){
        if(order||!pitOrders[index]||rig.haul?.volume||rig.rear.carry)return false;
        order=pitOrders[index];dug=loaded=bucket=volume=0;weighed=false;
        return true;
    }
    function update(rig){
        if(!order)return;
        const [icon,need,x,z]=order,truck=rig.state.tipper,jcb=rig.state.jcb;
        const carry=rig.rear.carry,amount=rig.haul?.volume||0;
        if(rig.driving&&rig.machine==='jcb'&&Math.hypot(jcb.x-360,jcb.z-80)<20){
            dug+=Math.max(0,carry-bucket);
            loaded+=Math.min(Math.max(0,bucket-carry),Math.max(0,amount-volume));
        }
        bucket=carry;
        const driving=rig.driving&&rig.machine==='tipper';
        const near=(a,b)=>driving&&Math.hypot(truck.x-a,truck.z-b)<5;
        if(amount!==volume)weighed=false;
        const delivered=weighed&&amount>=need&&near(x,z)&&Math.abs(rig.speed)<.3;
        volume=amount;
        if(delivered){
            const rates=quarryPrices(quarrySites[1]);
            // The receiving station takes the full bed. Pay only the contracted volume.
            const pay=Math.max(1,Math.floor(need*10)*(owns()?rates.bag:rates.hired));
            if(rig.haul.handOver(amount,()=>earth.pay(-pay))){
                order=null;
                globalThis.BizLadder?.addSold(1);
                return {pay};
            }
        }
        if(amount<need){weighed=false;loaded=Math.min(loaded,amount);}
        if(loaded<need&&Math.hypot(jcb.x-360,jcb.z-80)>20&&!(rig.driving&&rig.machine==='jcb'))
            return {icon:'🚜',x:jcb.x,z:jcb.z};
        if(dug<need||loaded<need)return {icon:dug<need?'⛏️':'🚛',x:356,z:80};
        if(near(278,80)&&Math.abs(rig.speed)<.3)weighed=true;
        return weighed?{icon,x,z,kg:Math.round(amount*rig.haul.density)}:{icon:'⚖️',x:278,z:80};
    }
    return {start,update,cancel(){order=null;},get active(){return !!order;}};
}

function createWorldPit(T,scene,{city,earth,tractor,collision,ground}){
    const site=quarrySites[1],price=quarryPrices(site);
    const owns=()=>earth.family.pit_stone===1||quarryEstablished(quarryRecord(quarryJob(site).key));
    const shift=pitShift(earth,owns),solids=[];
    let yard,works,clock=0,chief,pending=false;
    function foreman(p,dt,night){
        const d=Math.hypot(p.x-268,p.z-78);
        if(chief&&d>48){
            chief.body.removeFromParent();
            VenueCrewKit.release(T,chief.body);
            chief=null;
        }
        if(!pending&&!chief&&d<24&&!night&&typeof VenueCrewKit!=='undefined'){
            pending=true;
            VenueCrewKit.person(T,4,1.78).then(actor=>{
                chief=actor;yard.add(actor.body);
                actor.body.position.set(268,16,78);
                pending=false;
            }).catch(e=>console.warn('Кар’єр',e));
        }
        if(!chief)return;
        const b=chief.body;
        b.visible=!night;
        if(night)return;
        b.rotation.y=VenueCrewKit.turn(b.rotation.y,Math.atan2(268-p.x,78-p.z),dt);
        chief.play('idle',24,dt);
        if(d<4&&!chief.greeted){chief.gesture('wave');chief.greeted=true;}
        if(d>8)chief.greeted=false;
    }
    collision.add((x0,z0,x1,z1,out)=>{
        if(x1<248||x0>430||z1<10||z0>150)return;
        for(const s of solids)if(x0<s.x+s.hw&&x1>s.x-s.hw&&z0<s.z+s.hd&&z1>s.z-s.hd)out.push(s);
    });
    function build(){
        yard=new T.Group();scene.add(yard);
        const plant=new T.Group();yard.add(plant);plant.position.set(277,1,79);
        works=quarryWorks(T,plant,{site:quarrySites[1],state:{line:[0,1,0]},status:()=>({level:3})},
            (x,z,w,d)=>solids.push({x:x+277,z:z+79,hw:w/2,hd:d/2,rot:0}));
        for(const [x,s,name] of [[261,'office','Контора'],[276,'cafe','Їдальня'],[291,'post','Майстерня']]){
            const o={id:'pit-'+s,t:'building',s,name,x,z:92,r:Math.PI,w:11,d:8,h:4};
            const plan=cityVenuePlan(o,cityPlan);
            solids.push(...plan.obstacles);
            city.addPitRoom(o,plan,yard);
        }
        for(const [x,color] of [[255,0xcaaa78],[302,0x847f77]]){
            const mound=new T.Mesh(new T.ConeGeometry(2.6,1.9,18,4),
                new T.MeshStandardMaterial({color,flatShading:true}));
            mound.position.set(x,16.9,69);yard.add(mound);
            solids.push({x,z:69,hw:1.9,hd:1.9,rot:0});
        }
        const deck=new T.Mesh(new T.BoxGeometry(9,.12,3.8),new T.MeshStandardMaterial({color:0x626970}));
        deck.position.set(278,16,80);yard.add(deck);
        const stones=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),
            new T.MeshStandardMaterial({color:0x93887b,flatShading:true}),240);
        const pose=new T.Object3D();
        for(let i=0;i<stones.count;i++){
            const a=i*2.4,r=56+i%6,x=360+Math.cos(a)*r,z=80+Math.sin(a)*r;
            pose.position.set(x,ground(x,z),z);pose.rotation.set(a,2*a,0);
            pose.scale.setScalar(.12+.09*(i%7));
            if(x<316&&z<90&&z>52)pose.scale.setScalar(0);
            pose.updateMatrix();stones.setMatrixAt(i,pose.matrix);
        }
        yard.add(stones);
    }
    const forward=new T.Vector3();
    const button=document.createElement('button'),menu=document.createElement('dialog');
    button.className='main';button.hidden=true;
    button.setAttribute('aria-label','Зміна');button.textContent='⛏️';
    menu.style.cssText='border:none;border-radius:20px;background:#fff9ef;max-width:90vw';
    document.body.append(button,menu);
    function choice(icon,action){
        const b=document.createElement('button');
        b.style.cssText='font-size:26px;min-width:56px;min-height:56px;border:0;border-radius:12px;background:#e1ebdc;margin:4px';
        b.textContent=icon;b.onclick=action;menu.append(b);return b;
    }
    button.onclick=()=>{
        menu.replaceChildren();
        if(shift.active)choice('🛑',()=>{shift.cancel();guide.hidden=true;menu.close();});
        else if(tractor.haul?.volume||tractor.rear.carry)menu.append('🚛 ↓');
        else pitOrders.forEach(([icon,n],i)=>choice(icon+' '+n*1000+' л',()=>{
            if(tractor.pitEquipment()&&shift.start(i,tractor))menu.close();
        }));
        if(!shift.active&&tractor.ownsLoader&&!owns()){
            const deed=choice('⛏️ '+price.land+' 🪙',()=>{
                if(quarryDeed(earth,site))menu.close();
            });
            deed.title='Купити частку кар’єру';
            deed.disabled=earth.family.coins<price.land;
        }
        choice('✕',()=>menu.close());menu.showModal();
    };
    const guide=document.createElement('output');
    guide.style.cssText='position:fixed;top:14%;left:50%;transform:translateX(-50%);background:#163438df;color:white;border-radius:20px;font:600 18px system-ui;padding:6px 12px;pointer-events:none;z-index:6';
    guide.hidden=true;document.body.append(guide);
    function update(p,dt,camera,night){
        const nearby=Math.hypot(p.x-278,p.z-80)<110;
        if(nearby&&!yard)build();
        if(yard)yard.visible=nearby;
        foreman(p,dt,night);
        if(nearby){
            if((clock+=dt)>3.2){clock=0;works.run(1);}
            works.update(dt);
        }
        button.hidden=night||tractor.driving||Math.hypot(p.x-268,p.z-78)>6;
        if(!button.hidden)WorldPins.set(button,{img:'icons/machines/jcb.webp',label:'Зміна',at:{x:268,y:18,z:78}});
        const goal=shift.update(tractor);
        if(!goal)return;
        guide.hidden=false;
        if(!shift.active){
            guide.textContent=goal.pay?'+'+goal.pay+' 🪙':'⚠️';
            setTimeout(()=>{if(!shift.active)guide.hidden=true;},3000);
            return;
        }
        const dx=goal.x-p.x,dz=goal.z-p.z;
        camera.getWorldDirection(forward);
        const angle=Math.atan2(dx*forward.z-dz*forward.x,dx*forward.x+dz*forward.z);
        const text=(goal.kg?'⚖️ '+goal.kg+' кг  ':'')+goal.icon+' '+'↑↖←↙↓↘→↗'[(Math.round(angle*4/Math.PI)+8)%8]+' '+Math.round(Math.hypot(dx,dz))+' м';
        if(guide.textContent!==text)guide.textContent=text;
    }
    return {update};
}
