'use strict';
(function(){
const el=id=>document.getElementById(id),buttons=[...document.querySelectorAll('[data-ru-action]')],page=el('remoteUpdatePage');
if(!page)return;
const KEY='noggy-tools-remote-update-origin',AUTH='noggy-tools-remote-update-session';
let maintenance=false;let origin='',token='',ready=false,writes=false,loading=false,polling=false,job=null,companies={},push={},reg=null,subscription=null,epoch=0,pushBusy=false,pushIssue='',catalogReady=false,syncing=false,syncError='',syncAt=0,remoteSync=null,codeRotation=false,authenticated=false,pandaAuto=false,pandaControl=false,pandaResume=null,pandaPause=false,pandaRepair=false;
const labels={test:'Google接続テスト',map_test:'Map Rental接続テスト',audit:'公式掲載照合',company:'個別更新',all:'全社一括更新',all22:'一括更新',map_update:'Map Rental更新',maintenance_duplicates:'重複機材の調査',maintenance_prices:'価格調査',maintenance_apply:'選択内容の反映'};
const pushLabels={pending:'通知送信中',sent:'通知サービス受付済み（端末到達は未確認）',not_registered:'通知未登録',failed:'通知送信失敗',expired:'通知の再登録が必要'};
function validate(s){try{const u=new URL(s.trim());if(u.protocol!=='https:'||!/^([a-z0-9-]+\.)+ts\.net$/.test(u.hostname)||u.port||u.username||u.password||u.search||u.hash||!['/','/health'].includes(u.pathname))return '';return u.origin}catch{return ''}}
try{origin=validate(localStorage.getItem(KEY)||'');const auth=JSON.parse(sessionStorage.getItem(AUTH)||'null');if(auth&&auth.origin===origin&&typeof auth.token==='string')token=auth.token}catch{}
function sessionSave(){try{if(token)sessionStorage.setItem(AUTH,JSON.stringify({origin,token}));else sessionStorage.removeItem(AUTH)}catch{}}
function status(message,ok=false){const changed=el('ruConnection').textContent!==message;el('ruConnection').textContent=message;el('ruConnection').classList.toggle('ruOnline',ok);el('ruConnectionPanel').dataset.connected=String(ok);if(changed&&!ok)el('ruConnectionPanel').open=true;if(changed&&ok)el('ruConnectionPanel').open=false}
function supported(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window}
function standalone(){return navigator.standalone===true||matchMedia('(display-mode: standalone)').matches}
function render(){
 el('remoteUpdateAddress').textContent=origin||'接続先未設定';
 const pending=needsJobSync();const busy=job?.state==='running'||syncing;
 const count=window.NoggyDB?.info().count||0;el('ruCatalogCount').textContent=[Object.keys(companies).length?Object.keys(companies).length+'社':'',count?count.toLocaleString('ja-JP')+'件':''].filter(Boolean).join('・');
 for(const b of buttons)b.disabled=!ready||loading||busy||(['all','company'].includes(b.dataset.ruAction)&&(!writes||!catalogReady||pending))||(['audit','company'].includes(b.dataset.ruAction)&&!el('ruCompany').value)||(!pandaAuto&&(b.dataset.ruAction==='all'||(b.dataset.ruAction==='company'&&el('ruCompany').value==='panda')));
 const pandaCan=ready&&writes&&catalogReady&&pandaAuto&&pandaControl&&!loading&&!busy&&!pending;
 const pandaSelected=ready&&el('ruCompany').value==='panda';
 el('ruPandaPanel').hidden=!pandaSelected;
 if(!pandaSelected)el('ruPandaPanel').open=false;
 el('ruPandaRepair').disabled=!pandaCan||!pandaRepair||['all','all22'].includes(pandaResume?.action);
 const showResume=authenticated&&!!pandaResume&&!busy;
 const showPause=authenticated&&pandaPause&&job?.state==='running';
 el('ruPandaResume').hidden=!showResume;
 el('ruPandaResume').disabled=!pandaCan||!pandaResume;
 el('ruPandaResumeLabel').textContent=['all','all22'].includes(pandaResume?.action)?'一括更新を途中再開':'PANDA途中再開';
 el('ruPandaPause').hidden=!showPause;
 el('ruPandaPause').disabled=!showPause||loading||!job?.id;
 el('ruJobActions').hidden=!showResume&&!showPause;
 el('ruCompany').disabled=!ready||loading||busy;
 el('ruAuth').disabled=!origin||loading||busy;
 el('ruRotateCode').disabled=!authenticated||!token||!codeRotation||loading||busy;
 el('ruDisconnect').disabled=!token||loading;
 el('remoteUpdateSetup').disabled=loading||busy;
 el('ruAllLabel').textContent=Object.keys(companies).length?'全'+Object.keys(companies).length+'社一括更新':'全社一括更新';
 const pushStatus=el('ruPushStatus');let pushText;
 if(!supported()||!standalone())pushText='iPhone通知：ホーム画面に追加したNoggy Toolsで利用できます。';
 else if(Notification.permission==='denied')pushText='iPhone通知：iPhoneの設定でNoggy Toolsの通知を許可してください。';
 else if(Notification.permission==='default')pushText='iPhone通知：接続設定の「認証・接続確認」を押し、初回の通知を許可してください。';
 else if(!ready)pushText='iPhone通知：Mac接続待ち';
 else if(push.error)pushText='iPhone通知：'+push.error;
 else if(!push.available)pushText='iPhone通知：Mac側の通知機能が未準備です。';
 else if(pushBusy)pushText='iPhone通知：自動登録中';
 else if(push.registered&&subscription&&pushSession===origin+token)pushText='iPhone通知：登録済み';
 else if(pushIssue)pushText='iPhone通知：'+pushIssue+'（自動再試行）';
 else pushText='iPhone通知：自動登録待ち';
 if(pushStatus.textContent!==pushText)pushStatus.textContent=pushText;
 const state=syncing?'running':pending?(syncError?'failed':'running'):(job?.state||'idle');
 el('ruJobCard').dataset.state=state;
 el('ruSpinner').hidden=state!=='running';
 el('ruJobTitle').textContent=syncing?'端末DB同期中':pending?(syncError?'機材一覧更新済み／DB同期未完了':'機材一覧更新済み／DB同期待ち'):job?.state==='success'&&writeJob(job)?(window.NoggyDB?.info().jobId===job.id?'機材一覧・端末DB更新完了':'機材一覧更新済み／端末DBは手動更新可能'):(({idle:'更新待機中',running:'実行中',success:'実行成功／終了コード 0',failed:'実行失敗／Macログ確認',paused:'PANDA一時停止／途中再開できます'})[state]||'状態不明');
 if(job){const j=job;el('ruJobText').textContent=[
 j.action?[labels[j.action]||j.action,companies[j.company]||j.company].filter(Boolean).join(' '):'',
 j.started?'開始 '+j.started:'',j.finished?'終了 '+j.finished:'',
 j.exit_code!=null?'終了コード '+j.exit_code:'',
 ...(Array.isArray(j.messages)?j.messages:[]),j.log_file?'Macログ: '+j.log_file:'',
 j.notification?pushLabels[j.notification]||'通知状態不明':'', pending&&syncError?'DB同期：'+syncError+'（自動再試行）':'', !pending&&writeJob(j)&&j.state==='success'&&window.NoggyDB?.info().jobId===j.id?'端末DB：'+(window.NoggyDB?.info().count||0).toLocaleString('ja-JP')+'件保存済み':''
 ].filter(Boolean).join('\n')}else el('ruJobText').textContent='';
 el('ruJobText').hidden=!el('ruJobText').textContent;
 for(const [menu,target] of [['menuUpdateCompany','ruCompanyUpdate'],['menuUpdateAll','ruAll']])if(el(menu))el(menu).disabled=el(target).disabled;
 window.NoggyMaintenance?.refresh();
}
async function api(path,body,timeout=12000){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),timeout);
 try{const opts={cache:'no-store',credentials:'omit',mode:'cors',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal,headers:{Authorization:'Bearer '+token}};
 if(body!==undefined){opts.method='POST';opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(body)}
 const r=await fetch(origin+path,opts),d=await r.json();
 if(!r.ok){const err=new Error(d.error||'HTTP '+r.status);err.status=r.status;throw err}return d
 }finally{clearTimeout(timer)}
}
function applyCompanies(next){if(!next||typeof next!=='object'||Array.isArray(next))throw Error('Mac側API v4が必要です。');const old=el('ruCompany').value;const signature=JSON.stringify(next);if(signature===JSON.stringify(companies))return;companies=next;el('ruCompany').replaceChildren();for(const [key,name] of Object.entries(companies)){if(!/^[a-z0-9_]+$/.test(key)||typeof name!=='string')continue;const opt=document.createElement('option');opt.value=key;opt.textContent=name;el('ruCompany').append(opt)}if(Object.hasOwn(companies,old))el('ruCompany').value=old}
function writeJob(j){return ['all','company','all22','map_update','maintenance_apply'].includes(j?.action)}
// Only a confirmed write request from this app session can authorize automatic catalog retrieval.
const INTENT_KEY='noggy-tools-catalog-request-v105';
let intent=null;
try{const saved=JSON.parse(sessionStorage.getItem(INTENT_KEY)||'null');if(saved?.origin===origin&&origin&&token&&['company','all','all22','map_update','maintenance_apply'].includes(saved.action)&&Number.isFinite(saved.at)&&Date.now()-saved.at<7*86400000)intent=saved}catch{}
function saveIntent(){try{if(intent)sessionStorage.setItem(INTENT_KEY,JSON.stringify(intent));else sessionStorage.removeItem(INTENT_KEY)}catch{}}
function clearIntent(){intent=null;saveIntent()}
function rememberRequest(action,company,previous,at,response){
 if(!writeJob({action}))return;
 const id=typeof response?.id==='string'&&response.id?response.id:typeof response?.job?.id==='string'?response.job.id:'';
 intent={origin,action,company:action==='company'?company:'',previous:previous||'',at,id};saveIntent()
}
function observeJob(j){
 if(!intent||intent.origin!==origin||!j?.id)return;
 if(intent.id&&intent.id!==j.id){if(j.id!==intent.previous)clearIntent();return}
 if(!intent.id){
  if(j.id===intent.previous)return;
  const started=Date.parse(j.started||'');if(!Number.isFinite(started)||started<intent.at-30000)return;
  if(j.action!==intent.action||(intent.action==='company'&&j.company!==intent.company)){clearIntent();return}
  intent.id=j.id;saveIntent()
 }
 if(['failed','paused','idle'].includes(j.state))clearIntent();
 else if(j.state==='success'&&window.NoggyDB?.info().jobId===j.id)clearIntent()
}
function needsJobSync(){return !!intent?.id&&intent.origin===origin&&intent.id===job?.id&&writeJob(job)&&job.state==='success'&&window.NoggyDB?.info().jobId!==job.id}
async function refreshCatalog(){
 if(remoteSync)return remoteSync;
 if(!origin||!token)throw Error('Mac認証が必要です');
 if(!catalogReady){await poll();if(remoteSync)return remoteSync;if(!catalogReady)throw Error('Mac側API v5が必要です')}
 if(loading||job?.state==='running')throw Error('機材一覧の更新中です');
 if(!window.NoggyDB?.info().hydrated)throw Error('端末DB準備中');
 const v=epoch,id=writeJob(job)&&job.state==='success'?job.id:'';
 syncing=true;syncError='';syncAt=Date.now();render();
 remoteSync=(async()=>{try{
 const result=await window.NoggyDB.sync(async()=>{const d=await api('/api/catalog',undefined,150000);if(v!==epoch)throw Error('接続が変更されました');return d},id);
 clearIntent();return result;
 }catch(e){syncError=e.message||'通信失敗';throw e}
 finally{syncing=false;remoteSync=null;render()}})();
 return remoteSync;
}
window.NoggyRemoteCatalog={hasSession:()=>!!(origin&&token),refresh:refreshCatalog};
window.NoggyMaintenanceAPI={
 state:()=>({supported:maintenance,connected:ready,writes,busy:loading||syncing||job?.state==='running'||needsJobSync(),job:job?{...job}:null,companies:{...companies}}),
 async start(request){
  if(!maintenance||!ready||loading||syncing||job?.state==='running'||needsJobSync())throw Error('Mac接続または更新状況を確認してください');
  if(['apply','restore'].includes(request.kind)&&!writes)throw Error('Mac側の更新許可が必要です');
  const previous=job?.id,at=Date.now(),requestEpoch=epoch;loading=true;render();try{const result=await api('/api/maintenance/start',request);if(requestEpoch!==epoch)throw Error('接続が変更されました');if(!/^[a-f0-9]{24}$/.test(result.id))throw Error('開始IDを取得できません');if(['apply','restore'].includes(request.kind))rememberRequest('maintenance_apply','',previous,at,result);job={id:result.id,state:'running',action:request.kind==='restore'?'maintenance_apply':'maintenance_'+request.kind,company:request.company||null,started:new Date().toISOString(),messages:[]};return result}finally{loading=false;render();poll()}
 },
 result:(id,page=0,view='items')=>{if(!maintenance||!ready)throw Error('Mac接続を確認してください');return api('/api/maintenance/result?job='+encodeURIComponent(id)+'&page='+page+'&view='+view,undefined,30000)}
};
function maybeSync(){if(!ready||!catalogReady||loading||syncing||job?.state==='running'||!window.NoggyDB?.info().hydrated||Date.now()-syncAt<15000)return;
 if(needsJobSync())refreshCatalog().catch(()=>{});
}
async function poll(){
 if(!origin||!token||polling||document.hidden)return;polling=true;const version=epoch;
 try{const d=await api('/api/status');if(version!==epoch)return;applyCompanies(d.companies);authenticated=true;maintenance=d.maintenance===true;codeRotation=d.code_rotation===true;pandaAuto=d.panda_auto===true;pandaControl=d.panda_control===true;pandaRepair=d.panda_repair===true;pandaResume=['panda','all','all22'].includes(d.panda_resume?.action)?d.panda_resume:null;pandaPause=d.panda_pause_available===true;ready=d.ready===true;writes=d.updates_enabled===true;catalogReady=d.catalog_sync===true;job=d.job||null;observeJob(job);push=d.push||{};status(ready?'Mac接続済み':'PC版要確認',ready);el('ruDetails').textContent=!catalogReady?'端末DB連携にはMac側API v5が必要です':writes?(pandaAuto?'更新許可あり・PandaBrave自動連携':'更新許可あり・PANDA自動連携にはMac側API v7が必要です'):'読み取り専用／設定を確認してください';}
 catch(e){if(version!==epoch)return;ready=false;authenticated=false;maintenance=false;codeRotation=false;pandaAuto=false;pandaControl=false;pandaRepair=false;pandaResume=null;pandaPause=false;if(e.status===401){clearIntent();token='';sessionSave();status('再認証が必要');el('ruDetails').textContent='Macに表示された新しい接続コードを入力してください。'}else{status('接続確認失敗');el('ruDetails').textContent='Tailscale・MacのAPI v4・ネット接続を確認してください。実行済みの処理を再送しないでください。'}}
 finally{polling=false;render();if(ready){maybeSync();ensurePush()}}
}
function reset(){clearIntent();maintenance=false;epoch++;ready=false;pandaAuto=false;pandaControl=false;pandaRepair=false;pandaResume=null;pandaPause=false;authenticated=false;codeRotation=false;writes=false;catalogReady=false;syncError='';syncAt=0;token='';job=null;companies={};push={};sessionSave();el('ruCompany').replaceChildren();el('ruDetails').textContent='';status('未接続');render()}
el('remoteUpdateSetup').onclick=()=>{const value=prompt('TailscaleのHTTPS接続先を入力してください。',origin);if(value===null)return;const v=validate(value);if(value.trim()&&!v){alert('https:// から始まる .ts.net のURLを指定してください。');return}origin=v;try{if(v)localStorage.setItem(KEY,v);else localStorage.removeItem(KEY)}catch{}reset()};
el('ruAuth').onclick=()=>{if(supported()&&standalone()&&Notification.permission==='default')Notification.requestPermission().then(()=>ensurePush()).catch(()=>{});const v=el('ruToken').value.trim();if(!v&&!token){alert('接続コードを入力してください。');return}if(v){clearIntent();epoch++;authenticated=false;codeRotation=false;syncAt=0;token=v;sessionSave();el('ruToken').value=''}poll()};
el('ruRotateCode').onclick=async()=>{
 if(!authenticated||!codeRotation||!token||loading||syncing||job?.state==='running')return;
 if(!confirm('接続コードを新規発行しますか？旧コードは無効になり、この端末は新コードで接続を継続します。'))return;
 loading=true;epoch++;render();
 try{
 const d=await api('/api/code/rotate',{});
 if(typeof d.code!=='string'||!/^[A-Za-z0-9_-]{32}$/.test(d.code))throw Error('新しい接続コードを確認できません');
 token=d.code;sessionSave();el('ruToken').value='';
 prompt('新しい接続コード（必要な場合はコピーしてください。他人に共有しないでください）',d.code);
 }catch(e){alert('新規発行の結果を確認できません：'+(e.message||'通信失敗')+'。旧コードが無効になった場合はMacに表示された新コードで認証してください。')}
 finally{loading=false;render();poll()}
};
el('ruDisconnect').onclick=()=>{if(job?.state==='running'&&!confirm('接続を解除してもMac側の処理は継続します。解除しますか？'))return;reset()};
el('ruCompany').onchange=render;
async function startPanda(action,mode){
 const company=action==='company'?'panda':'';
 if((mode==='repair'&&(!pandaRepair||['all','all22'].includes(pandaResume?.action)))||!ready||!writes||!pandaControl||!pandaAuto||loading||syncing||job?.state==='running'||needsJobSync())return;
 const label=action==='company'?'PANDA':action==='all'?'全社一括更新':'マップレンタル以外の一括更新';
 if(!confirm(label+(mode==='repair'?' の欠損・未保存ページだけを更新しますか？ 取得済みデータを保持します。':mode==='resume'?' を保存済みの続きから再開しますか？':' を1ページ目から新規取得しますか？'+(pandaResume?' 未完了の取得データは置き換わります。':''))))return;
 loading=true;render();
 try{const previous=job?.id,at=Date.now(),requestEpoch=epoch;const result=await api('/api/start',{action,company,confirmed:true,mode});if(requestEpoch!==epoch)throw Error('接続が変更されました');rememberRequest(action,company,previous,at,result);job={state:'running',action,company,started:new Date().toISOString(),messages:[]};pandaPause=false;render();await poll()}catch(e){alert('開始を確認できません：'+e.message+'。再実行前に状況を確認してください。');await poll()}finally{loading=false;render()}
}
if(el('ruPandaRepair'))el('ruPandaRepair').onclick=()=>startPanda('company','repair');
if(el('ruPandaResume'))el('ruPandaResume').onclick=()=>{if(pandaResume)startPanda(pandaResume.action==='panda'?'company':pandaResume.action,'resume')};
if(el('ruPandaPause'))el('ruPandaPause').onclick=async()=>{if(!authenticated||!pandaPause||loading||!job?.id)return;loading=true;render();try{await api('/api/panda/pause',{id:job.id});pandaPause=false;await poll()}catch(e){alert('一時停止：'+e.message);await poll()}finally{loading=false;render()}};
for(const b of buttons)b.onclick=async()=>{const action=b.dataset.ruAction,company=el('ruCompany').value,w=['all','company'].includes(action);
 if(w&&pandaControl&&(action==='all'||company==='panda'))return startPanda(action,'new');
 if(w&&!confirm((action==='all'?el('ruAll').textContent:labels[action]+'：'+(companies[company]||company))+' を実行し、機材一覧を書き換えますか？'))return;
 loading=true;render();
 try{const previous=job?.id,at=Date.now(),requestEpoch=epoch;const result=await api('/api/start',{action,company,confirmed:w});if(requestEpoch!==epoch)throw Error('接続が変更されました');if(w)rememberRequest(action,company,previous,at,result);job={state:'running',action,company:action==='all'?null:company,started:new Date().toISOString(),messages:[]};render();await poll()}
 catch(e){el('ruDetails').textContent='開始応答を確認できません：'+(e.status?e.message:'通信失敗')+'。再実行する前に実行状況を確認してください。';ready=false;await poll()}
 finally{loading=false;render()}
};
function keyBytes(k){const b=atob(k.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-k.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0))}
if(supported())navigator.serviceWorker.ready.then(async r=>{reg=r;subscription=await r.pushManager.getSubscription();render()}).catch(()=>{});
let pushAttempt=0,pushSession='';
async function ensurePush(){
 if(loading||!reg||!ready||!push.available||!supported()||!standalone()||Notification.permission!=='granted'||pushBusy||Date.now()-pushAttempt<15000)return;
 if(subscription&&push.registered&&pushSession===origin+token)return;
 pushAttempt=Date.now();pushBusy=true;pushIssue='';const version=epoch,session=origin+token;let phase='通知情報の取得';render();
 try{
 const key=keyBytes(push.public_key);
 const oldKey=subscription?.options?.applicationServerKey;
 if(oldKey&&String(new Uint8Array(oldKey))!==String(key)){await subscription.unsubscribe();subscription=null}
 if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 if(version!==epoch||session!==origin+token)return;
 phase='Macへの通知登録';
 await api('/api/push/register',subscription.toJSON());
 if(version!==epoch||session!==origin+token)return;
 push.registered=true;pushSession=session;
 }catch(e){if(version===epoch&&session===origin+token)pushIssue=phase+'失敗'+(Number.isInteger(e?.status)?' (HTTP '+e.status+')':'');}
 finally{pushBusy=false;render()}
}
document.querySelector('[data-tab="4"]')?.addEventListener('click',poll);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='noggy-open-update')document.querySelector('[data-tab="4"]')?.click()});
if(new URL(location.href).searchParams.get('page')==='update')document.querySelector('[data-tab="4"]')?.click();
el('ruConnectionPanel').open=!origin||!token;
setInterval(()=>{if(token||!page.hidden||job?.state==='running')poll()},2500);render();if(token||!page.hidden)poll()
})();
