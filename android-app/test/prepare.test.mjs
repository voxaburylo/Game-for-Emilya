import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {PAGES,neverOpened,prepare,prepareSmall,glbParts,shareCopies,wanted} from '../prepare.mjs';

const here=join(dirname(fileURLToPath(import.meta.url)),'..'),game=join(here,'../voxel-field');
const read=(...p)=>readFileSync(join(...p),'utf8');

test('В приложение попадают все файлы игры без изменений, лишнее не попадает',()=>{
    const dir=mkdtempSync(join(tmpdir(),'riverside-'));
    try{
        const www=join(dir,'www'),pack=join(dir,'pack');
        prepare({www,pack});
        const spare=neverOpened(game),got=new Set(readdirSync(pack,{recursive:true}).map(p=>p.replaceAll('\\','/')));
        for(const p of readdirSync(join(game,'walk'),{recursive:true})){
            const name='walk/'+p.replaceAll('\\','/');
            assert.equal(got.has(name),wanted(name)&&!spare(name),name);
        }
        for(const p of ['district','tests','tools','api','index.html','walk/sw.js','.well-known'])assert.ok(!got.has(p),p);
        for(const page of PAGES){
            const html=read(pack,page);
            assert.equal(html.replace(/<script src="\/(capacitor|app-shell)\.js"><\/script>/g,''),read(game,page));
            assert.ok(html.indexOf('/app-shell.js')<html.indexOf('</head>'));
        }
        // Одинаковый путь в двух модулях Google Play не принимает.
        for(const p of readdirSync(www))assert.ok(!got.has(p),p);
        assert.ok(existsSync(join(www,'capacitor.js')));
    }finally{rmSync(dir,{recursive:true,force:true});}
});

