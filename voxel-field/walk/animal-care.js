'use strict';
// Окно зверя: коснись зверя — видно, кто это, что он чувствует и чем занят.
// Можно угостить едой из рюкзака, погладить, приручить, дать имя,
// попросить ждать или идти за тобой. Мозг зверей — в wildlife.js.
// One route and one contact instant shared by pets and wildlife. The animal
// can move or flee while we approach. Nothing is taken from inventory until
// the hand is actually at the target.
function createCompanionInteraction({person,acts,collision,message}){
    const v=(x,y,z)=>new THREE.Vector3(x,y,z),smooth=THREE.MathUtils.smoothstep;
    return function approach({animal,food,kind,radius,height,available,accept,wait,bowl=false,contact}){
        const clear=(at,to)=>!collision||(bowl&&collision.clearInteraction?
            collision.free(at.x,at.z)&&collision.clearInteraction(at.x,at.z,to.x,to.z,[to]):
            collision.clearReach(at.x,at.z,to.x,to.z));
        if(!person?.grip||!acts||acts.resting||!available())return false;
        const {body}=person,p=body.position,{x,z}=animal;
        const scale=person.height/1.76;
        const direction=Math.atan2(p.x-x,p.z-z);
        // Leave space for the head in a deep crouch. A resident reaching
        // higher from a standing pose can step closer without leaning in.
        const level=height/person.height;
        const extra=.115*smooth(level,.08,.22)*(1-.66*smooth(level,.33,.48));
        const d=radius+(bowl?Math.max(.42,.42*scale):(.405+extra+(contact?.068:0))*scale);
        let spot;
        for(const n of [0,1,-1,2,-2,3,-3,4]){
            const yaw=direction+n*Math.PI/4;
            const at={x:x+d*Math.sin(yaw)-.105*scale*Math.cos(yaw),
                z:z+d*Math.cos(yaw)+.105*scale*Math.sin(yaw),yaw,pose:'stand'};
            if(clear(at,animal)){spot=at;break;}
        }
        if(!spot){message('Нет свободного места рядом.');return false;}
        const feeding=kind==='feed';
        const target=v(),palm=v(),pole=v(),delta=v(),out=v(Math.sin(spot.yaw),0,Math.cos(spot.yaw));
        function pose(actor,act,dt){
            const t=act.t,depart=act.leaving;
            if(!act.checked){
                if(!clear(p,animal)){acts.cancel();return false;}
                act.checked=true;
            }
            const facing=smooth(t,0,.37);
            const angle=spot.yaw-act.from.yaw;
            body.rotation.y=act.from.yaw+Math.atan2(Math.sin(angle),Math.cos(angle))*facing;
            // The height of the animal determines how far to crouch. Use the
            // original harvest clip so that both feet stay on the ground.
            const y=(animal.y??p.y)+height;
            const amount=depart?act.k:smooth(t,.14,.78);
            const bend=smooth((y-p.y)/person.height,.11,.69);
            const crouch=THREE.MathUtils.lerp(bowl?.445:.39,.045,bend)*amount;
            actor.play('harvest',24,dt,crouch,true);
            // Корм держим чуть выше ладони, у самого рта. После передачи
            // не тянемся за зверем, когда тот садится или начинает трюк.
            const follow=!act.accepted||kind==='pet';
            const tracked=follow&&contact?.(target);
            if(follow&&!tracked)target.set(animal.x,y,animal.z).addScaledVector(out,radius);
            if(tracked&&feeding){
                target.addScaledVector(out,.034);
                target.y-=.026;
            }
            if(follow&&!feeding)target.addScaledVector(out,(tracked?.033:.07)*Math.sin(10*t));
            const withdraw=act.accepted&&kind!=='pet'?1-smooth(t,act.acceptedAt+.055,act.seconds):1;
            const reach=(depart?smooth(act.k,0,1):smooth(t,.24,.87))*withdraw;
            aimWorkHead(actor,target,amount);
            const hand=actor.grip.r;
            hand.relax(feeding?.38:.1,reach);
            hand.point(palm);
            const bones=actor.joints;
            fitLimb(bones.upperarmr,bones.lowerarmr,bones.handr,
                delta.subVectors(target,palm).multiplyScalar(reach),pole.set(.45,-1,.15).applyQuaternion(body.quaternion));
            hand.point(palm);
            if(feeding&&!act.accepted){
                if(!act.propObj){
                    const treat=act.propObj=new THREE.Mesh(new THREE.SphereGeometry(.05,9,6),new THREE.MeshStandardMaterial());
                    treat.material.color.set(food==='egg'?0xffefc4:food==='apple'?0xcd463c:food==='carrot'?0xf58c22:0xc68147);
                    body.parent.add(treat);
                }
                const treat=act.propObj;
                treat.scale.setScalar(reach);
                treat.position.copy(palm);treat.position.y+=.026;
            }
            if(!depart&&!act.accepted&&t>=.96&&palm.distanceTo(target)<(tracked?.045:.11)){
                if(!clear(p,animal)){acts.cancel();return false;}
                act.accepted=true;act.acceptedAt=t;
                if(act.propObj)act.propObj.visible=false;
                accept();
            }
            if(!depart&&!act.accepted&&t>1.3){
                message('Не получается дотянуться.');
                acts.cancel();return false;
            }
            return true;
        }
        function valid(){
            return available()&&Math.hypot(animal.x-x,animal.z-z)<.12;
        }
        acts.perform(kind,{approach:spot,spot,seconds:feeding?1.42:1.86,pose,valid});
        wait?.(()=>acts.interaction===pose);
        return true;
    };
}

