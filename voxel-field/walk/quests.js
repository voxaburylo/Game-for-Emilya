'use strict';
// Задания игры:
//  1. «Новый житель» — сюжетная цепочка для новичка;
//  2. приключения — двенадцать коротких цепочек (лес, грибы, лошадь, ферма, город, дом, своё дело, кошелёк, друзья,
//     питомец, гонки, школа),
//     они идут одновременно, каждая своим шагом;
//  3. три задания дня и сундук: каждый открытый сундук — шаг по дорожке из семи, в конце подарок для дома.
//     Пропущенные дни ничего не отнимают (22.12.2026);
//  4. долгие цели со ступенями 🥉🥈🥇.
// Файл только наблюдает за игрой (рюкзак, монеты, стройка, мебель, ферма, земля, звери,
// город, район) и не меняет её правил. Свои данные хранит отдельно от сохранения участка.
const questStorage='riverside.walk.quests.v1';
const questBedIds=['GothicBed_01','old_bed_frame','vintage_day_bed'];

// Все награды в одном месте: их легко поменять.
const questRewards=Object.freeze({
    chest:{coins:30,xp:20,steps:7},   // сундук дня: поровну каждый день, седьмой вместо монет дарит вещь
    tiers:[{name:'🥉',coins:25,xp:20},{name:'🥈',coins:75,xp:50},{name:'🥇',coins:200,xp:120}],
    chainDone:{coins:60,xp:50}                                     // бонус за всю цепочку приключения
});

// Шаг: count — счётчик (см. counter()), need — сколько прибавить с начала шага.
// Счётчики из questPresence засчитываются сразу, если условие уже выполнено.
// own:true — засчитывается и то, что игрок сделал раньше (построил дом до задания, уже поел…).
// gift — подарок, open — кнопка «куда нажать».
const storySteps=[
    {id:'spade',title:'Купи лопату',hint:'Предметы → Инструменты → Лопата.',count:'spadeOwned',need:1,coins:10,xp:10,open:'tools'},
    {id:'dig',title:'Вскопай грядку',hint:'Коснись земли рядом с домом и выбери «Вскопать».',count:'dug',need:1,own:true,coins:10,xp:10},
    {id:'carrot',title:'Посади морковь',hint:'Коснись вскопанной грядки и выбери «Морковь».',count:'carrotSown',need:1,coins:12,xp:10},
    {id:'harvest',title:'Собери урожай',hint:'Подожди, пока вырастет, и коснись значка над грядкой.',count:'picked',need:1,own:true,coins:15,xp:15,gift:'rod'},
    {id:'fish',title:'Поймай 3 рыбы',hint:'Подойди к реке и коснись воды, чтобы забросить удочку.',count:'caught',need:3,own:true,coins:15,xp:15},
    {id:'soup',title:'Приготовь блюдо',hint:'Коснись плиты и выбери картинку блюда.',count:'cooked',need:1,own:true,coins:15,xp:15,open:'cook'},
    {id:'eat',title:'Поешь',hint:'Открой рюкзак и выбери любую еду. В кафе тоже можно.',count:'ate',need:1,own:true,coins:10,xp:10,open:'bag'},
    {id:'sell',title:'Продай что-нибудь через телефон',hint:'Телефон → Продажа. Выбери овощ или рыбу и подтверди цену.',count:'sold',need:1,own:true,coins:10,xp:10,open:'phone'},
    {id:'job',title:'Выполни подработку в саду',hint:'Профессии → Сад: «Взять заказ», вскопай 3 клетки или собери 3 урожая и получи оплату.',count:'jobs',need:1,own:true,coins:15,xp:20,open:'work'},
    {id:'foundation',title:'Заложи фундамент комнаты',hint:'Предметы → Стройка → Фундамент. Нужно 4 клетки.',count:'foundation',need:4,own:true,coins:20,xp:20,open:'foundations'},
    {id:'walls',title:'Построй стены комнаты',hint:'Предметы → Стройка → Стены. Поставь 4 стены вокруг фундамента.',count:'walls',need:4,own:true,coins:25,xp:25,open:'walls'},
    {id:'bed',title:'Поставь кровать',hint:'Предметы → Мебель → Спальня → любая кровать.',count:'bedsPlaced',need:1,own:true,coins:15,xp:15,open:'furniture'},
    {id:'sleep',title:'Поспи в кровати',hint:'Коснись кровати и выбери «Поспать».',count:'slept',need:1,own:true,coins:15,xp:20,sleep:true},
    {id:'crops',title:'Собери 5 урожаев',hint:'Посади несколько грядок сразу — так быстрее.',count:'picked',need:5,coins:25,xp:25},
    {id:'travel',title:'Сходи в соседний район',hint:'Меню → Карта. Выбери другой район.',count:'travels',need:1,coins:20,xp:20,open:'map'},
    {id:'home',title:'Вернись домой',hint:'Меню → «Домой» или снова карта районов.',count:'atHome',need:1,coins:40,xp:40,open:'home'}
];

