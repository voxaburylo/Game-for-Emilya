// Подсказка над рамкой стройки (#plot-size) значками, без слов (задача B3).
// Размер — квадрат с цифрами, цена — монетка, «не хватает» — монетка с минусом,
// «нельзя строить» — красная рамка и перечёркнутый кружок, «тяни дальше» — палец,
// который двигается. Слова остаются только в aria-label для экранного диктора.
// plotBadge.view(state) → {html,label,bad}; state:
//   {w,d}          размер прямоугольника, метры
//   {len}          длина ряда стен, метры
//   {shift,by}     сдвиг стены, метры: + дом больше, − меньше (0 без by — ещё не тянули; by при shift 0 — внутренняя стена)
//   cost,coins     цена и монеты (cost<0 — монеты вернутся)
//   bad            нельзя строить; foundation — потому что нет фундамента
//   more           слишком мало — тяни дальше
//   reason         текст причины (G2): «хотя бы 5 × 5» — нужный размер зелёной рамкой; чужая земля — булавка участка
//                  с ⊘; «нужен свободный сухой участок» — расчищенная земля с ⊘ (а не «нужен фундамент»)
(()=>{
    const base=(()=>{try{return new URL('.',document.currentScript.src).href;}catch{return '';}})();
    const coinImg=base+'../ui/toys/coins.webp',footImg=base+'icons/foundations/stone.webp',pinImg=base+'../ui/toys/map_pin.webp',clearImg=base+'icons/sitework/clear.webp',bedImg=base+'icons/garden/dug.webp',waterImg=base+'icons/pics/water.webp',hillImg=base+'icons/pics/mountain.webp',wallImg=base+'icons/walls/white-brick.webp',doorImg=base+'icons/furniture/door_oak_panel.webp',storeyImg=base+'icons/rooms/upstairs.webp',sofaImg=base+'icons/furniture/Sofa_01.webp';
    const n=v=>String(Math.abs(Math.round(v)));
    const finger=dir=>`<span class="pb-finger pb-${dir}" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 11V4.5a1.5 1.5 0 0 1 3 0V10l.5-.1V8.5a1.5 1.5 0 0 1 3 0v1.8a1.5 1.5 0 0 1 3 .4v4.6c0 3.4-2.4 6.2-5.8 6.2h-.6c-2 0-3.5-.9-4.6-2.5L4.6 15a1.5 1.5 0 0 1 2.3-1.9L9 15z"/></svg></span>`;
    const no=`<span class="pb-no" aria-hidden="true"></span>`;
    const pic=src=>`<span class="pb-foot" aria-hidden="true"><img src="${src}" alt="">${no}</span>`;
    function coin(cost,coins){
        if(cost===null||cost===undefined)return '';
        const short=cost>0&&Number.isFinite(coins)&&cost>coins;
        const mark=short?'<i class="pb-mark pb-minus">−</i>':cost<0?'<i class="pb-mark pb-plus">+</i>':'';
        return `<span class="pb-cost${short?' is-short':cost<0?' is-back':''}"><span class="pb-coin"><img src="${coinImg}" alt="">${mark}</span><b>${n(cost)}</b></span>`;
    }
    function view(s){
        const parts=[],said=[];
        let bad=!!s.bad;
        if(s.w!==undefined){
            parts.push(`<span class="pb-dim" aria-hidden="true"><i></i><b class="pb-w">${n(s.w)}</b><b class="pb-d">${n(s.d)}</b></span>`);
            said.push('Размер '+n(s.w)+' × '+n(s.d)+' м');
        }
        if(s.len!==undefined){
            parts.push(`<span class="pb-len" aria-hidden="true"><i></i><b>${n(s.len)}</b></span>`);
            said.push('Длина '+n(s.len)+' м');
        }
        if(s.shift!==undefined){
            if(!s.shift&&!s.by){parts.push(finger('side'));said.push('Тяни стену в сторону');}
            else{const sign=s.shift>0?'+':s.shift<0?'−':'';parts.push(`<span class="pb-shift" aria-hidden="true"><i>⟷</i><b>${sign}${n(s.by||s.shift)}</b></span>`);said.push('Сдвиг '+sign+n(s.by||s.shift)+' м');}
        }
        const why=s.reason||'',need=/хотя бы\s*(\d+)\s*×\s*(\d+)/.exec(why);
        if(s.more){parts.push(finger('drag'));said.push('Тяни дальше');bad=false;}
        else if(need){
            parts.push(`<span class="pb-arrow" aria-hidden="true">→</span><span class="pb-dim pb-need" aria-hidden="true"><i></i><b class="pb-w">${need[1]}</b><b class="pb-d">${need[2]}</b></span>`,finger('drag'));
            said.push('Нужно хотя бы '+need[1]+' × '+need[2]+' м');bad=true;
        }else if(/чужой|свою землю|свой участок/.test(why)){
            parts.push(`<span class="pb-foot" aria-hidden="true"><img src="${pinImg}" alt="">${no}</span>`);said.push('Чужая земля');bad=true;
        }else if(/свободный сухой|свободн\S* земл|Выбери свободную/.test(why)){
            parts.push(`<span class="pb-foot" aria-hidden="true"><img src="${clearImg}" alt="">${no}</span>`);said.push('Место занято');bad=true;
        }else if(/грядк/i.test(why)){
            parts.push(pic(bedImg));said.push('Мешает грядка');bad=true;
        }else if(/в воду/.test(why)){
            parts.push(pic(waterImg));said.push('Здесь вода');bad=true;
        }else if(/склон|разной высоте|другой высоте|Грунт выше|земля уходит вниз/.test(why)){
            parts.push(pic(hillImg));said.push('Земля неровная');bad=true;
        }else if(/другая стена|разбери стены|без фундамента|другого этажа/.test(why)){
            parts.push(pic(wallImg));said.push('Мешает стена');bad=true;
        }else if(/убери двер/.test(why)){
            parts.push(`<span class="pb-foot" aria-hidden="true"><img src="${doorImg}" alt="">${no}</span>`);said.push('Мешает дверь или окно');bad=true;
        }else if(/убери мебель|убери вещь|прибери меблі|перестав сходи/.test(why)){
            parts.push(`<span class="pb-foot" aria-hidden="true"><img src="${sofaImg}" alt="">${no}</span>`);said.push('Мешает мебель');bad=true;
        }else if(/снеси второй этаж/.test(why)){
            parts.push(`<span class="pb-foot" aria-hidden="true"><img src="${storeyImg}" alt="">${no}</span>`);said.push('Сначала снеси второй этаж');bad=true;
        }else if(s.foundation){
            parts.push(`<span class="pb-foot" aria-hidden="true"><img src="${footImg}" alt="">${no}</span>`);said.push('Нужен фундамент');bad=true;
        }else if(bad){parts.push(no);said.push('Нельзя строить');}
        else if(s.cost!==undefined&&s.cost!==null){
            parts.push(coin(s.cost,s.coins));
            said.push(s.cost>0?'Цена ₵ '+n(s.cost):s.cost<0?'Вернётся ₵ '+n(s.cost):'Бесплатно');
            if(s.cost>0&&Number.isFinite(s.coins)&&s.cost>s.coins)said.push('Не хватает монет');
        }
        const short=!bad&&!s.more&&s.cost>0&&Number.isFinite(s.coins)&&s.cost>s.coins;
        return {html:parts.join(''),label:said.join(', '),bad,short};
    }
    function show(el,state){
        const v=view(state);
        el.innerHTML=v.html;el.setAttribute('aria-label',v.label);
        el.classList.toggle('is-bad',v.bad);el.classList.toggle('is-short',v.short);
        return v;
    }
    globalThis.plotBadge={view,show};
})();
