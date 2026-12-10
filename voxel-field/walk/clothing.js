'use strict';
const ResidentClothing=(()=>{
    const items={outfit:['tee','vtee','dress','summer','cat','hoodie'],bottom:['pants'],bag:['bag']};
    const full=i=>i===2||i===3||i===4;
    const hood=i=>i===4||i===5;
    const packs=new Map();
    async function assets(face,id,loadImage){
        const names=Object.keys(items).map(k=>items[k][face[k]]).filter(Boolean);
        if(!names.length)return {};
        const needsRig=face.outfit>=0||face.bottom>=0;
        if(needsRig&&!packs.has(id)){
            packs.set(id,new THREE.GLTFLoader().loadAsync('models/'+id+'-wardrobe.glb').catch(e=>{packs.delete(id);throw e;}));
        }
        const [pack,...pictures]=await Promise.all([needsRig?packs.get(id):null,...names.map(k=>loadImage('clothes/'+k))]);
        return {pack,...Object.fromEntries(names.map((k,i)=>[k,pictures[i]]))};
    }
    function fit(skin,original){
        const sk=skin.skeleton;
        const group=new THREE.Group();skin.parent.add(group);
        let last='',owned=[];
        function clear(){
            group.clear();for(const x of owned)x.dispose();owned=[];
        }
        function cloth(img){
            const map=new THREE.Texture(img);map.flipY=false;map.colorSpace=THREE.SRGBColorSpace;map.needsUpdate=true;
            const m=new THREE.MeshStandardMaterial({map,roughness:.88,side:THREE.DoubleSide});
            owned.push(map,m);return m;
        }
        function bind(pack,name,material){
            const root=pack.scene.getObjectByName(name);if(!root)return;
            root.traverse(part=>{
                if(!part.isMesh)return;
                const mesh=new THREE.SkinnedMesh(part.geometry,material);
                mesh.name='worn-'+name;mesh.frustumCulled=false;
                mesh.matrix.copy(skin.matrix);mesh.matrix.decompose(mesh.position,mesh.quaternion,mesh.scale);
                mesh.bind(sk,skin.bindMatrix);group.add(mesh);
            });
        }
        let bag;
        function satchel(img){
            const hips=sk.bones.findIndex(b=>b.name==='hips'),upper=sk.bones.findIndex(b=>b.name==='upperarml');
            const hip=new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[hips].clone().invert());
            const shoulder=new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[upper].clone().invert());
            const scale=(shoulder.y-hip.y)/.48;
            bag=new THREE.Group();bag.matrixAutoUpdate=false;
            bag.matrix.copy(sk.boneInverses[hips]).multiply(new THREE.Matrix4().makeTranslation(0,hip.y,hip.z))
                .scale(new THREE.Vector3(scale,scale,scale));sk.bones[hips].add(bag);
            const leather=new THREE.MeshStandardMaterial({color:0x845b39,roughness:.78});
            const navy=new THREE.MeshStandardMaterial({color:0x253d57,roughness:.83});
            const front=cloth(img),geo=new THREE.BoxGeometry(.203,.179,.076,1,1,1);
            // Remap each face into the supplied bag image, inside the hanging strap.
            const uv=geo.attributes.uv;
            for(let i=0;i<uv.count;i++){
                const side=Math.floor(i/4),chart=side===5?2:side===4?0:1;
                uv.setXY(i,(chart+.13+.74*uv.getX(i))/3,.13+.72*(1-uv.getY(i)));
            }
            const pouch=new THREE.Mesh(geo,[navy,navy,navy,navy,front,front]);
            pouch.position.set(-.147,.012,.028);pouch.rotation.y=-1.02;bag.add(pouch);
            const points=[[-.17,.095,.074],[-.14,.16,.121],[.04,.32,.143],[.14,.475,.061],[.145,.46,-.038],[.04,.34,-.112],[-.14,.15,-.064],[-.18,.095,-.012]];
            const path=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
            const strap=new THREE.TubeGeometry(path,40,.008,5,false);
            const pos=strap.attributes.position,joints=[],weights=[];
            const chest=sk.bones.findIndex(b=>b.name==='chest'),spine=sk.bones.findIndex(b=>b.name==='spine');
            for(let i=0;i<pos.count;i++){
                const y=pos.getY(i),up=THREE.MathUtils.smoothstep(y,.15,.44),mid=THREE.MathUtils.smoothstep(y,.11,.29)*(1-up);
                joints.push(hips,spine,chest,0);weights.push(1-mid-up,mid,up,0);
                pos.setXYZ(i,pos.getX(i)*scale,hip.y+y*scale,hip.z+pos.getZ(i)*scale);
            }
            strap.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
            strap.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
            const sling=new THREE.SkinnedMesh(strap,leather);sling.name='worn-strap';sling.bind(sk,skin.bindMatrix);
            sling.frustumCulled=false;group.add(sling);owned.push(geo,navy,leather,strap);
        }
        function apply(face,images){
            const key=[face.outfit,face.bottom,face.bag].join('/');
            if(key===last)return;
            last=key;bag?.removeFromParent();bag=null;clear();
            const top=items.outfit[face.outfit],bottom=items.bottom[face.bottom],all=full(face.outfit);
            if(original)original.visible=!top&&!bottom;
            if(images.pack){
                const material=original?.material||skin.material;
                if(!top)bind(images.pack,'stockTop',material);
                if(!all&&!bottom)bind(images.pack,'stockLegs',material);
                if(top)bind(images.pack,'skinTop',material);
                if(bottom||all)bind(images.pack,'skinLegs',material);
                if(top)bind(images.pack,top,cloth(images[top]));
                if(bottom&&!all)bind(images.pack,bottom,cloth(images[bottom]));
            }
            if(face.bag>=0)satchel(images.bag);
        }
        return {apply,dispose(){bag?.removeFromParent();clear();group.removeFromParent();if(original)original.visible=true;}};
    }
    return {items,full,hood,assets,fit};
})();