function createAnimalCare({wildlife,earth,message,point,person,acts,collision}){
    const approach=createCompanionInteraction({person,acts,collision,message});
    // Область выбора действия. Само действие требует подойти вплотную.
    const reach=a=>3+a.spec.body;
    const css=document.createElement('style');css.textContent=`
#animal-panel{position:fixed;left:12px;top:calc(env(safe-area-inset-top) + 72px);z-index:29;width:min(340px,calc(100vw - 24px));padding:12px 14px;border-radius:16px;background:#fbfaf5f5;border:1px solid #cfd6c6;box-shadow:0 6px 24px #0004;font:14px/1.35 system-ui;color:#24302a}
#animal-panel[hidden]{display:none}
#animal-panel h2{margin:0 0 4px;font-size:17px;display:flex;justify-content:space-between;align-items:center;gap:8px}
#animal-panel p{margin:2px 0}
#animal-panel .trust{height:9px;border-radius:9px;background:#e4e7dc;overflow:hidden;margin:6px 0 2px}
#animal-panel .trust i{display:block;height:100%;background:linear-gradient(90deg,#d58b3a,#3d7a52)}
#animal-panel small{color:#5d6a5f}
#animal-panel .mind{display:flex;align-items:center;gap:6px}#animal-panel .mind img{width:26px;height:26px}
#animal-panel .sum b{font-size:19px;color:#5d6a5f}
#animal-panel .pics .learned{width:78%;height:5px;border-radius:5px;background:#e4e7dc;overflow:hidden}#animal-panel .pics .learned b{display:block;height:100%;background:#3d7a52}#animal-panel .pics .ok .learned{background:#ffffff40}#animal-panel .pics .ok .learned b{background:#ffd873}
#animal-panel .likes img[src*=furniture]{border-radius:8px}
/* Телефон на боку: все кнопки видны сразу, без прокрутки. */
@media(orientation:landscape) and (max-height:480px){html body #animal-panel{width:min(440px,calc(100vw - 170px));max-height:calc(100dvh - 82px)!important;padding:7px 12px 9px}
#animal-panel h2 [data-care]{width:34px;min-width:34px;height:34px;min-height:34px;padding:0}#animal-panel .mind{display:none}#animal-panel .trustline .trust{margin:2px 0}
html body #animal-panel .pics{gap:5px;margin-top:4px}html body #animal-panel .pics button{min-height:60px!important;padding:3px 2px}
#animal-panel .pics :is(img,b){width:32px;height:32px;font-size:25px;line-height:32px}#animal-panel .pics [data-art]{--icon-size:32px;width:32px;height:32px}}
#animal-panel .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
/* Плитки «картинка + короткая подпись»: дети выбирают по картинке. */
#animal-panel .pics{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px}
html body #animal-panel .pics button{display:grid;justify-items:center;align-content:center;gap:2px;min-height:74px;padding:5px 2px;border-radius:15px;font-size:11px;letter-spacing:-.01em;line-height:1.1;white-space:normal;overflow-wrap:normal}
#animal-panel .pics button::before{display:none!important}
#animal-panel .pics button[data-care=release]{border-style:dashed;opacity:.8}
#animal-panel .pics :is(img,b){width:40px;height:40px;object-fit:contain;font-size:31px;line-height:40px;text-align:center}
#animal-panel .pics [data-art]{--icon-size:40px;width:40px;height:40px;display:block}
#animal-panel .likes{display:flex;align-items:center;gap:4px;margin:6px 0 0}
#animal-panel .likes :is(img,[data-art]){--icon-size:30px;width:30px;height:30px;display:block;object-fit:contain}
#animal-panel .trustline{display:flex;align-items:center;gap:6px}#animal-panel .trustline .trust{flex:1}#animal-panel .trustline img{width:26px;height:26px}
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
    const cropIcon={cabbage:'🥬',lettuce:'🥬',carrot:'🥕',strawberry:'🍓',raspberry:'🍇',corn:'🌽'};
    wildlife.onNotice?.((a,what,id)=>{
        const d=Math.hypot(a.x-hero.x,a.z-hero.z),t=Date.now();
        const icon=kindIcon[a.type]||'🐾',name=wildlife.title(a);
        // Огород: сначала картинки (дети не читают), потом короткие слова.
        const crop=cropIcon[id]||'🥬',she=a.kind.she;
        if(what==='raid'){if(d<60)message(icon+crop+'❗ '+name+(she?' пришла':' пришёл')+' есть огород! 🏃 Прогони или 🚧 поставь забор.');return;}
        if(what==='ate'){if(d<60)message(icon+'😋'+crop+' '+name+(she?' съела':' съел')+' урожай. 🚧 Забор вокруг грядок — и звери не придут.');return;}
        if(what==='chased'){message('🏃💨'+icon+' Прогнали! Огород цел 👍');return;}
        if(d>30||t-lastNotice<45000)return;lastNotice=t;
        if(what==='beg')message(icon+' '+name+(a.kind.she?' пришла':' пришёл')+' к тебе за угощением! Коснись, чтобы угостить.');

    });
    const have=id=>earth.quantity(id);
    const label=id=>(typeof foodStock!=='undefined'&&foodStock[id]?.name)||id;
    // Картинки: сама еда (как в рюкзаке) и «игрушки» меню.
    const food=id=>`<i data-art="${globalThis.goodArt?.(id)||'kitchen-meal'}" title="${label(id)}"></i>`;
    const toy=name=>`<img src="../ui/toys/${name}.webp" alt="">`;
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
        // Дети не читают: характер, любимая еда и подсказки — картинками, слов одна строка.
        const pic=(src,label)=>`<img src="${src}" alt="${label}" title="${label}">`;
        let html=`<h2><span>${wildlife.title(a)}</span><button type="button" data-care="close" aria-label="Закрыть">×</button></h2>
<p class="mind"><small>${wildlife.feeling(a)}</small>${a.hunger>.6?pic('../ui/toys/food.webp','Хочет есть'):''}${a.tired>.6?pic('../ui/toys/sleep.webp','Хочет спать'):''}</p>
<div class="trustline"><img src="../ui/toys/heart.webp" alt=""><div class="trust" title="Доверие"><i style="width:${Math.round(a.trust/max*100)}%"></i></div></div>`;
        // Любимая еда. Если она уже в рюкзаке, те же картинки стоят ниже на кнопках.
        if(!a.tamed&&!owned.length)html+=`<div class="likes">${pic('../ui/toys/heart.webp','Любит')}${foods.slice(0,5).map(food).join('')}</div>`;
        // Кормушка + еда = сердечко: зверь будет приходить сам.
        if(!a.tamed&&a.trust>=25)html+=`<div class="likes sum">${pic('icons/furniture/wild_feeder.webp','Кормушка')}<b>+</b>${food(owned[0]||foods[0])}<b>=</b>${pic('../ui/toys/heart.webp','Доверие')}</div>`;
        if(!close&&!a.tamed)html+=`<p class="mind"><small>👣 Подойди шагом, бег пугает</small></p>`;
        // Насколько выучена команда — полоска прямо на её кнопке.
        const learned=c=>`<i class="learned"><b style="width:${Math.round(a.skills[c]*100)}%"></b></i>`;
        if(naming){
            html+=`<div class="row"><input data-care="name" maxlength="24" placeholder="Имя" value="${a.name}"><button type="button" class="ok" data-care="save-name">Готово</button></div>`;
        }else{
            html+='<div class="pics">';
            for(const id of owned.slice(0,a.tamed?2:3))html+=`<button type="button" data-care="feed" data-food="${id}" aria-label="${'Угостить: '+label(id).toLowerCase()}" ${close?'':'disabled'}>${food(id)}×${have(id)}</button>`;
            if(!owned.length)html+=`<button type="button" disabled aria-label="Нет подходящей еды">${toy('bag')}×0</button>`;
            html+=`<button type="button" data-care="pet" ${close?'':'disabled'}>${toy('paw')}Погладить</button>`;
            if(!a.tamed&&a.kind.tame&&a.trust>=100)html+=`<button type="button" class="ok" data-care="tame" ${close?'':'disabled'}>${toy('heart')}Приручить</button>`;
            if(a.tamed){
                html+=`<button type="button" class="ok" data-care="cmd" data-cmd="come">${toy('wave')}Ко мне${learned('come')}</button>`;
                html+=a.stay?`<button type="button" data-care="follow">${toy('camera-follow')}Идём со мной</button>`:`<button type="button" data-care="cmd" data-cmd="stay"><b>✋</b>Жди здесь${learned('stay')}</button>`;
                if(wildlife.trickName(a))html+=`<button type="button" data-care="cmd" data-cmd="trick">${toy('ball_game')}${wildlife.trickName(a)}${learned('trick')}</button>`;
                html+=`<button type="button" data-care="naming">${toy('pencil')}${a.name?'Сменить имя':'Дать имя'}</button><button type="button" data-care="release"><b>🌲</b>Отпустить</button>`;
            }
            html+='</div>';
        }
        if(panel.dataset.html!==html){panel.dataset.html=html;panel.innerHTML=html;if(naming)panel.querySelector('input')?.focus();}
    }
    panel.addEventListener('click',e=>{
        const b=e.target.closest('button[data-care]');if(!b||!chosen)return;
        const a=chosen,act=b.dataset.care;
        if(act==='close')return close();
        if(act==='feed'||act==='pet'){
            const food=b.dataset.food,feeding=act==='feed';
            if(feeding&&(!a.kind.food[food]||have(food)<1))return message('Этой еды нет в рюкзаке.');
            if(!feeding&&a.trust<35&&!a.tamed)return message(wildlife.pet(a));
            if(a.alert>0||a.alarm||a.trickLeft>0)return message('Подожди, пока зверь успокоится.');
            if(Math.hypot(a.x-hero.x,a.z-hero.z)>reach(a))return message('Подойди ближе.');
            const height=point(a).y-(a.y??hero.y);
            if(approach({animal:a,kind:act,food,radius:a.spec.body*(feeding?1.06:.8),
                height:Math.min(height*(feeding?1.3:1.37),person.height*.78),
                available:()=>!!a.actor&&!a.sleeping&&wildlife.animals.includes(a)&&!(a.alert>0||a.alarm||a.trickLeft>0),
                wait:watch=>{a.offering=watch;},
                accept(){
                    if(feeding&&!spend(food)){message('Этой еды нет в рюкзаке.');return;}
                    message(feeding?wildlife.feed(a,food):wildlife.pet(a));
                    globalThis.GameAudio?.cue?.(a.type==='husky'?'dog':feeding?'feed':'paw');
                }
            }))close();
            return;
        }
        if(act==='tame')message(wildlife.tame(a,hero));
        if(act==='cmd')message(wildlife.command(a,b.dataset.cmd,hero));
        if(act==='follow')message(wildlife.stay(a,false));
        if(act==='release'){
            // Приручали долго — случайное касание не должно отпустить зверя.
            const go=()=>{message(wildlife.release(a));if(chosen===a)render();};
            if(globalThis.confirmItem)confirmItem({label:'Отпустить в лес?',image:'../ui/toys/paw.webp',action:'Отпустить',danger:true,detail:wildlife.title(a),run:go});
            else go();
            return;
        }
        if(act==='naming')naming=true;
        if(act==='save-name'){wildlife.rename(a,panel.querySelector('input')?.value);naming=false;}
        render();
    });
    globalThis.addEventListener?.('keydown',e=>{if(e.key==='Escape')close();});
    panel.addEventListener('keydown',e=>{
        e.stopPropagation();
        if(e.key==='Escape')close();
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
