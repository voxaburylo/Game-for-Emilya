'use strict';
// Мастерская у пенька (22.12.2026): зачем нужны брёвна. Раньше их можно было только продать
// по 4 ₵ или найти «чертежи» в меню стройки. Теперь у дома стоят пенёк, верстак и поленница:
//   срубил дерево → подобрал брёвна (они видны в поленнице) → коснулся значка → выбрал картинку
//   → житель стучит топором у пенька → готовая вещь сразу в руках, её остаётся поставить.
// Вещь попадает в подарки (gifts.js): ставится бесплатно, монет за неё не вернут, потерять нельзя.
// Пенёк, пила, молоток, топор — Poly Haven (CC0, models/CREDITS.md), кора и доски — furniture/tex.
//
// Часть без THREE (для тестов): WoodShop.recipes, WoodShop.make({earth,gifts,id}), WoodShop.stack(n).
const WoodShop=(()=>{
    // Одно дерево — три бревна, поэтому цены кратны трём: табурет — одно дерево, диван — пять.
    const recipes=Object.freeze([
        ['wooden_stool_01',3],['WoodenChair_01',3],['small_wooden_table_01',6],['painted_wooden_bench',6],
        ['wild_feeder',9],['Rockingchair_01',9],['pet_kennel',12],['wooden_bookshelf_worn',12],['painted_wooden_sofa',15]
    ].map(([id,logs])=>Object.freeze({id,logs})));
    const find=id=>recipes.find(r=>r.id===id);
    // Брёвна списываются и вещь появляется вместе: не хватило или не сохранилось — ничего не меняется.
    function make({earth,gifts,id}){
        const r=find(id);
        if(!r||!gifts||!earth.spendLogs(r.logs))return false;
        gifts.add(id);return true;
    }
    // Поленница горкой: ряды 5, 4, 3, 2, 1. Возвращает [сдвиг вбок, ряд] для каждого бревна.
    const STACK=15;
    function stack(n){
        const out=[];
        for(let row=0;row<5;row++)for(let i=0;i<5-row;i++)if(out.length<Math.min(n,STACK))out.push([i-(4-row)/2,row]);
        return out;
    }
    return {recipes,find,make,stack,STACK};
})();
globalThis.WoodShop=WoodShop;

