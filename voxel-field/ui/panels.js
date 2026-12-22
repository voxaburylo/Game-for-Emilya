'use strict';
// Keep existing elements and listeners in place. The game can still set hidden on
// individual elements (e.g. a completed story) independently of the active page.
globalThis.WalkPanels=(()=>{
    function picture(name){
        const img=document.createElement('img');
        // Имя без «/» — игрушка из ui/toys, с «/» — путь к снимку (walk/icons/…).
        img.alt='';img.src=name.includes('/')?name:'../ui/toys/'+name+'.webp';
        return img;
    }
    function pages(panel,anchor,groups){
        const nav=document.createElement('div');
        nav.className='picture-pages';
        nav.setAttribute('role','group');
        nav.setAttribute('aria-label','Разделы');
        groups=groups.filter(g=>g[2].some(Boolean));
        const previous=panel.querySelector('.picture-pages');
        const restore=previous?.contains(document.activeElement);
        previous?.remove();
        anchor.after(nav);
        function choose(key,reset){
            panel.dataset.page=key;
            groups.forEach(([id,,items,enter],i)=>{
                const on=id===key;
                nav.children[i].setAttribute('aria-pressed',String(on));
                items.forEach(item=>item?.toggleAttribute('data-away',!on));
                if(on&&reset)enter?.();
            });
            if(reset)panel.scrollTop=0;
        }
        for(const [id,label] of groups){
            const b=document.createElement('button');
            b.type='button';b.dataset.page=id;
            b.append(picture(id),label);
            b.onclick=()=>choose(id,true);
            nav.append(b);
        }
        choose(groups.some(([id])=>id===panel.dataset.page)?panel.dataset.page:groups[0][0],false);
        if(restore)nav.querySelector('[aria-pressed=true]').focus({preventScroll:true});
    }
    function phone(panel){
        const get=id=>panel.querySelector('#'+id);
        pages(panel,panel.querySelector('header'),[
            ['market','Продажа',[get('sale-info'),get('sale-stock'),get('sale-note')]],
            ['paw','Питомцы',[get('pet-shop')]],
            ['ambulance','Службы',[get('sos-phone')]],
            ['chat','Люди',[get('phone-people')]]
        ]);
        panel.scrollTop=0;
    }
    return {picture,pages,phone};
})();
