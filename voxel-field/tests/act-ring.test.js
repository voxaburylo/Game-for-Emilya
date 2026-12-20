'use strict';
// C4 (20.12.2026): меню у мебели — круг картинок. На кнопке снимок жителя, который делает
// это дело с такой же вещью (tools/icon-studio/acts.py), иначе снимок самой вещи.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const WALK=path.join(__dirname,'..','walk');
const src=fs.readFileSync(path.join(WALK,'object-acts.js'),'utf8');
const index=JSON.parse(fs.readFileSync(path.join(WALK,'icons','index.json'),'utf8'));
const shots=Object.fromEntries([...src.match(/const actShots=\{([^}]*)\}/)[1].matchAll(/'([^']+)':'([^']+)'/g)].map(m=>[m[1],m[2]]));

test('Главные дела у кровати, стула, плиты и телевизора — со снимком жителя за делом',()=>{
    for(const label of ['Поспать','Вздремнуть','Сесть','Сесть на край','Почитать книгу','Выбрать рецепт','Смотреть телевизор','Поесть','Принять душ','Сходить в туалет']){
        const id=shots[label];
        assert.ok(id,'нет картинки для «'+label+'»');
        const entry=index.acts?.[id];
        assert.ok(entry,'нет снимка '+id);
        const file=path.join(WALK,entry.file);
        assert.ok(fs.existsSync(file),'нет файла '+entry.file);
        const head=fs.readFileSync(file).subarray(0,16).toString('latin1');
        assert.ok(head.startsWith('RIFF')&&head.includes('WEBP'),entry.file+' не webp');
    }
});

test('Каждый снимок дел подключён к делу из меню, и такое дело есть в коде',()=>{
    const used=new Set(Object.values(shots));
    for(const id of Object.keys(index.acts||{}))assert.ok(used.has(id),'снимок '+id+' нигде не используется');
    for(const label of Object.keys(shots))assert.ok(src.includes("'"+label+"'")||['Включить','Выключить'].includes(label),'в меню нет дела «'+label+'»');
});

test('Круг только для коротких дел, длинные списки (рецепты, кормушка) остаются списком',()=>{
    const fits=src.match(/const fitsRing=([^\n]+)/)[1];
    assert.match(fits,/!o\.food&&!o\.art/);
    assert.match(fits,/<=8/);
});