// Приключения. Все идут одновременно: каждая цепочка ждёт своего следующего шага.
const questChains=[
    {id:'forest',icon:'🌲',name:'Лесная тропа',steps:[
        {title:'Дойди до Соснового бора',hint:'Карта районов → «Сосновый бор».',count:'inPineForest',need:1,coins:15,xp:15,open:'map'},
        {title:'Собери 10 черники',hint:'Ищи кустики с синими ягодами в лесу и касайся их.',count:'got:bilberry',need:10,coins:20,xp:20},
        {title:'Купи топор',hint:'Предметы → Инструменты → Топор.',count:'axeOwned',need:1,coins:10,xp:10,open:'tools'},
        {title:'Сруби дерево',hint:'Коснись дерева и выбери «Срубить дерево».',count:'felled',need:1,coins:15,xp:15},
        {title:'Подбери брёвна',hint:'Коснись брёвен на земле.',count:'logsGot',need:3,coins:10,xp:10},
        {title:'Сделай мебель из брёвен',hint:'Подойди к пеньку у дома, коснись значка и выбери картинку.',count:'crafted',need:1,coins:15,xp:15,pic:'icons/furniture/wooden_stool_01.webp'}]},
    {id:'mushrooms',icon:'🍄',name:'Грибная гора',steps:[
        {title:'Поднимись на Грибную гору',hint:'Карта районов → «Грибная гора». Или иди по дороге на Северные холмы и сверни на тропу в гору.',count:'onMountain',need:1,coins:15,xp:15,open:'map'},
        {title:'Собери 5 грибов',hint:'Грибы прячутся под ёлками на склонах. Коснись гриба — житель срежет его.',count:'mushrooms',need:5,coins:20,xp:20},
        {title:'Найди мухомор и не трогай его',hint:'Красная шляпка в белых точках. Коснись, чтобы рассмотреть: он ядовитый, его не берут.',count:'amanitaSeen',need:1,coins:10,xp:15},
        {title:'Найди 3 белых гриба',hint:'Белый гриб — коричневая шляпка и толстая светлая ножка. Чаще растёт повыше, ближе к макушке.',count:'got:porcini',need:3,coins:25,xp:25},
        {title:'Продай 5 грибов',hint:'Меню → Телефон → гриб. Белые стоят дороже всех.',count:'soldMushrooms',need:5,coins:20,xp:20,open:'phone'}]},
    {id:'horse',icon:'🐴',name:'Друг-лошадь',steps:[
        {title:'Вырасти морковку для лошади',hint:'Посади морковь и собери. Лошади её любят.',count:'got:carrot',need:1,coins:10,xp:10},
        {title:'Угости дикую лошадь',hint:'Лошадь пасётся недалеко от дома. Подойди медленно и угости из рюкзака.',count:'horseTrust',need:1,coins:15,xp:15},
        {title:'Приручи лошадь',hint:'Угощай её, пока она не станет ручной.',count:'horseTamed',need:1,coins:40,xp:40},
        {title:'Приручи ещё одного зверя',hint:'Косули любят капусту, лисы — яйца и рыбу.',count:'tamed',need:2,coins:40,xp:40}]},
    {id:'farm',icon:'🐔',name:'Своя ферма',steps:[
        {title:'Поставь курятник',hint:'Предметы → Ферма → Курятник. В нём сразу 3 курицы.',count:'coops',need:1,coins:20,xp:20,open:'farm'},
        {title:'Построй загон из забора',hint:'Обнеси курятник забором с калиткой, иначе куры разбегутся.',count:'fences',need:8,coins:15,xp:15,open:'farm'},
        {title:'Покорми кур',hint:'Коснись курятника: нужна одна пшеница с огорода.',count:'feeds',need:1,coins:10,xp:10},
        {title:'Собери 6 яиц',hint:'Сытые куры в загоне несут по яйцу раз в 3 минуты.',count:'got:egg',need:6,coins:20,xp:20},
        {title:'Продай 3 яйца',hint:'Меню → Телефон → Яйцо.',count:'sold:egg',need:3,coins:15,xp:15,open:'phone'}]},
    {id:'city',icon:'🏙',name:'Город «Центр»',steps:[
        {title:'Дойди до города «Центр»',hint:'Иди по дороге через мост или выбери «Центр» на карте районов.',count:'inCity',need:1,coins:15,xp:15,open:'map'},
        {title:'Зайди в магазин',hint:'Подойди к двери магазина и нажми «Войти».',count:'inside:🛒',need:1,coins:10,xp:10},
        {title:'Зайди в кафе',hint:'Кафе тоже на площади с фонтаном.',count:'inside:☕',need:1,coins:10,xp:10},
        {title:'Разнеси письма',hint:'Доска объявлений на площади → «Разнести письма».',count:'letters',need:1,coins:20,xp:20},
        {title:'Побывай в 4 зданиях города',hint:'Пекарня, офис, больница, школа…',count:'insides',need:4,coins:25,xp:25}]},
    {id:'house',icon:'🏠',name:'Свой дом',steps:[
        {title:'Поставь крышу',hint:'Крыша появляется сама над закрытой комнатой: замкни стены.',count:'roof',need:1,coins:20,xp:20,open:'building'},
        {title:'Построй 12 стен',hint:'Вторая комната: Стройка → «Комната» или стены по одной.',count:'walls',need:12,coins:25,xp:25,open:'building'},
        {title:'Обставь кухню: 3 предмета',hint:'Предметы → Мебель → Кухня.',count:'furn:Кухня',need:3,coins:20,xp:20,open:'furniture'},
        {title:'Обставь спальню: 3 предмета',hint:'Предметы → Мебель → Спальня.',count:'furn:Спальня',need:3,coins:20,xp:20,open:'furniture'},
        {title:'Поставь 10 предметов мебели',hint:'Гостиная, свет, декор — что нравится.',count:'furniture',need:10,coins:30,xp:30,open:'furniture'}]},
    {id:'business',icon:'💼',name:'Своё дело',steps:[
        {title:'Купи кусок земли у дома',hint:'Подойди к табличке «Продаётся» рядом с участком.',count:'homeLots',need:1,coins:20,xp:20},
        {title:'Купи участок под бизнес',hint:'Участки есть в городе и в конце дорог в районах.',count:'bizLots',need:1,coins:25,xp:25},
        {title:'Открой лавку',hint:'На своём участке выбери: овощная, рыбная лавка или ресторан.',count:'shops',need:1,coins:30,xp:30,open:'ladder'},
        {title:'Выложи товар на прилавок',hint:'У лавки: выложи урожай или рыбу из рюкзака.',count:'stocked',need:1,coins:10,xp:10,open:'ladder'},
        {title:'Забери выручку',hint:'Покупатели берут товар даже без тебя. Деньги копятся в кассе.',count:'collects',need:1,coins:20,xp:20,open:'ladder'}]},
    {id:'money',icon:'🐷',name:'Кошелёк и мечты',steps:[
        {title:'Положи монеты в копилку',hint:'Нажми на монеты вверху слева → Копилка.',count:'saved',need:1,coins:10,xp:15,open:'wallet'},
        {title:'Оплати счёт за дом',hint:'Счёт за свет и воду приходит сам раз в день, когда заходишь в игру.',count:'bills',need:1,coins:10,xp:10,open:'wallet'},
        {title:'Дождись, пока копилка подрастёт',hint:'Каждый новый день деньги в копилке растут на 3%.',count:'piggyGrew',need:1,coins:15,xp:15,open:'wallet'},
        {title:'Исполни мечту',hint:'Кошелёк → выбери мечту и копи на неё.',count:'dreams',need:1,coins:50,xp:40,open:'wallet'}]},
    {id:'friends',icon:'🤝',name:'Друзья',steps:[
        {title:'Добавь друга',hint:'Меню → Друзья. Нужен аккаунт и игра по сети.',count:'friendsMade',need:1,coins:20,xp:20,open:'friends'},
        {title:'Сходи в гости к игроку',hint:'Карта районов → «В гости: …».',count:'visits',need:1,coins:20,xp:20,open:'map'},
        {title:'Позвони другу',hint:'«👥 Друзья» → 📞 рядом с другом, который в игре.',count:'calls',need:1,coins:15,xp:15,open:'friends'}]},
    // 22.12: истории на потом, когда первые задания пройдены. Награда — опыт и вещь для дома (thing), не монеты.
    // pic — картинка шага для тех, кто не читает.
    {id:'pets',icon:'🐾',name:'Мой питомец',thing:'sofa_03',steps:[
        {title:'Заведи кошку или собаку',hint:'Телефон → Питомцы.',count:'pets',need:1,xp:20,open:'pets',pic:'../ui/toys/cat.webp'},
        {title:'Поставь питомцу миску',hint:'Предметы → Мебель → Домашние звери.',count:'placed:pet_bowl',need:1,xp:15,open:'furniture',pic:'icons/furniture/pet_bowl.webp'},
        {title:'Поставь питомцу лежанку',hint:'Предметы → Мебель → Домашние звери.',count:'placed:pet_bed',need:1,xp:15,open:'furniture',pic:'icons/furniture/pet_bed.webp'},
        {title:'Подружись с питомцем',hint:'Коснись питомца: гладь его, корми и играй с ним.',count:'petLove',need:60,xp:30,pic:'icons/pics/hug.webp'},
        {title:'Стань питомцу лучшим другом',hint:'Заботься о питомце три дня: корми, гладь и играй.',count:'petDays',need:3,xp:50,pic:'icons/pics/heart2.webp'}]},
    {id:'race',icon:'🏁',name:'Гонщик',thing:'metal_tool_chest',steps:[
        {title:'Проедь гонку до финиша',hint:'Нажми 🏁 у въезда на автодром: машину дадут бесплатно.',count:'raceRuns',need:1,xp:20,pic:'icons/pics/car.webp'},
        {title:'Попробуй дрифт',hint:'Нажми 🏁 у въезда на автодром и выбери машину с дымом.',count:'raceKind:drift',need:1,xp:20,pic:'icons/pics/retry.webp'},
        {title:'Погоняйся с соперниками',hint:'Нажми 🏁 у въезда на автодром и выбери «Соперники».',count:'raceVs',need:1,xp:25,pic:'icons/pics/rocket.webp'},
        {title:'Приедь первым или вторым',hint:'Тормози перед поворотом и разгоняйся после него.',count:'racePodium',need:1,xp:35,pic:'../ui/toys/medal.webp'},
        {title:'Победи в гонке',hint:'Приедь к финишу раньше всех.',count:'raceWins',need:1,xp:50,pic:'icons/pics/crown.webp'}]},
    {id:'school',icon:'🎒',name:'Школа',thing:'wooden_bookshelf_worn',steps:[
        {title:'Зайди в школу',hint:'Школа стоит в городе «Центр».',count:'inside:🎒',need:1,xp:15,pic:'../ui/toys/school.webp'},
        {title:'Пройди один урок',hint:'Выбери картинку предмета и сделай пять заданий.',count:'lessons',need:1,xp:20,pic:'../ui/toys/pencil.webp'},
        {title:'Получи пятёрку',hint:'Сделай все задания урока без ошибок.',count:'lessonFive',need:1,xp:25,pic:'icons/pics/star.webp'},
        {title:'Пройди уроки по 3 предметам',hint:'После урока выбери другой предмет.',count:'subjects',need:3,xp:30,pic:'../ui/toys/book.webp'},
        {title:'Пройди все 6 предметов',hint:'После урока выбери другой предмет.',count:'subjects',need:6,xp:50,pic:'../ui/toys/backpack.webp'}]}
];

// Картинка каждого шага, у которого нет своей pic: ребёнок понимает, что делать, без чтения (31.12.2026).
const questArt={
    spadeOwned:'../ui/toys/spade.webp',dug:'icons/garden/dug.webp',carrotSown:'../ui/toys/seeds.webp',picked:'icons/garden/harvest.webp',
    caught:'../ui/toys/fish.webp',cooked:'icons/acts/cook.webp',ate:'icons/acts/eat.webp',sold:'../ui/toys/coins.webp',jobs:'icons/garden/dug.webp',
    foundation:'icons/foundations/stone.webp',walls:'icons/walls/aged-brick.webp',bedsPlaced:'icons/furniture/GothicBed_01.webp',
    slept:'icons/acts/sleep.webp',travels:'../ui/toys/map_pin.webp',atHome:'../ui/toys/house.webp',
    inPineForest:'icons/pics/tree.webp','got:bilberry':'models/harvest-bilberry.png',axeOwned:'../ui/toys/axe.webp',felled:'../ui/toys/axe.webp',logsGot:'../ui/toys/logs.webp',
    onMountain:'icons/pics/mountain.webp',mushrooms:'icons/wild/porcini.webp',amanitaSeen:'icons/wild/amanita-no.webp','got:porcini':'icons/wild/porcini.webp',soldMushrooms:'icons/wild/porcini.webp',
    'got:carrot':'icons/pics/carrot.webp',horseTrust:'icons/pics/horse.webp',horseTamed:'icons/pics/horse.webp',tamed:'../ui/toys/paw.webp',
    coops:'icons/farm/coop.webp',fences:'icons/farm/fence-wood.webp',feeds:'icons/pics/wheat.webp','got:egg':'../ui/toys/egg.webp','sold:egg':'../ui/toys/egg.webp',
    inCity:'icons/places/office.webp','inside:🛒':'icons/places/shop.webp','inside:☕':'icons/places/cafe.webp',letters:'../ui/toys/mail.webp',insides:'icons/pics/door.webp',
    roof:'../ui/toys/house.webp','furn:Кухня':'icons/furniture/electric_stove.webp','furn:Спальня':'icons/furniture/GothicBed_01.webp',furniture:'icons/furniture/sofa_03.webp',
    homeLots:'../ui/toys/garden.webp',bizLots:'../ui/toys/market.webp',basketSold:'icons/pics/basket.webp',shops:'../ui/toys/market.webp',stocked:'icons/pics/basket.webp',collects:'../ui/toys/coins.webp',
    saved:'../ui/toys/piggy.webp',bills:'../ui/toys/mail.webp',piggyGrew:'../ui/toys/piggy.webp',dreams:'../ui/toys/stars.webp',
    friendsMade:'icons/pics/handshake.webp',visits:'icons/pics/house2.webp',calls:'../ui/toys/phone.webp'
};
const questPicture=step=>step?.pic||questArt[step?.count]||'../ui/toys/flag.webp';
// Кнопка «куда нажать» — картинкой того окна, которое она откроет.
const questDoors={tools:'../ui/toys/tools.webp',bag:'../ui/toys/backpack.webp',phone:'../ui/toys/phone.webp',building:'../ui/toys/tools.webp',
    foundations:'icons/foundations/stone.webp',walls:'icons/walls/aged-brick.webp',furniture:'icons/pics/bed.webp',farm:'../ui/toys/hen.webp',
    map:'../ui/toys/map_pin.webp',home:'../ui/toys/house.webp',wallet:'../ui/toys/wallet.webp',work:'../ui/toys/tools.webp',ladder:'../ui/toys/abacus.webp',
    pets:'../ui/toys/paw.webp',friends:'icons/pics/handshake.webp'};

