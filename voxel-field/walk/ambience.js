'use strict';

// Snapshot at the listener, not at the elevated camera. Only the stereo axis follows the view.
function acousticScene(p,ground,riverLevel,context,plan){
    const {room,car,rain,trees=0,wind=0,minute=720,camera}=context;
    const outdoors=room ? .09 : car?.cab ? .28 : 1;
    const night=minute<330||minute>=1230;
    const right=camera?.matrixWorld?.elements;
    const pan=(x,z)=>right?Math.max(-.7,Math.min(.7,((x-p.x)*right[0]+(z-p.z)*right[2])/Math.max(4,Math.hypot(x-p.x,z-p.z)))):0;
    let shore=36,sx=0,sz=0;
    // Stop each ray at its nearest wet point. The weighted centroid avoids abrupt
    // left/right jumps along a straight shoreline or across a bridge.
    for(let i=0;i<12;i++){
        const dx=Math.cos(i*Math.PI/6),dz=Math.sin(i*Math.PI/6);
        for(let r=2;r<=32;r+=4)if(ground(p.x+dx*r,p.z+dz*r)<riverLevel){
            shore=Math.min(shore,r);
            sx+=dx*(34-r);sz+=dz*(34-r);break;
        }
    }
    let fountain=0,fountainPan=0;
    const near=plan?.liveAt(p.x,p.z,16);
    if(near)for(const o of plan.layout.items)if(o.t==='fountain'){
        const a=1-Math.hypot(o.x-p.x,o.z-p.z)/19;
        if(a>fountain){fountain=a;fountainPan=pan(o.x,o.z);}
    }
    const street=['asphalt','lane'].includes(near?.road?.kind)?Math.max(0,1-Math.max(0,near.roadGap)/16):0;
    return {room,night,outdoors,trees,car,street,rain,
        water:Math.max(0,1-shore/32),waterPan:pan(p.x+sx,p.z+sz),fountain,fountainPan,
        leaves:Math.min(1,wind)*(.16+.84*trees),
        zone:room||car?.model||(fountain>.3?'fountain':street>.3?'street':shore<14?'river':trees>.3?'forest':'meadow')};
}

