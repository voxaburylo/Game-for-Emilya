// node film.js port shot W H frames every  — every>1: проба, рисуем только каждый every-й кадр
const {chromium}=require('playwright');const fs=require('fs');
const [,,port,name,W,H,N,every='1']=process.argv;const s=require('./shots.js')[name];const pre=fs.readFileSync(__dirname+'/pre.js','utf8');
const build=s.build?fs.readFileSync(__dirname+'/'+s.build,'utf8').replace(/^\/\/.*\n/,''):'';
const dir=`${process.env.FILM_OUT||'/tmp/film'}/${+every>1?'try':'out'}-${name}`;fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
(async()=>{const b=await chromium.connectOverCDP('http://127.0.0.1:'+port);const p=b.contexts()[0].pages()[0];await p.setViewportSize({width:+W,height:+H});
await p.evaluate(async ({s,pre,build,W,H})=>{const g=__g;window.__film=true;
 if(!window.__vt){const real=performance.now.bind(performance);window.__real=real;window.__vt=window.__vt0=real();performance.now=()=>window.__vt;}
 (0,eval)(pre);document.querySelectorAll('dialog[open]').forEach(d=>d.close());
 window.L=(a,b,t)=>a+(b-a)*t;window.G=(x,z)=>g.ground(x,z);window.__shot=(0,eval)('('+s.cam+')');
 window.__key=(type)=>window.dispatchEvent(new KeyboardEvent(type,{code:'KeyW',key:'w',bubbles:true}));__key('keyup');
 let x,z;if(s.ring){const t=raceTracks.ring,q=t.at(.02);x=q.x-q.tz*9;z=q.z+q.tx*9;}else [x,z]=s.hero;
 g.resident.position.set(x,g.ground(x,z),z);if(s.yaw!==undefined){g.yaw=s.yaw;g.resident.rotation.y=s.yaw;}
 const hr=window.__hr||=g.hd.render,rr=window.__rr||=g.renderer.render;
 // Игра сама ограничивает размер кадра; для съёмки держим ровно W×H, до настоящих 3840×2160.
 const R=g.renderer;R.setDrawingBufferSize=window.__sbs||=R.setDrawingBufferSize;R.setDrawingBufferSize(W,H,1);R.setDrawingBufferSize=R.setPixelRatio=R.setSize=()=>{};window.__quiet=q=>{g.hd.render=q?()=>{}:hr;g.renderer.render=q?()=>{}:rr;};
 // В 4K мягкие тени считаются в половину размера: на глаз то же, а кадр готов заметно раньше.
 if(W>3000&&g.hd.pass){g.hd.pass.configuration.halfRes=true;g.hd.pass.configuration.depthAwareUpsampling=true;}
 g.wilderness.update(x,z);__quiet(true);
 for(let i=0;i<14;i++){try{g.city.parts?.update(.7,g.resident.position)}catch{}await new Promise(r=>setTimeout(r,200));}
 try{window.__cam=s.ring?null:__shot(0)}catch{}
 for(let i=0;i<s.sim;i++){__vt+=1000/24;g.frame(__vt);if(i%4==0)await new Promise(r=>setTimeout(r,60));}
 for(let i=0;i<120&&(walkZones.busy||walkZones.frozen);i++){__vt+=100;g.frame(__vt);await new Promise(r=>setTimeout(r,150));}
 if(build){await (0,eval)('('+build+')')();for(let i=0;i<60;i++){__vt+=1000/24;g.frame(__vt);await new Promise(r=>setTimeout(r,60));}}
 if(!s.ring)g.resident.position.set(x,g.ground(x,z),z);for(let i=0;i<80;i++)g.grassBlades.update(x,z);
 __hide();if(s.run){__key('keydown');for(let i=0;i<10;i++){g.yaw=s.yaw;__vt+=1000/24;g.frame(__vt);}}},{s,pre,build,W:+W,H:+H});
const t0=Date.now();let k=0;
for(let i=0;i<+N;i++){const draw=i%+every===0;
 const u=await p.evaluate(async({t,draw,s})=>{const g=__g;__quiet(!draw);if(s.run)g.yaw=s.yaw;window.__cam=__shot(t);__vt+=1000/24;g.frame(__vt);const c=__shot(t);
  if(!draw)return null;return g.renderer.domElement.toDataURL('image/jpeg',.95);},{t:i/(+N-1),draw,s});
 if(u)fs.writeFileSync(`${dir}/${String(k++).padStart(4,'0')}.jpg`,Buffer.from(u.split(',')[1],'base64'));
 if(i%12===0)console.log(name,i,((Date.now()-t0)/1000)|0,await p.evaluate(()=>[__g.resident.position.x.toFixed(1),__g.resident.position.z.toFixed(1)].join()));}
await p.evaluate(()=>{__key('keyup');__quiet(false)});console.log(name,'done',((Date.now()-t0)/1000)|0);process.exit(0)})().catch(e=>{console.log(e.message);process.exit(1)});
