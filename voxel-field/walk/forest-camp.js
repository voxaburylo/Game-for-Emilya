'use strict';

// Західна галявина, роздоріжжя та перехід через притоку на північній стежці.
// Координати у світі, незалежні від порядку завантаження ділянок лісу.
globalThis.ForestCamp=(()=>{
    const places={
        start:[-158.4,-90],fork:[-176.6,-98.65],pack:[-193.08,-87.71],
        tent:[-194,-89.45],fire:[-191.65,-88.7],seat:[-189.95,-88.7],
        oak:[-201.3,-88.7],tower:[-207,-89.5],spring:[-185.65,-92.6],
        hut:[-181.35,-92.82],bridge:[-201.1,-113.38]
    };
    const caches=[[-206,-84],[-203,-84],[-196,-84],[-193,-83.5],[-186,-88.9],[-205.1,-91.8],[-181,-96]];
    function secrets(day){
        const spot=i=>caches[((day*3+i)%caches.length+caches.length)%caches.length];
        return {den:spot(0),nest:spot(2),chest:spot(4)};
    }
    const [bx,bz]=places.bridge,angle=.423,cos=Math.cos(angle),sin=Math.sin(angle);
    const bridgeHeight=u=>5.23-.026*u*u;
    function deckAt(x,z){
        const dx=x-bx,dz=z-bz;
        if(Math.abs(dx)>3.1||Math.abs(dz)>2.3)return;
        const u=dx*cos+dz*sin;
        if(Math.abs(u)<=2.85&&Math.abs(dz*cos-dx*sin)<.98)return bridgeHeight(u);
    }
    function underBridge(x,z){
        const dx=x-bx,dz=z-bz;
        return Math.abs(dx*cos+dz*sin)<3.1&&Math.abs(dz*cos-dx*sin)<1.55;
    }
    function clearing(x,z){
        if(x< -210||x> -177||z< -116||z> -82)return false;
        return x> -196&&x< -188.88&&z> -91.47&&z< -87||
            Math.abs(x+207)<1.72&&Math.abs(z+89.5)<1.7||
            Math.abs(x-places.hut[0])<1.85&&Math.abs(z+92.4)<1.7||
            caches.some(([a,b])=>(x-a)**2+(z-b)**2<.65);
    }
    function meal(earth,recipes){
        const allowed=Object.keys(recipes).filter(id=>id==='mushroomCooked'||recipes[id].fish);
        return {raw:allowed.find(id=>earth.canCook(id)),ready:allowed.find(id=>earth.quantity(id)>0)};
    }
    return {places,secrets,deckAt,bridgeHeight,angle,clearing,meal,underBridge};
})();

