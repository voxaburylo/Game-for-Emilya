'use strict';
// Общая шкала времени для лиц со встроенными и процедурными формами.
// Поза редактора остаётся базовой. Переход начинается с видимого выражения.
const Emotions=(()=>{
    const channels=['smile','lipPart','open','sad','brow','frown','squint','winkL','winkR','active'];
    const poses={
        neutral:{},
        warm:{smile:.47,brow:.085,squint:.095},
        smile:{smile:1,lipPart:1,brow:.20,squint:.16},
        laugh:{smile:1,lipPart:1,brow:.27},
        sad:{sad:1,squint:.12},
        angry:{frown:1,sad:.24,squint:.23},
        open:{open:1,brow:1},
        wink:{winkL:1,smile:.50,brow:.32},
        winkR:{winkR:1,smile:.50,brow:.32},
        tired:{squint:.48,sad:.27,brow:.08},
        yawn:{open:1,squint:.96,brow:.29},
        uphill:{frown:.24,squint:.13,sad:.06},
        exhale:{open:.17,squint:.16},
        brake:{open:.34,brow:.53},
        relief:{smile:.38,brow:.12,squint:.07}
    };
    // Brief road cues yield to deliberate gestures and the editor.
    const cues={uphill:[.29,.95,.42],exhale:[.18,.37,.36],brake:[.11,.36,.48],relief:[.23,.82,.48]};
    const aliases={happy:'smile',surprise:'open',surprised:'open',joy:'smile'};
    const clamp=x=>Math.min(1,Math.max(0,Number.isFinite(x)?x:0));
    const fade=x=>{const t=clamp(x);return t*t*(3-2*t);};
    const valid=k=>Object.hasOwn(poses,k)?k:Object.hasOwn(aliases,k)?aliases[k]:'';
    const blank=()=>Object.fromEntries(channels.map(k=>[k,0]));
    function create({riseTime=.24,part=1,lids=.16,pause=1.28,laughPeriod=.35}={}){
        const base=blank(),out=blank(),from=blank();
        const smile={...poses.smile,lipPart:part,squint:lids};
        const moving={};
        let kind='',hold=false,clock=0,rise=0,stay=0,release=0;
        function set(name,v){
            if(name==='smile'){
                // В первой половине шкалы работают уголки губ, щёки и веки.
                base.smile=clamp(v);
                base.lipPart=part*fade((base.smile-.48)/.52);
                base.squint=lids*base.smile;
            }
            if(name==='browLift')base.brow=clamp(v);
        }
        function begin(k,preview,immediate){
            Object.assign(from,out);
            hold=preview&&!!k;clock=0;kind=k;
            const wink=k==='wink'||k==='winkR';
            rise=wink?.14:k==='open'?.17:k==='yawn'?.52:k==='smile'||k==='warm'?riseTime:.24;
            stay=wink?.245:k==='open'?.76:k==='yawn'?1.76:k==='laugh'?1.52:k==='smile'?pause:k==='warm'?.93:1.28;
            release=wink?.29:k==='yawn'?.68:.52;
            if(Object.hasOwn(cues,k))[rise,stay,release]=cues[k];
            if(immediate)clock=rise;
            if(!k&&immediate)Object.assign(out,base);
        }
        function react(k){
            k=valid(k);
            if(!k||hold||kind===k&&clock<.12)return;
            if(Object.hasOwn(cues,k)&&kind&&!Object.hasOwn(cues,kind))return;
            begin(k,false,false);
        }
        function preview(k,immediate=false){
            if(!k||valid(k))begin(valid(k),true,immediate);
        }
        // После первого акцента брови опускаются, щёки остаются поднятыми.
        // Губы сходятся раньше уголков. В редакторе сохраняем точную позу.
        function easeSmile(pose){
            const u=(clock-rise)/(stay-rise);
            moving.smile=pose.smile*(1-.083*fade((u-.35)/.81));
            moving.lipPart=(pose.lipPart||0)*(1-.31*fade((u-.09)/.88));
            moving.open=0;
            moving.brow=pose.brow*(1.26-.86*fade((u+.04)/.60));
            moving.squint=pose.squint*(1+.27*fade(u/.24)-.42*fade((u-.28)/.72));
            return moving;
        }
        // Челюсть движется на выдохах. Интервалы понемногу растут, а к
        // последнему выдоху остаётся улыбка с чуть приоткрытыми губами.
        function laugh(){
            const t=clock-.35;
            const phase=2*Math.PI*(t/laughPeriod-(hold?0:.24*t*t));
            const air=hold?1:1-fade((clock-.45)/1.1);
            const pulse=.5+.5*Math.cos(phase);
            const cheeks=.5+.5*Math.cos(phase-.65);
            moving.open=.055+air*(.205+.46*pulse);
            moving.smile=hold?1:.935+.065*cheeks*air;
            moving.lipPart=.64+.36*air;
            moving.brow=.095+air*(.11+.11*pulse);
            moving.squint=lids+air*(.4-lids+.32*cheeks);
            return moving;
        }
        function update(dt){
            if(Number.isFinite(dt)&&dt>0)clock+=dt;
            if(!hold&&clock>=stay+release)kind='';
            if(!kind&&clock>=rise)return Object.assign(out,base);
            let pose=kind==='smile'?smile:poses[kind];
            const attack=fade(clock/rise);
            const fall=hold||!kind?0:fade((clock-stay)/release);
            // Щёки поднимаются первыми. При затухании губы смыкаются
            // до расслабления уголков, а прищур задерживается на мгновение.
            const smiling=kind==='smile'||kind==='warm';
            const laughing=kind==='laugh';
            if(laughing)pose=laugh();
            else if(smiling&&!hold)pose=easeSmile(pose);
            // Если рот уже открыт, задержка раскрытия при переходе от
            // удивления к улыбке даёт лишнее смыкание и повторный рывок.
            const delay=smiling?.34*(1-fade(from.open/.32)):0;
            const opening=delay?fade((clock/rise-delay)/(1-delay)):attack;
            const wink=!hold&&(kind==='wink'||kind==='winkR');
            const releasing=(smiling||laughing)&&!hold;
            const closing=releasing?fade((clock-stay)/(.74*release)):fall;
            const soften=releasing?fade(((clock-stay)/release-.13)/.87):fall;
            for(const key of channels){
                let value=kind?(key==='active'?1:pose[key]||0):base[key];
                let enter=key==='lipPart'?opening:attack;
                // Подмигивание не должно захлопывать челюсть в ритме века.
                // Сохраняем часть улыбки до того, как глаз снова откроется.
                if(wink&&(key==='smile'||key==='lipPart'||key==='open')){
                    if(key!=='open')value=Math.max(value,from[key]*.82);
                    enter=fade(clock/stay);
                }
                const exit=key==='lipPart'?closing:key==='squint'?soften:fall;
                out[key]=(from[key]*(1-enter)+value*enter)*(1-exit)+base[key]*exit;
            }
            return out;
        }
        function relax(){if(kind&&!hold)begin('',false,false);}
        return {set,react,update,preview,relax};
    }
    // A short blink can straddle two frames at 15–30 Hz. Preserve contact
    // on the first sample crossing the peak without stretching the release.
    function blinkWeight(age,dt){
        if(age>=.078&&age-dt<.078&&age<.15)return 1;
        return fade(age/.078)*(1-fade((age-.101)/.145));
    }
    return {create,blinkWeight};
})();
