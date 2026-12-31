'use strict';
// Tempo in seconds, lip parting and lid compression as fractions. The
// corner lift, spread, difference between sides and widths are millimetres.
const smileProfiles={
    resident:{riseTime:.27,part:.94,lids:.206,pause:1.26,laughPeriod:.36,lift:5.10,spread:3.9,tilt:.45,cheek:4.2,incisor:7.38,shade:.96,rest:{smile:.46,frown:.10}},
    lina:    {riseTime:.32,part:.88,lids:.134,pause:1.43,laughPeriod:.395,lift:4.16,spread:1.9,tilt:-.55,cheek:3.3,incisor:6.66,shade:.89,rest:{smile:.38}},
    ilya:    {riseTime:.25,part:.90,lids:.149,pause:1.12,laughPeriod:.335,lift:4.28,spread:2.5,tilt:1.08,cheek:3.2,incisor:7.83,shade:.87,rest:{smile:.36}},
    mark:    {riseTime:.29,part:.97,lids:.257,pause:1.35,laughPeriod:.38,lift:5.26,spread:3.4,tilt:-.68,cheek:4.6,incisor:7.61,shade:.74,rest:{smile:.52,frown:-.30}}
};
// Shared atlas coordinates identify the same lip and lid loops on all four
// adult heads. Deltas are in millimetres, in the original skin bind frame.
function residentExpressions(scene,skin){
    let lashes,brows;
    scene.traverse(mesh=>{
        if(!mesh.isSkinnedMesh||mesh.name.startsWith('worn-'))return;
        const g=mesh.geometry,uv=g.attributes.uv;
        if(!uv)return;
        const x=2048*uv.getX(0),y=2048*uv.getY(0);
        if(g.userData.refined||(!skin&&x<1024&&y<1024))skin=mesh;
        if(x>1550&&x<1590&&y>1024&&y<1080)lashes=mesh;
        if(x>1495&&x<1529&&y>1040&&y<1073||x>1024&&x<1425&&y>1472&&y<1873)brows=mesh;
    });
    if(!skin)return null;
    const geo=skin.geometry,{position:p,uv}=geo.attributes;
    if(geo.morphAttributes.position?.length&&!geo.morphTargetsRelative)return null;
    function near(u,v){
        let distance=Infinity,index=0;
        for(let i=0;i<p.count;i++){
            const d=(uv.getX(i)*2048-u)**2+(uv.getY(i)*2048-v)**2;
            if(d<distance){distance=d;index=i;}
        }
        return index;
    }
    const top=near(854,496),bottom=near(863,495),upper=near(926,529),lower=near(933,529),edge=near(930,506);
    const ex=Math.abs(p.getX(top)),ey=p.getY(top),ez=p.getZ(top),mm=ex/28.3;
    const cy=(p.getY(upper)+p.getY(lower))*.5,cz=(p.getZ(upper)+p.getZ(lower))*.5;
    const half=Math.abs(p.getX(edge)),gap=(ey-p.getY(bottom))/mm;
    if(!(mm>.0006&&mm<.0015&&half>.014&&half<.035))return null;
    // Append without rebinding the editor's shape arrays or animation tracks.
    const slots=[],smooth=THREE.MathUtils.smoothstep;
    function targets(mesh,keys){
        const g=mesh.geometry,weights=mesh.morphTargetInfluences??=[],dict=mesh.morphTargetDictionary??={};
        const list=g.morphAttributes.position??=[];
        g.morphTargetsRelative=true;
        const result={};
        for(const key of keys){
            if(dict[key]==null){
                const a=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
                a.name=key;dict[key]=list.length;
                list.push(a);weights.push(0);
            }
            result[key]=list[dict[key]];
            // Номер формы берём из словаря: после Person.freeze он меньше.
            slots.push({key,weights,get index(){return dict[key];}});
        }
        return result;
    }
    const style=smileProfiles[geo.userData.portrait]||smileProfiles.resident;
    const mouth=['smile','lipPart','open','sad'],forehead=['brow','frown'],lids=['squint','winkL','winkR'];
    const face=targets(skin,[...mouth,...forehead,...lids]);
    // Use the fitted MakeHuman CC0 delta for rounded vowels when available.
    // Read the displacement once, never animate the saved mouth-width slider.
    const narrow=geo.morphAttributes.position.find(a=>a.name==='mouth_width-');
    // The smile can lift both corners with lips still touching. A second
    // shape separates the lips without stretching the whole face.
    for(let i=0;i<p.count;i++){
        const x=p.getX(i)/mm,y=(p.getY(i)-cy)/mm,z=(p.getZ(i)-cz)/mm;
        if(Math.abs(x)>78||y< -75||y>66||z< -54||z>33)continue;
        const a=Math.abs(x),side=Math.sign(x),u=2048*uv.getX(i),v=2048*uv.getY(i);
        const spot=(cx,ry,w,h)=>Math.exp(-(((a-cx)/w)**2+((y-ry)/h)**2));
        const front=smooth(z,-51,-19),corner=spot(22,2,14,13)*front;
        const cheek=spot(36,24,19,19)*front;
        const fold=spot(27-.53*y,8,3.7,13)*front;
        // The mouth lining occupies a separate UV island. The duplicated
        // seam vertices must follow the outer lip before the lining recedes.
        const lining=v>920&&u>730&&u<970;
        const lowerLining=Math.abs(u-860)<34;
        const rim=u>909&&u<953&&Math.abs(v-529)<25;
        const jaw=lining?Number(lowerLining):rim?Number(u>=930):1-smooth(y,-5,6);
        const inside=lining?1:rim?1-smooth(Math.abs(u-930),4,13):0;
        const part=front*(1-smooth(a*mm/half,.34,1.04))*(lining?1:rim?1-smooth(Math.abs(u-930),8,19):0);
        const recess=lining?10.5*smooth(Math.abs(y-.004*a*a),.42,2.86)*front:0;
        const jawline=spot(0,-22,35,22)*front;
        const tilt=style.tilt*side*smooth(a,0,19);
        const dimple=spot(26,3.1,4.4,4.6)*front;
        const arch=spot(0,1,6.5,10)*front;
        face.smile.setXYZ(i,
            mm*side*((style.spread+.31*tilt)*corner+.92*cheek+Math.min(1,a*.10)*part*.92),
            mm*((style.lift+tilt)*corner+(style.cheek+.49*tilt)*cheek+.88*arch),
            mm*(2.53*cheek-2.17*corner-1.22*fold-1.22*dimple+.42*arch));
        face.lipPart.setXYZ(i,
            mm*side*.42*corner,
            mm*(part*(jaw?-(4.14+.80*inside):3.36+1.18*inside)-1.84*jawline),
            -mm*(.95*jawline+1.1*inside*part+recess));
        face.open.setXYZ(i,
            narrow?narrow.getX(i)*.56:-mm*side*(2.45*corner+Math.min(1,a*.1)*part),
            mm*(part*(jaw?-10.1:2.56)-6.2*jawline-.8*corner),
            mm*(1.6*corner-2.75*jawline+.58*part-recess));
        face.sad.setXYZ(i,-mm*side*1.09*corner,-mm*(4.8*corner+.85*cheek)+mm*part*.94,mm*(1.35*corner+1.63*jawline));
    }
    function upperFace(mesh,attr){
        const pos=mesh.geometry.attributes.position;
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i)/mm,a=Math.abs(x),u=a-28.3,y=(pos.getY(i)-ey)/mm,z=(pos.getZ(i)-ez)/mm;
            if(a>66||y< -29||y>60||z< -36||z>24)continue;
            if(attr.brow){
                const zone=mesh===brows?1:smooth(y,2,10)*(1-smooth(y,22,48))*smooth(z,-33,-14);
                const w=zone*smooth(a,0,13)*(1-smooth(a,41,60)),inner=1-smooth(a,9,41);
                attr.brow.setXYZ(i,0,mm*w*(4.25+1.85*inner),mm*w*.32);
                attr.frown.setXYZ(i,-Math.sign(x)*mm*w*2*inner,mm*w*(1.51-6.52*inner),mm*w*inner*.82);
                if(attr.sad)attr.sad.setY(i,attr.sad.getY(i)+mm*w*(6.3*inner-1.55));
            }
            if(!attr.squint||Math.abs(u)>19||y>9||y< -23)continue;
            const w=(1-smooth(Math.abs(u),11,18))*smooth(z,-17,-8);
            const line=-gap*.69+.05*u+.008*u*u;
            const lid=w*(1-smooth(Math.abs(y+gap*.5-.05*u),gap*.56,10));
            const wink=side=>side.setXYZ(i,0,mm*lid*(line-y),1.05*mm*lid);
            wink(x>0?attr.winkL:attr.winkR);
            const sq=w*(1-smooth(Math.abs(y+gap*.6),gap*.62,15));
            const lift=1+Math.sign(x)*style.tilt*.085;
            attr.squint.setXYZ(i,0,mm*sq*(-gap*.31+.025*u-y)*.87*lift,.96*mm*sq);
        }
    }
    upperFace(skin,face);
    if(lashes)upperFace(lashes,targets(lashes,lids));
    if(brows)upperFace(brows,targets(brows,[...forehead,'sad']));
    const motion=Emotions.create(style);
    let mouthMesh,dirty=true,current;
    // Use only the user's permanent shape sliders when fitting the dental arch.
    function point(i){
        const v=new THREE.Vector3().fromBufferAttribute(p,i),d=new THREE.Vector3();
        for(let t=0,own=skin.morphTargetDictionary.smile;t<own;t++){
            const weight=skin.morphTargetInfluences[t];
            if(weight)v.addScaledVector(d.fromBufferAttribute(geo.morphAttributes.position[t],i),weight);
        }
        return v;
    }
    function fit(){
        const center=point(upper).lerp(point(lower),.5);
        const width=Math.abs(point(edge).x),anchor=mouthMesh.parent;
        anchor.matrix.copy(skin.skeleton.boneInverses[head]).multiply(skin.bindMatrix)
            .multiply(new THREE.Matrix4().makeTranslation(0,center.y,center.z))
            .scale(new THREE.Vector3(width/23,mm,mm));
        anchor.matrixWorldNeedsUpdate=true;
        dirty=false;
    }
    const head=skin.skeleton.bones.findIndex(b=>b.name==='head');
    // Зубы ставим сразу, спрятанными: житель готовится для видеокарты (gpu-warm.js)
    // вместе с ними. Раньше они появлялись при первой улыбке или фразе, и программа
    // зубов собиралась прямо в кадре — рывок, когда кто-то впервые открывал рот
    // (стенд 22.12: «Dental arch» у самого героя после переноса). Подгонка по месту —
    // как раньше, при первом показе (dirty), а сейчас только чтобы спрятанные зубы
    // были внутри головы и не раздували её рамку (Box3.setFromObject их считает).
    if(head>=0){
        mouthMesh=residentMouth(style);
        skin.skeleton.bones[head].add(mouthMesh.parent);
        fit();dirty=true;
        mouthMesh.visible=false;
    }
    function eyelids(blink){
        if(!current)return;
        for(const s of slots)if(s.key==='winkL'||s.key==='winkR'||s.key==='squint')
            s.weights[s.index]=(1-blink)*current[s.key];
    }
    // Short dialogue, timed by the text rather than an audio clock. A pair
    // of existing lip/jaw weights per letter. No new morphs or frame timers.
    let speech=null;
    function speak(text,seconds){
        if(!text){speech=null;return;}
        // The player's short prompt has to yield to the incoming reply.
        // Cap its syllables instead of speeding up an entire sentence.
        const count=seconds?Math.max(2,Math.round(seconds/.075)-1):74;
        const line=text.slice(0,count).toLowerCase();
        const beats=[[0,0]];
        for(const ch of line){
            if(/[аяa]/u.test(ch))beats.push([.36,.39]);
            else if(/[оёуюou]/u.test(ch))beats.push([.06,.41]);
            else if(/[иеыэієїei]/u.test(ch))beats.push([.45,.06]);
            else if(/[пбмpbm ]/u.test(ch))beats.push([0,0]);
            else if(/[.,?!…—]/u.test(ch))beats.push([0,0],[0,0]);
            else beats.push([.14,.04]);
        }
        beats.push([0,0]);
        const duration=seconds||Math.min(5.6,Math.max(.4,beats.length*.074));
        speech={beats,duration,time:0};
    }
    function dispose(){
        if(!mouthMesh)return;
        mouthMesh.parent.removeFromParent();
        mouthMesh.geometry.dispose();
        mouthMesh.material.dispose();
        mouthMesh=null;
    }
    // В покое лицо приветливое: уголки губ чуть вверх, хмурая складка расправлена.
    // Ползунок игрока прибавляется к этой позе, грусть и злость её убирают.
    let cheer=0;
    const calm=(key,v)=>{
        // Уставший или грустный житель не улыбается, довольный улыбается чуть шире.
        const {sad,frown,open}=current,free=Math.max(0,1-4*sad-3*frown-1.5*open);
        const rest=(style.rest?.[key]||0)*free*(key==='smile'?Math.max(0,1+cheer*(cheer<0?1.6:.3)):1);
        if(key==='sad'&&cheer<0)return Math.max(v,-.3*cheer*(1-current.active));
        return key==='smile'?rest+v*(1-rest):rest<0?v+rest:Math.max(v,rest);
    };
    current=motion.update(0);
    for(const s of slots)s.weights[s.index]=calm(s.key,current[s.key]);
    return {...motion,eyelids,dispose,speak,cheer(v){cheer=v;},preview(...args){speech=null;motion.preview(...args);},refit(){dirty=true;},update(dt){
        current=motion.update(dt);
        let {lipPart,open}=current;
        if(speech){
            const {beats,duration}=speech;
            if(Number.isFinite(dt)&&dt>0)speech.time+=dt;
            const t=speech.time;
            if(t>=duration)speech=null;
            else {
                const phase=t/duration*(beats.length-1),k=Math.min(beats.length-2,Math.floor(phase));
                const f=smooth(phase-k,0,1),weight=smooth(Math.min(t,duration-t),0,.10);
                const a=beats[k],b=beats[k+1];
                lipPart+=weight*(a[0]+(b[0]-a[0])*f-lipPart);
                open+=weight*(a[1]+(b[1]-a[1])*f-open);
            }
        }
        for(const s of slots)s.weights[s.index]=calm(s.key,current[s.key]);
        if(speech){
            const dict=skin.morphTargetDictionary;
            skin.morphTargetInfluences[dict.lipPart]=lipPart;
            skin.morphTargetInfluences[dict.open]=open;
        }
        const opening=lipPart+open;
        if(opening>.008&&head>=0){
            if(!mouthMesh){
                mouthMesh=residentMouth(style);
                skin.skeleton.bones[head].add(mouthMesh.parent);
            }
            if(dirty)fit();
            mouthMesh.visible=true;
            mouthMesh.morphTargetInfluences[0]=.052*lipPart+.77*open;
        }else if(mouthMesh)mouthMesh.visible=false;
    }};
}

