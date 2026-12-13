'use strict';
// Decorative objects only. World-space seeds do not touch gameplay randomness.
// One tile covers 2 x 2 metres. Each candidate owns its entire random stream.
function groundScatterTile(i,j,surface,ground){
    const positions=[],colors=[],normals=[],indices=[],shades=[];
    const palettes={
        stone:[[.25,.20,.145],[.36,.33,.26],[.126,.108,.088],[.22,.216,.187],[.43,.35,.22]],
        earth:[[.129,.063,.029],[.163,.091,.046],[.092,.047,.026],[.21,.107,.052]],
        twig:[[.132,.075,.033],[.18,.095,.046],[.087,.048,.025]]
    };
    let seed;
    function rand(){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return seed/4294967296;
    }
    function vertex(x,y,z,nx,ny,nz,color,shade){
        positions.push(x,y,z);normals.push(nx,ny,nz);
        colors.push(color[0]*shade,color[1]*shade,color[2]*shade);
    }
    // One four-corner footprint for each large stone or stick, aligned
    // to the slope. All footprints share the existing soft contact texture.
    function shadow(x,z,angle,length,width){
        const c=Math.cos(angle),s=Math.sin(angle);
        for(const dx of [-length,length])for(const dz of [-width,width]){
            const u=x+c*dx-s*dz,v=z+s*dx+c*dz;
            shades.push(u,ground(u,v)+.009,v);
        }
    }
    function lump(x,z,y,size,soil){
        const base=positions.length/3,angle=rand()*6.283;
        const palette=soil?palettes.earth:palettes.stone;
        const color=palette[Math.floor(rand()*palette.length)];
        const h=size*(soil?.68+rand()*.49:.38+rand()*.4),aspect=.58+.37*rand();
        const ca=Math.cos(angle),sa=Math.sin(angle);
        if(size>.027)shadow(x+.2*size,z+.22*size,angle,size*1.98,size*(aspect+.72));
        vertex(x+ca*size*.17,y+h,z+sa*size*.17,0,1,0,color,1.16);
        // Irregular crown, dark buried rim. Clockwise winding when seen from above.
        for(let k=0;k<6;k++){
            const a=k*Math.PI/3+rand()*.19,u=Math.cos(a),v=Math.sin(a);
            const nx=u*ca-v*sa,nz=u*sa+v*ca,r=size*(.76+rand()*.38);
            const dx=(u*ca-v*aspect*sa)*r,dz=(u*sa+v*aspect*ca)*r;
            vertex(x+dx*.77,y+h*(.4+.36*rand()),z+dz*.77,nx,.84,nz,color,.75+rand()*.34);
            vertex(x+dx,y-size*.38,z+dz,nx,.2,nz,color,.26);
            const b=base+1+2*k,c=base+1+2*((k+1)%6);
            indices.push(base,c,b,b,c,c+1,b,c+1,b+1);
        }
    }
    function stick(x,z,angle,length,width,color){
        const base=positions.length/3,c=Math.cos(angle),s=Math.sin(angle);
        shadow(x+c*length*.5,z+s*length*.5,angle,length*.84,width*3.1);
        for(let k=0;k<=2;k++){
            const bend=k===1?width*.68:0,r=width*(1-.25*k);
            const u=x+c*length*k*.5-s*bend,v=z+s*length*k*.5+c*bend,y=ground(u,v);
            vertex(u-s*r,y-.003,v+c*r,-s,.32,c,color,.52);
            vertex(u,y+r*1.45,v,0,1,0,color,1.25);
            vertex(u+s*r,y-.003,v-c*r,s,.32,-c,color,.52);
            if(k)for(let side=0;side<2;side++){
                const b=base+3*(k-1)+side;
                indices.push(b,b+3,b+1,b+1,b+3,b+4);
            }
        }
    }
    for(let row=0;row<4;row++)for(let col=0;col<4;col++){
        const a=i*4+col,b=j*4+row;
        seed=Math.imul(a,73856093)^Math.imul(b,19349663)^0x340f695d;
        seed=Math.imul(seed^seed>>>16,0x7feb352d);seed^=seed>>>15;
        const x=(a+rand())*.5,z=(b+rand())*.5,y=ground(x,z);
        const type=surface(x,z,y);
        if(!type)continue;
        const soil=type==='earth',forest=type==='forest';
        const chance=soil?.91:forest?.34:type==='gravel'?.75:type==='path'?.41:type==='sand'?.32:.075;
        if(rand()>chance)continue;
        if(!soil&&rand()<(forest?.52:type==='gravel'?.03:.14)){
            const angle=rand()*6.283,len=.17+rand()*.22,c=Math.cos(angle),s=Math.sin(angle);
            const color=palettes.twig[Math.floor(rand()*3)];
            const u=x-c*len*.5,v=z-s*len*.5;
            if(!surface(u,v,ground(u,v))||!surface(x+c*len*.5,z+s*len*.5,ground(x+c*len*.5,z+s*len*.5)))continue;
            stick(u,v,angle,len,.009+rand()*.008,color);
            stick(x,z,angle+(rand()>.5?1:-1)*(.42+rand()*.52),len*.41,.008,color);
        }else{
            const r=(.024+rand()**2*.068)*(soil?1.22:type==='gravel'?.7:1);
            lump(x,z,y,r,soil);
            const count=Math.floor(rand()*(soil?4:3));
            for(let k=0;k<count;k++){
                const angle=rand()*6.283,d=r*(1.15+rand()*1.8);
                const u=x+Math.cos(angle)*d,v=z+Math.sin(angle)*d,h=ground(u,v);
                if(surface(u,v,h))lump(u,v,h,r*(.26+.38*rand()),soil);
            }
        }
    }
    return {shades:new Float32Array(shades),positions:new Float32Array(positions),colors:new Float32Array(colors),
        normals:new Float32Array(normals),indices:new Uint16Array(indices)};
}

