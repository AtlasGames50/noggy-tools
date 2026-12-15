'use strict';
(function(){
const el=id=>document.getElementById(id),buttons=[...document.querySelectorAll('[data-ru-action]')],page=el('remoteUpdatePage');
if(!page)return;
const KEY='noggy-tools-remote-update-origin',AUTH='noggy-tools-remote-update-session';
let origin='',token='',ready=false,writes=false,loading=false,polling=false,job=null,companies={},push={},reg=null,subscription=null,epoch=0,pushBusy=false;
const labels={test:'Google接続テスト',map_test:'Map Rental接続テスト',audit:'公式掲載照合',company:'個別更新',all:'全社一括更新',all22:'一括更新',map_update:'Map Rental更新'};
const pushLabels={pending:'通知送信中',sent:'通知サービス受付済み（端末到達は未確認）',not_registered:'通知未登録',failed:'通知送信失敗',expired:'通知の再登録が必要'};
function validate(s){try{const u=new URL(s.trim());if(u.protocol!=='https:'||!/^([a-z0-9-]+\.)+ts\.net$/.test(u.hostname)||u.port||u.username||u.password||u.search||u.hash||!['/','/health'].includes(u.pathname))return '';return u.origin}catch{return ''}}
try{origin=validate(localStorage.getItem(KEY)||'');const auth=JSON.parse(sessionStorage.getItem(AUTH)||'null');if(auth&&auth.origin===origin&&typeof auth.token==='string')token=auth.token}catch{}
function sessionSave(){try{if(token)sessionStorage.setItem(AUTH,JSON.stringify({origin,token}));else sessionStorage.removeItem(AUTH)}catch{}}
function status(message,ok=false){el('ruConnection').textContent=message;el('ruConnection').classList.toggle('ruOnline',ok)}
function supported(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window}
function standalone(){return navigator.standalone===true||matchMedia('(display-mode: standalone)').matches}
function render(){
 el('remoteUpdateAddress').textContent=origin||'接続先未設定';
 const busy=job?.state==='running';
 for(const b of buttons)b.disabled=!ready||loading||busy||(['all','company'].includes(b.dataset.ruAction)&&!writes)||(['audit','company'].includes(b.dataset.ruAction)&&!el('ruCompany').value);
 el('ruCompany').disabled=!ready||loading||busy;
 el('ruAuth').disabled=!origin||loading||busy;
 el('ruDisconnect').disabled=!token||loading;
 el('remoteUpdateSetup').disabled=loading||busy;
 el('ruAll').textContent=Object.keys(companies).length?'全'+Object.keys(companies).length+'社一括更新':'全社一括更新';
 el('ruPush').disabled=!ready||!push.available||!reg||!supported()||pushBusy||!standalone();
 el('ruPush').textContent=push.registered&&subscription?'通知を解除':'通知を有効化';
 if(!supported()||!standalone())el('ruPushStatus').textContent='iPhone/iPadのホーム画面に追加したNoggy Toolsで通知を有効化してください。';
 else if(push.error)el('ruPushStatus').textContent=push.error;
 else if(push.registered&&subscription)el('ruPushStatus').textContent='通知登録済み';
 else el('ruPushStatus').textContent='通知未登録';
 const state=job?.state||'idle';
 el('ruJobCard').dataset.state=state;
 el('ruSpinner').hidden=state!=='running';
 el('ruJobTitle').textContent=({idle:'未実行',running:'実行中',success:'更新成功／終了コード 0',failed:'実行失敗／Macログ確認'})[state]||'状態不明';
 if(job){const j=job;el('ruJobText').textContent=[
 j.action?[labels[j.action]||j.action,companies[j.company]||j.company].filter(Boolean).join(' '):'',
 j.started?'開始 '+j.started:'',j.finished?'終了 '+j.finished:'',
 j.exit_code!=null?'終了コード '+j.exit_code:'',
 ...(Array.isArray(j.messages)?j.messages:[]),j.log_file?'Macログ: '+j.log_file:'',
 j.notification?pushLabels[j.notification]||'通知状態不明':''
 ].filter(Boolean).join('\n')}else el('ruJobText').textContent='';
}
async function api(path,body){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
 try{const opts={cache:'no-store',credentials:'omit',mode:'cors',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal,headers:{Authorization:'Bearer '+token}};
 if(body!==undefined){opts.method='POST';opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body)}
 const r=await fetch(origin+path,opts),d=await r.json();
 if(!r.ok){const err=new Error(d.error||'HTTP '+r.status);err.status=r.status;throw err}return d
 }finally{clearTimeout(timer)}
}
function applyCompanies(next){if(!next||typeof next!=='object'||Array.isArray(next))throw Error('Mac側API v4が必要です。');const old=el('ruCompany').value;const signature=JSON.stringify(next);if(signature===JSON.stringify(companies))return;companies=next;el('ruCompany').replaceChildren();for(const [key,name] of Object.entries(companies)){if(!/^[a-z0-9_]+$/.test(key)||typeof name!=='string')continue;const opt=document.createElement('option');opt.value=key;opt.textContent=name;el('ruCompany').append(opt)}if(Object.hasOwn(companies,old))el('ruCompany').value=old}
async function poll(){
 if(!origin||!token||polling||document.hidden)return;polling=true;const version=epoch;
 try{const d=await api('/api/status');if(version!==epoch)return;applyCompanies(d.companies);ready=d.ready===true;writes=d.updates_enabled===true;job=d.job||null;push=d.push||{};status(ready?'Mac接続済み':'PC版要確認',ready);el('ruDetails').textContent=writes?'更新許可あり':'読み取り専用／設定を確認してください';}
 catch(e){if(version!==epoch)return;ready=false;if(e.status===401){token='';sessionSave();status('再認証が必要');el('ruDetails').textContent='Macに表示された新しい接続コードを入力してください。'}else{status('接続確認失敗');el('ruDetails').textContent='Tailscale・MacのAPI v4・ネット接続を確認してください。実行済みの処理を再送しないでください。'}}
 finally{polling=false;render()}
}
function reset(){epoch++;ready=false;writes=false;token='';job=null;companies={};push={};sessionSave();el('ruCompany').replaceChildren();el('ruDetails').textContent='';status('未接続');render()}
el('remoteUpdateSetup').onclick=()=>{const value=prompt('TailscaleのHTTPS接続先を入力してください。',origin);if(value===null)return;const v=validate(value);if(value.trim()&&!v){alert('https:// から始まる .ts.net のURLを指定してください。');return}origin=v;try{if(v)localStorage.setItem(KEY,v);else localStorage.removeItem(KEY)}catch{}reset()};
el('ruAuth').onclick=()=>{const v=el('ruToken').value.trim();if(!v&&!token){alert('接続コードを入力してください。');return}if(v){epoch++;token=v;sessionSave();el('ruToken').value=''}poll()};
el('ruDisconnect').onclick=()=>{if(job?.state==='running'&&!confirm('接続を解除してもMac側の処理は継続します。解除しますか？'))return;reset()};
el('ruCompany').onchange=render;
for(const b of buttons)b.onclick=async()=>{const action=b.dataset.ruAction,company=el('ruCompany').value,w=['all','company'].includes(action);
 if(w&&!confirm((action==='all'?el('ruAll').textContent:labels[action]+'：'+(companies[company]||company))+' を実行し、機材一覧を書き換えますか？'))return;
 loading=true;render();
 try{await api('/api/start',{action,company,confirmed:w});job={state:'running',action,company:action==='all'?null:company,started:new Date().toISOString(),messages:[]};render();await poll()}
 catch(e){el('ruDetails').textContent='開始応答を確認できません：'+(e.status?e.message:'通信失敗')+'。再実行する前に実行状況を確認してください。';ready=false;await poll()}
 finally{loading=false;render()}
};
function keyBytes(k){const b=atob(k.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-k.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0))}
if(supported())navigator.serviceWorker.ready.then(async r=>{reg=r;subscription=await r.pushManager.getSubscription();render()}).catch(()=>{});
el('ruPush').onclick=async()=>{
 if(!reg||!ready||!push.available)return;
 pushBusy=true;render();
 try{if(subscription&&push.registered){await api('/api/push/remove',{});await subscription.unsubscribe();subscription=null}
 else{
 const key=keyBytes(push.public_key);const oldKey=subscription?.options?.applicationServerKey;
 if(oldKey&&String(new Uint8Array(oldKey))!==String(key)){await subscription.unsubscribe();subscription=null;alert('通知鍵が変更されました。もう一度「通知を有効化」を押してください。');return}
 // subscribe is invoked directly in the user's click handler, before awaiting network I/O.
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 await api('/api/push/register',subscription.toJSON())
 }
 await poll();
 }catch(e){alert('通知設定に失敗しました。ホーム画面への追加・通知許可・Macの接続を確認してください。')}
 finally{pushBusy=false;render()}
};
document.querySelector('[data-tab="4"]')?.addEventListener('click',poll);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='noggy-open-update')document.querySelector('[data-tab="4"]')?.click()});
if(new URL(location.href).searchParams.get('page')==='update')document.querySelector('[data-tab="4"]')?.click();
setInterval(()=>{if(!page.hidden||job?.state==='running')poll()},2500);render();if(!page.hidden)poll()
})();
