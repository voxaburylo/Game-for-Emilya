// G2 «детская проверка»: беды, которые нашлись, когда игру проходили только по картинкам.
const test=require('node:test'),assert=require('node:assert');
const fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('Плашка размера и цены стройки прячется: display:flex не сильнее hidden',()=>{
    const css=read('walk/walk.css');
    assert.match(css,/#plot-size\{[^}]*display:flex/,'плашка рисуется flex — значит, нужна отдельная строка для [hidden]');
    assert.match(css,/#plot-size\[hidden\]\{display:none\}/,'без #plot-size[hidden]{display:none} плашка висит после стройки и в обычной игре');
});

test('Подпись шага в полоске стройки одной ширины: кнопки не съезжают под палец',()=>{
    const js=read('walk/shelf-menu.js');
    const rule=js.match(/#build-bar #build-active\{[^}]*\}/);
    assert.ok(rule,'нет правила для #build-active');
    // Раньше было только max-width: «1. Фундамент…» шире «2. Комната», и «Меню» уезжало, а под пальцем оказывалось «Отменить».
    assert.match(rule[0],/(^|[{;])width:/,'нужна постоянная ширина, а не только max-width');
});

test('Окно покупки предмета: «Назад» — крестик, «Выбрать» — галочка',()=>{
    const css=read('ui/play.css');
    assert.match(css,/#item-view footer button:not\(\.accept\)::before\{content:'✕'/);
    assert.match(css,/#item-view footer \.accept::before\{content:'✓'/);
});

test('Стройка: рука показывает «тяни от угла до угла», после фундамента мигают «Меню» и «Стены и пол»',()=>{
    const guide=read('walk/kid-guide.js'),menu=read('walk/build-menu.js'),html=read('walk/index.html');
    assert.ok(html.indexOf('kid-guide.js')>0&&html.indexOf('kid-guide.js')<html.indexOf('build-menu.js'),'kid-guide.js грузится до build-menu.js');
    for(const t of ['roomFoundation','room','garage'])assert.ok(guide.includes(`'${t}'`),'рука для '+t);
    assert.match(guide,/kid-next/);
    assert.match(menu,/walls,locked:!ready,unlock:base,blink:bare/,'«Стены и пол» мигают, когда фундамент без стен');
});

test('Новая вещь для пола встаёт в построенной комнате, а после покупки меню сворачивается',()=>{
    const f=read('walk/furniture.js'),menu=read('walk/build-menu.js');
    assert.match(f,/function roomSpot\(item,c\)/);
    assert.match(f,/k==='opening'\?openingSpot\(item,c\):k==='wallHang'\?null:roomSpot\(item,c\)/);
    assert.match(f,/new CustomEvent\('furniture-placed'/);
    assert.match(menu,/addEventListener\('furniture-placed'[^\n]*fold\(\)/);
});

test('Гараж: снимки колеса крупно; покупка машины — окно с фото, а не confirm со словами',()=>{
    const g=read('walk/garage.js'),s=read('walk/street-cars.js');
    assert.match(g,/\.gu-pic\.gu-zoom\{transform:scale/);
    assert.match(g,/\/\^\(tyre\|rim\|brake\|race\)-\//);
    const buy=s.slice(s.indexOf('offer.onclick='),s.indexOf('function drive(c)'));
    assert.match(buy,/confirmItem\(\{label:name,image:img/);
    assert.ok(!/if\(!confirm\(/.test(buy),'нет системного окна confirm, когда есть confirmItem');
});

test('Окно «Мои чертежи» картинками: шаги, брёвна, кнопки-плитки',()=>{
    const js=read('walk/earth.js'),i=js.indexOf('function showProjects'),body=js.slice(i,js.indexOf('\n    }\n',i));
    for(const c of ['hp-big','hp-step','hp-logs','hp-go','hp-cancel']) assert.ok(body.includes(c),'нет '+c+' в окне чертежей');
    // общие правила ui/panels.css и других окон делают <header> в окнах position:fixed — шапка улетала на верх экрана
    assert.doesNotMatch(body,/el\('header','hp-head'/,'шапка окна чертежей не должна быть <header>');
});

test('Подсказки рамки стройки «мало места», «чужая земля», «место занято» — картинкой',()=>{
    const pb=read('walk/plot-badge.js');
    assert.match(pb,/хотя бы/,'плашка должна показывать нужный размер картинкой');
    assert.match(pb,/sitework\/clear\.webp/,'«нужна свободная земля» — картинка чистой земли');
    assert.match(pb,/map_pin\.webp/,'«вернись на свой участок» — значок места');
    const kh=read('ui/kid-hints.js');
    for(const a of ['kid-garage','kid-clear-land','kid-map']) assert.ok(kh.includes(a),'подсказка без картинки '+a);
});
