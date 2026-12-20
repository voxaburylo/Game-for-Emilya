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
