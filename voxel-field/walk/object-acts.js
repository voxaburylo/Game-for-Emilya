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
    sink:['kitchen_sink'],
    shower:['shower_cabin'],
    computer:['computer_desk'],
    toys:['toy_box'],
};
// Запасные клипы, пока нет своих анимаций (их делает задача «Анимации»).
const objectActFallback={sit:'sit',tv:'sit',read:'sit',eat:'sit',computer:'sit',nap:'idle',sleep:'idle',
    cook:'idle',wash:'idle',shower:'idle',water:'idle',pick:'harvest',shake:'chop',plant:'plant',warm:'idle',mirror:'idle',play:'harvest',fridge:'idle'};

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

// Мягкий край одеяла тянется от ног к груди. Форма задаётся один раз,
// при укладывании и подъёме меняется только длина вдоль матраса.
function poseBedQuilt(person,act){
    const amount=THREE.MathUtils.smoothstep(act.k,.74,1);
    if(!amount){if(act.quilt)act.quilt.visible=false;return;}
    const {centre,foot,height,width,length}=act.rest;
    const scale=person.height/1.76;
    if(!act.quilt){
        const geometry=new THREE.PlaneGeometry(2,1,20,16);
        const pos=geometry.attributes.position,colors=[];
        const half=Math.min(width*.47,.52*scale);
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i),z=pos.getY(i)-.5;
            const fold=.013*Math.cos(x*18+z*2)+.009*Math.sin(z*16-x*4);
            const ridge=1-THREE.MathUtils.smoothstep(Math.abs(x),.43,1);
            const border=z<-.88;
            pos.setXYZ(i,x*half,scale*(.024+ridge*(.23-.04*z)+fold+(border?.015:0)),z);
            if(border)colors.push(.86,.9,.78);
            else colors.push(.16,.42,.47);
        }
        geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        geometry.computeVertexNormals();
        const quilt=act.quilt=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
            vertexColors:true,roughness:.92,side:THREE.DoubleSide
        }));
        quilt.name='bed-quilt';
        quilt.rotation.y=Math.atan2(foot.x,foot.z);
        quilt.position.copy(centre).addScaledVector(foot,Math.min(length*.48,.94*scale));
        quilt.position.y=height+.01;
        quilt.receiveShadow=true;
        person.body.parent.add(quilt);
    }
    act.quilt.visible=true;
    act.quilt.scale.z=amount*Math.min(length*.76,1.29*scale);
}

// Поворот спиной к сиденью, перенос веса назад, опускание таза.
// При прерывании возвращаемся по той же траектории с текущего кадра.
function poseChair(person,act,dt){
    const {body,joints:j}=person,{spot:s,from,k}=act;
    const v=(...xyz)=>new THREE.Vector3(...xyz);
    const scale=person.height/1.76;
    const turn=THREE.MathUtils.smoothstep(k,0,.4);
    const back=THREE.MathUtils.smoothstep(k,.21,.91);
    const sit=THREE.MathUtils.smoothstep(k,.38,.94);
    const yaw=from.yaw+Math.atan2(Math.sin(s.yaw-from.yaw),Math.cos(s.yaw-from.yaw))*turn;
    body.rotation.set(0,yaw,0,'YXZ');
    body.position.set(from.x+(s.x-from.x)*back,from.y,from.z+(s.z-from.z)*back);
    const mood='sit_'+(act.mood||act.kind);
    person.play(k<.66?'idle':k>.76&&person.has(mood)?mood:'sit',24,dt,undefined,true);
    if(!act.chair){
        const span=(a,b)=>a.getWorldPosition(v()).distanceTo(b.getWorldPosition(v()));
        const shin=span(j.shinr,j.footr),thigh=span(j.thighr,j.shinr);
        const sole=Math.min(j.footr.getWorldPosition(v()).y,j.footl.getWorldPosition(v()).y)-from.y;
        act.chair={shin,thigh,ankle:THREE.MathUtils.clamp(sole,.075*scale,.115*scale)};
    }
    if(k<.23)return;
    const {shin,thigh,ankle}=act.chair;
    const seat=s.y+.106*scale;
    const hip=j.hips.getWorldPosition(v());
    const plant=THREE.MathUtils.smoothstep(k,.23,.38);
    hip.y+=(THREE.MathUtils.lerp(from.y+thigh+shin+ankle-.009,seat,sit)-j.thighr.getWorldPosition(v()).y)*plant;
    j.hips.position.copy(j.hips.parent.worldToLocal(hip));
    const forward=v(0,0,-1).applyQuaternion(body.quaternion);
    const right=v(1,0,0).applyQuaternion(body.quaternion);
    const lean=Math.sin(Math.PI*sit)*-.26;
    const axis=right.clone().applyQuaternion(j.spine.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    j.spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,lean));
    for(const side of ['l','r']){
        const sign=side==='l'?-1:1;
        const shoe=j['foot'+side],target=body.position.clone()
            .addScaledVector(forward,(thigh+sign*.022*scale)*back)
            .addScaledVector(right,sign*.128*scale);
        // У высокого стула и у детей ступни могут висеть свободно.
        target.y=Math.max(from.y+ankle,seat-shin-.078*scale);
        const delta=target.sub(shoe.getWorldPosition(v())).multiplyScalar(plant);
        fitLimb(j['thigh'+side],j['shin'+side],shoe,delta,forward.clone().addScaledVector(right,sign*.12));
    }
}

