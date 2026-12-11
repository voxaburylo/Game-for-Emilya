'use strict';

// The world is split into named districts (nearest-centre regions). A chip at the top
// shows where the resident is; tapping it opens a painted map of every district with
// the other players on it. Tap a place to go there, or «В гости» to join a friend.
function createDistrictMap({field,position,travel,people}){
    const D=[
        {name:'Липовая аллея',x:-4,z:36,home:true,color:'#e0b75a'},
        {name:'Сосновый бор',x:-430,z:-310,color:'#3f7d4f'},
        {name:'Горный перевал',x:390,z:-430,color:'#9a8d78'},
        {name:'Берег притока',x:-520,z:430,color:'#4a93a8'},
        {name:'Ольховая слобода',x:470,z:310,color:'#b9785a'},
        {name:'Озёрный край',x:20,z:840,color:'#5aa0c8'},
        {name:'Северные холмы',x:-10,z:-880,color:'#8aa35c'},
        {name:'Дальние луга',x:920,z:-40,color:'#c8b45a'},
        {name:'Западная ферма',x:-920,z:40,color:'#c98f4a'},
    ];
    const wet=(x,z)=>field.mapHeight(x,z)<riverLevel+.2;
    // Move every centre (the arrival point) out of water onto dry land nearby.
    for(const d of D){
        if(d.home||!wet(d.x,d.z))continue;
        found:for(let r=8;r<160;r+=8)for(let a=0;a<12;a++){
            const x=d.x+Math.cos(a/12*Math.PI*2)*r,z=d.z+Math.sin(a/12*Math.PI*2)*r;
            if(field.within(x,z)&&!wet(x,z)){d.x=Math.round(x);d.z=Math.round(z);break found;}
        }
    }
    const WILD=720;
    function districtAt(x,z){
        let best=null,bd=Infinity;
        for(const d of D){const v=Math.hypot(x-d.x,z-d.z);if(v<bd){bd=v;best=d;}}
        return bd>WILD?null:best;
    }
    const nameAt=(x,z)=>districtAt(x,z)?.name||'Дикие земли';

    const css=document.createElement('style');css.textContent=`
#district-chip{position:fixed;left:50%;transform:translateX(-50%);top:calc(max(10px,env(safe-area-inset-top)) + 40px);z-index:6;
 border:0;border-radius:999px;padding:6px 13px;min-height:32px;background:#fbfaf3e8;color:#24302a;font:600 13px system-ui;box-shadow:0 2px 8px #0003;white-space:nowrap}
body:has(#landscape-menu:not([hidden])) #district-chip,body:has(#furn-shelf:not([hidden])) #district-chip,body:has(#decor-bar:not([hidden])) #district-chip,body:has(#build-bar:not([hidden])) #district-chip{display:none}
#district-map{box-sizing:border-box;position:fixed;inset:0;margin:auto;border:0;padding:0;width:min(980px,100vw);height:min(720px,100dvh);max-width:100vw;max-height:100dvh;background:#fbfaf3;color:#24302a;border-radius:16px;overflow:hidden}
#district-map::backdrop{background:#14231bcc}
#district-map[open]{display:grid;grid-template-columns:1fr min(260px,38%);grid-template-rows:auto 1fr}
#district-map header{position:static!important;inset:auto!important;width:auto!important;background:none!important;box-shadow:none!important;grid-column:1/-1;grid-row:1;display:flex;align-items:center;gap:8px;padding:8px 10px 6px 14px}
#district-map header h2{margin:0;font-size:18px;flex:1}
#district-map header button{min-height:36px;padding:4px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#eef1e8;font:600 13px system-ui;color:#24302a}
#district-map header button[aria-pressed=true]{background:#3d7a52;color:#fff;border-color:#3d7a52}
#district-map header .dm-close{width:40px;font-size:22px;padding:0}
#district-map .dm-view{grid-row:2;position:relative;min-height:0;margin:0 0 10px 10px;border-radius:12px;overflow:hidden;background:#cdd8c2;touch-action:none}
#district-map canvas{width:100%;height:100%;display:block}
#district-map aside{grid-row:2;min-height:0;overflow:auto;padding:0 10px 10px;display:flex;flex-direction:column;gap:6px}
#district-map aside h3{margin:6px 2px 0;font-size:13px;color:#5b6a5f;font-weight:600}
#district-map aside button{flex:0 0 auto;display:flex;align-items:center;gap:8px;text-align:left;min-height:40px;padding:6px 10px;border-radius:10px;border:1px solid #d8ddd0;background:#fff;font:600 13px system-ui;color:#24302a}
#district-map aside button i{width:12px;height:12px;border-radius:50%;flex:0 0 auto}
#district-map aside button small{margin-left:auto;color:#6b776d;font-weight:500}
#district-map aside .dm-go{background:#3d7a52;color:#fff;border-color:#3d7a52;justify-content:center}
#district-map .dm-pick{font-size:13px;margin:2px}
@media (max-width:640px),(max-height:430px){#district-map[open]{grid-template-columns:1fr 200px}#district-map{border-radius:0}}
@media (orientation:portrait) and (max-width:640px){#district-map[open]{grid-template-columns:1fr;grid-template-rows:auto 1fr auto}#district-map aside{grid-row:3;max-height:36dvh}#district-map .dm-view{margin:0 10px}}`;
    document.head.append(css);

    const chip=document.createElement('button');chip.type='button';chip.id='district-chip';
    document.body.append(chip);
    const dlg=document.createElement('dialog');dlg.id='district-map';dlg.setAttribute('aria-label','Карта районов');
    dlg.innerHTML=`<header><h2>Карта районов</h2><button type="button" data-z="near">Рядом</button><button type="button" data-z="all" aria-pressed="true">Все районы</button><button type="button" class="dm-close" aria-label="Закрыть">×</button></header>
<div class="dm-view"><canvas></canvas></div><aside><div class="dm-pick"></div><h3>Районы</h3><div class="dm-list" style="display:contents"></div><h3 class="dm-ph">Игроки онлайн</h3><div class="dm-people" style="display:contents"></div></aside>`;
    document.body.append(dlg);
    const canvas=dlg.querySelector('canvas'),ctx=canvas.getContext('2d'),view=dlg.querySelector('.dm-view');
    const pickBox=dlg.querySelector('.dm-pick'),list=dlg.querySelector('.dm-list'),peopleBox=dlg.querySelector('.dm-people'),peopleHead=dlg.querySelector('.dm-ph');
    let span=1250,cx=0,cz=0,picked=null;
    const go=(x,z)=>{dlg.close();travel(x,z);};
    dlg.querySelector('.dm-close').onclick=()=>dlg.close();
    for(const b of dlg.querySelectorAll('[data-z]'))b.onclick=()=>{
        const near=b.dataset.z==='near',p=position();
        span=near?260:1250;cx=near?p.x:0;cz=near?p.z:0;
        for(const o of dlg.querySelectorAll('[data-z]'))o.setAttribute('aria-pressed',String(o===b));
        terrain=null;draw();
    };
    for(const d of D){
        const b=document.createElement('button');b.type='button';
        b.innerHTML=`<i style="background:${d.color}"></i>${d.name}${d.home?' 🏠':''}<small></small>`;
        b.onclick=()=>go(d.x,d.z);d.button=b;list.append(b);
    }

    // Terrain raster is costly, so it is painted once per view and cached.
    let terrain=null,terrainKey='';
    function paintTerrain(W,H){
        const key=[W,H,span,Math.round(cx),Math.round(cz)].join();
        if(terrain&&terrainKey===key)return terrain;
        const step=3,w=Math.ceil(W/step),h=Math.ceil(H/step),img=new ImageData(w,h);
        const m=span*2/Math.min(W,H)*step;
        for(let j=0;j<h;j++){let prev=0;for(let i=0;i<w;i++){
            const x=cx+(i-w/2)*m,z=cz+(j-h/2)*m,y=field.mapHeight(x,z),sl=i?(y-prev)/m:0;prev=y;
            const k=4*(j*w+i);let r,g,b;
            if(!field.within(x,z)){r=196;g=203;b=188;}
            else if(y<riverLevel){r=74;g=146;b=170;}
            else{const t=Math.min(1,Math.max(0,(y-riverLevel)/40));r=120+60*t;g=160+20*t;b=92+40*t;
                const d=districtAt(x,z);
                if(d){const c=parseInt(d.color.slice(1),16);r=r*.78+((c>>16)&255)*.22;g=g*.78+((c>>8)&255)*.22;b=b*.78+(c&255)*.22;}
                else{r=r*.9+20;g=g*.9+16;b=b*.9+14;}}
            const s=Math.min(1.18,Math.max(.72,1-.35*sl));img.data[k]=r*s;img.data[k+1]=g*s;img.data[k+2]=b*s;img.data[k+3]=255;
        }}
        const off=document.createElement('canvas');off.width=w;off.height=h;off.getContext('2d').putImageData(img,0,0);
        terrain=off;terrainKey=key;return off;
    }
    const toScreen=(x,z,W,H)=>{const s=Math.min(W,H)/(span*2);return [W/2+(x-cx)*s,H/2+(z-cz)*s];};
    const toWorld=(px,py,W,H)=>{const s=Math.min(W,H)/(span*2);return [cx+(px-W/2)/s,cz+(py-H/2)/s];};
    function draw(){
        if(!dlg.open)return;
        const r=view.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
        const W=Math.max(50,r.width),H=Math.max(50,r.height);
        canvas.width=W*dpr;canvas.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
        ctx.imageSmoothingEnabled=true;ctx.drawImage(paintTerrain(W,H),0,0,W,H);
        // borders between districts
        ctx.fillStyle='rgba(40,50,40,.35)';
        const step=4;
        for(let py=0;py<H;py+=step)for(let px=0;px<W;px+=step){
            const [x,z]=toWorld(px,py,W,H),a=districtAt(x,z),[x2,z2]=toWorld(px+step,py,W,H),[x3,z3]=toWorld(px,py+step,W,H);
            if(a!==districtAt(x2,z2)||a!==districtAt(x3,z3))ctx.fillRect(px,py,1.6,1.6);
        }
        ctx.textAlign='center';ctx.lineJoin='round';
        for(const d of D){
            const [px,py]=toScreen(d.x,d.z,W,H);if(px<-80||py<-30||px>W+80||py>H+30)continue;
            ctx.fillStyle=d.color;ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(px,py,d.home?7:5,0,7);ctx.fill();ctx.stroke();
            ctx.font='700 13px system-ui';ctx.lineWidth=4;ctx.strokeStyle='rgba(251,250,243,.95)';ctx.fillStyle='#24302a';
            const label=d.name+(d.home?' 🏠':'');ctx.strokeText(label,px,py-11);ctx.fillText(label,px,py-11);
        }
        for(const o of people()){
            const [px,py]=toScreen(o.x,o.z,W,H);
            ctx.fillStyle='#d9534f';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(px,py,6,0,7);ctx.fill();ctx.stroke();
            ctx.font='600 12px system-ui';ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.fillStyle='#8a2420';ctx.strokeText(o.name,px,py+18);ctx.fillText(o.name,px,py+18);
        }
        const p=position(),[mx,my]=toScreen(p.x,p.z,W,H);
        ctx.fillStyle='#2a6fdb';ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.beginPath();ctx.arc(mx,my,7,0,7);ctx.fill();ctx.stroke();
        ctx.font='700 12px system-ui';ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.fillStyle='#1d4f9e';ctx.strokeText('Вы',mx,my+20);ctx.fillText('Вы',mx,my+20);
        if(picked){const [qx,qy]=toScreen(picked.x,picked.z,W,H);ctx.strokeStyle='#24302a';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(qx-8,qy-8);ctx.lineTo(qx+8,qy+8);ctx.moveTo(qx+8,qy-8);ctx.lineTo(qx-8,qy+8);ctx.stroke();}
    }
    function lists(){
        const p=position(),here=districtAt(p.x,p.z);
        for(const d of D){d.button.querySelector('small').textContent=d===here?'вы здесь':(Math.hypot(d.x-p.x,d.z-p.z)/1000).toFixed(1)+' км';}
        const ps=people();peopleBox.textContent='';peopleHead.hidden=!ps.length;
        for(const o of ps){
            const b=document.createElement('button');b.type='button';
            b.innerHTML=`<i style="background:#d9534f"></i>В гости: ${o.name}<small>${nameAt(o.x,o.z)}</small>`;
            b.onclick=()=>go(o.x+1.5,o.z+1.5);peopleBox.append(b);
        }
        if(!picked){pickBox.textContent='Нажмите на карту, чтобы выбрать место.';}
    }
    view.addEventListener('pointerup',e=>{
        const r=view.getBoundingClientRect(),[x,z]=toWorld(e.clientX-r.left,e.clientY-r.top,r.width,r.height);
        if(!field.within(x,z))return;
        picked={x,z};pickBox.textContent='';
        const t=document.createElement('div');t.textContent=nameAt(x,z)+(wet(x,z)?' · вода':'');
        const b=document.createElement('button');b.type='button';b.className='dm-go';b.textContent='Перейти сюда';
        b.disabled=wet(x,z);b.onclick=()=>go(x,z);pickBox.append(t,b);draw();
    });
    let timer=0;
    function open(){
        document.getElementById('life-menu')?.removeAttribute('open');
        picked=null;dlg.showModal();lists();requestAnimationFrame(draw);
        clearInterval(timer);timer=setInterval(()=>{if(!dlg.open)return clearInterval(timer);lists();draw();},1500);
    }
    addEventListener('resize',()=>{terrain=null;draw();});
    chip.onclick=open;
    const atlas=document.getElementById('world-atlas');if(atlas){atlas.textContent='Карта районов';atlas.onclick=open;}
    let last='';
    function update(){const p=position(),n='📍 '+nameAt(p.x,p.z);if(n!==last){last=n;chip.textContent=n;}}
    setInterval(update,700);update();
    return {open,nameAt,districts:D};
}
