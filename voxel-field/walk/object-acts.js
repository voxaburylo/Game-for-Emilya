'use strict';
// Действия с мебелью, как в Симс: коснись предмета — появится меню
// («Сесть», «Поспать», «Смотреть телевизор»…). Житель подходит, садится или ложится,
// делает дело и встаёт. Любое движение (кнопки, касание земли) прерывает действие.
//
// Для других частей игры: в начале и в конце каждого действия
//   window 'walk:act' {act, item, phase:'start'|'end', seconds}
// Анимации: person.play(mood). Если у жителя нет такого клипа, берём запасной.

const objectActGroups={
    sofa:['Sofa_01','sofa_02','sofa_03','painted_wooden_sofa'],
    daybed:['vintage_day_bed'],
    armchair:['ArmChair_01','GreenChair_01','mid_century_lounge_chair','modern_arm_chair_01'],
    pouf:['Ottoman_01'],
    chair:['dining_chair_02','WoodenChair_01','bar_chair_round_01','gallinera_chair'],
    bed:['GothicBed_01','old_bed_frame'],
    table:['round_wooden_table_01','round_wooden_table_02','WoodenTable_02','gallinera_table'],
    tv:['Television_01'],
    shelf:['wooden_bookshelf_worn','wooden_display_shelves_01'],
    stove:['electric_stove'],
    microwave:['vintage_microwave'],
    heater:['scandinavian_masonry_heater'],
    mirror:['ornate_mirror_01'],
    wardrobe:['GothicCabinet_01','modern_wooden_cabinet','chinese_cabinet'],
    clock:['wall_clock','vintage_grandfather_clock_01'],
    fridge:['fridge_retro'],
    sink:['kitchen_sink','bath_basin'],
    toilet:['bath_toilet'],bath:['bath_tub'],
    shower:['shower_cabin'],
    computer:['computer_desk'],
    toys:['toy_box'],
};
// Запасные клипы, пока нет своих анимаций (их делает задача «Анимации»).
const objectActFallback={toilet:'sit',drink:'idle',bath:'sit',doze:'idle',sit:'sit',tv:'sit',read:'sit',eat:'sit',computer:'sit',nap:'idle',sleep:'idle',
    cook:'idle',wash:'idle',shower:'idle',water:'idle',pick:'harvest',shake:'chop',plant:'plant',warm:'idle',mirror:'idle',play:'harvest',fridge:'idle'};

// Anchor props to the shoulder line so these targets follow both sitting
// and standing poses. All points below are in metres, relative to the prop.
function poseResidentProp(actor,o,kind,weight,pour=0){
    const {body,joints,grip}=actor;
    if(!grip||weight<=0)return;
    const v=(x,y,z)=>new THREE.Vector3(x,y,z);
    const world=body.getWorldQuaternion(new THREE.Quaternion());
    const right=joints.upperarmr.getWorldPosition(v());
    if(kind==='book'){
        o.position.copy(right).lerp(joints.upperarml.getWorldPosition(v()),.5)
            .add(v(0,-.19,-.325).applyQuaternion(world));
        o.quaternion.copy(world);o.rotateX(-.79);
        const axis=v(0,1,0).applyQuaternion(o.quaternion);
        for(const side of ['r','l']){
            const sign=side==='r'?1:-1;
            const target=o.localToWorld(v(.076*sign,-.04,0));
            const approach=v(-sign,0,-.24).applyQuaternion(o.quaternion);
            grip[side].reach(target,axis,approach,v(.5*sign,-1,.2).applyQuaternion(world),weight);
            grip[side].close(weight);
        }
        return;
    }
    const can=kind==='can';
    o.quaternion.copy(world);o.rotateY(Math.PI);
    if(can)o.rotateX(.55*pour);
    const target=right.add(v(.04,can?-.31:-.25,can?-.30-.065*pour:-.33).applyQuaternion(world));
    const axis=v(0,1,0).applyQuaternion(o.quaternion);
    const approach=v(-.24,0,-1).applyQuaternion(world);
    grip.r.reach(target,axis,approach,v(.52,-1,.2).applyQuaternion(world),weight);
    grip.r.close(weight,can);
    // Rotate the can around the rear loop, including while tilting the spout.
    const anchor=can?v(0,.061,-.166):v(0,.085,0);
    grip.r.point(o.position).sub(anchor.applyQuaternion(o.quaternion));
}