// Долгие цели: счётчик за всё время и три ступени.
const questGoals=[
    {id:'harvest',icon:'🥕',name:'Огородник',hint:'урожаев собрано',count:'picked',tiers:[50,200,1000]},
    {id:'fisher',icon:'🎣',name:'Рыбак',hint:'рыб поймано',count:'caught',tiers:[20,100,500]},
    {id:'fishKinds',icon:'🐟',name:'Все виды рыбы',hint:'видов рыбы поймано',count:'fishKinds',tiers:[3,6,10]},
    {id:'travel',icon:'🧭',name:'Путешественник',hint:'районов посещено',count:'districts',tiers:[3,6,10]},
    {id:'tamer',icon:'🐾',name:'Друг зверей',hint:'зверей приручено',count:'tamed',tiers:[1,3,5]},
    {id:'rich',icon:'💰',name:'Богач',hint:'монет заработано',count:'earned',tiers:[1000,10000,50000]},
    {id:'builder',icon:'🧱',name:'Строитель',hint:'стен построено',count:'walls',tiers:[12,40,100]},
    {id:'cook',icon:'🍲',name:'Повар',hint:'блюд приготовлено',count:'cooked',tiers:[5,30,150]},
    {id:'berries',icon:'🫐',name:'Ягодник',hint:'черники собрано',count:'got:bilberry',tiers:[20,100,500]},
    {id:'mushrooms',icon:'🍄',name:'Грибник',hint:'грибов собрано',count:'mushrooms',tiers:[25,150,600]},
    {id:'eggs',icon:'🥚',name:'Птичница',hint:'яиц собрано',count:'got:egg',tiers:[12,100,500]},
    {id:'wood',icon:'🪓',name:'Лесоруб',hint:'деревьев срублено',count:'felled',tiers:[5,25,100]},
    {id:'post',icon:'📮',name:'Почтальон',hint:'раз разнесены письма',count:'letters',tiers:[1,10,50]},
    {id:'trade',icon:'🏪',name:'Хозяин лавки',hint:'раз забрана выручка',count:'collects',tiers:[1,10,50]}
];

// Подарки за уровень героя: [уровень, вещь из furniture/catalog.json]. Открываются по очереди.
const questLevelGifts=[[5,'hall_doormat'],[10,'vintage_oil_lamp'],[15,'wall_clock'],[20,'Ottoman_01'],[30,'desk_lamp_arm_01'],
    [40,'Rockingchair_01'],[55,'side_table_01'],[70,'Television_01'],[90,'ornate_mirror_01'],[120,'Chandelier_01'],
    [150,'ClassicConsole_01'],[200,'vintage_grandfather_clock_01']];
// Вещь на память за золотую медаль 🥇: видно дома, а не только в списке.
const questGoldGifts={harvest:'gallinera_table',fisher:'fancy_picture_frame_01',fishKinds:'hanging_picture_frame_02',travel:'wooden_display_shelves_01',
    tamer:'pet_bed',rich:'gallinera_chair',builder:'GothicCabinet_01',cook:'painted_wooden_cabinet',berries:'GreenChair_01',
    mushrooms:'chinese_cabinet',eggs:'painted_wooden_bench',wood:'scandinavian_masonry_heater',post:'mid_century_lounge_chair',trade:'sofa_02'};

// Ежедневные: каждый день три разных из этого списка. need зависит от дня.
// requires — без чего задание не выпадает.
const dailyPool=[
    {id:'sellVeg',title:n=>'Продай '+n+' '+questWord(n,'овощ','овоща','овощей'),count:'soldVeg',needs:[5,8,10],pic:'../ui/toys/market.webp',open:'phone',sell:true},
    {id:'pick',title:n=>'Собери '+n+' '+questWord(n,'урожай','урожая','урожаев'),count:'picked',needs:[4,6,8],pic:'icons/garden/harvest.webp',open:'garden'},
    {id:'fish',title:n=>'Поймай '+n+' '+questWord(n,'рыбу','рыбы','рыб'),count:'caught',needs:[2,3,5],requires:'rod',pic:'../ui/toys/fish.webp',open:'home'},
    {id:'cook',title:n=>'Приготовь '+n+' '+questWord(n,'блюдо','блюда','блюд'),count:'cooked',needs:[2,3],requires:'stove',pic:'../ui/toys/dish.webp',open:'cook'},
    {id:'dig',title:n=>'Вскопай '+n+' '+questWord(n,'клетку','клетки','клеток'),count:'dug',needs:[4,6,8],requires:'dig',pic:'icons/garden/dug.webp',open:'garden'},
    {id:'sow',title:n=>'Посади '+n+' '+questWord(n,'растение','растения','растений'),count:'sown',needs:[4,6,8],pic:'../ui/toys/seeds.webp',open:'garden'},
    {id:'job',title:()=>'Выполни подработку в саду',count:'jobs',needs:[1],pic:'../ui/toys/spade.webp',open:'work'},
    {id:'travel',title:n=>n>1?'Побывай в '+n+' других районах':'Сходи в другой район',count:'travels',needs:[1,2],pic:'../ui/toys/map_pin.webp',open:'map'},
    {id:'sellFish',title:n=>'Продай '+n+' '+questWord(n,'рыбу','рыбы','рыб'),count:'soldFish',needs:[2,3],requires:'rod',pic:'models/catch-carp.webp',open:'phone',sell:true},
    {id:'berries',title:n=>'Собери '+n+' черники',count:'got:bilberry',needs:[5,10,15],pic:'models/harvest-bilberry.png',open:'map'},
    {id:'mushrooms',title:n=>'Собери '+n+' '+questWord(n,'гриб','гриба','грибов')+' на Грибной горе',count:'mushrooms',needs:[4,6,8],pic:'icons/wild/porcini.webp',open:'map'},
    {id:'eggs',title:n=>'Собери '+n+' '+questWord(n,'яйцо','яйца','яиц'),count:'got:egg',needs:[3,6],requires:'coop',pic:'../ui/toys/egg.webp',open:'home'},
    {id:'letters',title:()=>'Разнеси письма в городе',count:'letters',needs:[1],pic:'../ui/toys/mail.webp',open:'map'},
    {id:'chop',title:n=>'Сруби '+n+' '+questWord(n,'дерево','дерева','деревьев'),count:'felled',needs:[2,3],requires:'axe',pic:'../ui/toys/axe.webp',open:'tools'},
    {id:'shopVisit',title:n=>n>1?'Зайди в '+n+' здания города':'Зайди в любое здание города',count:'insideVisits',needs:[1,2],pic:'../ui/toys/bag.webp',open:'map'},
    // Только зимой: зимний праздник у дома (winter-fest.js).
    {id:'snowman',title:()=>'Слепи снеговика',count:'snowmen',needs:[1],requires:'fest',pic:'icons/pics/snowman.webp',open:'fest'},
    {id:'firTree',title:()=>'Наряди ёлку',count:'firTrees',needs:[1],requires:'fest',spot:'firTree',pic:'icons/album/fir-tree.webp',open:'fest'},
    {id:'iceFish',title:n=>'Поймай '+n+' '+questWord(n,'рыбу','рыбы','рыб')+' в лунке',count:'iceFish',needs:[2,3],requires:'fest',spot:'iceFish',pic:'icons/pics/fish.webp',open:'fest'}
];
// В приключениях засчитывается всё, что уже сделано: дважды строить и кормить не просим.
for(const chain of questChains)for(const step of chain.steps)step.own=true;
// Зимой огород спит. Новичок в это время строит дом: эти шаги можно пройти раньше очереди.
const winterSteps=['foundation','walls','bed','sleep'];
// Здания города: вид здания (city.js) → значок, под которым он записан в заданиях.
const questPlaces={shop:'🛒',cafe:'☕',bakery:'🥐',office:'🗂️',hospital:'🏥',police:'🚓',fire:'🚒',school:'🎒',post:'📦'};
function questWord(n,one,few,many){
    const a=n%10,b=n%100;
    return a===1&&b!==11?one:a>=2&&a<=4&&(b<12||b>14)?few:many;
}
function questDay(date=new Date()){
    return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
}
// Шаг дорожки сундука (0–6) из старой серии дней: никто не начинает с начала.
function questPath(state){
    const p=state.path;
    if(p&&Number.isInteger(p.step)&&p.step>=0&&p.step<questRewards.chest.steps)return {step:p.step,laps:Math.max(0,p.laps|0)};
    const max=questRewards.chest.steps,days=Math.min(max,Math.max(0,state.streak?.days|0));
    return {step:days?(state.daily?.opened?days%max:days-1):0,laps:0};
}
// Три разных задания. Вчерашние не повторяются, пока хватает других.
function pickDailies(pool,yesterday,random){
    const fresh=pool.filter(t=>!yesterday.includes(t.id));
    const from=[fresh,pool.filter(t=>yesterday.includes(t.id))],tasks=[];
    for(const list of from)while(tasks.length<3&&list.length){
        const t=list.splice(Math.floor(random()*list.length),1)[0];
        if(tasks.some(x=>x.count===t.count))continue;
        tasks.push({id:t.id,count:t.count,need:t.needs[Math.floor(random()*t.needs.length)]});
    }
    return tasks;
}
// Одинаковый «случайный» выбор на весь день, даже если перезагрузить страницу.
function questRandom(seed){
    let h=2166136261;for(const c of seed)h=Math.imul(h^c.charCodeAt(0),16777619);
    return ()=>{h=Math.imul(h^h>>>15,2246822507);h=Math.imul(h^h>>>13,3266489909);return ((h^=h>>>16)>>>0)/4294967296;};
}
const questMushrooms=['porcini','boletus','chanterelle'];   // съедобные грибы (mushrooms.js)
const questPresence=new Set(['spadeOwned','carrotSown','atHome','axeOwned','inPineForest','onMountain','inCity','horseTamed','roof','homeLots','bizLots','shops','stocked']);

// Keep story indices and rewards intact while outdoor tasks are unavailable.
const seasonalCounters=new Set(['dug','carrotSown','picked','sown','jobs','caught',
    'got:bilberry','mushrooms','amanitaSeen','got:porcini','got:carrot']);
