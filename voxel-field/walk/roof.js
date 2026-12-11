'use strict';

// Roofs. Every closed room (foundation cells shut in by walls on all sides) gets a roof
// on top of its walls. The rooms of one house are cut into rectangles and each rectangle
// gets a gable roof along its longer side, so an L-shaped house gets two crossing roofs.
// A button switches between «С крышей» and «Без крыши»; while walls are lowered
// (cutaway view) the roof is hidden too, so the rooms can be seen.
function createRoofs(THREE,scene,earth){
    const group=new THREE.Group();group.name='roofs';scene.add(group);
    const overhang=.5,pitch=.55,lift=.1;   // lift: the roof sits just above the wall tops   // the roof rises .55 m for every metre in from the eaves
    // Roof styles and colours, kept on this device.
    const styles={hip:'Общая',gable:'Двускатная',flat:'Плоская'};
    const colors={red:['Красная',0xb0563a],brown:['Коричневая',0x7a5038],graphite:['Графит',0x4a4d52],green:['Зелёная',0x4f6b45],blue:['Синяя',0x3f5a78],sand:['Песочная',0xc7a878]};
    let style='hip',color='red';
    try{const s=JSON.parse(localStorage.getItem('riverside.walk.roofStyle')||'{}');if(styles[s.style])style=s.style;if(colors[s.color])color=s.color;}catch{}
    // Tiles drawn on a canvas in light greys; the chosen colour tints them.
    function tileTexture(){
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        g.fillStyle='#5a5a5a';g.fillRect(0,0,256,256);
        for(let row=0;row<8;row++)for(let col=-1;col<9;col++){
            const x=col*32+(row%2)*16,y=row*32,shade=190+((row*7+col*13)%5)*12;
            const grad=g.createLinearGradient(x,0,x+32,0);
            grad.addColorStop(0,`rgb(${shade-55},${shade-55},${shade-55})`);grad.addColorStop(.5,`rgb(${shade},${shade},${shade})`);grad.addColorStop(1,`rgb(${shade-65},${shade-65},${shade-65})`);
            g.fillStyle=grad;g.beginPath();g.moveTo(x+1,y);g.lineTo(x+31,y);g.lineTo(x+31,y+26);g.quadraticCurveTo(x+16,y+33,x+1,y+26);g.closePath();g.fill();
            g.fillStyle='rgba(0,0,0,.3)';g.fillRect(x+1,y+26,30,3);
        }
        const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    }
    const tiles=new THREE.MeshStandardMaterial({map:tileTexture(),roughness:.85,side:THREE.DoubleSide});
    const gable=new THREE.MeshStandardMaterial({color:0xe8e2d4,roughness:.9,side:THREE.DoubleSide});
    const trim=new THREE.MeshStandardMaterial({color:0xf3efe6,roughness:.7});
    const paintRoof=()=>{tiles.color.setHex(colors[color][1]).multiplyScalar(1.6);flatMat.color.setHex(colors[color][1]);};

    // Closed rooms: flood fill over foundation cells without crossing walls. A room that
    // reaches an edge of the foundation where no wall stands is open (a porch) and gets no roof.
    function closedCells(){
        const seen=new Set(),out=[];
        const step=(x,z)=>[[x,z-1,wallKey(x,z,'x')],[x,z+1,wallKey(x,z+1,'x')],[x-1,z,wallKey(x,z,'z')],[x+1,z,wallKey(x+1,z,'z')]];
        for(const cell of earth.landscape.values()){
            if(cell.type!=='foundation')continue;const k0=cell.x+','+cell.z;if(seen.has(k0))continue;
            const room=[],queue=[cell];seen.add(k0);let open=false;
            while(queue.length){
                const c=queue.pop();room.push(c);
                for(const [nx,nz,key] of step(c.x,c.z)){
                    if(earth.walls.has(key))continue;
                    const n=earth.foundationAt(nx,nz);
                    if(!n||Math.abs(n.deck-c.deck)>.01){open=true;continue;}
                    const k=nx+','+nz;if(!seen.has(k)){seen.add(k);queue.push(n);}
                }
                if(room.length>600){open=true;break;}
            }
            if(!open)out.push(...room);
        }
        return out;
    }
    // Greedy cover by rectangles: take a cell, grow along x, then along z while the whole row fits.
    function rectangles(cells){
        const left=new Map(cells.map(c=>[c.x+','+c.z,c])),out=[];
        const sorted=[...cells].sort((a,b)=>a.z-b.z||a.x-b.x);
        for(const c of sorted){
            if(!left.has(c.x+','+c.z))continue;
            const deck=c.deck,has=(x,z)=>{const v=left.get(x+','+z);return v&&Math.abs(v.deck-deck)<.01;};
            let x1=c.x;while(has(x1+1,c.z))x1++;
            let z1=c.z;
            grow:for(;;){for(let x=c.x;x<=x1;x++)if(!has(x,z1+1))break grow;z1++;}
            for(let z=c.z;z<=z1;z++)for(let x=c.x;x<=x1;x++)left.delete(x+','+z);
            out.push({x0:c.x,x1,z0:c.z,z1,deck});
        }
        return out;
    }
    function quad(pos,uv,idx,a,b,c,d,ua,ub,uc,ud){
        const i=pos.length/3;pos.push(...a,...b,...c,...d);uv.push(...ua,...ub,...uc,...ud);idx.push(i,i+1,i+2,i,i+2,i+3);
    }
    function roofFor(r){
        const g=new THREE.Group();
        const alongX=r.x1-r.x0>=r.z1-r.z0;
        // work in local coordinates: u along the ridge, v across it
        const u0=(alongX?r.x0:r.z0)-.5-overhang,u1=(alongX?r.x1:r.z1)+.5+overhang;
        const v0=(alongX?r.z0:r.x0)-.5-overhang,v1=(alongX?r.z1:r.x1)+.5+overhang;
        const vm=(v0+v1)/2,half=(v1-v0)/2,rise=(half-overhang)*.62,base=r.deck+wallHeight+lift-overhang*.62,top=base+half*.62;
        const P=(u,v,y)=>alongX?[u,y,v]:[v,y,u];
        const pos=[],uv=[],idx=[],slope=Math.hypot(half,half*.62);
        quad(pos,uv,idx,P(u0,v0,base),P(u1,v0,base),P(u1,vm,top),P(u0,vm,top),[u0,0],[u1,0],[u1,slope],[u0,slope]);
        quad(pos,uv,idx,P(u1,v1,base),P(u0,v1,base),P(u0,vm,top),P(u1,vm,top),[u1,0],[u0,0],[u0,slope],[u1,slope]);
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv.map(n=>n/2),2));geo.setIndex(idx);geo.computeVertexNormals();
        const roof=new THREE.Mesh(geo,tiles);roof.castShadow=true;roof.receiveShadow=true;g.add(roof);
        // the triangles at both ends, standing on the walls
        const wallTop=r.deck+wallHeight+lift,ue=[(alongX?r.x0:r.z0)-.5,(alongX?r.x1:r.z1)+.5];
        for(const u of ue){
            const gp=[],gi=[];const a=P(u,v0+overhang,wallTop-lift),b=P(u,v1-overhang,wallTop-lift),c=P(u,vm,wallTop+rise);
            gp.push(...a,...b,...c);gi.push(0,1,2);
            const gg=new THREE.BufferGeometry();gg.setAttribute('position',new THREE.Float32BufferAttribute(gp,3));gg.setIndex(gi);gg.computeVertexNormals();
            g.add(new THREE.Mesh(gg,gable));
        }
        // ridge cap
        const ridge=new THREE.Mesh(new THREE.BoxGeometry(alongX?u1-u0:.14,.08,alongX?.14:u1-u0),trim);
        ridge.position.set(...P((u0+u1)/2,vm,top+.02));g.add(ridge);
        return g;
    }
    // Houses: closed cells joined side by side at the same height.
    function houses(cells){
        const left=new Map(cells.map(c=>[c.x+','+c.z,c])),out=[];
        for(const c of cells){
            if(!left.has(c.x+','+c.z))continue;
            const house=[],queue=[c];left.delete(c.x+','+c.z);
            while(queue.length){
                const q=queue.pop();house.push(q);
                for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                    const k=(q.x+dx)+','+(q.z+dz),n=left.get(k);
                    if(n&&Math.abs(n.deck-q.deck)<.01){left.delete(k);queue.push(n);}
                }
            }
            out.push(house);
        }
        return out;
    }
    // «Общая» roof, as in the Sims: one hipped roof over the whole house, whatever its shape.
    // Every point of the roof is as high as it is far (in squares) from the nearest eave,
    // so all sides slope in and the roofs of joined rooms meet in valleys and ridges.
    function hipRoof(house){
        const inside=new Set(house.map(c=>c.x+','+c.z)),deck=house[0].deck;
        const has=(x,z)=>inside.has(x+','+z);
        // distance from (px,pz) to the outside, measured as the largest square around it that
        // fits inside the house; just outside the walls it goes negative (the eaves)
        function depth(px,pz){
            const fits=r=>{
                for(let x=Math.ceil(px-r-.5+1e-6);x<=Math.floor(px+r+.5-1e-6);x++)
                    for(let z=Math.ceil(pz-r-.5+1e-6);z<=Math.floor(pz+r+.5-1e-6);z++)if(!has(x,z))return false;
                return true;
            };
            let near=false;
            for(let x=Math.round(px-1);x<=Math.round(px+1);x++)for(let z=Math.round(pz-1);z<=Math.round(pz+1);z++)
                if(has(x,z)&&Math.abs(x-px)<=.5+1e-6&&Math.abs(z-pz)<=.5+1e-6)near=true;
            if(!near){
                let best=Infinity;
                for(const c of house)best=Math.min(best,Math.max(Math.abs(c.x-px),Math.abs(c.z-pz))-.5);
                return best<=overhang+1e-6?-best:null;
            }
            let r=0;while(r<40&&fits(r+.25))r+=.25;
            return r;
        }
        let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity;
        for(const c of house){x0=Math.min(x0,c.x);x1=Math.max(x1,c.x);z0=Math.min(z0,c.z);z1=Math.max(z1,c.z);}
        const step=.5,ox=x0-.5-overhang,oz=z0-.5-overhang,nx=Math.round((x1-x0+1+2*overhang)/step),nz=Math.round((z1-z0+1+2*overhang)/step);
        const top=deck+wallHeight+lift,h=[];
        for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++)h.push(depth(ox+i*step,oz+j*step));
        const pos=[],uv=[],along=Math.sqrt(1+1/(pitch*pitch));
        const vert=(i,j)=>{const x=ox+i*step,z=oz+j*step,y=top+h[j*(nx+1)+i]*pitch;return [x,y,z];};
        function tri(a,b,c){
            // tile rows follow the eaves: across = along the slope's level line, up = height along the slope
            const n=new THREE.Vector3().crossVectors(new THREE.Vector3(...b).sub(new THREE.Vector3(...a)),new THREE.Vector3(...c).sub(new THREE.Vector3(...a)));
            const facingX=Math.abs(n.x)>Math.abs(n.z);
            for(const p of [a,b,c]){pos.push(...p);uv.push((facingX?p[2]:p[0])/2,(p[1]-top)*along/2);}
        }
        for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
            const ha=h[j*(nx+1)+i],hb=h[j*(nx+1)+i+1],hc=h[(j+1)*(nx+1)+i+1],hd=h[(j+1)*(nx+1)+i];
            if(ha===null||hb===null||hc===null||hd===null)continue;
            const a=vert(i,j),b=vert(i+1,j),c=vert(i+1,j+1),d=vert(i,j+1);
            // split the square along the diagonal that matches the true height in its middle
            const mid=depth(ox+(i+.5)*step,oz+(j+.5)*step)??-overhang-.25;
            if(Math.abs((ha+hc)/2-mid)<=Math.abs((hb+hd)/2-mid)){tri(a,c,b);tri(a,d,c);}
            else{tri(a,d,b);tri(b,d,c);}
        }
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.computeVertexNormals();
        const mesh=new THREE.Mesh(geo,tiles);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
    }
    // «Плоская»: one flat slab over the whole house with a low rim around its outside.
    const flatMat=new THREE.MeshStandardMaterial({roughness:.95});
    function flatRoof(house){
        const g=new THREE.Group(),top=house[0].deck+wallHeight+lift,inside=new Set(house.map(c=>c.x+','+c.z));
        for(const r of rectangles(house)){
            const w=r.x1-r.x0+1.3,d=r.z1-r.z0+1.3;
            const slab=new THREE.Mesh(new THREE.BoxGeometry(w,.18,d),flatMat);slab.position.set((r.x0+r.x1)/2,top+.09,(r.z0+r.z1)/2);
            slab.castShadow=slab.receiveShadow=true;g.add(slab);
        }
        const has=(x,z)=>inside.has(x+','+z);
        for(const c of house)for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
            if(has(c.x+dx,c.z+dz))continue;
            // along the edge: at an outer corner the rim runs on to meet the next one,
            // at an inner corner it stops where the other rim starts
            const tx=dz?1:0,tz=dx?1:0,end=s=>!has(c.x+s*tx,c.z+s*tz)?.15:has(c.x+s*tx+dx,c.z+s*tz+dz)?-.03:0;
            const e0=end(-1),e1=end(1),len=1+e0+e1,mid=(e1-e0)/2;
            const rim=new THREE.Mesh(new THREE.BoxGeometry(tx?len:.12,.22,tz?len:.12),trim);
            rim.position.set(c.x+dx*.59+tx*mid,top+.29,c.z+dz*.59+tz*mid);g.add(rim);
        }
        return g;
    }
    let signature='',shown=localStorage.getItem('riverside.walk.roof')!=='off';
    function rebuild(){
        for(const c of [...group.children]){group.remove(c);c.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose();});}
        paintRoof();
        const cells=closedCells();
        if(style==='hip')for(const h of houses(cells))group.add(hipRoof(h));
        else if(style==='flat')for(const h of houses(cells))group.add(flatRoof(h));
        else for(const r of rectangles(cells))group.add(roofFor(r));
    }
    // A button beside «Стены» opens a small panel: show or hide the roof, its kind and colour.
    const button=document.createElement('button');button.id='roof-view';button.type='button';button.hidden=true;
    const panel=document.createElement('div');panel.id='roof-panel';panel.hidden=true;
    document.body.append(button,panel);
    const css=document.createElement('style');css.textContent=`#roof-view{position:fixed;right:calc(max(10px,env(safe-area-inset-right)) + 112px);top:calc(max(10px,env(safe-area-inset-top)) + 58px);z-index:6;
      display:flex;align-items:center;gap:6px;min-height:40px;padding:6px 12px;border-radius:12px;border:1px solid #cfd6c6;background:#fbfaf5f2;color:#24302a;font:600 14px system-ui;box-shadow:0 2px 8px #0002}
      #roof-view[hidden],#roof-panel[hidden]{display:none}#roof-view[aria-pressed=false]{background:#e6e9e1;color:#5b665d}
      #roof-panel{position:fixed;top:calc(max(10px,env(safe-area-inset-top)) + 104px);z-index:7;width:min(280px,calc(100vw - 20px));padding:12px;border-radius:14px;border:1px solid #cfd6c6;
        background:#fbfaf5f7;color:#24302a;font:14px system-ui;box-shadow:0 6px 20px #0003;display:grid;gap:8px}
      #roof-panel h4{margin:2px 0 0;font:600 13px system-ui;color:#5b6a60}
      #roof-panel .row{display:flex;flex-wrap:wrap;gap:6px}
      #roof-panel .row button{flex:1 1 auto;min-height:36px;padding:4px 10px;border-radius:10px;border:1px solid #cfd6c6;background:#fff;color:#24302a;font:600 13px system-ui}
      #roof-panel .row button[aria-pressed=true]{background:#2f7d4f;border-color:#2f7d4f;color:#fff}
      #roof-panel .row button.swatch{flex:0 0 38px;min-height:38px;padding:0;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px #cfd6c6}
      #roof-panel .row button.swatch[aria-pressed=true]{box-shadow:0 0 0 3px #2f7d4f}`;
    document.head.append(css);
    const save=()=>{try{localStorage.setItem('riverside.walk.roofStyle',JSON.stringify({style,color}));}catch{}};
    function paint(){
        button.textContent=(shown?'🏠 Крыша':'⌂ Без крыши')+' ▾';button.setAttribute('aria-pressed',String(shown));button.title='Крыша: показать, тип и цвет';
        panel.replaceChildren();
        const row=(title,items)=>{const h=document.createElement('h4');h.textContent=title;const r=document.createElement('div');r.className='row';r.append(...items);panel.append(h,r);};
        const btn=(text,on,act,cls)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-pressed',String(on));if(cls)b.className=cls;
            b.onclick=e=>{e.stopPropagation();act();save();signature='';paint();};return b;};
        row('Видно',[btn('С крышей',shown,()=>{shown=true;localStorage.setItem('riverside.walk.roof','on');}),btn('Без крыши',!shown,()=>{shown=false;localStorage.setItem('riverside.walk.roof','off');})]);
        row('Тип',Object.entries(styles).map(([id,name])=>btn(name,style===id,()=>{style=id;shown=true;})));
        row('Цвет',Object.entries(colors).map(([id,[name,hex]])=>{const b=btn('',color===id,()=>{color=id;shown=true;},'swatch');
            b.style.background='#'+hex.toString(16).padStart(6,'0');b.title=name;b.setAttribute('aria-label',name);return b;}));
    }
    button.onclick=e=>{e.stopPropagation();panel.hidden=!panel.hidden;};
    document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&e.target!==button)panel.hidden=true;});
    paint();
    return {
        get shown(){return shown;},
        update(){
            const key=earth.revision+'/'+earth.walls.size+'/'+earth.landscape.size;
            if(key!==signature){signature=key;rebuild();}
            button.hidden=!group.children.length;
            const wallButton=document.getElementById('wall-view');
            button.style.right=wallButton&&!wallButton.hidden?`calc(max(10px,env(safe-area-inset-right)) + ${wallButton.offsetWidth+8}px)`:'max(10px,env(safe-area-inset-right))';
            panel.style.right=button.style.right;if(button.hidden)panel.hidden=true;
            // lowered walls (cutaway or all down) need the roof out of the way
            group.visible=shown&&!globalThis.loweredWalls?.size;
        }
    };
}
