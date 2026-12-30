'use strict';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/\s+/g,''),yen=v=>'¥'+Number(v).toLocaleString('ja-JP',{maximumFractionDigits:2}),safeURL=v=>{try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
const DB_NAME='noggy-tools-equipment-v1',STORE='data';
let dbPromise, snapshot=null, catalog=[],companyMap=new Map(),rows=[],project='',orderShootRanges=[],hits=[],shown=50,picker=null,searchTimer,saveQueue=Promise.resolve(),updating=false,hydrated=false,startupDone=false,reloading=false;
const mk=()=>({company:'',category:'',name:'',days:'1',qty:'1',price:'',url:'',memo:''});
const ROW_BATCH=20,MIN_TAIL=10;
let searchView=false,drag=null,editing=false;
const used=r=>!!(r&&(r.company||r.category||r.name||r.url||String(r.memo??'')!==''||String(r.price??'')!==''||!['','1'].includes(String(r.days??''))||!['','1'].includes(String(r.qty??''))));
function lastUsed(){for(let i=rows.length-1;i>=0;i--)if(used(rows[i]))return i;return -1}
function ensureRows(){const target=Math.max(ROW_BATCH,lastUsed()+1+MIN_TAIL);while(rows.length<target)rows.push(mk())}
function appendBlankRows(){const start=rows.length;for(let n=0;n<ROW_BATCH;n++)rows.push(mk());$('rows').insertAdjacentHTML('beforeend',rows.slice(start).map((r,i)=>rowHTML(r,start+i)).join(''))}
function setSearchView(next){searchView=!!next;$('resultPanel').hidden=!searchView;$('jump').textContent=searchView?'検索結果を閉じる':'検索結果を表示';if(searchView)fitResults();}
function fitResults(){if(!searchView)return;const top=$('stickyAnchor')?.getBoundingClientRect().bottom??$('resultPanel').getBoundingClientRect().top;const vv=window.visualViewport;const bottom=vv?vv.offsetTop+vv.height:window.innerHeight;const panel=$('resultPanel');panel.style.maxHeight=Math.max(120,Math.min(420,bottom-top-12))+'px'}
function openDB(){return dbPromise||(dbPromise=new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)}))}
async function get(key){const db=await openDB();return new Promise((res,rej)=>{const req=db.transaction(STORE).objectStore(STORE).get(key);req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)})}
async function put(key,value){const db=await openDB();return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put(value,key);tx.oncomplete=()=>res();tx.onerror=tx.onabort=()=>rej(tx.error||Error('保存失敗'))})}
function message(s,error=false){const el=$('status');el.hidden=!s;el.textContent=s;el.classList.toggle('error',error)}
function net(){$('update').disabled=updating||!navigator.onLine||reloading;$('reloadApp').disabled=!startupDone||updating||reloading}
let equipmentHistoryId='';
function mountOrderDates(){NoggyDates.mount($('orderShootRanges'),orderShootRanges,rows=>{orderShootRanges=rows;save()},'撮影日')}
function draftSnapshot(){return {historyId:equipmentHistoryId,entries:rows.flatMap((r,i)=>used(r)?[{i,row:{...r}}]:[]),project,shootRanges:NoggyDates.raw(orderShootRanges)}}
function save(){window.NoggyPreview?.refresh('order');const draft=draftSnapshot();saveQueue=saveQueue.catch(()=>{}).then(()=>put('draft',draft)).catch(e=>message('オーダーの保存に失敗しました。再度保存してください。',true))}

async function reloadApplication(){
 if(reloading||updating||!startupDone)return;
 if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
 reloading=true;net();const app=$('app'),btn=$('reloadApp');app.inert=true;btn.classList.add('refreshing');
 try{
   if(hydrated){await Promise.all([saveQueue,NoggyList.flush()]);await Promise.all([put('draft',draftSnapshot()),NoggyList.saveNow()])}
   try{sessionStorage.setItem('noggy-tools-reload-view',JSON.stringify({tab:document.querySelector('nav button.active')?.dataset.tab||'0',list:NoggyList.active()}))}catch{}
   // Do not wait for service-worker installation or dictionary caching before navigation.
   if(navigator.onLine){const url=new URL(window.location.href);url.searchParams.set('_refresh',String(Date.now()));window.location.replace(url.href)}
   else window.location.reload();
 }catch(e){app.inert=false;reloading=false;btn.classList.remove('refreshing');net();alert('入力データを保存できなかったため更新を中止しました。データは画面に残っています。'+(e?.message?'\n'+e.message:''))}
}
// Remove the one-shot cache-busting parameter without another navigation.
try{const url=new URL(window.location.href);if(url.searchParams.has('_refresh')){url.searchParams.delete('_refresh');history.replaceState(history.state,'',url.href)}}catch{}
function restoreReloadView(){try{const raw=sessionStorage.getItem('noggy-tools-reload-view');sessionStorage.removeItem('noggy-tools-reload-view');if(!raw)return;const v=JSON.parse(raw);const tab=String(v.tab);if(['0','1','2','3','4'].includes(tab))document.querySelector('nav button[data-tab="'+tab+'"]')?.click();if(tab==='0'&&v.list)$('listTab').click()}catch{}}

