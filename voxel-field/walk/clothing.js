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
            const bone=name=>sk.bones.findIndex(b=>b.name===name);
            const hips=bone('hips');
            const inverseBind=skin.bindMatrix.clone().invert();
            function joint(i){return new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).applyMatrix4(inverseBind);}
            const hip=joint(hips),shoulder=joint(bone('upperarml'));
            const height=shoulder.y-hip.y,span=shoulder.x-hip.x,scale=height/.48;
            const probe=new THREE.Raycaster(),probeMaterial=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
            // Fit in the bind pose, using the selected clothing as well as the body.
            const surfaces=[skin,...(original?.visible?[original]:[]),...group.children]
                .filter(m=>m.isMesh).map(m=>new THREE.Mesh(m.geometry,probeMaterial));
            function contact(x,y,z,axis,fallback){
                const from=new THREE.Vector3(x,y,z).addScaledVector(axis,1);
                probe.set(from,axis.clone().negate());
                const hit=probe.intersectObjects(surfaces,false)[0];
                return hit?hit.point.clone().addScaledVector(axis,.008*scale):fallback;
            }
            const front=new THREE.Vector3(0,0,1),back=front.clone().negate(),left=new THREE.Vector3(-1,0,0);
            function torso(fraction,rise,dir){
                const x=hip.x+fraction*span,y=hip.y+rise*height,z=hip.z;
                return contact(x,y,z,dir,new THREE.Vector3(x,y,z+dir.z*.14*scale));
            }
            const center=torso(-.60,.035,front);
            center.z+=.036*scale;
            const mount=new THREE.Matrix4().makeTranslation(center.x,center.y,center.z)
                .multiply(new THREE.Matrix4().makeRotationY(-.41))
                .scale(new THREE.Vector3(scale,scale,scale));
            bag=new THREE.Group();bag.matrixAutoUpdate=false;
            bag.matrix.copy(sk.boneInverses[hips]).multiply(skin.bindMatrix).multiply(mount);
            sk.bones[hips].add(bag);
            const leather=new THREE.MeshStandardMaterial({color:0x805b40,roughness:.78,side:THREE.DoubleSide});
            const buckle=new THREE.MeshStandardMaterial({color:0xa68853,metalness:.46,roughness:.46});
            const sideMaterial=new THREE.MeshStandardMaterial({color:0x263b50,roughness:.8});
            const picture=cloth(img),outline=new THREE.Shape(),w=.100,h=.083,r=.014;
            outline.moveTo(-w+r,-h);outline.lineTo(w-r,-h);outline.quadraticCurveTo(w,-h,w,-h+r);
            outline.lineTo(w,h-r);outline.quadraticCurveTo(w,h,w-r,h);
            outline.lineTo(-w+r,h);outline.quadraticCurveTo(-w,h,-w,h-r);
            outline.lineTo(-w,-h+r);outline.quadraticCurveTo(-w,-h,-w+r,-h);
            const geo=new THREE.ExtrudeGeometry(outline,{depth:.041,bevelEnabled:true,bevelThickness:.005,bevelSize:.005,bevelSegments:3});
            geo.translate(0,0,-.0205);
            const uv=geo.attributes.uv,pos=geo.attributes.position;
            for(let i=0;i<pos.count;i++){
                const rear=pos.getZ(i)<0;
                uv.setXY(i,((rear?2:0)+.14+.73*(.5+(rear?-1:1)*pos.getX(i)/(2*w)))/3,
                    .17+.66*(.5-pos.getY(i)/(2*h)));
            }
            const pouch=new THREE.Mesh(geo,[picture,sideMaterial]);pouch.name='satchel-pouch';bag.add(pouch);
            const ringGeo=new THREE.TorusGeometry(.008,.0018,8,20);
            const ends=[1,-1].map(sign=>{
                const ring=new THREE.Mesh(ringGeo,buckle);ring.position.set(sign*(w-.005),h+.005,0);bag.add(ring);
                return ring.position.clone().add(new THREE.Vector3(0,.007,0)).applyMatrix4(mount);
            });
            const topX=hip.x+span*.76;
            const top=contact(topX,shoulder.y,shoulder.z,new THREE.Vector3(0,1,0),
                new THREE.Vector3(topX,shoulder.y+.045*scale,shoulder.z));
            const sideY=hip.y+.22*height;
            const flank=contact(hip.x,sideY,hip.z,left,new THREE.Vector3(hip.x-span,sideY,hip.z));
            const path=new THREE.CatmullRomCurve3([ends[0],torso(-.12,.31,front),torso(.21,.57,front),
                torso(.52,.79,front),torso(.71,.96,front),top,torso(.72,.96,back),torso(.51,.77,back),
                torso(.13,.55,back),torso(-.48,.36,back),flank,ends[1]]);
            const vertices=[],joints=[],weights=[],indices=[];let lastWidth;
            const bary=new THREE.Vector3(),corners=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()];
            const nodes=path.points.length-1;
            for(let k=0;k<=84;k++){
                const t=k/84,section=t*nodes,p=path.getPoint(t),tangent=path.getTangent(t).normalize();
                const normal=section<4?front.clone():section<6?new THREE.Vector3(0,Math.sin((section-4)*Math.PI/2),Math.cos((section-4)*Math.PI/2)):
                    section<9?back.clone():new THREE.Vector3(-Math.sin((section-9)*Math.PI/3),0,-Math.cos((section-9)*Math.PI/3));
                probe.set(p.clone().addScaledVector(normal,.35*scale),normal.clone().negate());
                const hit=probe.intersectObjects(surfaces,false)[0];
                const follow=THREE.MathUtils.smoothstep(Math.min(t,1-t),0,.075);
                const influences=new Map([[hips,1]]);
                if(hit&&hit.point.distanceTo(p)<.22*scale&&follow>0){
                    const g=hit.object.geometry,face=hit.face,ids=[face.a,face.b,face.c];
                    const pos=g.attributes.position,idx=g.attributes.skinIndex,wt=g.attributes.skinWeight;
                    ids.forEach((v,i)=>corners[i].fromBufferAttribute(pos,v));
                    THREE.Triangle.getBarycoord(hit.point,...corners,bary);
                    influences.set(hips,1-follow);
                    ids.forEach((v,i)=>{
                        for(let c=0;c<4;c++){
                            const id=idx.array[v*4+c],weight=wt.array[v*4+c]*bary.getComponent(i)*follow;
                            influences.set(id,(influences.get(id)||0)+Math.max(0,weight));
                        }
                    });
                    const lift=Math.max(0,hit.point.clone().sub(p).dot(normal)+.014*scale);
                    p.addScaledVector(normal,lift*follow);
                }
                const sorted=[...influences].sort((a,b)=>b[1]-a[1]).slice(0,4);
                while(sorted.length<4)sorted.push([hips,0]);
                const sum=sorted.reduce((total,pair)=>total+pair[1],0);
                const width=new THREE.Vector3().crossVectors(tangent,normal).normalize();
                if(lastWidth&&width.dot(lastWidth)<0)width.negate();lastWidth=width;
                for(const sign of [-1,1]){
                    vertices.push(...p.clone().addScaledVector(width,sign*.010*scale).toArray());
                    for(const [id,weight] of sorted){joints.push(id);weights.push(weight/sum);}
                }
                const i=2*k;if(k)indices.push(i-2,i-1,i,i,i-1,i+1);
            }
            const strap=new THREE.BufferGeometry();
            strap.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
            strap.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
            strap.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
            strap.setIndex(indices);strap.computeVertexNormals();
            const sling=new THREE.SkinnedMesh(strap,leather);sling.name='worn-strap';sling.bind(sk,skin.bindMatrix);
            sling.frustumCulled=false;group.add(sling);owned.push(geo,ringGeo,sideMaterial,buckle,leather,strap);
            probeMaterial.dispose();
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