// Seat the pelvis first. The legs swing onto the mattress independently of
// the torso, so the resident can also reverse the motion halfway through.
function poseBedRest(person,act,dt){
    const {body,joints:j}=person,{from,rest,k}=act;
    const {edge,centre,out,foot,seatHeight,height}=rest;
    const smooth=(a,b)=>THREE.MathUtils.smoothstep(k,a,b);
    const turn=smooth(0,.24),sit=smooth(.17,.46),pivot=smooth(.43,.79);
    const recline=smooth(.53,.99);
    const yaw=d=>Math.atan2(-d.x,-d.z);
    const arc=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
    const start=yaw(out),swing=arc(start,yaw(foot));
    const facing=from.yaw+arc(from.yaw,start)*turn+swing*pivot;
    body.rotation.set(0,facing,0,'YXZ');
    const v=(...xyz)=>new THREE.Vector3(...xyz);
    const lateral=v(1,0,0).applyQuaternion(body.quaternion);
    const forward=v(0,0,-1).applyQuaternion(body.quaternion);
    const up=v(0,1,0);
    const scale=person.height/1.76;
    // The character rigs have different torso/limb ratios even at equal height.
    // Measure once, before bending the chain, to avoid raised knees and elbows.
    if(!rest.reach){
        const span=(a,b)=>a.getWorldPosition(v()).distanceTo(b.getWorldPosition(v()));
        const leg=span(j.thighl,j.shinl)+span(j.shinl,j.footl);
        const arm=span(j.upperarml,j.lowerarml)+span(j.lowerarml,j.handl);
        rest.reach={leg,arm};
        const offset=THREE.MathUtils.clamp(span(j.hips,j.head)-.77*scale,-.14,.04);
        centre.addScaledVector(foot,offset);
    }
    const {leg,arm}=rest.reach;
    // Keep the navigation origin on the floor and move the skeleton about
    // the hips. The camera follows the turn without diving into the mattress.
    const base=v(from.x,from.y,from.z);
    body.position.copy(base).lerp(edge,sit).lerp(centre,pivot);
    body.position.y=from.y;
    person.play('idle',24,dt,undefined,true);
    if(k<=0)return;
    const hips=j.hips,hip=hips.getWorldPosition(v());
    const seated=seatHeight+.058*scale,lying=height+.088*scale;
    hip.y+=(seated-hip.y)*sit;
    hip.y+=(lying-hip.y)*pivot;
    hips.position.copy(hips.parent.worldToLocal(hip.clone()));
    const bend=(bone,angle)=>{
        const axis=lateral.clone().applyQuaternion(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
        bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,angle));
    };
    const pitch=1.535*recline-.21*Math.sin(Math.PI*sit);
    bend(hips,pitch);
    // Tuck the chin on the way down, then settle the head last.
    bend(j.neck,-.26*Math.sin(Math.PI*recline)-.065*recline);
    const place=(a,b,c,point,pole,weight)=>{
        const delta=point.sub(c.getWorldPosition(v())).multiplyScalar(weight);
        fitLimb(a,b,c,delta,pole);
    };
    for(const side of ['l','r']){
        const sign=side==='l'?-1:1;
        const delay=sign*swing>0 ? .055 : 0;
        const lift=smooth(.43+delay,.63+delay),extend=smooth(.66+delay,.95+delay);
        const ankle=j['foot'+side];
        const thigh=j['thigh'+side];
        const reach=thigh.getWorldPosition(v()).sub(body.position).dot(forward)+leg*.995;
        const distance=THREE.MathUtils.lerp(.405*scale,reach,extend);
        const planted=edge.clone().addScaledVector(out,.45*scale);
        const target=body.position.clone().addScaledVector(forward,distance);
        const footPos=planted.lerp(target,pivot).addScaledVector(lateral,sign*.112*scale);
        footPos.y=from.y+.078*scale+(height-from.y+.19*scale)*lift-.218*scale*extend;
        bend(ankle,-pitch*(1-extend));
        const knee=forward.clone().multiplyScalar(1-lift).addScaledVector(up,lift).addScaledVector(lateral,.09*sign);
        place(thigh,j['shin'+side],ankle,footPos,knee,smooth(.17,.30));
        // Brace near the edge, then lower the forearms beside the torso.
        const brace=smooth(.23,.46);
        if(brace>0){
            const hand=j['hand'+side],shoulder=j['upperarm'+side];
            const wrist=hip.clone().addScaledVector(lateral,sign*.255*scale).addScaledVector(forward,-.09*scale);
            const along=shoulder.getWorldPosition(v()).sub(wrist).dot(forward)+arm*.97;
            wrist.addScaledVector(forward,along*recline);
            wrist.y=seatHeight+(height-seatHeight)*pivot+(.085-.03*recline)*scale;
            bend(hand,-(.58-.31*recline)*brace);
            const elbow=forward.clone().multiplyScalar(recline-1).addScaledVector(lateral,sign*.62).addScaledVector(up,.13*recline);
            place(shoulder,j['lowerarm'+side],hand,wrist,elbow,brace);
        }
    }
}

// Ground rest uses the standing skeleton as its reference, not a rotation
// of the whole actor around the heels. The collision root stays in place.
function groundRestPose(THREE,person){
    const {body,joints:j}=person;
    const v=()=>new THREE.Vector3(),q=()=>new THREE.Quaternion();
    const axis=v(),right=v(),sample=v(),hips=v(),parent=q(),turn=q(),bodyQ=q();
    const target=v(),hand=v(),pole=v(),feet={l:v(),r:v()};
    const smooth=THREE.MathUtils.smoothstep;
    function pitch(bone,angle){
        // The four skeletons have different bind axes and hip offsets.
        bone.parent.getWorldQuaternion(parent);
        axis.copy(right).applyQuaternion(parent.invert());
        bone.quaternion.premultiply(turn.setFromAxisAngle(axis,angle));
    }
    return function pose(k,elapsed,dt){
        person.play('doze',24,dt,0,true);
        if(!j?.hips||!k)return;
        const sit=smooth(k,.12,.55),lie=smooth(k,.55,.98);
        const nod=smooth(k,0,.19)*(1-smooth(k,.35,.65));
        const fold=Math.sin(sit*Math.PI),brace=Math.sin(lie*Math.PI);
        const breath=.018*Math.sin(elapsed*1.65)*lie;
        body.getWorldQuaternion(bodyQ);
        right.set(1,0,0).applyQuaternion(bodyQ);
        const scale=person.height/1.72;
        body.worldToLocal(j.hips.getWorldPosition(hips));
        hips.y=THREE.MathUtils.lerp(hips.y,(.146-.033*lie)*scale,sit);
        hips.z=THREE.MathUtils.lerp(hips.z,(.31-.24*lie)*scale,sit)+.08*fold*scale;
        const trunk=-.43*fold+.16*sit+1.41*lie;

        // Knees bend before the back reclines. Hands reach forward for
        // balance, then brace behind the seated body as the legs unfold.
        for(const side of ['l','r']){
            const ankle=body.worldToLocal(j['foot'+side].getWorldPosition(feet[side]));
            const length=body.worldToLocal(j['thigh'+side].getWorldPosition(sample)).y-ankle.y;
            ankle.y+=(.01*sit+.01*lie)*scale;
            ankle.z=THREE.MathUtils.lerp(ankle.z-.127*smooth(k,.37,.56)*scale,.085*scale-length,lie);
            body.localToWorld(ankle);
        }
        j.hips.position.copy(j.hips.parent.worldToLocal(body.localToWorld(hips)));
        pitch(j.hips,trunk);
        pitch(j.chest,-.14*nod-.09*brace+breath);
        pitch(j.neck,-.26*nod-.22*brace-.09*lie);
        const shoulder=.85*fold-.32*sit+1.80*lie-.34*brace;
        for(const side of ['l','r']){
            pitch(j['thigh'+side],-trunk);
            pitch(j['foot'+side],1.57*lie);
            const foot=j['foot'+side];
            pole.set(side==='l'?-.08:.08,sit,-1+lie).applyQuaternion(bodyQ);
            fitLimb(j['thigh'+side],j['shin'+side],foot,
                feet[side].sub(foot.getWorldPosition(sample)),pole);
            pitch(j['upperarm'+side],shoulder-trunk+.14*nod+.09*brace-breath);
            pitch(j['lowerarm'+side],.21*fold-.20*sit+.13*lie);
            const wrist=j['hand'+side];
            body.worldToLocal(wrist.getWorldPosition(hand));
            pitch(wrist,.82*smooth(k,.37,.53)*(1-smooth(k,.63,.9)));
            if(hand.y<.158*scale){
                target.copy(hand);target.y=.158*scale;
                pole.copy(right).multiplyScalar(side==='l'?-1:1);
                fitLimb(j['upperarm'+side],j['lowerarm'+side],wrist,
                    body.localToWorld(target).sub(wrist.getWorldPosition(sample)),pole);
            }
        }
    };
}