function buildIndex(s){catalog=[];companyMap=new Map();for(const part of s.parts){for(const raw of part.rows){const [company,category,name,price,url]=raw;const id=catalog.length,d={id,company:String(company),category:String(category),name:String(name),price,url:String(url??''),key:norm(company+' '+category+' '+name)};catalog.push(d);if(!companyMap.has(d.company))companyMap.set(d.company,new Map());const categories=companyMap.get(d.company);if(!categories.has(d.category))categories.set(d.category,[]);categories.get(d.category).push(d)}}$('dbinfo').textContent=companyMap.size+'社 · '+catalog.length.toLocaleString('ja-JP')+'件';net()}
async function verifyBlob(text,sha){if(!sha||!globalThis.crypto?.subtle)return;const data=new TextEncoder().encode(text),header=new TextEncoder().encode('blob '+data.length+'\0'),joined=new Uint8Array(header.length+data.length);joined.set(header);joined.set(data,header.length);const digest=await crypto.subtle.digest('SHA-1',joined);const actual=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');if(actual!==sha)throw Error('データの検証に失敗')}
async function updatePublishedDB(){if(updating)return;if(!navigator.onLine){message('オフラインです。既存データを使用します。',true);return}updating=true;net();message('機材データの更新情報を確認中…');try{const res=await fetch('./equipment-db/manifest.json',{cache:'no-store'});if(!res.ok)throw Error('更新情報を取得できません');const m=await res.json();if(m.schema!==1||!Array.isArray(m.files)||!Number.isInteger(m.count)||m.files.reduce((n,f)=>n+f.count,0)!==m.count||new Set(m.files.map(f=>f.path)).size!==m.files.length)throw Error('更新情報の形式が不正です');const old=new Map((snapshot?.parts||[]).map(p=>[p.path,p]));if(snapshot&&snapshot.parts.length===m.files.length&&m.files.every(f=>f.sha&&old.get(f.path)?.sha===f.sha&&old.get(f.path)?.rows.length===f.count)){message('公開DBと一致しています。最新の機材一覧はMac接続後に取得してください。');return}const parts=[];for(let i=0;i<m.files.length;i+=4){const batch=m.files.slice(i,i+4);const got=await Promise.all(batch.map(async f=>{if(!/^equipment-db\/[a-zA-Z0-9_-]+\.json$/.test(f.path))throw Error('データファイル名が不正です');const p=old.get(f.path);if(f.sha&&p?.sha===f.sha&&p.rows.length===f.count)return p;const rr=await fetch('./'+f.path+'?v='+encodeURIComponent(f.sha||m.version),{cache:'no-store'});if(!rr.ok)throw Error('機材データの取得に失敗');const txt=await rr.text();await verifyBlob(txt,f.sha);const data=JSON.parse(txt);if(!Array.isArray(data)||data.length!==f.count||data.some(x=>!Array.isArray(x)||x.length!==5||String(x[0])!==f.company||!x[2]))throw Error('機材データ件数または形式が不正');return {path:f.path,sha:f.sha||'',rows:data}}));parts.push(...got);message('機材DB取得 '+parts.length+' / '+m.files.length+' ファイル')}const next={version:m.version,updatedAt:new Date().toISOString(),parts};await put('catalog',next);snapshot=next;buildIndex(snapshot);renderRows();runSearch();message('更新完了 · '+catalog.length.toLocaleString('ja-JP')+'件を端末に保存');if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});}catch(e){message('更新失敗：'+e.message+(snapshot?'。以前の機材DBを保持しています。':'。オンラインで再試行してください。'),true)}finally{updating=false;net()}}
let liveSyncPromise=null;
async function syncLiveCatalog(reader,jobId=''){
 if(liveSyncPromise)return liveSyncPromise;
 if(!hydrated||updating||reloading)throw Error('端末DB準備中');
 updating=true;net();message('機材一覧からDB取得中…');
 liveSyncPromise=(async()=>{try{
 const d=await reader();
 if(d?.schema!==1||!Number.isSafeInteger(d.count)||d.count<1||!Array.isArray(d.rows)||d.rows.length!==d.count||!/^([a-f0-9]{64})$/.test(d.version)||d.rows.some(r=>!Array.isArray(r)||r.length!==5||!String(r[0]??'').trim()||!String(r[2]??'').trim()||r.some(v=>v!==null&&!['string','number','boolean'].includes(typeof v))))throw Error('機材DBの形式・件数が不正です');
 const groups=new Map();for(const r of d.rows){const k=String(r[0]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
 const next={source:'live',version:d.version,updatedAt:new Date().toISOString(),remoteJobId:jobId||snapshot?.remoteJobId||'',parts:[...groups].map(([company,rows],i)=>({path:'live-'+i,sha:'',rows}))};
 await put('catalog',next);snapshot=next;buildIndex(snapshot);renderRows();runSearch();message('DB更新完了 · '+catalog.length.toLocaleString('ja-JP')+'件を端末に保存');return {count:catalog.length,jobId:next.remoteJobId,version:next.version};
 }catch(e){message('DB更新失敗：'+e.message+'。既存DBを保持します。',true);throw e}finally{updating=false;net();liveSyncPromise=null}})();
 return liveSyncPromise;
}
window.NoggyDB={sync:syncLiveCatalog,info:()=>({hydrated,updating,source:snapshot?.source,jobId:snapshot?.remoteJobId||'',count:catalog.length})};
async function updateDB(){
 if(!navigator.onLine){message('オフラインです。既存DBを保持します。',true);return}
 if(window.NoggyRemoteCatalog?.hasSession()){try{await window.NoggyRemoteCatalog.refresh()}catch(e){message('DB更新失敗：'+e.message+'。機材更新画面のMac接続を確認してください。',true)}return}
 if(!snapshot){await updatePublishedDB();return}
 message('最新DBの取得には機材更新画面でMac接続・認証が必要です。既存DBを保持します。',true);
 document.querySelector('[data-tab="4"]')?.click();
}
function numeric(v){if(typeof v==='number')return Number.isFinite(v)&&v>=0?v:null;const s=String(v??'').trim().replace(/,/g,'');return /^\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(Number(s))?Number(s):null}
function amount(d){const n=numeric(d);return n!==null?yen(n):String(d??'').trim()||'未入力'}
let orderTotalHidden=false;try{orderTotalHidden=localStorage.getItem('noggy-order-total-hidden')==='true'}catch{}
function renderOrderTotalVisibility(){const b=$('orderTotalVisibility');$('total').hidden=orderTotalHidden;$('unknown').hidden=orderTotalHidden;$('orderTotalHiddenLabel').hidden=!orderTotalHidden;b.setAttribute('aria-pressed',String(!orderTotalHidden));b.setAttribute('aria-label',orderTotalHidden?'合計金額を表示':'合計金額を非表示');b.title=b.getAttribute('aria-label');b.querySelector('svg').innerHTML=orderTotalHidden?'<path d="M3 3l18 18M10 10a3 3 0 0 0 4 4M9 5a11 11 0 0 1 12 7 11 11 0 0 1-3 4M6 6a12 12 0 0 0-3 6 11 11 0 0 0 12 7"/>':'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>'}
$('orderTotalVisibility').onclick=()=>{orderTotalHidden=!orderTotalHidden;try{localStorage.setItem('noggy-order-total-hidden',String(orderTotalHidden))}catch{}renderOrderTotalVisibility();window.NoggyPreview?.refresh('order')};
renderOrderTotalVisibility();
function summarize(){let sum=0,unknown=0;for(const r of rows){if(!r.name||r.orderOutputHidden===true)continue;const p=numeric(r.price),d=numeric(r.days),q=numeric(r.qty);if(p===null||d===null||q===null){unknown++;continue}sum+=p*d*q}$('total').textContent=yen(sum);$('unknown').textContent=unknown?unknown+'件は合計対象外（単価・数量等未確定）':'';$('count').textContent=rows.filter(r=>r.name&&r.orderOutputHidden!==true).length+'点';window.NoggyPreview?.refresh('order')}
function pickButton(i,k,v,enabled){return '<button class="pick" data-pick="'+k+'" data-i="'+i+'" '+(enabled?'':'disabled')+' title="'+esc(v)+'"><span>'+esc(v||'選択')+'</span><span>▼</span></button>'}
function orderVisibility(r,i){const hidden=r.orderOutputHidden===true,label=hidden?'PDF・画像に表示する':'PDF・画像で非表示にする';return '<button type="button" class="listVisibilityButton" data-order-visibility="'+i+'" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(!hidden)+'" '+(r.name?'':'disabled')+'><svg viewBox="0 0 24 24" aria-hidden="true">'+(hidden?'<path d="M3 3l18 18M10 10a3 3 0 0 0 4 4M9 5a11 11 0 0 1 12 7 11 11 0 0 1-3 4M6 6a12 12 0 0 0-3 6 11 11 0 0 0 12 7"/>':'<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>')+'</svg></button>'}
function orderOutputRows(){return rows.filter(r=>used(r)&&r.orderOutputHidden!==true)}
function rowHTML(r,i){const u=safeURL(r.url),p=numeric(r.price);return '<tr data-i="'+i+'" class="'+(r.orderOutputHidden===true?'orderItemHidden':'')+'">'+(editing?'<td class="deleteCell"><button class="delete" data-delete="'+i+'" aria-label="'+(i+1)+'行目を削除" '+(used(r)?'':'disabled')+'>×</button></td>':'')+'<td><button class="dragHandle" data-drag="'+i+'" aria-label="'+(i+1)+'行目を長押しして並び替え" '+(used(r)?'':'disabled')+'><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5h10M5 10h10M5 15h10"/></svg></button></td><td class="rownum">'+(i+1)+'</td><td>'+pickButton(i,'company',r.company,true)+'</td><td>'+pickButton(i,'category',r.category,true)+'</td><td>'+'<div class="orderNameCell">'+pickButton(i,'name',r.name,true)+orderVisibility(r,i)+'</div></td><td><input data-k="days" inputmode="decimal" aria-label="日数" value="'+esc(r.days)+'"></td><td><input data-k="qty" inputmode="numeric" aria-label="数量" value="'+esc(r.qty)+'"></td><td><input data-k="price" inputmode="numeric" aria-label="単価" value="'+esc(p===null?'':r.price)+'" placeholder="'+esc(p===null?String(r.price||'未入力'):'')+'"></td><td>'+(u?'<a class="urlbtn" href="'+esc(u)+'" target="_blank" rel="noopener noreferrer" title="'+esc(r.url)+'">↗ 開く</a>':'<span class="muted">'+(r.url?'無効URL':'—')+'</span>')+'</td><td><input class="memoInput" type="text" data-k="memo" inputmode="text" aria-label="MEMO" placeholder="メモ" value="'+esc(r.memo??'')+'"></td></tr>'}
function renderRows(){if(drag)finishDrag(false);ensureRows();const scroll=$('orderTable').parentElement.scrollLeft;$('rows').innerHTML=rows.map(rowHTML).join('');$('orderTable').parentElement.scrollLeft=scroll;summarize()}
function addRow(d){const r=mk();if(d)Object.assign(r,{company:d.company,category:d.category,name:d.name,price:d.price,url:d.url});const i=rows.findIndex(x=>!used(x));if(i<0)rows.push(r);else rows[i]=r;renderRows();save();if(searchView)$('searchAdded').textContent='追加済み · '+rows.filter(x=>x.name).length+'点'}
function runSearch(){const q=$('query').value.trim();shown=50;$('searchAdded').textContent='＋ で追加';$('resultScroll').scrollTop=0;hits=q?catalog.filter(x=>x.key.includes(norm(q))):[];$('hits').textContent=q?hits.length.toLocaleString('ja-JP')+'件ヒット':'キーワードを入力';$('jump').hidden=!q;if(!q)setSearchView(false);$('resultCount').textContent=q?hits.length.toLocaleString('ja-JP')+'件':'';renderResults()}
function renderResults(){const q=$('query').value.trim();$('results').className=hits.length?'':'empty';$('results').innerHTML=hits.length?hits.slice(0,shown).map(d=>'<div class="result"><div class="info"><b>'+esc(d.name)+'</b><small>'+esc(d.company)+' / '+esc(d.category)+'</small></div><span class="cost">'+esc(amount(d.price))+'</span><button class="plus" data-add="'+d.id+'" aria-label="機材を追加">＋</button></div>').join(''):q?(snapshot?'該当する機材はありません。':'機材データを取得してください。'):'機材名などを検索してください。';$('more').hidden=shown>=hits.length}
const pickerLabels={company:'会社名',category:'カテゴリー',name:'機材名'};
function openPicker(i,k){
 const r=rows[i];if(!r||!['company','category','name'].includes(k))return;
 let options=[];
 if(k==='company')options=[...companyMap.keys()].map(v=>({v,label:v}));
 else if(k==='category')options=[...(companyMap.get(r.company)?.keys()||[])].map(v=>({v,label:v}));
 else options=(companyMap.get(r.company)?.get(r.category)||[]).map(d=>({v:d.id,label:d.name,detail:amount(d.price),record:{...d}}));
 picker={i,k,row:r,company:r.company,category:r.category,name:r.name,options,limit:100,filtered:options};
 $('pickerTitle').textContent=pickerLabels[k]+'を選択';
 $('pickerSearch').value=r[k]&&!options.some(o=>o.label===r[k])?r[k]:'';
 $('pickerSearch').placeholder='検索・手入力する'+pickerLabels[k];
 renderPicker();$('picker').showModal()
}
function manualName(value){
 const name=String(value??'').trim();
 return name&&name.length<=300&&!/[\u0000-\u001f\u007f]/.test(name)?name:''
}
function renderPicker(){
 if(!picker)return;const raw=$('pickerSearch').value,q=norm(raw);
 picker.filtered=picker.options.filter(x=>norm(x.label).includes(q));
 $('pickerList').innerHTML=picker.filtered.slice(0,picker.limit).map((o,i)=>'<button class="option" data-option="'+i+'">'+esc(o.label)+(o.detail?'<small>'+esc(o.detail)+'</small>':'')+'</button>').join('')||'<p class="empty">該当なし</p>';
 $('pickerMore').hidden=picker.filtered.length<=picker.limit;
 const box=$('pickerManual'),name=manualName(raw),label=pickerLabels[picker.k];box.hidden=false;
 $('pickerManualLabel').textContent='入力した'+label+'を使用';
 $('pickerManualName').textContent=name||(!raw.trim()?label+'を入力してください':label+'は改行なし・300文字以内で入力してください');
 $('pickerManualAdd').disabled=!name;
}
function currentPickerRow(){
 if(!picker)return null;const r=rows[picker.i];
 if(r!==picker.row||r.company!==picker.company||r.category!==picker.category||r.name!==picker.name){
  $('picker').close();picker=null;alert('機材行が変更されました。もう一度選択してください。');return null
 }
 return r
}
function finishPicker(){ $('picker').close();picker=null;renderRows();save() }
function selectManual(){
 if(!picker||!Object.hasOwn(pickerLabels,picker.k))return;
 const value=manualName($('pickerSearch').value);if(!value)return;
 const r=currentPickerRow();if(!r)return;
 const k=picker.k;
 // Apply the same dependent-field reset as catalog selection, without requiring catalog membership.
 if(r[k]!==value){
  if(k==='company')Object.assign(r,{company:value,category:'',name:'',price:'',url:''});
  else if(k==='category')Object.assign(r,{category:value,name:'',price:'',url:''});
  else Object.assign(r,{name:value,price:'',url:''})
 }
 finishPicker()
}
function selectOption(o){
 if(!o||!picker)return;const r=currentPickerRow();if(!r)return;const k=picker.k;
 if(k==='company'){if(r.company!==o.v)Object.assign(r,{company:o.v,category:'',name:'',price:'',url:''})}
 else if(k==='category'){if(r.category!==o.v)Object.assign(r,{category:o.v,name:'',price:'',url:''})}
 else {const d=o.record;if(!d||d.company!==r.company||d.category!==r.category)return;Object.assign(r,{company:d.company,category:d.category,name:d.name,price:d.price,url:d.url})}
 finishPicker()
}

function printOrder(){$('printView').innerHTML='<h1>機材オーダー '+esc(project)+'</h1><p>撮影日：'+esc(NoggyDates.label(orderShootRanges))+'</p>'+(orderTotalHidden?'':'<p>'+esc($('total').textContent)+'（税抜・数値単価分） '+esc($('unknown').textContent)+'</p>')+'<table><thead><tr>'+['会社名','カテゴリー','機材名','日数','数量','単価','URL','MEMO'].map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+orderOutputRows().filter(r=>r.name||r.memo).map(r=>'<tr>'+[r.company,r.category,r.name,r.days,r.qty,r.price,r.url,r.memo??''].map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';window.print()}

function moveRow(from,boundary){if(!Number.isInteger(from)||!Number.isInteger(boundary)||from<0||from>=rows.length||boundary<0||boundary>rows.length||boundary===from||boundary===from+1)return false;const [r]=rows.splice(from,1);rows.splice(boundary>from?boundary-1:boundary,0,r);return true}
function dropBoundary(y){const children=$('rows').children;let lo=0,hi=children.length;while(lo<hi){const mid=(lo+hi)>>1,rect=children[mid].getBoundingClientRect();if(y<rect.top+rect.height/2)hi=mid;else lo=mid+1}return lo}
function paintDrag(){if(!drag?.active)return;const content=$('content'),clip=content.getBoundingClientRect(),table=$('orderTable').parentElement.getBoundingClientRect(),children=$('rows').children;
 const y=Math.max(clip.top+1,Math.min(clip.bottom-1,drag.y));drag.boundary=dropBoundary(y);
 const target=children[Math.min(drag.boundary,children.length-1)];if(!target)return;
 const rect=target.getBoundingClientRect(),line=$('dropLine'),pos=drag.boundary===children.length?rect.bottom:rect.top;
 line.hidden=pos<clip.top-1||pos>clip.bottom+1;line.style.top=pos+'px';line.style.left=Math.max(table.left,clip.left)+'px';line.style.width=Math.max(0,Math.min(table.right,clip.right)-Math.max(table.left,clip.left))+'px';
 const label=$('dragLabel');label.textContent=(drag.from+1)+'行目 → '+(drag.boundary>drag.from?drag.boundary:drag.boundary+1)+'行目';label.style.top=Math.max(clip.top,Math.min(clip.bottom-30,drag.y-35))+'px';label.style.left=Math.max(clip.left+8,Math.min(clip.right-135,drag.x+12))+'px';
}
function dragFrame(){if(!drag?.active)return;const el=$('content'),r=el.getBoundingClientRect();let speed=0;if(drag.y<r.top+55)speed=-Math.min(18,Math.ceil((r.top+55-drag.y)/4));else if(drag.y>r.bottom-55)speed=Math.min(18,Math.ceil((drag.y-r.bottom+55)/4));if(speed)el.scrollTop+=speed;paintDrag();drag.raf=requestAnimationFrame(dragFrame)}
function finishDrag(commit){if(!drag)return;const d=drag;drag=null;clearTimeout(d.timer);if(d.raf)cancelAnimationFrame(d.raf);d.tr.classList.remove('dragging');$('dropLine').hidden=true;$('dragLabel').hidden=true;document.body.classList.remove('row-dragging');try{if(d.handle.hasPointerCapture(d.pointerId))d.handle.releasePointerCapture(d.pointerId)}catch{}if(commit&&d.active&&moveRow(d.from,d.boundary)){renderRows();save()}}
$('rows').addEventListener('pointerdown',e=>{const handle=e.target.closest('[data-drag]');if(!handle||handle.disabled||drag||e.button!==0)return;const from=+handle.dataset.drag;if(!used(rows[from]))return;e.preventDefault();setSearchView(false);$('query').blur();drag={handle,tr:handle.closest('tr'),from,boundary:from,pointerId:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,active:false};try{handle.setPointerCapture(e.pointerId)}catch{}drag.timer=setTimeout(()=>{if(!drag||drag.handle!==handle)return;drag.active=true;drag.tr.classList.add('dragging');document.body.classList.add('row-dragging');$('dragLabel').hidden=false;paintDrag();drag.raf=requestAnimationFrame(dragFrame)},350)});
$('rows').addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.pointerId)return;drag.x=e.clientX;drag.y=e.clientY;if(!drag.active&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>12){finishDrag(false);return}if(drag.active){e.preventDefault();paintDrag()}},{passive:false});
$('rows').addEventListener('pointerup',e=>{if(drag&&e.pointerId===drag.pointerId){if(drag.active){drag.x=e.clientX;drag.y=e.clientY;paintDrag()}finishDrag(true)}});
$('rows').addEventListener('pointercancel',e=>{if(drag&&e.pointerId===drag.pointerId)finishDrag(false)});
$('rows').addEventListener('lostpointercapture',e=>{if(drag&&e.pointerId===drag.pointerId)finishDrag(false)});
$('rows').addEventListener('contextmenu',e=>{if(e.target.closest('[data-drag]'))e.preventDefault()});
$('rows').addEventListener('keydown',e=>{const h=e.target.closest('[data-drag]');if(!h||h.disabled||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const i=+h.dataset.drag,b=e.key==='ArrowUp'?i-1:i+2;if(moveRow(i,b)){renderRows();save();$('rows').querySelector('[data-drag="'+(e.key==='ArrowUp'?i-1:i+1)+'"]')?.focus()}});
window.addEventListener('blur',()=>finishDrag(false));


function setEditing(next){editing=!!next;$('orderTable').classList.toggle('viewMode',!editing);$('orderTable').classList.toggle('editMode',editing);const table=$('orderTable'),cg=table.querySelector('colgroup'),head=table.tHead.rows[0];cg.querySelector('.del')?.remove();head.querySelector('.deleteCell')?.remove();if(editing){const col=document.createElement('col');col.className='del';cg.prepend(col);const th=document.createElement('th');th.className='deleteCell';th.setAttribute('aria-label','削除');head.prepend(th)}$('finishEdit').hidden=!editing;$('rowModeLabel').textContent=editing?'編集中':'空行自動追加';$('editRows').querySelector('span').textContent=editing?'編集を終了':'編集';renderRows()}
// Independent persistent action order for each page. Long-press to reorder without triggering an action.
const menuOrderKey='noggy-tools-action-order-v1';
const menuDefaults={invoice:["menuInvNew","menuInvSave","menuInvTransfer","menuInvPDF","menuInvImage","menuInvHistory","menuInvReset"],labor:["menuLaborNew","menuLaborSave","menuLaborHistory","menuLaborMaster","menuLaborPDF","menuLaborImage","menuLaborReset"],expense:["menuExpenseAdd","menuExpenseSales","menuExpenseCosts","menuExpenseAdvances","menuExpenseSummary","menuExpensePDF","menuExpenseReset"],update:["menuUpdateCompany","menuUpdateAll","menuUpdateDup","menuUpdatePrice","menuUpdateConnection","menuUpdateStatus"],order:['orderHistNew','orderHistSave','orderHistHistory','editRows','transferList','print','saveImage','resetOrder'],list:['listHistNew','listHistSave','listHistHistory','listImage','listPdf','resetList']};
function normalizeMenuOrder(saved,defaults){const known=new Set(defaults),out=[];for(const id of Array.isArray(saved)?saved:[])if(known.has(id)&&!out.includes(id))out.push(id);for(const id of defaults)if(!out.includes(id))out.push(id);return out}
let storedMenuOrder={};try{storedMenuOrder=JSON.parse(localStorage.getItem(menuOrderKey)||'{}')||{}}catch{}
const menuOrder=Object.fromEntries(Object.keys(menuDefaults).map(k=>[k,normalizeMenuOrder(k==="expense"&&(!Array.isArray(storedMenuOrder[k])||storedMenuOrder[k].includes("menuExpenseMaster")||storedMenuOrder[k].includes("menuExpenseReceipts"))?null:storedMenuOrder[k],menuDefaults[k])]));
function saveMenuOrder(){try{localStorage.setItem(menuOrderKey,JSON.stringify(menuOrder))}catch{}}
function bindMenuOrder(kind,group){
 for(const id of menuOrder[kind])group.appendChild($(id));
 let pending=null,suppressUntil=0;
 function commit(){menuOrder[kind]=Array.from(group.children).filter(el=>el.classList.contains('menuItem')).map(el=>el.id);saveMenuOrder()}
 function stop(e,cancel=false){const d=pending;if(!d||e&&e.pointerId!==d.id)return;pending=null;clearTimeout(d.timer);if(d.active){d.item.classList.remove('menuReordering');group.classList.remove('menuSorting');if(cancel){for(const id of menuOrder[kind])group.appendChild($(id))}else commit();suppressUntil=Date.now()+500;try{if(group.hasPointerCapture(d.id))group.releasePointerCapture(d.id)}catch{}}else if(d.moved)suppressUntil=Date.now()+500}
 group.addEventListener('pointerdown',e=>{const item=e.target.closest('.menuItem');if(!item||item.parentElement!==group||e.button!==0||pending)return;const d={item,id:e.pointerId,x:e.clientX,y:e.clientY,active:false,moved:false,timer:null};pending=d;d.timer=setTimeout(()=>{if(pending!==d||!$('sideMenu').open)return;d.active=true;item.classList.add('menuReordering');group.classList.add('menuSorting');try{group.setPointerCapture(d.id)}catch{}},350)});
 group.addEventListener('pointermove',e=>{const d=pending;if(!d||e.pointerId!==d.id)return;if(!d.active){if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>9){d.moved=true;clearTimeout(d.timer)}return}e.preventDefault();const others=Array.from(group.children).filter(el=>el!==d.item&&el.classList.contains('menuItem'));const before=others.find(el=>e.clientY<el.getBoundingClientRect().top+el.getBoundingClientRect().height/2)||null;if(before!==d.item.nextElementSibling)group.insertBefore(d.item,before)});
 group.addEventListener('pointerup',e=>stop(e));group.addEventListener('pointercancel',e=>stop(e,true));group.addEventListener('lostpointercapture',e=>{if(e.target===group)stop(e,true)});
 group.addEventListener('pointerleave',e=>{if(pending&&!pending.active&&e.pointerId===pending.id){pending.moved=true;stop(e,true)}});
 group.addEventListener('click',e=>{if(pending?.active||Date.now()<suppressUntil){e.preventDefault();e.stopImmediatePropagation();suppressUntil=0}},true);
 group.addEventListener('contextmenu',e=>{if(e.target.closest('.menuItem'))e.preventDefault()});
 group.addEventListener('keydown',e=>{const item=e.target.closest('.menuItem');if(!item||!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;const target=e.key==='ArrowUp'?item.previousElementSibling:item.nextElementSibling;if(!target)return;e.preventDefault();if(e.key==='ArrowUp')group.insertBefore(item,target);else group.insertBefore(item,target.nextElementSibling);commit();item.focus()});
 $('sideMenu').addEventListener('close',()=>stop(null,true));
}
bindMenuOrder('order',$('orderMenuActions'));bindMenuOrder('list',$('listMenuActions'));bindMenuOrder('invoice',$('invoiceMenuActions'));bindMenuOrder('labor',$('laborMenuActions'));bindMenuOrder('expense',$('expenseMenuActions'));bindMenuOrder('update',$('updateMenuActions'));
const actionPairs=[["order","menuToggle"],["list","listMenuToggle"],["invoice","invoiceMenuToggle"],["labor","laborMenuToggle"],["expense","expenseMenuToggle"],["update","updateMenuToggle"]],actionGroups=[["order","orderMenuActions","オーダー"],["list","listMenuActions","リスト"],["invoice","invoiceMenuActions","請求書作成"],["labor","laborMenuActions","人件費計算"],["expense","expenseMenuActions","経費管理"],["update","updateMenuActions","機材更新"]];const actionPosition=Object.fromEntries(actionPairs.map(([k])=>[k,{x:1,y:.5}]));function activeActionKind(){const n=Number(document.querySelector('nav button.active')?.dataset.tab||0);return n===0?(NoggyList.active()?'list':'order'):['','invoice','labor','expense','update'][n]}
try{const saved=JSON.parse(localStorage.getItem('noggy-action-position')||'{}');for(const [k] of actionPairs)if(Number.isFinite(saved[k]?.x)&&Number.isFinite(saved[k]?.y))actionPosition[k]=saved[k]}catch{}
const actionClamp=(v)=>Math.max(0,Math.min(1,v));
function actionBounds(){const vv=window.visualViewport;const r=$(activeActionKind()==='invoice'?'invoice':activeActionKind()==='labor'?'labor':activeActionKind()==='expense'?'placeholder':activeActionKind()==='update'?'remoteUpdatePage':'equipment').getBoundingClientRect(),nav=document.querySelector('nav').getBoundingClientRect();const left=Math.max(0,vv?.offsetLeft||0)+8,top=Math.max(r.top,vv?.offsetTop||0)+8,right=Math.min(window.innerWidth,(vv?.offsetLeft||0)+(vv?.width||window.innerWidth))-8,bottom=Math.min(nav.top,(vv?.offsetTop||0)+(vv?.height||window.innerHeight))-8;return {left,top,right,bottom}}
function layoutAction(){const b=actionBounds();for(const [k,id] of actionPairs){const el=$(id),p=actionPosition[k];el.style.left=b.left+Math.max(0,b.right-b.left-32)*actionClamp(p.x)+'px';el.style.top=b.top+Math.max(0,b.bottom-b.top-60)*actionClamp(p.y)+'px'}if($('sideMenu').open)positionActionMenu()}
function positionActionMenu(){const d=$('sideMenu'),pair=actionPairs.find(([k])=>k===activeActionKind());if(!pair){d.close();return}const el=$(pair[1]),r=el.getBoundingClientRect(),b=actionBounds(),w=d.offsetWidth,h=d.offsetHeight;const left=r.left-w-8>=b.left?r.left-w-8:Math.min(b.right-w,r.right+8);d.style.left=Math.max(b.left,left)+'px';d.style.top=Math.max(b.top,Math.min(b.bottom-h,r.top+r.height/2-h/2))+'px'}
function openActionMenu(kind){const d=$('sideMenu');if(d.open){d.close();return}setSearchView(false);if(document.activeElement instanceof HTMLElement)document.activeElement.blur();for(const [k,id,title] of actionGroups){$(id).hidden=k!==kind;if(k===kind)$('sideMenuTitle').textContent=title}d.show();positionActionMenu();$(actionPairs.find(([k])=>k===kind)[1]).setAttribute('aria-expanded','true')}
for(const [k,id] of actionPairs){const el=$(id);let drag=null,suppress=false;el.onclick=()=>{if(suppress){suppress=false;return}openActionMenu(k)};el.addEventListener('pointerdown',e=>{if(e.button!==0)return;const r=el.getBoundingClientRect();drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};el.setPointerCapture(e.pointerId)});el.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)<6)return;drag.moved=true;e.preventDefault();const b=actionBounds();actionPosition[k]={x:actionClamp((drag.left+dx-b.left)/Math.max(1,b.right-b.left-32)),y:actionClamp((drag.top+dy-b.top)/Math.max(1,b.bottom-b.top-60))};layoutAction()});for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,e=>{if(!drag||drag.id!==e.pointerId)return;if(drag.moved){suppress=true;setTimeout(()=>suppress=false,350);try{localStorage.setItem('noggy-action-position',JSON.stringify(actionPosition))}catch{}}drag=null});}
$('menuInvTransfer').onclick=()=>{$('sideMenu').close();NoggyInvoice.transferSale()};
for(const [id,target] of [["menuInvNew","invNew"],["menuInvSave","invSave"],["menuInvPDF","invPDF"],["menuInvImage","invImage"],["menuInvHistory","invHistory"],["menuLaborNew","laborNew"],["menuLaborSave","laborSave"],["menuLaborHistory","laborHistory"],["menuLaborMaster","laborMaster"],["menuLaborPDF","laborPDF"],["menuLaborImage","laborImage"],["menuUpdateCompany","ruCompanyUpdate"],["menuUpdateAll","ruAll"],["menuUpdateDup","ruDuplicates"],["menuUpdatePrice","ruPrices"]]){$(id).onclick=()=>{$('sideMenu').close();if(target==='invHistory'){NoggyInvoice.openHistory();return}const el=$(target);if(el)el.click()}} 

