'use strict';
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
    const sliders=geo.morphAttributes.position?.length||0;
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
            slots.push({key,weights,index:dict[key]});
        }
        return result;
    }
    const mouth=['smile','open','sad'],forehead=['brow','frown'],lids=['squint','winkL','winkR'];
    const face=targets(skin,[...mouth,...forehead,...lids]);
    // A signed side makes the mouth spread symmetrically and keeps its centre fixed.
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
        face.smile.setXYZ(i,
            mm*side*(3.62*corner+1.13*cheek+Math.min(1,a*.10)*part*1.41),
            mm*(3.84*corner+3.3*cheek+part*(jaw?-(4.20+.77*inside):3.26+1.14*inside)-1.94*jawline),
            mm*(2.75*cheek-2.5*corner-1.32*fold-.95*jawline-.73*inside*part-recess));
        face.open.setXYZ(i,
            -mm*side*(2.45*corner+Math.min(1,a*.1)*part),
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
            attr.squint.setXYZ(i,0,mm*sq*(-gap*.39+.025*u-y)*.87,.96*mm*sq);
        }
    }
    upperFace(skin,face);
    if(lashes)upperFace(lashes,targets(lashes,lids));
    if(brows)upperFace(brows,targets(brows,[...forehead,'sad']));
    const motion=Emotions.create();
    let mouthMesh,dirty=true,current;
    // Use only the user's permanent shape sliders when fitting the dental arch.
    function point(i){
        const v=new THREE.Vector3().fromBufferAttribute(p,i),d=new THREE.Vector3();
        for(let t=0;t<sliders;t++){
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
    function eyelids(blink){
        if(!current)return;
        for(const s of slots)if(s.key==='winkL'||s.key==='winkR'||s.key==='squint')
            s.weights[s.index]=(1-blink)*current[s.key];
    }
    const head=skin.skeleton.bones.findIndex(b=>b.name==='head');
    function dispose(){
        if(!mouthMesh)return;
        mouthMesh.parent.removeFromParent();
        mouthMesh.geometry.dispose();
        mouthMesh.material.dispose();
        mouthMesh=null;
    }
    return {...motion,eyelids,dispose,refit(){dirty=true;},update(dt){
        current=motion.update(dt);
        for(const s of slots)s.weights[s.index]=current[s.key];
        const opening=current.smile+current.open;
        if(opening>.008&&head>=0){
            if(!mouthMesh){
                mouthMesh=residentMouth();
                skin.skeleton.bones[head].add(mouthMesh.parent);
            }
            if(dirty)fit();
            mouthMesh.visible=true;
            mouthMesh.morphTargetInfluences[0]=.129*current.smile+.77*current.open;
        }else if(mouthMesh)mouthMesh.visible=false;
    }};
}

// The dark back wall and both rows of teeth share a single draw call.
// Curved bevels and side shading keep the incisors separate at portrait scale.
function residentMouth(){
    const xyz=[],colors=[],index=[],delta=[];
    const arch=x=>-.022*x*x;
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
        const widths=bottom?[5.4,5.6,5.55,4.45]:[7.35,5.85,4.72,3.72];
        for(let k=0;k<4;k++){
            const width=widths[k],base=xyz.length/3;
            for(let r=0;r<5;r++)for(let j=0;j<7;j++){
                const u=[-1,-.93,-.62,0,.62,.93,1][j];
                const t=[0,.062,.35,.78,1][r];
                const x=side*(start+width*.5+u*(width*.5-.017)*(1-.057*(1-t)**6));
                const y=(bottom?-1.03:-.54)+.003*x*x+(bottom?-1:1)*(t*8.4+.50*u**6+.24*k);
                const z=arch(x)-(bottom?4.13:3.25)-.59*u*u-.38*(1-t)**4;
                const c=(bottom?.34:.63)*(1-.36*u**6)*(1-.22*(1-t)**8)*(1-.67*t*t)*(1-.20*k);
                vertex(x,y,z,c,c*.91,c*.82,bottom);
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