// Кусочек еды или стакан движется с ладонью. Точка у губ задана
// относительно головы, а не пола, и следует за наклоном и ростом.
function poseMouthProp(person,act){
    const {body,joints,grip}=person;
    const o=act.mouthProp,drink=act.kind==='drink';
    const v=(...p)=>new THREE.Vector3(...p),scale=person.height/1.76;
    const step=THREE.MathUtils.smoothstep;
    const seated=act.spot.pose==='sit';
    const weight=step(act.k,seated?.72:.12,1);
    o.visible=weight>.05;
    if(!o.visible)return;
    const t=Math.max(0,act.t-(seated?1.15:.72));
    const cycle=drink?t:t%2.05;
    const sip=step(cycle,.15,.86)*(1-step(cycle,drink?1.86:1.14,drink?2.54:1.9));
    const tilt=drink?.76*step(t,.86,1.4)*(1-step(t,1.65,2.18)):0;
    o.scale.setScalar(scale*step(weight,.22,.84));
    o.quaternion.copy(body.quaternion);o.rotateX(tilt);
    const lip=joints.head.getWorldPosition(v()).add(v(0,-.031,.123).multiplyScalar(scale)
        .applyQuaternion(joints.head.getWorldQuaternion(new THREE.Quaternion())));
    const rest=joints.upperarmr.getWorldPosition(v()).add(v(-.05,-.31,-.36).multiplyScalar(scale).applyQuaternion(body.quaternion));
    if(act.table&&act.propObj)rest.copy(act.propObj.position).add(v(0,.075,0));
    const target=rest.lerp(lip.add(v(.018,drink?-.062:0,drink?-.033:-.018).multiplyScalar(scale).applyQuaternion(o.quaternion)),sip);
    const axis=v(0,1,0).applyQuaternion(o.quaternion);
    const approach=v(-.7,0,-1).applyQuaternion(body.quaternion);
    grip.r.reach(target,axis,approach,v(.55,-1,.3).applyQuaternion(body.quaternion),weight);
    grip.r.close(weight,!drink);
    grip.r.point(o.position);
}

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
    if(kind==='can'){
        // Both can models have their origin on the handle. Aim at the bed
        // from the right side of the body, rotating around the closed palm.
        o.quaternion.copy(world);o.rotateY(Math.PI+.32);o.rotateX(.93*pour);
        const scale=actor.height/1.76;
        const target=body.localToWorld(v(.16*scale,1.145*scale,-Math.max(.215,.235*scale)));
        const axis=v(0,1,0).applyQuaternion(o.quaternion);
        const approach=v(.25,0,1).applyQuaternion(o.quaternion);
        grip.r.reach(target,axis,approach,v(.6,-1,.6).applyQuaternion(world),weight);
        grip.r.close(weight,true);
        grip.r.point(o.position);
        // The left palm braces the upper rim as the full tank tips forward.
        // Keep that target in the same handle frame for the fallback model.
        const brace=o.localToWorld(v(.081,.064,.14));
        const support=v(-1,0,.24).applyQuaternion(o.quaternion);
        grip.l.reach(brace,axis,support,v(-.55,-1,.16).applyQuaternion(world),weight);
        grip.l.close(.36*weight,true);
        return;
    }
    o.quaternion.copy(world);o.rotateY(Math.PI);
    const target=right.add(v(.04,-.25,-.33).applyQuaternion(world));
    const axis=v(0,1,0).applyQuaternion(o.quaternion);
    const approach=v(-.24,0,-1).applyQuaternion(world);
    grip.r.reach(target,axis,approach,v(.52,-1,.2).applyQuaternion(world),weight);
    grip.r.close(weight,false);
    grip.r.point(o.position).sub(v(0,.085,0).applyQuaternion(o.quaternion));
}