const equipmentHistoryKey='equipment-history-v1';
let equipmentHistoryBusy=false,equipmentHistoryNoticeTimer=null;
function equipmentNotice(text,error=false){const el=$('equipHistoryNotice');clearTimeout(equipmentHistoryNoticeTimer);el.textContent=text;el.classList.toggle('error',error);el.hidden=false;if(!error)equipmentHistoryNoticeTimer=setTimeout(()=>el.hidden=true,4000)}
function equipmentSnapshot(){return {id:equipmentHistoryId,order:draftSnapshot(),list:NoggyList.historySnapshot(),view:NoggyList.active()?'list':'order'}}
function equipmentHasData(s){return !!(s.order.project||s.order.shootRanges?.some(r=>r.start||r.end)||s.order.entries.length||s.list.items.length||s.list.meta?.project||s.list.meta?.production||s.list.meta?.remarks||s.list.meta?.startDate||s.list.meta?.shootRanges?.some(r=>r.start||r.end)||s.list.meta?.returnDate)}
function equipmentName(s){return s.list.meta?.project||s.order.project||'案件名未入力'}
function equipmentHistoryRecord(history,snapshot,makeId=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),now=new Date().toISOString()){const records=Array.isArray(history)?history.slice():[];const record=JSON.parse(JSON.stringify(snapshot));record.id=record.id||makeId();record.order.historyId=record.id;record.savedAt=now;const i=records.findIndex(r=>r.id===record.id);if(i>=0)records.splice(i,1);records.unshift(record);return {records,record}}
async function readEquipmentHistory(){const v=await get(equipmentHistoryKey);if(v===undefined||v===null)return [];if(!Array.isArray(v))throw Error('履歴形式が不正です');return v}
function equipHistoryControls(disabled){for(const id of ['equipNew','equipSave','equipHistory','orderHistNew','orderHistSave','orderHistHistory','listHistNew','listHistSave','listHistHistory'])$(id).disabled=disabled}
async function withEquipmentHistory(fn){if(equipmentHistoryBusy)return;if(!hydrated){equipmentNotice('端末データの読み込みが完了していません。',true);return}equipmentHistoryBusy=true;equipHistoryControls(true);try{await fn()}catch(e){equipmentNotice('処理できませんでした。'+(e?.name==='QuotaExceededError'?'端末の保存容量が不足しています。':e?.message||'端末の保存設定を確認してください。'),true)}finally{equipmentHistoryBusy=false;equipHistoryControls(false)}}
async function saveEquipmentHistory(){return withEquipmentHistory(async()=>{const snap=equipmentSnapshot(),old=await readEquipmentHistory(),next=equipmentHistoryRecord(old,snap);await put(equipmentHistoryKey,next.records);const check=await readEquipmentHistory();if(!check.some(r=>r.id===next.record.id&&r.savedAt===next.record.savedAt))throw Error('履歴の保存を確認できません');equipmentHistoryId=next.record.id;save();await saveQueue;equipmentNotice('履歴に保存しました（'+check.length+'件）')})}
function applyEquipmentSnapshot(s){clearTimeout(searchTimer);setSearchView(false);$('query').value='';runSearch();if(drag)finishDrag(false);equipmentHistoryId=s?.id||'';rows=[];project=s?.order?.project||'';orderShootRanges=NoggyDates.raw(s?.order?.shootRanges);mountOrderDates();for(const e of s?.order?.entries||[]){if(Number.isSafeInteger(e.i)&&e.i>=0&&e.row){while(rows.length<=e.i)rows.push(mk());rows[e.i]={...mk(),...e.row}}}$('project').value=project;if(editing)setEditing(false);else renderRows();$('content').scrollTop=0;$('orderTable').parentElement.scrollLeft=0;NoggyList.restoreHistory(s?.list);$(s?.view==='list'?'listTab':'orderTab').click();save()}
async function newEquipmentHistory(){return withEquipmentHistory(async()=>{if(equipmentHasData(equipmentSnapshot())&&!confirm('新しい案件を作成しますか？未保存の入力内容は置き換わります。オーダーとリストを初期化します。'))return;await saveQueue;await NoggyList.flush();applyEquipmentSnapshot(null);await saveQueue;await NoggyList.flush();equipmentNotice('新しい案件を作成しました')})}
async function renderEquipmentHistory(){const records=await readEquipmentHistory(),box=$('equipHistoryRows');box.replaceChildren();if(!records.length){const p=document.createElement('p');p.className='equipHistoryEmpty';p.textContent='履歴はありません。';box.append(p);return}for(const r of records){const card=document.createElement('article');card.className='equipHistoryRow';const open=document.createElement('button');open.type='button';open.className='equipHistoryOpen';open.dataset.equipHistoryId=r.id;for(const [tag,value] of [['strong',equipmentName(r)],['span',r.list.meta?.production||''],['span','オーダー '+r.order.entries.length+'点 ／ リスト '+r.list.items.length+'点'],['span','保存日時：'+new Date(r.savedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})]]){if(!value)continue;const el=document.createElement(tag);el.textContent=value;open.append(el)}const del=document.createElement('button');del.type='button';del.className='quiet equipHistoryDelete';del.dataset.equipDeleteId=r.id;del.textContent='削除';card.append(open,del);box.append(card)}}
async function openEquipmentHistory(){return withEquipmentHistory(async()=>{await renderEquipmentHistory();const dialog=$('equipHistoryDialog');if(!dialog.open)dialog.showModal()})}
$('closeEquipHistory').onclick=()=>$('equipHistoryDialog').close();
$('equipHistoryRows').onclick=e=>{const button=e.target.closest('button');if(!button)return;const id=button.dataset.equipHistoryId||button.dataset.equipDeleteId;if(!id)return;withEquipmentHistory(async()=>{const history=await readEquipmentHistory();const record=history.find(x=>x.id===id);if(!record)return;if(button.dataset.equipDeleteId){if(!confirm('この案件を履歴から削除しますか？'))return;await put(equipmentHistoryKey,history.filter(x=>x.id!==id));await renderEquipmentHistory();return}if(equipmentHasData(equipmentSnapshot())&&!confirm('履歴を開きますか？現在の未保存の入力内容は置き換わります。'))return;await saveQueue;await NoggyList.flush();$('equipHistoryDialog').close();applyEquipmentSnapshot(record);await saveQueue;await NoggyList.flush();equipmentNotice('履歴を開きました')})};
for(const [id,tab] of [['menuExpenseSales','sales'],['menuExpenseCosts','expenses'],['menuExpenseAdvances','advances'],['menuExpenseSummary','summary']])$(id).onclick=()=>{$('sideMenu').close();document.querySelector('#placeholder [data-acct-tab="'+tab+'"]')?.click()};
$('menuExpenseAdd').onclick=()=>{$('sideMenu').close();const add=$('acctAdd');if(add&&!add.hidden&&!add.disabled)add.click()};
$('menuExpensePDF').onclick=()=>{$('sideMenu').close();NoggyExpense.exportPDF()};
$('menuExpenseReset').onclick=()=>{$('sideMenu').close();NoggyExpense.resetView()};
$('menuInvReset').onclick=()=>{$('sideMenu').close();NoggyInvoice.resetDraft()};
$('menuLaborReset').onclick=()=>{$('sideMenu').close();NoggyLabor.resetDraft()};
$('menuUpdateConnection').onclick=()=>{$('sideMenu').close();$('ruConnectionPanel').open=true;$('ruConnectionPanel').scrollIntoView({block:'start',behavior:'smooth'})};
$('menuUpdateStatus').onclick=()=>{$('sideMenu').close();$('ruJobCard').scrollIntoView({block:'start',behavior:'smooth'})};
for(const [suffix,fn] of [['New',newEquipmentHistory],['Save',saveEquipmentHistory],['History',openEquipmentHistory]]){$('equip'+suffix).onclick=fn;for(const k of ['order','list'])$(k+'Hist'+suffix).onclick=()=>{$('sideMenu').close();fn()}}