test('Из картинок убраны только те, вместо которых Android берёт другой файл',()=>{
    const spare=neverOpened(game);
    for(const p of ['walk/decor/oak_wood_planks.jpg','walk/roof/corrugated_iron_diff.jpg','walk/decor/relief/brick_wall_003.webp',
        'walk/decor/thumb-oak_wood_planks.ktx2','walk/models/forest-oak.webp','walk/city/ua/manhole.glb'])assert.ok(spare(p),p);
    for(const p of ['walk/sky/1024/px.jpg','walk/models/ground-lawn-2k.webp','walk/market/fair.glb','walk/furniture/portable_generator/normal_1.jpg'])assert.ok(spare(p),p);
    assert.ok(read(game,'walk/ground-paint.js').includes("return mobile?{grass:'models/ground-lawn.webp',relief:'models/ground-lawn-relief.webp'}"));
    assert.ok(read(game,'walk/market.js').includes("lite?'market/fair-lite.glb':'market/fair.glb'"));
    for(const js of ['walk/walk.js','walk/weather.js'])assert.ok(!/sky\/1024/.test(read(game,js))&&read(game,js).includes('mobile?512:1024'));
    for(const p of ['loading-valley-4k.mp4','zones/city.mp4','zones/city-4k.webp','zones/home.webp'])assert.ok(spare('walk/'+p),p);
    for(const p of ['loading-valley.mp4','loading-river.mp4','zones/city-touch.webp','zones/city-tall.webp'])assert.ok(!spare('walk/'+p),p);
    assert.ok(read(game,'walk/zones.js').includes("(tall.matches?'-tall':art.mobile?'-touch':art.size)+'.webp'"));
    assert.ok(read(game,'walk/zones.js').includes('art.live&&!art.mobile&&'));
    assert.match(read(game,'walk/loading.js'),/mobile=\/Android[^;]*;[^]*big=!mobile&&/);
    // Без двойника, исключения из сжатия, картинки меню и сами двойники остаются.
    for(const p of ['walk/decor/thumb-oak_wood_planks.jpg','walk/roof/reed_roof_04_nor_gl.jpg','walk/decor/relief/medieval_blocks_03-s.webp',
        'walk/decor/oak_wood_planks.ktx2','walk/models/laminate-3.jpg','walk/models/ground-grass.webp','walk/city/ua/manhole-lite.glb','walk/city/ua/seat.glb','walk/walk.js'])assert.ok(!spare(p),p);
    assert.match(read(game,'walk/render-quality.js'),/function mobileGraphics\(\)\{[^}]*Android/);
    // Карьер — отдельная страница без двойников: ей нужны обычные картинки.
    for(const [,js] of read(game,'walk/quarry.html').matchAll(/src="([\w-]+\.js)/g))
        for(const [,name] of read(game,'walk',js).matchAll(/texture\('([\w-]+)'/g))
            for(const e of ['.webp','.jpg'])assert.ok(!spare('walk/models/'+name+e),name);
    // Картинки из стилей и меню браузер показывает сам, двойники там не работают.
    for(const css of readdirSync(join(game,'walk')).filter(f=>f.endsWith('.css')))
        for(const [,url] of read(game,'walk',css).matchAll(/url\(["']?([\w/.-]+)/g))assert.ok(!spare('walk/'+url),url);
    assert.ok(read(game,'walk/decor-data.js').includes("(mobile?'-s':'')+'.webp'"));
});

test('Адрес внутри приложения совпадает с адресом сайта: на нём держатся вход и приглашения',()=>{
    const config=JSON.parse(read(here,'capacitor.config.json'));
    const links=JSON.parse(read(game,'.well-known/assetlinks.json'));
    assert.equal(config.server.androidScheme,'https');
    assert.ok(!config.server.url,'приложение не должно открывать сайт');
    assert.ok(read(game,'privacy.html').includes(config.server.hostname));
    assert.equal(links[0].target.package_name,config.appId);
    assert.ok(read(here,'android/app/build.gradle').includes(`applicationId "${config.appId}"`));
    assert.ok(read(here,'android/app/src/main/AndroidManifest.xml').includes(`android:host="${config.server.hostname}"`));
});

function shell({native=true,update={},launch,open=[],menu,path='/walk/index.html',search=''}={}){
    const calls=[],on={},store={};
    const plugins={
        App:{addListener:(n,f)=>{on[n]=f;},getLaunchUrl:async()=>launch&&{url:launch},minimizeApp:async()=>calls.push('minimize')},
        Share:{share:async o=>calls.push(o)},
        AppUpdate:{getAppUpdateInfo:async()=>{if(update instanceof Error)throw update;return update;},performImmediateUpdate:async()=>calls.push('update')}
    };
    const context={URL,URLSearchParams,Event,navigator:{},history:{back:()=>calls.push('back')},
        location:{pathname:path,search,replace:u=>calls.push(u)},
        sessionStorage:{getItem:k=>store[k],setItem:(k,v)=>{store[k]=v;}},
        document:{head:{append(){}},createElement:()=>({}),querySelectorAll:()=>open,querySelector:()=>menu},
        capacitorExports:{Capacitor:{isNativePlatform:()=>native},registerPlugin:n=>plugins[n]}};
    vm.runInNewContext(read(here,'shell/app-shell.js'),context);
    return {calls,on,context,wait:()=>new Promise(r=>setTimeout(r,5))};
}

test('«Назад»: окно, потом меню, потом свернуть игру',()=>{
    const closed=[];
    const dialog=(name,ok)=>({dispatchEvent:()=>ok,close:()=>closed.push(name)});
    shell({open:[dialog('low',true),dialog('top',true)]}).on.backButton();
    shell({open:[dialog('locked',false)]}).on.backButton();
    assert.deepEqual(closed,['top']);
    const menu={removeAttribute:a=>closed.push(a)},m=shell({menu});m.on.backButton();
    assert.deepEqual(closed,['top','open']);assert.deepEqual(m.calls,[]);
    const s=shell();s.on.backButton();assert.deepEqual(s.calls,['minimize']);
    const p=shell({path:'/walk/people.html'});p.on.backButton();assert.deepEqual(p.calls,['back']);
});

test('Приглашение открывает комнату, чужие адреса внутрь не попадают',async()=>{
    const s=shell({launch:'https://pribrezhny-rayon.vercel.app/walk/index.html?room=emi-1'});await s.wait();
    assert.deepEqual(s.calls,['/walk/index.html?room=emi-1']);
    const same=shell({search:'?room=emi-1'});
    same.on.appUrlOpen({url:'https://x/walk/?room=emi-1'});same.on.appUrlOpen({url:'javascript:alert(1)'});same.on.appUrlOpen({url:'https://evil/?room=<%2F'});
    assert.deepEqual(same.calls,[]);
});

test('Обновление предлагается, когда оно есть; без связи игра просто запускается',async()=>{
    for(const [update,want] of [[{updateAvailability:2,immediateUpdateAllowed:true},['update']],[{updateAvailability:3},['update']],
        [{updateAvailability:1},[]],[new Error('offline'),[]]]){
        const s=shell({update});await s.wait();assert.deepEqual(s.calls,want);
    }
    assert.deepEqual(Object.keys(shell({native:false}).on),[]);
});

test('Маленький установщик: каждый файл игры или внутри, или в списке докачки',()=>{
    const dir=mkdtempSync(join(tmpdir(),'riverside-'));
    try{
        const pack=join(dir,'pack'),out=join(dir,'small');
        prepare({www:join(dir,'www'),pack});
        const {files,bytes}=prepareSmall({commit:'abc',site:'game.test',repo:'a/b',pack,out});
        const [from,...list]=read(out,'files.txt').trim().split('\n');
        assert.equal(from,'https://game.test/ https://raw.githubusercontent.com/a/b/abc/voxel-field/');
        assert.equal(list.length,files);
        const later=new Map(list.map(l=>{const [size,,...p]=l.split(' ');return [p.join(' '),+size];}));
        let sum=0;
        for(const p of readdirSync(pack,{recursive:true}).map(p=>p.replaceAll('\\','/'))){
            const s=statSync(join(pack,p));
            if(!s.isFile())continue;
            assert.notEqual(existsSync(join(out,'public',p)),later.has(p),p);
            if(later.has(p)){const size=statSync(join(game,p)).size;assert.equal(later.get(p),size,p);sum+=size;}
        }
        assert.equal(sum,bytes);
        // Экран первого запуска показывается, пока ничего не скачано: всё своё у него внутри.
        for(const [,p] of read(out,'public/index.html').matchAll(/url\(([^)]+)\)/g))assert.ok(existsSync(join(out,'public',p)),p);
    }finally{rmSync(dir,{recursive:true,force:true});}
});

test('Модели без повторов внутри: каждая часть осталась той же до байта',()=>{
    const open=b=>{const n=b.readUInt32LE(12),json=JSON.parse(b.toString('utf8',20,20+n));return {json,bin:b.subarray(28+n)};};
    const part=({bin},v)=>bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength);
    let changed=0;
    for(const p of readdirSync(join(game,'walk'),{recursive:true}).filter(p=>p.endsWith('.glb'))){
        const was=readFileSync(join(game,'walk',p)),now=shareCopies(was);
        if(now===was)continue;
        changed++;
        assert.equal(now.readUInt32LE(8),now.length,p);
        const a=open(was),b=open(now);
        const x=glbParts(a.json),y=glbParts(b.json);
        assert.equal(y.length,x.length,p);
        x.forEach((v,i)=>{
            assert.ok(part(a,v).equals(part(b,y[i])),p);
            assert.equal(y[i].byteOffset%4,0,p);
        });
        // Кроме места в файле, в описании модели не изменилось ничего.
        for(const v of [...x,...y])v.byteOffset=0;
        a.json.buffers[0].byteLength=b.json.buffers[0].byteLength=0;
        assert.deepEqual(b.json,a.json,p);
    }
    assert.ok(changed>5);
});
