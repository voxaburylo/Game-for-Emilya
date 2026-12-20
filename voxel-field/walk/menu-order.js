'use strict';
// Порядок вещей внутри группы меню (задача C2 гида, 20.12.2026):
// сначала то, на что хватает монет, потом от дешёвых к дорогим. Если цена одна —
// порядок из каталога (поле order в furniture/catalog.json), потом как было.
// Без DOM, чтобы проверять тестом: tests/menu-order.test.js.
function menuOrder(items,priceOf,coins){
    const has=Number.isFinite(coins);
    return items.map((it,i)=>({it,i,p:+priceOf(it)||0,o:it.order??1e9}))
        .sort((a,b)=>(has?((a.p>coins)-(b.p>coins)):0)||a.p-b.p||a.o-b.o||a.i-b.i)
        .map(x=>x.it);
}
if(typeof module!=='undefined')module.exports={menuOrder};
