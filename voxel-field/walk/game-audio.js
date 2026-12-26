'use strict';

// One context per game. The remote microphone stream belongs to the call,
// never to the game mixer. Create the graph only after a user gesture.
globalThis.GameAudio=(()=>{
    let ctx,master,game,voice,noise,lastTap=-1;
    const allowed=()=>typeof gardenSoundEnabled==='undefined'||gardenSoundEnabled;
    const enabled=()=>allowed()&&!document.hidden;
    function wake(){
        if(!enabled())return;
        try{
            if(!ctx||ctx.state==='closed'){
                const Audio=window.AudioContext||window.webkitAudioContext;
                if(!Audio)return;
                ctx=new Audio();noise=null;
                master=ctx.createGain();
                master.gain.value=.88;
                game=ctx.createGain();
                game.gain.value=voice?.32:1;
                game.connect(master);
                const limiter=ctx.createDynamicsCompressor?.();
                if(limiter){
                    limiter.threshold.value=-10;limiter.knee.value=7;limiter.ratio.value=10;
                    limiter.attack.value=.003;limiter.release.value=.14;
                    master.connect(limiter).connect(ctx.destination);
                }else master.connect(ctx.destination);
            }
            if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume()?.catch(()=>{});
            return ctx;
        }catch{return;}
    }
    // Рингтон і голос співрозмовника не конкурують із грою.
    function setCall(element){
        if(voice===element)return;
        voice=element;
        if(voice)voice.muted=!allowed();
        game?.gain.setTargetAtTime(voice?.32:1,ctx.currentTime,voice?.055:.24);
    }
    function sync(){
        if(voice)voice.muted=!allowed();
        if(enabled())wake();
        if(!master)return;
        master.gain.setTargetAtTime(enabled()?.88:0,ctx.currentTime,.012);
    }
    function hidden(){
        if(!ctx)return;
        sync();
        if(document.hidden)ctx.suspend?.().catch(()=>{});
    }
    window.addEventListener('pointerdown',wake,{passive:true,capture:true});
    window.addEventListener('keydown',wake,{capture:true});
    document.addEventListener('visibilitychange',hidden);
    // Reuse the same noise field. A random start keeps even short bursts distinct.
    function grain(){
        if(noise)return noise;
        noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
        const d=noise.getChannelData(0);
        let seed=4819;
        for(let i=0;i<d.length;i++){
            seed=Math.imul(1664525,seed)+1013904223|0;
            d[i]=seed/2147483648;
        }
        return noise;
    }
    function burst(from,to,duration,volume,{delay=0,type='sine',q=.85,attack=.005,pan=0}={}){
        if(!enabled()||!ctx||ctx.state==='closed'||!volume)return;
        const t=ctx.currentTime+delay,end=t+duration;
        let source,pitch,tail;
        if(type==='noise'){
            source=ctx.createBufferSource();source.buffer=grain();source.loop=true;
            const f=ctx.createBiquadFilter();f.type='bandpass';f.Q.value=q;
            pitch=f.frequency;tail=source.connect(f);
        }else{
            source=ctx.createOscillator();source.type=type;
            pitch=source.frequency;tail=source;
        }
        pitch.setValueAtTime(from,t);pitch.exponentialRampToValueAtTime(to,end);
        const g=ctx.createGain();
        g.gain.setValueAtTime(0,t);
        g.gain.linearRampToValueAtTime(volume,t+Math.min(duration*.4,attack));
        g.gain.exponentialRampToValueAtTime(.00005,end);
        tail.connect(g);
        if(pan&&ctx.createStereoPanner){
            const side=ctx.createStereoPanner();side.pan.value=pan;g.connect(side).connect(game);
        }else g.connect(game);
        if(type==='noise')source.start(t,Math.random()*1.9);
        else source.start(t);
        source.stop(end+.003);
    }
    // Native controls keep their own gestures. No clicks for held pedals or
    // the joystick, nor for scripted button presses.
    document.addEventListener('click',e=>{
        if(!ctx||!e.isTrusted||!enabled()||ctx.currentTime-lastTap<.09)return;
        const button=e.target.closest?.('dialog button,.life-card button');
        if(!button||button.disabled||button.id==='life-sound'||button.id==='life-music')return;
        lastTap=ctx.currentTime;
        burst(730,390,.054,.024);
        burst(1960,970,.032,.017,{type:'noise'});
    },true);
    function placement(furniture=false){
        if(!enabled())return;
        playClip?.(furniture?'put':'build',furniture?.13:.16,1,0,0,3500);
        if(!furniture)playClip?.('tool',.078,.93,0,.13,2800);
    }
    // Музика має власну настройку. Загальний вимикач заглушає весь мікс.
    let music=true,playClip,refreshMusic;
    try{music=localStorage.getItem('riverside.music')!=='false';}catch{}
    const tile=document.getElementById?.('life-music');
    function showMusic(){
        tile?.setAttribute('aria-pressed',String(music));
    }
    function setMusic(on){
        music=!!on;
        try{localStorage.setItem('riverside.music',String(music));}catch{}
        showMusic();
        refreshMusic?.();
    }
    if(tile){showMusic();tile.onclick=()=>setMusic(!music);}

    // Результат визначає сама дія, а не текст повідомлення чи натискання.
    const notes={success:[392,523.25],error:[349.23,293.66],item:[392,493.88,659.25]};
    const clips={dog:['dog',.119,.87],cat:['purr',.168,1],hen:['hen',.104,.93],
        paw:['linen',.139,.78],feed:['page',.15,.81],light:['click',.127,1],
        earn:['coins',.165,1.06],spend:['coins',.135,.82],flush:['flush',.113,.94]};
    let lastResult=-1,lastCash=-1,lastClip=-1;
    function cue(kind){
        if(!ctx||!enabled()||ctx.state==='closed')return;
        const now=ctx.currentTime;
        if(Object.hasOwn(notes,kind)){
            if(now-lastResult<.35)return;
            lastResult=now;
            notes[kind].forEach((hz,i)=>burst(hz,hz,kind==='error'?.29:.42,
                kind==='error'?.041:.048,{delay:i*.125,attack:.023}));
        }else if(Object.hasOwn(clips,kind)){
            if(kind==='earn'||kind==='spend'){
                if(now-lastCash<.42)return;
                lastCash=now;
            }else{
                if(now-lastClip<.16)return;
                lastClip=now;
            }
            playClip?.(...clips[kind]);
        }
    }
    window.addEventListener('skill-levelup',()=>cue('success'));
    window.addEventListener('riverside:joy',()=>cue('success'));
    window.addEventListener('walk:act',({detail:d})=>{
        if(d?.act==='toilet'&&d.phase==='end'&&d.completed)cue('flush');
    });
    function attachSounds(play,musicChanged){playClip=play;refreshMusic=musicChanged;}
    return {setCall,get game(){return game;},cue,attachSounds,setMusic,get music(){return music;},wake,sync,enabled,burst,grain,placement,fishing:null,get context(){return ctx;},get output(){return master;}};
})();