function createAmbience(THREE,scene,world,ground,riverLevel,earth,environment=()=>({}),carState=()=>null){
    // ---------- sound ----------
    // Real recordings (CC0, see sounds/LICENSE.txt): footsteps per surface, a gentle stream
    // near water and soft wind. Each steps-*.mp3 holds several
    // steps, one every STEP_SLOT seconds, so the same step never plays twice in a row.
    const STEP_SLOT=.9;
    const stepSets={grass:[.198,.186,.191,.178,.159],dirt:[.257,.301,.252,.286,.251,.26,.272],gravel:[.219,.22,.225,.224,.22],
        stone:[.123,.125,.13,.128,.131],wood:[.291,.269,.268,.269,.265],carpet:[.185,.162,.162,.119,.119]};
    // How loud and how bright each surface is: the recordings are crisp, a soft filter keeps them calm.
    const stepTone={grass:{gain:.42,cut:5200},dirt:{gain:.40,cut:4200},gravel:{gain:.30,cut:5200},
        stone:{gain:.30,cut:3600},wood:{gain:.36,cut:4200},carpet:{gain:.45,cut:3000}};
    let audio=null,master=null;
    const buffers={};
    // Muting lives in the game menu (⚙ → «Звук включён / выключен»), shared with garden sounds.
    const isMuted=()=>typeof gardenSoundEnabled!=='undefined'&&!gardenSoundEnabled;
    let muted=isMuted(),stepClock=0,lastStep='',stepSide=1;
    function load(name){
        return fetch('sounds/'+name+'.mp3').then(r=>r.ok?r.arrayBuffer():Promise.reject(r.status))
            .then(data=>new Promise((ok,fail)=>audio.decodeAudioData(data,ok,fail)))
            .then(buffer=>{buffers[name]=buffer;return buffer;}).catch(()=>null);
    }
    const tracks=new Map(),pending=new Map();
    let sample={},nextPulse=0,timer=0,detail=1,previousCar=false,previousRoom='',lastCall=-1;
    function bufferFor(name){
        if(!pending.has(name))pending.set(name,load(name));
        return pending.get(name);
    }
    function bus(freq,pan){
        const gain=audio.createGain(),filter=audio.createBiquadFilter();
        filter.type='lowpass';filter.frequency.value=freq;filter.Q.value=.45;
        const stereo=audio.createStereoPanner?.();
        if(stereo){stereo.pan.value=pan;gain.connect(stereo).connect(master);}
        else gain.connect(master);
        filter.connect(gain);
        return {gain,filter,stereo};
    }
    // One decoder per recording. Inactive loops fade away before being released.
    function layer(id,name,level,freq,pan=0,rate=1){
        let b=tracks.get(id);
        const now=audio.currentTime;
        if(level<.002&&!b)return;
        if(!b){
            b=bus(freq,pan);tracks.set(id,b);b.gain.gain.value=0;
            bufferFor(name).then(buffer=>{
                if(!buffer||tracks.get(id)!==b)return;
                const s=b.src=audio.createBufferSource();
                s.buffer=buffer;s.loop=true;s.playbackRate.value=b.rate;
                s.connect(b.filter);s.start(0,Math.random()*buffer.duration);
            });
        }
        if(level<.002){
            b.since??=now;
            if(now-b.since>2){b.src?.stop();b.gain.disconnect();b.stereo?.disconnect();tracks.delete(id);return;}
        }else b.since=null;
        b.rate=rate;
        b.gain.gain.setTargetAtTime(level,now,id==='engine'?.07:.28);
        b.filter.frequency.setTargetAtTime(freq,now,.2);
        b.stereo?.pan.setTargetAtTime(pan,now,.16);
        b.src?.playbackRate.setTargetAtTime(rate,now,.09);
    }
    function play(name,gain,rate=1,pan=0,delay=0,cut=6500){
        const at=audio.currentTime+delay;
        bufferFor(name).then(buffer=>{
            if(!buffer||muted||document.hidden||audio.currentTime-at>.45)return;
            const b=bus(cut,pan),s=audio.createBufferSource();
            s.buffer=buffer;s.playbackRate.value=rate;b.gain.gain.value=gain;
            s.connect(b.filter);s.start(at);
        });
    }
    function mix(p,wet){
        const state=environment(p);
        sample=acousticScene(p,ground,riverLevel,state,typeof cityPlan==='undefined'?null:cityPlan);
        const {room,car,outdoors,water,waterPan,fountain,fountainPan,night,rain,street,leaves}=sample;
        if(state.treating&&audio.currentTime>=nextPulse){
            const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
            o.frequency.value=740;
            g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.018,t+.012);
            g.gain.exponentialRampToValueAtTime(.0001,t+.14);
            o.connect(g).connect(master);o.start();o.stop(t+.15);
            nextPulse=t+.91;
        }
        layer('river','river-loop',globalThis.WorldWeather?.winter?0:(.38*water*water+(wet?.08:0))*outdoors,650+2600*water,waterPan);
        layer('spray','spray',.3*fountain*fountain*outdoors,6700,fountainPan);
        layer('canopy','wind-loop',.17*leaves*outdoors,800+leaves*3800,0,.85+.32*leaves);
        layer('rain','shower',rain?.23*outdoors:0,car?.cab?1000:6300);
        layer('street','avenue',street*(night?.036:.115)*outdoors,car?.cab?450:1350);
        if(room!==previousRoom){
            if(room==='shop'||room==='bakery')play('bell',.11,room==='shop'?1:.87);
            detail=1+Math.random()*2;previousRoom=room;
        }
        if(!!car!==previousCar){
            play('latch',.45,car?.95:1.07,0,.65);
            previousCar=!!car;
        }
    }
    let lastHit;
    function vehicle(car){
        const speed=Math.min(1,Math.abs(car?.v||0)/14),cab=car?.cab;
        const pitch={suv:.77,Hybrid:.91,niva:.84,raptor:.66,canyon:.72}[car?.model]||1;
        layer('engine','motor',car?(.095+.16*speed)*(cab?.65:1):0,cab?420:1150,0,pitch*(.82+speed*1.74));
        layer('tyres','wind-loop',speed*(cab?.075:.16),550+speed*1400,0,.7+speed);
        // Занос — шорох/визг шин, грязь — чавканье, удар — глухой стук.
        layer('skid','wind-loop',car?Math.min(1,Math.max(0,(car.drift||0)-.08)*5)*speed*(cab?.08:.2):0,2600,0,1.9);
        layer('mud','river-loop',car?Math.min(1,(car.mud||0)*1.2)*Math.min(1,Math.abs(car.v)/3+(car.slip||0))*(cab?.08:.18):0,700,0,.55);
        if(car&&car.hitId!==lastHit){
            if(lastHit!==undefined&&car.hit)play('latch',Math.min(.9,.25+car.hit*.09),.42+Math.random()*.08,0,0,1400);
            lastHit=car.hitId;
        }
    }
    function start(){
        if(isMuted())return;
        if(audio){if(audio.state==='suspended')audio.resume();return;}
        const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
        audio=new Ctx();master=audio.createGain();master.gain.value=muted?0:.8;master.connect(audio.destination);
        for(const name of Object.keys(stepSets))bufferFor('steps-'+name);
    }
    document.addEventListener('visibilitychange',()=>{
        if(!audio)return;
        if(document.hidden)audio.suspend().catch(()=>{});
        else audio.resume().catch(()=>{});
    });
    window.addEventListener('pointerdown',start,{passive:true});
    window.addEventListener('keydown',start);

    const birdPan=new THREE.Vector3();
    function call(kind,level,pan){
        const r=.92+Math.random()*.16;
        if(kind==='wings')return play(Math.random()<.5?'wings':'wings2',.32*level,r,pan);
        if(kind==='duck'||kind==='drake'){
            play('duck',.29*level,r*.82,pan);
            if(Math.random()<.42)play('duck',.21*level,r*.76,pan,.34);
            return;
        }
        if(kind==='starling'||kind==='sparrow'){
            const count=kind==='starling'?3:2;
            for(let i=0;i<count;i++)play('bird',.17*level,r*(kind==='starling'?1.13:.9)+Math.random()*.22,pan,i*.22);
            return;
        }
        // Soft coo, rasp and night insects use different envelopes and harmonics.
        const insect=kind==='cricket',crow=kind==='crow';
        const b=bus(insect?5600:crow?1800:730,pan);
        b.gain.gain.value=level*(insect?.021:crow?.09:.048);
        for(let i=0;i<(insect?5:2);i++){
            const s=audio.createOscillator(),g=audio.createGain();
            const t=audio.currentTime+i*(insect?.072:.37),duration=insect?.046:crow?.23:.32;
            const f=r*(insect?3470:crow?485:i?346:392);
            s.type=crow?'sawtooth':'sine';
            s.frequency.setValueAtTime(f,t);
            s.frequency.exponentialRampToValueAtTime(f*(insect?1.02:crow?.66:.89),t+duration);
            g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(1,t+duration*.21);
            g.gain.exponentialRampToValueAtTime(.001,t+duration);
            s.connect(g).connect(b.filter);s.start(t);s.stop(t+duration);
        }
    }
    function birdCall(kind,bird,camera,loud){
        if(!audio||muted||document.hidden||sample.room||sample.night||audio.currentTime-lastCall<.6)return;
        const dist=camera?birdPan.set(bird.x,bird.y,bird.z).distanceTo(camera.position):10;
        const level=Math.min(1,6/Math.max(3,dist))*(loud?1:.68)*(sample.outdoors??1);
        if(level<.08)return;
        lastCall=audio.currentTime;
        if(camera)birdPan.applyMatrix4(camera.matrixWorldInverse);
        const side=camera?Math.max(-.85,Math.min(.85,birdPan.x/Math.max(2,-birdPan.z+2))):0;
        call(kind,level,side);
    }
    // What is underfoot: floors and paths the player built, garden beds, the town's
    // streets and bridges, otherwise grass.
    function surfaceAt(x,z){
        const cell=earth&&earth.landscapeAt?earth.landscapeAt(x,z):null;
        if(cell?.type==='foundation'){
            const f=String(cell.floor||''),id=f.replace(/^floor-/,''),group=typeof decorFloors!=='undefined'&&decorFloors[id]?.group;
            if(group==='soft')return 'carpet';
            if(group==='tile'||f.startsWith('marble'))return 'stone';
            return f?'wood':'stone';
        }
        if(cell?.type==='path'){
            const m=cell.material||'path';
            return m==='dirtPath'?'dirt':m==='boardPath'?'wood':m==='gravelPath'?'gravel':'stone';
        }
        if(earth&&earth.bedAt&&earth.bedAt(x,z))return 'dirt';
        if(typeof cityPlan!=='undefined'){
            const road=cityPlan.nearest(x,z);
            if(cityPlan.deck(x,z)!=null)return road.road?.kind==='dirt'?'wood':'stone';
            if(road.road?.kind==='dirt'&&road.d<road.road.half+.6)return 'dirt';
            if(cityPlan.paved(x,z))return 'stone';
        }
        return 'grass';
    }
    function footstep(p,wet,pace){
        const t=audio.currentTime;stepSide=-stepSide;
        const out=audio.createGain(),pan=audio.createStereoPanner?audio.createStereoPanner():null;
        if(pan){pan.pan.value=stepSide*.12;out.connect(pan).connect(master);}else out.connect(master);
        const run=Math.min(1.25,.8+pace*.15);
        if(wet)bufferFor('river-loop');
        if(wet&&buffers['river-loop']){
            // Wading: a short slosh cut from the stream recording.
            const src=audio.createBufferSource();src.buffer=buffers['river-loop'];src.playbackRate.value=.85+Math.random()*.3;
            const f=audio.createBiquadFilter();f.type='bandpass';f.frequency.value=700+Math.random()*400;f.Q.value=.6;
            const g=audio.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.9*run,t+.03);g.gain.exponentialRampToValueAtTime(.001,t+.38);
            src.connect(f).connect(g).connect(out);src.start(t,1+Math.random()*(src.buffer.duration-3),.42);
            return;
        }
        const kind=sample.room && sample.room!=='home' ?
            (['cafe','bakery'].includes(sample.room)?'wood':'stone') : surfaceAt(p.x,p.z);
        const buffer=buffers['steps-'+kind]||buffers['steps-grass'];
        if(!buffer)return;
        const set=buffers['steps-'+kind]?kind:'grass',lens=stepSets[set],tone=stepTone[set];
        let i=Math.floor(Math.random()*lens.length);
        if(set+i===lastStep)i=(i+1)%lens.length;lastStep=set+i;
        const src=audio.createBufferSource();src.buffer=buffer;src.playbackRate.value=.93+Math.random()*.12;
        const f=audio.createBiquadFilter();f.type='lowpass';f.frequency.value=tone.cut*(.9+Math.random()*.2);f.Q.value=.4;
        const g=audio.createGain();g.gain.value=tone.gain*run*(.8+Math.random()*.2);
        src.connect(f).connect(g).connect(out);src.start(t,i*STEP_SLOT+.04,lens[i]+.03);
    }
    // ---------- butterflies ----------
    const flowers=world.plants.filter(r=>r[2]==='wild_flowers'||r[2]==='wild_heather');
    const wing=new THREE.PlaneGeometry(.13,.1);wing.translate(.065,0,0);
    const colors=[0xffd23f,0xffffff,0xff9f1c,0x8ecae6,0xf4a3c0];
    const flock=[];
    for(let i=0;i<14&&flowers.length;i++){
        const material=new THREE.MeshLambertMaterial({color:colors[i%colors.length],side:THREE.DoubleSide,emissive:colors[i%colors.length],emissiveIntensity:.18});
        const body=new THREE.Group(),left=new THREE.Mesh(wing,material),right=new THREE.Mesh(wing,material);
        right.scale.x=-1;body.add(left,right);body.scale.setScalar(1.1);scene.add(body);
        const home=flowers[(i*37)%flowers.length];
        flock.push({body,left,right,home:[home[0],home[1]],x:home[0],z:home[1],y:1,phase:Math.random()*9,speed:.6+Math.random()*.5,goal:null,rest:0});
    }
    function updateButterflies(dt,t,p){
        for(const b of flock){
            // Stay near the resident: pick flowers within reach so the meadow feels alive.
            if(Math.hypot(b.x-p.x,b.z-p.z)>30){
                const f=flowers[Math.floor(Math.random()*flowers.length)];
                if(Math.hypot(f[0]-p.x,f[1]-p.z)<24){b.x=f[0];b.z=f[1];b.goal=null;}
            }
            if(!b.goal||Math.hypot(b.goal[0]-b.x,b.goal[1]-b.z)<.3){
                if(b.goal&&b.rest<=0)b.rest=1+Math.random()*2.5;
                const f=flowers[Math.floor(Math.random()*flowers.length)];
                b.goal=Math.hypot(f[0]-b.x,f[1]-b.z)<9?[f[0],f[1]]:[b.x+(Math.random()-.5)*6,b.z+(Math.random()-.5)*6];
            }
            const floor=ground(b.x,b.z);
            let flap;
            if(b.rest>0){b.rest-=dt;flap=.25+.25*Math.sin(t*3+b.phase);b.y+=(floor+.35-b.y)*Math.min(1,dt*3);}
            else{
                const dx=b.goal[0]-b.x,dz=b.goal[1]-b.z,d=Math.hypot(dx,dz)||1;
                const wobble=Math.sin(t*2.3+b.phase)*.8;
                b.x+=(dx/d+Math.cos(t*1.7+b.phase)*.4)*b.speed*dt;b.z+=(dz/d+wobble*.4)*b.speed*dt;
                b.y+=(floor+.8+.35*Math.sin(t*1.9+b.phase)-b.y)*Math.min(1,dt*2);
                b.body.rotation.y=Math.atan2(dx,dz);
                flap=1.1*Math.abs(Math.sin(t*17+b.phase));
            }
            b.left.rotation.z=flap;b.right.rotation.z=-flap;
            b.body.position.set(b.x,Math.max(b.y,riverLevel+.3),b.z);
        }
    }

    let motorTimer=0;
    function update(dt,t,p,pace,wet){
        updateButterflies(dt,t,p);
        if(muted!==isMuted()){muted=isMuted();if(!muted&&!audio)start();if(master)master.gain.setTargetAtTime(muted?0:.8,audio.currentTime,.05);}
        if(!audio||muted||document.hidden)return;
        timer-=dt;
        if(timer<=0){timer=.26;mix(p,wet);}
        motorTimer-=dt;
        if(motorTimer<=0){motorTimer=.075;vehicle(carState());}
        const {room,night,trees,street,car,rain}=sample;
        detail-=dt;
        if(detail<=0){
            detail=5+Math.random()*9;
            if(room==='cafe'||room==='bakery')play('cups',.16,room==='bakery'?.77:.97+Math.random()*.17,Math.random()-.5);
            else if(!room&&!car&&!rain&&night&&!street)call('cricket',.7,Math.random()*1.6-.8);
            else if(!room&&!car&&!rain&&!night&&trees>.2&&audio.currentTime-lastCall>4){
                call(Math.random()<.6?'sparrow':'starling',.45,Math.random()*1.6-.8);
                lastCall=audio.currentTime;
            }
        }
        if(pace>.3&&!carState()){
            stepClock+=dt*pace*1.15;
            if(stepClock>1){stepClock%=1;footstep(p,wet,pace);}
        }else stepClock=.7;
    }
    return {update,surfaceAt,birdCall,get zone(){return sample.zone;},get loaded(){return Object.keys(buffers);}};
}
