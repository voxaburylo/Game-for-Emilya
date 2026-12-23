'use strict';

// Холостые обороты и предел каждого мотора, об/мин.
const engineSpecs={hatchback:{idle:860,limit:6700},Hybrid:{idle:1000,limit:5400,electric:1},niva:{idle:850,limit:5600},
    suv:{idle:650,limit:3800},zhiguli:{idle:880,limit:6000},muscle:{idle:720,limit:6500},
    coupe:{idle:920,limit:8400},supercar:{idle:1000,limit:8700},
    tractor:{idle:680,limit:2350},jcb:{idle:760,limit:2300},tipper:{idle:600,limit:2200}};
globalThis.engineSpecs=engineSpecs;

// The gearbox is acoustic only. The car physics remains the authority on
// wheel speed, applied throttle, traction and braking. When the physics
// reports its own rpm and gear, they are used as they are.
function engineMotion(){
    const redline=[5.35,8.65,12.45,16.9,21.6,27.5];
    let gear=1,rpm=840,load=0,cut=0,lock=0,electric=0,model=null;
    function reset(){model=null;gear=1;cut=lock=load=0;rpm=840;}
    function update(car,dt){
        const first=model!==car.model;
        if(first){reset();model=car.model;}
        const speed=Math.abs(car.v),reverse=car.v<-.18;
        const gas=car.brake?0:Math.min(1,Math.abs(car.throttle??car.gas??0));
        const slip=Math.min(1,Math.abs(car.slip||0));
        const {idle,limit}=engineSpecs[model]||engineSpecs.hatchback;
        const old=gear;
        lock=Math.max(0,lock-dt);cut=Math.max(0,cut-dt);
        if(Number.isFinite(car.gear)&&Number.isFinite(car.rpm))gear=reverse?-1:Math.max(1,car.gear);
        else if(reverse)gear=-1;
        else if(speed<.45)gear=1;
        else{
            gear=Math.max(1,gear);
            if(first)while(gear<6&&speed>redline[gear-1]*.96)gear++;
            if(!lock){
                if(gear<6&&speed>redline[gear-1]*(.78+.18*gas))gear++;
                else if(gear>1&&speed<redline[gear-2]*(.53+.13*gas))gear--;
            }
        }
        const shift=!first&&old>0&&gear>0&&gear!==old?Math.sign(gear-old):0;
        if(shift){cut=shift>0?.145:.095;lock=.31;}
        const wheel=speed/(reverse?7:redline[gear-1]);
        const clutch=Math.max(0,1-wheel*1.6);
        const flare=gas*(.235*clutch+.51*slip);
        const target=Number.isFinite(car.rpm)?Math.max(idle*.8,Math.min(limit*1.03,car.rpm)):idle+(limit-idle)*Math.min(1,wheel+flare+(shift<0?.05:0));
        rpm=first?target:rpm+(target-rpm)*(1-Math.exp(-dt/(cut?.052:.108)));
        const pull=Number.isFinite(car.load)?Math.max(0,Math.min(1,car.load)):cut?.045:gas;
        load+=(pull-load)*(1-Math.exp(-dt/(cut?.026:.085)));
        // Гибрид трогается и медленно едет на электромоторе: бензиновый молчит.
        const calm=engineSpecs[model]?.electric&&speed<6&&gas<.55&&slip<.2?1:0;
        electric+=((engineSpecs[model]?.electric?calm:0)-electric)*(first?1:1-Math.exp(-dt/.25));
        return {rpm,gear,load,shift,speed,slip,reverse,rev:Math.max(0,Math.min(1,(rpm-idle)/(limit-idle))),cut,electric};
    }
    return {update,reset};
}

// A crank cycle lasts two revolutions. Bake short, seamless, slightly
// unequal combustion pulses at 2400 rpm, then resample continuously on
// the audio thread. Only the envelope and the rate follow the game loop.
function exhaustBuffer(ctx,model){
    const impulses={
        hatchback:[1,.85,.94,.81],Hybrid:[.78,.76,.8,.79],niva:[1,.72,.92,.8],
        suv:[1,.75,.86,.92,.74,.88],
        zhiguli:[1,.79,.9,.84],muscle:[1,.7,.9,.62,.98,.74,.84,.66],coupe:[1,.88,.95,.9,.97,.86],supercar:[1,.93,.98,.95,1,.92,.97,.94],
        tractor:[1,.69,.85,.63],jcb:[1,.73,.93,.65],tipper:[1,.69,.94,.82,.78,.92]
    };
    const order=impulses[model]||impulses.hatchback;
    const rate=24000,b=ctx.createBuffer(1,rate,rate),d=b.getChannelData(0);
    let seed=123;
    const rand=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296)-.5;
    const count=20*order.length;
    // Reuse the exhaust response across cylinders. Variation comes from
    // ignition timing, pulse strength and a small amount of combustion noise.
    const response=new Float32Array(rate*.048),noise=new Float32Array(response.length);
    for(let i=0;i<response.length;i++){
        const t=i/rate,a=t*2*Math.PI;
        const thump=Math.sin(a*(103-560*t))*Math.exp(-104*t);
        const bark=Math.sin(a*264+.4)*Math.exp(-172*t)+.62*Math.sin(a*489)*Math.exp(-250*t);
        const rise=1-Math.exp(-2200*t);
        response[i]=rise*(thump+.55*bark);
        noise[i]=.32*rise*Math.exp(-348*t);
    }
    for(let n=0;n<count;n++){
        const bank=order.length===8?[0,1,1,0,1,0,0,1][n%8]:0;
        const start=Math.round(rate*(n+rand()*.032+bank*.13)/count);
        const strength=order[n%order.length]*(1+rand()*.12);
        for(let i=0;i<response.length;i++){
            d[(rate+start+i)%rate]+=strength*(response[i]+rand()*noise[i]);
        }
    }
    let mean=0,peak=0;
    for(const v of d)mean+=v/d.length;
    for(const v of d)peak=Math.max(peak,Math.abs(v-mean));
    for(let i=0;i<d.length;i++)d[i]=(d[i]-mean)*.88/peak;
    return b;
}

