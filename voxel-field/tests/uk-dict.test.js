'use strict';
// Гра українською (ui/uk.js + ui/uk-dict.js): кожен російський напис у коді
// повинен мати переклад. Якщо тест падає — додай у ui/uk-dict.js рядок
// "російський текст":"український текст" для кожного рядка зі списку.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
function load(){
    const ctx=vm.createContext({console,Number,Date,String,Map,Set,WeakMap,Object});
    for(const f of ['ui/uk-dict.js','ui/uk.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),ctx,{filename:f});
    return ctx.ukTr;
}
// Рядки з коду без коментарів. Простий розбір: лапки, шаблони, коментарі, регулярні вирази.
function strings(src){
    const out=[];let i=0,prev='';
    const push=s=>{if(/[А-Яа-яЁё]/.test(s))out.push(s);};
    while(i<src.length){
        const c=src[i],d=src[i+1];
        if(c==='/'&&d==='/'){i=src.indexOf('\n',i);if(i<0)break;continue;}
        if(c==='/'&&d==='*'){i=src.indexOf('*/',i+2);if(i<0)break;i+=2;continue;}
        if(c==='/'&&/[(,=:[!&|?{};+\-*%<>~^]$|^$|return$/.test(prev)){
            let j=i+1,cls=false;while(j<src.length&&src[j]!=='\n'){if(src[j]==='\\')j++;else if(src[j]==='[')cls=true;else if(src[j]===']')cls=false;else if(src[j]==='/'&&!cls)break;j++;}
            i=j+1;prev='x';continue;
        }
        if(c==="'"||c==='"'){let j=i+1,s='';while(j<src.length&&src[j]!==c&&src[j]!=='\n'){if(src[j]==='\\'){s+=src[j+1]==='n'?'\n':src[j+1];j+=2;}else s+=src[j++];}push(s);i=j+1;prev='x';continue;}
        if(c==='`'){
            let j=i+1,s='';
            while(j<src.length&&src[j]!=='`'){
                if(src[j]==='\\'){s+=src[j+1]==='n'?'\n':src[j+1];j+=2;continue;}
                if(src[j]==='$'&&src[j+1]==='{'){push(s);s='';let depth=1;j+=2;while(j<src.length&&depth){if(src[j]==='{')depth++;else if(src[j]==='}')depth--;else if(src[j]==='`'){j++;while(j<src.length&&src[j]!=='`')j++;}j++;}continue;}
                s+=src[j++];
            }
            push(s);i=j+1;prev='x';continue;
        }
        if(!/\s/.test(c))prev=/[\w$]/.test(c)?(prev+c).slice(-6):c;
        i++;
    }
    return out;
}
function files(dir,acc=[]){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
        const p=path.join(dir,e.name);
        if(e.isDirectory()){if(!['tests','tools','node_modules','api'].includes(e.name))files(p,acc);}
        else if(/\.js$/.test(e.name)&&!/^(uk|uk-dict|city-editor|three\.min|supabase|gltf-loader)\.js$/.test(e.name))acc.push(p);
    }
    return acc;
}
test('Переклад: слова, яких немає в українській мові, не трапляються після перекладу',()=>{
    const tr=load(),left=[];
    for(const f of files(ROOT)){
        const src=fs.readFileSync(f,'utf8');
        for(let s of strings(src)){
            if(/[{};]\s*[#.@a-z-]+\s*[{:(]/.test(s)&&s.includes('{'))continue; // CSS
            if(/\b(vec[234]|gl_\w+|texture2D|uniform|float)\b/.test(s))continue; // шейдери
            if(/^[А-ЯЁ ]+$/.test(s.trim())&&s.trim().length<16)continue; // таблиця для перевірки зору
            for(const part of s.split(/<[^>]*>/)){
                if(!/[ыэёъЫЭЁЪ]/.test(part))continue;
                const t=tr(part);
                if(/[ыэёъЫЭЁЪ]/.test(t))left.push(path.relative(ROOT,f)+': '+part.trim().slice(0,80));
            }
        }
    }
    assert.deepEqual([...new Set(left)],[],'Немає перекладу в ui/uk-dict.js');
});
test('Переклад: цілі рядки, частини речень, і українське не ламається',()=>{
    const tr=load();
    assert.equal(tr('Закрыть'),'Закрити');
    assert.equal(tr('В запасе: 5'),'У запасі: 5');
    assert.equal(tr('Город'),'Місто');
    assert.equal(tr('Засипати весь город?'),'Засипати весь город?');
    assert.equal(tr('Ми якраз зустрілися'),'Ми якраз зустрілися');
    assert.equal(tr('Мурка отстала и потерялась! Поищи у леса около дома или позвони в полицию.'),'Мурка відстала й загубилася! Пошукай біля лісу коло дому або подзвони в поліцію.');
    assert.equal(tr('nick_42'),'nick_42');
});
