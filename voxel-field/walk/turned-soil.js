'use strict';

// Shear only the base plane. Stems and trunks still grow vertically.
function tiltGardenBase(m,ground,x,z,r){
    const sx=(ground(x+r,z)-ground(x-r,z))/(2*r);
    const sz=(ground(x,z+r)-ground(x,z-r))/(2*r);
    m[1]+=sx*m[0]+sz*m[2];m[9]+=sx*m[8]+sz*m[10];
}

const turnedClods=new WeakMap();
function bedClods(bed){
    if(turnedClods.has(bed))return turnedClods.get(bed);
    let state=(Math.imul(bed.x,2531011)^Math.imul(bed.z,15731)^0x139bc5)>>>0;
    function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
    const pieces=[],lean=(random()-.5)*.4;
    // Two broken shoulders around the seed furrow, interspersed with crumbs.
    for(const side of [-1,1])for(let j=0;j<4;j++){
        const z=(j-1.5)*.22+(random()-.5)*.07;
        const x=side*(.22+random()*.09)+lean*z;
        pieces.push({x,z,w:.085+random()*.072,l:.087+random()*.077,h:.058+random()*.078,
            yaw:(random()-.5)*1.4,shape:Math.floor(random()*3),tint:random()});
        pieces.push({x:x+side*(.06+random()*.05),z:z+.065,w:.028+random()*.032,l:.025+random()*.026,
            h:.025+random()*.03,yaw:random()*6.28,shape:Math.floor(random()*3),tint:random()});
    }
    turnedClods.set(bed,pieces);return pieces;
}

function createTurnedSoil(THREE,scene,earth,ground){
    const material=new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true});
    const limit=96,groups=[],pose=new THREE.Object3D(),shade=new THREE.Color();
    for(let shape=0;shape<3;shape++){
        const verts=[],indices=[],colors=[];
        for(let r=0;r<3;r++)for(let i=0;i<7;i++){
            const a=i*Math.PI*2/7+.16*shape;
            const crag=Math.sin(i*25.1+shape*12.9);
            const radius=([.96,1,.55][r])*(.85+.12*crag);
            verts.push(radius*Math.cos(a)+.10*r*crag,[-.42,.28,.86][r]+(r?.14*crag:0),radius*Math.sin(a));
            const light=[.48,.79,1.15][r]+.07*crag;
            colors.push(.205*light,.091*light,.038*light);
            if(r>0){const k=r*7+i,n=r*7+(i+1)%7;indices.push(k-7,k,n,n,n-7,k-7);}
        }
        verts.push(.12,1.03,.08);colors.push(.23,.106,.047);
        for(let i=0;i<7;i++)indices.push(14+i,21,14+(i+1)%7);
        const geom=new THREE.BufferGeometry();
        geom.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
        geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        geom.setIndex(indices);geom.computeVertexNormals();
        const mesh=new THREE.InstancedMesh(geom,material,limit*16);
        mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);groups.push(mesh);
    }
    let rev=-1,lastX=Infinity,lastZ=Infinity;
    return function update(x,z){
        if(rev===earth.terrainRevision&&Math.hypot(x-lastX,z-lastZ)<2)return;
        rev=earth.terrainRevision;lastX=x;lastZ=z;
        const near=[];
        for(const bed of earth.beds.values()){
            const distance=(x-bed.x)**2+(z-bed.z)**2;
            if(distance<24*24)near.push({distance,bed});
        }
        near.sort((a,b)=>a.distance-b.distance);
        for(const mesh of groups)mesh.count=0;
        for(const {bed} of near.slice(0,limit))for(const c of bedClods(bed)){
            const px=bed.x+c.x,pz=bed.z+c.z;
            pose.position.set(px,ground(px,pz)-.008,pz);
            pose.rotation.set(0,c.yaw,0);pose.scale.set(c.w,c.h,c.l);pose.updateMatrix();
            tiltGardenBase(pose.matrix.elements,ground,px,pz,.08);
            const mesh=groups[c.shape],i=mesh.count++;
            mesh.setMatrixAt(i,pose.matrix);mesh.setColorAt(i,shade.setScalar(.75+.34*c.tint));
        }
        for(const mesh of groups){
            mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
            if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        }
    };
}

function drawTurnedSoil(ctx,bed){
    for(const c of bedClods(bed)){
        const x=bed.x+c.x,z=bed.z+c.z;
        ctx.fillStyle=c.tint>.5?'#64462f':'#533a28';
        ctx.beginPath();ctx.ellipse(x,z,c.w,c.l,c.yaw,0,2*Math.PI);ctx.fill();
        ctx.fillStyle=c.tint>.5?'#947050':'#846042';
        ctx.beginPath();ctx.ellipse(x-.021,z+.024,c.w*.70,c.l*.70,c.yaw,0,2*Math.PI);ctx.fill();
    }
}
