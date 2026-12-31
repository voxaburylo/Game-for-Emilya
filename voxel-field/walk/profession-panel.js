'use strict';
// The head piece follows the animated rig without writing to the character editor.
function careerUniform(T,person){
    const bone=person.joints?.head;
    let current='',group,removeVest;
    return id=>{
        if(!bone||current===id)return;
        current=id;
        if(group){
            removeVest?.();
            bone.remove(group);
            group.children.forEach(o=>{o.geometry.dispose();o.material.dispose();});
            group=null;
        }
        if(!id)return;
        const before=new Set();person.body.traverse(o=>before.add(o));
        const child=(person.model==='elina'||person.model==='girl');
        group=new T.Group();
        const size=(child?person.height/1.2*1.19:person.height/1.76)/bone.getWorldScale(new T.Vector3()).x;
        group.scale.setScalar(size);
        group.position.set(0,(child?.145:.12)*size,(child?.024:.016)*size);
        function piece(geometry,color,y,z=0){
            const o=new T.Mesh(geometry,new T.MeshStandardMaterial({color,roughness:.78}));
            o.position.set(0,y,z);group.add(o);
            return o;
        }
        const color={farmer:0xe7b452,builder:0xffb520,driver:0x33519d,doctor:0x38b9b2,cook:0xfffdf2}[id];
        const crown=piece(new T.SphereGeometry(.122,20,10,0,Math.PI*2,0,Math.PI/2),color,0);
        crown.scale.set(.96,.78,1.09);
        const band=piece(new T.CylinderGeometry(.117,.119,.035,24),id==='farmer'?0xa4572a:color,-.009);
        band.scale.z=1.11;
        if(id==='cook'){
            piece(new T.CylinderGeometry(.141,.112,.095,20),color,.061);
            piece(new T.SphereGeometry(.152,20,9),color,.108).scale.y=.51;
        }else if(id==='doctor'){
            piece(new T.BoxGeometry(.055,.051,.008),0xffffff,.007,.133);
            for(const [x,y] of [[.014,.04],[.04,.014]])piece(new T.BoxGeometry(x,y,.008),0xef5555,.007,.139);
        }else{
            const brim=id==='farmer'?.225:id==='builder'?.14:.105;
            piece(new T.CylinderGeometry(brim,brim,.012,28),color,-.021,id==='driver'?.093:0).scale.z=id==='driver'?.91:1.12;
        }
        bone.add(group);
        removeVest=careerVest(T,person,id);
        // Шапка и жилет — новые вещи со своими программами для видеокарты. Пока они
        // готовятся (gpu-warm.js), их не видно: иначе кадр, где горожанин надел
        // жилет, замирал на 0,08–0,09 с на каждую часть (ПК пользователя 19.12).
        const prepare=globalThis.prepareForScreen;
        if(typeof prepare!=='function')return;
        const fresh=[];person.body.traverse(o=>{if(!before.has(o)&&o.visible){o.visible=false;fresh.push(o);}});
        const mine=group;
        Promise.resolve(prepare(person.body)).catch(()=>{}).then(()=>{
            if(group!==mine)return;
            for(const o of fresh)o.visible=true;
        });
    };
}

