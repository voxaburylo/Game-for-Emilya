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

// Сколько растений на одной грядке (метр на метр): вдоль борозды, поперёк, доля размера.
// Крупные (томат, тыква, подсолнух) растут по одному, мелкие — рядами.
const gardenRows=(()=>{
    const five=(a,b,s)=>[[0,0,1],[a,b,s],[-a-.01,b-.01,s*.95],[a-.01,-b-.01,s*.98],[-a+.02,-b,s*.92]];
    const three=(a,b,s)=>[[0,0,1],[a,b,s],[-a,-b,s*.95]];
    return {
        lettuce:five(.29,.29,.93),carrot:five(.28,.28,.95),garlic:five(.28,.29,.85),beet:five(.29,.30,.74),
        wheat:[...five(.30,.27,.95),[.02,.33,.9],[.0,-.33,.93]],strawberry:three(.27,.27,.88),corn:three(.31,.16,.9)
    };
})();
const lonePlant=[[0,0,1]];
function rowsOf(crop){return gardenRows[crop]||lonePlant;}

// All distances are in metres. One moving patch renders the individual meadow blades;
// the crop meshes use the same instancing path regardless of the number of planted beds.
function createGardenPlants(THREE, scene, world, ground, earth, richLeaves=true, rootCover=null) {
    const hardware = globalThis.navigator || {};
    const low = (hardware.deviceMemory || 8) <= 4 || (hardware.hardwareConcurrency || 8) <= 4;
    const reach = low ? 11 : 16;
    const grassBudget = low ? 440 : 1150;
    const cropBudget = low ? 100 : 180;
    const small = !!hardware.maxTouchPoints || low;   // телефон и планшет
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
        const pos=[], rgb=[], indices=[], uv=detailed?[]:null, buds=detailed?[]:null;
        let bud=[0,0,0,0];
        return {
            // Следующие вершины — плод (1), цветок (2) или кочан/корень (4), растущий из точки p.
            grow(p,kind=0){bud=p?[p[0],p[1],p[2],kind]:[0,0,0,0];},
            vertex(x,y,z,tint,u=0,v=-1) {
                if(uv){uv.push(u,v);buds.push(...bud);}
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
                if(uv){g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('bud',new THREE.Float32BufferAttribute(buds,4));}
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
    function raspberryGeometry(stage,coarse=false) {
        // Листья и цветы — фото из garden/leaf-raspberry.webp (слева тройной лист, справа цветок);
        // побеги и ягоды берут цвет вершин: их UV смотрит в белый квадрат той же картинки.
        const sheet=buffer(true),noise=hash;
        const g={...sheet,vertex:(x,y,z,tint,u=.89,v=.2)=>sheet.vertex(x,y,z,tint,u,v)};
        const tau=Math.PI*2;
        // A tapered, arching cane. Cross-sections stay horizontal.
        function stem(x,y,z,a,h,reach,r,tint){
            let prev;
            for(const t of (h<0?[0,1]:coarse?[0,.6,1]:[0,.44,.78,1])){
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
        // Тройной лист на черешке: сложен вдоль жилки, кончик свисает.
        function spray(x,y,z,a,l,rise,tint){
            const dx=Math.cos(a),dz=Math.sin(a);
            let prev;
            for(const t of coarse?[0,1]:[0,.52,1]){
                const row=[];
                for(const side of [-1,0,1]){
                    const w=side*l*.5,h=rise*Math.sin(t*2.3)*l-(side?.13*l*t:0)-.16*l*t*t*t;
                    row.push(g.vertex(x+dx*l*t-dz*w,y+h,z+dz*l*t+dx*w,tint,.25+.247*side,.004+.99*t));
                }
                if(prev)for(let k=0;k<2;k++)g.quad(prev[k],row[k],row[k+1],prev[k+1]);
                prev=row;
            }
        }
        function fruit(x,y,z,r,turn){
            const ripe=stage===3;
            if(stage===1){
                // Небольшой белый цветок, повёрнут вверх и наружу.
                const c=Math.cos(turn),q=Math.sin(turn),w=r*.72;
                const v=(a,b)=>g.vertex(x+(-q*a-c*b*.7)*w,y+(.2+b*.7)*w,z+(c*a-q*b*.7)*w,0xffffff,.625+.114*a,.75+.23*b);
                g.quad(v(-1,-1),v(1,-1),v(1,1),v(-1,1));
                return;
            }
            // Raised centres on a shared lattice suggest individual drupelets.
            // Their darker seams stay readable without a separate ball per seed.
            const seam=ripe?0x970d32:0x829737,blush=ripe?0xff3750:0xecda72;
            const sides=coarse?5:6;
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
                const c=[0x9aa58c,0xb2bd9e,0xcbd5b4,0xe4ecca,0xffffff][j];
                spray(x,y,z,angle,length*1.5,.10+.09*j+.3*noise(i,j,18),c);
            }
            if(!stage)continue;
            for(let j=0;j<(i%2||i===4?2:3);j++){
                const t=[.99,.77,.58][j],d=extent*t*(1.65-.65*t),x=d*dx,y=h*t,z=d*dz;
                const angle=a+[.62,-.59,1.4][j],dist=.093+.035*noise(i,j,31);
                const r=(stage===2?.022:.029)+noise(i,j,33)*.006;
                const bx=x+dist*Math.cos(angle),bz=z+dist*Math.sin(angle);
                stem(x,y,z,angle,-.054,dist,.006,0x79923b);
                // Кисть: ягода покрупнее на конце и поменьше рядом, а не одна огромная.
                for(let k=0;k<(j||coarse||stage===1?1:2);k++){
                    const q=angle+(k?1.9-3.7*(i%2):0),o=k?r*1.15:0,m=r*(k?.86:1);
                    fruit(bx+o*Math.cos(q),y-.054-m*(k?.35:.75),bz+o*Math.sin(q),stage===1?r*1.4:m,q);
                }
            }
        }
        const bush=sheet.finish();
        bush.deleteAttribute('bud');   // UV здесь — место на картинке, а не форма листа овоща
        return bush;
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
    function spindle(g,x,y,z,height,radius,tint,light,leanX=0,leanZ=0,sides=5) {
        const rings=[];
        for(const [t,scale] of sides<4?[[0,.27],[.45,1],[1,.13]]:[[0,.27],[.23,.92],[.65,1],[1,.13]]){
            const ring=[];
            for(let j=0;j<sides;j++){
                const a=j*2*Math.PI/sides;
                ring.push(g.vertex(x+leanX*t+radius*scale*Math.cos(a),y+height*t,
                    z+leanZ*t+radius*scale*Math.sin(a),j===1||t===1?light:tint));
            }
            if(rings.length){
                const lower=rings[rings.length-1];
                for(let j=0;j<sides;j++)g.quad(lower[j],ring[j],ring[(j+1)%sides],lower[(j+1)%sides]);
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
                for(const [y,r] of [[.032,.021],[.014,.045],[-.035,.050],[-.097,.040],[-.223,.012]]){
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
            // Перистая ботва: тонкая дуга-стебель и пары мелких рассечённых листиков.
            const fronds=stage===1?6:8, length=stage===1?.19:.27;
            for(let j=0;j<fronds;j++){
                const a=j*2.4,dx=Math.cos(a),dz=Math.sin(a),reach=(.07+.10*(j%3)/2)*(stage===1?.8:1),h=length*(1-.13*(j%3));
                const at=t=>[dx*reach*(.2*t+.8*t*t),.011+h*(1.35*t-.35*t*t),dz*reach*(.2*t+.8*t*t)];
                let last=null;
                for(const t of [0,.5,1]){
                    const [x,y,z]=at(t),w=.0045*(1.2-t);
                    const row=[g.vertex(x-dz*w,y,z+dx*w,0x4e7a30),g.vertex(x+dz*w,y,z-dx*w,0x7da549)];
                    if(last)g.quad(last[0],last[1],row[1],row[0]);
                    last=row;
                }
                for(let k=0;k<7;k++){
                    const t=.34+.105*k,[x,y,z]=at(t),size=.062*(1.15-.75*t);
                    for(const side of [-1,1]){
                        const b=a+side*(1.25-.5*t),ex=Math.cos(b),ez=Math.sin(b);
                        const dark=k%2?0x3c6a2a:0x467a31,light=j%2?0x74a748:0x639a3e;
                        const root=g.vertex(x,y,z,dark);
                        // Три зубца вместо одного широкого листа.
                        for(const [turn,len] of [[-.62,.72],[0,1],[.62,.72]]){
                            const c=b+turn,l=size*len;
                            const tip=g.vertex(x+Math.cos(c)*l,y+.3*l+.006*side,z+Math.sin(c)*l,light);
                            const mid=g.vertex(x+Math.cos(c+.3)*l*.55,y+.25*l-.004,z+Math.sin(c+.3)*l*.55,dark);
                            g.tri(root,mid,tip);
                        }
                    }
                }
            }
        } else if(species==='lettuce'){
            // Кудрявый лист: край волной, у основания темнее, серединка кочанчика светлая.
            const leaves=stage===1?9:16, radius=stage===1?.108:.172;
            for(let j=0;j<leaves;j++){
                const ring=(j+.5)/leaves, a=j*2.39996,dx=Math.cos(a),dz=Math.sin(a);
                const r=radius*(1.1-.80*ring),h=radius*(.20+.78*ring),w=radius*(.60-.25*ring);
                const pale=ring>.62;
                let last=null;
                for(let i=0;i<4;i++){
                    const t=i/3,out=.012+r*(.35*t+.65*t*t),y=.010+h*(1.45*t-.45*t*t)-(1-ring)*radius*.22*t*t*t;
                    const half=w*[.22,.78,1,.62][i],row=[];
                    for(let k=-2;k<=2;k++){
                        const s=k/2,edge=Math.abs(s),wave=(k&1?1:-1)*(i%2?1:-1)*edge*w*.19*t;
                        const back=out-(i===3?.16*r*s*s:0)+(k&1?.05*r*t:0);
                        const color=i===0?0xb9cf8c:k===0?(pale?0xb8cf78:0x8fb354):edge<.8?(pale?0x8fb550:0x5c8f38):(pale?0x9fc85c:0x6fa544);
                        row.push(g.vertex(dx*back-dz*half*s,y+wave+.20*half*edge,dz*back+dx*half*s,color));
                    }
                    if(last)for(let k=0;k<4;k++)g.quad(last[k],last[k+1],row[k+1],row[k]);
                    last=row;
                }
            }
        } else {
            const stems=stage===1?3:4, h=stage===1?.36:.61;
            const stalk=stage===2?0xbca257:0x6e9440;
            const bright=stage===2?0xe2c272:0x9ab454;
            for(let j=0;j<stems;j++){
                const a=j*2.39996, x=Math.cos(a)*.052,z=Math.sin(a)*.052;
                const top=h*(1-.10*(j%3)),dx=Math.cos(a)*.039,dz=Math.sin(a)*.039;
                leaf(g,x,0,z,a,top*.77,.09,.0075,stalk,stalk,bright);
                leaf(g,x,top*.23,z,a+2.9,top*.32,.12,.008,stalk,stalk,bright);
                spindle(g,x,0,z,top,.0045,stalk,bright,dx,dz,3);
                if(stage===2){
                    for(let k=0;k<6;k++){
                        const sign=k%2===0?1:-1;
                        spindle(g,x+dx,top-.086+k*.017,z+dz,.049,.012,
                            0xbda153,0xe8c97a,Math.cos(a)*sign*.017,Math.sin(a)*sign*.017,3);
                    }
                    leaf(g,x+dx,top+.028,z+dz,a,.046,.008,.002,stalk,bright,bright);
                }
            }
        }
        return g.finish();
    }

    // Рост и увядание одного растения: ripeness = (возраст 0–1, увядание 0–1).
    // Плоды завязываются после цветов и наливаются до урожая, а не появляются готовыми на ростке.
    // Без воды листья повисают вокруг стебля (плоды не сплющиваются), засохшее — соломенное.
    function growing(shader,rich){
        shader.vertexShader='attribute vec2 ripeness;\n'+(rich?'attribute vec4 bud;\n':'')+shader.vertexShader.replace(
            '#include <begin_vertex>',`#include <begin_vertex>
            ${rich?`if(bud.w>.5){
                float set=bud.w<1.5?smoothstep(.40,.97,ripeness.x):bud.w<2.5?smoothstep(.26,.40,ripeness.x):
                    bud.w<3.5?1.:bud.w<4.5?smoothstep(.12,.95,ripeness.x):.22+.78*smoothstep(.42,.92,ripeness.x);
                transformed=mix(bud.xyz,transformed,set);
            }`:''}
            transformed.y-=ripeness.y*min(.72*max(transformed.y,0.),.85*length(transformed.xz));`).replace(
            '#include <color_vertex>',`#include <color_vertex>
            #ifdef USE_COLOR
            ${rich?`float pigment=smoothstep(.035,.14,color.r-color.g)*(bud.w>.5&&bud.w<1.5||bud.w>4.5?1.:0.);
            float fresh=pigment*(1.-smoothstep(.62,.97,ripeness.x));
            vColor.rgb=mix(vColor.rgb,vec3(.24,.44,.065)*(.38+.7*color.r),fresh);`:''}
            float straw=dot(vColor.rgb,vec3(.3,.6,.1));
            vColor.rgb=mix(vColor.rgb,vColor.rgb*vec3(1.7,1.12,.45),min(1.,ripeness.y*1.4));
            vColor.rgb=mix(vColor.rgb,vec3(.20,.125,.055)*(.45+3.2*straw),smoothstep(.55,1.,ripeness.y));
            #endif`);
    }
    function instanced(geometry,capacity,grass=false,cane=false) {
        const material=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
        const rich=!!geometry.attributes.bud,soft=!cane;
        // Rooted canes sway in the wind. The walker's radial impulse
        // flips sign as the resident crosses a stem and is only for soft foliage.
        const flex=grass?'.42*position.y*position.y':cane?'.075*position.y*position.y':
            rich?'.093*max(position.y,0.)*max(position.y,0.)':'.13*position.y*position.y';
        material.onBeforeCompile=shader=>{
            fieldWind.bend(shader,flex,soft);
            if(grass){
                shader.uniforms.gardenEye=center;
                shader.vertexShader='uniform vec2 gardenEye;\n'+shader.vertexShader.replace('#include <project_vertex>',
                    'transformed*=1.-smoothstep('+String(reach-2)+'.0,'+String(reach)+'.0,length(instanceMatrix[3].xz-gardenEye));\n#include <project_vertex>');
                shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
                    '#include <normal_fragment_begin>\nnormal*=faceDirection;');
            }else growing(shader,rich);
            if(rich)vegetableSurface(shader);
        };
        const key=grass?'meadow-blades':(cane?'garden-canes':'garden-crops')+(rich?'-rich':'');
        material.customProgramCacheKey=()=>key;
        if(!grass)globalThis.WorldWeather?.patchSnow?.(material,.6);   // зимой — снег на листьях, плоды видно
        if(!grass){
            const ripe=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2);
            geometry.setAttribute('ripeness',ripe.setUsage(THREE.DynamicDrawUsage));
        }
        const mesh=new THREE.InstancedMesh(geometry,material,capacity);
        mesh.count=0;mesh.frustumCulled=false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if(!grass){
            // Тень растения на земле. На телефоне карта теней рисуется редко (phone-shadows.js)
            // и не берёт предметы со своим материалом глубины, там хватает обычного.
            mesh.castShadow=true;mesh.receiveShadow=!small;
            if(!small){
                const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
                depth.onBeforeCompile=shader=>{fieldWind.bend(shader,flex,soft);growing(shader,rich);};
                depth.customProgramCacheKey=()=>key+'-depth';
                mesh.customDepthMaterial=depth;
            }
        }
        scene.add(mesh);return mesh;
    }

    const grass=instanced(grassGeometry(),grassBudget,true);
    const crops={};
    for(const species of ['carrot','lettuce','wheat']){
        crops[species]=Array.from({length:3},(_,i)=>instanced(cropGeometry(species,i),cropBudget*7));
    }
    // Подробные растения стоят рядом с игроком, дальше — та же форма, но в несколько раз легче.
    // Меш вида создаётся, только когда он понадобился.
    const caneBudget=low?12:20,detailed=new Set();
    const vegBudget=low?24:32,vegetables=new Map();
    let caneSheet=null;
    function plantMesh(id,far,stage=0){
        const key=id+(far?'-far':'')+stage;
        let mesh=vegetables.get(key);
        if(!mesh){
            const cane=id==='raspberry';
            const geo=cane?raspberryGeometry(stage,far):vegetableShape(id,buffer(richLeaves),far);
            mesh=instanced(geo,far?cropBudget*rowsOf(id).length:cane?caneBudget:vegBudget*rowsOf(id).length,false,cane);
            if(cane){
                caneSheet??=new THREE.TextureLoader().load('garden/leaf-raspberry.webp');
                caneSheet.colorSpace=THREE.SRGBColorSpace;caneSheet.anisotropy=2;
                Object.assign(mesh.material,{map:caneSheet,alphaTest:.45,emissive:new THREE.Color(0x0b1003)});
            }
            vegetables.set(key,mesh);growingMeshes.push(mesh);
        }
        return mesh;
    }
    const produce=new THREE.Sprite(new THREE.SpriteMaterial({transparent:true,depthWrite:false}));
    const productImages=new Map();
    produce.visible=false;scene.add(produce);
    const growingMeshes=Object.values(crops).flat();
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
        // Вблизи — подробные растения. Запас 1,5 м, чтобы на границе вид не мигал туда-сюда.
        const near=nearby.map(([d2,bed])=>({bed,distance:Math.sqrt(d2)-(detailed.has(bed)?1.5:0)}))
            .filter(c=>c.distance<(c.bed.crop==='raspberry'?11:10)).sort((a,b)=>a.distance-b.distance);
        detailed.clear();
        let canes=0,veg=0;
        const now=Date.now();
        for(const {bed} of near){
            // Всходам и культурам с одной моделью место в запасе не нужно.
            if(crops[bed.crop]||earth.growth(bed,now)<.17&&bed.crop!=='raspberry')continue;
            if(bed.crop==='raspberry'?canes++<caneBudget:veg++<vegBudget)detailed.add(bed);
        }
        let n=0,germinating=false;
        for(const [,bed] of nearby){
            const cover=bed.covered===undefined?bed.planted:bed.covered;
            if(cover>0 && now-cover<4800)germinating=true;
            const age=earth.growth(bed,now),shoot=gardenShoot(bed,age,now);
            if(!shoot)continue;
            const spec=gardenCrops[bed.crop],far=!detailed.has(bed);
            const vegetable=!spec.regrows&&spec.view!==undefined&&shoot.stage>0;
            const levels=crops[bed.crop]||crops[spec.habit==='stalk'?'wheat':'lettuce'];
            let mesh,radius=Math.max(.035,shoot.radius),size=shoot.scale,progress=0;
            if(vegetable){
                // Carry the root from the furrow floor towards the shoulders as
                // the crown grows, without shearing a stalk along the trench.
                progress=THREE.MathUtils.smoothstep(age,.06,1);
                size=.14+.86*progress;radius=.5;
                if(bed.crop==='carrot'){mesh=levels[shoot.stage];size*=1.4;}
                else mesh=plantMesh(bed.crop,far);
            }else if(spec.regrows){mesh=plantMesh(bed.crop,far,shoot.stage);size*=spec.size;}
            else{
                mesh=levels[shoot.stage];
                if(bed.crop==='lettuce'&&shoot.stage)size*=1.15;
            }
            // Без воды листья повисают и желтеют, засохшее растение — соломенное (growing).
            const wilt=bed.dead?1:bed.health<.6?.75*(.6-bed.health)/.6:0;
            const rows=rowsOf(bed.crop),axis=rows.length>1?furrowAngle(bed):0,ax=Math.cos(axis),az=Math.sin(axis);
            for(let k=0;k<rows.length;k++){
                // Несколько растений вдоль борозды, как на настоящей грядке. Первое — в середине.
                const [along,across,share]=rows[k],salt=k*31;
                const jx=k?(hash(bed.x,bed.z,salt+5)-.5)*.07:0,jz=k?(hash(bed.x,bed.z,salt+6)-.5)*.07:0;
                const px=bed.x+along*ax-across*az+jx,pz=bed.z+along*az+across*ax+jz,scale=size*share;
                let y=ground(px,pz)-Math.min(.022,.15*shoot.height*share);
                if(vegetable){
                    if(bed.crop==='carrot')y-=.012*progress;
                    else y-=Math.min(0,soilHeight(bed,px,pz))*scale+(bed.crop==='garlic'?.06*scale:0);
                }
                pose.position.set(px,y,pz);
                const turn=hash(bed.x,bed.z,salt+1);
                pose.rotation.set(0,vegetable&&bed.crop==='sunflower'?(turn-.5)*1.2:6.28*turn,0);
                // Stable differences within a row, even after saving and reloading.
                const spread=.95+.1*hash(bed.x,bed.z,salt+17);
                pose.scale.set(scale*spread,scale*(.96+.08*hash(bed.x,bed.z,salt+4))*(1-.2*wilt),scale*spread);
                pose.updateMatrix();
                tiltGardenBase(pose.matrix.elements,ground,px,pz,k?Math.min(radius,.16):radius);
                mesh.geometry.attributes.ripeness.setXY(mesh.count,age,wilt);
                mesh.setMatrixAt(mesh.count++,pose.matrix);
            }
            if(++n===cropBudget)break;
        }
        for(const mesh of growingMeshes){
            mesh.visible=mesh.count>0;if(!mesh.visible)continue;
            mesh.instanceMatrix.needsUpdate=true;mesh.geometry.attributes.ripeness.needsUpdate=true;
        }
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

    let lifting=null,imprint=-1,gx=Infinity,gz=Infinity,rev=-1,checked=-Infinity,germinating=false;
    // Зимой растения тоже рисуем: видно, что морковка ждёт под снегом и её можно собрать.
    return {carry,refresh(){rev=-1;},update(x,z,time,work){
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
