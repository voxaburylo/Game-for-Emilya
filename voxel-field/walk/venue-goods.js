'use strict';
// Мелочи внутри зданий города: фрукты, выпечка, коробки, техника (Poly Haven, CC0,
// city/inside/goods.glb — tools/venue-goods.mjs) и печатные вещи: упаковки, плакаты,
// ценники, вывески отделов (city/inside/prints.webp — tools/venue-prints.html).
// Каждая комната склеивает свои мелочи в две сетки: одну с моделями и одну с печатью.
const VENUE_PRINTS=(()=>{
    const map={},put=(name,x,y,w,h)=>{map[name]=[x/2048,y/2048,w/2048,h/2048];};
    'milk kefir cheese butter buckwheat rice flour sugar tea coffee cookies wafers pasta oats juiceA juiceO chocolate chips catfood dogfood powder soap napkins toothpaste doll blocks paints car bear ball lamp candles'
        .split(' ').forEach((n,i)=>put(n,i%16*128,(i>>4)*192,128,192));
    'water grape lemonade compote oil milkBottle yogurt kvass'.split(' ').forEach((n,i)=>put(n,i*128,384,128,128));
    'screenIcons screenText screenPrice screenCams'.split(' ').forEach((n,i)=>put(n,1024+i*256,384,256,128));
    'call lights safety exit baking coffeeTime vitamins sale teeth hands vaccine vet calendar town ukraine parcel'
        .split(' ').forEach((n,i)=>put(n,i%8*256,512+(i>>3)*384,256,384));
    'notices plan tariffs menu'.split(' ').forEach((n,i)=>put(n,i*512,1280,512,384));
    'signVeg signDairy signDry signTill signToys signHome signPost signBread'.split(' ').forEach((n,i)=>put(n,i%4*512,1664+(i>>2)*128,512,128));
    put('tags',0,1920,2048,64);
    return map;
})();

