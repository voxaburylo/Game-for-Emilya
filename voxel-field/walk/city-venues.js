// Shopfronts are in the same world as the street. One local plan drives
// the walls, furniture, walkable floor and the destinations used by the UI.
function cityVenuePlan(o,P){
    // Compact custom hospitals retain their dialog, as do GLB service doors.
    const hospital=o.s==='hospital'&&o.w>=14&&o.d>=9&&o.h>=3.6&&typeof clinicRoomPlan==='function';
    const culture=!!globalThis.CultureHouse?.fits(o);
    if(o.t!=='building'||(!hospital&&!culture&&!['shop','cafe','bakery','post','office','police'].includes(o.s)&&!globalThis.BizStreet?.has(o.s)))return null;
    const X=o.w/2,Z=o.d/2,gap=.94,obstacles=[],walls=[],props=[],boxes=[],pots=[];
    const point=(x,z)=>{
        const [dx,dz]=P.rot(x,z,o.r);
        return {x:o.x+dx,z:o.z+dz};
    };
    const local=(x,z)=>P.rot(x-o.x,z-o.z,-o.r);
    function solid(x,z,w,d){
        obstacles.push({...point(x,z),hw:w/2,hd:d/2,rot:o.r,id:o.id});
    }
    function wall(nx,nz,x,z,w,d){
        walls.push({nx,nz,x,z,w,d});
        solid(x,z,w,d);
    }
    wall(0,-1,0,-Z+.12,o.w,.24);
    for(const s of [-1,1]){
        wall(s,0,s*(X-.12),0,.24,o.d-.48);
        wall(0,1,s*(X+gap)/2,Z-.12,X-gap,.24);
        if(X-gap>=1.7){
            const w=Math.min(2.8,X-gap-.75),x=s*(X+gap)/2;
            boxes.push({x,w});
            solid(x,Z+.175,w+.06,.36);
        }
    }
    function place(model,x,z,w,h,d,r=0){
        solid(x,z,w,d);
        props.push({model,x,z,w,h,d,r,obstacle:obstacles[obstacles.length-1]});
    }
    // Shelving, fridges, lockers and office chairs are made in city-interiors.js, not loaded.
    function built(model,x,z,w,h,d,r=0){place(model,x,z,w,h,d,r);props[props.length-1].built=true;}
    let clinic,counter,work;
    // Улица заведений: свой план комнаты (biz-street.js).
    const biz=globalThis.BizStreet?.plan(o,{place,built,solid,pots});
    if(biz){
        counter=point(...biz.counter);work=biz.work;
    }else if(culture){
        // Дом культуры: сцена, зал, кружок и игровая (culture-house.js).
        ({counter}=CultureHouse.layout(o,{solid,place,pots,point}));
    }else if(hospital){
        clinic=clinicRoomPlan(o,{solid,place});
        counter=point(clinic.counter.x,clinic.counter.z);
    }else if(o.s==='office'||o.s==='police'){
        // Reception (the duty desk at the police), files and shelves behind it, two desks with computers on each side.
        const till=-Z+Math.min(2,o.d*.26),width=Math.min(3.4,o.w*.56);
        place('counter',0,till,width,1,.72);
        if(o.d>=6)for(const x of [-1,1]){
            built('files',x*Math.min(1.45,width/2-.2),-Z+.48,1.2,2.05,.42);
            // Steel lockers at the police, cupboards with a printer and a kettle at the office.
            if(o.w>=8)o.s==='police'?built('lockers',x*(X-1.15),-Z+.54,1.35,1.95,.5):built('cupboard',x*(X-1.05),-Z+.55,1.2,.88,.55);
        }
        if(o.w>=8&&o.d>=8){
            for(const side of [-1,1]){
                const x=side*(X-1.25);
                for(const z of [-.55,1.75]){
                    place('metal_office_desk',x,z,.8,.76,1.5,-side*Math.PI/2);
                    built('office_chair',x-side*.78,z,.5,.96,.46,side*Math.PI/2);
                }
                const px=side*(X-.86),pz=Z-.83;
                pots.push({x:px,z:pz});solid(px,pz,.64,.64);
            }
        }
        // Seats for visitors under the shop window, on both sides of the door.
        if(o.w>=9&&o.d>=8)for(const k of [-1,1])built('waiting',k*2.25,Z-.62,1.7,.9,.56);
        counter=point(0,till+1.1);
    }else{
        const till=-Z+Math.min(2,o.d*.26),width=Math.min(4.4,o.w*.56);
        place('counter',0,till,width,1,.72);
        if(o.d>=6){
            const wooden=o.s==='cafe'||o.s==='bakery';
            for(const x of [-width/4,width/4])(wooden?place:built)(wooden?'wooden_display_shelves_01':'market_shelf',x,-Z+.57,width/2-.06,2.08,.57,wooden?Math.PI/2:0);
            // The corners behind the counter: fridges in a shop, a parcel terminal and a trolley at the post office.
            const corner=(o.w-width)/2-.24;
            if(corner>=1.4&&o.s==='shop')for(const k of [-1,1])built('fridge',k*(width/2+corner/2+.05),-Z+.62,Math.min(1.5,corner-.25),2.05,.7);
            if(corner>=1.3&&o.s==='post'){
                built('lockers',-(width/2+corner/2+.05),-Z+.5,Math.min(1.4,corner-.2),2,.45);
                place('hand_truck',width/2+corner/2+.1,-Z+.6,.55,1.25,.5,Math.PI);
            }
        }
        if(o.w>=6&&o.d>=6){
            for(const side of [-1,1]){
                if(o.d>=8&&o.w>=7.6){
                    const x=side*(X-.86),z=Z-.83;
                    pots.push({x,z});
                    solid(x,z,.64,.64);
                }
                if(o.s==='cafe'&&o.w>=7.6){
                    const x=side*X*.59;
                    place('round_wooden_table_01',x,.85,1.32,.79,1.32);
                    for(const s of [-1,1]){place('WoodenChair_01',x,.85+s*.99,.53,1,.55,s>0?Math.PI:0);props[props.length-1].look='dining_chair_02';}
                }else if(o.s==='shop'||o.s==='post'){
                    for(const z of [-.55,1.4])built('market_shelf',side*(X-1.38),z,.73,1.56,1.87);
                    // Stock waiting between the shelves and the wall.
                    built('stock_pile',side*(X-.63),.425,.66,.8,3.7);
                }else place('standing_chalkboard_01',side*(X-.96),.95,.82,1.38,.69);
            }
        }
        counter=point(0,till+1.1);
    }
    // Свои твёрдые вещи комнаты (печь и стол пекарни, venue-kitchen.js).
    globalThis.VenueCrew?.[o.s]?.layout?.(o,{solid,point});
    const threshold=point(0,Z);
    return {local,point,walls,boxes,pots,props,obstacles,gap,threshold,clinic,culture,counter,work,exit:point(0,Z+1.5),
        contains(x,z){
            if(Math.abs(x-o.x)>X+Z||Math.abs(z-o.z)>X+Z)return false;
            const [u,v]=local(x,z);
            return Math.abs(u)<=X&&Math.abs(v)<=Z;
        }};
}

