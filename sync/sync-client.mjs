import {deviceName,conflictNames} from './device-names.mjs?v=116';
import {DOCUMENTS,canonical} from './sync-core.mjs?v=116';
import {createSyncEngine,labels} from './sync-engine.mjs?v=116';
const URL='https://xadcwkfnzarvqkzfnwsc.supabase.co';
const KEY="sb_publishable_adwN56q49NM7DiauEM0MrA_EuUt6Kt_";
const SDK_URL='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0'; // fixed dependency version
const META='noggy-device-sync-meta-v1';
const same=(a,b)=>canonical(a)===canonical(b);
const instance=crypto.randomUUID(),peers=new Map();
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('noggy-tools-sharing-presence-v1'):null;
if(channel){
 channel.onmessage=e=>{const p=e.data;if(!p||p.id===instance||typeof p.id!=='string')return;
 if(p.kind==='bye'){peers.delete(p.id);return}
 peers.set(p.id,Date.now());if(p.kind==='hello')channel.postMessage({kind:'alive',id:instance})
 };
 channel.postMessage({kind:'hello',id:instance});
 setInterval(()=>channel.postMessage({kind:'alive',id:instance}),3000);
 window.addEventListener('pagehide',()=>channel.postMessage({kind:'bye',id:instance}));
}
function peerActive(){for(const [id,t] of peers){if(Date.now()-t>12000)peers.delete(id)}return peers.size>0}
const byId=id=>document.getElementById(id);
const adapter=()=>window.NoggySyncStorage;
const localName=deviceName(navigator.userAgent,navigator.platform,navigator.maxTouchPoints);let deviceNames=Object.create(null),registeredDevice='';
let meta,client,engine,initializing=false,running=false,lastActivity=0,sdkPromise,retryTimer;
const info=(s)=>{byId('syncStatus').textContent=s;byId('syncButton').textContent=({'同期完了':'同期済','同期中':'同期中','オフライン':'未送信','同期確認':'要確認','反映待ち':'反映待ち','同期待ち':'同期待ち'})[s]||'共有';byId('syncButton').title=s;byId('syncButton').setAttribute('aria-label','端末間共有：'+s);byId('syncButton').dataset.status=s};
for(const event of ['pointerdown','keydown','input','touchstart'])document.addEventListener(event,()=>lastActivity=Date.now(),{capture:true,passive:true});
function canApply(force=false){return document.visibilityState==='visible'&&adapter()?.ready()&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('input,textarea,select,[contenteditable=true]')&&(force||Date.now()-lastActivity>3000)}
async function capture(){
 if(!adapter()?.ready())throw Error('端末データの読み込み中です');
 await adapter().flush();
 const out={};
 for(const [id,d] of Object.entries(DOCUMENTS)){
  if(d.storage==='idb')out[id]=await adapter().read(d.key);
  else{const raw=localStorage.getItem(d.key);if(raw!==null)out[id]=JSON.parse(raw)}
 }
 return out;
}
async function writeLocal(key,value){
 const d=DOCUMENTS[key];if(!d)throw Error('保存先が不明です');
 if(d.storage==='idb')await adapter().write(d.key,value);
 else localStorage.setItem(d.key,JSON.stringify(value));
}
async function backup(value){await adapter().write('noggy-sync-backup-'+crypto.randomUUID(),{at:new Date().toISOString(),owner:meta?.owner||'',...value})}
const store={capture,backup,saveMeta:v=>adapter().write(META,v),
 async applyIfIdle(pulls,ack){
  if(!canApply()||peerActive())return false;
  const oldInert=document.body.inert;document.body.inert=true;
  let reloading=false,originals=null,written=[];
  try{
   const current=await capture();
   if(!pulls.every(p=>same(current[p.key],p.local)))return false;
   // Check live order/list state as well, to avoid overwriting unsaved edits.
   for(const p of pulls){
    if(p.local!==undefined&&p.key==='order.draft'&&!same(adapter().draftSnapshot(),p.local))throw Error('Orderの端末保存を確認してください');
    if(p.local!==undefined&&p.key==='equipment.list'&&!same(adapter().listSnapshot(),p.local))throw Error('リストの端末保存を確認してください');
   }
   await backup({reason:'before-remote-apply',documents:Object.fromEntries(pulls.map(p=>[p.key,current[p.key]])),remote:pulls});
   originals=current;
   adapter().preserveView();
   for(const p of pulls){await writeLocal(p.key,p.remote.payload);written.push(p.key)}
   await ack();
   reloading=true;location.reload();return true;
  }catch(e){
   if(originals&&written.length){
    let failed=false;
    for(const key of written.reverse()){
     try{if(originals[key]===undefined)await adapter().removeDocument(DOCUMENTS[key]);else await writeLocal(key,originals[key])}catch{failed=true}
    }
    if(failed)throw Error('端末保存の復元に失敗しました。バックアップを保存し、共有を停止してください');
   }
   throw e;
  }finally{if(!reloading)document.body.inert=oldInert}
 }};
