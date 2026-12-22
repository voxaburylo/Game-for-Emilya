'use strict';
// Готовые здания со Sketchfab (CC BY 4.0), разрезанные по одному и ужатые для телефона
// (textures ≤1024, ≤768 у «facades»). Файлы: walk/city/houses/<id>.glb. Фасад смотрит на +z.
// Ставятся в режиме разработчика (city-editor.js, вкладка «Готовые дома»). Авторы — в models/CREDITS.md.
//   f — «European building facades», bean (alwayshasbean)
//   1–4 — «European Buildings Asset Pack 1–4», EddyNL
//   a — «Asian buildings set», g — «building» (граффити), s — «Low poly street gameready», k — «Monument to the little founders of Kyiv» (скан)
//   (присланы пользователем 12.12.2026, у a/g/s/k текстуры webp 512–1024, нормали убраны для лёгкости)
const cityModels=[{"id":"tenement","name":"Доходный дом","pack":"f","w":13.47,"d":8.43,"h":9.75,"solid":true},
    {"id":"narrow","name":"Узкий дом","pack":"f","w":7.85,"d":5.27,"h":9.75,"solid":true},
    {"id":"townhouse","name":"Городской дом","pack":"f","w":8.3,"d":8.03,"h":9.75,"solid":true},
    {"id":"guildhall","name":"Старинный зал","pack":1,"w":21.28,"d":28.17,"h":14.48,"solid":true},
    {"id":"tiled","name":"Дом с черепицей","pack":1,"w":6.32,"d":14.07,"h":9.09,"solid":true},
    {"id":"twin","name":"Два дома с кафе","pack":1,"w":8.28,"d":10.95,"h":10.31,"solid":true},
    {"id":"brick","name":"Кирпичный домик","pack":1,"w":5.5,"d":13.68,"h":9.58,"solid":true},
    {"id":"mansion","name":"Особняк","pack":1,"w":13.16,"d":16.33,"h":16.32,"solid":true},
    {"id":"stone","name":"Каменный дом","pack":1,"w":10.38,"d":12.74,"h":15.35,"solid":true},
    {"id":"pavilion","name":"Павильон","pack":2,"w":4.56,"d":4,"h":5.91,"solid":true},
    {"id":"townhall","name":"Ратуша с башней","pack":2,"w":7.78,"d":18.58,"h":19.88,"solid":true},
    {"id":"corner-shop","name":"Дом с магазином","pack":2,"w":6.98,"d":12.03,"h":10.39,"solid":true},
    {"id":"row","name":"Три дома в ряд","pack":2,"w":17.25,"d":14.99,"h":12.05,"solid":true},
    {"id":"slim","name":"Узкий дом с дверью","pack":2,"w":6.02,"d":16.09,"h":7.65,"solid":true},
    {"id":"flowers","name":"Дом с цветами","pack":2,"w":7.94,"d":14.16,"h":14.55,"solid":true},
    {"id":"hotel","name":"Гостиница","pack":2,"w":17.67,"d":19.5,"h":11.14,"solid":true},
    {"id":"red","name":"Красный дом","pack":2,"w":8.94,"d":15.92,"h":14.09,"solid":true},
    {"id":"villa","name":"Вилла","pack":4,"w":13.11,"d":26.98,"h":15.64,"solid":true},
    {"id":"museum","name":"Музей","pack":4,"w":30.85,"d":25.69,"h":8.83,"solid":true},
    {"id":"bandstand","name":"Беседка большая","pack":3,"w":12.01,"d":12.75,"h":9.71,"solid":true},
    {"id":"gazebo","name":"Беседка","pack":3,"w":4.5,"d":4.5,"h":3.55,"solid":true},
    {"id":"rotunda","name":"Ротонда","pack":3,"w":5.34,"d":4.68,"h":5.95,"solid":true},
    {"id":"gate","name":"Ворота с оградой","pack":3,"w":6.46,"d":5.83,"h":3.78,"solid":false},
    {"id":"gate2","name":"Ворота","pack":3,"w":7.4,"d":5.07,"h":3.78,"solid":false},
    {"id":"footbridge","name":"Мостик","pack":3,"w":6.42,"d":1.86,"h":2.56,"solid":false},
    {"id":"asia-tall","name":"Азиатский дом высокий","pack":"a","w":16.4,"d":14.26,"h":18.36,"solid":true},
    {"id":"asia-shop","name":"Азиатский дом с лавками","pack":"a","w":16.24,"d":14.16,"h":15.72,"solid":true},
    {"id":"asia-mid","name":"Азиатский кирпичный дом","pack":"a","w":15.48,"d":12.24,"h":15.13,"solid":true},
    {"id":"asia-low","name":"Азиатская лавка","pack":"a","w":8.42,"d":12.82,"h":7.94,"solid":true},
    {"id":"asia-row","name":"Азиатский дом с балконом","pack":"a","w":18.94,"d":9.22,"h":11.16,"solid":true},
    // The same model file as "tenement", under its own id: the flat on the boulevard is found by model.
    {"id":"arcade","file":"tenement","name":"Доходный дом","pack":"f","w":13.47,"d":8.43,"h":9.75,"solid":true},
    {"id":"graffiti","name":"Дом с граффити","pack":"g","w":13.2,"d":6.82,"h":11.03,"solid":true},
    {"id":"street","name":"Кусок улицы (макет)","pack":"s","w":12.2,"d":15.34,"h":6.04,"solid":false},
    {"id":"monument","name":"Памятник основателям Киева","pack":"k","w":3.94,"d":3.98,"h":1.09,"solid":true}];
