'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');

test('Ярлык запускает обычную игру в той же области, обе ориентации и значки для Android',()=>{
    const m=JSON.parse(read('manifest.webmanifest'));
    for(const file of ['index.html','walk/index.html'])
        assert.match(read(file),/rel="manifest" href="(?:\.\.\/)?manifest.webmanifest"/);
    assert.equal(m.display,'standalone');assert.equal(m.orientation,'any');
    assert.equal(m.start_url,'./walk/index.html');assert.equal(m.scope,'./walk/');
    assert.ok(m.icons.some(icon=>icon.purpose==='maskable'));
    for(const n of [192,512]){
        const icon=m.icons.find(i=>i.sizes===n+'x'+n&&!i.purpose);
        const png=fs.readFileSync(path.join(__dirname,'..',icon.src));
        assert.equal(png.readUInt32BE(16),n);assert.equal(png.readUInt32BE(20),n);
    }
});

function setup(standalone=false,ua='Android'){
    const elements={};
    function el(id){
        return elements[id]??={hidden:true,addEventListener(name,f){this[name]=f;},scrollIntoView(){}};
    }
    const window=el('window');
    vm.runInNewContext(read('walk/install.js'),{window,navigator:{userAgent:ua},
        matchMedia:()=>({matches:standalone}),document:{getElementById:el}});
    return {window,panel:el('home-install'),button:el('install-game'),help:el('install-help'),back:el('settings-back')};
}
test('Подсказка только в настройках, приглашение одноразовое, после установки кнопка исчезает',async()=>{
    const {window,panel,button,help,back}=setup();
    assert.equal(panel.hidden,false);
    await button.click();assert.equal(help.hidden,false);
    back.click();assert.equal(help.hidden,true);
    let attempts=0;
    window.beforeinstallprompt({preventDefault(){},prompt(){attempts++;},userChoice:Promise.resolve({outcome:'dismissed'})});
    await button.click();assert.equal(attempts,1);assert.equal(button.disabled,false);
    await button.click();assert.equal(attempts,1);assert.equal(help.hidden,false);
    window.beforeinstallprompt({preventDefault(){},prompt(){throw Error('blocked');}});
    await button.click();assert.equal(help.hidden,false);assert.equal(button.disabled,false);
    window.appinstalled();assert.equal(panel.hidden,true);
    assert.ok(setup(true).panel.hidden);assert.ok(setup(false,'Windows').panel.hidden);
});

test('При потере сети предусмотрен повтор запуска, данные и игровые ресурсы не перехватываются',async()=>{
    const scope='https://example.org/walk/';
    const self={registration:{scope},addEventListener(name,f){this[name]=f;}};
    const fetch=async()=>{throw Error('offline');};
    vm.runInNewContext(read('walk/sw.js'),{self,URL,Response,fetch});
    function visit(url,mode='navigate',method='GET'){
        let reply;
        self.fetch({request:{url:new URL(url,scope).href,mode,method},respondWith(p){reply=p;}});
        return reply;
    }
    for(const name of ['../api/save','people.html','models/resident.glb','walk.js','https://other.org/walk/'])
        assert.equal(visit(name),undefined);
    assert.equal(visit('./','cors'),undefined);
    assert.equal(visit('./','navigate','POST'),undefined);
    const page=await visit('index.html?online=0');
    assert.match(await page.text(),/Повторить/);assert.equal(page.headers.get('cache-control'),'no-store');
});
