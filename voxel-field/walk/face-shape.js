'use strict';
const ResidentFace=(()=>{
    const keys=Object.keys(ResidentWardrobe.ranges);
    const defaults=()=>Object.fromEntries(keys.map(k=>[k,-1]));
    const storage=id=>'riverside.face.v1.'+id;
    const session=new Map();
    function read(id){
        if(session.has(id))return {...session.get(id)};
        const result=defaults();
        try{
            const value=JSON.parse(localStorage.getItem(storage(id)));
            const previousLips=[0,7,2,7,5,4,0,1,3,2,5,7,1,6,4,0,5,3];
            if(!value?.version&&Number.isInteger(value?.lips)&&value.lips>=8&&value.lips<26)result.lips=previousLips[value.lips-8];
            for(const k of keys)if(Number.isInteger(value?.[k])&&value[k]>=0&&value[k]<ResidentWardrobe.ranges[k])result[k]=value[k];
        }catch{}
        return result;
    }
    const portraits=new Map();
    function portrait(id){
        if(portraits.has(id))return portraits.get(id);
        try{const saved=JSON.parse(localStorage.getItem(storage(id)));
            if(!saved?.version&&(saved?.expression>=0||saved?.lips>=0||saved?.ears>=0))return null;
            const data=saved?.portrait;
            return typeof data==='string'&&data.startsWith('data:image/jpeg;base64,')?data:null;
        }catch{return null;}
    }
    function save(id,value,image){
        const settings=defaults();
        for(const k of keys)if(Number.isInteger(value[k])&&value[k]>=0&&value[k]<ResidentWardrobe.ranges[k])settings[k]=value[k];
        if(keys.every(k=>settings[k]===-1))image=null;
        portraits.set(id,image);
        session.set(id,settings);
        try{localStorage.setItem(storage(id),JSON.stringify({...settings,version:2,portrait:image}));}catch{}
    }
    let swatches;
    function artwork(){
        if(!swatches){
            const img=new Image();img.src='../ui/faces.webp';
            swatches=img.decode().then(()=>img).catch(error=>{swatches=null;throw error;});
        }
        return swatches;
    }
    // UVs on all four MakeHuman skins share the same rotated head island.
    const noseShapes=[[1,.002],[.80,.008],[1.24,-.004],[1.32,.009],[.96,-.005],[.88,.004],[1.22,.013],[.82,-.006]];
    const lipShapes=[[1,.98],[1.03,.78],[1.05,1.17],[1.08,1.02],[.95,.98],[1,1.09],[1.07,1.20],[1.04,.91]];
    noseShapes.push([1.08,.006],[.93,.001],[.96,.008],[1.04,-.003],[1.10,.009],[.89,-.004],
        [1.14,.006],[1.03,-.003],[1.19,.007],[1.25,.011],[1.09,.004],[1.21,-.005],
        [1.34,.008],[1.30,.003],[1.35,.012],[1.19,.014],[1.25,.005],[1.22,-.002]);
    const earShapes=[[1,1,0],[1.06,1.08,.001],[.87,1.12,.003],[1.15,.98,.002],[.90,.88,-.001],
        [.93,1.21,.003],[.89,.87,0],[.82,1.10,.001],[1.25,1.02,.004],[1.05,.91,0]];
    const lipColors=['#995e57','#955951','#8b5053','#b55b57','#a36b78','#804b4b','#875052','#9e635c'];
    const irises=[[118,68,45],[148,113,56],[74,146,185],[94,150,86],[174,116,48],[117,140,150],[73,45,34],[142,147,64]];
    function prepare(scene,id){
        let skin,brows,eyes,originalHair,originalClothes;
        scene.traverse(mesh=>{
            if(!mesh.isSkinnedMesh)return;
            const uv=mesh.geometry.attributes.uv;
            const x=uv.getX(0)*2048,y=uv.getY(0)*2048;
            if(x<1024&&y<1024)skin=mesh;
            if(x>=1024&&y<1024)originalClothes=mesh;
            if(x<1024&&y>=1024)originalHair=mesh;
            if(x>=1024&&x<1425&&y>=1024&&y<1425)eyes=mesh;
            if(id==='resident'?(x>=1496&&x<1529&&y>=1040&&y<1073):(x>=1024&&x<1425&&y>=1472&&y<1873))brows=mesh;
        });
        if(!skin)return null;
        const geo=skin.geometry,pos=geo.attributes.position,uv=geo.attributes.uv;
        const source=skin.material.map;
        const samples=[];
        function closestUV(targetU,targetV=530){
            let best=0,distance=Infinity;
            for(let i=0;i<pos.count;i++){
                const d=(2048*uv.getX(i)-targetU)**2+(2048*uv.getY(i)-targetV)**2;
                if(d<distance){distance=d;best=i;}
            }
            return best;
        }
        const landmark=closestUV(867);
        const center=(u,v)=>new THREE.Vector3().fromBufferAttribute(pos,closestUV(u,v));
        const noseCenter=center(895),lipCenter=center(931);
        const earSamples=[];
        const ears=[671,387].map(v=>({center:center(860,v),lobe:center(884,v),helix:center(842,v)}));
        const outfit=ResidentClothing.fit(skin,originalClothes);
        const wear=ResidentWardrobe.headwear(skin,center(867),center(670),center(865,387),id,ears);
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
            const side=Math.sign(x),ear=ears[x<0?0:1].center;
            const outward=side*(x-ear.x);
            const radius=((y-ear.y)/.043)**2+((z-ear.z)/.030)**2;
            if(outward>-.015&&radius<1){
                // Keep the attachment to the skull still; smoothly taper the free outer ear.
                const t=Math.min(1,(outward+.015)/.017);
                const weight=t*t*(3-2*t)*(1-radius)**2;
                earSamples.push([i,x,y,z,side,weight,ear.y]);
            }
            if(Math.abs(x)>.07||Math.abs(y-noseCenter.y)>.08||Math.abs(z-noseCenter.z)>.06)continue;
            // Adjacent faces may live on different UV islands around lips and nostrils.
            const weight=(c,rx,ry,rz)=>Math.exp(-(((x-c.x)/rx)**2+((y-c.y)/ry)**2+((z-c.z)/rz)**2));
            samples.push([i,x,y,z,weight(noseCenter,.023,.019,.033),weight(lipCenter,.033,.011,.024)]);
        }
        const canvas=document.createElement('canvas');canvas.width=canvas.height=2048;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        const texture=source.clone();
        // Texture.clone shares Source in Three.js. Give this instance its own pixels.
        texture.source=new THREE.Source(canvas);
        const original=source.image;
        // Only the face and eyes use the paint canvas. Hair and eyelashes keep
        // their original alpha-tested texture, even when sharing the source material.
        const faceMaterial=skin.material.clone();
        skin.material=faceMaterial;
        if(eyes)eyes.material=faceMaterial;
        let lastPaint='', lastShape='-1,-1,-1';
        function apply(face,sheet,images={}){
            wear.apply(face,images);outfit.apply(face,images);
            if(originalHair)originalHair.visible=!(face.hair>=0||face.hat>=0||ResidentClothing.hood(face.outfit));
            const nose=noseShapes[face.nose]||[1,0],lip=lipShapes[face.lips]||[1,1];
            const geometryKey=[face.nose,face.lips,face.ears??-1].join(',');
            if(geometryKey!==lastShape){
                lastShape=geometryKey;
                for(const [i,x,y,z,n,l] of samples){
                    pos.setXYZ(i,x*(1+(nose[0]-1)*n+(lip[0]-1)*l),y+(lip[1]-1)*(y-lipCenter.y)*l,z+nose[1]*n);
                }
                const [width,height,offset]=earShapes[face.ears]||[1,1,0];
                for(const [i,x,y,z,side,w,cy] of earSamples){
                    pos.setXYZ(i,x+side*w*(offset+(width-1)*.021),y+w*(height-1)*(y-cy),z);
                }
                pos.needsUpdate=true;
                // Preserve the authored smooth normals at split UV vertices.

            }
            if(brows)brows.visible=face.brows<0;
            const paint=[face.eyes,face.brows,face.lips].join(',');
            if(paint===lastPaint)return;
            lastPaint=paint;
            if(face.eyes<0&&face.brows<0&&face.lips<0){
                faceMaterial.map=source;
                return;
            }
            ctx.clearRect(0,0,canvas.width,canvas.height);
            ctx.drawImage(original,0,0);
            if(face.eyes>=0){
                const side=id==='resident'?384:400;
                for(const [cx,cy] of [[.28,.70],[.71,.29]]){
                    const radius=side*.114,left=Math.round(1024+cx*side-radius),top=Math.round(1024+cy*side-radius);
                    const size=Math.round(radius*2),patch=ctx.getImageData(left,top,size,size),pixels=patch.data;
                    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
                        const r=Math.hypot(x-radius,y-radius)/radius,j=(y*size+x)*4;
                        const light=pixels[j]*.5+pixels[j+1]*.4+pixels[j+2]*.1;
                        if(r>=1||light<14||light>165)continue;
                        const mix=Math.min(1,(1-r)*12,(light-14)/14);
                        const color=irises[face.eyes];
                        for(let c=0;c<3;c++)pixels[j+c]+=(color[c]*(.29+light/110)-pixels[j+c])*mix;
                    }
                    ctx.putImageData(patch,left,top);
                }
            }
            ctx.save();ctx.transform(0,-1,1,0,640,850);
            if(face.brows>=0)ctx.drawImage(sheet,face.brows*144,0,144,72,263,173,115,53);
            ctx.restore();
            if(face.lips>=0){
                // Tint only existing lip pigment, without drawing a new outline or seam.
                const patch=ctx.getImageData(908,504,43,53),pixels=patch.data;
                const color=new THREE.Color(lipColors[face.lips]).convertLinearToSRGB();
                for(let j=0;j<pixels.length;j+=4){
                    const u=908+j/4%43,v=504+Math.floor(j/4/43);
                    const region=Math.max(0,1-((u-930)/18)**2-((v-529)/23)**2);
                    const pigment=Math.min(1,Math.max(0,(pixels[j+2]-pixels[j+1]+10)/25));
                    const blend=.28*region*pigment;
                    const lum=.42*pixels[j]+.44*pixels[j+1]+.14*pixels[j+2];
                    const targetLum=255*(.42*color.r+.44*color.g+.14*color.b);
                    for(const [k,c] of [color.r,color.g,color.b].entries())pixels[j+k]+=(255*c+lum-targetLum-pixels[j+k])*blend;
                }
                ctx.putImageData(patch,908,504);
            }
            texture.needsUpdate=true;
            faceMaterial.map=texture;
        }
        return {apply,focus(){
            scene.updateMatrixWorld(true);
            const point=new THREE.Vector3();skin.getVertexPosition(landmark,point);
            return skin.localToWorld(point);
        },dispose(){outfit.dispose();wear.dispose();texture.dispose();}};
    }
    return {read,save,portrait,defaults,keys,artwork,prepare};
})();

