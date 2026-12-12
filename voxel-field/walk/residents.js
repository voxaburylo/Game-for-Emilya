'use strict';
const ResidentChoice=(()=>{
    const base=new URL('models/',document.currentScript.src);
    const cast=[['resident','Алёна'],['mark','Марк'],['lina','Лина'],['ilya','Илья']];
    let selected='resident',nick='';
    try{nick=localStorage.getItem('riverside.nick')||'';}catch{}
    try{const saved=localStorage.getItem('riverside.resident');if(cast.some(([id])=>id===saved))selected=saved;}catch{}
    function lookPortrait(id){
        try{const l=JSON.parse(localStorage.getItem('riverside.look')||'null');if(l&&l.base===id)return localStorage.getItem('riverside.look.portrait');}catch{}
        return null;
    }
    // Жителя выбирают один раз: потом игра сразу пускает в мир. Сменить можно в меню.
    function remembered(){try{return localStorage.getItem('riverside.hero.chosen')==='1'&&cast.some(([id])=>id===selected)&&!!nick;}catch{return false;}}
    function forget(){try{localStorage.removeItem('riverside.hero.chosen');}catch{}}
    function menuButtons(){
        const menu=document.querySelector('#life-menu .life-card');if(!menu||document.getElementById('change-hero'))return;
        const look=Object.assign(document.createElement('button'),{id:'edit-look',type:'button',textContent:'Настроить внешность'});
        look.onclick=()=>{location.href='people.html'+location.search;};
        const change=Object.assign(document.createElement('button'),{id:'change-hero',type:'button',textContent:'Сменить жителя'});
        change.onclick=()=>{forget();location.reload();};
        menu.append(look,change);
    }
    function choose(){
        if(remembered()){setTimeout(menuButtons);return Promise.resolve(selected);}
        const dialog=document.createElement('dialog');
        dialog.className='resident-choice';dialog.setAttribute('aria-labelledby','resident-title');
        const form=document.createElement('form');form.method='dialog';
        const title=document.createElement('h1');title.id='resident-title';title.textContent='За кого играть?';
        const options=document.createElement('fieldset');options.setAttribute('aria-labelledby',title.id);
        for(const [id,name] of cast){
            const card=document.createElement('label');
            const radio=document.createElement('input');radio.type='radio';radio.name='resident';radio.value=id;radio.checked=id===selected;
            const image=document.createElement('img');image.src=lookPortrait(id)||(typeof ResidentFace!=='undefined'&&ResidentFace.portrait(id))||new URL(id+'-portrait.jpg',base);image.alt='';
            const label=document.createElement('span');label.textContent=name;card.append(radio,image,label);options.append(card);
        }
        const start=document.createElement('button');start.type='submit';start.textContent='Начать игру';
        const nickBox=document.createElement('label');nickBox.className='nick-field';
        nickBox.innerHTML='<span>Твой ник в игре</span>';
        const nickInput=document.createElement('input');nickInput.name='nick';nickInput.required=true;nickInput.maxLength=16;
        nickInput.placeholder='Например, Солнышко';nickInput.autocomplete='nickname';nickInput.value=nick;nickInput.enterKeyHint='go';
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
                const text=document.createElement('span');text.textContent=t.icon+' '+t.name;
                chip.append(box,text);traitBox.append(chip);
            }
            const hint=document.createElement('p');hint.className='trait-hint';hint.textContent='Черты немного меняют, чему герой радуется и что ему хочется.';
            traitBox.append(hint);
            traitBox.save=()=>Mood.setTraits(picked);
        }
        form.append(title,nickBox);if(traitBox)form.append(traitBox);form.append(options);
        {
            // Внешность настраивается в отдельном редакторе: лицо, тело, причёска и одежда.
            const edit=document.createElement('button');edit.type='button';edit.textContent='Настроить внешность';
            edit.onclick=()=>{
                traitBox?.save();
                try{localStorage.setItem('riverside.resident',form.elements.resident.value);
                    const n=nickInput.value.replace(/[\u0000-\u001f<>&"'`]/g,'').trim().slice(0,16);if(n)localStorage.setItem('riverside.nick',n);}catch{}
                location.href='people.html'+location.search;
            };
            form.append(edit);
        }
        form.append(start);dialog.append(form);document.body.append(dialog);dialog.showModal();
        dialog.addEventListener('cancel',event=>event.preventDefault());
        return new Promise(resolve=>{form.onsubmit=event=>{
            event.preventDefault();
            const n=nickInput.value.replace(/[\u0000-\u001f<>&"'`]/g,'').replace(/\s+/g,' ').trim().slice(0,16);
            if(!n){nickInput.focus();nickInput.reportValidity?.();return;}
            traitBox?.save();
            nick=n;try{localStorage.setItem('riverside.nick',nick);}catch{}
            selected=form.elements.resident.value;
            try{localStorage.setItem('riverside.resident',selected);localStorage.setItem('riverside.hero.chosen','1');}catch{}
            dialog.close();dialog.remove();setTimeout(menuButtons);resolve(selected);
        };});
    }
    return {choose,portrait:lookPortrait,remembered,forget,set selected(id){if(cast.some(([k])=>k===id))selected=id;},get nick(){return nick;},setNick(n){nick=n;try{localStorage.setItem('riverside.nick',n);}catch{}},get selected(){return selected;},get index(){return cast.findIndex(([id])=>id===selected);}};
})();
