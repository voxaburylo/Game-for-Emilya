'use strict';

// Жизнь в подъезде: войти с улицы, лифт, двери квартир, соседи с просьбами.
// Значки — круглые, у самих дверей (ui/world-pins.js); слова только в подсказках.
function createApartmentLife({earth,sites,book:property,travel,blocked,openAsset,tick}){
    const T=globalThis.THREE,P=sites.plan,homes=sites.homes,A=Apartments;
    const book=A.create(earth),rooms=createApartmentRooms(T,{homes,plan:P,ground:sites.ground,furniture:globalThis.furnitureShop});
    const item=id=>P.layout.items.find(o=>o.id===id&&o.t==='building');
    const el=(tag,cls,html='')=>{const n=document.createElement(tag);if(cls)n.className=cls;n.innerHTML=html;return n;};
    const pic=(src,cls='')=>'<img alt="" class="'+cls+'" src="'+(src.includes('/')?src:'../ui/toys/'+src+'.webp')+'">';
    const coinHtml=n=>'<span class="apt-coin">'+n+pic('coins')+'</span>';
    const fade=el('div','apt-fade');document.body.append(fade);
    const dlg=el('dialog','apt-dialog');document.body.append(dlg);
    dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
    const furnishB=el('button','apt-furnish',pic('icons/interiors/living.webp')+'<i>'+'<svg viewBox="0 0 24 24"><path d="M5 19l1-4L16.5 4.5l3 3L9 18z"/></svg></i>');
    furnishB.type='button';furnishB.hidden=true;furnishB.setAttribute('aria-label','Облаштувати квартиру');furnishB.title='Облаштувати квартиру';
    furnishB.onclick=()=>decor?.edit(true);document.body.append(furnishB);
    const pins=[];
    let room=null,decor=null,ringing=null,cat=null,moving=false,since=0;
    const active=()=>room&&homes.active===room?room:null;

    // ---------- переходы ----------
    function go(open){
        if(moving||blocked())return false;
        moving=true;fade.classList.add('on');
        setTimeout(()=>{
            try{leaveRoom();open();}
            catch(e){console.warn('apartment',e);}
            finally{setTimeout(()=>{fade.classList.remove('on');moving=false;},130);}
        },170);
        return true;
    }
    function leaveRoom(){
        decor?.dispose();decor=null;stopRing(true);dropCat();hidePins();furnishB.hidden=true;
        if(active())homes.close();room=null;
    }
    function place(spawn){
        room=spawn.room;
        const why=travel(spawn);
        if(why){leaveRoom();return false;}
        return true;
    }
    function enterHall(id,floor=1,from=null){
        const o=item(id),block=A.block(id);if(!o||!block)return false;
        const spawn=rooms.openHall(o,block,floor),d=from&&spawn.room.doors.find(d=>d.flat===from);
        if(d)Object.assign(spawn,spawn.room.plan.beside(d));
        if(!place(spawn))return false;
        room.leave=()=>go(()=>street(id));
        room.taps=[...room.doors.map(d=>({obj:d.g,act:()=>useDoor(d)}))];
        meetCat();refresh();return true;
    }
    function street(id){
        const o=item(id);leaveRoom();if(!o)return;
        const depth=P.dims(o).d/2+2,s=Math.sin(o.r),c=Math.cos(o.r);
        travel({x:o.x+s*depth,z:o.z+c*depth,yaw:o.r});
    }
    function enterFlat(key){
        const F=A.flats[key],o=item(F.block);if(!o)return false;
        const l=book.look(key),mine=()=>book.lives(key);
        const spawn=rooms.openFlat(key,o,{paper:l.paper,floor:l.floor,mine});
        if(!place(spawn))return false;
        decor=FlatDecor.create(T,{room,book,earth,shop:globalThis.furnitureShop,rooms,hero:sites.position,changed:tick,
            message:t=>flash(t)});
        room.edit=decor;
        room.leave=()=>go(()=>enterHall(F.block,F.floor,key));
        refresh();return true;
    }
    // Короткий знак посреди экрана: мало монет, нет места.
    const sign=el('div','apt-sign');sign.hidden=true;document.body.append(sign);let signT=0;
    function flash(t){sign.innerHTML=t==='🪙'?pic('coins')+'<b>!</b>':t;sign.hidden=false;clearTimeout(signT);signT=setTimeout(()=>sign.hidden=true,1300);}

    // ---------- значки у дверей ----------
    function hidePins(){for(const b of pins)b.hidden=true;}
    function refresh(){
        hidePins();
        const r=active();if(!r)return;
        const list=[];
        const world=(x,y,z)=>{const p=r.plan.point(x,z);return {x:p.x,y:r.y+y,z:p.z};};
        if(r.hall){
            const day=book.task();
            for(const d of r.doors){
                const at=world(d.x,1.5,d.z+.1),act=()=>useDoor(d);
                if(d.flat){
                    const a=book.access(d.flat),F=A.flats[d.flat];
                    list.push(['own','lease'].includes(a)?{img:'icons/pics/house.webp',label:'Моя квартира',at,act}:
                        a==='let'?{img:'../ui/toys/coins.webp',label:'Квартиру здано',soft:true,at,act}:
                        {img:'icons/pics/key.webp',badge:String(F.day),label:'Вільна квартира',soft:true,at,act});
                }else{
                    const q=book.ask(d.who);
                    list.push(q?{img:askPic(q),help:true,label:A.neighbours[d.who].name,at,act}:{img:'icons/pics/bell.webp',soft:true,label:A.neighbours[d.who].name,at,act});
                }
            }
            list.push({svg:'lift',label:'Ліфт',at:world(0,1.5,r.plan.lift.z+.1),act:openLift});
            if(r.floor===1)list.push({icon:'door',soft:true,label:'На вулицю',at:world(0,1.2,r.plan.Z-.1),act:()=>r.leave()});
            if(r.floor===1&&day?.kind==='mail'&&!day.have)list.push({img:'../ui/toys/mail.webp',help:true,main:true,label:'Забрати лист',at:world(r.plan.boxes.x+.2,1.4,r.plan.boxes.z),act:takeMail});
            if(cat?.here)list.push({img:'icons/pics/cat.webp',help:true,main:true,label:'Котик!',at:world(cat.x,1.15,cat.z),act:takeCat});
        }
        else list.push({icon:'door',soft:true,label:'На площадку',at:world(0,1.2,r.plan.Z-.1),act:()=>r.leave()});
        while(pins.length<list.length){const b=el('button');b.type='button';b.hidden=true;b.onclick=()=>{if(!moving&&!blocked()&&!dlg.open)b._act?.();};document.body.append(b);pins.push(b);}
        list.forEach((p,i)=>{
            const b=pins[i];b._act=p.act;
            WorldPins.set(b,{icon:p.icon||'',img:p.img||(p.svg?liftImage():''),label:p.label,badge:p.badge||'',soft:!!p.soft,help:!!p.help,room:true,at:p.at});b.classList.toggle('main',!!p.main);b.hidden=false;
        });
    }
    const liftImage=()=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect x="5" y="3" width="30" height="34" rx="4" fill="#dfe6e8"/><path d="M20 5v30" stroke="#7a868b" stroke-width="1.6"/><path d="M12.5 13l5 7h-10zM27.5 27l5-7h-10z" fill="#1d6e4c"/></svg>');
    const askPic=q=>q.kind==='mail'?'../ui/toys/mail.webp':q.kind==='cat'?'icons/pics/cat.webp':'icons/pics/'+q.item+'.webp';

    // ---------- лифт ----------
    function openLift(){
        const r=active();if(!r?.hall)return;
        const id=r.plan.block.id,floors=r.plan.block.floors,t=book.task();
        const rows=floors.map((f,i)=>{
            const n=i+1,signs=[];
            if(n===1)signs.push(pic('icons/pics/door.webp'));
            for(const side of ['left','right']){
                if(typeof f[side]==='number'){const q=book.ask(f[side]);if(q)signs.push('<span class="apt-need">'+pic(askPic(q))+'</span>');}
                else{const key=Object.values(A.flats).find(q=>q.block===id&&q.floor===n&&q.side===side).key;signs.push(pic(book.lives(key)?'icons/pics/house.webp':book.access(key)==='let'?'coins':'icons/pics/key.webp'));}
            }
            if(t&&!t.have&&A.neighbours[t.who].block===id&&t.floor===n)signs.push('<span class="apt-look">'+pic(t.kind==='cat'?'paw':'mail')+'</span>');
            return '<button type="button" data-floor="'+n+'" aria-label="Поверх '+n+'"'+(n===r.floor?' aria-current="true"':'')+'><b>'+n+'</b><span>'+signs.join('')+'</span></button>';
        }).reverse().join('');
        show('apt-lift',rows);
        dlg.onclick=e=>{const b=e.target.closest('[data-floor]');if(!b)return;dlg.close();const n=+b.dataset.floor;if(n!==r.floor)go(()=>enterHall(id,n));};
    }
    function show(cls,html){
        dlg.className='apt-dialog '+cls;
        dlg.innerHTML='<button type="button" class="apt-x" aria-label="Закрити"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><div class="apt-body">'+html+'</div>';
        dlg.onclick=null;dlg.querySelector('.apt-x').onclick=()=>dlg.close();
        if(!dlg.open)dlg.showModal();
    }

    // ---------- двери ----------
    function useDoor(d){
        if(moving||blocked()||dlg.open)return;
        if(d.who!==null)return ring(d);
        const a=book.access(d.flat);
        if(['own','lease'].includes(a)){d.want=1;go(()=>enterFlat(d.flat));}
        else if(a==='let')openAsset(d.flat);
        else offer(d);
    }
    function offer(d){
        const key=d.flat,F=A.flats[key],K=A.kinds[F.kind],coins=()=>earth.family.coins;
        const tile=(id,img,label,price)=>Tile.html({id,img,label,price,coins:coins()});
        show('apt-offer','<img class="apt-photo" alt="" src="'+K.art.replace('../walk/','')+'"><div class="apt-size">'+'<i></i>'.repeat({studio:1,two:2,family:3,loft:4}[F.kind])+'<b>'+F.floor+'</b></div><div class="apt-tiles">'+
            tile('look','icons/pics/magnifier.webp','Оглянути',0)+tile('day','icons/pics/sun.webp','Зняти на день',book.leaseCost(key,1))+
            tile('week','icons/flats/week.svg','Зняти на тиждень',book.leaseCost(key,7))+tile('buy','icons/pics/key.webp','Купити назавжди',F.price)+'</div>');
        dlg.onclick=e=>{
            const b=e.target.closest('.ui-tile');if(!b)return;
            if(b.dataset.state==='locked'){flash('🪙');return;}
            const k=b.dataset.id;
            if(k!=='look'){
                const r=k==='buy'?property.act(key,'buy'):book.lease(key,k==='week'?7:1);
                if(!r.ok){flash('🪙');return;}
                tick();
            }
            dlg.close();go(()=>enterFlat(key));
        };
    }

    // ---------- соседи ----------
    function ring(d){
        if(ringing){if(ringing.d===d&&ringing.ready)talk(ringing);return;}
        const r=active(),n=A.neighbours[d.who],R=ringing={d,n,room:r,left:14,ready:false};
        d.want=1;
        VenueCrewKit.person(T,n.face,1.62+(n.id%3)*.06).then(actor=>{
            if(ringing!==R||active()!==r){VenueCrewKit.release(T,actor.body);return;}
            R.actor=actor;R.bubble=VenueCrewKit.bubble(T);
            const body=actor.body;
            body.position.set(d.x+.05,0,d.z+.3);body.rotation.y=0;   // лицом на площадку
            r.group.add(body,R.bubble.sprite);R.ready=true;
            actor.gesture('wave');actor.react('smile');
            talk(R);
        }).catch(e=>{console.warn('neighbour',e);if(ringing===R)stopRing();});
    }
    function stopRing(now=false){
        const R=ringing;if(!R)return;ringing=null;R.d.want=0;
        if(R.actor){VenueCrewKit.release(T,R.actor.body);R.bubble.sprite.removeFromParent();}
    }
    const heartsHtml=n=>{const next=[3,6,10].find(k=>k>n),shown=next||10;return '<div class="apt-hearts">'+Array.from({length:shown},(_,i)=>'<i class="'+(i<n?'on':'')+'"></i>').join('')+(next?pic('icons/pics/gift.webp'):'')+'</div>';};
    function talk(R){
        const {n}=R,q=book.ask(n.id),t=book.task();
        R.left=14;
        if(!q){R.bubble.show(['😊','❤️','👋'][n.id%3],2.6);R.actor.gesture('wave');R.left=3;return;}
        R.bubble.show(q.kind==='mail'?'✉️':q.kind==='cat'?'🐈':'🙏',6);
        const have=q.kind==='goods'?(earth.family.harvest?.[q.item]||0):t?.who===n.id&&t.have?1:0,need=q.kind==='goods'?q.n:1;
        const started=t?.who===n.id,ok=have>=need;
        const pay=8+(q.kind==='goods'?q.n*4:0);
        // Нашёл письмо или кота — галочка вместо «1» и «?».
        const mark=t=>ok?'<b class="apt-ok">✓</b>':'<b>'+t+'</b>';
        const where=q.kind==='mail'?'<span class="apt-need">'+pic('mail')+'</span>'+mark('1'):q.kind==='cat'?'<span class="apt-need">'+pic('icons/pics/cat.webp')+'</span>'+mark('?'):
            '<span class="apt-need">'+pic(askPic(q))+'</span><b>'+Math.min(have,need)+'/'+need+'</b>';
        show('apt-talk','<div class="apt-who">'+pic('models/look-'+n.face+'.jpg')+heartsHtml(book.hearts(n.id))+'</div><div class="apt-ask">'+where+'</div>'+
            '<button type="button" class="apt-yes" '+(ok||q.kind!=='goods'&&!started?'':'disabled')+' aria-label="'+(ok?'Віддати':'Допомогти')+'">'+pic('cheer')+(ok?coinHtml('+'+pay):'')+'</button>');
        dlg.querySelector('.apt-yes').onclick=()=>{
            if(!ok){if(book.accept(n.id).ok){dlg.close();R.actor?.gesture('wave');R.left=2;refresh();}return;}
            const res=book.give(n.id);if(!res.ok)return;
            dlg.close();tick();R.left=4;R.bubble?.show(res.gift?'🎁':'❤️',3.5);R.actor?.gesture('happy');R.actor?.react('smile');
            if(res.gift)show('apt-gift','<div class="apt-ask">'+pic('icons/furniture/'+res.gift+'.webp')+'</div>'+heartsHtml(res.hearts)+'<button type="button" class="apt-yes" aria-label="Дякую">'+pic('icons/pics/gift.webp')+'</button>'),dlg.querySelector('.apt-yes').onclick=()=>dlg.close();
            refresh();
        };
    }
    function takeMail(){if(book.found('mail').ok){flash(pic('mail')+'<b>✓</b>');refresh();}}

    // ---------- потерянный кот ----------
    function meetCat(){
        const r=active(),t=book.task();
        if(!r?.hall||t?.kind!=='cat'||t.have||t.floor!==r.floor||A.neighbours[t.who].block!==r.plan.block.id)return;
        const C=cat={here:true,x:-1.35,z:.7};
        // Кот соседа пушистый, как на его значке (models/shop-pets/kitten.glb), а не сфинкс игрока.
        new T.GLTFLoader().loadAsync('models/shop-pets/kitten.glb').then(g=>{
            if(cat!==C||active()!==r)return;
            const o=g.scene;C.mixer=new T.AnimationMixer(o);
            const clip=g.animations.find(c=>/sit/i.test(c.name))||g.animations.find(c=>/idle/i.test(c.name))||g.animations[0];
            if(clip){C.mixer.clipAction(clip).play();C.mixer.update(.6);}
            o.updateMatrixWorld(true);
            const b=new T.Box3().setFromObject(o,true),k=.36/((b.max.y-b.min.y)||1);
            o.scale.multiplyScalar(k);o.position.set(C.x,-b.min.y*k,C.z);o.rotation.y=1.1;
            o.traverse(m=>{if(m.isMesh){m.frustumCulled=false;m.castShadow=true;}});
            r.group.add(o);C.obj=o;r.taps.push({obj:o,act:takeCat});
        }).catch(e=>console.warn('cat',e));
    }
    function dropCat(){
        const o=cat?.obj;cat=null;if(!o)return;o.removeFromParent();
        o.traverse(m=>{if(!m.isMesh)return;m.geometry.dispose();for(const a of [].concat(m.material)){a.map?.dispose();a.dispose();}});
    }
    function takeCat(){
        if(!cat?.here||!book.found('cat').ok)return;
        cat.here=false;flash(pic('icons/pics/cat.webp')+'<b>❤️</b>');
        const r=active();if(r)r.taps=r.taps.filter(t=>t.obj!==cat.obj);
        setTimeout(dropCat,900);refresh();
    }

    // ---------- вход с улицы ----------
    const gate=el('button');gate.type='button';gate.hidden=true;document.body.append(gate);
    let gateId=null;gate.onclick=()=>{const id=gateId;if(id&&!blocked()&&!homes.active)go(()=>enterHall(id,1));};
    function street0(p){
        if(homes.active||moving||blocked())return null;
        for(const b of A.blocks){
            const o=item(b.id);if(!o)continue;
            const d=P.dims(o).d/2,s=Math.sin(o.r),c=Math.cos(o.r),x=o.x+s*(d+.4),z=o.z+c*(d+.4);
            if(Math.hypot(p.x-x,p.z-z)<4.2)return {id:b.id,x,y:sites.ground(x,z)+1.6,z};
        }
        return null;
    }
    const head=new T.Vector3();
    function update(dt){
        const r=active();
        if(room&&!r){leaveRoom();}
        if(r){
            for(const d of r.doors||[]){
                const k=d.want-d.open;if(Math.abs(k)>.002){d.open+=k*Math.min(1,dt*5);d.hinge.rotation.y=-d.open*1.9;}
            }
            cat?.mixer&&cat.obj&&cat.here&&cat.mixer.update(dt);
            const R=ringing;
            if(R?.ready){
                R.actor.play('idle',24,dt);R.actor.joints.head.getWorldPosition(head);r.group.worldToLocal(head);R.bubble.update(dt,head);
                if(!dlg.open&&(R.left-=dt)<=0)stopRing();
            }
        }
        since+=dt;if(since<.25)return;since=0;
        const at=street0(sites.position());
        gateId=at?.id||null;
        if(at){WorldPins.set(gate,{icon:'door',soft:true,label:A.block(at.id).name,at});gate.hidden=false;}
        else gate.hidden=true;
        furnishB.hidden=!r?.flat||!decor||decor.editing||!r.mine()||moving||blocked();
        // Съём закончился, пока ребёнок дома: вещи остаются, но хозяйничать уже нельзя.
        if(decor?.editing&&!r?.mine())decor.edit(false);
        if(r?.hall&&!dlg.open){const s=A.today(Date.now());if(update.day!==s){update.day=s;refresh();}}
    }
    // Старое сохранение изнутри многоэтажки (до 22.12 запоминалась точка внутри дома):
    // вернуть место у подъезда этого дома, иначе null.
    function outside(p){
        for(const b of A.blocks){
            const o=item(b.id);if(!o)continue;
            const {w,d}=P.dims(o),s=Math.sin(o.r||0),c=Math.cos(o.r||0),dx=p.x-o.x,dz=p.z-o.z;
            if(Math.abs(dx*c-dz*s)<w/2&&Math.abs(dx*s+dz*c)<d/2){const depth=d/2+2;return {x:o.x+s*depth,z:o.z+c*depth};}
        }
        return null;
    }
    return {outside,update,enterHall:(...a)=>go(()=>enterHall(...a)),enterFlat:key=>go(()=>enterFlat(key)),get room(){return active();},
        leave:()=>active()?.leave(),get flat(){const r=active();return r?.flat?r.key:null;},book,get decor(){return decor;},
        useDoor,openLift,refresh,get moving(){return moving;}};
}