function createObjectActs(THREE,{scene,furniture,earth,collision,person,resident,camera,walkTo,currentTarget,message,react,hero,floorAt}){
    const groupOf=id=>Object.keys(objectActGroups).find(g=>objectActGroups[g].includes(id));
    const seatGroups=['sofa','daybed','armchair','pouf','chair'];
    let menu=null,plan=null,act=null,tvOn=new Set(),lastPlay=null;
    const down=new THREE.Raycaster(),tmp=new THREE.Vector3();
    const front=item=>({x:Math.sin(item.rot||0),z:Math.cos(item.rot||0)});
    const side=item=>({x:Math.cos(item.rot||0),z:-Math.sin(item.rot||0)});
    const depthOf=item=>{const t=Math.abs(Math.sin(item.rot||0))>.5;return t?item.size.x:item.size.z;};
    const widthOf=item=>{const t=Math.abs(Math.sin(item.rot||0))>.5;return t?item.size.z:item.size.x;};
    // Model is wrapped centred, so in its own frame size.x is width and size.z is depth.
    const localDepth=item=>item.size?.z||.8,localWidth=item=>item.size?.x||.8;
    const items=()=>furniture.items||[];
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

    // Высота верха предмета в точке (x,z): луч сверху вниз.
    function topAt(item,x,z){
        down.set(new THREE.Vector3(x,(item.y||0)+3,z),new THREE.Vector3(0,-1,0));
        const hit=down.intersectObject(item.obj,true)[0];
        return hit?hit.point.y:(item.y||0)+Math.min(.5,item.size.y*.5);
    }
    function standIn(item,gap=.45){
        const f=front(item),d=localDepth(item)/2+gap;
        return {x:item.x+f.x*d,z:item.z+f.z*d};
    }
    // Место, где сидят: чуть вперёд от середины, лицом туда же, куда смотрит мебель.
    function seatSpot(item){
        const f=front(item),g=groupOf(item.id),push=localDepth(item)*(g==='sofa'||g==='daybed'?.1:.04);
        const x=item.x+f.x*push,z=item.z+f.z*push;
        return {x,z,y:topAt(item,x,z),yaw:(item.rot||0)+Math.PI,pose:'sit'};
    }
    function restOn(item,kind,seconds){
        const bed=groupOf(item.id)==='bed',f=front(item),s=side(item);
        const vector=d=>new THREE.Vector3(d.x,0,d.z);
        const foot=vector(bed?f:s),across=vector(bed?s:f);
        const width=bed?localWidth(item):localDepth(item);
        const length=bed?localDepth(item):localWidth(item);
        const centre=new THREE.Vector3(item.x,0,item.z);
        if(!bed)centre.addScaledVector(across,width*.08);
        const point=(dir,d)=>centre.clone().addScaledVector(dir,d);
        // Prefer the nearest accessible long edge. Keep the foot end as a
        // fallback for a bed boxed in by walls on both sides.
        const choices=(bed?[across,across.clone().negate()]:[across]).map(out=>({
            out,approach:point(out,width/2+.38),edge:point(out,width/2-.155)
        })).sort((a,b)=>dist(resident.position,a.approach)-dist(resident.position,b.approach));
        if(bed)choices.push({out:foot,approach:point(foot,length/2+.38),edge:point(foot,length/2-.2)});
        const choice=choices.find(({approach:p})=>!collision||(collision.free(p.x,p.z)&&(!collision.clearWalls||collision.clearWalls(p,centre))));
        if(!choice){message('Оставьте свободный проход к спальному месту');return false;}
        const {edge,out,approach}=choice;
        item.obj.updateWorldMatrix(true,true);
        const height=topAt(item,centre.x,centre.z);
        const seatHeight=THREE.MathUtils.clamp(topAt(item,edge.x,edge.z),height-.04,height+.04);
        const rest={edge,centre,out,foot,height,seatHeight};
        go(kind,item,{spot:{pose:'lie',x:centre.x,z:centre.z,y:height},approach,seconds,rest});
        return true;
    }
    // Ближайшее сиденье возле точки (например, диван напротив телевизора).
    function nearestSeat(p,limit,facing){
        let best=null,bd=limit;
        for(const it of items()){
            if(!seatGroups.includes(groupOf(it.id))||!it.obj)continue;
            const d=dist(it,p);if(d>bd)continue;
            if(facing){ // сиденье должно смотреть примерно на точку
                const f=front(it),dx=facing.x-it.x,dz=facing.z-it.z,l=Math.hypot(dx,dz)||1;
                if((f.x*dx+f.z*dz)/l<.35)continue;
            }
            bd=d;best=it;
        }
        return best;
    }
    function nearestOf(group,p,limit){
        let best=null,bd=limit;
        for(const it of items())if(groupOf(it.id)===group&&it.obj){const d=dist(it,p);if(d<bd){bd=d;best=it;}}
        return best;
    }
    function standSpot(item,gap=.42){
        const p=standIn(item,gap);return {...p,yaw:(item.rot||0),pose:'stand'};
    }
    function faceSpot(spot,to){return {...spot,yaw:Math.atan2(to.x-spot.x,to.z-spot.z)+Math.PI};}

    // ---------- еда из рюкзака ----------
    function foodToEat(){
        const fam=earth.family,ids=[...Object.keys(fam.cooked||{}),'bilberry',...Object.keys(fam.fishUsed||{})];
        return ids.find(id=>earth.quantity(id)>0);
    }
    function rawFish(){return Object.keys(earth.family.fishUsed||{}).find(id=>earth.quantity(id)>0);}

    // Direct taps and the resident's needs panel share the same walking and action logic.
    function useNeed(kind,item){
        if(act?.rest)return false;
        const p=resident.position;
        if(!item&&kind!=='drink'&&kind!=='doze'&&kind!=='rest'){
            const groups={sleep:['bed','daybed'],toilet:['toilet'],clean:['shower','bath','sink']}[kind]||[];
            for(const group of groups){
                item=nearestOf(group,p,55);
                if(item)break;
            }
            if(!item){
                message(kind==='sleep'?'Нужна кровать поблизости. Мебель → Спальня.':
                    kind==='toilet'?'Нужен унитаз поблизости. Мебель → Ванная.':'Поставь душ, ванну или раковину. Мебель → Ванная.');
                return false;
            }
            if(kind==='clean')kind=({sink:'wash',shower:'shower',bath:'bath'})[groupOf(item.id)];
        }
        if(!item){
            const spot={x:p.x,y:p.y,z:p.z,yaw:resident.rotation.y,pose:'stand'};
            if(kind==='drink')go('drink',null,{spot,approach:spot,seconds:2});
            else{
                // Feet stay at the current spot. No teleport to a bed for a short rest.
                spot.pose='lie';
                go(kind==='doze'?'doze':'nap',null,{spot,approach:spot,seconds:kind==='doze'?7:12,mood:'idle'});
            }
            return true;
        }
        const approach=standIn(item,.5);
        if(kind==='sleep')return restOn(item,kind,30);
        else if(kind==='toilet'||kind==='bath'){
            const f=front(item),push=kind==='toilet'?.1:0;
            const spot={x:item.x+f.x*push,z:item.z+f.z*push,y:(item.y||0)+(kind==='toilet'?.42:.28),yaw:(item.rot||0)+Math.PI,pose:'sit'};
            go(kind,item,{spot,approach,seconds:kind==='toilet'?5:10});
        }else if(kind==='shower')go(kind,item,{spot:{x:item.x,z:item.z,y:item.y||0,yaw:(item.rot||0)+Math.PI,pose:'stand'},approach,seconds:10});
        else go(kind,item,{spot:faceSpot(standSpot(item),item),approach,seconds:kind==='wash'?5:3});
        return true;
    }

    // ---------- что можно сделать с предметом ----------
    function options(item){
        const g=groupOf(item.id),out=[];
        const add=(label,icon,fn)=>out.push({label,icon,fn});
        const door=furniture.door?.(item);
        if(door)add(door.open?'Закрыть дверь':'Открыть дверь','🚪',()=>door.toggle(resident.position));
        if(g==='sofa'||g==='daybed'||g==='armchair'||g==='pouf'||g==='chair'){
            add('Сесть','🪑',()=>go('sit',item,{spot:seatSpot(item),approach:standIn(item),seconds:0}));
            if(g==='sofa'||g==='daybed')add('Вздремнуть','😴',()=>restOn(item,'nap',20));
            const tv=nearestOf('tv',item,7);
            if(tv&&g!=='chair')add('Смотреть телевизор','📺',()=>watch(tv,item));
            if(g!=='pouf')add('Почитать книгу','📖',()=>go('read',item,{spot:seatSpot(item),approach:standIn(item),seconds:18,prop:'book'}));
            const table=nearestOf('table',item,1.6);
            if(table&&g==='chair')add('Поесть','🍽',()=>eat(item,table));
        }
        if(g==='daybed')add('Поспать','🛏',()=>useNeed('sleep',item));
        if(g==='bed'){
            add('Поспать','🛏',()=>useNeed('sleep',item));
            add('Вздремнуть','😴',()=>restOn(item,'nap',12));
            add('Сесть на край','🪑',()=>{const f=front(item),d=localDepth(item)/2-.25,x=item.x+f.x*d,z=item.z+f.z*d;
                go('sit',item,{spot:{x,z,y:topAt(item,x,z),yaw:(item.rot||0)+Math.PI,pose:'sit'},approach:standIn(item,.5),seconds:0});});
        }
        if(g==='tv'){
            add('Смотреть телевизор','📺',()=>watch(item,nearestSeat(item,7,item)));
            add(tvOn.has(item)?'Выключить':'Включить','🔌',()=>{toggleTv(item);});
        }
        if(g==='shelf'){
            add('Почитать книгу','📖',()=>{const seat=nearestSeat(item,6);
                go('read',seat||item,{via:item,spot:seat?seatSpot(seat):faceSpot(standSpot(item,.55),item),approach:seat?standIn(seat):standIn(item,.55),seconds:18,prop:'book'});});
        }
        if(g==='stove'||g==='microwave'){
            const fish=rawFish();
            add(fish?'Приготовить рыбу':'Приготовить еду','🍳',()=>{
                if(!rawFish()){message('Нечего готовить. Поймай рыбу на реке, и её можно будет пожарить здесь.');return;}
                go('cook',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:g==='stove'?7:4,prop:g==='stove'?'pan':null,
                    done:()=>{const id=rawFish();if(id&&earth.useFood(id,'cook',hero())){message('Готово! Блюдо лежит в рюкзаке.');react('smile');}}});
            });
        }
        if(g==='fridge'){
            add('Перекусить','🥪',()=>go('eat',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:5,
                done:()=>eatNow()}));
            add('Заглянуть внутрь','🧊',()=>go('fridge',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:3,
                done:()=>{const f=foodToEat();message(f?'В холодильнике есть еда. Можно перекусить.':'Пусто. Купи продукты или поймай рыбу.');}}));
        }
        if(g==='table')add('Поесть','🍽',()=>{const chair=nearestSeat(item,1.6,item);eat(chair,item);});
        if(g==='sink'){
            add('Помыть руки','🧼',()=>useNeed('wash',item));
            add('Попить воды','💧',()=>useNeed('drink',item));
        }
        if(g==='toilet')add('Сходить в туалет','🚽',()=>useNeed('toilet',item));
        if(g==='bath')add('Принять ванну','🛁',()=>useNeed('bath',item));
        if(g==='shower')add('Принять душ','🚿',()=>useNeed('shower',item));
        if(g==='computer'){
            const seat=()=>nearestSeat(item,1.4);
            const at=()=>{const s=seat();return s?{spot:faceSpot(seatSpot(s),item),approach:standIn(s)}:{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5)};};
            add('Поиграть','🎮',()=>go('computer',item,{...at(),seconds:15,mood:'computer',as:'play'}));
            add('Поработать','💻',()=>go('computer',item,{...at(),seconds:20,done:()=>{
                if(earth.family){earth.family.coins+=3;earth.touch?.();message('Поработал за компьютером: +3 ₵');}}}));
        }
        if(g==='toys')add('Поиграть с игрушками','🧸',()=>go('play',item,{spot:faceSpot(standSpot(item,.35),item),approach:standIn(item,.5),seconds:10}));
        if(g==='heater')add('Погреться у печи','🔥',()=>go('warm',item,{spot:faceSpot(standSpot(item,.5),item),approach:standIn(item,.6),seconds:8}));
        // Шкаф и зеркало: житель подходит и открывается редактор одежды и внешности.
        if(g==='wardrobe'||g==='mirror')add('Переодеться','👗',()=>go('mirror',item,{spot:faceSpot(standSpot(item,.6),item),approach:standIn(item,.7),seconds:1.5,
            done:()=>{if(typeof globalThis.openWardrobe==='function')globalThis.openWardrobe();}}));
        if(g==='mirror')add('Посмотреться','🪞',()=>go('mirror',item,{spot:faceSpot(standSpot(item,.6),item),approach:standIn(item,.7),seconds:4,
            done:()=>react('smile')}));
        // Строки от других частей игры (например, кормушка для зверей — wild-feeder.js).
        const extra=globalThis.objectActExtras?.[item.id];
        if(extra)out.push(...extra(item));
        if(g==='clock')add('Сколько времени?','🕰',()=>{const d=new Date();message('Сейчас '+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));});
        return out;
    }
    function watch(tv,seat){
        if(!tvOn.has(tv))toggleTv(tv);
        if(seat)go('tv',seat,{via:tv,spot:faceSpot(seatSpot(seat),tv),approach:standIn(seat),seconds:25});
        else{const s=standSpot(tv,1.6);go('tv',tv,{spot:faceSpot(s,tv),approach:s,seconds:20,mood:'idle'});}
    }
    function eatNow(){
        const id=foodToEat();
        if(!id){message('Нечего есть. Приготовь рыбу на плите или собери чернику.');return;}
        if(earth.satiety(hero())>=100){message('Житель сыт.');return;}
        if(earth.useFood(id,'eat',hero())){message('Вкусно! Сытость '+earth.satiety(hero())+' / 100');react('smile');}
    }
    function eat(chair,table){
        if(!foodToEat()){message('Нечего есть. Приготовь рыбу на плите или собери чернику.');return;}
        if(chair)go('eat',chair,{via:table,spot:faceSpot(seatSpot(chair),table),approach:standIn(chair),seconds:8,prop:'plate',table,done:eatNow});
        else go('eat',table,{spot:faceSpot(standSpot(table,.4),table),approach:standIn(table,.45),seconds:6,prop:'plate',table,done:eatNow});
    }

    // ---------- телевизор: мерцающий свет экрана ----------
    // One screen light lives in the scene all the time (dark when no TV is on).
    // Adding or removing a light makes the video card rebuild every surface program:
    // the whole game froze for a moment each time a TV was switched.
    const tvLights=new Map(),tvLight=new THREE.PointLight(0x9fc4ff,0,4,1.6);
    scene?.add(tvLight);
    function toggleTv(item){
        if(tvOn.has(item)){tvOn.delete(item);tvLights.delete(item);if(!tvLights.size)tvLight.intensity=0;return;}
        tvOn.add(item);
        const f=front(item),spot=new THREE.Vector3(item.x+f.x*.35,(item.y||0)+item.size.y*.6,item.z+f.z*.35);
        item.obj.parent.localToWorld(spot);
        tvLights.set(item,spot);
    }

    // ---------- реквизит ----------
    function makeProp(kind){
        const m=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:.6,...o});
        const g=new THREE.Group();
        if(kind==='book'){
            g.add(new THREE.Mesh(new THREE.BoxGeometry(.16,.22,.03),m(0x8e3a32)));
            const pages=new THREE.Mesh(new THREE.BoxGeometry(.15,.21,.031),m(0xf1e9d6));pages.position.x=.006;g.add(pages);
        }
        if(kind==='plate'){
            g.add(new THREE.Mesh(new THREE.CylinderGeometry(.13,.09,.025,28),m(0xf6f2ea,{roughness:.3})));
            const food=new THREE.Mesh(new THREE.SphereGeometry(.07,16,10),m(0xc9833a));food.scale.y=.35;food.position.y=.02;g.add(food);
        }
        if(kind==='pan'){
            const pan=new THREE.Mesh(new THREE.CylinderGeometry(.13,.11,.05,24,1,true),m(0x2b2d30,{metalness:.6,roughness:.4,side:THREE.DoubleSide}));
            g.add(pan);const fish=new THREE.Mesh(new THREE.SphereGeometry(.07,14,8),m(0xb8743a));fish.scale.set(1.5,.3,.7);g.add(fish);
            const handle=new THREE.Mesh(new THREE.BoxGeometry(.2,.015,.03),m(0x1d1d1d));handle.position.x=.22;g.add(handle);
        }
        if(kind==='can'){
            // Лейка Poly Haven (market/watering-can.glb); носик смотрит вперёд (+Z).
            canModel=canModel||new THREE.GLTFLoader().loadAsync('market/watering-can.glb').then(gl=>{
                const o=gl.scene,b=new THREE.Box3().setFromObject(o),sz=b.getSize(new THREE.Vector3()),k=.34/Math.max(sz.x,sz.z);
                const c=b.getCenter(new THREE.Vector3());o.position.set(-c.x,-b.min.y,-c.z);
                const w=new THREE.Group();w.add(o);w.scale.setScalar(k);w.rotation.y=canTurn;return w;}).catch(()=>null);
            canModel.then(w=>{if(w)g.add(w.clone());});
            g.userData.tip=new THREE.Vector3(0,.13,.165);
        }
        if(kind==='flowers'){
            const stem=m(0x4f7a32);
            for(let i=0;i<7;i++){
                const a=i/7*6.283,r=.025+.02*(i%2);
                const s=new THREE.Mesh(new THREE.CylinderGeometry(.004,.004,.24,5),stem);s.position.set(Math.cos(a)*r*.5,.12,Math.sin(a)*r*.5);s.rotation.set(Math.sin(a)*.25,0,Math.cos(a)*.25);g.add(s);
                const head=new THREE.Mesh(new THREE.SphereGeometry(.018,8,6),m([0xf2d64b,0xf4f1e8,0xb27fc6,0xe9c13d][i%4]));
                head.position.set(Math.cos(a)*r*1.4,.24,Math.sin(a)*r*1.4);head.scale.y=.5;g.add(head);
            }
        }
        return g;
    }
    let canModel=null;const canTurn=0;
    const drops=[];
    function sprinkle(from,dt){
        for(let n=0;n<Math.ceil(dt*60);n++){
            const d=new THREE.Mesh(dropGeo,dropMat);d.position.copy(from);
            d.userData.v=new THREE.Vector3((Math.random()-.5)*.25,-.2,(Math.random()-.5)*.25);d.userData.age=0;
            resident.parent.add(d);drops.push(d);
        }
    }
    const dropGeo=new THREE.SphereGeometry(.012,5,4),dropMat=new THREE.MeshBasicMaterial({color:0xbfe3ff,transparent:true,opacity:.75});
    function updateDrops(dt){
        for(let i=drops.length-1;i>=0;i--){
            const d=drops[i];d.userData.age+=dt;d.userData.v.y-=9.8*dt;d.position.addScaledVector(d.userData.v,dt);
            if(d.userData.age>.6){d.parent?.remove(d);drops.splice(i,1);}
        }
    }
    const steam=[];
    function puff(at,dt,rate=5){
        if(Math.random()<dt*rate){
            const s=new THREE.Mesh(new THREE.SphereGeometry(.05,8,6),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.3,depthWrite:false}));
            s.position.copy(at);s.userData.age=0;resident.parent.add(s);steam.push(s);
        }
    }
    function updateSteam(dt){
        for(let i=steam.length-1;i>=0;i--){
            const s=steam[i];s.userData.age+=dt;const k=s.userData.age/1.6;
            s.position.y+=dt*.35;s.position.x+=Math.sin(s.userData.age*3+i)*dt*.05;s.scale.setScalar(1+k*2.2);s.material.opacity=.3*(1-k);
            if(k>=1){s.parent?.remove(s);s.geometry.dispose();s.material.dispose();steam.splice(i,1);}
        }
    }

    // ---------- меню ----------
    const css=document.createElement('style');css.textContent=`
    #object-acts{position:fixed;z-index:12;display:flex;flex-direction:column;gap:6px;transform:translate(-50%,-100%);pointer-events:auto;
      font:600 15px/1.2 var(--ui-font,system-ui);max-width:min(260px,calc(100vw - 20px))}
    #object-acts h3{margin:0 0 2px;padding:4px 12px;font:800 13px/1.2 var(--ui-font,system-ui);color:#fff;text-shadow:0 1px 3px #000a;text-align:center}
    #object-acts button{display:flex;align-items:center;gap:8px;min-height:42px;padding:8px 16px 8px 10px;border-radius:999px;
      border:1px solid var(--ui-line-strong,#cfc6b0);background:var(--ui-paper,#fbf7ee);color:var(--ui-ink,#2a2a22);font:inherit;
      box-shadow:0 3px 10px #0003;cursor:pointer;text-align:left;animation:object-act-pop .16s ease-out both}
    #object-acts button b{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#efe7d4;font-size:16px;font-weight:400}
    #object-acts button:hover,#object-acts button:focus-visible{background:var(--ui-primary,#3f7d4a);color:#fff;border-color:transparent}
    #object-acts button:disabled{opacity:.75;cursor:default;background:#fbf7eee0;color:#555}
    #object-acts button.ghost{background:#ffffffd0;font-weight:600;color:#555}
    @keyframes object-act-pop{from{opacity:0;transform:translateY(6px) scale(.96)}}
    #act-status{position:fixed;z-index:11;left:50%;bottom:calc(92px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:10px;
      padding:6px 8px 6px 14px;border-radius:999px;background:var(--ui-paper,#fbf7ee);border:1px solid var(--ui-line,#ddd3bd);box-shadow:0 3px 10px #0003;
      font:700 14px var(--ui-font,system-ui);color:var(--ui-ink,#2a2a22)}
    #act-status[hidden]{display:none}
    #act-status.resting{bottom:calc(164px + env(safe-area-inset-bottom));width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box}
    @media(max-height:460px){#act-status.resting{bottom:calc(86px + env(safe-area-inset-bottom))}}
    #act-status.resting button{min-height:42px}
    #act-status.resting i{flex:0 1 54px}
    #act-status.resting button[hidden]{display:none}
    #act-status i{display:block;width:70px;height:6px;border-radius:3px;background:#e6dcc6;overflow:hidden}
    #act-status i s{display:block;height:100%;width:0;background:var(--ui-primary,#3f7d4a)}
    #act-status button{border:0;border-radius:999px;padding:6px 12px;background:#efe7d4;font:inherit;cursor:pointer}`;
    document.head.append(css);
    const status=document.createElement('div');status.id='act-status';status.hidden=true;
    status.innerHTML='<span></span><i><s></s></i><button type="button">Встать</button>';
    document.body.append(status);
    status.querySelector('button').onclick=()=>act?.rest?finish():cancel();
    function closeMenu(){menu?.remove();menu=null;}
    function openMenu(item,x,y){
        const opts=options(item);
        showMenu(item.name,[...opts,{icon:'✋',label:'Переставить',ghost:true,fn:()=>furniture.select(item)}],x,y);
        if(!opts.length)menu.querySelector('h3')?.after(Object.assign(document.createElement('p'),{textContent:'С этим предметом пока ничего не сделать.',
            style:'margin:0;padding:6px 12px;border-radius:12px;background:#fffbe9e6;font-size:13px'}));
        return true;
    }
    // Меню у пальца: заголовок и кнопки {icon,label,fn,disabled,ghost}.
    function showMenu(title,opts,x,y){
        closeMenu();
        menu=document.createElement('div');menu.id='object-acts';
        const h=document.createElement('h3');h.textContent=title||'';if(title)menu.append(h);
        opts.forEach((o,i)=>{
            const b=document.createElement('button');b.type='button';b.style.animationDelay=(i*.03)+'s';
            if(o.ghost)b.className='ghost';b.disabled=!!o.disabled;
            const ic=document.createElement('b');ic.textContent=o.icon;b.append(ic,o.label);
            b.onclick=e=>{e.stopPropagation();closeMenu();o.fn();};menu.append(b);
        });
        document.body.append(menu);
        const r=menu.getBoundingClientRect();
        menu.style.left=Math.max(r.width/2+8,Math.min(innerWidth-r.width/2-8,x))+'px';
        menu.style.top=Math.max(r.height+8,Math.min(innerHeight-60,y-14))+'px';
    }

    // ---------- ход действия ----------
    const labels={doze:'💤 Сон от усталости',toilet:'В туалете',bath:'В ванне',drink:'Пьёт воду',water:'Поливает',pick:'Собирает цветы',shake:'Трясёт дерево',plant:'Сажает',sit:'Сидит',nap:'Дремлет',sleep:'Спит',tv:'Смотрит телевизор',read:'Читает',eat:'Ест',cook:'Готовит',
        wash:'Моет руки',shower:'В душе',computer:'За компьютером',play:'Играет',warm:'Греется',mirror:'Любуется собой',fridge:'Смотрит в холодильник'};
    // A chair can face a wall and a bed can stand with its foot against
    // another wall. Find a real standing point for both arrival and exit.
    function approachFor(item,spot,preferred){
        if(!collision.clearWalls(item,spot))return null;
        const safe=q=>collision.free(q.x,q.z)&&collision.clearWalls(q,spot);
        if(safe(preferred))return preferred;
        if(spot.pose==='stand'&&Math.hypot(spot.x-item.x,spot.z-item.z)>.01)return null;
        const f=front(item),s=side(item),d=localDepth(item)/2+.38,w=localWidth(item)/2+.38;
        const options=[[0,d],[w,0],[-w,0],[0,-d]].map(([x,z])=>({
            x:item.x+s.x*x+f.x*z,z:item.z+s.z*x+f.z*z
        }));
        options.sort((a,b)=>dist(a,resident.position)-dist(b,resident.position));
        return options.find(safe);
    }
    function go(kind,item,o){
        if(act?.rest)return;
        cancel(true);
        const spot=o.spot;if(!spot)return;
        const approach=collision?.clearWalls&&item&&!o.rest&&items().includes(item)?approachFor(item,spot,o.approach):o.approach;
        if(!approach){message('Нет места подойти. Освободи проход рядом с мебелью.');return;}
        plan={kind,item,...o,spot,approach};
        const target=walkTo(approach);plan.target=target;
    }
    function emit(kind,item,phase,seconds){
        try{window.dispatchEvent(new CustomEvent('walk:act',{detail:{act:kind,item:item?.id,phase,seconds,completed:phase==='end'&&(!act.seconds||act.t>=act.seconds)}}));}catch{}
    }
    function begin(p){
        const pos=resident.position;
        act={...plan,from:{x:pos.x,z:pos.z,y:pos.y,yaw:resident.rotation.y},k:0,t:0,leaving:false};
        plan=null;
        if(act.prop){
            act.propObj=makeProp(act.prop);
            if(act.prop==='plate'&&act.table){
                const t=act.table,toward=act.spot,dx=toward.x-t.x,dz=toward.z-t.z,l=Math.hypot(dx,dz)||1,r=Math.min(.35,(Math.min(t.size.x,t.size.z)/2)-.15);
                act.propObj.position.set(t.x+dx/l*r,topAt(t,t.x+dx/l*r,t.z+dz/l*r)+.01,t.z+dz/l*r);resident.parent.add(act.propObj);
            }else if(act.prop==='pan'){
                const it=act.item,f=front(it);act.propObj.position.set(it.x+f.x*.05,topAt(it,it.x+f.x*.05,it.z+f.z*.05)+.03,it.z+f.z*.05);
                act.propObj.rotation.y=it.rot||0;resident.parent.add(act.propObj);
            }else if(act.prop==='can'||act.prop==='flowers'){
                act.inHand=true;resident.parent.add(act.propObj);
            }else{
                // Книга в руках: каждый кадр ставим между ладонями (см. holdProp).
                act.held=true;act.propObj.visible=false;resident.parent.add(act.propObj);
            }
        }
        if(!act.item&&act.spot.pose==='lie'){
            act.rest=groundRestPose(THREE,person);
            // Tilt along the local slope only when both ends are on this floor.
            const x=Math.sin(act.from.yaw)*.72,z=Math.cos(act.from.yaw)*.72;
            const a=floorAt?.(pos.x+x,pos.z+z),b=floorAt?.(pos.x-x,pos.z-z);
            act.slope=Math.max(Math.abs(a-pos.y),Math.abs(b-pos.y))<.32?Math.atan2(b-a,1.44):0;
        }
        status.classList?.toggle('resting',!!act.rest);
        status.querySelector('button').hidden=false;
        status.hidden=false;status.querySelector('span').textContent=labels[act.kind]||'';
        status.querySelector('button').textContent=act.kind==='doze'?'Проснуться':act.spot.pose==='stand'?'Хватит':'Встать';
        status.querySelector('i').hidden=!act.seconds;
        status.querySelector('s').style.width='0%';
        emit(act.kind,act.item,'start',act.seconds);
    }
    function finish(){
        if(!act||act.leaving)return;
        if(act.rest){
            // Reverse from the current posture even on a very early wake-up.
            // Keep ownership until the feet are back under the body.
            act.leaving=true;
            status.querySelector('button').hidden=true;
            status.querySelector('span').textContent='Встаёт…';
            return;
        }
        act.leaving=true;act.k=1;emit(act.as||act.kind,act.item,'end',act.t);
        if(act.done&&act.t>=act.seconds*.95)act.done();
    }
    function cleanup(){
        if(act?.propObj){act.propObj.parent?.remove(act.propObj);}
        if(act?.kind==='tv'&&act.via)tvOn.has(act.via)&&toggleTv(act.via);
        if(act?.rest){
            const {x,y,z,yaw}=act.from;
            resident.position.set(x,y,z);
            resident.rotation.set(0,yaw,0,'YXZ');
        }else{resident.rotation.order='XYZ';resident.rotation.x=0;}
        act=null;status.hidden=true;
    }
    // Для мебели возвращаемся к точке подхода. При дремоте встаём на месте.
    function cancel(immediate){
        plan=null;closeMenu();
        if(!act)return;
        if(act.rest&&!immediate){if(!act.leaving)finish();return;}
        if(act.rest||!act.leaving)emit(act.kind,act.item,'end',act.t);
        const a=act.approach;resident.position.x=a.x;resident.position.z=a.z;
        cleanup();
    }
    function tap(ray,groundHit,e){
        if(menu){closeMenu();}
        let item=furniture.pick(ray,groundHit);
        if(!item)return false;
        if(!groupOf(item.id)&&!furniture.door?.(item)){
            // Тумба под телевизором: меню телевизора, который на ней стоит.
            const on=items().find(o=>o!==item&&groupOf(o.id)&&o.obj&&Math.abs(o.x-item.x)<widthOf(item)/2+.1&&Math.abs(o.z-item.z)<depthOf(item)/2+.1);
            if(on)item=on;
        }
        item.name=furniture.nameOf?.(item.id)||'';
        openMenu(item,e?.clientX??innerWidth/2,e?.clientY??innerHeight/2);
        return true;
    }
    function update(dt){
        updateSteam(dt);updateDrops(dt);
        const now=performance.now()/1000;
        // The shared screen light flickers at the TV nearest to the resident.
        let near=null,best=Infinity;
        for(const [item,spot] of tvLights){const d=spot.distanceToSquared(resident.position);if(d<best){best=d;near=[item,spot];}}
        if(near){
            const [item,spot]=near,light=tvLight;light.position.copy(spot);
            light.intensity=1.2+Math.sin(now*7.3+item.x)*.35+Math.sin(now*17.1)*.25+(Math.random()<.04?.8:0);
            light.color.setHSL(.58+Math.sin(now*.9)*.06,.5,.65);
        }
        if(plan){
            const p=resident.position;
            if(dist(p,plan.approach)<(plan.rest ? .14 : .3)){
                // Pose interpolation bypasses the walking solver. Test both
                // directions again if a wall was built while approaching.
                if(plan.item&&collision?.clearWalls&&(!collision.clearWalls(p,plan.spot)||
                    !collision.clearWalls(plan.approach,plan.spot))){
                    walkTo(null);plan=null;message('Проход закрыт стеной.');
                }else{walkTo(null);begin();}
            }
            else if(currentTarget()!==plan.target)plan=null;  // пошли в другое место
        }
        if(act&&!act.leaving&&currentTarget()){if(act.rest)finish();else cancel();}   // житель пошёл куда-то ещё
        if(act){
            if(!act.leaving){
                act.k=Math.min(1,act.k+dt/(act.item&&act.rest?2.65:act.rest?2.5:.7));act.t+=dt;
                if(act.seconds){status.querySelector('s').style.width=Math.min(100,act.t/act.seconds*100)+'%';if(act.t>=act.seconds)finish();}
                if(act.kind==='cook'&&act.propObj)puff(tmp.copy(act.propObj.position).setY(act.propObj.position.y+.1),dt,6);
                if(act.kind==='shower')puff(tmp.set(act.spot.x,(act.spot.y||0)+1.9,act.spot.z),dt,10);
            }else{
                act.k=Math.max(0,act.k-dt/(act.item&&act.rest?2.15:act.rest?1.9:.6));
                if(act.k<=0){
                    if(act.rest)emit(act.kind,act.item,'end',act.t);
                    const a=act.approach;resident.position.x=a.x;resident.position.z=a.z;cleanup();
                }
            }
        }
    }
    const ease=k=>k<.5?2*k*k:1-(-2*k+2)**2/2;
    const failed=new Set();
    function play(mood,dt){
        const fallback=objectActFallback[mood]||'idle';
        const has=person.has?person.has(mood):!failed.has(mood);
        if(has){try{person.play(mood,24,dt);return;}catch{failed.add(mood);}}
        person.play(fallback,24,dt);
    }
    const tip=new THREE.Vector3();
    function holdProp(dt){
        const o=act.propObj,book=act.prop==='book';
        const weight=THREE.MathUtils.smoothstep(act.k,0,book?.6:.3);
        const pour=act.prop==='can'?THREE.MathUtils.smoothstep(act.t,.22,.74)*
            (1-THREE.MathUtils.smoothstep(act.t,act.seconds-.55,act.seconds))*weight:0;
        o.visible=!!person.grip&&(book?weight===1:weight>.05);
        poseResidentProp(person,o,act.prop,weight,pour);
        if(o.visible&&pour>.9){
            tip.copy(o.userData.tip);o.localToWorld(tip);sprinkle(tip,dt);
        }
    }
    // Вызывается вместо обычной анимации, пока житель занят предметом.
    function pose(dt){
        if(!act)return false;
        if(act.rest&&act.item){poseBedRest(person,act,dt);return true;}
        const e=ease(act.k),s=act.spot,a=act.leaving?act.approach:act.from;
        const p=resident.position;
        const lie=s.pose==='lie',sit=s.pose==='sit';
        p.x=a.x+(s.x-a.x)*e;p.z=a.z+(s.z-a.z)*e;
        const turn=Math.atan2(Math.sin(s.yaw-(act.from.yaw)),Math.cos(s.yaw-act.from.yaw));
        resident.rotation.y=act.from.yaw+turn*Math.min(1,e*1.4);
        const mood=act.mood||(lie?(act.kind==='sleep'?'sleep':'nap'):act.kind);
        if(act.rest){
            resident.rotation.order='YXZ';
            resident.rotation.x=act.slope*THREE.MathUtils.smoothstep(act.k,.28,.59);
            p.y=act.from.y;
            act.rest(act.k,act.t,dt);
        }else if(lie){
            play(mood,dt);
            resident.rotation.order='YXZ';resident.rotation.x=Math.PI/2*e;resident.rotation.z=0;
            const floorY=act.from.y;p.y=floorY+(s.y+.1-floorY)*e;
        }else if(sit&&e>.05){
            // Сидя: верхние движения в сидячем варианте (sit_eat, sit_computer…), иначе просто сидеть.
            play(mood==='idle'||mood==='sit'?'sit':person.has?.('sit_'+mood)?'sit_'+mood:'sit',dt);
            resident.updateMatrixWorld(true);
            const thigh=person.joints?.thighl;
            if(thigh){thigh.getWorldPosition(tmp);const off=tmp.y-p.y;const floorY=act.from.y;p.y=floorY+((s.y+.13-off)-floorY)*e;}
            else p.y=act.from.y+(s.y-.45)*e;
        }else{
            play(e>.5?mood:'idle',dt);
            p.y=act.from.y;
        }
        if((act.held||act.inHand)&&act.propObj)holdProp(dt);
        return true;
    }
    // Полить грядки по очереди: подойти к каждой, полить из лейки.
    let waterQueue=[];
    function water(beds){
        waterQueue=[...beds];nextWater();
    }
    function nextWater(){
        const bed=waterQueue.shift();if(!bed)return;
        const p=resident.position,dx=p.x-bed.x,dz=p.z-bed.z,l=Math.hypot(dx,dz)||1;
        const spot={x:bed.x+dx/l*.75,z:bed.z+dz/l*.75,pose:'stand'};spot.yaw=Math.atan2(bed.x-spot.x,bed.z-spot.z)+Math.PI;
        go('water',null,{spot,approach:spot,seconds:2.6,prop:'can',done:()=>{
            if(earth.water(bed.x,bed.z))react('smile');
            if(waterQueue.length)setTimeout(nextWater,350);else message('Огород полит 💧 Растения вырастут быстрее.');
        }});
    }
    // Для других модулей (цветы, деревья): подойти и сделать действие.
    function perform(kind,o){waterQueue=[];go(kind,o.item||null,o);}
    return {wake:finish,tap,update,pose,water,perform,useNeed,get menuOpen(){return !!menu;},menuAt:(title,opts,e)=>showMenu(title,opts,e?.clientX??innerWidth/2,e?.clientY??innerHeight/2),cancel:()=>{waterQueue=[];cancel();},
        resetRest(){if(act?.rest)cancel(true);},
        get resting(){return !!act?.rest;},closeMenu,get acting(){return !!act;},get busy(){return !!act||!!plan;}};
}
