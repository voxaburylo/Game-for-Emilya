'use strict';

// Ферма: курятник, забор с калиткой и куры.
// Курятник, забор и калитка собраны из досок с текстурами Poly Haven (CC0), под стиль дома.
// Куры — четыре породы, готовые модели со Sketchfab (CC BY), авторы в models/CREDITS.md.
//
// Правила:
//  - курятник стоит 150 ₵ и сразу приносит 3 курицы и мешок зерна на сутки;
//  - забор ставится по краям клеток, как стены (3 ₵ за метр), калитка — 10 ₵;
//  - игра ищет замкнутый загон вокруг курятника: заборы, калитки и стены дома считаются;
//  - без загона куры уходят всё дальше и через 3 минуты убегают в лес,
//    над курятником висит ⚠; убежавшую курицу ловят касанием, и она идёт за тобой;
//  - в загоне сытые куры несут по яйцу раз в 3 минуты; голодные не несутся;
//  - кормить раз в сутки: одна пшеница с огорода.
const farmPrices=Object.freeze({coop:150,gate:10});
// Виды забора. Новый вид (например, низкую каменную стенку у огорода) добавляют сюда:
// build получает помощников {timber,nails,merge,tex,looks} и возвращает {geometry,material}
// одного пролёта длиной 1 м вдоль оси X (столбы на x = ±0.5, низ на y = 0).
// Любой вид закрывает загон для кур и не пропускает героя.
const postDepth=.32;            // столбы уходят в землю, чтобы на склоне не висеть
const fenceStyles={
    wood:{name:'Забор',price:3,art:'farm-fence-wood',build:({timber,nails,merge,looks})=>({material:looks.weathered,geometry:merge([
        // Порядок деталей (два столба, три жерди) не менять: по нему лежат сохранённые обломки.
        timber.post(-.5,.1,1.03,2),timber.post(.5,.1,1.03,2),
        ...[.3,.62,.94].map((y,i)=>timber(.998,.11,.028,0,y,.064,{row:[1,4,6][i],shift:i*.37,shade:.94+i*.05})),
        ...[.3,.62,.94].flatMap(y=>[-.475,.475].flatMap(x=>[nails(x,y+.026,.081),nails(x,y-.026,.081)]))])})},
    // Жердевой забор из грубых столбов и жердей — модель «Wood Fence» (Unec, Sketchfab), fence-rustic.js.
    rustic:{name:'Жердевой забор',price:4,art:'farm-fence-rustic',build:({tex})=>{
        const g=new THREE.BufferGeometry(),raw=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
        const position=new Float32Array(raw(rusticFenceMesh.position));
        // Столбы модели кончались ровно на земле и на склоне висели: опускаем их концы в землю.
        for(let i=1;i<position.length;i+=3)if(position[i]<.01)position[i]=-postDepth;
        const uv=new Float32Array(raw(rusticFenceMesh.uv));for(let i=1;i<uv.length;i+=2)uv[i]=1-uv[i];
        g.setAttribute('position',new THREE.BufferAttribute(position,3));
        g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(raw(rusticFenceMesh.normal)),3));
        g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
        g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw(rusticFenceMesh.index)),1));
        return {material:new THREE.MeshLambertMaterial({map:tex('models/fence-rustic.webp'),side:THREE.DoubleSide}),geometry:g};}},
};
const fencePrice=f=>f?.gate?farmPrices.gate:(fenceStyles[f?.style]||fenceStyles.wood).price;
const farmRules=Object.freeze({hens:3,layMinutes:3,feedHours:24,wanderMinutes:3,eggCap:12,catchDistance:4});

