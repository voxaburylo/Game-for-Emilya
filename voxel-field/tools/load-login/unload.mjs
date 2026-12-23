// Доходят ли последние запросы после закрытия вкладки: библиотека supabase как есть (plain) и с calm.js (calm).
// Запуск: node voxel-field/tools/load-login/unload.mjs [задержка сети, мс]. Сеть не нужна.
import {createRequire} from 'node:module';import http from 'node:http';import https from 'node:https';import fs from 'node:fs';import path from 'node:path';import {execFileSync} from 'node:child_process';
const require=createRequire('/opt/node22/lib/node_modules/');const {chromium}=require('playwright');
const W=path.resolve(import.meta.dirname,'../../walk')+'/',TMP=fs.mkdtempSync('/tmp/unload-');
let got=[];const LAT=+process.argv[2]||150;
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',TMP+'/k','-out',TMP+'/c','-days','2','-subj','/CN=db.test'],{stdio:'ignore'});
const f=(q,r)=>{const p=q.url.split('?')[0];if(p==='/'){r.writeHead(200,{'content-type':'text/html'});return r.end(`<script src="/supabase.js"></script><script src="/calm.js"></script><script>
const calm=${'location.search'}.includes('calm');const cl=supabase.createClient('https://db.test:9133','k',{auth:{storageKey:'a',persistSession:true},...(calm?{global:{fetch:Calm.fetch}}:{})});
const go=()=>{cl.rpc('one',{a:1}).then(()=>{});cl.rpc('two',{a:'x'.repeat(30000)}).then(()=>{});cl.rpc('three',{a:3}).then(()=>{});};
let w=false;const once=()=>{if(!w){w=true;go();}};addEventListener('pagehide',once);document.addEventListener('visibilitychange',()=>{if(document.hidden)once();});
window.warm=()=>Promise.all(['one','two','three'].map(n=>cl.rpc(n,{})));</script>x`);}
 r.writeHead(200,{'content-type':'text/javascript'});r.end(fs.existsSync(W+p)?fs.readFileSync(W+p):'');};
http.createServer(f).listen(8133);
https.createServer({key:fs.readFileSync(TMP+'/k'),cert:fs.readFileSync(TMP+'/c')},(q,r)=>{const h={'access-control-allow-origin':'*','access-control-allow-headers':q.headers['access-control-request-headers']||'*','access-control-allow-methods':'*','access-control-max-age':'3600','content-type':'application/json'};
 setTimeout(()=>{if(q.method==='OPTIONS'){r.writeHead(204,h);return r.end();}let n=0;q.on('data',d=>n+=d.length).on('end',()=>{got.push(q.url.split('/').pop());r.writeHead(200,h);r.end('null');});},LAT);}).listen(9133);
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--no-proxy-server','--ignore-certificate-errors','--host-resolver-rules=MAP db.test 127.0.0.1, MAP * ~NOTFOUND , EXCLUDE localhost, EXCLUDE 127.0.0.1']});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
for(const mode of ['plain','calm'])for(const warm of [0,1])for(const how of ['close','leave']){const res=[];for(let i=0;i<5;i++){const c=await b.newContext(),p=await c.newPage();await c.newPage();await p.goto('http://localhost:8133/?'+mode);if(warm)await p.evaluate(()=>warm());got=[];if(how==='close')await p.close({runBeforeUnload:true});else await p.goto('about:blank');await wait(1200);res.push(got.join('+')||'-');await c.close();}console.log(mode,warm?'прогрет':'холодный',how,res.join(' | '));}
process.exit();