function createObjectActs(THREE,{scene,furniture,collision,earth,person,resident,camera,walkTo,currentTarget,message,react,hero}){
    const groupOf=id=>Object.keys(objectActGroups).find(g=>objectActGroups[g].includes(id));
    const seatGroups=['sofa','daybed','armchair','pouf','chair'];
    let menu=null,menuItem=null,plan=null,act=null,tvOn=new Set(),lastPlay=null;
    const down=new THREE.Raycaster(),tmp=new THREE.Vector3();
    const front=item=>({x:Math.sin(item.rot||0),z:Math.cos(item.rot||0)});
    const side=item=>({x:Math.cos(item.rot||0),z:-Math.sin(item.rot||0)});
    const depthOf=item=>{const t=Math.abs(Math.sin(item.rot||0))>.5;return t?item.size.x:item.size.z;};
    const widthOf=item=>{const t=Math.abs(Math.sin(item.rot||0))>.5;return t?item.size.z:item.size.x;};
    // Model is wrapped centred, so in its own frame size.x is width and size.z is depth.
    const localDepth=item=>item.size?.z||.8,localWidth=item=>item.size?.x||.8;
    const items=()=>(furniture.items||[]).filter(o=>o.obj?.visible);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

    // Перед переходом от маршрута к позе проверяем все предметы,
    // участвующие в действии. Между стулом и столом тоже может быть стена.
    const clear=(from,to,targets)=>!collision?.clearInteraction||collision.clearInteraction(from.x,from.z,to.x,to.z,targets);
    const available=o=>o.obj?.visible&&furniture.items.includes(o);
    const sameFloor=(a,b)=>Math.abs((a.y??0)-(b.y??0))<1.8;
    function canReach(item){
        const live=furniture.items.find(o=>o.id===item.id&&o.obj?.visible&&dist(o,item)<.01&&
            (item.y==null||Math.abs((o.y||0)-item.y)<.01));
        const p=resident.position;
        return !!live&&dist(p,live)<1.6&&sameFloor(p,live)&&clear(p,live,[live]);
    }
    function validHouse(task){
        return task.targets.every(({o,x,z,y,rot})=>available(o)&&sameFloor(o,task.item)&&x===o.x&&z===o.z&&y===o.y&&rot===o.rot);
    }
    function safePath(task,approach){
        const targets=task.targets.map(t=>t.o);
        return clear(approach,task.spot,targets)&&targets.every(o=>clear(task.spot,o,targets));
    }
    function homePlan(task){
        const {item,seat,via,spot}=task;
        task.targets=[...new Set([item,seat,via].filter(Boolean))].map(o=>({o,x:o.x,z:o.z,y:o.y,rot:o.rot}));
        if(!validHouse(task))return false;
        const choices=[task.approach];
        if(spot.pose==='sit'&&seatGroups.includes(groupOf((seat||item).id))){
            // У стола часто нельзя встать прямо перед стулом.
            const chair=seat||item,axis=side(chair);
            for(const sign of [-1,1]){
                const d=(localWidth(chair)*.5+.32)*sign;
                choices.push({x:chair.x+d*axis.x,z:chair.z+d*axis.z});
            }
        }
        const free=choices.find(p=>(!collision?.free||collision.free(p.x,p.z))&&safePath(task,p));
        if(!free)return false;
        task.approach=free;
        return true;
    }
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
        if(!item.obj?.visible)return false;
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
        const choice=choices.find(({approach:p})=>(!collision||collision.free(p.x,p.z))&&clear(p,centre,[item]));
        if(!choice){message('Оставьте свободный проход к спальному месту');return false;}
        const {edge,out,approach}=choice;
        item.obj.updateWorldMatrix(true,true);
        const height=topAt(item,centre.x,centre.z);
        const seatHeight=THREE.MathUtils.clamp(topAt(item,edge.x,edge.z),height-.04,height+.04);
        const rest={edge,centre,out,foot,height,seatHeight,width,length};
        go(kind,item,{spot:{pose:'lie',x:centre.x,z:centre.z,y:height},approach,seconds,rest});
        return true;
    }
    // Ближайшее сиденье возле точки (например, диван напротив телевизора).
    function nearestSeat(p,limit,facing){
        let best=null,bd=limit;
        for(const it of items()){
            if(!seatGroups.includes(groupOf(it.id)))continue;
            const d=dist(it,p);if(d>bd||!sameFloor(p,it)||!clear(p,it,[p,it]))continue;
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
        for(const it of items())if(groupOf(it.id)===group){const d=dist(it,p);if(d<bd&&sameFloor(p,it)&&clear(p,it,[p,it])){bd=d;best=it;}}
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

    // ---------- что можно сделать с предметом ----------
    function options(item){
        const g=groupOf(item.id),out=[];
        const add=(label,icon,fn)=>out.push({label,icon,fn});
        if(g==='sofa'||g==='daybed'||g==='armchair'||g==='pouf'||g==='chair'){
            add('Сесть','🪑',()=>go('sit',item,{spot:seatSpot(item),approach:standIn(item),seconds:0}));
            if(g==='sofa'||g==='daybed')add('Вздремнуть','😴',()=>restOn(item,'nap',20));
            const tv=nearestOf('tv',item,7);
            if(tv&&g!=='chair')add('Смотреть телевизор','📺',()=>watch(tv,item));
            if(g!=='pouf')add('Почитать книгу','📖',()=>go('read',item,{spot:seatSpot(item),approach:standIn(item),seconds:18,prop:'book'}));
            const table=nearestOf('table',item,1.6);
            if(table&&g==='chair')add('Поесть','🍽',()=>eat(item,table));
        }
        if(g==='bed'){
            add('Поспать','🛏',()=>restOn(item,'sleep',30));
            add('Вздремнуть','😴',()=>restOn(item,'nap',12));
            add('Сесть на край','🪑',()=>{const f=front(item),d=localDepth(item)/2-.25,x=item.x+f.x*d,z=item.z+f.z*d;
                go('sit',item,{spot:{x,z,y:topAt(item,x,z),yaw:(item.rot||0)+Math.PI,pose:'sit'},approach:standIn(item,.5),seconds:0});});
        }
        if(g==='tv'){
            add('Смотреть телевизор','📺',()=>watch(item,nearestSeat(item,7,item)));
            add(tvOn.has(item)?'Выключить':'Включить','🔌',()=>{
                const on=tvOn.has(item);
                go('switch',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item),seconds:1.25,
                    done:()=>{if(tvOn.has(item)===on)toggleTv(item);}});
            });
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
            add('Перекусить','🥪',()=>{
                if(!foodToEat()){message('Нечего есть. Приготовь рыбу на плите или собери чернику.');return;}
                if(earth.satiety(hero())>=100){message('Житель сыт.');return;}
                go('eat',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:5,done:eatNow});
            });
            add('Заглянуть внутрь','🧊',()=>go('fridge',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:3,
                done:()=>{const f=foodToEat();message(f?'В холодильнике есть еда. Можно перекусить.':'Пусто. Купи продукты или поймай рыбу.');}}));
        }
        if(g==='table')add('Поесть','🍽',()=>{const chair=nearestSeat(item,1.6,item);eat(chair,item);});
        if(g==='sink'){
            add('Помыть руки','🧼',()=>go('wash',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:5}));
            add('Попить воды','🥛',()=>go('drink',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5),seconds:3.5,done:()=>react('smile')}));
        }
        if(g==='shower')add('Принять душ','🚿',()=>go('shower',item,{spot:{x:item.x,z:item.z,y:item.y||0,yaw:(item.rot||0)+Math.PI,pose:'stand'},approach:standIn(item,.5),seconds:10}));
        if(g==='computer'){
            const seat=()=>nearestSeat(item,1.4);
            const at=()=>{const s=seat();return s?{seat:s,spot:faceSpot(seatSpot(s),item),approach:standIn(s)}:{spot:faceSpot(standSpot(item),item),approach:standIn(item,.5)};};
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
        if(!tv.obj.visible)return;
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
        if(!table.obj.visible)return;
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
    // Середина задней ручки и сетка распылителя в координатах watering-can.glb.
    const canHandle=new THREE.Vector3(0,.082,-.173),canTip=new THREE.Vector3(0,.177,.2645);
    let canModel;
    function wateringCan(){
        if(canModel)return canModel;
        // Наклоняем вокруг ручки. При диаметре бака 29 см длина лейки с носиком 68 см.
        const g=canModel=new THREE.Group();
        g.scale.setScalar(1.5);
        g.userData.tip=canTip.clone().sub(canHandle);
        new THREE.GLTFLoader().loadAsync('market/watering-can.glb').then(({scene:model})=>{
            model.position.sub(canHandle);
            model.traverse(m=>{
                if(!m.isMesh)return;
                m.castShadow=m.receiveShadow=true;
                m.material.metalness=.45; // оцинкованный бак виден и без карты отражений
            });
            if(g.children.length){
                g.children[0].material.dispose();
                for(const part of g.children)part.geometry.dispose();
                g.clear();
            }
            g.add(model);
        }).catch(()=>{if(!g.children.length)simpleCan(g);});
        return g;
    }
    // Когда до грядки идти не нужно, первая струя может опередить загрузку GLB.
    function simpleCan(g){
        const metal=new THREE.MeshStandardMaterial({color:0x94adb0,metalness:.3,roughness:.5});
        const part=(geometry,y,z,tilt=0)=>{
            const mesh=new THREE.Mesh(geometry,metal);
            mesh.position.set(0,y,z).sub(canHandle);mesh.rotation.x=tilt;g.add(mesh);
            return mesh;
        };
        part(new THREE.CylinderGeometry(.075,.095,.16,24),.08,0);
        const loop=part(new THREE.TorusGeometry(.09,.006,6,24),canHandle.y,canHandle.z+.09);
        loop.rotation.y=Math.PI/2;loop.scale.y=.7;
        part(new THREE.CylinderGeometry(.011,.023,.225,12),.092,.16,.89);
        part(new THREE.CylinderGeometry(.03,.011,.035,16),canTip.y-.011,canTip.z-.0135,.89);
    }
    function makeProp(kind){
        if(kind==='can')return wateringCan();
        const m=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:.6,...o});
        const g=new THREE.Group();
        if(kind==='book'){
            g.add(new THREE.Mesh(new THREE.BoxGeometry(.16,.22,.03),m(0x8e3a32)));
            const pages=new THREE.Mesh(new THREE.BoxGeometry(.15,.21,.031),m(0xf1e9d6));pages.position.x=.006;g.add(pages);
        }
        if(kind==='sip'){
            const cup=new THREE.Mesh(new THREE.CylinderGeometry(.039,.032,.121,20),m(0x78baca));
            const rim=new THREE.Mesh(new THREE.TorusGeometry(.038,.004,6,20),m(0xf9f7ed));
            rim.rotation.x=Math.PI/2;rim.position.y=.06;
            g.add(cup,rim);
        }
        if(kind==='bite'){
            const bite=new THREE.Mesh(new THREE.SphereGeometry(.042,14,10),m(0xd59142));
            bite.scale.y=.74;g.add(bite);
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
    const drops=[],tip=new THREE.Vector3(),flow=new THREE.Vector3();
    function sprinkle(can,dt){
        can.updateMatrix();
        tip.copy(can.userData.tip).applyMatrix4(can.matrix);
        flow.set(0,.63,.78).applyQuaternion(can.quaternion).multiplyScalar(.32);
        for(let n=0;n<Math.ceil(dt*60);n++){
            const d=new THREE.Mesh(dropGeo,dropMat);d.position.copy(tip);
            d.userData.v=new THREE.Vector3((Math.random()-.5)*.25,0,(Math.random()-.5)*.25).add(flow);d.userData.age=0;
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
    #object-acts{position:fixed;z-index:12;display:flex;flex-direction:column;gap:6px;pointer-events:auto;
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
    #act-status i{display:block;width:70px;height:6px;border-radius:3px;background:#e6dcc6;overflow:hidden}
    #act-status i s{display:block;height:100%;width:0;background:var(--ui-primary,#3f7d4a)}
    #act-status button{border:0;border-radius:999px;padding:6px 12px;background:#efe7d4;font:inherit;cursor:pointer}`;
    document.head.append(css);
    const status=document.createElement('div');status.id='act-status';status.hidden=true;
    status.innerHTML='<span></span><i><s></s></i><button type="button">Встать</button>';
    document.body.append(status);
    status.querySelector('button').onclick=()=>act?.targets?finish():cancel();
    let stopLayout;
    function closeMenu(){
        stopLayout?.();stopLayout=null;
        menu?.remove();menu=null;menuItem=null;
    }
    document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target))closeMenu();},true);
    document.addEventListener('keydown',e=>{if(menu&&e.key==='Escape')closeMenu();});
    function openMenu(item,x,y){
        const opts=options(item);
        showMenu(item.name,[...opts,{icon:'✋',label:'Переставить',ghost:true,fn:()=>furniture.select(item)}],x,y);
        menuItem=item;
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
        stopLayout=placeWalkPopup(menu,x,y);
    }

    // ---------- ход действия ----------
    const labels={playPet:'Играет',feed:'Угощает',pet:'Гладит',drink:'Пьёт воду',switch:'Телевизор',water:'Поливает',pick:'Собирает цветы',shake:'Трясёт дерево',plant:'Сажает',sit:'Сидит',nap:'Дремлет',sleep:'Спит',tv:'Смотрит телевизор',read:'Читает',eat:'Ест',cook:'Готовит',
        wash:'Моет руки',shower:'В душе',computer:'За компьютером',play:'Играет',warm:'Греется',mirror:'Любуется собой',fridge:'Смотрит в холодильник'};
    function go(kind,item,o){
        cancel(true);
        const spot=o.spot;if(!spot)return;
        plan={kind,item,...o,spot};
        if(item?.obj&&groupOf(item.id)&&!homePlan(plan)){
            plan=null;message('Освободи проход к предмету.');return;
        }
        if(o.prop==='can')wateringCan(); // загружаем уже по дороге
        const target=walkTo(plan.approach);plan.target=target;
    }
    function emit(kind,item,phase,seconds){
        try{window.dispatchEvent(new CustomEvent('walk:act',{detail:{act:kind,item:item?.id,phase,seconds}}));}catch{}
    }
    function begin(){
        // Пока житель шёл, могли сменить посадку или загородить подход.
        if(plan.waterBed){
            const {waterBed,spot,nextWater}=plan;
            if(!needsWater(waterBed)){plan=null;nextWater();return;}
            if(!waterReach(spot,waterBed.bed)){plan=null;nextWater(true);return;}
        }
        const pos=resident.position;
        if(plan.targets&&(!validHouse(plan)||!sameFloor(pos,plan.item)||!safePath(plan,pos))){
            plan=null;message('Отсюда не дотянуться.');return;
        }
        act={...plan,from:{x:pos.x,z:pos.z,y:pos.y,yaw:resident.rotation.y},k:0,t:0,leaving:false};
        plan=null;
        if(act.kind==='tv'&&!tvOn.has(act.via||act.item)){
            act.screen=act.via||act.item;toggleTv(act.screen);
        }
        if((act.kind==='eat'||act.kind==='drink')&&person?.grip){
            const kind=act.kind==='eat'?'bite':'sip';
            const o=act.mouthProp=makeProp(kind);
            o.name=kind;o.visible=false;resident.parent.add(o);
        }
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
        status.hidden=false;status.querySelector('span').textContent=labels[act.kind]||'';
        status.querySelector('button').textContent=act.spot.pose==='stand'?'Хватит':'Встать';
        status.querySelector('i').hidden=!act.seconds;
        emit(act.kind,act.item,'start',act.seconds);
    }
    function finish(){
        if(!act)return;
        if(!act.leaving){act.leaving=true;if(!act.targets)act.k=1;emit(act.as||act.kind,act.item,'end',act.t);if(act.done&&act.t>=act.seconds)act.done();}
    }
    function cleanup(){
        for(const o of [act?.propObj,act?.mouthProp,act?.quilt]){
            if(!o)continue;
            o.removeFromParent();
            if(o!==canModel)o.traverse(m=>{m.geometry?.dispose();m.material?.dispose();});
        }
        if(act?.screen&&tvOn.has(act.screen))toggleTv(act.screen);
        if(act?.targets){
            const {x,y,z,yaw}=act.from;
            resident.position.set(x,y,z);
            resident.rotation.set(0,yaw,0,'YXZ');
        }else{resident.rotation.order='XYZ';resident.rotation.x=0;}
        act=null;status.hidden=true;
    }
    // Прервать: сразу встать возле предмета (чтобы не застрять внутри дивана).
    function cancel(silent){
        if((plan?.waterBed||plan?.pose)&&plan.target&&currentTarget()===plan.target)walkTo(null);
        plan=null;closeMenu();
        if(!act)return;
        if(!act.leaving)emit(act.kind,act.item,'end',act.t);
        if(!act.waterBed&&!act.pose){
            const a=act.approach;resident.position.x=a.x;resident.position.z=a.z;
        }
        cleanup();
    }
    function tap(ray,groundHit,e){
        if(menu){closeMenu();}
        let item=furniture.pick(ray,groundHit);
        if(!item)return false;
        if(!groupOf(item.id)){
            // Тумба под телевизором: меню телевизора, который на ней стоит.
            const on=items().find(o=>o!==item&&groupOf(o.id)&&Math.abs(o.x-item.x)<widthOf(item)/2+.1&&Math.abs(o.z-item.z)<depthOf(item)/2+.1);
            if(on)item=on;
        }
        item.name=furniture.nameOf?.(item.id)||'';
        openMenu(item,e?.clientX??innerWidth/2,e?.clientY??innerHeight/2);
        return true;
    }
    function update(dt){
        if(menuItem&&!menuItem.obj.visible)closeMenu();
        if((plan?.valid&&!plan.valid())||(act?.valid&&!act.valid()))cancel();
        if(plan&&(plan.item?.obj?.visible===false||plan.via?.obj?.visible===false||plan.targets&&!validHouse(plan))){
            if(currentTarget()===plan.target)walkTo(null);
            plan=null;
        }
        updateSteam(dt);updateDrops(dt);
        const now=performance.now()/1000;
        // The shared screen light flickers at the TV nearest to the resident.
        let near=null,best=Infinity;
        for(const [item,spot] of tvLights){if(!item.obj.visible)continue;const d=spot.distanceToSquared(resident.position);if(d<best){best=d;near=[item,spot];}}
        if(near){
            const [item,spot]=near,light=tvLight;light.position.copy(spot);
            light.intensity=1.2+Math.sin(now*7.3+item.x)*.35+Math.sin(now*17.1)*.25+(Math.random()<.04?.8:0);
            light.color.setHSL(.58+Math.sin(now*.9)*.06,.5,.65);
        }else tvLight.intensity=0;
        if(plan){
            const p=resident.position;
            const target=currentTarget();
            const distance=dist(p,plan.approach);
            // При обычном прибытии walk.js снимает цель только ближе 3,5 см.
            if((plan.waterBed||plan.targets||plan.pose)&&target!==plan.target&&(target||distance>=.035))plan=null;
            else if(distance<(plan.pose?.035:plan.targets?.075:.3)){walkTo(null);begin();}
            else if(target!==plan.target)plan=null;  // пошли в другое место
        }
        if(act?.targets&&!act.leaving){
            // Другой игрок мог передвинуть мебель уже во время действия.
            if(!validHouse(act))finish();
            else if(!act.checkAt||act.t>=act.checkAt||act.seconds&&act.t+dt>=act.seconds){
                act.checkAt=act.t+.25;
                if(!safePath(act,act.from))finish();
            }
        }
        if((act?.waterBed||act?.pose)&&dist(resident.position,act.spot)>.3)cancel(); // перенос с карты
        if(act&&(!act.leaving||act.waterBed)&&currentTarget()){if(act.targets)finish();else cancel();}   // житель пошёл куда-то ещё
        if(act){
            if(!act.leaving){
                act.k=Math.min(1,act.k+dt/(act.rest?2.65:act.spot.pose==='sit'?1.12:.7));act.t+=dt;
                if(act.seconds){status.querySelector('s').style.width=Math.min(100,act.t/act.seconds*100)+'%';if(act.t>=act.seconds)finish();}
                if(act.kind==='cook'&&act.propObj)puff(tmp.copy(act.propObj.position).setY(act.propObj.position.y+.1),dt,6);
                if(act.kind==='shower')puff(tmp.set(act.spot.x,(act.spot.y||0)+1.9,act.spot.z),dt,10);
            }else{
                act.k=Math.max(0,act.k-dt/(act.rest?2.15:act.spot.pose==='sit'?.91:.6));
                if(act.k<=0){
                    const {approach:a,nextWater}=act;
                    if(!act.pose){resident.position.x=a.x;resident.position.z=a.z;}cleanup();
                    nextWater?.();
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
    function holdProp(dt){
        const o=act.propObj,book=act.prop==='book',can=act.prop==='can';
        const weight=THREE.MathUtils.smoothstep(act.k,0,can?.8:book?.6:.3);
        const pour=can?THREE.MathUtils.smoothstep(act.k,.25,.95)*
            (1-THREE.MathUtils.smoothstep(act.t,act.seconds-.55,act.seconds)):0;
        o.visible=!!person.grip&&(book?weight===1:can?act.k>.3:weight>.05);
        poseResidentProp(person,o,act.prop,weight,pour);
        if(o.visible&&can){
            if(!o.children.length)simpleCan(o);
            if(!act.leaving&&pour>.9)sprinkle(o,dt);
        }
    }
    // Вызывается вместо обычной анимации, пока житель занят предметом.
    function pose(dt){
        if(!act)return false;
        if(act.pose)return act.pose(person,act,dt);
        if(act.rest){poseBedRest(person,act,dt);poseBedQuilt(person,act);return true;}
        if(act.targets&&act.spot.pose==='sit'){
            poseChair(person,act,dt);
            if(act.held&&act.propObj)holdProp(dt);
            if(act.mouthProp)poseMouthProp(person,act);
            return true;
        }
        const e=ease(act.k),s=act.spot,a=act.leaving&&!act.targets?act.approach:act.from;
        const p=resident.position;
        const lie=s.pose==='lie',sit=s.pose==='sit';
        p.x=a.x+(s.x-a.x)*e;p.z=a.z+(s.z-a.z)*e;
        const turn=Math.atan2(Math.sin(s.yaw-(act.from.yaw)),Math.cos(s.yaw-act.from.yaw));
        resident.rotation.y=act.from.yaw+turn*Math.min(1,e*1.4);
        const mood=act.mood||(lie?(act.kind==='sleep'?'sleep':'nap'):act.kind);
        if(lie){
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
            // До смены клипа хвата ладонь должна успеть занять своё место.
            play(e>(act.mouthProp ? .9 : .5)?mood:'idle',dt);
            p.y=act.from.y;
        }
        if((act.held||act.inHand)&&act.propObj)holdProp(dt);
        if(act.mouthProp)poseMouthProp(person,act);
        return true;
    }
    function needsWater({bed,crop,planted}){
        return bed?.crop&&bed.crop===crop&&bed.planted===planted&&bed.covered&&earth.bedAt(bed.x,bed.z)===bed&&
            (!globalThis.landOwns||globalThis.landOwns(bed.x,bed.z))&&
            earth.growth(bed)<1&&!earth.waterWait(bed);
    }
    function waterReach(spot,bed){
        if(!collision)return true;
        if(collision.clearReach)return collision.clearReach(spot.x,spot.z,bed.x,bed.z);
        return collision.free(spot.x,spot.z);
    }
    function waterSpot(bed){
        const p=resident.position,dx=p.x-bed.x,dz=p.z-bed.z;
        const angle=dx||dz?Math.atan2(dx,dz):resident.rotation.y;
        // Сначала ближайшая сторона, затем соседние под углом 45°.
        for(const step of [0,1,-1,2,-2,3,-3,4]){
            const yaw=angle+step*Math.PI/4;
            const spot={x:bed.x+.75*Math.sin(yaw),z:bed.z+.75*Math.cos(yaw),yaw,pose:'stand'};
            if(waterReach(spot,bed))return spot;
        }
    }
    // Обычная остановка не продолжает обход. Только движение знает,
    // что поиск пути к этой конкретной цели дважды не удался.
    function skipBlocked(target){
        if(!target||!plan?.waterBed||plan.target!==target||currentTarget())return false;
        const next=plan.nextWater;
        plan=null;next(true);return true;
    }
    // Продолжение принадлежит только текущему действию. После «Хватит»,
    // движения или другого задания нет таймера, который снова поведёт на грядки.
    function cancelWater(){
        if(plan?.waterBed||act?.waterBed)cancel();
    }
    function water(beds){
        cancelWater();
        const queue=[...beds].map(bed=>({bed,crop:bed?.crop,planted:bed?.planted}));
        let index=0,count=0,skipped=0,failed=false;
        function nextWater(blocked=false){
            if(failed)return;
            if(blocked)skipped++;
            while(index<queue.length){
                const waterBed=queue[index++];
                if(!needsWater(waterBed))continue;
                const {bed}=waterBed,spot=waterSpot(bed);
                if(!spot){skipped++;continue;}
                return go('water',null,{spot,approach:spot,seconds:2.6,prop:'can',waterBed,nextWater,done:()=>{
                    if(!needsWater(waterBed))return;
                    if(!waterReach(spot,bed)){skipped++;return;}
                    if(!earth.water(bed.x,bed.z)){
                        failed=true;message('Не удалось сохранить полив. Повтори позже.');return;
                    }
                    count++;react('smile');
                }});
            }
            const summary=count?'💧 Полито грядок: '+count+'. ':'';
            message(skipped?summary+'Не подойти к грядкам: '+skipped+'.':summary||'Сейчас полив не нужен.');
        }
        nextWater();
    }
    // Для других модулей (цветы, деревья): подойти и сделать действие.
    function perform(kind,o){go(kind,o.item||null,o);}
    return {tap,update,pose,water,cancelWater,skipBlocked,perform,canReach,get resting(){return !!act?.targets;},wake:finish,sleepOn:item=>restOn(item,'sleep',30),menuAt:(title,opts,e)=>showMenu(title,opts,e?.clientX??innerWidth/2,e?.clientY??innerHeight/2),cancel,closeMenu,get acting(){return !!act;},get interaction(){return act?.pose||plan?.pose;},get busy(){return !!act||!!plan;}};
}
