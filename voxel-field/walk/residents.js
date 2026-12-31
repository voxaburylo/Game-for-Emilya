'use strict';
const ResidentChoice=(()=>{
    const base=new URL('models/',document.currentScript.src);
    const cast=[['resident','Алёна'],['mark','Марк'],['lina','Лина'],['ilya','Илья'],['elina','Эмилия'],['girl','Аделина']];
    const names=Object.freeze(Object.fromEntries(cast));
    // Карточки выбора: модели и готовые жители из редактора (look-0…), у каждого своя внешность.
    const presets=typeof PersonLook!=='undefined'?PersonLook.presets:[];
    const cards=[...cast.map(([id,name])=>({id,name,base:id})),...presets.map((p,i)=>({id:'look-'+i,name:p.name,base:p.base,look:p}))];
    let selected='resident',nick='',card='resident';
    try{card=localStorage.getItem('riverside.hero.card')||'';}catch{}
    try{nick=localStorage.getItem('riverside.nick')||'';}catch{}
    try{const saved=localStorage.getItem('riverside.resident');if(cast.some(([id])=>id===saved))selected=saved;}catch{}
    if(selected==='elina'&&typeof PersonLook!=='undefined'&&PersonLook.legacyGuest(nick))nick=names.elina;
    if(!cards.some(c=>c.id===card&&c.base===selected))card=selected;
    function lookPortrait(id){
        try{
            const look=JSON.parse(localStorage.getItem('riverside.look')||'null');
            if(look?.base!==id)return null;
            const portrait=localStorage.getItem('riverside.look.portrait');
            if(portrait)return portrait;
            // Из аккаунта внешность может прийти без снимка из редактора.
            if(id==='elina'&&look.costume==='rumi')return new URL('elina-rumi-portrait.jpg?v=people7',base).href;
        }catch{}
        return null;
    }
    // Выбранная карточка: модель жителя и его внешность (у готовых жителей своя, у моделей — та, что настроена в редакторе).
    function pick(id){
        const c=cards.find(x=>x.id===id)||cards[0];
        try{
            const was=card;
            if(c.id!==was){
                // Каждый житель помнит свою внешность: при смене карточки старая сохраняется, а не стирается.
                const kept=JSON.parse(localStorage.getItem('riverside.look.cards')||'{}');
                const now=localStorage.getItem('riverside.look');
                if(was&&now)kept[was]={look:JSON.parse(now),portrait:localStorage.getItem('riverside.look.portrait')};
                const back=kept[c.id];
                if(back?.look){localStorage.setItem('riverside.look',JSON.stringify(back.look));
                    back.portrait?localStorage.setItem('riverside.look.portrait',back.portrait):localStorage.removeItem('riverside.look.portrait');}
                else{
                    if(c.look&&typeof PersonLook!=='undefined')PersonLook.save(c.look);else localStorage.removeItem('riverside.look');
                    localStorage.removeItem('riverside.look.portrait');
                }
                localStorage.setItem('riverside.look.cards',JSON.stringify(kept));
            }
            localStorage.setItem('riverside.hero.card',c.id);localStorage.setItem('riverside.resident',c.base);
        }catch{}
        card=c.id;selected=c.base;return c;
    }
    function cardPortrait(c){
        if(c.id===card){const own=lookPortrait(c.base);if(own)return own;}
        if(c.id==='girl')return new URL('girl-portrait.jpg?v=adelina1',base);
        if(c.look)return new URL(c.id+'.jpg?v=people7',base);
        return (typeof ResidentFace!=='undefined'&&ResidentFace.portrait(c.id))||new URL(c.id+'-portrait.jpg?v=people7',base);
    }
    // Жителя выбирают один раз: потом игра сразу пускает в мир. Сменить можно в меню.
    function remembered(){try{return localStorage.getItem('riverside.hero.chosen')==='1'&&cast.some(([id])=>id===selected)&&!!nick;}catch{return false;}}
    function forget(){try{localStorage.removeItem('riverside.hero.chosen');}catch{}}
    function restore(id){
        // «Сменить жителя» открывает выбор даже при сохранённом герое аккаунта.
        try{if(localStorage.getItem('riverside.hero.chosen')==='0')return false;}catch{}
        if(!cast.some(([key])=>key===id)){forget();return false;}
        pick(selected===id?card:id);
        try{localStorage.setItem('riverside.hero.chosen','1');}catch{}
        return true;
    }
    function menuButtons(){
        const menu=document.querySelector('#life-menu .life-card');if(!menu||document.getElementById('change-hero'))return;
        const look=Object.assign(document.createElement('button'),{id:'edit-look',type:'button',textContent:'Настроить внешность'});
        look.onclick=()=>{location.href='people.html'+location.search;};
        const change=Object.assign(document.createElement('button'),{id:'change-hero',type:'button',textContent:'Сменить жителя'});
        change.onclick=()=>{try{localStorage.setItem('riverside.hero.chosen','0');}catch{}location.reload();};
        if(selected!=='girl')menu.append(look);
        menu.append(change);
    }
    function choose(){
        if(remembered()){setTimeout(menuButtons);return Promise.resolve(selected);}
        const dialog=document.createElement('dialog');
        dialog.className='resident-choice';dialog.setAttribute('aria-labelledby','resident-title');
        const form=document.createElement('form');form.method='dialog';
        const title=document.createElement('h1');title.id='resident-title';title.textContent='За кого играть?';
        const options=document.createElement('fieldset');options.setAttribute('aria-labelledby',title.id);
        options.classList.add('many');
        for(const c of cards){
            const box=document.createElement('label');
            const radio=document.createElement('input');radio.type='radio';radio.name='resident';radio.value=c.id;radio.checked=c.id===card;
            const image=document.createElement('img');image.src=cardPortrait(c);image.alt='';image.loading='lazy';
            const label=document.createElement('span');label.textContent=c.name;box.append(radio,image,label);options.append(box);
        }
        const start=document.createElement('button');start.type='submit';start.textContent='▶ Начать игру';start.className='choose-start';
        const nickBox=document.createElement('label');nickBox.className='nick-field';
        nickBox.innerHTML='<span class="kid-emoji" title="Имя в игре" style="font-size:24px">👤</span>';
        const nickInput=document.createElement('input');nickInput.name='nick';nickInput.setAttribute('aria-label','Имя в игре');nickInput.maxLength=16;
        nickInput.placeholder='Например, Солнышко';nickInput.autocomplete='nickname';nickInput.value=nick;nickInput.enterKeyHint='go';
        // Не открываем клавиатуру при входе. Предложенное имя меняется вместе с
        // портретом, пока ребёнок или взрослый не написал своё.
        const suggested=id=>{
            const name=(cards.find(c=>c.id===id)||cards[0]).name;
            return globalThis.ukTr?.(name)||name;
        };
        if(!nick){
            nickInput.value=suggested(card);
            let custom=false;
            nickInput.oninput=()=>{custom=!!nickInput.value.trim();};
            options.addEventListener('change',e=>{if(!custom)nickInput.value=suggested(e.target.value);});
            start.autofocus=true;start.className+=' kid-choice';
        }
        nickBox.append(nickInput);
        // Характер: две черты из списка Mood (mood.js). Третья снимает самую старую.
        let traitBox=null;
        if(typeof Mood!=='undefined'){
            traitBox=document.createElement('fieldset');traitBox.className='trait-choice';
            const legend=document.createElement('legend');legend.textContent='Характер · выбери 2 черты';traitBox.append(legend);
            let picked=Mood.traits();
            if(!picked.length){const all=Mood.traitList.map(t=>t.id);while(picked.length<2){const id=all[Math.floor(Math.random()*all.length)];if(!picked.includes(id))picked.push(id);}}
            const boxes=[];
            for(const t of Mood.traitList){
                const chip=document.createElement('label');chip.title=t.text;
                const box=document.createElement('input');box.type='checkbox';box.value=t.id;box.checked=picked.includes(t.id);
                box.onchange=()=>{
                    picked=picked.filter(id=>id!==t.id);if(box.checked)picked.push(t.id);
                    while(picked.length>2){const old=picked.shift();boxes.find(b=>b.value===old).checked=false;}
                    hint.textContent=t.text;
                };
                boxes.push(box);
                const text=document.createElement('span');text.textContent=t.name;
                chip.append(box,text);traitBox.append(chip);
            }
            const hint=document.createElement('p');hint.className='trait-hint';hint.textContent='Черты немного меняют, чему герой радуется и что ему хочется.';
            traitBox.append(hint);
            traitBox.save=()=>Mood.setTraits(picked);
        }
        form.append(title,nickBox);
        if(traitBox){
            const details=document.createElement('details'),summary=document.createElement('summary');
            details.className='choose-traits';
            const update=()=>{
                const names=Array.from(traitBox.querySelectorAll('input:checked'),b=>b.nextElementSibling.textContent);
                summary.textContent='🙂 '+(names.join(', ')||'Выбери черты');summary.title='Характер';
            };
            traitBox.addEventListener('change',update);update();
            details.append(summary,traitBox);form.append(details);
        }
        form.append(options);
        {
            // Внешность настраивается в отдельном редакторе: лицо, тело, причёска и одежда.
            const edit=document.createElement('button');edit.type='button';edit.textContent='🪞 Внешность';edit.title='Настроить внешность';edit.setAttribute('aria-label','Настроить внешность');
            edit.onclick=()=>{
                traitBox?.save();
                pick(form.elements.resident.value);
                try{const n=nickInput.value.replace(/[\u0000-\u001f<>&"'`]/g,'').trim().slice(0,16);if(n)localStorage.setItem('riverside.nick',n);}catch{}
                location.href='people.html'+location.search;
            };
            // This imported character has fixed geometry and its own materials.
            edit.hidden=card==='girl';
            options.addEventListener('change',event=>{edit.hidden=event.target.value==='girl';});
            form.append(edit);
        }
        form.append(start);dialog.append(form);document.body.append(dialog);dialog.showModal();
        // 21.12 (T1): на телефоне лёжа «Начать игру» уходила за край — окно прокручивается, а кнопка всегда видна внизу.
        if(!document.getElementById('choose-start-css')){const st=document.createElement('style');st.id='choose-start-css';st.textContent=
            'html body dialog.resident-choice{max-height:calc(100dvh - 12px);overflow:auto;overscroll-behavior:contain}'+
            'html body dialog.resident-choice .choose-start{position:sticky;bottom:0;z-index:2;box-shadow:0 -6px 14px #fbf6ea}'+
            '@media (max-height:520px){html body dialog.resident-choice{padding:10px 14px!important}html body dialog.resident-choice h1{display:none}'+
            // Телефон лёжа: две кнопки рядом, героям остаётся вся высота.
            'html body dialog.resident-choice:not(.account-box) form:has(>button[type=button]:not([hidden])){display:grid;grid-template-columns:1fr 1fr;column-gap:12px}'+
            'html body dialog.resident-choice:not(.account-box) form>:not(button){grid-column:1/-1}html body dialog.resident-choice:not(.account-box) form>button{max-width:none!important;margin:6px 0 0!important}'+
            'html body .resident-choice fieldset.many{max-height:max(150px,calc(100dvh - 228px))}}';
            document.head.append(st);}
        dialog.addEventListener('cancel',event=>event.preventDefault());
        return new Promise(resolve=>{form.onsubmit=event=>{
            event.preventDefault();
            const n=nickInput.value.replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16)||suggested(form.elements.resident.value);
            traitBox?.save();
            nick=n;try{localStorage.setItem('riverside.nick',nick);}catch{}
            pick(form.elements.resident.value);
            try{localStorage.setItem('riverside.hero.chosen','1');}catch{}
            dialog.close();dialog.remove();setTimeout(menuButtons);resolve(selected);
        };});
    }
    return {choose,restore,names,portrait:lookPortrait,get card(){const c=cards.find(x=>x.id===card)||cards[0];return {name:c.name,portrait:String(cardPortrait(c))};},remembered,forget,set selected(id){if(cast.some(([k])=>k===id))selected=id;},get nick(){return nick;},setNick(n){nick=n;try{localStorage.setItem('riverside.nick',n);}catch{}},get selected(){return selected;},get index(){return cast.findIndex(([id])=>id===selected);}};
})();
globalThis.ResidentChoice=ResidentChoice;   // окна пекарни, кафе и кондитерской берут героя отсюда