$('closeMenu').onclick=()=>$('sideMenu').close();
$('sideMenu').onclose=()=>{for(const [,id] of actionPairs)$(id).setAttribute('aria-expanded','false')};
document.addEventListener('pointerdown',e=>{if($('sideMenu').open&&!e.target.closest('#sideMenu,.localMenuToggle'))$('sideMenu').close()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('sideMenu').open)$('sideMenu').close()});
window.addEventListener('resize',layoutAction);window.visualViewport?.addEventListener('resize',layoutAction);window.visualViewport?.addEventListener('scroll',layoutAction);
document.querySelectorAll('nav button,#orderTab,#listTab').forEach(el=>el.addEventListener('click',()=>setTimeout(()=>{if($('sideMenu').open)$('sideMenu').close();layoutAction()},0)));
requestAnimationFrame(layoutAction);
$('editRows').onclick=()=>{$('sideMenu').close();setEditing(!editing)};
$('finishEdit').onclick=()=>setEditing(false);
$('resetOrder').onclick=()=>{if(!confirm('オーダーの案件名・撮影日・機材・メモをリセットしますか？\nリストと機材DBは保持されます。'))return;$('sideMenu').close();clearTimeout(searchTimer);setSearchView(false);$('query').value='';runSearch();if(drag)finishDrag(false);rows=[];project='';orderShootRanges=[];mountOrderDates();$('project').value='';if(editing)setEditing(false);else renderRows();$('content').scrollTop=0;$('orderTable').parentElement.scrollLeft=0;save()};