// Generate relative facial poses on the resident's customized mesh in bind space.
function residentExpressions(scene,skin){
    if(!skin)scene.traverse(mesh=>{
        const uv=mesh.geometry?.attributes.uv;
        if(mesh.isSkinnedMesh&&!mesh.name.startsWith('worn-')&&uv&&uv.getX(0)<.5&&uv.getY(0)<.5)skin=mesh;
    });
    if(!skin)return null;
    const geo=skin.geometry,pos=geo.attributes.position,uv=geo.attributes.uv;
    let nearest=Infinity,seam=0;
    for(let i=0;i<pos.count;i++){
        const d=(2048*uv.getX(i)-929)**2+(2048*uv.getY(i)-529)**2;
        if(d<nearest){nearest=d;seam=i;}
    }
    const cy=pos.getY(seam),cz=pos.getZ(seam);
    const poses=['smile','sad','open'];
    const targets=poses.map(name=>{
        const attr=new THREE.BufferAttribute(new Float32Array(pos.count*3),3);attr.name=name;
        return attr;
    });
    for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i)-cy,z=pos.getZ(i)-cz;
        if(Math.abs(x)>.075||Math.abs(y)>.055||Math.abs(z)>.04)continue;
        const corner=Math.exp(-(((Math.abs(x)-.022)/.017)**2+(y/.014)**2+(z/.026)**2));
        const cheek=Math.exp(-(((Math.abs(x)-.034)/.019)**2+((y-.012)/.020)**2+(z/.026)**2));
        targets[0].setXYZ(i,Math.sign(x)*corner*.0026,corner*.0048+cheek*.0017,cheek*.0011);
        targets[1].setXYZ(i,-Math.sign(x)*corner*.0008,-corner*.0042,corner*.0006);
        const u=2048*uv.getX(i),v=2048*uv.getY(i);
        // The lips fold inward at the seam. Their neighboring surface loops
        // sit at almost the same height, but belong to different sides.
        const lower=u>908&&u<953&&Math.abs(v-529)<23?Number(u>=930):1-THREE.MathUtils.smoothstep(y,-.004,.003);
        const jaw=Math.exp(-((x/.024)**2+(y/.031)**2+(z/.022)**2));
        targets[2].setXYZ(i,0,jaw*(.0016-.010*lower),-.0014*lower*jaw);
    }
    // In editor-created residents the first slots are the two directions
    // of each shape slider. Keep their indices and the mixer's live array.
    if(geo.morphAttributes.position?.length&&!geo.morphTargetsRelative)return null;
    geo.morphTargetsRelative=true;
    const list=geo.morphAttributes.position??=[];
    const weights=skin.morphTargetInfluences??=[],dict=skin.morphTargetDictionary??={};
    const slots=targets.map(attr=>{
        if(dict[attr.name]!==undefined)return dict[attr.name];
        const index=list.length;
        list.push(attr);weights[index]=0;dict[attr.name]=index;
        return index;
    });
    const from=[0,0,0];
    let active=-1,time=0,interior;
    function addInterior(){
        const head=skin.skeleton.bones.findIndex(b=>b.name==='head');
        if(head<0)return;
        const anchor=new THREE.Group();
        anchor.matrix.copy(skin.skeleton.boneInverses[head]).multiply(skin.bindMatrix)
            .multiply(new THREE.Matrix4().makeTranslation(0,cy,cz-.0015));
        anchor.matrixAutoUpdate=false;skin.skeleton.bones[head].add(anchor);
        const g=new THREE.PlaneGeometry(.038,.009,16,1),p=g.attributes.position;
        for(let i=0;i<p.count;i++){
            const x=p.getX(i),t=x/.019;
            p.setXYZ(i,x,p.getY(i)*Math.sqrt(Math.max(0,1-t*t)),-.0045*t*t);
        }
        const map=new THREE.TextureLoader().load('models/mouth-interior.webp');
        map.colorSpace=THREE.SRGBColorSpace;
        interior=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,color:0xc0aaa5}));
        interior.visible=false;anchor.add(interior);
    }
    const smooth=t=>t*t*(3-2*t);
    return {react(kind){
        const next=poses.indexOf(kind);if(next<0)return;
        if(next===2&&!interior)addInterior();
        for(let i=0;i<3;i++)from[i]=weights[slots[i]];
        active=next;time=0;
    },update(dt){
        if(active<0)return;
        time+=dt;
        const hold=active===2?.70:1.30;
        const rise=smooth(Math.min(1,time/.26)),fall=1-smooth(Math.min(1,Math.max(0,(time-hold)/.62)));
        for(let i=0;i<3;i++)weights[slots[i]]=from[i]*(1-rise)+(i===active?rise*fall:0);
        if(interior){
            const opening=weights[slots[2]];
            interior.visible=opening>.05;
            interior.scale.y=opening;interior.position.y=-.0033*opening;
        }
        if(time>=hold+.62)active=-1;
    }};
}
