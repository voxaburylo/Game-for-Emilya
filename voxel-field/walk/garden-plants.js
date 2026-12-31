'use strict';
// A travelling pressure field, shared by all foliage. The weather envelope
// interpolates between seeded wind vectors; adjoining plants sample the same gust.
const fieldWind=(()=>{
    const uniform={value:new Float32Array(4)};
    const smooth=u=>u*u*(3-2*u);
    function weather(k){
        const strength=cottageShapes.hash(k,37,8);
        const angle=(cottageShapes.hash(k,19,5)-.5)*3.8;
        const speed=strength<.22?0:.2+.85*strength;
        return [Math.cos(angle)*speed,Math.sin(angle)*speed];
    }
    let epoch=-1,from,to;
    function update(t){
        const k=Math.floor(t/22);
        if(k!==epoch){epoch=k;from=weather(k);to=weather(k+1);}
        const u=smooth(Math.min(1,Math.max(0,(t/22-k-.25)/.65)));
        uniform.value.set([from[0]+(to[0]-from[0])*u,from[1]+(to[1]-from[1])*u,t*.47,t*.21]);
    }
    const hash=i=>{const n=((i%289)+289)%289;return (((34*n+1)*n)%289)/288;};
    function noise(x){const i=Math.floor(x);return hash(i)+(hash(i+1)-hash(i))*smooth(x-i);}
    function at(x,z){
        const [a,b,t,s]=uniform.value;
        const pulse=.10+1.05*noise(.16*x+.09*z-t)+.23*noise(.31*z-.11*x+s+31);
        return {x:a*pulse,z:b*pulse};
    }
    const glsl=`
        uniform vec4 fieldAir;
        float airHash(float x){x=mod(x,289.);return mod((34.*x+1.)*x,289.)/288.;}
        float airNoise(float x){float i=floor(x),f=fract(x);return mix(airHash(i),airHash(i+1.),f*f*(3.-2.*f));}
        vec2 airAt(vec2 p){return fieldAir.xy*(.10+1.05*airNoise(dot(p,vec2(.16,.09))-fieldAir.z)
            +.23*airNoise(dot(p,vec2(-.11,.31))+fieldAir.w+31.));}
    `;
    function shaderAir(shader){
        shader.uniforms.fieldAir=uniform;
        shader.vertexShader=glsl+shader.vertexShader;
    }
    // Convert world wind to the instance's local axes, including rotated plants.
    // Растения ещё и пригибаются, когда житель проходит сквозь них (walker — его позиция).
    const walker={value:{x:0,y:-99,z:0}};
    function bend(shader,compliance,push=true){
        shaderAir(shader);
        shader.uniforms.fieldWalker=walker;
        shader.vertexShader='uniform vec3 fieldWalker;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            vec2 wind=airAt(instanceMatrix[3].xz);${push?`
            {vec2 away=instanceMatrix[3].xz-fieldWalker.xz;float d=length(away);
             float near=(1.-smoothstep(.12,.85,d))*step(abs(fieldWalker.y-instanceMatrix[3].y),1.2);
             wind+=away/max(d,.05)*near*2.6;}`:''}
            float flex=${compliance};
            transformed.x+=dot(wind,normalize(instanceMatrix[0].xz))*flex;
            transformed.z+=dot(wind,normalize(instanceMatrix[2].xz))*flex;
            transformed.y-=dot(wind,wind)*flex*.08;
        `);
    }
    function material(mat,flex){
        mat.onBeforeCompile=shader=>bend(shader,flex);
        mat.customProgramCacheKey=()=>flex;
        return mat;
    }
    return {update,at,shaderAir,bend,material,walker};
})();


// Use the same revision for the button, the held item and the 2D map.
function harvestImage(crop){
    return 'models/harvest-'+crop+'.png'+(crop==='raspberry'?'?v=garden13':'');
}

