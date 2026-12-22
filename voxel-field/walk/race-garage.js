'use strict';
// Гараж для гонок (19.12.2026, этап 3 плана автодрома). Добавляет в окно гаража (garage.js) четыре вкладки:
//   «Наборы»  — три картинки: грязь, кольцо, дрифт. Нажал — машина переоделась под этот режим.
//               Купленные детали ставятся бесплатно, недостающие докупаются одним нажатием (цена на картинке).
//   «Гонка»   — слики (лучшее сцепление на асфальте, плохо в грязи), дрифт-шины вместе с блокировкой
//               заднего привода (машина легко уходит в занос), облегчение 1–2 (разгон быстрее).
//   «Номер»   — гоночный номер-наклейка на обеих дверях и капоте (DecalGeometry из three.js, MIT).
//   «Машины»  — выбор своей машины: другая машина приезжает в гараж, эта встаёт на её место (street-cars.js swap).
// Физика: car-physics.js tuneOf (race, light). Сохранение: earth.family.cars[ключ] race, light, num, own (earth.js carTune).
// Цены и призы — GameBalance.race в prices.js.
(function(){
const bal=()=>globalThis.GameBalance?.race||{slick:80,drift_tyres:90,light:[0,60,120],num:15};
const nums=[1,2,3,4,5,6,7,8,9];
const palette=[0xf2f2ee,0x1d1f22,0x9aa2a8,0xc0221d,0xe0702a,0xf2c230,0x2f8a3c,0x2c5fb5,0x7cc6e6,0x7a3aa0,0xe86aa8,0x5a3a22];   // цвета garage.js   // цифры, которые малыш узнаёт
const kits=['bull','rack','snork','winch','rear','sliders','flares'];
// Наборы. kit: 1 — поставить, 0 — снять (лишний вес на кольце и в дрифте).
const sets={
    mud:{spring:-1,tyre:2,race:0,lift:1,drive:2,light:0,wing:0,kit:{snork:1}},
    ring:{spring:1,tyre:0,race:1,lift:-1,light:2,wing:1,kit:{bull:0,rack:0,snork:0,winch:0,rear:0,sliders:0,flares:0}},
    drift:{spring:0,tyre:0,race:2,lift:-1,light:1,wing:0,kit:{bull:0,rack:0,snork:0,winch:0,rear:0,sliders:0}},
};

// ---------- картинки (дети не читают) ----------
function slickArt(){
    return '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21" fill="#1c1c1c"/><circle cx="24" cy="24" r="19.5" fill="none" stroke="#444" stroke-width="1"/>'+
        '<path d="M9 14a18 18 0 0 1 8-6" stroke="#f2c230" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="24" cy="24" r="11" fill="#c9cdd1"/><circle cx="24" cy="24" r="3" fill="#666"/></svg>';
}
function driftArt(){
    // Шина, за ней дым, на диске — замок (блокировка заднего привода).
    return '<svg viewBox="0 0 48 48"><circle cx="9" cy="34" r="7" fill="#cfd3d6"/><circle cx="5" cy="26" r="5" fill="#e3e6e8"/><circle cx="14" cy="40" r="5" fill="#bfc4c8"/>'+
        '<circle cx="28" cy="24" r="18" fill="#222"/><circle cx="28" cy="24" r="10" fill="#c9cdd1"/>'+
        '<rect x="23" y="22" width="10" height="8" rx="2" fill="#f2c230" stroke="#6b4a06" stroke-width="1.3"/><path d="M25 22v-2.5a3 3 0 0 1 6 0V22" stroke="#6b4a06" stroke-width="1.8" fill="none"/></svg>';
}
function lightArt(n){
    // Гиря с перьями: 0 — тяжёлая гиря, 1 — гиря поменьше и перо, 2 — два пера.
    const kb=n===0?'<path d="M14 40h20l-3-18H17Z" fill="#55595d"/><path d="M19 22a5 5 0 0 1 10 0" stroke="#55595d" stroke-width="3" fill="none"/>':
        n===1?'<path d="M10 40h14l-2-12h-10Z" fill="#55595d"/><path d="M13.5 28a3.5 3.5 0 0 1 7 0" stroke="#55595d" stroke-width="2.4" fill="none"/>':'';
    const feather=(x,y,r)=>`<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 0c6-10 14-14 18-14-1 6-6 14-18 14Z" fill="#fff" stroke="#7aa3c9" stroke-width="1.4"/><path d="M0 0 14-11" stroke="#7aa3c9" stroke-width="1.2"/></g>`;
    return `<svg viewBox="0 0 48 48">${kb}${n>=1?feather(n===1?26:8,n===1?38:30,0):''}${n===2?feather(22,42,-12):''}</svg>`;
}
function numArt(n,on=true){
    const t=n?String(n):'';
    return `<svg viewBox="0 0 48 48"><rect x="4" y="9" width="40" height="30" rx="6" fill="#3f86d8"/><circle cx="24" cy="24" r="13" fill="#fff" stroke="#c4202a" stroke-width="2.5"/>`+
        (t?`<text x="24" y="${t.length>1?29:30.5}" font-size="${t.length>1?14:17}" text-anchor="middle" font-weight="900" font-family="system-ui,sans-serif" fill="#111">${t}</text>`:'')+
        (on?'':'')+'</svg>';
}
function setArt(k){
    const car='<path d="M5 31c1-5 5-8 10-8h4l5-7h11l4 7h3c3 0 4 2 4 5v5H5Z" fill="#7d8a94"/><path d="M24 17h10l3 6H21Z" fill="#cfe3ee"/>';
    if(k==='mud')return `<svg viewBox="0 0 50 48"><path d="M0 40c6-4 12-2 18-4s14 0 20-3 10 1 12 0v15H0Z" fill="#6b4a2b"/>${car}<circle cx="14" cy="37" r="6.5" fill="#222"/><circle cx="38" cy="37" r="6.5" fill="#222"/>`+
        '<circle cx="44" cy="20" r="2.6" fill="#7a5530"/><circle cx="47" cy="27" r="1.8" fill="#7a5530"/><path d="M33 20c1-4 1-7-1-10V6" stroke="#222" stroke-width="2.4" fill="none"/></svg>';
    if(k==='ring'){
        const sq=[];for(let i=0;i<4;i++)for(let j=0;j<3;j++)if((i+j)%2)sq.push(`<rect x="${26+i*5}" y="${2+j*5}" width="5" height="5" fill="#111"/>`);
        return `<svg viewBox="0 0 50 48"><path d="M0 41h50v7H0Z" fill="#4a4d50"/><path d="M4 44h8M20 44h8M36 44h8" stroke="#fff" stroke-width="1.6"/>`+
            `<path d="M25 2v20" stroke="#555" stroke-width="1.6"/><rect x="26" y="2" width="20" height="15" fill="#fff"/>${sq.join('')}`+
            car.replace('#7d8a94','#c4202a')+'<path d="M3 24h8v3H3z" fill="#222"/><circle cx="14" cy="37" r="5" fill="#222"/><circle cx="38" cy="37" r="5" fill="#222"/></svg>';
    }
    // дрифт: машина боком, за ней дым
    return `<svg viewBox="0 0 50 48"><path d="M0 42h50v6H0Z" fill="#4a4d50"/><circle cx="6" cy="33" r="6" fill="#d9dcde"/><circle cx="4" cy="24" r="4.5" fill="#e8eaeb"/><circle cx="11" cy="40" r="4.5" fill="#c9cdd0"/>`+
        `<g transform="rotate(-14 28 30)">${car.replace('#7d8a94','#2c5fb5')}<circle cx="14" cy="37" r="5" fill="#222"/><circle cx="38" cy="37" r="5" fill="#222"/></g>`+
        '<path d="M14 45c8-3 18-3 30-1" stroke="#222" stroke-width="1.6" fill="none" stroke-dasharray="3 2"/></svg>';
}
// Силуэт своей машины в её цвете (вкладка «Машины»).
const defaultPaint={hatchback:0x22252a,Hybrid:0xd9dadc,suv:0x6d7f8c,niva:0xb3ad92,canyon:0xcfcdc8,raptor:0x3c5a7a,zhiguli:0xb9b3a4,muscle:0xb84a16,coupe:0x145c43,supercar:0xd9a400};
function carArt(model,paint){
    const col='#'+(paint??defaultPaint[model]??0x888888).toString(16).padStart(6,'0');
    const body={
        hatchback:'M5 33c0-4 3-7 7-7h3l6-8h13l7 8c3 0 5 2 5 5v5H5Z',
        Hybrid:'M3 33c0-4 3-6 7-6h4l8-8h11l9 8h3c2 0 4 2 4 4v5H3Z',
        suv:'M4 33v-6c0-2 2-4 4-4h3l4-8h22l5 8c3 0 4 2 4 4v6H4Z',
        niva:'M6 33v-6c0-2 1-3 3-3h3l4-8h18l3 8h3c2 0 3 2 3 3v6H6Z',
        canyon:'M2 33v-6c0-2 2-3 4-3h12l4-8h11l3 8h11c2 0 3 2 3 3v6H2Z',
        raptor:'M2 32v-6c0-2 2-3 4-3h12l4-8h12l3 8h10c3 0 4 2 4 4v5H2Z',
        zhiguli:'M4 33v-5c0-2 1-3 3-3h7l5-8h14l4 8h6c2 0 3 2 3 3v5H4Z',
        muscle:'M2 33v-5c0-2 2-4 5-4h12l6-6h9l8 6h3c2 0 3 2 3 4v5H2Z',
        coupe:'M3 33c0-5 3-7 9-8l7-7h11l11 7c5 1 6 3 6 8H3Z',
        supercar:'M2 33c0-5 5-6 13-9l6-4h9l9 5c7 1 8 3 8 8H2Z',
    }[model]||'M5 33c0-4 3-7 7-7h3l6-8h13l7 8c3 0 5 2 5 5v5H5Z';
    const big=['suv','niva','canyon','raptor'].includes(model),r=big?6:5;
    return `<svg viewBox="0 0 50 48"><path d="${body}" fill="${col}" stroke="#0006" stroke-width="1"/><path d="M${big?17:19} ${big?23:26}l${big?3:4}-${big?6:6}h9l${big?3:4} ${big?6:6}Z" fill="#cfe3ee" opacity=".9"/>`+
        `<circle cx="13" cy="${big?35:35}" r="${r}" fill="#222"/><circle cx="13" cy="35" r="${r*.45}" fill="#aaa"/><circle cx="38" cy="35" r="${r}" fill="#222"/><circle cx="38" cy="35" r="${r*.45}" fill="#aaa"/></svg>`;
}
const flagSvg=setArt('ring').replace(/<path d="M5 31[^]*$/,'</svg>');
function modelOf(key){
    const m=/^offroad-(\d)$/.exec(key);if(m)return ['niva','raptor','canyon','zhiguli','muscle','coupe','supercar'][+m[1]];
    if(key.startsWith('urban-east'))return 'Hybrid';
    const i=+key.slice(-1);return i===2?'Hybrid':i===3?'suv':'hatchback';
}

// ---------- что уже куплено ----------
// r.own: ['tyre:2','lift:-1','kit:snork','wing:1','race:1','light:2','num:7', …] — поставить снова бесплатно.
// Уровни: купил третий мотор — второй и первый уже твои. Поставил слабее — вернуть сильный можно бесплатно.
const levels=['light','engine','brake','drive'];
function owns(r,what){
    if(!what||!r)return false;
    const [k,v]=what.split(':');
    if((k==='race'||k==='light'||k==='tyre'||k==='lift')&&(v==='0'||v==='-'))return true;
    const own=r.own||[];
    if(levels.includes(k))return own.some(s=>s.startsWith(k+':')&&+s.slice(k.length+1)>=+v);
    return own.includes(k+':'+v);
}
function remember(r,c){
    const own=new Set(r.own||[]);
    if(r.engine)own.add('engine:'+r.engine);
    if(r.brake)own.add('brake:'+r.brake);
    // Заводской полный привод внедорожника тоже свой: снял — вернул бесплатно.
    if(r.drive!==undefined)own.add('drive:'+Math.max(r.drive,c&&carSpec(c).awd?1:0));
    if(r.tyre)own.add('tyre:'+r.tyre);
    if(r.lift)own.add('lift:'+r.lift);
    if(r.race)own.add('race:'+r.race);
    if(r.light)own.add('light:'+r.light);
    if(r.num)own.add('num:'+r.num);
    if(r.wing)own.add('wing:1');
    for(const k of kits)if(r[k])own.add('kit:'+k);
    if(own.size!==(r.own||[]).length)r.own=[...own].slice(-256);
}

// ---------- наборы ----------
// Что поменять и сколько стоят недостающие детали.
function plan(r,c,set,prices){
    const s=sets[set],out=[];let cost=0;
    const add=(what,price,apply)=>{const p=owns(r,what)?0:price;cost+=p;out.push(apply);};
    out.push(x=>{if(s.spring)x.spring=s.spring;else delete x.spring;});
    if(s.race){add('race:'+s.race,s.race===1?bal().slick:bal().drift_tyres,x=>{x.race=s.race;delete x.tyre;});}
    else{add('tyre:'+s.tyre,s.tyre?prices.tyre[s.tyre]:0,x=>{delete x.race;if(s.tyre)x.tyre=s.tyre;else delete x.tyre;});}
    add('lift:'+s.lift,s.lift?prices.lift[s.lift]:0,x=>{if(s.lift)x.lift=s.lift;else delete x.lift;});
    add('light:'+s.light,bal().light[s.light]||0,x=>{if(s.light)x.light=s.light;else delete x.light;});
    // Крыло и обвес набора встают на место прежней детали, как при покупке по одной: иначе оплаченное не видно.
    const seat=(x,k)=>globalThis.CarStyle?.yield?.(x,k,c.model);
    if(s.wing)add('wing:1',prices.wing,x=>{if(x.airfoil){x.own=[...new Set([...(x.own||[]),'airfoil:'+x.airfoil])];delete x.airfoil;}x.wing=true;seat(x,'wing');});else out.push(x=>{delete x.wing;});
    for(const [k,on] of Object.entries(s.kit))
        if(on)add('kit:'+k,prices[k],x=>{x[k]=true;seat(x,k);});else out.push(x=>{delete x[k];});
    if(s.drive){
        // Привод — доплата до уровня выше, как во вкладке «Привод».
        const def=carSpec(c).awd?1:0,now=r.drive??def;
        if(now<s.drive){if(!owns(r,'drive:'+s.drive))cost+=prices.drive[s.drive]-prices.drive[now];out.push(x=>{x.drive=s.drive;});}
    }
    return {cost,apply:x=>out.forEach(f=>f(x))};
}
function wearing(r,set){
    const s=sets[set];
    return (r.spring||0)===s.spring&&(r.race||0)===s.race&&(s.race||(r.tyre||0)===s.tyre)&&(r.lift||0)===s.lift&&(r.light||0)===s.light&&!!r.wing===!!s.wing&&
        Object.entries(s.kit).every(([k,on])=>!!r[k]===!!on);
}

// ---------- гоночный номер: наклейки на дверях и капоте ----------
const numTex=new Map();
function numberTexture(n){
    if(numTex.has(n))return numTex.get(n);
    const cv=document.createElement('canvas');cv.width=cv.height=256;
    const x=cv.getContext('2d');
    x.beginPath();x.arc(128,128,118,0,Math.PI*2);x.fillStyle='#fbfbf7';x.fill();
    x.lineWidth=14;x.strokeStyle='#c4202a';x.stroke();
    x.fillStyle='#111';x.font=`900 ${n>9?128:156}px system-ui,Arial,sans-serif`;x.textAlign='center';x.textBaseline='middle';
    x.fillText(String(n),128,136);
    const t=new THREE.CanvasTexture(cv);t.anisotropy=4;
    if('colorSpace' in t)t.colorSpace=THREE.SRGBColorSpace;
    numTex.set(n,t);return t;
}
function numberDecals(c,look,r){
    const want=r.num||0;
    if((look.num?.n||0)===want)return;
    if(look.num){for(const m of look.num.meshes){m.parent?.remove(m);m.geometry.dispose();}look.num=null;}
    if(!want||!THREE.DecalGeometry)return;
    const G=globalThis.carGarage;if(!G?.shape)return;
    const names=G.bodyNames||[];
    const bodies=[];c.mesh.traverse(o=>{if(o.isMesh&&!o.userData.kit&&names.includes(o.material?.name))bodies.push(o);});
    if(!bodies.length)return;
    if(!look.shape){look.shape=G.shape(c);look.shapeRise=look.rise||0;}
    const S=look.shape,dy=(look.rise||0)-look.shapeRise;
    c.mesh.updateMatrixWorld(true);
    const inv=new THREE.Matrix4().copy(c.mesh.matrixWorld).invert();
    const q=new THREE.Quaternion();c.mesh.getWorldQuaternion(q);
    const mat=new THREE.MeshStandardMaterial({map:numberTexture(want),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,roughness:.45});
    // Двери: середина салона по длине, чуть ниже окон. Капот: над серединой капота, смотрит вниз.
    // Середина двери: по высоте между низом бампера и капотом, ниже стёкол.
    const u=(S.ur0+S.ur1)/2+.15,y0=Math.max(S.yLo+.22,(S.yLo+S.hoodY)/2+.04),y=y0+dy,size=Math.min(.46,(S.hoodY-S.yLo)*.72);
    const spots=[];
    for(const s of [-1,1])spots.push({p:S.at(s*(S.side(u,y0)+.05),y,u),rot:new THREE.Euler(0,s*Math.PI/2,0),size:new THREE.Vector3(size,size,.5)});
    spots.push({p:S.at(0,S.hoodY+.15+dy,(S.U+S.cowl)/2),rot:new THREE.Euler(-Math.PI/2,S.f<0?Math.PI:0,0,'YXZ'),size:new THREE.Vector3(.55,.55,.5)});
    const meshes=[];
    for(const sp of spots){
        const pos=sp.p.clone().applyMatrix4(c.mesh.matrixWorld);
        const lq=new THREE.Quaternion().setFromEuler(sp.rot),wq=q.clone().multiply(lq);
        const e=new THREE.Euler().setFromQuaternion(wq);
        for(const b of bodies){
            const g=new THREE.DecalGeometry(b,pos,e,sp.size);
            if(!g.attributes.position?.count){g.dispose();continue;}
            g.applyMatrix4(inv);
            const m=new THREE.Mesh(g,mat);m.userData.kit='num';m.renderOrder=3;
            c.mesh.add(m);meshes.push(m);
        }
    }
    look.num={n:want,meshes};
}

// ---------- вкладки ----------
const shake=b=>{b.classList.remove('gu-short');void b.offsetWidth;b.classList.add('gu-short');};
const sep='<i style="width:2px;align-self:stretch;background:#dfe3d6;margin:0 4px"></i>';
const plugin={
    owns,
    handles:k=>['set','race','light','num','car'].includes(k),
    dress(c,look,r){if(!c.farm){remember(r,c);numberDecals(c,look,r);}},
    tabs:{
        sets:{icon:flagSvg,pic:'set-ring',name:'Наборы',render(body,g){
            body.innerHTML=Object.keys(sets).map(k=>{const p=plan(g.r,g.car,k,g.prices);return g.big(g.pic('set-'+k,setArt(k)),wearing(g.r,k),p.cost,'set:'+k);}).join('');
        }},
        race:{icon:slickArt(),pic:'race-2',name:'Гонка',render(body,g){
            const r=g.r,b=bal();
            // Облегчение: снимок машины сбоку и значок-гиря/перо в углу.
            // Слики и дрифт-шины на снимке колеса выглядят как обычные — значок в углу показывает, чем они другие.
            const tyrePic=(id,art)=>g.hasPics()&&g.hasPic?.(g.car.model,id)!==false?g.pic(id)+`<span class="gu-badge">${art}</span>`:art;
            const light=n=>g.hasPics()&&g.hasPic?.(g.car.model,'lift-0')!==false?g.pic('lift-0')+`<span class="gu-badge">${lightArt(n)}</span>`:lightArt(n);
            body.innerHTML=g.big(g.pic('tyre-0',`<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" fill="#262626"/><circle cx="24" cy="24" r="11" fill="#c9cdd1"/><circle cx="24" cy="24" r="3" fill="#666"/></svg>`),!r.race,0,'race:0')+
                g.big(tyrePic('race-1',slickArt()),r.race===1,b.slick,'race:1')+g.big(tyrePic('race-2',driftArt()),r.race===2,b.drift_tyres,'race:2')+sep+
                [0,1,2].map(n=>g.big(light(n),(r.light||0)===n,n>(r.light||0)?b.light[n]-b.light[r.light||0]:0,'light:'+n)).join('');
        }},
        num:{icon:numArt(7),pic:'num-7',name:'Номер',render(body,g){
            const cls=g.hasPics()?'gu-sm':'gu-num';
            body.innerHTML=g.big(g.pic('num-0',numArt(0)),!g.r.num,0,'num:0',cls)+nums.map(n=>g.big(g.pic('num-'+n,numArt(n)),g.r.num===n,bal().num,'num:'+n,cls)).join('');
        }},
        cars:{icon:carArt('niva',0xc4202a).replace('<svg ','<svg style="transform:scale(1.1)" '),pic:'base',name:'Мои машины',render(body,g){
            const list=Object.keys(g.earth.family.cars||{});
            // Снимок своей машины в её цвете (если цвет из палитры гаража).
            const look=k=>{const m=modelOf(k),p=g.earth.family.cars[k].paint,id=palette.includes(p)?'paint-'+p.toString(16).padStart(6,'0'):'base';
                return g.hasPic?.(m,id)??g.hasPics()?g.thumb(m,id):carArt(m,p);};   // снимок той машины, если он снят
            body.innerHTML=list.map(k=>g.big(look(k),k===g.car.key,0,'car:'+k,waiting===k?'gu-spin':'')).join('');
        }},
    },
    pick(b,k,v,g){
        const r=g.r,c=g.car;
        if(k==='set'){
            if(wearing(r,v))return;
            const p=plan(r,c,v,g.prices);
            if(p.cost&&!g.charge(b,p.cost))return;   // примерка: платит галочка в окне гаража
            p.apply(r);return g.apply();
        }
        if(k==='race'||k==='light'||k==='num'){
            const n=+v,now=r[k]||0;if(n===now)return;
            const b0=bal();
            const price=owns(r,k+':'+v)?0:k==='race'?(n===1?b0.slick:b0.drift_tyres):k==='light'?b0.light[n]-b0.light[now]:b0.num;
            if(price>0&&!g.charge(b,price))return;
            if(n)r[k]=n;else delete r[k];
            if(k==='race'&&n)delete r.tyre;   // гоночные шины вместо обычных
            return g.apply();
        }
        if(k==='car'){
            if(v===c.key||typeof globalThis.carSwap!=='function')return;
            const done=globalThis.carSwap(v);
            if(done==='wait'){waiting=v;g.render();wait(g);return;}
            if(!done)return shake(b);
            waiting=null;g.render();
        }
    },
};
let waiting=null,tries=0;
function wait(g){
    // Внедорожник ещё грузится: смотрим раз в полсекунды, пересел ли житель.
    tries=0;
    const tick=()=>{
        const now=globalThis.carGarage?.current;
        if(!waiting)return;
        if(now?.key===waiting||++tries>30){waiting=null;g.render();return;}
        setTimeout(tick,500);
    };
    setTimeout(tick,500);
}
(globalThis.garagePlugins??=[]).push(plugin);
// Номера помельче, чтобы ряд не закрывал машину.
if(typeof document!=='undefined'){const css=document.createElement('style');
    css.textContent='#garage-ui .gu-big.gu-num{min-width:62px;width:62px;height:62px;padding:2px}#garage-ui .gu-big.gu-num svg{width:44px;height:44px}#garage-ui .gu-body:has(.gu-num){gap:20px 6px}';
    document.head.append(css);}
globalThis.raceGarage={sets,plan,owns,remember,wearing,modelOf,prize:place=>(bal().prize||[90,60,40,25])[place-1]||0};
})();
