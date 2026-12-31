'use strict';

// Shear only the base plane. Stems and trunks still grow vertically.
function tiltGardenBase(m,ground,x,z,r){
    const sx=(ground(x+r,z)-ground(x-r,z))/(2*r);
    const sz=(ground(x,z+r)-ground(x,z-r))/(2*r);
    m[1]+=sx*m[0]+sz*m[2];m[9]+=sx*m[8]+sz*m[10];
}

// Texture coordinates run along the same axis as the loosened soil.
function furrowAngle(bed){
    if(Number.isFinite(bed.furrowAngle))return bed.furrowAngle;
    // Recover the furrow axis from its cut samples, including saved beds.
    let xx=0,xz=0,zz=0;
    for(let j=1;j<soilSteps;j++)for(let i=1;i<soilSteps;i++){
        const weight=Math.max(0,-bed.relief[j*soilWidth+i]),x=i/soilSteps-.5,z=j/soilSteps-.5;
        xx+=weight*x*x;xz+=weight*x*z;zz+=weight*z*z;
    }
    bed.furrowAngle=.5*Math.atan2(2*xz,xx-zz);
    return bed.furrowAngle;
}
function digSoilStage(job){
    const t=job.time/job.duration;
    const fade=(a,b)=>{const u=Math.min(1,Math.max(0,(t-a)/(b-a)));return u*u*(3-2*u);};
    if(job.thrown)return 2+fade(.76,.94);
    if(job.volume)return 1+fade(.58,.67);
    if(job.maxDepth>.012)return fade(.36,.57);
    return fade(.07,.31)-1;
}
function spadeSoilAngle(job){return Math.atan2(Math.cos(job.yaw),Math.sin(job.yaw));}

