'use strict';
const CACHE='noggy-tools-order-v77',SHELL=['./','./index.html','./app.js?v=77','./expense.js?v=77','./labor.js?v=77','./invoice.js?v=77','./export.js?v=77','./equipment-list.js?v=77','./date-ranges.js?v=77','./list-print.js?v=77','./style.css?v=77','./manifest.webmanifest?v=77','./noggy-tools-icon.svg?v=77','./noggy-tools-icon.svg','./noggy-tools-icon-180.png','./noggy-tools-icon-192.png','./noggy-tools-icon-512.png',"./preview.js?v=77","./tools-keyboard.js?v=77","./flick-keyboard.js?v=77","./joyo-dictionary.js?v=77","./names-surnames.js?v=77","./names-given-a.js?v=77","./names-given-b.js?v=77","./mozc-dictionary-LICENSE.txt","./mozc-dict-00.js","./mozc-dict-01.js","./mozc-dict-02.js","./mozc-dict-03.js","./mozc-dict-04.js","./mozc-dict-05.js","./mozc-dict-06.js","./mozc-dict-07.js","./mozc-dict-08.js","./mozc-dict-09.js"];
// The large, unversioned Mozc dictionary is unchanged from v76. Reuse those offline files when present.
const DICT_FILES=SHELL.filter(p=>/\/mozc-dict-\d\d\.js$/.test(p));
async function installShell(){
 const c=await caches.open(CACHE),previous=(await caches.keys()).includes('noggy-tools-order-v76')?await caches.open('noggy-tools-order-v76'):null;
 const core=SHELL.filter(p=>!DICT_FILES.includes(p));
 await Promise.all([
  c.addAll(core.map(p=>new Request(p,{cache:'reload'}))),
  Promise.all(DICT_FILES.map(async p=>{const cached=previous&&await previous.match(p);if(cached)await c.put(p,cached);else await c.add(new Request(p,{cache:'reload'}))}))
 ]);
 await self.skipWaiting();
}
self.addEventListener('install',e=>e.waitUntil(installShell()));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('noggy-tools-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(self.registration.scope))return;if(u.pathname.includes('/equipment-db/'))return;if(e.request.mode==='navigate'){e.respondWith((async()=>{try{const res=await fetch(e.request,{cache:'no-store'});if(!res.ok)throw Error('navigation failed');return res}catch{const c=await caches.open(CACHE);return (await c.match('./index.html'))||Response.error()}})());return}if(u.searchParams.has('v')){e.respondWith((async()=>{const c=await caches.open(CACHE),cached=await c.match(e.request);if(cached)return cached;return fetch(e.request,{cache:'reload'})})());return}e.respondWith(fetch(e.request).catch(()=>caches.open(CACHE).then(c=>c.match(e.request)).then(r=>r||Response.error())))});
