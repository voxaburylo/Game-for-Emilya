'use strict';

// Обстановка своей квартиры: мебель, обои, пол. Всё картинками.
// Нажал картинку — вещь сразу встала на свободное место; пальцем её двигают;
// над полкой три больших кнопки: повернуть, убрать, готово. Поставить вещь «в стену»
// нельзя: она просто не заходит туда, где занято (правила — FlatPlace в apartment-hall.js).
const FlatDecor=(()=>{
    const groups=[['Кровати','GothicBed_01'],['Диваны и кресла','Sofa_01'],['Столы','round_wooden_table_01'],['Стулья','WoodenChair_01'],
        ['Хранение','modern_wooden_cabinet'],['Техника','Television_01'],['Свет','Chandelier_01'],['Декор','fancy_picture_frame_01']];
    // Картинка обоев и цвет краски под неё; номер материала — «обои--цвет».
    const papers=['wp-stripes--f3ead6','wp-flowers--f3c1c8','wp-stars--b7d3ea','wp-dots--f1d77c','wp-check--bfe0cc','wp-damask--e2cfae','wp-diamonds--c4b6df',
        'wp-chevron--7fa6c9','white_stucco','yellow_plaster','blue_plaster_wall','brown_planks_05','castle_brick_02_white','brick_wall_001','bamboo_wall'];
    const floors=['laminate_floor','herringbone_parquet','rectangular_parquet','laminate_floor_02','honey_laminate','dark_wooden_planks','plank_flooring_04',
        'checkered_pavement_tiles','marble_01','terrazzo_tiles','terracotta_floor_tiles','wool_boucle','gingham_check','quatrefoil_jacquard_fabric'];
    const FINISH=60;
    const how=id=>furnitureKinds.wallHang.includes(id)?'hang':furnitureKinds.ceiling.includes(id)?'ceiling':furnitureKinds.tabletop.includes(id)?'top':
        furnitureKinds.wallBack.includes(id)?'back':id==='hall_doormat'?'flat':'floor';
    // Что можно купить для квартиры: без того, что вешают на окно, и без уличного.
    const sold=c=>!c.id.startsWith('curtain_')&&groups.some(([g])=>g===(c.type||c.cat));

    function create(T,{room,book,earth,shop,rooms,hero,message,changed}){
        const {plan,group}=room,key=room.key,entries=[];
        let editing=false,chosen=null,held=null,disposed=false,tab=groups[0][0],busy=false;
        const ray=new T.Vector3(),floorPlane=new T.Plane(new T.Vector3(0,1,0),0);
        const saved=book.look(key).items||plan.start.map(i=>[...i,0]);
        const list=(skip=null)=>entries.filter(e=>e!==skip).map(e=>[e.id,e.x,e.z,e.r,e.paid]);
        const onFloor=e=>['floor','back'].includes(e.how);
        const others=skip=>entries.filter(e=>e!==skip&&onFloor(e)).map(e=>FlatPlace.box(e.size,e.x,e.z,e.r));
        // Там, где стоит житель, вещь тоже не встанет.
        const heroBox=()=>{const p=hero(),[x,z]=plan.local(p.x,p.z);return {x,z,r:0,hw:.28,hd:.28};};
        // Где вещь окажется, если вести её в точку x,z. null — туда нельзя.
        function aim(e,x,z){
            if(e.how==='hang')return FlatPlace.hang(plan,e.size,x,z);
            const spot=e.how==='back'&&!e.turned&&FlatPlace.back(plan,e.size,x,z)||{x,z,r:e.r};
            const box=FlatPlace.box(e.size,spot.x,spot.z,spot.r);
            if(!onFloor(e))return FlatPlace.inside(plan,box)?spot:null;
            return FlatPlace.free(plan,[...others(e),heroBox()],box)?spot:null;
        }
        function height(e){
            if(e.how==='ceiling')return plan.H-e.size.y-.01;
            if(e.how==='hang')return Math.max(.4,1.62-e.size.y/2);
            if(e.how!=='top')return 0;
            // Телевизор и лампа стоят на том, что под ними.
            let y=0;
            for(const o of entries)if(onFloor(o)&&o.size.y<1.3&&FlatPlace.hit(FlatPlace.box({x:.1,z:.1},e.x,e.z,0),FlatPlace.box(o.size,o.x,o.z,o.r),0))y=Math.max(y,o.size.y);
            return y;
        }
        function pose(e){
            e.obj.position.set(e.x,height(e),e.z);e.obj.rotation.y=e.r;
            const p=plan.point(e.x,e.z);
            Object.assign(e.item,{x:p.x,z:p.z,y:room.y+e.obj.position.y,rot:plan.o.r+e.r});
            if(e.solid)Object.assign(e.solid,{x:p.x,z:p.z,rot:plan.o.r+e.r});
        }
        function settle(){for(const e of entries)if(e.how==='top')pose(e);}
        async function add([id,x,z,r,paid]){
            const obj=await shop.preview(id);
            if(disposed)return null;
            const size=obj.userData.size,e={id,x,z,r,paid,obj,size,how:how(id)};
            // mark — вещь ещё не в комнате: место найдём после загрузки размера.
            group.add(obj);
            e.item={id,obj,size,present:()=>!editing&&!disposed&&room.mine()};
            if(onFloor(e)){e.solid={hw:size.x/2,hd:size.z/2,movable:true};plan.obstacles.push(e.solid);e.item.obstacle=e.solid;}
            entries.push(e);room.items.push(e.item);pose(e);return e;
        }
        function drop(e){
            entries.splice(entries.indexOf(e),1);room.items.splice(room.items.indexOf(e.item),1);
            if(e.solid)plan.obstacles.splice(plan.obstacles.indexOf(e.solid),1);
            e.obj.removeFromParent();if(chosen===e)choose(null);settle();
        }
        const ready=(async()=>{for(const i of saved){try{await add(i);}catch(err){console.warn('flat item',i[0],err);}if(disposed)return;}settle();})();

        // ---------- полка внизу и кнопки ----------
        const bar=document.createElement('div');bar.id='flat-shelf';bar.hidden=true;
        bar.innerHTML='<div class="flat-tools"></div><div class="flat-tabs" role="tablist"></div><div class="flat-goods"></div>';
        document.body.append(bar);
        const tools=bar.children[0],tabs=bar.children[1],wares=bar.children[2];
        const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>';
        function tool(cls,label,html,fn){const b=document.createElement('button');b.type='button';b.className=cls;b.innerHTML=html;b.setAttribute('aria-label',label);b.title=label;tools.append(b);
            // Сразу после перетаскивания браузер может проглотить click: пальцу отвечаем на отпускание.
            let down=null,done=-1e9;
            b.onpointerdown=e=>{down=e.pointerType==='touch'?e.pointerId:null;};b.onpointercancel=()=>{down=null;};
            b.onpointerup=e=>{if(e.pointerId!==down||b.disabled)return;down=null;done=performance.now();fn();};
            b.onclick=()=>{if(performance.now()-done>400)fn();};
            return b;}
        const turnB=tool('turn','Повернути',svg('<path d="M19 12a7 7 0 1 1-2.2-5.1"/><path d="M20 3v5h-5"/>'),()=>turn());
        const sellB=tool('sell','Прибрати',svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>')+'<b></b>',()=>remove());
        tool('done','Готово',svg('<path d="m4 12.5 5 5L20 6.5"/>'),()=>edit(false));
        // Рамка вокруг выбранной вещи.
        const frame=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1,1,1)),new T.LineBasicMaterial({color:0x37b26c,depthTest:false}));
        frame.renderOrder=6;frame.visible=false;frame.raycast=()=>{};group.add(frame);
        function choose(e){
            chosen=e;
            turnB.disabled=!e||e.how==='hang';sellB.disabled=!e;
            const back=e?Math.floor(e.paid/2):0;
            sellB.querySelector('b').innerHTML=back?'+'+back+'<img alt="" src="../ui/toys/coins.webp">':'';
            outline();
        }
        function outline(){
            frame.visible=!!chosen&&editing;if(!frame.visible)return;
            const s=chosen.size;frame.scale.set(s.x+.06,s.y+.06,s.z+.06);
            frame.position.set(chosen.x,chosen.obj.position.y+s.y/2,chosen.z);frame.rotation.y=chosen.r;
        }
        const image=id=>'icons/furniture/'+id+'.webp';
        function shelf(){
            const T0=(id,img,label)=>'<button type="button" role="tab" data-tab="'+id+'" aria-selected="'+(tab===id)+'" aria-label="'+label+'" title="'+label+'"><img alt="" src="'+img+'"></button>';
            tabs.innerHTML=(book.gifts.length?T0('gifts','icons/pics/gift.webp','Подарунки'):'')+groups.map(([g,id])=>T0(g,image(id),g)).join('')+
                T0('paper','icons/wallpaper/wp-flowers.webp','Шпалери')+T0('floor','icons/floors/floor-herringbone_parquet.webp','Підлога');
            const coins=earth.family.coins,look=book.look(key);
            let tiles;
            if(tab==='gifts')tiles=book.gifts.map(id=>({id:'g:'+id,img:image(id),label:shop.catalog.find(c=>c.id===id)?.name||''}));
            else if(tab==='paper')tiles=papers.map(p=>({id:'p:'+p,img:'icons/wallpaper/'+p.split('--')[0]+'.webp',label:decorWalls[p.split('--')[0]].name,price:FINISH,coins,selected:look.paper===p,tint:p.split('--')[1]}));
            else if(tab==='floor')tiles=floors.map(f=>({id:'l:'+f,img:'icons/floors/floor-'+f+'.webp',label:decorFloors[f].name,price:FINISH,coins,selected:look.floor===f}));
            else tiles=(shop.catalog||[]).filter(c=>(c.type||c.cat)===tab&&sold(c)).map(c=>({id:'f:'+c.id,img:image(c.id),label:c.name,price:shop.priceOf(c.id),coins}));
            wares.innerHTML=tiles.map(t=>Tile.html(t)).join('');
            tiles.forEach((t,i)=>{if(!t.tint)return;const pic=wares.children[i].querySelector('.ui-tile-pic');pic.style.background='#'+t.tint;pic.firstElementChild.style.mixBlendMode='multiply';});
        }
        tabs.onclick=e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;shelf();wares.scrollLeft=0;}};
        wares.onclick=e=>{
            const b=e.target.closest('.ui-tile');if(!b||busy)return;
            const [k,id]=[b.dataset.id.slice(0,1),b.dataset.id.slice(2)];
            if(b.dataset.state==='locked'){message('🪙',b);return;}
            if(k==='f')buy(id,shop.priceOf(id));
            else if(k==='g')buy(id,0,id);
            else{
                const part=k==='p'?'paper':'floor';
                if(book.look(key)[part]===id)return;
                if(!book.finish(key,part,id,FINISH).ok)return;
                const l=book.look(key);rooms.decorate(room,l.paper,l.floor);changed();shelf();
            }
        };
        async function buy(id,cost,gift=null){
            busy=true;
            try{
                await ready;   // сначала вся прежняя мебель: иначе новая встанет на её место
                if(disposed)return;
                const e=await add([id,0,0,0,cost]);if(!e)return;
                e.obj.visible=false;
                const h=heroBox(),near={x:h.x*.6,z:h.z*.6-.9};
                let spot=null;
                if(e.how==='hang'){for(let q=0;q<60&&!spot;q++){const a=q*2.4,k=Math.min(1,q/20);spot=FlatPlace.hang(plan,e.size,near.x+Math.sin(a)*plan.X*k,-plan.Z+.3+Math.max(0,Math.cos(a))*plan.Z*k);}}
                else if(!onFloor(e)){
                    // Телевизор — сразу на стол или тумбу, люстра — над серединой комнаты.
                    const base=e.how==='top'&&entries.filter(o=>onFloor(o)&&o.size.y>.35&&o.size.y<1.3&&!/bed|sofa|chair|stool/i.test(o.id)&&
                        !entries.some(t=>t!==e&&t.how==='top'&&Math.hypot(t.x-o.x,t.z-o.z)<.4))[0];
                    spot=base?{x:base.x,z:base.z,r:base.r}:{x:near.x,z:near.z,r:0};
                }else spot=FlatPlace.find(plan,[...others(e),h],e.size,near,e.how==='back');
                if(!spot){drop(e);message('🚫');return;}
                Object.assign(e,spot);
                const r=book.furnish(key,list(),cost,gift);
                if(!r.ok){drop(e);message('🪙');return;}
                e.obj.visible=true;pose(e);settle();choose(e);changed();shelf();
            }catch(err){console.warn('flat buy',err);message('🚫');}
            finally{busy=false;}
        }
        function turn(){
            const e=chosen;if(!e||e.how==='hang')return;
            // По четверти оборота; если рядом тесно, пробуем следующую.
            for(let k=1;k<4;k++){
                const r=e.r+k*Math.PI/2,box=FlatPlace.box(e.size,e.x,e.z,r);
                let spot=null;
                // Тут не повернуть — вещь отъезжает на ближайшее место, где есть простор.
                for(let i=0;i<80&&!spot;i++){
                    const a=i*2.4,q=.24*Math.sqrt(i),b={...box,x:e.x+Math.sin(a)*q,z:e.z+Math.cos(a)*q};
                    if(onFloor(e)?FlatPlace.free(plan,[...others(e),heroBox()],b):FlatPlace.inside(plan,b))spot=b;
                }
                if(!spot)continue;
                Object.assign(e,{x:spot.x,z:spot.z,r,turned:true});pose(e);settle();outline();store();return;
            }
        }
        function remove(){
            const e=chosen;if(!e||busy)return;
            const back=Math.floor(e.paid/2),rest=list(e);
            const r=e.paid?book.furnish(key,rest,-back):book.putBack(key,rest,e.id);
            if(!r.ok)return;
            drop(e);changed();shelf();
        }
        const store=()=>book.furnish(key,list());
        function edit(on){
            if(on===editing)return;
            if(on&&!room.mine())return;
            editing=on;bar.hidden=!on;document.body.classList.toggle('flat-editing',on);
            choose(null);if(on)shelf();
        }

        // ---------- палец ----------
        function touched(caster){
            let best=null,limit=Infinity;
            for(const e of entries){const h=caster.intersectObject(e.obj,true)[0];if(h&&h.distance<limit){limit=h.distance;best=e;}}
            return best;
        }
        function at(caster){
            floorPlane.constant=-room.y;
            return caster.ray.intersectPlane(floorPlane,ray)?plan.local(ray.x,ray.z):null;
        }
        function grab(caster){
            if(!editing)return false;
            const e=touched(caster);if(!e)return false;
            choose(e);
            const p=at(caster);
            held={e,dx:p&&e.how!=='hang'?e.x-p[0]:0,dz:p&&e.how!=='hang'?e.z-p[1]:0,moved:false};
            return true;
        }
        // За пальцем. Упёрлась — скользит вдоль препятствия.
        function move(e,x,z){
            const spot=aim(e,x,z)||aim(e,x,e.z)||aim(e,e.x,z);
            if(!spot)return false;
            Object.assign(e,{x:spot.x,z:spot.z,r:spot.r});pose(e);settle();outline();return true;
        }
        function dragTo(caster){
            if(!held)return;
            const p=at(caster);if(!p)return;
            held.e.turned=false;
            if(move(held.e,p[0]+held.dx,p[1]+held.dz))held.moved=true;
        }
        function release(){if(held?.moved)store();held=null;}
        function tap(caster){
            if(!editing)return false;
            const p=chosen&&at(caster);
            if(p&&Math.abs(p[0])<plan.X&&Math.abs(p[1])<plan.Z&&move(chosen,p[0],p[1]))store();
            return true;
        }
        function dispose(){disposed=true;edit(false);bar.remove();frame.geometry.dispose();frame.material.dispose();}
        return {ready,edit,grab,dragTo,release,tap,dispose,buy,turn,remove,choose,shelf,entries,get editing(){return editing;},get chosen(){return chosen;}};
    }
    return {create,groups,papers,floors,how,sold};
})();