// Illustrated shift cards use the same colours and headwear as the 3D player.
function tradePortrait(id){
    const [,,color]=Professions.roles[id];
    const hat={
        farmer:'<path fill="#f5bf4a" d="M15 30Q18 4 36 5T57 30"/><rect x="7" y="22" width="58" height="9" rx="5" fill="#e79c36"/><path stroke="#aa492e" stroke-width="5" d="M18 20H54"/>',
        builder:'<path fill="#ffba28" d="M14 28Q15 5 36 5T58 28"/><path stroke="#e98618" stroke-linecap="round" stroke-width="6" d="M36 6V18M13 26H59"/>',
        driver:'<path fill="#254f94" d="M14 28Q15 5 36 5T58 28"/><rect x="25" y="23" width="39" height="7" rx="4" fill="#739be2"/>',
        doctor:'<rect x="15" y="8" width="42" height="20" rx="7" fill="#47bbad"/><path stroke="white" stroke-width="4" d="M36 12V24M30 18H42"/>',
        cook:'<path fill="white" d="M16 27L16 19Q3 7 20 6Q26 8 28 5Q36-4 44 5Q47 8 52 6Q69 7 56 19L56 27Z"/>'
    };
    return '<svg viewBox="0 0 72 74" aria-hidden="true"><rect x="1" y="3" width="70" height="70" rx="21" fill="'+color+'" opacity=".16"/>'+
        '<path fill="'+color+'" d="M9 73Q10 51 36 51T63 73Z"/><path fill="#fff" opacity=".8" d="M21 54L28 53L31 64H41L44 53L51 54L49 73H23Z"/>'+
        '<rect x="14" y="13" width="44" height="40" rx="17" fill="#4a3028"/><rect x="18" y="19" width="36" height="38" rx="16" fill="'+(id==='driver'||id==='cook'?'#ca825a':'#ffc48b')+'"/>'+
        '<path stroke="#412a28" stroke-width="4" stroke-linecap="round" d="M28 36v2M44 36v2"/><path d="M31 45Q36 50 41 45" stroke="#943e32" stroke-width="2.4" fill="none" stroke-linecap="round"/>'+hat[id]+'</svg>';
}

