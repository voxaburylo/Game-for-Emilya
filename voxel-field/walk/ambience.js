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
    const fx=globalThis.GameAudio;
    let audio=null,master=null;
    const buffers={};
    // Muting lives in the game menu (⚙ → «Звук включён / выключен»), shared with garden sounds.
    const isMuted=()=>typeof gardenSoundEnabled!=='undefined'&&!gardenSoundEnabled;
    let muted=isMuted(),stepClock=0,lastStep='',stepSide=1;
    function load(name){
        return fetch('sounds/'+name+'.mp3').then(r=>r.ok?r.arrayBuffer():Promise.reject(r.status))
            .then(data=>new Promise((ok,fail)=>audio.decodeAudioData(data,ok,fail)))
            .catch(()=>null);
    }
    const tracks=new Map(),pending=new Map();
    let previousActivity=null;
    let sample={},nextPulse=0,timer=0,detail=1,previousCar=false,previousRoom='',lastCall=-1;
    const retryAt=new Map();
    function bufferFor(name){
        if(audio.currentTime<(retryAt.get(name)||0))return Promise.resolve(null);
        if(!pending.has(name)){
            let b;
            if(name.startsWith('pulse:')&&typeof exhaustBuffer==='function')
                b=exhaustBuffer(audio,name.slice(6));
            else if(name==='noise')b=fx?.grain();
            else if(name==='squeal'||name==='whine'){
                b=audio.createBuffer(1,24000,24000);
                const d=b.getChannelData(0),tau=Math.PI*2;
                for(let i=0;i<d.length;i++){
                    const t=tau*i/d.length;
                    d[i]=name==='whine'?.7*Math.sin(478*t)+.2*Math.sin(956*t):
                        .49*Math.sin(782*t+8*Math.sin(19*t)+2*Math.sin(31*t))+
                        .32*Math.sin(847*t+11*Math.sin(13*t))+.18*Math.sin(1482*t+5*Math.sin(17*t));
                }
            }
            if(b)pending.set(name,Promise.resolve(b));
            else if(name.includes(':')||['noise','whine','squeal'].includes(name))return Promise.resolve(null);
            else{
                const request=load(name).then(buffer=>{
                    if(pending.get(name)!==request)return null;
                    if(buffer){buffers[name]=buffer;retryAt.delete(name);}
                    else{pending.delete(name);retryAt.set(name,audio.currentTime+15);}
                    return buffer;
                });
                pending.set(name,request);
            }
        }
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
    // Запис уже відфільтрований, моно і завжди посередині. Не створюємо
    // окремі вузли фільтра і панорами для музики на телефоні.
    function musicBus(){
        const gain=audio.createGain();
        gain.connect(master);
        return {gain};
    }
    // One decoder per recording. Inactive loops fade away before being released.
    function release(id,b){
        b.src?.stop();b.gain.disconnect();b.stereo?.disconnect();tracks.delete(id);
        if(id.startsWith('music-')){
            pending.delete(id);delete buffers[id];
        }
    }
    function layer(id,name,level,freq,pan=0,rate=1){
        const song=id.startsWith('music-');
        const fast=id.startsWith('exhaust:')||['engine','skid','rubber','intake','reverse','electric','clods'].includes(id);
        let b=tracks.get(id);
        const now=audio.currentTime;
        if(!b&&(level<.002||now<(retryAt.get(name)||0)))return;
        if(!b){
            b=song?musicBus():bus(freq,pan);tracks.set(id,b);b.gain.gain.value=0;
            bufferFor(name).then(buffer=>{
                if(tracks.get(id)!==b)return;
                if(!buffer){release(id,b);return;}
                // Запізнілий файл не повинен раптово заграти на повну гучність.
                const t=audio.currentTime;
                b.gain.gain.cancelScheduledValues?.(t);
                b.gain.gain.setValueAtTime(0,t);
                b.gain.gain.setTargetAtTime(b.level,t,b.fade);
                const s=b.src=audio.createBufferSource();
                s.buffer=buffer;s.loop=true;s.playbackRate.value=b.rate;
                s.connect(b.filter||b.gain);s.start(t,song?0:Math.random()*buffer.duration);
            });
        }
        if(level<.002){
            if(b.since!=null)return;
            b.since=now;
        }else b.since=null;
        // Не дублюємо події Web Audio для незмінних параметрів.
        if(b.level!==level){
            b.level=level;
            b.fade=fast?.035:song?(level?.65:.36):.23;
            if(b.src)b.gain.gain.setTargetAtTime(level,now,b.fade);
        }
        if(b.freq!==freq)b.filter?.frequency.setTargetAtTime(freq,now,fast?.045:.2);
        if(b.pan!==pan)b.stereo?.pan.setTargetAtTime(pan,now,.16);
        if(b.rate!==rate)b.src?.playbackRate.setTargetAtTime(rate,now,fast?.034:.09);
        b.rate=rate;b.freq=freq;b.pan=pan;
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
    // Тиха зміна теми без завантаження цілої доби наперед.
    let score='',wanted='',volume=0;
    function music(){
        if(!audio||muted)return;
        const next=fx?.music?wanted:'';
        if(score&&score!==next)layer(score,score,0,4200);
        score=next;
        if(score)layer(score,score,volume,4200);
    }
    fx?.attachSounds?.((...args)=>{
        if(audio&&!muted&&!document.hidden)play(...args);
    },music);
    // Лише раз на кілька секунд шукаємо одне найближче джерело.
    let nextAnimal=0;
    function yard(state,p){
        if(audio.currentTime<nextAnimal||sample.room||sample.night||sample.car||fx?.fishing)return;
        nextAnimal=audio.currentTime+7+Math.random()*8;
        let near,d=8;
        for(const group of [state.hens,state.yard,state.pets]){
            if(!group)continue;
            for(const a of group){
                if(a.lost||a.sick||a.doing==='sleep'||a.model?.visible===false)continue;
                const distance=Math.hypot(a.x-p.x,a.z-p.z);
                if(distance<d){d=distance;near=a;}
            }
        }
        if(!near)return;
        const axis=sample.axis;
        const pan=axis?Math.max(-.68,Math.min(.68,((near.x-p.x)*axis[0]+(near.z-p.z)*axis[2])/Math.max(d,2))):0;
        const pet=near.kind==='dog'||near.kind==='cat';
        if(pet&&near.doing!=='eat'&&near.doing!=='look'&&near.doing!=='sit')return;
        play(pet?(near.kind==='dog'?'dog':'purr'):'hen',.094*(1-d/8),.91+Math.random()*.1,pan);
    }
    let nextDetail=0,nextDrop=0;
    function household(activity,room,rain,night){
        const now=audio.currentTime;
        const wash=activity==='wash',bath=activity==='bath',water=activity==='water';
        const shower=activity==='shower',cooking=activity==='cook';
        layer('sink','basin',wash?.185:0,3700,0,.91);
        layer('tap','spray',shower?.221:bath?.147:water?.135:0,shower?4200:2650,0,shower?1.07:water?.81:.69);
        layer('stove','noise',cooking?.064:0,4100);
        layer('fan','motor',activity==='microwave'?.076:activity==='fridge'?.043:room==='shop'?.03:0,470,0,.74);
        layer('screen','avenue',activity==='tv'?.068:0,1180,0,1.15);
        const home=room==='home'||room==='apartment';
        layer('room','wind-loop',home?(night?.066:.036):0,night?480:680,0,.56);
        if(home&&rain>.16&&now>=nextDrop){
            play('drop',.043,.7+Math.random()*.4,Math.random()-.5);
            nextDrop=now+1.1+Math.random()*2.4;
        }
        if(activity!==previousActivity){
            if(previousActivity==='read')play('book',.102,.92);
            if(previousActivity==='bath')play('drain',.118,.94);
            if(previousActivity==='wash')play('drop',.084,.85);
            if(activity==='fridge'||previousActivity==='fridge')
                play('latch',.17,activity==='fridge'?1.23:.81,0,0,2400);
            if(activity==='eat'||activity==='drink')play('cups',.113,activity==='drink'?1.13:.93);
            if(activity==='drink')fx?.burst(364,750,.14,.035,{delay:.28});
            if(activity==='shake')fx?.burst(2280,720,.55,.13,{type:'noise',attack:.065});
            if(cooking)play('pot',.123,.84,0,0,3300);
            if(['sit','nap','sleep','mirror','pick','plant'].includes(activity))
                play('linen',.137,activity==='plant'?.7:activity==='pick'?1.19:.94);
            if(['tv','switch','microwave'].includes(activity))play('click',.13,.88);
            if(activity==='play')fx?.placement?.(true);
            if(activity==='plant')fx?.burst(1340,410,.27,.081,{type:'noise',delay:.23});
            previousActivity=activity;nextDetail=now;
        }
        if(now<nextDetail)return;
        nextDetail=now+3+Math.random()*2;
        if(activity==='read')play('page',.19,.91+Math.random()*.15);
        if(activity==='computer'){
            for(let i=0;i<3;i++)play('click',.066,1.23+Math.random()*.32,0,i*.135,2200);
            nextDetail=now+1.2+Math.random()*1.6;
        }
        if(activity==='warm'){
            fx?.burst(1240,380,.18,.068,{type:'noise'});
            fx?.burst(790,250,.29,.05,{type:'noise',delay:.19});
            nextDetail=now+.42+Math.random()*.97;
        }
        if(cooking)play('cups',.082,.82,0,.65);
        if(home&&night&&!activity)play('click',.041,.59,0,0,1150);
    }
    function mix(p,wet){
        for(const [id,b] of tracks){
            if(b.since==null||audio.currentTime-b.since<1.65)continue;
            release(id,b);
        }
        const state=environment(p);
        sample=acousticScene(p,ground,riverLevel,state,typeof cityPlan==='undefined'?null:cityPlan);
        sample.axis=state.camera?.matrixWorld?.elements;
        const fishing=fx?.fishing;
        const winter=!!globalThis.WorldWeather?.winter;
        sample.snow=state.snow??(winter?1:0);
        if(fishing)Object.assign(sample,{room:null,street:0,fountain:0,water:.84,waterPan:0,
            rain:fishing.rain?.68:0,leaves:fishing.rain?.69:.32,outdoors:1,zone:'fishing'});
        const {room,car,outdoors,water,waterPan,fountain,fountainPan,night,rain,street,leaves}=sample;
        const activity=fishing?null:state.activity;
        yard(state,p);
        household(activity,room,rain,night);
        const evening=state.minute>=990;
        const lesson=document.getElementById?.('school')?.open;
        wanted=lesson||night||state.minute==null||activity==='sleep'||activity==='nap'||activity==='tv'?'':
            winter?'music-winter':evening?'music-evening':'music-morning';
        volume=Math.SQRT1_2*((car||fishing)?.054:room?.083:.098);
        music();
        if(state.treating&&audio.currentTime>=nextPulse){
            const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
            o.frequency.value=740;
            g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.018,t+.012);
            g.gain.exponentialRampToValueAtTime(.0001,t+.14);
            o.connect(g).connect(master);o.start();o.stop(t+.15);
            nextPulse=t+.91;
        }
        const gust=1+.09*Math.sin(audio.currentTime*.83)+.05*Math.sin(audio.currentTime*1.71);
        const drops=Math.min(1,Number(rain)||0);
        const glass=!!room||car?.cab;
        layer('river','river-loop',winter&&!fishing?0:(.35*water*water+(wet?.075:0))*outdoors,
            glass?580:780+2520*water,waterPan);
        layer('spray','spray',.3*fountain*fountain*outdoors,glass?950:6150,fountainPan);
        // Навіть у штиль під кронами залишається тихий шелест.
        const canopy=leaves+.29*sample.trees*(1-leaves)*(winter?.22:1);
        layer('canopy','wind-loop',.17*canopy*outdoors*gust,800+canopy*3450,0,.85+.32*canopy);
        layer('rain','shower',drops*(glass?.112:.236),glass?1250:5750,0,.86+.2*drops);
        layer('street','avenue',street*(night?.038:.114)*outdoors,glass?490:1550);
        layer('snow','wind-loop',state.snowing&&!fishing?.078*gust*outdoors:0,1050,0,.63);
        if(room!==previousRoom){
            if(room==='shop'||room==='bakery')play('bell',.11,room==='shop'?1:.87);
            else if(room||previousRoom)play(room?'door-in':'door-out',.166,room?1.03:.95,0,0,3500);
            detail=1+Math.random()*2;previousRoom=room;
        }
        if(!!car!==previousCar){
            play('latch',.24,car?.95:1.07,0,.65);
            previousCar=!!car;
        }
    }
    const gearbox=typeof engineMotion==='function'?engineMotion():null;
    let engine=null,lastHit,previousModel,rivalLayer='';
    // Свой голос машины игрока и ближайшей чужой: записи моторов из sounds/engines.
    let own=null,other=null,waited=0,pops=0,wasLoad=0;
    const rivalMotion=new WeakMap();
    const drop=v=>{v?.voice.stop();return null;};
    function motorVoice(car,state,level,cab,dt){
        if(own&&own.model!==car.model)own=drop(own);
        if(!own){
            const file=typeof engineBank==='object'?engineBank.get(audio,car.model):null;
            if(!file){
                // Полторы секунды ждём файл, потом звучит запасной синтез.
                waited+=dt;
                return typeof engineBank==='object'&&!engineBank.failed(car.model)&&waited<1.5;
            }
            own={model:car.model,voice:engineVoice(audio,master,file.sheet,file.buffer),begin:0};
            if(waited<1.5&&Math.abs(car.v)<1){
                own.key=own.voice.shot('start',Math.max(.3,level*2.4));
                own.crank=audio.currentTime+file.sheet.start[1]-1.1;own.begin=own.crank+.75;
            }
            waited=2;
        }
        const now=audio.currentTime;
        let k=1;
        if(now<own.begin){
            if(now>own.crank&&(state.load>.25||state.speed>1))own.begin=now;
            else k=0;
        }
        if(k&&own.key){own.key.gain.setTargetAtTime(0,now,.09);own.key=null;}
        own.voice.set(state.rpm,state.load,level*2*k,{cut:cab?1900+2300*state.load:9000});
        pops-=dt;
        if(wasLoad>.6&&state.load<.3&&state.rev>.5&&pops<=0){pops=2.4;own.voice.shot('lift',level*1.3);}
        if(state.load>.6)wasLoad=state.load;else if(state.load<.3)wasLoad=0;
        return true;
    }
    function vehicle(car,dt,p){
        passing(car,dt,p);
        if(!car&&!engine)return;
        const speed=Math.abs(car?.v||0),cab=car?.cab;
        const race=globalThis.RaceTrack;
        const state=car&&gearbox?.update(car,dt);
        if(!car){
            gearbox?.reset();lastHit=undefined;own=drop(own);waited=wasLoad=0;
            layer('intake','noise',0,500);
            layer('reverse','whine',0,500);
            layer('electric','whine',0,500);
        }
        if(previousModel&&previousModel!==car?.model)layer('exhaust:'+previousModel,'',0,700);
        previousModel=car?.model;
        engine=state||car;
        const wx=globalThis.WorldWeather?.uniforms;
        const damp=wx?.wxWet?.value||0,snow=wx?.wxSnow?.value||0;
        const mud=Math.min(1,Math.max(0,car?.mud||0));
        const roll=Math.min(1,speed/21),drive=cab?.72:1;
        let voiced=false;
        if(state){
            const {rpm,rev,load,shift,reverse,electric=0}=state;
            const hybrid=car.model==='Hybrid',sport=!!race?.active||car.race;
            const exhaust=hybrid?.66:car.model==='niva'?.92:1;
            const level=(.062+.037*rev+.103*load)*(sport?1.08:1)*exhaust*drive*(1-electric);
            const wobble=1+(.003+.012*(1-rev))*Math.sin(audio.currentTime*16.3);
            const rate=rpm/2400*wobble;
            // Fundamental and overtones share crank speed. A separate filtered
            // intake opens with the throttle, even before the car starts moving.
            voiced=motorVoice(car,state,level,cab,dt);
            layer('exhaust:'+car.model,'pulse:'+car.model,voiced?0:level,
                (580+rev*1150+load*1900)*(cab?.48:1),0,rate);
            layer('intake','noise',(voiced?.3:1)*(.01+.086*load)*rev*drive,480+rev*1900,0,1);
            layer('reverse','whine',reverse?.029*Math.min(1,speed/4)*drive:0,2200,0,.46+speed*.16);
            // Тихий свист электромотора гибрида, растёт со скоростью.
            layer('electric','whine',electric*.034*Math.min(1,speed/2.5)*(.55+.45*load)*drive,2600,0,.5+speed*.21);
            if(shift){
                fx?.burst(146,63,.115,.072*drive,{delay:.035});
                fx?.burst(940,320,.14,.068*drive,{type:'noise',delay:.04});
            }
        }
        // Low mechanical texture, deliberately quieter than the firing pulses.
        layer('engine','motor',car&&!voiced?(.029+.025*(state?.load||0))*drive*(1-(state?.electric||0)):0,cab?360:720,0,
            .66+1.34*(state?.rev||0));
        // Визг бывает только на твёрдом. Физика знает это точно (skid), иначе считаем по заносу.
        const loose=Math.min(1,Math.max(mud,car?.soft||0)),slip=state?.slip||0;
        const friction=Number.isFinite(car?.skid)?Math.max(0,Math.min(1,car.skid)):
            Math.min(1,Math.max(0,(Math.abs(car?.drift||0)-.065)*4.7)*Math.min(1,speed/6)
            +slip*.72+(car?.brake?.13:0)*roll);
        layer('tyres','noise',Math.sqrt(roll)*(.064+.135*damp+.07*mud)*drive,
            (480+roll*1750+1800*damp)*(cab?.58:1),0,.88+.3*roll);
        layer('air','wind-loop',roll*roll*(cab?.073:.19),580+roll*1260,0,.82+roll*.61);
        layer('skid','noise',friction*.165*drive,1450+roll*1800,0,1);
        layer('rubber','squeal',friction*(1-loose)*(1-.72*damp)*(1-.93*snow)*.083*drive,
            1850,0,.73+roll*.28+friction*.18);
        layer('mud','river-loop',mud*Math.min(1,speed/3+slip)*.1*drive,760,0,.55);
        // Буксующие колёса на рыхлом: комья земли шуршат и бьют по аркам.
        // Тише мотора и рывками: ровное шипение превращало буксующую машину в самолёт.
        const chunk=.45+.55*Math.abs(Math.sin(audio.currentTime*23)*Math.sin(audio.currentTime*37));
        layer('clods','noise',loose*slip*.075*chunk*drive,360+slip*420,0,.42+slip*.3);
        if(car&&car.hitId!==lastHit){
            if(lastHit!==undefined&&car.hit){
                const force=Math.min(1,.18+car.hit*.09);
                play('latch',force*.55,.51+Math.random()*.08,0,0,1700);
                fx?.burst(129,42,.32,.24*force);
                fx?.burst(1120,150,.36,.32*force,{type:'noise'});
            }
            lastHit=car.hitId;
        }
    }
    // Слышна одна ближайшая чужая машина: соперник в гонке или другой игрок. У призрака звука нет.
    function passing(car,dt,p){
        const race=globalThis.RaceTrack,drive=car?.cab?.72:1,axis=sample.axis;
        let nearest=30,rival=null,model='',pan=0;
        const check=(o,x,z,name)=>{
            const d=Math.hypot(x-p.x,z-p.z);
            if(d>=nearest)return;
            nearest=d;rival=o;model=name;
            pan=axis?Math.max(-.84,Math.min(.84,((x-p.x)*axis[0]+(z-p.z)*axis[2])/Math.max(3,d))):0;
        };
        if(car)for(const bot of race?.opponents||[]){
            if(bot.ms)continue;
            const spot=bot.pose();
            check(bot,spot.x,spot.z,(typeof raceBotCars==='object'&&raceBotCars[bot.t?.kind==='dirt'?'dirt':'asphalt']?.model)||'hatchback');
        }
        for(const c of globalThis.netCars?.cars?.values()||[])if(c.mesh&&c.mesh.visible!==false)check(c,c.x,c.z,c.model);
        const name='rival:'+model;
        if(rivalLayer&&rivalLayer!==name){layer(rivalLayer,'',0,540);rivalLayer='';}
        if(other&&other.model!==model)other=drop(other);
        if(!rival||!gearbox)return;
        const level=.16*drive*(sample.room&&!car?.2:1)*(1-nearest/30)**2,cut=700+(30-nearest)*230;
        const file=other?true:typeof engineBank==='object'&&engineBank.get(audio,model);
        if(file){
            other||={model,voice:engineVoice(audio,master,file.sheet,file.buffer,pan)};
            let m=rivalMotion.get(rival);
            if(!m)rivalMotion.set(rival,m={gear:engineMotion(),v:rival.v||0});
            // Газ чужой машины не передаётся: судим по разгону.
            const v=rival.v||0;
            m.gain=(m.gain??0)+((v-m.v)/Math.max(.01,dt)-(m.gain??0))*(1-Math.exp(-dt*5));m.v=v;
            const gas=Math.abs(v)<.3?0:Math.max(0,Math.min(1,.4+m.gain*Math.sign(v)*.35));
            const s=m.gear.update({model,v,throttle:gas,brake:rival.braking||rival.flags?.brake,slip:rival.slip},dt);
            other.voice.set(s.rpm,s.load,level*1.6*(1-(s.electric||0)),{cut,pan});
            if(rivalLayer){layer(rivalLayer,'',0,540);rivalLayer='';}
            return;
        }
        if(typeof engineBank==='object'&&!engineBank.failed(model))return;
        rivalLayer=name;
        layer(name,'pulse:'+model,level*.85,cut*.3,pan,.52+Math.abs(rival.v||0)*.1);
    }
    function start(){
        if(isMuted())return;
        if(audio&&audio.state!=='closed')return;
        if(fx){
            audio=fx.wake();if(!audio)return;
        }else{
            const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return;
            audio=new Ctx();
        }
        master=audio.createGain();master.gain.value=muted?0:.8;
        master.connect(fx?.output||audio.destination);
    }
    if(!fx){
        window.addEventListener('pointerdown',start,{passive:true});
        window.addEventListener('keydown',start);
    }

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
    let stepRequest=0;
    function footstep(p,wet,pace){
        const floor=surfaceAt(p.x,p.z);
        const snow=!wet&&!sample.room&&sample.snow>.24&&['grass','gravel','dirt'].includes(floor);
        const kind=snow?'gravel':sample.room&&sample.room!=='home'?
            (['cafe','bakery','apartment'].includes(sample.room)?'wood':'stone'):floor;
        const name=wet?'river-loop':'steps-'+kind;
        const ticket=++stepRequest,t=audio.currentTime;
        if(buffers[name])return playStep(wet,pace,kind,snow);
        bufferFor(name).then(clip=>{
            if(!clip||ticket!==stepRequest||muted||document.hidden||carState()||fx?.fishing||audio.currentTime-t>.25)return;
            playStep(wet,pace,kind,snow);
        });
    }
    function playStep(wet,pace,set,snow){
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
        const buffer=buffers['steps-'+set],lens=stepSets[set],tone=stepTone[set];
        let i=Math.floor(Math.random()*lens.length);
        if(set+i===lastStep)i=(i+1)%lens.length;lastStep=set+i;
        const src=audio.createBufferSource();src.buffer=buffer;src.playbackRate.value=.93+Math.random()*.12;
        const f=audio.createBiquadFilter();f.type='lowpass';f.frequency.value=tone.cut*(.9+Math.random()*.2);f.Q.value=.4;
        const g=audio.createGain();g.gain.value=tone.gain*run*(.8+Math.random()*.2);
        if(snow){
            src.playbackRate.value*=.78;
            f.frequency.value=3100;
            fx?.burst(2740,920,.205,.052*run,{type:'noise',attack:.022,pan:stepSide*.15});
        }
        // Taper the ends of each fragment to avoid a clipped heel transient.
        const duration=(lens[i]+.03)/src.playbackRate.value,level=g.gain.value;
        g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+.004);
        g.gain.setValueAtTime(level,t+duration-.021);g.gain.linearRampToValueAtTime(0,t+duration);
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
        // Как и в butterflies.js: зимой, ночью и в дождь бабочек нет.
        const W=globalThis.walkWeather,away=!!(globalThis.WorldWeather?.winter||W&&(W.night||W.raining||W.snowing||W.state.snow>.15));
        for(const b of flock)b.body.visible=!away;
        if(away)return;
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

    let motorTimer=0,cycleClock=0,lastWork=null,contact=-1,airTime=0,rideBump=0;
    function garden(job){
        if(job!==lastWork){lastWork=job;contact=-1;}
        if(!job||!fx)return;
        if(job.kind==='chop'){
            const hit=Math.floor(job.time-.78);
            if(hit<=contact||hit>2)return;
            contact=hit;
            fx.burst(216,86,.23,.11,{type:'triangle'});
            fx.burst(2420,760,.12,.18,{type:'noise'});
            if(job.felled)fx.burst(1320,160,.91,.21,{type:'noise',delay:.34,attack:.15});
        }else if(job.kind==='dig'){
            if(job.cut&&contact<0){
                contact=0;
                fx.burst(490,162,.18,.065,{type:'triangle'});
                fx.burst(1840,380,.38,.167,{type:'noise',attack:.018});
            }
            if(job.thrown&&contact<1){
                contact=1;fx.burst(1250,244,.32,.11,{type:'noise',delay:.24,attack:.035});
            }
        }else if(contact<0&&(job.sown||job.picked||job.finished)){
            contact=0;
            fx.burst(job.sown?1320:2940,650,.26,.094,{type:'noise',attack:.025});
            if(job.picked)fx.burst(490,765,.105,.033);
        }
    }
    function update(dt,t,p,pace,wet,job=null,airborne=false,ride=null){
        updateButterflies(dt,t,p);
        if(fx?.context&&!audio)start();
        if(muted!==isMuted()){
            muted=isMuted();
            if(!muted&&!audio)start();
            if(master)master.gain.setTargetAtTime(muted?0:.8,audio.currentTime,.05);
            if(muted){
                stepRequest++;
                for(const [id,b] of tracks)release(id,b);
                score='';gearbox?.reset();engine=null;lastHit=undefined;own=drop(own);other=drop(other);waited=0;
            }
            timer=0;motorTimer=.04;airTime=0;
        }
        if(!audio||muted||document.hidden)return;
        timer-=dt;
        if(timer<=0){
            timer=.26;mix(p,wet);
            const roll=ride&&!airborne?Math.min(1,pace/6):0;
            layer('cycle','noise',roll*.081,ride==='bike'?1120:1620,0,.72+.46*roll);
        }
        motorTimer+=dt;
        if(motorTimer>=.032){
            vehicle(carState(),motorTimer,p);motorTimer=0;
        }
        const {room,night,trees,street,car,rain}=sample;
        detail-=dt;
        if(detail<=0){
            detail=5+Math.random()*9;
            if(room==='cafe'||room==='bakery')play('cups',.16,room==='bakery'?.77:.97+Math.random()*.17,Math.random()-.5);
            else if(room==='post'||room==='office')play('page',.089,.81,.18);
            else if(room==='shop')play('click',.063,.77,-.24);
            else if(!room&&!car&&!rain&&night&&!street&&sample.snow<.1)call('cricket',.7,Math.random()*1.6-.8);
            else if(!room&&!car&&!rain&&!night&&trees>.2&&audio.currentTime-lastCall>4){
                call(Math.random()<.6?'sparrow':'starling',.45,Math.random()*1.6-.8);
                lastCall=audio.currentTime;
            }
        }
        garden(job);
        if(airborne)airTime+=dt;
        else{
            if(airTime>.16&&!ride&&!car&&!carState()&&!fx?.fishing){
                fx?.burst(148,58,.19,.088*Math.min(1,airTime*2));
                footstep(p,wet,2);stepClock=0;
            }
            airTime=0;
        }
        // Врезался на велосипеде: глухой удар и дребезг.
        const bump=ride?globalThis.walkRide?.shake||0:0;
        if(bump>rideBump+.1){
            fx?.burst(150,62,.2,.16*bump);
            fx?.burst(1500,420,.16,.09*bump,{type:'noise'});
        }
        rideBump=bump;
        if(ride&&pace>.3&&!airborne){
            cycleClock+=dt*pace;
            if(cycleClock>.49){
                cycleClock%=.49;
                fx?.burst(ride==='bike'?1810:970,660,.052,.021,{type:'noise'});
            }
        }
        if(pace>.3&&!ride&&!airborne&&!fx?.fishing&&!carState()){
            stepClock+=dt*Math.max(Math.min(3.45,pace*1.15),pace*.63);
            if(stepClock>1){stepClock%=1;footstep(p,wet,pace);}
        }else stepClock=.7;
    }
    return {update,surfaceAt,birdCall,get engine(){return engine;},get zone(){return sample.zone;},get loaded(){return Object.keys(buffers);}};
}