const turnedClods=new WeakMap();
function bedClods(bed){
    if(turnedClods.has(bed))return turnedClods.get(bed);
    let state=(Math.imul(bed.x,2531011)^Math.imul(bed.z,15731)^0x139bc5)>>>0;
    function random(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
    const axis=furrowAngle(bed),dx=Math.cos(axis),dz=Math.sin(axis);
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
    for(const c of pieces){
        const across=c.x,along=c.z;
        c.delay=.19*(along+.5)+.12*random();
        c.rise=(c.w<.07?.24:.12)+.12*random();
        c.roll=(random()-.5)*2;
        c.x=along*dx+across*dz;c.z=along*dz-across*dx;
        c.yaw+=Math.PI/2-axis;
    }
    turnedClods.set(bed,pieces);return pieces;
}

// Crumbs lift out of the slice in sequence and roll onto its shoulders.
function clodPose(bed,c){
    const t=soilLooseness.get(bed)??1;
    const u=Math.max(0,Math.min(1,(t-c.delay)/(.96-c.delay)));
    const arc=4*u*(1-u),spread=.58+.42*u;
    return {x:bed.x+c.x*spread,z:bed.z+c.z*spread,lift:c.rise*arc,
        size:Math.min(1,u*5),tilt:c.roll*arc};
}

function createTurnedSoil(THREE,scene,earth,ground,photo=null){
    // Та же фотография земли, что и на самой грядке: комок не отличается от почвы вокруг.
    // Картинка общая с ground-paint.js, второй раз в видеопамять не грузится.
    const material=new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true,...(photo?{map:photo}:{})});
    // Three groups, at most 16 × 35 triangles per nearby bed. Distant beds
    // still have their real furrows and the grain in the terrain material.
    const hw=globalThis.navigator||{};
    const limit=(hw.deviceMemory||8)<=4||(hw.hardwareConcurrency||8)<=4?24:40;
    const groups=[],pose=new THREE.Object3D(),shade=new THREE.Color();
    for(let shape=0;shape<3;shape++){
        const verts=[],indices=[],colors=[],uvs=[];
        for(let r=0;r<3;r++)for(let i=0;i<7;i++){
            const a=i*Math.PI*2/7+.16*shape;
            const crag=Math.sin(i*25.1+shape*12.9);
            const radius=([1.05,.92,.5][r])*(.78+.26*crag);
            verts.push(radius*Math.cos(a)+.10*r*crag,[-.42,.20,.70][r]+(r?.24*crag:0),radius*Math.sin(a));
            const light=[.48,.79,1.15][r]+.07*crag;
            colors.push(light,light,light);uvs.push(verts[verts.length-3]*.05+.3*shape,verts[verts.length-1]*.05+verts[verts.length-2]*.03);
            if(r>0){const k=r*7+i,n=r*7+(i+1)%7;indices.push(k-7,k,n,n,n-7,k-7);}
        }
        verts.push(.12,.80,.08);colors.push(1.1,1.1,1.1);uvs.push(.3*shape+.01,.03);
        for(let i=0;i<7;i++)indices.push(14+i,21,14+(i+1)%7);
        const geom=new THREE.BufferGeometry();
        geom.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
        geom.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
        geom.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
        geom.setIndex(indices);geom.computeVertexNormals();
        const mesh=new THREE.InstancedMesh(geom,material,limit*16);
        mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);groups.push(mesh);
    }
    let rev=-1,lastX=Infinity,lastZ=Infinity,lastTurning=null,lastImprint=-1;
    const slots=new Map(),imprints=new Map();
    function place(bed){
        const pieces=bedClods(bed),indices=slots.get(bed);
        if(!indices)return;
        imprints.set(bed,bed.imprints);
        pieces.forEach((c,n)=>{
            const p=clodPose(bed,c);
            pose.position.set(p.x,ground(p.x,p.z)-.009+p.lift,p.z);
            pose.rotation.set(p.tilt,c.yaw,p.tilt*.37);
            pose.scale.set(c.w*p.size*.41,c.h*p.size*.29,c.l*p.size*.41);
            pose.updateMatrix();
            tiltGardenBase(pose.matrix.elements,ground,p.x,p.z,.41*c.w);
            groups[c.shape].setMatrixAt(indices[n],pose.matrix);
        });
    }
    return function update(x,z){
        const rebuild=rev!==earth.terrainRevision||Math.hypot(x-lastX,z-lastZ)>=2;
        if(rebuild){
            rev=earth.terrainRevision;lastX=x;lastZ=z;
            const near=[];
            for(const bed of earth.beds.values()){
                const distance=(x-bed.x)**2+(z-bed.z)**2;
                if(distance<12*12)near.push({distance,bed});
            }
            near.sort((a,b)=>a.distance-b.distance);
            slots.clear();imprints.clear();
            for(const mesh of groups)mesh.count=0;
            for(const {bed} of near.slice(0,limit)){
                slots.set(bed,bedClods(bed).map(c=>{
                    const mesh=groups[c.shape],i=mesh.count++;
                    mesh.setColorAt(i,shade.setScalar(.74+.41*c.tint));
                    return i;
                }));
                place(bed);
            }
        }else if(lastImprint!==earth.imprintRevision){
            // Only the working bed and newly trodden beds move between rebuilds.
            if(lastTurning&&lastTurning!==earth.turningBed)place(lastTurning);
            if(earth.turningBed)place(earth.turningBed);
            for(const bed of slots.keys())if(bed.imprints!==imprints.get(bed))place(bed);
        }else return;
        lastTurning=earth.turningBed;lastImprint=earth.imprintRevision;
        for(const mesh of groups){
            mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;
            if(rebuild&&mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
        }
    };
}

