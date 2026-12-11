'use strict';

// Life around the resident: synthesized forest sounds (no audio files to download)
// and butterflies that flutter over the meadow flowers.
function createAmbience(THREE,scene,world,ground,riverLevel){
    // ---------- sound ----------
    let audio=null,master=null,riverGain=null,windGain=null,windFilter=null,noise=null;
    let muted=localStorage.getItem('walk-muted')==='1',nextBird=2,stepClock=0;
    const button=document.createElement('button');
    button.type='button';button.setAttribute('aria-label','Звук');
    button.style.cssText='position:fixed;right:max(12px,env(safe-area-inset-right));top:calc(max(12px,env(safe-area-inset-top)) + 54px);width:44px;height:44px;padding:0;border-radius:50%;font-size:20px;z-index:5;background:#f2f5edd9';
    const paint=()=>{button.textContent=muted?'🔇':'🔊';};paint();
    document.body.append(button);
    function start(){
        if(audio){if(audio.state==='suspended')audio.resume();return;}
        const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
        audio=new Ctx();master=audio.createGain();master.gain.value=muted?0:.8;master.connect(audio.destination);
        const length=audio.sampleRate*2,buffer=audio.createBuffer(1,length,audio.sampleRate),data=buffer.getChannelData(0);
        for(let i=0;i<length;i++)data[i]=Math.random()*2-1;
        noise=buffer;
        const loop=(type,frequency,q)=>{
            const src=audio.createBufferSource();src.buffer=buffer;src.loop=true;
            const filter=audio.createBiquadFilter();filter.type=type;filter.frequency.value=frequency;filter.Q.value=q;
            const gain=audio.createGain();gain.gain.value=0;
            src.connect(filter).connect(gain).connect(master);src.start();
            return {gain,filter};
        };
        const river=loop('bandpass',620,.6);riverGain=river.gain;
        const wind=loop('lowpass',380,.4);windGain=wind.gain;windFilter=wind.filter;
    }
    button.onclick=e=>{e.stopPropagation();muted=!muted;localStorage.setItem('walk-muted',muted?'1':'0');paint();start();
        if(master)master.gain.setTargetAtTime(muted?0:.8,audio.currentTime,.1);};
    window.addEventListener('pointerdown',start,{passive:true});
    window.addEventListener('keydown',start);

    function chirp(){
        const t=audio.currentTime,notes=2+Math.floor(Math.random()*4),base=2300+Math.random()*1900;
        const pan=audio.createStereoPanner?audio.createStereoPanner():null;
        for(let i=0;i<notes;i++){
            const o=audio.createOscillator(),g=audio.createGain(),at=t+i*(.09+Math.random()*.05);
            o.type='sine';o.frequency.setValueAtTime(base*(1+.15*Math.random()),at);
            o.frequency.exponentialRampToValueAtTime(base*(.7+.6*Math.random()),at+.08);
            g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(.05,at+.012);g.gain.exponentialRampToValueAtTime(.0005,at+.09);
            o.connect(g);if(pan){g.connect(pan);}else g.connect(master);
            o.start(at);o.stop(at+.1);
        }
        if(pan){pan.pan.value=Math.random()*1.6-.8;pan.connect(master);}
    }
    function footstep(wet){
        const t=audio.currentTime,src=audio.createBufferSource();src.buffer=noise;
        const filter=audio.createBiquadFilter();filter.type=wet?'lowpass':'bandpass';
        filter.frequency.value=wet?900:300+Math.random()*250;filter.Q.value=wet?.7:1.2;
        const g=audio.createGain();g.gain.setValueAtTime(wet?.22:.12,t);g.gain.exponentialRampToValueAtTime(.001,t+(wet?.22:.09));
        src.connect(filter).connect(g).connect(master);src.start(t,Math.random()*1.5,.25);
    }
    // Distance to the nearest water, measured on a coarse ring of samples.
    function waterNear(p){
        let best=40;
        for(let r=2;r<=34;r+=4)for(let a=0;a<12;a++){
            const x=p.x+Math.cos(a*.5236)*r,z=p.z+Math.sin(a*.5236)*r;
            if(ground(x,z)<riverLevel){best=Math.min(best,r);break;}
        }
        return best;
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

    let waterCheck=0,shore=40;
    function update(dt,t,p,pace,wet){
        updateButterflies(dt,t,p);
        if(!audio||muted)return;
        waterCheck-=dt;if(waterCheck<=0){waterCheck=.5;shore=waterNear(p);}
        const now=audio.currentTime;
        riverGain.gain.setTargetAtTime(wet?.32:.26*Math.max(0,1-shore/26),now,.4);
        windGain.gain.setTargetAtTime(.05+.035*Math.sin(t*.21)+.02*Math.sin(t*.53),now,.8);
        windFilter.frequency.setTargetAtTime(330+140*Math.sin(t*.31),now,.8);
        nextBird-=dt;if(nextBird<=0){chirp();nextBird=1.5+Math.random()*5;}
        if(pace>.3){stepClock+=dt*pace*1.15;if(stepClock>1){stepClock=0;footstep(wet);}}else stepClock=.7;
    }
    return {update};
}
