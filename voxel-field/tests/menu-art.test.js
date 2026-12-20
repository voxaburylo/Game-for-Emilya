'use strict';
// G1 из гида удобства: у каждой кнопки меню своя картинка.
// Тест читает файлы игры без браузера и ищет три беды:
//   1) у кнопки нет картинки (ребёнок, который не читает, не поймёт, что это);
//   2) картинка указана, но её нет (нет правила в CSS или нет файла);
//   3) у двух РАЗНЫХ вещей одна и та же картинка (Тюльпаны и Нарциссы — одна клумба).
// Разделы («Сад», «Полы») могут брать картинку своей вещи — это не повтор.
// Одна и та же вещь в двух меню (удочка в «Инструментах» и в «Рыбалке») — тоже не повтор.
//
// Известные беды, которые чинят другие задачи гида, записаны в DEBTS. Они видны в отчёте
// как «todo» и не валят общий прогон, пока их не починили. Строго: MENU_ART_STRICT=1.
// Когда беду починили, тест «Список известных бед не устарел» попросит убрать её из DEBTS.
// Проверка того, что картинка правда рисуется в браузере: tools/hud-check/check.py --art.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..'),WALK=path.join(ROOT,'walk'),UI=path.join(ROOT,'ui');
const read=f=>fs.readFileSync(f,'utf8');
const STRICT=process.env.MENU_ART_STRICT==='1';

// Беды, о которых уже знает гид. Ключ — как в сообщении теста, значение — задача, которая чинит.
const DEBTS={
    'одна картинка «outdoors-flowerbed»: Луговые цветы, Тюльпаны, Нарциссы, Анемоны, Ранункулюсы':'F3',
    'одна картинка «wall-white»: Комната, Чертёж, Гараж, Белёный кирпич':'B1',
    'одна картинка «foundation-block»: Фундамент под комнату, Терраса, Погреб, Балкон, Мои чертежи, Каменный фундамент':'B1',
    // Ниже — найдено этим тестом 20.12.2026, в гиде отдельной задачи нет.
    'одна картинка «garden-soil»: Засыпать, Убрать цветы, Выровнять землю':'нет в гиде',
    'одна картинка «trash»: Снести комнату, Очистить клетку':'нет в гиде',
    'одна картинка «yard-edge»: Каменный, Снять бордюр':'нет в гиде',
    'одна картинка «garden-spade»: Вскопать, Лопата':'нет в гиде',
};

