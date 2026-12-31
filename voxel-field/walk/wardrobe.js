'use strict';
const ResidentWardrobe=(()=>{
    const ranges={brows:8,eyes:8,nose:26,lips:8,ears:15,hair:36,hat:22,glasses:14,outfit:6,bottom:1,bag:1};
    const labels={
        outfit:['Футболка с эмблемой','Футболка с V-образным вырезом','Синее платье с кантом','Цветочный сарафан','Кошачий костюм','Заячье худи'],
        bottom:['Брюки с помпоном'],bag:['Синяя сумка через плечо'],
        hair:['Короткая волна','Косая чёлка','Афро','Взъерошенные','Ёжик','Светлые пряди','Пепельное каре','Боб','Волны с чёлкой','Слоистая стрижка','Зачёс назад','Медные волны','Высокий хвост','Два пучка','Длинные прямые','Высокий пучок','Боковая коса','Длинные медные','Короткий каштан','Тёмная чёлка','Мелкие кудри','Короткий фейд','Текстурные пряди','Светлая чёлка','Высокая укладка','Гладкая волна','Боковой пробор','Кудри','Рваная чёлка','Светлые пики','Небрежный пучок','Тёмные слои','Дреды','Удлинённый зачёс','Светлые слои','Длинные волны'],
        hat:['Синяя кепка','Шапка с помпоном','Панама','Кепка назад','Горчичная шапка','Козырёк','Канотье','Федора','Берет','Походная шляпа','Кепи','Ушанка','Соломенная шляпа','Поварской колпак','Праздничный колпак','Шапка с ушками','Ковбойская шляпа','Повязка','Рыжая кепка назад','Шляпа с бантом','Ободок с ушками','Розовый берет'],
        glasses:['Чёрная оправа','Круглые золотые','Черепаховая оправа','Прозрачная оправа','Кошачий глаз','Безободковые','Тёмные прямоугольные','Авиаторы','Круглые дымчатые','Спортивные','Янтарные','Клубная оправа','Коричневая классика','Зеркальный визор'],
        ears:['Классические','С крупной мочкой','Заострённые','Округлые','Компактные','Удлинённые','Небольшие','Узкие','Оттопыренные','Мягкий контур','Золотые гвоздики','Серебряные кольца','Пирсинг','Золотые кольца','Цветные камни']
    };
    const cache=new Map();
    function image(file){
        if(!cache.has(file)){
            const img=new Image();img.src='../ui/wardrobe/'+file+'.webp';
            cache.set(file,img.decode().then(()=>img).catch(e=>{cache.delete(file);throw e;}));
        }
        return cache.get(file);
    }
    // Одна картинка — одна копия в видеокарте, сколько бы людей её ни носило:
    // у каждого своя Texture, а Source общий. needsUpdate здесь не годится,
    // он заставил бы отправлять общую картинку заново.
    const sources=new WeakMap();
    function texture(img){
        let source=sources.get(img);
        if(!source){source=new THREE.Source(img);source.needsUpdate=true;sources.set(img,source);}
        const map=new THREE.Texture();map.source=source;map.version=1;map.colorSpace=THREE.SRGBColorSpace;
        return map;
    }
    async function assets(face,id){
        const files=[];
        if(face.hair>=0||face.hat>=0)files.push('hair-wrap');
        if(face.hat>=0)files.push('hat-wrap');
        const [clothes,swatches]=await Promise.all([ResidentClothing.assets(face,id,image),Promise.all(files.map(async f=>[f,await image(f)]))]);
        return {...clothes,...Object.fromEntries(swatches)};
    }
    const profiles=['crop','sweep','curl','spike','buzz','spike','bob','bob','wave','shag','slick','wave','tail','buns','long','bun','braid','wave','crop','sweep','curl','buzz','spike','sweep','quiff','quiff','slick','curl','shag','spike','bun','shag','locs','slick','shag','long'];
    // Причёска под шапкой, когда у жителя свои волосы: та же, что в модели.
    const stockHair={resident:12,mark:2,lina:6,ilya:1};
    function headwear(skin,base,top,ear,id,ears){
        const sk=skin.skeleton,idx=sk.bones.findIndex(b=>b.name==='head');
        const group=new THREE.Group();
        const scale=(top.y-base.y)/.108;
        const origin=new THREE.Vector3(0,base.y,ear.z);
        group.matrix.copy(sk.boneInverses[idx]).multiply(skin.bindMatrix)
            .multiply(new THREE.Matrix4().makeTranslation(origin.x,origin.y,origin.z))
            .scale(new THREE.Vector3(scale,scale,scale));
        group.matrixAutoUpdate=false;sk.bones[idx].add(group);
        let previous='',strands=null;
        // Настоящие пряди (hair-strands.js) уже посажены на голову в позе привязки, без масштаба шапок.
        const bare=new THREE.Group();
        bare.matrix.copy(sk.boneInverses[idx]).multiply(skin.bindMatrix);bare.matrixAutoUpdate=false;sk.bones[idx].add(bare);
        // Под шапкой волосы примяты к голове, а выше её края не рисуются: ничего не торчит сквозь неё.
        const brim={value:1e3},skull={value:new THREE.Vector4(0,.1,.1,0)},cheek={value:new THREE.Vector2(1e3,0)};
        function press(inner,outer){
            brim.value=Math.min(inner,outer);
            if(brim.value>100)return;
            scalp??=measureScalp();
            const y=Math.min(.048,(brim.value-origin.y)/scale-.012),front=scalp.at(0,y),back=scalp.at(-Math.PI,y),side=scalp.at(Math.PI/2,y)[1];
            skull.value.set((front[0]+(front[1]-back[1])/2)*scale+origin.z,(side+.005)*scale,((front[1]+back[1])/2+.005)*scale,(outer<100?.095:.06)*scale);
        }
        const naturalTone=index=>[0x46291b,0x3c2a20,0x211913,0x54371f,0x31251f,0xb08a55,0x9d8b70,0x60412e,0x3f2a20,0x30282a,0x3c2a24,0x95532b,0x39271e,0x9a7040,0x352821,0x533726,0x2a2624,0x81452f][index%18];
        function wearStrands(index,s){
            const m=new THREE.MeshStandardMaterial({map:s.map,vertexColors:true,side:THREE.DoubleSide,alphaTest:.34,roughness:.56});
            m.userData.hair=true;m.userData.tone=naturalTone(index);
            m.onBeforeCompile=shader=>{
                shader.uniforms.brim=brim;shader.uniforms.skull=skull;shader.uniforms.cheek=cheek;
                shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 strand;uniform float brim;uniform vec4 skull;')
                    .replace('#include <begin_vertex>','#include <begin_vertex>\nstrand=position.yz;'+
                        'vec2 lay=vec2(position.x,position.z-skull.x)/skull.yz;float wide=length(lay);'+
                        'if(wide>1.)transformed.xz-=lay*skull.yz*(1.-1./wide)*smoothstep(brim-skull.w,brim-skull.w*.25,position.y);');
                shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 strand;uniform float brim;uniform vec4 skull;uniform vec2 cheek;')
                    .replace('#include <map_fragment>','if(strand.x+max(0.,strand.y-skull.x)*cheek.y>brim||strand.y>cheek.x)discard;\n#include <map_fragment>');
            };
            m.customProgramCacheKey=()=>'hair-strands-4';
            const mesh=new THREE.Mesh(s.geometry,m);mesh.name='fitted-hair';mesh.castShadow=true;
            bare.add(mesh);strands={mesh,release:s.release};
        }
        function clear(){
            const disposable=new Set();
            group.traverse(obj=>{if(obj.isMesh){disposable.add(obj.geometry);disposable.add(obj.material);if(obj.material.map)disposable.add(obj.material.map);}});
            for(const obj of group.children)if(obj.isInstancedMesh)obj.dispose();
            group.clear();for(const item of disposable)item.dispose();
            strands?.mesh.material.dispose();strands?.mesh.removeFromParent();strands?.release();strands=null;
        }
        function mat(color,props={}){
            return new THREE.MeshStandardMaterial({color,roughness:.74,...props});
        }
        function mesh(geometry,material,x=0,y=0,z=0){
            const obj=new THREE.Mesh(geometry,material);obj.position.set(x,y,z);group.add(obj);return obj;
        }
        function oval(x,y,z,rx,ry,rz,m){
            const obj=mesh(new THREE.SphereGeometry(1,20,14),m,x,y,z);obj.scale.set(rx,ry,rz);return obj;
        }
        function line(points,r,m){
            const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
            return mesh(new THREE.TubeGeometry(curve,Math.max(8,points.length*2),r,5,false),m);
        }
        function surface(point,index,rows,img,cols=48,bands=24){
            const positions=[],uv=[],indices=[];
            for(let y=0;y<=bands;y++)for(let x=0;x<=cols;x++){
                const u=x/cols,v=y/bands,a=(u-.5)*Math.PI*2;
                positions.push(...point(a,v));
                uv.push((index%6+.006+.988*u)/6,1-(Math.floor(index/6)+.008+.984*v)/rows);
                const i=y*(cols+1)+x;if(y&&x)indices.push(i-cols-2,i,i-cols-1,i-cols-2,i-1,i);
            }
            const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
            geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
            const map=texture(img);
            return mesh(geo,mat(0xffffff,{map,side:THREE.DoubleSide}));
        }
        // Measure horizontal sections of the actual skull in head-accessory coordinates.
        let scalp;
        function measureScalp(){
            const pos=skin.geometry.attributes.position,points=[];
            let crown=-Infinity;
            for(let i=0;i<pos.count;i++){
                const x=pos.getX(i)/scale,y=(pos.getY(i)-origin.y)/scale,z=(pos.getZ(i)-origin.z)/scale;
                if(y<-.074||Math.abs(x)>.12)continue;
                points.push([x,y,z]);crown=Math.max(crown,y);
            }
            const count=32,low=-.065,step=(crown-low)/count,rows=[];
            for(let j=0;j<=count;j++){
                const y=low+j*step;
                const band=points.filter(p=>Math.abs(p[1]-y)<step*1.15);
                if(!band.length){rows.push(rows[j-1]);continue;}
                const z=band.map(p=>p[2]),cz=(Math.max(...z)+Math.min(...z))/2;
                const radius=[];
                for(let k=0;k<48;k++){
                    const a=k*2*Math.PI/48,x=Math.sin(a),f=Math.cos(a);
                    radius.push(Math.max(...band.map(p=>x*p[0]+f*(p[2]-cz))));
                }
                rows.push({cz,radius});
            }
            // Smooth sparse horizontal sections while preserving clearance around the skin.
            const raw=rows.map(row=>({cz:row.cz,radius:row.radius.slice()}));
            for(let j=1;j<count;j++){
                const prev=raw[j-1],cur=raw[j],next=raw[j+1];
                rows[j].cz=(prev.cz+2*cur.cz+next.cz)/4;
                for(let k=0;k<48;k++)rows[j].radius[k]=(prev.radius[k]+2*cur.radius[k]+next.radius[k])/4;
            }
            return {crown,at(a,y){
                const t=Math.max(0,Math.min(count,(y-low)/step)),i=Math.floor(t),v=t-i;
                const angle=(a/(2*Math.PI)+1)*48,k=Math.floor(angle)%48,f=angle-Math.floor(angle);
                const radial=row=>row.radius[k]*(1-f)+row.radius[(k+1)%48]*f;
                const r=rows[i],q=rows[Math.min(count,i+1)];
                return [r.cz+(q.cz-r.cz)*v,radial(r)*(1-v)+radial(q)*v];
            }};
        }
        function hair(index,img,covered,real){
            if(real){wearStrands(index,real);return;}
            const style=profiles[index],long={long:.143,wave:.130,bob:.081,shag:.073,braid:.043,tail:.048,bun:.032,buns:.044,locs:.052}[style]||.026;
            const curled=style==='curl'||style==='locs',spiked=style==='spike'||style==='quiff';
            const volume=covered?.001:curled?.017:spiked?.011:style==='buzz'?.0045:.007;
            scalp??=measureScalp();
            const crown=scalp.crown;
            const hairPoint=(a,v)=>{
                // Both UV edges must sample the exact same point on the back seam.
                if(a===Math.PI)a=-Math.PI;
                const front=Math.cos(a),side=Math.sin(a),hairline=THREE.MathUtils.smoothstep(front,.12,.85);
                const fringe=style==='sweep'?.019*(1+side):style==='shag'||style==='bob'?.016:.003;
                const end=(.050-fringe)*hairline+(-long-.015)*(1-hairline);
                const short=['crop','buzz','sweep','spike','quiff','curl','slick'].includes(style);
                const temple=(short?.032:.010)*Math.pow(Math.abs(side),5);
                // Recede at the temples instead of drawing a straight cap across the forehead.
                const peaks=style==='buzz'?.011:.004;
                const tip=end+temple+hairline*(peaks*(Math.sin(2*a)**2-.34)+.0015*Math.sin(7*a+.8))
                    +.0016*Math.sin(11*a+.8);
                const topY=covered?.059:crown+volume+.006;
                const depth=covered?v:1-Math.cos(v*Math.PI/2);
                const y=topY+(tip-topY)*depth;
                const sampleY=Math.max(-.026,Math.min(crown,y-(covered?0:volume+.006)));
                const [cz,baseRadius]=scalp.at(a,sampleY);
                const pole=covered?1:Math.min(1,Math.sin(v*Math.PI/2)*7);
                const strand=(curled?.0027:style==='buzz'?0:.0012)*Math.sin(a*(curled?22:17)+v*(curled?18:5));
                const lower=THREE.MathUtils.smoothstep(v,.65,1);
                const bulk=volume*(1-(short?.87:.40)*lower);
                const coil=curled&&!covered?.004*(.5+.5*Math.cos(24*a+1.7*Math.sin(v*21)))*(.5+.5*Math.cos(48*v+1.2*Math.sin(a*23))):0;
                let radius=(baseRadius+.003+bulk+strand+coil)*pole;
                if(!covered&&topY-y<.022){
                    const cap=scalp.at(a,crown-.022)[1]+volume+.005;
                    radius=Math.min(radius,cap*Math.sqrt((topY-y)/.022));
                }
                return [a===-Math.PI?0:side*radius,y,cz+front*radius];
            };
            const wig=surface(hairPoint,index,6,img,curled?120:72,curled?50:32);
            wig.name='fitted-hair';wig.material.userData.hair=true;
            // Follow the UV flow from crown to ends. Taper the hairline in the
            // existing draw, filtering out strands smaller than a pixel.
            wig.material.customProgramCacheKey=()=>'fitted-hair-2';
            wig.material.onBeforeCompile=shader=>{
                shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
                    #include <roughnessmap_fragment>
                    vec2 tile=fract(vMapUv*6.);
                    float h=tile.y-.008;
                    float flow=tile.x+.014*sin(5.*h+tile.x*11.)+.004*sin(10.*h-tile.x*18.);
                    float footprint=fwidth(flow);
                    float lock=sin(124.*flow+1.7*sin(87.*flow));
                    float seed=floor(970.*flow+lock);
                    float strand=fract(52.982*fract(seed*.06711056))-.5;
                    float tip=smoothstep(.0,.073,h+.012*lock+.018*strand);
                    float fine=1.-smoothstep(.00065,.0025,footprint);
                    diffuseColor.rgb*=.93+.088*lock+.51*fine*strand;
                    diffuseColor.rgb*=.66+.34*tip;
                    roughnessFactor=.67-.037*lock;
                `);
            };
            const tone=mat([0x382018,0x281e21,0x211913,0x533626,0x31251f,0xc7a16a,0xc2b7a1,0x60412e,0x3f2a20,0x27262a,0x3c2a24,0x95532b,0x39271e,0xc1a073,0x352821,0x533726,0x242328,0x81452f][index%18]);tone.userData.hair=true;
            if(curled&&!covered){
                const locks=[],up=new THREE.Vector3(0,1,0);
                for(let band=0;band<13;band++){
                    const v=(band+.5)/13,n=Math.max(5,Math.round(36*Math.sin(v*Math.PI*.63)));
                    for(let k=0;k<n;k++){
                        const a=2*Math.PI*(k+(band%2)*.5)/n;
                        const at=new THREE.Vector3(...hairPoint(a,v));
                        const direction=new THREE.Vector3(Math.sin(a),1.4*(1-v),Math.cos(a)).normalize();
                        const size=.0065+.002*Math.sin(5*k+3*band);
                        at.addScaledVector(direction,-size*.58);
                        locks.push(new THREE.Matrix4().compose(at,new THREE.Quaternion().setFromUnitVectors(up,direction),
                            new THREE.Vector3(size*1.42,size*1.21,size*.85)));
                    }
                }
                // Break up the regular sphere silhouette without adding triangles.
                const curl=new THREE.SphereGeometry(1,9,6),p=curl.attributes.position;
                for(let i=0;i<p.count;i++){
                    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
                    const twist=1+.10*Math.sin(6*x+4*y)*Math.cos(6*z-3*y);
                    p.setXYZ(i,x*twist+.23*y,y*twist,z*twist);
                }
                const material=mat(index===27?0x604233:0x322620),curls=new THREE.InstancedMesh(curl,material,locks.length);
                locks.forEach((m,i)=>{curls.setMatrixAt(i,m);curls.setColorAt(i,new THREE.Color().setScalar(.73+.23*(.5+.5*Math.sin(i*13.13))));});
                curls.name='curl-locks';group.add(curls);
            }
            if(style==='braid'||style==='tail'||style==='locs'){
                const count=style==='locs'?8:6;
                for(let i=0;i<count;i++){
                    const f=i/(count-1),x=style==='braid'?.072:style==='locs'?(.047*Math.sin(i*2)):.017*Math.sin(f*3);
                    oval(x+Math.sin(i*2)*.006,.025-f*.128,-.095+(style==='braid'?.075*f:-.018),.026-f*.013,.032,.024-f*.013,tone);
                }
            }
            if(!covered&&['bun','buns'].includes(style)){
                const xs=style==='bun'?[0]:[-.056,.056];for(const x of xs)oval(x,.104,-.057,.037,.033,.038,tone);
            }
            if(!group.children.some(o=>o.material===tone))tone.dispose();
        }
        function hat(i,img){
            scalp??=measureScalp();
            if(i===20){
                const m=mat(0xeab0a4),cream=mat(0xffdfcd);
                const path=Array.from({length:33},(_,j)=>{
                    const a=(j/32-.5)*Math.PI*1.13,cy=.015+(scalp.crown-.015)*Math.cos(a);
                    const [cz,r]=scalp.at(a<0?-Math.PI/2:Math.PI/2,cy);
                    return [Math.sign(a)*(r+.012)*Math.min(1,Math.abs(Math.sin(a))*4),cy+.014*Math.cos(a),cz];
                });
                line(path,.0055,m);
                for(const side of [-1,1]){
                    const ear=mesh(new THREE.ConeGeometry(.024,.052,3),m,side*.057,.118,-.005);ear.rotation.z=-side*.47;
                    const inset=mesh(new THREE.ConeGeometry(.015,.035,3),cream,side*.057,.118,.006);inset.rotation.z=ear.rotation.z;
                }return;
            }
            const widths=[.086,.09,.093,.086,.09,.083,.089,.088,.103,.092,.096,.094,.092,.105,.09,.091,.094,.084,.086,.092,.084,.103];
            const heights=[.061,.081,.060,.061,.085,.016,.055,.072,.045,.067,.046,.076,.065,.104,.145,.078,.081,.028,.061,.058,.020,.046];
            const bottom=.052,w=widths[i],open=i===5||i===17,cone=i===14;
            const h=open?heights[i]:Math.max(heights[i],scalp.crown-bottom+.017);
            const crownMesh=surface((a,v)=>{
                const y=bottom+h*(1-v);
                const [cz,skinRadius]=scalp.at(a,Math.min(y,scalp.crown));
                const bucket=v<.15?.82*Math.sin(v/.15*Math.PI/2):.82+.18*(v-.15)/.85;
                const fac=open?1:cone?v:i===2?bucket:Math.sqrt(v*(2-v));
                const taper=y>scalp.crown?Math.sqrt(Math.max(0,(bottom+h-y)/(bottom+h-scalp.crown))):1;
                const clearance=open?.024:.006;
                const radius=Math.max(w*fac*(1+.17*Math.cos(a)**2),taper*(skinRadius+clearance));
                const slant=(i===8||i===21)?-.010*(1-v):0;
                return [Math.sin(a)*radius+slant,y,cz+Math.cos(a)*radius];
            },i,4,img);
            crownMesh.name='fitted-hat';
            const trim=[0xce8146,0x397786,0xb69e77,0x3c3945,0xc08d36,0xc5d9df,0xb7955d,0xb69b76,0x933d4b,0x777153,0x6d5a4b,0xb69c7c,0xc7a369,0xf1eadd,0xdac4a1,0xdbbf9c,0x895d3e,0x508778,0x243147,0xc9a575,0xe4a8a1,0xc99596][i];
            const m=mat(trim);
            if([0,3,5,10,18].includes(i))oval(0,bottom,-.012+(i===3||i===18?-.088:.088),.072,.006,.057,m);
            if(i===2){
                const brim=surface((a,v)=>{
                    const [cz,r]=scalp.at(a,bottom);
                    const radius=Math.max(w*(1+.17*Math.cos(a)**2),r+.006)+v*.027;
                    return [Math.sin(a)*radius,bottom+.002-.017*v*v,cz+Math.cos(a)*radius];
                },i,4,img);
                brim.name='bucket-brim';
            }
            if([6,7,9,12,16,19].includes(i))oval(0,bottom,-.012,w*(i===2?1.22:1.48),.007,w*1.62,m);
            if(i===19){
                const ribbon=mat(0xcf847b);
                for(const side of [-1,1])oval(.081,bottom+.015,-.012+side*.013,.008,.011,.016,ribbon);
            }
            if(i===21){
                const flower=mat(0xecbca7);
                for(let j=0;j<5;j++)oval(.043+.007*Math.cos(j*1.26),bottom+.022+.006*Math.sin(j*1.26),.082,.005,.005,.003,flower);
            }
            if([1,14].includes(i))oval(0,bottom+h+.006,-.013,.025,.024,.025,mat(0xe4d6bf));
            if(i===11||i===15)for(const sign of [-1,1])oval(sign*(i===15?.052:.080),i===15?.136:.028,-.012,.023,i===15?.024:.056,.038,m);
            if(!group.children.some(o=>o.material===m))m.dispose();
        }
        function glasses(i){
            if(i===9||i===13){
                const coords=[],colors=[],indices=[],rimPoints=[];
                for(let j=0;j<=28;j++){
                    const t=j/28,x=(t-.5)*.143,z=.096-.031*(2*t-1)**2;
                    const y=.025-.003*Math.cos(t*Math.PI*2);
                    const lower=-.015+.026*Math.exp(-((t-.5)**2)/.004);
                    coords.push(x,y,z,x,lower,z-.002);rimPoints.push([x,y,z]);
                    const col=new THREE.Color().setHSL(.62-.57*(Math.sin(t*Math.PI)**2),.58,.47);
                    colors.push(col.r,col.g,col.b,col.r*.6,col.g*.6,col.b*.6);
                    const k=j*2;if(j)indices.push(k-2,k-1,k,k,k-1,k+1);
                }
                const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
                g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
                mesh(g,mat(0xffffff,{side:THREE.DoubleSide,vertexColors:true,metalness:.3}));
                const band=mat(i===13?0xdbd8cf:0x335887);line(rimPoints,.0027,band);
                for(const side of [-1,1])line([[side*.070,.023,.065],[side*.078,.020,.030],[side*.077,.010,-.012]],.003,band);
                return;
            }
            const round=[1,7,8].includes(i),rim=mat([0x252225,0xb48b4b,0x6a4430,0xc2c5c6,0x64412d,0x9d9893,0x242329,0xbd9659,0xa68d65,0x2c6590,0x754e33,0x342e33,0x56392d][i],{metalness:round?.45:.12});
            const lens=mat([0,0,0,0,0,0,0x272633,0x475b4f,0x474347,0x527d95,0x966641,0x394554][i]||0xd7ebed,{transparent:true,opacity:i<6||i===12?.09:.76,depthWrite:false,side:THREE.DoubleSide});
            for(const sign of [-1,1]){
                const points=[],shape=new THREE.Shape();
                for(let n=0;n<=32;n++){
                    const t=n*Math.PI/16,c=Math.cos(t),s=Math.sin(t);
                    const curve=v=>Math.sign(v)*Math.pow(Math.abs(v),round?1:.65);
                    const x=.031*curve(c),y=.020*curve(s)+(i===4?sign*x*.19:0);
                    if(n===0)shape.moveTo(x,y);else shape.lineTo(x,y);
                    points.push([x+sign*.034,.013+y,.092]);
                }
                line(points,i===5?.0007:round?.0013:.0024,rim);
                mesh(new THREE.ShapeGeometry(shape),lens,sign*.034,.013,.091);
                line([[sign*.064,.018,.092],[sign*.075,.016,.066],[sign*.079,.012,.013],[sign*.079,.006,-.010]],.0018,rim);
            }
            line([[-.009,.016,.092],[0,.021,.097],[.009,.016,.092]],.0016,rim);
        }
        function hood(outfit){
            if(outfit===4){
                const leather=mat(0x22232a);
                for(const s of [-1,1]){
                    const tip=mesh(new THREE.ConeGeometry(.026,.051,3),leather,s*.055,.120,-.013);
                    tip.rotation.z=-s*.34;
                }
                return;
            }
            const fleece=mat(0xe8aeba,{side:THREE.DoubleSide});
            // Wrap an open hood around the face; its opening stays clear at every angle.
            const hoodGeo=new THREE.SphereGeometry(1,40,32,0,Math.PI*2,0,Math.PI*.78);
            const pos=hoodGeo.attributes.position,src=hoodGeo.index.array,idx=[];
            for(let i=0;i<src.length;i+=3){
                const a=src[i],b=src[i+1],c=src[i+2];
                const z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3,y=(pos.getY(a)+pos.getY(b)+pos.getY(c))/3;
                if(z>.42&&y<.58)continue;
                idx.push(a,b,c);
            }
            hoodGeo.setIndex(idx);
            mesh(hoodGeo,fleece,0,.025,-.013).scale.set(.099,.123,.108);
            const cream=mat(0xfbe1df);
            for(const s of [-1,1]){
                const ear=oval(s*.094,.039,-.007,.025,.082,.019,fleece);
                const inset=oval(s*.096,.037,.006,.014,.062,.009,cream);
                ear.rotation.z=inset.rotation.z=s*.22;
            }
            for(const s of [-1,1])oval(s*.017,.113,.053,.0035,.004,.002,mat(0x6a4948));
            oval(0,.109,.063,.005,.003,.002,mat(0xb8757b));
        }
        function earrings(i){
            if(i<10)return;
            for(const {lobe,helix} of ears){
                const side=Math.sign(lobe.x);
                const l=lobe.clone().sub(origin).divideScalar(scale);
                const h=helix.clone().sub(origin).divideScalar(scale);
                const metal=mat(i===11||i===12?0xc2c4cf:0xe0b351,{metalness:.48});
                function hoop(p,r){
                    const obj=mesh(new THREE.TorusGeometry(r,.00115,8,24),metal,p.x,p.y-r+.0006,p.z);
                    obj.rotation.y=side*.48;
                }
                if(i===11||i===13){
                    hoop(l,.0054);
                    if(i===13)hoop(h,.0036);
                }else{
                    oval(l.x+side*.0012,l.y,l.z,.0026,.0026,.0026,metal);
                    if(i===12)oval(h.x+side*.0012,h.y,h.z,.0018,.0018,.0018,metal);
                    if(i===14)oval(l.x+side*.0028,l.y,l.z+.0006,.0018,.0018,.0018,mat(side>0?0xbd6383:0x80a8bf));
                }
            }
        }
        // outer — край шапки из одежды (person.js) в координатах привязки.
        let outer=1e3,inner=1e3;
        return {brim(y,flaps){outer=y??1e3;press(inner,outer);cheek.value.set(flaps?skull.value.x+.02*scale:1e3,y?.4:0);},apply(face,images,real){
            const key=[face.hair,face.hat,face.glasses,face.ears,face.outfit].join('/');
            if(key===previous){real?.release();return;}previous=key;clear();
            const covered=face.hat>=0&&![5,17,20].includes(face.hat);
            inner=covered?origin.y+.060*scale:1e3;press(inner,outer);
            if(!ResidentClothing.hood(face.outfit)&&(face.hair>=0||face.hat>=0))hair(face.hair>=0?face.hair:stockHair[id],images['hair-wrap'],covered,real);
            else real?.release();
            const accessoryStart=group.children.length;
            if(face.outfit===4||face.outfit===5)hood(face.outfit);
            else if(face.hat>=0)hat(face.hat,images['hat-wrap']);
            if(face.glasses>=0)glasses(face.glasses);
            for(let i=accessoryStart;i<group.children.length;i++)group.children[i].userData.removeForBath=true;
            if(face.ears>=10)earrings(face.ears);
        },dispose(){clear();group.removeFromParent();bare.removeFromParent();}};
    }
    return {ranges,labels,assets,headwear,texture,stockHair};
})();