function workVehicle(id,tractor){
    const machine=id==='farmer'?'tractor':'tipper';
    const fleet=tractor.state;
    const loader=machine==='tipper'&&fleet.jcb?.owned;
    const picture=machine==='tractor'?'tractor':'jcb';
    return {owned:!!fleet[machine]?.owned,spot:loader?fleet.jcb:tractor.rules.dealer,
        picture:'icons/machines/'+picture+'.webp',
        label:loader?'Викликати самоскид з екскаватора':machine==='tractor'?'Купити трактор':'Купити екскаватор для самоскида'};
}
// Дети не читают: картинка дела — крупно, цена или оплата — монеткой, слова — мелко снизу.
const tradePicture=/^((?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D)+)\s*(.*)$/u;
function tradeLabel(label){
    label=(globalThis.ukTr||String)(label);   // переводим целиком: в словаре подпись лежит вместе со значком
    // «Аренда · 🪵 Дрова…» — значок стоит в середине: он всё равно главный.
    label=label.replace(/^([^·₵]+ · )((?:\p{Extended_Pictographic}|\uFE0F|\u200D)+) /u,'$2 $1');
    const [,picture='',rest]=label.match(tradePicture)||[,'',label];
    const words=[],coins=[];
    for(const part of rest.split(' · ')){
        const sum=part.match(/^([+−]?)₵ (\d+)/);
        if(sum)coins.push('<b class="tr-coin'+(sum[1]==='+'?' plus':'')+'"><img src="../ui/toys/coins.webp" alt="">'+sum[1]+sum[2]+'</b>');
        else words.push(part);
    }
    return (picture?'<span class="tr-pic" aria-hidden="true">'+picture+'</span>':'')+'<span class="tr-word">'+words.join(' · ')+'</span>'+coins.join('');
}
// Нужный предмет в подсказке («найди 🪵») виден крупно и без слов.
const tradeHint=text=>text.replace(/(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D)+/gu,m=>'<span class="tr-need">'+m+'</span>');
function createProfessionPanel({earth,city,tractor,services,person,stop,message,guide}){
    const game=Professions.create(earth),wear=careerUniform(THREE,person);
    const menu=document.querySelector('#life-menu'),launch=document.querySelector('#menu-professions');
    const box=document.createElement('dialog');
    box.id='trade-panel';box.setAttribute('aria-labelledby','trade-name');
    document.body.append(box);
    let id='',tab='',timer,current,driving=null;
    // Одна «Работа» (21.12): подработка в саду (кнопку ведёт life-hud.js) переехала сюда
    // из окна задач — первой карточкой в списке профессий. Пока окно рисуется заново,
    // карточка ждёт в скрытой «стоянке», чтобы life-hud всегда находил её кнопки по id.
    const gardenJob=document.querySelector('.garden-job');
    const park=document.createElement('div');park.hidden=true;document.body.append(park);
    if(gardenJob){
        park.append(gardenJob);
        const pic=document.createElement('img');pic.src='icons/garden/dug.webp';pic.alt='';pic.className='tr-garden-pic';
        gardenJob.querySelector('h3')?.prepend(pic);
        gardenJob.addEventListener('click',e=>{
            if(e.target.id!=='garden-job-action')return;
            // Заказ взят — закрываем окно, чтобы сразу копать у дома.
            setTimeout(()=>{if(earth.family.workStart!=null&&box.open)close();},400);
        });
    }
    const role=key=>Professions.roles[key];
    const button=(key,label,style='',disabled=false)=>'<button type="button" class="'+style+'" data-step="'+key+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
    function open(key=''){
        stop();menu.open=false;
        id=key;tab='';draw();
        if(!box.open)box.showModal();
    }
    launch.onclick=()=>open();
    const board=city.board?.querySelector('.cb-body');
    if(board){
        const row=document.createElement('div');row.className='cb-job';row.id='trade-row';
        row.innerHTML='<b>💼</b><span>Профессии<small>Пять специальностей</small></span>'+button('start','Выбрать');
        row.querySelector('button').onclick=()=>{city.board.close();open();};
        board.querySelector('.cb-services')?.prepend(row);
        const old=board.querySelector('[data-job="cafe"]');
        if(old)old.remove();
    }
    function close(){box.close();stop();}
    box.onclose=()=>{clearInterval(timer);stop();};
    const dots=l=>'<span class="tr-level" aria-label="Уровень '+l+' из 10">'+Array.from({length:10},(_,i)=>'<i class="'+(i<l?'earned':'')+'"></i>').join('')+'</span>';
    // Полоска до следующего уровня: видно без чтения, что каждый заказ приближает.
    const climb=r=>{const c=Professions.climb(r);return c?'<progress class="tr-climb" max="'+c.need+'" value="'+c.have+'" aria-label="До следующего уровня · '+c.have+' из '+c.need+'" style="display:block;width:100%;height:10px;accent-color:#2f8056"></progress>':'';};
    function list(s){
        return '<div class="tr-intro">Выбери профессию. Можно прервать смену и вернуться к ней позже.</div>'+
            Object.keys(Professions.roles).map(key=>{
                const r=s[key],l=Professions.level(r);
                return button(key,tradePortrait(key)+'<span><strong>'+role(key)[0]+'</strong><small>'+
                    (r.job?'Продолжить · '+Professions.orders[key][r.job.kind]:role(key)[4])+'</small>'+dots(l)+'</span><b>'+l+'</b>','tr-role');
            }).join('');
    }
    function workplace(v){
        const [,emoji,,hat,tools,abilities]=v.role;
        let html='<div class="tr-profile">'+tradePortrait(id)+'<div><strong>Уровень '+v.l+' из 10</strong>'+dots(v.l)+climb(v.r)+'<small>'+tools+'</small></div>'+button('levels',tab==='levels'?tradeLabel('🧰 К смене'):tradeLabel('⭐ Навыки'),'tr-soft tr-tile')+'</div>';
        if(tab==='levels'){
            html+='<div class="tr-work">'+button('wear',(v.active?'Снять форму':'Надеть форму')+' · '+hat,'tr-main')+
                '<ol>'+abilities.map((word,n)=>'<li class="'+(n<v.l?'tr-unlocked':'')+'">'+word+(n<v.l?' ✓':'')+'</li>').join('')+'</ol><small>Завершено заказов · '+v.r.done+'. С каждым уровнем до следующего нужно больше заказов.</small></div>';
            return html;
        }
        if(tab==='leave')return html+'<h3>Отменить заказ?</h3><p>Потраченные материалы и монеты не вернутся. Чтобы сделать паузу, просто закрой окно.</p>'+'<div class="tr-actions">'+button('continue',tradeLabel('▶️ Продолжить'),'tr-main tr-tile')+button('confirm',tradeLabel('🗑️ Отменить заказ'),'tr-tile')+'</div>';
        const j=v.r.job;
        html+='<section class="tr-work"><div class="tr-stats">'+v.stats.map(x=>'<span>'+x+'</span>').join('')+'</div>';
        html+='<h3>'+(v.patient||emoji)+' '+v.title+'</h3><p>'+tradeHint(v.hint)+'</p>';
        if(id==='cook'&&v.r.stars||id==='builder'&&['wall','roof','inspect'].includes(v.stage)){
            html+=tradeBuilding(v);
        }
        if(v.grid){
            html+='<div class="tr-grid tr-'+v.scene+'" style="--cols:'+v.cols+'">'+v.grid.map((c,i)=>
                '<button type="button" data-step="cell'+i+'" class="'+c.style+'" aria-label="'+(c.marker||'Участок')+' · '+(i+1)+'" '+(c.tap?'':'disabled')+'>'+c.marker+'</button>').join('')+'</div>';
        }
        if(v.countdown&&Date.now()<v.countdown)html+='<div class="tr-time"></div>';
        if(v.meter)html+='<div class="tr-heat"><i></i></div><div class="tr-time"></div>';
        if(v.grid&&v.scene==='road')html+='<small>Можно вернуться по своим следам. Заправка и ремонт доступны в пути.</small>';
        html+='<div class="tr-actions'+(v.buttons.length>1?' tr-many':'')+'">'+v.buttons.map(b=>button(b.key,tradeLabel(b.label),(b.key==='finish'||v.buttons.length===1?'tr-main ':'')+'tr-tile',b.disabled)).join('')+'</div>';
        if(v.stage==='plough'||id==='driver'&&v.stage==='road'&&destination(j)){
            const vehicle=workVehicle(id,tractor);
            const label=vehicle.owned?(id==='farmer'?'🚜 Зорати своїм трактором':'🚛 Доставити самоскидом'):
                '🔒 '+(id==='driver'?'🚛 → ':'')+'<img src="'+vehicle.picture+'" width="48" height="40" style="vertical-align:middle;object-fit:contain" alt=""> → '+vehicle.label;
            html+=button('outside',label,'tr-soft');
        }
        if(id==='doctor'&&v.stage==='receive'&&j.field&&!services.busy)html+=button('crew','🚑 Встретить бригаду в мире','tr-soft');
        if(j)html+=button('leave','🗑️ Отменить заказ','tr-link');
        if(!j)html+='<small>С каждым новым уровнем открывается новая способность.</small>';
        return html+'</section>';
    }
    function draw(note=''){
        clearInterval(timer);
        const s=game.state;wear(s.uniform);
        current=id?game.view(id):null;
        const prev=box.scrollTop;
        if(gardenJob)park.append(gardenJob);
        box.style.setProperty('--trade',id?role(id)[2]:'#246148');
        box.innerHTML='<header>'+(id?button('back','‹','tr-round'):'')+'<h2 id="trade-name">'+(id?role(id)[0]:'Профессии')+'</h2>'+
            '<b>₵ '+earth.family.coins+'</b>'+button('close','×','tr-round')+'</header><div class="tr-body"><div role="status"></div>'+
            (id?workplace(current):list(s))+'</div>';
        box.querySelector('[data-step="close"]').setAttribute('aria-label','Закрыть профессии');
        box.querySelector('[data-step="back"]')?.setAttribute('aria-label','Назад');
        box.querySelector('[role=status]').textContent=note;
        if(gardenJob&&!id)box.querySelector('.tr-intro')?.after(gardenJob);
        box.scrollTop=note?0:prev;
        const counter=box.querySelector('.tr-time');
        if(counter){
            const tick=()=>{
                const m=current.meter;
                if(!m){
                    const left=Math.ceil((current.countdown-Date.now())/1000);
                    if(left<=0)return draw();
                    counter.textContent='🌱 До урожая '+left+' с';
                }else{
                    const t=Date.now()-m.time;
                    const heat=box.querySelector('.tr-heat');
                    heat.style.setProperty('--start',100*m.warm/(m.end+1000)+'%');
                    heat.style.setProperty('--end',100*m.end/(m.end+1000)+'%');
                    heat.firstChild.style.left=Math.max(0,Math.min(99,100*t/(m.end+1000)))+'%';
                    counter.textContent=t<m.warm?'Греется…':t<=m.end?'Снимай сейчас! +₵ 4':'Блюдо готово';
                    if(t>m.end)clearInterval(timer);
                }
            };
            timer=setInterval(tick,100);tick();
        }
    }
    function act(key){
        if(key==='close')return close();
        if(!id){open(key);box.scrollTop=0;return;}
        if(key==='back'){
            if(tab)tab='';
            else id='';
        }else if(key==='levels')tab=tab?'':'levels';
        else if(key==='leave')tab='leave';
        else if(key==='continue')tab='';
        else if(key==='outside')return roadWork();
        else if(key==='crew'){
            if(services.call('ambulance',person.body.position,done=>{
                message('Бригада на месте. Продолжай приём в меню профессий.');
                done();
            }))close();
            return;
        }else{
            if(driving?.id===id&&key!=='wear')driving=null;
            const result=current.run(key==='confirm'?'leave':key);
            if(key==='confirm')tab='';
            if(key==='finish'&&!result.error)person.react?.('smile');
            const before=current.stage;
            draw(result.error||result.reply);
            if(before!==current.stage)box.scrollTop=0;
            return;
        }
        draw();box.scrollTop=0;
    }
    box.onclick=e=>{
        const b=e.target.closest('button[data-step]');
        if(b&&!b.disabled)act(b.dataset.step);
    };
    window.addEventListener('keydown',e=>{
        if(!box.open||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d',' '].includes(e.key))return;
        e.stopImmediatePropagation();
        if(tab||!current?.grid)return;
        const dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-current.cols,ArrowDown:current.cols}[e.key];
        if(!dir||!['plough','road'].includes(current.stage))return;
        e.preventDefault();
        const n=current.r.job.pos+dir;
        if(!e.repeat&&current.grid[n]?.tap)act('cell'+n);
    },true);
    function destination(j){
        return city.doors?.find(d=>d.b.s===(j.kind===0?'cafe':'shop'));
    }
    function roadWork(){
        const vehicle=workVehicle(id,tractor);
        if(!vehicle.owned){
            close();guide(vehicle.spot,vehicle.picture,3);
            message(vehicle.label);return;
        }
        const j=current.r.job;
        driving={id,remaining:id==='farmer'?3:14,from:null};
        close();
        message(id==='farmer'?'Сядь в трактор. Каждые 3 метра вспахивают одну клетку рабочего поля.':
            'Сядь в самосвал и доставь груз к зданию «'+destination(j).b.name+'».');
    }
    function update(dt){
        if(!driving||box.open)return;
        const a=driving,farm=a.id==='farmer';
        if(!tractor.driving||tractor.machine!==(farm?'tractor':'tipper')){
            a.from=null;return;
        }
        const pos=tractor.state[tractor.machine];
        const delta=a.from?Math.hypot(pos.x-a.from.x,pos.z-a.from.z):0;
        a.from={x:pos.x,z:pos.z};
        if(delta>Math.max(2,dt*30)||!delta)return;
        a.remaining-=delta;
        if(a.remaining>0)return;
        const j=game.state[a.id].job;
        if(j?.stage!==(farm?'plough':'road')){driving=null;return;}
        if(farm){
            const v=game.view(a.id);
            const result=v.run('tractor');
            if(result.error){driving=null;message('Заверши вспашку в меню профессий.');return;}
            if(game.state.farmer.job.stage==='seed'){driving=null;message('Поле вспахано! Открой профессию фермера для посева.');}
            a.remaining=3;
        }else{
            const d=destination(j);
            if(!d){driving=null;return;}
            const distance=Math.hypot(d.x-pos.x,d.z-pos.z);
            const result=game.view(a.id,distance<14?'arrived':'travel').run('drive');
            if(result.error){driving=null;message('Проверь топливо и износ в меню профессий.');return;}
            if(distance<14){driving=null;message('На месте! Разгрузи машину в меню профессий.');}
            else message(d.b.name+' · '+Math.round(distance)+' м');
            a.remaining=14;
        }
    }
    wear(game.uniform);
    return {update,get uniform(){return game.uniform;}};
}
// A removable work vest follows the same bones, morphs and folds as the clothes.
// Sample in bind space so changing clothes during a turn cannot bake in the pose.
function careerVest(T,person,id){
    const pieces=[],sources=[];
    const [cloth,trim]={
        farmer:[0x367956,0xf4c550],builder:[0xe77522,0xfff09b],
        doctor:[0xeaf5fa,0x13a796],cook:[0xfff7e5,0xa33a46],driver:[0x395489,0xd8ebff]
    }[id];
    // A continuous pattern in bind coordinates cuts clean seams through
    // triangles of any size. Keep a transparent margin on all four sides.
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const c=canvas.getContext('2d'),hex=n=>'#'+n.toString(16).padStart(6,'0');
    c.fillStyle=hex(cloth);c.fillRect(11,82,234,146);
    c.fillStyle=hex(trim);
    for(const x of [63,170])c.fillRect(x,8,23,95);
    c.fillRect(11,79,234,9);c.fillRect(11,207,234,13);
    if(id==='builder'||id==='driver')c.fillRect(11,156,234,15);
    c.fillStyle='rgba(0,0,0,.18)';c.fillRect(70,97,52,48);
    c.fillStyle=hex(trim);c.fillRect(70,97,52,7);
    c.strokeStyle='#fff9';c.lineWidth=2;c.setLineDash([5,3]);
    c.strokeRect(73,100,46,42);
    if(id==='doctor'){
        c.fillStyle='#d84c42';c.fillRect(151,100,12,38);c.fillRect(138,113,38,12);
    }else{
        c.fillStyle=hex(trim);c.fillRect(138,106,41,7);c.fillRect(138,120,29,6);
    }
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    const fabric=new T.MeshLambertMaterial({map:texture,alphaTest:.5,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
    person.body.traverseVisible(o=>{if(o.isSkinnedMesh&&o.skeleton.bones.includes(person.joints.chest))sources.push(o);});
    for(const skin of sources){
        const b=skin.skeleton,geo=skin.geometry,{position:p,normal,skinIndex,skinWeight}=geo.attributes;
        if(!p||!normal||!skinIndex||!skinWeight)continue;
        const bind=skin.bindMatrix.clone().invert();
        function rest(joint){
            const m=b.boneInverses[b.bones.indexOf(joint)];
            return m&&new T.Vector3().setFromMatrixPosition(m.clone().invert()).applyMatrix4(bind);
        }
        const hip=rest(person.joints.hips),neck=rest(person.joints.neck),arm=rest(person.joints.upperarmr);
        if(!hip||!neck||!arm||neck.y<=hip.y)continue;
        const width=Math.abs(arm.x-hip.x),h=neck.y-hip.y;
        const use=new Uint8Array(p.count);
        const index=geo.index,indices=[];
        for(let i=0;i<p.count;i++){
            const u=Math.abs(p.getX(i)-hip.x)/width,v=(p.getY(i)-hip.y)/h;
            if(v<-.16||v>1.13||u>1.38)continue;
            let weight=0;
            for(let n=0;n<4;n++){
                const name=b.bones[skinIndex.getComponent(i,n)]?.name;
                if(name==='spine'||name==='chest'||name==='hips'||name==='neck')weight+=skinWeight.getComponent(i,n);
            }
            if(weight>.35)use[i]=1;
        }
        for(let i=0;i<(index?.count??p.count);i+=3){
            const a=index?index.getX(i):i,c=index?index.getX(i+1):i+1,d=index?index.getX(i+2):i+2;
            if(use[a]&&use[c]&&use[d])indices.push(a,c,d);
        }
        if(indices.length<90)continue;
        const g=new T.BufferGeometry(),pos=p.clone(),uv=new Float32Array(2*p.count);
        for(let i=0;i<p.count;i++)if(use[i]){
            const u=Math.abs(p.getX(i)-hip.x)/width,v=(p.getY(i)-hip.y)/h;
            uv[i*2]=.5+Math.sign(p.getX(i)-hip.x)*u*.51;
            uv[i*2+1]=v;
            const gap=.008*h;
            pos.setXYZ(i,p.getX(i)+normal.getX(i)*gap,p.getY(i)+normal.getY(i)*gap,p.getZ(i)+normal.getZ(i)*gap);
        }
        g.setIndex(indices);
        g.setAttribute('position',pos);g.setAttribute('normal',normal.clone());
        g.setAttribute('skinIndex',skinIndex.clone());g.setAttribute('skinWeight',skinWeight.clone());
        g.setAttribute('uv',new T.BufferAttribute(uv,2));
        if(geo.morphAttributes.position){
            // Те же вершины — те же формы: копия занимала бы память второй раз.
            g.morphAttributes.position=geo.morphAttributes.position;
            g.morphTargetsRelative=geo.morphTargetsRelative;
        }
        const vest=new T.SkinnedMesh(g,fabric);
        vest.bind(skin.skeleton,skin.bindMatrix);vest.frustumCulled=false;
        vest.morphTargetInfluences=skin.morphTargetInfluences;
        vest.name='work-vest';skin.add(vest);pieces.push(vest);
    }
    return ()=>{
        pieces.forEach(o=>{o.removeFromParent();o.geometry.dispose();});
        texture.dispose();fabric.dispose();
    };
}

// The site preview follows the three building plans and restaurant upgrades.
function tradeBuilding(v){
    const cafe=v.id==='cook',stars=v.r.stars,plan=v.r.job?.kind||0;
    const roof=cafe||v.stage==='inspect',walls=cafe||v.stage!=='wall';
    const tint=cafe?'#923d4b':['#3c7565','#476488','#a25734'][plan];
    const roofShape=plan===1&&!cafe?'M97 32L105 9H239L248 32Z':'M88 32L119 8H220L251 32Z';
    let image='<svg aria-hidden="true" viewBox="0 0 340 100" style="border-radius:16px;margin-bottom:10px"><rect width="340" height="100" fill="#c2e3e6"/>'+
        '<circle cx="289" cy="22" r="14" fill="#fff3b3"/><path fill="#8abca2" d="M0 55Q60 -10 161 50T340 44V85H0Z"/>'+
        '<path fill="#9fbe70" d="M0 57L340 62V100H0Z"/><path fill="#f3d4a2" d="M161 74L179 74L213 100H139Z"/>';
    for(const x of [26,60,287,323])image+='<g transform="translate('+x+' 26)"><rect x="-3" y="15" width="6" height="32" fill="#94643d"/><ellipse cy="10" rx="16" ry="24" fill="#458460"/></g>';
    image+='<rect x="99" y="68" width="143" height="10" fill="#857665"/>';
    if(walls){
        image+='<rect x="102" y="30" width="137" height="43" fill="#fff1c8"/><rect x="157" y="41" width="26" height="32" rx="3" fill="'+tint+'"/><circle cx="177" cy="60" r="2" fill="#ffde89"/>';
        for(const x of [114,194])image+='<g transform="translate('+x+' 42)"><rect width="32" height="22" fill="#6c979d" stroke="white" stroke-width="3"/><path d="M16 0V22M0 10H32" stroke="white" stroke-width="2"/></g>';
    }
    if(roof)image+='<path d="'+roofShape+'" fill="'+tint+'"/><rect x="89" y="30" width="162" height="5" rx="2" fill="#503e37"/>';
    if(cafe){
        for(let x=98;x<242;x+=12)image+='<rect x="'+x+'" y="30" width="12" height="10" rx="3" fill="'+(x%24===2?'#eb8060':'#fff6ea')+'"/>';
        image+='<text x="170" y="24" text-anchor="middle" font-size="13" fill="white">Ресторан</text>';
        for(const x of stars===1?[71]:[71,267]){
            image+='<path d="M'+x+' 71v18" stroke="#71462f" stroke-width="5"/><ellipse cx="'+x+'" cy="72" rx="23" ry="7" fill="#fff9e6"/>';
            if(stars===3)image+='<path d="M'+x+' 72V45" stroke="white" stroke-width="2"/><path d="M'+(x-31)+' 48q31 -32 62 0Z" fill="#d65f45"/>';
        }
    }
    return image+'</svg>';
}