// Усе спорядження належить галявині. Похід не додає полів до збереження.
// Їжа проходить через звичайну кухню та рюкзак родини.
function createForestCamp(T,{scene,ground,texture,oak,collision,acts,earth,resident,weather,hero,
    guide,blocked,stop,message,react,mobile,forage=()=>null}){
    const {places,secrets}=ForestCamp,p=resident.position,world=new T.Group();
    const nodes={},solids=[],vector=(...a)=>new T.Vector3(...a);
    let ready=false,day=null,pitched=false,lit=false,nightRest=false,roasting=null;
    const NIGHT=16;   // секунд триває ніч у наметі
    let view=null,dialog,nightDots,glow,embers,fireSound=0,owlSound=0,found=false;
    const art=k=>'forest/'+k+'.webp';
    const fish='models/catch-trout.webp',fungi='models/harvest-chanterelle.png';
    const dist=o=>Math.hypot(o.position.x-p.x,o.position.z-p.z);
    const gameDay=()=>Math.floor(weather.total/1440);
    const near=()=>p.x> -236&&p.x< -139&&p.z> -139&&p.z< -64;
    let draw,sites,trailIcon;
    function place(id,x,z,y=ground(x,z)){
        const g=nodes[id];g.position.set(x,y,z);return g;
    }
    function add(id,type=id,at=places[id]){
        const g=nodes[id]=draw(type);world.add(g);
        g.name='forest-'+id;
        if(at)place(id,...at);
        return g;
    }
    function solid(id,shape){
        const {x,z}=nodes[id].position;
        const a={x,z,rot:0,...shape,id};solids.push(a);return a;
    }
    function resetSecrets(){
        day=gameDay();found=false;
        const spots=secrets(day);
        for(const [id,at] of Object.entries(spots))place(id,...at);
        const c=nodes.chest.position;
        place('lid',c.x,c.z,c.y+.386);nodes.lid.rotation.x=0;
        // Відбитки йдуть від краю стежки до нори, лягають на реальний схил.
        const d=nodes.den.position,dir=d.z> -86?-1:1;
        nodes.den.rotation.y=dir<0?Math.PI:0;
        const steps=place('prints',d.x,d.z+.6*dir,d.y);
        steps.rotation.y=nodes.den.rotation.y;
        const pos=steps.children[0].geometry.attributes.position;
        const base=steps.userData.base??=pos.array.slice();
        for(let i=0;i<pos.count;i++){
            const x=d.x+dir*pos.getX(i),z=steps.position.z+dir*pos.getZ(i);
            pos.setY(i,base[3*i+1]+ground(x,z)-d.y+.013);
        }
        pos.needsUpdate=true;steps.children[0].geometry.computeBoundingSphere();
    }
    function initialise(){
        draw=forestModels(T,{texture,oak});
        ready=true;scene.add(world);world.name='pine-trail';
        for(const id of Object.keys(places))add(id,id==='start'||id==='fork'?'sign':id);
        for(const id of ['den','nest','chest','lid','prints','owl','roast','fungi','flames'])add(id);
        const b=nodes.bridge;b.rotation.y=-ForestCamp.angle;b.position.y=ForestCamp.bridgeHeight(0);
        for(const s of [-1,1])solid('bridge',{hw:2.67,hd:.052,rot:b.rotation.y,
            x:b.position.x-.91*s*Math.sin(ForestCamp.angle),z:b.position.z+.91*s*Math.cos(ForestCamp.angle)});
        nodes.hut.rotation.y=Math.PI;
        nodes.start.rotation.y=Math.PI/2;nodes.fork.rotation.y=.88;
        solid('oak',{r:.75});solid('hut',{hw:1.55,hd:.92,z:places.hut[1]+.47});
        solid('tower',{hw:1.31,hd:1.29});solid('spring',{r:.74});
        for(const id of ['start','fork'])solid(id,{r:.13});
        const oakPos=nodes.oak.position;
        place('owl',oakPos.x+.74,oakPos.z+1.55,oakPos.y+1.9);
        const f=nodes.fire.position;
        place('flames',f.x,f.z,f.y+.19);for(const id of ['roast','fungi'])place(id,f.x,f.z,f.y+.6);
        for(const [id,shape] of [['seat',{hw:.22,hd:.82}],['fire',{r:.56}],['tent',{hw:1.19,hd:1.25}]]){
            const g=nodes[id];
            g.userData.obstacle=solid(id,shape);
        }
        sites=Object.entries(nodes);
        createLight(f);resetSecrets();
        // Рейка мосту зупиняє збоку, колоди та сам намет не блокують вихід.
        for(const id of ['tower','hut','spring','seat','tent','oak','fire','pack','nest','den','chest']){
            const a=nodes[id],r={tower:3.7,hut:3.5,spring:2,seat:1.2,tent:3.85,oak:2.65,fire:2,pack:1.05}[id]||.99;
            const shadow=new T.Mesh(new T.PlaneGeometry(r,id==='seat'?2.84:r),shadowMaterial);
            shadow.rotation.x=-Math.PI/2;shadow.position.y=.031;
            a.add(shadow);
            shadow.raycast=()=>{};
        }
    }
    collision.add((x0,z0,x1,z1,out)=>{
        if(!ready||x0> -157||x1< -210||z0> -83||z1< -117)return;
        for(const s of solids){
            if(!pitched&&['tent','fire','seat'].includes(s.id))continue;
            if(s.x+3>=x0&&s.x-3<=x1&&s.z+3>=z0&&s.z-3<=z1)out.push(s);
        }
    });
    let shadowMaterial;
    function createLight(f){
        // М’які ореоли без додаткового джерела світла у шейдерах всього світу.
        const c=document.createElement('canvas');c.width=c.height=64;
        const ctx=c.getContext('2d'),a=ctx.createRadialGradient(32,32,0,32,32,32);
        for(const [r,t] of [[0,1],[.15,.85],[.33,.36],[.66,.12],[1,0]])a.addColorStop(r,'rgba(255,255,255,'+t+')');
        ctx.fillStyle=a;ctx.fillRect(0,0,64,64);
        const map=new T.CanvasTexture(c);
        shadowMaterial=new T.MeshBasicMaterial({color:0x1b130e,map,transparent:true,depthWrite:false,opacity:.73});
        const params={map,transparent:true,depthWrite:false,blending:T.AdditiveBlending};
        glow=new T.Sprite(new T.SpriteMaterial({...params,color:0xff802b}));
        glow.position.copy(f);glow.position.y+=.52;glow.scale.set(2.6,2.35,1);world.add(glow);
        // Перехресні спалахи з м’якими краями. Середина вогню світліша за кінчики.
        const flame=new T.BufferGeometry(),colors=[];
        flame.setAttribute('position',new T.BufferAttribute(new Float32Array(32*3),3));
        for(let i=0;i<32;i++)colors.push(1,.19+.59*(1-i/32),.033);
        flame.setAttribute('color',new T.Float32BufferAttribute(colors,3));
        embers=new T.Points(flame,new T.PointsMaterial({...params,size:.39,vertexColors:true}));
        embers.frustumCulled=false;nodes.flames.add(embers);
        // Сталі висоти для невеликих орбіт. Не опитуємо рельєф десятки разів на кадр.
        const g=new T.BufferGeometry();
        const count=mobile?35:65;
        g.setAttribute('position',new T.BufferAttribute(new Float32Array(count*3),3));
        g.userData.bases=Array.from({length:count},(_,i)=>{
            const x=-209+i*17%50,z=-113+i*13%31;
            return {x,z,y:ground(x,z)+.93+.91*Math.cos(i)**2};
        });
        nightDots=new T.Points(g,new T.PointsMaterial({...params,size:.164,color:0xfff7a1}));
        nightDots.frustumCulled=false;world.add(nightDots);
    }
    function nightLife(dt,t){
        const dark=weather.night;
        const owl=nodes.owl;
        owl.visible=dark&&dist(owl)<18;
        if(owl.visible){
            owl.rotation.y=Math.sin(t*.54)*.59;
            if(dist(owl)<9&&(owlSound-=dt)<=0){
                owlSound=15;
                for(const delay of [0,.39,.58])globalThis.GameAudio?.burst(488,382,delay?.18:.31,.029,{delay,attack:.054});
            }
        }
        nightDots.visible=dark&&!weather.raining&&!weather.snowing&&p.x< -155&&p.z< -75;
        if(nightDots.visible){
            const pos=nightDots.geometry.attributes.position;
            for(let i=0;i<pos.count;i++){
                const {x,y,z}=nightDots.geometry.userData.bases[i];
                pos.setXYZ(i,x+.82*Math.sin(t*.41+i),y+.53*Math.sin(t*1.4+i*3),z+.62*Math.cos(t*.47+i*8));
            }
            pos.needsUpdate=true;
        }
        glow.visible=nodes.flames.visible=lit&&dist(nodes.fire)<27;
        if(glow.visible){
            const size=.99+.17*Math.sin(14*t)+.09*Math.sin(25*t);
            const pos=embers.geometry.attributes.position;
            for(let i=0;i<pos.count;i++){
                const h=i/pos.count,a=i*3.7+t*.7,r=(1-h)*.177;
                pos.setXYZ(i,Math.sin(a)*r+.064*Math.sin(t*5+h*4),.066+h*.47*size,Math.cos(a)*r);
            }
            pos.needsUpdate=true;
            acts.fireLight?.(glow.position,(dark?5.4:1.25)*size);
            glow.material.opacity=(dark?.82:.43)*size;
            const volume=Math.max(0,1-dist(nodes.fire)/8);
            if(volume&&(fireSound-=dt)<=0){
                fireSound=.15+.09*Math.sin(t*21);
                globalThis.GameAudio?.burst(1750,410,.104,.035*volume,{type:'noise'});
            }
        }
    }
    function entry(){
        const [x,z]=places.start;
        trailIcon=art('sign');guide({x,z},trailIcon,2.5);
    }
    function guideTo(id){
        const q=nodes[id].position.clone();
        trailIcon=art(id);
        guide(q,trailIcon,id==='pack'?2.9:2.5);
    }
    function panel(options){
        if(!dialog){
            dialog=document.createElement('dialog');
            dialog.id='pine-menu';dialog.setAttribute('aria-label','Лісова стежка');
            dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
            document.body.append(dialog);
        }
        stop();
        const row=document.createElement('div');
        // extra: {over — ещё одна картинка сверху, go — «туда надо сходить»: стрелка-метка в углу}
        for(const [label,path,run,extra={}] of options){
            const b=document.createElement('button');
            b.type='button';b.setAttribute('aria-label',label);
            const img=new Image();img.alt='';img.src=path;b.append(img);
            if(extra.over){const top=new Image();top.alt='';top.src=extra.over;top.className='over';b.append(top);}
            if(extra.go){const pin=new Image();pin.alt='';pin.src='../ui/toys/map_pin.webp';pin.className='go';b.append(pin);}
            b.onclick=()=>{dialog.close();if(!blocked())run();};
            row.append(b);
        }
        const back=document.createElement('button');
        back.textContent='×';back.setAttribute('aria-label','Закрити');back.onclick=()=>dialog.close();
        dialog.replaceChildren(back,row);dialog.showModal();
    }
    function map(){
        panel([['pack','Табір'],['spring','Джерело'],['oak','Старий дуб'],['tower','Оглядова вежа'],
            ['hut','Землянка'],['bridge','Місток'],['prints','Сліди'],['nest','Гніздо'],['chest','Скарб']]
            .map(([id,name])=>[name,art(id),()=>guideTo(id)]));
    }
    function look(id,seconds=7){
        view={id,seconds,from:p.clone()};
    }
    function cameraView(camera,dt){
        if(!view)return;
        if((view.seconds-=dt)<=0||view.from.distanceToSquared(p)>.32||blocked()){view=null;return;}
        const {id}=view,node=nodes[id],q=node.position;
        const offset={tower:[0,6.84,.23,0,8.6,17],owl:[.41,.49,1.55,0,.33,0],
            chest:[.46,.96,1.51,0,.34,0],nest:[.6,1.94,1.16,0,1.12,0],
            den:[.36,.67,1.82*Math.cos(node.rotation.y),0,.2,0],
            hut:[1.22,1.45,-4.4,0,1,0],oak:[1.7,1.22,3.5,0,4.7,0],
            bridge:[-4,2.9,4.5,0,.4,0]}[id];
        const [x,y,z,a,b,c]=offset;
        camera.position.set(q.x+x,Math.max(q.y+y,ground(q.x+x,q.z+z)+.44),q.z+z);
        camera.lookAt(q.x+a,q.y+b,q.z+c);
    }
    function setup(on){
        if(on&&['tent','fire','seat'].some(id=>dist(nodes[id])<(id==='tent'?1.89:1.12))){
            const spot={x:-193,z:-86,y:ground(-193,-86),yaw:0,pose:'stand'};
            acts.perform('pick',{spot,approach:spot,seconds:1.5,as:'camp',done:()=>setup(true)});return;   // as: не огород (skills.js)
        }
        pitched=on;lit=on;
        globalThis.GameAudio?.placement();
        react('smile');
    }
    // Прив’язка до справжньої перешкоди дозволяє підійти, сісти й встати
    // через той самий механізм, що й біля крісла та ліжка.
    function rest(id,kind,seconds,done){
        const g=nodes[id],{x,y,z}=g.position,bed=id==='tent';
        const spot={x,y:y+(bed?.26:.424),z,yaw:Math.PI/2,pose:bed?'lie':'sit'};
        const approach=bed?{x,z:z+1.71}:{x:x-.67,z};
        const item={id:'pine-'+id,x,y,z,rot:0,obj:g,obstacle:g.userData.obstacle,present:()=>pitched};
        const opts={spot,approach,item,outdoorSeat:true,seconds,done};
        if(bed){
            const foot=vector(0,0,1);
            opts.rest={edge:vector(x,y,z+.82),centre:vector(x,y,z),out:foot,foot,
                height:spot.y,seatHeight:spot.y,width:1.03,length:2.13};
            nightRest=weather.night;
            if(nightRest){opts.seconds=NIGHT+2;opts.as='sleep';}   // ціла ніч — справжній сон, а не дрімота (mood.js)
        }
        acts.perform(kind,opts);
    }
    // Ніч у наметі минає приблизно за NIGHT секунд: небо світлішає на очах (TownLife.skip).
    let nightRate=0;
    function sleepOn(dt){
        if(typeof TownLife==='undefined')return;
        if(!nightRate){
            // До ранку: від поточної хвилини до 07:00, не менше години.
            const left=((420-weather.total)%1440+1440)%1440;
            nightRate=Math.max(60,left)/NIGHT;
        }
        TownLife.skip(nightRate*Math.min(dt,.25));
    }
    function sleepEnd(){
        if(!nightRate)return;
        nightRate=0;TownLife.keepSkip(localStorage);
    }
    function kitchen(){
        const {raw,ready}=ForestCamp.meal(earth,kitchenRecipes);
        const food=id=>id==='mushroomCooked'?fungi:fish;
        const choices=[['Сісти','icons/acts/sit.webp',()=>rest('seat','sit',0)]];
        if(!lit)choices.push(['Запалити багаття',art('fire'),()=>{lit=true;}]);
        else{
            // Їжа над вогнем: смажимо просто тут, на багатті, а не на плиті.
            if(raw)choices.push(['Підсмажити',art('fire'),()=>{
                roasting=raw;
                rest('seat','cook',6,()=>{
                    if(!lit||!earth.cook(raw,hero()))return;
                    react('smile');message('Страва в рюкзаку');
                });
            },{over:food(raw)}]);
            else for(const [kind,label,pic] of [['fish','Спіймай рибу',fish],['fungi','Збери дві лисички',fungi]]){
                // Їжі немає: риба й лисички з міткою ведуть туди, де їх узяти.
                const way=forage(kind);
                if(way)choices.push([label,pic,()=>{way();message(label);},{go:true}]);
            }
            choices.push(['Загасити вогонь',art('water'),()=>{lit=false;}]);
        }
        if(ready)choices.unshift(['Поїсти','icons/acts/eat.webp',()=>rest('seat','eat',3,()=>{
            if(earth.useFood(ready,'eat',hero()))react('smile');
        })]);
        panel(choices);
    }
    function interact(id){
        if(id==='start'||id==='fork')return map();
        if(id==='pack')return panel(pitched?[
            ['Багаття',art('fire'),kitchen],['Стежка',art('sign'),map],['Зібрати табір',art('pack'),()=>setup(false)]
        ]:[['Поставити намет',art('tent'),()=>setup(true)],['Стежка',art('sign'),map]]);
        if(['seat','fire','flames','roast','fungi'].includes(id))return kitchen();
        if(id==='tent')return panel([['Спати','icons/acts/sleep.webp',()=>rest('tent','nap',14)],
            ['Зібрати табір',art('pack'),()=>setup(false)]]);
        if(id==='spring'){
            const {x,y,z}=nodes.spring.position;
            const spot={x,y,z:z+1.19,yaw:0,pose:'stand'};
            return acts.perform('drink',{spot,approach:spot,seconds:2.85,done:()=>react('smile')});
        }
        if(id==='prints')return guideTo('den');
        if(id==='lid')id='chest';
        if(id==='chest'&&!found){
            found=true;react('smile');
            globalThis.Mood?.happen('fun',1,'Скарб!');
            // У скрині золоті монети — отже, монети й отримуємо (GameBalance.daily.treasure).
            const coins=earth.earnDaily?.('treasure',10)||0;
            if(coins>0&&typeof walkNotice==='function')walkNotice('🪙 +'+coins,'');
            for(let i=0;i<3;i++)globalThis.GameAudio?.burst(520+i*140,650+i*155,.23,.036,{delay:.14*i});
        }
        if(id==='oak'&&weather.night)id='owl';
        look(id);
    }
    function tap(ray,hit,visible){
        if(!world.visible||!ready||blocked())return false;
        if(view){view=null;return true;}
        let best=hit?.distance??Infinity,id;
        for(const [key,g] of sites){
            if(!g.visible||dist(g)>19)continue;
            const near=ray.intersectObject(g,true)[0];
            if(near&&near.distance<best+.025&&visible(near.distance)){id=key;best=near.distance;}
        }
        // Маленька річ на землі: приймаємо й дотик поряд з нею.
        if(!id&&hit)for(const key of ['pack','chest','den','nest','fire','spring','start','fork']){
            const g=nodes[key];
            if(g.visible&&dist(g)<12&&g.position.distanceTo(hit.point)<.69&&visible(hit.distance)){id=key;break;}
        }
        if(!id)return false;
        const limit=id==='start'||id==='fork'?18:id==='tower'?6:4.8;
        if(dist(nodes[id])>limit)guideTo(id==='lid'?'chest':['seat','fire','tent','flames','roast','fungi'].includes(id)?'pack':id);
        else interact(id);
        return true;
    }
    function update(dt,t){
        if(!near()){
            if(trailIcon){guide(null,trailIcon);trailIcon=null;}
            world.visible=false;view=null;lit=false;sleepEnd();return;
        }
        if(!ready)initialise();
        world.visible=true;
        if(day!==gameDay()){
            resetSecrets();
            if(trailIcon&&['prints','den','nest','chest'].some(id=>art(id)===trailIcon)){
                guide(null,trailIcon);trailIcon=null;
            }
        }
        if(dist(nodes.fire)>21)lit=false;
        for(const [id,g] of sites){
            g.visible=dist(g)<(id==='tower'||id==='oak'?38:id==='start'||id==='fork'||id==='hut'?27:17);
        }
        for(const id of ['tent','fire','seat'])nodes[id].visible&&=pitched;
        if(!acts.busy){roasting=null;nightRest=false;}
        if(nightRest&&acts.soundKind==='nap'&&!weather.night){nightRest=false;acts.wake();}
        if(acts.soundKind==='nap'&&nightRest){lit=false;sleepOn(dt);}
        else sleepEnd();
        const cooking=!!roasting&&acts.soundKind==='cook';
        nodes.fungi.visible=cooking&&roasting==='mushroomCooked';
        nodes.roast.visible=cooking&&!nodes.fungi.visible;
        if(nodes.roast.visible)nodes.roast.rotation.x=t*2;
        nodes.lid.visible&&=!found;
        nightLife(dt,t);
    }
    return {entry,update,tap,cameraView,get pitched(){return pitched;},get lit(){return lit;},get day(){return day;}};
}