// The dark back wall and both rows of teeth share a single draw call.
// Curved bevels and side shading keep the incisors separate at portrait scale.
function residentMouth(style=smileProfiles.resident){
    const xyz=[],colors=[],index=[],delta=[];
    const arch=x=>-.025*x*x;
    function vertex(x,y,z,r,g,b,jaw=false){
        xyz.push(x,y,z);colors.push(r,g,b);
        delta.push(0,jaw?-12:0,jaw?-1.25:0);
    }
    function bridge(i,n){index.push(i,i+1,i+n,i+1,i+n+1,i+n);}
    for(let row=0;row<=3;row++){
        for(let j=0;j<=32;j++){
            const x=(j-16)*[.85,1.44,1.68,1.32][row];
            vertex(x,[-17,-6,3.6,10][row],arch(x)-10,[.026,.029,.012,.034][row],.003,.006);
            if(j<32&&row<3)bridge(row*33+j,33);
        }
    }
    for(const bottom of [false,true])for(const side of [-1,1]){
        let start=0;
        const widths=bottom?[5.4,5.6,5.55,4.45]:[style.incisor,5.75,4.82,3.72];
        for(let k=0;k<4;k++){
            const width=widths[k]+side*style.tilt*(k%2?-.2:.19),base=xyz.length/3;
            for(let r=0;r<5;r++)for(let j=0;j<7;j++){
                const u=[-1,-.93,-.62,0,.62,.93,1][j];
                const t=[0,.062,.35,.78,1][r];
                const x=side*(start+width*.5+u*(width*.5-.005)*(1-.027*(1-t)**6));
                const edge=bottom?.24*k:[0,.56,.12,.38][k];
                const y=(bottom?-1.10:-.71)+.006*x*x+.016*style.tilt*x+
                    (bottom?-1:1)*(t*8.4+.42*u**6+edge+.065*u*side);
                const z=arch(x)-(bottom?4.42:3.37)-.39*u*u-.40*(1-t)**4;
                const c=(bottom?.26:.73)*style.shade*(1-.17*u**6)*(1-.11*(1-t)**8)*(1-.70*t*t)*(1-.20*k);
                vertex(x,y,z,c,c*.938,c*.867,bottom);
                if(j<6&&r<4)bridge(base+r*7+j,7);
            }
            start+=width;
        }
    }
    const g=new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.morphTargetsRelative=true;
    const lower=new THREE.Float32BufferAttribute(delta,3);
    lower.name='Lower jaw';
    g.morphAttributes.position=[lower];
    g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.7,side:THREE.DoubleSide}));
    mesh.name='Dental arch';
    mesh.material.forceSinglePass=true;
    const anchor=new THREE.Group();
    anchor.matrixAutoUpdate=false;anchor.add(mesh);
    return mesh;
}
