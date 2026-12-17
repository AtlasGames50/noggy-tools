'use strict';
const CACHE='noggy-tools-order-v103',SHELL=['./','./sync/device-names.mjs?v=103','./sync/sync-client.mjs?v=103','./sync/sync-engine.mjs?v=103','./sync/sync-core.mjs?v=103','./index.html','./app.js?v=103','./remote-update.js?v=103','./maintenance.js?v=103','./expense.js?v=103','./receipts.js?v=103','./scan-math.js?v=103','./scanner.js?v=103','./labor.js?v=103','./invoice.js?v=103','./export.js?v=103','./equipment-list.js?v=103','./date-ranges.js?v=103','./list-print.js?v=103','./style.css?v=103','./manifest.webmanifest?v=103','./noggy-tools-icon.svg?v=103','./noggy-tools-icon.svg','./noggy-tools-icon-180.png','./noggy-tools-icon-192.png','./noggy-tools-icon-512.png',"./preview.js?v=103","./tools-keyboard.js?v=103","./flick-keyboard.js?v=103","./joyo-dictionary.js?v=103","./names-surnames.js?v=103","./names-given-a.js?v=103","./names-given-b.js?v=103","./mozc-dictionary-LICENSE.txt","./mozc-dict-00.js","./mozc-dict-01.js","./mozc-dict-02.js","./mozc-dict-03.js","./mozc-dict-04.js","./mozc-dict-05.js","./mozc-dict-06.js","./mozc-dict-07.js","./mozc-dict-08.js","./mozc-dict-09.js"];
// The large, unversioned Mozc dictionary is unchanged from v81/v82. Reuse those offline files when present.
const DICT_FILES=SHELL.filter(p=>/\/mozc-dict-\d\d\.js$/.test(p));
async function installShell(){
 const c=await caches.open(CACHE),previous=await (async()=>{const keys=await caches.keys();for(const v of [102,101,100,99,98,97,96,95,94,93,92,91,90,89,88,87,86,85,84,83,82,81]){const k='noggy-tools-order-v'+v;if(keys.includes(k))return caches.open(k)}return null})();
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

self.addEventListener('push',e=>{let p={};try{p=e.data?.json()||{}}catch{};const title=typeof p.title==='string'?p.title:'Noggy Tools';const body=typeof p.body==='string'?p.body:'機材更新の結果を確認してください。';const tag=typeof p.tag==='string'?p.tag:'noggy-update';e.waitUntil(self.registration.showNotification(title,{body,tag,icon:'./noggy-tools-icon-192.png',data:{type:'noggy-update'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});const c=clients.find(x=>x.url.startsWith(self.registration.scope));if(c){await c.focus();c.postMessage({type:'noggy-open-update'})}else await self.clients.openWindow(new URL('?page=update',self.registration.scope).href)})())});
