'use strict';
// Окно зверя: коснись зверя — видно, кто это, что он чувствует и чем занят.
// Можно угостить едой из рюкзака, погладить, приручить, дать имя,
// попросить ждать или идти за тобой. Мозг зверей — в wildlife.js.
function createAnimalCare({wildlife,earth,message,point,visit}){
    // угостить или погладить можно с 3 м плюс размер зверя (до лошади — около 4 м)
    const reach=a=>3+a.spec.body;
    const css=document.createElement('style');css.textContent=`
#animal-panel{position:fixed;left:12px;top:calc(env(safe-area-inset-top) + 72px);z-index:29;width:min(340px,calc(100vw - 24px));padding:12px 14px;border-radius:16px;background:#fbfaf5f5;border:1px solid #cfd6c6;box-shadow:0 6px 24px #0004;font:14px/1.35 system-ui;color:#24302a}
#animal-panel[hidden]{display:none}
#animal-panel h2{margin:0 0 4px;font-size:17px;display:flex;justify-content:space-between;align-items:center;gap:8px}
#animal-panel p{margin:2px 0}
#animal-panel .trust{height:9px;border-radius:9px;background:#e4e7dc;overflow:hidden;margin:6px 0 2px}
#animal-panel .trust i{display:block;height:100%;background:linear-gradient(90deg,#d58b3a,#3d7a52)}
#animal-panel small{color:#5d6a5f}
#animal-panel .skills{display:grid;grid-template-columns:auto 1fr;gap:3px 8px;align-items:center;margin:8px 0 2px;font-size:13px}
#animal-panel .skills i{height:7px;border-radius:7px;background:#e4e7dc;overflow:hidden}#animal-panel .skills b{display:block;height:100%;background:#3d7a52}
#animal-panel .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#animal-panel button{min-height:36px;padding:4px 11px;border-radius:999px;border:1px solid #cfd6c6;background:#eef1e8;color:#24302a;font:600 13px system-ui;white-space:nowrap}
#animal-panel button.ok{background:#3d7a52;color:#fff;border-color:#3d7a52}
#animal-panel button:disabled{opacity:.45}
#animal-panel input{min-height:34px;border-radius:10px;border:1px solid #cfd6c6;padding:0 8px;font:14px system-ui;flex:1;min-width:0}`;
    document.head.append(css);
    const panel=document.createElement('section');panel.id='animal-panel';panel.hidden=true;
    panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Зверь');document.body.append(panel);
    let chosen=null,hero={x:0,z:0},naming=false,clock=0;
    // Зверь сам пришёл за угощением или поел из кормушки рядом — сказать игроку.
    const kindIcon={horse:'🐴',deer:'🦌',stag:'🦌',fox:'🦊',husky:'🐺',wolf:'🐺',bear:'🐻'};
    let lastNotice=0;
    wildlife.onNotice?.((a,what,id)=>{
        const d=Math.hypot(a.x-hero.x,a.z-hero.z),t=Date.now();
        if(d>30||t-lastNotice<45000)return;lastNotice=t;
        const icon=kindIcon[a.type]||'🐾',name=wildlife.title(a);
        if(what==='beg')message(icon+' '+name+(a.kind.she?' пришла':' пришёл')+' к тебе за угощением! Коснись, чтобы угостить.');

    });
    const have=id=>earth.quantity(id);
    const label=id=>(typeof foodStock!=='undefined'&&foodStock[id]?.name)||id;
    function spend(id){
        if(have(id)<1)return false;
        if(typeof fishStock!=='undefined'&&Object.hasOwn(fishStock,id))earth.family.fishUsed[id]++;
        else earth.family.harvest[id]--;
        earth.touch();return true;
    }
    function open(a){chosen=a;naming=false;panel.hidden=false;render();}
    function close(){chosen=null;panel.hidden=true;}
    function render(){
        const a=chosen;if(!a)return;
        const max=a.kind.maxTrust||100,d=Math.hypot(a.x-hero.x,a.z-hero.z),close=d<=reach(a);
        const foods=Object.keys(a.kind.food).sort((p,q)=>a.kind.food[q]-a.kind.food[p]);
        const owned=foods.filter(id=>have(id)>0);
        const needs=wildlife.needs(a);
        let html=`<h2><span>${wildlife.title(a)}${a.name?' <small>('+(a.kind.tameName||a.kind.name).toLowerCase()+')</small>':''}</span><button type="button" data-care="close" aria-label="Закрыть">×</button></h2>
<p><small>🌲 Лесной зверь${a.tamed?', приручённый':''}</small></p>
<p><b>${wildlife.feeling(a)}</b>${wildlife.doing(a)?' · сейчас '+wildlife.doing(a):''}${needs.length?' · '+needs.join(', '):''}</p>
<div class="trust" title="Доверие"><i style="width:${Math.round(a.trust/max*100)}%"></i></div>
<small>Доверие ${Math.round(a.trust)} из ${max}.${a.tamed?'':' Любит: '+foods.slice(0,3).map(label).join(', ').toLowerCase()+'.'}</small>`;
        if(!a.tamed&&a.trust>=25)html+=`<p><small>🌾 Поставь кормушку (Предметы → Лесные звери) и положи туда еду — ${a.kind.she?'она':'он'} будет приходить поесть.</small></p>`;
        const memory=wildlife.memories(a);
        if(memory.length)html+=`<p><small>🧠 ${memory.join(', ')}.</small></p>`;
        if(a.tamed){
            const names={come:'Ко мне',stay:'Жди',trick:wildlife.trickName(a)};
            html+='<div class="skills">'+wildlife.commands.filter(c=>names[c]).map(c=>`<span>${names[c]}</span><i><b style="width:${Math.round(a.skills[c]*100)}%"></b></i>`).join('')+'</div><small>Чем чаще даёшь команду и угощаешь сразу после, тем лучше слушается.</small>';
        }
        if(!close&&!a.tamed)html+=`<p><small>Выбери угощение, чтобы подойти. Если стоять спокойно, зверь подойдёт сам. Бег пугает.</small></p>`;
        if(naming){
            html+=`<div class="row"><input data-care="name" maxlength="24" placeholder="Имя" value="${a.name}"><button type="button" class="ok" data-care="save-name">Готово</button></div>`;
        }else{
            html+='<div class="row">';
            for(const id of owned.slice(0,3))html+=`<button type="button" data-care="feed" data-food="${id}">Угостить: ${label(id).toLowerCase()} · ${have(id)}</button>`;
            if(!owned.length)html+=`<button type="button" disabled>Нет подходящей еды</button>`;
            html+=`<button type="button" data-care="pet" ${close?'':'disabled'}>Погладить</button>`;
            if(!a.tamed&&a.kind.tame&&a.trust>=100)html+=`<button type="button" class="ok" data-care="tame" ${close?'':'disabled'}>Приручить</button>`;
            if(a.tamed){
                html+=`<button type="button" class="ok" data-care="cmd" data-cmd="come">Ко мне</button>`;
                html+=a.stay?`<button type="button" data-care="follow">Идём со мной</button>`:`<button type="button" data-care="cmd" data-cmd="stay">Жди здесь</button>`;
                if(wildlife.trickName(a))html+=`<button type="button" data-care="cmd" data-cmd="trick">${wildlife.trickName(a)}</button>`;
                html+=`<button type="button" data-care="naming">${a.name?'Сменить имя':'Дать имя'}</button><button type="button" data-care="release">Отпустить</button>`;
            }
            html+='</div>';
        }
        if(panel.dataset.html!==html){panel.dataset.html=html;panel.innerHTML=html;if(naming)panel.querySelector('input')?.focus();}
    }
    panel.addEventListener('click',e=>{
        const b=e.target.closest('button[data-care]');if(!b||!chosen)return;
        const a=chosen,act=b.dataset.care;
        if(act==='close')return close();
        if(act==='feed'){
            const id=b.dataset.food;
            close();
            visit.start(a,.65+a.spec.body,()=>{
                if(!a.kind.food[id]||!spend(id))return message('Этой еды нет в рюкзаке.');
                message(wildlife.feed(a,id));
            },()=>!a.sleeping&&wildlife.animals.includes(a));
            return;
        }
        if(act==='pet')message(wildlife.pet(a));
        if(act==='tame')message(wildlife.tame(a,hero));
        if(act==='cmd')message(wildlife.command(a,b.dataset.cmd,hero));
        if(act==='follow')message(wildlife.stay(a,false));
        if(act==='release')message(wildlife.release(a));
        if(act==='naming')naming=true;
        if(act==='save-name'){wildlife.rename(a,panel.querySelector('input')?.value);naming=false;}
        render();
    });
    panel.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(e.key==='Enter'&&chosen&&naming){wildlife.rename(chosen,e.target.value);naming=false;render();}
    });
    // Касание: ищем зверя, ближайшего к лучу. point(a) даёт центр туловища {x,y,z,r}.
    const spot=new THREE.Vector3();
    function tap(ray,heroAt){
        hero=heroAt;
        let best=null,bestDistance=Infinity;
        for(const a of wildlife.animals){
            if(a.sleeping||!a.actor)continue;
            const p=point(a);if(!p)continue;
            spot.set(p.x,p.y,p.z);
            if(ray.ray.distanceSqToPoint(spot)>p.r*p.r)continue;
            const along=ray.ray.origin.distanceTo(spot);
            if(along<bestDistance){bestDistance=along;best=a;}
        }
        if(!best)return false;
        open(best);return true;
    }
    function update(dt,heroAt){
        hero=heroAt;
        if(!chosen)return;
        if(chosen.sleeping)return close();
        clock+=dt;if(clock>.4&&!naming){clock=0;render();}
    }
    return {tap,update,close,get open(){return chosen;}};
}
// Keep a single walking target. Spend food only at the hand-off in the reach animation.
function createAnimalVisit({position,walk,stop,current,free,prepare,message}){
    let job=null;
    function cancel(note){
        if(!job)return;
        if(current()===job.goal)stop();
        job=null;
        if(note)message(note);
    }
    function approach(){
        const p=position(),a=job.subject;
        const start=Math.atan2(p.x-a.x,p.z-a.z);
        for(const turn of [0,1,-1,2,-2,3,-3,4]){
            const angle=start+turn*Math.PI/4;
            const x=a.x+Math.sin(angle)*job.reach,z=a.z+Math.cos(angle)*job.reach;
            if(!free(x,z))continue;
            job.goal=walk(x,z);job.next=job.age+.45;return;
        }
        cancel('Здесь не подойти. Попробуй с другой стороны.');
    }
    function start(subject,reach,give,valid=()=>true){
        cancel();prepare();
        job={subject,reach,give,valid,age:0,pose:0,done:false,goal:null,next:0};
        message('Подхожу с угощением…');
    }
    function update(dt,interrupted){
        if(!job)return;
        const j=job,a=j.subject,p=position();
        if(interrupted||current()&&current()!==j.goal||!j.valid())return cancel();
        j.age+=dt;
        const dx=a.x-p.x,dz=a.z-p.z,d=Math.hypot(dx,dz);
        if(!j.done&&d>j.reach+.16){
            if(j.age>16||d>55)return cancel('Не получилось подойти. Еда осталась у тебя.');
            j.pose=0;
            if(j.age>=j.next&&(!current()||Math.hypot(j.goal.x-a.x,j.goal.z-a.z)>j.reach+.35))approach();
            return;
        }
        if(j.goal&&current()===j.goal)stop();
        j.pose+=dt;
        if(!j.done&&j.pose>=.65){j.done=true;j.give();}
        if(j.pose>=1.35){cancel();return;}
        return {yaw:Math.atan2(dx,dz)+Math.PI,phase:j.pose/1.35};
    }
    return {start,cancel,update,waiting:a=>job?.subject===a&&!job.done};
}
