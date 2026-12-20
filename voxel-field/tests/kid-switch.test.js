'use strict';
// F1 из гида удобства: все переключатели «вкл / выкл» в меню ☰ выглядят одинаково —
// плитка с картинкой, зелёная (включено) или серая (выключено), без слов «Увімк / Вимк».
// Проверка в браузере (клик, сохранение, перезагрузка) — снимки в /mnt/project-files/ux-plan/F1/.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ui=f=>fs.readFileSync(path.join(__dirname,'..','ui',f),'utf8');

test('в настройках нет слов «Увімк / Вимк» на переключателях',()=>{
    for(const f of ['play.css','kid-icons.css','theme.css','interface.css'])
        assert.doesNotMatch(ui(f),/content:\s*"(Увімк|Вимк|Вкл|Выкл)/,f);
});

test('один вид переключателя: зелёный — включено, серый — выключено',()=>{
    const css=ui('theme.css');
    assert.match(css,/\.kid-switch\[aria-pressed=true\]\{[^}]*var\(--ui-primary\)/);
    assert.match(css,/\.kid-switch\[aria-pressed=false\]::before\{[^}]*grayscale\(1\)/);
    assert.match(css,/\.kid-switch\[aria-pressed=false\]::after\{/);
});

test('«Звук» и «Автоповорот» — переключатели одного вида',()=>{
    const js=ui('kid-icons.js');
    assert.match(js,/getElementById\('life-sound'\)\?\.classList\.add\('kid-switch'\)/);
    assert.match(js,/id='camera-follow-tile';t\.className='kid-switch'/);
    assert.match(js,/box\.click\(\)/,'плитка нажимает сам флажок, который читает walk.js');
    assert.match(ui('kid-icons.css'),/\[data-art="kid-follow"\]\{--sheet:url\(toys\/camera-follow\.webp\)/);
    assert.ok(fs.existsSync(path.join(__dirname,'..','ui','toys','camera-follow.webp')));
});

test('переключатели живут только в «Настройках», не в главном меню',()=>{
    const css=ui('play.css');
    assert.match(css,/#life-menu:not\(\.preferences\)>\.kid-grid>:is\([^)]*#camera-follow-tile/);
    assert.match(css,/#life-menu\.preferences>\.kid-grid>:is\(button,a\):not\([^)]*#camera-follow-tile/);
});
