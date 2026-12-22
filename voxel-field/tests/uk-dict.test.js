'use strict';
// Гра українською (ui/uk.js + ui/uk-dict.js): кожен російський напис у коді
// повинен мати переклад. Якщо тест падає — додай у ui/uk-dict.js рядок
// "російський текст":"український текст" для кожного рядка зі списку.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ROOT=path.join(__dirname,'..');
function language(extra={}){
    const ctx=vm.createContext({console,...extra});
    for(const f of ['ui/uk-dict.js','ui/uk.js'])vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'),ctx,{filename:f});
    return ctx;
}
const load=()=>language().ukTr;
// Рядки з коду без коментарів. Простий розбір: лапки, шаблони, коментарі, регулярні вирази.
function strings(src){
    const out=[];let i=0;
    const push=s=>{if(/[А-Яа-яЁё]/.test(s))out.push(s);};
    function scan(){
        let prev='',depth=0;
        while(i<src.length){
            const c=src[i],d=src[i+1];
            if(c==='/'&&d==='/'){i=src.indexOf('\n',i);if(i<0)break;continue;}
            if(c==='/'&&d==='*'){i=src.indexOf('*/',i+2);if(i<0)break;i+=2;continue;}
            if(c==='/'&&/[(,=:[!&|?{};+\-*%<>~^]$|^$|return$/.test(prev)){
                let j=i+1,cls=false;while(j<src.length&&src[j]!=='\n'){if(src[j]==='\\')j++;else if(src[j]==='[')cls=true;else if(src[j]===']')cls=false;else if(src[j]==='/'&&!cls)break;j++;}
                i=j+1;prev='x';continue;
            }
            if(c==="'"||c==='"'){
                const log=/console\.(warn|error|log)\(\s*$/.test(src.slice(Math.max(0,i-32),i));
                let j=i+1,s='';
                while(j<src.length&&src[j]!==c&&src[j]!=='\n'){
                    if(src[j]==='\\'){s+=src[j+1]==='n'?'\n':src[j+1];j+=2;}
                    else s+=src[j++];
                }
                if(!log)push(s);
                i=j+1;prev='x';continue;
            }
            if(c==='`'){
                let j=i+1,s='';
                while(j<src.length&&src[j]!=='`'){
                    if(src[j]==='\\'){s+=src[j+1]==='n'?'\n':src[j+1];j+=2;continue;}
                    if(src[j]==='$'&&src[j+1]==='{'){push(s);s='';i=j+2;scan();j=i;continue;}
                    s+=src[j++];
                }
                push(s);i=j+1;prev='x';continue;
            }
            if(c==='{')depth++;
            if(c==='}'&&--depth<0){i++;return;}
            if(!/\s/.test(c))prev=/[\w$]/.test(c)?(prev+c).slice(-6):c;
            i++;
        }
    }
    scan();return out;
}
function files(dir,acc=[]){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
        const p=path.join(dir,e.name);
        if(e.isDirectory()){if(!['tests','tools','node_modules','api'].includes(e.name))files(p,acc);}
        else if(e.name.endsWith('.html'))acc.push(p);
        else if(/\.js$/.test(e.name)&&!/^(uk|uk-dict|city-editor|three\.min|supabase|gltf-loader)\.js$/.test(e.name))acc.push(p);
    }
    return acc;
}
// Шукаємо слова у результаті перекладу, зокрема в частково перекладених фразах.
// Слова, спільні для двох мов («город», «школа»), самі по собі не є помилкою.
function detector(dict){
    const words=s=>s.toLowerCase().match(/[\p{L}’']+/gu)||[];
    const ru=new Set(words(Object.keys(dict).join(' ')));
    for(const w of words(Object.values(dict).join(' ')))ru.delete(w);
    // Незалежні маркери спрацьовують і тоді, коли ключ ще не потрапив у словник.
    const markers=new Set(words(`
        привет спасибо пожалуйста настройки отправить вернуться проверить сначала здесь сейчас нельзя нажми выбери подойди помоги помочь купить продать открыть закрыть
        сохранить отменить удалить недоступен остановитесь домашкой удалось задание проверь только
        осталось очередь которые нужно можно чтобы игрок внедорожник освободить вчера грохот
        вернулся получилось угостить приготовить сегодня завтрака пока попробуй нажмите выберите
    `));
    return text=>words(text).find(w=>/[ыэёъ]/.test(w)||markers.has(w)||(w.length>1&&ru.has(w)));
}
test('Перевірка помічає пропуски без ы, э, ё, ъ і змішані речення',()=>{
    const detect=detector(language().UK_DICT);
    for(const text of ['Сначала остановитесь','Не удалось сохранить парковку','Допомогти с домашкой','Задание пропущено','Купить трактор'])
        assert.ok(detect(text),text);
    for(const text of ['Полито грядок: 5','Школа','Відкрити город','Сонце над містом'])assert.equal(detect(text),undefined,text);
    assert.ok(strings('`<b>${ready?"Готово":"Сначала остановитесь"}</b>`').includes('Сначала остановитесь'));
});
test('Переклад: слова, яких немає в українській мові, не трапляються після перекладу',()=>{
    const {ukTr:tr,UK_DICT}=language(),left=[];
    const russian=detector(UK_DICT);
    for(const f of files(ROOT)){
        const src=fs.readFileSync(f,'utf8');
        const html=f.endsWith('.html');
        if(html&&!src.includes('ui/uk.js'))continue;
        const markup=html?src.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,''):'';
        for(const s of html?[markup]:strings(src)){
            // Пошукові синоніми служб, а також закінчення «зголодніла» у вихідному тексті.
            if(path.basename(f)==='city.js'&&/ (101|102|103)$/.test(s)&&/^(лікарня|поліція|пожежна) /.test(s))continue;
            if(s==='ась'&&/(?:family|pets)\.js$/.test(f))continue;
            if(/^(?:country-life\.js:|TownBrain:)/.test(s))continue;
            if(!html&&/[{};]\s*[#.@a-z-]+\s*[{:(]/.test(s)&&s.includes('{'))continue; // CSS
            if(!html&&/\b(vec[234]|gl_\w+|texture2D|uniform|float)\b/.test(s))continue; // шейдери
            // Вилучаємо теги, але перевіряємо й текст доступних підписів.
            const attrs=Array.from(s.matchAll(/(?:title|aria-label|alt|placeholder|data-tip|data-label)=(?:"([^"]*)|'([^']*)')/g),m=>m[1]??m[2]);
            for(const part of [...s.split(/<[^>]*>/),...attrs]){
                if(!/[а-яё]/i.test(part))continue;
                const t=tr(part),word=russian(t);
                if(word)left.push(path.relative(ROOT,f)+': '+part.trim().slice(0,100)+' → '+word);
            }
        }
    }
    assert.deepEqual([...new Set(left)],[],'Немає перекладу в ui/uk-dict.js');
});
test('Переклад: цілі рядки, частини речень, і українське не ламається',()=>{
    const tr=load();
    assert.equal(tr('Очередь действий'),'Черга дій');
    assert.equal(tr('Закрыть'),'Закрити');
    assert.equal(tr('В запасе: 5'),'У запасі: 5');
    assert.equal(tr('Город'),'Місто');
    assert.equal(tr('Засипати весь город?'),'Засипати весь город?');
    assert.equal(tr('Ми якраз зустрілися'),'Ми якраз зустрілися');
    assert.equal(tr('Мурка отстала и потерялась! Поищи у леса около дома или позвони в полицию.'),'Мурка відстала й загубилася! Пошукай біля лісу коло дому або подзвони в поліцію.');
    assert.equal(tr('nick_42'),'nick_42');
});

test('Вивіски на полотні, зокрема назви маршрутів після toUpperCase()',()=>{
    class Canvas{fillText(s){return s;} measureText(s){return s;}}
    const ctx=language({CanvasRenderingContext2D:Canvas}),canvas=new Canvas();
    const names=vm.runInContext(fs.readFileSync(path.join(ROOT,'walk/quarry-jobs.js'),'utf8')+'\nquarryRoutes.map(r=>r.name.toUpperCase())',ctx);
    assert.deepEqual(Array.from(names,n=>canvas.fillText(n)),['БЕТОННИЙ ЗАВОД','РІЧКОВИЙ ПРИЧАЛ']);
    assert.equal(canvas.measureText('ПРИЁМНАЯ'),'ПРИЙМАЛЬНЯ');
    assert.equal(canvas.fillText('ДЕЖУРНАЯ ЧАСТЬ'),'ЧЕРГОВА ЧАСТИНА');
    assert.equal(canvas.fillText('ПОЖАРНАЯ ЧАСТЬ'),'ПОЖЕЖНА ЧАСТИНА');
    assert.equal(canvas.fillText('Ы М Б Ш'),'І М Б Ш');
});
test('Зібрані написи, числа та підказки',()=>{
    const tr=load();
    for(const [a,b] of [
        ['. Заработай на огороде или рыбалке.','. Зароби на городі або риболовлі.'],
        ['В очереди уже 10 дел','У черзі вже 10 справ'],
        ['Пропущено: Ремонт · предмет недоступен','Пропущено: Ремонт · предмет недоступний'],
        ['Полито грядок: 4','Полито грядок: 4'],
        ['✏️ Помочь с домашкой: 📚 Чтение','✏️ Допомогти з домашнім завданням: 📚 Читання'],
        ['Правильно 4 из 5. Опыт навыков: +15 (чтение помогает в общении).','Правильно 4 з 5. Досвід навичок: +15 (читання допомагає в спілкуванні).'],
        ['🍀 Лишний урожай: сладкий перец +1','🍀 Зайвий урожай: солодкий перець +1'],
        ['Угостить: клубника · 2','Пригостити: полуниця · 2'],
        ['Сначала остановитесь','Спочатку зупиніться'],
        ['Угостить: морковь · 2','Пригостити: морква · 2'],
        ['Сюда не помещается. Предмет вернулся на место.','Тут замало місця. Предмет повернувся на місце.'],
        ['Осталась только копоть, а прибор надо починить.','Залишилася тільки кіптява, а прилад треба полагодити.'],
        ['Задание пропущено. Проверь грядки и баланс.','Завдання пропущено. Перевір грядки й баланс.']
    ])assert.equal(tr(a),b,a);
});
test('Ніки й паролі залишаються дослівними, навіть коли збігаються з написом',()=>{
    const ctx=language({prompt:(message,value)=>[message,value]});
    const secret='  Купить Лиса · Закрыть  ';
    assert.equal(ctx.ukTr('Пароль изменён. Ник: Лиса · пароль: '+secret),'Пароль змінено. Нік: Лиса · пароль: '+secret);
    assert.deepEqual(ctx.prompt('Закрыть','Лиса'),['Закрити','Лиса']);
    for(const [input,expected] of [
        ['Сейчас: Лиса. Пароль останется прежним, друзья и участки — тоже.','Зараз: Лиса. Пароль залишиться той самий, друзі й ділянки також.'],
        ['Все участки (2) станут свободными. Лиса при входе выберет новое место.','Усі ділянки (2) стануть вільними. Лиса під час входу вибере нове місце.'],
        ['Участок «А» станет свободным, его сможет занять другой игрок. Лиса при входе выберет новое место.','Ділянка «А» стане вільною, її зможе зайняти інший гравець. Лиса під час входу вибере нове місце.'],
        ['✨ Новый «Лиса»','✨ Новий «Лиса»'],
        ['Такого ника нет. Может, ты «Лиса»?','Такого ніка немає. Може, ти «Лиса»?']
    ]){
        assert.equal(ctx.ukTr(input),expected);
        assert.equal(ctx.ukTr(expected),expected);
    }
    ctx.ukKeep('Внедорожник');
    assert.equal(ctx.ukTr('Внедорожник хочет дружить'),'Внедорожник хоче дружити');
});