// Плавные переходы между записями одного мотора на разных оборотах. sheet — где в файле
// лежит каждая петля: on — под газом, off — без газа, строки [обороты, начало, длина] в секундах.
// Соседние петли звучат вместе, каждая подстроена под текущие обороты.
function engineMix(sheet,rpm,load){
    const out=[];
    for(const [set,share] of [['on',load],['off',1-load]]){
        const loops=sheet[set];
        if(!loops?.length||share<.004)continue;
        let i=0;while(i<loops.length-2&&rpm>loops[i+1][0])i++;
        const a=loops[i],b=loops[i+1]||a;
        const k=a===b?0:Math.max(0,Math.min(1,Math.log(rpm/a[0])/Math.log(b[0]/a[0])));
        for(const [loop,part] of [[a,1-k],[b,k]])
            if(part>.004)out.push({key:set+loop[0],loop,gain:Math.sqrt(part*share),rate:rpm/loop[0]});
    }
    return out;
}
function engineVoice(ctx,out,sheet,buffer,pan=0){
    const bus=ctx.createGain(),filter=ctx.createBiquadFilter(),side=ctx.createStereoPanner?.(),live=new Map();
    bus.gain.value=0;filter.type='lowpass';filter.frequency.value=9000;filter.Q.value=.4;
    filter.connect(bus);
    if(side){side.pan.value=pan;bus.connect(side).connect(out);}else bus.connect(out);
    function set(rpm,load,level,{cut=9000,pan=0}={}){
        const now=ctx.currentTime,mix=engineMix(sheet,rpm,load),wanted=new Set();
        for(const {key,loop,gain,rate} of mix){
            wanted.add(key);
            let v=live.get(key);
            if(!v){
                const s=ctx.createBufferSource(),g=ctx.createGain();
                s.buffer=buffer;s.loop=true;s.loopStart=loop[1];s.loopEnd=loop[1]+loop[2];
                s.playbackRate.value=rate;g.gain.value=0;s.connect(g).connect(filter);
                s.start(now,loop[1]+Math.random()*loop[2]);
                live.set(key,v={s,g});
            }
            v.idle=null;
            v.g.gain.setTargetAtTime(gain,now,.035);
            v.s.playbackRate.setTargetAtTime(rate,now,.03);
        }
        for(const [key,v] of live)if(!wanted.has(key)){
            if(v.idle==null){v.idle=now;v.g.gain.setTargetAtTime(0,now,.035);}
            else if(now-v.idle>.3){v.s.stop();v.g.disconnect();live.delete(key);}
        }
        bus.gain.setTargetAtTime(level,now,.05);
        filter.frequency.setTargetAtTime(cut,now,.06);
        side?.pan.setTargetAtTime(pan,now,.1);
    }
    // Разовый звук из того же файла: запуск мотора, сброс турбины, хлопки в выхлопе.
    function shot(name,level=1){
        const part=sheet[name];if(!part)return false;
        const s=ctx.createBufferSource(),g=ctx.createGain();
        s.buffer=buffer;g.gain.value=level;s.connect(g).connect(side||out);
        s.start(ctx.currentTime,part[0],part[1]);return g;
    }
    function stop(){
        const now=ctx.currentTime;
        bus.gain.setTargetAtTime(0,now,.07);
        for(const v of live.values())v.s.stop(now+.45);
        live.clear();
    }
    return {set,shot,stop,get size(){return live.size;}};
}

// Записи моторов грузятся, когда машина понадобилась. В памяти держим три последние.
const engineBank=(()=>{
    const files=new Map();
    function get(ctx,model){
        const sheet=typeof engineSheets==='object'&&engineSheets[model];
        if(!sheet)return null;
        let f=files.get(model);
        if(f&&(f.ctx!==ctx||f.failed&&ctx.currentTime>f.retry)){files.delete(model);f=null;}
        if(f){files.delete(model);files.set(model,f);return f.buffer?f:null;}
        files.set(model,f={ctx,sheet,buffer:null});
        while(files.size>3)files.delete(files.keys().next().value);
        fetch('sounds/engines/'+model+'.mp3?v=2').then(r=>r.ok?r.arrayBuffer():Promise.reject(r.status))
            .then(data=>new Promise((ok,fail)=>ctx.decodeAudioData(data,ok,fail)))
            .then(b=>{f.buffer=b;},()=>{f.failed=true;f.retry=ctx.currentTime+15;});
        return null;
    }
    return {get,failed:model=>typeof engineSheets!=='object'||!engineSheets[model]||!!files.get(model)?.failed};
})();
