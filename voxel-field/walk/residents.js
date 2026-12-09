'use strict';
const ResidentChoice=(()=>{
    const base=new URL('models/',document.currentScript.src);
    const cast=[['resident','Алёна'],['mark','Марк'],['lina','Лина'],['ilya','Илья']];
    let selected='resident';
    try{const saved=localStorage.getItem('riverside.resident');if(cast.some(([id])=>id===saved))selected=saved;}catch{}
    function choose(){
        const dialog=document.createElement('dialog');
        dialog.className='resident-choice';dialog.setAttribute('aria-labelledby','resident-title');
        const form=document.createElement('form');form.method='dialog';
        const title=document.createElement('h1');title.id='resident-title';title.textContent='За кого играть?';
        const options=document.createElement('fieldset');options.setAttribute('aria-labelledby',title.id);
        for(const [id,name] of cast){
            const card=document.createElement('label');
            const radio=document.createElement('input');radio.type='radio';radio.name='resident';radio.value=id;radio.checked=id===selected;
            const image=document.createElement('img');image.src=new URL(id+'-portrait.jpg',base);image.alt='';
            const label=document.createElement('span');label.textContent=name;card.append(radio,image,label);options.append(card);
        }
        const start=document.createElement('button');start.type='submit';start.textContent='Начать игру';
        form.append(title,options,start);dialog.append(form);document.body.append(dialog);dialog.showModal();
        dialog.addEventListener('cancel',event=>event.preventDefault());
        return new Promise(resolve=>{form.onsubmit=event=>{
            event.preventDefault();selected=form.elements.resident.value;
            try{localStorage.setItem('riverside.resident',selected);}catch{}
            dialog.close();dialog.remove();resolve(selected);
        };});
    }
    return {choose,get selected(){return selected;},get index(){return cast.findIndex(([id])=>id===selected);}};
})();
