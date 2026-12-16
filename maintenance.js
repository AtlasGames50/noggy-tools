'use strict';
window.NoggyMaintenance=(()=>{
 const el=id=>document.getElementById(id),api=()=>window.NoggyMaintenanceAPI;
 const make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 const button=(text,cls,fn)=>{const b=make('button',cls,text);b.type='button';b.onclick=fn;return b};
 const fmt=v=>typeof v==='number'?'¥'+v.toLocaleString('ja-JP'):String(v??'未登録');
 const names={duplicates:'重複機材の整理',prices:'価格調査'};
 const REVIEW_KEY='noggy-maintenance-review-v99',REVIEW_TTL=12*60*60*1000;
 let viewer=null,resumeScroll=null,expectedReport='',resumePending=false;
 function connectionOrigin(){try{return localStorage.getItem('noggy-tools-remote-update-origin')||''}catch{return ''}}
 function validReview(v){return v&&v.origin===connectionOrigin()&&v.origin&&Number.isFinite(v.time)&&Date.now()-v.time<REVIEW_TTL&&v.time<=Date.now()+60000&&['duplicates','prices'].includes(v.mode)&&/^[a-f0-9]{24}$/.test(v.jobId)&&Number.isSafeInteger(v.page)&&v.page>=0&&v.page<100000&&['items','unknown'].includes(v.view)&&typeof v.reportId==='string'&&v.reportId&&Array.isArray(v.choices)&&v.choices.length<=300}
 function readReview(){for(const storage of [()=>sessionStorage,()=>localStorage])try{const v=JSON.parse(storage().getItem(REVIEW_KEY)||'null');if(validReview(v))return v}catch{}return null}
 function clearReview(){for(const storage of [()=>sessionStorage,()=>localStorage])try{storage().removeItem(REVIEW_KEY)}catch{}}
 function saveReview(){
  if(!dialog?.open||!report?.report_id||!['duplicates','prices'].includes(report.kind)||!jobId||fetching)return;
  const v={origin:connectionOrigin(),time:Date.now(),mode,jobId,page,view,reportId:report.report_id,scope:el('maintScope')?.value||'all',choices:[...selection.values()],scroll:dialog.scrollTop};
  if(!validReview(v))return;for(const storage of [()=>sessionStorage,()=>localStorage])try{storage().setItem(REVIEW_KEY,JSON.stringify(v))}catch{}
 }
 function showUpdatePage(){const tab=document.querySelector('nav button[data-tab="4"]');if(tab&&!tab.classList.contains('active'))tab.click()}
 function resume(){
  if(dialog?.open){showUpdatePage();return}
  const saved=readReview();if(!saved)return;
  showUpdatePage();const s=state();if(!s.connected||!s.supported)return;
  open(saved.mode,saved)
 }
 let dialog=null,mode='duplicates',jobId='',page=0,view='items',report=null,selection=new Map(),fetching=false,starting=false,timer=null,seq=0;
 function state(){return api()?.state()||{supported:false,connected:false,companies:{}}}
 function refresh(){
  const s=state(),note=el('ruMaintenanceNote');if(!note)return;
  note.textContent=!s.connected?'Mac接続後に利用できます':!s.supported?'Mac側のv8.2追加設定が必要です':s.busy?'実行中の処理が終了してから開始できます':'会社別・全社を調査し、選択した内容だけ反映';
  for(const id of ['ruDuplicates','ruPrices'])el(id).disabled=!s.connected||!s.supported;
  if(!dialog?.open&&s.connected&&s.supported&&!resumePending&&readReview()){resumePending=true;queueMicrotask(()=>{resumePending=false;if(!dialog?.open)resume()})}
  if(dialog?.open){el('maintStart').disabled=starting||fetching||s.busy||!s.supported||!s.connected;updateApply()}
 }
 function close(){clearReview();closeViewer();clearTimeout(timer);seq++;if(dialog?.open)dialog.close();dialog=null;fetching=false;starting=false;resumeScroll=null;expectedReport=''}
 function open(kind,saved=null){
  if(dialog?.open)close();if(!saved)clearReview();mode=kind;jobId=saved?.jobId||'';report=null;page=saved?.page||0;view=saved?.view||'items';selection.clear();expectedReport=saved?.reportId||'';resumeScroll=saved?Math.max(0,Number(saved.scroll)||0):null;seq++;
  if(saved)for(const choice of saved.choices)if(choice&&typeof choice.id==='string'&&choice.id.length<=160&&(choice.keep===undefined||Number.isSafeInteger(choice.keep)))selection.set(choice.id,choice);
  showUpdatePage();
  dialog=make('dialog','maintDialog');dialog.id='maintenanceDialog';dialog.setAttribute('aria-label',names[kind]);
  const head=make('div','maintHead'),title=make('h2','',names[kind]);head.append(title,button('閉じる','quiet',close));
  const filters=make('div','maintFilters'),label=make('label','','調査対象'),select=make('select');select.id='maintScope';const all=make('option','','全社');all.value='all';select.append(all);
  for(const [k,v] of Object.entries(state().companies)){const o=make('option','',v);o.value=k;select.append(o)}
  const current=el('ruCompany')?.value;if(current&&Object.hasOwn(state().companies,current))select.value=current;if(saved&&[...select.options].some(o=>o.value===saved.scope))select.value=saved.scope;
  label.append(select);const start=button(kind==='duplicates'?'重複を調査':'価格を調査','primary',startScan);start.id='maintStart';filters.append(label,start);
  const status=make('p','muted');status.id='maintStatus';status.setAttribute('role','status');const summary=make('div','maintSummary');summary.id='maintSummary';
  const list=make('div','maintList');list.id='maintList';const nav=make('div','maintPager');nav.id='maintPager';const footer=make('div','maintFooter');const selected=make('span','','選択 0件');selected.id='maintSelected';const apply=button('選択内容をDBに反映','primary',applySelected);apply.id='maintApply';footer.append(selected,apply);
  dialog.append(head,filters,status,summary,list,nav,footer);document.body.append(dialog);
  const currentDialog=dialog;dialog.addEventListener('close',()=>{currentDialog.remove();if(dialog===currentDialog)close()},{once:true});dialog.showModal();refresh();
  if(saved){msg('前回の調査結果を復元中…');load()}else{const j=state().job;if(j&&['maintenance_'+kind,'maintenance_apply'].includes(j.action)&&j.id){jobId=j.id;load()}}
 }
 function msg(s){if(dialog?.open)el('maintStatus').textContent=s}
 function clear(){for(const id of ['maintSummary','maintList','maintPager'])el(id)?.replaceChildren()}
 async function startScan(){
  if(starting||state().busy)return;const scope=el('maintScope').value;
  if(mode==='prices'&&!confirm('公式サイトの取得データと登録価格を照合します。調査では機材一覧を変更しません。開始しますか？'))return;
  clearReview();expectedReport='';resumeScroll=null;const version=++seq;starting=true;selection.clear();report=null;page=0;view='items';clear();msg('Macで調査を開始しています…');refresh();
  try{const r=await api().start({kind:mode,company:scope});if(version!==seq)return;jobId=r.id;load()}catch(e){if(version===seq)msg(e.message+'。実行状況を確認してください。')}finally{if(version===seq){starting=false;refresh()}}
 }
 function showMetrics(r){
  const root=el('maintSummary');root.replaceChildren();
  const data=r.kind==='duplicates'?[['対象機材',r.counts.rows],['重複候補',r.counts.groups],['保護対象',r.counts.protected]]:[['一致',r.counts.same],['価格差',r.counts.different],['未確認',r.counts.unknown]];
  for(const [name,count] of data){const card=make('div','maintMetric');card.append(make('small','',name),make('strong','',Number(count).toLocaleString('ja-JP')));root.append(card)}
  if(r.kind==='prices'){const tabs=make('div','maintViewTabs');for(const [v,n] of [['items','価格差あり'],['unknown','未確認']]){const b=button(n,view===v?'primary':'quiet',()=>{view=v;page=0;load()});tabs.append(b)}root.append(tabs)}
 }
 function closeViewer(){if(viewer?.open)viewer.close()}
 function productURL(url){try{const u=new URL(url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.origin===location.origin)return null;return u}catch{return null}}
 function openProduct(u,trigger){
  if(viewer?.open||!dialog?.open)return;
  saveReview();const parent=dialog,scroll=parent.scrollTop;
  const d=make('dialog','maintProductViewer');d.setAttribute('aria-label','商品ページ');
  const head=make('div','maintProductHead'),heading=make('div','maintProductHeading');heading.append(make('strong','','商品ページ'),make('small','muted',u.hostname));const close=button('×','quiet maintProductClose',()=>d.close());close.setAttribute('aria-label','商品ページを閉じて一覧に戻る');head.append(heading,close);
  const notice=make('p','maintProductNotice','表示されない場合は、下の「外部ブラウザで開く」を使用してください。');
  const frame=make('iframe','maintProductFrame');frame.title='公式商品ページ';frame.setAttribute('sandbox','allow-scripts allow-forms');frame.referrerPolicy='no-referrer';
  const foot=make('div','maintProductFoot'),back=button('一覧に戻る','primary',()=>d.close()),external=make('a','quiet maintProductExternal','外部ブラウザで開く');external.href=u.href;external.target='_blank';external.rel='noopener noreferrer';external.referrerPolicy='no-referrer';external.addEventListener('click',()=>{saveReview();try{sessionStorage.setItem('noggy-tools-reload-view',JSON.stringify({tab:'4',list:false}))}catch{}});
  foot.append(external,back);d.append(head,notice,frame,foot);document.body.append(d);viewer=d;
  d.addEventListener('close',()=>{frame.src='about:blank';d.remove();if(viewer===d)viewer=null;if(parent===dialog&&parent.open){showUpdatePage();parent.scrollTop=scroll;try{trigger.focus({preventScroll:true})}catch{}parent.scrollTop=scroll;saveReview()}},{once:true});
  d.showModal();frame.src=u.href;
 }
 function link(url){const u=productURL(url);if(!u)return make('span','muted','URLなし');const b=button('商品ページを開く','quiet maintLink',()=>openProduct(u,b));return b}
 // Cards use the existing server contract: duplicate {id,keep}, price {id}.
 function choiceStyle(node,active,text){
  node.classList.toggle('is-selected',active);node.dataset.selected=String(active);
  node.setAttribute('aria-pressed',String(active));
  const status=node.querySelector('.maintChoiceStatus');if(status)status.textContent=text;
 }
 function choiceCard(cls,children,fn,disabled=false){
  const b=make('button','maintChoiceCard '+cls);b.type='button';b.disabled=disabled;
  b.append(...children,make('span','maintChoiceStatus',''));
  b.onclick=fn;return b;
 }
 function drawItem(item,kind){
  const card=make('article','maintItem');
  if(kind==='duplicates'){
   const r=item.items[0].values;card.append(make('small','muted',r[0]),make('strong','',r[2]),make('div','maintPrice',fmt(r[3])));
   if(item.protected)card.append(make('p','maintWarning',item.reason));
   else card.append(make('small','muted','残す機材のカードをタップしてください。'));
   const options=[];
   const update=()=>{
    for(const {node,entry} of options){
     const active=selection.get(item.id)?.keep===entry.row&&!item.protected;
     choiceStyle(node,active,item.protected?'保護対象':active?'残す機材として選択中':'タップして選択');
    }
    if(keepAll)choiceStyle(keepAll,false,!selection.has(item.id)?'変更なし':'');
    updateApply();
   };
   let keepAll=null;
   for(const entry of item.items){
    const row=make('div','maintOption maintOptionCard');
    const node=choiceCard('maintDuplicateChoice',[
     make('strong','',entry.values[1]||'カテゴリーなし'),
     make('small','muted','機材一覧 '+entry.row+'行'),
     make('small','maintURL',entry.values[4]||'URLなし')
    ],()=>{
     if(item.protected)return;
     if(selection.get(item.id)?.keep===entry.row)selection.delete(item.id);
     else{if(selection.size>=300&&!selection.has(item.id)){msg('1回の反映は300グループまでです');return}selection.set(item.id,{id:item.id,keep:entry.row})}
     update();
    },item.protected);
    options.push({node,entry});row.append(node,link(entry.values[4]));card.append(row)
   }
   if(!item.protected){
    keepAll=choiceCard('maintKeepAll',[make('span','','全件残す（統合しない）')],()=>{selection.delete(item.id);update()});
    card.append(keepAll)
   }
   update();
  }else{
   const r=item.values;card.append(make('small','muted',r[0]+' ・ '+r[1]),make('strong','',r[2]));
   if(view==='unknown'){card.append(make('div','maintPrice',fmt(r[3])),make('p','maintWarning',item.reason),link(r[4]));return card}
   card.append(make('small','muted','採用する価格をタップしてください。'));
   const compare=make('div','maintCompare maintCompareChoices');
   const old=choiceCard('maintPriceChoice',[make('small','muted','現在の登録単価'),make('strong','',fmt(r[3]))],()=>{selection.delete(item.id);update()});
   const next=choiceCard('maintPriceChoice',[make('small','muted','公式取得価格'),make('strong','',fmt(item.price))],()=>{
    if(selection.has(item.id))selection.delete(item.id);
    else{if(selection.size>=300){msg('1回の反映は300件までです');return}selection.set(item.id,{id:item.id})}
    update();
   });
   function update(){const active=selection.has(item.id);choiceStyle(old,false,active?'タップして維持':'維持（変更なし）');old.setAttribute('aria-pressed',String(!active));choiceStyle(next,active,active?'反映する価格':'タップして採用');updateApply()}
   compare.append(old,next);card.append(compare,make('span',item.delta>0?'maintUp':'maintDown',(item.delta>0?'+':'−')+'¥'+Math.abs(item.delta).toLocaleString('ja-JP')),link(item.source||r[4]),make('small','muted','税込・税別、料金期間をリンク先で確認してから選択してください。'));update()
  }
  return card
 }
 function renderResult(r){
  if(expectedReport&&r.report_id!==expectedReport){selection.clear();resumeScroll=null;clearReview();}expectedReport='';report=r;clear();
  if(r.kind==='applied'){clearReview();selection.clear();msg((r.restored?'復元完了':'反映完了：削除 '+r.deleted+'件・価格変更 '+r.prices+'件')+'／機材一覧 '+r.count.toLocaleString('ja-JP')+'件。端末DBは自動更新されます。');el('maintList').append(make('p','muted','保持ルール登録・確認 '+(r.keep_rules||0)+'グループ／Macバックアップ：'+r.backup));if(r.backup_id&&!r.restored){const restore=button('この変更を元に戻す','quiet',async()=>{if(state().busy||!state().writes||starting){msg('端末DBの同期完了を確認してから復元してください');return}if(!confirm('機材一覧・保持ルールが変更後と同じ場合のみ元に戻します。実行しますか？'))return;starting=true;refresh();try{const response=await api().start({kind:'restore',report_id:r.backup_id,confirmed:true});jobId=response.id;page=0;view='items';report=null;clear();load()}catch(err){msg(err.message)}finally{starting=false;refresh()}});el('maintList').append(restore)}refresh();return}
  showMetrics(r);
  msg('調査日時：'+new Date(r.created*1000).toLocaleString('ja-JP')+'／未選択の項目は変更しません。');
  if(r.kind==='duplicates')el('maintList').append(make('p','muted','商品ID未確認のPANDAは統合対象外。URLが異なる場合は別商品でないか確認してください。異なるURLの掲載は後の公式更新で再追加される場合があります。'));
  if(r.kind==='prices')el('maintList').append(make('p','muted','既存の会社別公式取得プログラムでURL・機材名を照合。料金条件の不明なものは未確認です。'));
  if(!r.items?.length)el('maintList').append(make('p','muted','該当する項目はありません。'));
  else for(const item of r.items)el('maintList').append(drawItem(item,r.kind));
  const nav=el('maintPager'),previous=button('前へ','quiet',()=>{page--;load()}),next=button('次へ','quiet',()=>{page++;load()});previous.disabled=page===0;next.disabled=(page+1)*30>=r.total;nav.append(previous,make('span','',r.total?String(page+1)+' / '+Math.ceil(r.total/30):'0 / 0'),next);if(resumeScroll!==null){const scroll=resumeScroll;resumeScroll=null;dialog.scrollTop=scroll;requestAnimationFrame(()=>{if(dialog?.open){dialog.scrollTop=scroll;saveReview()}})}updateApply()
 }
 function updateApply(){if(!dialog?.open)return;const s=state();el('maintSelected').textContent='選択 '+selection.size+'件';el('maintApply').disabled=starting||fetching||!report?.report_id||!selection.size||s.busy||!s.writes||!s.connected||!s.supported;saveReview()}
 async function load(){
  if(!dialog?.open||!jobId||fetching)return;clearTimeout(timer);const version=seq;fetching=true;refresh();
  try{
   const r=await api().result(jobId,page,view);if(version!==seq||!dialog?.open)return;
   if(r.pending){msg('Macで処理中です。機材更新ページで進行状況を確認できます。');timer=setTimeout(load,2500);return}
   if(!r.ok){msg(r.error||'処理失敗');report=null;selection.clear();clearReview();clear();return}
   renderResult(r)
  }catch(e){if(version===seq&&dialog?.open)msg(e.message+'。画面を開き直して実行状況を確認してください。')}finally{if(version===seq){fetching=false;refresh()}}
 }
 async function applySelected(){
  if(!report?.report_id||!selection.size||starting||state().busy||!state().writes)return;
  if(!confirm(selection.size+'件の選択内容を機材一覧に反映します。Macに変更前データを保存します。公式更新やシート編集を同時に実行しないでください。よろしいですか？'))return;
  const version=++seq,request={kind:'apply',report_id:report.report_id,choices:[...selection.values()],confirmed:true};starting=true;refresh();msg('Macで選択内容を反映しています…');
  try{const r=await api().start(request);if(version!==seq)return;clearReview();jobId=r.id;report=null;selection.clear();page=0;view='items';clear();load()}catch(e){if(version===seq){msg(e.message+'。再実行前にMacの実行状況を確認してください。');report=null;selection.clear()}}finally{if(version===seq){starting=false;refresh()}}
 }
 el('ruDuplicates')?.addEventListener('click',()=>open('duplicates'));el('ruPrices')?.addEventListener('click',()=>open('prices'));
 window.addEventListener('pagehide',saveReview);
 window.addEventListener('pageshow',resume);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)saveReview();else resume()});
 refresh();resume();
 return {refresh,resume};
})();
