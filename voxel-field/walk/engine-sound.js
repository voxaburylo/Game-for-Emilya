'use strict';

// The gearbox is acoustic only. The car physics remains the authority on
// wheel speed, applied throttle, traction and braking.
function engineMotion(){
    const redline=[5.35,8.65,12.45,16.9,21.6,27.5];
    let gear=1,rpm=840,load=0,cut=0,lock=0,model=null;
    function reset(){model=null;gear=1;cut=lock=load=0;rpm=840;}
    function update(car,dt){
        const first=model!==car.model;
        if(first){reset();model=car.model;}
        const speed=Math.abs(car.v),reverse=car.v<-.18;
        const gas=car.brake?0:Math.min(1,Math.abs(car.throttle??car.gas??0));
        const slip=Math.min(1,Math.abs(car.slip||0));
        const diesel=['raptor','canyon','suv'].includes(model);
        const idle=diesel?730:860,limit=diesel?4950:6700;
        const old=gear;
        lock=Math.max(0,lock-dt);cut=Math.max(0,cut-dt);
        if(reverse)gear=-1;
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
        const target=idle+(limit-idle)*Math.min(1,wheel+flare+(shift<0?.05:0));
        rpm=first?target:rpm+(target-rpm)*(1-Math.exp(-dt/(cut?.052:.108)));
        load+=((cut?.045:gas)-load)*(1-Math.exp(-dt/(cut?.026:.085)));
        return {rpm,gear,load,shift,speed,slip,reverse,rev:(rpm-idle)/(limit-idle),cut};
    }
    return {update,reset};
}

// A crank cycle lasts two revolutions. Bake short, seamless, slightly
// unequal combustion pulses at 2400 rpm, then resample continuously on
// the audio thread. Only the envelope and the rate follow the game loop.
function exhaustBuffer(ctx,model){
    const impulses={
        hatchback:[1,.85,.94,.81],Hybrid:[.78,.76,.8,.79],niva:[1,.72,.92,.8],
        suv:[1,.75,.86,.92,.74,.88],canyon:[1,.71,.92,.76,.98,.77],
        raptor:[1,.86,.72,1,.75,.94,.8,.68],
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
