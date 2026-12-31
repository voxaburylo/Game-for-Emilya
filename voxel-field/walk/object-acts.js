'use strict';
// Действия с мебелью, как в Симс: коснись предмета — появится меню
// («Сесть», «Поспать», «Смотреть телевизор»…). Житель подходит, садится или ложится,
// делает дело и встаёт. Любое движение (кнопки, касание земли) прерывает действие.
//
// Для других частей игры: в начале и в конце каждого действия
//   window 'walk:act' {act, item, phase:'start'|'end', seconds, completed}
// Анимации: person.play(mood). Если у жителя нет такого клипа, берём запасной.

const objectActGroups={
    sofa:['chinese_sofa','Sofa_01','sofa_02','sofa_03','painted_wooden_sofa'],
    daybed:['vintage_day_bed'],
    armchair:['chinese_armchair','ArmChair_01','GreenChair_01','mid_century_lounge_chair','modern_arm_chair_01'],
    pouf:['Ottoman_01'],
    chair:['folding_wooden_stool','SchoolChair_01','plastic_monobloc_chair_01','dining_chair_02','WoodenChair_01','bar_chair_round_01','gallinera_chair'],
    bed:['GothicBed_01','old_bed_frame'],
    table:['painted_wooden_table','WoodenTable_03','SchoolDesk_01','small_wooden_table_01','round_wooden_table_01','round_wooden_table_02','WoodenTable_02','gallinera_table'],
    tv:['Television_01'],
    shelf:['Shelf_01','wooden_bookshelf_worn','wooden_display_shelves_01'],
    stove:['electric_stove'],
    microwave:['vintage_microwave'],
    heater:['scandinavian_masonry_heater'],
    mirror:['ornate_mirror_01'],
    wardrobe:['painted_wooden_cabinet_02','vintage_cabinet_01','painted_wooden_cabinet','GothicCabinet_01','modern_wooden_cabinet','chinese_cabinet'],
    clock:['wall_clock','vintage_grandfather_clock_01'],
    fridge:['fridge_retro'],
    sink:['kitchen_sink','bath_basin'],
    toilet:['bath_toilet'],
    tub:['bath_tub'],
    shower:['shower_cabin'],
    computer:['computer_desk'],
    toys:['toy_box'],
};
// Запасные клипы, пока нет своих анимаций (их делает задача «Анимации»).
const objectActFallback={sit:'sit',tv:'sit',read:'idle',eat:'sit',computer:'sit',nap:'idle',sleep:'idle',
    cook:'idle',wash:'idle',shower:'idle',water:'idle',pick:'harvest',shake:'idle',plant:'plant',warm:'idle',mirror:'idle',play:'harvest',fridge:'idle'};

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
    person.life?.rest?.(recline);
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
    const breath=Math.sin((act.t||0)*1.49)*recline;
    const pitch=1.535*recline-.21*Math.sin(Math.PI*sit);
    bend(hips,pitch);
    bend(j.spine,.016*breath);
    j.neck.rotateY(.14*recline+.012*breath);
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

// Стул у стола: отодвинуть рукой за спинку, сесть, придвинуться вместе со стулом. Встать — обратно.
// pull: k — стул отодвинут (0…1), tuck — придвинут обратно с сидящим, x/z — куда едет, dist — насколько.
const chairStep=(x,a,b)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
// Время идёт на стул, а не на само действие: true — кадр потрачен на стул.
function advanceChair(act,dt){
    const p=act.pull;if(!p)return false;
    if(!act.leaving){
        if(p.k<1){p.k=Math.min(1,p.k+dt/.8);return true;}
        if(act.k>=1&&p.tuck<1){p.tuck=Math.min(1,p.tuck+dt/.5);return true;}
    }else{
        if(p.tuck>0){p.tuck=Math.max(0,p.tuck-dt/.45);return true;}
        if(act.k<=0&&p.k>0){p.k=Math.max(0,p.k-dt/.7);return true;}
    }
    return false;
}
const chairOffset=p=>p?p.dist*(chairStep(p.k,.3,1)-chairStep(p.tuck,0,1)):0;
// Двигаем только саму модель: место стула в сохранении и его столкновения прежние.
function placeChair(act,offset=chairOffset(act.pull)){
    const p=act.pull,o=p?.obj;if(!o)return;
    if(p.last&&!o.position.equals(p.last)){p.obj=null;return;}   // стул переставил кто-то другой
    p.home??=o.position.clone();
    const shift=new THREE.Vector3(p.x*offset,0,p.z*offset);
    if(o.parent)shift.applyQuaternion(o.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    o.position.copy(p.home).add(shift);
    if(!offset)o.position.copy(p.home);
    p.last=(p.last||new THREE.Vector3()).copy(o.position);
    if(!o.matrixAutoUpdate)o.updateMatrix();
}
// Табурет без спинки и стул, к которому подошли спереди, остаются на месте.
function chairPull(item,from,free){
    if(!item?.obj?.position||!(item.size?.y>.7))return null;
    const r=item.rot||0,x=-Math.sin(r),z=-Math.cos(r);
    const side=(from.x-item.x)*Math.cos(r)-(from.z-item.z)*Math.sin(r);
    if(Math.abs(side)<.3)return null;
    const half=(item.size.z||.5)/2;
    const dist=[.3,.2].find(d=>!free||free(item.x+x*(half+d),item.z+z*(half+d),.06));
    return dist?{obj:item.obj,x,z,dist,k:0,tuck:0,item}:null;
}

// Тело может стоять в повёрнутой комнате (гость кафе), а расчёт идёт в координатах мира.
function placeBody(body,x,y,z,yaw){
    body.position.set(x,y,z);
    const p=body.parent;
    if(p&&!p.isScene){
        p.updateWorldMatrix(true,false);p.worldToLocal(body.position);
        yaw-=Math.atan2(p.matrixWorld.elements[8],p.matrixWorld.elements[10]);
    }
    body.rotation.set(0,yaw,0,'YXZ');
}
// Рука на спинке стула, пока его двигают.
function holdChair(person,act,weight){
    const {pull:p,from}=act,{item}=p,{body,grip}=person;
    if(!grip||weight<=0)return;
    const r=item.rot||0,side=Math.sign((from.x-item.x)*Math.cos(r)-(from.z-item.z)*Math.sin(r))||1;
    const back=(item.size.z||.5)/2-.05,out=side*((item.size.x||.5)/2-.07),off=chairOffset(p);
    const v=(...a)=>new THREE.Vector3(...a);
    const goal=v(item.x+out*Math.cos(r)+p.x*(back+off),(item.y||0)+Math.min(1.02,item.size.y)-.015,item.z-out*Math.sin(r)+p.z*(back+off));
    const local=body.worldToLocal(goal.clone()),hand=local.x>0?'r':'l',sign=hand==='r'?1:-1;
    const world=body.getWorldQuaternion(new THREE.Quaternion()),dir=(...a)=>v(...a).applyQuaternion(world);
    reachForAction(person,hand,goal,v(p.x,0,p.z).multiplyScalar(local.x>0?1:-1),dir(0,-1,-.4),dir(sign*.6,-1,.4),weight);
    grip[hand].relax(.5,weight);
}

// Поворот спиной к сиденью, перенос веса назад, опускание таза.
// При прерывании возвращаемся по той же траектории с текущего кадра.
function poseChair(person,act,dt){
    const {body,joints:j}=person,{k,pull}=act;
    let {spot:s,from}=act;
    const v=(...xyz)=>new THREE.Vector3(...xyz);
    const scale=person.height/1.76;
    let grab=0;
    if(pull){
        // Стоим боком к стулу, лицом к спинке, и чуть отступаем вслед за ней.
        const off=chairOffset(pull),{item}=pull,face=chairStep(pull.k,0,.4);
        const look=Math.atan2(from.x-item.x-pull.x*.2,from.z-item.z-pull.z*.2);
        s={...s,x:s.x+pull.x*off,z:s.z+pull.z*off};
        from={...from,x:from.x+pull.x*off*.55,z:from.z+pull.z*off*.55,
            yaw:from.yaw+Math.atan2(Math.sin(look-from.yaw),Math.cos(look-from.yaw))*face};
        placeChair(act);
        grab=chairStep(pull.k,.05,.35)*(1-chairStep(k,0,.2));
    }
    const turn=THREE.MathUtils.smoothstep(k,0,.4);
    const back=THREE.MathUtils.smoothstep(k,.21,.91);
    const sit=THREE.MathUtils.smoothstep(k,.38,.94);
    const yaw=from.yaw+Math.atan2(Math.sin(s.yaw-from.yaw),Math.cos(s.yaw-from.yaw))*turn;
    // Обходим угол отодвинутого стула: сначала к его переднему краю, потом назад на сиденье.
    const bow=pull?.34*back*(1-back)*2:0;
    const at=v(from.x+(s.x-from.x)*back-(pull?.x||0)*bow,from.y,from.z+(s.z-from.z)*back-(pull?.z||0)*bow);
    placeBody(body,at.x,at.y,at.z,yaw);
    const mood='sit_'+(act.mood||act.kind);
    person.play(k<.66?'idle':k>.76&&person.has(mood)?mood:'sit',24,dt,undefined,true);
    if(!act.chair){
        const span=(a,b)=>a.getWorldPosition(v()).distanceTo(b.getWorldPosition(v()));
        const shin=span(j.shinr,j.footr),thigh=span(j.thighr,j.shinr);
        const sole=Math.min(j.footr.getWorldPosition(v()).y,j.footl.getWorldPosition(v()).y)-from.y;
        act.chair={shin,thigh,ankle:THREE.MathUtils.clamp(sole,.075*scale,.115*scale)};
    }
    if(k<.23){if(grab)holdChair(person,act,grab);return;}
    const {shin,thigh,ankle}=act.chair;
    const seat=s.y+.106*scale;
    const hip=j.hips.getWorldPosition(v());
    const plant=THREE.MathUtils.smoothstep(k,.23,.38);
    hip.y+=(THREE.MathUtils.lerp(from.y+thigh+shin+ankle-.009,seat,sit)-j.thighr.getWorldPosition(v()).y)*plant;
    j.hips.position.copy(j.hips.parent.worldToLocal(hip));
    const facing=new THREE.Quaternion().setFromAxisAngle(v(0,1,0),yaw);
    const forward=v(0,0,-1).applyQuaternion(facing);
    const right=v(1,0,0).applyQuaternion(facing);
    const lean=Math.sin(Math.PI*sit)*-.26;
    const axis=right.clone().applyQuaternion(j.spine.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    j.spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis,lean));
    const tub=act.kind==='bath';
    for(const side of ['l','r']){
        const sign=side==='l'?-1:1;
        const shoe=j['foot'+side],target=at.clone()
            .addScaledVector(forward,(thigh+sign*.022*scale)*back)
            .addScaledVector(right,sign*.128*scale);
        // У высокого стула и у детей ступни могут висеть свободно.
        target.y=Math.max(from.y+ankle,seat-shin-.078*scale);
        // В ванне ноги лежат на её дне коленями вверх, а не выходят сквозь дно и бортик.
        if(tub){
            target.addScaledVector(forward,(thigh*.72+shin*.15-thigh)*back);
            target.addScaledVector(right,-sign*.04*scale);
            target.y=s.y+.02+ankle;
        }
        const delta=target.sub(shoe.getWorldPosition(v())).multiplyScalar(plant);
        fitLimb(j['thigh'+side],j['shin'+side],shoe,delta,(tub?v(0,1,0).addScaledVector(forward,.3):forward.clone()).addScaledVector(right,sign*.12));
    }
}

// Solve the elbow in the final pose, then fade all three rotations together.
// Interpolating the wrist target alone can flip the elbow as the arm folds.
const reachForAction=(()=>{
    let upper,lower,wrist;
    return (person,side,goal,axis,approach,pole,weight,shape)=>{
        if(weight<=0)return;
        const j=person.joints,hand=person.grip[side];
        if(weight>=1)return hand.reach(goal,axis,approach,pole,1,shape);
        const a=j['upperarm'+side],b=j['lowerarm'+side],c=j['hand'+side];
        upper??=a.quaternion.clone();lower??=b.quaternion.clone();wrist??=c.quaternion.clone();
        upper.copy(a.quaternion);lower.copy(b.quaternion);wrist.copy(c.quaternion);
        hand.reach(goal,axis,approach,pole,1,shape);
        a.quaternion.slerp(upper,1-weight);
        b.quaternion.slerp(lower,1-weight);
        c.quaternion.slerp(wrist,1-weight);
    };
})();

// Hand targets use scene metres. The desk and tap coordinates are local to
// furniture-extra.js. Neither a rotated desk nor an upstairs room moves the rig.
function poseTaskHands(person,act){
    const {body,joints:j,grip}=person,{kind,k,t,item}=act;
    if(!grip||!j?.spine||!item)return;
    const seated=act.spot.pose==='sit',smooth=THREE.MathUtils.smoothstep;
    const w=smooth(k,seated?.53:.1,1);
    if(!w||!['wash','computer','sit','tv','read','cook','eat','toilet','bath'].includes(kind))return;
    const v=(...p)=>new THREE.Vector3(...p),dir=(...p)=>v(...p).applyQuaternion(body.quaternion);
    const scale=person.height/1.76;
    const pitch=angle=>{
        const right=dir(1,0,0).applyQuaternion(j.spine.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
        j.spine.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(right,angle*w));
    };
    const point=(x,y,z)=>v(x,y,z).applyAxisAngle(v(0,1,0),item.rot||0).add(v(item.x,item.y||0,item.z));
    const look=goal=>{aimWorkHead(person,goal,w*.84);person.life?.focus?.(goal);};
    if(kind==='read'){
        pitch(-.075-.012*Math.sin(t*2));
        return; // The open spread supplies its own grip and gaze points.
    }
    if(kind==='wash'||kind==='computer'){
        const wash=kind==='wash',beat=Math.sin(7*t);
        pitch(wash?-.31-.036*beat:seated?-.19:-.35);
        const at=wash?point(0,.972,.02):point(-.12,.79,.065);
        look(wash?at:point(-.12,.95,.01-.16*smooth(Math.sin(t*1.5),-.5,.4)));
        for(const side of ['l','r']){
            const sign=side==='r'?1:-1,hand=grip[side];
            const press=.5+.5*Math.sin(12*t+sign*1.4);
            const goal=wash?point(sign*.032+.019*beat,.975+sign*.012*beat,.025+sign*.035*Math.cos(7*t)):
                point(-.12+sign*.069+.016*Math.sin(t*3+sign),.814-.013*press,.066+.019*Math.cos(t*4+sign));
            const axis=wash?dir(0,1,0):dir(1,0,0);
            const approach=wash?dir(-sign,-.4,-.55):dir(0,-1,-.5);
            hand.relax(wash?.24+.08*beat:.22+.1*press,w,.2);
            reachForAction(person,side,goal,axis,approach,dir(sign*.68,-1,.4),w);
            if(!wash&&j['index2'+side])j['index2'+side].rotateX(.23*w*press);
        }
        if(act.stream){
            act.stream.visible=w>.1;
            act.stream.scale.y=.45*w;                       // от излива до дна мойки (furniture-extra.js)
            act.stream.position.copy(point(0,1.045-.225*w,-.05));
        }
        return;
    }
    if(kind==='tv'){
        const screen=act.via||item;
        pitch(.07+.028*Math.cos(t*1.6));
        look(v(screen.x,(screen.y||0)+screen.size.y*.57+.04*Math.sin(t*2.3),screen.z));
    }
    if(kind==='cook'&&act.propObj&&act.recipe){
        pitch(-.11-.024*Math.cos(t*3.7));
        look(act.propObj.position);
        if(act.blade?.visible&&act.board.visible){
            const blade=act.blade,hand=grip.r;
            const target=blade.localToWorld(v(.11,.009,0));
            reachForAction(person,'r',target,dir(1,0,0),dir(0,-1,-.35),dir(.7,-1,.25),w);
            hand.close(w,true);
            const palm=act.board.worldToLocal(hand.point(v(0,0,0)));
            blade.position.lerp(palm.sub(v(.11,.009,0)),w);
            look(blade.getWorldPosition(v(0,0,0)));
        }else if(act.recipe?.pot){
            const left=grip.l;
            left.relax(.24,w);
            reachForAction(person,'l',point(-.19,item.size.y+.085,.23),dir(1,0,0),dir(0,-1,-.4),dir(-.6,-1,.5),w);
        }
    }
    if(kind==='eat'&&act.table&&act.propObj){
        pitch(-.095);
        const edge=act.propObj.position.clone().add(dir(-.16,.046,.018));
        grip.l.relax(.17,w);
        reachForAction(person,'l',edge,dir(1,0,0),dir(0,-1,-.4),dir(-.65,-1,.4),w);
    }
    if(!seated||!['sit','tv','toilet','bath'].includes(kind))return;
    for(const side of ['l','r']){
        const sign=side==='r'?1:-1;
        const knee=j['shin'+side].getWorldPosition(v()),hip=j['thigh'+side].getWorldPosition(v());
        const goal=hip.lerp(knee,.68+.055*Math.sin(t*1.5+sign)).add(dir(.026*sign*scale,.096*scale,0));
        grip[side].relax(.21+.035*Math.sin(t*2+sign),w);
        reachForAction(person,side,goal,dir(-sign,0,0),dir(-sign*.3,-1,-.4),dir(sign*.55,-1,.75),w);
    }
}

