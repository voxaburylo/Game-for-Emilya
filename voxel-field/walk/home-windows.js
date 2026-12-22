'use strict';
// Окна в домах игроков (22.12.2026): вечером видно с улицы, что дома кто-то есть.
//   кто-то в комнате (герой, семья, дети, гость по сети) — в её окнах свет и силуэт на своём месте;
//   вышел в другую комнату — свет переходит за ним, лёг спать — гаснет;
//   дома никого — в главной комнате до ночи ждёт одна лампа, чтобы дом не стоял мёртвым.
// Свет рисует то же стекло, что и в городе (window-life.js): новых источников света нет.
// Светится только сторона окна, обращённая на улицу: изнутри окно остаётся прозрачным.
const HomeWindows=(()=>{
    const WAIT=[960,1410];   // с 16:00 до 23:30 лампа ждёт хозяев
    const cellKey=c=>c.x+','+c.z;
    // Комнаты: клетки пола на одной высоте, между которыми нет стены. Дом — все соседние комнаты вместе.
    function plan(earth){
        const rooms=new Map();let homes=0;
        const flat=(a,b)=>b&&b.type==='foundation'&&Math.abs(b.deck-a.deck)<.01;
        const between=(a,dx,dz)=>earth.walls.has(wallKey(a.x+Number(dx>0),a.z+Number(dz>0),dx?'z':'x'));
        function spread(start,seen,open){
            const queue=[start];seen.add(cellKey(start));
            for(let c;c=queue.pop();){
                open(c);
                for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
                    const n=earth.foundationAt(c.x+dx,c.z+dz);
                    if(!n||seen.has(cellKey(n)))continue;
                    if(open.walls?!flat(c,n)||between(c,dx,dz):Math.abs(n.deck-c.deck)>4)continue;
                    seen.add(cellKey(n));queue.push(n);
                }
            }
        }
        function bounded(cell){
            if(rooms.has(cellKey(cell)))return rooms.get(cellKey(cell));
            const r={cells:0,deck:cell.deck,home:0};
            const open=c=>{r.cells++;rooms.set(cellKey(c),r);};open.walls=true;
            spread(cell,new Set(),open);
            return r;
        }
        function room(cell){
            const r=bounded(cell);
            if(!r.home){const id=++homes;spread(cell,new Set(),c=>{bounded(c).home=id;});}
            return r;
        }
        return {room,at:(x,z)=>{const c=earth.foundationAt(x,z);return c?room(c):null;}};
    }
    // Горит ли свет: людей в комнате, людей дома, минута суток.
    function wanted(room,inRoom,atHome,minute){
        if(inRoom)return 1;
        return !atHome&&room.main&&minute>=WAIT[0]&&minute<WAIT[1]?.8:0;
    }
    function create(THREE,{scene,earth,furniture,life,people,clock}){
        const root=new THREE.Group();root.name='home-windows';scene.add(root);
        const slots=[],panes=[],box=new THREE.Vector3(),mid=new THREE.Vector3();
        let map=null,signature='',wait=0,rooms=[],fresh=false;
        const windows=()=>furniture.items.filter(o=>o.wall&&o.obj&&o.id.startsWith('win_'));
        function pane(item,rooms){
            const wall=earth.walls.get(item.wall[0]);if(!wall)return null;
            const alongX=wall.axis==='x',nx=alongX?0:1,nz=alongX?1:0;
            const plus=map.at(item.x+nx*.6,item.z+nz*.6),minus=map.at(item.x-nx*.6,item.z-nz*.6);
            // Окно между двумя комнатами улицу не освещает.
            if(!plus===!minus)return null;
            const room=plus||minus,out=plus?-1:1,pos=[],spots=[],index=[];
            if(!room.slot){
                let s=slots[rooms.length];
                if(!s){s=slotFor(rooms.length);if(!s)return null;slots.push(s);}
                room.slot=s;Object.assign(s,{x:item.x,z:item.z,on:s.on||0,lines:s.lines||[]});rooms.push(room);
            }
            // Силуэт ложится на стекло там, где человек стоит вдоль этой стены; окна на боковой
            // стене комнаты светятся без силуэта (координата человека у комнаты одна).
            const axis=room.slot.axis??=alongX?'x':'z',side=axis===(alongX?'x':'z')?0:1000;
            if(!side)room.slot.lines.push(alongX?item.z:item.x);
            item.obj.updateMatrixWorld(true);
            item.obj.traverse(m=>{
                if(!m.isMesh||!m.userData.pane)return;
                const g=m.geometry,p=g.parameters||{};
                // Плоскость стекла: у коробки — её размер, у арки — веер треугольников.
                const shape=p.depth!==undefined?[[-p.width/2,-p.height/2],[p.width/2,-p.height/2],[p.width/2,p.height/2],[-p.width/2,p.height/2]]:
                    [...Array(13)].map((_,i)=>[Math.cos(i*Math.PI/12)*p.radius,Math.sin(i*Math.PI/12)*p.radius]);
                const base=pos.length/3;
                for(const [x,y] of shape){
                    box.set(x,y,0).applyMatrix4(m.matrixWorld);
                    pos.push(box.x+nx*out*.008,box.y,box.z+nz*out*.008);
                    spots.push((alongX?box.x:box.z)+side,box.y-wall.deck,room.slot.slot);
                }
                // Лицом наружу, как бы ни было повёрнуто окно.
                const [ax,ay,az,bx,by,bz,cx,cy,cz]=pos.slice(base*3,base*3+9);
                mid.set(bx-ax,by-ay,bz-az).cross(box.set(cx-ax,cy-ay,cz-az));
                const front=(mid.x*nx+mid.z*nz)*out>0;
                for(let i=1;i<shape.length-1;i++)index.push(base,base+(front?i:i+1),base+(front?i+1:i));
            });
            if(!index.length)return null;
            const geo=new THREE.BufferGeometry();
            geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
            geo.setAttribute('aLife',new THREE.Float32BufferAttribute(spots,3));
            geo.setIndex(index);
            const mesh=new THREE.Mesh(geo,life.glow);mesh.renderOrder=2;mesh.visible=false;
            root.add(mesh);
            return {mesh,item};
        }
        // Комната для стекла берётся из общего набора и служит снова после перестройки дома.
        const slotFor=n=>life.room('home/'+n,()=>({kind:'home',on:0,x:0,z:0,
            look(){return {on:this.on,hue:0,x:this.px||0,near:this.near||0,size:this.size||1};}}));
        function rebuild(){
            for(const p of panes){root.remove(p.mesh);p.mesh.geometry.dispose();}
            panes.length=0;rooms=[];map=plan(earth);
            for(const s of slots){s.axis=undefined;s.lines=[];}
            for(const item of windows()){const p=pane(item,rooms);if(p)panes.push(p);}
            for(const s of slots.slice(rooms.length))s.on=0;
            // Главная комната дома — самая большая из тех, где есть окна.
            const best=new Map();
            for(const r of rooms){r.main=false;const b=best.get(r.home);if(!b||r.cells>b.cells)best.set(r.home,r);}
            for(const r of best.values())r.main=true;
        }
        function update(dt){
            const night=life.night>0;
            wait-=dt;
            if(night&&wait<=0){
                wait=.5;
                const now=earth.revision+'|'+windows().map(o=>[o.id,o.x,o.z,o.rot,o.wall].join()).join(';');
                if(now!==signature){signature=now;rebuild();fresh=true;}
            }
            for(const {mesh,item} of panes)mesh.visible=night&&item.obj.visible;
            if(!night||!rooms.length)return;
            const inRoom=new Map(),atHome=new Set();
            for(const p of people()){
                const r=map.at(p.x,p.z);
                if(!r||Number.isFinite(p.y)&&Math.abs(p.y-r.deck)>1.2)continue;
                atHome.add(r.home);
                if(p.asleep)continue;
                if(!inRoom.has(r))inRoom.set(r,[]);
                inRoom.get(r).push(p);
            }
            const minute=((clock()%1440)+1440)%1440;
            for(const r of rooms){
                const s=r.slot,list=inRoom.get(r)||[],want=wanted(r,list.length,atHome.has(r.home),minute);
                // Только что вошли в игру или стемнело — свет уже горит, а не загорается на глазах.
                s.on+=fresh?want-s.on:Math.max(-dt*4,Math.min(dt*4,want-s.on));
                // Ближе к окну — чётче силуэт, в глубине комнаты он растворяется.
                let near=0;
                for(const p of list){
                    const d=Math.min(...s.lines.map(l=>Math.abs((s.axis==='x'?p.z:p.x)-l))),k=Math.max(0,Math.min(1,(3-d)/1.6));
                    if(k>near){near=k;s.px=s.axis==='x'?p.x:p.z;s.size=p.small?.7:1;}
                }
                s.near=near;
            }
            fresh=false;
        }
        return {update,get rooms(){return rooms;},panes};
    }
    return {create,plan,wanted};
})();
globalThis.HomeWindows=HomeWindows;