// ---------- картинки, которые знает CSS ----------
// Кроме [data-art="…"], картинку дают и другие правила: по id (#menu-help{--sheet:…}),
// по другому признаку ([data-ride=bike], [data-shelf-tab=transport]). Такие правила с файлом
// картинки обычно сильнее data-art, поэтому считаем, что рисуется именно их файл.
const pictures=new Map();
function cssArts(){
    const arts=new Map();
    for(const dir of [UI,WALK])for(const f of fs.readdirSync(dir).filter(f=>f.endsWith('.css'))){
        const file=path.join(dir,f),css=read(file).replace(/\/\*[\s\S]*?\*\//g,'');
        for(const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
            const names=[...m[1].matchAll(/\[data-art=["']?([\w-]+)["']?\]/g)].map(x=>x[1]);
            const urls=[...m[2].matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map(x=>x[1]).filter(u=>!/^(data:|https?:)/.test(u)).map(u=>path.resolve(dir,u));
            if(urls.length)for(const part of m[1].split(/,(?![^()]*\))/)){
                // Только простые признаки самой кнопки: «#id», «[data-x=v]» в конце селектора (без ::after и т.п.).
                const last=part.trim().replace(/::?before$/,'').split(/[\s>+~(]+/).pop().replace(/\)+$/,'');
                for(const x of [...part.matchAll(/(?:^|[\s(,])(#[\w-]+|\[data-(?!art)[\w-]+=["']?[^\]"']+["']?\])(?=[,)\s]|$)/g)].map(x=>x[1]).concat(/^(#[\w-]+|\[data-(?!art)[^\]]+\])$/.test(last)?[last]:[])){
                    const key=x.startsWith('#')?'id:'+x.slice(1):x.replace(/^\[([\w-]+)=["']?([^\]"']+)["']?\]$/,'$1=$2');
                    if(!pictures.has(key))pictures.set(key,new Set());
                    for(const u of urls)pictures.get(key).add(u);
                }
            }
            for(const n of names){
                if(!arts.has(n))arts.set(n,{urls:[]});
                arts.get(n).urls.push(...urls);
            }
        }
    }
    return arts;
}
// Что рисуется на кнопке: {sig — чем сравнивать, urls — какие файлы должны быть} или null.
function pictureOf(b){
    const keys=[b.id&&'id:'+b.id,...Object.entries(b.attrs||{}).filter(([k])=>k.startsWith('data-')&&k!=='data-art').map(([k,v])=>k+'='+v)].filter(Boolean);
    for(const k of keys)if(pictures.has(k)){const urls=[...pictures.get(k)];return {sig:urls.map(u=>path.basename(u)).join('+'),urls,from:k};}
    if(b.art&&arts.has(b.art))return {sig:'art:'+b.art,urls:arts.get(b.art).urls,from:'data-art='+b.art};
    return null;
}

// ---------- маленький разбор HTML: дерево тегов ----------
const VOID=new Set(['area','base','br','col','embed','hr','img','input','link','meta','source','track','wbr']);
function tree(html){
    const root={tag:'#root',attrs:{},kids:[],text:''};let cur=root;
    html=html.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,'');
    const re=/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
    for(const m of html.matchAll(re)){
        if(m[4]!==undefined){for(let n=cur;n;n=n.parent)n.text+=m[4];continue;}
        const tag=m[2].toLowerCase();
        if(m[1]){for(let n=cur;n&&n!==root;n=n.parent)if(n.tag===tag){cur=n.parent;break;}continue;}
        const attrs={};for(const a of m[3].matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))attrs[a[1]]=a[2]??a[3]??a[4]??'';
        const node={tag,attrs,kids:[],text:'',parent:cur};cur.kids.push(node);
        if(!VOID.has(tag)&&!/\/\s*$/.test(m[3]))cur=node;
    }
    return root;
}
const all=(n,f,out=[])=>{for(const k of n.kids){if(f(k))out.push(k);all(k,f,out);}return out;};
const label=b=>{const s=b.kids.find(k=>k.tag==='span');return (s||b).text.trim().replace(/\s+/g,' ').replace(/^\d+\.\s*/,'')||b.attrs['aria-label']||b.attrs.id||'?';};

// ---------- все кнопки меню ----------
// kind: 'thing' — вещь или действие с вещью; 'section' — раздел, который открывает другое меню.
function menuButtons(){
    const doc=tree(read(path.join(WALK,'index.html'))),list=[];
    const pages=all(doc,n=>n.attrs['data-page']!==undefined&&/garden-options/.test(n.attrs.class||''));
    for(const p of pages){
        const title=p.attrs['data-title']||p.attrs['data-page'];
        for(const b of p.kids.filter(k=>k.tag==='button')){
            const a=b.attrs,section=a['data-open']!==undefined;
            const key=section?'open:'+a['data-open']:['data-tool','data-hand-tool','data-ride','data-area','data-action','id']
                .map(k=>a[k]!==undefined?k+':'+a[k]:'').find(Boolean)||'label:'+label(b);
            list.push({menu:p.attrs['data-page']==='root'?'Предметы':'Предметы → '+title,page:p.attrs['data-page'],
                name:label(b),key,id:a.id||'',art:a['data-art']||'',kind:section?'section':'thing',
                // «Предметы» рисует shelf-menu.js: раздел становится плиткой с data-shelf-tab.
                attrs:p.attrs['data-page']==='root'&&section?{...a,'data-shelf-tab':a['data-open']}:a});
        }
    }
    // Меню ☰: плитки — прямые кнопки .life-card. kid-icons.js меняет им картинку по id.
    const src=read(path.join(UI,'kid-icons.js'));
    const block=name=>src.match(new RegExp('const '+name+'=\\{([\\s\\S]*?)\\n\\s*\\};'))?.[1]||src.match(new RegExp('const '+name+'=\\{([^\\n]*)\\};'))?.[1]||'';
    const over=Object.fromEntries([...block('MENU').matchAll(/'([\w-]+)':\['([\w-]+)'(?:,'([^']*)')?/g)].map(m=>[m[1],{art:m[2],word:m[3]}]));
    const tray=Object.fromEntries([...block('TRAY').matchAll(/'([\w-]+)':\['([\w-]+)'(?:,'([^']*)')?/g)].map(m=>[m[1],{art:m[2],word:m[3]}]));
    const card=all(doc,n=>n.attrs.id==='life-menu')[0]?.kids.find(k=>/life-card/.test(k.attrs.class||''));
    assert.ok(card,'не нашёл меню ☰ (#life-menu .life-card) в walk/index.html');
    for(const b of card.kids.filter(k=>k.tag==='button')){
        const id=b.attrs.id||'',o=over[id];
        list.push({menu:'Меню ☰',page:'life',name:o?.word||label(b),key:'id:'+id,id,art:o?.art||b.attrs['data-art']||'',kind:'thing',attrs:b.attrs});
    }
    for(const [id,o] of Object.entries(tray))list.push({menu:'Меню ☰',page:'life',name:o.word||id,key:'id:'+id,id,art:o.art,kind:'thing',attrs:{id}});
    return list;
}

// Разделы нижнего меню стройки (build-menu.js): картинка — файл или нарисованный значок.
function buildSections(){
    const src=read(path.join(WALK,'build-menu.js'));
    const consts=Object.fromEntries([...src.matchAll(/\b(\w)='([^']*)'/g)].map(m=>[m[1],m[2]]));
    const out=[];
    for(const [tab,name] of [['BUILD','Стройка'],['FURN','Мебель']]){
        const body=src.match(new RegExp('const '+tab+'=\\[([\\s\\S]*?)\\n    \\];'))?.[1];
        assert.ok(body,'не нашёл список '+tab+' в walk/build-menu.js');
        for(const m of body.matchAll(/\{k:'([\w-]+)',name:'([^']+)',(img:((?:\w\+)?'[^']*')|svg:'([\w-]+)')/g)){
            const img=m[4]?m[4].replace(/^(\w)\+'(.*)'$/,(_,c,s)=>(consts[c]??'')+s).replace(/^'(.*)'$/,'$1'):'';
            out.push({menu:'Стройка → '+name,name:m[2],key:'cat:'+m[1],img,svg:m[5]||''});
        }
    }
    return out;
}

const arts=cssArts(),buttons=menuButtons(),sections=buildSections();
const problems=[];
const add=(msg,where)=>problems.push({msg,where});

for(const b of buttons){
    b.pic=pictureOf(b);
    if(!b.pic){add(b.art?'картинки «'+b.art+'» нет в CSS: '+b.menu+' → '+b.name:'нет картинки: '+b.menu+' → '+b.name,b.menu);continue;}
    for(const u of b.pic.urls)if(!fs.existsSync(u))add('нет файла '+path.relative(ROOT,u)+' для '+b.pic.from+': '+b.menu+' → '+b.name,b.menu);
}
// Повторы среди вещей: одна картинка — одна вещь.
const byArt=new Map();
for(const b of buttons.filter(b=>b.kind==='thing'&&b.pic)){
    if(!byArt.has(b.pic.sig))byArt.set(b.pic.sig,new Map());
    const keys=byArt.get(b.pic.sig);if(!keys.has(b.key))keys.set(b.key,b);
}
for(const [sig,keys] of byArt)if(keys.size>1){
    const l=[...keys.values()];
    add('одна картинка «'+sig.replace(/^art:/,'')+'»: '+l.map(b=>b.name).join(', '),[...new Set(l.map(b=>b.menu))].join(', '));
}
// Разделы на одной странице не должны быть похожи друг на друга.
const byPage=new Map();
for(const b of buttons.filter(b=>b.kind==='section'&&b.pic)){
    const k=b.page+'|'+b.pic.sig;if(!byPage.has(k))byPage.set(k,[]);byPage.get(k).push(b);
}
for(const l of byPage.values())if(l.length>1)add('одна картинка «'+l[0].pic.sig.replace(/^art:/,'')+'» у разделов: '+l.map(b=>b.name).join(', '),l[0].menu);
// Нижнее меню стройки.
for(const tab of ['Стройка','Мебель']){
    const l=sections.filter(s=>s.menu==='Стройка → '+tab),seen=new Map();
    for(const s of l){
        if(!s.img&&!s.svg){add('нет картинки: '+s.menu+' → '+s.name,s.menu);continue;}
        if(s.img&&!fs.existsSync(path.join(WALK,s.img)))add('нет файла walk/'+s.img+': '+s.menu+' → '+s.name,s.menu);
        const pic=s.img||'svg:'+s.svg;
        if(seen.has(pic))add('одна картинка «'+pic+'» у разделов: '+seen.get(pic)+', '+s.name,s.menu);else seen.set(pic,s.name);
    }
}

test('Тест видит все меню',()=>{
    // Защита от «тест ничего не нашёл, значит всё хорошо».
    for(const p of ['root','rooms','walls','floors','garden','planting','tools','transport','sitework'])
        assert.ok(buttons.some(b=>b.page===p),'не нашёл кнопок на странице '+p);
    assert.ok(buttons.filter(b=>b.page==='life').length>=8,'мало плиток в меню ☰');
    assert.ok(sections.length>=15,'мало разделов в нижнем меню стройки');
    assert.ok(arts.size>100,'мало картинок в CSS');
});

const menus=[...new Set([...buttons.map(b=>b.menu),...sections.map(s=>s.menu)])];
for(const menu of menus){
    const mine=problems.filter(p=>p.where.split(', ').includes(menu)&&p.where.split(', ')[0]===menu);
    const fresh=mine.filter(p=>STRICT||!DEBTS[p.msg]),old=mine.filter(p=>!STRICT&&DEBTS[p.msg]);
    test('Картинки: '+menu,()=>{
        assert.equal(fresh.length,0,'\n'+fresh.map(p=>'  • '+p.msg).join('\n')+'\n');
    });
    for(const p of old)test(p.msg,{todo:'чинит задача '+DEBTS[p.msg]},()=>assert.fail(p.msg));
}

test('Список известных бед не устарел',()=>{
    const now=new Set(problems.map(p=>p.msg));
    const fixed=Object.keys(DEBTS).filter(k=>!now.has(k));
    assert.deepEqual(fixed,[],'\nЭти беды уже починены, уберите их из DEBTS в tests/menu-art.test.js:\n'+fixed.map(k=>'  • '+k).join('\n')+'\n');
});
