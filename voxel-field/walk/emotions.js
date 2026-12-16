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
    function create({riseTime=.24,part=1,lids=.16,pause=1.28}={}){
        const base=blank(),out=blank(),from=blank();
        const smile={...poses.smile,lipPart:part,squint:lids};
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
        function update(dt){
            if(Number.isFinite(dt)&&dt>0)clock+=dt;
            if(!hold&&clock>=stay+release)kind='';
            if(!kind&&clock>=rise)return Object.assign(out,base);
            const pose=kind==='smile'?smile:poses[kind],attack=fade(clock/rise);
            const fall=hold||!kind?0:fade((clock-stay)/release);
            // Щёки поднимаются первыми. При затухании губы смыкаются
            // до расслабления уголков, а прищур задерживается на мгновение.
            const smiling=kind==='smile'||kind==='warm';
            const opening=smiling?fade((clock/rise-.34)/.66):attack;
            const closing=smiling&&!hold?fade((clock-stay)/(.74*release)):fall;
            const soften=smiling&&!hold?fade(((clock-stay)/release-.13)/.87):fall;
            // В смехе движение нижней челюсти опережает прищур.
            const pulse=kind==='laugh'?Math.cos(17.5*clock+.66*Math.sin(4.7*clock)):0;
            for(const key of channels){
                let value=kind?(key==='active'?1:pose[key]||0):base[key];
                if(kind==='laugh'){
                    if(key==='open')value=.495+.225*pulse;
                    if(key==='squint')value=.56+.16*Math.cos(17.5*clock+.66*Math.sin(4.7*clock)-.65);
                }
                const enter=key==='lipPart'?opening:attack;
                const exit=key==='lipPart'?closing:key==='squint'?soften:fall;
                out[key]=(from[key]*(1-enter)+value*enter)*(1-exit)+base[key]*exit;
            }
            return out;
        }
        function relax(){if(kind&&!hold)begin('',false,false);}
        return {set,react,update,preview,relax};
    }
    return {create};
})();