// Keep Canvas and WebGL on the same germination clock and canopy footprint.
// Old gardens stored only planted. New seeds have no visible shoot until covered.
function gardenShoot(bed,growth,now=Date.now()) {
    if (!bed.crop) return null;
    const covered=bed.covered===undefined?bed.planted:bed.covered;
    if (!Number.isFinite(covered) || covered<=0 || now-covered<=1500) return null;
    const emerging=Math.min(1,(now-covered-1500)/3200);
    const g=Math.max(0,Math.min(1,growth));
    const stage=g<.17?0:g<.69?1:2;
    const progress=stage===0?g/.17:stage===1?(g-.17)/.52:(g-.69)/.31;
    const spec=gardenCrops[bed.crop];
    if(spec.regrows){
        const fruitStage=g>=1?3:g>=.63?2:g>=.33?1:0;
        const scale=(.8+.2*g)*emerging;
        return {stage:fruitStage,view:spec.view+fruitStage,scale,radius:spec.size*.46*scale,height:spec.size*scale};
    }
    if(spec.view!==undefined&&stage===2){
        const scale=.78+.22*progress;
        return {stage,view:spec.view,scale,radius:spec.size*.43*scale,height:spec.size*scale};
    }
    const shapes=shootShapes[bed.crop]||shootShapes[spec.habit==='stalk'?'wheat':'lettuce'];
    const shape=shapes[stage];
    const scale=(shape[2]+(shape[3]-shape[2])*progress)*emerging*emerging*(3-2*emerging);
    return {stage,scale,radius:shape[0]*scale,height:shape[1]*scale};
}
const shootShapes = {
    // Radius, height, and scale at the beginning and end of each foliage stage.
    carrot:[[.057,.055,.76,1.48],[.137,.20,.42,1.13],[.15,.26,.87,1.2]],
    lettuce:[[.060,.045,.78,1.47],[.119,.105,.63,1.16],[.161,.145,.84,1.22]],
    wheat:[[.026,.095,.73,1.48],[.14,.37,.38,1.16],[.14,.65,.66,1.19]],
};

