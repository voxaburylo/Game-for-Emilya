'use strict';
// Порядок в меню (22.12.2026): ничего не повторяется и не ложится поверх окон.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');

test('«Предметы»: удочка одна, семена только внутри «Сада»',()=>{
    const html=read('walk/index.html');
    assert.equal(html.match(/data-hand-tool="rod"/g).length,1);
    assert.match(html.slice(html.indexOf('data-page="angling"'),html.indexOf('data-page="transport"')),/data-hand-tool="rod"/);
    assert.doesNotMatch(read('walk/shelf-menu.js'),/tabs\.push\(\['seeds'/);
    assert.match(html,/data-open="seeds"/);
    // Без удочки рыбак ведёт туда, где её можно купить.
    const trips=read('walk/walk.js').split('\n').filter(l=>/garden\.showPage\('(tools|angling)'\)\)/.test(l));
    assert.equal(trips.length,2);
    for(const l of trips)assert.match(l,/'angling'/);
});

test('☰: сохранение и смена жителя лежат в настройках, навыки открывает уровень вверху',()=>{
    const css=read('ui/play.css');
    const rules=css.split('\n').filter(l=>l.includes('#cdev-open'));
    assert.equal(rules.length,2);
    for(const l of rules)assert.match(l,/#life-save,#change-hero/);
    assert.doesNotMatch(read('walk/skills.js'),/id:'menu-skills'/);
    assert.match(read('walk/skills.js'),/opener\.addEventListener\('click',open\)/);
});

test('Главное меню короткое: шесть плиток, остальное на своих местах',()=>{
    const html=read('walk/index.html'),css=read('ui/play.css'),icons=read('ui/kid-icons.js');
    const hidden=css.split('\n').find(l=>l.includes(':not(.work)>.kid-grid>:is('));
    for(const id of ['#menu-professions','#biz-ladder-open','#property-menu'])assert.ok(hidden.includes(id),id);
    const phone=html.slice(html.indexOf('id="phone-people"'));
    assert.ok(phone.slice(0,phone.indexOf('</dialog>')).includes('id="town-open"'));
    assert.match(read('walk/social.js'),/getElementById\('phone-people'\)/);
    // Болезнь, внешность и мешок — в окне героя, не в меню.
    assert.match(icons,/HERO=\{'health-badge':'#hero-care','edit-look':'#care-figure','litter-bag':'#pantry-scroll'\}/);
    assert.doesNotMatch(icons.match(/const TRAY=.*/)[0],/health-badge|litter-bag/);
    for(const l of css.split('\n').filter(l=>l.includes('#cdev-open')))assert.ok(l.includes('#menu-help'));
});

test('Альбома нет ни в меню, ни на экране, а подарки за находки остались',()=>{
    const js=read('walk/album.js');
    assert.doesNotMatch(js,/createElement|showModal|album-open/);
    assert.match(js,/WalkGifts\?\.add\(p\.gift\)/);
});

test('Магазин, кафе, пекарня и почта показывают картинки, кафе и пекарня — одно окно на всех',()=>{
    const js=read('walk/city-venues.js');
    assert.match(js,/btn\.dataset\.art=art/);
    assert.match(js,/\['cafe','bakery'\]\.includes\(s\)\?staff\?\.open/);
    assert.match(js,/const card=active\.desk;if\(card\)return card\(\);/);
    assert.match(read('ui/calm-hud.css'),/#venue-bar:not\(\[hidden\]\)\) \.venue-help-pin\{display:none/);
});