const soilTiles=new WeakMap();
function drawSoilFrame(ctx,image,x,z,axis,stage){
    if(!image?.naturalWidth||stage<=-1)return;
    const row=(x+z)&1,frame=Math.min(stage,1)*3+Math.max(stage-1,0),index=Math.max(0,Math.floor(frame));
    const extent=Math.abs(Math.cos(axis))+Math.abs(Math.sin(axis));
    ctx.save();ctx.translate(x,z);ctx.beginPath();ctx.rect(-.5,-.5,1,1);ctx.clip();
    ctx.rotate(axis);
    const paint=frame=>ctx.drawImage(image,frame*192,row*192,192,192,-extent/2,-extent/2,extent,extent);
    if(stage<0)ctx.globalAlpha=1+stage;
    paint(index);
    if(frame>index){ctx.globalAlpha=frame-index;paint(index+1);}
    ctx.restore();
}
function drawTurnedSoil(ctx,bed,image,stage=3){
    let tile=soilTiles.get(bed);
    const version=(bed.imprints||0)*12+Math.round((soilLooseness.get(bed)??1)*10);
    if(!tile||tile.version!==version){
        const canvas=tile?.canvas||document.createElement('canvas');
        canvas.width=canvas.height=48;
        const ink=canvas.getContext('2d'),size=canvas.width/soilSteps,h=bed.relief;
        for(let j=0;j<soilSteps;j++)for(let i=0;i<soilSteps;i++){
            const k=j*soilWidth+i;
            const slope=(h[k]-h[k+1])*.52+(h[k+soilWidth]-h[k])*.27;
            const light=Math.round(93+(Math.max(-35,Math.min(35,slope))+.12*h[k])*(soilLooseness.get(bed)??1));
            ink.fillStyle='rgb('+light+' '+Math.round(light*.68)+' '+Math.round(light*.44)+')';
            ink.fillRect(i*size,j*size,size,size);
        }
        tile={canvas,version};soilTiles.set(bed,tile);
    }
    ctx.drawImage(tile.canvas,bed.x-.5,bed.z-.5,1,1);
    if(image?.naturalWidth){
        drawSoilFrame(ctx,image,bed.x,bed.z,furrowAngle(bed),stage);
        // Keep the local relief and the player's footprints visible over the art.
        ctx.save();ctx.globalCompositeOperation='soft-light';ctx.globalAlpha=.48;
        ctx.drawImage(tile.canvas,bed.x-.5,bed.z-.5,1,1);ctx.restore();
    }
    for(const c of bedClods(bed)){
        const p=clodPose(bed,c),x=p.x,z=p.z+.78*p.lift;
        if(!p.size)continue;
        ctx.save();ctx.translate(x,z);ctx.rotate(p.tilt*.45);ctx.scale(p.size,p.size);
        ctx.fillStyle=c.tint>.5?'#64462f':'#533a28';
        ctx.beginPath();ctx.ellipse(0,0,c.w*.72,c.l*.62,c.yaw,0,2*Math.PI);ctx.fill();
        ctx.fillStyle=c.tint>.5?'#947050':'#846042';
        ctx.beginPath();ctx.ellipse(-.010,.012,c.w*.52,c.l*.45,c.yaw,0,2*Math.PI);ctx.fill();ctx.restore();
    }
}