// file — другой набор вещей с тем же устройством (рынок: market/fair.glb).
function createVenueGoods(THREE,{tex,shared,mobile,gltf,file='city/inside/goods.glb'}){
    let models=null,paper=null;
    function load(){
        models??=new Promise(resolve=>{
            if(!gltf)return resolve(null);
            gltf.load(file,({scene})=>{
                scene.updateMatrixWorld(true);
                const map=new Map();let material=null;
                scene.traverse(m=>{
                    if(!m.isMesh)return;
                    const g=m.geometry.clone().applyMatrix4(m.matrixWorld);g.computeBoundingBox();
                    const s=g.boundingBox.getSize(new THREE.Vector3());
                    map.set(m.name,{g,size:s});
                    material??=new THREE.MeshLambertMaterial({map:m.material.map,side:THREE.DoubleSide,alphaTest:m.material.alphaTest||0});
                });
                if(material)shared.add(material);
                resolve({map,material});
            },undefined,()=>resolve(null));
        });
        return models;
    }
    // Всё, что стоит в одной комнате (или на одной стене).
    function stock(){
        const asks=[],pos=[],nor=[],uv=[],idx=[];
        const e=new THREE.Euler(),q=new THREE.Quaternion(),v=new THREE.Vector3(),m=new THREE.Matrix4(),at=new THREE.Vector3(),k=new THREE.Vector3();
        function frame(x,y,z,ry=0,rx=0,rz=0,s=1){return m.compose(at.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz,'YXZ')),k.set(s,s,s));}
        // Четырёхугольник: углы против часовой, если смотреть спереди.
        function quad(points,[u,t,w,h],M){
            const base=pos.length/3;
            const a=points[0],b=points[1],c=points[3];
            const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],wx=c[0]-a[0],wy=c[1]-a[1],wz=c[2]-a[2];
            const n=new THREE.Vector3(uy*wz-uz*wy,uz*wx-ux*wz,ux*wy-uy*wx).normalize().transformDirection(M);
            points.forEach((p,i)=>{
                v.set(...p).applyMatrix4(M);pos.push(v.x,v.y,v.z);nor.push(n.x,n.y,n.z);
                uv.push(u+(i===1||i===2?w:0),1-(t+(i<2?h:0)));
            });
            idx.push(base,base+1,base+2,base,base+2,base+3);
        }
        const api={
            // Модель: s — во сколько раз больше настоящей; h — нужная высота.
            put(name,x,y,z,{s=1,h=0,ry=0,rx=0,rz=0}={}){asks.push({name,x,y,z,s,h,ry,rx,rz});return api;},
            // Плоская картинка w×h, лицом к +Z (до поворота).
            print(name,x,y,z,w,h,ry=0,rx=0){
                const r=VENUE_PRINTS[name];if(!r)return api;
                quad([[-w/2,-h/2,0],[w/2,-h/2,0],[w/2,h/2,0],[-w/2,h/2,0]],r,frame(x,y,z,ry,rx));return api;
            },
            // Полоса ценников длиной w: по одному на 13 см.
            tags(x,y,z,w,ry=0,from=0){
                const n=Math.max(1,Math.min(16,Math.round(w/.13))),[u,t,W,H]=VENUE_PRINTS.tags,start=(from*3)%(17-n);
                quad([[-w/2,-.025,0],[w/2,-.025,0],[w/2,.025,0],[-w/2,.025,0]],[u+W*start/16,t,W*n/16,H],frame(x,y,z,ry));return api;
            },
            // Упаковка-коробочка: картинка спереди и сзади, цвет пачки по бокам. Стоит на y.
            pack(name,x,y,z,w,h,d,ry=0){
                const r=VENUE_PRINTS[name];if(!r)return api;
                const [u,t,W,H]=r,M=frame(x,y,z,ry).clone(),a=w/2,c=d/2,edge=[u+.004,t+H*.14,W*.02,H*.7],lid=[u+.004,t+H*.02,W*.8,H*.04];
                quad([[-a,0,c],[a,0,c],[a,h,c],[-a,h,c]],r,M);
                quad([[a,0,c],[a,0,-c],[a,h,-c],[a,h,c]],edge,M);
                quad([[-a,0,-c],[-a,0,c],[-a,h,c],[-a,h,-c]],edge,M);
                quad([[-a,h,c],[a,h,c],[a,h,-c],[-a,h,-c]],lid,M);
                if(!mobile)quad([[a,0,-c],[-a,0,-c],[-a,h,-c],[a,h,-c]],r,M);
                return api;
            },
            // Бутылка с круговой этикеткой.
            bottle(name,x,y,z,r,h){
                const cell=VENUE_PRINTS[name];if(!cell)return api;
                const [u,t,W,H]=cell,n=mobile?6:8,rows=[[r*.92,0,1],[r,.03,1],[r,.62,0],[r*.38,.84,.02],[r*.38,1,.02],[0,1,.02]];
                const base=pos.length/3;
                for(const [R,y1,t1] of rows)for(let i=0;i<=n;i++){
                    const a=i*2*Math.PI/n,label=t1===1||t1===0;
                    pos.push(x+Math.sin(a)*R,y+y1*h,z+Math.cos(a)*R);nor.push(Math.sin(a),0,Math.cos(a));
                    // Картинка повторяется спереди и сзади.
                    const f=(i/n*2+.5)%1;
                    uv.push(u+W*(label?.04+.92*f:.03),1-(t+H*(label?.04+.92*t1:.03)));
                }
                for(let j=0;j<rows.length-1;j++)for(let i=0;i<n;i++){
                    const a=base+j*(n+1)+i,b=a+n+1;idx.push(a,a+1,b,a+1,b+1,b);
                }
                return api;
            },
            finish(parent){
                if(pos.length){
                    paper??=new THREE.MeshLambertMaterial({map:tex('city/inside/prints.webp')});shared.add(paper);
                    const g=new THREE.BufferGeometry();
                    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
                    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeBoundingSphere();
                    const mesh=new THREE.Mesh(g,paper);mesh.name='venue-prints';mesh.receiveShadow=true;mesh.userData.skipSunCast=true;mesh.matrixAutoUpdate=false;
                    parent.add(mesh);
                }
                if(!asks.length||!gltf)return Promise.resolve();
                return load().then(data=>{
                    if(!data?.material)return;
                    let points=0,faces=0;
                    const found=asks.filter(a=>data.map.has(a.name));
                    for(const a of found){const g=data.map.get(a.name).g;points+=g.attributes.position.count;faces+=g.index.count;}
                    if(!points)return;
                    const P=new Float32Array(points*3),N=new Float32Array(points*3),U=new Float32Array(points*2),I=new Uint32Array(faces);
                    let p=0,f=0;
                    for(const a of found){
                        const {g,size}=data.map.get(a.name),M=frame(a.x,a.y,a.z,a.ry,a.rx,a.rz,a.h?a.h/size.y:a.s);
                        const {position,normal,uv:t}=g.attributes;
                        for(let i=0;i<position.count;i++){
                            v.fromBufferAttribute(position,i).applyMatrix4(M).toArray(P,(p+i)*3);
                            v.fromBufferAttribute(normal,i).transformDirection(M).toArray(N,(p+i)*3);
                            U[(p+i)*2]=t.getX(i);U[(p+i)*2+1]=t.getY(i);
                        }
                        for(let i=0;i<g.index.count;i++)I[f+i]=p+g.index.getX(i);
                        p+=position.count;f+=g.index.count;
                    }
                    const g=new THREE.BufferGeometry();
                    g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('normal',new THREE.BufferAttribute(N,3));
                    g.setAttribute('uv',new THREE.BufferAttribute(U,2));g.setIndex(new THREE.BufferAttribute(I,1));g.computeBoundingSphere();
                    const mesh=new THREE.Mesh(g,data.material);mesh.name='venue-goods';mesh.receiveShadow=true;mesh.castShadow=!mobile;mesh.matrixAutoUpdate=false;
                    parent.add(mesh);
                });
            }
        };
        return api;
    }
    return {stock,load};
}