function createWoodShop(THREE,scene,{earth,ground,wet=()=>false,clear=()=>true,own=()=>true,avoid=[],collision,home,garden,guide,react,message,hero,blocked=()=>false}){
    const KEY='riverside.walk.woodshop.v1',R=1.75,family=earth.family;
    const root=new THREE.Group();root.name='wood-shop';root.visible=false;scene.add(root);
    const cast=m=>{m.castShadow=m.receiveShadow=true;return m;};

    // ---------- где стоит ----------
    let spot=null,homeKey='',checked=0;
    const usable=(x,z)=>clear(x,z)&&!wet(x,z);
    const ring=(x,z)=>[[0,0],...Array.from({length:8},(_,k)=>[Math.cos(k*Math.PI/4)*R,Math.sin(k*Math.PI/4)*R])].map(([u,v])=>[x+u,z+v]);
    function fits(x,z,mine){
        const at=ring(x,z),y=ground(x,z);
        return at.every(([u,v])=>usable(u,v)&&(!mine||own(u,v))&&Math.abs(ground(u,v)-y)<.4)&&
            avoid.every(p=>Math.hypot(p.x-x,p.z-z)>p.r+R)&&collision.free(x,z,R);
    }
    function search(h){
        // Сначала своя земля, потом рядом с ней.
        for(const mine of [true,false])for(const r of [6,7.5,9,10.5,12,14,16.5])for(let i=0;i<16;i++){
            const a=.2+(i%2?1:-1)*Math.ceil(i/2)*Math.PI/8,x=h.x+Math.cos(a)*r,z=h.z+Math.sin(a)*r;
            if(fits(x,z,mine))return {x,z};
        }
        return null;
    }
    // Место запоминается: мастерская не прыгает от запуска к запуску. Построили на ней — переезжает.
    function settle(){
        const h=home?.();
        if(!h){spot=null;root.visible=false;return;}
        const key=Math.round(h.x)+','+Math.round(h.z);
        if(spot&&homeKey===key&&ring(spot.x,spot.z).every(([u,v])=>usable(u,v)))return;
        let next=null;
        if(homeKey!==key)try{
            const s=JSON.parse(localStorage.getItem(KEY)||'null');
            if(s?.home===key&&Number.isFinite(s.x)&&Number.isFinite(s.z)&&ring(s.x,s.z).every(([u,v])=>usable(u,v)))next={x:s.x,z:s.z};
        }catch{}
        homeKey=key;spot=null;   // своё старое место не мешает искать новое
        spot=next||search(h);
        if(!spot){root.visible=false;return;}
        try{localStorage.setItem(KEY,JSON.stringify({home:key,...spot}));}catch{}
        spot.yaw=Math.atan2(h.x-spot.x,h.z-spot.z);
        root.position.set(spot.x,ground(spot.x,spot.z),spot.z);root.rotation.y=spot.yaw;
        build();drawn=-1;root.updateMatrixWorld(true);
        // Каждая вещь стоит на своей высоте: земля у дома не идеально ровная.
        for(const o of [bench,pile,chop]){const p=world(o.position.x,o.position.z);o.position.y=ground(p.x,p.z)-root.position.y;}
    }
    const world=(x,z)=>{const c=Math.cos(spot.yaw),s=Math.sin(spot.yaw);return {x:spot.x+x*c+z*s,z:spot.z-x*s+z*c};};

    // ---------- вещи ----------
    const chop=new THREE.Group(),bench=new THREE.Group(),pile=new THREE.Group();
    chop.position.set(0,0,.35);bench.position.set(-1.05,0,-.6);pile.position.set(.95,0,-.62);
    root.add(chop,bench,pile);
    let logs=null,block=null,stuck=null,built=false,drawn=-1;
    function build(){
        if(built)return;built=true;
        const loader=new THREE.TextureLoader();
        const wood=(name,u,v)=>{
            const m=new THREE.MeshStandardMaterial({roughness:.95});
            for(const [slot,file] of [['map','Diffuse'],['normalMap','nor_gl']]){
                const t=loader.load('furniture/tex/'+name+'_'+file+'.jpg');t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(u,v);
                if(slot==='map')t.colorSpace=THREE.SRGBColorSpace;m[slot]=t;
            }
            return m;
        };
        const bark=wood('bark_brown_02',2,1),boards=wood('brown_planks_09',1,.5);
        // Спил: годовые кольца.
        const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
        g.fillStyle='#c79b66';g.fillRect(0,0,128,128);
        for(let r=62;r>2;r-=3.1){
            g.beginPath();
            for(let i=0;i<=40;i++){const a=i/40*Math.PI*2,k=r*(1+.035*Math.sin(a*3+r*.1)+.02*Math.sin(a*7));g[i?'lineTo':'moveTo'](64+Math.cos(a)*k,64+Math.sin(a)*k);}
            g.strokeStyle=r>57?'#5a3f28':'rgba(120,78,40,'+(.35+.25*Math.sin(r*2.3))+')';g.lineWidth=r>57?7:1.3;g.stroke();
        }
        const rings=new THREE.CanvasTexture(c);rings.colorSpace=THREE.SRGBColorSpace;
        const cut=new THREE.MeshStandardMaterial({map:rings,roughness:.9});
        for(const m of [bark,boards])globalThis.WorldWeather?.patchSnow?.(m);
        const log=new THREE.CylinderGeometry(.105,.112,.92,14);
        logs=cast(new THREE.InstancedMesh(log,[bark,cut,cut],WoodShop.STACK));
        logs.count=0;logs.frustumCulled=false;pile.add(logs);
        // Колышки по бокам держат поленницу.
        for(const x of [-.66,.66])for(const z of [-.3,.3]){const p=cast(new THREE.Mesh(new THREE.CylinderGeometry(.028,.034,.62,8),bark));p.position.set(x,.29,z);pile.add(p);}
        block=cast(new THREE.Mesh(new THREE.CylinderGeometry(.115,.125,.46,16),[bark,cut,cut]));block.visible=false;chop.add(block);
        // Верстак: толстые доски и ножки.
        const box=(w,h,d,x,y,z)=>{const m=cast(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),boards));m.position.set(x,y,z);bench.add(m);};
        for(let i=0;i<3;i++)box(1.3,.055,.19,0,.79,-.2+i*.2);
        for(const x of [-.55,.55]){for(const z of [-.2,.2])box(.08,.77,.08,x,.385,z);box(.06,.08,.4,x,.3,0);}
        box(1.1,.08,.05,0,.3,0);
        new THREE.GLTFLoader().load('models/wood-shop.glb?v=1',({scene:s})=>{
            const take=(name,to,place)=>{
                const o=s.getObjectByName(name);if(!o)return null;
                const w=new THREE.Group();w.add(o);o.traverse(m=>{if(m.isMesh)cast(m);});place(w);to.add(w);return w;
            };
            const stump=take('stump',chop,w=>w.scale.set(1,1.5,1));
            if(stump)top=.29*1.5;
            take('saw',bench,w=>{w.position.set(-.3,.835,.02);w.rotation.set(0,1.2,Math.PI/2);});
            take('hammer',bench,w=>{w.position.set(.2,.84,.12);w.rotation.set(Math.PI/2,0,.5);});
            stuck=take('axe',chop,w=>{w.position.set(.2,top+.6,.05);w.rotation.set(0,.6,Math.PI*.86);});
            drawn=-1;
        },undefined,e=>console.warn('wood-shop',e));
    }
    let top=.29;
    const pose=new THREE.Object3D();
    function drawPile(){
        const n=family.logs,key=n+(busy?'b':'');if(drawn===key||!logs)return;drawn=key;
        const list=WoodShop.stack(n);
        list.forEach(([side,row],i)=>{
            pose.position.set(side*.226,.11+row*.196,.03*Math.sin(i*2.4));pose.rotation.set(Math.PI/2,i*1.7,0);pose.updateMatrix();
            logs.setMatrixAt(i,pose.matrix);
        });
        logs.count=list.length;logs.instanceMatrix.needsUpdate=true;
        block.visible=busy;block.position.y=top+.22;
        if(stuck)stuck.visible=!busy;
    }
    collision.add((x0,z0,x1,z1,out)=>{
        if(!spot||spot.x+3<x0||spot.x-3>x1||spot.z+3<z0||spot.z-3>z1)return;
        const at=(o,shape)=>out.push({...world(o.position.x,o.position.z),...shape});
        at(chop,{r:.36});at(bench,{hw:.66,hd:.3,rot:spot.yaw});at(pile,{hw:.68,hd:.46,rot:spot.yaw});
    });

    // ---------- окно с картинками ----------
    const name=id=>globalThis.furnitureShop?.catalog?.find(c=>c.id===id)?.name||'Вещь из дерева';
    let dialog=null;
    function css(){
        if(document.getElementById('wood-shop-css'))return;
        const s=document.createElement('style');s.id='wood-shop-css';s.textContent=`
#wood-shop{width:min(470px,94vw);max-height:86dvh;box-sizing:border-box;border:0;border-radius:22px;background:#fffaf0;color:#263f34;padding:12px;overflow:auto}
#wood-shop::backdrop{background:#0006}
#wood-shop .ws-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}
#wood-shop .ws-head b{display:flex;align-items:center;gap:6px;font:800 26px/1 var(--ui-font,system-ui)}
#wood-shop .ws-head img{width:46px;height:46px;object-fit:contain}
#wood-shop .ws-head button{margin-left:auto;width:48px;height:48px;padding:0;border:0;border-radius:50%;background:#e9e2cf;color:#263f34;font:700 22px/1 system-ui;cursor:pointer}
#wood-shop .ws-list{display:flex;flex-wrap:wrap;justify-content:center;gap:12px 10px;padding:6px 0}
#wood-shop .ui-tile-price img{width:24px;height:24px}
#wood-shop .ws-more{display:flex;justify-content:center;margin-top:10px}
#wood-shop .ws-more button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:62px;padding:4px 18px;border:0;border-radius:18px;background:#2f7a52;color:#fff;font:800 26px/1 system-ui;cursor:pointer}
#wood-shop .ws-more img{width:46px;height:46px;object-fit:contain}
#wood-shop .ws-more.call button{animation:wood-call .45s 2}
@keyframes wood-call{50%{transform:scale(1.12)}}
@media(prefers-reduced-motion:reduce){#wood-shop .ws-more.call button{animation:none}}`;
        document.head.append(s);
    }
    const el=(tag,parent,o={})=>{const e=Object.assign(document.createElement(tag),o);parent?.append(e);return e;};
    const pic=(parent,src)=>el('img',parent,{src,alt:''});
    function open(){
        if(!globalThis.Tile||busy)return false;
        css();
        if(!dialog){dialog=el('dialog',document.body,{id:'wood-shop'});dialog.onclick=e=>{if(e.target===dialog)dialog.close();};}
        dialog.setAttribute('aria-label','Мастерская');dialog.replaceChildren();
        const head=el('div',dialog,{className:'ws-head'}),have=el('b',head);
        pic(have,'../ui/toys/logs.webp');have.append(String(family.logs));
        have.setAttribute('aria-label','Брёвна: '+family.logs);
        const close=el('button',head,{type:'button',textContent:'✕',onclick:()=>dialog.close()});close.setAttribute('aria-label','Закрыть');
        const list=el('div',dialog,{className:'ws-list'}),foot=el('div',dialog,{className:'ws-more'});
        for(const r of WoodShop.recipes){
            const tile=Tile.create({id:r.id,img:'icons/furniture/'+r.id+'.webp',label:name(r.id),locked:family.logs<r.logs,onClick:()=>{
                if(family.logs<r.logs){foot.classList.remove('call');void foot.offsetWidth;foot.classList.add('call');foot.scrollIntoView({block:'nearest'});return;}
                dialog.close();craft(r.id);
            }});
            const price=el('span',tile,{className:'ui-tile-price'});pic(price,'../ui/toys/logs.webp');price.append(String(r.logs));
            const say=name(r.id)+' · брёвна: '+r.logs;tile.title=say;tile.setAttribute('aria-label',say);
            list.append(tile);
        }
        // Где взять ещё: топор → дерево. Без топора ведёт в инструменты, с топором — стрелками к дереву.
        const more=el('button',foot,{type:'button',onclick:()=>{dialog.close();fetchWood();}});
        pic(more,'../ui/toys/axe.webp');more.append('→');pic(more,'../ui/toys/logs.webp');
        more.setAttribute('aria-label',family.tools.axe?'Показать дерево':'Купить топор');
        dialog.showModal();return true;
    }
    function nearestTree(){
        const p=hero();let best=null,far=Infinity;
        for(const [x,z,type] of trees()){
            const d=Math.hypot(x-p.x,z-p.z);
            if(d<far&&type.startsWith('forest_')&&earth.treeAt(x,z)&&earth.workable(x,z,x+','+z)){far=d;best={x,z};}
        }
        return best;
    }
    const trees=()=>earth.valleyTrees?.()||[];
    function fetchWood(){
        const pileNear=[...earth.piles.values()].sort((a,b)=>Math.hypot(a.x-hero().x,a.z-hero().z)-Math.hypot(b.x-hero().x,b.z-hero().z))[0];
        if(pileNear){guide?.({x:pileNear.x,z:pileNear.z},'../ui/toys/logs.webp',1.6);return;}
        if(!family.tools.axe){garden.showPage('tools');return;}
        const tree=nearestTree();
        if(tree)guide?.(tree,'../ui/toys/axe.webp',2.4);
        else message?.('Деревья растут в лесу за рекой.');
    }

    // ---------- дело ----------
    let busy=false,busyAt=0;
    function finish(id){
        busy=false;
        if(!WoodShop.make({earth,gifts:globalThis.WalkGifts,id})){message?.('Не хватает брёвен.');return;}
        react?.('smile');globalThis.Skills?.addXp?.('wood',4);globalThis.GameAudio?.cue?.('success');
        dispatchEvent(new CustomEvent('wood-craft',{detail:{id}}));
        const art='icons/furniture/'+id+'.webp';if(typeof festCheer==='function')festCheer(art);
        // Вещь сразу в руках — если рядом свой участок. Иначе ждёт в подарках («Задания»).
        const p=hero();
        if(own(p.x,p.z))setTimeout(()=>{if(!blocked()&&!document.querySelector('dialog[open]'))globalThis.furnitureShop?.pickGift(id);},1500);
    }
    function craft(id){
        if(busy)return;
        if(!spot){finish(id);return;}   // участка ещё нет — вещь ляжет в подарки
        const at=world(chop.position.x,chop.position.z);
        if(garden.craft({...at,done:()=>finish(id)})){busy=true;busyAt=Date.now();}
    }

    const LOG='<img alt="" src="../ui/toys/logs.webp" style="width:16px;height:16px;vertical-align:-3px"> ';
    const pin=document.createElement('button');pin.type='button';pin.hidden=true;document.body.append(pin);
    pin.onclick=open;
    function update(dt,active=true){
        if((checked-=dt)<=0){checked=2;settle();}
        if(!spot)return void(pin.hidden=true);
        const p=hero(),d=Math.hypot(p.x-spot.x,p.z-spot.z);
        root.visible=d<90;
        if(busy&&!garden.crafting&&Date.now()-busyAt>600)busy=false;   // ушёл, не доделав: брёвна целы
        if(root.visible)drawPile();
        pin.hidden=!(active&&!busy&&d<11&&globalThis.WorldPins);
        if(!pin.hidden)WorldPins.set(pin,{img:'icons/furniture/wooden_stool_01.webp',label:'Мастерская',soft:true,badge:LOG+family.logs,at:{x:spot.x,y:root.position.y+1.75,z:spot.z}});
    }
    return {update,open,craft,get spot(){return spot;},get busy(){return busy;}};
}
if(typeof module!=='undefined')module.exports={WoodShop,createWoodShop};
