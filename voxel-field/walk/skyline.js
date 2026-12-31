'use strict';
// Город издали, пока он не загружен (zones.js): те же места, размеры и фото стен, что у настоящих
// домов, но без мелочей. Весь город — несколько вызовов: сетка на каждое фото стены, окна и крыши.
const CitySkyline=(()=>{
    const WINDOW={w:1.25,h:1.5,step:2.6};
    // Окна одной стены: места по ширине и этажам.
    function windows(width,height){
        const floors=Math.max(1,Math.round(height/3.4)),fh=height/floors;
        const n=Math.max(1,Math.floor((width-.8)/WINDOW.step)),out=[];
        for(let f=0;f<floors;f++)for(let i=0;i<n;i++)out.push([(i+.5-n/2)*WINDOW.step,f*fh+fh*.53]);
        return out;
    }
    function sheet(){
        const pos=[],nor=[],uv=[];
        // Четыре угла по кругу против часовой стрелки, если смотреть снаружи.
        const quad=(m,pts,n,uvs)=>{
            for(const i of [0,1,2,0,2,3]){
                const [x,y,z]=pts[i];
                pos.push(m.x+m.c*x+m.s*z,m.y+y,m.z-m.s*x+m.c*z);
                nor.push(m.c*n[0]+m.s*n[2],n[1],-m.s*n[0]+m.c*n[2]);uv.push(...uvs[i]);
            }
        };
        return {quad,get empty(){return !pos.length;},geometry(T){
            const g=new T.BufferGeometry();
            g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
            g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
            g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
            g.computeBoundingSphere();return g;
        }};
    }
    // Стороны дома: наружная нормаль, ширина, отступ от середины.
    const sides=(w,d)=>[[0,1,w,d/2],[0,-1,w,d/2],[1,0,d,w/2],[-1,0,d,w/2]];
    function wallPoints(nx,nz,off,a,b,y0,y1){
        // Вправо, если смотреть на стену снаружи: (nz,-nx).
        const p=(u,y)=>[nx*off+nz*u,y,nz*off-nx*u];
        return [p(a,y0),p(b,y0),p(b,y1),p(a,y1)];
    }
    function paneTexture(T){
        const c=document.createElement('canvas');c.width=128;c.height=154;
        const g=c.getContext('2d');
        g.fillStyle='#d9d8d2';g.fillRect(0,0,128,154);
        const glass=g.createLinearGradient(0,0,90,154);
        glass.addColorStop(0,'#7f929c');glass.addColorStop(.45,'#4a5961');glass.addColorStop(1,'#2c363b');
        g.fillStyle=glass;
        g.fillRect(9,9,50,136);g.fillRect(69,9,50,136);
        g.strokeStyle='rgba(40,40,38,.45)';g.lineWidth=2;g.strokeRect(9,9,50,136);g.strokeRect(69,9,50,136);
        const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
    }
    // list: [{x,z,r,y,w,d,h}], look(b) → {key,map,color,size}; roofs — {flat,tile} фото крыш.
    function create(T,list,look,roofs){
        const group=new T.Group();group.name='city-skyline';
        const walls=new Map(),panes=sheet(),flat=sheet(),tile=sheet();
        for(const b of list){
            const face=look(b),m={x:b.x,y:b.y,z:b.z,c:Math.cos(b.r||0),s:Math.sin(b.r||0)},{w,d,h}=b;
            if(!walls.has(face.key))walls.set(face.key,{face,sheet:sheet()});
            const wall=walls.get(face.key).sheet,k=1/face.size,top=h+(h<4.8?0:.7);
            for(const [nx,nz,width,off] of sides(w,d)){
                const n=[nx,0,nz],u=width/2;
                wall.quad(m,wallPoints(nx,nz,off,-u,u,-1,top),n,[[-u*k,-k],[u*k,-k],[u*k,top*k],[-u*k,top*k]]);
                for(const [x,y] of windows(width,h))
                    panes.quad(m,wallPoints(nx,nz,off+.03,x-WINDOW.w/2,x+WINDOW.w/2,y-WINDOW.h/2,y+WINDOW.h/2),n,[[0,0],[1,0],[1,1],[0,1]]);
            }
            if(h<4.8){
                // Низкий дом — двускатная крыша.
                const a=w/2+.4,e=d/2+.4,rise=e*.55,len=Math.hypot(e,rise),ny=e/len,nz=rise/len;
                for(const s of [1,-1])tile.quad(m,[[-a*s,h,e*s],[a*s,h,e*s],[a*s,h+rise,0],[-a*s,h+rise,0]],[0,ny,nz*s],
                    [[-a/2,0],[a/2,0],[a/2,len/2],[-a/2,len/2]]);
                for(const s of [1,-1])wall.quad(m,[[w/2*s,h,d/2*s],[w/2*s,h,-d/2*s],[w/2*s,h+rise*.92,0],[w/2*s,h+rise*.92,0]],[s,0,0],
                    [[0,h*k],[d*k,h*k],[d*k/2,(h+rise)*k],[d*k/2,(h+rise)*k]]);
            }else flat.quad(m,[[-w/2,h+.45,d/2],[w/2,h+.45,d/2],[w/2,h+.45,-d/2],[-w/2,h+.45,-d/2]],[0,1,0],
                [[0,0],[w/3,0],[w/3,d/3],[0,d/3]]);
        }
        // Фото стен ещё качаются (новый игрок, медленная сеть): без картинки видеокарта рисует дом
        // чёрным. До её прихода стена одноцветная, как штукатурка (31.12.2026).
        const plain=new T.DataTexture(new Uint8Array([150,142,130,255]),1,1);
        plain.colorSpace=T.SRGBColorSpace;plain.needsUpdate=true;
        const add=(s,material)=>{
            if(s.empty)return;
            const o=new T.Mesh(s.geometry(T),material),photo=material.map;
            if(photo&&!photo.version){
                material.map=plain;
                o.onBeforeRender=()=>{if(photo.version){material.map=photo;o.onBeforeRender=()=>{};}};
            }
            o.matrixAutoUpdate=false;o.userData.skipSunCast=true;group.add(o);
        };
        for(const {face,sheet:s} of walls.values())add(s,new T.MeshLambertMaterial({map:face.map,color:face.color,side:T.DoubleSide}));
        const pane=paneTexture(T);
        add(panes,new T.MeshLambertMaterial({map:pane}));
        add(flat,new T.MeshLambertMaterial({map:roofs.flat}));
        add(tile,new T.MeshLambertMaterial({map:roofs.tile,side:T.DoubleSide}));
        // Фото стен и крыш общие с городом, их не освобождаем.
        group.userData.dispose=()=>{pane.dispose();plain.dispose();for(const o of group.children){o.geometry.dispose();o.material.dispose();}};
        return group;
    }
    return {create,windows};
})();
if(typeof module!=='undefined')module.exports=CitySkyline;