window.NoggyLabor.init();
window.NoggyExpense.init();
window.NoggyPreview.init({labor:()=>NoggyLabor.previewData(),order:()=>({project,shootRanges:NoggyDates.raw(orderShootRanges),rows:orderOutputRows().map(r=>({...r})),total:orderTotalHidden?null:$('total').textContent,unknown:orderTotalHidden?'':$('unknown').textContent}),list:()=>NoggyList.previewData(),invoice:()=>NoggyInvoice.previewData()});
NoggyList.init({getRows:()=>rows.filter(r=>r.name).map(r=>({...r})),getProject:()=>project,getShootRanges:()=>NoggyDates.raw(orderShootRanges),save:value=>put('equipment-list',value),closeSearch:()=>{setSearchView(false);$('query').blur()},endEditing:()=>{if(editing)setEditing(false)}});
$('content').addEventListener('scroll',()=>{const el=$('content');if(!$('equipment').hidden&&!$('content').hidden&&el.clientHeight>0&&el.scrollHeight-el.scrollTop-el.clientHeight<350)appendBlankRows()},{passive:true});$('update').onclick=updateDB;$('reloadApp').onclick=reloadApplication;$('query').oninput=()=>{clearTimeout(searchTimer);setSearchView(!!$('query').value.trim());searchTimer=setTimeout(runSearch,90)};$('query').onfocus=()=>{if($('query').value.trim())setSearchView(true)};$('closeResults').onclick=()=>{setSearchView(false);$('query').blur()};document.addEventListener('pointerdown',e=>{if(searchView&&!e.target.closest('.sticky'))setSearchView(false)});document.addEventListener('keydown',e=>{if(e.key==='Escape'&&searchView){setSearchView(false);$('query').blur()}});window.visualViewport?.addEventListener('resize',fitResults);window.visualViewport?.addEventListener('scroll',fitResults);window.addEventListener('resize',fitResults);$('clear').onclick=()=>{$('query').value='';setSearchView(false);runSearch()};$('jump').onclick=()=>{setSearchView(!searchView);if(!searchView)$('query').blur()};$('more').onclick=()=>{shown+=50;renderResults()};$('results').onclick=e=>{const b=e.target.closest('[data-add]');if(b&&catalog[+b.dataset.add]){addRow(catalog[+b.dataset.add]);b.classList.add('added');b.textContent='✓';setTimeout(()=>{if(b.isConnected){b.classList.remove('added');b.textContent='＋'}},650)}};$('rows').onclick=e=>{const v=e.target.closest('[data-order-visibility]');if(v){const r=rows[+v.dataset.orderVisibility];if(!r?.name)return;r.orderOutputHidden=r.orderOutputHidden!==true;renderRows();save();return}const b=e.target.closest('[data-pick],[data-delete]');if(!b)return;if(b.dataset.pick)openPicker(+b.dataset.i,b.dataset.pick);else{if(!editing||b.disabled)return;const i=+b.dataset.delete;if(!used(rows[i]))return;rows.splice(i,1);renderRows();save()}};$('rows').oninput=e=>{const k=e.target.dataset.k;if(!k)return;const r=rows[+e.target.closest('tr').dataset.i];let v=e.target.value;if(k!=='memo'){v=v.normalize('NFKC').replace(k==='days'?/[^0-9.]/g:/[^0-9]/g,'');if(k==='days')v=v.replace(/(\..*)\./g,'$1');e.target.value=v}r[k]=v;const tr=e.target.closest('tr');tr.querySelector('[data-drag]').disabled=!used(r);const del=tr.querySelector('[data-delete]');if(del)del.disabled=!editing||!used(r);summarize();save()};$('project').oninput=e=>{project=e.target.value;save()};$('pickerSearch').oninput=()=>{if(!picker)return;picker.limit=100;renderPicker()};$('pickerMore').onclick=()=>{if(!picker)return;picker.limit+=100;renderPicker()};$('pickerManualAdd').onclick=selectManual;$('pickerList').onclick=e=>{const b=e.target.closest('[data-option]');if(b&&picker)selectOption(picker.filtered[+b.dataset.option])};$('closePicker').onclick=()=>$('picker').close();$('picker').onclose=()=>{picker=null};function exportOrder(kind){$('sideMenu').close();if(!NoggyDates.valid(orderShootRanges)){alert('撮影日の開始日・終了日を確認してください。');return}NoggyExport.open(kind,project,orderOutputRows().map(r=>({...r})),orderTotalHidden?null:$('total').textContent,orderTotalHidden?'':$('unknown').textContent,orderShootRanges)}$('print').onclick=()=>exportOrder('pdf');$('saveImage').onclick=()=>exportOrder('png');document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{const n=+b.dataset.tab;if(n!==0){setSearchView(false);if(drag)finishDrag(false);if(editing)setEditing(false)}document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));$('equipment').hidden=n!==0;$('invoice').hidden=n!==1;$('labor').hidden=n!==2;$('placeholder').hidden=n!==3;if($('remoteUpdatePage'))$('remoteUpdatePage').hidden=n!==4;$('placeholderTitle').textContent=['','請求書作成','人件費計算','経費管理','機材更新'][n];$('update').hidden=n!==0;$('menuToggle').hidden=n!==0||NoggyList.active();$('listMenuToggle').hidden=n!==0||!NoggyList.active();$('invoiceMenuToggle').hidden=n!==1;$('laborMenuToggle').hidden=n!==2;$('expenseMenuToggle').hidden=n!==3;$('updateMenuToggle').hidden=n!==4});window.addEventListener('online',net);window.addEventListener('offline',net);
window.NoggySyncStorage={
 ready:()=>startupDone&&hydrated&&!updating&&!reloading&&!drag&&!editing&&!equipmentHistoryBusy&&NoggyList.syncIdle(),
 read:get,write:put,
 removeDocument:async d=>{if(d.storage==='local'){localStorage.removeItem(d.key);return}const db=await openDB();return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(d.key);tx.oncomplete=()=>res();tx.onerror=tx.onabort=()=>rej(tx.error||Error('復元失敗'))})},
 listBackupKeys:async()=>{const db=await openDB();return new Promise((res,rej)=>{const r=db.transaction(STORE).objectStore(STORE).getAllKeys();r.onsuccess=()=>res(r.result.filter(k=>typeof k==='string'&&k.startsWith('noggy-sync-backup-')));r.onerror=()=>rej(r.error)})},
 flush:async()=>{await saveQueue;await NoggyList.flush()},
 preserveView:()=>{sessionStorage.setItem('noggy-tools-reload-view',JSON.stringify({tab:document.querySelector('nav button.active')?.dataset.tab||'0',list:NoggyList.active()}))},
 draftSnapshot,listSnapshot:()=>NoggyList.historySnapshot()
};
(async()=>{try{localStorage.removeItem('noggy-tools-v1');localStorage.removeItem('noggy-tools-v2-settings')}catch{};if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>message('オフライン起動の準備に失敗しました。再読み込みしてください。',true))}try{const [s,d,l]=await Promise.all([get('catalog'),get('draft'),get('equipment-list')]);NoggyList.restore(l);snapshot=s||null;if(d){if(Array.isArray(d.entries)){for(const e of d.entries){if(Number.isSafeInteger(e.i)&&e.i>=0&&e.row){while(rows.length<=e.i)rows.push(mk());rows[e.i]={...mk(),...e.row}}}}else if(Array.isArray(d.rows)){rows=d.rows.map(r=>({...mk(),...r}));rows.length=lastUsed()+1}project=d.project||'';orderShootRanges=NoggyDates.raw(d.shootRanges);equipmentHistoryId=typeof d.historyId==='string'?d.historyId:''}ensureRows();$('project').value=project;mountOrderDates();if(snapshot)buildIndex(snapshot);else $('dbinfo').textContent='機材DB未取得';renderRows();hydrated=true;restoreReloadView();window.NoggyMaintenance?.resume();net();if(!snapshot)await updateDB();}catch(e){mountOrderDates();ensureRows();renderRows();net();message('端末DBを開けません：'+e.message,true)}finally{startupDone=true;net()}})();
