'use strict';
// Навыки героя, как в Симс: чем чаще делаешь дело, тем лучше оно получается.
// У каждого навыка уровни 1–10. Опыт копится сам, когда игрок что-то делает
// (ловит рыбу, собирает урожай, строит…). Уровень даёт настоящую пользу в игре.
//
// Для других файлов игры:
//   Skills.addXp(id, n)   — добавить опыт навыку (id из списка ниже);
//   Skills.level(id)      — уровень 1…10;
//   Skills.bonus(id)      — главный множитель навыка (см. «bonus» у каждого навыка);
//   Skills.lucky(id)      — true, если сейчас выпала удача навыка (лишняя рыба, овощ…);
//   событие window 'skill-levelup' с detail {id, level}.
// Данные лежат в localStorage 'riverside.walk.skills.v1', отдельно у каждого героя.
// Если у характера героя (mood.js) есть Mood.skillXpBonus(id), опыт умножается на него.

const skillMax=10;
// Сколько опыта нужно, чтобы с уровня L перейти на L+1. Первые уровни — быстро.
function skillStep(level){return 10+10*level;}
const skillBook=Object.freeze({
    fishing:{icon:'🎣',name:'Рыбалка',how:'Лови рыбу в реке.',
        bonus:t=>1-.4*t,luck:l=>.025*(l-1),
        perk:l=>'клюёт на '+Math.round(40*(l-1)/9)+'% быстрее, двойной улов '+Math.round(2.5*(l-1))+'%'},
    garden:{icon:'🥕',name:'Огород и ферма',how:'Копай, сажай, собирай урожай и яйца.',
        bonus:t=>1-.3*t,luck:l=>.03*(l-1),
        perk:l=>'растёт на '+Math.round(30*(l-1)/9)+'% быстрее, лишний овощ '+3*(l-1)+'%'},
    cooking:{icon:'🍲',name:'Готовка',how:'Готовь блюда из улова.',
        bonus:t=>25+18*t,luck:l=>.04*(l-1),
        perk:l=>'блюдо даёт +'+Math.round(25+18*(l-1)/9)+' сытости, двойная порция '+4*(l-1)+'%'},
    build:{icon:'🔨',name:'Стройка',how:'Строй комнаты, стены и дорожки.',
        bonus:t=>1-.2*t,luck:()=>0,
        perk:l=>'стройка дешевле на '+Math.round(20*(l-1)/9)+'%'},
    wood:{icon:'🪓',name:'Рубка дерева',how:'Руби деревья и собирай брёвна.',
        bonus:()=>1,luck:l=>.05*(l-1),
        perk:l=>'лишнее бревно в куче '+5*(l-1)+'%'},
    animals:{icon:'🐾',name:'Звери',how:'Угощай и гладь зверей, приручай их.',
        bonus:t=>1+.6*t,luck:()=>0,
        perk:l=>'звери доверяют на '+Math.round(60*(l-1)/9)+'% быстрее'},
    trade:{icon:'💰',name:'Торговля',how:'Продавай урожай, рыбу и брёвна.',
        bonus:t=>1+.25*t,luck:()=>0,
        perk:l=>'продаёшь дороже на '+Math.round(25*(l-1)/9)+'%'},
    social:{icon:'😊',name:'Общение',how:'Дружи, звони друзьям и ходи в гости.',
        bonus:t=>3*Math.round(1+9*t),luck:()=>0,
        perk:l=>'подарок в гостях раз в день: ₵ '+3*l},
    sport:{icon:'💪',name:'Спорт',how:'Катайся на велосипеде и самокате.',
        bonus:t=>1+.25*t,luck:()=>0,
        perk:l=>'едешь быстрее на '+Math.round(25*(l-1)/9)+'%, мышцы крепче'}
});

