// Снять рамы, зеркало и льва Poly Haven спереди (цвет, нормали) — заготовки для art.py.
// Запуск: node bake.js <модели Poly Haven 1k gltf> <папка результата>  (нужны playwright и Chrome)
const http=require('http'),fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const [models,out]=process.argv.slice(2);
(async()=>{const walk=path.join(__dirname,'../..');const srv=http.createServer((q,r)=>{let u=decodeURIComponent(q.url.split('?')[0]);const f=u==='/b.html'?__dirname+'/bake.html':u.startsWith('/ph/')?path.join(models,u.slice(4)):path.join(walk,u);
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end();}r.writeHead(200,{'content-type':f.endsWith('.html')?'text/html':f.endsWith('.js')?'text/javascript':'application/octet-stream'});r.end(fs.readFileSync(f));}).listen(0);
 const b=await chromium.launch({channel:'chrome',args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});const p=await b.newPage();
 await p.goto('http://127.0.0.1:'+srv.address().port+'/b.html');
 for(const [n,px] of [['ornate_mirror_01',1400],['fancy_picture_frame_01',1200],['fancy_picture_frame_02',1400],['lion_head',700]]){const o=await p.evaluate(([u,x])=>bake(u,x),[`/ph/${n}/${n}.gltf`,px]);
  for(const m of ['color','normal','rough'])fs.writeFileSync(path.join(out,`${n}-${m}.png`),Buffer.from(o[m].split(',')[1],'base64'));console.log(n,o.names);}
 await b.close();srv.close();})();
