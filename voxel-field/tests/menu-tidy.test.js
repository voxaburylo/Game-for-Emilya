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

test('Плашка находки ждёт, пока открыто любое окно',()=>{
    const js=read('walk/album.js');
    const gate=js.slice(js.indexOf('function next()'),js.indexOf('queue.shift()'));
    for(const id of ['dialog','#life-menu','#goals-panel','#hero-panel','#landscape-menu','#economy-panel','#skills-panel'])assert.ok(gate.includes(id),id);
});

test('Магазин, кафе, пекарня и почта показывают картинки, кафе и пекарня — одно окно на всех',()=>{
    const js=read('walk/city-venues.js');
    assert.match(js,/btn\.dataset\.art=art/);
    assert.match(js,/\['cafe','bakery'\]\.includes\(s\)\?staff\?\.open/);
    assert.match(js,/const card=active\.desk;if\(card\)return card\(\);/);
    assert.match(read('ui/calm-hud.css'),/#venue-bar:not\(\[hidden\]\)\) \.venue-help-pin\{display:none/);
});
