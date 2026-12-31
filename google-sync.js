'use strict';
window.NoggyGoogle=(()=>{
 let busy=false,next=0,version,enabled=false,status='接続状態を確認中…',config,owner;
 const id=s=>document.getElementById(s);
 const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
 const hash=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
 const clean=v=>String(v||'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,75);
 function show(v){status=v;if(id('ngStatus'))id('ngStatus').textContent=v}
 function display(s){
  enabled=s.enabled;config=s.config;
  if(id('ngStop'))id('ngStop').hidden=!enabled;
  if(id('ngFolder')&&config){id('ngFolder').href='https://drive.google.com/drive/folders/'+config.root;id('ngFolder').hidden=false}
  show(!enabled?'未設定':!s.connected?'Google側の初回実行待ち':s.error||(s.retry==='true'?'PDF再試行中。領収書（結合後20MiBまで）と電子印鑑を確認してください。':((s.pending||s.version!==s.completed?'同期待ち（添付 '+s.pending+'件）':'反映済み')+(s.ok?' ／ 最終反映 '+new Date(s.ok).toLocaleString('ja-JP'):''))));
 }
 async function refresh(){
  try{const a=await window.ngGoogleAccount();owner=a.owner;display(await a.rpc('status'))}catch{show('オンラインで端末共有にログインし、状態を更新してください。')}
 }
 function mount(b){
  b.insertAdjacentHTML('afterbegin','<section class="acctCard" id="ngPanel"><h2>Google自動連携</h2><p class="acctNote" id="ngStatus" role="status"></p><p class="acctNote">Noggy Toolsから専用シートへ片方向で反映します。修正はアプリで行ってください。添付原本は記録を削除してもドライブに残ります。</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="primary" id="ngStart">初回設定</button><button class="quiet" id="ngRefresh">状態を更新</button><button class="quiet" id="ngStop" hidden>連携解除</button></div><p><a id="ngFolder" target="_blank" rel="noopener" hidden>保存先を開く</a></p><div id="ngSetup" hidden><p class="acctNote">① 下のコードをコピー。接続キーを含むので他人には共有しないでください。<br>② パソコンで専用フォルダと同じGoogleアカウントの <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">Apps Script</a> を開き、非公開の新規プロジェクトで最初のコードをすべて置き換えて保存。<br>③ setup を選び「実行」。権限を確認して許可すると、以降は5分ごとにチェックします。公開・デプロイは不要です。</p><textarea id="ngCode" readonly aria-label="初回設定コード" style="width:100%;height:80px"></textarea><button class="quiet" id="ngCopy">設定コードをコピー</button></div></section>');
  show(status);refresh();
  id('ngRefresh').onclick=()=>{next=0;refresh()};
  id('ngStart').onclick=async()=>{
   if(!confirm('売上・経費・立替記録と請求書PDF・領収書を専用のGoogleドライブに保存します。再設定すると以前の接続キーは無効になります。'))return;
   try{
    const a=await window.ngGoogleAccount();
    const res=await fetch('./google-install.txt?v=147');const template=await res.text();
    if(!res.ok||!template.includes('function setup()'))throw Error('初回設定を読み込めません');
    const key=hex(crypto.getRandomValues(new Uint8Array(32)));
    const s=await a.rpc('pair',{hash:await hash(key)});display(s);owner=a.owner;localStorage.setItem('ng-google-'+owner,'on');next=0;
    id('ngCode').value=template.replace('__CONFIG__',JSON.stringify(config)).replace('__TOKEN__',key).replace('__PUBLIC__',a.publicKey);
    id('ngSetup').hidden=false;
   }catch(e){show(e.message)}
  };
  id('ngCopy').onclick=async()=>{const el=id('ngCode');el.select();try{await navigator.clipboard.writeText(el.value);id('ngCopy').textContent='コピーしました'}catch{show('選択したコードをコピーしてください')}};
  id('ngStop').onclick=async()=>{
   if(!confirm('連携を解除し、未送信の一時コピーを破棄します。Google上の資料とアプリの記録は残ります。Google側の定期実行も削除してください。'))return;
   try{const a=await window.ngGoogleAccount();await a.rpc('stop');await window.NoggySyncStorage.write('google-out-'+a.owner,[]);enabled=false;localStorage.removeItem('ng-google-'+a.owner);mountAfterStop()}catch(e){show(e.message)}
  };
 }
 function mountAfterStop(){id('ngSetup').hidden=true;id('ngCode').value='';display({enabled:false});id('ngFolder').hidden=true}
 let queue=Promise.resolve();
 function change(fn){
  const op=queue.then(async()=>{const store=window.NoggySyncStorage,k='google-out-'+owner;await store.write(k,fn(await store.read(k)||[]))});
  queue=op.catch(()=>{});return op;
 }
 async function exported(data,blob){
  try{
   const meta=await window.NoggySyncStorage.read('noggy-device-sync-meta-v1');
   if(!meta?.enabled||!meta.owner||localStorage.getItem('ng-google-'+meta.owner)!=='on')return;
   owner=meta.owner;
   const key=await pdfKey(data);
   await change(rows=>rows.some(x=>x.key===key)?rows:[...rows,{key,blob,year:(data.issue||new Date().toISOString()).slice(0,4),name:clean([data.issue,data.company,data.project].join('_'))}]);next=0;
  }catch{alert('Google送信用のPDFを端末に保存できませんでした。PDFを再保存してください。')}
 }
 function pdfKey(data){
  const {saleLink,historyId,...rest}=data;
  return hash('pdf:'+window.ngCanonical(rest));
 }
 function as64(blob){return new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result.split(',')[1]);f.onerror=reject;f.readAsDataURL(blob)})}
 async function sync(a,base){
  if(busy||!base?.payload||Date.now()<next&&version===base.version)return;
  busy=true;next=Date.now()+60000;version=base.version;
  try{
   owner=a.owner;
   const s=await a.rpc('status');display(s);
   localStorage.setItem('ng-google-'+owner,s.enabled?'on':'off');
   if(!s.connected||s.version!==base.version)return;
   const out=await window.NoggySyncStorage.read('google-out-'+owner)||[];
   if(!out.length&&s.revision===s.version&&s.retry!=='true')return;
   const known=new Set((await a.rpc('keys')).keys||[]);
   async function file(key,year,kind,name,ext,get){
    if(!known.has(key)){
     const blob=await get();
     if(blob.size>20971520)throw Error('Google転送は1件20MiBまでです');
     await a.rpc('file',{key,meta:{year,kind,name:clean(name),ext,type:blob.type,size:blob.size},bytes:await as64(blob)});
     known.add(key);
    }
    return key;
   }
   for(const f of out){
    await file(f.key,f.year,'請求書',f.name,'pdf',()=>f.blob);
    await change(rows=>rows.filter(x=>x.key!==f.key));
   }
   if(s.revision===s.version&&s.retry!=='true')return;
   let retry=false;const state=base.payload,docs=Object.create(null),R=window.NoggyReceipts;
   for(const k of ['sales','expenses','advances'])for(const r of state[k]){
    const year=NoggyExpense.recordYear(k,r),name=[r.date,r.client,r.project||r.content].filter(Boolean).join('_');
    const item=docs[r.id]={},refs=R.refs(r);
    if(refs.length){
     const single=refs.length===1&&refs[0].type==='application/pdf';
     const key=single?refs[0].id:await hash('receipts:v1:'+refs.map(v=>v.id).join(','));
     const get=single?()=>R.getBlob(refs[0]):async()=>(await NoggySaleDocs.combine(refs)).blob;
     try{
      await file(key,year,'領収書',name+'_領収書','pdf',get);
      item.receipts={keys:[key]};
     }catch(e){retry=true;item.receipts='PDF再試行中'}
    }
    if(k!=='sales')continue;
    const src=NoggySaleDocs.sourceFor(r),ref=r.invoiceFile;
    if(R.valid(ref))item.invoice={keys:[await file(ref.id,year,'請求書',name,ref.ext,()=>R.getBlob(ref))]};
    else if(src){
     const key=await pdfKey(src);
     try{item.invoice={keys:[await file(key,year,'請求書',name,'pdf',async()=>(await NoggySaleDocs.invoice(r,src,false)).blob)]}}catch(e){retry=true;item.invoice='PDF再試行中'}
    }
   }
   const report=noggyReport(state,NoggyExpense,docs);
   if(retry&&s.revision===s.version)return;
   report.retry=retry;report.empty=noggyReport({sales:[],expenses:[],advances:[]},NoggyExpense)['2026'];
   await a.rpc('report',{version:base.version,report});display(await a.rpc('status'));
  }catch(e){show('Google反映待ち ／ '+e.message);next=Date.now()+30000}finally{busy=false}
 }
 return {mount,exported,sync};
})();

