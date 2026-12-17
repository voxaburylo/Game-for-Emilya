'use strict';
// Only top-level game launches. No precache, no saved responses, no
// interception of models, game updates, multiplayer, sign-in or API calls.
self.addEventListener('fetch',event=>{
    const req=event.request;
    if(req.mode!=='navigate'||req.method!=='GET')return;
    const page=new URL(req.url),scope=new URL(self.registration.scope);
    if(page.origin!==scope.origin||
       (page.pathname!==scope.pathname&&page.pathname!==scope.pathname+'index.html'))return;
    event.respondWith(fetch(req).catch(()=>new Response(`<!doctype html>
<html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Прибережний район</title>
<style>body{background:#263e34;color:#fff9ec;text-align:center;padding:18vh 6vw;font:18px/1.5 system-ui}
a{display:inline-block;background:#fff9ec;color:#263e34;padding:14px 24px;border-radius:18px;font-weight:bold}</style>
<h1>Прибережний район</h1><p>Щоб запустити гру, потрібен інтернет. Перевір підключення й спробуй ще раз.</p>
<a href="">Повторити</a></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
