'use strict';

// Probe the current shoreline, including player-edited banks. Distances are
// measured from the resident's feet, so a high bridge is quiet too.
function riverProximity(ground,level,p){
    const radius=1.5,lift=Math.max(0,p.y-level);
    if(lift>=radius)return 0;
    if(ground(p.x,p.z)<=level)return 1-lift/radius;
    const reach=Math.sqrt(radius*radius-lift*lift);
    let best=reach;
    for(let i=0;i<16;i++){
        const angle=i*Math.PI/8,dx=Math.cos(angle),dz=Math.sin(angle);
        const wet=d=>ground(p.x+dx*d,p.z+dz*d)<level;
        let hi=best;
        if(!wet(hi)){
            hi*=.5;
            if(!wet(hi))continue;
        }
        let lo=0;
        for(let k=0;k<7;k++){
            const mid=(lo+hi)*.5;
            if(wet(mid))hi=mid;else lo=mid;
        }
        best=hi;
    }
    return best>=reach?0:Math.max(0,1-Math.hypot(best,lift)/radius);
}

function riverVolume(close,wet){
    return close>0?.175*close*close+(wet?.04:0):0;
}

// Life around the resident: footsteps, the stream and the wind (recordings in sounds/),
// synthesized birds, and butterflies that flutter over the meadow flowers.
function createAmbience(THREE,scene,world,ground,riverLevel,earth){
    // ---------- sound ----------
    // Real recordings (CC0, see sounds/LICENSE.txt): footsteps per surface, a gentle stream
    // near water and soft wind. Birds stay synthesized. Each steps-*.mp3 holds several
    // steps, one every STEP_SLOT seconds, so the same step never plays twice in a row.
    const STEP_SLOT=.9;
    const stepSets={grass:[.198,.186,.191,.178,.159],dirt:[.257,.301,.252,.286,.251,.26,.272],gravel:[.219,.22,.225,.224,.22],
        stone:[.123,.125,.13,.128,.131],wood:[.291,.269,.268,.269,.265],carpet:[.185,.162,.162,.119,.119]};
    // How loud and how bright each surface is: the recordings are crisp, a soft filter keeps them calm.
    const stepTone={grass:{gain:.42,cut:5200},dirt:{gain:.40,cut:4200},gravel:{gain:.30,cut:5200},
        stone:{gain:.30,cut:3600},wood:{gain:.36,cut:4200},carpet:{gain:.45,cut:3000}};
    let audio=null,master=null,riverGain=null,riverFilter=null,windGain=null;
    const buffers={};
    // Muting lives in the game menu (⚙ → «Звук включён / выключен»), shared with garden sounds.
    const isMuted=()=>typeof gardenSoundEnabled!=='undefined'&&!gardenSoundEnabled;
    let muted=isMuted(),nextBird=2,stepClock=0,lastStep='',stepSide=1;
    function load(name){
        return fetch('sounds/'+name+'.mp3').then(r=>r.ok?r.arrayBuffer():Promise.reject(r.status))
            .then(data=>new Promise((ok,fail)=>audio.decodeAudioData(data,ok,fail)))
            .then(buffer=>{buffers[name]=buffer;return buffer;}).catch(()=>null);
    }
    function bed(name,gainNode,filter){
        load(name).then(buffer=>{
            if(!buffer)return;
            const src=audio.createBufferSource();src.buffer=buffer;src.loop=true;
            // Skip the mp3 padding so the loop has no click.
            src.loopStart=.06;src.loopEnd=buffer.duration-.06;
            (filter?src.connect(filter):src).connect(gainNode);
            src.start(0,Math.random()*(buffer.duration-1));
        });
    }
    function start(){
        if(audio){if(audio.state==='suspended')audio.resume();return;}
        const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
        audio=new Ctx();master=audio.createGain();master.gain.value=muted?0:.8;master.connect(audio.destination);
        riverGain=audio.createGain();riverGain.gain.value=0;riverGain.connect(master);
        riverFilter=audio.createBiquadFilter();riverFilter.type='lowpass';riverFilter.frequency.value=1200;riverFilter.Q.value=.5;riverFilter.connect(riverGain);
        windGain=audio.createGain();windGain.gain.value=0;windGain.connect(master);
        const windFilter=audio.createBiquadFilter();windFilter.type='lowpass';windFilter.frequency.value=1800;windFilter.connect(windGain);
        // The wind loop was heard as a constant hum on open ground (12.12.2026): it is off.
        bed('river-loop',riverFilter,null);
        for(const name of Object.keys(stepSets))load('steps-'+name);
        for(const name of Object.keys(birdSounds))load(name);
    }
    window.addEventListener('pointerdown',start,{passive:true});
    window.addEventListener('keydown',start);

    function chirp(into){
        const t=audio.currentTime,notes=2+Math.floor(Math.random()*4),base=2300+Math.random()*1900;
        const pan=audio.createStereoPanner?audio.createStereoPanner():null;
        for(let i=0;i<notes;i++){
            const o=audio.createOscillator(),g=audio.createGain(),at=t+i*(.09+Math.random()*.05);
            o.type='sine';o.frequency.setValueAtTime(base*(1+.15*Math.random()),at);
            o.frequency.exponentialRampToValueAtTime(base*(.7+.6*Math.random()),at+.08);
            g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(.035,at+.012);g.gain.exponentialRampToValueAtTime(.0005,at+.09);
            o.connect(g);if(into)g.connect(into);else if(pan){g.connect(pan);}else g.connect(master);
            o.start(at);o.stop(at+.1);
        }
        if(pan&&!into){pan.pan.value=Math.random()*1.6-.8;pan.connect(master);}
    }
    // Calls of the birds that live around the player (birds.js). Each recording holds
    // several calls one after another; [start, length] of each call in seconds.
    // Without a recording, small birds fall back to the synthesized chirp.
    const birdSounds={};
    const birdFile={sparrow:'bird-sparrow',starling:'bird-sparrow',pigeon:'bird-pigeon',crow:'bird-crow',drake:'bird-duck',duck:'bird-duck',wings:'bird-wings'};
    const birdPan=new THREE.Vector3();
    function birdCall(kind,bird,camera,loud){
        if(!audio||muted)return;
        const dist=camera?birdPan.set(bird.x,bird.y,bird.z).distanceTo(camera.position):10;
        const level=Math.min(1,6/Math.max(3,dist))*(loud?1.2:.8);
        if(level<.08)return;
        const name=birdFile[kind],buffer=buffers[name],parts=birdSounds[name];
        const out=audio.createGain(),pan=audio.createStereoPanner?audio.createStereoPanner():null;
        if(pan&&camera){birdPan.set(bird.x,bird.y,bird.z).applyMatrix4(camera.matrixWorldInverse);pan.pan.value=Math.max(-.85,Math.min(.85,birdPan.x/Math.max(2,-birdPan.z+2)));}
        // far birds sound softer and duller
        const f=audio.createBiquadFilter();f.type='lowpass';f.frequency.value=2500+12000*Math.min(1,6/Math.max(3,dist));
        out.gain.value=level;f.connect(out);if(pan)out.connect(pan).connect(master);else out.connect(master);
        if(buffer&&parts){
            const [at,len]=parts[Math.floor(Math.random()*parts.length)];
            const src=audio.createBufferSource();src.buffer=buffer;src.playbackRate.value=.94+Math.random()*.12;
            src.connect(f);src.start(audio.currentTime,at,len);
        }else if(kind==='sparrow'||kind==='starling')chirp(f,level);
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
        if(wet&&buffers['river-loop']){
            // Wading: a short slosh cut from the stream recording.
            const src=audio.createBufferSource();src.buffer=buffers['river-loop'];src.playbackRate.value=.85+Math.random()*.3;
            const f=audio.createBiquadFilter();f.type='bandpass';f.frequency.value=700+Math.random()*400;f.Q.value=.6;
            const g=audio.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.9*run,t+.03);g.gain.exponentialRampToValueAtTime(.001,t+.38);
            src.connect(f).connect(g).connect(out);src.start(t,1+Math.random()*(src.buffer.duration-3),.42);
            return;
        }
        const kind=surfaceAt(p.x,p.z),buffer=buffers['steps-'+kind]||buffers['steps-grass'];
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

    let waterCheck=0,close=0,lastX=Infinity,lastZ=Infinity,lastY=Infinity,lastWet=false;
    function silenceRiver(){
        if(!riverGain)return;
        riverGain.gain.cancelScheduledValues(audio.currentTime);
        riverGain.gain.setValueAtTime(0,audio.currentTime);
        close=0;waterCheck=0;
    }
    function update(dt,t,p,pace,wet){
        updateButterflies(dt,t,p);
        if(muted!==isMuted()){muted=isMuted();if(master)master.gain.setTargetAtTime(muted?0:.8,audio.currentTime,.1);}
        if(!audio||muted)return;
        waterCheck-=dt;
        const moved=(p.x-lastX)**2+(p.z-lastZ)**2+(p.y-lastY)**2;
        if(waterCheck<=0||moved>.05**2||lastWet!==wet){
            lastX=p.x;lastY=p.y;lastZ=p.z;lastWet=wet;
            const next=riverProximity(ground,riverLevel,p),now=audio.currentTime;
            if(!next&&close)silenceRiver();
            if(next>0){
                riverGain.gain.setTargetAtTime(riverVolume(next,wet),now,.045);
                riverFilter.frequency.setTargetAtTime(700+2600*next,now,.06);
            }
            close=next;waterCheck=close?.05:.22;
        }
        nextBird-=dt;if(nextBird<=0){chirp();nextBird=2.5+Math.random()*6;}
        if(pace>.3){stepClock+=dt*pace*1.15;if(stepClock>1){stepClock=0;footstep(p,wet,pace);}}else stepClock=.7;
    }
    return {update,silenceRiver,surfaceAt,birdCall,get loaded(){return Object.keys(buffers);}};
}