// A confirmed order belongs to one visit, person and seat. It is never saved.
// orderMeal commits the balance and satiety together or rolls both back.
function tableOrder(earth,hero,index,valid){
    const id=hero(),meal=earth.mealOffer('cafe',index);
    let closed=false,paid=false;
    function reason(){
        if(closed||hero()!==id||!valid())return 'Выбери столик ещё раз';
        if(earth.satiety(id)>=100)return 'Ты уже сыт';
        if(earth.family.coins<meal.price)return 'Не хватает ₵ '+(meal.price-earth.family.coins);
        return '';
    }
    return {meal,index,reason,get paid(){return paid;},cancel(){closed=true;},
        bite(){
            if(closed)return false;
            const error=reason();
            closed=true;
            if(error)return false;
            paid=earth.orderMeal('cafe',index,id,meal.price);
            return paid;
        }};
}

function createCityVenues(THREE,{P,details,sky,mat,tex,merger,lambert,paint,relief,gltf,shared,shopfrontSign,bladeSign,awningTexture,
    ground,camera,walkTo,earth,hero,mobile,windowPane,seeded,weathered,brighten={}}){
    const cache=new Map();
    const goods=createVenueGoods(THREE,{tex,shared,mobile,gltf});
    const interiors=createCityInteriors(THREE,{details,tex,merger,shared,mobile,goods,gltf});
    function load(name){
        if(!cache.has(name))cache.set(name,new Promise(resolve=>{
            gltf.load('furniture/'+name+'/'+name+'.glb',({scene})=>{
                scene.updateMatrixWorld(true);
                batchCityFurniture(THREE,scene);
                scene.traverse(m=>{
                    if(!m.isMesh)return;
                    m.userData.sharedGeo=true;
                    for(const material of [].concat(m.material))shared.add(material);
                });
                const bounds=new THREE.Box3().setFromObject(scene);
                const centre=bounds.getCenter(new THREE.Vector3());
                scene.position.sub(centre);scene.position.y+=centre.y-bounds.min.y;
                resolve({scene,size:bounds.getSize(new THREE.Vector3())});
            },undefined,()=>resolve(null));
        }));
        return cache.get(name);
    }
    // Город закрыт: мебель заведений прочитается снова, когда герой вернётся.
    function drop(){
        for(const wait of cache.values())wait.then(data=>{
            if(!data)return;
            data.scene.traverse(o=>{for(const m of [o.material||[]].flat())shared.delete(m);});
            globalThis.freeModel?.(data.scene);
        });
        cache.clear();
    }
    function make(o,plan){
        const {w,d,h,s,r}=o,X=w/2,Z=d/2,style=P.styles[s],wall=o.wall||style.wall;
        const b={...style,id:o.id,s,name:o.name||style.name};
        const obj=new THREE.Group(),roof=new THREE.Group(),inside=new THREE.Group(),front=new THREE.Group();
        const base=ground(plan.threshold.x,plan.threshold.z)+.15;
        obj.position.set(o.x,base,o.z);obj.rotation.y=r;obj.userData.cityItem=o.id;
        obj.add(inside,roof,front);inside.visible=false;
        // Above this height the walls belong to the roof and hide with it when somebody is inside.
        const cut=Math.min(h,CITY_ROOM_CUT),upper=merger();
        const plaster=lambert({map:tex('decor/'+wall+'.jpg'),...relief(wall,1.4),color:brighten[wall]||0xffffff});
        if(weathered)weathered(plaster,base);
        const ink=plan.clinic?0x397576:o.id==='sin-atb'?0x214c83:o.id==='sin-avr'?0x9c352c:style.sign;
        const cream=paint?paint(style.trim):lambert({color:style.trim}),accent=paint?paint(ink):lambert({color:ink});
        const glass=new THREE.MeshPhongMaterial({color:0xc4d7df,envMap:sky,reflectivity:.32,transparent:true,opacity:.23,depthWrite:false,side:THREE.DoubleSide,
            // Иначе three.js рисует каждую витрину дважды и каждый кадр заново подбирает ей программу: 4 мс на ПК (31.12).
            forceSinglePass:true});
        merger().box(w,.535,d,0,-.3275,0,0,2).mesh(mat.stone,obj);
        interiors.floor(o,obj);
        merger().box(w+.26,.2,d+.26,0,h+.1,0,0,3).mesh(mat.roof,roof);
        const trim=merger(),frames=merger(),panes=merger(),sides=[];
        trim.box(w+.38,.18,d+.38,0,h-.08,0);
        for(const part of plan.walls){
            const {nx,nz,x,z,w:width,d:depth}=part;
            if(nz===1){
                const span=width-.5;
                trim.box(.3,h,.32,Math.sign(x)*(X-.138),h/2,z);   // a centimetre proud of the side wall
                frames.box(width,.55,depth,x,.275,z);
                for(const m of [-.5,0,.5])frames.box(.09,2.05,.17,x+m*span,1.53,z);
                for(const y of [.55,2.12,2.55])frames.box(span,.09,.17,x,y,z);
                panes.box(span,2,.02,x,1.55,z);
                for(const m of [-1,1])trim.box(.22,2.62,.32,x+m*(width/2-.11),1.31,z);
            }else{
                const side=new THREE.Group();obj.add(side);sides.push({nx,nz,side});
                const wallParts=merger();
                if(nx){
                    const windows=merger();
                    details.side({...o,h:cut,wallSize:style.wallSize},part,side,wallParts,windows,ink);
                    windows.mesh(glass,side);
                }else wallParts.box(width,cut,depth,x,cut/2,z,0,style.wallSize);
                if(h>cut)upper.box(width,h-cut,depth,x,(h+cut)/2,z,0,style.wallSize);
                const masonry=wallParts.mesh(plaster,side);masonry.castShadow=masonry.receiveShadow=true;
                if(!nx)merger().box(width+.03,.19,depth+.035,x,.095,z).mesh(mat.wood,side);
            }
        }
        // Clerestory windows on the taller shops.
        if(h>=5.7){
            // Tall offices get a row of ordinary windows on every upper floor.
            const tall=style.big&&!plan.clinic;
            const paneRnd=seeded?seeded(o.id):Math.random;
            const count=Math.floor(w/(plan.clinic||tall?2.4:1.8)),windows=merger(),pvc=merger(),height=plan.clinic||tall?Math.min(h-4.55,1.65):h-4.55;
            const rows=tall?Math.max(1,Math.floor((h-4.3)/3)):1;
            for(let row=0;row<rows;row++)for(let i=0;i<count;i++){
                const x=w*((i+.5)/count-.5),y=plan.clinic?(h+4)/2:tall?4.9+row*3+height/2:4.18+height/2;
                trim.box(1.26,height,.09,x,y,Z+.04);
                if(windowPane)windows.add(windowPane(1.12,height-.14,paneRnd,{o,f:row+1,x}),x,y,Z+.12);else windows.box(1.12,height-.14,.05,x,y,Z+.105);
                // White plastic frames with a sill, as on the town's other houses.
                pvc.box(.07,height-.12,.07,x,y,Z+.15);
                pvc.box(1.12,.07,.08,x,y+height/2-.1,Z+.14);
                pvc.box(1.34,.045,.22,x,y-height/2-.03,Z+.17);
            }
            windows.mesh(windowPane?mat.window:mat.glass,roof);
            if(mat.pvc)pvc.mesh(mat.pvc,roof);
            trim.box(w,.12,.34,0,4,Z);
        }
        trim.mesh(cream,roof);
        frames.mesh(accent,front);panes.mesh(glass,front);
        merger().box(w,cut-2.55,.24,0,(cut+2.55)/2,Z-.12,0,style.wallSize).mesh(plaster,front);
        if(h>cut)upper.box(w,h-cut,.24,0,(h+cut)/2,Z-.12,0,style.wallSize);
        if(!plan.clinic)interiors.front(o,front);
        roof.userData.wall={parts:upper,size:style.wallSize};
        const pairs=plan.culture?0:details.storefront(o,plan,front,roof,ink,!!style.awning);
        if(plan.culture)CultureHouse.facade(THREE,{o,roof,details,shared});
        // The parapet (city-details.js skyline) is one mesh with the upper walls.
        {const mesh=upper.mesh(plaster,roof);if(mesh)mesh.castShadow=mesh.receiveShadow=true;}
        const picture=globalThis.WalkSigns?.pictureFor?.(s,b.name)||(plan.clinic?'hospital':'');
        const signW=Math.min(w-1.96,plan.clinic?6.2:4.8),signH=Math.min(signW*.1875,h-2.86);
        const sign=new THREE.Mesh(new THREE.PlaneGeometry(signW,signH),
            lambert({map:shopfrontSign(b.name.toUpperCase(),ink,picture)}));
        sign.position.set(0,Math.min(h-.05-signH/2,3.43),Z+.125);front.add(sign);
        merger().box(signW+.05,signH+.05,.115,0,sign.position.y,Z+.062).mesh(mat.iron,front);sign.userData.picture=picture;
        // The same picture on a round sign sticking out of the wall, seen from along the street.
        if(picture&&bladeSign)bladeSign(picture,ink,Math.min(X-.3,signW/2+1.35),sign.position.y,Z+.55,front);
        if(style.beacon){
            // The blue lamp over the police station's sign.
            const lamp=new THREE.Mesh(new THREE.BoxGeometry(.5,.32,.22),new THREE.MeshBasicMaterial({color:style.beacon}));
            lamp.position.set(0,sign.position.y+signH/2+.3,Z+.16);front.add(lamp);
            merger().box(.62,.08,.3,0,sign.position.y+signH/2+.12,Z+.14).mesh(cream,front);
        }
        if(!plan.clinic&&style.awning){
            const awning=merger().box(w-.48,.07,1.28,0,0,0,0,(w-.48)*4/pairs);
            const shade=new THREE.Group();front.add(shade);shade.position.set(0,2.69,Z+.6);shade.rotation.x=.23;
            const stripes=awningTexture(...(o.id==='sin-atb'?['#24508d','#fff3de']:
                o.id==='sin-avr'?['#ae3025','#ffdb70']:style.awning));
            stripes.wrapS=THREE.RepeatWrapping;
            awning.mesh(lambert({map:stripes}),shade).castShadow=true;
        }
        const leaves=[];
        for(const dir of [-1,1]){
            const leaf=new THREE.Group(),frame=merger(),half=plan.gap/2;
            leaf.userData.sliding=true;
            for(const m of [-1,1])frame.box(.055,2.56,.09,m*half,1.28,0);
            for(const y of [.08,2.48])frame.box(plan.gap,.16,.09,0,y,0);
            frame.box(.045,.43,.15,-dir*(half-.12),1.12,0);
            frame.mesh(mat.iron,leaf).userData.mergeStatic=true;   // сдвинутая створка рисуется сама (static-merge.js)
            merger().box(plan.gap,2.4,.015,0,1.28,0).mesh(glass,leaf);
            leaf.position.set(dir*half,0,Z+.015);
            front.add(leaf);leaves.push({leaf,dir});
        }

        function fitShop(){
            // The till; the counter itself, its goods and the shelves are made in city-interiors.js.
            const linen=merger(),green=merger(),register=merger(),counter=plan.props[0];
            const police=s==='police'||s==='office',rx=counter.w*.32,z=counter.z;
            // The screen looks at the person behind the counter.
            register.box(.3,.03,.2,rx,1.01,z);
            register.box(.05,.26,.05,rx,1.13,z);
            register.add(new THREE.BoxGeometry(police?.56:.4,police?.34:.28,.035),rx,1.33,z,0,.12);
            if(police)register.box(.42,.02,.15,rx,1.005,z-.24);
            register.mesh(mat.iron,inside);
            green.add(new THREE.BoxGeometry(police?.52:.36,police?.3:.24,.006),rx,1.33,z-.021,0,.12);
            for(const a of plan.props.slice(1)){
                if(a.model!=='round_wooden_table_01')continue;
                // A cup on its saucer in front of the seat.
                const x=a.x-.31;
                linen.add(new THREE.CylinderGeometry(.09,.075,.012,16),x,a.h+.01,a.z);
                linen.add(new THREE.CylinderGeometry(.046,.034,.075,14),x,a.h+.052,a.z);
                linen.add(new THREE.TorusGeometry(.024,.006,5,10),x+.05,a.h+.055,a.z);
            }
            green.mesh(accent,inside);linen.mesh(cream,inside);
            // These parts used to be created before the initial sun pass.
            for(const mesh of inside.children)mesh.castShadow=mesh.receiveShadow=true;
        }
        if(!plan.clinic&&!plan.culture&&(w<6||h<3.3)){
            const panel=new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w-1,4),.74),
                lambert({map:shopfrontSign(({shop:'СВЕЖИЙ УРОЖАЙ',cafe:'КАФЕ   •   МЕНЮ',bakery:'СВЕЖАЯ ВЫПЕЧКА',post:'ПОСИЛКИ   •   ЛИСТИ',office:'ПРИЁМНАЯ',police:'ДЕЖУРНАЯ ЧАСТЬ'})[s],style.sign,false)}));
            panel.position.set(0,2.55,-Z+.26);sides.find(s=>s.nz===-1).side.add(panel);
            panel.castShadow=panel.receiveShadow=true;
        }
        let decor=null,nearby=false,staff=null,selectShelves=null;
        // A room behind glass can only show through the ground-floor openings.
        // Upper "windows" are panels mounted on an unbroken wall.
        obj.updateMatrix();
        const opening=(x,z,w,d)=>new THREE.Box3(new THREE.Vector3(x-w/2,-.1,z-d/2),
            new THREE.Vector3(x+w/2,2.78,z+d/2)).applyMatrix4(obj.matrix);
        const frontOpening=opening(0,Z-.12,w+.1,.44);
        const leftOpening=opening(-X+.12,0,.44,d+.1),rightOpening=opening(X-.12,0,.44,d+.1);
        function displayRoom(visible){
            if(inside.visible===visible)return;
            inside.visible=visible;
            for(const wall of decor||[])wall.visible=visible;
        }
        const furnishings=[];
        // Store scene instances, never the shared GLTF or a model name as the seat key.
        function registerFurniture(a,model){
            if(s!=='cafe')return;
            const item={...plan.point(a.x,a.z),y:base,rot:r+a.r,id:a.model,obj:model,
                size:{x:a.w,y:a.h,z:a.d},obstacle:a.obstacle,local:a,
                present:()=>active===door.room&&inside.visible&&!!obj.parent&&model.parent===inside};
            furnishings.push(item);
        }
        // Keep the same holder and seat identity during loading, even on a failed request.
        function diningShape(a,holder){
            const shape=merger();
            if(a.model==='round_wooden_table_01'){
                shape.add(new THREE.CylinderGeometry(a.w/2,a.w/2,.06,24),0,a.h-.03,0);
                shape.add(new THREE.CylinderGeometry(.075,.12,a.h-.06,12),0,(a.h-.06)*.5,0);
                shape.add(new THREE.CylinderGeometry(.26,.29,.06,16),0,.03,0);
            }else{
                shape.box(a.w,.06,a.d,0,.445,0);
                for(const x of [-.21,.21])for(const z of [-.22,.22])shape.box(.05,.44,.05,x,.22,z);
                for(const x of [-.21,0,.21])shape.box(.045,.46,.045,x,.7,-.235);
                shape.box(a.w,.115,.05,0,.94,-.235);
            }
            return shape.mesh(mat.wood,holder);
        }
        async function furnish(a){
            const holder=new THREE.Group();
            holder.position.set(a.x,0,a.z);holder.rotation.y=a.r;
            inside.add(holder);
            const dining=a.model==='round_wooden_table_01'||a.model==='WoodenChair_01';
            const temporary=dining?diningShape(a,holder):null;
            if(dining)registerFurniture(a,holder);
            const data=gltf&&await load(a.look||a.model);
            if(!obj.parent)return;
            const swap=Math.abs(Math.sin(a.r))>.5;
            const width=swap?a.d:a.w,depth=swap?a.w:a.d;
            if(!data){
                if(!temporary)merger().box(width,a.h,depth,0,a.h/2,0).mesh(mat.wood,holder);
            }else{
                if(temporary){holder.remove(temporary);temporary.geometry.dispose();}
                const {size,scene}=data;
                holder.scale.set(width/size.x,a.h/size.y,depth/size.z);
                holder.add(scene.clone());
            }
            holder.updateWorldMatrix(true,true);
        }
        async function furnishAll(){
            const props=(plan.clinic||plan.culture?plan.props:plan.props.slice(1)).filter(a=>!a.built);
            // The counter and dining seats are independent interaction targets.
            // Only rigid repeats without a separate pick identity can share a draw.
            const shelves=props.filter(a=>a.model==='wooden_display_shelves_01');
            for(const a of props)if(!shelves.includes(a))furnish(a);
            if(!shelves.length)return;
            const data=gltf&&await load(shelves[0].model);
            if(!obj.parent)return;
            const batch=data&&instanceCityShelves(THREE,inside,shelves,data);
            if(batch)selectShelves=cityInstanceFilter(THREE,batch,obj.matrix);
            else shelves.forEach(furnish);
        }
        // Столики со стульями: для гостя и для еды, заказанной у прилавка.
        const dining=()=>furnishings.filter(t=>t.id==='round_wooden_table_01').map(table=>({table,
            seats:furnishings.filter(t=>t.id==='WoodenChair_01'&&t.local.x===table.local.x)}));
        const door={b,...plan.threshold,ox:Math.sin(r),oz:Math.cos(r),s:Math.cos(r)>=0?1:-1,open:0,id:o.id};
        function update(dt,p,hidden){
            const here=!hidden&&plan.contains(p.x,p.z);
            const distance=Math.hypot(p.x-o.x,p.z-o.z)-Math.hypot(X,Z);
            const near=distance<18;
            // Keep a buffer on return trips but release the two full-size
            // resident atlases after leaving the neighbourhood.
            if(staff&&distance>33){staff.dispose();staff=null;}
            if(!near&&!nearby&&roof.visible&&!door.open)return false;
            const wasNearby=nearby;
            // Fill at most one room per frame: several rooms at once froze a tablet.
            nearby=!hidden&&near&&(!!decor||here||furnishSlot-->0);
            if(nearby&&!decor){
                if(plan.clinic){
                    decor=[...furnishClinicRoom(THREE,{o,plan,inside,sides,details,merger,shared}),...interiors.clinic(o,plan,inside,sides)];
                }else if(plan.culture){
                    decor=CultureHouse.fit(THREE,{o,plan,inside,sides,details,merger,lining:interiors.lining,batch:interiors.batch,tex,lambert,shared,goods,gltf,mobile});
                }else{
                    fitShop();
                    decor=interiors.furnish(o,plan,inside,sides);
                }
                furnishAll();
            }
            if(nearby!==wasNearby||here)displayRoom(nearby);
            const [u,v]=plan.local(p.x,p.z);
            if(nearby&&inside.visible&&staff){
                const exam=here?clinic?.treatment:null;
                if(plan.clinic)staff.update(dt,u,v,exam?.progress??null,exam?.kind,clinic?.height,{busy:here&&!!clinic?.active,here});
                else if(o.s==='police')staff.update(dt,u,v,here);
                else staff.update(dt,u,v);
            }
            const open=!hidden&&(door.passer||Math.abs(u)<1.4&&Math.abs(v-Z)<2);
            door.open=Math.max(0,Math.min(1,door.open+(open?1:-1)*dt*4));
            for(const {leaf,dir} of leaves)leaf.position.x=dir*plan.gap*(.5+door.open);
            roof.visible=!here;
            return here;
        }
        function view(frustum){
            const here=!roof.visible;
            const [cx,cz]=plan.local(camera.position.x,camera.position.z);
            // Above a closed roof or behind the solid back wall, no window
            // faces the eye. Allow for the thickness of frames and both jambs.
            const sealed=Math.abs(cx)<X-.4&&cz<Z-.4&&(cz< -Z||camera.position.y>base+h+.2);
            if(nearby){
                const insideFootprint=Math.abs(cx)<X&&Math.abs(cz)<Z;
                const windowVisible=(cz>Z-.4&&frustum.intersectsBox(frontOpening))||
                    (cx< -X+.4&&frustum.intersectsBox(leftOpening))||
                    (cx>X-.4&&frustum.intersectsBox(rightOpening));
                // On desktop retain potential sun casters outside the camera.
                displayRoom(here||(!sealed&&(!mobile||insideFootprint||windowVisible)));
                if(inside.visible)selectShelves?.(frustum);
                // Passing the café shouldn't warm two 2048² character atlases
                // for a hospital entirely behind the camera.
                if(plan.clinic&&!staff&&(here||(!sealed&&(insideFootprint||windowVisible)))){
                    staff=createClinicStaff(THREE,{inside,plan,shared,details,mobile});
                }
                // Полицейские за стойкой и за компьютером (police-crew.js).
                if(o.s==='police'&&!staff&&typeof createPoliceCrew==='function'&&(here||(!sealed&&(insideFootprint||windowVisible)))){
                    staff=createPoliceCrew(THREE,{inside,plan,details});
                }
                // People in other venues (venue-crew.js and friends): VenueCrew[style].
                const crewFor=!plan.clinic&&(typeof o.crew==='function'?o.crew:globalThis.VenueCrew?.[s]);
                if(crewFor&&!staff&&(here||(!sealed&&(insideFootprint||windowVisible)))){
                    staff=crewFor(THREE,{inside,plan,item:o,shared,details,mobile,base,gltf,
                        serve:()=>{if(active===door.room)serve.onclick();},dining});
                }
            }
            front.visible=!here||cz<Z;
            for(const {nx,nz,side} of sides)side.visible=!here||cx*nx+cz*nz<(nx?X:Z);
        }
        function pick(caster,limit){
            if(!nearby||!obj.parent||!obj.visible)return;
            if(active!==door.room){
                // Only the opening is interactive. A sign or the glass next door isn't an entrance.
                const ray=caster.ray,[x,z]=plan.local(ray.origin.x,ray.origin.z);
                const [dx,dz]=P.rot(ray.direction.x,ray.direction.z,-r);
                if(!front.visible||z<=Z||dz>=0)return;
                const distance=(Z+.015-z)/dz,y=ray.origin.y+distance*ray.direction.y-base;
                if(distance<0||distance>=limit||Math.abs(x+dx*distance)>plan.gap||y<0||y>2.55)return;
                return {distance,door:door.room,valid:()=>rooms.includes(door.room)&&nearby&&!!obj.parent};
            }
            if(!inside.visible)return;
            const crewHit=!plan.clinic&&staff?.pick?.(caster,limit);
            if(crewHit)return crewHit;
            if(plan.clinic){
                let hit=staff?.pick(caster,limit);
                const localRay=caster.ray.clone().applyMatrix4(new THREE.Matrix4().copy(obj.matrixWorld).invert());
                const point=new THREE.Vector3();
                for(const [station,a] of [['counter',plan.clinic.desk],['vet',plan.clinic.table]]){
                    const box=new THREE.Box3(new THREE.Vector3(a.x-a.w/2,0,a.z-a.d/2),
                        new THREE.Vector3(a.x+a.w/2,1.1,a.z+a.d/2));
                    if(!localRay.intersectBox(box,point))continue;
                    const distance=point.distanceTo(localRay.origin);
                    if(distance<(hit?.distance??limit))hit={distance,station};
                }
                if(hit?.station==='patient'){
                    // Дать пациенту воды: куда встать и что сделать, в мире улицы.
                    const life=staff.patients,id=hit.patient,at=life.spot(id);
                    return {...hit,clinic:door.room,spot:plan.point(at.x,at.z),face:plan.point(at.face.x,at.face.z),
                        valid:()=>!!staff&&staff.patients===life&&life.valid(id)&&active===door.room,help:()=>life.help(id)};
                }
                if(hit)return {...hit,clinic:door.room};
                return;
            }
            let best;
            for(const item of furnishings){
                if(!item.obj.visible)continue;
                const hit=caster.intersectObject(item.obj,true)[0];
                if(!hit||hit.distance>=limit)continue;
                limit=hit.distance;
                const group=furnishings.filter(t=>t.local.x===item.local.x);
                best={distance:limit,item,table:group.find(t=>t.id==='round_wooden_table_01'),
                    seats:group.filter(t=>t.id==='WoodenChair_01')};
            }
            return best;
        }
        door.room={obj,plan,item:o,update,view,base,pick,dining,get desk(){return ['cafe','bakery'].includes(s)?staff?.open:null;}};
        // Storefront lights are attached to the cutaway wall, not the street.
        return {obj,front,door,dispose:()=>staff?.dispose()};
    }

    let rooms=[],active=null,atCounter=false,clinic;
    let furnishSlot=1;
    const css=document.createElement('style');
    css.textContent=`
#venue-bar{position:fixed;top:calc(max(10px,env(safe-area-inset-top)) + 84px);left:50%;transform:translateX(-50%);z-index:6;white-space:nowrap}
#hud-activity #venue-bar{position:static;transform:none;pointer-events:auto}
#venue-bar button,#venue-service button{border:0;border-radius:22px;padding:10px 16px;min-height:44px;background:#326a49;color:white;font:700 15px system-ui}
#venue-bar button{box-shadow:0 3px 12px #0004}
#venue-bar button.pic{width:60px;height:60px;padding:0;border-radius:50%;border:3px solid #fff;display:inline-grid;place-items:center;vertical-align:middle}
#venue-bar button.pic img{width:42px;height:42px;object-fit:contain;pointer-events:none}
#venue-bar button.pic svg{width:34px;height:34px}
#venue-bar button+button,#venue-service header button{background:#fbfaf3;color:#24302a;margin-left:8px}
#venue-service{width:min(370px,92vw);box-sizing:border-box;border:none;border-radius:20px;padding:16px;max-height:85dvh;background:#fbfaf3;color:#24302a;font:16px system-ui}
#venue-service::backdrop{background:#14231b99}
#venue-service header{display:flex;align-items:center;justify-content:space-between;gap:10px}
#venue-service header{position:static!important;background:none!important;padding:0!important;font:bold 20px system-ui}
#venue-service section{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
#venue-service section>:is(h4,p,.office-tiles){grid-column:1/-1;margin:8px 0 0}
#venue-service h4{display:flex;align-items:center;gap:6px;font-size:15px}
#venue-service h4 img{width:30px;height:30px;object-fit:contain}
#venue-service .bring{display:flex;justify-content:space-around;padding:6px 10px;border:2px dashed #cfd6c4;border-radius:16px}
#venue-service .bring img{width:46px;height:46px;object-fit:contain;opacity:.75}
#venue-service section>button{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:4px;padding:8px 4px;border-radius:16px;border:2px solid #dfe3d6;background:#fff;color:#24302a;font:800 13px/1.15 var(--ui-font,system-ui);text-align:center}
#venue-service section>button::before{--icon-size:54px}
#venue-service section>button b{margin-top:auto;padding:2px 9px;border-radius:12px;background:#fff1cb;color:#77410b;font-size:14px}
#venue-service section>button:disabled{opacity:.6}
#venue-service .office-tiles button{background:#fff;color:#24302a}
#venue-service .office-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px}
#venue-service .office-tiles .ui-tile{--tile-w:100%;--tile-h:150px;--tile-pic:84px}
#venue-service output{display:block;margin-top:10px;font-size:14px}
body:has(#object-acts,#act-status:not([hidden]),dialog[open]) #venue-bar,body:has(#build-bar:not([hidden])) #venue-bar,body:has(#landscape-menu:not([hidden])) #venue-bar{display:none}`;
    document.head.append(css);
    const bar=document.createElement('div'),dialog=document.createElement('dialog');
    bar.id='venue-bar';bar.hidden=true;bar.innerHTML='<button>К прилавку</button><button>Выйти</button>';
    dialog.id='venue-service';dialog.setAttribute('aria-labelledby','venue-name');
    dialog.innerHTML='<header><span id="venue-name"></span><button aria-label="Закрыть">×</button></header><output aria-live="polite"></output><section></section>';
    (document.getElementById('hud-activity')||document.body).append(bar);
    document.body.append(dialog);
    const [serve,exit]=bar.children;
    // Кнопки картинками (дети не читают): картинка заведения — «к прилавку/купить», дверь — «выйти».
    // Слово остаётся подсказкой (title, aria-label) для взрослого и для голоса.
    const servePic=document.createElement('img');servePic.alt='';
    serve.className='pic';serve.replaceChildren(servePic);
    exit.className='pic';exit.setAttribute('aria-label','Выйти');exit.title='Выйти';
    exit.innerHTML='<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 34H8V6h10"/><path d="M17 20h18M29 13l7 7-7 7"/></svg>';
    const servePics={shop:'market',cafe:'dish',bakery:'../../walk/icons/food/croissant',hospital:'heart',police:'police',post:'mail',office:'chat',culture:'stars'};
    dialog.querySelector('button').onclick=()=>dialog.close();
    function menu(message=''){
        const {s,name}=active.item,id=hero(),selling=s==='shop',family=earth.family;
        dialog.querySelector('span').textContent=name||P.styles[s].name;
        const full=earth.satiety(id);
        // Монеты видны вверху экрана: в окне слов не повторяем, строка остаётся для голоса.
        dialog.setAttribute('aria-description','Баланс ₵ '+family.coins+(selling?' · Городской склад':['post','office','police'].includes(s)?'':' · Сытость '+full+'%'));
        const section=dialog.querySelector('section');section.replaceChildren();
        // Плитка с картинкой вещи: дети не читают. Подробности словами — в подсказке и для голоса.
        // many — вместо сделки сразу: окно «сколько продать» (ui/play.js sellAmount).
        function row(text,detail,price,disabled,action,success,art,many){
            const btn=document.createElement('button'),title=document.createElement('span'),cost=document.createElement('b');
            btn.type='button';btn.dataset.art=art||'kitchen-meal';btn.title=text+' · '+detail;btn.setAttribute('aria-label',btn.title+' · ₵ '+price);
            title.textContent=text;cost.textContent='₵ '+price;btn.append(title,cost);
            btn.disabled=disabled;
            btn.onclick=()=>{
                if(!btn.isConnected||!dialog.open||!active||!atCounter||hero()!==id)return;
                if(many)return many(finish);
                finish(action());
            };
            function finish(ok){
                if(!dialog.open||!active||!atCounter||hero()!==id)return;
                if(selling)globalThis.GameAudio?.cue?.(ok?(success?'item':'success'):'error');
                menu(ok?text+' · '+(success||(selling?'Продано':'Приятного аппетита!')):'Сделка отменена. Проверьте цену и запасы.');
            }
            section.append(btn);
        }
        if(selling){
            const heading=(t,...pics)=>{
                const h=document.createElement('h4'),word=document.createElement('span');word.textContent=t;
                for(const p of pics){const img=document.createElement('img');img.src='../ui/toys/'+p+'.webp';img.alt='';h.append(img);}
                h.append(word);section.append(h);
            },pic=id=>globalThis.goodArt?.(id);
            const available=['log',...Object.keys(foodStock)].filter(k=>earth.quantity(k)>0).map(earth.quote);
            heading('Поставки из рюкзака','backpack','coins');
            // Пустой рюкзак: картинками, что сюда приносят, — урожай, улов, готовую еду, брёвна.
            if(!available.length){
                const p=document.createElement('p');p.className='bring';p.setAttribute('role','img');p.setAttribute('aria-label','Принеси урожай, улов, готовую еду или брёвна.');
                for(const k of ['apple','fish','dish','logs']){const img=document.createElement('img');img.src='../ui/toys/'+k+'.webp';img.alt='';p.append(img);}
                section.append(p);
            }
            for(const q of available.sort((a,b)=>b.premium-a.premium)){
                const detail=q.buyer+' · в рюкзаке '+earth.quantity(q.id)+(q.need?' · доплата +'+q.premium+' включена':' · на складе '+q.n);
                const have=Math.min(earth.quantity(q.id),99-q.n);   // на складе города место на 99 штук
                row(q.name+' × '+earth.quantity(q.id),detail,'+'+q.price,q.n>=99,()=>earth.deliver(q.id,id,q.price),undefined,pic(q.id),
                    have>1&&globalThis.sellAmount?done=>sellAmount({label:q.name,art:pic(q.id),have,left:earth.quantity(q.id),
                        total:n=>earth.saleTotal(q.id,n),run:(n,total)=>done(earth.deliver(q.id,id,total,n))}):undefined);
            }
            heading('Стройматериалы','logs');
            const price=earth.timberPrice(),logs=earth.supply('log');
            row('Купить бревно',logs?'На складе '+logs+' · для чертежа':'Ждём поставку',price,!logs||family.coins<price,()=>earth.buyTimber(price),'Куплено',pic('log'));
            heading('Заказы города','stars');
            for(const q of earth.orders().filter(q=>!earth.quantity(q.id)).slice(0,5)){
                row(q.name+' × '+q.need,q.buyer,'+'+q.price,true,()=>false,undefined,pic(q.id));
            }
        }else if(s==='post'){
            // The post office hands out the same letters job as the notice board.
            const mail=globalThis.walkOddJobs,n=typeof oddJobLetters==='number'?oddJobLetters:6;
            row('Разнести письма','✉ × '+n,'+'+(typeof oddJobPay==='number'?oddJobPay:30),
                !mail||mail.active,()=>{if(!mail.take())return false;dialog.close();return true;},'Письма в сумке','utility-mail');
        }else if(s==='office'){
            // В офисе берут работу: профессии, письма и свой бизнес — картинками.
            const tiles=document.createElement('div');tiles.className='office-tiles';section.append(tiles);
            const tile=(img,label,fn)=>{
                const go=()=>{dialog.close();fn();};
                tiles.append(globalThis.Tile?Tile.create({img,label,onClick:go}):Object.assign(document.createElement('button'),{type:'button',textContent:label,onclick:go}));
            };
            const jobs=document.getElementById('menu-professions'),mail=globalThis.walkOddJobs;
            if(jobs)tile('../ui/toys/tools.webp','Профессии',()=>jobs.click());
            if(mail&&!mail.active)tile('../ui/toys/mail.webp','Разнести письма',()=>mail.take());
            if(globalThis.BizLadder?.open)tile('../ui/toys/market.webp','Мой бизнес',()=>BizLadder.open());
        }else if(s==='police'){
            const p=document.createElement('p');
            p.textContent='Здесь работают горожане.';
            section.append(p);
        }else cityMeals[s].forEach((_,i)=>{
            const {name,price,gain,used}=earth.mealOffer(s,i);
            const help=full>=100?'Вы сыты':price>family.coins?'Недостаточно монет':'Съесть · +'+Math.min(gain,100-full)+'% сытости';
            row(name,(used?'Местные продукты · ':'')+help,price,price>family.coins||full>=100,()=>{
                if(s==='cafe'&&globalThis.objectActs?.eatAtTable?.(active.dining(),i)){dialog.close();return true;}
                return earth.orderMeal(s,i,id,price);
            });
        });
        dialog.querySelector('output').textContent=message;
    }
    serve.onclick=()=>{
        if(!active)return;
        if(active.plan.clinic)return clinic?.action(active);
        if(active.plan.culture)return CultureHouse.open();
        if(!atCounter)return walkTo(active.plan.counter);
        // The police keep their own duty-desk menu (police.js): find a lost child, safety rules…
        const desk=globalThis.cityInside?.[active.item.s],box=document.getElementById('city-inside');
        if(active.item.s==='police'&&desk&&box){
            const leave=()=>{box.oncancel=null;box.close();};
            if(desk(box,leave,active.item)){box.oncancel=ev=>{ev.preventDefault();leave();};box.showModal();return;}
        }
        // Кафе и пекарня: одно окно с картинками — то же, что у баристы и пекаря.
        const card=active.desk;if(card)return card();
        const own=globalThis.BizStreet?.desk(active.item);if(own)return own();
        if(globalThis.BizStreet?.has(active.item.s))return;
        menu();dialog.showModal();
    };
    exit.onclick=()=>{
        if(!active)return;
        if(active.plan.clinic)clinic?.cancel();
        walkTo(active.plan.exit);
    };
    function reset(doors){
        rooms=doors.filter(d=>d.room).map(d=>d.room);
        if(active&&rooms.includes(active))return; // Loading a street prop keeps the current counter open.
        active=null;bar.hidden=true;dialog.close();
    }
    function update(dt,p,hidden){
        active=null;furnishSlot=1;
        for(const room of rooms)if(room.update(dt,p,hidden))active=room;
        if(bar.hidden===!!active)bar.hidden=!active;
        const pos=active?.plan.counter;
        atCounter=!!pos&&Math.hypot(pos.x-p.x,pos.z-p.z)<1.15;
        if(dialog.open&&!atCounter)dialog.close();
        if(!active)return;
        const label=active.plan.clinic?clinic?.label(active):active.plan.culture?'Афиша':!atCounter?'К прилавку':active.item.s==='shop'?'Городской склад':active.item.s==='post'?'Окошко':active.item.s==='office'?'Приёмная':active.item.s==='police'?'Дежурный':'Меню';
        if(serve.title!==label){serve.title=label;serve.setAttribute('aria-label',label);}
        const pic=globalThis.BizStreet?.has(active.item.s)?'icons/biz/shop-'+active.item.s+'.webp':'../ui/toys/'+(servePics[active.item.s]||'market')+'.webp';
        if(servePic.getAttribute('src')!==pic)servePic.src=pic;
    }
    function floorAt(x,z){
        const box=P.live.box;
        if(!box||x<box[0]||x>box[1]||z<box[2]||z>box[3])return;
        for(const room of rooms)if(room.plan.contains(x,z))return room.base+(room.plan.culture?CultureHouse.lift(...room.plan.local(x,z)):0);
        const area=P.liveAt(x,z,0)?.area;
        if(area)return ground(x,z)+area.lift;
    }
    function pick(caster,limit){
        let best;
        for(const room of rooms){
            const hit=room.pick(caster,limit);
            if(hit){best=hit;limit=hit.distance;}
        }
        return best;
    }
    return {make,reset,drop,update,floorAt,pick,setClinic(controller){clinic=controller;},get active(){return active;}};
}
