'use strict';

// Люди внутри городских заведений. city-venues.js создаёт команду, когда
// комната становится видна (как сотрудников больницы), и убирает её, когда
// герой уходит далеко. Координаты — метры внутри здания (как plan.local).
// Другие заведения добавляют себя так же: VenueCrew.bakery=(THREE,o)=>{...}.
const VenueCrew=globalThis.VenueCrew||(globalThis.VenueCrew={});

// Общие кусочки: загрузка жителя по образцу из редактора, картинка над головой.
const VenueCrewKit=(()=>{
    // Ребёнок: та же модель, но с детскими пропорциями (family-kids.js).
    const childish=height=>height<1.5&&typeof kidFigure==='function';
    const seat=actor=>actor.kid?kidSeat(actor):0;   // на сколько приподнять ребёнка на стуле
    // Внешности горожан из редактора (people.html). Без них — простые модели.
    function look(i,height,key='venue-'+i){
        const list=typeof PersonLook!=='undefined'?PersonLook.presets:[];
        const base=list.length?list[i%list.length]:null;
        if(!base)return {model:['lina','mark','resident','ilya'][i%4],look:null,height};
        // Рост задаём сами (дети ниже взрослых), образ оставляем как есть.
        return {model:base.base,look:childish(height)?kidShape(PersonLook.citizen({...base,height:PersonLook.BASES[base.base]},key,true),'child'):PersonLook.citizen({...base,height:PersonLook.BASES[base.base]},key,height<1.5),height};
    }
    function release(THREE,body,shared){
        body.removeFromParent();
        const resources=new Set();
        body.traverse(m=>{
            if(!m.isMesh&&!m.isSprite)return;
            if(m.geometry)resources.add(m.geometry);
            if(m.skeleton)resources.add(m.skeleton);
            for(const material of [].concat(m.material)){
                if(shared?.has(material))continue;
                resources.add(material);
                for(const v of Object.values(material))if(v?.isTexture)resources.add(v);
            }
        });
        for(const r of resources)r.dispose?.();
    }
    async function person(THREE,i,height,{fixed=true,key}={}){
        const pick=look(i,height,key);
        const actor=await loadForestActor('resident',height,pick.model,pick.look,{savedFace:false});
        if(childish(height)&&!/^(elina|girl)$/.test(pick.model))kidFigure(THREE,actor,height,'child');
        if(fixed)actor.body.traverse(m=>{
            if(!m.isSkinnedMesh)return;
            const scale=actor.body.children[0].scale.x||1;
            m.frustumCulled=true;
            m.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,actor.height*.5/scale,0),1.35/scale);
            m.castShadow=m.receiveShadow=true;
        });
        return actor;
    }
    // Картинка (эмодзи) в белом кружке над головой. Дети не читают — только значки.
    const icons=new Map();
    function iconTexture(THREE,emoji){
        if(icons.has(emoji))return icons.get(emoji);
        const c=document.createElement('canvas');c.width=c.height=128;
        const g=c.getContext?.('2d');
        if(!g){icons.set(emoji,null);return null;}
        g.fillStyle='#fffdf6';g.beginPath();g.arc(64,60,52,0,Math.PI*2);g.fill();
        g.beginPath();g.moveTo(50,104);g.lineTo(64,124);g.lineTo(78,104);g.fill();
        g.strokeStyle='#2f6f4f33';g.lineWidth=4;g.beginPath();g.arc(64,60,50,0,Math.PI*2);g.stroke();
        g.font='64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        g.textAlign='center';g.textBaseline='middle';g.fillText(emoji,64,64);
        const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
        icons.set(emoji,t);
        return t;
    }
    function bubble(THREE){
        const sprite=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthTest:false}));
        sprite.scale.setScalar(.42);sprite.renderOrder=5;sprite.visible=false;
        // Значок не мешает лучам игры (птицы, нажатия): у Sprite raycast требует камеру.
        sprite.raycast=()=>{};
        let left=0;
        return {sprite,
            show(emoji,seconds=2.6){
                sprite.material.map=iconTexture(THREE,emoji);sprite.material.needsUpdate=true;
                sprite.visible=true;left=seconds;
            },
            update(dt,head){
                if(!sprite.visible)return;
                left-=dt;
                if(left<=0){sprite.visible=false;return;}
                sprite.position.copy(head);sprite.position.y+=.42;
                const k=Math.min(1,left*3,(2.6-left)*6+.4);
                sprite.scale.setScalar(.42*Math.max(.2,k));
            }};
    }
    // Луч до жителя: отрезок от пяток до головы, радиус как у больничных.
    const top=new THREE.Vector3(),bottom=new THREE.Vector3(),onRay=new THREE.Vector3();
    function hitPerson(ray,actor,limit,r=.28){
        if(!actor.body.visible)return null;
        actor.body.getWorldPosition(bottom);bottom.y+=r;
        actor.joints.head.getWorldPosition(top);top.y+=.05;
        const d2=ray.distanceSqToSegment(bottom,top,onRay);
        if(d2>r*r)return null;
        const distance=Math.max(0,onRay.distanceTo(ray.origin)-Math.sqrt(r*r-d2));
        return distance<limit?distance:null;
    }
    const turn=(from,to,dt,speed=7)=>{
        const delta=to-from;
        return from+Math.atan2(Math.sin(delta),Math.cos(delta))*(-Math.expm1(-dt*speed));
    };
    return {look,release,person,seat,bubble,hitPerson,turn,iconTexture};
})();

