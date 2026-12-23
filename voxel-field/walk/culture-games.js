'use strict';
// Дом культуры: занятия для ребёнка, который не читает (только картинки, звук и цвет).
//   кино     — серия мультфильма: каждый новый день открывается следующая;
//   сцена    — повтори движения за артистом, цепочка растёт;
//   кружок   — раскраска дня, готовая висит на выставке в зале;
//   игровая  — найди пары, картинки каждый день другие.
// Пропущенный день ничего не отнимает: серии, рисунки и кубки остаются.
// Память маленькая (riverside.walk.culture.v1): рисунок хранится как список заливок, а не картинкой.
const CultureGames=(()=>{
    const KEY='riverside.walk.culture.v1',ACTS=['cinema','stage','club','play'];
    const CUP_EACH=8,CUPS=10,ART=8;
    const pay=()=>globalThis.GameBalance?.jobs?.culture??10;
    const toy=n=>'../ui/toys/'+n+'.webp';
    // Значки программы: Fluent Emoji (Microsoft, MIT).
    const own=n=>'culture/icons/'+n+'.webp';
    const icons={cinema:own('film'),stage:own('theatre'),club:toy('pencil'),play:toy('blocks')};
    const names={cinema:'Мультфильм',stage:'Сцена',club:'Раскраска',play:'Найди пары'};
    // Мультфильм Big Buck Bunny (Blender Foundation, CC BY 3.0) по сериям.
    const films=[1,2,3,4,5,6,7,8].map(n=>({src:'culture/film/bunny-'+n+'.mp4',poster:'culture/film/bunny-'+n+'.webp'}));

    // ---------- день и программа ----------
    // Представление на сцене по дням недели (0 — воскресенье). tune — мелодии, на которые нет авторских прав.
    const shows=[
        {id:'fairy',icon:own('fairy'),scene:'castle',people:[4,2,0],style:'act',tune:[392,440,392,330,392,440,392,330,587,587,494,523,523,392]},
        {id:'song',icon:own('song'),scene:'meadow',people:[0,3,6],style:'sing',prop:'ukulele',tune:[262,294,330,262,262,294,330,262,330,349,392,330,349,392]},
        {id:'dance',icon:own('dance'),scene:'city',people:[6,5,1],style:'dance',prop:'boombox',tune:[330,330,349,392,392,349,330,294,262,262,294,330,330,294,294]},
        {id:'theatre',icon:own('theatre'),scene:'forest',people:[2,4,7],style:'act',tune:[262,262,392,392,440,440,392,349,349,330,330,294,294,262]},
        {id:'magic',icon:own('magic'),scene:'night',people:[5,0,3],style:'magic',prop:'duck',tune:[440,523,659,523,440,523,659,523,494,587,698,587]},
        {id:'disco',icon:own('disco'),scene:'lights',people:[1,6,7],style:'dance',prop:'boombox',tune:[392,392,440,392,523,494,392,392,440,392,587,523]},
        // «Щедрик» Миколи Леонтовича.
        {id:'concert',icon:own('concert'),scene:'snow',people:[3,0,4],style:'sing',prop:'ukulele',tune:[466,440,466,392,466,440,466,392,466,440,466,392]}
    ];
    const dayKey=d=>d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate();
    const dayNumber=d=>Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5);
    const toys=['cat','dog','fish','hen','egg','apple','bouquet','house','bike','tractor','firetruck','ambulance','ball_game','book','piggy','chair','soap','bag','seeds','music'];
    function programme(date=new Date()){
        const n=dayNumber(date),show=shows[date.getDay()];
        // Соседние дни берут соседние куски списка: набор картинок не повторяется подряд.
        const set=Array.from({length:6},(_,i)=>toys[(n*6+i)%toys.length]);
        return {key:dayKey(date),show,template:templateIds[n%templateIds.length],pairs:set};
    }

    // ---------- память ----------
    function load(){
        let s;try{s=JSON.parse(localStorage.getItem(KEY));}catch{}
        s=s&&typeof s==='object'?s:{};
        return {day:s.day||'',done:s.done||{},days:+s.days||0,stamps:+s.stamps||0,seen:+s.seen||0,art:Array.isArray(s.art)?s.art.slice(-ART):[],best:+s.best||0};
    }
    function store(s){try{localStorage.setItem(KEY,JSON.stringify(s));return true;}catch{return false;}}
    // Зашёл сегодня: день считается один раз, вчерашние отметки снимаются.
    function visit(date=new Date()){
        const s=load(),key=dayKey(date);
        if(s.day!==key){s.day=key;s.done={};s.days++;store(s);}
        return s;
    }
    const cups=s=>Math.min(CUPS,Math.floor(s.stamps/CUP_EACH));
    const episodes=s=>Math.max(1,Math.min(films.length,s.days));
    /** Занятие закончено: первый раз за день даёт монеты и отметку. */
    function finish(id,date=new Date()){
        const s=visit(date),first=ACTS.includes(id)&&!s.done[id],had=cups(s);
        if(!first)return {first:false,coins:0,cup:false};
        const coins=pay(),paid=globalThis.walkEarth?.pay?.(-coins)?coins:0;
        s.done[id]=1;s.stamps++;store(s);
        globalThis.Skills?.addXp?.('social',4);
        try{window.dispatchEvent(new CustomEvent('riverside:joy',{detail:{kind:'social'}}));}catch{}
        listeners.forEach(f=>f());
        return {first:true,coins:paid,cup:cups(s)>had};
    }
    const listeners=new Set();
    const onChange=f=>{listeners.add(f);return ()=>listeners.delete(f);};

    // ---------- раскраска ----------
    const SIZE=300;
    const line=(g,...p)=>{g.beginPath();p.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();g.stroke();};
    const oval=(g,x,y,a,b=a,r=0)=>{g.beginPath();g.ellipse(x,y,a,b,r,0,7);g.stroke();};
    // Предмет рисуется сзади вперёд: solid закрывает то, что под ним, чтобы области были замкнуты.
    const solid=(g,f)=>{g.save();g.fillStyle='#fff';const s=g.stroke;g.stroke=function(){this.fill();s.call(this);};f();delete g.stroke;g.restore();};
    const templates={
        cat(g){solid(g,()=>{oval(g,50,72,22,20);oval(g,76,74,14,5,-.8);line(g,[26,30],[30,8],[46,22]);line(g,[74,30],[70,8],[54,22]);oval(g,50,38,27,22);oval(g,40,35,5,6);oval(g,60,35,5,6);oval(g,50,46,4,3);oval(g,40,90,8,5);oval(g,60,90,8,5);oval(g,50,74,11,11);});},
        house(g){solid(g,()=>{oval(g,84,16,9);line(g,[68,34],[68,12],[78,12],[78,40]);line(g,[18,44],[82,44],[82,90],[18,90]);line(g,[10,46],[50,14],[90,46]);line(g,[42,60],[58,60],[58,90],[42,90]);line(g,[23,54],[37,54],[37,70],[23,70]);line(g,[63,54],[77,54],[77,70],[63,70]);oval(g,50,35,6);});},
        fish(g){solid(g,()=>{line(g,[70,50],[94,28],[94,74]);line(g,[36,28],[52,10],[62,32]);oval(g,45,52,33,24);oval(g,26,46,5);oval(g,48,56,8,7);oval(g,62,46,6,6);oval(g,60,63,5,5);oval(g,10,24,4);oval(g,17,12,3);});},
        flower(g){solid(g,()=>{line(g,[47,50],[53,50],[53,94],[47,94]);oval(g,34,76,13,6,.5);oval(g,66,70,13,6,-.5);for(let i=0;i<8;i++){const a=i*Math.PI/4;oval(g,50+20*Math.cos(a),34+20*Math.sin(a),11,7,a);}oval(g,50,34,12);});},
        car(g){solid(g,()=>{line(g,[26,46],[36,24],[66,24],[78,46]);line(g,[33,44],[40,29],[50,29],[50,44]);line(g,[54,44],[54,29],[63,29],[71,44]);line(g,[8,46],[92,46],[92,70],[8,70]);oval(g,28,72,12);oval(g,72,72,12);oval(g,28,72,5);oval(g,72,72,5);oval(g,87,54,3,5);});},
        butterfly(g){solid(g,()=>{for(const k of [-1,1]){oval(g,50+k*22,32,20,17,k*.5);oval(g,50+k*18,66,15,14,-k*.5);oval(g,50+k*24,32,8);oval(g,50+k*19,66,6);}oval(g,50,50,5,28);oval(g,50,18,7);});},
        rocket(g){solid(g,()=>{line(g,[36,56],[18,80],[36,76]);line(g,[64,56],[82,80],[64,76]);line(g,[40,78],[50,97],[60,78]);line(g,[36,34],[64,34],[64,78],[36,78]);line(g,[36,34],[50,5],[64,34]);oval(g,50,48,8);line(g,[36,64],[64,64],[64,71],[36,71]);oval(g,14,22,5);oval(g,86,40,4);});},
        tree(g){solid(g,()=>{line(g,[44,82],[56,82],[56,96],[44,96]);line(g,[14,84],[86,84],[50,48]);line(g,[21,62],[79,62],[50,30]);line(g,[29,42],[71,42],[50,12]);oval(g,50,10,6);oval(g,38,76,5);oval(g,62,76,5);oval(g,50,56,5);oval(g,48,35,4);});},
        snowman(g){solid(g,()=>{oval(g,50,75,24,20);oval(g,50,45,17,15);oval(g,50,22,12,11);line(g,[38,14],[62,14],[58,2],[42,2]);oval(g,50,42,3);oval(g,50,51,3);line(g,[50,21],[50,26],[66,25]);oval(g,24,42,9,4,-.5);oval(g,76,42,9,4,.5);});},
        castle(g){solid(g,()=>{line(g,[26,44],[74,44],[74,92],[26,92]);line(g,[8,36],[28,36],[28,92],[8,92]);line(g,[72,36],[92,36],[92,92],[72,92]);line(g,[5,36],[18,10],[31,36]);line(g,[69,36],[82,10],[95,36]);line(g,[42,68],[58,68],[58,92],[42,92]);line(g,[40,44],[60,44],[60,26],[40,26]);line(g,[36,26],[50,6],[64,26]);oval(g,18,54,5,7);oval(g,82,54,5,7);oval(g,50,56,6,6);});}
    };
    const templateIds=Object.keys(templates);
    // Все краски светлее контура (сумма каналов больше 250), поэтому закрашенное можно перекрасить.
    const colors=['#d8432f','#f08a24','#f6cf3c','#58a847','#3f8fd2','#7a55b5','#ee8fb0','#8b5a35','#fbe3c8','#6d747a'];
    function outline(g,id,n){
        g.fillStyle='#fff';g.fillRect(0,0,n,n);g.save();g.scale(n/100,n/100);
        g.strokeStyle='#201a16';g.lineWidth=2.2;g.lineJoin=g.lineCap='round';templates[id]?.(g);g.restore();
    }
    /** Залить область: соседние пиксели, пока не встретится чёрный контур. Возвращает число пикселей. */
    function flood(px,n,x,y,[r,gr,b]){
        x|=0;y|=0;if(x<0||y<0||x>=n||y>=n)return 0;
        const dark=i=>px[i]+px[i+1]+px[i+2]<250,seen=new Uint8Array(n*n),stack=[y*n+x];
        if(dark((y*n+x)*4))return 0;
        let count=0;
        while(stack.length){
            const k=stack.pop();if(seen[k])continue;seen[k]=1;
            const i=k*4;if(dark(i))continue;
            px[i]=r;px[i+1]=gr;px[i+2]=b;px[i+3]=255;count++;
            const cx=k%n;if(cx)stack.push(k-1);if(cx<n-1)stack.push(k+1);if(k>=n)stack.push(k-n);if(k<n*(n-1))stack.push(k+n);
        }
        return count;
    }
    const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
    function paintArt(g,art,n=SIZE){
        outline(g,art.t,n);
        const img=g.getImageData(0,0,n,n);
        for(const [x,y,c] of art.f||[])flood(img.data,n,x*n/100,y*n/100,rgb(colors[c]||colors[0]));
        g.putImageData(img,0,0);
    }

    // ---------- окно ----------
    let box=null,cleanup=null,onClose=null;
    function css(){
        if(document.getElementById('culture-css'))return;
        const s=document.createElement('style');s.id='culture-css';s.textContent=`
#culture{border:0;padding:12px;border-radius:24px;background:#fbfaf3;color:#24302a;width:min(560px,96vw);max-height:94dvh;box-sizing:border-box;overflow:auto;font:700 16px var(--ui-font,system-ui);touch-action:manipulation}
#culture::backdrop{background:#120e14b8}
#culture.dark{background:#17121a;color:#fff;width:min(960px,98vw)}
#culture.low{position:fixed;inset:auto 0 max(10px,env(safe-area-inset-bottom)) 0;margin:0 auto;z-index:30;box-shadow:0 8px 28px #0006}
#culture .cu-top{display:flex;align-items:center;gap:8px;min-height:48px;margin-bottom:8px}
#culture .cu-top>img{width:44px;height:44px;object-fit:contain}
#culture .cu-mid{flex:1;display:flex;gap:6px;align-items:center;justify-content:center;min-width:0}
#culture .cu-x{width:52px;height:52px;flex:none;border:0;border-radius:50%;background:#ece6d6;color:#24302a;font:700 26px/1 system-ui;padding:0}
#culture button{cursor:pointer}
#culture .cu-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
#culture .cu-tiles .ui-tile{width:auto;min-width:0}
#culture .cu-next{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:12px;opacity:.75}
#culture .cu-next img{width:40px;height:40px;object-fit:contain}
#culture video{display:block;width:100%;max-height:66dvh;background:#000;border-radius:12px}
#culture .cu-strip{display:flex;gap:8px;overflow-x:auto;margin-top:10px;padding-bottom:4px}
#culture .cu-strip button{position:relative;flex:0 0 92px;height:56px;border:3px solid #0000;border-radius:12px;padding:0;overflow:hidden;background:#332a38}
#culture .cu-strip button[aria-pressed=true]{border-color:#ffc445}
#culture .cu-strip img{width:100%;height:100%;object-fit:cover}
#culture .cu-strip [aria-disabled] img{filter:grayscale(1) brightness(.45)}
#culture .cu-strip svg{position:absolute;inset:0;margin:auto;width:26px;height:26px}
#culture .cu-moves{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
#culture .cu-moves button{aspect-ratio:1;border:0;border-radius:20px;background:var(--c);padding:10px;min-width:0;min-height:0;box-sizing:border-box;transition:transform .12s,filter .12s;max-height:120px;width:100%}
#culture .cu-moves img{width:100%;height:100%;object-fit:contain;pointer-events:none}
#culture .cu-moves button.on{transform:scale(1.1);filter:brightness(1.25);box-shadow:0 0 0 5px #ffc445}
#culture .cu-moves:not(.mine) button:not(.on){filter:saturate(.35) opacity(.6)}
#culture .cu-turn{width:58px;height:58px;margin:0 auto 8px;border-radius:50%;background:#e9e5d8;display:grid;place-items:center}
#culture .cu-turn img{width:42px;height:42px;object-fit:contain;pointer-events:none}
#culture .cu-turn.mine{background:#ffc445;box-shadow:0 0 0 5px #ffc44566;animation:cu-turn .8s ease-in-out infinite alternate}
#culture .cu-turn.no{animation:cu-no .35s}
@keyframes cu-turn{to{transform:scale(1.14)}}@keyframes cu-no{25%{transform:translateX(-9px)}75%{transform:translateX(9px)}}
#culture .cu-dots i{width:15px;height:15px;border-radius:50%;background:#d9d3c2}#culture .cu-dots i.on{background:#2f7a52}
#culture canvas.cu-art{display:block;width:min(100%,58dvh);aspect-ratio:1;margin:0 auto;border-radius:16px;border:2px solid #dcd5c3;box-sizing:border-box;touch-action:none}
#culture .cu-paints{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:10px auto 0;max-width:420px}
#culture .cu-paints button{height:46px;border-radius:14px;border:3px solid #fff;background:var(--c);box-shadow:0 1px 4px #0005}
#culture .cu-paints button[aria-pressed=true]{outline:4px solid #24302a;transform:scale(1.06)}
#culture .cu-go{width:64px;height:52px;border:0;border-radius:18px;background:#2f7a52;padding:8px}#culture .cu-go svg{width:100%;height:100%}
#culture .cu-go[disabled]{background:#c9cfc4}
#culture .cu-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;max-width:min(100%,72dvh);margin:0 auto}
#culture .cu-cards button{aspect-ratio:1;border:0;border-radius:16px;background:#a03a32;padding:8px;width:100%;min-width:0;min-height:0;box-sizing:border-box}
#culture .cu-cards button img{width:100%;height:100%;object-fit:contain;visibility:hidden;pointer-events:none}
#culture .cu-cards button.up{background:#fff;box-shadow:inset 0 0 0 3px #dcd5c3}#culture .cu-cards button.up img{visibility:visible}
#culture .cu-cards button.ok{background:#dff0dc;box-shadow:inset 0 0 0 3px #58a847}
#culture .cu-win{display:flex;flex-direction:column;align-items:center;gap:14px;padding:18px 0 10px}
#culture .cu-win>img{width:120px;height:120px;object-fit:contain;animation:cu-in .5s ease-out}
#culture .cu-win span{display:flex;align-items:center;gap:6px;font-size:30px}#culture .cu-win span img{width:40px;height:40px}
#culture.low .cu-win{flex-direction:row;justify-content:center;padding:4px 0}#culture.low .cu-win>img{width:84px;height:84px}
@keyframes cu-in{0%{transform:scale(.3)}70%{transform:scale(1.15)}}
@media(max-height:480px){#culture canvas.cu-art{width:52dvh}#culture .cu-paints{grid-template-columns:repeat(10,1fr);max-width:none}#culture .cu-paints button{height:40px}}
@media(prefers-reduced-motion:reduce){#culture *{animation:none!important;transition:none!important}}`;
        document.head.append(s);
    }
    const el=(tag,cls='',html='')=>{const e=document.createElement(tag);e.className=cls;e.innerHTML=html;if(tag==='button')e.type='button';return e;};
    const CHECK='<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="m4 13 5 5L20 6"/></svg>';
    const LOCK='<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="#fff"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="#fff" stroke-width="2.2"/></svg>';
    const say=t=>(globalThis.ukTr||String)(t);
    const sound=(f,len=.32,vol=.07)=>globalThis.GameAudio?.burst?.(f,f*.995,len,vol,{type:'triangle',attack:.01});
    function close(){
        if(!box)return;
        const b=box,end=onClose;box=null;onClose=null;cleanup?.();cleanup=null;
        if(b.open)b.close();b.remove();end?.();
    }
    // low: полоска снизу, мир (и сцена) видны; иначе обычное окно.
    function frame(id,{dark=false,low=false,closed=null}={}){
        close();css();
        box=el('dialog',(dark?'dark ':'')+(low?'low':''));box.id='culture';box.setAttribute('aria-label',say(names[id]||'Дом культуры'));onClose=closed;
        const top=el('div','cu-top'),mid=el('div','cu-mid'),x=el('button','cu-x','×');x.setAttribute('aria-label',say('Закрыть'));x.onclick=close;
        if(icons[id])top.append(Object.assign(new Image(),{src:icons[id],alt:''}));
        top.append(mid,x);const body=el('div','cu-body');box.append(top,body);
        box.addEventListener('cancel',e=>{e.preventDefault();close();});
        box.addEventListener('pointerdown',e=>e.stopPropagation());
        document.body.append(box);low?box.show():box.showModal();
        return {box,mid,body};
    }
    function won(body,id,again){
        const r=finish(id);
        [523,659,784,1047].forEach((f,i)=>setTimeout(()=>sound(f,.3,.06),i*110));
        const w=el('div','cu-win');w.append(Object.assign(new Image(),{src:r.cup?own('cup'):toy('stars'),alt:''}));
        if(r.coins)w.append(el('span','',`<img alt="" src="${toy('coins')}">+${r.coins}`));
        const go=el('button','cu-go',CHECK);go.setAttribute('aria-label',say('Готово'));go.onclick=()=>again?again():close();
        w.append(go);body.replaceChildren(w);
        return r;
    }

    /** Афиша: четыре занятия на сегодня и картинка завтрашнего представления. */
    function board(pick){
        const s=visit(),p=programme(),{mid,body}=frame('board');
        mid.append(Object.assign(new Image(),{src:p.show.icon,alt:'',width:52,height:52}));
        const row=el('div','cu-tiles');body.append(row);
        for(const id of ACTS){
            const o={img:id==='stage'?p.show.icon:icons[id],label:names[id],owned:!!s.done[id],onClick(){close();pick(id);}};
            row.append(globalThis.Tile?Tile.create(o):Object.assign(el('button','',names[id]),{onclick:o.onClick}));
        }
        const t=new Date();t.setDate(t.getDate()+1);
        const next=el('div','cu-next',`<img alt="" src="${toy('sleep')}"><b>→</b><img alt="" src="${programme(t).show.icon}">`);
        next.setAttribute('aria-label',say('Завтра'));body.append(next);
    }

    function cinema(closed){
        const s=visit(),open=episodes(s),{body}=frame('cinema',{dark:true,closed});
        const video=el('video');video.controls=true;video.playsInline=true;video.preload='metadata';
        const strip=el('div','cu-strip'),buttons=[];body.append(video,strip);
        let at=Math.min(open-1,s.seen);
        function show(n,play=true){
            at=n;video.poster=films[n].poster;video.src=films[n].src;
            buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===n));
            if(play)video.play?.()?.catch?.(()=>{});   // без нажатия браузер может не дать звук: останется кнопка ▶
        }
        if(films.length>1)films.forEach((f,i)=>{
            const locked=i>=open,b=el('button','',`<img alt="" loading="lazy" src="${f.poster}">`+(locked?LOCK:''));
            b.setAttribute('aria-label',say('Серия')+' '+(i+1));
            if(locked)b.setAttribute('aria-disabled','true');else b.onclick=()=>show(i);
            buttons.push(b);strip.append(b);
        });
        video.onended=()=>{
            const q=load();q.seen=Math.max(q.seen,at+1);store(q);
            video.removeAttribute('src');video.load();won(body,'cinema');
        };
        cleanup=()=>{video.pause();video.removeAttribute('src');video.load();};
        show(at);
    }

    const moves=[['wave','wave','#f0b429',392],['happy','cheer','#58a847',494],['laugh','laugh','#ee8fb0',587],['stretch','stars','#3f8fd2',698]];
    /** Повтори движения: артист показывает (lead), герой повторяет (hero), зал хлопает (cheer). */
    function stage({lead,hero,cheer,closed,random=Math.random}={}){
        visit();const {mid,body}=frame('stage',{low:true,closed}),row=el('div','cu-moves'),GOAL=5,timers=new Set();
        mid.classList.add('cu-dots');for(let i=0;i<GOAL;i++)mid.append(el('i'));
        // Чья очередь: ухо — смотри и слушай артиста, ладонь — теперь повторяй ты.
        const turn=el('div','cu-turn');turn.setAttribute('role','status');
        function whose(mine){
            row.classList.toggle('mine',mine);turn.classList.toggle('mine',mine);
            turn.innerHTML=`<img alt="" src="icons/pics/${mine?'hands':'ear'}.webp">`;turn.setAttribute('aria-label',say(mine?'Теперь ты':'Смотри и слушай'));
            if(mine)sound(880,.22,.05);
        }
        const later=(f,ms)=>{const t=setTimeout(()=>{timers.delete(t);f();},ms);timers.add(t);};
        cleanup=()=>timers.forEach(clearTimeout);
        let chain=[],step=0,listen=false;
        const buttons=moves.map(([id,pic,c],i)=>{
            const b=el('button','',`<img alt="" src="${toy(pic)}">`);b.style.setProperty('--c',c);b.dataset.move=id;b.onclick=()=>press(i);row.append(b);return b;
        });
        body.append(turn,row);
        function light(i){buttons[i].classList.add('on');sound(moves[i][3]);later(()=>buttons[i].classList.remove('on'),420);}
        function show(){listen=false;whose(false);step=0;chain.forEach((m,i)=>later(()=>{light(m);lead?.(moves[m][0]);},700+i*900));later(()=>{listen=true;whose(true);},700+chain.length*900);}
        function grow(){let n;do n=Math.floor(random()*moves.length);while(chain.length&&n===chain[chain.length-1]);chain.push(n);show();}
        function press(i){
            // Рано: ухо качнётся — сначала досмотри показ.
            if(!listen){turn.classList.remove('no');void turn.offsetWidth;turn.classList.add('no');return;}
            light(i);hero?.(moves[i][0]);
            if(chain[step]!==i){sound(170,.35,.06);cheer?.(false);show();return;}   // ошибка: показать ещё раз
            if(++step<chain.length)return;
            listen=false;row.classList.remove('mine');turn.classList.remove('mine');mid.children[chain.length-1].classList.add('on');cheer?.(true);
            if(chain.length>=GOAL)later(()=>won(body,'stage'),900);else later(grow,1100);
        }
        grow();
        return {get chain(){return chain.slice();},get listening(){return listen;}};
    }

    function club(closed){
        visit();const p=programme(),{mid,body}=frame('club',{closed}),art={t:p.template,f:[]};
        const c=el('canvas','cu-art');c.width=c.height=SIZE;const g=c.getContext('2d',{willReadFrequently:true});outline(g,art.t,SIZE);
        const go=el('button','cu-go',CHECK);go.disabled=true;go.setAttribute('aria-label',say('Повесить на выставку'));
        const back=el('button','cu-x','↶');back.setAttribute('aria-label',say('Отменить'));mid.append(back,go);
        const paints=el('div','cu-paints');let ink=0;
        colors.forEach((k,i)=>{const b=el('button');b.style.setProperty('--c',k);b.setAttribute('aria-label',say('Цвет')+' '+(i+1));b.setAttribute('aria-pressed',i===0);
            b.onclick=()=>{ink=i;[...paints.children].forEach((q,j)=>q.setAttribute('aria-pressed',j===i));};paints.append(b);});
        body.append(c,paints);
        const refresh=()=>{go.disabled=art.f.length<3;};
        c.onpointerdown=e=>{
            const r=c.getBoundingClientRect(),x=Math.round((e.clientX-r.left)/r.width*100),y=Math.round((e.clientY-r.top)/r.height*100);
            const img=g.getImageData(0,0,SIZE,SIZE);
            if(!flood(img.data,SIZE,x*SIZE/100,y*SIZE/100,rgb(colors[ink])))return;
            g.putImageData(img,0,0);if(art.f.length<60)art.f.push([x,y,ink]);sound(440+ink*40,.12,.04);refresh();
        };
        back.onclick=()=>{art.f.pop();paintArt(g,art);refresh();};
        go.onclick=()=>{const s=load();s.art=[...s.art,art].slice(-ART);store(s);const r=won(body,'club');if(!r.first)listeners.forEach(f=>f());};
    }

    function play(closed){
        visit();const p=programme(),{body}=frame('play',{closed}),deck=[...p.pairs,...p.pairs];
        for(let i=deck.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];}
        const grid=el('div','cu-cards');body.append(grid);
        let up=[],left=p.pairs.length,timer=0;cleanup=()=>clearTimeout(timer);
        const hide=()=>{clearTimeout(timer);up.forEach(b=>b.classList.remove('up'));up=[];};
        deck.forEach(name=>{
            const b=el('button','',`<img alt="" src="${toy(name)}">`);b.dataset.card=name;
            b.onclick=()=>{
                if(b.classList.contains('up'))return;
                if(up.length===2)hide();
                b.classList.add('up');sound(520,.1,.04);up.push(b);
                if(up.length<2)return;
                if(up[0].dataset.card===name){up.forEach(q=>q.classList.add('ok'));up=[];sound(784,.25,.05);if(!--left)timer=setTimeout(()=>won(body,'play'),600);}
                else timer=setTimeout(hide,1100);
            };
            grid.append(b);
        });
    }
    return {KEY,ACTS,icons,names,films,shows,templates:templateIds,colors,CUPS,CUP_EACH,ART,programme,load,visit,finish,cups,episodes,
        flood,outline,paintArt,onChange,board,cinema,stage,club,play,close,sound,get open(){return !!box;}};
})();
globalThis.CultureGames=CultureGames;
