'use strict';
// Живые пекарня и кафе в «Центре» (крючок VenueCrew в city-venues.js, как сотрудники больницы).
// Пекарня: пекарь месит тесто у стола, несёт хлеб или пиццу на лопате в кирпичную печь,
// ждёт, достаёт готовое и кладёт на прилавок; заходят покупатели и уносят хлеб.
// Кафе: бариста варит кофе, официант несёт чашку гостю за столиком, гости приходят и уходят.
// Игрок нажимает на работника (или печь): окно картинками «купить» и «помочь».
// Еда — модели Poly Haven (CC0, models/bakery-food.glb, tools/bakery-food.mjs), пицца и
// печь собраны из простых форм с фактурами Poly Haven (кирпич large_red_bricks, доски).
// Координаты внутри здания: u — вдоль фасада, v — от центра к двери (+Z), пол = 0.
const VenueKitchen=(()=>{
    const tau=Math.PI*2;
    const pay=()=>globalThis.GameBalance?.jobs?.bakeHelp??6;
    const coffeePay=()=>globalThis.GameBalance?.jobs?.coffeeHelp??4;
    const helpsPerDay=8;   // за игровые сутки (TownLife.day минут), дальше «спасибо, хватит»
    const KEY='riverside.walk.kitchen.v1';
    // Что продаёт пекарня: картинка (icons/food/<id>.webp) и номер блюда в cityMeals.bakery.
    const bakeryMenu=[['bun',0],['pirozhok',1],['berry_cake',2],['croissant',3],['pizza',4]];
    // Что можно испечь с пекарем.
    const bakes=[['bread','Хлеб'],['pizza','Пицца'],['croissant','Круассаны']];
    const cafeArt=['kitchen-eggs','kitchen-soup','kitchen-salad','kitchen-soup','kitchen-pan'];

    function load(){try{return JSON.parse(localStorage.getItem(KEY))||{};}catch{return {};}}
    function today(){
        const t=globalThis.TownLife;
        try{return t?Math.floor(t.clock({getItem:k=>localStorage.getItem(k),setItem:()=>{}})()/t.day):new Date().toDateString();}
        catch{return new Date().toDateString();}
    }
    function helpsLeft(){const s=load();return s.day===today()?Math.max(0,helpsPerDay-(s.n||0)):helpsPerDay;}
    function countHelp(){
        const s=load(),d=today();
        if(s.day!==d){s.day=d;s.n=0;}
        s.n=(s.n||0)+1;s.total=(s.total||0)+1;
        try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}
    }

    // ---------- еда ----------
    let doc=null;
    function foodModels(THREE){
        doc??=new Promise(resolve=>{
            if(!THREE.GLTFLoader)return resolve({});
            new THREE.GLTFLoader().loadAsync('models/bakery-food.glb').then(({scene})=>{
                const map={};
                for(const node of scene.children){
                    node.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
                    map[node.name]=node;
                }
                resolve(map);
            }).catch(e=>{console.warn('Еда пекарни не загрузилась',e);resolve({});});
        });
        return doc;
    }
    // Поставить вещь опорой на (0,0,0) и подогнать по самой длинной стороне.
    function fit(THREE,obj,size){
        const box=new THREE.Box3().setFromObject(obj),s=box.getSize(new THREE.Vector3());
        const k=size/Math.max(s.x,s.z,1e-4),holder=new THREE.Group();
        obj.position.set(0,0,0);obj.updateMatrixWorld(true);
        const c=box.getCenter(new THREE.Vector3());
        obj.position.set(-c.x*k,-box.min.y*k,-c.z*k);obj.scale.multiplyScalar(k);
        holder.add(obj);
        return holder;
    }
    const canvases=new Map();
    function paint(THREE,key,draw,size=256){
        if(!canvases.has(key)){
            const c=document.createElement('canvas');c.width=c.height=size;
            const g=c.getContext?.('2d');if(!g)return null;   // без холста (проверки в Node) — без картинки
            draw(g,size);
            const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
            canvases.set(key,t);
        }
        return canvases.get(key);
    }
    // Детерминированный шум, чтобы пицца выглядела одинаково у всех.
    function rnd(seed){let s=seed>>>0;return ()=>((s=Math.imul(s^s>>>15,2246822519)^Math.imul(s^s>>>13,3266489917))>>>0)/4294967296;}
    function pizzaTexture(THREE,baked){
        return paint(THREE,'pizza'+(baked?1:0),(g,n)=>{
            const r=rnd(7),c=n/2;
            g.fillStyle=baked?'#c98744':'#e8d3a6';g.fillRect(0,0,n,n);
            // Соус
            g.fillStyle=baked?'#a62c1a':'#c4402a';g.beginPath();g.arc(c,c,n*.43,0,tau);g.fill();
            for(let i=0;i<500;i++){const a=r()*tau,d=Math.sqrt(r())*n*.43;
                g.fillStyle=`rgba(${120+r()*60|0},${20+r()*30|0},${10+r()*20|0},.35)`;
                g.fillRect(c+Math.cos(a)*d,c+Math.sin(a)*d,3,3);}
            // Сыр
            for(let i=0;i<46;i++){const a=r()*tau,d=Math.sqrt(r())*n*.37,s=n*(.03+r()*.05);
                g.fillStyle=baked?`rgba(${240},${200+r()*30|0},${110+r()*40|0},.92)`:'rgba(250,246,232,.95)';
                g.beginPath();g.ellipse(c+Math.cos(a)*d,c+Math.sin(a)*d,s,s*.7,r()*3,0,tau);g.fill();}
            if(baked)for(let i=0;i<40;i++){const a=r()*tau,d=Math.sqrt(r())*n*.36;
                g.fillStyle='rgba(150,85,30,.45)';g.beginPath();g.arc(c+Math.cos(a)*d,c+Math.sin(a)*d,1.5+r()*3,0,tau);g.fill();}
            // Колбаска и базилик
            for(let i=0;i<9;i++){const a=i*tau/9+r()*.4,d=n*(i%3?.27:.13);
                const x=c+Math.cos(a)*d,y=c+Math.sin(a)*d;
                g.fillStyle=baked?'#8e2419':'#b13a2f';g.beginPath();g.arc(x,y,n*.045,0,tau);g.fill();
                g.fillStyle='rgba(60,10,8,.35)';for(let k=0;k<4;k++)g.fillRect(x+(r()-.5)*n*.05,y+(r()-.5)*n*.05,2,2);}
            for(let i=0;i<5;i++){const a=r()*tau,d=n*(.1+r()*.25);
                g.fillStyle=baked?'#2f5a22':'#3f7d2c';g.beginPath();
                g.ellipse(c+Math.cos(a)*d,c+Math.sin(a)*d,n*.03,n*.015,r()*3,0,tau);g.fill();}
        });
    }
    const mats=new Map();
    function mat(THREE,key,make){if(!mats.has(key))mats.set(key,make());return mats.get(key);}
    function pizza(THREE,baked){
        const g=new THREE.Group(),R=.16;
        const top=new THREE.Mesh(new THREE.CylinderGeometry(R,R,.012,32),[
            mat(THREE,'crust'+baked,()=>new THREE.MeshStandardMaterial({color:baked?0xc48a4c:0xe9d6ad,roughness:.9})),
            mat(THREE,'pizza'+baked,()=>new THREE.MeshStandardMaterial({map:pizzaTexture(THREE,baked),roughness:.75})),
            mat(THREE,'crust'+baked,()=>null)]);
        top.position.y=.006;g.add(top);
        const rim=new THREE.Mesh(new THREE.TorusGeometry(R-.006,.012,8,40),mats.get('crust'+baked));
        rim.rotation.x=Math.PI/2;rim.position.y=.014;g.add(rim);
        g.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
        g.userData.food='pizza';
        return g;
    }
    function dough(THREE){return mat(THREE,'dough',()=>new THREE.MeshStandardMaterial({color:0xeee0c2,roughness:.95}));}
    // Готовая вещь (baked) или сырое тесто той же формы.
    async function food(THREE,id,baked=true){
        if(id==='pizza')return pizza(THREE,baked);
        if(id==='coffee')return cup(THREE);
        const M=await foodModels(THREE);
        const src={bread:'bun',bun:'bun',pirozhok:'bun',croissant:'croissant',berry_cake:'berry_cake',carrot_cake:'carrot_cake',board:'board'}[id];
        if(!M[src]){
            // Нет файла: простая форма, чтобы игра не ломалась.
            const m=new THREE.Mesh(new THREE.SphereGeometry(.06,12,8),baked?new THREE.MeshStandardMaterial({color:0xc7843f}):dough(THREE));
            m.position.y=.04;const g=new THREE.Group();g.add(m);return g;
        }
        const copy=M[src].clone(true);
        if(!baked)copy.traverse(m=>{if(m.isMesh)m.material=dough(THREE);});
        // Одна модель булочки — три разных изделия: подрумянить корку под каждое.
        const crust={bread:0xc98a4a,bun:0xf2c486,pirozhok:0xe0a052}[id];
        if(baked&&crust)copy.traverse(m=>{if(m.isMesh)m.material=mat(THREE,'crust-'+id,()=>{const c=m.material.clone();c.color.setHex(crust);return c;});});
        const size={bread:.27,bun:.11,pirozhok:.13,croissant:.15,berry_cake:.24,carrot_cake:.22,board:.42}[id];
        const g=fit(THREE,copy,size);
        if(id==='bread'){copy.parent.scale.set(1,.95,.42);}       // булочка → батон
        if(id==='pirozhok'){copy.parent.scale.set(1,.62,.5);}
        g.userData.food=id;
        return g;
    }
    function cup(THREE){
        const g=new THREE.Group();
        const white=mat(THREE,'china',()=>new THREE.MeshStandardMaterial({color:0xf4f1ea,roughness:.35}));
        const coffee=mat(THREE,'coffee',()=>new THREE.MeshStandardMaterial({color:0x5a3520,roughness:.3}));
        const saucer=new THREE.Mesh(new THREE.CylinderGeometry(.07,.06,.01,20),white);saucer.position.y=.005;
        const body=new THREE.Mesh(new THREE.CylinderGeometry(.042,.032,.07,20,1,true),white);body.position.y=.045;
        const bottom=new THREE.Mesh(new THREE.CircleGeometry(.032,16),white);bottom.rotation.x=-Math.PI/2;bottom.position.y=.011;
        const top=new THREE.Mesh(new THREE.CircleGeometry(.039,20),coffee);top.rotation.x=-Math.PI/2;top.position.y=.07;
        const handle=new THREE.Mesh(new THREE.TorusGeometry(.017,.005,6,12,Math.PI*1.3),white);
        handle.position.set(.045,.045,0);handle.rotation.z=-Math.PI*.65;
        body.material.side=THREE.DoubleSide;
        g.add(saucer,body,bottom,top,handle);
        g.traverse(m=>{if(m.isMesh)m.castShadow=true;});
        g.userData.food='coffee';
        return g;
    }

    // ---------- мебель кухни ----------
    function texture(THREE,file,repeat){
        return mat(THREE,'tex:'+file+repeat,()=>{
            const t=new THREE.TextureLoader().load(file);
            t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat,repeat);t.anisotropy=4;
            return t;
        });
    }
    // Кирпичная печь: основание, купол, свод устья, труба. Огонь — светящийся материал (без
    // новых ламп: добавленный свет пересобрал бы все материалы города и дёрнул кадр).
    function oven(THREE){
        const g=new THREE.Group();
        const brick=mat(THREE,'brick',()=>new THREE.MeshLambertMaterial({map:texture(THREE,'decor/large_red_bricks.jpg',1)}));
        const dome=mat(THREE,'brickDome',()=>new THREE.MeshLambertMaterial({map:texture(THREE,'decor/large_red_bricks.jpg',2)}));
        const stone=mat(THREE,'hearth',()=>new THREE.MeshLambertMaterial({map:texture(THREE,'decor/sandstone_blocks_08.jpg',1)}));
        const soot=mat(THREE,'soot',()=>new THREE.MeshLambertMaterial({color:0x1c1512}));
        const fire=new THREE.MeshLambertMaterial({color:0x2a0d04,emissive:0xff6a1c,emissiveIntensity:.6});
        const base=new THREE.Mesh(new THREE.BoxGeometry(1,.78,.95),brick);base.position.y=.39;
        const slab=new THREE.Mesh(new THREE.BoxGeometry(1.06,.08,1.01),stone);slab.position.y=.82;
        const cap=new THREE.Mesh(new THREE.SphereGeometry(.47,24,12,0,tau,0,Math.PI/2),dome);
        cap.scale.set(1,.82,1);cap.position.set(0,.86,-.02);
        // Устье: арка на передней стороне купола.
        const arch=new THREE.Shape();
        arch.moveTo(-.2,0);arch.lineTo(-.2,.13);arch.absarc(0,.13,.2,Math.PI,0,true);arch.lineTo(.2,0);arch.lineTo(-.2,0);
        const mouth=new THREE.Mesh(new THREE.ShapeGeometry(arch,12),fire);mouth.position.set(0,.865,.43);
        const frame=new THREE.Mesh(new THREE.TorusGeometry(.215,.035,6,16,Math.PI),stone);frame.position.set(0,.995,.435);
        const flue=new THREE.Mesh(new THREE.CylinderGeometry(.09,.1,.75,12),brick);flue.position.set(0,1.55,-.18);
        const ledge=new THREE.Mesh(new THREE.BoxGeometry(.56,.04,.18),stone);ledge.position.set(0,.84,.55);
        const ash=new THREE.Mesh(new THREE.BoxGeometry(.42,.2,.02),soot);ash.position.set(0,.3,.48);
        g.add(base,slab,cap,mouth,frame,flue,ledge,ash);
        // Поленница сбоку.
        const wood=mat(THREE,'logs',()=>new THREE.MeshLambertMaterial({color:0x7a5130}));
        for(let i=0;i<5;i++){
            const log=new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,.36,8),wood);
            log.rotation.x=Math.PI/2;log.position.set(-.5+.02,.05+(i>2?.085:0),.62-.0+((i%3)-1)*.095);
            log.position.x=-.56;
            g.add(log);
        }
        g.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
        g.userData.fire=fire;
        return g;
    }
    function worktable(THREE){
        const g=new THREE.Group();
        const top=mat(THREE,'tabletop',()=>new THREE.MeshLambertMaterial({map:texture(THREE,'decor/oak_wood_planks.jpg',1)}));
        const leg=mat(THREE,'tableleg',()=>new THREE.MeshLambertMaterial({color:0x6a4429}));
        const flour=mat(THREE,'flour',()=>new THREE.MeshLambertMaterial({color:0xf7f3ea,transparent:true,opacity:.85}));
        const board=new THREE.Mesh(new THREE.BoxGeometry(1.1,.06,.6),top);board.position.y=.87;g.add(board);
        for(const x of [-.5,.5])for(const z of [-.24,.24]){
            const l=new THREE.Mesh(new THREE.BoxGeometry(.06,.84,.06),leg);l.position.set(x,.42,z);g.add(l);
        }
        const shelf=new THREE.Mesh(new THREE.BoxGeometry(1,.03,.5),top);shelf.position.y=.2;g.add(shelf);
        const dust=new THREE.Mesh(new THREE.CircleGeometry(.2,20),flour);dust.rotation.x=-Math.PI/2;dust.position.set(.1,.902,.05);dust.scale.set(1.4,1,1);g.add(dust);
        // Скалка и мешок муки.
        const pin=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.42,10),leg);pin.rotation.z=Math.PI/2;pin.position.set(-.3,.925,-.16);g.add(pin);
        const sack=new THREE.Mesh(new THREE.SphereGeometry(.17,12,8),mat(THREE,'sack',()=>new THREE.MeshLambertMaterial({color:0xd9c9a3})));
        sack.scale.set(1,1.3,.9);sack.position.set(-.25,.42,0);g.add(sack);
        g.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true;}});
        return g;
    }
    function peel(THREE){
        const g=new THREE.Group();
        const wood=mat(THREE,'peel',()=>new THREE.MeshLambertMaterial({color:0xb88a57}));
        const blade=new THREE.Mesh(new THREE.BoxGeometry(.34,.012,.34),wood);blade.position.z=.5;
        const stick=new THREE.Mesh(new THREE.CylinderGeometry(.016,.016,.62,8),wood);stick.rotation.x=Math.PI/2;stick.position.z=.03;
        g.add(blade,stick);
        g.traverse(m=>{if(m.isMesh)m.castShadow=true;});
        return g;
    }
    // Белый колпак и фартук работника.
    function uniform(THREE,actor,cap=true){
        const white=mat(THREE,'chef',()=>new THREE.MeshLambertMaterial({color:0xf6f4ef}));
        const {joints}=actor;
        if(cap&&joints.head){
            const hat=new THREE.Group();
            const band=new THREE.Mesh(new THREE.CylinderGeometry(.1,.1,.08,16,1,true),white);band.material.side=THREE.DoubleSide;
            const puff=new THREE.Mesh(new THREE.SphereGeometry(.125,14,8),white);puff.scale.set(1,.62,1);puff.position.y=.085;
            hat.add(band,puff);
            actor.body.add(hat);
            actor.body.updateWorldMatrix(true,true);
            const head=new THREE.Vector3();joints.head.getWorldPosition(head);
            hat.position.copy(actor.body.worldToLocal(head));hat.position.y+=actor.height*.1;hat.position.z+=.0;
            joints.head.attach(hat);
        }
        const chest=joints.chest||joints.spine;
        if(chest){
            const apron=new THREE.Mesh(new THREE.BoxGeometry(.34,.62,.012),white);
            actor.body.add(apron);
            const p=new THREE.Vector3();chest.getWorldPosition(p);
            const at=actor.body.worldToLocal(p);
            // Модель смотрит в −Z (так ставит её больница), фартук впереди.
            apron.position.set(at.x,at.y-.3,at.z-.135);
            chest.attach(apron);
        }
    }
    // Значок над работником — общий «Помочь жителю» (ui/world-pins.js WorldPins.help):
    // картинка (хлеб, кофе) и ладошка, как у дворника и на хуторе. Нажал — окно пекаря/бариста.
    // Ведёт себя как прежний спрайт: position в координатах комнаты, visible, removeFromParent.
    function pinSign(THREE,inside,img,label,onTap){
        const el=typeof document!=='undefined'?document.createElement('button'):null;
        if(el){el.type='button';el.className='venue-help-pin';el.hidden=true;el.onclick=()=>{el.hidden=true;onTap();};document.body.append(el);}
        const at=new THREE.Vector3();
        return {position:new THREE.Vector3(),
            get visible(){return !!el&&!el.hidden;},
            set visible(on){
                if(!el)return;
                if(!on||!globalThis.WorldPins){el.hidden=true;return;}
                inside.updateWorldMatrix(true,false);
                at.copy(this.position);inside.localToWorld(at);
                WorldPins.help(el,{img,label,at:{x:at.x,y:at.y,z:at.z}});el.hidden=false;
            },
            removeFromParent(){if(el){globalThis.WorldPins?.clear(el);el.remove();}}};
    }

    // ---------- жители ----------
    function release(body,shared){
        body.removeFromParent();
        const all=new Set();
        body.traverse(m=>{
            if(!m.isMesh)return;
            if(!m.geometry.userData?.kitchenKeep)all.add(m.geometry);
            if(m.skeleton)all.add(m.skeleton);
            for(const material of [].concat(m.material)){
                if(shared?.has(material)||[...mats.values()].includes(material))continue;
                all.add(material);
                for(const v of Object.values(material))if(v?.isTexture&&![...canvases.values()].includes(v))all.add(v);
            }
        });
        for(const r of all)r.dispose?.();
    }
    // Один житель внутри: идёт по точкам, играет клип, держит вещь в руке.
    function worker(THREE,{inside,shared,model,look=null,height,at,yaw,cap,apron=true,onReady,portraitKey}){
        const w={actor:null,path:[],speed:1,anim:'idle',yaw,home:yaw,held:null,ready:false,gone:false,
            x:at.x,z:at.z,wait:0,greeted:0};
        (async()=>{
            try{
                const actor=await loadForestActor('resident',height,model,look,{savedFace:false,portraitKey});
                if(w.gone){release(actor.body,shared);return;}
                w.actor=actor;
                actor.body.traverse(m=>{if(m.isSkinnedMesh){m.frustumCulled=true;
                    m.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,height*.5/actor.body.children[0].scale.x,0),1.35/actor.body.children[0].scale.x);
                    m.castShadow=m.receiveShadow=true;}});
                actor.body.position.set(w.x,0,w.z);actor.body.rotation.y=w.yaw;
                if(apron)uniform(THREE,actor,cap);
                inside.add(actor.body);w.ready=true;onReady?.(w);
            }catch(e){if(!w.gone)console.warn('Работник пекарни не загрузился',e);}
        })();
        w.go=(points,then)=>{w.path=points.map(p=>({...p}));w.then=then;};
        // Таймеры в игровом времени (пауза игры — пауза работника).
        w.timers=[];w.after=(sec,fn)=>{w.timers.push({t:sec,fn});};
        w.face=(x,z)=>{w.yaw=Math.atan2(w.x-x,w.z-z);};
        w.hold=(obj,hand='r')=>{
            w.drop();if(!obj||!w.actor)return;
            const j=w.actor.joints[hand==='r'?'handr':'handl'];if(!j)return;
            w.actor.body.add(obj);obj.position.set(0,0,0);
            const p=new THREE.Vector3();j.getWorldPosition(p);
            obj.position.copy(w.actor.body.worldToLocal(p));
            j.attach(obj);w.held=obj;
        };
        // Сесть на стул тем же движением, что и герой (poseChair в object-acts.js): отодвинуть, сесть,
        // придвинуться. Точка — в координатах комнаты, y — верх сиденья над полом, item — стул из мебели зала.
        w.sitOn=({x,z,y,yaw,item=null},then)=>{
            inside.updateWorldMatrix(true,false);
            const turn=Math.atan2(inside.matrixWorld.elements[8],inside.matrixWorld.elements[10]);
            const point=(px,py,pz)=>inside.localToWorld(new THREE.Vector3(px,py,pz));
            const from=point(w.x,0,w.z),spot=point(x,y,z);
            const act={kind:'sit',from:{x:from.x,y:from.y,z:from.z,yaw:w.actor.body.rotation.y+turn},
                spot:{x:spot.x,y:spot.y,z:spot.z,yaw:yaw+turn,pose:'sit'},k:0,t:0,leaving:false};
            act.pull=item?chairPull(item,act.from):null;
            w.path=[];w.sit={act,then};
        };
        w.stand=then=>{if(w.sit){w.sit.act.leaving=true;w.sit.then=then;}else then?.();};
        function seated(dt){
            const {act}=w.sit;
            act.mood=w.anim.startsWith('sit_')?w.anim.slice(4):undefined;
            if(!advanceChair(act,dt))act.k=Math.max(0,Math.min(1,act.k+(act.leaving?-dt/.91:dt/1.12)));
            poseChair(w.actor,act,dt);
            const done=act.leaving?act.k<=0&&!(act.pull?.k>0):act.k>=1&&!(act.pull?.tuck<1);
            if(!done)return;
            const then=w.sit.then;w.sit.then=null;
            if(act.leaving){placeChair(act,0);w.sit=null;w.yaw=w.actor.body.rotation.y;}
            then?.();
        }
        w.drop=()=>{const o=w.held;w.held=null;o?.removeFromParent();return o;};
        w.update=(dt,eye)=>{
            if(!w.actor)return;
            for(const t of w.timers.slice()){if((t.t-=dt)<=0){w.timers.splice(w.timers.indexOf(t),1);if(!w.gone)t.fn();}}
            const {body}=w.actor;
            if(w.sit){seated(dt);return;}
            let anim=w.anim;
            if(w.path.length){
                const p=w.path[0],dx=p.x-w.x,dz=p.z-w.z,d=Math.hypot(dx,dz);
                const step=Math.min(d,w.speed*dt);
                // Герой на пути (например, в дверях): человек ждёт, а не проходит сквозь него.
                // Через 3 с идёт дальше, чтобы стоящий герой не запер его навсегда.
                const nx=w.x+dx/(d||1)*step,nz=w.z+dz/(d||1)*step;
                const hero=eye?Math.hypot(w.x-eye.x,w.z-eye.z):9,next=eye?Math.hypot(nx-eye.x,nz-eye.z):9;
                const blocked=next<.55&&next<hero&&(w.blockedFor=(w.blockedFor||0)+dt)<3;
                if(!blocked&&next>=.55)w.blockedFor=0;
                if(blocked){w.yaw=Math.atan2(-dx,-dz);}
                else if(d>.02){w.x=nx;w.z=nz;w.yaw=Math.atan2(-dx,-dz);anim='walk';}
                if(d<=.03){w.x=p.x;w.z=p.z;w.path.shift();if(!w.path.length){const t=w.then;w.then=null;t?.();}}
            }
            body.position.set(w.x,0,w.z);
            const delta=w.yaw-body.rotation.y;
            body.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(-Math.expm1(-dt*8));
            w.actor.life?.lookAt(eye&&!w.path.length&&w.watch?eye:null);
            w.actor.play(anim,anim==='walk'?24*w.speed/1.4:24,dt);
        };
        w.dispose=()=>{w.gone=true;if(w.sit)placeChair(w.sit.act,0);if(w.actor)release(w.actor.body,shared);};
        return w;
    }

    function pickBodies(THREE,people,caster,limit){
        const ray=caster.ray,top=new THREE.Vector3(),bottom=new THREE.Vector3(),tmp=new THREE.Vector3();
        let hit=null;
        for(const p of people){
            if(!p?.actor?.body.visible||!p.tap)continue;
            const r=.3;
            p.actor.body.getWorldPosition(bottom);bottom.y+=r;
            p.actor.joints.head.getWorldPosition(top);
            const d2=ray.distanceSqToSegment(bottom,top,tmp);
            if(d2>r*r)continue;
            const distance=Math.max(0,tmp.distanceTo(ray.origin)-Math.sqrt(r*r-d2));
            if(distance<limit){limit=distance;hit={distance,who:p};}
        }
        return hit;
    }

    // ---------- окно картинками ----------
    let card=null;
    function closeCard(){card?.remove();card=null;}
    function css(){
        if(document.getElementById('kitchen-card-css'))return;
        const s=document.createElement('style');s.id='kitchen-card-css';
        s.textContent=`
#kitchen-card{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;
  background:#fbfaf3;border-radius:22px;padding:12px 12px 14px;box-shadow:0 8px 28px #0006;width:max-content;max-width:min(560px,96vw);max-height:calc(100dvh - 28px);overflow-y:auto;box-sizing:border-box}
#kitchen-card .kc-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}
#kitchen-card .kc-top img{width:54px;height:54px;border-radius:14px;background:#efe6d2;object-fit:cover}
#kitchen-card .kc-top b{flex:1;font:700 18px var(--ui-font,system-ui);color:#24302a}
#kitchen-card .kc-x,#kitchen-card .kc-back{width:48px;height:48px;border:0;border-radius:50%;background:#ece6d6;font:700 24px system-ui;color:#24302a}
#kitchen-card .kc-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
#kitchen-card .ui-tile{width:96px}
#kitchen-card .kc-help .ui-tile-pic{background:#e2f1df}
#kitchen-card .kc-earn{position:absolute;right:6px;bottom:6px;display:flex;align-items:center;gap:2px;background:#2f7a52;color:#fff;
  border-radius:999px;padding:2px 7px 2px 3px;font:800 14px system-ui}
#kitchen-card .kc-earn img{width:20px;height:20px}
#kitchen-card .ui-tile{position:relative}
#kitchen-card .kc-art::before{content:"";display:block;width:100%;height:100%;background:var(--sheet) var(--col) var(--row)/var(--grid) no-repeat}
#kitchen-pop{position:fixed;left:50%;top:38%;transform:translate(-50%,0);z-index:31;pointer-events:none;display:flex;align-items:center;gap:6px;
  font:900 34px system-ui;color:#fff;text-shadow:0 2px 6px #0008;animation:kitchen-pop 1.6s ease-out forwards}
#kitchen-pop img{width:44px;height:44px}
@keyframes kitchen-pop{0%{opacity:0;transform:translate(-50%,20px) scale(.7)}15%{opacity:1;transform:translate(-50%,0) scale(1.1)}100%{opacity:0;transform:translate(-50%,-70px) scale(1)}}`;
        document.head.append(s);
    }
    const coinUrl='../ui/toys/coins.webp';
    function pop(n){
        const el=document.createElement('div');el.id='kitchen-pop';
        el.innerHTML=`<img alt="" src="${coinUrl}"><span>+${n}</span>`;
        document.getElementById('kitchen-pop')?.remove();document.body.append(el);
        setTimeout(()=>el.remove(),1700);
    }
    // svg-картинки действий: колпак повара (помочь) и корзинка (купить).
    const HAT='<svg viewBox="0 0 64 64"><path d="M18 40c-8-2-11-10-7-16 3-5 9-6 13-4 2-6 7-9 12-8 5 1 9 5 9 10 6-2 12 2 12 8 0 6-5 10-11 10z" fill="#fff" stroke="#8a8270" stroke-width="2.5"/><rect x="19" y="39" width="28" height="12" rx="2" fill="#fff" stroke="#8a8270" stroke-width="2.5"/></svg>';
    const BASKET='<svg viewBox="0 0 64 64"><path d="M14 28h36l-4 24H18z" fill="#c98a45" stroke="#7a4f22" stroke-width="2.5"/><path d="M20 28c0-10 24-10 24 0" fill="none" stroke="#7a4f22" stroke-width="3"/><ellipse cx="26" cy="27" rx="9" ry="5" fill="#d79a52"/><ellipse cx="39" cy="26" rx="8" ry="5" fill="#e0a85c"/></svg>';
    function showCard(face,title,tiles,back){
        css();closeCard();
        card=document.createElement('div');card.id='kitchen-card';card.setAttribute('role','dialog');card.setAttribute('aria-label',title);
        const top=document.createElement('div');top.className='kc-top';
        if(back){const b=document.createElement('button');b.className='kc-back';b.type='button';b.textContent='←';b.setAttribute('aria-label','Назад');b.onclick=back;top.append(b);}
        if(face){const i=document.createElement('img');i.alt='';i.src=face;top.append(i);}
        const t=document.createElement('b');t.textContent=title;top.append(t);
        const x=document.createElement('button');x.className='kc-x';x.type='button';x.textContent='×';x.setAttribute('aria-label','Закрыть');x.onclick=closeCard;
        top.append(x);card.append(top);
        const row=document.createElement('div');row.className='kc-row';card.append(row);
        for(const o of tiles){
            const b=globalThis.Tile?Tile.create(o):Object.assign(document.createElement('button'),{textContent:o.label});
            if(o.art){const pic=b.querySelector('.ui-tile-pic');if(pic){pic.innerHTML='';pic.classList.add('kc-art');pic.dataset.art=o.art;}}
            if(o.earn){b.classList.add('kc-help');const e=document.createElement('span');e.className='kc-earn';e.innerHTML=`<img alt="" src="${coinUrl}">+${o.earn}`;b.append(e);}
            b.addEventListener('click',ev=>{ev.stopPropagation();if(b.dataset.state==='locked'){b.animate?.([{transform:'translateX(-5px)'},{transform:'translateX(5px)'},{transform:'none'}],{duration:220});return;}o.fn();});
            row.append(b);
        }
        card.addEventListener('pointerdown',e=>e.stopPropagation());
        document.body.append(card);
        return card;
    }
    const foodPic=id=>'icons/food/'+id+'.webp';
    // Съесть купленное прямо у прилавка (клип «Eat» стоя).
    function eatHere(){
        const r=globalThis.walkResident,acts=globalThis.objectActs;if(!r||!acts?.perform)return;
        const spot={x:r.position.x,z:r.position.z,yaw:r.rotation.y,pose:'stand'};
        acts.perform('eat',{spot,approach:spot,seconds:2.6,label:'Ест'});
    }

    // ---------- пекарня ----------
    function bakery(THREE,{inside,plan,item:o,shared}){
        const X=o.w/2,Z=o.d/2,counter=plan.props[0],cz=counter.z,cw=counter.w;
        const mobile=globalThis.matchMedia?.('(pointer:coarse)').matches;
        const lane=cz-.36-Math.max(.28,(cz-.36-(-Z+.86))/2);   // проход за прилавком
        // Печь у правой стены в зале (устье смотрит к прилавку), стол для теста — в левом углу за прилавком.
        const tableAt={x:-X+.8,z:-Z+.56},ovenAt={x:X-.735,z:-.45};
        const knead={x:tableAt.x,z:tableAt.z+.62},mouth={x:ovenAt.x-.82,z:ovenAt.z};
        const tray={x:-cw/2+.32,z:cz};                         // свежая выпечка на краю прилавка
        const all=[],people=[];
        let disposed=false,ovenItem=null,ovenTime=0,heat=.15,phase=null,helper=null,next='bread',order=0,stage='start';
        const fresh=[],hero={u:0,v:Z};
        const kitchen=new THREE.Group();inside.add(kitchen);
        const stove=oven(THREE);stove.position.set(ovenAt.x,0,ovenAt.z);stove.rotation.y=-Math.PI/2;kitchen.add(stove);
        const desk=worktable(THREE);desk.position.set(tableAt.x,0,tableAt.z);kitchen.add(desk);
        const plank=new THREE.Mesh(new THREE.BoxGeometry(.6,.02,.32),mat(THREE,'tabletop',()=>null));
        plank.position.set(tray.x,1.01,tray.z);plank.castShadow=true;kitchen.add(plank);
        const tool=peel(THREE);
        const lying=new THREE.Group();lying.add(tool);tool.position.set(0,0,0);
        lying.position.set(ovenAt.x+.05,.87,ovenAt.z+.38);lying.rotation.y=-Math.PI*.42;kitchen.add(lying);
        // Тесто на столе: растёт, пока месят.
        let onTable=null;
        async function make(id,baked){const f=await food(THREE,id,baked);if(disposed)return null;return f;}
        async function startDough(id){
            onTable?.removeFromParent();
            const f=await make(id,false);if(!f)return;
            onTable=f;f.position.set(Math.abs(baker.x-knead.x)>.3&&!helper?knead.x+.42:knead.x,.9,tableAt.z+.12);f.scale.setScalar(.2);kitchen.add(f);
        }
        function placeFresh(f){
            if(fresh.length>=4){fresh.shift().removeFromParent();}
            fresh.push(f);
            fresh.forEach((g,i)=>{g.position.set(tray.x-.21+i*.14,1.02,tray.z);g.rotation.y=i*.7;g.scale.setScalar(g.userData.food==='pizza'?.55:.8);kitchen.add(g);});
        }
        // Пекарь: месит → несёт в печь → ждёт → достаёт → кладёт на прилавок.
        const baker=worker(THREE,{inside,shared,portraitKey:'baker-'+o.x+'-'+o.z,model:'mark',height:1.78,at:knead,yaw:Math.atan2(0,1),cap:true,onReady:()=>loop()});
        baker.tap=true;baker.watch=true;people.push(baker);
        // Проход за прилавком только между краями прилавка: у печи и стола — прямо к месту.
        const edge=x=>Math.max(-cw/2,Math.min(cw/2,x)),gapX=(cw/2+X-.24)/2,hall=-1.15;
        // Из зала за прилавок и обратно — через проход у правого края прилавка.
        function route(a,b){
            const p=[],fa=a.z>-1.25,fb=b.z>-1.25;
            if(fa)p.push({x:a.x,z:hall},{x:gapX,z:hall},{x:gapX,z:lane});else p.push({x:edge(a.x),z:lane});
            if(fb)p.push({x:gapX,z:lane},{x:gapX,z:hall},{x:b.x,z:hall},b);else p.push({x:edge(b.x),z:lane},b);
            return p;
        }
        const aside={x:knead.x+.8,z:lane};
        const wait=(s,then)=>{phase={t:s,then};};
        async function loop(){
            if(disposed)return;
            const id=helper?.id||next;
            if(!helper){next=bakes[(++order)%bakes.length][0];}
            // К столу.
            stage='walk';
            // Герой стоит у стола — пекарь месит рядом, а не в нём.
            const spot=helper?aside:Math.hypot(hero.u-knead.x,hero.v-knead.z)<.7?{x:knead.x+.62,z:knead.z}:knead;
            baker.go(route(baker,spot),async()=>{
                baker.yaw=0;   // лицом к стене со столом
                if(helper){baker.anim='idle';baker.watch=true;stage='aside';helper.ready?.();return;}   // ждём, пока месит игрок
                stage='knead';
                await startDough(id);
                baker.anim='cook';baker.watch=false;
                wait(5.5,()=>carry(id));
            });
        }
        function carry(id){
            stage='bake';baker.anim='pick';
            wait(.9,()=>{
                const f=onTable;onTable=null;baker.anim='idle';
                tool.removeFromParent();baker.hold(tool);tool.rotation.set(-Math.PI/2,0,0);tool.position.set(0,-.02,-.05);
                if(f){tool.add(f);f.position.set(0,.012,.5);f.scale.setScalar(1);}
                baker.go(route(baker,mouth),()=>{
                    baker.face(ovenAt.x,ovenAt.z);baker.anim='pick';
                    wait(1.1,()=>{
                        if(f){ovenItem=f;kitchen.add(f);f.position.set(ovenAt.x-.12,.87,ovenAt.z);}
                        ovenTime=7;baker.anim='idle';baker.watch=true;
                        wait(7.2,()=>takeOut(id));
                    });
                });
            });
        }
        async function takeOut(id){
            baker.anim='pick';
            const baked=await make(id,true);
            wait(1,()=>{
                ovenItem?.removeFromParent();ovenItem=null;
                if(baked){tool.add(baked);baked.position.set(0,.012,.5);}
                baker.anim='idle';
                baker.go(route(baker,{x:tray.x,z:lane}),()=>{
                    baker.face(tray.x,tray.z);baker.anim='pick';
                    wait(1,()=>{
                        if(baked){baked.removeFromParent();placeFresh(baked);}
                        baker.drop();lying.add(tool);tool.position.set(0,0,0);tool.rotation.set(0,0,0);
                        baker.anim='idle';
                        if(helper?.paid)helper.done();
                        loop();
                    });
                });
            });
        }
        // Покупатель: от двери к прилавку, забирает хлеб и уходит.
        let shopper=null,shopperIn=12+Math.random()*10;
        function visitor(){
            const models=['resident','lina','ilya'];
            const door={x:0,z:Z+.3},front={x:.35-Math.random()*.7,z:cz+.75};
            shopper=worker(THREE,{inside,shared,portraitKey:'bakery-visitor-'+o.x+'-'+o.z,model:models[Math.floor(Math.random()*models.length)],height:1.66+Math.random()*.12,
                at:door,yaw:Math.PI,apron:false,onReady:w=>{
                    w.speed=.9;
                    w.go([{x:front.x,z:1},front],()=>{
                        w.face(front.x,cz);w.anim='idle';
                        w.after(1.8,()=>{
                            w.anim='pick';
                            w.after(.9,()=>{
                                const f=fresh.shift();
                                if(f){w.hold(f);f.scale.setScalar(.7);}
                                w.anim='idle';w.actor?.react?.('smile');
                                w.go([{x:front.x,z:1},{x:0,z:Z+.4}],()=>{w.dispose();people.splice(people.indexOf(w),1);shopper=null;shopperIn=18+Math.random()*20;});
                            });
                        });
                    });
                }});
            shopper.tap=false;people.push(shopper);
        }
        // Игрок помогает: месит тесто у стола, пекарь печёт его хлеб.
        function help(id){
            if(helper||!baker.ready)return false;
            const acts=globalThis.objectActs;
            if(!acts?.perform)return false;
            if(!globalThis.walkResident)return false;
            const spot=plan.point(knead.x,knead.z);spot.yaw=(o.r||0)+Math.atan2(0,1);spot.pose='stand';
            helper={id,paid:false,done:()=>{helper=null;}};
            const valid=()=>!disposed&&!!helper;
            // Пекарь бросает своё тесто (если месил) и отходит в сторону; если печёт — допечёт и подойдёт.
            if(stage==='knead'||stage==='walk'||stage==='start'){
                phase=null;baker.anim='idle';onTable?.removeFromParent();onTable=null;
                stage='walk';baker.go(route(baker,aside),()=>{baker.yaw=0;baker.anim='idle';stage='aside';});
            }
            startDough(id);
            acts.perform('cook',{spot,approach:spot,seconds:5,label:'Месит тесто',valid,done:()=>{
                if(!helper)return;
                const earth=globalThis.walkEarth;
                const n=pay();
                if(earth?.pay?.(-n)){pop(n);countHelp();}
                globalThis.Skills?.addXp?.('cooking',2);
                helper.paid=true;baker.actor?.gesture?.('wave');baker.actor?.react?.('smile');
                // Пекарь несёт тесто игрока в печь, как только освободится.
                const go=()=>{if(disposed||!helper)return;if(stage!=='aside'){setTimeout(go,300);return;}carry(id);};
                go();
            }});
            // Игрок ушёл, не домесив: пекарь сам печёт это тесто.
            setTimeout(()=>{if(helper&&!helper.paid){helper.paid=true;const go=()=>{if(disposed)return;if(stage!=='aside'){setTimeout(go,300);return;}carry(id);};go();}},40000);
            return true;
        }
        function open(){
            const earth=globalThis.walkEarth,coins=earth?.family?.coins??0;
            const main=()=>showCard(foodPic('bread'),o.name||'Пекарня',[
                {svg:BASKET,label:'Купить',fn:buy},
                {svg:HAT,label:'Помочь',fn:helpMenu,locked:!helpsLeft()}],null);
            function buy(){
                const hero=globalThis.ResidentChoice?.selected;
                showCard(foodPic('bread'),'Купить',bakeryMenu.map(([pic,i])=>{
                    const m=earth?.mealOffer?.('bakery',i);if(!m)return null;
                    const full=hero&&earth.satiety?.(hero)>=100;
                    return {img:foodPic(pic),label:m.name,price:m.price,coins,locked:full,fn:()=>{
                        if(earth.orderMeal('bakery',i,hero,m.price)){
                            closeCard();
                            eatHere();baker.actor?.react?.('smile');
                        }else buy();
                    }};
                }).filter(Boolean),main);
            }
            function helpMenu(){
                if(!helpsLeft())return;
                showCard(foodPic('bread'),'Помочь',bakes.map(([id,name])=>({img:foodPic(id==='bread'?'bread':id),label:name,earn:pay(),
                    fn:()=>{closeCard();help(id);}})),main);
            }
            main();
        }
        function update(dt,u,v){
            if(disposed)return;
            hero.u=u;hero.v=v;
            const eye=new THREE.Vector3(u,1.5,v);
            if(phase){phase.t-=dt;if(phase.t<=0){const t=phase.then;phase=null;t();}}
            // Огонь в печи: дышит, ярче, когда внутри хлеб.
            heat+=((ovenItem?1:.35)-heat)*Math.min(1,dt*1.5);
            const fire=stove.userData.fire;fire.emissiveIntensity=heat*(.9+.25*Math.sin(performance.now()/170)+.12*Math.sin(performance.now()/53));
            if(ovenItem){ovenTime-=dt;}
            if(onTable&&onTable.scale.x<1)onTable.scale.setScalar(Math.min(1,onTable.scale.x+dt*.45));
            if(!shopper&&fresh.length&&(shopperIn-=dt)<=0)visitor();
            for(const p of people)p.update(dt,eye);
            sign.position.set(baker.x,(baker.actor?.height||1.78)+.32,baker.z);
            sign.visible=!!baker.actor&&Math.hypot(u-baker.x,v-baker.z)<6&&Math.abs(u)<X&&Math.abs(v)<Z&&!helper&&!card;
        }
        const sign=pinSign(THREE,inside,foodPic('bread'),'Пекарь',()=>open());
        function pick(caster,limit){
            const hit=pickBodies(THREE,people,caster,limit);
            const box=new THREE.Box3(),point=new THREE.Vector3();
            let best=hit?{distance:hit.distance}:null;
            stove.updateWorldMatrix(true,true);
            box.setFromObject(stove);
            if(caster.ray.intersectBox(box,point)){const d=point.distanceTo(caster.ray.origin);if(d<(best?.distance??limit))best={distance:d};}
            if(!best)return;
            return {distance:best.distance,crew:open};
        }
        function dispose(){
            disposed=true;closeCard();
            for(const p of people)p.dispose();people.length=0;
            kitchen.removeFromParent();sign.removeFromParent();
        }
        all.push(stove,desk);
        return {update,pick,dispose,open,help,people,get state(){return {fresh:fresh.length,oven:!!ovenItem,helper:!!helper,people:people.length,baker:baker.ready,anim:baker.anim};}};
    }

    // ---------- кафе ----------
    function cafe(THREE,{inside,plan,item:o,shared,dining=()=>[]}){
        const X=o.w/2,Z=o.d/2,counter=plan.props[0],cz=counter.z,cw=counter.w;
        const mobile=globalThis.matchMedia?.('(pointer:coarse)').matches;
        const machineX=cw>=3.9?-cw*.25:-cw*.2;
        const behind=cz-.66;
        const tables=plan.props.filter(a=>a.model==='round_wooden_table_01').sort((a,b)=>b.x-a.x);
        const table=tables[0],chair=table&&plan.props.find(a=>a.model==='WoodenChair_01'&&a.x===table.x&&a.z>table.z);
        // Тот же стул среди мебели зала: его видит меню героя, на занятый герой не сядет.
        const seat=()=>dining().flatMap(d=>d.seats).find(s=>s.local===chair)||null;
        // Верх сиденья — луч сверху, как topAt() у игрока.
        function seatTop(item){
            if(!item)return .47;
            item.obj.updateWorldMatrix(true,true);
            const top=inside.localToWorld(new THREE.Vector3(chair.x,2,chair.z));
            const hit=new THREE.Raycaster(top,new THREE.Vector3(0,-1,0)).intersectObject(item.obj,true)[0];
            return hit?inside.worldToLocal(hit.point).y:.47;
        }
        const people=[];let disposed=false,phase=null,helper=null;
        const group=new THREE.Group();inside.add(group);
        const wait=(s,then)=>{phase={t:s,then};};
        let cupOnCounter=null,cupOnTable=null;
        const barista=worker(THREE,{inside,shared,portraitKey:'barista-'+o.x+'-'+o.z,model:'lina',height:1.68,at:{x:machineX,z:behind},yaw:Math.PI,cap:false,onReady:()=>brew()});
        barista.tap=true;barista.watch=true;people.push(barista);
        const endX=cw/2+.45;
        const waiter=!mobile&&table?worker(THREE,{inside,shared,portraitKey:'waiter-'+o.x+'-'+o.z,model:'ilya',height:1.74,at:{x:endX,z:behind},yaw:Math.PI/2,cap:false}):null;
        if(waiter){waiter.tap=true;waiter.watch=true;people.push(waiter);}
        // Гость за столиком (у окна справа), иногда уходит и приходит новый.
        let guest=null,guestIn=2;
        function seatGuest(){
            if(!chair)return;
            const item=seat();
            if(item&&globalThis.objectActs?.atTable?.(item)){guestIn=6;return;}   // столик занял герой
            if(item)item.guest='гость';
            const models=['resident','mark','lina','ilya'];
            const door={x:0,z:Z+.3},by={x:chair.x-.85,z:chair.z+.55},side={x:chair.x-.6,z:chair.z+.02};
            guest=worker(THREE,{inside,shared,portraitKey:'cafe-guest-'+o.x+'-'+o.z,model:models[Math.floor(Math.random()*models.length)],height:1.64+Math.random()*.14,at:door,yaw:Math.PI,apron:false,
                onReady:w=>{w.speed=.85;w.go([{x:by.x,z:1.9},by,side],()=>{
                    w.anim='sit';w.stay=40+Math.random()*30;
                    w.sitOn({x:chair.x,z:chair.z-.02,y:seatTop(item),yaw:Math.atan2(chair.x-table.x,chair.z-table.z),item},()=>{w.seated=true;});
                });}});
            guest.item=item;
            guest.tap=false;people.push(guest);
        }
        function leaveGuest(){
            const w=guest;if(!w)return;w.seated=false;w.anim='sit';
            cupOnTable?.removeFromParent();cupOnTable=null;
            w.stand(()=>{
                w.anim='idle';if(w.item)w.item.guest='';
                w.go([{x:chair.x-.85,z:chair.z+.55},{x:0,z:1.9},{x:0,z:Z+.4}],()=>{w.dispose();people.splice(people.indexOf(w),1);if(guest===w)guest=null;guestIn=15+Math.random()*15;});
            });
        }
        function brew(){
            if(disposed)return;
            barista.face(machineX,cz);barista.anim='cook';barista.watch=false;
            wait(helper?0:6,()=>{
                barista.anim='pick';
                wait(.8,()=>{
                    if(!cupOnCounter){cupOnCounter=cup(THREE);cupOnCounter.position.set(machineX+.62,1.0,cz+.05);group.add(cupOnCounter);}
                    barista.anim='idle';barista.watch=true;
                    serve();
                    wait(9+Math.random()*5,brew);
                });
            });
        }
        function serve(){
            if(!waiter?.ready||!guest?.seated||cupOnTable||!cupOnCounter||waiter.busy)return;
            const c=cupOnCounter;waiter.busy=true;
            waiter.go([{x:cw/2+.45,z:behind},{x:cw/2+.45,z:cz+.05}],()=>{
                waiter.face(machineX,cz);waiter.anim='pick';
                waiter.after(.8,()=>{
                    cupOnCounter=null;waiter.hold(c);c.position.y-=.02;waiter.anim='idle';
                    const at={x:table.x-.95,z:table.z+.3};
                    waiter.go([{x:cw/2+.45,z:cz+.75},at],()=>{
                        waiter.face(table.x,table.z);waiter.anim='pick';
                        waiter.after(.8,()=>{
                            waiter.drop();
                            if(guest?.seated){cupOnTable=c;c.position.set(table.x-.12,table.h+.005,table.z+.28);c.rotation.set(0,0,0);c.scale.setScalar(1);group.add(c);guest.anim='sit_drink';}
                            waiter.anim='idle';waiter.actor?.react?.('smile');
                            waiter.go([{x:cw/2+.45,z:cz+.75},{x:cw/2+.45,z:behind}],()=>{waiter.yaw=Math.PI/2;waiter.busy=false;});
                        });
                    });
                });
            });
        }
        function help(){
            if(helper||!barista.ready)return false;
            const acts=globalThis.objectActs;if(!acts?.perform)return false;
            const spot=plan.point(machineX+.55,behind);spot.yaw=(o.r||0)+Math.PI;spot.pose='stand';
            helper={};
            acts.perform('cook',{spot,approach:spot,seconds:4,label:'Варит кофе',valid:()=>!disposed&&!!helper,done:()=>{
                helper=null;
                const n=coffeePay();
                if(globalThis.walkEarth?.pay?.(-n)){pop(n);countHelp();}
                globalThis.Skills?.addXp?.('cooking',1);
                if(!cupOnCounter){cupOnCounter=cup(THREE);cupOnCounter.position.set(machineX+.62,1.0,cz+.05);group.add(cupOnCounter);}
                barista.actor?.gesture?.('wave');barista.actor?.react?.('smile');
                serve();
            }});
            setTimeout(()=>{helper=null;},30000);
            return true;
        }
        function open(){
            const earth=globalThis.walkEarth,coins=earth?.family?.coins??0,hero=globalThis.ResidentChoice?.selected;
            const main=()=>showCard(foodPic('coffee'),o.name||'Кафе',[
                {svg:BASKET,label:'Поесть',fn:buy},
                {svg:HAT,label:'Помочь',fn:()=>{if(!helpsLeft())return;closeCard();help();},locked:!helpsLeft(),earn:helpsLeft()?coffeePay():0}],null);
            function buy(){
                showCard(foodPic('coffee'),'Поесть',(globalThis.cityMeals?.cafe||[]).map((_,i)=>{
                    const m=earth?.mealOffer?.('cafe',i);if(!m)return null;
                    const full=hero&&earth.satiety?.(hero)>=100;
                    return {art:cafeArt[i],label:m.name,price:m.price,coins,locked:full,fn:()=>{
                        // За свободный столик — сидя; оплата с первого кусочка. Мест нет — перекусить у прилавка.
                        if(globalThis.objectActs?.eatAtTable?.(dining(),i)){closeCard();return;}
                        if(earth.orderMeal('cafe',i,hero,m.price)){closeCard();eatHere();}
                        else buy();
                    }};
                }).filter(Boolean),main);
            }
            main();
        }
        const sign=pinSign(THREE,inside,foodPic('coffee'),'Бариста',()=>open());
        function update(dt,u,v){
            if(disposed)return;
            const eye=new THREE.Vector3(u,1.5,v);
            if(phase){phase.t-=dt;if(phase.t<=0){const t=phase.then;phase=null;t();}}
            if(!guest&&(guestIn-=dt)<=0)seatGuest();
            if(guest?.seated){
                guest.stay-=dt;
                if(guest.stay<=0)leaveGuest();
                if(guest?.seated&&!cupOnTable)serve();
            }
            for(const p of people)p.update(dt,eye);
            sign.position.set(barista.x,(barista.actor?.height||1.7)+.3,barista.z);
            sign.visible=!!barista.actor&&Math.hypot(u-barista.x,v-barista.z)<6.5&&Math.abs(u)<X&&Math.abs(v)<Z&&!helper&&!card;
        }
        function pick(caster,limit){
            const hit=pickBodies(THREE,people,caster,limit);
            if(hit)return {distance:hit.distance,crew:open};
        }
        function dispose(){
            disposed=true;closeCard();
            if(guest?.item)guest.item.guest='';
            for(const p of people)p.dispose();people.length=0;
            group.removeFromParent();sign.removeFromParent();
        }
        return {update,pick,dispose,open,help,people,get state(){return {guest:!!guest?.seated,cup:!!cupOnTable,people:people.length,barista:barista.ready};}};
    }

    // Печь и стол — твёрдые: добавить в план здания (city-venues.js зовёт layout).
    function bakeryLayout(o,{solid}){
        if(o.w<6||o.d<6)return;
        const X=o.w/2,Z=o.d/2;
        solid(X-.735,-.45,.97,1.04);   // печь (повёрнута устьем к прилавку)
        solid(-X+.8,-Z+.56,1.1,.6);
    }
    const crew=globalThis.VenueCrew=globalThis.VenueCrew||{};
    const live={};   // для проверки: последняя живая пекарня и кафе
    crew.bakery=Object.assign((THREE,opts)=>opts.item.w>=6&&opts.item.d>=6&&typeof loadForestActor==='function'?(live.bakery=bakery(THREE,opts)):null,{layout:bakeryLayout});
    crew.cafe=(THREE,opts)=>opts.item.w>=7.6&&typeof loadForestActor==='function'?(live.cafe=cafe(THREE,opts)):null;
    return {worker,pickBodies,pinSign,showCard,pop,eatHere,get card(){return card;},   // для соседних заведений (biz-crew.js)
        live,food,foodModels,oven,worktable,cup,pizza,bakeryMenu,bakes,helpsLeft,closeCard,
        // Для фотостудии значков (tools/icon-studio, группа food).
        icons:['bread','bun','pirozhok','croissant','berry_cake','pizza','coffee']};
})();
globalThis.VenueKitchen=VenueKitchen;