// Furniture can be moved on bare soil without touching earth.revision.
// Keep a two-metre spatial index. There is no per-stone scan of the catalogue,
// and only tiles under the old and new footprints need to be repacked.
function scatterFurniture(){
    const records=new Map(),buckets=new Map();
    let tick=0;
    function visit(b,tiles,add){
        // Nearby stones can scatter up to .40 m past their parent tile.
        for(let j=Math.floor((b.z-b.d-.4)/2);j<=Math.floor((b.z+b.d+.4)/2);j++)
            for(let i=Math.floor((b.x-b.w-.4)/2);i<=Math.floor((b.x+b.w+.4)/2);i++){
                const key=i+','+j;
                tiles.delete(key);
                if(add){
                    if(!buckets.has(key))buckets.set(key,new Set());
                    buckets.get(key).add(b);
                }else{
                    const set=buckets.get(key);
                    set.delete(b);
                    if(!set.size)buckets.delete(key);
                }
            }
    }
    function sync(items,tiles,x=0,z=0){
        if(!items?.length&&!records.size)return false;
        tick++;
        const before=tiles.size;
        let count=0;
        for(const o of items||[]){
            if(!o.size||o.wall)continue;
            // Radius 8.5, plus a tile and its scatter margin. Faraway rooms
            // need no map entries, including during the first frame of a save.
            const reach=13+.5*(o.size.x>o.size.z?o.size.x:o.size.z);
            const dx=o.x-x,dz=o.z-z;
            if(dx>reach||dx< -reach||dz>reach||dz< -reach)continue;
            count++;
            const old=records.get(o);
            if(old&&old.x===o.x&&old.z===o.z&&old.y===o.y&&old.rot===o.rot&&
                old.width===o.size.x&&old.depth===o.size.z){old.seen=tick;continue;}
            if(old)visit(old,tiles,false);
            const turned=Math.abs(Math.sin(o.rot||0))>.5;
            const b={x:o.x,y:o.y,z:o.z,rot:o.rot,width:o.size.x,depth:o.size.z,seen:tick,
                w:(turned?o.size.z:o.size.x)*.5+.12,d:(turned?o.size.x:o.size.z)*.5+.12};
            records.set(o,b);visit(b,tiles,true);
        }
        if(count!==records.size)for(const [o,b] of records)if(b.seen!==tick){
            visit(b,tiles,false);records.delete(o);
        }
        return tiles.size!==before;
    }
    function mask(key,surface){
        const list=buckets.get(key);
        if(!list)return surface;
        return (x,z,y)=>{
            for(const b of list)if(b.y<=y+.35&&Math.abs(b.x-x)<=b.w&&Math.abs(b.z-z)<=b.d)return null;
            return surface(x,z,y);
        };
    }
    return {sync,mask};
}