// Heights are millimetres over the shared terrain. Only worked cells own a
// lattice. Its outer ring stays welded to the coarse meadow and adjacent beds.
const soilSteps=12,soilWidth=soilSteps+1,soilLooseness=new WeakMap();
function makeSoilField(bed,dirX=1,dirZ=0,slopeX=0,slopeZ=0){
    const n=soilSteps,stride=soilWidth,h=Array(stride*stride).fill(0),bank=[];
    const length=Math.hypot(dirX,dirZ)||1,dx=dirX/length,dz=dirZ/length;
    bed.furrowAngle=Math.atan2(dz,dx);
    let removed=0,totalWeight=0;
    for(let j=1;j<n;j++)for(let i=1;i<n;i++){
        const x=i/n-.5,z=j/n-.5,k=j*stride+i;
        const along=x*dx+z*dz,across=-x*dz+z*dx;
        const crack=.025*Math.sin(14*along+bed.x*3+bed.z);
        const width=Math.abs(across-crack);
        const lip=Math.min(1,5*(.5-Math.max(Math.abs(x),Math.abs(z))));
        const ends=Math.exp(-((along/.41)**4));
        const furrows=152*Math.exp(-((width/.080)**2))+59*Math.exp(-(((width-.32)/.066)**2));
        const bite=Math.round(furrows*ends*lip);
        const bankNoise=.85+.15*Math.sin(i*7+j*3+bed.x);
        const weight=lip*bankNoise*Math.exp(-(((width-.166)/.090)**2)-((along/.39)**4));
        h[k]=-bite;removed+=bite;bank.push([k,weight]);totalWeight+=weight;
    }
    let assigned=0,running=0;
    for(const [k,w] of bank){
        running+=w;const share=Math.round(removed*running/totalWeight);
        h[k]+=share-assigned;assigned=share;
    }
    // Loose soil slips to the next lower sample until the local face can stand.
    // Equal transfers leave the displaced volume in this bed.
    for(let pass=0;pass<4;pass++)for(let j=1;j<n;j++)for(let i=1;i<n;i++){
        const k=j*stride+i;
        for(const [di,dj] of [[1,0],[0,1]]){
            if(i+di===n||j+dj===n)continue;
            const other=k+di+dj*stride;
            const drop=h[k]-h[other]-(di*slopeX+dj*slopeZ)*1000/n;
            const slip=Math.trunc(Math.sign(drop)*Math.max(0,Math.abs(drop)-92)*.28);
            h[k]-=slip;h[other]+=slip;
        }
    }
    return h;
}
function soilHeight(bed,x,z){
    if(!bed?.relief)return 0;
    const u=Math.max(0,Math.min(soilSteps-.000001,(x-bed.x+.5)*soilSteps));
    const v=Math.max(0,Math.min(soilSteps-.000001,(z-bed.z+.5)*soilSteps));
    const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*soilWidth+i,h=bed.relief;
    const nw=h[k],ne=h[k+1],sw=h[k+soilWidth],se=h[k+soilWidth+1];
    const main=(i<soilSteps/2)===(j<soilSteps/2);
    const time=soilLooseness.get(bed);
    let metres=.001;
    if(time!==undefined){
        // A roll travels along the blade cut. Each section swells then settles.
        const along=(x-bed.x)*Math.cos(bed.furrowAngle)+(z-bed.z)*Math.sin(bed.furrowAngle);
        const u=Math.max(0,Math.min(1,(time-.24*(along+.72))/.65));
        metres*=u*u*(3-2*u)+.48*Math.sin(Math.PI*u)**2;
    }
    if(main)return metres*(a>b?nw*(1-a)+ne*(a-b)+se*b:nw*(1-b)+sw*(b-a)+se*a);
    return metres*(a+b<=1?nw*(1-a-b)+ne*a+sw*b:se*(a+b-1)+sw*(1-a)+ne*(1-b));
}
function pressSole(bed,x,z,yaw){
    if(!bed?.relief)return false;
    const h=bed.relief,rim=[],c=Math.cos(yaw),s=Math.sin(yaw);
    let displaced=0;const cuts=[];
    for(let j=1;j<soilSteps;j++)for(let i=1;i<soilSteps;i++){
        const dx=bed.x-.5+i/soilSteps-x,dz=bed.z-.5+j/soilSteps-z;
        const radius=((dx*c-dz*s)/.096)**2+((dx*s+dz*c)/.155)**2;
        const k=j*soilWidth+i;
        if(radius<1){
            const cut=Math.min(Math.round(20*(1-radius)),Math.max(0,h[k]+147));
            cuts.push([k,cut]);displaced+=cut;
        }else if(radius<3.4)rim.push(k);
    }
    if(!rim.length||!displaced)return false;
    for(const [k,cut] of cuts)h[k]-=cut;
    for(let i=0;i<rim.length;i++)h[rim[i]]+=Math.floor(displaced*(i+1)/rim.length)-Math.floor(displaced*i/rim.length);
    bed.imprints=(bed.imprints||0)+1;return true;
}


function soilFootsteps(earth){
    let distance=0,side=1;
    return (x,z,vx,vz,dt)=>{
        const speed=Math.hypot(vx,vz);distance+=speed*dt;
        if(distance<.56||speed<.1)return;
        distance%=.56;side=-side;
        earth.footprint(x+side*.105*vz/speed,z-side*.105*vx/speed,Math.atan2(vx,vz));
    };
}
