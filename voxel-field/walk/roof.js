'use strict';

// Roofs. Every closed room (foundation cells shut in by walls on all sides) gets a roof
// on top of its walls. The rooms of one house are cut into rectangles and each rectangle
// gets a gable roof along its longer side, so an L-shaped house gets two crossing roofs.
// A button switches between «С крышей» and «Без крыши»; while walls are lowered
// (cutaway view) the roof is hidden too, so the rooms can be seen.
function createRoofs(THREE,scene,earth){
    const group=new THREE.Group();group.name='roofs';scene.add(group);
    const overhang=.35,pitch=.62;   // ridge height = half span × pitch
    // Clay tiles drawn on a canvas: rows of rounded tiles, each row a little shifted.
    function tileTexture(){
        const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
        g.fillStyle='#7c3b26';g.fillRect(0,0,256,256);
        for(let row=0;row<8;row++)for(let col=-1;col<9;col++){
            const x=col*32+(row%2)*16,y=row*32,shade=150+((row*7+col*13)%5)*9;
            const grad=g.createLinearGradient(x,0,x+32,0);
            grad.addColorStop(0,`rgb(${shade-40},${shade*.42|0},${shade*.3|0})`);grad.addColorStop(.5,`rgb(${shade},${shade*.5|0},${shade*.34|0})`);grad.addColorStop(1,`rgb(${shade-50},${shade*.38|0},${shade*.27|0})`);
            g.fillStyle=grad;g.beginPath();g.moveTo(x+1,y);g.lineTo(x+31,y);g.lineTo(x+31,y+26);g.quadraticCurveTo(x+16,y+33,x+1,y+26);g.closePath();g.fill();
            g.fillStyle='rgba(0,0,0,.25)';g.fillRect(x+1,y+26,30,3);
        }
        const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
    }
    const tiles=new THREE.MeshStandardMaterial({map:tileTexture(),roughness:.85,side:THREE.DoubleSide});
    const gable=new THREE.MeshStandardMaterial({color:0xe8e2d4,roughness:.9,side:THREE.DoubleSide});
    const trim=new THREE.MeshStandardMaterial({color:0xf3efe6,roughness:.7});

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
        const vm=(v0+v1)/2,half=(v1-v0)/2,rise=(half-overhang)*pitch,base=r.deck+wallHeight-overhang*pitch,top=base+half*pitch;
        const P=(u,v,y)=>alongX?[u,y,v]:[v,y,u];
        const pos=[],uv=[],idx=[],slope=Math.hypot(half,half*pitch);
        quad(pos,uv,idx,P(u0,v0,base),P(u1,v0,base),P(u1,vm,top),P(u0,vm,top),[u0,0],[u1,0],[u1,slope],[u0,slope]);
        quad(pos,uv,idx,P(u1,v1,base),P(u0,v1,base),P(u0,vm,top),P(u1,vm,top),[u1,0],[u0,0],[u0,slope],[u1,slope]);
        const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv.map(n=>n/2),2));geo.setIndex(idx);geo.computeVertexNormals();
        const roof=new THREE.Mesh(geo,tiles);roof.castShadow=true;roof.receiveShadow=true;g.add(roof);
        // the triangles at both ends, standing on the walls
        const wallTop=r.deck+wallHeight,ue=[(alongX?r.x0:r.z0)-.5,(alongX?r.x1:r.z1)+.5];
        for(const u of ue){
            const gp=[],gi=[];const a=P(u,v0+overhang,wallTop),b=P(u,v1-overhang,wallTop),c=P(u,vm,wallTop+rise);
            gp.push(...a,...b,...c);gi.push(0,1,2);
            const gg=new THREE.BufferGeometry();gg.setAttribute('position',new THREE.Float32BufferAttribute(gp,3));gg.setIndex(gi);gg.computeVertexNormals();
            g.add(new THREE.Mesh(gg,gable));
        }
        // ridge cap
        const ridge=new THREE.Mesh(new THREE.BoxGeometry(alongX?u1-u0:.14,.08,alongX?.14:u1-u0),trim);
        ridge.position.set(...P((u0+u1)/2,vm,top+.02));g.add(ridge);
        return g;
    }
    let signature='',shown=localStorage.getItem('riverside.walk.roof')!=='off';
    function rebuild(){
        for(const c of [...group.children]){group.remove(c);c.traverse(o=>{if(o.isMesh&&o.geometry)o.geometry.dispose();});}
        for(const r of rectangles(closedCells()))group.add(roofFor(r));
    }
    // A button beside «Стены».
    const button=document.createElement('button');button.id='roof-view';button.type='button';button.hidden=true;
    document.body.append(button);
    const css=document.createElement('style');css.textContent=`#roof-view{position:fixed;right:calc(max(10px,env(safe-area-inset-right)) + 112px);top:calc(max(10px,env(safe-area-inset-top)) + 58px);z-index:6;
      display:flex;align-items:center;gap:6px;min-height:40px;padding:6px 12px;border-radius:12px;border:1px solid #cfd6c6;background:#fbfaf5f2;color:#24302a;font:600 14px system-ui;box-shadow:0 2px 8px #0002}
      #roof-view[hidden]{display:none}#roof-view[aria-pressed=false]{background:#e6e9e1;color:#5b665d}`;
    document.head.append(css);
    function paint(){button.textContent=shown?'🏠 С крышей':'⌂ Без крыши';button.setAttribute('aria-pressed',String(shown));button.title='Показать или спрятать крышу';}
    button.onclick=()=>{shown=!shown;localStorage.setItem('riverside.walk.roof',shown?'on':'off');paint();};
    paint();
    return {
        get shown(){return shown;},
        update(){
            const key=earth.revision+'/'+earth.walls.size+'/'+earth.landscape.size;
            if(key!==signature){signature=key;rebuild();}
            button.hidden=!group.children.length;
            const wallButton=document.getElementById('wall-view');
            button.style.right=wallButton&&!wallButton.hidden?`calc(max(10px,env(safe-area-inset-right)) + ${wallButton.offsetWidth+8}px)`:'max(10px,env(safe-area-inset-right))';
            // lowered walls (cutaway or all down) need the roof out of the way
            group.visible=shown&&!globalThis.loweredWalls?.size;
        }
    };
}
