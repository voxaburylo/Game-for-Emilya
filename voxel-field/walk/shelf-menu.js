'use strict';

// Turns the «Предметы» catalog into a shop shelf along the bottom of the screen:
// a row of section tabs (Стройка, Сад, Мебель, Инструменты, Рюкзак), a row of category
// chips for the open section, then a scrolling row of item cards. The pages, buttons
// and their actions stay exactly as they were; this only arranges and navigates them.
(()=>{
    const menu=document.querySelector('#landscape-menu');if(!menu)return;
    const art={building:'house',garden:'menu-garden',tools:'menu-tools',bag:'menu-bag',furniture:'furnishings-chair',farm:'outdoors-shed'};
    const icons={building:'🧱',tools:'🧰',transport:'🚲',furniture:'🛋',farm:'🐔'};
    // Reuse the category art on the visible tabs. The original buttons are hidden.
    const shelfArt={bag:'menu-bag',garden:'menu-garden',paths:'menu-paths',borders:'menu-borders'};
    const picture=k=>shelfArt[k]?` data-art="${shelfArt[k]}"`:'';
    const ownLabel={building:'Фундамент',root:'Всё'};
    const head=menu.querySelector('.catalog-head');
    head.querySelector('#catalog-back').setAttribute('aria-label','Все разделы');
    const nav=document.createElement('nav');nav.className='shelf-nav';
    nav.innerHTML='<div class="shelf-tabs"></div><div class="shelf-chips"></div>';
    head.after(nav);
    const tabsEl=nav.querySelector('.shelf-tabs'),chipsEl=nav.querySelector('.shelf-chips');
    const page=k=>menu.querySelector(`[data-page="${k}"]`);
    const rootBtn=k=>page('root')?.querySelector(`[data-open="${k}"]`);
    let lastTab='tools',rendering=false;
    function tabOf(p){
        while(p&&p.dataset.parent&&p.dataset.parent!=='root')p=page(p.dataset.parent);
        return p;
    }
    function open(k){
        if(k==='furniture'){document.querySelector('[data-furn-shop]')?.click();return;}
        const b=page('root')?.querySelector(`[data-open="${k}"]`)||menu.querySelector(`[data-open="${k}"]`);b?.click();
    }
    function render(){
        if(rendering||menu.hidden)return;rendering=true;
        try{
            const current=[...menu.querySelectorAll('[data-page]')].find(p=>!p.hidden);if(!current)return;
            // The build catalog has its own row of tabs (Фундамент, Стены, Полы…): show that one only.
            const buildTabs=document.querySelector('#build-tabs'),inBuild=!!buildTabs&&!buildTabs.hidden;
            const root=current.dataset.page==='root';
            menu.classList.toggle('shelf-root',root);
            // build pages hang under a «building» page that is only an address
            const tab=inBuild?{dataset:{page:'building'},querySelectorAll:()=>[]}:tabOf(current);
            if(!root)lastTab=tab.dataset.page;
            document.querySelector('#catalog-back').hidden=root||inBuild;
            if(!inBuild)document.querySelector('#catalog-title').textContent=root?'Все разделы':tab.dataset.title;
            const children=[...tab.querySelectorAll(':scope > button[data-open]')];
            const own=[...tab.querySelectorAll(':scope > button:not([data-open])')];
            // a section made only of categories opens its first category straight away
            if(!root&&current===tab&&!own.length&&children.length){children[0].click();return;}
            chipsEl.hidden=inBuild||root;
            const tabs=[...page('root').querySelectorAll(':scope > button[data-open]')].map(b=>[b.dataset.open,b.textContent.trim()]);
            if(document.querySelector('[data-furn-shop]'))tabs.splice(2,0,['furniture','Мебель']);
            tabsEl.replaceChildren(...tabs.map(([key,label])=>{
                const b=document.createElement('button');
                b.type='button';b.dataset.shelfTab=key;
                if(!root)b.setAttribute('aria-pressed',String(key===tab.dataset.page));
                if(root&&art[key])b.dataset.art=art[key];
                else if(shelfArt[key])b.dataset.art=shelfArt[key];
                else if(root&&key==='transport'){
                    const bike=document.createElement('img');
                    bike.src='ride-bike.svg';bike.alt='';b.append(bike);
                }else b.append(icons[key]||'',' ');
                b.append(label);
                return b;
            }));
            if(root){
                menu.classList.remove('shelf-deep');
                chipsEl.replaceChildren();
                tabsEl.querySelector('[data-shelf-tab="'+lastTab+'"]')?.focus({preventScroll:true});
                return;
            }
            const activeChild=(()=>{let p=current;while(p&&p.dataset.parent!==tab.dataset.page&&p!==tab)p=page(p.dataset.parent);return p===tab?null:p;})();
            const chips=[];
            if(own.length&&children.length)chips.push(['',ownLabel[tab.dataset.page]||'Основное',!activeChild]);
            for(const b of children)chips.push([b.dataset.open,b.textContent.trim(),activeChild?.dataset.page===b.dataset.open]);
            chipsEl.innerHTML=chips.map(([k,t,on])=>`<button type="button" data-shelf-chip="${k}"${picture(k)} aria-pressed="${on}">${t}</button>`).join('');
            chipsEl.hidden=inBuild||!chips.length;
            for(const b of children)b.classList.add('shelf-as-chip');
            menu.classList.toggle('shelf-deep',!!activeChild&&current!==activeChild);
        }finally{rendering=false;}
    }
    nav.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b)return;e.stopPropagation();
        if(b.dataset.shelfTab!==undefined){lastTab=b.dataset.shelfTab;open(lastTab);}
        else if(b.dataset.shelfChip!==undefined){
            const tab=tabOf([...menu.querySelectorAll('[data-page]')].find(p=>!p.hidden));
            if(b.dataset.shelfChip)tab.querySelector(`:scope > [data-open="${b.dataset.shelfChip}"]`)?.click();
            else rootBtn(tab.dataset.page)?.click();
        }
    },true);
    let wasOpen=false;
    new MutationObserver(()=>{if(!menu.hidden&&!wasOpen)document.dispatchEvent(new CustomEvent('ui-mode',{detail:'catalog'}));wasOpen=!menu.hidden;}).observe(menu,{attributes:true,attributeFilter:['hidden']});
    new MutationObserver(list=>{if(list.some(m=>m.target===menu||m.target.dataset?.page||m.target.id==='build-tabs'))queueMicrotask(render);}).observe(menu,{subtree:true,attributes:true,attributeFilter:['hidden']});

    // The build actions (Каталог / Отменить / Повторить / Снести) always stay in one slim
    // strip at the very bottom of the screen; the catalog and other panels sit above it.
    const buildBar=document.querySelector('#build-bar'),actions=buildBar?.querySelector('.build-actions');
    if(actions){
        const slot=document.createElement('span');slot.className='shelf-actions';
        const place=()=>{
            const inMenu=false;
            document.body.classList.toggle('build-in-shelf',inMenu);
            if(inMenu&&actions.parentNode!==slot){slot.append(actions);}
            if(!inMenu&&actions.parentNode!==buildBar)buildBar.append(actions);
            if(inMenu&&slot.parentNode!==tabsEl)tabsEl.append(slot);
            if(!inMenu)slot.remove();
        };
        new MutationObserver(place).observe(buildBar,{attributes:true,attributeFilter:['hidden']});
        new MutationObserver(place).observe(menu,{attributes:true,attributeFilter:['hidden']});
        new MutationObserver(()=>{if(document.body.classList.contains('build-in-shelf')&&slot.parentNode!==tabsEl)tabsEl.append(slot);}).observe(tabsEl,{childList:true});
        place();
    }

    const css=document.createElement('style');css.textContent=`
#landscape-menu{left:0!important;right:0!important;top:auto!important;bottom:0!important;width:auto!important;height:auto!important;
  border-radius:16px 16px 0 0!important;padding:6px 10px max(8px,env(safe-area-inset-bottom))!important;overflow-y:auto!important;max-height:calc(100dvh - 70px)!important;z-index:28!important}
#landscape-menu .catalog-head{position:static;pointer-events:auto;display:flex;align-items:center;gap:8px;padding:0 0 6px}
#landscape-menu .catalog-head h2{display:block;flex:1;font-size:17px;text-align:center;margin:0}
#landscape-menu .catalog-head button{min-height:44px!important;min-width:44px;padding:0!important}
#landscape-menu .shelf-nav[hidden]{display:none}
#landscape-menu.shelf-root [data-page=root]:not([hidden]){display:none!important}
#landscape-menu.shelf-root .shelf-tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;max-width:1000px;margin:auto}
#landscape-menu.shelf-root .catalog-head h2{margin-left:52px}
html body #landscape-menu.shelf-root .shelf-tabs button{display:flex;align-items:center;gap:8px;--icon-size:32px;min-height:58px!important;padding:6px 9px;text-align:left;border-radius:14px!important;font-size:14px!important}
#landscape-menu.shelf-root .shelf-tabs img{width:32px;height:32px;object-fit:contain}
#landscape-menu.shelf-root .shelf-tabs button:focus-visible{outline:3px solid #27744a;outline-offset:-3px}
@media(max-width:360px){
 html body #landscape-menu.shelf-root .shelf-tabs button{--icon-size:26px;gap:5px;font-size:13px!important;padding:6px}
}
@media(max-width:450px){
 #landscape-menu.shelf-root .shelf-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}
 #landscape-menu.shelf-root .shelf-tabs button:last-child:nth-child(odd){grid-column:1/-1;justify-content:center}
}
#landscape-menu .shelf-chips:empty{display:none}
@media(max-width:760px),(max-height:560px){
 #landscape-menu:not(.shelf-root) .shelf-tabs{display:none}
 #landscape-menu .shelf-nav .shelf-chips button{min-height:44px!important}
}
#landscape-menu #build-tabs:not([hidden]){display:flex!important;flex-wrap:wrap;gap:5px;margin:0 84px 6px 0!important;padding:3px 0 2px!important;background:none!important;border-radius:0}
body:not(.build-in-shelf):has(#build-bar:not([hidden])) #landscape-menu{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 52px)!important;left:8px!important;right:8px!important;width:auto!important;margin:0!important;border-radius:16px!important;padding-bottom:8px!important}
#landscape-menu .shelf-tabs{flex-wrap:wrap}
#hero-panel:not([hidden]){top:calc(max(8px,env(safe-area-inset-top)) + 58px)!important;max-height:calc(100dvh - 70px)!important}
body:has(#hero-panel:not([hidden])) #hint{display:none!important}
body.build-in-shelf #build-bar{display:none!important}
body.build-in-shelf #landscape-menu{bottom:0!important;left:0!important;right:0!important;border-radius:16px 16px 0 0!important}
#landscape-menu .shelf-actions{margin-left:auto;display:flex}
#landscape-menu .shelf-actions .build-actions{display:flex!important;gap:4px}
#landscape-menu .shelf-actions #build-catalog{display:none!important}
#landscape-menu .shelf-actions button{display:flex!important;align-items:center;gap:4px;min-height:34px!important;padding:3px 10px!important;border-radius:999px!important;font-size:12px!important;white-space:nowrap}
#landscape-menu .shelf-actions b{font:16px/1 system-ui!important}
@media (max-width:900px){#landscape-menu .shelf-tabs .shelf-actions .build-actions button{font-size:0!important;gap:0!important;padding:3px 11px!important}}
#build-bar:not([hidden]){width:auto!important;padding:4px!important;border-radius:999px!important;display:flex;align-items:center;gap:6px}
#build-bar #build-active{margin:0 6px 0 10px!important;font-size:12px!important;white-space:nowrap;max-width:34vw;overflow:hidden;text-overflow:ellipsis}
#build-bar .build-actions{display:flex!important;gap:4px}
#build-bar .build-actions button{display:flex!important;align-items:center;gap:4px;min-height:36px!important;padding:3px 10px!important;border-radius:999px!important;font-size:12px!important;white-space:nowrap}
#build-bar .build-actions b{font:16px/1 system-ui!important}
@media (max-width:520px){#build-bar .build-actions button{font-size:11px!important;padding:3px 8px!important;gap:3px!important}#build-bar #build-active{display:none}#build-bar .bar-text{display:none}}
body:has(#build-bar:not([hidden])):not(.build-in-shelf) #hint{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 52px)!important}

body:has(#furn-shelf:not([hidden])) :is(#pad,#hero-toggle,#goals-toggle,#harvest-pins),body:has(#furn-bar:not([hidden])) :is(#pad,#hero-toggle,#goals-toggle,#harvest-pins),
body:has(#decor-bar:not([hidden])) :is(#pad,#hero-toggle,#goals-toggle,#harvest-pins),body:has(#landscape-menu:not([hidden])) :is(#pad,#hero-toggle,#goals-toggle){display:none!important}
#landscape-menu #build-tabs button{flex:0 0 auto!important;display:flex!important;align-items:center!important;justify-content:center!important;text-align:center!important;
  min-height:34px!important;padding:4px 13px!important;border-radius:999px!important;border:1px solid #cfd6c6!important;background:#eef1e8!important;color:#24302a!important;font-size:13px!important;font-weight:600!important;white-space:nowrap}
#landscape-menu #build-tabs button[aria-current=page]{background:#24302a!important;color:#fff!important;border-color:#24302a!important}
#landscape-menu .shelf-tabs,#landscape-menu .shelf-chips{display:flex;gap:5px;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;padding:3px 0 5px}
#landscape-menu .shelf-tabs button,#landscape-menu .shelf-chips button{flex:0 0 auto;min-height:34px!important;padding:4px 11px;white-space:nowrap;font-size:13px!important;font-weight:600}
#landscape-menu .shelf-tabs button[aria-pressed=true]{background:#3d7a52!important;color:#fff!important;border-color:#3d7a52!important}
#landscape-menu .shelf-chips button{border-radius:999px!important}
#landscape-menu .shelf-chips button[aria-pressed=true]{background:#24302a!important;color:#fff!important;border-color:#24302a!important}
#landscape-menu .shelf-chips[hidden]{display:none}
#landscape-menu .garden-options:not([hidden]){display:flex!important;gap:7px;overflow-x:auto;padding:2px 0 2px;margin:0;scroll-snap-type:x proximity}
#landscape-menu .garden-options button{flex:0 0 auto;width:92px;min-height:96px!important;display:flex!important;flex-direction:column;align-items:center!important;justify-content:flex-start!important;
  text-align:center!important;gap:3px!important;padding:6px 4px!important;font-size:12px!important;line-height:1.15;scroll-snap-align:start}
#landscape-menu .garden-options button::before{--icon-size:52px;margin:0!important}
#landscape-menu .garden-options button small{margin:0!important;text-align:center!important;font-size:11px}
#landscape-menu .garden-options button img{width:72px!important;height:56px!important}
#landscape-menu .garden-options button.shelf-as-chip,#landscape-menu .garden-options button[data-furn-shop]{display:none!important}
#landscape-menu:not(.shelf-root) .shelf-nav button[data-art]::before{--icon-size:20px;margin-right:3px}
#garden-job-action[data-art]::before{margin-right:7px}
[data-art="harvest-porcini"]{--sheet:url(models/harvest-porcini.png)}
[data-art="harvest-boletus"]{--sheet:url(models/harvest-boletus.png)}
[data-art="harvest-chanterelle"]{--sheet:url(models/harvest-chanterelle.png)}
#landscape-menu #tool-shop-note{margin:0 0 4px;font-size:13px;line-height:1.3;color:#345941}
/* Match the 92px joystick and the 53px row below it on phones with a bottom inset. */
@media(orientation:portrait) and (min-height:461px){
  body:not(.driving) #hint{bottom:calc(var(--vb,0px) + max(10px,env(safe-area-inset-bottom)) + 160px)}
}
@media (max-height:430px){#landscape-menu .garden-options button{width:78px;min-height:0!important;padding:4px 3px!important;font-size:11px!important}#landscape-menu .garden-options button::before{--icon-size:36px}
 #landscape-menu .shelf-tabs button,#landscape-menu .shelf-chips button{min-height:30px!important;padding:3px 9px;font-size:12px!important}#landscape-menu .shelf-tabs,#landscape-menu .shelf-chips{padding-bottom:3px;padding-top:2px}}`;
    document.head.append(css);
})();
