/* A painted aerial map of the river, bridge and four lots, laid out like the game map. */
const DistrictFront = (() => {
    const lots = [
        {x:22, number:1}, {x:38, number:3}, {x:65, number:5}, {x:81, number:7}
    ];
    // A painted aerial view: textured ground, soft light from the upper left, cast shadows.
    function paintMap(canvas, buttons) {
        const w=canvas.clientWidth, h=canvas.clientHeight;
        if (!w || !h) return;
        const dpi=Math.min(devicePixelRatio,2);
        canvas.width=Math.round(w*dpi); canvas.height=Math.round(h*dpi);
        const ctx=canvas.getContext('2d');
        ctx.scale(dpi,dpi);
        const scale=Math.min(w/112,h/62);
        let seed=7;const rnd=()=>((seed=(seed*16807)%2147483647)/2147483647);
        const P=(x,z,y=0)=>[w/2+(x-52+(z-34)*.25)*scale,h/2+((z-34)*.69-(x-52)*.11-y)*scale];
        const path=pts=>{ctx.beginPath();pts.forEach((p,i)=>{const [x,y]=P(...p);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.closePath()};
        const poly=(pts,fill,stroke,lw)=>{path(pts);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=(lw||.12)*scale;ctx.stroke()}};
        const ell=(x,z,y,rx,ry,fill)=>{const [px,py]=P(x,z,y);ctx.beginPath();ctx.ellipse(px,py,rx*scale,ry*scale,0,0,7);ctx.fillStyle=fill;ctx.fill()};
        const SH=[.42,-.28];                              // where shadows fall, per metre of height
        const shadow=(pts,hgt,a=.22)=>{const s=pts.map(([x,z,y=0])=>[x+SH[0]*(hgt-y),z+SH[1]*(hgt-y)]);
            ctx.save();ctx.globalAlpha=a;ctx.filter=`blur(${Math.max(1,scale*.35)}px)`;poly(pts.concat(s.reverse()).map(p=>[p[0],p[1]]),'#1c3020');poly(s,'#1c3020');ctx.restore()};
        // textures made once per size: grass, asphalt, paving, water
        const tex=(size,draw)=>{const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size);return ctx.createPattern(c,'repeat')};
        const noise=(g,s,cols,n,r)=>{for(let i=0;i<n;i++){g.fillStyle=cols[i%cols.length];g.globalAlpha=.25+rnd()*.5;g.beginPath();g.arc(rnd()*s,rnd()*s,r*(.4+rnd()),0,7);g.fill()}g.globalAlpha=1};
        const grass=tex(128,(g,s)=>{g.fillStyle='#87a85f';g.fillRect(0,0,s,s);noise(g,s,['#7a9c54','#97b86a','#6f9049','#a3c174'],900,1.6)});
        const lawn=tex(128,(g,s)=>{g.fillStyle='#8fb764';g.fillRect(0,0,s,s);noise(g,s,['#86ad5a','#9cc36f','#7fa553'],700,1.2)});
        const asph=tex(96,(g,s)=>{g.fillStyle='#5d6266';g.fillRect(0,0,s,s);noise(g,s,['#53585c','#686d71','#4b5054','#72777a'],1400,.8)});
        const pave=tex(64,(g,s)=>{g.fillStyle='#d9cfbd';g.fillRect(0,0,s,s);g.strokeStyle='#bfb39d';g.lineWidth=1;for(let i=0;i<s;i+=8){g.beginPath();g.moveTo(0,i);g.lineTo(s,i);g.stroke()}for(let r=0;r<s/8;r++)for(let i=(r%2)*8;i<s;i+=16){g.beginPath();g.moveTo(i,r*8);g.lineTo(i,r*8+8);g.stroke()}});
        const soil=tex(64,(g,s)=>{g.fillStyle='#6d4f36';g.fillRect(0,0,s,s);noise(g,s,['#5c412c','#7d5c40','#4f3826'],500,1.1)});
        // ground slab with an earth edge
        const X0=2,X1=100,Z0=2,Z1=76;
        poly([[X0,Z1],[X1,Z1],[X1,Z1,-3],[X0,Z1,-3]],'#7b5a3c');poly([[X1,Z0],[X1,Z1],[X1,Z1,-3],[X1,Z0,-3]],'#634630');
        poly([[X0,Z1],[X1,Z1],[X1,Z1,-.6],[X0,Z1,-.6]],'#5f8a3e');poly([[X1,Z0],[X1,Z1],[X1,Z1,-.6],[X1,Z0,-.6]],'#4f7633');
        poly([[X0,Z0],[X1,Z0],[X1,Z1],[X0,Z1]],grass);
        for(let i=0;i<60;i++){const x=X0+3+rnd()*(X1-X0-6),z=Z0+3+rnd()*(Z1-Z0-6);ctx.save();ctx.globalAlpha=.12;ell(x,z,0,3+rnd()*5,1.6+rnd()*2.5,rnd()<.5?'#5f7f3a':'#c4d68f');ctx.restore()}
        // river with banks, depth and ripples
        const bank=z=>48+Math.sin(z*.077)*3.2,river=(off,ext=0)=>{const l=[],r=[];for(let z=Z0;z<=Z1;z+=1){l.push([bank(z)-off-ext,z]);r.push([bank(z)+off+ext,z])}return l.concat(r.reverse())};
        poly(river(4.6),'#b9a47a');poly(river(4.0),'#8c7a58');
        const [ax,ay]=P(bank(40)-4,40),[bx2,by2]=P(bank(40)+4,40),wg=ctx.createLinearGradient(ax,ay,bx2,by2);
        wg.addColorStop(0,'#4e8f9a');wg.addColorStop(.5,'#2f6f82');wg.addColorStop(1,'#4b8c97');poly(river(3.5),wg);
        ctx.save();path(river(3.5));ctx.clip();ctx.strokeStyle='rgba(220,240,245,.35)';ctx.lineWidth=scale*.12;
        for(let i=0;i<55;i++){const z=Z0+rnd()*(Z1-Z0),x=bank(z)+(rnd()-.5)*5;const [p1x,p1y]=P(x-.6,z),[p2x,p2y]=P(x+.6,z+.2);ctx.beginPath();ctx.moveTo(p1x,p1y);ctx.quadraticCurveTo((p1x+p2x)/2,(p1y+p2y)/2-scale*.15,p2x,p2y);ctx.stroke()}
        ctx.restore();
        for(let i=0;i<70;i++){const z=Z0+1+rnd()*(Z1-Z0-2);if(z>40&&z<55)continue;const s=rnd()<.5?-1:1,x=bank(z)+s*(3.6+rnd()*.8);
            if(rnd()<.5)ell(x,z,.1,.35+rnd()*.3,.22,'#9a9488');else{ctx.strokeStyle=rnd()<.5?'#5c7a3a':'#7a9446';ctx.lineWidth=scale*.1;const [px,py]=P(x,z);ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(px+(rnd()-.5)*scale*.5,py-scale*(1+rnd()));ctx.stroke()}}
        // road, pavements, kerbs, bridge
        poly([[X0,42],[X1,42],[X1,44],[X0,44]],pave);poly([[X0,51],[X1,51],[X1,53],[X0,53]],pave);
        shadow([[42,44],[57,44],[57,51],[42,51]],1.1,.35);
        poly([[X0,44],[X1,44],[X1,51],[X0,51]],asph);
        for(const z of [44,51])poly([[X0,z-.12],[X1,z-.12],[X1,z+.12],[X0,z+.12]],'#e9e4d6');
        for(let x=4;x<99;x+=5)if(x<41||x>56)poly([[x,47.38],[x+2.7,47.38],[x+2.7,47.62],[x,47.62]],'#f3efe2');
        for(let x=58.5;x<61.5;x+=.7)poly([[x,44.3],[x+.4,44.3],[x+.4,50.7],[x,50.7]],'rgba(245,243,235,.9)');
        poly([[42,44],[57,44],[57,51],[42,51]],asph);poly([[42,47.4],[57,47.4],[57,47.6],[42,47.6]],'#e9c85a');
        for(const z of [43.6,51.4]){poly([[41.5,z-.25],[57.5,z-.25],[57.5,z+.25],[41.5,z+.25]],'#b6ab98');
            for(let x=42;x<=57.01;x+=1.5){poly([[x-.12,z],[x+.12,z],[x+.12,z,1.1],[x-.12,z,1.1]],'#6f7470')}
            poly([[41.5,z,1.05],[57.5,z,1.05],[57.5,z,1.25],[41.5,z,1.25]],'#8a8f8a')}
        for(const x of [41.3,57.7])poly([[x-.8,42.5],[x+.8,42.5],[x+.8,52.5],[x-.8,52.5]],'#a39a88');
        // a couple of parked cars
        const car=(x,z,c)=>{shadow([[x-1.9,z-.85],[x+1.9,z-.85],[x+1.9,z+.85],[x-1.9,z+.85]],1.2,.3);poly([[x-1.9,z+.85],[x+1.9,z+.85],[x+1.9,z+.85,.8],[x-1.9,z+.85,.8]],c);
            poly([[x-1.9,z-.85,.8],[x+1.9,z-.85,.8],[x+1.9,z+.85,.8],[x-1.9,z+.85,.8]],c);poly([[x-.9,z-.75,1.4],[x+.9,z-.75,1.4],[x+.9,z+.75,1.4],[x-.9,z+.75,1.4]],c);
            poly([[x-1.15,z+.85,.8],[x+1.15,z+.85,.8],[x+.9,z+.75,1.4],[x-.9,z+.75,1.4]],'#9fc2cf');ctx.save();ctx.globalAlpha=.25;poly([[x-1.8,z-.8,.82],[x+1.8,z-.8,.82],[x+1.8,z-.3,.82],[x-1.8,z-.3,.82]],'#fff');ctx.restore()};
        car(24,49.4,'#c44c3c');car(77,45.6,'#3d6ea8');
        // things that stand up, drawn back to front
        const items=[];
        const tree=(x,z,s,kind)=>items.push({z,draw(){
            ell(x+SH[0]*4*s*.6,z+SH[1]*4*s*.6,0,2.2*s,1.1*s,'rgba(28,48,30,.28)');
            poly([[x-.22*s,z],[x+.22*s,z],[x+.22*s,z,2.6*s],[x-.22*s,z,2.6*s]],'#6e5238');
            if(kind){for(let k=0;k<3;k++){const y=2+k*1.3;poly([[x-1.9*s*(1-k*.25),z,y*s],[x+1.9*s*(1-k*.25),z,y*s],[x,z,(y+2.2)*s]],k%2?'#3f6b44':'#4b7a4e')}return}
            const [cx,cy]=P(x,z,4.3*s),r=1.9*s*scale,gr=ctx.createRadialGradient(cx-r*.4,cy-r*.45,r*.1,cx,cy,r*1.15);gr.addColorStop(0,'#9cc06c');gr.addColorStop(.55,'#5f8b45');gr.addColorStop(1,'#3e6634');
            for(let k=0;k<6;k++){const a=k/6*6.283;ctx.beginPath();ctx.arc(cx+Math.cos(a)*r*.45,cy+Math.sin(a)*r*.35,r*.62,0,7);ctx.fillStyle=gr;ctx.fill()}
            ctx.beginPath();ctx.arc(cx,cy-r*.1,r*.7,0,7);ctx.fillStyle=gr;ctx.fill()}});
        const lamp=(x,z)=>items.push({z,draw(){ctx.save();ctx.globalAlpha=.25;ctx.strokeStyle='#1c3020';ctx.lineWidth=scale*.15;const [a1,a2]=P(x,z),[b1,b2]=P(x+SH[0]*4,z+SH[1]*4);ctx.beginPath();ctx.moveTo(a1,a2);ctx.lineTo(b1,b2);ctx.stroke();ctx.restore();
            poly([[x-.09,z],[x+.09,z],[x+.09,z,4],[x-.09,z,4]],'#3c4542');poly([[x-.1,z,4],[x+.9,z,4],[x+.9,z,4.2],[x-.1,z,4.2]],'#3c4542');ell(x+.8,z,3.95,.28,.12,'#fff3c4')}});
        const house=(x,z,roof,wall)=>items.push({z:z+3.6,draw(){
            const a=x-4.4,b=x+4.4,t=z-3.6,f=z+3.6,H=3.6,R=6.4;
            shadow([[a,f],[b,f],[b,t],[a,t]],R*.8,.32);
            poly([[a-.3,f+.3],[b+.3,f+.3],[b+.3,f+.3,.5],[a-.3,f+.3,.5]],'#a49c8c');poly([[b+.3,t-.3],[b+.3,f+.3],[b+.3,f+.3,.5],[b+.3,t-.3,.5]],'#8f8878');
            poly([[a,f,.5],[b,f,.5],[b,f,H],[a,f,H]],wall);poly([[b,t,.5],[b,f,.5],[b,f,H],[b,t,H]],'#d9c4a6');
            for(const wx of [a+.9,b-2.8]){poly([[wx-.12,f,1.35],[wx+2,f,1.35],[wx+2,f,2.95],[wx-.12,f,2.95]],'#f7f3ea');poly([[wx,f,1.45],[wx+1.88,f,1.45],[wx+1.88,f,2.85],[wx,f,2.85]],'#6d97a6');
                ctx.save();ctx.globalAlpha=.4;poly([[wx,f,2.85],[wx+.8,f,2.85],[wx+.2,f,1.45],[wx,f,1.45]],'#e6f4f7');ctx.restore();poly([[wx+.9,f,1.45],[wx+1,f,1.45],[wx+1,f,2.85],[wx+.9,f,2.85]],'#f7f3ea')}
            poly([[b,t+1.2,1.4],[b,t+3,1.4],[b,t+3,2.8],[b,t+1.2,2.8]],'#6d97a6');
            poly([[x-.7,f,.5],[x+.7,f,.5],[x+.7,f,2.75],[x-.7,f,2.75]],'#7a4f33');ell(x+.45,f,1.6,.07,.07,'#e8c35a');
            poly([[x-1.1,f+.9],[x+1.1,f+.9],[x+1.1,f+.9,.25],[x-1.1,f+.9,.25]],'#c9c0ae');poly([[x-1.1,f,.25],[x+1.1,f,.25],[x+1.1,f+.9,.25],[x-1.1,f+.9,.25]],'#ddd5c4');
            // gable roof: front slope lit, back slope in shade, tile rows
            const front=[[a-.5,f+.5,H],[b+.5,f+.5,H],[b+.5,z,R],[a-.5,z,R]];poly(front,roof);
            ctx.save();path(front);ctx.clip();ctx.strokeStyle='rgba(0,0,0,.18)';ctx.lineWidth=scale*.08;for(let k=1;k<7;k++){const zz=f+.5-(f+.5-z)*k/7,yy=H+(R-H)*k/7;const [p1,p2]=P(a-.5,zz,yy),[q1,q2]=P(b+.5,zz,yy);ctx.beginPath();ctx.moveTo(p1,p2);ctx.lineTo(q1,q2);ctx.stroke()}ctx.restore();
            poly([[b+.5,f+.5,H],[b+.5,t-.5,H],[b+.5,z,R]],'#cbb595');poly([[b+.5,f+.5,H],[b+.5,z,R],[b+.5,z,R+.05],[b+.5,f+.5,H+.05]],'#5b4c40');
            poly([[a-.5,z,R],[b+.5,z,R],[b+.5,z,R+.18],[a-.5,z,R+.18]],'#4e4038');
            poly([[b-2,z-1.5,R-.9],[b-1.2,z-1.5,R-.9],[b-1.2,z-1.5,R+1.2],[b-2,z-1.5,R+1.2]],'#9b6a4f');poly([[b-1.2,z-2.3,R-.9],[b-1.2,z-1.5,R-.9],[b-1.2,z-1.5,R+1.2],[b-1.2,z-2.3,R+1.2]],'#7c523c')}});
        const hedge=(pts,hgt)=>items.push({z:Math.max(...pts.map(p=>p[1])),draw(){for(let i=0;i<pts.length-1;i++){const [p,q]=[pts[i],pts[i+1]];shadow([p,q],hgt,.2);
            poly([[p[0],p[1]],[q[0],q[1]],[q[0],q[1],hgt],[p[0],p[1],hgt]],'#4f7a3e');poly([[p[0],p[1],hgt],[q[0],q[1],hgt],[q[0]+.25,q[1]-.25,hgt],[p[0]+.25,p[1]-.25,hgt]],'#6e9a52')}}});
        const fence=(x0,x1,z)=>items.push({z,draw(){for(let x=x0;x<=x1+.01;x+=.6)poly([[x-.06,z],[x+.06,z],[x+.06,z,.9],[x-.06,z,.9]],'#f4efe4');poly([[x0,z,.55],[x1,z,.55],[x1,z,.7],[x0,z,.7]],'#e6dfd0')}});
        // lots: mown lawns with hedges, houses on 1 and 5, gardens, empty lots for sale
        lots.forEach((lot,i)=>{
            const x=lot.x,built=i%2===0;
            poly([[x-6.9,18],[x+6.9,18],[x+6.9,40],[x-6.9,40]],built?lawn:grass);
            ctx.save();ctx.globalAlpha=.08;for(let k=0;k<11;k+=2)poly([[x-6.9+k*1.25,18],[x-6.9+(k+1)*1.25,18],[x-6.9+(k+1)*1.25,40],[x-6.9+k*1.25,40]],'#fff');ctx.restore();
            hedge([[x-6.9,40],[x-6.9,18],[x+6.9,18],[x+6.9,40]],.8);
            if(built){
                poly([[x-1,32.5],[x+1,32.5],[x+1,42],[x-1,42]],pave);
                poly([[x+2.8,33.5],[x+6,33.5],[x+6,37.5],[x+2.8,37.5]],soil);
                for(let r=0;r<3;r++)for(let k=0;k<4;k++)ell(x+3.3+k*.8,34.2+r*1.3,.15,.28,.18,r===1?'#d46a5a':'#5f9a3e');
                house(x,27,i===0?'#b4583f':'#4d6f66',i===0?'#f4e7cf':'#efe9dc');
                fence(x-6.6,x-1.4,39.6);fence(x+1.4,x+6.6,39.6);
                tree(x-5,21,.8,0);items.push({z:36,draw(){for(let k=0;k<5;k++)ell(x-5.2+k*.6,36+Math.sin(k)*.4,.2,.25,.18,['#e86f8c','#f2c14e','#ffffff','#b07ad8','#e86f8c'][k])}});
            }else{
                items.push({z:38,draw(){poly([[x-.08,38],[x+.08,38],[x+.08,38,1.6],[x-.08,38,1.6]],'#6e5238');poly([[x-1.1,38,1.3],[x+1.1,38,1.3],[x+1.1,38,2.4],[x-1.1,38,2.4]],'#fffaf0','#c4a55c',.08);
                    const [px,py]=P(x,38,1.85);ctx.fillStyle='#8a5a2c';ctx.font=`600 ${Math.max(7,scale*.55)}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('ПРОДАЁТСЯ',px,py)}});
                for(let k=0;k<5;k++){const bx=x-5+rnd()*10,bz=20+rnd()*16;items.push({z:bz,draw(){ell(bx+.3,bz-.2,0,.9,.45,'rgba(28,48,30,.22)');ell(bx,bz,.5,.8,.6,'#5f8d46');ell(bx-.2,bz,.7,.5,.35,'#7fa85a')}})}
            }
            const [px,py]=P(x,built?27:30,built?7.2:.5);
            buttons[i].style.left=px+'px';buttons[i].style.top=py+'px';
        });
        for(let x=6;x<99;x+=4.3)if(Math.abs(x-bank(9))>6)tree(x+rnd(),6+rnd()*6,1+rnd()*.25,rnd()<.3?1:0);
        for(let x=5;x<99;x+=6.5)if(Math.abs(x-bank(60))>6)tree(x,57.5,.9+rnd()*.2,0);
        for(let x=8;x<99;x+=7)if(Math.abs(x-bank(66))>6)tree(x+rnd()*2,65+rnd()*8,1+rnd()*.3,rnd()<.35?1:0);
        for(let x=10;x<99;x+=16)if(Math.abs(x-50)>9){lamp(x,42.6);lamp(x+8,52.4)}
        items.sort((a,b)=>a.z-b.z).forEach(it=>it.draw());
        // warm light from the upper left, a little haze at the far edge
        const lg=ctx.createLinearGradient(0,0,w,h);lg.addColorStop(0,'rgba(255,236,190,.16)');lg.addColorStop(.6,'rgba(255,255,255,0)');lg.addColorStop(1,'rgba(30,50,60,.12)');ctx.fillStyle=lg;ctx.fillRect(0,0,w,h);
    }

    function choose() {
        const shell=document.createElement('section');shell.className='river-shell';
        shell.innerHTML='<header><h1>Прибрежный район</h1><div class="river-map-tools"><span class="choose">Выбери участок на карте</span><button type="button" class="river-nature" data-art="plants">В лес</button></div></header><div class="river-map"><canvas aria-hidden="true"></canvas></div><div class="river-card"><span class="river-address"></span><div class="river-actions"><button class="river-enter" data-art="house">Жизнь</button><button class="river-build" data-art="tools">Строительство</button></div></div>';
        document.body.append(shell);
        const map=shell.querySelector('.river-map'),canvas=map.querySelector('canvas');
        let selected=2;
        const address=shell.querySelector('.river-address');
        const buttons=lots.map((lot,i)=>{
            const btn=document.createElement('button');btn.type='button';btn.className='river-pin';
            btn.textContent=lot.number;btn.setAttribute('aria-label','Липовая аллея, '+lot.number);
            btn.onclick=()=>select(i);map.append(btn);return btn;
        });
        function select(i){
            selected=i;buttons.forEach((el,n)=>el.setAttribute('aria-pressed',String(i===n)));
            address.textContent='Липовая аллея, '+lots[i].number;
        }
        const observer=new ResizeObserver(()=>paintMap(canvas,buttons));observer.observe(map);
        select(selected);
        return new Promise(resolve=>{
            const finish=mode=>{observer.disconnect();shell.remove();resolve({mode,lot:mode==='nature'?0:selected+1});};
            shell.querySelector('.river-nature').onclick=()=>finish('nature');
            shell.querySelector('.river-enter').onclick=()=>finish('life');
            shell.querySelector('.river-build').onclick=()=>finish('build');
        });
    }

    function loading(onready, nature) {
        const layer=document.createElement('section');layer.className='river-loading';
        layer.innerHTML='<strong>Прибрежный район</strong><span role="status">Загружаем район…</span><progress></progress><button class="river-log">Журнал запуска</button>';
        document.body.append(layer);
        const status=layer.querySelector('[role=status]');
        if (nature) status.textContent='Загружаем лесную тропу…';
        let worldReady = false;
        const fail = message => {
            clearInterval(check);
            status.textContent = message;
            layer.querySelector('progress').hidden = true;
        };
        const check = setInterval(() => {
            if (typeof consoleText === 'undefined') return;
            const recent = consoleText.slice(-120);
            const nativeMessage = recent.find(line => line.includes('[SDL]'));
            const failed = nativeMessage || recent.find(line =>
                /ModError|LuaError|ServerError|FATAL ERROR|worker sent an error!|RuntimeError: (?:unreachable|out of bounds)|Aborted\(/i.test(line));
            if (failed) {
                const details = [failed, ...recent.slice(-20)].join(' ');
                const gpu = /WebGL|video driver|graphics driver|EGL context|create (?:a )?(?:GLES|OpenGL|GL|video|window and context)|графическ\S* драйвер|видеодрайвер/i.test(details);
                if (gpu) fail('Браузер не смог включить 3D-графику. Открой игру в браузере с WebGL и включённым аппаратным ускорением.');
                else if (nativeMessage) fail('Не удалось запустить игру. ' + nativeMessage.split('[SDL]').pop().trim());
                else fail('Не удалось открыть район. Причина указана в журнале запуска.');
                return;
            }
            if (!worldReady) worldReady = recent.some(line =>
                line.includes('CHAT: Прибрежный район') || line.includes('[district] READY'));
            if (worldReady && typeof terminalActive !== 'undefined' && !terminalActive) {
                clearInterval(check);
                layer.remove();
                onready?.();
            } else if (recent.some(line => line.includes('World at') || line.includes('joins game'))) {
                status.textContent = nature ? 'Готовим лес и горные склоны…' : 'Готовим улицы и дома…';
            }
        }, 400);
        layer.querySelector('.river-log').onclick=()=>layer.remove();
        return {fail};
    }
    function returnToMap() {
        const url = new URL(location.href);
        for (const key of ['mode', 'lot', 'online']) url.searchParams.delete(key);
        url.searchParams.set('world', 'riverside');
        history.replaceState(null, '', url);
        restartLuanti();
    }

    function hud() {
        if (document.querySelector('.river-hud')) return;
        document.documentElement.classList.add('river-ready');
        const nav = document.createElement('nav');
        nav.className = 'river-hud';
        nav.setAttribute('aria-label', 'Действия в районе');
        nav.innerHTML = '<button class="river-nav-menu" data-art="gear" type="button">Меню</button><button class="river-nav-build" data-art="tools" type="button">Строить</button>';
        const overlay = document.createElement('div');
        overlay.className = 'river-modal';
        overlay.hidden = true;
        const sheet = document.createElement('section');
        sheet.className = 'river-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.setAttribute('aria-labelledby', 'river-sheet-title');
        overlay.append(sheet);
        sheet.innerHTML = '<h2 id="river-sheet-title">Прибрежный район</h2><p>Коснись дорожки, чтобы житель пошёл туда. Проведи пальцем по свободной части экрана, чтобы повернуть камеру.</p><button class="river-resume" data-art="arrow">Продолжить игру</button><button class="river-full">На весь экран</button><button class="river-export" data-art="confirm">Скачать сохранение</button><button class="river-leave" data-art="house">К карте района</button>';
        document.body.append(nav, overlay);
        const menuButton = nav.querySelector('.river-nav-menu');
        const resume = sheet.querySelector('.river-resume');
        menuButton.onclick = () => {
            overlay.hidden = false;
            if (document.pointerLockElement) document.exitPointerLock();
            resume.focus({preventScroll:true});
        };
        window.addEventListener('keydown', event => {
            if (event.code === 'KeyM' && document.pointerLockElement && overlay.hidden) {
                event.stopImmediatePropagation();
                event.preventDefault();
                menuButton.click();
            }
        }, true);
        const close = () => {
            overlay.hidden = true;
            menuButton.focus({preventScroll:true});
        };
        resume.onclick = close;
        for (const type of ['pointerdown','pointerup','touchstart','touchend','click']) {
            overlay.addEventListener(type, event => event.stopPropagation());
        }
        sheet.querySelector('.river-leave').onclick = returnToMap;
        const exportButton = sheet.querySelector('.river-export');
        exportButton.hidden = new URLSearchParams(location.search).get('online') === '1' || !worldsAvailable();
        exportButton.onclick = () => downloadWorld('riverside');
        const full = sheet.querySelector('.river-full');
        full.hidden = !document.fullscreenEnabled;
        function syncFullscreen() {
            full.textContent = document.fullscreenElement ? 'Свернуть полный экран' : 'На весь экран';
        }
        full.onclick = async () => {
            try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await document.documentElement.requestFullscreen();
            } catch {
                full.hidden = true;
            }
        };
        document.addEventListener('fullscreenchange', syncFullscreen);
        sheet.addEventListener('keydown', event => {
            event.stopPropagation();
            if (event.key === 'Escape') {event.preventDefault();close();}
            if (event.key === 'Tab') {
                const buttons = Array.from(sheet.querySelectorAll('button:not([hidden])'));
                const index = buttons.indexOf(document.activeElement);
                event.preventDefault();
                buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
            }
        });
        sheet.addEventListener('keyup', event => event.stopPropagation());
        const build = nav.querySelector('.river-nav-build');
        let retry;
        function finishRequest() {
            clearTimeout(retry);
            build.disabled = false;
            build.textContent = 'Строить';
        }
        window.addEventListener('district-editor-open', finishRequest);
        menuButton.addEventListener('click', finishRequest);
        build.onclick = () => {
            const online = document.documentElement.classList.contains('river-online');
            const key = {key:'e', code:'KeyE', keyCode:69, which:69, bubbles:true, cancelable:true};
            const canvas = document.getElementById('canvas');
            let attempts = 0;
            build.disabled = true;
            build.textContent = 'Открываем…';
            function request() {
                if (!build.isConnected || !overlay.hidden || ++attempts > 7) {
                    finishRequest();
                    return;
                }
                canvas.focus({preventScroll:true});
                canvas.dispatchEvent(new KeyboardEvent('keydown',key));
                setTimeout(()=>canvas.dispatchEvent(new KeyboardEvent('keyup',key)),1200);
                retry = setTimeout(online ? finishRequest : request,2200);
            }
            request();
        };
    }

    function exited() {
        document.querySelector('.river-hud')?.remove();
        document.querySelector('.river-modal')?.remove();
        const layer = document.createElement('section');
        layer.className = 'river-loading';
        layer.innerHTML = '<strong>Прибрежный район</strong><button class="river-log">К карте района</button>';
        layer.querySelector('button').onclick = returnToMap;
        document.body.append(layer);
    }
    return {choose, loading, hud, exited};
})();