const questPaused=step=>!!(globalThis.WorldWeather?.winter&&step&&seasonalCounters.has(step.count));
function availableDailies(has){
    return dailyPool.filter(t=>(!t.requires||has[t.requires])&&(!t.spot||!has.spots||!!has.spots[t.spot])&&!questPaused(t)&&
        !(globalThis.WorldWeather?.winter&&['soldVeg','soldFish','cooked'].includes(t.count)));
}

// Первый участок бесплатный. Зеркало в land.v1 впервые записывается
// и при покупке корзинки, поэтому считаем только расширение владений.
// Плашка района уже переведена (ui/uk.js): «Сосновый бор» там пишется «Сосновий бір».
// Сравниваем и с русским именем из кода, и с его переводом.
function questDistrictIs(shown,ru){return !!shown&&(shown===ru||shown===globalThis.ukTr?.(ru));}
function questExtraLots(owned){
    const count=(globalThis.Homestead?.visiting?globalThis.HomeHood.plots.length:globalThis.Homestead?.mine?.size)??new Set(owned.filter(id=>/^(home|d\d+)-\d+-\d+$/.test(id))).size;
    return Math.max(0,count-1);
}

function createQuests(earth,{showPage=()=>{},openBag=null}={}){
    const family=earth.family,find=id=>document.getElementById(id);
    let state;
    try{state=JSON.parse(localStorage.getItem(questStorage)||'null');}catch{state=null;}
    if(!state||typeof state!=='object')state={};
    state.counts={caught:0,cooked:0,ate:0,sold:0,soldVeg:0,soldFish:0,jobs:0,travels:0,slept:0,
        logsGot:0,logsSold:0,crafted:0,feeds:0,saved:0,bills:0,piggyGrew:0,dreams:0,letters:0,collects:0,friendsMade:0,visits:0,calls:0,insideVisits:0,earned:0,amanitaSeen:0,snowmen:0,firTrees:0,iceFish:0,raceRuns:0,raceVs:0,racePodium:0,raceWins:0,...state.counts};
    state.got={...state.got};state.soldItems={...state.soldItems};
    state.story={step:0,base:null,...state.story};
    if(!Array.isArray(state.story.early))state.story.early=[];
    state.story.baseFor??=state.story.base===null?null:storySteps[state.story.step]?.id;
    state.chains=state.chains&&typeof state.chains==='object'?state.chains:{};
    state.goals=state.goals&&typeof state.goals==='object'?state.goals:{};
    state.visited=Array.isArray(state.visited)?state.visited:[];
    state.insides=Array.isArray(state.insides)?state.insides:[];
    state.raceKinds=Array.isArray(state.raceKinds)?state.raceKinds:[];
    state.things=Array.isArray(state.things)?state.things:[];   // вещи за пройденные истории, ещё не выданные
    state.goldGifts=Array.isArray(state.goldGifts)?state.goldGifts:[];
    state.path=questPath(state);delete state.streak;
    function save(){try{localStorage.setItem(questStorage,JSON.stringify(state));}catch{}}
    const read=key=>{try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}};

    // Каталог мебели: чтобы знать, какой предмет кухонный, а какой — спальный.
    let furnitureCats={};
    fetch('furniture/catalog.json').then(r=>r.json()).then(list=>{furnitureCats=Object.fromEntries(list.map(i=>[i.id,i.cat]));lastKey='';}).catch(()=>{});

    // Дом и мебель соседей лежат в той же записи (общая долина): в задания идёт только своё.
    const land=()=>globalThis.Homestead;
    const ownFurniture=()=>(read('riverside.walk.furniture.v1')||[]).filter(f=>!land()?.foreign?.(f.x,f.z));

    let district='';
    function inDistrict(ru){return questDistrictIs(district,ru)?1:0;}
    function readDistrict(){return (find('district-chip')?.textContent||'').replace('📍','').trim();}
    function animals(){
        const saved=read('riverside.walk.animals.v1')||{},types=typeof forestHabitats!=='undefined'?forestHabitats.map(h=>h[0]):[];
        return Object.entries(saved).map(([i,a])=>({type:types[i],trust:a?.trust|0,tamed:!!a?.tamed}));
    }
    // Текущее значение каждого счётчика. Часть берётся прямо из игры, часть
    // (продажи, готовка, поездки) досчитывается по изменениям в observe().
    function counter(name){
        if(name.startsWith('got:'))return state.got[name.slice(4)]||0;
        if(name.startsWith('sold:'))return state.soldItems[name.slice(5)]||0;
        if(name.startsWith('inside:'))return state.insides.includes(name.slice(7))?1:0;
        if(name.startsWith('raceKind:'))return state.raceKinds.includes(name.slice(9))?1:0;
        if(name.startsWith('placed:'))return ownFurniture().filter(f=>f.id===name.slice(7)).length;
        if(name.startsWith('furn:'))return ownFurniture().filter(f=>furnitureCats[f.id]===name.slice(5)).length;
        switch(name){
        case 'spadeOwned':return family.tools.spade?1:0;
        case 'axeOwned':return family.tools.axe?1:0;
        case 'dug':return family.dug;
        case 'sown':return family.sown;
        case 'picked':return family.picked;
        case 'carrotSown':return [...earth.beds.values()].some(b=>!b.remote&&b.crop==='carrot')||family.harvest.carrot>0?1:0;
        case 'foundation':{let n=0;for(const c of earth.landscape.values())if(c?.type==='foundation'&&!land()?.foreign?.(c.x,c.z))n++;return n;}
        case 'walls':{let n=0;for(const w of earth.walls.values())if(!land()?.foreignWall?.(w))n++;return n;}
        case 'felled':return earth.felled?.size||0;
        case 'bedsPlaced':return ownFurniture().filter(f=>questBedIds.includes(f.id)).length;
        case 'furniture':return ownFurniture().length;
        case 'atHome':return state.story.home&&district===state.story.home?1:0;
        case 'inPineForest':return inDistrict('Сосновый бор');
        case 'onMountain':return inDistrict('Грибная гора');
        case 'mushrooms':return questMushrooms.reduce((s,id)=>s+(state.got[id]||0),0);
        case 'soldMushrooms':return questMushrooms.reduce((s,id)=>s+(state.soldItems[id]||0),0);
        case 'inCity':return inDistrict('Центр');
        case 'districts':return state.visited.length;
        case 'insides':return state.insides.length;
        case 'roof':return globalThis.walkRoofs?.any&&counter('walls')>=4?1:0;
        case 'horseTrust':return animals().filter(a=>a.type==='horse').reduce((s,a)=>s+a.trust,0);
        case 'horseTamed':return animals().some(a=>a.type==='horse'&&a.tamed)?1:0;
        case 'tamed':return animals().filter(a=>a.tamed).length;
        case 'pets':return (read('riverside.walk.pets.v1')?.pets||[]).length;
        case 'petLove':return Math.max(0,...(read('riverside.walk.pets.v1')?.pets||[]).map(p=>+p.love||0));
        // Сколько дней живёт с тобой питомец, с которым вы дружите.
        case 'petDays':return Math.max(0,...(read('riverside.walk.pets.v1')?.pets||[]).filter(p=>p.love>=60&&p.born>0).map(p=>Math.floor((Date.now()-p.born)/864e5)));
        case 'lessons':return (read('riverside.walk.school.v1')?.player?.grades||[]).length;
        case 'lessonFive':return (read('riverside.walk.school.v1')?.player?.grades||[]).some(m=>m.g===5)?1:0;
        case 'subjects':return Object.keys(read('riverside.walk.school.v1')?.player?.next||{}).length;
        case 'coops':return (read('riverside.walk.farm.v1')?.coops||[]).length;
        case 'fences':return (read('riverside.walk.farm.v1')?.fences||[]).length;
        case 'basketSold':return globalThis.BizLadder?.sold||0;
        case 'homeLots':return questExtraLots(read('riverside.walk.land.v1')?.owned||[]);
        case 'bizLots':return (read('riverside.walk.land.v1')?.owned||[]).filter(id=>String(id).startsWith('biz-')).length;
        // Корзинка у калитки (лестница бизнеса) — ещё не лавка.
        case 'shops':return Object.keys(read('riverside.walk.land.v1')?.shops||{}).filter(id=>id!=='basket').length;
        case 'stocked':return Object.entries(read('riverside.walk.land.v1')?.shops||{}).filter(([id])=>id!=='basket').map(([,s])=>s).some(s=>Object.values(s.stock||{}).some(n=>n>0))?1:0;
        case 'fishKinds':{let n=0;for(const id of Object.keys(fishStock))if(earth.quantity(id)+family.fishUsed[id]>0)n++;return n;}
        default:return state.counts[name]||0;
        }
    }
    function progress(count,base,need,own=false){
        const now=counter(count);
        // Мебель считается по тому, что стоит в доме сейчас, а не по прибавке.
        const whole=own||questPresence.has(count)||count==='furniture'||count.startsWith('furn:');
        return Math.min(need,whole?now:Math.max(0,now-(base??now)));
    }

    // Снимок игры, чтобы понять, что произошло между двумя проверками.
    function snapshot(){
        const sum=o=>Object.values(o).reduce((s,n)=>s+n,0);
        let caught=0,meals=0;for(const id of Object.keys(fishStock))caught+=earth.quantity(id)+family.fishUsed[id];
        // Любая еда — из рюкзака, сырая или в кафе — меняет время еды героя (так же считает mood.js).
        for(const n of Object.values(family.mealTime||{}))meals+=n;
        const farm=read('riverside.walk.farm.v1'),land=read('riverside.walk.land.v1'),job=read('riverside.walk.oddjobs.v1');
        const coops=farm?.coops||[];
        // Сдвиг от сервера (wallet.js) — не заработок на этом устройстве.
        // Деньги в копилке тоже свои: перекладывание туда-сюда не считается заработком.
        return {coins:family.coins-(globalThis.walletServerShift||0)+(globalThis.Economy?.state.piggy??family.wallet?.piggy??Math.max(0,read('riverside.walk.economy.v1')?.piggy|0)),harvest:{...family.harvest},cooked:sum(family.cooked),fishUsed:sum(family.fishUsed),caught,meals,
            work:family.workStart,logs:family.logs,coops:coops.length,fed:Math.max(0,...coops.map(c=>+c.fedAt||0)),
            till:Object.values(land?.shops||{}).reduce((s,x)=>s+(x.till|0),0),letters:!!job};
    }
    let last=null,ignoreCoins=0;
    function observe(){
        const now=snapshot();
        if(last){
            const c=state.counts,income=now.coins-last.coins-ignoreCoins,earned=income>0;
            if(earned)c.earned+=income;
            const dCooked=now.cooked-last.cooked,dFish=now.fishUsed-last.fishUsed;
            if(now.caught>last.caught)c.caught+=now.caught-last.caught;
            if(dCooked>0)c.cooked+=dCooked;
            for(const [id,n] of Object.entries(now.harvest)){
                const d=n-(last.harvest[id]||0);
                if(d>0)state.got[id]=(state.got[id]||0)+d;
                if(d<0&&earned){state.soldItems[id]=(state.soldItems[id]||0)-d;c.soldVeg-=d;c.sold-=d;}
            }
            if(dFish>0&&dCooked===0&&earned){c.soldFish+=dFish;c.sold+=dFish;}
            if(dCooked<0&&earned)c.sold-=dCooked;
            if(now.meals!==last.meals)c.ate++;
            if(last.work!==null&&now.work===null&&earned)c.jobs++;
            if(now.logs>last.logs)c.logsGot+=now.logs-last.logs;
            if(now.logs<last.logs&&earned)c.logsSold+=last.logs-now.logs;
            // Новый курятник приходит уже с зерном — это не кормление.
            if(now.fed>last.fed&&now.coops===last.coops)c.feeds++;
            if(now.till<last.till&&earned)c.collects++;
            if(last.letters&&!now.letters&&earned)c.letters++;
        }
        ignoreCoins=0;last=now;
    }

    function give(coins=0,xp,gift){
        family.coins+=coins;family.xp+=xp;ignoreCoins+=coins;
        let note=(coins?'+₵ '+coins+' · ':'')+'+'+xp+' опыта';
        if(gift==='rod'){
            if(!family.tools.rod){family.tools.rod=true;note+=' · подарок: удочка!';}
            else {family.coins+=16;ignoreCoins+=16;note+=' · подарок: ₵ 16';}
        }
        earth.touch();
        globalThis.GameAudio?.cue?.(gift==='rod'?'item':'success');
        coinFly(coins);
        return note;
    }
    // T3 №15: награда за задание не приходит молча — монетка с «+N» прыгает к кошельку вверху
    function coinFly(n){
        const w=typeof document!=='undefined'&&document.getElementById?.('wallet');if(!w||!n||!w.getBoundingClientRect)return;
        const r=w.getBoundingClientRect(),el=document.createElement('div');el.className='quest-coin-fly';el.setAttribute('aria-hidden','true');
        el.innerHTML='<img src="../ui/toys/coins.webp" alt=""><b>+'+n+'</b>';
        el.style.left=(r.left+r.width/2)+'px';el.style.top=(r.bottom+6)+'px';document.body.append(el);
        w.classList.remove('quest-coin-bump');void w.offsetWidth;w.classList.add('quest-coin-bump');
        setTimeout(()=>{el.remove();w.classList.remove('quest-coin-bump');},1900);
    }

    // ---------- «Новый житель» ----------
    // Обычно шаги идут по порядку. Если шаг ждёт весны, показываем ближайший зимний;
    // пройденные раньше очереди записаны в story.early и второй раз не спрашиваются.
    function storyStep(){
        const step=storySteps[state.story.step]||null;
        if(!questPaused(step))return step;
        return storySteps.find((s,i)=>i>state.story.step&&winterSteps.includes(s.id)&&!state.story.early.includes(s.id))||step;
    }
    // Праздники не сыплются все сразу, когда засчитано много сделанного раньше.
    let partyAt=0;
    const resting=()=>Date.now()-partyAt<2600;
    function startStep(){
        const step=storyStep();if(!step)return;
        // Начало отсчёта нужно только шагам «сделай ещё»; зимний шаг вне очереди его не сбивает.
        if(!step.own){state.story.base=counter(step.count);state.story.baseFor=step.id;}
        if(step.id==='travel')state.story.home=district||state.story.home||'';
        save();
    }
    function checkStory(){
        if(resting())return;
        const step=storyStep(),index=storySteps.indexOf(step);
        if(step&&!step.own&&state.story.baseFor!==step.id)startStep();
        if(!step||progress(step.count,state.story.base,step.need,step.own)<step.need)return;
        const note=give(step.coins,step.xp,step.gift);
        if(index!==state.story.step)state.story.early.push(step.id);
        else do state.story.step++;while(state.story.early.includes(storySteps[state.story.step]?.id));
        startStep();
        celebrate(storyStep()?'Шаг выполнен: '+step.title:'Цепочка «Новый житель» пройдена!',note);
    }

    // ---------- Приключения ----------
    function chainState(chain){
        let s=state.chains[chain.id];
        if(!s)s=state.chains[chain.id]={step:0,base:null};
        const step=chain.steps[s.step];
        if(step&&s.base===null){s.base=counter(step.count);save();}
        return s;
    }
    function checkChains(){
        if(resting())return;
        for(const chain of questChains){
            const s=chainState(chain),step=chain.steps[s.step];
            if(landBlocked(step)){s.step++;s.base=null;chainState(chain);save();continue;}
            if(!step||progress(step.count,s.base,step.need,step.own)<step.need)continue;
            let note=give(step.coins,step.xp);
            s.step++;s.base=null;
            const done=s.step>=chain.steps.length;
            if(done&&chain.thing)state.things.push([chain.thing,chain.icon+' '+chain.name]);
            else if(done){const b=questRewards.chainDone;note+=' · за всю цепочку '+give(b.coins,b.xp);}
            chainState(chain);save();
            celebrate(done?chain.icon+' «'+chain.name+'» пройдена!':chain.icon+' '+step.title,note,done);
            return;   // по одному празднику за раз
        }
    }

    // ---------- Долгие цели ----------
    function checkGoals(){
        if(resting())return;
        for(const g of questGoals){
            const reached=state.goals[g.id]|0;
            if(reached>=g.tiers.length||counter(g.count)<g.tiers[reached])continue;
            const t=questRewards.tiers[reached];
            state.goals[g.id]=reached+1;save();
            celebrate(t.name+' '+g.icon+' '+g.name,give(t.coins,t.xp),true);
            return;
        }
    }

    // ---------- Подарки за уровень и за золото ----------
    // Вещь для дома из каталога мебели. Склад подарков — gifts.js (WalkGifts), ставится бесплатно.
    // Пока его нет, ничего не помечаем выданным: подарок дождётся.
    function giveThing(id,title){
        if(!globalThis.WalkGifts?.add)return false;
        WalkGifts.add(id);
        if(!title)return true;
        globalThis.GameAudio?.cue?.('item');
        celebrate(title,'Подарок ждёт в «Задачах» — поставь его дома!',true);
        return true;
    }
    function nextLevelGift(){return questLevelGifts[state.levelGifts|0]||null;}
    function checkGifts(){
        if(resting())return;
        const next=nextLevelGift();
        if(next&&earth.level()>=next[0]){
            // Накопилось несколько уровней — все подарки сразу и одна плашка, а не цепочка плашек.
            const later=questLevelGifts[(state.levelGifts|0)+1],more=later&&earth.level()>=later[0];
            if(giveThing(next[1],more?'':'Уровень '+next[0])){state.levelGifts=(state.levelGifts|0)+1;save();if(more)checkGifts();}
            return;
        }
        const thing=state.things[0];
        if(thing){if(giveThing(...thing)){state.things.shift();save();}return;}
        for(const g of questGoals){
            if((state.goals[g.id]|0)<g.tiers.length||state.goldGifts.includes(g.id))continue;
            if(giveThing(questGoldGifts[g.id],'🥇 '+g.icon+' '+g.name)){state.goldGifts.push(g.id);save();}
            return;
        }
    }

    // ---------- Ежедневные ----------
    function dailySpec(t){return dailyPool.find(p=>p.id===t.id);}
    function rollDay(){
        const today=questDay();
        if(state.daily?.day===today)return;
        const random=questRandom('daily:'+today);
        const has={stove:ownFurniture().some(f=>['electric_stove','vintage_microwave'].includes(f.id)),rod:family.tools.rod,axe:family.tools.axe,coop:counter('coops')>0,
            dig:earth.canDig?.(8)??true,   // есть лопата, место для грядок и не зима
            // Праздник стоит в 3D-мире у дома, на простой карте его нет.
            fest:!!globalThis.WorldWeather?.winter&&location.hash!=='#map'};
        // Не у каждого участка есть лунка или место для ёлки (winter-fest.js spots): там таких заданий нет.
        has.spots=globalThis.winterFest?.spots;
        const yesterday=(state.daily?.tasks||[]).map(t=>t.id);
        const tasks=pickDailies(availableDailies(has),yesterday,random).map(t=>({id:t.id,need:t.need,base:counter(t.count)}));
        state.daily={day:today,tasks,opened:false};save();
    }
    function pathGift(){return typeof chestGifts==='undefined'?null:chestGifts[state.path.laps%chestGifts.length];}
    function chestReward(){
        const r=questRewards.chest,step=state.path.step;
        const gift=step===r.steps-1?pathGift():null;
        return {coins:gift?0:r.coins,xp:r.xp,gift};
    }
    function dailyDone(t){const spec=dailySpec(t);return !spec||progress(spec.count,t.base,t.need)>=t.need;}
    function openChest(){
        if(state.daily.opened||!state.daily.tasks.every(dailyDone))return;
        const r=chestReward(),max=questRewards.chest.steps;state.daily.opened=true;
        state.path.step=(state.path.step+1)%max;if(!state.path.step)state.path.laps++;
        if(r.gift)globalThis.WalkGifts?.add(r.gift);
        save();
        celebrate('Сундук открыт!',give(r.coins,r.xp)+(r.gift?' · подарок для дома!':''),true);
        render(true);
    }

    // ---------- Что игрок делает вне рюкзака: город, друзья, гости ----------
    // Вошёл в здание города (city.js): и в комнату, куда заходят ногами, и в школу или пожарную часть.
    addEventListener('city-enter',e=>{
        const mark=questPlaces[e.detail?.kind];if(!mark)return;
        state.counts.insideVisits++;
        if(!state.insides.includes(mark))state.insides.push(mark);
        save();
    });
    // Участок под бизнес закрыт, пока не продано 20 вещей из корзинки: сначала показываем это.
    // Все участки вокруг заняты соседями: докупить землю нельзя, поэтому шаг пропускаем,
    // иначе история «Своё дело» стояла бы на первом шаге всегда (31.12.2026).
    function landBlocked(step){
        const H=land();
        if(step?.count!=='homeLots'||!H?.loaded||H.visiting||!H.mine?.size)return false;
        const home=globalThis.riversideLand?.lots?.().home;
        return !!home&&!home.some(l=>l.buyable);
    }
    function openStep(step){
        if(step?.count!=='bizLots'||!globalThis.BizLadder||counter('bizLots')||BizLadder.can('stall'))return step;
        return {...step,title:'Продай вещи из корзинки',hint:'Корзинка стоит у калитки. Положи в неё урожай, соседи купят сами.',
            count:'basketSold',need:BizLadder.need('stall'),open:'ladder'};
    }
    // Гонка закончена (race-track.js): вид трассы, соперники и место.
    addEventListener('race-done',e=>{
        const d=e.detail||{},c=state.counts;
        if(!state.raceKinds.includes(d.kind))state.raceKinds.push(d.kind);
        c.raceRuns++;
        if(d.rivals>0){c.raceVs++;if(d.place<=2)c.racePodium++;if(d.place===1)c.raceWins++;}
        save();
    });
    document.addEventListener('riverside:friend-added',()=>{state.counts.friendsMade++;save();});
    // Мухомор рассмотрели (mushrooms.js): шаг «найди и не трогай».
    // Один сон (21.12): шаг «Поспи» засчитывает настоящий сон в кровати (круглое меню у кровати),
    // а не отдельная кнопка в окне задач.
    addEventListener('walk:act',e=>{const d=e.detail||{};if(d.act==='sleep'&&d.phase==='end'&&(d.completed||d.seconds>=5)){state.counts.slept++;save();}});
    addEventListener('mushroom',e=>{if(e.detail?.kind==='amanita'){state.counts.amanitaSeen++;save();}});
    // Зимний праздник (winter-fest.js): снеговик, ёлка, рыба из лунки.
    addEventListener('winter-fest',e=>{const k={snowman:'snowmen',tree:'firTrees',catch:'iceFish'}[e.detail?.type];if(k){state.counts[k]++;save();}});
    addEventListener('wood-craft',()=>{state.counts.crafted++;save();});
    addEventListener('walk-gifts',()=>{lastKey='';});
    // События кошелька (economy.js).
    addEventListener('economy',e=>{
        const k={'saved':'saved','bill-paid':'bills','piggy-grew':'piggyGrew','dream-done':'dreams'}[e.detail?.type];
        if(k){state.counts[k]++;save();}
    });
    document.addEventListener('click',e=>{
        const b=e.target.closest?.('button');if(!b)return;
        if(/^(В гости|У гості)/.test(b.textContent)||b.dataset.act==='visit'&&!b.disabled){state.counts.visits++;save();}
        // По метке кнопки, а не по надписи: ui/uk.js переводит «Позвонить» в «Подзвонити» (T8, 21.12).
        if(b.dataset.act==='call'&&!b.disabled){state.counts.calls++;save();}
    },true);

    // ---------- Экран ----------
    const style=document.createElement('style');
    style.textContent=`
#goals-panel{max-height:min(80vh,680px);overflow:auto}
.quest-box{margin:0 0 12px;padding:10px 12px;border:1px solid #d6dccd;border-radius:12px;background:#f3f5ec}
.quest-box h3{margin:0 0 6px;font-size:15px;display:flex;justify-content:space-between;gap:8px;align-items:baseline}
.quest-box h3 small{font-weight:400;color:#65745f;font-size:12px}
.quest-now{font-weight:600;margin:2px 0}
.quest-hint{margin:2px 0 6px;color:#526455;font-size:13px;line-height:1.3}
.quest-reward{display:flex;align-items:center;gap:4px;font-size:15px;color:#7a5a1d;margin:6px 0 0}
.quest-reward img{width:26px;height:26px;object-fit:contain}.quest-reward b{margin-right:8px}
#goals-panel .quest-now.kh-q::before{display:none}
.quest-show{display:flex;align-items:center;gap:12px;margin:4px 0}
.quest-show>img{width:84px;height:84px;object-fit:contain;border-radius:16px;background:#fff;box-shadow:0 2px 6px #0002}
.quest-show .qd-count{justify-content:flex-start;align-items:center;flex-wrap:wrap}.quest-show .qd-count i{width:20px;height:20px}
.qc-next{display:grid;justify-items:center;gap:3px}
.qc-next>img{width:44px;height:44px;object-fit:contain;border-radius:10px;background:#fff}
.qc-next em{display:flex;gap:3px}.qc-next em i{width:7px;height:7px;border-radius:50%;background:#d5dacb}.qc-next em i.on{background:#4f9a43}
.quest-coin-fly{position:fixed;z-index:60;pointer-events:none;display:flex;align-items:center;gap:4px;transform:translate(-50%,0);padding:4px 10px 4px 5px;border-radius:999px;background:#fff8e1;box-shadow:0 3px 10px #0003;font:900 18px var(--ui-font,system-ui);color:#2f7a3c;animation:quest-coin 1.8s ease-out forwards}
.quest-coin-fly img{width:30px;height:30px;object-fit:contain}
@keyframes quest-coin{0%{opacity:0;transform:translate(-50%,40px) scale(.6)}15%{opacity:1;transform:translate(-50%,0) scale(1.15)}30%{transform:translate(-50%,0) scale(1)}80%{opacity:1}100%{opacity:0;transform:translate(-50%,-28px)}}
.quest-coin-bump{animation:quest-bump .5s ease-in-out 2}@keyframes quest-bump{50%{transform:scale(1.12)}}
@media (prefers-reduced-motion:reduce){.quest-coin-fly{animation:none}.quest-coin-bump{animation:none}}
.quest-bar{display:block;width:100%;height:8px;accent-color:#4f8a43}
.quest-box button{margin-top:8px;padding:7px 12px;border-radius:10px;border:1px solid #52745a;background:#dae7d6;color:#293e31;font:inherit;cursor:pointer}
.quest-daily{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#goals-panel .quest-daily li{display:block}
#goals-panel .quest-daily button{width:100%;height:100%;margin:0;padding:8px 4px;display:flex;flex-direction:column;align-items:center;gap:5px;border:2px solid #d6dccd;border-radius:16px;background:#fff!important;color:#293e31!important;box-shadow:0 2px 6px #0002}
#goals-panel .quest-daily button.done{background:#e3f3d9!important;border-color:#7fbf62}
.qd-pic{position:relative;display:block;width:72px;height:72px}
.qd-pic>img{width:100%;height:100%;object-fit:contain}
.qd-pic .qd-sell{position:absolute;right:-8px;bottom:-4px;width:32px;height:32px}
.qd-pic b{position:absolute;right:-8px;top:-4px;width:28px;height:28px;border-radius:50%;background:#2f7a52;color:#fff;font:900 18px/28px system-ui;text-align:center}
.qd-count{display:flex;justify-content:center;gap:4px;min-height:12px;width:100%}
.qd-count i{width:12px;height:12px;border-radius:50%;background:#e3e6da;box-shadow:inset 0 0 0 1px #b9c1ae}
.qd-count i.on{background:#4f9a43;box-shadow:none}
.qd-count progress{width:80%;height:10px;accent-color:#4f9a43}
.quest-daily small{font-size:11.5px;line-height:1.2;color:#526455;text-align:center}
.quest-chest-row{display:flex;gap:10px;align-items:center;margin-top:12px}
#goals-panel .quest-chest{position:relative;flex:none;width:92px;height:92px;margin:0;padding:4px;display:grid;place-items:center;border:3px solid #d6dccd;border-radius:20px;background:#fff!important;opacity:1}
.quest-chest>img{width:66px;height:66px;object-fit:contain}
.quest-chest:disabled>img{filter:saturate(.45)}
.quest-chest>span{position:absolute;bottom:2px;display:flex;align-items:center;gap:2px;padding:1px 7px;border-radius:999px;background:#fff8e1;font:800 13px system-ui;color:#7a5a1d}
.quest-chest>span img{width:16px;height:16px}
.quest-chest>b{position:absolute;right:-6px;top:-6px;width:28px;height:28px;border-radius:50%;background:#2f7a52;color:#fff;font:900 18px/28px system-ui;text-align:center}
#goals-panel .quest-chest.ready{border-color:#f2b417;background:#fff6d8!important;box-shadow:0 0 0 4px #f2b41755}
.quest-chest.ready>img{animation:quest-wiggle 1.2s ease-in-out infinite}
.quest-path{flex:1;display:flex;flex-wrap:wrap;align-items:center;gap:3px}
.quest-path span{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:#eceee6;border:2px solid transparent}
.quest-path img{width:18px;height:18px;object-fit:contain;filter:grayscale(1);opacity:.4}
.quest-path .on{background:#dff0d4;border-color:#7fbf62}
.quest-path .now{border-color:#f2b417;background:#fff6d8}
.quest-path .on img,.quest-path .now img,.quest-path .gift img{filter:none;opacity:1}
.quest-path .gift{width:46px;height:46px;border-radius:16px;background:#fff6d8}
.quest-path .gift img{width:38px;height:38px}
.quest-gifts{display:flex;flex-wrap:wrap;gap:10px;margin:14px 4px 12px}.quest-gifts[data-away]{display:none}.quest-gifts:empty{display:none}
#goals-panel .quest-gifts button{position:relative;margin:0;padding:4px;width:76px;height:76px;border:3px solid #f2b417;border-radius:18px;background:#fff6d8!important}
.quest-gifts img{width:100%;height:100%;object-fit:contain}
.quest-gifts i{position:absolute;right:-8px;top:-10px;font-style:normal;font-size:24px}
@media (prefers-reduced-motion:reduce){.quest-chest.ready>img{animation:none}}
.quest-box .quest-way{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;font-weight:900;color:#2f7a52}
.quest-way img{width:40px;height:40px;object-fit:contain}
.quest-gift{display:flex;align-items:center;gap:10px;margin:8px 0;padding:8px 10px;border-radius:12px;background:#fff8e1}
.quest-gift img{width:56px;height:56px;object-fit:contain;border-radius:10px;background:#fff}
.quest-gift progress{flex:1;height:10px;accent-color:#c49a2c}
.quest-gift b{white-space:nowrap}
.quest-chains{display:grid;gap:6px}
.quest-chain{border:1px solid #dfe4d6;border-radius:10px;background:#fbfcf7}
.quest-chain summary{list-style:none;display:grid;grid-template-columns:34px 1fr auto;gap:8px;align-items:center;padding:7px 9px;cursor:pointer;font-size:14px}
.quest-chain summary::-webkit-details-marker{display:none}
.quest-chain summary>b{font-size:26px;font-weight:400}
.quest-chain summary span small{display:block;color:#526455;font-size:12.5px}
.quest-chain summary em{font-style:normal;font-size:12px;color:#65745f}
.quest-chain>div{padding:0 10px 9px 41px}
.quest-chain.done summary{color:#4f8a43}
.quest-goals{list-style:none;margin:8px 0 0;padding:0;display:grid;gap:7px}
.quest-goals li{display:grid;grid-template-columns:26px 1fr auto;gap:6px;align-items:center;font-size:13.5px}
.quest-goals li>b{font-size:18px;font-weight:400}
.quest-goals li small{display:block;color:#65745f;font-size:12px}
.quest-goals li progress{width:100%;height:6px;accent-color:#c49a2c}
.quest-goals li i{font-style:normal;letter-spacing:1px;white-space:nowrap}
.quest-goals li i .off{opacity:.25}
details.quest-box>summary{cursor:pointer;font-weight:700;font-size:15px}
.quest-pic{display:block;width:72px;height:72px;object-fit:contain;margin:6px auto 0;border-radius:50%;background:#fff;box-shadow:0 2px 6px #0002}
@keyframes quest-wiggle{0%,100%{transform:none}20%{transform:rotate(-9deg)}40%{transform:rotate(8deg)}60%{transform:rotate(-4deg)}}
`;
    document.head.append(style);
    const heading=find('goals-panel').querySelector('.goals-head');
    const toggle=find('goals-toggle'),name=find('goal-name');
    const storyBox=document.createElement('section'),chainBox=document.createElement('section'),dailyBox=document.createElement('section');
    const goalBox=document.createElement('details');
    storyBox.className=chainBox.className=dailyBox.className=goalBox.className='quest-box';
    // Подарки — самыми первыми в окне: их не надо искать внизу.
    const giftBox=document.createElement('section');giftBox.className='quest-gifts';
    const badge=document.createElement('i');badge.id='goals-prize';badge.hidden=true;badge.setAttribute('aria-hidden','true');toggle.append(badge);
    heading.after(giftBox,storyBox,dailyBox,chainBox,goalBox);
    const tasks=find('goals-panel');
    const road=globalThis.MyRoad?.mount({after:heading,open:openHelp});   // шесть картинок главной цели (my-road.js)
    heading.after(giftBox);   // выше «Моей дороги»
    globalThis.WalkPanels?.pages(tasks,heading,[
        ['flag','Сейчас',[giftBox,road,storyBox,dailyBox]],['map_pin','Истории',[chainBox]],
        ['medal','Награды',[goalBox,find('next-unlock')],()=>{goalBox.open=true;}]
    ]);
    // Вкладки «Работа» здесь больше нет: подработка в саду живёт в окне «Профессии» (profession-panel.js).

    function celebrate(title,detail,big=false){
        partyAt=Date.now();
        walkNotice((big?'🎁 ':'⭐ ')+title,detail,big?4200:3200);
    }
    function openHelp(kind,id){
        find('goals-close').click();
        if(kind==='map'){find('world-atlas').click();return;}
        if(kind==='home'){find('center').click();return;}
        if(kind==='phone'){find('menu-phone').click();return;}
        if(kind==='pets'){find('menu-phone').click();document.querySelector('#sale-phone [data-page=paw]')?.click();return;}
        if(kind==='wallet'){find('wallet').click();return;}
        if(kind==='work'){find('menu-professions').click();return;}
        if(kind==='bag'){if(openBag)openBag();else find('hero-toggle').click();return;}
        if(kind==='cook'){globalThis.objectActs?.cookHelp();return;}
        if(kind==='furniture'){globalThis.furnitureShop.open();return;}
        if(kind==='fest'){globalThis.winterFest?.guide(id);return;}
        if(kind==='ladder'){globalThis.BizLadder?.open();return;}
        if(kind==='friends'){find('friends-open')?.click();return;}
        showPage(kind);
    }
    const helpLabels={tools:'Открыть инструменты',bag:'Открыть рюкзак',phone:'Открыть телефон',building:'Открыть стройку',
        foundations:'Выбрать фундамент',walls:'Выбрать стены',furniture:'Открыть мебель',farm:'Открыть ферму',
        map:'Открыть карту районов',home:'Домой',wallet:'Открыть кошелёк',work:'Открыть профессии',ladder:'Открыть бизнес',pets:'Открыть зоомагазин',friends:'Открыть друзей'};
    function el(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e;}
    function helpButton(step){
        // Сон — картинкой того, что нажать у кровати (тот же снимок, что в круглом меню).
        if(step.sleep)return el('img',{className:'quest-pic',src:'icons/acts/sleep.webp',alt:'Поспать'});
        if(location.hash==='#map'&&['farm','furniture','wallet','cook'].includes(step.open))
            return el('small',{textContent:'Доступно в режиме 3D'});
        // Готовка — картинкой: житель у плиты. Плиты ещё нет — касание открывает её на полке магазина.
        if(step.open==='cook'){
            const have=globalThis.objectActs?.cookPlace?.(),b=el('button',{type:'button',className:'quest-way',onclick:()=>openHelp('cook')},
                el('img',{src:have?'icons/acts/cook.webp':'icons/furniture/electric_stove.webp',alt:''}),el('span',{textContent:'➜➜➜'}));
            b.setAttribute('aria-label','Выбрать рецепт');return b;
        }
        if(!step.open)return '';
        const b=el('button',{type:'button',className:'quest-way quest-open',title:helpLabels[step.open],onclick:()=>openHelp(step.open)},
            el('img',{src:questDoors[step.open],alt:''}),el('span',{textContent:'➜'}));
        b.setAttribute('aria-label',helpLabels[step.open]);
        return b;
    }
    // Коснулись задания дня: есть место в мире — ведём стрелками, иначе открываем нужное окно.
    function dailyHelp(spec){
        if(['map','garden','home'].includes(spec.open)&&location.hash!=='#map'&&globalThis.questSpot?.(spec.count)){
            find('goals-close').click();dispatchEvent(new CustomEvent('quest-guide',{detail:{count:spec.count}}));return;
        }
        openHelp(spec.open,spec.id);
    }
    // «Показать дорогу»: стрелки на земле ведут к месту шага (questSpot в walk.js).
    function wayButton(step){
        const spot=location.hash==='#map'||step.open==='cook'?null:globalThis.questSpot?.(step.count);
        if(!spot)return '';
        const b=el('button',{type:'button',className:'quest-way',title:'Показать дорогу',onclick:()=>{
            find('goals-close').click();
            dispatchEvent(new CustomEvent('quest-guide',{detail:{count:step.count}}));
        }},el('img',{src:spot.picture,alt:''}),el('span',{textContent:'➜➜➜'}),el('img',{src:'../ui/toys/map_pin.webp',alt:''}));
        b.setAttribute('aria-label','Показать дорогу');
        return b;
    }
    // Что сделать — большой картинкой, сколько уже есть — точками (до пяти) или полоской.
    function picture(step,have){
        const box=el('div',{className:'quest-show'},el('img',{src:questPicture(step),alt:''}));
        const count=el('span',{className:'qd-count'});
        if(step.need>5)count.append(el('progress',{max:step.need,value:have}),el('b',{textContent:have+'/'+step.need}));
        else if(step.need>1)for(let i=0;i<step.need;i++)count.append(el('i',{className:i<have?'on':''}));
        if(step.need>1)box.append(count);
        return box;
    }
    // Награда картинками: монеты, опыт (звёзды), подарок.
    function gain(step){
        const row=el('p',{className:'quest-reward',title:'Награда'});
        if(step.coins)row.append(el('img',{src:'../ui/toys/coins.webp',alt:'Монеты'}),el('b',{textContent:'+'+step.coins}));
        row.append(el('img',{src:'../ui/toys/stars.webp',alt:'Опыт'}),el('b',{textContent:'+'+step.xp}));
        if(step.gift==='rod')row.append(el('img',{src:'../ui/toys/rod_shop.webp',alt:'Удочка'}),el('b',{textContent:'🎁'}));
        return row;
    }

    let lastKey='',openChain=null;
    function render(force=false){
        const step=storyStep(),have=step&&progress(step.count,state.story.base,step.need,step.own);
        const daily=state.daily.tasks.filter(dailySpec).map(t=>{const spec=dailySpec(t);return {t,spec,have:progress(spec.count,t.base,t.need)};});
        const allDone=daily.every(d=>d.have>=d.t.need);
        const chains=questChains.map(c=>{const s=chainState(c),st=openStep(c.steps[s.step]);return {c,s,st,have:st?progress(st.count,s.base,st.need,st.own):0};});
        const goals=questGoals.map(g=>({g,n:counter(g.count),tier:state.goals[g.id]|0}));
        const key=JSON.stringify([state.story.step,have,state.daily.day,daily.map(d=>d.have),state.daily.opened,
            state.path.step,globalThis.WalkGifts?.list(),chains.map(x=>[x.s.step,x.have]),goals.map(x=>[x.n,x.tier]),state.levelGifts,earth.level()]);
        if(!force&&key===lastKey)return;
        lastKey=key;

        // Строка на кнопке «Задачи»: шаг новичка, иначе задания дня, иначе ближайшее приключение.
        const near=chains.filter(x=>x.st&&!questPaused(x.st)).sort((a,b)=>b.have/b.st.need-a.have/a.st.need)[0];
        const chestReady=!state.daily.opened&&allDone,presents=location.hash==='#map'?[]:globalThis.WalkGifts?.list()||[];
        const label=chestReady?'Открой сундук дня 🎁':
            step&&!questPaused(step)?step.title+(step.need>1?' · '+have+'/'+step.need:''):
            !state.daily.opened?'Задания дня · '+daily.filter(d=>d.have>=d.t.need).length+'/3':
            near?near.c.icon+' '+near.st.title:chains.some(x=>x.st)?'❄️ До весни':'Все приключения пройдены ✓';
        if(name.textContent!==label){
            name.textContent=label;
            toggle.setAttribute('aria-label','Задачи. '+label);
            toggle.title=label;
        }
        // Значок на кнопке: сундук открыть или вещь-подарок поставить дома.
        const pic=chestReady?'../ui/toys/chest.webp':presents.length?WalkGifts.picture(presents[0]):'';
        badge.hidden=!pic;
        if(pic&&badge.dataset.pic!==pic){badge.dataset.pic=pic;badge.replaceChildren(el('img',{src:pic,alt:''}));}
        if(step){
            storyBox.hidden=false;
            storyBox.replaceChildren(
                el('h3',{},'Новый житель',el('small',{textContent:'шаг '+(storySteps.indexOf(step)+1)+' из '+storySteps.length})),
                picture(step,have),
                el('p',{className:'quest-now',textContent:questPaused(step)?'❄️ '+step.title:step.title+(step.need>1?' · '+have+'/'+step.need:'')}),
                el('p',{className:'quest-hint',textContent:questPaused(step)?'Продовжимо навесні. А поки обери завдання дня.':step.hint}),
                gain(step),questPaused(step)?'':helpButton(step),questPaused(step)?'':wayButton(step));
        }else storyBox.hidden=true;

        // Задания дня — картинками: что сделать и сколько. Касание ведёт туда, где это делают.
        const list=el('ul',{className:'quest-daily'});
        for(const d of daily){
            const need=d.t.need,have=Math.min(d.have,need),done=have>=need,title=d.spec.title(need);
            const count=el('span',{className:'qd-count'});
            if(need<=5)for(let i=0;i<need;i++)count.append(el('i',{className:i<have?'on':''}));
            else count.append(el('progress',{max:need,value:have}));
            const b=el('button',{type:'button',className:done?'done':'',title,onclick:()=>{if(!done)dailyHelp(d.spec);}},
                el('span',{className:'qd-pic'},el('img',{src:d.spec.pic,alt:''}),d.spec.sell?el('img',{className:'qd-sell',src:'../ui/toys/coins.webp',alt:''}):'',
                    done?el('b',{textContent:'✓'}):''),
                count,el('small',{textContent:title}));
            b.setAttribute('aria-label',title+' · '+have+'/'+need);
            list.append(el('li',{},b));
        }
        // Дорожка сундука: семь кружков, в конце — подарок для дома.
        const r=chestReward(),max=questRewards.chest.steps,opened=state.daily.opened,ready=allDone&&!opened;
        const path=el('div',{className:'quest-path'});
        // Сегодняшний сундук уже открыт и круг замкнулся — показываем его целиком, а не пустой.
        const full=opened&&!state.path.step&&state.path.laps>0,at=full?max:state.path.step;
        const prize=typeof chestGifts==='undefined'?null:chestGifts[(state.path.laps-(full?1:0))%chestGifts.length];
        for(let i=0;i<max;i++){
            const last=i===max-1&&prize;
            path.append(el('span',{className:(i<at?'on':i===at&&!opened?'now':'')+(last?' gift':'')},
                el('img',{src:last?'icons/furniture/'+prize+'.webp':'../ui/toys/coins.webp',alt:''})));
        }
        const chest=el('button',{type:'button',className:'quest-chest'+(ready?' ready':opened?' opened':''),disabled:!ready,onclick:openChest,
            title:opened?'Сундук открыт. Новые задания — завтра утром.':ready?'Открыть сундук':'Выполни все три'},
            el('img',{src:'../ui/toys/chest.webp',alt:''}),opened?el('b',{textContent:'✓'}):r.gift?'':el('span',{},el('img',{src:'../ui/toys/coins.webp',alt:''}),'+'+r.coins));
        chest.setAttribute('aria-label',chest.title);
        // Подарки, которые ещё не поставили: коснись — и вещь в руках.
        const gifts=[];
        for(const id of presents){
            const g=el('button',{type:'button',title:'Поставить подарок',onclick:()=>{find('goals-close').click();find('center').click();globalThis.furnitureShop?.pickGift(id);}},
                el('img',{src:WalkGifts.picture(id),alt:''}),el('i',{textContent:'🎁'}));
            g.setAttribute('aria-label',g.title);gifts.push(g);
        }
        giftBox.replaceChildren(...gifts);
        // Сундук готов: коробка дня встаёт первой, и сундук в ней — над заданиями. Открыли — всё на своих местах.
        const row=el('div',{className:'quest-chest-row'},chest,path),title=el('h3',{},'Задания дня');
        dailyBox.replaceChildren(...(ready?[row,title,list]:[title,list,row]));
        if(ready!==(giftBox.nextElementSibling===dailyBox)){if(ready)giftBox.after(dailyBox);else storyBox.after(dailyBox);}

        const rows=el('div',{className:'quest-chains'});
        for(const x of chains){
            const total=x.c.steps.length,done=!x.st;
            const item=el('details',{className:'quest-chain'+(done?' done':''),name:'quest-chain',open:openChain===x.c.id});
            item.addEventListener('toggle',()=>{if(item.open)openChain=x.c.id;else if(openChain===x.c.id)openChain=null;});
            const dots=el('em',{ariaLabel:Math.min(x.s.step,total)+'/'+total});
            for(let i=0;i<total;i++)dots.append(el('i',{className:i<x.s.step?'on':''}));
            item.append(el('summary',{},el('b',{textContent:x.c.icon}),
                el('span',{},x.c.name,el('small',{textContent:done?'Пройдено ✓':(questPaused(x.st)?'❄️ ':'')+x.st.title+(x.st.need>1?' · '+x.have+'/'+x.st.need:'')})),
                done?el('em',{textContent:'✓'}):el('span',{className:'qc-next'},el('img',{src:questPicture(x.st),alt:''}),dots)));
            if(!done)item.append(el('div',{},picture(x.st,x.have),el('p',{className:'quest-hint',textContent:questPaused(x.st)?'Продовжимо навесні.':x.st.hint}),
                gain(x.st),questPaused(x.st)?'':helpButton(x.st),questPaused(x.st)?'':wayButton(x.st),
                // Вещь, которую дадут за всю историю.
                x.c.thing&&globalThis.WalkGifts?.add?el('div',{className:'quest-gift'},el('img',{src:'furniture/thumbs/'+x.c.thing+'.jpg',alt:'Подарок'}),el('progress',{max:total,value:x.s.step}),el('b',{textContent:'🎁'})):''));
            rows.append(item);
        }
        chainBox.replaceChildren(el('h3',{},'Приключения',el('small',{textContent:'идут сразу все'})),rows);

        const wasOpen=goalBox.open;
        const ul=el('ul',{className:'quest-goals'});
        for(const x of goals){
            const next=x.g.tiers[x.tier],marks=el('i');
            questRewards.tiers.forEach((t,i)=>marks.append(el('span',{className:i<x.tier?'':'off',textContent:t.name})));
            ul.append(el('li',{},el('b',{textContent:x.g.icon}),
                el('div',{},x.g.name,el('small',{textContent:next?Math.min(x.n,next)+' / '+next+' '+x.g.hint:'Все ступени ✓ · '+x.n+' '+x.g.hint}),
                    next?el('progress',{max:next,value:Math.min(x.n,next)}):''),marks));
        }
        const earnedTiers=goals.reduce((s,x)=>s+x.tier,0);
        // Следующий подарок за уровень: картинка вещи и полоска до неё.
        const next=globalThis.WalkGifts?.add?nextLevelGift():null;
        const gift=next?el('div',{className:'quest-gift'},el('img',{src:'furniture/thumbs/'+next[1]+'.jpg',alt:'Подарок'}),
            el('progress',{max:next[0],value:Math.min(earth.level(),next[0])}),el('b',{textContent:'🎁 '+next[0]})):'';
        goalBox.replaceChildren(el('summary',{textContent:'🏆 Долгие цели · '+earnedTiers+' из '+questGoals.length*3+' наград'}),gift,ul);
        goalBox.open=wasOpen;
    }

    function tick(){
        rollDay();
        const d=readDistrict();
        if(d&&d!==district){
            if(district)state.counts.travels++;
            district=d;
            if(!state.visited.includes(d))state.visited.push(d);
            save();
        }
        // Дом — район, откуда игрок отправился в путешествие.
        if(storyStep()?.id==='travel'&&!state.story.home&&district){state.story.home=district;save();}
        observe();
        checkStory();checkChains();checkGoals();checkGifts();
        save();
        render();
    }
    tick();
    setInterval(tick,400);
    // Счётчик текущего шага новичка: по нему walk.js рисует стрелки на земле.
    function current(){const step=storyStep();return step&&!questPaused(step)?step.count:null;}
    return {get state(){return state;},tick,current};
}
