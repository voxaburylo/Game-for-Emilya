// Сценарии стенда (node stand.mjs checks). Снимки — в /tmp/load-login.
import fs from 'node:fs';
const Q='riverside.walk.check.v1',OUT='/tmp/load-login';
export async function run({backend,game,play,signed,wait},only){
    fs.mkdirSync(OUT,{recursive:true});
    const say=(ok,text)=>console.log(ok?'✓':'✗',text);
    const has=(page,sel)=>page.locator(sel).isVisible().catch(()=>false);
    const all={
        async login429(){
            const db=backend(),t0=Date.now();let tries=0;
            db.fail=n=>n==='token:password'&&(tries++,Date.now()-t0<22000)?429:0;
            const {browser,page}=await game(db,{phone:true});
            await page.locator('.account-box input[name=nick]').fill('Лисичка');await page.locator('.account-box input[name=password]').fill('secret1');
            await page.locator('.account-box button[type=submit]').click();await wait(5000);
            await page.screenshot({path:OUT+'/login429.png'});
            say(await has(page,'.account-line'),'429 на входе: картинка ожидания, ошибка: «'+await page.locator('.account-error').textContent().catch(()=>'—')+'»');
            const inside=await page.waitForFunction(()=>Account.signedIn,null,{timeout:60000}).then(()=>true,()=>false);
            say(inside,'вошёл сам через '+((Date.now()-t0)/1000|0)+' с, попыток '+tries);await browser.close();
        },
        async guest429(){
            const db=backend();db.fail=n=>n==='token:password'?429:0;const {browser,page}=await game(db);
            await page.locator('.account-box input[name=nick]').fill('Лисичка');await page.locator('.account-box input[name=password]').fill('secret1');
            await page.locator('.account-box button[type=submit]').click();await wait(3000);
            await page.locator('.account-box .account-guest:not(.account-forgot)').click({timeout:3000}).catch(()=>{});await wait(1000);
            say(!await has(page,'.account-box'),'в очереди можно уйти в игру гостем');await browser.close();
        },
        async refresh429(){
            const db=backend();db.fail=n=>n==='token:refresh_token'?429:0;
            const {browser,page}=await game(db,{store:signed(-60)});await wait(16000);
            const r=await page.evaluate(()=>({dialog:!!document.querySelector('.account-box'),kept:!!localStorage.getItem('riverside.account'),nick:Account.nick}));
            say(!r.dialog&&r.kept,'429 при продлении входа: окно с паролем '+(r.dialog?'появилось':'не появилось')+', запись о входе '+(r.kept?'цела':'стёрта'));
            db.fail=()=>0;await page.evaluate(k=>localStorage.setItem(k,'[7]'),Q);
            for(let i=0;i<30&&db.progress[Q]!=='[7]';i++)await wait(2000);
            say(db.progress[Q]==='[7]','сервер ожил — прогресс ушёл');await browser.close();
        },
        async cut(){
            const db=backend(),{browser,page}=await game(db,{store:signed()});await play(page);await wait(20000);
            const coins=()=>page.evaluate(()=>__earth.family.coins),was=await coins();
            db.fail=n=>/wallet_sync|progress_save/.test(n)?'lost':0;   // сервер выполняет, ответы пропадают
            await page.evaluate(k=>localStorage.setItem(k,'[8]'),Q);
            const plus=await page.evaluate(()=>{__earth.family.coins+=50;return 50;});
            await wait(25000);db.fail=()=>'drop';await wait(15000);db.fail=()=>0;await wait(75000);
            say(db.coins===was+plus&&await coins()===was+plus,`обрыв с потерянными ответами: было ${was}, заработано ${plus}, на сервере ${db.coins}, в игре ${await coins()}`);
            say(db.progress[Q]==='[8]','прогресс дошёл после обрыва');await browser.close();
        },
        // Игру закрывают в ту же секунду, когда что-то сделали.
        async close(){
            for(const how of ['ушли со страницы']){   // закрытие самой вкладки — unload.mjs: программная отрисовка игры слишком долго отвечает
                const db=backend(),{browser,page}=await game(db,{store:signed(),real:true});await play(page);await wait(26000);
                const n=db.log.length;db.pre=[];
                await page.evaluate(k=>{localStorage.setItem(k,'[9]');localStorage.setItem('riverside.walk.big.v1','x'.repeat(50000));__earth.family.coins+=70;__earth.touch?.();},Q);
                await page.goto('about:blank').catch(()=>{});
                await wait(2500);
                say(db.progress[Q]==='[9]',how+': мелкие записи '+(db.progress[Q]==='[9]'?'на сервере':'НЕ дошли')+', крупная (50 КБ) '+(db.progress['riverside.walk.big.v1']?'на сервере':'осталась на устройстве')+', монеты 1070 → '+db.coins+' · запросы: '+db.log.slice(n).map(x=>x.name).join(' ')+' · разрешения CORS: '+db.pre.join(' '));
                await browser.close();
            }
        }
    };
    for(const [name,f] of Object.entries(all))if(!only||only===name){console.log('—',name);await f().catch(e=>say(false,name+': '+e.message.slice(0,200)));}
}
