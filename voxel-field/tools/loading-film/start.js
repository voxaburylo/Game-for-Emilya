// съёмочный стенд: игра на «Ультра», свои часы, своя камера
const {chromium}=require('playwright');const fs=require('fs');
const W=+process.argv[2]||1280,H=+process.argv[3]||720,port=+process.argv[4]||9333,q=process.argv[5]||'&hour=11&weather=clear&season=summer';
let src=fs.readFileSync(require('path').join(__dirname,'../../walk/walk.js'),'utf8');
const at=src.lastIndexOf('requestAnimationFrame(frame);');src=src.slice(0,at)+'if(!window.__film)requestAnimationFrame(frame);'+src.slice(at+'requestAnimationFrame(frame);'.length);
const mk='sightTarget.value.set(fc.x,';if(src.split(mk).length!==2)throw 'marker';
src=src.replace(mk,`if(window.__cam){const c=window.__cam;camera.position.set(c[0],c[1],c[2]);camera.fov=c[6]||45;camera.updateProjectionMatrix();camera.lookAt(c[3],c[4],c[5]);camera.updateMatrixWorld();}\n`+mk);
src=src.replace('frame(performance.now());\n    if(!lost)finishLoading();',`window.__g={frame,renderer,scene,camera,resident,earth,ground,floor,city,town,crowd,traffic,wilderness,grassBlades,weather,animals,autos,raceTrack,raceLife,furniture,family,person,birds,THREE,get yaw(){return yaw},set yaw(v){yaw=v},acts,net,graphics,hd,body};\n    frame(performance.now());\n    if(!lost)finishLoading();`);
(async()=>{const b=await chromium.launch({env:{...process.env,CHROMIUM_WEBGL_RENDERER:'swiftshader'},args:['--no-sandbox','--enable-unsafe-swiftshader','--remote-debugging-port='+port]});
const c=await b.newContext({viewport:{width:W,height:H},screen:{width:W,height:H},serviceWorkers:'block'});const p=await c.newPage();
await p.route(u=>u.hostname!=='localhost',r=>r.abort());await p.route(/walk\/walk\.js/,r=>r.fulfill({contentType:'text/javascript',body:src}));await p.route(/loading-.*mp4/,r=>r.abort());
p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(m.type()==='error'&&!/ERR_FAILED/.test(m.text()))console.log(m.text().slice(0,200))});
await p.addInitScript(()=>{const R=Date,D0=R.UTC(2026,5,24,9,0,0);const S=R.now();const N=()=>D0+(window.__vt?window.__vt-window.__vt0+(window.__s0||=R.now()-S):R.now()-S);window.Date=class extends R{constructor(...a){a.length?super(...a):super(N());}static now(){return N();}};localStorage.setItem('riverside.nick','Емілія');localStorage.setItem('riverside.resident','elina');localStorage.setItem('riverside.hero.chosen','1');localStorage.setItem('riverside.graphics.v1','ultra');localStorage.setItem('riverside.account.guest','1');localStorage.setItem('riverside.walk.homeplot.v1','{"mine":["home-2-0"],"home":"home-2-0"}');
 Object.defineProperty(navigator,'deviceMemory',{get:()=>16});Object.defineProperty(navigator,'hardwareConcurrency',{get:()=>12});});
await p.goto('http://localhost:8097/walk/?online=0'+q,{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>{if(!window.__g||!document.querySelector('#status').hidden)return false;window.__film=true;return true;},null,{timeout:300000,polling:300});
console.log('ready',await p.evaluate(()=>{const gl=__g.renderer.getContext();const e=gl.getExtension('WEBGL_debug_renderer_info');return [gl.getParameter(e.UNMASKED_RENDERER_WEBGL),__g.graphics.mode,__g.renderer.getPixelRatio(),__g.hd.active]}));
await new Promise(()=>{});})().catch(e=>{console.log('FAIL',e.message||e);process.exit(1)});
