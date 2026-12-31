'use strict';
// 31.12: первые минуты, главное меню и друзья.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');

// Настоящий walkNotice на карточке в памяти и с ручным таймером.
function notices(){
    const timers=[];let card;
    const node=()=>({hidden:false,textContent:'',children:[],on:null,append(...k){this.children.push(...k);},setAttribute(){},
        get firstChild(){return this.children[0];},get lastChild(){return this.children.at(-1);},addEventListener(t,f){this.on=f;}});
    const ctx=vm.createContext({console,Date,Math,setTimeout:(f)=>{timers.push(f);return timers.length;},clearTimeout(){},
        document:{createElement:()=>{const n=node();card||=n;return n;},body:{append(){}}}});
    const src=read('walk/life-hud.js');
    vm.runInContext(src.slice(src.indexOf('const walkNotice='),src.indexOf('// Ответ на действие в открытом диалоге'))+';this.say=walkNotice;',ctx);
    return {say:ctx.say,get text(){return card.hidden?'':card.firstChild.textContent;},get card(){return card;},pass(){timers.splice(0).forEach(f=>f());}};
}
test('Заявка в друзья не теряется за наградами и открывает окно друзей по нажатию',()=>{
    const n=notices();let opened=0;
    n.say('Награда 1');n.say('Награда 2');n.say('👋 Зайчик хочет дружить','',6000,()=>opened++);n.say('Награда 3');n.say('Награда 4');
    assert.equal(n.text,'Награда 1');
    n.pass();n.pass();
    assert.equal(n.text,'👋 Зайчик хочет дружить');
    n.card.onclick();assert.equal(opened,1);
    n.pass();n.pass();
    assert.notEqual(n.text,'👋 Зайчик хочет дружить');
    assert.equal(n.card.onclick,null,'у следующей плашки нет чужого действия');
});

test('Главное меню: «Удалить аккаунт» только в настройках, у «Войти» есть картинка',()=>{
    const css=read('ui/play.css');
    const main=css.match(/#life-menu:not\(\.preferences\)>\.kid-grid>:is\(([^)]*)\)/)[1];
    const settings=css.match(/#life-menu\.preferences>\.kid-grid>:is\(button,a\):not\(([^)]*)\)/)[1];
    assert.match(main,/#delete-account/);assert.match(settings,/#delete-account/);
    assert.match(read('ui/kid-icons.js'),/'sign-in':\['kid-login'/);
    const art=css.match(/#sign-in\{--sheet:url\(([^)]*)\)/)[1];
    assert.ok(fs.existsSync(path.join(ROOT,'ui',art)));
});

test('Повторная сверка списка не объявляет старую заявку заново, «пожаловаться» — за «⋯»',()=>{
    const f=read('walk/friends.js');
    assert.match(f,/before=new Set\(requests\.keys\(\)\);requests\.clear\(\)/);
    assert.match(f,/allowed\(\)&&!before\.has\(other\)\)askedToast/);
    assert.equal(f.match(/\.\.\.guard\(/g).length,2);
});