function createGroundScatter(THREE,scene,ground,surface,grain,shadowMap){
    // Packed, bounded buffers. No individual meshes, shadow casters or colliders.
    const limit=14000,geometry=new THREE.BufferGeometry();
    function buffer(ArrayType,size,count){
        return new THREE.BufferAttribute(new ArrayType(count*size),size).setUsage(THREE.DynamicDrawUsage);
    }
    const pos=buffer(Float32Array,3,limit),normal=buffer(Float32Array,3,limit),color=buffer(Float32Array,3,limit);
    const index=buffer(Uint16Array,1,limit*5);
    geometry.setAttribute('position',pos);geometry.setAttribute('normal',normal);geometry.setAttribute('color',color);
    geometry.setIndex(index);geometry.setDrawRange(0,0);
    const material=new THREE.MeshLambertMaterial({vertexColors:true});
    const centre=new THREE.Vector3();
    // Compact terrain skips soil-detail.jpg. Keep vertex colours at full
    // brightness and omit both the sampler and its interpolator in that case.
    material.customProgramCacheKey=()=>grain?'scatter-grain':'scatter-plain';
    material.onBeforeCompile=shader=>{
        shader.uniforms.scatterCentre={value:centre};
        if(grain){
            shader.uniforms.scatterGrain={value:grain};
            shader.fragmentShader='uniform sampler2D scatterGrain;varying vec2 gritUV;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
                diffuseColor.rgb*=clamp(.24+texture2D(scatterGrain,gritUV).r*1.52,.46,1.6);`);
            shader.vertexShader='varying vec2 gritUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
                gritUV=(position.xz+position.y*vec2(.68,-.81))*3.4;`);
        }
        shader.vertexShader='uniform vec3 scatterCentre;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            float d=distance(position.xz,scatterCentre.xz);
            transformed.y-=.18*smoothstep(scatterCentre.y-1.6,scatterCentre.y,d);`);
    };
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='ground-scatter';mesh.frustumCulled=false;mesh.receiveShadow=true;
    mesh.userData.skipSunCast=true;mesh.visible=false;scene.add(mesh);
    const footprints=new THREE.BufferGeometry(),quads=Math.ceil(limit/9);
    const shadePos=buffer(Float32Array,3,4*quads),uv=[],faces=[];
    for(let k=0;k<quads;k++){
        const v=k*4;
        uv.push(0,0,0,1,1,0,1,1);
        faces.push(v,v+1,v+2,v+1,v+3,v+2);
    }
    footprints.setAttribute('position',shadePos);footprints.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    footprints.setIndex(faces);footprints.setDrawRange(0,0);
    const shade=new THREE.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
    shade.onBeforeCompile=shader=>{
        shader.uniforms.scatterCentre={value:centre};
        shader.vertexShader='uniform vec3 scatterCentre;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
            transformed.y-=.18*smoothstep(scatterCentre.y-1.6,scatterCentre.y,distance(position.xz,scatterCentre.xz));`);
    };
    const contact=new THREE.Mesh(footprints,shade);
    contact.frustumCulled=false;contact.userData.skipSunCast=true;mesh.add(contact);
    let tiles=new Map(),queue=[],last='',revision=null;
    function pack(eco){
        let vertices=0,used=0,shadowFloats=0;
        for(const tile of tiles.values()){
            if(!tile)continue;
            const count=tile.positions.length/3;
            if(vertices+count>(eco?4200:limit))break;
            shadePos.array.set(tile.shades,shadowFloats);shadowFloats+=tile.shades.length;
            pos.array.set(tile.positions,vertices*3);normal.array.set(tile.normals,vertices*3);
            color.array.set(tile.colors,vertices*3);
            for(const k of tile.indices)index.array[used++]=vertices+k;
            vertices+=count;
        }
        footprints.setDrawRange(0,shadowFloats/2);
        shadePos.clearUpdateRanges();
        if(shadowFloats){shadePos.addUpdateRange(0,shadowFloats);shadePos.needsUpdate=true;}
        geometry.setDrawRange(0,used);mesh.visible=used>0;
        for(const attr of [pos,normal,color,index]){
            attr.clearUpdateRanges();
            if(used){attr.addUpdateRange(0,attr===index?used:vertices*3);attr.needsUpdate=true;}
        }
    }
    const furniture=scatterFurniture();
    function update(x,z,eco,version,rolling=false,items){
        const radius=eco?5.5:8.5;
        centre.set(x,radius,z);
        const a=Math.floor(x),b=Math.floor(z),key=a+','+b+','+radius;
        const changed=furniture.sync(items,tiles,x,z)||revision!==version||key!==last;
        if(changed){
            const wanted=[],next=new Map(),reach=radius+.72;
            for(let j=Math.floor((b+.5-reach)/2);j<=Math.floor((b+.5+reach)/2);j++)
                for(let i=Math.floor((a+.5-reach)/2);i<=Math.floor((a+.5+reach)/2);i++){
                    const d=Math.hypot(Math.max(0,Math.abs(i*2+.5-a)-1),Math.max(0,Math.abs(j*2+.5-b)-1));
                    if(d<=reach)wanted.push({i,j,d,k:i+','+j});
                }
            queue=[];
            for(const w of wanted.sort((p,q)=>p.d-q.d)){
                // Wheel passes refresh the nearest tiles first. Keep distant
                // details in place until their replacements have been built.
                const tile=rolling||revision===version?tiles.get(w.k):null;
                next.set(w.k,tile);
                if(!tile||tile.version!==version)queue.push(w);
            }
            tiles=next;last=key;revision=version;
        }
        if(!changed&&!queue.length)return;
        const until=performance.now()+(eco?.75:1.4);
        for(let k=0;queue.length&&k<8;k++){
            const w=queue.shift();
            const tile=groundScatterTile(w.i,w.j,furniture.mask(w.k,surface),ground);
            tile.version=version;tiles.set(w.k,tile);
            if(performance.now()>=until)break;
        }
        pack(eco);
    }
    return {mesh,update};
}

// The mask for the drawn track is wider than its half-metre height samples.
function scatterSurface(earth,field,lawn,water,hard){
    return (x,z,y)=>{
        if(y<water+.08||y>36||hard(x,z))return null;
        if(field.home(x,z)){
            if(earth.stairAt(x,z)||earth.bedAt(x,z)||earth.pileAt(x,z)||earth.holeOffset(x,z))return null;
            const cell=earth.landscapeAt(x,z);
            if(cell)return cell.material==='gravelPath'?'gravel':cell.material==='dirtPath'?'path':null;
            if(earth.rutAt(x,z))return null;
            if(earth.scraped.has(Math.round(x)+','+Math.round(z))||
                earth.rutAt(x+.44,z)||earth.rutAt(x-.44,z)||earth.rutAt(x,z+.44)||earth.rutAt(x,z-.44))return 'earth';
            if(y<water+1.5)return 'sand';
            if(lawn(x,z)<.34)return 'path';
        }
        if(y<water+1.5)return 'sand';
        if(field.trailDistance(x,z)<1.35)return 'path';
        return field.groveMask(x,z)>.25?'forest':'meadow';
    };
}
