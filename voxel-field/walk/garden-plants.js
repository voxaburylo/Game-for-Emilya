'use strict';

// All distances are in metres. One moving patch renders the individual meadow blades;
// the crop meshes use the same instancing path regardless of the number of planted beds.
function createGardenPlants(THREE, scene, world, ground, earth) {
    const hardware = globalThis.navigator || {};
    const low = (hardware.deviceMemory || 8) <= 4 || (hardware.hardwareConcurrency || 8) <= 4;
    const reach = low ? 11 : 16;
    const grassBudget = low ? 440 : 1150;
    const cropBudget = low ? 100 : 180;
    const clock = { value: 0 }, center = { value: new THREE.Vector2() };
    const pose = new THREE.Object3D();
    const up = new THREE.Vector3(0,1,0), normal = new THREE.Vector3(), spin = new THREE.Quaternion();
    const colors = new Map();

    function hash(x,z,salt) {
        let n = Math.imul(x,374761393) + Math.imul(z,668265263) + Math.imul(salt,1274126177);
        n = Math.imul(n ^ (n >>> 13),1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function buffer() {
        const pos=[], rgb=[], indices=[];
        return {
            vertex(x,y,z,tint) {
                if (!colors.has(tint)) colors.set(tint,new THREE.Color(tint));
                const {r,g,b}=colors.get(tint);
                pos.push(x,y,z); rgb.push(r,g,b);
                return pos.length/3-1;
            },
            quad(a,b,c,d) { indices.push(a,b,c,a,c,d); },
            tri(a,b,c) { indices.push(a,b,c); },
            finish() {
                const g=new THREE.BufferGeometry();
                g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
                g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
                g.setIndex(indices); g.computeVertexNormals(); g.computeBoundingSphere();
                return g;
            },
        };
    }

    // A slightly folded blade with a real taper, arched midrib and lit edge.
    // width is the half-width at its widest point.
    function leaf(g,x,y,z,angle,height,reach,width,base,mid,edge,ruffle=0) {
        const fx=Math.cos(angle), fz=Math.sin(angle);
        let last;
        for (const t of [0,.36,.72,1]) {
            const along=reach*(.26*t+.74*t*t);
            const lift=height*(1.42*t-.42*t*t) + Math.abs(reach)*.16*Math.sin(Math.PI*t);
            const half=width*(.12+.88*Math.sin(Math.PI*(t*.89+.055)));
            const cx=x+fx*along, cy=y+lift, cz=z+fz*along;
            if (t===1) {
                const tip=g.vertex(cx,cy,cz,edge);
                g.tri(last[0],last[1],tip);g.tri(last[1],last[2],tip);
                break;
            }
            const ripple=ruffle*Math.sin(t*13+angle)*width;
            const strip=[
                g.vertex(cx-fz*half,cy+ripple,cz+fx*half,t===0?base:edge),
                g.vertex(cx,cy+.19*half,cz,t===0?base:mid),
                g.vertex(cx+fz*half,cy-ripple,cz-fx*half,t===0?base:edge),
            ];
            if(last) {
                g.quad(last[0],last[1],strip[1],strip[0]);
                g.quad(last[1],last[2],strip[2],strip[1]);
            }
            last=strip;
        }
    }

    function grassGeometry() {
        const g=buffer();
        for(let i=0;i<(low?7:10);i++){
            const a=hash(i,7,1)*6.283, r=.28*Math.sqrt(hash(i,3,2));
            const x=Math.cos(a)*r,z=Math.sin(a)*r;
            const tall=.10+.135*hash(i,5,3);
            leaf(g,x,0,z,a,tall,.034+.077*hash(i,9,4),.010+.006*hash(i,11,5),
                0x385831, i%3===0?0x849847:0x799345, i%4===0?0xa4af62:0x8ba558);
        }
        return g.finish();
    }

    // Ring sections form carrot shoulders, stems and individual grains.
    function spindle(g,x,y,z,height,radius,tint,light,leanX=0,leanZ=0) {
        const rings=[];
        for(const [t,scale] of [[0,.27],[.23,.92],[.65,1],[1,.13]]){
            const ring=[];
            for(let j=0;j<5;j++){
                const a=j*1.256637;
                ring.push(g.vertex(x+leanX*t+radius*scale*Math.cos(a),y+height*t,
                    z+leanZ*t+radius*scale*Math.sin(a),j===1||t===1?light:tint));
            }
            if(rings.length){
                const lower=rings[rings.length-1];
                for(let j=0;j<5;j++)g.quad(lower[j],ring[j],ring[(j+1)%5],lower[(j+1)%5]);
            }
            rings.push(ring);
        }
    }

    function cropGeometry(species,stage) {
        const g=buffer();
        if(species==='carrot'){
            if(stage===2)spindle(g,0,-.055,0,.096,.047,0xd76f27,0xf59138);
            const fronds=stage===0?3:5, length=[.11,.19,.25][stage];
            for(let j=0;j<fronds;j++){
                const a=j*2.4;
                leaf(g,0,.011,0,a,length,.11,.013,0x467431,0x649a48,0x8cb85d);
                if(stage===0)continue;
                for(let k=1;k<=3;k++){
                    const t=k/4;
                    const along=.11*(.26*t+.74*t*t);
                    const lift=length*(1.42*t-.42*t*t);
                    for(const sign of [-1,1]){
                        leaf(g,Math.cos(a)*along,lift,Math.sin(a)*along,a+sign*.91,
                            .018,.074*(1-.42*t),.013,0x487738,0x639448,0x78ab50);
                    }
                }
            }
        } else if(species==='lettuce'){
            const leaves=[5,9,14][stage], radius=[.057,.108,.146][stage];
            for(let j=0;j<leaves;j++){
                const ring=(j+.5)/leaves, a=j*2.39996;
                const r=radius*(1.1-.8*ring);
                leaf(g,.014*Math.cos(a),.012+ring*.024,.014*Math.sin(a),a,
                    radius*(.33+.68*ring),r,radius*(.42-.16*ring),
                    0x50763c,ring>.65?0xa2bb64:0x7fa44e,ring>.65?0xb4c979:0x87b058,.19);
            }
        } else {
            const stems=[3,3,4][stage], h=[.16,.36,.61][stage];
            const stalk=stage===2?0xbca257:0x6e9440;
            const bright=stage===2?0xe2c272:0x9ab454;
            for(let j=0;j<stems;j++){
                const a=j*2.39996, x=Math.cos(a)*.039,z=Math.sin(a)*.039;
                const top=h*(1-.10*(j%3)),dx=Math.cos(a)*.039,dz=Math.sin(a)*.039;
                leaf(g,x,0,z,a,top*.77,.09,.014,stalk,stalk,bright);
                leaf(g,x,top*.23,z,a+2.9,top*.32,.12,.016,stalk,stalk,bright);
                if(stage===0)continue;
                spindle(g,x,0,z,top,.006,stalk,bright,dx,dz);
                if(stage===2){
                    for(let k=0;k<6;k++){
                        const sign=k%2===0?1:-1;
                        spindle(g,x+dx,top-.086+k*.017,z+dz,.049,.012,
                            0xbda153,0xe8c97a,Math.cos(a)*sign*.017,Math.sin(a)*sign*.017);
                    }
                    leaf(g,x+dx,top+.028,z+dz,a,.046,.008,.002,stalk,bright,bright);
                }
            }
        }
        return g.finish();
    }

    function instanced(geometry,capacity,grass=false) {
        const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
        material.onBeforeCompile=shader=>{
            shader.uniforms.gardenTime=clock;
            shader.uniforms.gardenEye=center;
            const breeze=grass
                ? 'float extent=1.-smoothstep('+String(reach-2)+'.0,'+String(reach)+'.0,length(instanceMatrix[3].xz-gardenEye));transformed*=vec3(extent);transformed.x+=sway*height*height*.64*extent;transformed.z+=sway*height*.054*extent;'
                : 'transformed.x+=sway*height*height*.095;transformed.z+=sway*height*height*.028;';
            shader.vertexShader='uniform float gardenTime;uniform vec2 gardenEye;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nfloat height=max(0.,position.y);float gust=dot(instanceMatrix[3].xz,vec2(.73,.31));float sway=sin(gardenTime*1.6+gust)+.3*sin(gardenTime*3.1-gust*.72);'+breeze);
        };
        material.customProgramCacheKey=()=>grass?'meadow-blades':'garden-crops';
        const mesh=new THREE.InstancedMesh(geometry,material,capacity);
        mesh.count=0;mesh.frustumCulled=false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(mesh);return mesh;
    }

    const grass=instanced(grassGeometry(),grassBudget,true);
    const crops={};
    for(const species of ['carrot','lettuce','wheat']){
        crops[species]=Array.from({length:3},(_,i)=>instanced(cropGeometry(species,i),cropBudget));
    }
    const offsets=[];
    for(let z=-reach;z<=reach;z++)for(let x=-reach;x<=reach;x++){
        const distance=x*x+z*z;
        if(distance<=reach*reach)offsets.push([x,z,distance]);
    }
    offsets.sort((a,b)=>a[2]-b[2]);
    function grassPatch(x,z) {
        let n=0;
        const cx=Math.round(x),cz=Math.round(z);
        for(const [dx,dz,d2] of offsets){
            const col=cx+dx-world.x,row=cz+dz-world.z;
            if(col<0 || row<0 || col>=world.width-1 || row>=world.depth-1)continue;
            const cell=world.turf?.[row*world.width+col];
            if(cell!=='1'&&cell!=='2')continue;
            const gx=cx+dx,gz=cz+dz;
            if(earth.bedAt(gx,gz))continue;
            const copies=d2<25?(low?2:4):d2<81?(low?1:3):1;
            for(let i=0;i<copies;i++){
                const px=gx+(hash(gx,gz,i*7)-.5)*.95, pz=gz+(hash(gx,gz,i*7+1)-.5)*.95;
                if(Math.abs(earth.offset(px,pz))>.025)continue;
                const y=ground(px,pz);
                if(y<riverLevel+.13)continue;
                const gradeX=(ground(px+.2,pz)-ground(px-.2,pz))*2.5;
                const gradeZ=(ground(px,pz+.2)-ground(px,pz-.2)) *2.5;
                if(gradeX*gradeX+gradeZ*gradeZ>1.1)continue;
                const size=.78+.42*hash(gx,gz,i*7+2);
                pose.position.set(px,y+.005,pz);
                normal.set(-gradeX,1,-gradeZ).normalize();
                pose.quaternion.setFromUnitVectors(up,normal).multiply(spin.setFromAxisAngle(up,6.28*hash(gx,gz,i*7+4)));
                pose.scale.set(size,size*(cell==='2'?1.12:1),size);
                pose.updateMatrix();grass.setMatrixAt(n++,pose.matrix);
                if(n===grassBudget)break;
            }
            if(n===grassBudget)break;
        }
        grass.count=n;grass.visible=n>0;grass.instanceMatrix.needsUpdate=true;
    }

    function beds(x,z) {
        const nearby=[];
        for(const bed of earth.beds.values()){
            if(!crops[bed.crop])continue;
            const d2=(bed.x-x)**2+(bed.z-z)**2;
            if(d2<36*36)nearby.push([d2,bed]);
        }
        nearby.sort((a,b)=>a[0]-b[0]);
        for(const levels of Object.values(crops))for(const mesh of levels)mesh.count=0;
        const now=Date.now();
        let n=0;
        for(const [,bed] of nearby){
            const g=earth.growth(bed,now),stage=g<.27?0:g<.69?1:2;
            const mesh=crops[bed.crop][stage];
            const count=bed.crop==='lettuce'?4:6;
            for(let i=0;i<count;i++){
                if(n===cropBudget)break;
                const cols=count/2, px=bed.x+(i%cols-(cols-1)/2)*.26,pz=bed.z+(i<cols?-.18:.18);
                const y=ground(px,pz);
                pose.position.set(px,y,pz);
                pose.rotation.set(0,6.28*hash(bed.x,bed.z,i),0);
                const progress=stage===0?g/.27:stage===1?(g-.27)/.42:(g-.69)/.31;
                pose.scale.setScalar((.67+.32*progress)*(.92+.13*hash(bed.x,bed.z,i+7)));
                pose.updateMatrix();mesh.setMatrixAt(mesh.count++,pose.matrix);
                n++;
            }
            if(n===cropBudget)break;
        }
        for(const levels of Object.values(crops))for(const mesh of levels){
            mesh.visible=mesh.count>0;if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
        }
    }

    let gx=Infinity,gz=Infinity,rev=-1,checked=-Infinity;
    return {update(x,z,time){
        clock.value=time;center.value.set(x,z);
        const shifted=Math.round(x)!==gx || Math.round(z)!==gz;
        const dirty=earth.revision!==rev;
        if(shifted||dirty){
            grassPatch(x,z);gx=Math.round(x);gz=Math.round(z);rev=earth.revision;
        }
        if(shifted||dirty||time-checked>1){beds(x,z);checked=time;}
    }};
}
