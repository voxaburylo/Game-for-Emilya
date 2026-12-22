'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({document:{getElementById:()=>null},MutationObserver:class{observe(){}}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../ui/kid-hints.js'),'utf8'),ctx);
const {look}=ctx.KidHints;

test('Підказки: частина іншого слова не визначає картинку',()=>{
    assert.equal(look('Прибирання виконано').art,'trash');
    assert.equal(look('Прибирання виконано! Ще +₵ 5').good,true);
    for(const text of ['Стрибнути','Прибуток','Прибор','РибалкаXYZ','Прибув','Гриби','Грибник'])assert.notEqual(look(text).art,'fishing-rod',text);
    for(const text of ['Сонце','Соняшник','Домовилися','Свідомо','Поїзд','Листопад','Автоматично','Квітень','Колодязь','Учасник','Швидкість','Поїжджай','Вихідний','Лікарські','Другий','Камерамен','Відкриття'])
        assert.equal(look(text).art,'emotions-idea',text);
    assert.equal(look('Пожарить').art,'kitchen-meal');
    assert.equal(look('Довелося злізти: попереду вода.').art,'kid-water');
    assert.equal(look('Соня висипається повністю').art,'furnishings-bed');
});
test('Картинки за словами та відмінками, зокрема біля цифр і розділових знаків',()=>{
    const samples={
        'kid-garage':'Гаража','kid-clear-land':'Вільна суха земля','kid-map':'На чужій ділянці|Карта районів',
        joystick:'Джойстик','utility-camera':'Поверни камеру','kid-water':'У воді','kid-exit':'Вийти',
        'kid-brake':'Спочатку зупиніться','kid-jcb':'Навантажувач','kid-trailer':'Причепа',
        'kid-tractor':'За трактором','kid-scooter':'Самокат','kid-bike':'Велосипеді','kid-car':'Купити авто',
        'kid-amanita-no':'Отруйний мухомор','kid-mushroom-rule':'Мухомори','kid-mushroom':'Збери 5 грибів',
        'harvest-bilberry':'Чорниці','harvest-raspberry':'Малину','harvest-apple':'Яблука',
        'harvest-carrot':'Моркву','harvest-tomato':'Помідори','harvest-cabbage':'Капусти',
        'harvest-wheat':'Пшеницю','harvest-pumpkin':'Гарбузи','harvest-strawberry':'Полуниці',
        'harvest-corn':'Кукурудзу','harvest-cucumber':'Огірки','harvest-flowers':'Квіти',
        'fishing-rod':'Злови 3 риби!|Лови рибу|«Рибалка»|Риболовля|Рибальство|Вудкою|Вудку|Рибок|Клює!|Поплавок|Поймай 3 рыбы',
        'kitchen-eggs':'Яєць','farm-hen':'Курей','life-pet-food':'Годівниця',
        'garden-watering-can':'Полито грядок: 2|Лійка','garden-seedling':'Посади насіння','garden-spade':'Лопату',
        'yard-axe':'Сокиру','farm-fence-wood':'Паркан','trash':'Сміття|Уборка выполнена',
        'life-letter':'Листів','outdoors-fire':'Пожежа','furnishings-bed':'Втома|Поспати','emotions-sick':'У лікаря',
        'town-scenes-school':'До школи','kid-friends':'Друзі','kitchen-meal':'Купи їжу|Поїж',
        'menu-bag':'Рюкзак','outdoors-wall':'Стіни','kid-home':'Будинок|Дім|Підлога',
        'utility-location':'Ділянка','town-market':'Крамниця','town-coins':'Скарбничка',
        'emotions-love':'Мрія',star:'Рівень','town-gift':'Малюк',coin:'5 монет|₵ 12'
    };
    for(const [art,words] of Object.entries(samples))
        for(const text of words.split('|'))assert.equal(look(text).art,art,text);
});
