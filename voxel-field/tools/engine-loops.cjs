#!/usr/bin/env node
// Звуки моторов: по файлу на машину, внутри петли на разных оборотах и запуск.
// Считает готовый синтезатор https://github.com/rawcommit-dev/engine-sound-synth (MIT, © 2026 RawCommit).
//   node engine-loops.cjs <папка синтезатора> <куда wav и json> [машины]
// Петля записана с запасом по краям: mp3 сдвигает начало на доли секунды, а внутри
// периодического запаса сдвиг не слышен, поэтому шва нет ни в одном браузере.
'use strict';
const fs=require('fs'),path=require('path');
const [synth,outDir,only]=process.argv.slice(2);
const {render,writeWav}=require(path.resolve(synth,'tools/calibration/render.cjs'));
const {presetParams,layoutParams}=require(path.resolve(synth,'js/presets.js'));
const SR=48000,PAD=.07;
const mod=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>['char.'+k,v]));
const calm={'pops.crackle':0,'pops.backfire':0,'pops.limiter':0};
// Свист турбины держим едва слышным: при подстройке петли под обороты он съезжает по высоте,
// и громкая турбина превращает дизель в реактивный самолёт.
const quietTurbo={'turbo.level':.16,'turbo.whoosh':.12,'mix.turbo':-9};
// Меньше шипения и разброса между вспышками: слышны удары цилиндров, а не ровный шум.
const beat={'engine.body':.14,'exhaust.noise':.08,'engine.cycleVar':.3,'engine.jitterTime':.8,'engine.jitterAmp':1.5};
const cars={
    hatchback:['honda-civic-type-r-ek9','I4',860,6700,{'engine.vtecRPM':0,'exhaust.scream':.12,'intake.level':.5,'exhaust.mufflerType':'sport','exhaust.pipeLen':2.7,...mod({roughness:.45,growl:.5,rasp:.1})}],
    Hybrid:['honda-civic-type-r-ek9','I4',1000,5400,{'engine.vtecRPM':0,'exhaust.scream':0,'intake.level':.3,'exhaust.pipeLen':3,'exhaust.mufflerType':'sport',...mod({warmth:.7,aggression:-.4,depth:.2,roughness:.3,growl:.3})}],
    niva:['honda-civic-type-r-ek9','I4',850,5600,{'engine.vtecRPM':0,'exhaust.scream':0,'engine.bore':82,'engine.stroke':80,'engine.basePitch':54,'exhaust.pipeLen':3.1,'exhaust.mufflerType':'sport',
        'trans.whine':1,'trans.teeth':17,'acc.belt':.4,'vib.panels':.8,...mod({growl:.7,roughness:.7,depth:.5})}],
    zhiguli:['honda-civic-type-r-ek9','I4',880,6000,{'engine.vtecRPM':0,'exhaust.scream':.1,'engine.bore':79,'engine.stroke':66,'engine.basePitch':70,'exhaust.pipeLen':2.6,'exhaust.mufflerType':'sport',
        'intake.honk':1,'intake.tone':720,'acc.chain':.8,'vib.panels':.7,...mod({rasp:.8,roughness:.5,warmth:-.2})}],
    suv:['ford-f250-powerstroke',null,650,3800,{'engine.knock':.32,'engine.mechanical':.16,'acc.injectors':.4,'exhaust.mufflerType':'sport',...quietTurbo,...beat,...mod({growl:.5,depth:.6})}],
    muscle:['ford-mustang-gt',null,720,6500,{...mod({growl:.45,depth:.3,roughness:.35})}],
    coupe:['porsche-911-gt3',null,920,8400,{'engine.body':.17}],
    supercar:['ferrari-458',null,1000,8700,{...mod({growl:.35,roughness:.5})}],
    tractor:['ford-f250-powerstroke','I4',680,2350,{'engine.knock':.5,'engine.mechanical':.15,'engine.bore':110,'engine.stroke':125,'engine.basePitch':34,'exhaust.pipeLen':1.3,'exhaust.mufflerType':'sport','turbo.enabled':false,'vib.panels':.5,...beat,...mod({depth:.3})}],
    jcb:['ford-f250-powerstroke','I4',760,2300,{'engine.knock':.5,'engine.mechanical':.15,'engine.bore':106,'engine.stroke':135,'exhaust.pipeLen':1.8,'turbo.spoolRPM':1200,...quietTurbo,...beat,'trans.whine':.4,'trans.teeth':31}],
    tipper:['ford-f250-powerstroke','I6',600,2200,{'engine.knock':.4,'engine.mechanical':.15,'engine.bore':126,'engine.stroke':155,'engine.basePitch':30,'exhaust.pipeLen':3.6,'turbo.spoolRPM':1100,...quietTurbo,...beat,...mod({depth:.5,growl:.3})}],
};
const diesel=m=>['suv','tractor','jcb','tipper'].includes(m);
const mono=ch=>ch[0].map((v,i)=>(v+ch[1][i])/2);
const lp=(d,f)=>{const k=1-Math.exp(-2*Math.PI*f/SR);let y=0;return d.map(v=>y+=(v-y)*k);};
// Динамик телефона не играет ниже ~150 Гц. Убираем лишний гул, а из баса делаем обертоны,
// чтобы мотор был слышен и там, и громкость петель меряем по слышимой части.
function phone(d){
    for(let n=0;n<2;n++){const low=lp(d,120);d=d.map((v,i)=>v-.6*low[i]);}
    const k=.32/rms(d);
    return d.map(v=>Math.tanh(v*k*1.9+.18)-Math.tanh(.18));
}
const heard=d=>{const low=lp(d,220);return rms(d.map((v,i)=>v-low[i]));};
const rms=d=>Math.sqrt(d.reduce((a,v)=>a+v*v,0)/d.length);
function level(d,want){
    const k=Math.min(.24/rms(d),want*.62/heard(d));
    for(let i=0;i<d.length;i++){const x=d[i]*k,a=Math.abs(x);d[i]=a>.7?Math.sign(x)*(.7+.25*Math.tanh((a-.7)/.25)):x;}
    return d;
}
function loop(params,rpm,thr,want,seconds){
    const cycle=120/rpm,len=Math.round(Math.max(1,Math.round(seconds/cycle))*cycle*SR),fade=Math.round(.12*SR);
    const boost=params['turbo.enabled']?thr*Math.max(0,Math.min(1,(rpm/params['turbo.spoolRPM']-.55)/.6)):0;
    const d=phone(mono(render({params,sr:SR,seconds:(len+fade)/SR+.22,warm:.6,rpmAt:()=>rpm,thrAt:()=>thr,gear:thr?2:0,boost,seed:Math.round(rpm)+thr}).mix)).slice(Math.round(.2*SR));
    const one=d.slice(0,len);
    for(let i=0;i<fade;i++){
        const a=i/fade;
        one[i]=d[len+i]*Math.cos(a*Math.PI/2)+d[i]*Math.sin(a*Math.PI/2);
    }
    level(one,want);
    const pad=Math.round(PAD*SR),out=new Float32Array(len+2*pad);
    for(let i=0;i<out.length;i++)out[i]=one[((i-pad)%len+len)%len];
    return {out,len};
}
function starter(params,model,idle){
    const slow=diesel(model),crank=slow?.85:.6,total=crank+1.15,flare=idle*(slow?1.35:1.95);
    const d=phone(mono(render({params,sr:SR,seconds:total,warm:0,seed:9,
        rpmAt:t=>t<crank?210+30*Math.sin(t*38):t<crank+.22?210+(flare-210)*(t-crank)/.22:idle+(flare-idle)*Math.exp(-(t-crank-.22)*4.2),
        thrAt:t=>t>crank&&t<crank+.2?.5:0}).mix));
    level(d,.12);
    // Вой стартера: шестерня крутит мотор и вязнет на каждом сжатии.
    let ph=0;
    for(let i=0;i<crank*SR;i++){
        const t=i/SR,pull=Math.sin(t*2*Math.PI*(slow?7:11)),f=(slow?265:410)*(1-Math.exp(-t*22))*(1+.055*pull);
        ph+=2*Math.PI*f/SR;
        const env=Math.min(1,t*40)*Math.min(1,(crank-t)*22)*(.8+.2*pull);
        d[i]=d[i]*.7+env*.1*(Math.sin(ph)+.5*Math.sin(2*ph+.4)+.34*Math.sin(3*ph)+.2*Math.sin(7*ph));
    }
    return d;
}
fs.mkdirSync(outDir,{recursive:true});
for(const [model,[preset,layout,idle,limit,over]] of Object.entries(cars)){
    if(only&&!only.split(',').includes(model))continue;
    const params={...presetParams(preset),...(layout?layoutParams(layout):{}),...calm,'engine.idle':idle,'engine.redline':limit*.985,'engine.limiter':limit*1.2,...over};
    if(layout)params['engine.layout']=layout;
    const top=limit*.97,grid=(from,n)=>Array.from({length:n},(_,i)=>Math.round(from*(top/from)**(i/(n-1))));
    const narrow=top/idle<4,parts=[],sheet={on:[],off:[]};
    let at=0;
    const add=(d,from,len)=>{const s=at/SR+from;parts.push(d,new Float32Array(SR*.05));at+=d.length+SR*.05;return [+s.toFixed(5),+len.toFixed(6)];};
    grid(idle,narrow?4:5).forEach((rpm,i)=>{const {out,len}=loop(params,rpm,0,.12,i?1.1:2.2);sheet.off.push([rpm,...add(out,PAD,len/SR)]);});
    for(const rpm of grid(idle*1.2,narrow?4:6)){const {out,len}=loop(params,rpm,1,.17,1.3);sheet.on.push([rpm,...add(out,PAD,len/SR)]);}
    const s=starter(params,model,idle);sheet.start=add(s,0,s.length/SR);
    if(['muscle','supercar','coupe'].includes(model)){
        const hot={...params,'pops.crackle':.8,'pops.backfire':.6,...Object.fromEntries(['engine','exhaust','intake','turbo','supercharger','transmission','chassis'].map(k=>['mix.'+k,-90]))};
        const d=mono(render({params:hot,sr:SR,seconds:.8,warm:.8,rpmAt:t=>t<0?top*.85:top*(.85-.25*t),thrAt:t=>t<0?1:0,gear:2,seed:5,timeline:[{time:.83,type:'crackle'},{time:.95,type:'bang',value:.6}]}).mix);
        const peak=d.reduce((a,v)=>Math.max(a,Math.abs(v)),0);
        for(let i=0;i<d.length;i++)d[i]*=.6/(peak||1)*Math.min(1,(d.length-i)/(SR*.1));
        sheet.lift=add(d,0,d.length/SR);console.log(model,'lift peak',peak.toFixed(4));
    }
    const all=new Float32Array(Math.round(at));let o=0;for(const p of parts){all.set(p,o);o+=p.length;}
    writeWav(path.join(outDir,model+'.wav'),[all],SR);
    fs.writeFileSync(path.join(outDir,model+'.json'),JSON.stringify(sheet));
    console.log(model,(all.length/SR).toFixed(1)+'s','peak',all.reduce((a,v)=>Math.max(a,Math.abs(v)),0).toFixed(2));
}
