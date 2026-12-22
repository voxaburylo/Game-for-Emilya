'use strict';

// Renovation: paint and wallpaper for walls, colour for floors.
// «Стройка → Обои» picks a wall covering, «Стройка → Полы» picks a floor (laid with
// the usual floor tool) or «Покрасить пол». A bar at the bottom holds the colour
// palette. Tapping the inside of a wall covers the whole room around that spot;
// «Одна стена» covers just the tapped side. Choosing another colour right after
// recolours what was just covered, so colours can be tried on quickly.
function createDecor(THREE,{earth,cottage,menu,closeCatalog,message}){
    // ---------- menu pages ----------
    const card=(attrs,img,label)=>`<button type="button" ${attrs}><img loading="lazy" src="${img}" alt=""><span>${label}</span></button>`;
    const page=(key,title,parent,html)=>{
        const d=document.createElement('div');d.className='garden-options';Object.assign(d.dataset,{page:key,title,parent,build:'1'});d.hidden=true;d.innerHTML=html;menu.append(d);
    };
    const floors=menu.querySelector('[data-page="floors"]'),buildTabs=document.querySelector('#build-tabs');
    // «Обои» joins the build tabs, right after «Полы»
    const entry=document.createElement('button');entry.type='button';entry.dataset.buildTab='wallpaper';entry.textContent='Обои';
    buildTabs.querySelector('[data-build-tab="floors"]').after(entry);
    const firstOf=(table,group)=>Object.entries(table).find(([,v])=>v.group===group)[0];
    page('wallpaper','Обои и краска','building',Object.entries(decorWallGroups).map(([g,t])=>card(`data-open="wp-${g}"`,decorThumb(g==='paint'?'white_stucco':firstOf(decorWalls,g)),t)).join(''));
    for(const [g,t] of Object.entries(decorWallGroups))
        page('wp-'+g,t,'wallpaper',Object.entries(decorWalls).filter(([,v])=>v.group===g).map(([id,v])=>card(`data-decor-wall="${id}"`,decorThumb(id),v.name)).join(''));
    for(const [g,t] of Object.entries(decorFloorGroups)){
        const b=document.createElement('button');b.type='button';b.dataset.open='fl-'+g;b.innerHTML=`<img src="decor/thumb-${firstOf(decorFloors,g)}.jpg" alt=""><span>${t}</span>`;floors.append(b);
        page('fl-'+g,t,'floors',Object.entries(decorFloors).filter(([,v])=>v.group===g).map(([id,v])=>card(`data-tool="${decorFloorId(id)}"`,'decor/thumb-'+id+'.jpg',v.name)).join(''));
    }
    globalThis.labelBuildTools?.({querySelectorAll:q=>[...menu.querySelectorAll('[data-page^="fl-"] '+q)]});
    const tintCard=document.createElement('button');tintCard.type='button';tintCard.dataset.decorFloor='1';
    const swatch='data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 56">${['#f3c1c8','#f1d77c','#bfe0cc','#b7d3ea','#c4b6df','#e8907c'].map((c,i)=>`<circle cx="${14+(i%3)*22}" cy="${16+Math.floor(i/3)*24}" r="10" fill="${c}" stroke="#fff" stroke-width="2"/>`).join('')}</svg>`);
    tintCard.innerHTML=`<img src="${swatch}" alt=""><span>Покрасить пол</span>`;
    floors.append(tintCard);
    menu.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.decorWall){e.stopPropagation();start('wall',b.dataset.decorWall);}
        else if(b.dataset.decorFloor){e.stopPropagation();start('floor',null);}
    },true);

    // ---------- bottom bar ----------
    const bar=document.createElement('div');bar.id='decor-bar';bar.hidden=true;
    bar.innerHTML=`<div class="db-top"><img alt=""><b></b><span class="db-scope"><button type="button" data-scope="room" aria-pressed="true">Вся комната</button><button type="button" data-scope="one" aria-pressed="false">Одна стена</button></span><button type="button" data-act="done">Готово</button></div>
<div class="db-palette">${decorPalette.map(([n,c])=>`<button type="button" data-color="${c}" title="${n}" aria-label="${n}" style="background:${c}"></button>`).join('')}</div>`;
    document.body.append(bar);
    const css=document.createElement('style');css.textContent=`#decor-bar[hidden],#decor-bar [hidden]{display:none!important}
body:has(#build-bar:not([hidden])) #decor-bar{bottom:calc(max(8px,env(safe-area-inset-bottom)) + 52px);left:8px;right:8px;border-radius:16px;padding-bottom:7px}
#decor-bar{position:fixed;left:0;right:0;bottom:0;z-index:29;background:#fbfaf5f5;border-top:1px solid #d9dccf;box-shadow:0 -6px 24px #0002;border-radius:16px 16px 0 0;padding:7px 10px max(8px,env(safe-area-inset-bottom));font:600 13px system-ui;color:#24302a}
#decor-bar .db-top{display:flex;align-items:center;gap:8px}#decor-bar .db-top img{width:34px;height:34px;border-radius:7px;object-fit:cover}#decor-bar .db-top b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#decor-bar button{border:1px solid #cfd6c6;background:#eef1e8;border-radius:10px;padding:7px 11px;font:inherit;color:inherit}
#decor-bar .db-scope{display:flex;gap:3px}#decor-bar .db-scope button[aria-pressed=true]{background:#24302a;color:#fff;border-color:#24302a}
#decor-bar [data-act=done]{background:#3d7a52;color:#fff;border-color:#3d7a52}
#decor-bar .db-palette{display:flex;gap:7px;overflow-x:auto;padding:8px 2px 2px;scrollbar-width:none}
#decor-bar .db-palette button{flex:0 0 auto;width:34px;height:34px;border-radius:50%;padding:0;border:2px solid #fff;box-shadow:0 0 0 1px #b9bfb0}
#decor-bar .db-palette button[aria-pressed=true]{box-shadow:0 0 0 3px #24302a}`;
    document.head.append(css);
    const title=bar.querySelector('b'),thumb=bar.querySelector('img'),scopeEl=bar.querySelector('.db-scope');

    let mode=null,cover=null,tint='#ffffff',scope='room',last=null;
    function start(kind,id){
        closeCatalog();document.dispatchEvent(new CustomEvent('ui-mode',{detail:'decor'}));mode=kind;cover=id;last=null;bar.hidden=false;scopeEl.hidden=false;
        if(kind==='wall'){const info=decorWalls[id];title.textContent=info.name;thumb.src=decorThumb(id);
            scope==='room'?message('Коснись стены изнутри комнаты — обои лягут на всю комнату. Выбери цвет внизу.'):message('Коснись стены, которую хочешь оклеить.');
            scopeEl.querySelector('[data-scope=one]').textContent='Одна стена';}
        else{title.textContent='Покраска пола';thumb.src='decor/thumb-white_stucco.jpg';
            message('Выбери цвет и коснись пола в комнате.');scopeEl.querySelector('[data-scope=one]').textContent='Одна клетка';}
        paintSwatches();
    }
    function stop(){mode=null;bar.hidden=true;last=null;message('');}
    function paintSwatches(){for(const b of bar.querySelectorAll('[data-color]'))b.setAttribute('aria-pressed',String(b.dataset.color===tint));}
    bar.onclick=e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.color){tint=b.dataset.color;paintSwatches();if(last)apply(last,true);}
        else if(b.dataset.scope){scope=b.dataset.scope;for(const x of scopeEl.children)x.setAttribute('aria-pressed',String(x===b));}
        else if(b.dataset.act==='done')stop();
    };

    // ---------- rooms ----------
    // A wall edge sits between two cells; '+' is the side facing the cell with the larger x or z.
    const edgesOf=(x,z)=>[[wallKey(x,z,'x'),'+',x,z-1],[wallKey(x,z+1,'x'),'-',x,z+1],[wallKey(x,z,'z'),'+',x-1,z],[wallKey(x+1,z,'z'),'-',x+1,z]];
    function room(x,z){
        const start=earth.foundationAt(x,z);if(!start)return null;
        const seen=new Set([x+','+z]),queue=[[x,z]],cells=[],sides=[];
        while(queue.length&&cells.length<400){
            const [cx,cz]=queue.shift();cells.push(earth.foundationAt(cx,cz));
            for(const [key,side,nx,nz] of edgesOf(cx,cz)){
                if(Math.abs(earth.walls.get(key)?.deck-start.deck)<.01){sides.push([key,side]);continue;}
                const k=nx+','+nz;if(seen.has(k))continue;
                const next=earth.foundationAt(nx,nz);
                if(next&&Math.abs(next.deck-start.deck)<.01){seen.add(k);queue.push([nx,nz]);}
            }
        }
        return {cells,sides};
    }
    // Repainting is cheap: 1 ₵ per wall section or floor block, 2 ₵ for wallpaper and tiles.
    // Picking another colour right away for the same spot is free.
    // 22.12.2026: платим только за то, что меняется, и пишем в общую историю стройки:
    // раньше «Отменить» после обоев сносил стены комнаты.
    const shade=()=>tint==='#ffffff'?undefined:tint;
    const look=(target,i)=>target.kind==='wall'?earth.walls.get(target.sides[i][0])?.cover?.[target.sides[i][1]]:earth.foundationAt(target.cells[i].x,target.cells[i].z)?.floorTint;
    function lay(target,values){
        values.forEach((value,i)=>{
            if(target.kind==='wall'){
                const [key,side]=target.sides[i],w=earth.walls.get(key);if(!w)return;
                const cover={...(w.cover||{})};if(value)cover[side]=value;else delete cover[side];
                if(Object.keys(cover).length)w.cover=cover;else delete w.cover;
            }else{
                const {x,z}=target.cells[i],c=earth.foundationAt(x,z);if(!c)return;
                if(value)c.floorTint=value;else delete c.floorTint;
            }
        });
        if(target.kind==='wall')cottage.refreshWalls();
    }
    function apply(target,recolor){
        const list=target.kind==='wall'?target.sides:target.cells,before=list.map((_,i)=>look(target,i));
        const next=list.map(()=>target.kind==='wall'?{id:target.cover,tint:shade()}:shade());
        const same=(a,b)=>a===b||!!a&&!!b&&a.id===b.id&&a.tint===b.tint;
        if(!target.after)recolor=false;   // за это место ещё не платили
        if(!recolor){
            const units=next.filter((v,i)=>!same(v,before[i])).length;
            if(!units){message('Здесь уже так.');return;}
            const cost=units*(target.kind==='wall'&&decorWalls[target.cover]?.group!=='paint'?2:1);
            if(!(earth.payBuild||earth.pay)(cost)){last=null;message(earth.buildShort?.(cost)?earth.buildReason(cost):'Нужно ₵ '+cost+', не хватает ₵ '+Math.max(0,cost-earth.family.coins)+'.');return;}
            target.after=next;target.cost=cost;
            earth.rememberParts?.([{hook:redo=>{last=null;lay(target,redo?target.after:before);}}],cost,target.kind==='wall'?'decorWall':'decorFloor');
        }else target.after=next;
        lay(target,next);
        if(target.kind==='wall')earth.save();else earth.touch();
        globalThis.syncBuildBar?.();
        if(!recolor)message((target.kind==='wall'?'Готово! Можно сразу выбрать другой цвет внизу или коснуться другой стены.':'Пол покрашен. Можно выбрать другой цвет.')+' · ₵ '+target.cost);
    }
    function tap(ray){
        if(!mode)return false;
        if(mode==='wall'){
            const hit=cottage.pickWallRecord(ray);
            if(!hit?.wall){message('Коснись стены.');return true;}
            const w=hit.wall,o=ray.ray.origin;
            const side=w.axis==='x'?(o.z>w.z-.5?'+':'-'):(o.x>w.x-.5?'+':'-');
            const cx=w.axis==='x'?w.x:(side==='+'?w.x:w.x-1),cz=w.axis==='x'?(side==='+'?w.z:w.z-1):w.z;
            const key=wallKey(w.x,w.z,w.axis);
            const r=scope==='room'&&Math.abs(earth.foundationAt(cx,cz)?.deck-w.deck)<.01?room(cx,cz):null;
            last={kind:'wall',cover,sides:r&&r.sides.length?r.sides:[[key,side]]};
            apply(last);return true;
        }
        const point=cottage.pickFoundation(ray,Infinity);
        if(!point){message('Коснись пола внутри дома.');return true;}
        const x=Math.round(point.x),z=Math.round(point.z),cell=earth.foundationAt(x,z);
        if(!cell){message('Коснись пола внутри дома.');return true;}
        last={kind:'floor',cells:scope==='room'?room(x,z).cells:[cell]};
        apply(last);return true;
    }
    document.addEventListener('ui-mode',e=>{if(e.detail!=='decor'&&mode){mode=null;bar.hidden=true;last=null;}});
    return {tap,get active(){return !!mode;},stop};
}
