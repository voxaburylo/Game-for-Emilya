import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {PAGES,prepare,wanted} from '../prepare.mjs';

const here=join(dirname(fileURLToPath(import.meta.url)),'..'),game=join(here,'../voxel-field');
const read=(...p)=>readFileSync(join(...p),'utf8');

test('В приложение попадают все файлы игры без изменений, лишнее не попадает',()=>{
    const dir=mkdtempSync(join(tmpdir(),'riverside-'));
    try{
        const www=join(dir,'www'),pack=join(dir,'pack');
        prepare({www,pack});
        const got=new Set(readdirSync(pack,{recursive:true}).map(p=>p.replaceAll('\\','/')));
        for(const p of readdirSync(join(game,'walk'),{recursive:true})){
            const name='walk/'+p.replaceAll('\\','/');
            assert.equal(got.has(name),wanted(name),name);
        }
        for(const p of ['tests','tools','api','index.html','walk/sw.js','.well-known'])assert.ok(!got.has(p),p);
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