// Магазин: продавец за прилавком и покупатели. Покупатель заходит, идёт к
// полке, берёт товар, платит у прилавка и уходит; потом заходит новый.
// Нажми на продавца — откроется прилавок. Нажми на покупателя — он помашет
// и покажет картинкой, что купил.
VenueCrew.shop=function(THREE,{inside,item:o,shared,mobile,serve}){
    const shopKey='shop-'+(o.id??[o.x,o.z].join(','));
    const X=o.w/2,Z=o.d/2,till=-Z+Math.min(2,o.d*.26);
    const shelves=o.w>=6&&o.d>=6;
    const goods=['🍎','🥖','🥛','🥕','🧀','🍌','🥚','🍅','🍐','🐟'];
    const people=[];
    let disposed=false,loaded=0,tick=0;
    const eye=new THREE.Vector3(),head=new THREE.Vector3();
    // Маршрут одного покупателя: вход, полка (одна или две), касса, выход.
    function route(k){
        const side=k%2?1:-1,entry={x:side*.35,z:Z-.75};
        const stops=[entry];
        if(shelves){
            const aisle=side*(X-2.45);
            const first=Math.random()<.5?1.4:-.55,second=first>0?-.55:1.4;
            stops.push({x:aisle,z:first,face:side>0?-Math.PI/2:Math.PI/2,act:'pick'});
            if(Math.random()<.6)stops.push({x:aisle,z:second,face:side>0?-Math.PI/2:Math.PI/2,act:'pick'});
        }else stops.push({x:side*Math.min(1.6,X-.8),z:Z-1.6,act:'look'});
        // Платят сбоку прилавка, чтобы место героя (по центру) было свободно.
        stops.push({x:side*Math.min(1.35,X-.9),z:till+.85,face:0,act:'pay'});
        stops.push({x:side*.35,z:Z-.6,act:'leave'});
        return stops;
    }
    function bag(){
        const g=new THREE.Group();
        const paper=new THREE.MeshLambertMaterial({color:0xc69c6d});
        const box=new THREE.Mesh(new THREE.BoxGeometry(.2,.24,.13),paper);box.position.y=-.16;
        const fold=new THREE.Mesh(new THREE.BoxGeometry(.205,.02,.135),new THREE.MeshLambertMaterial({color:0xa97f51}));fold.position.y=-.04;
        g.add(box,fold);g.visible=false;
        return g;
    }
    async function seller(){
        const actor=await VenueCrewKit.person(THREE,4,1.68,{key:shopKey+'-seller'});
        if(disposed){VenueCrewKit.release(THREE,actor.body,shared);return;}
        const body=actor.body;body.name='shop-seller';
        // За прилавком, чуть сбоку от кассы, лицом к залу.
        body.position.set(-.55,0,till-.78);body.rotation.y=Math.PI;
        inside.add(body);
        const b=VenueCrewKit.bubble(THREE);inside.add(b.sprite);
        people.push({role:'seller',actor,home:Math.PI,bubble:b,greeted:false,pause:0,busy:0});
        loaded++;
    }
    async function customer(k){
        const actor=await VenueCrewKit.person(THREE,k+1,1.62+(k%2)*.12,{key:shopKey+'-customer-'+k});
        if(disposed){VenueCrewKit.release(THREE,actor.body,shared);return;}
        const body=actor.body;body.name='shop-customer-'+k;
        const held=bag();
        // Пакет висит в правой руке и качается вместе с ней.
        body.updateMatrixWorld(true);body.add(held);
        const hand=actor.joints.handr;
        if(hand){hand.getWorldPosition(held.position);held.position.y-=.02;hand.attach(held);}
        else held.position.set(-.25,.78,0);
        inside.add(body);
        const b=VenueCrewKit.bubble(THREE);inside.add(b.sprite);
        const c={role:'customer',k,actor,bubble:b,bag:held,stops:null,step:0,wait:2+k*5,act:null,actT:0,want:goods[(k*3)%goods.length]};
        body.visible=false;
        people.push(c);loaded++;
    }
    function begin(c){
        c.stops=route(c.k);c.step=0;c.act=null;c.actT=0;
        c.want=goods[Math.floor(Math.random()*goods.length)];
        c.bag.visible=false;
        const s=c.stops[0];c.actor.body.position.set(s.x,0,Math.min(Z-.35,s.z+.4));
        c.actor.body.rotation.y=0;c.actor.body.visible=true;
    }
    if(typeof loadForestActor==='function'){
        seller();
        const count=mobile?1:(shelves?2:1);
        for(let k=0;k<count;k++)customer(k);
    }
    function moveCustomer(c,dt,hero){
        const body=c.actor.body;
        if(!c.stops){
            // Не появляемся из двери прямо на герое.
            if((c.wait-=dt)<=0&&Math.hypot(hero.x-(c.k%2?.35:-.35),hero.z-(Z-.4))>.8)begin(c);
            return;
        }
        const s=c.stops[c.step];
        // Стоит у полки, а герой встал прямо в него — отходит, не дожидаясь конца дела.
        if(c.act&&c.act!=='pay'&&Math.hypot(body.position.x-hero.x,body.position.z-hero.z)<.4){c.act=null;c.step=Math.min(c.step+1,c.stops.length-1);}
        if(c.act){
            c.actT+=dt;
            if(s.face!==undefined)body.rotation.y=VenueCrewKit.turn(body.rotation.y,s.face,dt);
            const len=c.act==='pay'?3.2:c.act==='pick'?2.4:1.6;
            if(c.act==='pick'){
                c.actor.play(c.actT<1.6?'pick':'idle',24,dt);
                if(c.actT>1.2&&!c.bag.visible){c.bag.visible=true;}
            }else if(c.act==='pay'){
                c.actor.play('idle',24,dt);
                if(c.actT<dt*1.5){c.actor.gesture('hand');c.bubble.show('🪙',1.6);}
                if(c.actT>1.7&&c.actT-dt<=1.7)c.bubble.show(c.want,1.6);
            }else c.actor.play('idle',24,dt);
            if(c.actT>=len){c.act=null;c.step++;}
            if(c.step>=c.stops.length){body.visible=false;c.stops=null;c.wait=4+Math.random()*7;}
            return;
        }
        const dx=s.x-body.position.x,dz=s.z-body.position.z,d=Math.hypot(dx,dz);
        if(d<.06){
            c.act=s.act||'look';c.actT=0;
            if(c.act==='leave'){body.visible=false;c.stops=null;c.wait=4+Math.random()*7;}
            return;
        }
        // Уступаем дорогу герою и другим покупателям: шаг в сторону, иначе ждём.
        const speed=.85,step=Math.min(d,speed*dt),px=body.position.x,pz=body.position.z;
        // Герой может оказаться вплотную (вошёл, когда покупатель стоял у полки) — тогда разрешаем любой шаг прочь.
        const toHero=Math.hypot(px-hero.x,pz-hero.z);
        const crowded=(nx,nz)=>{const gap=Math.hypot(nx-hero.x,nz-hero.z);return gap<.6&&gap<=toHero||
            Math.abs(nx)>(shelves?X-2.05:X-.75)||nz>Z-.3||nz<till+.5||
            people.some(p=>{
                if(p===c||p.role!=='customer'||!p.actor.body.visible)return false;
                const q=p.actor.body.position,gap=Math.hypot(nx-q.x,nz-q.z);
                return gap<.55&&gap<Math.hypot(px-q.x,pz-q.z);
            });};
        let mx=dx/d,mz=dz/d;
        if(crowded(px+mx*step,pz+mz*step)){
            const side=c.k%2?1:-1;
            const ways=[[mx*.5+mz*side,mz*.5-mx*side],[mx*.5-mz*side,mz*.5+mx*side],[mz*side,-mx*side],[-mz*side,mx*side],[px-hero.x||.01,pz-hero.z]];
            const way=ways.map(([a,b])=>{const l=Math.hypot(a,b);return [a/l,b/l];}).find(([a,b])=>!crowded(px+a*step,pz+b*step));
            if(!way){c.actor.play('idle',24,dt);return;}
            [mx,mz]=way;
        }
        body.rotation.y=VenueCrewKit.turn(body.rotation.y,Math.atan2(-mx,-mz),dt,9);
        body.position.x=px+mx*step;body.position.z=pz+mz*step;
        c.actor.play('walk',24*speed/1.4,dt);
    }
    function update(dt,x,z,height=1.7){
        if(!loaded)return;
        inside.localToWorld(eye.set(x,height*.9,z));
        const hero={x,z};
        for(const p of people){
            const {actor}=p,body=actor.body;
            if(p.role==='seller'){
                const dx=body.position.x-x,dz=body.position.z-z,d=Math.hypot(dx,dz);
                const engage=d<5.2;
                // Продавец смотрит на героя, а если его нет — на покупателя у кассы.
                const payer=people.find(q=>q.role==='customer'&&q.act==='pay');
                let face=p.home,look=null;
                if(engage){face=Math.atan2(dx,dz);look=eye;}
                else if(payer){
                    const q=payer.actor.body.position;face=Math.atan2(body.position.x-q.x,body.position.z-q.z);
                    look=inside.localToWorld(head.set(q.x,1.5,q.z)).clone();
                }
                body.rotation.y=VenueCrewKit.turn(body.rotation.y,face,dt);
                actor.life?.lookAt(look);
                p.pause=Math.max(0,p.pause-dt);
                if(!p.greeted&&engage&&!p.pause){
                    p.greeted=true;p.pause=10;actor.gesture('wave');actor.react('smile');p.bubble.show('👋',2);
                }
                if(d>6.5)p.greeted=false;
                if(payer&&payer.actT<dt*1.5)p.busy=1.4;
                if(p.busy>0){p.busy-=dt;actor.play(p.busy>.6?'pick':'idle',24,dt);}
                else actor.play('idle',24,dt);
            }else moveCustomer(p,dt,hero);
            if(body.visible){
                actor.joints.head.getWorldPosition(head);inside.worldToLocal(head);
                p.bubble.update(dt,head);
            }else p.bubble.sprite.visible=false;
        }
        tick+=dt;
    }
    function pick(caster,limit=Infinity){
        if(!inside.visible)return;
        let hit;
        for(const p of people){
            const d=VenueCrewKit.hitPerson(caster.ray,p.actor,limit);
            if(d==null)continue;
            limit=d;hit={distance:d,who:p};
        }
        if(!hit)return;
        const p=hit.who;
        return {distance:hit.distance,crew:()=>tap(p)};
    }
    function tap(p){
        const {actor}=p;
        actor.react('smile');
        if(p.role==='seller'){
            p.bubble.show('🛒',1.8);
            actor.gesture('wave');
            serve?.();
            return;
        }
        // Покупатель показывает, что выбрал.
        p.bubble.show(p.bag.visible||p.act==='pay'?p.want:'🤔',2.4);
        if(!p.act&&p.stops)actor.gesture?.('wave');
        else if(p.act)p.actT=Math.min(p.actT,.6);
    }
    function dispose(){
        disposed=true;
        for(const p of people){VenueCrewKit.release(THREE,p.actor.body,shared);p.bubble.sprite.removeFromParent();}
        people.length=0;
    }
    return {update,pick,dispose,get people(){return people;}};
};

