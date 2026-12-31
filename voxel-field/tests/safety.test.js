'use strict';
// Безпека спілкування дітей (walk/safety.js): фільтр імен, дозвіл дорослого, скарга, видалення акаунта.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ROOT=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const {SafetyWords}=require('../walk/safety.js');

test('Грубі слова й номери телефонів в іменах не приймаються',()=>{
    for(const bad of ['сука','СуКа','с у к а','сууукаа','cyka сука','хуй123','п.и.з.д.а','Fuck','f u c k','sh1t','b1tch','секс','0671234567','тел 067 123 45 67','Гитлер'])
        assert.equal(SafetyWords.bad(bad),true,bad);
    for(const ok of ['Солнышко','Лиса','Барсук','Барсука','Оля2015','Тигр007','Страх','Рубля','Сонечко','Emilia','Max12','Котик','Сашко','Хлебушек','Assassin'.slice(0,2)+'tra'])
        assert.equal(SafetyWords.bad(ok),false,ok);
    assert.equal(SafetyWords.shown('сука'),'Игрок');
    assert.equal(SafetyWords.shown('сука','Гость'),'Гость');
    assert.equal(SafetyWords.shown('Лиса'),'Лиса');
});

test('Сервер реєстрації відхиляє ті самі імена, що й гра',()=>{
    const server=fs.readFileSync(path.join(ROOT,'..','supabase','functions','signup','index.ts'),'utf8');
    const client=read('walk/safety.js');
    const words=src=>[...src.matchAll(/["']([а-яіїєґa-z]{3,8})["']/g)].map(m=>m[1]).sort().join();
    const ru=s=>s.slice(s.indexOf('хуй')-2,s.indexOf('фашист')+8),en=s=>s.slice(s.indexOf('fuck')-2,s.indexOf('ashole')+8);
    assert.equal(words(ru(server)),words(ru(client)));
    assert.equal(words(en(server)),words(en(client)));
    assert.match(server,/if \(badName\(nick\)\) return answer\(400/);
});

test('Друзі й дзвінки зачинені, доки дорослий не дозволив',()=>{
    const friends=read('walk/friends.js');
    assert.match(friends,/const allowed=\(\)=>!globalThis\.Safety\|\|globalThis\.Safety\.allowed\(\);/);
    // запит у друзі, пошук за ніком, згода на запит, дзвінок і вхідний дзвінок
    assert.match(friends,/if\(!okId\(id\)\|\|id===me\|\|!allowed\(\)\)return;/);
    assert.match(friends,/async function askByNick\(nick\)\{\s*if\(!allowed\(\)\)return;/);
    assert.match(friends,/async function answerRequest\(id,yes\)\{if\(yes&&!allowed\(\)\)return;/);
    assert.match(friends,/if\(call\|\|!friends\.has\(id\)\|\|!allowed\(\)\)return;/);
    assert.match(friends,/if\(!allowed\(\)\)\{toFriend\(m\.from,\{t:'decline'\}\);return;\}/);
    // перед дзвінком і перед відповіддю — правила безпеки
    assert.equal(friends.split('await globalThis.Safety.remind()').length-1,2);
    // у вікні без дозволу немає списків, є кнопка для дорослого
    assert.match(friends,/if\(!allowed\(\)\)\{[\s\S]{0,400}Safety\.askAdult\(\)/);
});

test('Дозвіл дає тільки дорослий: рік народження, приклад і згода',()=>{
    const s=read('walk/safety.js');
    assert.match(s,/Number\(sum\.value\)===a\*b&&age>=18&&age<=110&&agree\.checked/);
    assert.match(s,/\+\+tries>=3/);
    // рік народження нікуди не надсилається: на сервер іде лише позначка comm
    assert.match(s,/updateUser\(\{data:\{comm:on\?1:0\}\}\)/);
    assert.doesNotMatch(s,/updateUser\(\{data:\{[^}]*year/);
});

test('Скарга: причина зі списку, без вільного тексту; після скарги гравця заблоковано',()=>{
    const s=read('walk/safety.js'),friends=read('walk/friends.js');
    const sql=fs.readFileSync(path.join(ROOT,'..','supabase','safety.sql'),'utf8');
    const codes=[...s.matchAll(/\['(\w+)','[^']+'\]/g)].map(m=>m[1]);
    assert.deepEqual(codes,['rude','personal','name','scary','other']);
    for(const c of codes)assert.ok(sql.includes("'"+c+"'"),c);
    assert.match(s,/from\('player_reports'\)\.insert\(\{reported:target,reason:code\}\)/);
    assert.match(friends,/if\(sent===null\)return;\s*block\(id,nick\);/);
    // Три места: друг, заявка и «Сейчас в игре» (у двух последних кнопки общие — guard за «⋯»).
    assert.equal(friends.split("'warn','Пожаловаться')").length-1,2);
    assert.equal((friends.match(/\.\.\.guard\(/g)||[]).length,2);
    assert.match(sql,/grant insert \(reported, reason\) on public\.player_reports to authenticated/);
    assert.match(sql,/revoke all on public\.player_reports from anon, authenticated/);
});

test('Акаунт видаляється з гри та зі сторінки сайту; пароль перевіряє сервер',()=>{
    const s=read('walk/safety.js'),page=read('delete-account.html'),account=read('walk/account.js');
    const fn=fs.readFileSync(path.join(ROOT,'..','supabase','functions','delete-account','index.ts'),'utf8');
    assert.match(account,/id:'delete-account'/);
    assert.match(s,/functions\.invoke\('delete-account',\{body:\{password:pass\.value\}\}\)/);
    assert.match(page,/functions\.invoke\('delete-account'/);
    assert.match(fn,/signInWithPassword\(\{ email: user\.email, password \}\)/);
    assert.match(fn,/signed\.user\?\.id !== user\.id\) return answer\(403/);
    assert.ok(fn.indexOf('signInWithPassword')<fn.indexOf('admin.deleteUser'));
});

test('Сторінки для Google Play є й називають гру та пошту',()=>{
    for(const f of ['privacy.html','safety.html','delete-account.html']){
        const p=read(f);
        assert.match(p,/Прибережний район/,f);
        assert.match(p,/mailto:voxaburylo@gmail\.com/,f);
    }
    const links=JSON.parse(read('.well-known/assetlinks.json'));
    assert.equal(links[0].target.package_name,'ua.pribrezhnyrayon.game');
    assert.ok(links[0].target.sha256_cert_fingerprints.every(f=>/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)));
});

test('Технічні звіти надсилаються лише після згоди',()=>{
    assert.match(read('walk/diagnostics.js'),/return choice==='yes';/);
    assert.match(read('walk/blackbox.js'),/return c==='yes';\}catch/);
});

test('Модуль безпеки підключено перед входом у гру',()=>{
    const html=read('walk/index.html');
    assert.ok(html.indexOf('src="safety.js')>0&&html.indexOf('src="safety.js')<html.indexOf('src="account.js'));
});

test('Модуль безпеки видно іншим скриптам як globalThis.Safety',()=>{
    const vm=require('node:vm');
    const el=()=>({style:{},append(){},appendChild(){},setAttribute(){},addEventListener(){},classList:{add(){}}});
    const ctx=vm.createContext({console,document:{createElement:el,head:el(),body:el(),documentElement:el(),addEventListener(){},getElementById:()=>null},localStorage:{getItem:()=>null,setItem(){}}});
    vm.runInContext(read('walk/safety.js'),ctx);
    assert.equal(typeof vm.runInContext('globalThis.Safety&&globalThis.Safety.allowed',ctx),'function');
    assert.equal(vm.runInContext('globalThis.Safety.allowed()',ctx),false);
});

test('Дозвіл дорослого запам’ятовується для гравця з акаунта (Account — const, не globalThis)',()=>{
    const vm=require('node:vm');
    const el=()=>({style:{},append(){},appendChild(){},setAttribute(){},addEventListener(){},classList:{add(){}}});
    const store=new Map();
    const ctx=vm.createContext({console,document:{createElement:el,head:el(),body:el(),documentElement:el(),addEventListener(){},getElementById:()=>null},
        localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)}});
    vm.runInContext("const Account={id:'u1',user:{id:'u1',user_metadata:{}},client:null};",ctx);
    vm.runInContext(read('walk/safety.js'),ctx);
    assert.equal(vm.runInContext('Safety.allowed()',ctx),false);
    store.set('riverside.adult.u1','1');
    assert.equal(vm.runInContext('Safety.allowed()',ctx),true);
    vm.runInContext('Safety.revoke()',ctx);
    assert.equal(store.get('riverside.adult.u1'),'0');
    assert.equal(vm.runInContext('Safety.allowed()',ctx),false);
});