// All distances are in metres. One moving patch renders the individual meadow blades;
// the crop meshes use the same instancing path regardless of the number of planted beds.
function createGardenPlants(THREE, scene, world, ground, earth, richLeaves=true, rootCover=null) {
    const hardware = globalThis.navigator || {};
    const low = (hardware.deviceMemory || 8) <= 4 || (hardware.hardwareConcurrency || 8) <= 4;
    const reach = low ? 11 : 16;
    const grassBudget = low ? 440 : 1150;
    const cropBudget = low ? 100 : 180;
    const center = { value: new THREE.Vector2() };
    const pose = new THREE.Object3D();
    const up = new THREE.Vector3(0,1,0), normal = new THREE.Vector3(), spin = new THREE.Quaternion();
    const colors = new Map();

    function hash(x,z,salt) {
        let n = Math.imul(x,374761393) + Math.imul(z,668265263) + Math.imul(salt,1274126177);
        n = Math.imul(n ^ (n >>> 13),1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    function buffer(detailed=false) {
        const pos=[], rgb=[], indices=[], uv=detailed?[]:null;
        return {
            vertex(x,y,z,tint,u=0,v=-1) {
                if(uv)uv.push(u,v);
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
                if(uv)g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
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

    // One mesh per fruit stage. All four share the same canes and leaf
    // positions, so harvesting removes the fruit without moving the branches.
    function raspberryGeometry(stage) {
        const g=buffer(),noise=hash;
        const tau=Math.PI*2;
        // A tapered, arching cane. Cross-sections stay horizontal.
        function stem(x,y,z,a,h,reach,r,tint){
            let prev;
            for(const t of (h<0?[0,1]:[0,.44,.78,1])){
                const dist=reach*t*(1.65-.65*t);
                const row=[];
                for(let k=0;k<4;k++){
                    const phi=k*tau/4,w=r*(1-.74*t);
                    row.push(g.vertex(x+dist*Math.cos(a)+w*Math.cos(phi),y+t*h,
                        z+dist*Math.sin(a)+w*Math.sin(phi),t>.6?0x789338:tint));
                }
                if(prev)for(let k=0;k<4;k++)g.quad(prev[k],row[k],row[(k+1)%4],prev[(k+1)%4]);
                prev=row;
            }
        }
        // A crimped edge, pale central vein and a drooping tip on each leaflet.
        function blade(x,y,z,a,l,w,dy,c,vein){
            const dx=Math.cos(a),dz=Math.sin(a);
            function v(t,side,k,color){
                return g.vertex(x+dx*l*t-dz*w*side,y+dy*t+l*.25*Math.sin(t*Math.PI)+w*k,z+dz*l*t+dx*w*side,color);
            }
            const foot=v(0,0,0,0x375827);
            let prev;
            for(const [t,b] of [[.29,.88],[.51,1],[.72,.65]]){
                const row=[v(t,-b,-.16,c),v(t,0,.12,vein),v(t,b,-.12,c)];
                if(!prev){g.tri(foot,row[0],row[1]);g.tri(foot,row[1],row[2]);}
                else for(let k=0;k<2;k++)g.quad(prev[k],row[k],row[k+1],prev[k+1]);
                prev=row;
            }
            const tip=v(1,0,0,vein);
            g.tri(prev[0],tip,prev[1]);g.tri(prev[1],tip,prev[2]);
        }
        function fruit(x,y,z,r,turn){
            const ripe=stage===3;
            if(stage===1){
                // Small five-petalled flowers before the fruit sets.
                const centre=g.vertex(x,y+.01,z,0xffba39);
                for(let k=0;k<5;k++){
                    const a=k*tau/5+turn;
                    const v=(d,t)=>g.vertex(x+Math.cos(a+t)*r*d,y+d*.016,z+Math.sin(a+t)*r*d,0xfff5d9);
                    g.quad(centre,v(.74,-.6),v(1.06,0),v(.74,.6));
                }
                return;
            }
            // Raised centres on a shared lattice suggest individual drupelets.
            // Their darker seams stay readable without a separate ball per seed.
            const seam=ripe?0x970d32:0x829737,blush=ripe?0xff3750:0xecda72;
            const sides=7;
            function v(a,w,h,c){
                return g.vertex(x+r*w*Math.cos(a),y+r*h,z+r*w*Math.sin(a),c);
            }
            const bottom=v(0,0,-1.1,seam),top=v(0,0,.89,0x59802c);
            let last;
            for(let j=0;j<4;j++){
                const ring=[],width=[.46,.81,.94,.71][j];
                for(let i=0;i<sides;i++){
                    const a=turn+(i+.28*(j%2))*tau/sides;
                    ring.push(v(a,width,-.86+.51*j,j===3&&ripe?0xc62034:seam));
                }
                for(let i=0;i<sides;i++){
                    const k=(i+1)%sides;
                    if(!last)g.tri(bottom,ring[i],ring[k]);
                    else{
                        const a=turn+(i+.64)*tau/sides;
                        const c=v(a,[0,.79,1,.98][j],-.53+.51*(j-1),
                            ripe&&j===1?0xe31743:blush);
                        g.tri(last[i],ring[i],c);g.tri(ring[i],ring[k],c);
                        g.tri(ring[k],last[k],c);g.tri(last[k],last[i],c);
                    }
                    if(j===3){
                        g.tri(ring[i],top,ring[k]);
                        if(i%2===0)g.tri(top,ring[i],v(turn+(i+.43)*tau/sides,.92,.57,0x779a37));
                    }
                }
                last=ring;
            }
        }
        for(let i=0;i<6;i++){
            const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a);
            const h=i===0?.91:.54+noise(i,21,3)*.25;
            const extent=i===0?.06:.19+noise(i,13,2)*.14;
            stem(0,0,0,a,h,extent,.014,0x724529);
            for(let j=0;j<5;j++){
                const t=.29+.175*j,d=extent*t*(1.65-.65*t);
                const x=dx*d,y=h*t,z=dz*d;
                const angle=a+j*2.4+noise(i,j,12)*.68;
                const length=.128+.063*noise(i,j,17);
                const c=[0x234727,0x2d5a29,0x346824,0x437b2c,0x578e33][j];
                for(let k=-1;k<=1;k++){
                    const l=length*(k===0?1:.74),tilt=.026*j-.087+.04*noise(i,j+k,18);
                    blade(x,y,z,angle+k*.98,l,l*.376,tilt,c,j<2?0x679a43:0x8fbd51);
                }
            }
            if(!stage)continue;
            for(let j=0;j<2;j++){
                const t=.77+.22*j,d=extent*t*(1.65-.65*t),x=d*dx,y=h*t,z=d*dz;
                const angle=a+(j===0?-.59:.62),dist=.103+.025*noise(i,j,31);
                const r=(stage===2?.036:.049)+noise(i,j,33)*.009;
                const bx=x+dist*Math.cos(angle),bz=z+dist*Math.sin(angle);
                stem(x,y,z,angle,-.054,dist,.006,0x79923b);
                fruit(bx,y-.054-r*.75,bz,r,angle);
            }
        }
        return g.finish();
    }

    function grassGeometry() {
        const g=buffer();
        for(let i=0;i<(low?7:10);i++){
            const a=hash(i,7,1)*6.283, r=.28*Math.sqrt(hash(i,3,2));
            const x=Math.cos(a)*r,z=Math.sin(a)*r;
            const tall=.10+.135*hash(i,5,3);
            leaf(g,x,0,z,a,tall,.034+.077*hash(i,9,4),.010+.006*hash(i,11,5),
                0x46602f, i%3===0?0x849847:0x799345, i%4===0?0xa4af62:0x8ba558);
        }
        // Lit like the lawn they stand on. With true normals the thin blades
        // that face away from the sun turned into black sticks on a bright bank.
        const geometry=g.finish(),n=geometry.getAttribute('normal');
        for(let i=0;i<n.count;i++){
            normal.set(n.getX(i)*.3,1,n.getZ(i)*.3).normalize();
            n.setXYZ(i,normal.x,normal.y,normal.z);
        }
        return geometry;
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
        if(stage===0){
            if(species==='wheat'){
                // A grass seed first raises one folded blade; tillers form later.
                leaf(g,0,0,0,.64,.095,.026,.012,0x5c8c38,0x82b54b,0xa4cb65);
            }else{
                const lettuce=species==='lettuce', stem=lettuce?.013:.025;
                spindle(g,0,0,0,stem+.003,.0035,0x6c9847,0x9cc06b);
                for(const angle of [.40,Math.PI+.53]){
                    leaf(g,0,stem,0,angle,lettuce?.031:.030,lettuce?.060:.057,
                        lettuce?.022:.011,0x628e3f,0x8cb75a,0xa0c671);
                }
            }
            return g.finish();
        }
        if(species==='carrot'){
            if(stage===2){
                const rings=[];
                for(const [y,r] of [[.032,.021],[.014,.045],[-.035,.050],[-.097,.040],[-.164,.025],[-.223,.012],[-.277,.0015]]){
                    const row=[];
                    for(let i=0;i<10;i++){
                        const a=i*Math.PI/5,x=.015*y+.11*y*y;
                        row.push(g.vertex(x+r*Math.cos(a),y,r*Math.sin(a),i%4===1?0xec802c:y>-.17?0xe77126:0xd26924));
                    }
                    if(rings.length){
                        const prev=rings[rings.length-1];for(let i=0;i<10;i++)g.quad(prev[i],row[i],row[(i+1)%10],prev[(i+1)%10]);
                    }else for(let i=1;i<9;i++)g.tri(row[0],row[i+1],row[i]);
                    rings.push(row);
                }
            }
            const fronds=5, length=stage===1?.19:.25;
            for(let j=0;j<fronds;j++){
                const a=j*2.4;
                leaf(g,0,.011,0,a,length,.11,.013,0x467431,0x649a48,0x8cb85d);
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
            const leaves=stage===1?9:14, radius=stage===1?.108:.146;
            for(let j=0;j<leaves;j++){
                const ring=(j+.5)/leaves, a=j*2.39996;
                const r=radius*(1.1-.8*ring);
                leaf(g,.014*Math.cos(a),.012+ring*.024,.014*Math.sin(a),a,
                    radius*(.33+.68*ring),r,radius*(.42-.16*ring),
                    0x50763c,ring>.65?0xa2bb64:0x7fa44e,ring>.65?0xb4c979:0x87b058,.19);
            }
        } else {
            const stems=stage===1?3:4, h=stage===1?.36:.61;
            const stalk=stage===2?0xbca257:0x6e9440;
            const bright=stage===2?0xe2c272:0x9ab454;
            for(let j=0;j<stems;j++){
                const a=j*2.39996, x=Math.cos(a)*.039,z=Math.sin(a)*.039;
                const top=h*(1-.10*(j%3)),dx=Math.cos(a)*.039,dz=Math.sin(a)*.039;
                leaf(g,x,0,z,a,top*.77,.09,.014,stalk,stalk,bright);
                leaf(g,x,top*.23,z,a+2.9,top*.32,.12,.016,stalk,stalk,bright);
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

    function instanced(geometry,capacity,grass=false,cane=false) {
        const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
        material.onBeforeCompile=shader=>{
            // Rooted canes sway in the wind. The walker's radial impulse
            // flips sign as the resident crosses a stem and is only for soft foliage.
            fieldWind.bend(shader,grass?'.42*position.y*position.y':cane?'.075*position.y*position.y':'.13*position.y*position.y',!cane);
            if(grass){
                shader.uniforms.gardenEye=center;
                shader.vertexShader='uniform vec2 gardenEye;\n'+shader.vertexShader.replace('#include <project_vertex>',
                    'transformed*=1.-smoothstep('+String(reach-2)+'.0,'+String(reach)+'.0,length(instanceMatrix[3].xz-gardenEye));\n#include <project_vertex>');
                shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
                    '#include <normal_fragment_begin>\nnormal*=faceDirection;');
            }
        };
        material.customProgramCacheKey=()=>grass?'meadow-blades':cane?'garden-canes':'garden-crops';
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
    // Young vines spread over the bed; bush crops develop leaves along a stem.
    // Their first cotyledons can share the existing broadleaf seedling.
    const young={};
    for(const habit of ['vine','bush']){
        const g=buffer(),vine=habit==='vine',height=vine?.09:.25,reach=vine?.21:.025;
        spindle(g,0,0,0,height,.009,0x416d32,0x79a24c,reach,0);
        for(let i=1;i<=5;i++){
            const t=i/6,angle=i*2.40;
            leaf(g,reach*t,height*t,0,angle,.055,.095,.038,0x3e702e,0x608c3b,0x82a750,.15);
        }
        young[habit]=instanced(g.finish(),cropBudget);
    }
    // Only the nearest fruiting canes need full geometry. Reuse the atlas for
    // distant or very dense rows. Allocate a stage only on its first use.
    const caneBudget=low?12:20,canes=[],detailedCanes=new Set();
    // Most distant vegetables share the atlas. Its sunflower has a baked-in
    // white fringe, so dense and distant sunflower rows share a light mesh.
    const vegBudget=low?20:32,vegetables=new Map();
    function vegetableMesh(id,simpleSun){
        const key=simpleSun?'sunflower-far':id,capacity=simpleSun?cropBudget:vegBudget;
        if(vegetables.has(key))return vegetables.get(key);
        const geo=vegetableShape(id,buffer(richLeaves),simpleSun);
        const ripe=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1);
        geo.setAttribute('ripeness',ripe.setUsage(THREE.DynamicDrawUsage));
        const mesh=instanced(geo,capacity);
        // Only warm fruit, petals and seed heads change colour. The threshold
        // is in linear space. Keep green foliage and the plant's root stable.
        mesh.material.onBeforeCompile=shader=>{
            fieldWind.bend(shader,'.093*max(position.y,0.)*max(position.y,0.)');
            shader.vertexShader='attribute float ripeness;\n'+shader.vertexShader.replace(
                '#include <color_vertex>',`#include <color_vertex>
                float pigment=smoothstep(.035,.14,color.r-color.g);
                float fresh=pigment*(1.-smoothstep(.53,.97,ripeness));
                vColor.rgb=mix(vColor.rgb,vec3(.24,.44,.065)*(.38+.7*color.r),fresh);`);
            if(richLeaves)vegetableSurface(shader);
        };
        mesh.material.customProgramCacheKey=()=>richLeaves?'vegetable-surface':'vegetables';
        vegetables.set(key,mesh);growingMeshes.push(mesh);
        return mesh;
    }
    const views=new THREE.TextureLoader().load('models/garden-crop-stages.webp');
    views.colorSpace=THREE.SRGBColorSpace;
    const card=new THREE.PlaneGeometry(1,1,1,4);
    const rows=new THREE.InstancedBufferAttribute(new Float32Array(cropBudget),1);
    card.setAttribute('cropRow',rows.setUsage(THREE.DynamicDrawUsage));
    const illustrated=new THREE.MeshBasicMaterial({map:views,alphaTest:.38,side:THREE.DoubleSide});
    // Select the illustrated angle relative to the plant's own heading. Keep
    // the foot of the side views on the soil and centre overhead views on the bed.
    illustrated.onBeforeCompile=shader=>{
        fieldWind.shaderAir(shader);
        shader.vertexShader='attribute float cropRow;\n'+shader.vertexShader.replace('#include <project_vertex>',`
            vec3 root=instanceMatrix[3].xyz;
            vec3 eye=normalize(cameraPosition-root);
            float heading=dot(normalize(eye.xz+vec2(.00001)),normalize(instanceMatrix[2].xz));
            float side=acos(clamp(abs(heading),0.,1.));
            float col=side<.47?0.:(side<1.05?1.:2.);
            float overhead=smoothstep(.71,.91,eye.y);
            if(overhead>.5) col=3.;
            if(cropRow>=16.){
                vec2 front=normalize(instanceMatrix[2].xz);
                vec2 dir=normalize(eye.xz+vec2(.00001));
                float bearing=atan(dir.x*front.y-dir.y*front.x,dot(dir,front));
                col=mod(floor(bearing/1.5707963+.5)+4.,4.);
            }
            vec2 frameUv=uv;
            if(cropRow<16. && heading<0. && col<3.)frameUv.x=1.-frameUv.x;
            vMapUv=(vec2(col+4.*mod(cropRow,2.),9.-floor(cropRow*.5))+frameUv*0.996+.002)/vec2(8.,10.);
            float size=length(instanceMatrix[0].xyz);
            float height=length(instanceMatrix[1].xyz);
            vec2 right=normalize(vec2(eye.z,-eye.x)+vec2(.00001));
            vec3 vertical=normalize(mix(vec3(0.,1.,0.),vec3(right.y,0.,-right.x),overhead));
            vec3 worldPoint=root+size*(position.x*vec3(right.x,0.,right.y)
                +(position.y+.5*(1.-overhead))*(height/size)*vertical+vec3(0.,.35*overhead,0.));
            worldPoint.xz+=airAt(root.xz)*.09*size*uv.y*uv.y;
            vec4 mvPosition=viewMatrix*vec4(worldPoint,1.);
            gl_Position=projectionMatrix*mvPosition;
        `);
    };
    const mature=new THREE.InstancedMesh(card,illustrated,cropBudget);
    mature.count=0;mature.frustumCulled=false;mature.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(mature);
    const produce=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthWrite:false}));
    const productImages=new Map();
    produce.visible=false;scene.add(produce);
    const growingMeshes=[...Object.values(crops).flat(),...Object.values(young)];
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
            if(earth.bedAt(gx,gz)||earth.landscapeAt(gx,gz))continue;
            const copies=d2<25?(low?2:4):d2<81?(low?1:3):1;
            for(let i=0;i<copies;i++){
                const px=gx+(hash(gx,gz,i*7)-.5)*.95, pz=gz+(hash(gx,gz,i*7+1)-.5)*.95;
                if(Math.abs(earth.offset(px,pz))>.025||Math.abs(earth.gradeOffset(px,pz))>.025)continue;
                const y=ground(px,pz);
                if(y<riverLevel+.13)continue;
                if(typeof bogAmount==='function'&&bogAmount(px,pz,y)>.25)continue;   // трясина (bog.js)
                const meadow=clamp((sandMargin(px,pz,y)+.15)/1.4,0,1);
                const cover=rootCover?Math.min(meadow,rootCover(px,pz)):meadow;
                if(hash(gx,gz,i*7+5)>=cover)continue;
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
            if(!bed.crop||bed===lifting)continue;
            const d2=(bed.x-x)**2+(bed.z-z)**2;
            if(d2<36*36)nearby.push([d2,bed]);
        }
        nearby.sort((a,b)=>a[0]-b[0]);
        for(const mesh of growingMeshes)mesh.count=0;
        mature.count=0;
        // Prefer an existing 3D bush near the budget/distance boundary.
        // Walking back and forth by a few centimetres must not swap it for a card.
        const candidates=[];
        for(const [d2,bed] of nearby){
            if(bed.crop!=='raspberry'||!bed.covered&&!bed.planted)continue;
            const distance=Math.sqrt(d2)-(detailedCanes.has(bed)?1.5:0);
            if(distance<11)candidates.push({bed,distance});
        }
        candidates.sort((a,b)=>a.distance-b.distance);
        detailedCanes.clear();
        for(const c of candidates.slice(0,caneBudget))detailedCanes.add(c.bed);
        let vegCount=0;
        const now=Date.now();
        let n=0,germinating=false;
        for(const [distance2,bed] of nearby){
            const cover=bed.covered===undefined?bed.planted:bed.covered;
            if(cover>0 && now-cover<4800)germinating=true;
            const age=earth.growth(bed,now),shoot=gardenShoot(bed,age,now);
            if(!shoot)continue;
            const spec=gardenCrops[bed.crop];
            const bramble=detailedCanes.has(bed);
            if(bramble){
                if(!canes[shoot.stage]){
                    const cane=instanced(raspberryGeometry(shoot.stage),caneBudget,false,true);
                    cane.material.emissive.setHex(0x0b1003);
                    canes[shoot.stage]=cane;growingMeshes.push(cane);
                }
            }
            const detailedVeg=!spec.regrows&&spec.view!==undefined&&shoot.stage>0&&
                distance2<100&&vegCount<vegBudget;
            const simpleSun=bed.crop==='sunflower'&&shoot.stage>0&&!detailedVeg;
            const vegetable=detailedVeg||simpleSun;
            const pictured=!bramble&&!vegetable&&shoot.view!==undefined;
            const levels=crops[bed.crop]||crops[spec.habit==='stalk'?'wheat':'lettuce'];
            let mesh,radius=Math.max(.035,shoot.radius),size=shoot.scale;
            let y=ground(bed.x,bed.z)-Math.min(.022,.15*shoot.height);
            if(vegetable){
                if(detailedVeg)vegCount++;
                // Carry the root from the furrow floor towards the shoulders as
                // the crown grows, without shearing a stalk along the trench.
                const progress=THREE.MathUtils.smoothstep(age,.06,1);
                size=.14+.86*progress;
                radius=.5;
                if(bed.crop==='carrot'){
                    mesh=crops.carrot[shoot.stage];size*=1.4;
                    y+=.029*progress;
                }else{
                    mesh=vegetableMesh(bed.crop,simpleSun);
                    mesh.geometry.attributes.ripeness.setX(mesh.count,age);
                    y-=Math.min(0,soilHeight(bed,bed.x,bed.z))*size;
                }
            }else{
                mesh=bramble?canes[shoot.stage]:pictured?mature:(shoot.stage===1&&young[spec.habit])||levels[shoot.stage];
                if(pictured||bramble)size*=spec.size;
            }
            pose.position.set(bed.x,y,bed.z);
            const turn=hash(bed.x,bed.z,1);
            pose.rotation.set(0,vegetable&&bed.crop==='sunflower'?(turn-.5)*1.2:6.28*turn,0);
            // Stable differences within a row, even after saving and reloading.
            const spread=.95+.1*hash(bed.x,bed.z,17);
            // Без воды растение вянет: ниже, шире и бурее; засохшее — совсем бурое и плоское.
            const wilt=bed.dead?1:bed.health<.6?(.6-bed.health)/.6:0;
            pose.scale.set(size*spread*(1+.12*wilt),size*(.96+.08*hash(bed.x,bed.z,4))*(1-.55*wilt),size*spread*(1+.15*wilt));
            pose.updateMatrix();
            if(pictured)rows.setX(mesh.count,shoot.view);
            else tiltGardenBase(pose.matrix.elements,ground,bed.x,bed.z,radius);
            tintWilt(mesh,mesh.count,wilt);
            mesh.setMatrixAt(mesh.count++,pose.matrix);
            if(++n===cropBudget)break;
        }
        for(const mesh of growingMeshes){
            mesh.visible=mesh.count>0;if(mesh.visible)mesh.instanceMatrix.needsUpdate=true;
        }
        for(const mesh of vegetables.values())if(mesh.visible)mesh.geometry.attributes.ripeness.needsUpdate=true;
        for(const mesh of tinted)mesh.instanceColor.needsUpdate=true;
        mature.visible=mature.count>0;
        if(mature.visible){rows.needsUpdate=true;mature.instanceMatrix.needsUpdate=true;}
        return germinating;
    }

    // Share the mature plant geometry with the harvest carried in the pinch hand.
    const held=new THREE.Mesh(crops.lettuce[2].geometry,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
    held.visible=false;scene.add(held);
    function carry(work,joint){
        const carrying=work?.kind==='harvest'&&work.time>=work.duration*.44&&work.time<work.duration*.96;
        produce.visible=carrying&&gardenCrops[work.crop].view!==undefined;
        if(produce.visible){
            if(!productImages.has(work.crop)){
                const texture=new THREE.TextureLoader().load(harvestImage(work.crop));
                texture.colorSpace=THREE.SRGBColorSpace;productImages.set(work.crop,texture);
            }
            produce.material.map=productImages.get(work.crop);joint.getWorldPosition(produce.position);
            produce.position.y-=.04;produce.scale.setScalar(.13+.14*gardenCrops[work.crop].size);
        }
        held.visible=carrying&&!produce.visible;
        if(!held.visible)return;
        held.geometry=crops[work.crop][2].geometry;joint.getWorldPosition(held.position);
        const t=work.time/work.duration,free=THREE.MathUtils.smoothstep(t,.58,.83);
        held.position.y-=.055;
        held.rotation.set(.38*free,work.yaw,.32*free);
        held.scale.setScalar(work.crop==='wheat'?.70:.95);
    }

    // Цвет увядания на экземпляр. Буфер цвета появляется только когда что-то завяло.
    const wiltColor=new THREE.Color(),tinted=new Set();
    function tintWilt(mesh,i,w){
        if(!w&&!mesh.instanceColor)return;
        if(!mesh.instanceColor)mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3).fill(1),3);
        wiltColor.setRGB(1-.3*w,1-.55*w,1-.85*w);mesh.setColorAt(i,wiltColor);tinted.add(mesh);
    }
    let lifting=null,imprint=-1,gx=Infinity,gz=Infinity,rev=-1,checked=-Infinity,germinating=false;
    // Зимой растения тоже рисуем: видно, что морковка ждёт под снегом и её можно собрать.
    return {carry,update(x,z,time,work){
        const lifted=work?.kind==='harvest'&&!gardenCrops[work.crop].regrows&&work.time>=work.duration*.44?earth.bedAt(work.x,work.z):null;
        if(lifted!==lifting){lifting=lifted;checked=-Infinity;}
        center.value.set(x,z);
        const shifted=Math.round(x)!==gx || Math.round(z)!==gz;
        const dirty=earth.revision!==rev||imprint!==earth.imprintRevision;imprint=earth.imprintRevision;
        if(shifted||dirty){
            if(!globalThis.WorldWeather?.winter)grassPatch(x,z);gx=Math.round(x);gz=Math.round(z);rev=earth.revision;
        }
        if(shifted||dirty||time-checked>(germinating?.075:1)){
            germinating=beds(x,z);checked=time;
        }
    }};
}