async function sdk(){
 if(window.supabase?.createClient)return window.supabase;
 if(!sdkPromise)sdkPromise=new Promise((resolve,reject)=>{
  const tag=document.createElement('script');tag.src=SDK_URL;tag.crossOrigin='anonymous';
  tag.onload=()=>window.supabase?.createClient?resolve(window.supabase):reject(Error('認証ライブラリを読み込めません'));
  tag.onerror=()=>{tag.remove();reject(Error('認証ライブラリの通信に失敗しました'))};
  document.head.append(tag);
 }).catch(e=>{sdkPromise=null;throw e});
 return sdkPromise;
}
async function connect(){if(!client){const lib=await sdk();client=lib.createClient(URL,KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'noggy-sync-auth-v1'}})}return client}
async function authorize(){
 const c=await connect();const {data,error}=await c.auth.getUser();
 if(error||!data.user)throw Error('共有用ログインが必要です');
 const gate=await c.rpc('noggy_sync_access');
 if(gate.error||gate.data!==true)throw Error('このアカウントには同期許可がありません');
 return data.user.id;
}
async function refreshDeviceNames(c){
 const key=meta.owner+':'+meta.device+':'+localName;
 if(registeredDevice!==key){
  const result=await c.from('noggy_sync_devices').upsert({owner_id:meta.owner,device_id:meta.device,device_name:localName},{onConflict:'owner_id,device_id'});
  if(result.error)throw Error('端末名の登録に失敗しました');registeredDevice=key;
 }
 const result=await c.from('noggy_sync_devices').select('device_id,device_name');
 if(result.error)throw Error('端末名の取得に失敗しました');
 deviceNames=Object.assign(Object.create(null),Object.fromEntries(result.data.map(d=>[d.device_id,d.device_name])));
}
// Use the same authenticated, allowlisted client; never publish receipt URLs.
window.NoggyReceiptCloud=async()=>{
 if(!meta?.enabled||!meta.owner)throw Error('共有ログインが必要です');
 const owner=await authorize();if(owner!==meta.owner)throw Error('共有アカウントが異なります');
 const c=await connect();return {owner,bucket:c.storage.from('noggy-receipts')};
};
// Reuse the account that owns the current sync session.
window.NoggyRegistryZip=async part=>{
 if(!meta?.enabled||!meta.owner||await authorize()!==meta.owner)throw Error('法人データの初回取得には端末共有にログインしてください。番号の手入力もできます。');
 const {data,error}=await (await connect()).functions.invoke('noggy-registry',{body:{part}});
 if(error)throw Error('法人データを取得できません。再照合または手入力してください。');
 return data;
};
window.NoggyExpenseOnline=async(action,payload={})=>{
 if(!meta?.enabled||!meta.owner)throw Error('端末共有にログインしてください。');
 const owner=await authorize();
 if(owner!==meta.owner)throw Error('共有アカウントが異なります。');
 const c=await connect(),table=()=>c.from('noggy_expense_inbox');
 let res;
 if(action==='list')res=await table().select('id,created_at,source_hash,drafts').eq('owner_id',owner).order('created_at',{ascending:false}).limit(100);
 else if(action==='submit')res=await table().insert({request_text:payload.text,source_hash:payload.hash});
 else if(action==='remove')res=await table().delete().eq('owner_id',owner).eq('id',payload.id);
 else if(action==='analyze')res=await c.functions.invoke('noggy-expense-ai',{body:payload});
 else throw Error('未対応の操作です');
 if(res.error)throw Error(res.error.code==='23505'?'依頼済みです。受信箱を確認してください。':'通信できません。ログインと接続を確認してください。');
 if(meta?.owner!==owner||!meta.enabled)throw Error('共有アカウントを確認してください。');
 return res.data;
};
window.ngCanonical=canonical;
function googleAccount(c,owner){
 return {owner,publicKey:KEY,async rpc(cmd,args={}){
  if(!meta?.enabled||meta.owner!==owner)throw Error('共有ログインを確認してください');
  const result=await c.rpc('noggy_google_manage',{cmd,args});
  if(result.error)throw Error(result.error.message);
  return result.data;
 }};
}
window.ngGoogleAccount=async()=>{
 if(!meta?.enabled||!meta.owner||await authorize()!==meta.owner)throw Error('端末共有にログインしてください');
 return googleAccount(await connect(),meta.owner);
};
const api={authorize,async read(){
 const c=await connect();
 try{await refreshDeviceNames(c)}catch{deviceNames=Object.create(null)}
 const head=await c.from('noggy_documents').select('owner_id,document_key,version,device_id,updated_at');
 if(head.error)throw Error(head.error.message);
 const known=[],missing=[];
 for(const h of head.data){
  const cached=[meta.bases[h.document_key],meta.conflicts[h.document_key]?.remote].find(d=>d&&d.owner_id===h.owner_id&&d.document_key===h.document_key&&d.version===h.version);
  if(cached)known.push({...h,payload:cached.payload});else missing.push(h.document_key)
 }
 if(!missing.length)return known;
 const full=await c.from('noggy_documents').select('owner_id,document_key,version,payload,device_id,updated_at').in('document_key',missing);
 if(full.error)throw Error(full.error.message);
 if(full.data.length!==missing.length)throw Error('共有データの一覧が更新されました。再同期します');
 return known.concat(full.data);
},async write(key,version,payload,device){
 const c=await connect();
 if(key==='expense.state'){
  if(!window.NoggyReceipts&&['expenses','advances'].some(k=>payload?.[k]?.some(r=>r.receipts?.length)))throw Error('領収書機能を読み込めません。アプリを更新してください');
  if(window.NoggyReceipts)await window.NoggyReceipts.ensureCloud(c.storage.from('noggy-receipts'),meta.owner,payload,meta.bases[key]?.payload);
 }
 const {data,error}=await c.rpc('noggy_save_document',{p_key:key,p_expected_version:version,p_payload:payload,p_device_id:device});if(error)throw Error(error.message);return data;
}};
function showConflicts(){
 const box=byId('syncConflicts');box.replaceChildren();
 for(const [key,p] of Object.entries(meta?.conflicts||{})){
  const row=document.createElement('div');row.style.cssText='border-top:1px solid #ddd;padding:8px 0';
  const names=conflictNames(localName,meta.device,p.remote?.device_id,deviceNames);
  const t=document.createElement('p');t.textContent=labels[key]+'：'+names.localName+'と'+names.remoteName+'の内容が異なります';row.append(t);
  if(p.remote){for(const [use,label] of [['local',names.local],['remote',names.remote]]){
   const b=document.createElement('button');b.type='button';b.className='quiet';b.textContent=label;b.onclick=async()=>{
    if(!confirm(labels[key]+'：'+label+'。選ばなかった内容もバックアップに残します。よろしいですか？'))return;
    byId('syncDialog').close();lastActivity=0;document.activeElement?.blur();await tick({key,version:p.remote.version,local:p.local,use});
   };row.append(b)
  }}
  box.append(row)
 }
}
// Retry a deferred pull once the device is idle, without writing during edits.
function retryWhenIdle(){
 clearTimeout(retryTimer);
 if(document.visibilityState!=='visible'||!meta?.enabled)return;
 retryTimer=setTimeout(()=>{
  if(document.visibilityState!=='visible'||!meta?.enabled)return;
  if(!canApply()||peerActive()||running){retryWhenIdle();return}
  tick()
 },Math.max(1000,3100-(Date.now()-lastActivity)));
}
async function tick(choice=null){
 if(running||!meta?.enabled||!adapter()?.ready())return;
 if(!navigator.onLine){info('オフライン');return}
 if(document.visibilityState!=='visible')return;
 if(!navigator.locks||!channel){info('共有未対応');return}
 if(peerActive()){info('別画面を閉じてください');return}
 clearTimeout(retryTimer);running=true;info('同期中');
 try{
  await navigator.locks.request('noggy-device-sync-cycle',{ifAvailable:true},async lock=>{
   if(!lock){info('別タブ同期中');return}
   const latest=await adapter().read(META);if(!latest?.enabled||latest.owner!==meta.owner){meta=latest||meta;info('共有停止');return}
   meta=latest;engine=createSyncEngine({store,api,meta});
   const result=await engine.cycle(choice);
   if(result.status==='reload')return;
   if(!meta.conflicts['expense.state']&&['synced','conflict'].includes(result.status))
    window.NoggyGoogle?.sync(googleAccount(client,meta.owner),meta.bases['expense.state']);
   info(result.status==='synced'?'同期完了':result.status==='conflict'?'同期確認':result.status==='waiting'?'反映待ち':'同期待ち');
   if(result.status==='waiting'){
    byId('syncStatus').textContent='反映待ち：入力や選択を終えて「今すぐ同期」を押してください。';
    retryWhenIdle();
   }
   showConflicts()
  })
 }catch(e){info('同期確認');byId('syncStatus').textContent=e.message||'同期に失敗しました'}
 finally{running=false}
}
async function init(){
 if(initializing||meta)return;
 if(!adapter()?.ready()){
  clearTimeout(retryTimer);
  retryTimer=setTimeout(init,500);
  return;
 }
 initializing=true;
 try{
  meta=await adapter().read(META)||{enabled:false,owner:null,device:crypto.randomUUID(),bases:{},conflicts:{}};
  if(!meta.device||!meta.bases||!meta.conflicts)throw Error('同期設定を読み込めません');
  showConflicts();info(meta.enabled?'同期待ち':'共有設定');if(meta.enabled)await tick()
 }catch{info('同期設定確認')}
 finally{initializing=false}
}
byId('syncButton').onclick=async()=>{await init();byId('syncDialog').showModal();showConflicts()};
byId('syncClose').onclick=()=>byId('syncDialog').close();
byId('syncLogin').onsubmit=async e=>{
 e.preventDefault();if(running||!meta||!navigator.onLine){byId('syncStatus').textContent='オンラインで端末データの読み込み完了後にログインしてください';return}
 const button=byId('syncSignIn');button.disabled=true;
 try{
  const c=await connect(),email=byId('syncEmail').value.trim(),password=byId('syncPassword').value;
  const {error}=await c.auth.signInWithPassword({email,password});byId('syncPassword').value='';
  if(error)throw Error('ログインできません。登録済みアカウントを確認してください');
  const owner=await authorize();
  if(meta.owner&&meta.owner!==owner){await c.auth.signOut({scope:'local'});throw Error('別の共有アカウントへの切り替えはできません')}
  if(!meta.owner){
   if(peerActive())throw Error('Noggy Toolsの別画面を閉じてから共有してください');
   if(!confirm('この端末のOrder・リスト・請求書・人件費・経費管理のデータを、ログインした本人専用の共有DBに保存しますか？ 異なる内容は自動上書きしません。')){await c.auth.signOut({scope:'local'});return}
   await backup({reason:'first-link',documents:await capture()});
  }
  meta.owner=owner;meta.enabled=true;await store.saveMeta(meta);engine=null;
  byId('syncDialog').close();document.activeElement?.blur();lastActivity=0;await tick()
 }catch(e){byId('syncPassword').value='';info('同期確認');byId('syncStatus').textContent=e.message}
 finally{button.disabled=false}
};
byId('syncNow').onclick=()=>{byId('syncDialog').close();document.activeElement?.blur();lastActivity=0;if(running||!adapter()?.ready())retryWhenIdle();else tick()};
byId('syncStop').onclick=async()=>{
 if(running||!meta)return;
 if(!confirm('この端末の共有同期を停止しますか？ 保存済みデータは削除しません。'))return;
 meta.enabled=false;await store.saveMeta(meta);if(client)await client.auth.signOut({scope:'local'});engine=null;registeredDevice='';deviceNames=Object.create(null);info('共有設定');
};
byId('syncExport').onclick=async()=>{
 try{const blob=new Blob([JSON.stringify({kind:'noggy-sync-backup',at:new Date().toISOString(),documents:await capture(),conflicts:meta?.conflicts||{},archives:await Promise.all((await adapter().listBackupKeys()).map(k=>adapter().read(k)))},null,2)],{type:'application/json'});const url=globalThis.URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='NoggyTools-共有バックアップ-'+Date.now()+'.json';a.click();setTimeout(()=>globalThis.URL.revokeObjectURL(url),30000)}catch(e){byId('syncStatus').textContent=e.message}
};
window.addEventListener('online',()=>tick());window.addEventListener('offline',()=>{if(meta?.enabled)info('オフライン')});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')tick()});
setInterval(()=>{if(!meta)init();else if(meta.enabled)tick()},15000);
init();