function createFarm(THREE,scene,{earth,ground,message,closeCatalog,openCatalog}){
    const storage='riverside.walk.farm.v1',root=new THREE.Group();root.name='farm';scene.add(root);
    const fences=new Map();         // key как у стен: 'x:5,7' → {x,z,axis,gate}
    const wrecks=new Map();         // сломанный техникой забор лежит на земле: key → {…забор, side (куда упал), jit, t0}
    let coops=[],hens=[];           // курятники и куры
    let mode=null,plan=null,pressed=null,dirtyAt=0;
    const now=()=>Date.now();

    // ---------- сохранение ----------
    function save(){
        try{localStorage.setItem(storage,JSON.stringify({coops,fences:[...fences.values()],wrecks:[...wrecks.values()].map(({t0,sim,...w})=>w),
            hens:hens.map(h=>({coop:h.coop,x:+h.x.toFixed(2),z:+h.z.toFixed(2),state:h.state,loose:Math.round(h.loose),tint:h.tint}))}));return true;}
        catch{return false;}
    }
    function load(){
        let data=null;try{data=JSON.parse(localStorage.getItem(storage));}catch{}
        const int=Number.isSafeInteger;
        for(const c of data?.coops||[])if(int(c.x)&&int(c.z))coops.push({x:c.x,z:c.z,yaw:(c.yaw|0)&3,fedAt:+c.fedAt||0,lastLay:+c.lastLay||now(),eggs:Math.max(0,Math.min(farmRules.eggCap,c.eggs|0))});
        for(const f of data?.fences||[])if(int(f.x)&&int(f.z)&&(f.axis==='x'||f.axis==='z'))fences.set(wallKey(f.x,f.z,f.axis),{x:f.x,z:f.z,axis:f.axis,gate:!!f.gate,style:Object.hasOwn(fenceStyles,f.style)?f.style:'wood'});
        for(const w of data?.wrecks||[])if(int(w.x)&&int(w.z)&&(w.axis==='x'||w.axis==='z')&&!fences.has(wallKey(w.x,w.z,w.axis)))
            wrecks.set(wallKey(w.x,w.z,w.axis),{x:w.x,z:w.z,axis:w.axis,gate:!!w.gate,style:Object.hasOwn(fenceStyles,w.style)?w.style:'wood',side:w.side<0?-1:1,jit:+w.jit||0,t0:0,pieces:okPieces(w.pieces)});
        for(const h of data?.hens||[]){
            if(!coops[h.coop]||!Number.isFinite(h.x)||!Number.isFinite(h.z))continue;
            hens.push(makeHen(h.coop,h.x,h.z,['home','loose','gone','follow'].includes(h.state)?h.state:'loose',h.tint|0,+h.loose||0));
        }
    }

    // ---------- деньги ----------
    function pay(cost){
        const family=earth.family;
        if(family.coins<cost){message('Не хватает ₵ '+(cost-family.coins)+'.');return false;}
        family.coins-=cost;earth.touch();return true;
    }
    function refund(amount){earth.family.coins+=amount;earth.touch();}

    // ---------- модели ----------
    // Курятник, забор и калитка собраны из досок прямо здесь, с фото-текстурами дерева
    // Poly Haven (CC0), как мебель и стены дома. Готовые модели Quaternius по стилю
    // оказались мультяшными и рядом с домом смотрелись чужими. Размеры — в метрах.
    const texLoader=new THREE.TextureLoader(),texCache=new Map();
    function tex(url){
        if(texCache.has(url))return texCache.get(url);
        const t=texLoader.load(url);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;
        texCache.set(url,t);return t;
    }
    const planks='decor/brown_planks_05.jpg',oak='decor/oak_wood_planks.jpg';
    const wood=(color,url=planks)=>new THREE.MeshLambertMaterial({color,map:tex(url)});
    const looks={
        // Серое от погоды дерево. Сырость у земли, торцы и железо записаны в цвет вершин.
        weathered:new THREE.MeshLambertMaterial({color:0xe2d6c4,map:tex(planks),vertexColors:true}),
        gate:new THREE.MeshLambertMaterial({color:0xf3e2c8,map:tex(planks),vertexColors:true}),
    };
    // Курятник: те же фото дерева, а краска и износ приходят из цвета вершин.
    const coopLook=url=>new THREE.MeshLambertMaterial({map:tex(url),vertexColors:true});
    const coopLooks={paint:coopLook(planks),pine:coopLook(oak),roof:coopLook('decor/dark_wooden_planks.jpg')};
    // Зимой снег лежит на жердях, калитке и крыше курятника, как на всём вокруг.
    for(const m of [...Object.values(looks),...Object.values(coopLooks)])globalThis.WorldWeather?.patchSnow?.(m);
    // Доска-брусок с UV в метрах: текстура ложится одинаково на любые размеры.
    const box=(()=>{
        const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler();
        return (w,h,d,x,y,z,rx=0,ry=0,rz=0,uvSize=1)=>{
            const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv;
            const faces=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
            for(let k=0;k<uv.count;k++){const [a,b]=faces[Math.floor(k/4)];uv.setXY(k,uv.getX(k)*a/uvSize,uv.getY(k)*b/uvSize);}
            g.applyMatrix4(m.compose(new THREE.Vector3(x,y,z),q.setFromEuler(e.set(rx,ry,rz)),new THREE.Vector3(1,1,1)));
            return g.toNonIndexed();
        };
    })();
    // Доска или столб: волокна фото идут вдоль длинной стороны, а ширина берётся с одной
    // доски снимка, без поперечных щелей. row — которая доска на фото (их там восемь).
    // form(x,y,z) правит вершины заготовки: так делают фаску столба и острый верх штакетины.
    function timber(w,h,d,x,y,z,{rz=0,row=0,shift=0,shade=1,parts=[1,1],form,tint}={}){
        const base=new THREE.BoxGeometry(w,h,d,parts[0],parts[1],1),at=base.attributes.position;
        if(form)for(let i=0;i<at.count;i++){const q=form(at.getX(i),at.getY(i),at.getZ(i));at.setXYZ(i,...q);}
        const g=base.toNonIndexed(),{position,uv}=g.attributes,size=[w,h,d];g.clearGroups();
        const long=size.indexOf(Math.max(...size)),color=new Float32Array(position.count*3);
        const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
        for(let t=0;t<position.count;t+=3){
            a.fromBufferAttribute(position,t);b.fromBufferAttribute(position,t+1);c.fromBufferAttribute(position,t+2);
            const n=b.sub(a).cross(c.sub(a)).normalize().toArray().map(Math.abs),face=n.indexOf(Math.max(...n));
            const across=[0,1,2].find(k=>k!==long&&k!==face),end=face===long;
            for(let i=t;i<t+3;i++){
                const p=[position.getX(i),position.getY(i),position.getZ(i)];
                const u=end?p[(long+1)%3]:p[long],v=end?p[(long+2)%3]:p[across];
                uv.setXY(i,shift+u,1-(.142+.11*row)+.046+Math.max(-.043,Math.min(.043,v*(end?1:.086/size[across]))));
                const k=(end?.72:1)*shade*(tint?tint(p[1]+y):1);
                color[i*3]=k;color[i*3+1]=k*.99;color[i*3+2]=k*.97;
            }
        }
        g.setAttribute('color',new THREE.BufferAttribute(color,3));
        g.computeVertexNormals();
        g.applyMatrix4(new THREE.Matrix4().makeRotationZ(rz).setPosition(x,y,z));
        return g;
    }
    // Столб с фаской наверху; внизу темнеет от сырой земли и уходит в неё на postDepth.
    timber.post=(x,w,top,row,z=0)=>{
        const h=top+postDepth,mid=(top-postDepth)/2,levels=[-postDepth,0,.16,top-.03,top];
        return timber(w,h,w,x,mid,z,{row,parts:[1,4],shift:row*.21,
            tint:y=>y<.01?.42:y<.2?.8:1,
            form:(px,py,pz)=>{const k=Math.round((py/h+.5)*4),in_=k===4?.72:1;return [px*in_,levels[k]-mid,pz*in_];}});
    };
    // Железо: тёмная пластинка в два треугольника (шляпка гвоздя, петля). Не отдельный обломок:
    // splitParts прикрепит её к ближайшей доске.
    function nails(x,y,z,w=.013,h=.013,rz=0){
        const g=new THREE.PlaneGeometry(w,h).toNonIndexed();
        g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(18).fill(.16),3));
        g.applyMatrix4(new THREE.Matrix4().makeRotationZ(rz).setPosition(x,y,z));return g;
    }
    function merge(list){
        const out=new THREE.BufferGeometry();
        for(const name of ['position','normal','uv','color']){
            if(!list[0].attributes[name])continue;
            const arrays=list.map(g=>g.attributes[name].array),size=list[0].attributes[name].itemSize;
            const all=new Float32Array(arrays.reduce((n,a)=>n+a.length,0));let o=0;
            for(const a of arrays){all.set(a,o);o+=a.length;}
            out.setAttribute(name,new THREE.BufferAttribute(all,size));
        }
        out.computeBoundingSphere();return out;
    }
    // Курятник 1,8 × 1,4 м на ножках, дверца с лесенкой смотрит в +Z, гнездо — сбоку (−X).
    // Каждая доска обшивки и дощечка крыши — отдельная деталь. Цвет, износ и тень под
    // свесами записаны в вершины, поэтому новых картинок нет, а весь домик — три меша.
    // Собирается один раз, когда понадобится первый курятник; дальше все берут копию.
    let coopParts=null;
    function buildCoopParts(){
        const W=1.8,D=1.4,base=.55,wall=.95,top=base+wall,rise=.55,ridge=top+rise+.03;
        const list=()=>({position:[],normal:[],uv:[],color:[]}),lists={paint:list(),pine:list(),roof:list()};
        let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647,near=(v,by)=>v+(rnd()-.5)*2*by;
        const red=[.72,.13,.075],cream=[1.34,1.24,1.06],black=[.055,.05,.045],inside=[.09,.065,.045],straw=[1.75,1.25,.5];
        const cube=new THREE.BoxGeometry(1,1,1).toNonIndexed(),cp=cube.attributes.position.array,cn=cube.attributes.normal.array;
        const m=new THREE.Matrix4(),turn=new THREE.Quaternion(),e=new THREE.Euler(),v=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
        // Грани куба: 0 +X, 1 −X, 2 +Y, 3 −Y, 4 +Z, 5 −Z. Невидимые грани не строим.
        // lip — затемнение верха доски: туда падает тень доски, что лежит внахлёст выше.
        // taper — на сколько верх доски короче низа с каждой стороны (фронтон).
        function put(look,tint,w,h,d,x,y,z,{rx=0,ry=0,rz=0,faces=[0,1,2,3,4,5],taper=0,shade=null,wear=.1,lip=1}={}){
            const out=lists[look],size=[w,h,d],k=near(1,wear),u0=rnd(),row=Math.floor(rnd()*8);
            m.compose(v.set(x,y,z),turn.setFromEuler(e.set(rx,ry,rz,'YXZ')),one);
            for(const f of faces){
                const axis=f>>1,a=axis===0?2:0,b=axis===1?2:1,long=size[a]>=size[b]?a:b,short=long===a?b:a;
                // Волокна идут вдоль доски, а её ширина не выходит за одну доску на фото.
                const v0=look==='paint'?1-(.142+.11*row):look==='roof'?(row<5?.66:.19)+rnd()*.05:rnd(),dv=look==='paint'?.092:Math.min(look==='roof'?.11:.4,size[short]);
                for(let i=f*6;i<f*6+6;i++){
                    const c=[cp[i*3],cp[i*3+1],cp[i*3+2]];
                    v.set(c[0]*w-Math.sign(c[0])*(c[1]>0?taper:0),c[1]*h,c[2]*d).applyMatrix4(m);
                    out.position.push(v.x,v.y,v.z);
                    const s=k*(shade?shade(v.x,v.y,v.z):1)*(c[1]>0?lip:1);out.color.push(tint[0]*s,tint[1]*s,tint[2]*s);
                    out.uv.push(u0+(c[long]+.5)*size[long],v0+(c[short]+.5)*dv);
                    v.set(cn[i*3],cn[i*3+1],cn[i*3+2]).applyQuaternion(turn);out.normal.push(v.x,v.y,v.z);
                }
            }
        }
        // Стена как лист бумаги: x вправо, y вверх, z наружу от обшивки.
        const side=(ry,dist)=>(look,tint,w,h,d,x,y,z,o={})=>
            put(look,tint,w,h,d,x*Math.cos(ry)+(dist+z)*Math.sin(ry),y,(dist+z)*Math.cos(ry)-x*Math.sin(ry),{...o,ry});
        const front=side(0,D/2),back=side(Math.PI,D/2),right=side(Math.PI/2,W/2),left=side(-Math.PI/2,W/2);
        // Под свесом крыши темнее, у самого низа доски грязнее.
        const eaves=(x,y)=>Math.min(1,.5+(top-y)*2.6)*Math.min(1,.74+(y-base)*2);
        const gableShade=(x,y)=>Math.min(1,.55+Math.max(0,ridge-y-Math.abs(x)*rise/(W/2))*2.2);
        const step=.095,lap=.112;
        function siding(on,half,holes=[]){
            for(let i=0;i<10;i++){
                const y=base+step*i,runs=[[-half,half]];
                // проёмы идут слева направо
                for(const [x0,x1,y0,y1] of holes)if(y+step>y0&&y<y1){
                    const [l,r]=runs.pop();runs.push([l,x0],[x1,r]);
                }
                for(const [l,r] of runs)if(r>l)on('paint',red,r-l,lap,.018,(l+r)/2,y+lap/2,-.008,{rx:-.15,lip:.6,faces:[3,4],shade:eaves});
            }
        }
        function gable(on){
            for(let i=0;i<5;i++){
                const y=top+.03+step*i,half=(top+rise-y)*(W/2)/rise,cut=step*(W/2)/rise;
                if(half>.03)on('paint',red,half*2,step+.012,.018,0,y+step/2,-.008,{rx:-.15,lip:.6,taper:Math.min(half,cut)*.98,faces:[3,4],shade:gableShade});
            }
        }
        // Тёмная ниша за проёмом: видно, что внутри домик пустой.
        function niche(on,x0,x1,y0,y1,deep=.34){
            const w=x1-x0,h=y1-y0,x=(x0+x1)/2,y=(y0+y1)/2,z=-deep/2;
            on('paint',inside,w+.1,h+.1,.01,x,y,-deep,{faces:[4]});
            on('paint',inside,.01,h+.1,deep,x0-.005,y,z,{faces:[0]});on('paint',inside,.01,h+.1,deep,x1+.005,y,z,{faces:[1]});
            on('paint',inside,w+.1,.01,deep,x,y1+.005,z,{faces:[3]});on('paint',inside.map(c=>c*2.4),w+.1,.01,deep,x,y0-.005,z,{faces:[2]});
        }
        function frame(on,x0,x1,y0,y1,b=.045){
            const x=(x0+x1)/2,y=(y0+y1)/2;
            on('paint',cream,b,y1-y0,.035,x0-b/2,y,.012);on('paint',cream,b,y1-y0,.035,x1+b/2,y,.012);
            on('paint',cream,x1-x0+b*2+.03,b,.042,x,y1+b/2,.015);
        }
        // Ставня или дверца из вертикальных досок с двумя планками.
        function leaf(on,x0,x1,y0,y1,z,boards,slant=0){
            const w=(x1-x0)/boards,h=y1-y0,y=(y0+y1)/2;
            for(let i=0;i<boards;i++)on('paint',red,w-.005,h,.016,x0+w*(i+.5),y,z,{faces:[0,1,2,3,4],shade:eaves,wear:.16});
            for(const at of[.16,.84])on('paint',cream,x1-x0-.02,.036,.014,(x0+x1)/2,y0+h*at,z+.014,{faces:[2,3,4]});
            if(slant)on('paint',cream,Math.hypot(x1-x0-.06,h*.62),.034,.012,(x0+x1)/2,y,z+.013,{rz:slant*Math.atan2(h*.62,x1-x0-.06),faces:[2,3,4]});
        }
        const iron=(on,w,h,x,y,z)=>on('paint',black,w,h,.008,x,y,z,{faces:[0,1,2,3,4],wear:.02});
        function windowAt(on,cx,hw,y0,y1){
            const x0=cx-hw,x1=cx+hw,cy=(y0+y1)/2,leafW=hw*.95;
            niche(on,x0,x1,y0,y1);frame(on,x0,x1,y0,y1);
            on('paint',cream,x1-x0+.13,.03,.075,cx,y0-.012,.03);
            // сетка от лисы и крестовина
            for(let x=x0+.035;x<x1-.01;x+=.035)on('paint',[.42,.42,.4],.0035,y1-y0,.002,x,cy,-.012,{faces:[4]});
            for(let y=y0+.035;y<y1-.01;y+=.035)on('paint',[.42,.42,.4],x1-x0,.0035,.002,cx,y,-.012,{faces:[4]});
            on('paint',cream,.022,y1-y0,.02,cx,cy,0,{faces:[0,1,4]});on('paint',cream,x1-x0,.022,.02,cx,cy,0,{faces:[2,3,4]});
            for(const s of[-1,1]){
                const a=cx+s*(hw+.052),b=a+s*leafW;
                leaf(on,Math.min(a,b),Math.max(a,b),y0-.01,y1+.03,.026,3);
                for(const y of[y0+.045,y1-.03])iron(on,.07,.014,a+s*.025,y,.052);
            }
        }

        // ---- низ: ножки с укосинами и рама пола. Ножки уходят в склон на 60 см ----
        const under=(x,y)=>Math.max(.45,Math.min(1,.5+(base-y)*1.6));
        for(const sx of[-1,1])for(const sz of[-1,1]){
            const x=sx*(W/2-.08),z=sz*(D/2-.08);
            put('pine',[.82,.78,.72],.09,base+.6,.09,x,(base-.6)/2,z,{faces:[0,1,4,5],shade:under});
            put('pine',[.8,.75,.68],.3,.05,.04,x-sx*.12,base-.15,z,{rz:-sx*.8,shade:under});
            put('pine',[.8,.75,.68],.04,.05,.3,x,base-.15,z-sz*.12,{rx:sz*.8,shade:under});
        }
        put('pine',[.5,.46,.4],W-.06,.04,D-.06,0,base-.005,0,{faces:[3]});
        for(const s of[-1,1]){
            put('pine',[.86,.8,.72],W+.03,.09,.05,0,base-.015,s*(D/2-.005));
            put('pine',[.86,.8,.72],.05,.09,D-.05,s*(W/2-.005),base-.015,0);
        }

        // ---- стены ----
        // Верх и низ проёмов совпадают с рядами досок, иначе над наличником остаётся щель.
        const door=[.22,.54,base,base+step*4],small=[-.53,-.19,base+step*4,base+step*7],big=[-.19,.19,base+step*4,base+step*7];
        siding(front,W/2-.02,[small,door]);
        siding(back,W/2-.02);siding(right,D/2-.02,[big]);siding(left,D/2-.02);
        gable(front);gable(back);
        for(const sx of[-1,1])for(const sz of[-1,1])
            put('paint',cream,.09,wall+.02,.09,sx*(W/2-.018),base+wall/2,sz*(D/2-.018),{faces:[0,1,4,5],shade:eaves});
        for(const s of[-1,1])put('paint',cream,W+.05,.06,.04,0,top+.005,s*(D/2+.006),{shade:()=>.86});

        // ---- дверца для кур: поднята на верёвке, под ней сено ----
        niche(front,...door);frame(front,...door);
        for(const x of[door[0]-.022,door[1]+.022])front('paint',cream,.04,.36,.035,x,door[3]+.21,.012);
        leaf(front,door[0]+.004,door[1]-.004,door[3]+.055,door[3]+.36,.012,4);
        front('paint',straw.map(c=>c*.6),.008,.1,.008,.38,door[3]+.41,.03,{faces:[0,1,4]});iron(front,.05,.02,.38,door[3]+.462,.022);
        windowAt(front,-.36,.17,small[2],small[3]);windowAt(right,0,.19,big[2],big[3]);

        // ---- сзади дверца для уборки ----
        frame(back,-.36,.36,base+.1,base+.78);leaf(back,-.355,.355,base+.105,base+.775,.014,7,1);
        for(const y of[base+.215,base+.665])iron(back,.2,.022,-.27,y,.04);
        iron(back,.09,.026,.31,base+.44,.032);iron(back,.02,.07,.27,base+.44,.036);

        // ---- фронтон: отдушина с жалюзи ----
        for(const on of[front,back]){
            on('paint',black,.24,.17,.01,0,top+.2,.008,{faces:[4]});
            for(let i=0;i<4;i++)on('paint',cream,.23,.034,.008,0,top+.14+i*.04,.018,{rx:.6,faces:[2,3,4],shade:()=>.8});
            on('paint',cream,.03,.2,.035,-.125,top+.2,.018);on('paint',cream,.03,.2,.035,.125,top+.2,.018);
            on('paint',cream,.3,.03,.04,0,top+.3,.02);on('paint',cream,.3,.03,.05,0,top+.1,.022);
        }

        // ---- крыша: настил, стропила и ряды дощечек внахлёст ----
        const over=.13,half=W/2+over,tilt=Math.atan2(rise,W/2),len=half/Math.cos(tilt),deep=D+.26;
        const slope=(s,t,up)=>[s*(t*Math.cos(tilt)+up*Math.sin(tilt)),ridge-t*Math.sin(tilt)+up*Math.cos(tilt)];
        for(const s of[-1,1]){
            const [dx,dy]=slope(s,len/2,0);
            put('pine',[.55,.5,.44],len,.024,deep,dx,dy,0,{rz:-s*tilt});
            for(let i=0;i<5;i++){const [x,y]=slope(s,len-.13,-.035);put('pine',[.7,.64,.56],.24,.05,.04,x,y,(i-2)*.31,{rz:-s*tilt,faces:[0,1,3,4,5]});}
            for(const z of[-1,1]){const [x,y]=slope(s,len/2,-.025);put('paint',cream,len+.01,.1,.024,x,y,z*(deep/2+.008),{rz:-s*tilt});}
            const rows=9,show=len/rows;
            for(let r=0;r<rows;r++){
                let z=-deep/2-.02;
                while(z<deep/2+.02){
                    let w=near(.115,.035);if(deep/2+.02-z-w<.05)w=deep/2+.02-z;
                    const end=len+.03-r*show+near(0,.007),long=Math.min(show*1.5,end),tone=near(1.55,.42),warm=near(1,.07);
                    const [x,y]=slope(s,end-long/2,.026);
                    put('roof',[tone*warm,tone,tone/warm],long,.016,w-.006,x,y,z+w/2,{rz:-s*(tilt-.075),faces:[s>0?0:1,2,4,5],wear:0});
                    z+=w;
                }
            }
            const [x,y]=slope(s,.055,.05);
            put('roof',[1.5,1.45,1.38],.13,.02,deep+.05,x,y,0,{rz:-s*tilt});
        }

        // ---- лесенка до земли ----
        const run=.8,drop=base+.02,ramp=Math.atan2(drop,run),plank=Math.hypot(drop,run);
        for(const x of[-1,0,1])put('pine',[.95,.9,.82],.096,.026,plank,.38+x*.1,drop/2,D/2+run/2+.02,{rx:ramp,wear:.14});
        for(let k=1;k<8;k++){const t=k/8;put('pine',[.78,.72,.64],.31,.022,.028,.38,drop*(1-t)+.022,D/2+.02+run*t,{rx:ramp,faces:[0,1,2,4,5]});}

        // ---- ящик-гнездо снаружи: обшивка, крышка на петлях, подпорки ----
        const nest=(y0=>({y0,x:-W/2-.17,z:.45}))(base+.12);
        for(let i=0;i<4;i++){
            const y=nest.y0+step*i;
            left('paint',red,nest.z*2,lap,.018,0,y+lap/2,.332,{rx:-.15,lip:.6,faces:[3,4],shade:(x,yy)=>Math.min(1,.55+(base+.55-yy)*2.4)});
            for(const s of[-1,1])put('paint',red,.34,lap,.018,nest.x,y+lap/2,s*(nest.z-.008),{ry:s>0?0:Math.PI,rx:-.15,lip:.6,faces:[3,4],shade:(x,yy)=>Math.min(1,.55+(base+.6-yy)*2.4)});
        }
        for(const s of[-1,1]){
            put('paint',cream,.05,.41,.05,-W/2-.33,nest.y0+.2,s*(nest.z-.012));
            put('paint',red,.34,.15,.018,nest.x,base+.49,s*(nest.z-.012),{rz:.35,faces:[4,5],shade:()=>.62});
            put('pine',[.8,.75,.68],.36,.045,.045,-W/2-.12,base+.02,s*.32,{rz:-.75,shade:()=>.8});
        }
        put('pine',[.6,.55,.48],.34,.03,.9,nest.x,nest.y0-.005,0);
        for(let i=0;i<4;i++){
            const t=(i-1.5)*.118;
            put('roof',[near(1.5,.3),near(1.45,.2),near(1.35,.2)],.124,.022,1,-W/2-.19+t*Math.cos(.35),base+.585+t*Math.sin(.35),0,{rz:.35-.05,wear:.05});
        }
        for(const z of[-.3,.3]){
            put('roof',[1.2,1.12,1],.42,.02,.05,-W/2-.19,base+.606,z,{rz:.35});
            put('paint',black,.16,.01,.026,-W/2-.09,base+.655,z,{rz:.35,wear:.02});
        }
        put('paint',black,.02,.02,.12,-W/2-.42,base+.53,0,{wear:.02});

        // ---- сено: в дверце и на лесенке ----
        for(let i=0;i<70;i++){
            const t=rnd(),out=t>.8?(t-.8)*2.2:0;
            put('paint',straw,near(.09,.04),.005,.006,.38+near(0,.14),out?base-out*drop/run+.03:base+.045+rnd()*.03,D/2+.02-(out?-out:rnd()*.22),
                {ry:rnd()*6.28,rx:near(0,.25),rz:near(0,.3),faces:[2,4,5],wear:.3});
        }
        return Object.entries(lists).map(([look,a])=>{
            const g=new THREE.BufferGeometry();
            for(const [name,list] of Object.entries(a))g.setAttribute(name,new THREE.Float32BufferAttribute(list,name==='uv'?2:3));
            g.computeBoundingSphere();return {geometry:g,material:coopLooks[look]};
        });
    }
    function makeCoopModel(){
        coopParts??=buildCoopParts();
        const g=new THREE.Group();
        for(const p of coopParts)g.add(new THREE.Mesh(p.geometry,p.material));
        return g;
    }
    const styleParts=Object.fromEntries(Object.entries(fenceStyles).map(([id,style])=>[id,style.build({timber,nails,merge,tex,looks})]));
    for(const part of Object.values(styleParts))globalThis.WorldWeather?.patchSnow?.(part.material);
    let fenceStyle='wood';
    // Калитка: столбы стоят, створка (рама, штакетник, раскос, петли) ходит на петлях.
    // Для обломков и значков обе части склеены; порядок десяти досок прежний, по нему лежат обломки.
    const gatePosts=[timber.post(-.5,.112,1.1,5),timber.post(.5,.112,1.1,5)];
    const gateLeaf=[
        timber(.86,.09,.03,0,.24,.03,{row:1}),timber(.86,.09,.03,0,.86,.03,{row:1,shift:.4}),
        ...[-.372,-.186,0,.186,.372].map((x,i)=>{
            const top=.045-.02*Math.abs(i-2);      // верх дугой, концы заострены
            return timber(.105,.9+top,.022,x,.53+top/2,.056,{row:[2,6,3,7,4][i],shift:i*.23,shade:.93+(i*37%5)*.03,parts:[2,1],
                tint:y=>y<.2?.78:1,form:(px,py,pz)=>[px,py>0?py-(px?.045:0):py,pz]});}),
        timber(.9,.075,.022,0,.55,.004,{rz:Math.atan2(.54,.76),row:0}),
        ...[.24,.86].flatMap(y=>[nails(-.31,y,.0705,.24,.03),nails(-.43,y,.0705,.03,.075)]),
        nails(.39,.7,.0705,.1,.026),nails(.44,.7,.0705,.022,.05),
        ...[-.372,-.186,0,.186,.372].flatMap(x=>[nails(x,.255,.0702),nails(x,.845,.0702)]),
    ];
    const gateGeometry=merge([...gatePosts,...gateLeaf]);
    const gatePostGeometry=merge(gatePosts),gateLeafGeometry=merge(gateLeaf);
    const ready=Promise.resolve();

    // ---------- куры ----------
    // Три породы — готовые модели со Sketchfab (CC BY, авторы в models/CREDITS.md).
    // У каждой своя анимация ходьбы и покоя. yaw поворачивает модель клювом в +Z.
    // Порода курицы в сохранении — номер места в этом списке (tint), поэтому мест по-прежнему четыре.
    // Третье место было у пёстрой курицы: её модель убрана 22.12.2026 (лицензия не разрешала
    // коммерческое использование), такие куры из старых сохранений теперь рыжие.
    const henBrown={url:'models/hens/hen-brown.glb',walk:[3.2,4.64],pace:1.45,yaw:0};
    const henBreeds=[
        {url:'models/hens/hen-white.glb',walk:'walk',idle:'idle1',yaw:Math.PI},
        henBrown,
        henBrown,
        {url:'models/hens/hen-round.glb',walk:'walk',idle:'idle',yaw:0},
    ];
    const henHeight=.42,henFiles=new Map(),henLoader=new THREE.GLTFLoader();
    function henFile(url){
        if(!henFiles.has(url))henFiles.set(url,fetch(url).then(r=>{if(!r.ok)throw new Error(url);return r.arrayBuffer();}));
        return henFiles.get(url);
    }
    // Каждая курица разбирает файл заново: так у неё свой скелет и своя анимация.
    function henModel(tint){
        const g=new THREE.Group(),breed=henBreeds[tint%henBreeds.length];
        henFile(breed.url).then(buffer=>henLoader.parseAsync(buffer,'models/hens/')).then(gltf=>{
            const o=gltf.scene;o.updateMatrixWorld(true);
            const box=new THREE.Box3().setFromObject(o),size=box.max.y-box.min.y||1,k=henHeight/size;
            o.scale.multiplyScalar(k);o.position.set(-(box.min.x+box.max.x)/2*k,-box.min.y*k,-(box.min.z+box.max.z)/2*k);
            o.traverse(m=>{if(m.isMesh){m.frustumCulled=false;m.castShadow=true;}});
            const turn=new THREE.Group();turn.rotation.y=breed.yaw;turn.add(o);g.add(turn);
            const mixer=new THREE.AnimationMixer(o),clip=n=>gltf.animations.find(a=>a.name===n);
            const walk=Array.isArray(breed.walk)?THREE.AnimationUtils.subclip(gltf.animations[0],'walk',Math.round(breed.walk[0]*30),Math.round(breed.walk[1]*30),30):clip(breed.walk);
            // В Take 001 первый кадр — устойчивая стойка на обеих лапах.
            // Остальной клип содержит разные действия, включая прыжок.
            const idle=breed.idle?clip(breed.idle):THREE.AnimationUtils.subclip(gltf.animations[0],'rest',0,1,30);
            if(!breed.idle)idle.duration=1;
            const actions={walk:walk&&mixer.clipAction(walk),idle:idle&&mixer.clipAction(idle)};
            for(const a of Object.values(actions))if(a){a.play();a.setEffectiveWeight(0);a.time=Math.random()*a.getClip().duration;}
            const nod=[];
            if(!breed.idle){
                // Шея и грудь двигаются отдельно от таза, лапы остаются на земле.
                for(const [name,angle] of [['Spine_01',.79],['Neck_02',.66],['Neck1_03',.5],['Head_05',-.52]]){
                    const bone=o.getObjectByName('CHICKEN_-'+name);
                    if(bone)nod.push({bone,angle,rest:bone.quaternion.clone(),axis:new THREE.Vector3()});
                }
            }
            g.userData.anim={mixer,actions,nod,side:new THREE.Vector3(),rot:new THREE.Quaternion(),pace:breed.pace||.9};
        }).catch(()=>{});
        return g;
    }
    function animateHen(hen,dt,moving,speed){
        const anim=hen.model.userData.anim;if(!anim)return;
        const {walk,idle}=anim.actions,w=moving?1:0;
        const prev=hen.blend??w;
        hen.blend=w+(prev-w)*Math.exp(-dt*14);
        if(walk){
            walk.setEffectiveWeight(idle?hen.blend:1);
            walk.timeScale=moving?Math.min(2.45,speed/anim.pace):0;
        }
        if(idle)idle.setEffectiveWeight(1-hen.blend);
        for(const j of anim.nod)j.bone.quaternion.copy(j.rest);
        anim.mixer.update(dt);
        if(!anim.nod.length)return;
        const u=1-hen.peck/1.2;
        const peck=Math.min(1,u*4,(1-u)*4);
        const depth=(1-hen.blend)*(.04+.032*Math.sin(hen.phase*1.8)+peck*peck*(3-2*peck)*(.83+.08*Math.cos(u*6*Math.PI)));
        const {rot}=anim;
        const side=anim.side.set(1,0,0).applyQuaternion(hen.model.getWorldQuaternion(rot));
        for(const j of anim.nod){
            j.rest.copy(j.bone.quaternion);
            j.axis.copy(side).applyQuaternion(j.bone.parent.getWorldQuaternion(rot).invert());
            j.bone.quaternion.premultiply(rot.setFromAxisAngle(j.axis,depth*j.angle));
        }
    }
    function makeHen(coop,x,z,state='home',tint=0,loose=0){
        const model=henModel(tint);root.add(model);
        const hen={coop,x,z,state,tint,loose,model,goal:null,wait:Math.random()*2,peck:0,heading:Math.random()*6.28,phase:Math.random()*6};
        model.userData.hen=hen;return hen;
    }

    // ---------- курятник ----------
    const coopGroups=[];
    function coopCells(c){return [[c.x,c.z],[c.x+1,c.z],[c.x,c.z+1],[c.x+1,c.z+1]];}
    function coopCenter(c){return {x:c.x+.5,z:c.z+.5};}
    // Табличка над курятником — картинкой, без слов (T4 №4): круг с забором или с зерном
    // и красный «!» сбоку. Слова остаются только для голоса/взрослого (userData.text).
    const badgeArt={fence:'icons/farm/fence-wood.webp',hen:'icons/farm/hen.webp',feed:'models/harvest-wheat.png',egg:'../ui/toys/egg.webp'};
    const badgeImages={};
    function badgeImage(kind){
        if(!badgeImages[kind]&&typeof Image==='function'){
            const im=new Image();
            im.onload=()=>{
                for(const g of coopGroups){
                    const sign=g.userData.sign.userData;
                    if(sign.kind===kind)sign.text='';
                }
            };
            im.src=badgeArt[kind];badgeImages[kind]=im;
        }
        return badgeImages[kind];
    }
    function badge(){
        const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
        const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;
        const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true}));
        sprite.scale.set(.95,.95,1);sprite.renderOrder=9;sprite.userData.text='';
        function draw(kind,color,mark){
            const x=canvas.getContext('2d'),im=badgeImage(kind);x.clearRect(0,0,192,192);
            x.fillStyle='#fff';x.beginPath();x.arc(88,100,82,0,7);x.fill();
            x.lineWidth=10;x.strokeStyle=color;x.stroke();
            if(im?.complete&&im.naturalWidth){x.save();x.beginPath();x.arc(88,100,74,0,7);x.clip();x.drawImage(im,20,32,136,136);x.restore();}
            x.fillStyle=color;x.beginPath();x.arc(156,40,32,0,7);x.fill();
            x.fillStyle='#fff';x.font='900 46px system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(mark,156,42);
            tex.needsUpdate=true;
        }
        sprite.userData.set=(text,color,kind,mark='!')=>{
            sprite.visible=!!text;if(!text||sprite.userData.text===text+color)return;
            sprite.userData.text=text+color;sprite.userData.kind=kind;draw(kind,color,mark);
        };
        return sprite;
    }
    const eggGeometry=new THREE.SphereGeometry(1,10,8),eggMaterial=new THREE.MeshLambertMaterial({color:0xf3e6cf});
    function buildCoop(c,i){
        const g=new THREE.Group();g.userData.coop=i;
        const model=makeCoopModel();
        const turn=new THREE.Group();turn.add(model);turn.rotation.y=c.yaw*Math.PI/2;g.add(turn);
        if(i>=0){
            const sign=badge();sign.visible=false;sign.position.y=2.6;g.add(sign);g.userData.sign=sign;
        }
        const eggs=[];
        for(let k=0;i>=0&&k<farmRules.eggCap;k++){
            const e=new THREE.Mesh(eggGeometry,eggMaterial);e.scale.set(.035,.048,.035);
            e.position.set(-.55+(k%6)*.16,.05,.95+Math.floor(k/6)*.14);turn.add(e);eggs.push(e);
        }
        g.userData.eggs=eggs;placeCoop(g,c);root.add(g);return g;
    }
    function placeCoop(g,c){
        // На склоне курятник встаёт на самую высокую точку под собой, а ножки уходят
        // вниз до земли, чтобы он не проваливался в горку.
        const {x,z}=coopCenter(c);let top=-Infinity;
        for(let dx=-.9;dx<=.91;dx+=.3)for(let dz=-.9;dz<=.91;dz+=.3)top=Math.max(top,ground(x+dx,z+dz));
        g.position.set(x,top,z);
        const yaw=c.yaw*Math.PI/2,cos=Math.cos(yaw),sin=Math.sin(yaw);
        for(const egg of g.userData.eggs){
            const p=egg.position;
            p.y=ground(x+cos*p.x+sin*p.z,z-sin*p.x+cos*p.z)-top+egg.scale.y;
        }
    }
    function refreshCoops(){
        for(const g of coopGroups.splice(0)){
            root.remove(g);
            const sign=g.userData.sign;
            sign.material.map.dispose();sign.material.dispose();
        }
        coops.forEach((c,i)=>coopGroups.push(buildCoop(c,i)));
    }

    // ---------- забор ----------
    let fenceMeshes=[],previewMeshes=[];
    const previewOk=new THREE.MeshBasicMaterial({color:0x5fd07a,transparent:true,opacity:.55,depthWrite:false});
    const previewBad=new THREE.MeshBasicMaterial({color:0xe0533c,transparent:true,opacity:.55,depthWrite:false});
    function geometryOf(id){return id==='gate'?gateGeometry:(styleParts[id]||styleParts.wood).geometry;}
    function materialOf(id){return id==='gate'?looks.gate:(styleParts[id]||styleParts.wood).material;}
    function okPieces(list){
        if(!Array.isArray(list)||!list.length||list.length>40)return undefined;
        return list.every(p=>Array.isArray(p)&&p.length===8&&p.every(Number.isFinite))?list:undefined;
    }
    const pose=new THREE.Object3D();
    let lastTerrain,lastWild;
    function edgePose(f){
        const alongX=f.axis==='x',x=alongX?f.x:f.x-.5,z=alongX?f.z-.5:f.z;
        pose.position.set(x,ground(x,z)-.02,z);pose.rotation.set(0,alongX?0:Math.PI/2,0);pose.scale.set(1,1,1);pose.updateMatrix();
        // Share endpoint heights across spans, keeping posts upright.
        const dx=alongX?.5:0,dz=alongX?0:-.5;
        const low=ground(x-dx,z-dz),high=ground(x+dx,z+dz);
        pose.matrix.elements[1]=high-low;
        pose.matrix.elements[13]=Math.max(pose.position.y,(high+low)/2-.02);
        return pose.matrix;
    }
    function instanced(list,id,material,geometry=geometryOf(id)){
        const mesh=new THREE.InstancedMesh(geometry,material||materialOf(id),Math.max(1,list.length));
        list.forEach((f,i)=>mesh.setMatrixAt(i,edgePose(f)));mesh.count=list.length;mesh.userData.edges=list;
        // Общий проход теней (walk.js) бывает один раз: новый забор без этих флагов стоял без тени.
        if(!material)mesh.castShadow=mesh.receiveShadow=true;
        mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();root.add(mesh);return mesh;
    }
    // ---------- калитка открывается ----------
    // Подошёл житель — створка уходит от него, отошёл — закрывается. Для кур и косуль
    // калитка всегда закрыта, это правило не меняется.
    const hinge=-.44,swings=new Map(),leafPose=new THREE.Matrix4(),leafTurn=new THREE.Matrix4();
    let leafMesh=null;
    function leafMatrix(f){
        leafPose.copy(edgePose(f));
        const angle=swings.get(f)?.angle;
        return angle?leafPose.multiply(leafTurn.makeRotationY(angle).setPosition(hinge-hinge*Math.cos(angle),0,hinge*Math.sin(angle))):leafPose;
    }
    function placeLeaves(){
        if(!leafMesh)return;
        leafMesh.userData.edges.forEach((f,i)=>leafMesh.setMatrixAt(i,leafMatrix(f)));
        leafMesh.instanceMatrix.needsUpdate=true;
    }
    function swingGates(dt,hero){
        const gates=leafMesh?.userData.edges;if(!gates?.length||!hero)return;
        let moved=false;
        for(const f of gates){
            const alongX=f.axis==='x',dx=hero.x-(alongX?f.x:f.x-.5),dz=hero.z-(alongX?f.z-.5:f.z);
            const along=alongX?dx:dz,across=alongX?dz:-dx;   // across>0 — житель со стороны штакетника
            let swing=swings.get(f);
            // Открыли — держим чуть дольше, чтобы створка не дрожала на границе.
            const reach=swing?.open?1.7:1.35,near=Math.abs(across)<reach&&Math.abs(along)<(swing?.open?1.15:.8);
            if(!swing){if(!near)continue;swings.set(f,swing={angle:0,side:1,open:false});}
            if(near&&!swing.open&&Math.abs(swing.angle)<.05)swing.side=across>0?1:-1;
            swing.open=near;
            const goal=near?swing.side*1.75:0;
            swing.angle=goal+(swing.angle-goal)*Math.exp(-Math.min(dt,.1)*(near?9:4));
            if(!near&&Math.abs(swing.angle)<.004)swings.delete(f);
            moved=true;
        }
        if(moved)placeLeaves();
    }
    // Remove only the hit instance. The previous bounding sphere remains
    // conservative and the swapped instance keeps its pick target.
    const fenceSlots=new Map(),lastMatrix=new THREE.Matrix4();
    function removeSpan(f){
        const slot=fenceSlots.get(f);
        if(!slot)return;
        const {mesh,i}=slot,edges=mesh.userData.edges,last=edges.pop();
        swings.delete(f);
        mesh.count--;fenceSlots.delete(f);
        if(last!==f){
            mesh.getMatrixAt(mesh.count,lastMatrix);mesh.setMatrixAt(i,lastMatrix);
            mesh.instanceMatrix.needsUpdate=true;
            edges[i]=last;fenceSlots.get(last).i=i;
        }
        // Столбы и створки калиток делят один список пролётов.
        if(f.gate&&leafMesh){leafMesh.count=edges.length;placeLeaves();}
    }
    function refreshFences(){
        fenceSlots.clear();
        for(const m of fenceMeshes){root.remove(m);m.dispose();}
        leafMesh=null;
        const all=[...fences.values()];
        fenceMeshes=[...Object.keys(fenceStyles).map(id=>instanced(all.filter(f=>!f.gate&&(f.style||'wood')===id),id)),instanced(all.filter(f=>f.gate),'gate',null,gatePostGeometry)];
        for(const f of swings.keys())if(fences.get(wallKey(f.x,f.z,f.axis))!==f)swings.delete(f);
        for(const mesh of fenceMeshes)mesh.userData.edges.forEach((f,i)=>fenceSlots.set(f,{mesh,i}));
        const posts=fenceMeshes.at(-1);
        leafMesh=instanced(posts.userData.edges,'gate',null,gateLeafGeometry);fenceMeshes.push(leafMesh);placeLeaves();
        // Открытая створка выходит за линию забора: запас, чтобы она не пропадала у края кадра.
        leafMesh.boundingSphere.radius+=1;
        refreshWrecks();
    }
    // ---------- сломанный забор ----------
    // Трактор или погрузчик въехал в забор — пролёт ломается и падает плашмя туда, куда толкали.
    // Лежит, пока на этом месте не поставят новый забор (или не уберут обломки инструментом «Убрать»).
    let wreckMeshes=[],falling=false;
    const fallen=1.42;              // почти плашмя: лежит на столбах
    function wreckPose(w,t){
        const alongX=w.axis==='x',x=alongX?w.x:w.x-.5,z=alongX?w.z-.5:w.z;
        const k=w.t0?Math.min(1,(t-w.t0)/650):1,e=k*k*(3-2*k);   // падает с ускорением
        const tilt=fallen*k*k;
        // столб уходит в сторону падения, верх ложится на землю
        const nx=alongX?0:w.side,nz=alongX?w.side:0;
        pose.position.set(x+nx*.5*e,ground(x+nx*.5*e,z+nz*.5*e)+.02+.05*e,z+nz*.5*e);
        pose.rotation.set(w.side*tilt,(alongX?0:Math.PI/2)+w.jit*e,w.jit*.25*e,'YXZ');
        pose.scale.set(1,1,1);pose.updateMatrix();return pose.matrix;
    }
    // Обломки по-настоящему (debris.js, физика cannon-es): пролёт разваливается на жерди и столбы.
    const debris=typeof createDebris==='function'?createDebris(THREE,scene,ground,flushWrecks):null;
    const partCache=new Map();
    function shapeOf(id){
        if(!partCache.has(id)){
            const parts=splitParts(THREE,geometryOf(id));
            partCache.set(id,id==='wood'?fenceFracture(THREE,parts):{parts,whole:parts.length});
        }
        return partCache.get(id);
    }
    // Several spans can settle in one solver step. Rebuild their static
    // instances once, and keep the immediate save at the point of impact.
    let wreckRefresh=false;
    function flushWrecks(){
        if(!wreckRefresh)return;
        wreckRefresh=false;refreshWrecks();save();
    }
    function refreshWrecks(){
        for(const m of wreckMeshes){root.remove(m);m.dispose();}
        const all=[...wrecks.values()].filter(w=>!w.sim),t=performance.now();
        const flat=all.filter(w=>!w.pieces);
        wreckMeshes=[...Object.keys(fenceStyles),'gate'].map(id=>{
            const list=flat.filter(w=>id==='gate'?w.gate:!w.gate&&(w.style||'wood')===id);
            const mesh=new THREE.InstancedMesh(geometryOf(id),materialOf(id),Math.max(1,list.length));
            list.forEach((w,i)=>mesh.setMatrixAt(i,wreckPose(w,t)));mesh.count=list.length;mesh.userData.edges=list;
            mesh.castShadow=true;mesh.frustumCulled=false;root.add(mesh);return mesh;
        });
        // Улёгшиеся обломки: по одному InstancedMesh на каждую деталь каждого вида забора.
        const byPart=new Map();
        for(const w of all)if(w.pieces)for(const p of w.pieces){
            const id=w.gate?'gate':w.style||'wood',k=id+'#'+p[0];
            if(!byPart.has(k))byPart.set(k,{id,part:p[0],list:[]});byPart.get(k).list.push(p);
        }
        const q=new THREE.Quaternion(),one=new THREE.Vector3(1,1,1),v=new THREE.Vector3(),m4=new THREE.Matrix4();
        for(const {id,part,list} of byPart.values()){
            const geo=shapeOf(id).parts[part]?.geometry;if(!geo)continue;
            const mesh=new THREE.InstancedMesh(geo,materialOf(id),list.length);
            list.forEach((p,i)=>mesh.setMatrixAt(i,m4.compose(v.set(p[1],p[2],p[3]),q.set(p[4],p[5],p[6],p[7]),one)));
            mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.edges=[];root.add(mesh);wreckMeshes.push(mesh);
        }
        falling=flat.some(w=>w.t0&&t-w.t0<700);
    }
    function animateWrecks(){
        if(!falling)return;
        const t=performance.now();
        for(const m of wreckMeshes){if(!m.userData.edges.length)continue;m.userData.edges.forEach((w,i)=>m.setMatrixAt(i,wreckPose(w,t)));m.instanceMatrix.needsUpdate=true;}
        falling=[...wrecks.values()].some(w=>!w.sim&&!w.pieces&&w.t0&&t-w.t0<700);
    }
    // Разбить пролёт на куски и бросить их в физику. speed — скорость машины, м/с.
    function shatter(k,w,dx,dz,speed){
        const id=w.gate?'gate':w.style||'wood',shape=shapeOf(id);
        edgePose(w);pose.updateMatrixWorld();
        const qSpan=pose.quaternion.clone(),hit=Math.min(5.6,speed*.83);
        const pieces=fenceFragments(shape,speed).map(({part,center})=>{
            const p=shape.parts[part],position=center.clone().applyMatrix4(pose.matrix);
            const tall=p.half[1]>p.half[0]&&p.half[1]>p.half[2];   // столб
            // Loose rails travel farther than anchored posts. Carry the
            // incoming momentum into the debris, including on a side hit.
            const kick=tall?.37:.84,r=()=>Math.random()-.5;
            const offset=(position.x-w.x)*dz-(position.z-w.z)*dx;
            const split=(p.offset||0)*hit*.6;
            return {part,geometry:p.geometry,material:materialOf(id),half:p.half,position,quaternion:qSpan.clone(),
                velocity:{x:dx*hit*kick+r()*.45+(w.axis==='x'?split:0),y:(tall?.27:.62)+Math.random()*hit*.29,
                    z:dz*hit*kick+r()*.45-(w.axis==='z'?split:0)},
                // столб валится вперёд по ходу машины, жерди кувыркаются
                spin:tall?{x:dz*hit+r(),y:r(),z:-dx*hit+r()}:{x:r()*hit*1.8,y:offset*hit+r(),z:r()*hit*1.8}};
        });
        w.sim=true;
        debris.burst(pieces,out=>{
            if(wrecks.get(k)!==w)return;
            w.sim=false;w.pieces=out;wreckRefresh=true;
        },{cancelled:()=>wrecks.get(k)!==w}).then(ok=>{
            if(!ok&&wrecks.get(k)===w){
                w.sim=false;w.t0=performance.now();
                if(!wreckRefresh){wreckRefresh=true;queueMicrotask(flushWrecks);}
            }
        });
    }
    // Круг отбирает кандидатов, contact проверяет удар по каждому пролёту. dx,dz — куда едет машина.
    // Калитка ломается так же. Возвращает, сколько пролётов сломано.
    function smash(x,z,r,dx,dz,speed=1.5,contact,damage){
        let n=0;
        for(const [k,f] of fences){
            const alongX=f.axis==='x',cx=alongX?f.x:f.x-.5,cz=alongX?f.z-.5:f.z;
            if(Math.abs(cx-x)>r+1||Math.abs(cz-z)>r+1)continue;
            const px=alongX?Math.max(cx-.55,Math.min(cx+.55,x)):cx,pz=alongX?cz:Math.max(cz-.55,Math.min(cz+.55,z));
            if(Math.hypot(px-x,pz-z)>r+.08)continue;
            const strength=f.gate?1.12:f.style==='rustic'?1.95:1.52;
            const closing=contact?contact(cx,cz,alongX?.55:.07,alongX?.07:.55,strength):speed;
            if(closing&&damage)damage.work+=strength*strength*.36;
            if(!closing)continue;
            const push=alongX?dz:dx,away=alongX?cz-z:cx-x;
            const side=Math.sign(Math.abs(push)>.2?push:away)||1;
            const w={...f,side,jit:(Math.random()-.5)*.6,t0:performance.now()};
            removeSpan(f);fences.delete(k);wrecks.set(k,w);n++;
            if(debris)shatter(k,w,dx,dz,closing);
        }
        if(n){fenceRevision++;if(!debris)refreshWrecks();save();}
        return n;
    }
    const clearWreck=e=>{const k=wallKey(e.x,e.z,e.axis);if(wrecks.delete(k))return true;return false;};
    function showPreview(edges,bad){
        for(const m of previewMeshes){root.remove(m);m.dispose();}
        previewMeshes=edges?.length?[instanced(edges,edges[0].gate?'gate':fenceStyle,bad?previewBad:previewOk)]:[];
    }

    // ---------- загон ----------
    // Клетка (x,z) занимает x-0.5…x+0.5. Край 'z:x,z' лежит между клетками (x-1,z) и (x,z),
    // край 'x:x,z' — между (x,z-1) и (x,z). Так же устроены стены дома.
    const blocked=key=>fences.has(key)||earth.walls.has(key);
    const pens=new Map();let penRevision=-1,fenceRevision=0;
    function penOf(i){
        const stamp=fenceRevision+':'+earth.revision;
        if(penRevision!==stamp){pens.clear();penRevision=stamp;}
        if(pens.has(i))return pens.get(i);
        const start=coopCells(coops[i]),seen=new Set(start.map(([x,z])=>x+','+z)),queue=[...start];
        let open=false;
        while(queue.length&&!open){
            const [x,z]=queue.pop();
            for(const [dx,dz,key] of [[1,0,wallKey(x+1,z,'z')],[-1,0,wallKey(x,z,'z')],[0,1,wallKey(x,z+1,'x')],[0,-1,wallKey(x,z,'x')]]){
                if(blocked(key))continue;
                const k=(x+dx)+','+(z+dz);if(seen.has(k))continue;
                seen.add(k);queue.push([x+dx,z+dz]);
                if(seen.size>900){open=true;break;}
            }
        }
        const pen=open?null:seen;pens.set(i,pen);return pen;
    }
    const enclosed=i=>!!penOf(i);
    // Огорожена ли клетка со всех сторон забором или стенами (тогда косули к грядке
    // не попадут). Калитка считается закрытой.
    const fencedCells=new Map();let fencedStamp='';
    function fenced(x,z){
        const stamp=fenceRevision+':'+earth.revision;
        if(fencedStamp!==stamp){fencedCells.clear();fencedStamp=stamp;}
        const k0=Math.round(x)+','+Math.round(z);
        if(fencedCells.has(k0))return fencedCells.get(k0);
        const seen=new Set([k0]),queue=[[Math.round(x),Math.round(z)]];
        let open=!fences.size&&!earth.walls.size;
        while(queue.length&&!open){
            const [cx,cz]=queue.pop();
            for(const [dx,dz,key] of [[1,0,wallKey(cx+1,cz,'z')],[-1,0,wallKey(cx,cz,'z')],[0,1,wallKey(cx,cz+1,'x')],[0,-1,wallKey(cx,cz,'x')]]){
                if(blocked(key))continue;
                const k=(cx+dx)+','+(cz+dz);if(seen.has(k))continue;
                seen.add(k);queue.push([cx+dx,cz+dz]);
                if(seen.size>900){open=true;break;}
            }
        }
        if(open){fencedCells.set(k0,false);return false;}
        for(const k of seen)fencedCells.set(k,true);
        return true;
    }
    function inside(i,x,z){return !!penOf(i)?.has(Math.round(x)+','+Math.round(z));}
    function freeCells(i){
        const pen=penOf(i);if(!pen)return [];
        const own=new Set(coopCells(coops[i]).map(([x,z])=>x+','+z));
        return [...pen].filter(k=>!own.has(k)).map(k=>k.split(',').map(Number));
    }
    const fed=c=>now()-c.fedAt<farmRules.feedHours*3600e3;

    // ---------- столкновения ----------
    // Сквозь забор и курятник не пройти; через калитку — можно (куры через неё не выходят).
    function solids(x,z,reach){
        const list=[];
        for(const f of fences.values()){
            if(f.gate)continue;
            const alongX=f.axis==='x',cx=alongX?f.x:f.x-.5,cz=alongX?f.z-.5:f.z;
            if(Math.abs(cx-x)<(reach??3)&&Math.abs(cz-z)<(reach??3))list.push({x:cx,z:cz,breakable:true,w:alongX?1.1:.14,d:alongX?.14:1.1});
        }
        for(const c of coops){
            const {x:cx,z:cz}=coopCenter(c),turn=c.yaw*Math.PI/2,odd=c.yaw&1;
            // корпус с гнездом: по X от -1.25 до 0.95, по Z ±0.75 (в своих осях)
            const lx=-.15,ox=lx*Math.cos(turn),oz=-lx*Math.sin(turn);
            if(Math.abs(cx-x)<(reach??4)&&Math.abs(cz-z)<(reach??4))list.push({x:cx+ox,z:cz+oz,w:odd?1.5:2.2,d:odd?2.2:1.5});
        }
        return list;
    }
    function blockMove(x,z,goalX,goalZ){
        if(!fences.size&&!coops.length)return {x:goalX,z:goalZ};
        const boxes=solids(x,z),radius=.22;
        function limit(start,goal,across,alongX){
            let result=goal;const forward=goal>start;
            for(const b of boxes){
                const [center,side,half,halfAcross]=alongX?[b.x,b.z,b.w/2,b.d/2]:[b.z,b.x,b.d/2,b.w/2];
                if(Math.abs(across-side)>=halfAcross+radius)continue;
                const clearance=half+radius;
                if(forward&&start<center)result=Math.min(result,Math.max(start,center-clearance));
                if(!forward&&start>center)result=Math.max(result,Math.min(start,center+clearance));
            }
            return result;
        }
        const nextX=goalX===x?x:limit(x,goalX,z,true);
        return {x:nextX,z:goalZ===z?z:limit(z,goalZ,nextX,false)};
    }

    // ---------- куры ----------
    function pickGoal(hen){
        const c=coops[hen.coop],center=coopCenter(c);
        if(hen.state==='home'){
            const cells=freeCells(hen.coop);
            if(!cells.length){hen.goal={x:center.x+1.3*Math.sin(hen.phase),z:center.z+1.3*Math.cos(hen.phase)};return;}
            // шаг на соседнюю клетку загона, чтобы не проходить сквозь забор
            const near=cells.filter(([x,z])=>Math.abs(x-Math.round(hen.x))+Math.abs(z-Math.round(hen.z))<=1);
            const [x,z]=(near.length?near:cells)[Math.floor(Math.random()*(near.length||cells.length))];
            hen.goal={x:x+(Math.random()-.5)*.7,z:z+(Math.random()-.5)*.7};
        }else if(hen.state==='loose'){
            const r=2.5+hen.loose/12,a=Math.random()*Math.PI*2,d=r*(.6+.4*Math.random());
            hen.goal={x:center.x+Math.sin(a)*d,z:center.z+Math.cos(a)*d};
        }else if(hen.state==='gone'){
            if(!hen.hideout){const a=hen.phase*7.3;hen.hideout={x:center.x+Math.sin(a)*24,z:center.z+Math.cos(a)*24};}
            const a=Math.random()*Math.PI*2;hen.goal={x:hen.hideout.x+Math.sin(a)*1.5,z:hen.hideout.z+Math.cos(a)*1.5};
        }
    }
    // Враховуємо й огорожу, зведену вже після вибору цілі.
    function crossesFence(hen,x,z){
        const a=Math.round(hen.x),b=Math.round(hen.z),u=Math.round(x),v=Math.round(z);
        if(a===u&&b===v)return false;
        const stops=k=>blocked(k)&&!(hen.state==='follow'&&fences.get(k)?.gate);
        return (a!==u&&stops(wallKey(Math.max(a,u),b,'z')))||
            (b!==v&&stops(wallKey(u,Math.max(b,v),'x')));
    }
    function updateHen(hen,dt,hero,followIndex,traffic){
        const i=hen.coop,closed=enclosed(i);
        if(hen.state==='home'&&(!closed||!inside(i,hen.x,hen.z))){hen.state='loose';hen.loose=0;hen.goal=null;dirtyAt=now();}
        if(hen.state==='loose'){
            if(closed&&inside(i,hen.x,hen.z)){hen.state='home';hen.loose=0;hen.goal=null;dirtyAt=now();}
            else if(!closed){hen.loose+=dt;if(hen.loose>farmRules.wanderMinutes*60){hen.state='gone';hen.goal=null;dirtyAt=now();}}
        }
        if(hen.state==='follow'&&closed&&inside(i,hen.x,hen.z)){
            hen.state='home';hen.loose=0;hen.goal=null;dirtyAt=now();
            message('Курица дома! Кур дома: '+hens.filter(h=>h.coop===i&&h.state==='home').length+' из '+hens.filter(h=>h.coop===i).length+'.');
        }
        let speed=.9;
        if(hen.state==='follow'){
            const back=1.1+.55*followIndex,dx=hen.x-hero.x,dz=hen.z-hero.z,d=Math.hypot(dx,dz);
            hen.goal=d>back?{x:hero.x+dx/d*back,z:hero.z+dz/d*back}:null;speed=Math.min(6,1.2+d*1.4);
        }else if(hen.state==='gone'&&!hen.goal?.far)speed=2.2;
        if(!hen.goal&&hen.state!=='follow'){
            hen.wait-=dt;if(hen.wait<=0){pickGoal(hen);hen.wait=1.5+Math.random()*3;}
        }
        const hazard=traffic?.(hen.x,hen.z,.28);
        if(hazard){
            const x=hen.x+hazard.x*2,z=hen.z+hazard.z*2;
            const goal=blockMove(hen.x,hen.z,x,z);
            hen.goal=goal;speed=2.6;
        }
        let moving=false,pace=0;
        if(hen.goal&&hen.grounded!==false){
            const dx=hen.goal.x-hen.x,dz=hen.goal.z-hen.z,d=Math.hypot(dx,dz);
            if(d<.05){hen.goal=null;if(Math.random()<.6)hen.peck=1.2;}
            else{
                const want=Math.atan2(dx,dz),delta=want-hen.heading;
                const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
                const pivot=Math.sign(turn)*Math.min(Math.abs(turn),dt*6);
                hen.heading+=pivot;
                // В развороте сначала переступаем, затем идём к цели.
                const step=Math.min(d,speed*dt*Math.max(0,Math.cos(turn-pivot)));
                const x=hen.x+dx/d*step,z=hen.z+dz/d*step;
                const gap=traffic?.(x,z,.28)?.gap??Infinity;
                if((gap>.06||gap>hazard?.gap)&&!crossesFence(hen,x,z)&&animalPassable(ground,hen.x,hen.z,x,z,.15,.85)){
                    hen.x=x;hen.z=z;moving=true;pace=dt>0?Math.max(step,.105*Math.abs(pivot))/dt:0;
                }else hen.goal=null;
            }
        }
        hen.phase+=dt*(moving?speed*9:2);hen.peck=Math.max(0,hen.peck-dt);
        supportAnimal(hen,ground,hen.heading,.13,.09,dt);
        hen.model.position.set(hen.x,hen.y,hen.z);
        hen.model.rotation.set(-hen.pitch,hen.heading,-hen.roll,'YXZ');
        animateHen(hen,dt,moving,pace);
    }

    // ---------- яйца и корм ----------
    function updateLaying(){
        const t=now(),lay=farmRules.layMinutes*60e3;
        coops.forEach((c,i)=>{
            const layers=hens.filter(h=>h.coop===i&&h.state==='home').length;
            if(!layers||!enclosed(i)||!c.fedAt){c.lastLay=t;return;}
            // Зараховуємо тільки повні інтервали, коли ще було зерно.
            const end=Math.min(t,c.fedAt+farmRules.feedHours*3600e3);
            const start=Math.max(c.lastLay,c.fedAt);
            const rounds=Math.floor((end-start)/lay);
            if(rounds>0){
                c.lastLay=start+rounds*lay;
                c.eggs=Math.min(farmRules.eggCap,c.eggs+rounds*layers);
                dirtyAt=t;
            }
            if(end<t)c.lastLay=t;
        });
    }
    function transfer(c,change,item,delta){
        const old={...c},stock=earth.family.harvest,amount=stock[item];
        Object.assign(c,change);
        if(save()){
            stock[item]=(amount||0)+delta;
            if(earth.touch()!==false)return true;
            if(amount===undefined)delete stock[item];else stock[item]=amount;
            Object.assign(c,old);
            if(!save())dirtyAt=now();
        }else Object.assign(c,old);
        message('Не вдалося зберегти. Спробуй ще раз.');
        return false;
    }
    function collectEggs(i){
        const c=coops[i];if(!c.eggs){globalThis.GameAudio?.cue?.('error');message('Яиц пока нет.');return;}
        const n=c.eggs;if(!transfer(c,{eggs:0},'egg',n))return;
        globalThis.Skills?.addXp('garden',Math.min(12,2*n));
        globalThis.GameAudio?.cue?.('item');
        message('Собрано яиц: '+n+'. Они в рюкзаке, их можно продать.');
    }
    const full=c=>now()-c.fedAt<farmRules.feedHours*3600e3/2;
    function feed(i){
        const c=coops[i],harvest=earth.family.harvest;
        if(full(c)){message('Куры ещё сыты.');return;}
        if(!(harvest.wheat>0)){globalThis.GameAudio?.cue?.('error');message('Нужна пшеница. Посади её в огороде: «Предметы → Семена».');return;}
        updateLaying();
        const t=now();if(!transfer(c,{fedAt:t,lastLay:t},'wheat',-1))return;
        globalThis.GameAudio?.cue?.('hen');message('Зерно насыпано. Куры сыты на сутки.');
    }

    // ---------- окно курятника ----------
    const css=document.createElement('style');css.textContent=`
#farm-bar{position:fixed;left:50%;transform:translateX(-50%);bottom:max(10px,env(safe-area-inset-bottom));z-index:27;display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:center;
  max-width:calc(100vw - 16px);padding:5px;border-radius:999px;background:#fbfaf5f2;border:1px solid #cfd6c6;box-shadow:0 2px 10px #0003;font:600 13px system-ui}
#farm-bar[hidden],#farm-panel[hidden]{display:none}
#farm-bar strong{margin:0 6px 0 10px;white-space:nowrap;color:#24302a}
#farm-bar button,#farm-panel button{min-height:44px;min-width:44px;padding:4px 12px;border-radius:999px;border:1px solid #cfd6c6;background:#eef1e8;color:#24302a;font:600 13px system-ui;white-space:nowrap}
#farm-bar button[aria-pressed=true]{background:#24302a;color:#fff;border-color:#24302a}
#farm-bar .fb-now img{width:46px;height:46px;object-fit:contain;display:block;border-radius:50%;background:#fff;border:2px solid #3d7a52}
#farm-bar button.fb-pic{padding:2px 8px;font-size:22px}#farm-bar button.fb-pic img{width:44px;height:36px;object-fit:contain;display:block}
#farm-bar button[aria-pressed=true].fb-pic{background:#dff0e2;border:3px solid #3d7a52;color:#24302a}
#farm-bar button.fb-done{min-width:52px;font-size:22px}
#farm-bar:has(.fb-pic){flex-wrap:nowrap}
#farm-bar button.ok,#farm-panel button.ok{background:#3d7a52;color:#fff;border-color:#3d7a52}
#farm-bar button:disabled,#farm-panel button:disabled{opacity:.5}
#farm-panel{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:29;width:min(320px,calc(100vw - 24px));padding:14px;border-radius:16px;background:#fbfaf5;border:1px solid #cfd6c6;box-shadow:0 6px 24px #0004;font:14px/1.35 system-ui;color:#24302a}
#farm-panel h2{margin:0 0 8px;font-size:17px;display:flex;justify-content:space-between;align-items:center}
#farm-panel ul{margin:0 0 10px;padding-left:18px}#farm-panel .warn{color:#b3361f;font-weight:600}
#farm-panel .row{display:flex;gap:6px;flex-wrap:wrap}
#farm-panel .fp-title{display:flex;align-items:center;gap:8px}#farm-panel .fp-title img{width:44px;height:44px;object-fit:contain}
#farm-panel .fp-grid{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:0 0 10px}
#farm-panel .fp-state{position:relative;display:flex;align-items:center;justify-content:center;min-height:68px;border-radius:14px;background:#eef3e8;border:2px solid #9cc7a4}
#farm-panel .fp-state.bad{background:#fbe9e4;border-color:#d4543c}#farm-panel .fp-state.eggs{background:#fbf6ea;border-color:#e3d3a8}
#farm-panel .fp-state>img{width:58px;height:58px;object-fit:contain}
#farm-panel .fp-state>b{position:absolute;right:4px;top:4px;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;color:#fff;background:#3d7a52;font:900 15px/1 system-ui}
#farm-panel .fp-state.bad>b{background:#d4543c}
#farm-panel .fp-hens{display:flex;flex-wrap:wrap;justify-content:center;gap:0}#farm-panel .fp-hens img{width:38px;height:38px;object-fit:contain;filter:drop-shadow(0 0 1px #5a3d1c) drop-shadow(0 0 1px #5a3d1c)}
#farm-panel .fp-hens img.away{opacity:.28;filter:grayscale(1)}#farm-panel .fp-hens i{font:800 14px system-ui;align-self:center}
#farm-panel .row button{font-size:18px!important;font-weight:800}#farm-panel .row button img{width:38px;height:38px;object-fit:contain}
html body #farm-panel [data-farm-panel=feed]::before{display:none}
#farm-panel [data-farm-panel=feed] img.fp-wheat{width:38px;height:38px}
@media(max-height:460px) and (min-width:520px){
  #farm-panel{width:500px;padding:4px 8px}
  #farm-panel .fp-grid{grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:4px}
  #farm-panel h2{margin-bottom:4px}
  #farm-panel .fp-hens img{width:30px;height:30px}
  #farm-panel .fp-state{min-height:64px}
  #farm-panel .eggs .fp-hens img{width:27px;height:27px}
  #farm-panel .fp-state>b{top:-3px;right:-3px}
}`;
    document.head.append(css);
    const bar=document.createElement('div');bar.id='farm-bar';bar.hidden=true;document.body.append(bar);
    const panel=document.createElement('section');panel.id='farm-panel';panel.hidden=true;panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label','Курятник');document.body.append(panel);
    let panelCoop=null;
    function openPanel(i){updateLaying();panelCoop=i;panel.hidden=false;renderPanel();}
    function closePanel(){panel.hidden=true;panelCoop=null;}
    function renderPanel(){
        if(panelCoop===null||!coops[panelCoop])return closePanel();
        const i=panelCoop,c=coops[i],own=hens.filter(h=>h.coop===i);
        const count=s=>own.filter(h=>h.state===s).length,closed=enclosed(i);
        const hoursLeft=Math.max(0,Math.ceil((c.fedAt+farmRules.feedHours*3600e3-now())/3600e3));
        // Окно картинками (T4 №3): забор, куры, зерно, яйца — у каждого ✓ зелёным или ! красным.
        // Слова остаются в title/aria-label для взрослого и голоса.
        const home=count('home'),hungry=!fed(c);
        const sayHens='Куры дома: '+home+' из '+own.length+(count('gone')?' · в лесу: '+count('gone'):'')+(count('loose')?' · бродят: '+count('loose'):'')+(count('follow')?' · идут за тобой: '+count('follow'):'');
        const state=(ok,img,say,extra='')=>`<div class="fp-state ${ok?'ok':'bad'}" title="${say}" aria-label="${say}"><img alt="" src="${img}">${extra}<b>${ok?'✓':'!'}</b></div>`;
        const hensRow=own.map(h=>`<img alt="" class="${h.state==='home'?'':'away'}" src="../ui/toys/hen.webp">`).join('');
        const eggRow=c.eggs?Array.from({length:Math.min(c.eggs,6)},()=>'<img alt="" src="../ui/toys/egg.webp">').join('')+(c.eggs>6?'<i>+'+(c.eggs-6)+'</i>':''):'';
        const html=`<h2><span class="fp-title"><img alt="" src="icons/farm/coop.webp">Курятник</span> <button type="button" data-farm-panel="close" aria-label="Закрыть">×</button></h2>
<div class="fp-grid">
${state(closed,'icons/farm/fence-wood.webp',closed?'Загон закрыт — куры не разбегаются.':'Нет забора! Куры разбегаются. Поставь забор вокруг курятника.')}
<div class="fp-state ${home===own.length?'ok':'bad'}" title="${sayHens}" aria-label="${sayHens}"><span class="fp-hens">${hensRow}</span><b>${home===own.length?'✓':'!'}</b></div>
${state(!hungry,'models/harvest-wheat.png',hungry?'Куры голодные и не несутся. Насыпь зерно (1 пшеница).':'Сыты ещё примерно '+hoursLeft+' ч.')}
<div class="fp-state eggs" title="Яиц в гнезде: ${c.eggs}" aria-label="Яиц в гнезде: ${c.eggs}"><span class="fp-hens">${eggRow||'<img alt="" class="away" src="../ui/toys/egg.webp">'}</span></div>
</div>
<div class="row">${closed?'':'<button type="button" class="ok" data-farm-panel="fence" aria-label="Поставить забор" title="Поставить забор"><img alt="" src="icons/farm/fence-wood.webp"></button>'}
<button type="button" ${closed&&c.eggs?'class="ok"':''} data-farm-panel="eggs" ${c.eggs?'':'disabled'} aria-label="Собрать яйца (${c.eggs})" title="Собрать яйца">${c.eggs}</button>
<button type="button" ${closed&&!c.eggs&&hungry?'class="ok"':''} data-farm-panel="feed" ${full(c)?'disabled':''} aria-label="Насыпать зерно, пшеницы: ${earth.family.harvest.wheat||0}" title="Насыпать зерно"><img alt="" class="fp-wheat" src="models/harvest-wheat.png">${earth.family.harvest.wheat||0}</button></div>`;
        if(panel.dataset.html!==html){panel.dataset.html=html;panel.innerHTML=html;}
    }
    panel.addEventListener('click',e=>{
        const b=e.target.closest('[data-farm-panel]');if(!b)return;const i=panelCoop,act=b.dataset.farmPanel;
        if(act==='close')return closePanel();
        if(act==='eggs')collectEggs(i);
        if(act==='feed')feed(i);
        if(act==='fence'){closePanel();start('fence');return;}
        renderPanel();
    });

    // ---------- режимы стройки ----------
    const labels={coop:'Курятник · ₵ '+farmPrices.coop,get fence(){const st=fenceStyles[fenceStyle];return st.name+' · ₵ '+st.price+' за метр';},gate:'Калитка · ₵ '+farmPrices.gate,remove:'Убрать забор или курятник'};
    const hints={coop:'Коснись земли, где поставить курятник (2 × 2 м).',fence:'Протяни пальцем вдоль края клеток. Забор должен замкнуться вокруг курятника.',
        gate:'Коснись забора или края клетки, где нужна калитка.',remove:'Коснись забора, калитки или курятника. Вернётся половина цены.'};
    function start(m,style){
        if(style&&Object.hasOwn(fenceStyles,style))fenceStyle=style;
        closeCatalog?.();closePanel();mode=m;plan=null;pressed=null;showPreview(null);ghost(null);renderBar();message(hints[m]);
    }
    function stop(){mode=null;plan=null;pressed=null;showPreview(null);ghost(null);bar.hidden=true;}
    // Полоска стройки забора — картинками (T4 №5): что строим, забор / калитка / убрать, ✓ готово.
    const modeArt=m=>m==='fence'?'icons/farm/fence-'+(fenceStyle==='rustic'?'rustic':'wood')+'.webp':
        {gate:'icons/farm/gate.webp',remove:'icons/farm/fence-remove.webp',coop:'icons/farm/coop.webp'}[m];
    const modeWord={get fence(){return fenceStyles[fenceStyle].name;},gate:'Калитка',remove:'Убрать'};
    function renderBar(){
        bar.hidden=!mode;if(!mode)return;
        const pic=m=>`<img alt="" src="${modeArt(m)}">`;
        const tool=m=>`<button type="button" class="fb-pic" data-farm-mode="${m}" aria-pressed="${mode===m}" aria-label="${modeWord[m]}" title="${modeWord[m]}">${pic(m)}</button>`;
        let confirm='';
        if(plan){
            const money=(plan.caption.match(/\+?₵ \d+/)||[''])[0];
            confirm=`<button type="button" class="fb-pic" data-farm-bar="turn" ${plan.kind==='coop'?'':'hidden'} aria-label="Повернуть">↻</button>
<button type="button" class="ok" data-farm-bar="apply" ${plan.reason?'disabled':''} aria-label="${plan.reason||plan.caption}" title="${plan.reason||plan.caption}">${plan.reason?'⊘':'✓ '+money}</button><button type="button" data-farm-bar="discard" aria-label="Отменить">✕</button>`;
        }
        // Картинка «что строим» нужна только при подтверждении: в выборе её показывает нажатая кнопка.
        const now=confirm||mode==='coop'?`<strong class="fb-now" title="${labels[mode]}" aria-label="${labels[mode]}">${pic(mode)}</strong>`:'';
        const done='<button type="button" class="ok fb-done" data-farm-bar="done" aria-label="Готово" title="Готово">✓</button>';
        bar.innerHTML=`${now}${confirm||tool('fence')+tool('gate')+tool('remove')+done}`;
    }
    bar.addEventListener('click',e=>{
        const b=e.target.closest('button');if(!b)return;
        if(b.dataset.farmMode)return start(b.dataset.farmMode);
        const act=b.dataset.farmBar;
        if(act==='done')return stop();
        if(act==='discard'){plan=null;showPreview(null);ghost(null);renderBar();message(hints[mode]);return;}
        if(act==='turn'&&plan?.kind==='coop'){plan=coopPlan(plan.x,plan.z,(plan.yaw+1)&3);ghost(plan);renderBar();return;}
        if(act==='apply'&&plan&&!plan.reason)apply();
    });

    // Призрак курятника на выбранном месте.
    let ghostGroup=null;
    function ghost(p){
        if(ghostGroup){root.remove(ghostGroup);ghostGroup=null;}
        if(!p||p.kind!=='coop')return;
        ghostGroup=buildCoop({x:p.x,z:p.z,yaw:p.yaw,eggs:0},-1);
        ghostGroup.traverse(o=>{if(o.isMesh)o.material=p.reason?previewBad:previewOk;});
    }
    function coopPlan(x,z,yaw=0){ // lastHero объявлен ниже, к моменту касания уже есть
        const cells=[[x,z],[x+1,z],[x,z+1],[x+1,z+1]];
        let reason=null;
        if(cells.some(([a,b])=>globalThis.landOwns&&!globalThis.landOwns(a,b)))reason='🔒 Это не твоя земля: купи участок у таблички «Продаётся»';
        else if(cells.some(([a,b])=>!earth.workable(a,b)||earth.bedAt(a,b)||earth.landscapeAt(a,b)))reason='Здесь нельзя: нужна свободная ровная земля';
        else if(lastHero&&lastHero.x>x-.9&&lastHero.x<x+1.9&&lastHero.z>z-.9&&lastHero.z<z+1.9)reason='Отойди, ты стоишь на этом месте';
        else if(coops.some(c=>Math.abs(c.x-x)<3&&Math.abs(c.z-z)<3))reason='Слишком близко к другому курятнику';
        else if([wallKey(x+1,z,'z'),wallKey(x+1,z+1,'z'),wallKey(x,z+1,'x'),wallKey(x+1,z+1,'x')].some(k=>fences.has(k)))reason='Внутри курятника стоит забор';
        else if(earth.family.coins<farmPrices.coop)reason='Не хватает ₵ '+(farmPrices.coop-earth.family.coins);
        return {kind:'coop',x,z,yaw,reason,caption:'Купить · ₵ '+farmPrices.coop};
    }
    const insideCoop=e=>coops.some(c=>(e.axis==='z'&&e.x===c.x+1&&(e.z===c.z||e.z===c.z+1))||(e.axis==='x'&&e.z===c.z+1&&(e.x===c.x||e.x===c.x+1)));
    function fencePlan(anchor,end){
        const alongX=anchor.axis==='x',from=Math.min(alongX?anchor.x:anchor.z,end),to=Math.max(alongX?anchor.x:anchor.z,end);
        const edges=[];
        for(let n=from;n<=to&&edges.length<60;n++){
            const e={x:alongX?n:anchor.x,z:alongX?anchor.z:n,axis:anchor.axis,gate:false,style:fenceStyle};
            if(!fences.has(wallKey(e.x,e.z,e.axis))&&!earth.walls.has(wallKey(e.x,e.z,e.axis))&&!insideCoop(e))edges.push(e);
        }
        const cost=edges.length*fenceStyles[fenceStyle].price;
        const reason=!edges.length?'Здесь уже есть забор':earth.family.coins<cost?'Не хватает ₵ '+(cost-earth.family.coins):null;
        return {kind:'fence',anchor,end,edges,cost,reason,caption:'Построить '+edges.length+' м · ₵ '+cost};
    }
    function edgeAt(p){return p?nearestWallEdge(p):null;}
    function coopAt(p){return coops.findIndex(c=>p&&p.x>c.x-.5&&p.x<c.x+1.5&&p.z>c.z-.5&&p.z<c.z+1.5);}
    function down(p){if(!mode||!p)return;pressed={p,moved:false};if(mode==='fence'){plan=fencePlan(edgeAt(p),null);plan.end=edgeAlong(plan.anchor,p);plan=fencePlan(plan.anchor,plan.end);showPreview(plan.edges,!!plan.reason);renderBar();}}
    function edgeAlong(a,p){return Math.round(a.axis==='x'?p.x:p.z);}
    function move(p){
        if(!mode||!pressed||!p)return;
        if(mode==='fence'&&plan?.kind==='fence'){const end=edgeAlong(plan.anchor,p);if(end!==plan.end){plan=fencePlan(plan.anchor,end);showPreview(plan.edges,!!plan.reason);renderBar();}}
        if(mode==='coop'){plan=coopPlan(Math.round(p.x-.5),Math.round(p.z-.5),plan?.yaw||0);ghost(plan);renderBar();}
    }
    function up(p){
        if(!mode)return;const was=pressed;pressed=null;if(!p&&!was)return;p=p||was.p;
        if(mode==='coop'){plan=coopPlan(Math.round(p.x-.5),Math.round(p.z-.5),plan?.yaw||0);ghost(plan);renderBar();message(plan.reason?plan.reason+'.':'Натисни ✓, щоб поставити курник.');}
        else if(mode==='fence'){if(plan)message(plan.reason?plan.reason+'.':'Натисни ✓, щоб поставити паркан.');renderBar();}
        else if(mode==='gate'){
            const e=edgeAt(p),old=fences.get(wallKey(e.x,e.z,e.axis));
            if(old?.gate){message('Здесь уже калитка.');return;}
            if(insideCoop(e)||earth.walls.has(wallKey(e.x,e.z,e.axis))){message('Здесь калитку не поставить.');return;}
            const cost=Math.max(0,farmPrices.gate-(old?fencePrice(old):0));
            plan={kind:'gate',edge:e,cost,reason:earth.family.coins<cost?'Не хватает ₵ '+(cost-earth.family.coins):null,caption:'Поставить калитку · ₵ '+cost};
            showPreview([{...e,gate:true}],!!plan.reason);renderBar();
        }else if(mode==='remove'){
            const i=coopAt(p);
            if(i>=0){plan={kind:'removeCoop',coop:i,caption:'Убрать курятник · +₵ '+Math.floor(farmPrices.coop/2)};renderBar();message('Куры уйдут вместе с курятником.');return;}
            const e=edgeAt(p),old=fences.get(wallKey(e.x,e.z,e.axis));
            if(!old&&wrecks.has(wallKey(e.x,e.z,e.axis))){plan={kind:'removeWreck',edge:e,caption:'Убрать обломки'};renderBar();message('Сломанный забор уберём бесплатно.');return;}
            if(!old){message('Здесь нет забора.');return;}
            plan={kind:'removeFence',edge:old,caption:'Убрать · +₵ '+Math.floor(fencePrice(old)/2)};
            showPreview([old],true);renderBar();
        }
    }
    function apply(){
        const p=plan;plan=null;showPreview(null);ghost(null);
        if(p.kind==='coop'){
            if(!pay(farmPrices.coop))return renderBar();
            // В новом курятнике зерна на полдня: пшеницу можно насыпать сразу (feed).
            const c={x:p.x,z:p.z,yaw:p.yaw,fedAt:now()-farmRules.feedHours*3600e3/2,lastLay:now(),eggs:0};coops.push(c);const i=coops.length-1;
            const {x,z}=coopCenter(c);
            const first=Math.floor(Math.random()*henBreeds.length);
            for(let k=0;k<farmRules.hens;k++)hens.push(makeHen(i,x+Math.sin(k*2.1)*1.6,z+Math.cos(k*2.1)*1.6,'home',first+k));
            refreshCoops();fenceRevision++;save();
            start('fence');
            message('Курятник куплен, в нём 3 курицы! Теперь протяни забор вокруг курятника, иначе куры разбегутся.');return;
        }
        if(p.kind==='fence'){
            if(!pay(p.cost))return renderBar();
            for(const e of p.edges){fences.set(wallKey(e.x,e.z,e.axis),e);clearWreck(e);}
            fenceRevision++;refreshFences();save();
            const open=coops.map((c,i)=>i).filter(i=>!enclosed(i));
            message(coops.length&&!open.length?'Загон закрыт! Куры больше не разбегутся.':'Забор поставлен: '+p.edges.length+' м.'+(coops.length?' Загон пока не замкнут.':''));
        }
        if(p.kind==='gate'){
            if(!pay(p.cost))return renderBar();
            fences.set(wallKey(p.edge.x,p.edge.z,p.edge.axis),{...p.edge,gate:true});clearWreck(p.edge);fenceRevision++;refreshFences();save();message('Калитка готова.');
        }
        if(p.kind==='removeWreck'){clearWreck(p.edge);refreshWrecks();save();message('Обломки убраны.');}
        if(p.kind==='removeFence'){
            fences.delete(wallKey(p.edge.x,p.edge.z,p.edge.axis));fenceRevision++;refreshFences();
            refund(Math.floor(fencePrice(p.edge)/2));save();message('Убрано.');
        }
        if(p.kind==='removeCoop'){
            const i=p.coop;coops.splice(i,1);
            hens=hens.filter(h=>{if(h.coop===i){root.remove(h.model);return false;}if(h.coop>i)h.coop--;return true;});
            refreshCoops();fenceRevision++;refund(Math.floor(farmPrices.coop/2));save();message('Курятник убран.');
        }
        renderBar();
    }

    // ---------- каталог ----------
    const menu=document.querySelector('#landscape-menu');
    const root0=menu?.querySelector('[data-page="root"]');
    if(root0&&!menu.querySelector('[data-page="farm"]')){
        const open=document.createElement('button');open.type='button';open.dataset.open='farm';open.dataset.art='outdoors-shed';open.innerHTML='<span>Ферма</span>';
        root0.querySelector('[data-open="tools"]')?.before(open)??root0.append(open);
        const page=document.createElement('div');page.className='garden-options';page.dataset.page='farm';page.dataset.title='Ферма';page.dataset.parent='root';page.hidden=true;
        page.innerHTML=`<button type="button" data-farm="coop" data-art="farm-coop"><span>Курятник</span><small>₵ ${farmPrices.coop} · 3 курицы</small></button>
${Object.entries(fenceStyles).map(([id,st])=>`<button type="button" data-farm="fence" data-style="${id}" data-art="${st.art}"><span>${st.name}</span><small>₵ ${st.price} за метр</small></button>`).join('')}
<button type="button" data-farm="gate" data-art="farm-gate"><span>Калитка</span><small>₵ ${farmPrices.gate}</small></button>
<button type="button" data-farm="remove" data-art="farm-remove"><span>Убрать</span><small>вернётся половина</small></button>`;
        menu.querySelector('[data-page="tools"]')?.before(page)??menu.append(page);
        page.addEventListener('click',e=>{const b=e.target.closest('[data-farm]');if(b)start(b.dataset.farm,b.dataset.style);});
    }

    // ---------- касания вне режима стройки ----------
    const spot=new THREE.Vector3();
    function tap(ray,hero){
        if(mode)return false;
        for(const g of coopGroups){
            const sign=g.userData.sign;
            if(sign.visible&&ray.ray.distanceSqToPoint(spot.copy(g.position).add(sign.position))<.48*.48){
                openPanel(g.userData.coop);return true;
            }
        }
        // Курица маленькая: ловим касание рядом с ней, а не только точно по перьям.
        let hen=null,best=.45*.45;
        for(const h of hens){
            spot.set(h.x,ground(h.x,h.z)+.25,h.z);const d=ray.ray.distanceSqToPoint(spot);
            if(d<best){best=d;hen=h;}
        }
        {
            if(hen){
                if(hen.state==='home'){message('Ко-ко-ко! Курица дома.');return true;}
                if(hen.state==='follow'){message('Курица уже идёт за тобой. Отведи её в загон.');return true;}
                if(Math.hypot(hen.x-hero.x,hen.z-hero.z)>farmRules.catchDistance){message('Подойди к курице поближе.');return true;}
                hen.state='follow';hen.goal=null;dirtyAt=now();
                message(enclosed(hen.coop)?'Поймал! Курица идёт за тобой. Зайди с ней в загон.':'Поймал! Но загона нет — поставь забор вокруг курятника.');
                return true;
            }
        }
        // Курятник открывается касанием по любой его части, крыше в том числе.
        let coop=-1,near=1.25*1.25;
        coopGroups.forEach((g,i)=>{spot.copy(g.position);spot.y+=1.1;const d=ray.ray.distanceSqToPoint(spot);if(d<near){near=d;coop=i;}});
        if(coop>=0){openPanel(coop);return true;}
        return false;
    }

    // ---------- кадр ----------
    let clock=0;
    let lastHero=null;
    function update(dt,hero,traffic){
        clock+=dt;lastHero=hero;animateWrecks();
        if(lastTerrain!==earth.terrainRevision||lastWild!==earth.wildRevision){
            lastTerrain=earth.terrainRevision;lastWild=earth.wildRevision;
            coopGroups.forEach((g,i)=>placeCoop(g,coops[i]));
            for(const mesh of fenceMeshes){
                mesh.userData.edges.forEach((edge,i)=>mesh.setMatrixAt(i,edgePose(edge)));
                mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
            }
            if(leafMesh){placeLeaves();leafMesh.boundingSphere.radius+=1;}
        }
        swingGates(dt,hero);
        let followIndex=0;
        for(const hen of hens)updateHen(hen,dt,hero,hen.state==='follow'?followIndex++:0,traffic);
        if(clock>1){clock=0;updateLaying();if(!panel.hidden)renderPanel();}
        coops.forEach((c,i)=>{
            const g=coopGroups[i];if(!g)return;
            const own=hens.filter(h=>h.coop===i),away=own.filter(h=>h.state!=='home').length;
            const sign=!enclosed(i)?['Куры разбегаются! Поставь забор','#c2412b','fence']:away?['Сбежало кур: '+away,'#c27a1f','hen',String(away)]:
                !fed(c)?['Куры голодные — насыпь зерно','#b8862a','feed']:c.eggs?['Яиц: '+c.eggs,'#3d7a52','egg',String(c.eggs)]:[null,''];
            g.userData.sign.userData.set(...sign);
            g.userData.eggs.forEach((e,k)=>e.visible=k<c.eggs);
        });
        if(dirtyAt&&now()-dirtyAt>300){dirtyAt=0;save();}
    }
    setInterval(()=>{if(hens.some(h=>h.state!=='home'))save();},10000);

    load();updateLaying();
    ready.then(()=>{refreshCoops();refreshFences();});
    return {down,move,up,tap,update,start,stop,ready,blockMove,
        // все сплошные части фермы (для общих столкновений collision.js)
        solids:(x0,z0,x1,z1)=>solids((x0+x1)/2,(z0+z1)/2,Math.max(x1-x0,z1-z0)/2+3),
        get active(){return !!mode;},
        focus(p){const c=coops[0];return c?coopCenter(c):p;},
        get coops(){return coops;},get hens(){return hens;},fences,wrecks,smash,enclosed,fenced,debris,
        // Готовые части для чужого хутора (country-life.js): курятник, курица, пролёт забора.
        props:{coop:makeCoopModel,hen:henModel,animateHen,fence:id=>({geometry:geometryOf(id),material:materialOf(id)})}};
}

// Поки косуля йшла, дитина могла добудувати паркан чи пересадити грядку.
function farmGarden(earth,farm){
    const edible=b=>b?.crop&&!b.dead&&b.covered&&!globalThis.WorldWeather?.winter&&
        earth.growth(b)>=.4&&!farm.fenced(b.x,b.z);
    return {
        beds(){
            const out=[];
            for(const b of earth.beds.values())if(edible(b))out.push({x:b.x,z:b.z,crop:b.crop,planted:b.planted});
            return out;
        },
        eat(target){
            const b=earth.bedAt(target.x,target.z);
            if(!edible(b)||b.crop!==target.crop||b.planted!==target.planted)return null;
            return earth.graze(b.x,b.z);
        }
    };
}
