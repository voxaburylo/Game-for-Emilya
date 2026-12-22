const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'../..');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.wasm':'application/wasm','.woff2':'font/woff2'};
const start=async({w=430,h=740,touch=true,storage={},patch}={})=>{
  const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(ROOT,p);
    fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);return r.end();}
      if(patch&&p.endsWith('/walk/walk.js'))d=patch(d.toString());
      r.writeHead(200,{'content-type':mime[path.extname(f)]||'application/octet-stream'});r.end(d);});}).listen(0);
  const origin='http://127.0.0.1:'+srv.address().port;
  const b=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
  const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,hasTouch:touch,isMobile:touch,serviceWorkers:'block'});
  await ctx.route('**/*',r=>r.request().url().startsWith(origin+'/')&&!r.request().url().includes('/api/')?r.continue():r.abort());
  const page=await ctx.newPage();page.setDefaultTimeout(100000);
  page.on('pageerror',e=>console.log('PAGEERR',e.message));
  await page.addInitScript(s=>{for(const k in s)if(localStorage.getItem(k)===null)localStorage.setItem(k,s[k]);},{
    'riverside.nick':'HUD','riverside.account.guest':'1','riverside.resident':'resident','riverside.hero.chosen':'1',
    'riverside.walk.homeplot.v1':'{"mine":["home-2-0"],"home":"home-2-0"}','riverside.graphics.v1':'eco',...storage});
  await page.goto(origin+'/walk/?online=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#status').hidden&&document.querySelector('#goal-name').textContent,null,{timeout:180000});
  return {page,ctx,close:async()=>{await b.close();srv.close();}};
};
// Всё видимое поверх игры: кнопки и плашки, попарные наложения и выход за край
const audit=page=>page.evaluate(()=>{
  const vis=e=>{if(!e.getClientRects().length)return false;const s=getComputedStyle(e);if(s.visibility!=='visible')return false;
    for(let n=e;n&&n!==document.documentElement;n=n.parentElement)if(+getComputedStyle(n).opacity<.05)return false;return true;};
  const painted=e=>{const s=getComputedStyle(e);return s.backgroundColor!=='rgba(0, 0, 0, 0)'||s.backgroundImage!=='none'||/^(BUTTON|SELECT|SUMMARY)$/.test(e.tagName);};
  const items=[];
  const walk=e=>{for(const c of e.children){if(c.id==='scene'||/^(SCRIPT|STYLE|CANVAS)$/.test(c.tagName))continue;
    if(!c.getClientRects().length&&getComputedStyle(c).display==='none')continue;
    if(vis(c)&&painted(c)){const r=c.getBoundingClientRect();if(r.width>4&&r.height>4){items.push([c.id||c.className||c.tagName+':'+(c.getAttribute('aria-label')||c.textContent).trim().slice(0,20),r,c]);continue;}}
    walk(c);}};
  walk(document.body);
  const out=[],rects=[];
  for(const [n,r] of items){rects.push(n+' '+[r.left,r.top,r.right,r.bottom].map(Math.round));if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)out.push('ЗА КРАЕМ '+n);}
  for(let i=0;i<items.length;i++)for(let j=0;j<i;j++){const a=items[i][1],b=items[j][1];const x=Math.min(a.right,b.right)-Math.max(a.left,b.left),y=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(x>2&&y>2)out.push(items[j][0]+' × '+items[i][0]+' '+Math.round(x)+'x'+Math.round(y));}
  return {out,rects};
});
// Проверка наложений во всех режимах: node tools/hud-check/overlap.js папка-для-снимков 430x740,360x620 [1|0 сенсор]; ONLY=walk,dig,far,car
const [,,label,sz,touch='1']=process.argv;
const sizes=sz.split(',').map(s=>s.split('x').map(Number));const dir=path.resolve(label);fs.mkdirSync(dir,{recursive:true});
(async()=>{const g=await start({w:sizes[0][0],h:sizes[0][1],touch:touch==='1'}),p=g.page;
const wait=ms=>p.waitForTimeout(ms);let bad=0;
const click=s=>p.evaluate(s=>{const e=document.querySelector(s);if(!e)throw Error('нет '+s);e.click();},s);
const toast=()=>p.evaluate(()=>walkNotice('🎁 Уровень 30','Подарок ждёт в «Задачах» — поставь его дома!',9000));
const say=t=>p.evaluate(t=>{const h=document.getElementById('hint');h.hidden=true;h.textContent='';h.textContent=t;h.hidden=false;},t);
async function snap(name,pre){for(const [w,h] of sizes){await p.setViewportSize({width:w,height:h});await wait(700);if(pre){await pre();await wait(300);if(!await p.evaluate(()=>['hint','quest-toast'].some(id=>{const e=document.getElementById(id);return e&&!e.hidden&&getComputedStyle(e).visibility==='visible'&&e.getClientRects().length;})))console.log('ПЛАШКИ НЕТ',name,w);}
  const a=await audit(p);const f=a.out.filter(x=>!/kid-grid/.test(x));bad+=f.length;console.log(`[${w}x${h}] ${name}: ${f.length?f.join(' | '):'ok'}`);
  if(process.env.V)console.log('   ',a.rects.join('; '));
  await p.screenshot({path:`${dir}/${name}-${w}.jpg`,type:'jpeg',quality:70});}await p.setViewportSize({width:sizes[0][0],height:sizes[0][1]});}
const go=(x,z)=>p.evaluate(([x,z])=>{walkResident.position.set(x,walkResident.position.y,z);},[x,z]);
const S={
 async walk(){const T='Для стройки и посадок вернись на свой участок через карту мира.';await snap('hint',()=>say(T));await p.evaluate(()=>{document.getElementById('hint').hidden=true;});let n=30;await snap('toast',()=>p.evaluate(n=>{document.querySelector('#quest-toast')?.click();walkNotice('🎁 Уровень '+n,'Подарок ждёт в «Задачах» — поставь его дома!',9000);},n++));await p.evaluate(()=>document.querySelector('#quest-toast').click());},
 async items(){await click('#design');await wait(500);await snap('items');await click('#design');},
 async dig(){await p.evaluate(()=>{walkEarth.family.tools.spade=true;walkEarth.family.xp=99999;});await wait(1500);await click('[data-area=dig]');await wait(1500);await snap('dig',()=>say('Здесь нет свободной земли.'));await wait(500);const V=sizes[0];for(const [a,b] of [[.42,.5],[.58,.58]]){await p.touchscreen.tap(V[0]*a,V[1]*b);await wait(900);}
   console.log('ГРЯДКИ: ✓ видно',await p.evaluate(()=>!document.querySelector('#build-review').hidden),'✕ спрятан',await p.evaluate(()=>document.querySelector('#area-cancel').hidden));await snap('dig-review');await p.evaluate(()=>document.querySelector('#build-discard').click());await p.evaluate(()=>{const c=document.querySelector('#area-cancel');if(!c.hidden)c.click();});},
 async level(){await click('[data-action=level-land]');await wait(1200);await snap('level');await click('#area-cancel');},
 async build(){await click('#landscape-menu [data-tool=roomFoundation]');await wait(1200);await snap('build');await click('#design');await wait(400);},
 async far(){await p.evaluate(()=>{walkEarth.family.tools.spade=true;walkEarth.family.xp=99999;});const c=await p.evaluate(()=>{const r=raceTracks.ring.line[0];return [r.x??r[0],r.z??r[1]];});await go(c[0]+6,c[1]);await wait(2500);await click('[data-area=dig]');await wait(500);console.log('ВДАЛИ:',await p.evaluate(()=>[document.querySelector('#build-camera').hidden,document.querySelector('#area-cancel').hidden,document.querySelector('#hint').textContent]));await snap('far-dig');
   const V=sizes[0];await p.mouse.click(V[0]/2,V[1]*.45);await wait(500);await snap('far-tap');await p.evaluate(()=>{const c=document.querySelector('#area-cancel');if(!c.hidden)c.click();});},
 async car(){await p.evaluate(()=>{walkEarth.family.cars={'offroad-0':{x:-25,z:-3,rot:Math.PI/2}};});await go(-25,-1);await p.waitForFunction(()=>!document.querySelector('#autoOffer').hidden,null,{timeout:60000});await click('#autoOffer');await wait(4500);if(!await p.evaluate(()=>document.body.classList.contains('in-car')))console.log('НЕ СЕЛ');await toast();await wait(400);await snap('car');await p.evaluate(()=>{walkEarth.family.cars['offroad-0'].hp=20;});await click('.car-exit');await wait(2500);},
 async tractor(){const c=await p.evaluate(()=>{const t=walkTractor.state.tractor;t.owned=true;walkTractor.state.trailer.owned=true;return [t.x+2,t.z];});await go(...c);await wait(2500);await p.evaluate(()=>walkTractor.enter('tractor'));await wait(2500);await toast();await snap('tractor');await p.evaluate(()=>walkTractor.exit());await wait(1500);},
 async jcb(){const c=await p.evaluate(()=>{const t=walkTractor.state.jcb;t.owned=true;return [t.x+2,t.z];});await go(...c);await wait(1500);await p.evaluate(()=>walkTractor.enter('jcb'));await wait(2500);await snap('jcb');await p.evaluate(()=>walkTractor.exit());await wait(1500);},
 async bike(){await p.evaluate(()=>{walkEarth.family.coins=9999;});await click('[data-ride=bike]');await wait(800);await p.evaluate(()=>document.querySelector('#item-view .accept')?.click());await wait(6000);await toast();await snap('bike');},
};
for(const k of (process.env.ONLY?.split(',')||Object.keys(S)))try{await S[k]();}catch(e){console.log('СБОЙ',k,e.message.split('\n')[0]);}
console.log('ИТОГО',bad);await g.close();})().catch(e=>{console.error(e);process.exit(1)});
