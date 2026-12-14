'use strict';

// Клавиатура и мультитач используют общие оси. Кнопки копки доступны
// только на стоящем погрузчике. В режиме стрелы педали отключены.
function createBackhoeControls({rear,toggle,truck,transfer,unload,read}){
    const css=document.createElement('style');
    css.textContent=`
#dig-tools,#dig-pad{position:fixed;z-index:7;display:flex;gap:6px;pointer-events:none;color:#21372c;
  font:800 13px/1.15 var(--ui-font,system-ui);user-select:none;-webkit-user-select:none}
#dig-tools{top:calc(max(10px,env(safe-area-inset-top)) + 60px);left:max(10px,env(safe-area-inset-left));flex-wrap:wrap;
  max-width:calc(100% - max(10px,env(safe-area-inset-left)) - max(82px,env(safe-area-inset-right) + 72px))}
#dig-pad{--unit:clamp(35px,calc(13vw - 7px),49px);gap:8px;align-items:flex-end;justify-content:space-between;
  bottom:max(10px,env(safe-area-inset-bottom));left:max(7px,env(safe-area-inset-left));right:max(7px,env(safe-area-inset-right));
  max-width:710px;margin:auto}
#dig-pad button,#dig-tools button{font:inherit;border:0;border-radius:14px;color:inherit;background:#fffcf3;
  box-sizing:border-box;pointer-events:auto;touch-action:none;box-shadow:0 3px 0 #1c332c45,0 3px 10px #10261a21;
  display:flex;align-items:center;justify-content:center;padding:0;gap:5px;-webkit-tap-highlight-color:transparent}
#dig-tools button{min-height:44px;padding:0 11px}
#rear-truck span{white-space:pre-line}
#dig-tools button svg{width:21px;height:21px;fill:currentColor}
#dig-pad button:active,#dig-pad .pressed,#dig-tools button:active{transform:translateY(2px);background:#ffda85}
#dig-tools #tractor-range[aria-pressed=true],#dig-tools .accent,#dig-pad .accent{background:#ffcf69;color:#432f12}
#dig-tools button:disabled,#dig-pad button:disabled{opacity:.6}
#dig-pad .dig-stick{display:grid;grid-template-columns:repeat(3,var(--unit));grid-template-rows:repeat(3,var(--unit));
  background:#15372ed9;border-radius:24px;padding:3px;gap:2px;pointer-events:auto}
#dig-pad .dig-stick b{grid-area:2/2;align-self:center;color:#fffbeb;text-align:center;font-size:clamp(9px,calc(var(--unit)*.24),11px)}
#dig-pad .dig-stick button{flex-direction:column;font-size:clamp(9px,calc(var(--unit)*.22),11px);gap:0;line-height:1}
#dig-pad .dig-stick strong{font-size:19px}
#dig-pad .dig-stick button:nth-of-type(1){grid-area:1/2}
#dig-pad .dig-stick button:nth-of-type(2){grid-area:2/1}
#dig-pad .dig-stick button:nth-of-type(3){grid-area:2/3}
#dig-pad .dig-stick button:nth-of-type(4){grid-area:3/2}
#dig-pad .dig-mid{display:flex;flex-direction:column;align-items:stretch;flex:1;max-width:175px;margin:auto;gap:6px}
#dig-pad .dig-mid button{min-height:44px;font-size:clamp(11px,3.2vw,14px)}
#dig-pad output{color:white;align-self:center;text-align:center;border-radius:14px;padding:7px 10px;line-height:1.18;
  background:#16362ff0;font-size:12px;box-shadow:0 2px 10px #0002}
#dig-pad output b,#dig-pad output span{display:block}
#dig-pad output b{color:#ffda84;font-size:13px}
#dig-tools kbd,#dig-pad kbd{font:700 10px system-ui;background:#273e2e14;border-radius:5px;padding:2px 4px}
#dig-pad[hidden],#dig-tools[hidden],#dig-tools button[hidden],body:not(.keys-drive) :is(#dig-pad,#dig-tools) kbd,
body:has(#life-menu[open],dialog[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])) :is(#dig-tools,#dig-pad),
body:has(#dig-pad:not([hidden])) :is(#tractor-speed,#tractor-keys,#tractor-drive,#hint){display:none}
@media(max-height:360px){#dig-pad .dig-stick{--unit:36px}}
@media(min-width:546px){#dig-pad .dig-stick button{font-size:10px}}
@media(max-height:360px) and (min-width:546px){#dig-pad .dig-stick button{font-size:9px}}
@media(max-width:545px){
 #dig-pad{gap:4px}
 #dig-pad output{position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);width:max-content;max-width:94%;padding:6px 14px}
 #dig-pad output b,#dig-pad output span{display:inline}#dig-pad output span:before{content:" · "}
 #dig-pad .dig-mid{margin:auto 0 6px;max-width:none}
 #dig-tools button{padding:0 8px;font-size:12px}
}
@media(max-height:460px){
 #dig-pad{--unit:40px}#dig-pad .dig-mid{margin:0 auto;gap:4px}
 #dig-pad output{padding:5px 9px;font-size:11px}
}
@media(max-width:365px){#dig-pad{--unit:34px}#dig-tools button{font-size:11px;padding:0 7px}}
`;
    document.head.append(css);
    const tools=document.createElement('div'),pad=document.createElement('div');
    tools.id='dig-tools';pad.id='dig-pad';tools.hidden=pad.hidden=true;
    const icons={
        arm:'M1 19h10v3H1zm2-5h5l3-10h4l7 9v6h-6l-1-4 4-1-6-7-2 10H3z',
        truck:'M1 5h13v9H3zm14 3h5l3 5v5h-2a3 3 0 0 0-6 0H9a3 3 0 0 0-6 0H1v-3h14zm2 2v3h4l-2-3zM8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 1 1 4 0'};
    const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[k]+'"/></svg>';
    tools.innerHTML='<button id="rear-toggle" aria-keyshortcuts="B">'+icon('arm')+'<span></span><kbd>B</kbd></button>'+
        '<button id="rear-truck">'+icon('truck')+'<span></span><kbd>T</kbd></button>'+
        '<button id="tip-dump" class="accent"><span></span><kbd>G</kbd></button>';
    const stick=(label,keys)=>'<div class="dig-stick"><b>'+label+'</b>'+keys.map(([key,arrow,text,name])=>
        '<button data-axis="'+key+'" aria-label="'+name+'"><strong>'+arrow+'</strong>'+text+'</button>').join('')+'</div>';
    pad.innerHTML=stick('Вылет',[['out','↑','Вперёд','Выдвинуть рукоять W'],['left','←','Влево','Повернуть влево A'],
        ['right','→','Вправо','Повернуть вправо D'],['in','↓','Ближе','Подтянуть рукоять S']])+
        '<div class="dig-mid"><output><b></b><span></span></output><button id="rear-dig" class="accent"><span></span><kbd>␣</kbd></button>'+
        '<button id="rear-dump">Высыпать<kbd>G</kbd></button></div>'+
        stick('Ковш',[['up','↑','Выше','Поднять стрелу R'],['open','↶','Сброс','Раскрыть ковш Z'],
        ['close','↷','Взять','Завернуть ковш X'],['down','↓','Ниже','Опустить стрелу F']]);
    document.body.append(tools,pad);
    const mode=tools.querySelector('#rear-toggle'),call=tools.querySelector('#rear-truck'),tip=tools.querySelector('#tip-dump');
    const main=pad.querySelector('#rear-dig'),dump=pad.querySelector('#rear-dump');
    const gauge=pad.querySelector('output b'),info=pad.querySelector('output span');
    const held=new Map(),buttons=new Map();
    function hold(key,axis){
        if(axis)held.set(key,axis);else held.delete(key);
        const values=new Set(held.values());
        for(const [id,b] of buttons)b.classList.toggle('pressed',values.has(id));
    }
    function clear(){held.clear();hold('');}
    for(const b of pad.querySelectorAll('[data-axis]')){
        buttons.set(b.dataset.axis,b);
        b.addEventListener('pointerdown',e=>{
            e.preventDefault();e.stopPropagation();
            b.setPointerCapture(e.pointerId);hold(e.pointerId,b.dataset.axis);
        });
        for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,e=>hold(e.pointerId));
    }
    const blocked=()=>!!document.querySelector('dialog[open],#life-menu[open],#hero-panel:not([hidden]),#goals-panel:not([hidden])');
    const shortcuts={KeyW:'out',KeyS:'in',KeyA:'left',KeyD:'right',KeyR:'up',KeyF:'down',KeyZ:'open',KeyX:'close',
        ArrowUp:'out',ArrowDown:'in',ArrowLeft:'left',ArrowRight:'right'};
    function text(el,s){if(el.textContent!==s)el.textContent=s;}
    function label(btn,s){text(btn.querySelector('span'),s);}
    function sync(){
        const {driving,machine,near,canDump,busy,truckLoad,truckCapacity}=read();
        const loader=machine==='jcb',tipper=machine==='tipper';
        tools.hidden=!driving||!(loader||tipper||canDump);
        pad.hidden=!driving||!rear.active;
        if(tools.hidden)return;
        mode.hidden=!loader;mode.classList.toggle('accent',rear.active);
        label(mode,rear.active?'К рулю':'Экскаватор');
        call.hidden=loader?!rear.active:!(tipper&&near);
        if(!call.hidden)label(call,tipper?'В JCB':near?'В самосвал\n'+Math.round(truckLoad*1000)+' / '+Math.round(truckCapacity*1000)+' л':'Подать самосвал');
        call.disabled=busy;
        tip.hidden=loader||!canDump&&!busy;
        tip.disabled=busy;label(tip,busy?'Разгружаем…':'Выгрузить');
        if(pad.hidden)return;
        const load=rear.carry;
        text(gauge,'Ковш '+Math.round(load*1000)+' / '+rear.capacity*1000+' л');
        text(info,rear.status());
        label(main,rear.phase?'Стоп':load?'В кузов':'Копать');
        main.disabled=rear.phase==='opening';
        dump.disabled=!!rear.phase||!load;
    }
    for(const [b,fn] of [[mode,toggle],[call,()=>read().near?transfer():truck()],[tip,unload],
        [main,()=>rear.action('dig')],[dump,()=>rear.action('dump')]]){
        b.addEventListener('click',()=>{clear();fn();sync();});
    }
    for(const panel of [tools,pad])panel.addEventListener('contextmenu',e=>e.preventDefault());
    // Захватываем клавиши до обработчиков ходьбы и переднего ковша.
    addEventListener('keydown',e=>{
        if(tools.hidden||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable]')||blocked())return;
        const axis=rear.active&&shortcuts[e.code];
        const button=({KeyB:mode,KeyT:call,KeyG:rear.active?dump:tip,Space:rear.active?main:null})[e.code];
        if(!axis&&(!button||button.hidden))return;
        e.preventDefault();e.stopImmediatePropagation();
        if(axis)hold(e.code,axis);
        else if(!e.repeat)button.click();
    },true);
    addEventListener('keyup',e=>{if(held.has(e.code))hold(e.code);});
    addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
    let clock=0;
    function update(dt){
        if(!read().driving)return;
        if((clock+=dt)>=.12){clock=0;sync();}
        if(!rear.active)return;
        if(blocked()){clear();return;}
        const keys=new Set(held.values()),axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
        rear.update(dt,{swing:axis('left','right'),extend:axis('out','in'),lift:axis('up','down'),curl:axis('close','open')});
    }
    return {sync,update,clear,tools};
}
