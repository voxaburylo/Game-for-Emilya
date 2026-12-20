/* ==========================================================================
   Одна плитка-кнопка для всех меню (ui/tile.js + ui/tile.css), задача A3.
   Большая картинка вещи, цена монеткой, четыре вида:
     обычная · locked (не хватает монет: серая + замок) · owned (уже есть: галочка)
     · selected (выбрана: зелёная рамка).
   Плитка понятна без чтения: подпись маленькая снизу, всё главное — картинка и цвет.

   Как пользоваться (стройка, мебель, гараж, крыша):
     el.innerHTML = items.map(Tile.html).join('');        // строкой, как в build-menu.js
     или el.append(Tile.create({img, label, price}));      // готовой кнопкой
     Tile.refresh(el, coins);   // после смены монет: сама ставит/снимает замок
     Tile.set(btn, {selected:true}) / Tile.set(btn, {owned:true})
   Параметры: img (адрес картинки) или svg (разметка для действий без 3D-вещи), label,
   price (число монет, 0/пусто — без цены), owned, selected, locked (принудительно),
   coins (сколько монет у игрока: если меньше цены — locked), id (в data-id), size ('s' | 'l').
   Готовые библиотеки плиток не нашлись лёгкими и без сборки (Shoelace/Material тянут
   весь набор компонентов), а здесь ~80 строк — поэтому своё, на классах ui/theme.css.
   ========================================================================== */
(function(root){
    'use strict';
    // Монетка лежит рядом с этим файлом: адрес берём от самого tile.js, чтобы работало с любой страницы.
    const here=root.document?.currentScript?.src;
    const COIN=here?new URL('toys/coins.webp',here).href:'../ui/toys/coins.webp';
    const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const SAY={locked:'Не хватает монет',owned:'Уже есть',selected:'Выбрано'};
    const LOCK='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.2" fill="#fff" stroke="#5b5f63" stroke-width="1.6"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" fill="none" stroke="#5b5f63" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="15.2" r="1.6" fill="#5b5f63"/></svg>';
    const CHECK='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#2f7a52" stroke="#fff" stroke-width="2"/><path d="m7 12.4 3.2 3.2L17.2 8.6" fill="none" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const num=p=>{const n=+String(p??'').replace(/[^\d]/g,'');return Number.isFinite(n)?n:0;};

    /** Какой вид у плитки. Уже купленное не запирается, даже если монет мало. */
    function state(o={}){
        if(o.owned)return 'owned';
        const price=num(o.price);
        if(o.locked||(o.coins!=null&&price>0&&price>o.coins))return 'locked';
        return o.selected?'selected':'normal';
    }
    function cls(o,st){
        return 'ui-tile'+(o.size?' ui-tile--'+o.size:'')+(st==='locked'?' is-locked':'')+(st==='owned'?' is-owned':'')+((o.selected&&st!=='locked')?' is-selected':'');
    }
    function label(o,st){
        const extra=SAY[st]||'';
        const price=num(o.price);
        return [o.label,price&&st!=='owned'?price+' ₵':'',extra].filter(Boolean).join(' · ');
    }
    /** Плитка строкой HTML. */
    function html(o={}){
        const st=state(o),price=num(o.price);
        const pic=o.svg?`<i class="ui-tile-pic ui-tile-pic--svg">${o.svg}</i>`
            :`<i class="ui-tile-pic"><img loading="lazy" alt="" src="${esc(o.img||'')}"></i>`;
        return `<button type="button" class="${cls(o,st)}"${o.id!=null?` data-id="${esc(o.id)}"`:''}`+
            ` data-price="${price}" data-state="${st}" aria-pressed="${!!o.selected}"${st==='locked'?' aria-disabled="true"':''}`+
            ` aria-label="${esc(label(o,st))}" title="${esc(label(o,st))}">`+pic+
            `<b class="ui-tile-mark ui-tile-lock">${LOCK}</b><b class="ui-tile-mark ui-tile-check">${CHECK}</b>`+
            `<span class="ui-tile-name">${esc(o.label||'')}</span>`+
            (price?`<span class="ui-tile-price"><img alt="" src="${COIN}">${price}</span>`:'')+
            `</button>`;
    }
    /** Плитка готовой кнопкой (нужен document). onClick вызывается и для запертой — чтобы показать «копи ещё». */
    function create(o={}){
        const t=root.document.createElement('template');t.innerHTML=html(o);
        const b=t.content.firstElementChild;b._tile={...o};
        if(o.onClick)b.addEventListener('click',e=>o.onClick(e,b.dataset.state));
        return b;
    }
    /** Поменять вид одной плитки: Tile.set(btn,{selected:true,coins:120}). */
    function set(b,patch={}){
        const o=Object.assign(b._tile||{label:b.querySelector('.ui-tile-name')?.textContent,price:b.dataset.price,
            selected:b.getAttribute('aria-pressed')==='true',owned:b.dataset.state==='owned'},patch);
        b._tile=o;const st=state(o);
        b.className=cls(o,st);b.dataset.state=st;b.setAttribute('aria-pressed',String(!!o.selected));
        if(st==='locked')b.setAttribute('aria-disabled','true');else b.removeAttribute('aria-disabled');
        const l=label(o,st);b.setAttribute('aria-label',l);b.title=l;
        return st;
    }
    /** Пересчитать замки у всех плиток внутри el после смены монет. */
    function refresh(el,coins){
        el.querySelectorAll('.ui-tile').forEach(b=>set(b,{coins}));
    }
    root.Tile={html,create,set,refresh,state};
})(globalThis);