// Почта и офис: один работник за стойкой. Здоровается, разбирает бумаги, говорит
// по телефону. Нажми на него — откроется то же окно, что у стойки.
VenueCrew.post=VenueCrew.office=function(THREE,{inside,plan,item:o,shared,serve}){
    const desk=plan.props.find(a=>a.model==='counter');
    if(!desk||typeof loadForestActor!=='function')return null;
    const post=o.s==='post',spot={x:desk.x-.55,z:desk.z-.78};
    const eye=new THREE.Vector3(),head=new THREE.Vector3();
    let worker=null,bubble=null,disposed=false,greeted=false,timer=4,job=null,left=0;
    VenueCrewKit.person(THREE,post?2:5,post?1.66:1.74,{key:o.s+'-clerk-'+(o.id??'')}).then(actor=>{
        if(disposed){VenueCrewKit.release(THREE,actor.body,shared);return;}
        worker=actor;actor.body.name=o.s+'-clerk';
        actor.body.position.set(spot.x,0,spot.z);actor.body.rotation.y=Math.PI;
        bubble=VenueCrewKit.bubble(THREE);inside.add(actor.body,bubble.sprite);
    }).catch(e=>{if(!disposed)console.warn('Работник не загрузился',e);});
    function update(dt,x,z,height=1.7){
        if(!worker)return;
        const body=worker.body,dx=body.position.x-x,dz=body.position.z-z,d=Math.hypot(dx,dz),here=d<5.2;
        body.rotation.y=VenueCrewKit.turn(body.rotation.y,here?Math.atan2(dx,dz):Math.PI,dt);
        worker.life?.lookAt(here?inside.localToWorld(eye.set(x,height*.9,z)):null);
        if(here&&!greeted){greeted=true;job=null;left=0;timer=9;worker.gesture('wave');worker.react?.('smile');bubble.show(post?'📦':'💼',2.2);}
        if(d>6.5)greeted=false;
        if(left>0){if((left-=dt)<=0)job=null;}
        else if((timer-=dt)<=0){
            timer=9+Math.random()*9;job=!here&&Math.random()<.5?'phone':'pick';left=job==='phone'?5:1.6;
        }
        worker.play(job||'idle',24,dt);
        globalThis.updateActionPhone?.(worker,job==='phone',dt);
        worker.joints.head.getWorldPosition(head);inside.worldToLocal(head);bubble.update(dt,head);
    }
    function pick(caster,limit=Infinity){
        if(!worker||!inside.visible)return;
        const distance=VenueCrewKit.hitPerson(caster.ray,worker,limit);
        if(distance==null)return;
        return {distance,crew(){worker.react?.('smile');worker.gesture('wave');bubble.show(post?'📦':'💼',1.8);serve?.();}};
    }
    function dispose(){
        disposed=true;
        if(worker){VenueCrewKit.release(THREE,worker.body,shared);bubble.sprite.removeFromParent();worker=null;}
    }
    return {update,pick,dispose,get worker(){return worker;}};
};

