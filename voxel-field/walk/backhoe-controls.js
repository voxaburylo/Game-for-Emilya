'use strict';

// Клавиатура и мультитач используют общие оси. Кнопки копки доступны
// только на стоящем погрузчике. В режиме стрелы педали отключены.
function createBackhoeControls({rear,toggle,truck,transfer,unload,read,
    blocked=()=>!!document.querySelector('dialog[open],#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])')}){
    const css=document.createElement('style');
    css.textContent=`
#dig-tools,#dig-pad{position:fixed;z-index:7;display:flex;gap:6px;pointer-events:none;color:#21372c;
  font:800 13px/1.15 var(--ui-font,system-ui);user-select:none;-webkit-user-select:none}
#dig-tools{top:calc(max(10px,env(safe-area-inset-top)) + 60px);left:max(10px,env(safe-area-inset-left));flex-wrap:wrap;
  max-width:calc(100% - max(10px,env(safe-area-inset-left)) - max(82px,env(safe-area-inset-right) + 72px))}
#dig-pad{gap:8px;align-items:flex-end;justify-content:space-between;
  bottom:max(10px,env(safe-area-inset-bottom));left:max(7px,env(safe-area-inset-left));right:max(7px,env(safe-area-inset-right));
  max-width:710px;margin:auto}
#dig-pad button,#dig-tools button{font:inherit;border:0;border-radius:14px;color:inherit;background:#fffcf3;
  box-sizing:border-box;pointer-events:auto;touch-action:none;box-shadow:0 3px 0 #1c332c45,0 3px 10px #10261a21;
  display:flex;align-items:center;justify-content:center;padding:0;gap:5px;cursor:pointer;-webkit-tap-highlight-color:transparent}
#dig-tools button{min-height:50px;min-width:50px;padding:0 11px}
#dig-tools button span:empty{display:none}
#rear-truck span{white-space:pre-line}
#dig-tools button svg{width:30px;height:30px;fill:currentColor}
#dig-pad button:active,#dig-tools button:active{transform:translateY(2px);background:#ffda85}
#dig-tools #tractor-range[aria-pressed=true],#dig-tools .accent,#dig-pad .accent{background:#ffcf69;color:#432f12}
#dig-tools button:disabled,#dig-pad button:disabled{opacity:.8;cursor:default}
#dig-pad .dig-stick{position:relative;flex:none;width:clamp(92px,31vw,136px);aspect-ratio:1;border-radius:50%;
  color:white;box-sizing:border-box;border:1.5px solid #fff9;background:#15372e9e;pointer-events:auto;touch-action:none;
  box-shadow:0 4px 12px #0002,inset 0 0 16px #122c2640;-webkit-touch-callout:none}
#dig-pad .dig-stick i{position:absolute;inset:29%;border-radius:50%;background:#ffffffe0;box-shadow:0 2px 6px #152b2488}
#dig-pad .dig-stick svg{width:100%;height:100%}
#dig-pad .dig-stick b{position:absolute;bottom:105%;left:-1px;right:-1px;padding:5px 0;
  background:#15372eeb;border-radius:14px;font-size:clamp(11px,3vw,12px);line-height:1.35;white-space:nowrap}
#dig-pad .dig-stick span{display:flex;align-items:center;justify-content:center;gap:4px;font-variant-emoji:text}
#dig-pad .dig-stick kbd{color:white;background:#ffffff29}
/* Дети не читают: на стиках и кнопках рисунки, слова остаются для озвучивания. */
#dig-pad :is(.dig-stick strong,button>span,button>em){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
body:not(.pc-drive) #dig-pad .dig-stick b{display:none}
#dig-pad button i{display:grid;place-items:center}#dig-pad button i svg{width:44px;height:40px}
#dig-pad .dig-stick .way{fill:currentColor;stroke:none}
#dig-pad .dig-stick.on i{background:#ffcf69}
#dig-pad .dig-stick.on b{color:#ffda87}
/* «Копать» и «Стоп» остаются на месте при появлении процента и кнопки выгрузки. */
#dig-pad .dig-mid{display:grid;grid-template-rows:24px 48px 48px;flex:1;min-width:0;max-width:150px;margin:auto;gap:6px}
#dig-pad small{grid-row:1;justify-self:center}
#rear-dig{grid-row:2}
#rear-dump{grid-row:3}
#dig-pad .dig-mid button{min-height:48px;font-size:clamp(12px,3.1vw,14px)}
#dig-pad button[hidden],#dig-pad output:empty,#dig-pad small:empty{display:none}
#dig-pad output,#dig-pad small{color:white;align-self:center;text-align:center;border-radius:14px;padding:5px 9px;
  background:#16362ff0;font-size:12px}
#dig-pad output{position:absolute;bottom:calc(100% + 60px);left:50%;transform:translateX(-50%);width:max-content;max-width:80vw}
#dig-tools kbd,#dig-pad kbd{font:700 10px system-ui;background:#273e2e14;border-radius:5px;padding:2px 4px}
#dig-pad[hidden],#dig-tools[hidden],#dig-tools button[hidden],body:not(.pc-drive) :is(#dig-pad,#dig-tools) kbd,
body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) :is(#dig-tools,#dig-pad),
body:has(#dig-pad:not([hidden])) :is(#tractor-speed,#tractor-keys,#tractor-drive,#hint){display:none}
@media(max-height:460px){#dig-pad .dig-stick{width:min(31vw,105px)}
  #dig-pad output{bottom:calc(100% + 6px);max-width:calc(100% - 248px)}}
@media(max-width:460px),(max-height:460px){#dig-pad kbd,#dig-tools kbd{display:none}}
@media(max-width:365px){#dig-tools button{font-size:11px;padding:0 7px}#dig-pad{gap:4px}}
`;
    document.head.append(css);
    const tools=document.createElement('div'),pad=document.createElement('div');
    tools.id='dig-tools';pad.id='dig-pad';tools.hidden=pad.hidden=true;
    const icons={
        wheel:'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22m0 3a8 8 0 0 1 7.7 6h-4.4a3.5 3.5 0 0 0-6.6 0H4.3A8 8 0 0 1 12 4m-7.7 9h4.5l2 7A8 8 0 0 1 4.3 13m9.4 7 2-7h4A8 8 0 0 1 13.7 20M12 10.6a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8',
        dump:'M2 6h14l-3 9H4zm15-1 5-3 1 2-5 3zM6 18h2v4H6zm4 0h2v5h-2zm4-1h2l1 4h-2z',
        arm:'M1 19h10v3H1zm2-5h5l3-10h4l7 9v6h-6l-1-4 4-1-6-7-2 10H3z',
        truck:'M1 5h13v9H3zm14 3h5l3 5v5h-2a3 3 0 0 0-6 0H9a3 3 0 0 0-6 0H1v-3h14zm2 2v3h4l-2-3zM8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0'};
    const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
    tools.innerHTML='<button id="rear-toggle" aria-keyshortcuts="B">'+icon('arm')+'<span></span><kbd>B</kbd></button>'+
        '<button id="rear-truck" aria-keyshortcuts="T">'+icon('truck')+'<span></span><kbd>T</kbd></button>'+
        '<button id="tip-dump" class="accent" aria-keyshortcuts="G">'+icon('dump')+'<span></span><kbd>G</kbd></button>';
    // Ковш сбоку: поворот показывает, что с ним станет, стрелка — куда пойдёт стрела.
    const scoop=(x,y,turn,more='')=>'<g transform="translate('+x+' '+y+') rotate('+turn+')"><path class="way" d="M-8-5h16l-3 8q-5 4-10 0z"/>'+more+'</g>';
    const ways={
        // Поворот стрелы по дуге, рука дальше и ближе.
        'rear-stick':'<path d="M39 13l11-7 11 7M39 23l11-7 11 7M39 78l11 7 11-7M39 87l11 7 11-7"/>'+
            '<path d="M24 32Q12 42 13 60M7 53l6 8 7-6M76 32q12 10 11 28M93 53l-6 8-7-6"/>',
        // Опустить, поднять, набрать землю, высыпать.
        'rear-boom':scoop(41,14,0)+'<path d="M61 7v15M55 16l6 6 6-6"/>'+scoop(41,88,0)+'<path d="M61 95V80M55 86l6-6 6 6"/>'+
            scoop(15,51,-18)+'<path class="way" d="M8 44q3-6 8-4 5-3 7 1z"/>'+
            scoop(85,46,70)+'<path d="M81 58v1M88 60v1M84 65v1M91 67v1" stroke-width="4"/>'};
    const bucket='<path d="M9 7h25l-5 16H14z" fill="currentColor"/>',ground='<path d="M3 34h38" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>';
    const down='<path d="M21 18v12m-6-6 6 6 6-6" stroke="#fff" stroke-width="3.500" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    const tipped='<path d="M8 12 25 3l9 13-16 5z" fill="currentColor"/><path d="M13 24v2m7-2v2m-3 3v2m8-5v2" stroke="currentColor" stroke-width="3.500" stroke-linecap="round"/>';
    const wrap=s=>'<svg viewBox="0 0 44 38" fill="none" aria-hidden="true">'+s+'</svg>';
    const deeds={
        'Копать':wrap(bucket+ground+down),
        'Стоп':wrap('<rect x="10" y="7" width="24" height="24" rx="4" fill="currentColor"/>'),
        'Высыпать':wrap(tipped+ground),
        'В кузов':wrap('<path d="M11 2h15l-3 8h-9z" fill="currentColor"/><path d="M18 11v3" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M3 16h25v13H6zm27 3h7l4 5v5H30z" fill="currentColor"/><circle cx="12" cy="31" r="4" fill="currentColor"/><circle cx="33" cy="31" r="4" fill="currentColor"/>'),
        'Ставим опоры':wrap('<path d="M22 5v12M7 13h30M9 13v18M35 13v18M4 32h11M29 32h11" stroke="currentColor" stroke-width="3.500" stroke-linecap="round"/>')
    };
    const axes=[
        {x:['A D','↔ Поворот','← Влево','→ Вправо'],y:['W S','↕ Вылет','↑ Дальше','↓ Ближе']},
        {x:['X Z','↔ Ковш','← Набрать','→ Высыпать'],y:['F R','↕ Стрела','↑ Опустить','↓ Поднять']}
    ];
    const caption=(axis,[keys,name])=>'<span><strong class="dig-'+axis+'">'+name+'</strong><kbd>'+keys+'</kbd></span>';
    const stick=(id,{x,y},hint)=>'<div id="'+id+'" class="dig-stick" role="group" aria-label="'+hint+'" title="'+hint+'">'+
        '<b>'+caption('y',y)+caption('x',x)+'</b>'+
        '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+ways[id]+'</svg><i></i></div>';
    pad.innerHTML=stick('rear-stick',axes[0],'Дальше (W), ближе (S), поворот влево (A) или вправо (D)')+
        '<div class="dig-mid"><output></output><small></small><button id="rear-dig" class="accent" aria-keyshortcuts="Space"><i></i><span></span><kbd>Пробел</kbd></button>'+
        '<button id="rear-dump" aria-keyshortcuts="G" aria-label="На землю" title="На землю"><i>'+deeds['Высыпать']+'</i><kbd>G</kbd></button></div>'+
        stick('rear-boom',axes[1],'От себя — опустить (F), на себя — поднять (R), влево — набрать (X), вправо — высыпать (Z)');
    document.body.append(tools,pad);
    const mode=tools.querySelector('#rear-toggle'),call=tools.querySelector('#rear-truck'),tip=tools.querySelector('#tip-dump');
    const main=pad.querySelector('#rear-dig'),dump=pad.querySelector('#rear-dump');
    const gauge=pad.querySelector('small'),info=pad.querySelector('output');
    const held=new Map(),sticks=[];
    // ISO. Оба пальца независимы. Мёртвая зона по каждой оси помогает
    // поднять ковш без случайной выгрузки при небольшом смещении вбок.
    for(const elem of pad.querySelectorAll('.dig-stick')){
        const knob=elem.querySelector('i'),v={x:0,y:0,id:null};
        const hints=axes[sticks.length],horizontal=elem.querySelector('.dig-x'),vertical=elem.querySelector('.dig-y');
        v.show=(x,y)=>{
            text(horizontal,hints.x[x<0?2:x>0?3:1]);
            text(vertical,hints.y[y<0?2:y>0?3:1]);
            elem.classList.toggle('on',!!(x||y));
        };
        sticks.push(v);
        function drag(e){
            if(v.id!==e.pointerId)return;
            if(pad.hidden||blocked())return clear();
            const r=elem.getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
            if(!r.width||!r.height)return v.reset();
            const radius=r.width*.31,scale=Math.max(radius,Math.hypot(x,y));
            const axis=d=>Math.sign(d)*Math.max(0,(Math.abs(d)/scale-.14)/.86);
            v.x=axis(x);v.y=axis(y);
            knob.style.transform='translate('+x*radius/scale+'px,'+y*radius/scale+'px)';
        }
        v.reset=()=>{
            const id=v.id;
            v.id=null;v.x=v.y=0;knob.style.transform='';v.show(0,0);
            if(id!==null&&elem.hasPointerCapture?.(id))elem.releasePointerCapture(id);
        };
        elem.addEventListener('pointerdown',e=>{
            e.preventDefault();e.stopPropagation();
            if(v.id!==null||e.button>0||e.target?.closest?.('b'))return;
            // Без захвата можно вести палец в пределах круга до pointerleave.
            try{elem.setPointerCapture(e.pointerId);}catch{}
            v.id=e.pointerId;drag(e);
        });
        elem.addEventListener('pointermove',drag);
        elem.addEventListener('pointerleave',e=>{
            if(v.id===e.pointerId&&!elem.hasPointerCapture?.(v.id))v.reset();
        });
        for(const type of ['pointerup','pointercancel','lostpointercapture'])elem.addEventListener(type,e=>{
            if(v.id===e.pointerId)v.reset();
        });
    }
    function clear(){held.clear();for(const s of sticks)s.reset();}
    const shortcuts={KeyW:'out',KeyS:'in',KeyA:'left',KeyD:'right',KeyR:'up',KeyF:'down',KeyZ:'open',KeyX:'close',
        ArrowUp:'out',ArrowDown:'in',ArrowLeft:'left',ArrowRight:'right'};
    function text(el,s){if(el.textContent!==s)el.textContent=s;}
    // T5: кнопки JCB — только картинки (дети не читают). Слово остаётся в aria-label и подсказке
    // для взрослого. На «самосвале» видны лишь литры, если они есть.
    function label(btn,s){
        if(btn.getAttribute?.('aria-label')!==s){btn.setAttribute?.('aria-label',s);btn.title=s;}
        const num=btn.closest?.('#dig-tools')?(s.match(/\d[\d\s]*\/\s*\d+\s*л/)||[''])[0]:s;
        text(btn.querySelector('span'),num);
    }
    function sync(){
        const {driving,machine,near,canDump,busy,truckLoad,truckCapacity}=read();
        const loader=machine==='jcb',tipper=machine==='tipper';
        tools.hidden=!driving||!(loader||tipper||canDump);
        pad.hidden=!driving||!rear.active;
        if(tools.hidden)return;
        mode.hidden=!loader;mode.classList.toggle('accent',rear.active);
        label(mode,rear.active?'Ехать':'Экскаватор');
        const want=rear.active?'wheel':'arm';
        const svg=mode.querySelector?.('svg');
        if(svg&&mode.dataset&&mode.dataset.icon!==want){mode.dataset.icon=want;svg.outerHTML=icon(want);}
        call.hidden=loader?!rear.active:!(tipper&&near);
        if(!call.hidden)label(call,tipper?'В экскаватор':near?'В самосвал\n'+Math.round(truckLoad*1000)+' / '+Math.round(truckCapacity*1000)+' л':'Подать самосвал');
        call.disabled=busy;
        tip.hidden=loader||!canDump&&!busy;
        tip.disabled=busy;label(tip,busy?'Разгружаем…':'Выгрузить');
        if(pad.hidden)return;
        const load=rear.carry;
        const truck=load>0&&rear.locate();
        text(gauge,load?Math.round(load*100/rear.capacity)+'%':'');
        text(info,rear.notice);
        main.disabled=rear.phase==='opening';
        label(main,main.disabled?'Ставим опоры':rear.phase?'Стоп':truck?'В кузов':load?'Высыпать':'Копать');
        const deed=main.querySelector('span').textContent;
        if(main.deed!==deed){main.deed=deed;main.querySelector('i').innerHTML=deeds[deed];}
        dump.hidden=!truck||!!rear.phase;
    }
    for(const [b,fn] of [[mode,toggle],[call,()=>read().near?transfer():truck()],[tip,unload],
        [main,()=>rear.action(rear.carry&&!rear.locate()?'dump':'dig')],[dump,()=>rear.action('dump')]]){
        b.addEventListener('click',()=>{
            if(b.hidden||b.disabled||tools.hidden||blocked())return;
            clear();fn();sync();
        });
    }
    for(const panel of [tools,pad])panel.addEventListener('contextmenu',e=>e.preventDefault());
    // Захватываем клавиши до обработчиков ходьбы и переднего ковша.
    addEventListener('keydown',e=>{
        if(e.defaultPrevented||tools.hidden||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable]')||blocked())return;
        const axis=rear.active&&shortcuts[e.code];
        const release=rear.active&&e.code==='KeyG';
        const button=({KeyB:mode,KeyT:call,KeyG:tip,Space:rear.active?main:null})[e.code];
        if(!axis&&!release&&(!button||button.hidden))return;
        e.preventDefault();e.stopImmediatePropagation();
        if(e.repeat)return;
        if(axis)held.set(e.code,axis);
        // Между обновлениями панели основная кнопка может уже означать «В кузов».
        else if(release){
            if(rear.carry&&!rear.phase){clear();rear.action('dump');sync();}
        }else button.click();
    },true);
    addEventListener('keyup',e=>{held.delete(e.code);});
    addEventListener('blur',clear);addEventListener('resize',clear);document.addEventListener('visibilitychange',clear);
    let clock=0;
    function update(dt){
        if(!read().driving)return;
        if((clock+=dt)>=.12){clock=0;sync();}
        if(!rear.active)return;
        if(blocked()){clear();return;}
        const keys=new Set(held.values()),axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
        const [left,right]=sticks;
        const swing=axis('left','right')||-left?.x||0,extend=axis('out','in')||-left?.y||0;
        const lift=axis('up','down')||right?.y||0,curl=axis('close','open')||-right?.x||0;
        left?.show(-swing,-extend);right?.show(-curl,lift);
        rear.update(dt,{swing,extend,lift,curl});
    }
    return {sync,update,clear,tools};
}
