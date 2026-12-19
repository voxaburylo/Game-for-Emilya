'use strict';
// Баланс экономики: главные «ручки» в одном месте (19.12.2026).
// Цель: любое занятие приносит примерно 20–40 ₵ в минуту, а большая покупка
// (трактор, квартира, машина) занимает 1–2 дня игры по полчаса.
// Цены самих вещей лежат рядом с ними (см. ECONOMY.md в корне репозитория),
// а здесь — то, что меняет баланс целиком. Файлы читают эти числа через
// globalThis.GameBalance и без него работают с теми же значениями.
const GameBalance=Object.freeze({
    keepCoins:30,                 // последние 30 ₵ не трогают счета, ремонт и стройка
    beds:{start:8,perLot:6},      // грядок у дома: 8, и ещё 6 за каждый купленный участок
    jobs:Object.freeze({          // подработки: сколько платят за один раз
        letters:40,               // «Разнести письма»
        clinicShift:36,           // смена помощника врача
        fireInspect:36,           // пожарный инспектор
        litterBin:5,              // мусор в урну, за штуку
        litterDump:6,             // мусор на свалку, за штуку
        litterJob:30,             // «Уборка»: бонус за 5 штук
        gardenContract:48         // заказ «вскопай 3 клетки» в саду
    }),
    business:Object.freeze({      // «Дом и бизнес» (property.js), смена = 3 минуты
        rate:1.5,                 // выручка помощника за смену ×1,5
        rent:1.5,                 // аренда ×1,5
        shifts:24                 // касса копит до 24 смен (72 минуты) без игрока
    }),
    lowCoins:40,                  // меньше — кошелёк мигает и подсказывает, где заработать
    // Лестница своего бизнеса (biz-ladder.js): от корзинки у калитки до большой компании.
    // need — сколько вещей нужно продать всего, чтобы открыть ступеньку; stars — звёзды дела
    // в городе; price — цена открытия; day — сколько касса набирает за день без игрока (максимум).
    // Ступеньки city/grow/company настраивает ветка «городской бизнес» (property.js).
    ladder:Object.freeze({
        steps:Object.freeze([
            Object.freeze({id:'basket',price:15,need:0,day:40}),
            Object.freeze({id:'stall',price:320,need:20,day:150}),
            Object.freeze({id:'seller',price:120,need:100,day:300}),
            Object.freeze({id:'city',price:700,need:250,day:500}),
            Object.freeze({id:'grow',price:1400,need:250,stars:1,day:800}),
            Object.freeze({id:'company',price:2800,need:250,stars:3,day:1200})
        ]),
        basket:Object.freeze({shelf:10,saleSeconds:60,offlineHours:24})  // корзинка: 10 вещей, 1 в минуту
    })
});
globalThis.GameBalance=GameBalance;