const Skills=(()=>{
    const storage='riverside.walk.skills.v1';
    const isRecord=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
    const all=Object.create(null);
    try{
        const saved=JSON.parse(localStorage.getItem(storage));
        if(isRecord(saved))Object.assign(all,saved);
    }catch{}
    const hero=()=>(typeof ResidentChoice!=='undefined'&&ResidentChoice.selected)||'resident';
    function mine(){
        const h=hero();
        if(!isRecord(all[h]))all[h]={xp:{},day:''};
        if(!isRecord(all[h].xp))all[h].xp={};
        return all[h];
    }
    function save(){try{localStorage.setItem(storage,JSON.stringify(all));}catch{}}
    const known=id=>Object.hasOwn(skillBook,id);
    function xp(id){const v=mine().xp[id];return Number.isFinite(v)&&v>0?v:0;}
    // Уровень и сколько опыта набрано внутри него.
    function progress(id){
        let left=xp(id),level=1;
        while(level<skillMax&&left>=skillStep(level)){left-=skillStep(level);level++;}
        return {level,have:level<skillMax?left:0,need:level<skillMax?skillStep(level):0};
    }
    const level=id=>known(id)?progress(id).level:1;
    const share=id=>(level(id)-1)/(skillMax-1);
    function bonus(id){return known(id)?skillBook[id].bonus(share(id)):1;}
    function chance(id){return known(id)?Math.min(.5,skillBook[id].luck(level(id))):0;}
    function lucky(id){return Math.random()<chance(id);}

    function addXp(id,n){
        if(!known(id)||!(n>0))return 0;
        const trait=Number(globalThis.Mood?.skillXpBonus?.(id));
        const gain=Math.max(1,Math.round(n*(Number.isFinite(trait)&&trait>0?trait:1)));
        const before=level(id);
        mine().xp[id]=xp(id)+gain;save();
        const after=level(id);
        pill(skillBook[id].icon+' +'+gain);
        if(after>before){
            celebrate(id,after);
            try{dispatchEvent(new CustomEvent('skill-levelup',{detail:{id,level:after}}));}catch{}
        }
        if(panel&&!panel.hidden)render();
        return gain;
    }

    // Подарок в гостях: раз в день, растёт с навыком «Общение».
    function visitGift(){
        const s=mine(),today=new Date().toISOString().slice(0,10);
        addXp('social',10);
        if(s.day===today)return 0;
        const coins=bonus('social');
        const family=globalThis.walkEarth?.family;
        if(!family)return 0;
        s.day=today;save();
        family.coins+=coins;globalThis.walkEarth.touch?.();
        celebrateText('🎁 Подарок от соседей','+₵ '+coins+' · чем выше «Общение», тем больше подарок');
        return coins;
    }

    // ---------- экран ----------
    const style=document.createElement('style');
    style.textContent=`
#skill-pill{position:fixed;left:50%;top:38%;margin-left:-60px;width:120px;text-align:center;z-index:31;
 background:#fffbf2;border:1px solid #d3cbb5;border-radius:999px;padding:3px 10px;font:800 14px/1.3 var(--ui-font,sans-serif);color:#22362b;
 box-shadow:0 3px 10px #18322230;pointer-events:none;opacity:0;transition:opacity .25s,transform .9s ease-out;transform:none}
#skill-pill.on{opacity:1;transform:translateY(-14px)}
#skill-pill.wide{width:240px;margin-left:-120px}
#skill-toast{position:fixed;left:50%;top:calc(max(10px,env(safe-area-inset-top)) + 150px);transform:translateX(-50%);z-index:40;
 background:#eaf6ea;border:2px solid #2f7a52;border-radius:16px;padding:12px 18px;box-shadow:0 8px 24px #18322250;
 color:#1f3a29;text-align:center;max-width:min(90vw,400px);pointer-events:none;font-family:var(--ui-font,sans-serif)}
#skill-toast b{display:block;font-size:18px;font-weight:900}#skill-toast span{display:block;font-size:14px;margin-top:3px}
#skill-toast.pop{animation:skill-pop .45s cubic-bezier(.2,1.6,.4,1)}
@keyframes skill-pop{from{opacity:0;transform:translate(-50%,-6px) scale(.7)}to{opacity:1;transform:translate(-50%,0) scale(1)}}
#skills-panel{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:35;width:min(94vw,430px);max-height:84vh;overflow:auto;
 font-family:var(--ui-font,sans-serif)}
#skills-panel .head{display:flex;align-items:center;justify-content:space-between;gap:8px}
#skills-panel .head h2{margin:0}
#skills-panel .lead{margin:4px 0 10px;font-size:13px;color:#5d6f62}
#skills-panel ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
#skills-panel li{display:grid;grid-template-columns:40px 1fr auto;align-items:center;gap:4px 10px;padding:8px 10px;border-radius:14px;background:#f3efe2}
#skills-panel li i{grid-row:span 3;font-style:normal;font-size:28px;text-align:center}
#skills-panel li b{font-size:15px}#skills-panel li em{font-style:normal;font-weight:900;color:#2f7a52;font-size:14px}
#skills-panel li .bar{grid-column:2 / 4;height:10px;border-radius:6px;background:#e2dccb;overflow:hidden}
#skills-panel li .bar span{display:block;height:100%;background:linear-gradient(90deg,#4caf6e,#2f7a52);border-radius:6px}
#skills-panel li small{grid-column:2 / 4;font-size:12px;color:#5d6f62;line-height:1.3}
#skills-panel li small strong{color:#22362b}
#skills-open{cursor:pointer}
`;
    document.head.append(style);
    const make=(tag,props={},...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;};
    let pillEl=null,pillTimer=0,toastEl=null,toastTimer=0,panel=null,list=null;
    function pill(text,ms=1300){
        pillEl||=document.body.appendChild(make('div',{id:'skill-pill',ariaHidden:'true'}));
        pillEl.textContent=text;pillEl.classList.toggle('wide',text.length>10);pillEl.classList.add('on');
        clearTimeout(pillTimer);pillTimer=setTimeout(()=>pillEl.classList.remove('on'),ms);
    }
    function celebrateText(title,detail){
        toastEl||=document.body.appendChild(make('div',{id:'skill-toast',role:'status'}));
        toastEl.replaceChildren(make('b',{textContent:title}),make('span',{textContent:detail}));
        toastEl.hidden=false;toastEl.classList.remove('pop');void toastEl.offsetWidth;toastEl.classList.add('pop');
        clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toastEl.hidden=true;},4500);
    }
    function celebrate(id,lvl){
        const s=skillBook[id];
        celebrateText('🎉 '+s.name+': уровень '+lvl+'!',s.icon+' Теперь '+s.perk(lvl)+'.');
    }
    function render(){
        if(!list)return;
        list.replaceChildren(...Object.entries(skillBook).map(([id,s])=>{
            const p=progress(id),top=p.level>=skillMax;
            const bar=make('div',{className:'bar'},make('span'));
            bar.firstChild.style.width=(top?100:Math.round(100*p.have/p.need))+'%';
            bar.setAttribute('role','progressbar');bar.setAttribute('aria-label',s.name+': опыт до следующего уровня');
            bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax',String(top?1:p.need));bar.setAttribute('aria-valuenow',String(top?1:p.have));
            const now=p.level>1?make('strong',{textContent:'Сейчас: '+s.perk(p.level)+'. '}):make('strong',{textContent:s.how+' '});
            const next=top?'Высший уровень! 🏆':'До уровня '+(p.level+1)+': '+(p.need-p.have)+' опыта.';
            return make('li',{},make('i',{ariaHidden:'true',textContent:s.icon}),make('b',{textContent:s.name}),
                make('em',{textContent:'Ур. '+p.level}),bar,make('small',{},now,next));
        }));
    }
    function open(){
        if(!panel){
            const close=make('button',{type:'button',className:'ui-icon-btn',ariaLabel:'Закрыть',textContent:'×',onclick:hide});
            list=make('ul');
            panel=make('section',{id:'skills-panel',className:'ui-panel',hidden:true},
                make('div',{className:'head'},make('h2',{className:'ui-title',textContent:'Навыки'}),close),
                make('p',{className:'lead',textContent:'Чем чаще делаешь дело, тем лучше оно получается. Каждый новый уровень даёт награду.'}),list);
            panel.setAttribute('aria-label','Навыки');
            document.body.append(panel);
            addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)hide();});
            addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!e.target.closest('#skills-open,#menu-skills'))hide();},true);
        }
        render();panel.hidden=false;
        document.getElementById('life-menu')?.removeAttribute('open');
    }
    function hide(){if(panel)panel.hidden=true;}
    function mount(){
        const menu=document.getElementById('menu-phone');
        if(menu&&!document.getElementById('menu-skills')){
            const b=make('button',{id:'menu-skills',type:'button',textContent:'Навыки',onclick:open});
            b.setAttribute('data-art','utility-checklist');menu.after(b);
        }
        // Нажатие на полоску уровня вверху тоже открывает навыки.
        const opener=document.querySelector('#family-bar > div');
        if(opener&&!opener.id){
            opener.id='skills-open';opener.title='Навыки';
            opener.setAttribute('role','button');opener.tabIndex=0;opener.setAttribute('aria-label','Открыть навыки');
            opener.addEventListener('click',open);
            opener.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});
        }
    }
    // Другие части игры могут слать событие вместо прямого вызова.
    addEventListener('skill-xp',e=>{const d=e.detail||{};addXp(d.skill,Number(d.xp));});
    // Действия с предметами (object-acts.js): готовка у плиты, полив и посадка растений.
    const actSkill={cook:['cooking',3],water:['garden',2],plant:['garden',2],pick:['garden',2]};
    addEventListener('walk:act',e=>{const d=e.detail||{},a=actSkill[d.act];if(a&&d.phase==='end')addXp(a[0],a[1]);});
    if(document.readyState==='loading')addEventListener('DOMContentLoaded',mount);else mount();

    function cheer(text){pill(text,2200);}
    return {addXp,level,bonus,chance,lucky,progress,visitGift,open,cheer,list:()=>Object.keys(skillBook)};
})();
globalThis.Skills=Skills;
