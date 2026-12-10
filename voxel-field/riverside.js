/* A diagram of the river, bridge and four lots, drawn in the same order as the game map. */
const DistrictFront = (() => {
    const lots = [
        {x:22, number:1}, {x:38, number:3}, {x:65, number:5}, {x:81, number:7}
    ];
    function paintMap(canvas, buttons) {
        const w=canvas.clientWidth, h=canvas.clientHeight;
        if (!w || !h) return;
        const dpi=Math.min(devicePixelRatio,2);
        canvas.width=Math.round(w*dpi); canvas.height=Math.round(h*dpi);
        const ctx=canvas.getContext('2d');
        ctx.scale(dpi,dpi);
        const scale=Math.min(w/112,h/62);
        const project=(x,z,y=0)=>[w/2+(x-52+(z-34)*.25)*scale,h/2+((z-34)*.69-(x-52)*.11-y)*scale];
        const poly=(points,color,stroke)=>{
            ctx.beginPath();
            points.forEach((p,i)=>{const [x,y]=project(...p); if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
            ctx.closePath();ctx.fillStyle=color;ctx.fill();
            if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=Math.max(1,scale*.13);ctx.stroke();}
        };
        const ellipse=(x,z,y,rx,ry,c)=>{
            const [px,py]=project(x,z,y);ctx.beginPath();ctx.ellipse(px,py,rx*scale,ry*scale,0,0,2*Math.PI);ctx.fillStyle=c;ctx.fill();
        };
        poly([[2,2],[100,2],[100,76],[2,76]],'#b8c9ac');
        poly([[2,76],[100,76],[100,76,-2],[2,76,-2]],'#a0b49b');
        poly([[2,2],[100,2],[100,76],[2,76]],'#c8d7af','#a5bda1');
        const bank=z=>48+Math.sin(z*.077)*3.2;
        const left=[],right=[];
        for(let z=2;z<=76;z+=2){left.push([bank(z)-3.4,z]);right.push([bank(z)+3.4,z]);}
        poly(left.concat(right.slice().reverse()),'#73aeb0');
        for(let z=6;z<76;z+=5){const x=bank(z);poly([[x-1,z],[x+1,z+.35],[x+.5,z+.48],[x-1.4,z+.15]],'#a1cbd0');}
        poly([[2,42],[100,42],[100,53],[2,53]],'#e4d6ba');
        poly([[2,44],[100,44],[100,51],[2,51]],'#818f85');
        for(let x=4;x<99;x+=5)poly([[x,47.5],[x+2.7,47.5],[x+2.7,47.75],[x,47.75]],'#e7dec1');
        for(const z of [42,53])poly([[42,z],[57,z],[57,z,1.1],[42,z,1.1]],'#8e9587');
        function tree(x,z,s) {
            ellipse(x+1,z,0,2.1*s,.8*s,'#aebc95');
            poly([[x-.22*s,z],[x+.22*s,z],[x+.22*s,z,3.5*s],[x-.22*s,z,3.5*s]],'#886d51');
            ellipse(x,z,4.4*s,1.7*s,2*s,'#618663');
            ellipse(x-.45*s,z,4.9*s,1.4*s,1.55*s,'#85a473');
        }
        function house(x,z,c) {
            const a=x-4.4,b=x+4.4,t=z-3.6,f=z+3.6;
            poly([[a,t],[b+1,t],[b+2,f+1],[a+1,f+1]],'#a7b394');
            poly([[a,f],[b,f],[b,f,4],[a,f,4]],'#fcf0d6');
            poly([[b,t],[b,f],[b,f,4],[b,t,4]],'#d8bfa4');
            poly([[a-.45,f+.45,4],[b+.45,f+.45,4],[b+.45,z,6.8],[a-.45,z,6.8]],c);
            poly([[a-.45,t-.45,4],[b+.45,t-.45,4],[b+.45,z,6.8],[a-.45,z,6.8]],'#777f70');
            for(const wx of [a+1,b-2.9])poly([[wx,f,1.5],[wx+1.9,f,1.5],[wx+1.9,f,3],[wx,f,3]],'#7da4a0');
            poly([[x-.65,f],[x+.65,f],[x+.65,f,2.7],[x-.65,f,2.7]],'#986f50');
        }
        for(let x=7;x<100;x+=6)if(Math.abs(x-50)>8)tree(x,8+(x%3),1.1);
        lots.forEach((lot,i)=>{
            const x=lot.x;
            poly([[x-6.9,18],[x+6.9,18],[x+6.9,40],[x-6.9,40]],i%2?'#c0d4ac':'#d4dfbd','#a1b698');
            if(i%2===0){
                poly([[x-1,29],[x+1,29],[x+1,42],[x-1,42]],'#e8d9bd');
                house(x,27,i===0?'#b7785d':'#56796d');
            }
            const [px,py]=project(x,i%2?30:27,i%2?0:6.5);
            buttons[i].style.left=px+'px';buttons[i].style.top=py+'px';
        });
        for(let x=8;x<98;x+=7)if(Math.abs(x-50)>9)tree(x,56,.84+(x%3)*.09);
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
