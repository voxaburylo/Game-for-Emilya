'use strict';

// The world is split into named districts (nearest-centre regions). A chip at the top
// shows where the resident is; tapping it opens a painted map of every district with
// the other players on it. Tap a place to go there, or «В гости» to join a friend.
function createDistrictMap({field,position,travel,people}){
    // Districts sit on a tight ring around the home lane (about 190 m out, ~145 m apart),
    // so neighbours are a half-minute run away and friends can walk over for a visit.
    const D=[
        {name:'Липовая аллея',x:-4,z:36,home:true,color:'#e0b75a'},
        {name:'Северные холмы',x:-4,z:-154,color:'#8aa35c'},
        {name:'Горный перевал',x:130,z:-98,color:'#9a8d78'},
        {name:'Восточные луга',x:186,z:36,color:'#c8b45a'},
        {name:'Ольховая слобода',x:130,z:170,color:'#b9785a'},
        {name:'Озёрный край',x:-4,z:226,color:'#5aa0c8'},
        {name:'Берег притока',x:-138,z:170,color:'#4a93a8'},
        {name:'Западная ферма',x:-194,z:36,color:'#c98f4a'},
        {name:'Сосновый бор',x:-138,z:-98,color:'#3f7d4f'},
    ];
    const wet=(x,z)=>field.mapHeight(x,z)<riverLevel+.2;
    // Move every centre (the arrival point) out of water onto dry land close by.
    for(const d of D){
        if(d.home||!wet(d.x,d.z))continue;
        found:for(let r=6;r<60;r+=6)for(let a=0;a<12;a++){
            const x=d.x+Math.cos(a/12*Math.PI*2)*r,z=d.z+Math.sin(a/12*Math.PI*2)*r;
            if(field.within(x,z)&&!wet(x,z)){d.x=Math.round(x);d.z=Math.round(z);break found;}
        }
    }
    const WILD=200;
    function districtAt(x,z){
        let best=null,bd=Infinity;
        for(const d of D){const v=Math.hypot(x-d.x,z-d.z);if(v<bd){bd=v;best=d;}}
        return bd>WILD?null:best;
    }
    // Distance as metres and a running time (a resident runs about 4.85 m/s).
    const RUN=4.85;
    function trip(m){
        const t=m/RUN,time=t<55?Math.max(5,Math.round(t/5)*5)+' с':String(Math.round(t/30)/2).replace('.',',')+' мин';
        return Math.round(m/10)*10+' м · '+time;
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
#district-map aside button small{margin-left:auto;color:#6b776d;font-weight:500;font-size:11px;text-align:right;white-space:nowrap}
#district-map aside .dm-go{background:#3d7a52;color:#fff;border-color:#3d7a52;justify-content:center}
#district-map .dm-pick{font-size:13px;margin:2px}
@media (max-width:640px),(max-height:430px){#district-map[open]{grid-template-columns:1fr 200px}#district-map{border-radius:0}}
@media (orientation:portrait) and (max-width:640px){#district-map[open]{grid-template-columns:1fr;grid-template-rows:auto 1fr auto}#district-map aside{grid-row:3;max-height:36dvh}#district-map .dm-view{margin:0 10px}}`;
    document.head.append(css);

    const chip=document.createElement('button');chip.type='button';chip.id='district-chip';
    document.body.append(chip);
    const dlg=document.createElement('dialog');dlg.id='district-map';dlg.setAttribute('aria-label','Карта районов');
    dlg.innerHTML=`<header><h2>Карта районов</h2><button type="button" data-z="near">Рядом</button><button type="button" data-z="all" aria-pressed="true">Все районы</button><button type="button" class="dm-close" aria-label="Закрыть">×</button></header>
<div class="dm-view"><canvas></canvas></div><aside><div class="dm-pick"></div><h3>Районы · сколько бежать</h3><div class="dm-list" style="display:contents"></div><h3 class="dm-ph">Игроки онлайн</h3><div class="dm-people" style="display:contents"></div></aside>`;
    document.body.append(dlg);
    const canvas=dlg.querySelector('canvas'),ctx=canvas.getContext('2d'),view=dlg.querySelector('.dm-view');
    const pickBox=dlg.querySelector('.dm-pick'),list=dlg.querySelector('.dm-list'),peopleBox=dlg.querySelector('.dm-people'),peopleHead=dlg.querySelector('.dm-ph');
    const HOME=D[0],FAR=380,NEAR=110;
    let span=FAR,cx=HOME.x,cz=HOME.z,picked=null;
    const go=(x,z)=>{dlg.close();travel(x,z);};
    dlg.querySelector('.dm-close').onclick=()=>dlg.close();
    for(const b of dlg.querySelectorAll('[data-z]'))b.onclick=()=>{
        const near=b.dataset.z==='near',p=position();
        span=near?NEAR:FAR;cx=near?p.x:HOME.x;cz=near?p.z:HOME.z;
        for(const o of dlg.querySelectorAll('[data-z]'))o.setAttribute('aria-pressed',String(o===b));
        terrain=null;draw();
    };
    for(const d of D){
        const b=document.createElement('button');b.type='button';
        b.innerHTML=`<i style="background:${d.color}"></i>${d.name}${d.home?' 🏠':''}<small></small>`;
        b.onclick=()=>go(d.x,d.z);d.button=b;list.append(b);
    }

    // Terrain raster is costly, so it is painted once per view and cached.
    // Soft hill shading lit from the north-west, water by depth, districts as gentle tints.
    let terrain=null,terrainKey='';
    function paintTerrain(W,H){
        const key=[W,H,span,Math.round(cx),Math.round(cz)].join();
        if(terrain&&terrainKey===key)return terrain;
        const step=2,w=Math.ceil(W/step),h=Math.ceil(H/step),img=new ImageData(w,h);
        const m=span*2/Math.min(W,H)*step;
        const ys=new Float32Array((w+1)*(h+1));
        for(let j=0;j<=h;j++)for(let i=0;i<=w;i++)ys[j*(w+1)+i]=field.mapHeight(cx+(i-w/2)*m,cz+(j-h/2)*m);
        // Blur the heights a little: the ground is built from steps, and raw steps would
        // paint stripes. The blur spans about 3 m whatever the zoom.
        const R=Math.max(1,Math.round(3/m)),W1=w+1,H1=h+1,tmp=new Float32Array(ys.length);
        for(let pass=0;pass<2;pass++){
            for(let j=0;j<H1;j++){let acc=0,n=0;for(let i=-R;i<W1+R;i++){
                if(i+R<W1){acc+=ys[j*W1+i+R];n++;}if(i-R-1>=0){acc-=ys[j*W1+i-R-1];n--;}if(i>=0&&i<W1)tmp[j*W1+i]=acc/n;}}
            for(let i=0;i<W1;i++){let acc=0,n=0;for(let j=-R;j<H1+R;j++){
                if(j+R<H1){acc+=tmp[(j+R)*W1+i];n++;}if(j-R-1>=0){acc-=tmp[(j-R-1)*W1+i];n--;}if(j>=0&&j<H1)ys[j*W1+i]=acc/n;}}
        }
        const lx=-.55,lz=-.55,ly=.63;
        for(let j=0;j<h;j++)for(let i=0;i<w;i++){
            const x=cx+(i-w/2)*m,z=cz+(j-h/2)*m,o=j*(w+1)+i,y=ys[o];
            const gx=(ys[o+1]-y)/m*1.3,gz=(ys[o+w+1]-y)/m*1.3,n=Math.hypot(gx,1,gz);
            const lit=(-gx*lx+ly-gz*lz)/n;
            const k=4*(j*w+i);let r,g,b,shade=Math.min(1.08,Math.max(.8,.68+lit*.45));
            if(!field.within(x,z)){r=205;g=210;b=198;shade=1;}
            else if(y<riverLevel){const t=Math.min(1,(riverLevel-y)/2.5);r=104-40*t;g=176-34*t;b=206-14*t;shade=1;}
            else{const t=Math.min(1,Math.max(0,(y-riverLevel)/45));
                r=142+58*t;g=182+14*t;b=104+60*t;
                if(y<riverLevel+.6){r=r*.6+226*.4;g=g*.6+214*.4;b=b*.6+168*.4;}
                const d=districtAt(x,z);
                if(d){const c=parseInt(d.color.slice(1),16);r=r*.74+((c>>16)&255)*.26;g=g*.74+((c>>8)&255)*.26;b=b*.74+(c&255)*.26;}
                else{const v=(r+g+b)/3;r=r*.55+v*.45+8;g=g*.55+v*.45+8;b=b*.55+v*.45+8;}}
            img.data[k]=r*shade;img.data[k+1]=g*shade;img.data[k+2]=b*shade;img.data[k+3]=255;
        }
        const off=document.createElement('canvas');off.width=w;off.height=h;const oc=off.getContext('2d');oc.putImageData(img,0,0);
        // District borders: soft white dotted lines.
        oc.fillStyle='rgba(255,255,255,.7)';
        for(let j=0;j<h-1;j+=2)for(let i=0;i<w-1;i+=2){
            const x=cx+(i-w/2)*m,z=cz+(j-h/2)*m,a=districtAt(x,z);
            if(a!==districtAt(x+m*2,z)||a!==districtAt(x,z+m*2))oc.fillRect(i,j,1,1);
        }
        terrain=off;terrainKey=key;return off;
    }
    const toScreen=(x,z,W,H)=>{const s=Math.min(W,H)/(span*2);return [W/2+(x-cx)*s,H/2+(z-cz)*s];};
    const toWorld=(px,py,W,H)=>{const s=Math.min(W,H)/(span*2);return [cx+(px-W/2)/s,cz+(py-H/2)/s];};

    // Labels are rounded "pills". Each one tries a few spots around its point and takes
    // the first that does not cover a marker or another label, so «Вы» never sits on a name.
    function pill(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
    const hits=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
    let VW=0,VH=0;
    function placeLabel(taken,text,px,py,gap,font,fill,ink,order,optional,self){
        ctx.font=font;const w=Math.ceil(ctx.measureText(text).width)+16,h=22;
        const spots={up:[px-w/2,py-gap-h],down:[px-w/2,py+gap],right:[px+gap,py-h/2],left:[px-gap-w,py-h/2],
            upRight:[px+gap*.6,py-gap-h+4],downLeft:[px-w-gap*.6,py+gap-4]};
        let best=null,bestCost=Infinity;
        for(const o of order){
            let [x,y]=spots[o];const cut=Math.max(0,4-x)+Math.max(0,x+w-(VW-4))+Math.max(0,4-y)+Math.max(0,y+h-(VH-4));
            x=Math.min(Math.max(4,x),VW-w-4);y=Math.min(Math.max(4,y),VH-h-4);
            const box={x:x-2,y:y-2,w:w+4,h:h+4};
            let cost=cut?.5+cut/w:0;for(const t of taken)if(t.id!==self&&hits(box,t))cost+=t.weight||1;
            if(cost<bestCost){best={x,y};bestCost=cost;if(!cost)break;}
        }
        // A district name that has no free spot is left out (it is in the list anyway).
        if(optional&&bestCost>=1)return false;
        taken.push({x:best.x-2,y:best.y-2,w:w+4,h:h+4});
        ctx.save();ctx.shadowColor='rgba(20,35,27,.28)';ctx.shadowBlur=6;ctx.shadowOffsetY=1.5;
        ctx.fillStyle=fill;pill(best.x,best.y,w,h,h/2);ctx.fill();ctx.restore();
        ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,best.x+w/2,best.y+h/2+.5);
    }
    function dot(px,py,r,color,ring){
        ctx.save();ctx.shadowColor='rgba(20,35,27,.35)';ctx.shadowBlur=4;ctx.shadowOffsetY=1;
        ctx.fillStyle=ring;ctx.beginPath();ctx.arc(px,py,r+2.5,0,7);ctx.fill();ctx.restore();
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(px,py,r,0,7);ctx.fill();
    }
    function draw(){
        if(!dlg.open)return;
        const r=view.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
        const W=Math.max(50,r.width),H=Math.max(50,r.height);VW=W;VH=H;
        canvas.width=W*dpr;canvas.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);
        ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(paintTerrain(W,H),0,0,W,H);
        // soft vignette so the edges fade like a printed map
        const vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.35,W/2,H/2,Math.hypot(W,H)*.6);
        vg.addColorStop(0,'rgba(20,35,27,0)');vg.addColorStop(1,'rgba(20,35,27,.28)');ctx.fillStyle=vg;ctx.fillRect(0,0,W,H);

        const p=position(),[mx,my]=toScreen(p.x,p.z,W,H),ps=people(),taken=[];
        const ds=D.map(d=>{const [px,py]=toScreen(d.x,d.z,W,H);return {d,px,py};}).filter(o=>o.px>-80&&o.py>-30&&o.px<W+80&&o.py<H+30);
        const fs=ps.map(o=>{const [px,py]=toScreen(o.x,o.z,W,H);return {o,px,py};});
        // every marker is an obstacle for labels; your own marker counts the most
        taken.push({x:mx-9,y:my-9,w:18,h:18,weight:5});
        for(const o of ds)taken.push({x:o.px-7,y:o.py-7,w:14,h:14,weight:2,id:o.d});
        for(const o of fs)taken.push({x:o.px-9,y:o.py-9,w:18,h:18,weight:2});

        // route to the picked place
        let pk=null;
        if(picked){
            const [qx,qy]=toScreen(picked.x,picked.z,W,H);pk=[qx,qy];
            ctx.save();ctx.setLineDash([2,7]);ctx.lineCap='round';ctx.lineWidth=4;ctx.strokeStyle='rgba(255,255,255,.95)';
            ctx.beginPath();ctx.moveTo(mx,my);ctx.lineTo(qx,qy);ctx.stroke();ctx.restore();
            taken.push({x:qx-10,y:qy-26,w:20,h:28,weight:3});
        }
        for(const o of ds)dot(o.px,o.py,o.d.home?6:4.5,o.d.color,'#fff');
        for(const o of fs)dot(o.px,o.py,5.5,'#e0524c','#fff');
        if(pk){
            const [qx,qy]=pk;ctx.save();ctx.shadowColor='rgba(20,35,27,.35)';ctx.shadowBlur=5;
            ctx.fillStyle='#24302a';ctx.beginPath();ctx.arc(qx,qy-14,8,Math.PI*.8,Math.PI*.2);ctx.lineTo(qx,qy);ctx.closePath();ctx.fill();ctx.restore();
            ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(qx,qy-14,3,0,7);ctx.fill();
        }
        // you: blue dot with a soft halo
        ctx.fillStyle='rgba(42,111,219,.2)';ctx.beginPath();ctx.arc(mx,my,17,0,7);ctx.fill();
        dot(mx,my,7,'#2a6fdb','#fff');

        // labels, most important first: you, the route, friends, then districts
        const all=['up','down','right','left','upRight','downLeft'];
        placeLabel(taken,'Вы',mx,my,14,'700 13px system-ui','#2a6fdb','#fff',['down','right','left','up','downLeft','upRight']);
        if(picked)placeLabel(taken,trip(Math.hypot(picked.x-p.x,picked.z-p.z)),pk[0],pk[1]-14,13,'600 12px system-ui','#24302a','#fff',['right','left','up','down']);
        for(const o of fs)placeLabel(taken,o.o.name,o.px,o.py,10,'600 12px system-ui','#e0524c','#fff',['down','up','right','left']);
        const small=Math.min(W,H)<520,f=small?'700 11px system-ui':'700 13px system-ui';
        ds.sort((a,b)=>Math.hypot(a.px-mx,a.py-my)-Math.hypot(b.px-mx,b.py-my));
        for(const o of ds)placeLabel(taken,o.d.name+(o.d.home?' 🏠':''),o.px,o.py,11,f,'rgba(255,255,255,.94)','#24302a',all,true,o.d);

        // compass and scale bar
        ctx.save();ctx.fillStyle='rgba(255,255,255,.9)';ctx.shadowColor='rgba(20,35,27,.25)';ctx.shadowBlur=5;
        ctx.beginPath();ctx.arc(W-24,24,14,0,7);ctx.fill();ctx.restore();
        ctx.fillStyle='#d9534f';ctx.beginPath();ctx.moveTo(W-24,13);ctx.lineTo(W-19,25);ctx.lineTo(W-29,25);ctx.closePath();ctx.fill();
        ctx.fillStyle='#24302a';ctx.font='700 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('С',W-24,31);
        const sc=Math.min(W,H)/(span*2),len=span>200?100:50,bw=len*sc;
        ctx.save();ctx.fillStyle='rgba(255,255,255,.9)';ctx.shadowColor='rgba(20,35,27,.25)';ctx.shadowBlur=5;pill(10,H-30,bw+52,20,10);ctx.fill();ctx.restore();
        ctx.fillStyle='#24302a';ctx.fillRect(18,H-21,bw,3);ctx.fillRect(18,H-25,2,8);ctx.fillRect(18+bw-2,H-25,2,8);
        ctx.font='600 11px system-ui';ctx.textAlign='left';ctx.fillText(len+' м',24+bw,H-19.5);
    }
    function lists(){
        const p=position(),here=districtAt(p.x,p.z);
        for(const d of D){d.button.querySelector('small').textContent=d===here?'вы здесь':trip(Math.hypot(d.x-p.x,d.z-p.z));}
        const ps=people();peopleBox.textContent='';peopleHead.hidden=!ps.length;
        for(const o of ps){
            const b=document.createElement('button');b.type='button';
            b.innerHTML=`<i style="background:#e0524c"></i>В гости: ${o.name}<small>${nameAt(o.x,o.z)} · ${trip(Math.hypot(o.x-p.x,o.z-p.z))}</small>`;
            b.onclick=()=>go(o.x+1.5,o.z+1.5);peopleBox.append(b);
        }
        if(!picked){pickBox.textContent='Нажмите на карту, чтобы выбрать место.';}
    }
    view.addEventListener('pointerup',e=>{
        const r=view.getBoundingClientRect(),[x,z]=toWorld(e.clientX-r.left,e.clientY-r.top,r.width,r.height);
        if(!field.within(x,z))return;
        picked={x,z};pickBox.textContent='';
        const t=document.createElement('div');const p=position();t.textContent=nameAt(x,z)+(wet(x,z)?' · вода':' · '+trip(Math.hypot(x-p.x,z-p.z)));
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