// The bowl visits the plate and the lips, while the handle stays in the fist.
function poseTableSpoon(person,act){
    const {joints,body,grip}=person,o=act.mouthProp,step=THREE.MathUtils.smoothstep;
    const seated=act.spot.pose==='sit',w=step(act.k,seated?.56:.15,1);
    o.visible=w>.02;
    if(!o.visible)return;
    const v=(...p)=>new THREE.Vector3(...p),s=person.height/1.76;
    const cycle=Math.max(0,act.t-(seated?1.15:.72))%2.05;
    const lift=step(cycle,.15,.86)*(1-step(cycle,1.14,1.9));
    const mouth=joints.head.getWorldPosition(v()).add(v(0,-.031,.137).multiplyScalar(s)
        .applyQuaternion(joints.head.getWorldQuaternion(new THREE.Quaternion())));
    const plate=act.propObj.position.clone();plate.y+=act.order?.09:.052;
    const tip=plate.clone().lerp(mouth,lift);tip.y+=.043*Math.sin(Math.PI*lift);
    const axis=v(-.8,-.34+.6*lift,-.54).normalize().applyQuaternion(body.quaternion);
    const length=.175*s;
    const palm=tip.clone().addScaledVector(axis,-length);
    const pole=v(.8,-1,.5).applyQuaternion(body.quaternion);
    reachForAction(person,'r',palm,axis,v(0,.5,-1).applyQuaternion(body.quaternion),pole,w,.008);grip.r.close(w,.008);
    grip.r.point(o.position);
    const toward=tip.sub(o.position);
    const span=THREE.MathUtils.clamp(toward.length(),length*.91,length*1.09);
    o.quaternion.setFromUnitVectors(v(0,0,-1),toward.normalize());
    o.scale.set(s,s,span/.175).multiplyScalar(step(w,0,.32));
    o.userData.food.visible=cycle<1.02;
    if(lift<.5)person.life?.focus?.(plate);
}

// Кусочек еды или стакан движется с ладонью. Точка у губ задана
// относительно головы, а не пола, и следует за наклоном и ростом.
function poseMouthProp(person,act){
    if(act.mouthProp.name==='spoon')return poseTableSpoon(person,act);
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
    // Широкий стакан или кусочек еды требует вынести центр хвата за ладонь.
    const radius=(drink?.036:.040)*scale;
    grip.r.reach(target,axis,approach,v(.55,-1,.3).applyQuaternion(body.quaternion),weight,radius);
    grip.r.close(weight,radius);
    // В клипе еды свободная рука застывает с расставленными пальцами.
    // При перекусе стоя слегка сгибаем их в такт движению второй руки.
    if(!drink&&!seated)grip.l.relax(.23+.05*sip,.9*weight,.17+.03*sip);
    grip.r.point(o.position);
    if(sip<.72)person.life?.focus?.(o.position);
}

// Anchor props to the shoulder line so these targets follow both sitting
// and standing poses. All points below are in metres, relative to the prop.
function poseResidentProp(actor,o,kind,weight,pour=0,time=0){
    const {body,joints,grip}=actor;
    if(!grip||weight<=0)return;
    const v=(x,y,z)=>new THREE.Vector3(x,y,z);
    const world=body.getWorldQuaternion(new THREE.Quaternion());
    const right=joints.upperarmr.getWorldPosition(v());
    if(kind==='book'){
        const open=o.userData.page,scale=actor.height/1.76;
        if(open){
            const phase=time%5.3;
            open.visible=phase>4.45;
            open.rotation.y=-.23-2.68*THREE.MathUtils.smoothstep(phase,4.45,5.3);
            o.scale.setScalar(scale*THREE.MathUtils.smoothstep(weight,.05,.68));
        }
        o.position.copy(right).lerp(joints.upperarml.getWorldPosition(v()),.5)
            .add((open?v(0,-.094-.14*(1-weight)+.009*Math.sin(time*2),-.334).multiplyScalar(scale):v(0,-.19,-.325)).applyQuaternion(world));
        o.quaternion.copy(world);o.rotateX(-.79+.028*Math.sin(time*1.7));
        if(open)aimWorkHead(actor,o.localToWorld(v(.065*Math.sin(time*2),.03,0)),weight*.85);
        const axis=v(0,1,0).applyQuaternion(o.quaternion);
        for(const side of ['r','l']){
            const sign=side==='r'?1:-1;
            const target=o.localToWorld(open?v(.129*sign,-.039,.012):v(.076*sign,-.04,0));
            const approach=v(-sign,0,0).applyQuaternion(o.quaternion);
            reachForAction(actor,side,target,axis,approach,v(.5*sign,-1,.2).applyQuaternion(world),weight,'book');
            grip[side].close(weight,'book');
        }
        return;
    }
    if(kind==='can'){
        // Both can models have their origin on the handle. Aim at the bed
        // from the right side of the body, rotating around the closed palm.
        // A short reach leaves little spare travel for sweeping the spout.
        const sway=pour*THREE.MathUtils.smoothstep(actor.height,1.52,1.74);
        o.quaternion.copy(world);o.rotateY(Math.PI+.32+.043*sway*Math.sin(time*3));o.rotateX(.93*pour);
        const scale=actor.height/1.76;
        const target=body.localToWorld(v(.16*scale,(1.145+.032*pour+.009*sway*Math.sin(time*3.5))*scale,-Math.max(.215,.235*scale)));
        const axis=v(0,1,0).applyQuaternion(o.quaternion);
        const approach=v(.25,0,1).applyQuaternion(o.quaternion);
        // Длина рук разная. Если локоть уже разогнут, подаём всю лейку
        // к поддерживающей руке до расчёта хвата на задней ручке.
        const support=v(-1,0,.24).applyQuaternion(o.quaternion);
        const rim=v(.081,.064,.14).multiply(o.scale).applyQuaternion(o.quaternion);
        const brace=rim.clone().add(target);
        target.add(grip.l.assist(brace,axis,support,v()));
        reachForAction(actor,'r',target,axis,approach,v(.6,-1,.6).applyQuaternion(world),weight);
        grip.r.close(weight,true);
        grip.r.point(o.position);
        brace.copy(o.position).add(rim);
        reachForAction(actor,'l',brace,axis,support,v(-.55,-1,.16).applyQuaternion(world),weight);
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

// A temporary swimming outfit for the shower and bath. Build it once in the
// character's bind pose. The saved look, inventory and shared GLBs stay intact.
const bathingOutfit=(()=>{
    const kits=new WeakMap();
    function make(actor){
        const {body,joints,model}=actor,child=model==='elina'||model==='girl',v=(...a)=>new THREE.Vector3(...a);
        const meshes=[];
        body.traverse(o=>{if(o.isSkinnedMesh&&o.skeleton.bones.includes(joints.hips))meshes.push(o);});
        const source=meshes[0];
        if(!source)return;
        const sk=source.skeleton,inv=source.bindMatrix.clone().invert();
        const bone=k=>sk.bones.indexOf(joints[k]);
        const pos=k=>v().setFromMatrixPosition(sk.boneInverses[bone(k)].clone().invert()).applyMatrix4(inv);
        const neck=pos('neck'),hips=pos('hips'),chest=pos('chest'),shoulder=pos('upperarml');
        const unit=neck.y/1.53,width=shoulder.x;
        const positions=[],indices=[],colors=[],bones=[],weights=[];
        const navy=0x134368,sea=0x078f9b,ice=0x9aeae1,sun=0xffb849,skin=new THREE.Color(model==='mark'?0x704531:child?0xffcfb8:0xe4ad90);
        const gain=source.material.userData.u?.uSkinGain?.value;
        if(gain)skin.multiply(new THREE.Color(gain.x,gain.y,gain.z));
        // Loft successive elliptical cross sections, interpolating the
        // adjacent joint weights over the elbows, knees, waist and shoulders.
        function tube(rows,n=20){
            let last;
            for(const [row,[center,rx,rz,color,a,b=a,w=0]] of rows.entries()){
                const start=positions.length/3,c=new THREE.Color(color);
                // Cross sections follow the bind-pose arm, even at the
                // elbow where a horizontal section would flatten the wrist.
                const up=v(0,1,0),arm=/arm/.test(a);
                const tilt=arm?new THREE.Quaternion().setFromUnitVectors(up,
                    rows[Math.max(0,row-1)][0].clone().sub(rows[Math.min(rows.length-1,row+1)][0]).normalize()):null;
                for(let i=0;i<n;i++){
                    const theta=i*Math.PI*2/n;
                    const point=v(rx*Math.cos(theta),0,rz*Math.sin(theta));
                    if(tilt)point.applyQuaternion(tilt);
                    positions.push(point.x+center.x,point.y+center.y,point.z+center.z);
                    colors.push(c.r,c.g,c.b);
                    bones.push(bone(a),bone(b),0,0);weights.push(1-w,w,0,0);
                    if(last!==undefined){
                        const j=(i+1)%n;
                        indices.push(last+i,last+j,start+i,last+j,start+j,start+i);
                    }
                }
                last=start;
            }
        }
        const chestAt=t=>hips.clone().lerp(chest,t);
        const collar=t=>chest.clone().lerp(neck,t);
        const ring=(p,x,z,...rest)=>[p,x*width,z*width,...rest];
        tube([
            ring(collar(1.09),.34,.35,navy,'neck'),
            ring(collar(.96),.37,.37,ice,'neck','chest',.65),
            ring(collar(.85),.91,.54,sea,'chest'),
            ring(collar(.54),1.16,.62,sea,'chest'),
            ring(collar(.24),1.07,.68,sea,'chest'),
            ring(chest,1.02,.74,ice,'chest'),
            ring(chestAt(.94),1,.74,ice,'chest','spine',.1),
            ring(chestAt(.90),.98,.73,sea,'chest','spine',.18),
            ring(chestAt(.58),.85,.64,sea,'spine'),
            ring(chestAt(.29),.92,.64,sea,'spine','hips',.69),
            ring(chestAt(.22),1.02,.71,navy,'hips'),
            ring(chestAt(.17),1.06,.73,sun,'hips'),
            ring(chestAt(.13),1.07,.74,sun,'hips'),
            ring(hips,1.08,.74,navy,'hips'),
            ring(chestAt(-.16),1.01,.62,navy,'hips'),
            ring(chestAt(-.25),.55,.38,navy,'hips'),
            ring(chestAt(-.26),0,0,navy,'hips')
        ],32);
        for(const s of ['l','r']){
            function limb(a,b,c,profile){
                const p=pos(a+s),q=pos(b+s),r=pos(c+s);
                tube(profile.map(([t,x,z,color])=>{
                    const mid=t<=1?p.clone().lerp(q,t):q.clone().lerp(r,t-1);
                    const first=t<1.5;
                    return [mid,x*unit,z*unit,color,(first?a:b)+s,(first?b:c)+s,
                        THREE.MathUtils.smoothstep(t,first?.75:1.78,first?1.25:2.11)];
                }));
            }
            limb('thigh','shin','foot',[
                [model==='resident'?.13:-.035,.063,.068,navy],[model==='resident'?.195:.08,.095,.108,navy],[.24,.105,.118,navy],[.53,.092,.099,navy],
                [.58,.09,.096,sea],[.64,.086,.092,ice],[.65,.073,.078,skin],[.88,.059,.068,skin],
                [1,.055,.062,skin],[1.13,.054,.058,skin],[1.34,.059,.065,skin],
                [1.62,.047,.051,skin],[1.94,.033,.037,skin],[2.04,.033,.036,skin]]);
            limb('upperarm','lowerarm','hand',[
                [-.24,.022,.027,sea],[-.12,.071,.069,sea],[.04,.082,.078,sea],[.28,.071,.067,sea],
                [.46,.062,.061,navy],[.51,.061,.059,ice],[.52,.05,.049,skin],
                [.82,.043,.043,skin],[1,.042,.042,skin],[1.2,.044,.044,skin],
                [1.68,.034,.034,skin],[2.04,.029,.027,skin]]);
            const ankle=pos('foot'+s);
            // Flexible pool shoes, fitted to the bind-pose sole height.
            tube([[1.26,0,.034,.05,sea],[.83,.035,.049,.088,sea],[.54,.057,.054,.123,navy],
                [.17,.057,.056,.124,navy],[.05,.057,.055,.123,ice],[0,.057,0,0,ice]].map(
                ([y,z,x,r,color])=>[v(ankle.x,y*ankle.y,ankle.z+z*unit),x*unit,r*unit,color,'foot'+s]));
        }
        const g=new THREE.BufferGeometry();
        g.setIndex(indices);
        g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
        g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
        g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
        g.computeVertexNormals();
        function bind(src,geometry,material){
            const mesh=new THREE.SkinnedMesh(geometry,material);
            mesh.position.copy(src.position);mesh.quaternion.copy(src.quaternion);mesh.scale.copy(src.scale);
            mesh.bind(src.skeleton,src.bindMatrix);
            mesh.castShadow=true;mesh.frustumCulled=false;mesh.visible=false;
            return mesh;
        }
        const suit=bind(source,g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.67,side:THREE.DoubleSide}));
        suit.name='swim-kit';
        const extras=[[source,suit]],hide=[];
        for(const mesh of meshes){
            const geo=mesh.geometry,attr=geo.attributes,uv=attr.uv;
            const face=child?mesh.name.includes('Portrait')||/Honey silk|Fine hair/.test(mesh.material.name):
                !mesh.name.startsWith('worn-')&&uv&&uv.getY(0)>=.5&&attr.position.getY(0)>hips.y;
            if(face)continue;
            hide.push(mesh);
            if(mesh.name.startsWith('worn-')||!uv)continue;
            const bodyPart=child?mesh.material.name==='Porcelain':uv.getX(0)<.5&&uv.getY(0)<.5;
            if(!bodyPart)continue;
            // Keep the original face, expressions and articulated fingers.
            // Use a separate index so the LOD system still owns the original.
            const keep=[],p=attr.position,idx=geo.index;
            const posWrist=pos('handl').x-.011*unit;
            const visible=i=>Math.abs(p.getX(i))>posWrist||
                p.getY(i)>neck.y+.027*unit||p.getY(i)>neck.y-.027*unit&&Math.abs(p.getX(i))<.068*unit;
            const end=Math.min(idx?.count??p.count,geo.drawRange.start+geo.drawRange.count);
            for(let k=geo.drawRange.start;k+2<end;k+=3){
                const a=idx?idx.getX(k):k,b=idx?idx.getX(k+1):k+1,c=idx?idx.getX(k+2):k+2;
                if(visible(a)&&visible(b)&&visible(c))keep.push(a,b,c);
            }
            if(!keep.length)continue;
            const part=new THREE.BufferGeometry();
            part.attributes={...attr};part.morphAttributes=geo.morphAttributes;
            part.morphTargetsRelative=geo.morphTargetsRelative;part.setIndex(keep);
            const m=bind(mesh,part,mesh.material);
            m.morphTargetInfluences=mesh.morphTargetInfluences;
            extras.push([mesh,m]);
        }
        body.traverse(o=>{
            if(o.name==='satchel-pouch')hide.push(o.parent);
            if(o.userData.removeForBath)hide.push(o);
        });
        for(const [src,m] of extras)src.parent.add(m);
        let hidden=[];
        return on=>{
            if(on===suit.visible)return;
            if(on){
                hidden=hide.filter(m=>m.visible);
                for(const m of hidden)m.visible=false;
            }else for(const m of hidden)m.visible=true;
            for(const [,m] of extras)m.visible=on;
        };
    }
    return (actor,on)=>{
        if(!actor?.joints?.hips)return;
        if(on&&!kits.has(actor))kits.set(actor,make(actor));
        kits.get(actor)?.(on);
    };
})();