// Класс в школе (school.js рисует его в своём окне). Одноклассники сидят за
// партами, тянут руку, радуются верному ответу и хлопают за пятёрку.
// Учитель ходит у доски. Нажми на ученика или учителя — помашут в ответ.
VenueCrew.classroom=function(THREE,{scene,mobile,teacher}){
    // Парты стоят рядами z -0.6 и 1.05 (стулья на +0.55), колонки x -2.6/0/2.6.
    // Заднюю парту у камеры не занимаем: она закрыла бы доску.
    // На телефоне (узкий экран) видна только середина класса: сажаем туда.
    const seats=mobile?[[0,-.05],[0,1.6],[-2.6,-.05],[2.6,-.05]]:[[-2.6,-.05],[0,-.05],[2.6,-.05],[-2.6,1.6],[2.6,1.6],[0,1.6]];
    const kids=[],ray=new THREE.Raycaster(),head=new THREE.Vector3();
    let disposed=false,hands=3,teach={x:-1.3,goal:-1.3,wait:5,bubble:null,actor:null};
    const sitLift=h=>.46*(1-h/1.72);
    seats.forEach(([x,z],k)=>{
        const h=1.24+(k%3)*.05;
        VenueCrewKit.person(THREE,k+2,h,{key:'school-'+k}).then(actor=>{
            if(disposed){VenueCrewKit.release(THREE,actor.body);return;}
            const body=actor.body;body.name='class-kid-'+k;
            // Ребёнок ниже взрослого: поднимаем, чтобы сидел на стуле, а не в нём.
            body.position.set(x,sitLift(h)+VenueCrewKit.seat(actor),z+.06);body.rotation.y=0;
            scene.add(body);
            const b=VenueCrewKit.bubble(THREE);b.sprite.scale.setScalar(.36);scene.add(b.sprite);
            kids.push({actor,bubble:b,anim:'sit',left:0,h});
        }).catch(e=>console.warn('Одноклассник не загрузился',e));
    });
    function attachTeacher(actor){
        teach.actor=actor;
        if(!teach.bubble){teach.bubble=VenueCrewKit.bubble(THREE);scene.add(teach.bubble.sprite);}
    }
    if(teacher)attachTeacher(teacher);
    function act(kid,name,emoji){
        if(!kid.actor.has(name))name='sit';
        kid.anim=name;kid.left=name==='sit'?0:Math.max(1.6,kid.actor.duration(name));
        if(emoji)kid.bubble.show(emoji,2.2);
    }
    // Ответ героя: верно — класс радуется, неверно — кто-то сочувствует.
    function cheer(ok){
        for(const kid of kids){
            if(ok)act(kid,Math.random()<.5?'sit_happy':'sit_laugh',Math.random()<.35?'👏':null);
            else if(Math.random()<.3)act(kid,'sit_sad');
        }
        if(teach.actor){teach.actor.gesture(ok?'happy':'sad');teach.bubble?.show(ok?'👍':'🤔',1.8);}
    }
    function grade(g){
        for(const kid of kids)act(kid,g>=4?'sit_happy':'sit',g>=4?(g===5?'⭐':'👏'):null);
        if(teach.actor){teach.actor.gesture(g>=4?'happy':'wave');teach.bubble?.show(g===5?'⭐':g>=4?'👍':'📖',2.4);}
    }
    function update(dt,asking){
        // Пока на доске вопрос, кто-то тянет руку.
        if(asking&&kids.length&&(hands-=dt)<=0){
            hands=2.5+Math.random()*3;
            const kid=kids[Math.floor(Math.random()*kids.length)];
            if(kid.anim==='sit')act(kid,'sit_wave','✋');
        }
        for(const kid of kids){
            if(kid.left>0&&(kid.left-=dt)<=0)kid.anim='sit';
            kid.actor.play(kid.anim,24,dt,undefined,true);
            kid.actor.joints.head.getWorldPosition(head);kid.bubble.update(dt,head);
        }
        const t=teach.actor;
        if(t){
            const body=t.body;
            // Учитель прохаживается вдоль доски и встаёт лицом к классу.
            if(Math.abs(teach.goal-body.position.x)<.04){
                if((teach.wait-=dt)<=0){
                    teach.wait=5+Math.random()*6;
                    teach.goal=[-1.3,0,1.3][Math.floor(Math.random()*3)];
                }
                body.rotation.y=VenueCrewKit.turn(body.rotation.y,Math.PI,dt,4);
                t.play('idle',24,dt);
            }else{
                const dir=Math.sign(teach.goal-body.position.x);
                body.position.x+=dir*Math.min(Math.abs(teach.goal-body.position.x),.7*dt);
                body.rotation.y=VenueCrewKit.turn(body.rotation.y,dir>0?-Math.PI/2:Math.PI/2,dt,8);
                t.play('walk',24*.7/1.4,dt);
            }
            if(teach.bubble){t.joints.head.getWorldPosition(head);teach.bubble.update(dt,head);}
        }
    }
    const picks=['😊','✏️','📚','🎨','⚽','🎵','🍎'];
    function tap(ndc,camera){
        ray.setFromCamera(ndc,camera);
        let best=null,limit=Infinity;
        for(const kid of kids){
            const d=VenueCrewKit.hitPerson(ray.ray,kid.actor,limit,.3);
            if(d!=null){limit=d;best=kid;}
        }
        const td=teach.actor&&VenueCrewKit.hitPerson(ray.ray,teach.actor,limit,.3);
        if(td!=null&&td!==false&&td<limit){
            teach.actor.gesture('wave');teach.actor.react('smile');teach.bubble?.show('📖',2);return true;
        }
        if(!best)return false;
        act(best,'sit_wave',picks[Math.floor(Math.random()*picks.length)]);
        best.actor.react('smile');
        return true;
    }
    function dispose(){
        disposed=true;
        for(const kid of kids){VenueCrewKit.release(THREE,kid.actor.body);kid.bubble.sprite.removeFromParent();}
        teach.bubble?.sprite.removeFromParent();
        kids.length=0;
    }
    return {update,cheer,grade,tap,dispose,attachTeacher,get kids(){return kids;}};
};
