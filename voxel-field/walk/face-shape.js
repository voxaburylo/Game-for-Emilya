'use strict';
const ResidentFace=(()=>{
    const keys=['brows','eyes','nose','lips'];
    const defaults=()=>Object.fromEntries(keys.map(k=>[k,-1]));
    const storage=id=>'riverside.face.v1.'+id;
    const session=new Map();
    function read(id){
        if(session.has(id))return {...session.get(id)};
        const result=defaults();
        try{
            const value=JSON.parse(localStorage.getItem(storage(id)));
            for(const k of keys)if(Number.isInteger(value?.[k])&&value[k]>=0&&value[k]<8)result[k]=value[k];
        }catch{}
        return result;
    }
    const portraits=new Map();
    function portrait(id){
        if(portraits.has(id))return portraits.get(id);
        try{const data=JSON.parse(localStorage.getItem(storage(id)))?.portrait;
            return typeof data==='string'&&data.startsWith('data:image/jpeg;base64,')?data:null;
        }catch{return null;}
    }
    function save(id,value,image){
        if(keys.every(k=>value[k]===-1))image=null;
        portraits.set(id,image);
        session.set(id,{...value});
        try{localStorage.setItem(storage(id),JSON.stringify({...value,portrait:image}));}catch{}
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
    const lipShapes=[[1,.003],[1.16,-.002],[1.06,.005],[1.22,.001],[.90,.003],[1.08,.006],[1.14,.005],[1.19,-.001]];
    const lipColors=['#995e57','#955951','#8b5053','#b55b57','#a36b78','#804b4b','#875052','#9e635c'];
    const irises=[[118,68,45],[148,113,56],[74,146,185],[94,150,86],[174,116,48],[117,140,150],[73,45,34],[142,147,64]];
    function prepare(scene,id){
        let skin,brows,eyes;
        scene.traverse(mesh=>{
            if(!mesh.isSkinnedMesh)return;
            const uv=mesh.geometry.attributes.uv;
            const x=uv.getX(0)*2048,y=uv.getY(0)*2048;
            if(x<1024&&y<1024)skin=mesh;
            if(x>=1024&&x<1425&&y>=1024&&y<1425)eyes=mesh;
            if(id==='resident'?(x>=1496&&x<1529&&y>=1040&&y<1073):(x>=1024&&x<1425&&y>=1472&&y<1873))brows=mesh;
        });
        if(!skin)return null;
        const geo=skin.geometry,pos=geo.attributes.position,uv=geo.attributes.uv;
        const source=skin.material.map;
        const samples=[];
        function closestUV(targetU){
            let best=0,distance=Infinity;
            for(let i=0;i<pos.count;i++){
                const d=(2048*uv.getX(i)-targetU)**2+(2048*uv.getY(i)-530)**2;
                if(d<distance){distance=d;best=i;}
            }
            return best;
        }
        const landmark=closestUV(867);
        const center=u=>new THREE.Vector3().fromBufferAttribute(pos,closestUV(u));
        const noseCenter=center(895),lipCenter=center(931);
        for(let i=0;i<pos.count;i++){
            const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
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
        let lastPaint='', lastShape='-1,-1';
        function apply(face,sheet){
            const nose=noseShapes[face.nose]||[1,0],lip=lipShapes[face.lips]||[1,0];
            const geometryKey=[face.nose,face.lips].join(',');
            if(geometryKey!==lastShape){
                lastShape=geometryKey;
                for(const [i,x,y,z,n,l] of samples){
                    pos.setXYZ(i,x*(1+(nose[0]-1)*n+(lip[0]-1)*l),y+(face.lips===7?Math.abs(x)*.16*l:0),z+nose[1]*n+lip[1]*l);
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
            if(face.lips>=0){
                ctx.globalCompositeOperation='multiply';
                ctx.translate(320,292);ctx.scale(23,12);
                const g=ctx.createRadialGradient(0,0,0,0,0,1);
                g.addColorStop(0,lipColors[face.lips]);g.addColorStop(1,'transparent');
                ctx.fillStyle=g;ctx.globalAlpha=.56;ctx.fillRect(-1,-1,2,2);
            }
            ctx.restore();texture.needsUpdate=true;
            faceMaterial.map=texture;
        }
        return {apply,focus(){
            scene.updateMatrixWorld(true);
            const point=new THREE.Vector3();skin.getVertexPosition(landmark,point);
            return skin.localToWorld(point);
        },dispose(){texture.dispose();}};
    }
    return {read,save,portrait,defaults,keys,artwork,prepare};
})();