function createObjectActs(THREE,{scene,furniture,collision,earth,person,resident,camera,walkTo,currentTarget,message,react,hero,garden,apartmentItems=()=>null,inTransit=()=>false,blocked=()=>false,occupant=()=>""}){
    const groupOf=id=>Object.keys(objectActGroups).find(g=>objectActGroups[g].includes(id));
    const seatGroups=['sofa','daybed','armchair','pouf','chair'];
    // Стул занят и тогда, когда на нём сидит гость кафе (venue-kitchen.js).
    const peer=occupant;occupant=seat=>peer(seat)||seat.guest||'';
    let menu=null,menuItem=null,plan=null,act=null,tvOn=new Set(),lastPlay=null;
    const down=new THREE.Raycaster(),tmp=new THREE.Vector3();
    const front=item=>({x:Math.sin(item.rot||0),z:Math.cos(item.rot||0)});
    const side=item=>({x:Math.cos(item.rot||0),z:-Math.sin(item.rot||0)});
    const depthOf=item=>{const t=Math.abs(Math.sin(item.rot||0))>.5;return t?item.size.x:item.size.z;};
    const widthOf=item=>{const t=Math.abs(Math.sin(item.rot||0))>.5;return t?item.size.z:item.size.x;};
    // Model is wrapped centred, so in its own frame size.x is width and size.z is depth.
    const localDepth=item=>item.size?.z||.8,localWidth=item=>item.size?.x||.8;
    const items=()=>(apartmentItems()||furniture.items||[]).filter(o=>o.obj?.visible&&(!o.present||o.present()));
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

    // Перед переходом от маршрута к позе проверяем все предметы,
    // участвующие в действии. Между стулом и столом тоже может быть стена.
    const clear=(from,to,targets)=>!collision?.clearInteraction||collision.clearInteraction(from.x,from.z,to.x,to.z,targets);
    const available=o=>o.obj?.visible&&(o.present?o.present():furniture.items.includes(o));
    const sameFloor=(a,b)=>Math.abs((a.y??0)-(b.y??0))<1.8;
    function canReach(item){
        const live=items().find(o=>o.id===item.id&&o.obj?.visible&&dist(o,item)<.01&&
            (item.y==null||Math.abs((o.y||0)-item.y)<.01));
        const p=resident.position;
        return !!live&&dist(p,live)<1.6&&sameFloor(p,live)&&clear(p,live,[live]);
    }
    function validHouse(task){
        return (!task.chairItem||!occupant(task.chairItem))&&task.targets.every(({o,x,z,y,rot})=>available(o)&&sameFloor(o,task.item)&&x===o.x&&z===o.z&&y===o.y&&rot===o.rot);
    }
    function safePath(task,approach){
        const targets=task.targets.map(t=>t.o);
        return clear(approach,task.spot,targets)&&targets.every(o=>clear(task.spot,o,targets));
    }
    function homePlan(task){
        const {item,seat,via,spot}=task;
        task.targets=[...new Set([item,seat,via].filter(Boolean))].map(o=>({o,x:o.x,z:o.z,y:o.y,rot:o.rot}));
        if(spot.pose==='sit'&&groupOf((seat||item).id)==='chair')task.chairItem=seat||item;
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
        // Other poses keep their preferred front approach, including the bed.
        task.choices=choices;
        if(!task.chairItem&&(!collision?.free||collision.free(choices[0].x,choices[0].z))&&safePath(task,choices[0]))return true;
        const free=chooseSide(task);
        if(!free)return false;
        task.approach=free;
        return true;
    }
    function chooseSide(task,skip){
        const p=resident.position;
        return task.choices.filter(q=>q!==skip&&(!collision?.free||collision.free(q.x,q.z))&&safePath(task,q))
            .sort((a,b)=>dist(a,p)-dist(b,p))[0];
    }
    // Высота верха предмета в точке (x,z): луч сверху вниз.
    function topAt(item,x,z){
        item.obj.updateWorldMatrix(true,true);
        // Луч мог попасть в щель между планками садового стула: пробуем чуть рядом.
        for(const [a,b] of [[0,0],[.03,0],[-.03,0],[0,.03],[0,-.03]]){
            down.set(new THREE.Vector3(x+a,(item.y||0)+3,z+b),new THREE.Vector3(0,-1,0));
            const hit=down.intersectObject(item.obj,true)[0];
            if(hit)return hit.point.y;
        }
        // Во дворе вещь стоит по земле, а не ровно на item.y (yard-ground.js).
        return (item.obj.userData?.yard?item.obj.position.y:item.y||0)+Math.min(.5,item.size.y*.5);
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
    // С какой стороны лечь или присесть: ближайший свободный длинный край.
    function restSide(item){
        if(!item.obj?.visible)return null;
        const bed=groupOf(item.id)==='bed',f=front(item),s=side(item);
        const vector=d=>new THREE.Vector3(d.x,0,d.z);
        const foot=vector(bed?f:s),across=vector(bed?s:f);
        if(item.id==='vintage_day_bed')foot.negate();   // подушка з іншого боку: голова на ній, а не ноги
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
        if(!choice){message('Оставьте свободный проход к спальному месту');return null;}
        const {edge,out,approach}=choice;
        item.obj.updateWorldMatrix(true,true);
        const height=topAt(item,centre.x,centre.z);
        const seatHeight=THREE.MathUtils.clamp(topAt(item,edge.x,edge.z),height-.04,height+.04);
        return {edge,centre,out,foot,height,seatHeight,width,length,approach};
    }
    function restOn(item,kind,seconds){
        const side=restSide(item);if(!side)return false;
        const {approach,...rest}=side,{centre,height}=rest;
        go(kind,item,{spot:{pose:'lie',x:centre.x,z:centre.z,y:height},approach,seconds,rest});
        return true;
    }
    // Ближайшее сиденье возле точки (например, диван напротив телевизора).
    function nearestSeat(p,limit,facing,freeOnly=false){
        let best=null,bd=limit;
        for(const it of items()){
            if(!seatGroups.includes(groupOf(it.id))||freeOnly&&occupant(it))continue;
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
        return earth.snack();
    }
    const kitchenReady=item=>available(item)&&globalThis.Appliances?.canCook?.(item)!==false;
    // The ordinary action owns the clock, cancellation, queue and inventory commit.
    // A tap permits one segment of the existing animation, never a second purchase.
    function kitchenStep(a){
        const labels=['Взяти продукти','Нарізати','Додати','Перемішати','Подати'];
        const art=['kitchen-board','kitchen-knife',a.recipe.cold?'kitchen-bowl':a.recipe.pot?'kitchen-pot':'kitchen-pan','kitchen-whisk','kitchen-meal'];
        const button=a.stepButton=document.createElement('button');
        button.type='button';button.className='kitchen-step';
        const icon=document.createElement('b'),title=document.createElement('strong');
        button.append(icon,title);status.append(button);
        a.refresh=()=>{
            button.disabled=a.t<a.until;
            icon.dataset.art=art[a.stage];
            title.textContent=labels[a.stage]+' '+(a.stage+1)+'/5';
        };
        button.onclick=e=>{
            e.stopPropagation();
            if(act!==a||a.leaving||a.t<a.until||a.stage>=5)return;
            a.stage++;
            a.until=a.stage===5?a.seconds:a.seconds*a.stage/5;
            button.disabled=true;
            if(a.stage===5)button.hidden=true;
        };
        a.until=a.t=a.stage*a.seconds/5;
        a.refresh();
    }
    function ingredientTray(T,recipe){
        const tray=new T.Group();
        const colors={egg:0xedd2aa,tomato:0xda3919,carrot:0xe37217,lettuce:0x84aa34,cucumber:0x426928,
            cabbage:0xa9c968,beet:0x86192c,apple:0xd24824,pear:0xb5c04c,bilberry:0x43315f,wheat:0xe8c27f};
        const base=new T.Mesh(new T.CylinderGeometry(.146,.12,.022,32),new T.MeshStandardMaterial({color:0xfff5db}));
        tray.add(base);
        const keys=Object.keys(recipe.ingredients);
        keys.forEach((key,i)=>{
            const piece=new T.Mesh(new T.SphereGeometry(.043,16,12),new T.MeshStandardMaterial({color:colors[key]??recipe.color}));
            piece.position.set((i-(keys.length-1)/2)*.08,.047,0);
            if(recipe.fish||key==='perch'||key==='cucumber'||key==='carrot')piece.scale.set(.72,.7,2.25);
            if(key==='egg')piece.scale.set(.72,1,.72);
            tray.add(piece);
        });
        return tray;
    }
    function prepBoard(a){
        const board=a.board=new THREE.Group(),pan=a.propObj;
        const part=(geometry,color,x,y,z)=>{
            const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color}));
            mesh.position.set(x,y,z);board.add(mesh);return mesh;
        };
        part(new THREE.BoxGeometry(.235,.015,.28),0xc78a48,0,.012,0);
        a.slices=[];
        const slice=new THREE.CylinderGeometry(.03,.03,.022,14);
        for(let i=0;i<6;i++){
            const p=part(slice,a.recipe.color,0,.05,(i-2.5)*.022);
            p.rotation.x=Math.PI/2;a.slices.push(p);
        }
        a.blade=part(new THREE.BoxGeometry(.14,.04,.004),0xaeb9bc,0,.1,0);
        const handle=part(new THREE.BoxGeometry(.084,.024,.019),0x673c21,.11,.009,0);
        a.blade.add(handle);
        board.position.copy(pan.position);board.rotation.copy(pan.rotation);board.translateX(-.25);
        resident.parent.add(board);
    }
    function prepFrame(a){
        const t=a.t*5/a.seconds;
        if(a.t>=a.until&&a.stage<5&&a.stepButton.disabled)a.refresh();
        if(!a.board)return;
        const pan=a.propObj;
        const u=THREE.MathUtils.clamp(t-2,0,1);
        a.board.visible=t>=1&&t<3;
        a.blade.visible=t<2;
        a.blade.position.set(0,.104+.04*Math.cos(t*12*Math.PI),.13*(t-1.5));
        a.slices.forEach((p,i)=>{
            p.position.set(.25*u,.05+Math.sin(u*Math.PI)*.21+u*(pan.userData.h-.05),
                (i-2.5)*(.022+.01*Math.min(1,t-1)));
        });
        for(const child of pan.children)child.visible=child===pan.userData.spoon?t>=3:!child.userData.ingredient||u>=.95;
    }
    // Рыбу готовят на плите, а не в рюкзаке. Плита рядом — открываем рецепты этой рыбы,
    // далеко — ведём к ней стрелками, нет плиты — показываем её на полке магазина.
    const cookers=()=>(furniture?.items||[]).filter(o=>['stove','microwave'].includes(groupOf(o.id)));
    function cookPlace(){
        const p=resident.position,far=o=>dist(o,p)+(sameFloor(p,o)?0:20)+(kitchenReady(o)?0:40);
        return cookers().sort((a,b)=>far(a)-far(b))[0]||null;
    }
    function cookHelp(food){
        const p=resident.position,near=items().filter(o=>['stove','microwave'].includes(groupOf(o.id))&&dist(o,p)<8&&sameFloor(p,o));
        near.sort((a,b)=>Number(kitchenReady(b))-Number(kitchenReady(a))||dist(a,p)-dist(b,p));
        if(near[0]){kitchen(near[0],innerWidth/2,innerHeight/2,food);return 'open';}
        if(cookPlace()){dispatchEvent(new CustomEvent('quest-guide',{detail:{count:'cooked'}}));return 'guide';}
        globalThis.buildMenu?.shelf('kitchen','electric_stove');return 'shop';
    }
    function repairRow(item){
        const A=globalThis.Appliances,price=A.repairCost();
        return {label:'Починить'+(price?' · ₵\u00a0'+price:''),icon:'🔧',shot:'../ui/toys/tools.webp',fn:()=>schedule('Починить',()=>
            go('switch',item,{spot:faceSpot(standSpot(item),item),approach:standIn(item),seconds:2,label:'Чинит',done:()=>{A.fix(item);}}),item)};
    }
    function kitchen(item,x=innerWidth/2,y=innerHeight/2,food=null){
        if(!['stove','microwave'].includes(groupOf(item.id)))return;
        if(!kitchenReady(item)){
            // Сломана: вместо слов — круг с картинкой плиты и гаечным ключом, касание чинит.
            globalThis.GameAudio?.cue?.('error');
            if(available(item)&&globalThis.Appliances?.broken?.(item))card(item.name,item.id,[repairRow(item)],x,y,{item});
            else message('Проверь прибор и почини его перед готовкой.');
            return;
        }
        const microwave=groupOf(item.id)==='microwave';
        const dishes=Object.entries(kitchenRecipes).filter(([,recipe])=>!food||recipe.ingredients[food]).map(([id,recipe])=>{
            const seconds=microwave?Math.ceil(recipe.seconds*.65):recipe.seconds;
            const locked=(recipe.level||1)>(globalThis.Skills?.level?.('cooking')??1);
            const parts=Object.entries(recipe.ingredients).map(([key,n])=>foodStock[key].name+' '+earth.quantity(key)+'/'+n);
            return {label:recipe.name,dish:id,recipe,locked,art:recipe.art,detail:parts.join(' · '),seconds,disabled:locked||!earth.canCook(id)&&!occupied()&&!pending.length,
                fn:()=>schedule(recipe.name,()=>{
                    if(!earth.canCook(id)){globalThis.GameAudio?.cue?.('error');message('Бракує продуктів.');return;}
                    const fridge=microwave?null:nearestOf('fridge',item,8);
                    const start=()=>{
                        if(!kitchenReady(item)||!earth.canCook(id))return message('Перевір продукти й плиту');
                        const spot=faceSpot(standSpot(item,microwave?.42:.23),item);
                        go('cook',item,{spot,approach:standIn(item,.48),seconds,recipe,stage:fridge?1:0,prop:microwave?null:'pan',
                            done:()=>{
                            if(!kitchenReady(item)||!earth.cook(id,hero())){
                                globalThis.GameAudio?.cue?.('error');
                                message('Перевір продукти й плиту.');return;
                            }
                            globalThis.GameAudio?.cue?.('item');
                            globalThis.Appliances?.cooked?.(item);
                            if(nearestOf('table',item,12))act.dinner=id;
                            else walkNotice(recipe.name,'У рюкзаку');
                            react('smile');
                        }});
                    };
                    if(fridge)visitFridge(fridge,false,start,recipe);else start();
                },item)};
        });
        dishes.sort((a,b)=>Number(a.recipe.fish||a.dish==='jamCooked')-Number(b.recipe.fish||b.dish==='jamCooked')||Number(a.locked)-Number(b.locked)||Number(a.disabled)-Number(b.disabled));

        showMenu('📖 Рецепти · ⭐ '+(globalThis.Skills?.level?.('cooking')??1),dishes,x,y);
        menuItem=item;
        const close=document.createElement('button');
        close.type='button';close.textContent='×';close.setAttribute('aria-label','Закрити рецепти');
        close.onclick=closeMenu;menu.querySelector('h3').append(close);
        menu.classList.add('recipes');
    }
    // ---------- что можно сделать с предметом ----------
    function options(item){
        const g=groupOf(item.id),out=[];
        const add=(label,icon,fn,immediate=false)=>out.push({label,icon,fn:immediate?fn:()=>schedule(label,fn,item)});
        if(g==='sofa'||g==='daybed'||g==='armchair'||g==='pouf'||g==='chair'){
            add('Сесть','🪑',()=>go('sit',item,{spot:seatSpot(item),approach:standIn(item),seconds:0}));
            if(g==='daybed')add('Поспати','🛏',()=>restOn(item,'sleep',30));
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
            // Садимся сбоку, как перед сном: в ногах у кровати часто высокая спинка.
            add('Сесть на край','🪑',()=>{const side=restSide(item);if(!side)return;const {out,edge,approach,seatHeight}=side;
                go('sit',item,{spot:{x:edge.x,z:edge.z,y:seatHeight,yaw:Math.atan2(out.x,out.z)+Math.PI,pose:'sit'},approach,seconds:0});});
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
            const A=globalThis.Appliances;
            if(A?.broken?.(item))out.push(repairRow(item));
            else{
                add('Выбрать рецепт','🍳',()=>kitchen(item),true);
                if(A?.worn?.(item))out.push(repairRow(item));
            }
        }
        if(g==='fridge'){
            add('Перекусить','🥪',()=>visitFridge(item,true));
            add('Заглянуть внутрь','🧊',()=>visitFridge(item,false));
        }
        if(g==='table')add('Поесть','🍽',()=>{const chair=nearestSeat(item,1.6,item);eat(chair,item);});
        if(g==='toilet')add('Сходить в туалет','🚽',()=>{
            // Высота кольца, а не воды в центре чаши или верхушки бачка.
            const f=front(item),spot={x:item.x+.10*f.x,z:item.z+.10*f.z,y:(item.y||0)+.43,
                yaw:(item.rot||0)+Math.PI,pose:'sit'};
            // Раковина рядом — после туалета герой идёт и моет руки, а не только обещает.
            go('toilet',item,{spot,approach:standIn(item,.5),seconds:5,mood:'sit',done:()=>{
                const sink=nearestOf('sink',item,8);
                if(sink)options(sink).find(o=>o.icon==='🧼')?.fn();
            }});
        });
        if(g==='tub')add('Принять ванну','🛁',()=>go('bath',item,{
            // Спиной к бортику: на дне ванны хватает места ногам.
            spot:{x:item.x+.33*Math.cos(item.rot||0),z:item.z-.33*Math.sin(item.rot||0),y:(item.y||0)+.12,yaw:(item.rot||0)+Math.PI/2,pose:'sit'},
            approach:standIn(item,.5),seconds:10,mood:'sit'}));
        if(g==='sink'){
            add('Помыть руки','🧼',()=>go('wash',item,{spot:faceSpot(standSpot(item,.20),item),approach:standIn(item,.5),seconds:5}));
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
        if(g==='wardrobe'||g==='mirror')add('Переодеться','👗',()=>go('mirror',item,{spot:faceSpot(standSpot(item,.52),item),approach:standIn(item,.6),seconds:g==='wardrobe'?4.7:1.5,
            done:()=>{if(typeof globalThis.openWardrobe==='function')globalThis.openWardrobe();}}));
        if(g==='mirror')add('Посмотреться','🪞',()=>go('mirror',item,{spot:faceSpot(standSpot(item,.6),item),approach:standIn(item,.7),seconds:4,
            done:()=>react('smile')}));
        // Строки от других частей игры (например, кормушка для зверей — wild-feeder.js).
        const extra=globalThis.objectActExtras?.[item.id];
        if(extra)out.push(...extra(item));
        if(g==='clock')add('Сколько времени?','🕰',()=>{const d=new Date();message('Сейчас '+d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));});
        // В чужом доме (не свой участок и не участок друга) — только то, что можно в гостях:
        // посидеть, посмотреть ТВ, почитать, помыть руки, попить воды, погреться, туалет.
        // Спать, есть из холодильника, готовить, мыться, переодеваться и работать нельзя.
        if(houseAccess(item)==='stranger')return out.filter(o=>guestActs.has(o.label));
        return out;
    }
    const guestActs=new Set(['Сесть','Сесть на край','Смотреть телевизор','Почитать книгу','Помыть руки','Попить воды',
        'Погреться у печи','Сходить в туалет','Посмотреться','Сколько времени?','Поиграть с игрушками']);
    // 'mine' — свой участок или вне участков, 'friend' — участок друга, 'stranger' — чужой.
    function houseAccess(item){
        const H=globalThis.Homestead,x=Math.round(item.x),z=Math.round(item.z);
        const l=H?.lots?.find(l=>x>=l.x0&&x<=l.x1&&z>=l.z0&&z<=l.z1);
        if(!l||H.mine.has(l.id))return 'mine';
        const who=H.ownerOf(l.id);
        if(!who)return 'mine';
        return globalThis.walkFriendIds?.()?.has(who.uid)?'friend':'stranger';
    }
    function watch(tv,seat){
        if(!tv.obj.visible)return;
        if(seat)go('tv',seat,{via:tv,spot:faceSpot(seatSpot(seat),tv),approach:standIn(seat),seconds:25});
        else{const s=standSpot(tv,1.6);go('tv',tv,{spot:faceSpot(s,tv),approach:s,seconds:20,mood:'idle'});}
    }
    // The door and handle are named nodes, so each cloned appliance moves independently.
    function visitFridge(item,snack,after,ingredients){
        const food=snack&&foodToEat();
        if(snack&&!food){message('В холодильнике нет готовой еды.');cookHelp();return;}
        if(snack&&earth.satiety(hero())>=100)return message('Житель сыт.');
        const approach=standIn(item,.53),r=side(item);
        approach.x+=r.x*.32;approach.z+=r.z*.32;
        const spot=faceSpot({...approach,pose:'stand'},item);
        go('fridge',item,{spot,approach,seconds:4.7,food,after,ingredients,blocked:!snack&&after?after:null,
            done:()=>{if(!snack&&!after)message(foodToEat()?'Есть чем перекусить.':'Готовой еды нет.');}});
    }
    function serveSnack(item,food,dinner=false){
        if(!earth.quantity(food)||earth.satiety(hero())>=100)return message('Перекус отменён.');
        // Сначала стол, за которым есть куда сесть, а не ближайшая тумбочка или журнальный столик.
        const table=items().filter(o=>groupOf(o.id)==='table'&&dist(o,item)<12&&sameFloor(o,item)&&clear(item,o,[item,o])&&nearestSeat(o,1.6,o,true))
            .sort((a,b)=>dist(a,item)-dist(b,item))[0]||nearestOf('table',item,12);
        const done=()=>eatNow(food);
        if(!table){
            const spot=faceSpot({x:resident.position.x,z:resident.position.z,pose:"stand"},item);
            go('eat',item,{spot,approach:spot,seconds:5,done});return;
        }
        const seat=nearestSeat(table,1.6,table,true);
        const target=seat||table;
        const spot=faceSpot(seat?seatSpot(seat):standSpot(table,.4),table);
        go('eat',target,{via:table,table,spot,approach:standIn(target,.45),seconds:8,prop:'plate',done});
        if(plan){
            plan.dinnerId=dinner?food:null;
            plan.carry=kitchenRecipes[food]?homePlate(THREE,food,kitchenRecipes[food]):makeProp('plate');resident.parent.add(plan.carry);
            plan.carry.name='snack-tray';
            status.querySelector('span').textContent='Несёт еду к столу';
        }
    }
    function releasePlate(o){
        if(!o)return;
        o.removeFromParent();
        o.traverse(m=>{if(m.isMesh){m.geometry.dispose();m.material.dispose();}});
    }
    function holdTray(o,weight=1,source=null){
        const q=resident.quaternion;
        const at=new THREE.Vector3(.14,person.height*.61,-.37).applyQuaternion(q).add(resident.position);
        if(source)at.lerp(source,1-weight);
        o.position.copy(at);
        const hand=person.grip?.l;
        if(!hand)return;
        const axis=new THREE.Vector3(1,0,0).applyQuaternion(q);
        hand.reach(at.clone().addScaledVector(axis,.08),axis,new THREE.Vector3(0,1,0),
            new THREE.Vector3(1,-1,0).applyQuaternion(q),1);
        hand.close(.38);
    }
    function carryPose(){
        if(plan?.carry)holdTray(plan.carry);
    }
    // GLTF cabinet panels already pivot at the outside edge. Preserve their
    // bind rotations (the sliding model uses a track instead of a hinge).
    function cabinetParts(item){
        const parts=[];
        item.obj.traverse(node=>{
            if(!/_door(_?[12]|_0[12]|_[lr])$/i.test(node.name))return;
            const sign=Math.sign(node.position.x)||1;
            const rest=node.quaternion.clone(),x=node.position.x;
            const slide=item.id==='modern_wooden_cabinet';
            if(slide&&sign>0)return;
            parts.push(open=>{
                if(slide)node.position.x=x+localWidth(item)*.32*open;
                else node.quaternion.copy(rest).premultiply(new THREE.Quaternion().setFromAxisAngle(
                    new THREE.Vector3(0,1,0),sign*open*1.16));
            });
        });
        return parts;
    }
    function reachAppliance(a,weight){
        const step=THREE.MathUtils.smoothstep,t=a.t;
        const fridge=a.kind==='fridge';
        const door=a.door;
        const opened=step(t,1,2)*(1-step(t,3.25,4.25));
        if(door)door.rotation.y=-1.55*opened*weight;
        if(!fridge){
            a.panels??=cabinetParts(a.item);
            for(const move of a.panels)move(opened*weight);
        }
        const bend=fridge?step(t,1.65,2.4)*(1-step(t,2.75,3.5)):0;
        if(person.joints?.spine)person.joints.spine.rotateX(.29*bend*weight);
        const v=(...args)=>new THREE.Vector3(...args);
        const target=door?.getObjectByName('cold-handle')?.getWorldPosition(v())||
            a.item.obj.localToWorld(v(0,Math.min(1.15,a.item.size.y*.64),localDepth(a.item)/2));
        const hand=person.grip?.r;
        const contact=step(t,.45,1)*(1-step(t,1.65,2))+step(t,3,3.45)*(1-step(t,4.25,4.65));
        if(hand&&contact>0){
            const q=resident.quaternion;
            hand.reach(target,v(0,1,0),v(0,0,-1).applyQuaternion(q),v(-1,-1,0).applyQuaternion(q),contact*weight);
            hand.close(contact*weight);
        }
        if((a.food||a.after)&&a.propObj){
            const shelf=a.item.obj.localToWorld(v(.11,.84,.16));
            a.propObj.visible=t>=1.7;
            if(t>=2.1)holdTray(a.propObj,step(t,2.35,3.15),shelf);
            else a.propObj.position.copy(shelf);
        }
    }
    function eatNow(id=foodToEat()){
        if(!id){message('Нечего есть. Собери ягоды или овощи, приготовь рыбу на плите.');return;}
        if(earth.satiety(hero())>=100){message('Житель сыт.');return;}
        if(earth.useFood(id,'eat',hero())){message('Вкусно! Сытость '+earth.satiety(hero())+' / 100');react('smile');}
    }
    function eat(chair,table){
        if(!table.obj.visible)return;
        // Есть нечего: вместо одних слов сразу картинки рецептов у плиты.
        if(!foodToEat()){message('Нечего есть. Собери ягоды или овощи, приготовь рыбу на плите.');cookHelp();return;}
        if(chair)go('eat',chair,{via:table,spot:faceSpot(seatSpot(chair),table),approach:standIn(chair),seconds:8,prop:'plate',table,done:eatNow});
        else go('eat',table,{spot:faceSpot(standSpot(table,.4),table),approach:standIn(table,.45),seconds:6,prop:'plate',table,done:eatNow});
    }

    // ---------- телевизор: мерцающий свет экрана ----------
    // One screen light lives in the scene all the time (dark when no TV is on).
    // Adding or removing a light makes the video card rebuild every surface program:
    // the whole game froze for a moment each time a TV was switched.
    const tvLights=new Map(),tvLight=new THREE.PointLight(0x9fc4ff,0,4,1.6);
    scene?.add(tvLight);
    // Спільне точкове світло. Біля вогню телевізора немає, а ще одне
    // джерело вимагало б перекомпіляції всіх матеріалів світу.
    function fireLight(position,power){
        tvLight.position.copy(position);tvLight.color.set(0xff993f);tvLight.intensity=power;
    }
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
    function makeProp(kind,recipe){
        if(kind==='can')return wateringCan();
        const m=(c,o={})=>new THREE.MeshStandardMaterial({color:c,roughness:.6,...o});
        const g=new THREE.Group();
        if(kind==='book'){
            g.name='open-book';
            const cover=m(0x24575a),paper=m(0xfff2ce),ink=m(0x986454),gold=m(0xebaa37);
            for(const sign of [-1,1]){
                const leaf=new THREE.Group();g.add(leaf);leaf.rotation.y=-sign*.21;
                function box(x,y,z,w,h,d,mat){
                    const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
                    part.position.set(sign*x,y,z);leaf.add(part);
                }
                box(.074,0,-.018,.148,.213,.008,cover);
                box(.071,0,-.009,.141,.201,.018,paper);
                box(.072,.047,.001,.099,.058,.002,sign>0?gold:cover);
                for(let i=0;i<4;i++)box(.066,-.007-i*.017,.001,.088-i*.006,.005,.002,ink);
                box(.07,0,-.023,.11,.17,.002,gold);
                box(.07,0,-.025,.103,.163,.002,cover);
            }
            g.userData.page=new THREE.Mesh(new THREE.BoxGeometry(.14,.198,.002),paper);
            g.userData.page.geometry.translate(.07,0,0);g.add(g.userData.page);
        }
        if(kind==='spoon'){
            const steel=m(0xdce8e7,{metalness:.32,roughness:.24});
            const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.006,.008,.177,10),steel);
            shaft.rotation.x=-Math.PI/2;shaft.position.z=-.064;
            const bowl=new THREE.Mesh(new THREE.SphereGeometry(.026,16,10),steel);
            bowl.scale.set(.86,.35,1.42);bowl.position.z=-.175;
            const food=new THREE.Mesh(new THREE.SphereGeometry(.018,12,8),m(0xd97825));
            food.position.set(0,.009,-.175);food.scale.set(.95,.56,1.18);
            g.add(shaft,bowl,food);g.userData.food=food;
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
            const food=new THREE.Group();g.add(food);
            const soup=recipe?.index===1;
            if(soup){
                const rim=new THREE.Mesh(new THREE.CylinderGeometry(.103,.071,.06,24),m(0xfff7dc));
                rim.position.y=.04;g.add(rim);
            }
            const serving=new THREE.Mesh(new THREE.SphereGeometry(.09,24,12),
                m([0xffce48,0xf39038,0xc86739][recipe?.index]||0xc9833a));
            serving.scale.y=soup?.09:.24;serving.position.y=soup?.072:.025;food.add(serving);
            if(recipe?.meal){
                for(let i=0;i<6;i++){
                    const piece=new THREE.Mesh(new THREE.SphereGeometry(.014,8,6),m(i%2?0xc94521:0x70a538));
                    piece.scale.y=.6;piece.position.set(.049*Math.cos(i),soup?.081:.044,.046*Math.sin(i));food.add(piece);
                }
            }
        }
        if(kind==='pan'){
            const h=recipe.pot?.135:recipe.cold?.087:.058;
            function part(geo,mat,x,y,z,parent=g){
                const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);parent.add(mesh);return mesh;
            }
            const steel=m(0xc1c8c9,{metalness:.48,roughness:.32});
            const dark=m(recipe.cold?0xf4edda:recipe.pot?0x246662:0x2d3035,{side:THREE.DoubleSide});
            part(new THREE.CylinderGeometry(.116,recipe.cold?.063:.102,h,32,1,true),dark,0,h/2,0);
            part(new THREE.TorusGeometry(.116,.005,6,32),steel,0,h,0).rotation.x=Math.PI/2;
            const filling=part(new THREE.CircleGeometry(.115,32),m(recipe.color),0,h-.015,0);
            filling.rotation.x=-Math.PI/2;filling.userData.ingredient=true;
            part(new THREE.CircleGeometry(.102,32),dark,0,0,0).rotation.x=Math.PI/2;
            if(recipe.pot){
                for(const side of [-1,1])part(new THREE.TorusGeometry(.03,.006,6,16),steel,side*.116,h*.72,0).rotation.x=Math.PI/2;
            }else if(!recipe.cold){
                const handle=part(new THREE.BoxGeometry(.032,.024,.208),dark,-.15,h*.8,.15);
                handle.rotation.y=-Math.PI/4;
                part(new THREE.BoxGeometry(.034,.026,.045),steel,-.09,h*.8,.09).rotation.y=-Math.PI/4;
            }
            const start=g.children.length;
            const topping=m(recipe.fish?0xf8c68b:recipe===kitchenRecipes.jamCooked?0xef334c:0x82b238);
            const bit=new THREE.SphereGeometry(.013,10,6);
            if(recipe.fish){
                const fillet=part(new THREE.SphereGeometry(.065,16,8),topping,0,h-.009,0);
                fillet.scale.set(1.4,.24,.62);
                const grill=m(0x9c522a);
                for(let i=-2;i<=2;i++)part(new THREE.BoxGeometry(.006,.003,.047),grill,i*.024,h+.006,0).rotation.y=.4;
            }else{
                const garnish=m(recipe===kitchenRecipes.jamCooked?0x99153e:0xd93619);
                for(let i=0;i<8;i++){
                    const piece=part(bit,i%2?topping:garnish,.063*Math.cos(i*.785),h-.015,.063*Math.sin(i*.785));
                    piece.scale.set(1,.65,1);
                }
            }
            for(const o of g.children.slice(start))o.userData.ingredient=true;
            const spoon=new THREE.Group();g.add(spoon);
            const oak=m(0xb0703a);
            part(new THREE.CylinderGeometry(.009,.006,.34,10),oak,0,.17,0,spoon);
            part(new THREE.SphereGeometry(.026,12,8),oak,0,0,0,spoon).scale.set(1,1.4,.32);
            g.userData={spoon,h};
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
    function sprinkle(can,dt,bed){
        can.updateMatrix();
        tip.copy(can.userData.tip).applyMatrix4(can.matrix);
        flow.set(0,.63,.78).applyQuaternion(can.quaternion).multiplyScalar(.32);
        if(flow.y>=0||bed&&Math.hypot(tip.x-bed.x,tip.z-bed.z)>.25)return;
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
    // Single batch of falling water. Coordinates match shower_cabin
    // in furniture-extra.js, including its raised tray and offset nozzle.
    function showerStream(action){
        if(!action.stream){
            const geo=new THREE.BufferGeometry();
            const triangles=[];
            for(let k=0;k<4*64;k+=4)triangles.push(k,k+1,k+2,k+1,k+2,k+3);
            geo.setIndex(triangles);
            geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(12*64),3).setUsage(THREE.DynamicDrawUsage));
            const water=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({
                color:0xc1ebff,side:THREE.DoubleSide,transparent:true,opacity:.64,depthWrite:false}));
            water.name='shower-stream';water.frustumCulled=false;
            water.position.set(action.spot.x,action.spot.y,action.spot.z);
            water.rotation.y=action.item.rot||0;
            scene.add(water);action.stream=water;
        }
        const stream=action.stream,attr=stream.geometry.attributes.position;
        stream.visible=action.k>.78&&!action.leaving;
        if(!stream.visible)return;
        for(let i=0;i<64;i++){
            const t=(action.t*2.4+i*.618034)%1,r=(.045+.045*(i%5)/4)*(1+1.28*t);
            const x=.18+r*Math.cos(i*2.4)-.13*t,z=-.115+r*Math.sin(i*2.4)+.09*t;
            const y=1.90-.96*t-.81*t*t;
            const bottom=Math.max(.13,y-.046-.094*t),j=i*4;
            attr.setXYZ(j,x-.004,y,z);
            attr.setXYZ(j+1,x+.004,y,z);
            attr.setXYZ(j+2,x-.009,bottom,z+.003);
            attr.setXYZ(j+3,x-.001,bottom,z+.003);
        }
        attr.needsUpdate=true;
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
    html body #object-acts.recipes{width:min(325px,var(--hud-width));max-width:var(--hud-width)}
    #object-acts.recipes h3{display:flex;align-items:center;justify-content:space-between;text-align:left}
    html body #object-acts.recipes h3 button{animation:none;opacity:1;width:44px;padding:0;justify-content:center;font-size:24px;margin:0}
    #object-acts.recipes>button{animation:none;padding:9px;--icon-size:38px}
    #object-acts.recipes>button:enabled{border-color:#81a786}
    #object-acts.recipes small{display:block;font:500 12px/1.4 var(--ui-font,system-ui);margin-top:3px}
    #object-acts.recipes em{margin-left:auto;white-space:nowrap;font:600 13px var(--ui-font,system-ui)}
    html body #act-status.cooking:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;border-radius:16px;padding-left:12px}
    #act-status.cooking span{font-size:13px;white-space:normal;align-self:end}
    #object-acts.recipes>button img{width:72px;height:66px;object-fit:contain}
    #object-acts.recipes small b,#act-status .kitchen-step b{display:inline-flex;white-space:nowrap;width:42px;height:40px;align-items:end;justify-content:end;--icon-size:32px;font-size:17px;color:#146230;text-shadow:0 1px 3px white}
    #object-acts.recipes small:has(b){display:flex;flex-wrap:wrap;gap:4px 8px}
    #object-acts.recipes small b{width:auto;min-width:50px}
    #object-acts.recipes small b.need{color:#b42819}
    html body #act-status.cooking .kitchen-step{grid-column:1/-1;grid-row:3;justify-content:center;color:white;background:#236a49;min-height:54px}
    #act-status .kitchen-step:before{display:none}
    #act-status .kitchen-step:disabled{opacity:.6}
    #act-status .kitchen-step[hidden]{display:none}
    #act-status.cooking i{width:100%;grid-row:2;align-self:start}
    #act-status.cooking button{grid-column:2;grid-row:1/3}
    #object-acts h3{margin:0 0 2px;padding:4px 12px;font:800 13px/1.2 var(--ui-font,system-ui);color:#fff;text-shadow:0 1px 3px #000a;text-align:center}
    #object-acts button{display:flex;align-items:center;gap:8px;min-height:42px;padding:8px 16px 8px 10px;border-radius:999px;
      border:1px solid var(--ui-line-strong,#cfc6b0);background:var(--ui-paper,#fbf7ee);color:var(--ui-ink,#2a2a22);font:inherit;
      box-shadow:0 3px 10px #0003;cursor:pointer;text-align:left;animation:object-act-pop .16s ease-out both}
    #object-acts button b{display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#efe7d4;font-size:16px;font-weight:400}
    #object-acts button:hover,#object-acts button:focus-visible{background:var(--ui-primary,#3f7d4a);color:#fff;border-color:transparent}
    #object-acts button:disabled{opacity:.75;cursor:default;background:#fbf7eee0;color:#555}
    #object-acts button.ghost{background:#ffffffd0;font-weight:600;color:#555}
    @keyframes object-act-pop{from{opacity:0;transform:translateY(6px) scale(.96)}}
    html body #object-acts.act-ring{width:0!important;height:0;max-width:none;max-height:none;display:block;gap:0;padding:0;background:none!important;border:0!important;box-shadow:none;overflow:visible!important;border-radius:0!important}
    html body #object-acts.act-ring>button{position:absolute;display:flex;flex-direction:column;align-items:center;gap:3px;width:84px;min-height:0;margin:0;padding:0;
      transform:translate(-50%,-50%);border:0!important;border-radius:0!important;background:none!important;box-shadow:none;text-align:center;color:#fff;animation:act-ring-pop .18s ease-out both;
      font:700 11px/1.15 var(--ui-font,system-ui)!important;text-shadow:0 1px 3px #000,0 0 2px #000c}
    html body #object-acts.act-ring>button>span{position:relative;display:block;width:72px;height:72px;border-radius:50%;overflow:hidden;background:#fbf7ee;
      border:3px solid #fff;box-shadow:0 4px 12px #0005;color:var(--ui-ink,#2a2a22)}
    html body #object-acts.act-ring>button.main>span{border-color:#3f9a5c;box-shadow:0 0 0 3px #3f9a5c,0 4px 12px #0005}
    html body #object-acts.act-ring>button>span img{width:100%;height:100%;object-fit:cover;display:block}
    html body #object-acts.act-ring>button>span svg{width:30px;height:30px;margin:21px;fill:currentColor}
    html body #object-acts.act-ring>button>span em{position:absolute;right:2px;bottom:2px;font:400 16px/1 system-ui;font-style:normal;filter:drop-shadow(0 1px 1px #0008)}
    html body #object-acts.act-ring>button:hover,#object-acts.act-ring>button:focus-visible{background:none;color:#fff}
    html body #object-acts.act-ring>button:hover>span,#object-acts.act-ring>button:focus-visible>span{border-color:var(--ui-primary,#3f7d4a);transform:scale(1.06)}
    html body #object-acts.act-ring>button:disabled>span{filter:grayscale(1);opacity:.6}
    html body #object-acts.act-ring>button.ghost>span{background:#ffffffe6}
    html body #object-acts.act-ring>.ring-mid{left:0;top:0}
    html body #object-acts.act-ring>.ring-mid img{width:54px;height:54px;border-radius:50%;object-fit:cover;border:3px solid #fff;box-shadow:0 3px 10px #0005;background:#fbf7ee}
    html body #object-acts.act-ring>.ring-mid i{position:absolute;right:12px;top:-4px;width:22px;height:22px;border-radius:50%;background:#d9433a;color:#fff;font:700 17px/21px system-ui;font-style:normal;border:2px solid #fff}
    html body #object-acts.act-ring>p{position:absolute;left:0;transform:translateX(-50%);width:max-content;max-width:70vw;margin:0;padding:3px 10px;border-radius:999px;
      background:#fbf7eef0;font:600 12px var(--ui-font,system-ui);color:var(--ui-ink,#2a2a22);box-shadow:0 2px 6px #0003}
    @keyframes act-ring-pop{from{opacity:0;transform:translate(-50%,-50%) scale(.6)}}
    #act-status{position:fixed;z-index:11;left:50%;bottom:calc(92px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;align-items:center;gap:10px;
      padding:6px 8px 6px 14px;border-radius:999px;background:var(--ui-paper,#fbf7ee);border:1px solid var(--ui-line,#ddd3bd);box-shadow:0 3px 10px #0003;
      font:700 14px var(--ui-font,system-ui);color:var(--ui-ink,#2a2a22)}
    #act-status[hidden]{display:none}
    #act-status i{display:block;width:70px;height:6px;border-radius:3px;background:#e6dcc6;overflow:hidden}
    #act-status i s{display:block;height:100%;width:0;background:var(--ui-primary,#3f7d4a)}
    #act-status button{border:0;border-radius:999px;padding:6px 12px;background:#efe7d4;font:inherit;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
    /* T3 №16: «Встать / Хватит / Отмена» понятны без чтения — красный крестик перед словом */
    #act-status button::before{content:'✕';font:900 18px/1 var(--ui-font,system-ui);color:#c8372b}`;
    document.head.append(css);
    const status=document.createElement('div');status.id='act-status';status.hidden=true;
    status.innerHTML='<span></span><i><s></s></i><button type="button">Встать</button>';
    document.body.append(status);
    status.querySelector('button').onclick=()=>act?.targets&&!act.recipe?finish():cancel();
    let stopLayout,backPage;
    function closeMenu(){
        stopLayout?.();stopLayout=null;
        menu?.remove();menu=null;menuItem=null;backPage=null;
    }
    document.addEventListener('pointerdown',e=>{
        if(!menu||menu.contains(e.target))return;
        // Closing on the world consumes this gesture, including the subsequent pointerup.
        if(e.target.closest?.('#scene'))e.stopPropagation();
        closeMenu();
    },true);
    document.addEventListener('keydown',e=>{
        if(e.key!=='Escape'||e.defaultPrevented)return;
        if(menu){e.preventDefault();if(backPage)backPage();else closeMenu();}
        else if(plan?.door||plan?.chairItem){e.preventDefault();cancel();}
        else if(act?.chairItem){e.preventDefault();finish();}
    });
    function card(title,picture,opts,x,y,{back,note,item}={}){
        showMenu(title,opts,x,y,{picture,back,note});
        backPage=back;menuItem=item;
    }
    function openMenu(item,x,y){
        const opts=options(item);
        const move={icon:'✋',label:'Переставить',ghost:true,fn:()=>{if(available(item))furniture.select(item);}};
        const guest=houseAccess(item)!=='mine';
        const main=()=>card(item.name,item.id,first,x,y,{item,note:houseAccess(item)==='stranger'?'🔒 Чужой дом: спать и брать еду нельзя':opts.length?'':'Можно изменить место предмета'});
        const first=opts.slice(0,3);
        if(opts.length>3||opts.length&&!guest)first.push({icon:'•••',label:'Ещё',fn:()=>card(item.name,item.id,guest?opts.slice(3):[...opts.slice(3),move],x,y,{item,back:main})});
        else if(!guest)first.push(move);
        main();
        return true;
    }
    function venueMenu(hit,e){
        const x=e.clientX,y=e.clientY;
        if(hit.door){
            const {door,valid}=hit,entry=door.plan.point(0,door.item.d/2-1.55);
            card(door.item.name||'Кафе','door_glass_modern',[{label:'Войти',icon:'🚪',fn:()=>{
                if(!valid()||dist(resident.position,door.plan.threshold)>30)return message('Подойди ближе ко входу');
                go('enter',null,{spot:entry,approach:entry,door,valid});
            }}],x,y);
            return;
        }
        const {table,item,seats}=hit;
        if(!table||!seats.length){message('Столик ещё готовят. Попробуй снова');return;}
        const chairs=seats.filter(o=>available(o)&&!occupant(o))
            .sort((a,b)=>dist(resident.position,a)-dist(resident.position,b));
        const picked=item===table?chairs[0]:item;
        const chair=picked&&!occupant(picked)?picked:chairs[0];
        if(!chair){message('Здесь занято. Выбери другой столик');return;}
        const id=hero();
        const valid=()=>hero()===id&&available(chair)&&available(table)&&!occupant(chair);
        function seat(order){
            if(!valid()){message('Место занято. Выбери другое');return;}
            const reason=order?.reason();
            if(reason){message(reason);return;}
            go(order?'eat':'sit',chair,{via:table,table,spot:faceSpot(seatSpot(chair),table),
                approach:standIn(chair),seconds:order?7:0,order,prop:order?'plate':null});
        }
        const foodArt=['kitchen-eggs','kitchen-soup','kitchen-salad','kitchen-soup','kitchen-pan'];
        const eating={icon:'🍽',label:'Поесть здесь',fn:meals};
        const sit={icon:'🪑',label:picked===chair?'Сесть':'Сесть рядом',fn:()=>seat()};
        function main(){
            card(item===table?'Столик':'Стул',item.id,item===table?[eating,sit]:[sit,eating],x,y,
                {item,note:chair!==picked?'Здесь сидит '+occupant(item):''});
        }
        function meals(){
            card('Что съесть?',table.id,cityMeals.cafe.map((_,i)=>earth.mealOffer('cafe',i)).map((meal,i)=>({
                food:foodArt[i],label:meal.name+' · ₵ '+meal.price,fn:()=>confirmMeal(i)
            })),x,y,{item,back:main,note:'У тебя ₵ '+earth.family.coins});
        }
        function confirmMeal(i){
            const order=tableOrder(earth,hero,i,valid),{meal}=order,reason=order.reason();
            const choice=reason?{icon:'🪑',label:'Просто сесть',fn:()=>seat()}:
                {food:foodArt[i],label:'Заказать за ₵ '+meal.price,fn:()=>seat(order)};
            card(meal.name,table.id,[choice],x,y,{item,back:meals,note:reason||
                'Сытость +'+Math.min(meal.gain,100-earth.satiety(id))+' · Оплата с первого кусочка'});
        }
        main();
    }
    // Заказ у прилавка: герой сам идёт к свободному столику, садится и ест сидя.
    // Деньги, как и за столиком, списываются с первого кусочка. false — сесть негде.
    function eatAtTable(groups,index){
        const id=hero(),p=resident.position,places=[];
        for(const {table,seats} of groups||[])if(table&&available(table))for(const chair of seats)
            if(available(chair)&&!occupant(chair))places.push({table,chair});
        places.sort((a,b)=>dist(p,a.chair)-dist(p,b.chair));
        for(const {table,chair} of places){
            const valid=()=>hero()===id&&available(chair)&&available(table)&&!occupant(chair);
            const order=tableOrder(earth,hero,index,valid),reason=order.reason();
            if(reason){message(reason);return true;}
            if(go('eat',chair,{via:table,table,spot:faceSpot(seatSpot(chair),table),approach:standIn(chair),
                seconds:7,order,prop:'plate',quiet:true}))return true;
        }
        return false;
    }
    // Меню у пальца: заголовок и кнопки {icon,label,fn,disabled,ghost}.
    const actPictures={'🚽':'toilet','🧼':'soap','🚿':'soap','🛁':'soap','🛏':'sleep','😴':'sleep',
        '🪑':'chair','🍽':'dish','🥪':'dish','🧰':'tools','📖':'book','🍎':'apple','🎣':'fish'};
    // C4 (20.12.2026): у мебели — круг картинок вокруг пальца, как в Симс. Картинка — снимок жителя,
    // который делает это дело с такой же вещью (фотостудия tools/icon-studio, группа acts):
    // кровать — житель спит, стул — сидит, плита — готовит в кастрюле. Если снимка нет — снимок самой вещи.
    // Подпись мелкая. Готовое радиальное меню искали (wheelnav, radialMenu, tasty.js): тянут свою графику
    // или React, а раскладка по кругу — пара строк, поэтому круг считается здесь.
    const actShots={'Поспати':'sleep','Поспать':'sleep','Вздремнуть':'nap','Сесть':'sit','Сесть рядом':'sit','Просто сесть':'sit','Сесть на край':'sit-edge',
        'Смотреть телевизор':'tv','Почитать книгу':'read','Поесть':'eat','Поесть здесь':'eat','Выбрать рецепт':'cook','Перекусить':'fridge',
        'Заглянуть внутрь':'fridge','Сходить в туалет':'toilet','Принять ванну':'bath','Помыть руки':'wash','Попить воды':'drink',
        'Принять душ':'shower','Поиграть':'game','Поработать':'work','Поиграть с игрушками':'toys','Погреться у печи':'warm',
        'Переодеться':'dress','Посмотреться':'mirror','Включить':'tv-on','Выключить':'tv-off','Войти':'enter'};
    let shotList=null;
    function loadShots(){
        if(shotList||typeof fetch!=='function')return;
        shotList={};
        fetch('icons/index.json').then(r=>r.ok?r.json():{}).then(j=>{shotList=j||{};}).catch(()=>{});
    }
    loadShots();
    const ringSvg={'•••':'<circle cx="5" cy="12" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="19" cy="12" r="2.4"/>',
        '←':'<path d="M19 12H6M11 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
        '✋':'<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'};
    function ringPicture(o,info){
        const shot=o.shot||shotList?.acts?.[actShots[o.label]]?.file;
        if(shot)return shot;
        if(ringSvg[o.icon])return null;
        const thing=shotList?.furniture?.[info.picture]?.file;
        return thing||'furniture/thumbs/'+encodeURIComponent(info.picture)+'.jpg';
    }
    const fitsRing=(opts,info)=>info&&opts.length&&opts.length<=8&&opts.every(o=>!o.food&&!o.art&&String(o.label).length<=26);
    function showRing(title,opts,x,y,info){
        menu=document.createElement('div');menu.id='object-acts';menu.className='act-ring';
        const current=menu,n=opts.length+(info.back?1:0);
        const R=n<=3?90:n<=5?98:112;
        // Круг целиком на экране: центр подальше от краёв, над нижней полоской.
        const W=globalThis.innerWidth||800,H=globalThis.innerHeight||600;
        x=Math.min(W-R-40,Math.max(R+40,x));y=Math.min(H-R-110,Math.max(R+96,y))+12;
        const mid=document.createElement('button');mid.type='button';mid.className='ring-mid';
        mid.setAttribute?.('aria-label','Закрыть');mid.title=title||'';
        const pic=document.createElement('img');pic.alt='';
        pic.src=shotList?.furniture?.[info.picture]?.file||'furniture/thumbs/'+encodeURIComponent(info.picture)+'.jpg';
        const x2=document.createElement('i');x2.textContent='×';
        mid.append(pic,x2);mid.onclick=e=>{e.stopPropagation?.();if(menu===current)closeMenu();};
        menu.append(mid);
        if(info.note){const note=document.createElement('p');note.textContent=info.note;note.style.top=(R+46)+'px';menu.append(note);}
        const list=info.back?[...opts,{label:'Назад',icon:'←',ghost:true,fn:info.back}]:opts;
        // Первое (главное) дело — сверху, остальные по часовой стрелке. Мало дел — дугой сверху.
        const span=list.length<=3?Math.PI*.9:Math.PI*2,step=list.length<=3?span/Math.max(1,list.length-1):span/list.length;
        const start=list.length<=3?-Math.PI/2-(list.length>1?span/2:0):-Math.PI/2;
        list.forEach((o,i)=>{
            const b=document.createElement('button');b.type='button';b.style.animationDelay=(i*.03)+'s';
            b.className=(o.ghost?'ghost ':'')+(i===0?'main':'');b.disabled=!!o.disabled;
            const a=start+step*i;
            b.style.left=(Math.cos(a)*R)+'px';b.style.top=(Math.sin(a)*R)+'px';
            const face=document.createElement('span'),src=ringPicture(o,info);
            if(src){
                const img=document.createElement('img');img.alt='';img.src=src;face.append(img);
                // Нет снимка дела — на снимке вещи маленький значок, чтобы дела у одной вещи различались.
                if(!o.shot&&!shotList?.acts?.[actShots[o.label]]&&o.icon){const tag=document.createElement('em');tag.textContent=o.icon;face.append(tag);}
            }else face.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+ringSvg[o.icon]+'</svg>';
            // Подпись — просто мелкий текст кнопки под картинкой.
            b.setAttribute?.('aria-label',o.label);b.append(face,o.label);
            b.onclick=e=>{e.stopPropagation();if(menu!==current||o.disabled)return;closeMenu();o.fn();};menu.append(b);
        });
        document.body.append(menu);
        stopLayout=placeWalkPopup(menu,x,y);
    }
    function showMenu(title,opts,x,y,info){
        closeMenu();
        if(fitsRing(opts,info))return showRing(title,opts,x,y,info);
        menu=document.createElement('div');menu.id='object-acts';
        const h=document.createElement('h3');h.textContent=title||'';if(title)menu.append(h);
        const current=menu;
        if(info){
            menu.className='place-card';
            const pic=document.createElement('img');
            pic.src='furniture/thumbs/'+encodeURIComponent(info.picture)+'.jpg';pic.alt='';
            const close=document.createElement('button');close.type='button';close.textContent='×';
            close.setAttribute?.('aria-label','Закрыть');close.onclick=closeMenu;
            h.prepend?.(pic);h.append(close);
            if(info.note){
                const note=document.createElement('p');note.textContent=info.note;menu.append(note);
            }
            if(info.back)opts=[...opts,{label:'Назад',icon:'←',ghost:true,fn:info.back}];
        }
        opts.forEach((o,i)=>{
            const b=document.createElement('button');b.type='button';b.style.animationDelay=(i*.03)+'s';
            if(o.ghost)b.className='ghost';b.disabled=!!o.disabled;
            if(o.dish){
                const pic=document.createElement('img'),label=document.createElement('span');
                pic.src='icons/dishes/'+o.dish+'.webp';pic.alt='';
                label.textContent=o.label;
                const row=document.createElement('small');
                if(o.locked)row.textContent='🔒 ⭐ '+o.recipe.level;
                else for(const [key,n] of Object.entries(o.recipe.ingredients)){
                    const icon=document.createElement('b');
                    icon.dataset.art=globalThis.goodArt?.(key)||o.recipe.art;
                    icon.textContent=(earth.quantity(key)>=n?'✓':'×')+(n>1?n:'');
                    icon.className=earth.quantity(key)>=n?'have':'need';
                    row.append(icon);
                }
                b.title=o.detail;label.append(row);b.append(pic,label);
            }else if(o.food){
                b.dataset.art=o.food;b.append(o.label);
            }else if(o.art){
                const text=document.createElement('span'),details=document.createElement('small'),time=document.createElement('em');
                b.dataset.art=o.art;details.textContent=o.detail;time.textContent=o.seconds+' с';
                text.append(o.label,details);b.append(text,time);
            }else{
                const ic=document.createElement('b');
                const art=actPictures[o.icon];
                if(art)ic.dataset.picture=art;else ic.textContent=o.icon;
                ic.ariaHidden='true';b.append(ic,o.label);
            }
            b.onclick=e=>{e.stopPropagation();if(menu!==current||o.disabled)return;closeMenu();o.fn();};menu.append(b);
        });
        document.body.append(menu);
        stopLayout=placeWalkPopup(menu,x,y);
    }

    function interruptSeat(){
        if(plan?.chairItem||plan?.door)cancel();
        else if(act?.chairItem)finish();
    }
    const gameMenu=document.getElementById?.('life-menu');
    // The details toggle event is queued. Stop before advancing even the first frame behind it.
    gameMenu?.querySelector('summary')?.addEventListener?.('click',interruptSeat);
    function walking(){
        status.hidden=false;status.className='';
        status.querySelector('span').textContent=plan.door?'Ко входу':plan.chairItem?'К стулу':'Подходит · '+(plan.item?.name||labels[plan.kind]||'к предмету');
        status.querySelector('button').textContent='Отмена';status.querySelector('i').hidden=true;
    }
    // Queue intentions, not routes. Recompute the position, recipe and chair
    // only when the previous action has released its target and props.
    const pending=[];
    const tray=document.getElementById?.('next-actions');
    let dispatching=false,paused=false,waitingForExit=false;
    const occupied=()=>!!(plan||act||garden?.working||inTransit());
    function drawQueue(){
        if(!pending.length)paused=false;
        waitingForExit=!!pending.length&&!!inTransit();
        if(!tray?.replaceChildren)return;
        tray.replaceChildren();tray.hidden=!pending.length;
        if(!pending.length)return;
        function button(label,hint,fn){
            const b=document.createElement('button');
            b.type='button';b.textContent=label;b.setAttribute('aria-label',hint);
            b.onclick=fn;tray.append(b);
        }
        const toggle=paused?'Продолжить':'Пауза';
        button(toggle,toggle,()=>{paused=!paused;drawQueue();});
        if(waitingForExit){
            const note=document.createElement('span');
            note.textContent='После выхода из транспорта';tray.append(note);
        }
        pending.forEach((task,i)=>{
            if(paused&&i)button('↑','Выполнить первым · '+task.label,()=>{
                const index=pending.indexOf(task);
                if(index<=0)return;
                pending.splice(index,1);pending.unshift(task);
                drawQueue();tray.scrollLeft=0;
            });
            button((i+1)+' · '+task.label+' ×','Убрать: '+task.label,()=>{
                const index=pending.indexOf(task);
                if(index>=0)pending.splice(index,1);
                drawQueue();
            });
        });
        button('Очистить · '+pending.length,'Очистить очередь',clearQueue);
    }
    function clearQueue(){
        if(pending.length){pending.length=0;drawQueue();}
    }
    function schedule(label,run,item){
        if(dispatching||(!occupied()&&!pending.length))return run();
        if(pending.length>=10){message('В очереди уже 10 дел');return false;}
        pending.push({label,run,item,owner:hero?.()});
        drawQueue();
        if(!paused&&act?.kind==='sit'&&!act.seconds&&act.t>=1.5)finish();
    }
    function advance(){
        if(!pending.length)return;
        if(pending[0].owner!==hero?.()){clearQueue();return;}
        if(waitingForExit!==!!inTransit())drawQueue();
        if(paused||waitingForExit)return;
        if(!paused&&act?.kind==='sit'&&!act.seconds&&act.t>=1.5)finish();
        if(occupied()||menu||gameMenu?.open||furniture?.active||blocked()||currentTarget()||document.querySelector?.('dialog[open]'))return;
        const job=pending.shift();drawQueue();
        if(job.item&&(!available(job.item)||!sameFloor(resident.position,job.item))){
            message('Пропущено: '+job.label+' · предмет недоступен');return;
        }
        dispatching=true;
        try{job.run();}finally{dispatching=false;}
    }
    // ---------- ход действия ----------
    const labels={playPet:'Играет',feed:'Угощает',pet:'Гладит',drink:'Пьёт воду',switch:'Телевизор',water:'Поливает',pick:'Собирает цветы',shake:'Трясёт дерево',plant:'Сажает',sit:'Сидит',nap:'Дремлет',sleep:'Спит',tv:'Смотрит телевизор',read:'Читает',eat:'Ест',cook:'Готовит',
        wash:'Моет руки',shower:'В душе',bath:'Принимает ванну',toilet:'В туалете',computer:'За компьютером',play:'Играет',warm:'Греется',mirror:'Любуется собой',fridge:'Смотрит в холодильник'};
    function go(kind,item,o){
        cancel(true);
        const spot=o.spot;if(!spot)return;
        plan={kind,item,...o,spot,owner:hero?.()};
        if(item?.obj&&(groupOf(item.id)||o.outdoorSeat)&&!homePlan(plan)){
            const who=plan.chairItem&&occupant(plan.chairItem);
            plan=null;
            // Холодильник по дороге к плите заставлен: готовим сразу, без него (o.blocked).
            if(!who&&o.blocked)return o.blocked();
            if(!o.quiet)message(who?'Здесь сидит '+who:'С этой стороны тесно. Освободи проход или выбери другое место');return;
        }
        if(plan.door||plan.targets)walking();
        if(o.prop==='can')wateringCan(); // загружаем уже по дороге
        const target=walkTo(plan.approach);plan.target=target;
        return true;
    }
    // Стол или письменный стол прямо перед стулом: такой стул отодвигают, чтобы сесть.
    function atDesk(chair){
        const f=front(chair);
        return items().some(o=>['table','computer'].includes(groupOf(o.id))&&sameFloor(o,chair)&&dist(o,chair)<1.45&&
            (o.x-chair.x)*f.x+(o.z-chair.z)*f.z>dist(o,chair)*.6);
    }
    function emit(kind,item,phase,seconds,completed=false){
        try{window.dispatchEvent(new CustomEvent('walk:act',{detail:{act:kind,item:item?.id,phase,seconds,completed}}));}catch{}
    }
    function begin(){
        // Пока житель шёл, могли сменить посадку или загородить подход.
        if(plan.door){status.hidden=true;plan=null;return;}
        if(plan.waterBed){
            const {waterBed,spot,nextWater}=plan;
            if(!needsWater(waterBed)){plan=null;nextWater();return;}
            if(!waterReach(spot,waterBed.bed)){plan=null;nextWater(true);return;}
        }
        const pos=resident.position;
        if(plan.targets&&(!validHouse(plan)||!sameFloor(pos,plan.item)||!safePath(plan,pos))){
            cancel();message('Отсюда не дотянуться.');return;
        }
        act={...plan,from:{x:pos.x,z:pos.z,y:pos.y,yaw:resident.rotation.y},k:0,t:0,leaving:false};
        plan=null;
        if(act.chairItem&&(act.table||atDesk(act.chairItem)))act.pull=chairPull(act.chairItem,act.from,collision?.free);
        if(act.kind==='wash'&&act.item?.id==='kitchen_sink'){
            act.stream=new THREE.Mesh(new THREE.CylinderGeometry(.005,.009,1,8),
                new THREE.MeshBasicMaterial({color:0x97e4ff,transparent:true,opacity:.8,depthWrite:false}));
            act.stream.visible=false;resident.parent.add(act.stream);
        }
        if(act.kind==='fridge')act.door=act.item.obj.getObjectByName?.('cold-door');
        if(act.food||act.after){
            act.propObj=act.ingredients?ingredientTray(THREE,act.ingredients):makeProp('plate');act.propObj.visible=false;resident.parent.add(act.propObj);
        }
        if(act.kind==='tv'&&!tvOn.has(act.via||act.item)){
            act.screen=act.via||act.item;toggleTv(act.screen);
        }
        if((act.kind==='eat'||act.kind==='drink')&&person?.grip){
            const kind=act.kind==='drink'?'sip':act.table&&act.prop==='plate'?'spoon':'bite';
            const o=act.mouthProp=makeProp(kind);
            o.name=kind;o.visible=false;resident.parent.add(o);
        }
        if(act.prop){
            act.propObj=act.carry||makeProp(act.prop,act.order||act.recipe);
            if(act.carry)act.deliveryStart=act.carry.position.clone();
            if(act.order){act.propObj.name='breakfast';act.propObj.visible=false;}
            if(act.prop==='plate'&&act.table){
                const t=act.table,toward=act.spot,dx=toward.x-t.x,dz=toward.z-t.z,l=Math.hypot(dx,dz)||1,r=Math.min(act.order?.47:.35,(Math.min(t.size.x,t.size.z)/2)-.15);
                act.propObj.position.set(t.x+dx/l*r,topAt(t,t.x+dx/l*r,t.z+dz/l*r)+(act.order?.032:.01),t.z+dz/l*r);resident.parent.add(act.propObj);
            }else if(act.prop==='pan'){
                const it=act.item,f=front(it),r=side(it),x=it.x+f.x*.14+r.x*.115,z=it.z+f.z*.14+r.z*.115;
                act.propObj.position.set(x,Math.max(it.y+it.size.y-.012,topAt(it,x,z))+.004,z);
                act.propObj.rotation.y=it.rot||0;resident.parent.add(act.propObj);
            }else if(act.prop==='can'||act.prop==='flowers'){
                act.inHand=true;resident.parent.add(act.propObj);
            }else{
                // Книга в руках: каждый кадр ставим между ладонями (см. holdProp).
                act.held=true;act.propObj.visible=false;resident.parent.add(act.propObj);
            }
        }
        if(act.stage!=null){kitchenStep(act);if(act.propObj)prepBoard(act);}
        status.hidden=false;status.className=act.recipe?'cooking':'';
        status.querySelector('span').textContent=act.order?'Накрываем на стол':act.recipe?.name||act.label||act.careLabel||labels[act.kind]||'';
        status.querySelector('button').textContent=act.recipe?'Скасувати':act.spot.pose==='stand'?'Хватит':'Встать';
        status.querySelector('i').hidden=!act.seconds;
        emit(act.kind,act.item,'start',act.seconds);
    }
    function finish(){
        if(!act)return;
        if(!act.leaving){
            act.leaving=true;
            act.order?.cancel();
            if(act.order){act.propObj.visible=false;if(act.mouthProp)act.mouthProp.visible=false;}
            if(act.chairItem&&collision?.free&&!collision.free(act.from.x,act.from.z)){
                const free=chooseSide(act);
                if(free)Object.assign(act.from,free);
            }
            if(!act.targets)act.k=1;
            const completed=act.order?act.order.paid:act.t>=act.seconds;
            emit(act.as||act.kind,act.item,'end',act.t,completed);
            if(completed)act.done?.();
            if(completed&&act.food)act.serve=true;
        }
    }
    function cleanup(){
        if(act?.pull)placeChair(act,0);
        if(act?.kind==='shower'||act?.kind==='bath')bathingOutfit(person,false);
        for(const move of act?.panels||[])move(0);
        if(act?.kind==='fridge'){
            const door=act.item.obj.getObjectByName?.('cold-door');
            if(door)door.rotation.y=0;
        }
        if(act?.stream){
            act.stream.removeFromParent();
            act.stream.geometry.dispose();act.stream.material.dispose();
        }
        const resources=new Set();
        for(const o of [act?.propObj,act?.mouthProp,act?.quilt,act?.board]){
            if(!o)continue;
            o.removeFromParent();
            if(o!==canModel)o.traverse(m=>{
                if(!m.isMesh)return;
                resources.add(m.geometry);resources.add(m.material);
            });
        }
        for(const r of resources)r.dispose();
        if(act?.screen&&tvOn.has(act.screen))toggleTv(act.screen);
        if(act?.targets){
            const {x,y,z,yaw}=act.from;
            resident.position.set(x,y,z);
            resident.rotation.set(0,yaw,0,'YXZ');
        }else{resident.rotation.order='XYZ';resident.rotation.x=0;}
        if(act?.diners)for(const [body,g] of act.diners){
            if(g){g.plate.removeFromParent();if(g.sit)placeChair(g.sit,0);body.position.copy(g.from);body.rotation.y=g.yaw;}
        }
        act?.stepButton?.remove();
        act=null;status.hidden=true;
    }
    // Прервать: сразу встать возле предмета (чтобы не застрять внутри дивана).
    function cancel(silent){
        if(plan?.target&&currentTarget()===plan.target)walkTo(null);
        releasePlate(plan?.carry);
        plan?.order?.cancel();act?.order?.cancel();
        plan=null;closeMenu();status.hidden=true;
        if(!act)return;
        if(!act.leaving)emit(act.kind,act.item,'end',act.t,!!act.order?.paid);
        if(!act.waterBed&&!act.pose){
            const a=act.approach;resident.position.x=a.x;resident.position.z=a.z;
        }
        cleanup();
    }
    function tap(ray,groundHit,e,selected){
        const item=selected||furniture.pick(ray,groundHit);
        if(!item)return false;
        if(resident&&(!sameFloor(resident.position,item)||dist(item,resident.position)>30)){
            message('Подойди поближе к предмету');return true;
        }
        item.name=furniture.nameOf?.(item.id)||'';
        openMenu(item,e?.clientX??innerWidth/2,e?.clientY??innerHeight/2);
        return true;
    }
    function update(dt){
        advance();
        if(gameMenu?.open)interruptSeat();
        if(menuItem&&!available(menuItem))closeMenu();
        if((plan?.owner&&plan.owner!==hero())||(act?.owner&&act.owner!==hero()))cancel();
        const cooking=act?.recipe&&!act.leaving?act:plan?.recipe?plan:null;
        if(cooking&&!kitchenReady(cooking.item)){cancel();message('Готовка прервана. Продукты остались в рюкзаке.');}
        if((plan?.valid&&!plan.valid())||(act?.valid&&!act.valid()))cancel();
        if(plan&&(plan.item?.obj?.visible===false||plan.via?.obj?.visible===false||plan.targets&&!validHouse(plan))){
            cancel();message('Место изменилось. Выбери другое');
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
            if(plan.chairItem&&target===plan.target&&!plan.retried&&collision?.free&&!collision.free(plan.approach.x,plan.approach.z)){
                const other=chooseSide(plan,plan.approach);
                if(!other){cancel();message('Проход занят. Выбери другой стул');return;}
                plan.retried=true;plan.approach=other;plan.target=walkTo(other);return;
            }
            if((plan.waterBed||plan.targets||plan.pose||plan.door)&&target!==plan.target&&(target||distance>=.035))cancel();
            else if(distance<(plan.pose?.035:plan.targets?.075:.3)){walkTo(null);begin();}
            else if(target!==plan.target)cancel();  // пошли в другое место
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
        if(act&&!advanceChair(act,dt)){
            if(!act.leaving){
                act.k=Math.min(1,act.k+dt/(act.rest?2.65:act.spot.pose==='sit'?1.12:.7));act.t+=dt;
                if(act.stage!=null){
                    act.t=Math.min(act.t,act.until);
                    prepFrame(act);
                }
                if(act.dinnerId&&act.propObj){
                    let portions=1;
                    if(act.diners)for(const g of act.diners.values())if(g)portions++;
                    const share=(1-THREE.MathUtils.smoothstep(act.t,2,act.seconds-.2))/Math.cbrt(portions);
                    act.propObj.children[1].scale.setScalar(share);
                    if(act.diners)for(const g of act.diners.values())if(g)g.plate.children[1].scale.setScalar(share);
                }
                if(act.order){
                    const plate=act.propObj;
                    plate.visible=act.t>=.85;
                    plate.scale.setScalar(THREE.MathUtils.smoothstep(act.t,.85,1.15));
                    // poseMouthProp reaches the lips at 1.15 + .86 seconds.
                    if(!act.order.paid&&act.t>=2.01){
                        const reason=act.order.reason();
                        if(!act.order.bite()){
                            finish();
                            const text=reason||'Не удалось сохранить заказ. Монеты у тебя';
                            if(typeof walkNotice==='function')walkNotice(text,'');else message(text);
                            return;
                        }
                        status.querySelector('span').textContent='Сытость '+earth.satiety(hero())+'%';
                        react?.('smile');
                    }
                    if(act.order.paid)plate.children[1].scale.setScalar(1-THREE.MathUtils.smoothstep(act.t,2,6.4));
                }
                if(act.seconds){status.querySelector('s').style.width=Math.min(100,act.t/act.seconds*100)+'%';if(act.t>=act.seconds)finish();}
                if(act.recipe){
                    const left=Math.max(0,Math.ceil(act.seconds-act.t));
                    if(act.stage==null&&act.left!==left){
                        act.left=left;
                        status.querySelector('span').textContent=act.recipe.name+' · '+left+' с';
                    }
                    if(act.propObj&&!act.recipe.cold&&act.t>1&&(act.stage==null||act.stage>=3&&act.t<act.until))puff(tmp.copy(act.propObj.position).setY(act.propObj.position.y+act.propObj.userData.h),dt,4);
                }

            }else{
                act.k=Math.max(0,act.k-dt/(act.rest?2.15:act.spot.pose==='sit'?.91:.6));
                if(act.k<=0&&!(act.pull?.k>0)){
                    const {approach:a,nextWater,serve,item,food,after,dinner,t,seconds}=act;
                    if(!act.pose){resident.position.x=a.x;resident.position.z=a.z;}cleanup();
                    if(serve)serveSnack(item,food);
                    if(after&&t>=seconds)after();
                    if(dinner){if(earth.satiety(hero())<100)serveSnack(item,dinner,true);else message('Страва в рюкзаку');}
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
        if(has){try{person.play(mood,24,dt,undefined,true);return;}catch{failed.add(mood);}}
        person.play(fallback,24,dt,undefined,true);
    }
    function holdProp(dt){
        const o=act.propObj,book=act.prop==='book',can=act.prop==='can';
        const weight=THREE.MathUtils.smoothstep(act.k,book&&act.spot.pose==='sit'?.59:0,can?.8:book?.98:.3);
        const pour=can?THREE.MathUtils.smoothstep(act.k,.25,.95)*
            (1-THREE.MathUtils.smoothstep(act.t,act.seconds-.55,act.seconds)):0;
        o.visible=!!person.grip&&(book?weight>.06:can?act.k>.3:weight>.05);
        poseResidentProp(person,o,act.prop,weight,pour,act.t);
        if(o.visible)person.life?.focus?.(o.position);
        if(o.visible&&can){
            if(!o.children.length)simpleCan(o);
            const bed=act.waterBed?.bed;
            if(bed)aimWorkHead(person,tmp.set(bed.x,resident.position.y+.08,bed.z),weight);
            if(!act.leaving&&pour>.9)sprinkle(o,dt,bed);
        }
    }
    // Вызывается вместо обычной анимации, пока житель занят предметом.
    function pose(dt){
        if(!act)return false;
        if(act.deliveryStart){
            act.deliveryEnd??=act.propObj.position.clone();
            act.propObj.position.lerpVectors(act.deliveryStart,act.deliveryEnd,THREE.MathUtils.smoothstep(act.t,0,.68));
        }
        if(act.kind==='shower'||act.kind==='bath')bathingOutfit(person,act.k>.45);
        if(act.pose)return act.pose(person,act,dt);
        if(act.rest){poseBedRest(person,act,dt);poseBedQuilt(person,act);return true;}
        if(act.targets&&act.spot.pose==='sit'){
            poseChair(person,act,dt);
            poseTaskHands(person,act);
            if(act.held&&act.propObj)holdProp(dt);
            if(act.mouthProp&&!(act.order&&act.leaving))poseMouthProp(person,act);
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
            // The CMU wash clip lifts a hand to the face. For a sink we need a
            // stable base for both arms. The shower still uses the original clip.
            play(act.kind!=='wash'&&e>(act.mouthProp ? .9 : .5)?mood:'idle',dt);
            p.y=act.from.y;
            if(act.kind==='shower'){
                showerStream(act);
                p.y+=(s.y+.12-act.from.y)*e;
                // Alternate rinsing the hair and rubbing the forearms.
                const j=person.joints,phase=act.t%4.2;
                const rinse=e*THREE.MathUtils.smoothstep(phase,.65,1.45)*(1-THREE.MathUtils.smoothstep(phase,2.65,3.48));
                if(j?.head&&rinse){
                    const size=person.height/1.76;
                    const hand=j.handr,head=j.head.getWorldPosition(tmp);
                    const reach=new THREE.Vector3(.115,.065+.033*Math.sin(act.t*7),-.07+.07*Math.cos(act.t*5))
                        .multiplyScalar(size).applyQuaternion(resident.quaternion).add(head);
                    const pole=new THREE.Vector3(1,.35,-.45).applyQuaternion(resident.quaternion);
                    const delta=reach.sub(hand.getWorldPosition(tmp)).multiplyScalar(rinse);
                    const bend=j.lowerarmr.getWorldPosition(tmp).sub(j.upperarmr.getWorldPosition(new THREE.Vector3())).normalize();
                    fitLimb(j.upperarmr,j.lowerarmr,hand,delta,bend.lerp(pole,rinse));
                }
            }
            // Трясти дерево: руки на стволе, корпус раскачивается (actors.js).
            if(act.kind==='shake'&&typeof poseTreeShake==='function')poseTreeShake(person,act,e);
        }
        if(act.kind==='fridge'||act.kind==='mirror'&&groupOf(act.item.id)==='wardrobe')reachAppliance(act,e);
        poseTaskHands(person,act);
        if(act.recipe&&act.propObj&&(act.stage==null||act.stage>=4))stir(act.propObj,e,act.t);
        if((act.held||act.inHand)&&act.propObj)holdProp(dt);
        if(act.mouthProp)poseMouthProp(person,act);
        return true;
    }
    // The bowl of the spoon follows the food. Its shaft points towards
    // the cook, and the hand follows the same grip throughout the stroke.
    function stir(pan,weight,t){
        const {spoon,h}=pan.userData;
        const phase=t*3.7;
        spoon.position.set(.047*Math.cos(phase),h-.009,.047*Math.sin(phase));
        const tall=THREE.MathUtils.smoothstep(person.height,1.76,1.95);
        spoon.rotation.set(.88-.46*tall+.09*Math.sin(phase),0,-.18+.1*Math.cos(phase));
        if(!person.grip||weight<=0)return;
        const v=(x,y,z)=>new THREE.Vector3(x,y,z);
        const target=spoon.localToWorld(v(0,.286,0));
        const axis=spoon.localToWorld(v(0,.34,0)).sub(target).normalize();
        if(!act.recipe.pot&&!act.recipe.cold){
            const support=pan.localToWorld(v(-.182,h*.8,.182));
            const dir=(x,y,z)=>v(x,y,z).applyQuaternion(pan.quaternion);
            person.grip.l.reach(support,dir(-1,0,1).normalize(),dir(0,-1,0),dir(-.55,-1,.3),weight);
            person.grip.l.close(weight);
        }
        const hand=person.grip.r;
        reachForAction(person,'r',target,axis,v(0,0,-1).applyQuaternion(pan.quaternion),v(.6,-1,.35).applyQuaternion(pan.quaternion),weight);
        hand.close(weight,true);
        // Fit the spoon to the achieved grip as well as the target: the
        // shortest residents cannot always reach across the far side.
        const palm=pan.worldToLocal(hand.point(v())).sub(spoon.position);
        const length=palm.length();
        if(length>.01)spoon.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(v(0,1,0),palm.normalize()),weight);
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
        if(target&&plan?.target===target&&(plan.door||plan.chairItem)){
            cancel();globalThis.GameAudio?.cue?.('error');message('Проход занят. Подойди с другой стороны');return true;
        }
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
        const batch=[...beds];
        return schedule('Полить грядки',()=>startWater(batch));
    }
    function startWater(beds){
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
    // Only offer items on this floor and on the player's plot. Use the
    // same approach, animation and cancellation as a direct tap.
    function care(key){
        const groups=key==='toilet'?['toilet']:key==='sleep'?['bed','daybed','sofa']:['shower','tub','sink'];
        const p=resident.position;
        const candidates=items().filter(it=>groups.includes(groupOf(it.id))&&dist(it,p)<24&&
            Math.abs((it.y||0)-p.y)<1.9&&(!globalThis.landOwns||globalThis.landOwns(it.x,it.z)));
        const rank=it=>groups.indexOf(groupOf(it.id))*25+dist(it,p);
        const item=candidates.sort((a,b)=>rank(a)-rank(b))[0];
        if(!item)return;
        const list=options(item);
        return (key==='sleep'?list.find(o=>o.icon==='🛏')||list.find(o=>o.icon==='😴'):list[0])?.fn;
    }
    // Кровати нет: прилечь прямо здесь. Тот же сон, что и на мебели, только на земле.
    function nap(){
        const p=resident.position,here={x:p.x,z:p.z,y:p.y,yaw:resident.rotation.y};
        if(collision&&![0,1,2,3].some(i=>collision.free(p.x+1.1*Math.sin(here.yaw+i*Math.PI/2),p.z+1.1*Math.cos(here.yaw+i*Math.PI/2),.3))){message('Здесь тесно, чтобы прилечь');return;}
        perform('nap',{spot:{...here,pose:'lie'},approach:here,seconds:12});
    }
    function perform(kind,o){if(kind==="water")cancelWater();return schedule(o.label||labels[kind]||kind,()=>go(kind,o.item||null,o),o.item);}
    // Only local actors can join. Never move another network player's avatar.
    function dine(actor,body,dt){
        if(!act?.dinnerId||act.leaving||!act.table||!actor||!body)return false;
        const {table}=act,guests=act.diners??=new Map();
        if(guests.has(body)&&!guests.get(body))return false;
        let guest=guests.get(body);
        if(!guest){
            if(act.t>1.5||!sameFloor(body.position,table)||dist(body.position,table)>4)return false;
            const chairs=items().filter(o=>groupOf(o.id)==='chair'&&o!==act.item&&sameFloor(o,table)&&dist(o,table)<1.65&&
                !occupant(o)&&![...guests.values()].some(g=>g?.chair===o)&&clear(o,table,[o,table])&&clear(body.position,o,[o]));
            const chair=chairs.sort((a,b)=>dist(a,body.position)-dist(b,body.position))[0];
            if(!chair||dist(body.position,chair)>3.8){guests.set(body,null);return false;}
            const spot=faceSpot(seatSpot(chair),table);
            const from=body.position.clone(),yaw=body.rotation.y;
            // Подходим сбоку от стула, отодвигаем его за спинку и садимся тем же движением, что и герой.
            const rx=Math.cos(chair.rot||0),rz=-Math.sin(chair.rot||0),beside=(chair.size?.x||.45)/2+.28;
            const gate=actor.joints?.footr&&actor.joints.shinr&&actor.joints.hips?[1,-1].map(k=>({x:chair.x+rx*beside*k,z:chair.z+rz*beside*k}))
                .sort((a,b)=>dist(a,from)-dist(b,from)).find(p=>(!collision||collision.free(p.x,p.z))&&clear(from,p,[chair,table])):null;
            const travel=Math.max(.35,dist(from,gate||spot)/1.55);
            // Clone the tray's scene nodes only. Geometry and materials are
            // owned and released by the original, and food is debited once.
            const plate=act.propObj.clone();
            plate.name='guest-serving';
            const radius=Math.max(0,Math.min(table.size.x,table.size.z)/2-.16);
            const distance=dist(spot,table)||1;
            const x=table.x+(spot.x-table.x)*radius/distance,z=table.z+(spot.z-table.z)*radius/distance;
            if(dist({x,z},act.propObj.position)<.26||[...guests.values()].some(g=>g&&dist({x,z},g.plate.position)<.26)){
                guests.set(body,null);return false;
            }
            plate.position.set(x,topAt(table,x,z)+.01,z);
            resident.parent.add(plate);
            let sit=null;
            if(gate){
                const at={...gate,y:from.y,yaw:Math.atan2(from.x-gate.x,from.z-gate.z)};
                sit={kind:'eat',mood:'eat',from:at,spot,k:0,t:0,leaving:false,pull:chairPull(chair,at,collision?.free),
                    person:Object.create(actor,{body:{value:body}})};
            }
            guest={chair,spot,from,yaw,travel,plate,gate,sit,walked:0,start:act.t,x:chair.x,z:chair.z,rot:chair.rot};
            guests.set(body,guest);
            // Обед длится, пока гость успеет подойти, поесть и встать.
            if(sit)act.seconds=Math.min(14,Math.max(act.seconds,act.t+2*travel+(sit.pull?8.6:6)));
        }
        const {chair,from,spot,yaw,travel,start}=guest;
        if(!available(chair)||chair.x!==guest.x||chair.z!==guest.z||chair.rot!==guest.rot){
            guest.plate.removeFromParent();if(guest.sit)placeChair(guest.sit,0);body.position.copy(from);body.rotation.y=yaw;guests.delete(body);return false;
        }
        if(guest.sit){
            const s=guest.sit;
            s.leaving=act.seconds-act.t<travel+(s.pull?2.1:.95);
            if(guest.walked>=1&&(!s.leaving||s.k>0||s.pull?.k>0)){
                if(!advanceChair(s,dt))s.k=THREE.MathUtils.clamp(s.k+(s.leaving?-dt/.91:dt/1.12),0,1);
                poseChair(s.person,s,dt);
                return true;
            }
            guest.walked=THREE.MathUtils.clamp(guest.walked+(s.leaving?-1:1)*dt/travel,0,1);
            const {gate}=guest,k=guest.walked,heading=s.from.yaw+(s.leaving?Math.PI:0);
            body.position.set(from.x+(gate.x-from.x)*k,from.y,from.z+(gate.z-from.z)*k);
            const turn=Math.atan2(Math.sin(heading-body.rotation.y),Math.cos(heading-body.rotation.y));
            body.rotation.y+=turn*(-Math.expm1(-dt*10));
            actor.play(k>0||!s.leaving?'walk':'idle',24,dt);
            return true;
        }
        const time=Math.min(act.t-start,act.seconds-act.t);
        const k=Math.min(1,Math.max(0,time/travel)),sit=THREE.MathUtils.smoothstep(time,travel,travel+.55);
        body.position.lerpVectors(from,spot,k);body.position.y=from.y;
        const leaving=act.seconds-act.t<travel;
        const facing=k<1?Math.atan2(from.x-spot.x,from.z-spot.z)+(leaving?Math.PI:0):spot.yaw;
        body.rotation.y=yaw+Math.atan2(Math.sin(facing-yaw),Math.cos(facing-yaw))*Math.min(1,k*4);
        actor.play(k<1?'walk':actor.has?.('sit_eat')?'sit_eat':'sit',24,dt);
        if(sit&&actor.joints?.thighl){
            actor.joints.thighl.getWorldPosition(tmp);
            body.position.y+=(spot.y+.12-tmp.y)*sit;
        }
        return true;
    }
    function atTable(item){
        const task=plan||act;
        return !!(task?.table&&item&&(item===task.table||item===task.chairItem));
    }
    // A temporary offset keeps swipes and zoom live. It vanishes along the standing-up arc.
    function diningView(yaw,pitch){
        if(!act?.table?.present)return null;
        if(!act.view){
            const seat=act.chairItem.local,angle=act.spot.yaw;
            const side=-Math.sign(seat.x)*Math.cos(seat.r);
            const turn=angle+side*1.1-yaw;
            act.view={yaw:Math.atan2(Math.sin(turn),Math.cos(turn)),pitch:.32-pitch,
                x:-.32*Math.sin(angle),z:-.32*Math.cos(angle),k:0};
        }
        act.view.k=THREE.MathUtils.smoothstep(act.k,0,1);
        return act.view;
    }
    // Готовку видно: камера заходит сбоку, житель не закрывает доску и сковороду.
    function cookView(yaw,pitch){
        if(!act?.recipe||!act.item||!act.spot)return null;
        if(!act.view){
            // Камера стоит напротив того, куда смотрит, поэтому к стороне добавляется пол-оборота.
            const angle=act.spot.yaw,turn=side=>{const a=angle+Math.PI+side*1.15-yaw;return Math.atan2(Math.sin(a),Math.cos(a));};
            // С какой стороны нет холодильника или шкафа, а если свободно с обеих — откуда ближе повернуть.
            const cost=side=>{
                const sx=Math.sin(angle+side*1.15),sz=Math.cos(angle+side*1.15);
                const wall=items().some(o=>{
                    if(o===act.item||!(o.size?.y>1.2))return false;
                    const dx=o.x-act.spot.x,dz=o.z-act.spot.z,along=dx*sx+dz*sz;
                    return along>.3&&along<4&&Math.abs(dx*sz-dz*sx)<1.6;
                });
                return (wall?10:0)+Math.abs(turn(side));
            };
            const right=cost(1),left=cost(-1);
            // Тесно с обеих сторон — смотрим повыше, поверх шкафов.
            act.view={frames:0,heading:angle+Math.PI+(right<left?1.15:-1.15),yaw:0,pitch:(Math.min(right,left)>=10?.9:.42)-pitch,
                x:-.3*Math.sin(angle),z:-.3*Math.cos(angle),k:0};
        }
        // Первую секунду камера ещё сама доворачивается после ходьбы; дальше слушается пальца.
        if(act.view.frames++<60){const turn=act.view.heading-yaw;act.view.yaw=Math.atan2(Math.sin(turn),Math.cos(turn));}
        act.view.k=THREE.MathUtils.smoothstep(act.k,0,1);
        return act.view;
    }
    return {carryPose,schedule,dine,fireLight,clearQueue,get paused(){return paused;},get queued(){return pending.length;},makeProp,kitchen,care,nap,tap,atTable,venueMenu,eatAtTable,diningView,update,pose,water,cancelWater,skipBlocked,perform,canReach,get resting(){return !!act?.targets;},wake:finish,sleepOn:item=>restOn(item,'sleep',30),optionsFor:options,menuAt:(title,opts,e)=>showMenu(title,opts,e?.clientX??innerWidth/2,e?.clientY??innerHeight/2),cancel,closeMenu,get acting(){return !!act;},
        get soundKind(){
            if(!act||act.leaving||act.k<.48)return null;
            // Поки чекаємо на дотик або ріжемо овочі, плита не шкварчить.
            if(act.stage!=null&&(act.stage<3||act.t>=act.until))return null;
            return act.recipe?(groupOf(act.item?.id)==='microwave'?'microwave':'cook'):act.kind;
        },
        get interaction(){return act?.pose||plan?.pose;},get busy(){return !!act||!!plan;},cookHelp,cookPlace,cookView};
}

// A phone is placed from the achieved grip, including during pickup and release.
// Reuse one per caller. It belongs to the actor so removal also removes the prop.
function makeActionPhone(){
    const g=new THREE.Group();g.name='action-phone';
    function panel(w,h,d,z,color){
        const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color,roughness:.38}));
        part.position.z=z;g.add(part);return part;
    }
    panel(.078,.154,.012,0,0x18354d);
    panel(.069,.136,.001,.0065,0x65bdd5);
    panel(.032,.029,.003,-.007,0x162127).position.set(-.016,.052,-.007);
    return g;
}
function poseActionPhone(actor,phone,w,t){
    const {body,joints,grip}=actor;
    const v=(...p)=>new THREE.Vector3(...p),q=body.getWorldQuaternion(new THREE.Quaternion());
    const local=(...p)=>v(...p).applyQuaternion(q),s=actor.height/1.76;
    const head=joints.head.getWorldPosition(v()),ear=head.add(local(.107,-.046,-.012).multiplyScalar(s));
    const target=ear.add(local(.034*(1-w),-.43*(1-w),-.16*(1-w)).multiplyScalar(s));
    const axis=local(.055,.98,.18+.042*Math.sin(t*2)).normalize();
    const normal=local(-1,0,-.14).normalize(),hand=grip.r;
    reachForAction(actor,'r',target,axis,normal,local(.48,-1,-.27),w,'book');
    hand.close(w,'book');
    const x=v().crossVectors(axis,normal).normalize();
    phone.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,axis,normal.crossVectors(x,axis)));
    hand.point(phone.position);
    if(phone.parent){
        phone.parent.worldToLocal(phone.position);
        phone.quaternion.premultiply(phone.parent.getWorldQuaternion(q).invert());
    }
    phone.scale.setScalar(s*THREE.MathUtils.smoothstep(w,0,.35));
}
globalThis.updateActionPhone=(()=>{
    const calls=new WeakMap();
    return (actor,on,dt,blocked=false)=>{
        if(!actor)return;
        let call=calls.get(actor);
        if(!call){
            if(!on||!actor.grip)return;
            call={phone:makeActionPhone(),time:0,k:0};calls.set(actor,call);
            actor.body.add(call.phone);
        }
        call.k=blocked?0:THREE.MathUtils.clamp(call.k+(on?dt:-dt)/.53,0,1);
        call.phone.visible=call.k>0;
        if(call.k)poseActionPhone(actor,call.phone,THREE.MathUtils.smoothstep(call.k,0,1),call.time+=dt);
    };
})();

// Overlay on the two already sampled skeletons. Never translate either collision
// root or change the step phase. Only solve within arm's reach on the same floor.
function createPairPose(){
    let weight=0,mode=null,time=0,previous=null;
    const v=(...p)=>new THREE.Vector3(...p);
    return function pair(a,b,kind,dt){
        if(!a?.grip||!b?.grip||a===b||b!==previous&&!kind){weight=0;previous=null;return false;}
        if(previous!==b||kind&&kind!==mode){previous=b;weight=0;time=0;mode=kind;}
        const A=a.body.getWorldPosition(v()),B=b.body.getWorldPosition(v());
        const forward=B.clone().sub(A).setY(0),distance=forward.length();
        const hug=mode==='hug';
        const near=kind&&distance>.16&&distance<(hug?.56:.86)&&Math.abs(A.y-B.y)<.28;
        weight=THREE.MathUtils.clamp(weight+(near?dt/.48:-dt/.34),0,1);
        if(!weight||distance>1.05||distance<.12||Math.abs(A.y-B.y)>.4){previous=null;weight=0;return false;}
        const w=THREE.MathUtils.smoothstep(weight,0,1);
        time+=dt;forward.normalize();
        const up=v(0,1,0),across=v().crossVectors(forward,up);
        function place(person,side,target,axis,approach,pole){
            const grip=person.grip[side];
            grip.relax(hug?.12:.38,w,.18);
            reachForAction(person,side,target,axis,approach,pole,w);
        }
        if(!hug){
            // Current shoulder positions include arm swing, slope and child scale.
            const shoulder=a.joints.upperarmr.getWorldPosition(v());
            const other=b.joints.upperarml.getWorldPosition(v());
            if(forward.dot(v(1,0,0).transformDirection(a.body.matrixWorld))<.45){weight=0;return false;}
            const mid=shoulder.clone().lerp(other,.5).addScaledVector(across,.06+.028*Math.sin(time*4));
            mid.y=Math.max(shoulder.y-a.height*.304,other.y-b.height*.304,
                Math.min(shoulder.y,other.y)-Math.min(a.height,b.height)*.267)+.017*Math.sin(time*4);
            for(const [p,side,s] of [[a,'r',1],[b,'l',-1]]){
                const pole=forward.clone().multiplyScalar(-s*.35).addScaledVector(across,-.8).addScaledVector(up,-.6);
                place(p,side,mid.clone().addScaledVector(forward,-s*.014),up,forward.clone().multiplyScalar(s),pole);
            }
            return true;
        }
        // Opposite heights on each side prevent the two forearms intersecting.
        for(const [p,other,d] of [[a,b,1],[b,a,-1]]){
            const back=other.joints.chest.getWorldPosition(v());
            const otherSize=other.height/1.76;
            for(const [side,s] of [['r',1],['l',-1]]){
                // With a smaller companion, let the lower arms go around
                // the waist and the higher arms rest on the shoulders.
                const difference=p.height-other.height;
                const unequal=THREE.MathUtils.smoothstep(Math.abs(difference),.12,.60);
                const goal=back.clone().addScaledVector(forward,d*(.115-.147*unequal)*otherSize)
                    .addScaledVector(across,s*d*.105*otherSize);
                goal.y+=otherSize*(.055+s*.087+.014*Math.sin(time*3))+
                    unequal*THREE.MathUtils.clamp(difference*.53,-.42,.17);
                const pole=across.clone().multiplyScalar(s*d).addScaledVector(up,-.32);
                place(p,side,goal,up,forward.clone().multiplyScalar(-d).addScaledVector(up,-.6*unequal),pole);
            }
        }
        return true;
    };
}
// One serving, shared by the book, tray and table. Dimensions in metres.
function homePlate(T,id,recipe){
    const g=new T.Group(),food=new T.Group(),materials=new Map();
    g.name=id;
    const round=new T.SphereGeometry(1,16,10),disc=new T.CylinderGeometry(1,.96,1,40);
    function piece(geo,color,x,y,z,w,h,d,parent=food){
        if(!materials.has(color))materials.set(color,new T.MeshStandardMaterial({color,roughness:.48}));
        const o=new T.Mesh(geo,materials.get(color));
        o.position.set(x,y,z);o.scale.set(w,h,d);o.castShadow=true;parent.add(o);return o;
    }
    const soup=recipe.pot&&id!=='dumplingsCooked',y=soup?.065:.031;
    piece(new T.CylinderGeometry(.142,.093,soup?.069:.026,48),0xfff8ec,0,soup?.027:.006,0,1,1,1,g);
    g.add(food);
    piece(new T.TorusGeometry(.139,.003,6,48),0x23666a,0,y-.006,0,1,1,1,g).rotation.x=Math.PI/2;
    if(id==='dumplingsCooked'){
        for(let i=0;i<6;i++){
            const a=i*Math.PI/3;
            const dumpling=piece(new T.SphereGeometry(1,18,10,0,Math.PI),0xffe8b2,.069*Math.cos(a),.026,.069*Math.sin(a),.034,.024,.053);
            dumpling.rotation.y=Math.PI/2-a;
        }
    }else if(id==='pancakesCooked'){
        for(let i=0;i<5;i++)piece(disc,i%2?0xe7aa50:0xc78136,.004*Math.sin(i),.026+.009*i,0,.105,.009,.105);
        piece(new T.BoxGeometry(1,1,1),0xffeb86,0,.072,0,.04,.013,.035).rotation.y=.32;
    }else{
        if(!recipe.cold)piece(disc,recipe.color,0,y-.006,0,.123,.014,.123);
        if(['pieCooked','pizzaCooked'].includes(id)){
            piece(new T.TorusGeometry(.112,.012,9,36),0xd88939,0,y+.005,0,1,1,1).rotation.x=Math.PI/2;
        }
        const colors=recipe.fish?[0xeb8941,0xb0582a]:({
            saladCooked:[0x417521,0xb42812,0x9aca52],pieCooked:[0x342040,0x5e314b],
            pizzaCooked:[0xb42211,0xffda80,0x8b5125],borschtCooked:[0xba2234,0xe67932,0x51803b],
            compoteCooked:[0xffcc77,0xe59636],jamCooked:[0xa50c30,0xd33045],
            mushroomCooked:[0xe18c24,0x9a5223]
        })[id]||[0xe4792c,0x72923c,0xffdfa0];
        for(let i=0;i<15;i++){
            const a=i*2.4,r=.025*Math.sqrt(i);
            piece(round,colors[i%colors.length],r*Math.cos(a),y+(recipe.cold?.022:.006),r*Math.sin(a),
                recipe.cold?.034:.019,recipe.cold?.021:.007,.016).rotation.y=a;
        }
        if(id==='borschtCooked')piece(round,0xfff7da,0,y+.015,0,.032,.012,.026);
        if(id==='pieCooked')for(let i=-2;i<=2;i++)for(let j=0;j<2;j++)
            piece(round,0xf1b35c,j?0:i*.037,y+.02,j?i*.037:0,.007,.007,.113-.009*i*i).rotation.y=j*Math.PI/2;
    }
    return g;
}
