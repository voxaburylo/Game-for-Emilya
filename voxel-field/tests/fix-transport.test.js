// T5-fix (21.12): транспорт после проверки «Транспорт».
// 1) Подсказка у воды показывает воду, а не еду (раньше «попереду» ловилось правилом «еду»).
// 2) Кнопки трактора, машины и велосипеда — одни и те же картинки, без слов.
// 3) Вкладки гаража на телефоне не уезжают за край.
const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

function pics(){
    const src=read('ui/kid-hints.js');
    const m=src.match(/const PICS=(\[[\s\S]*?\n    \]);/);assert.ok(m,'PICS найден');
    const PICS=eval(m[1]);
    const bad=eval(src.match(/const BAD=(\/.*\/i);/)[1]);
    return {art:t=>{for(const [re,a] of PICS)if(re.test(t))return a;return '';},bad:t=>bad.test(t)};
}

test('подсказка у воды — картинка воды, а не еды',()=>{
    const {art,bad}=pics();
    for(const t of ['Довелося злізти: попереду вода.','Пришлось слезть: впереди вода.'])
        {assert.equal(art(t),'kid-water',t);assert.ok(bad(t),'красная: '+t);}
    assert.equal(art('Купи їжу в магазині'),'kitchen-meal');
    assert.equal(art('Сначала остановитесь'),'kid-brake');
    assert.equal(art('Причіп повний'),'kid-trailer');
});

test('картинка воды лежит рядом со стилем',()=>{
    const css=read('ui/panels.css');
    const m=css.match(/kid-water[^{]*\{[^}]*url\(([^)]+)\)/);assert.ok(m,'стиль kid-water');
    assert.ok(fs.existsSync(path.join(__dirname,'..','ui',m[1].replace(/["']/g,''))),'файл '+m[1]);
});

test('педали у трактора и машины общие, без слов',()=>{
    const tr=read('walk/tractor.js'),car=read('walk/street-cars.js');
    assert.ok(!tr.includes('data-k="brake"'),'отдельного тормоза нет: на ходу тормозит «назад»');
    for(const k of ['reverse','gas'])assert.ok(tr.includes('data-k="'+k+'"'),'кнопка '+k);
    assert.ok(car.includes('car-exit'),'у машины круглая дверь «выйти»');
    assert.ok(read('walk/ride.js').includes('ride-park-pin'),'оставленный велосипед можно забрать');
});

test('вкладки гаража переносятся, а не прячутся за краем',()=>{
    const g=read('walk/garage.js');
    assert.ok(!/\.gu-tabs\{[^}]*overflow-x:auto/.test(g),'нет прокрутки вбок');
    assert.ok(/\.gu-tabs\{[^}]*flex-wrap:wrap/.test(g));
    assert.ok(!/>\$\{text\}<\/button>/.test(g),'жёсткость подвески — картинкой');
});
