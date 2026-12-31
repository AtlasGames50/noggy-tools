'use strict';
window.NoggySaleDocs=(()=>{
 const R=window.NoggyReceipts;
 const safe=s=>String(s||'案件').replace(/[\\/:*?"<>|]/g,'_').slice(0,70);
 const canvasBlob=canvas=>new Promise((ok,fail)=>canvas.toBlob(b=>b?ok(b):fail(Error('画像を変換できませんでした')),'image/jpeg',.94));
 async function photo(blob){
  const url=URL.createObjectURL(blob),image=new Image(),canvas=document.createElement('canvas');
  try{
   image.src=url;await image.decode();
   const scale=Math.min(1,3000/Math.max(image.width,image.height));
   canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   return await (await canvasBlob(canvas)).arrayBuffer();
  }catch{throw Error('画像を変換できません。JPEGまたはPNGでお試しください。')}
  finally{URL.revokeObjectURL(url);canvas.width=canvas.height=1}
 }
 async function combine(refs){
  const {PDFDocument}=window.PDFLib,doc=await PDFDocument.create();
  for(const ref of refs){
   const blob=await R.getBlob(ref);
   if(ref.type==='application/pdf'){
    let src;
    try{src=await PDFDocument.load(await blob.arrayBuffer(),{updateMetadata:false})}
    catch{throw Error(ref.name+' を開けません。破損やパスワード保護を確認してください。')}
    if(!src.getPageCount())throw Error('空のPDFです。');
    for(const page of await doc.copyPages(src,src.getPageIndices()))doc.addPage(page);
   }else{
    const img=await doc.embedJpg(await photo(blob)),[w,h]=img.width>img.height?[842,595]:[595,842];
    const scale=Math.min((w-24)/img.width,(h-24)/img.height),width=img.width*scale,height=img.height*scale;
    doc.addPage([w,h]).drawImage(img,{x:(w-width)/2,y:(h-height)/2,width,height});
   }
  }
  return {blob:new Blob([await doc.save()],{type:'application/pdf'}),count:doc.getPageCount()};
 }
 function sourceFor(row){
  if(row.invoiceSource)return row.invoiceSource;
  if(!row.saleLink)return null;
  try{
   const history=JSON.parse(localStorage.getItem('noggy-invoice-history-v1')||'[]');
   const matches=history.filter(x=>(x.saleLink||x.historyId)===row.saleLink);
   return matches.length===1?matches[0]:null;
  }catch{return null}
 }
 async function invoice(row,data,attached){
  if(attached)return {blob:await R.getBlob(row.invoiceFile),note:data?'添付PDFを表示中':'添付PDFのみのため明細は編集できません'};
  if(!data)return {note:'転記元が見つかりません。請求書から再転記するか、PDFを添付してください。'};
  const canvas=document.createElement('canvas'),pages=[];
  await NoggyInvoice.readySeal(data);await document.fonts.ready;
  try{
   const plan=NoggyInvoice.plan(canvas.getContext('2d'),data);
   for(let i=0;i<plan.pages.length;i++){
    NoggyInvoice.draw(canvas,plan,i,data);
    pages.push(new Uint8Array(await (await canvasBlob(canvas)).arrayBuffer()));
   }
   const differs=Number(row.invoice)!==NoggyInvoice.calculate(data).total||row.client!==data.company.trim()||row.date!==data.issue;
   return {blob:NoggyExport.pdf(pages,true),count:pages.length,note:differs?'売上と請求書の内容が異なります。':row.invoiceSource?'転記時の請求書':'請求履歴から作成'};
  }finally{canvas.width=canvas.height=1}
 }
 function open(initial,isInvoice,save){
  const dialog=document.createElement('dialog');dialog.className='saleDocs';
  const label=isInvoice?'請求書':'領収書';
  dialog.innerHTML='<header><strong></strong><button class="quiet" data-close>閉じる</button></header><section><div class="docInputs"><button class="quiet" data-pdf>PDF添付</button><input hidden type="file" accept="application/pdf,.pdf" data-pickpdf>'+
   (isInvoice?'':'<button class="quiet" data-scan>写真スキャン</button><button class="quiet" data-photo>写真を選択</button><input hidden type="file" multiple accept="image/jpeg,image/png,image/heic,image/heif,.heic,.heif" data-pickphoto>')+
   '</div><p role="status"></p><div class="docLinks" hidden><a target="_blank" rel="noopener">PDFを開く</a><a>保存</a></div><div class="docView"></div><div class="docFiles"></div><small>1ファイル10MBまで。添付するとこの売上に保存されます。'+(isInvoice?'':' PDFは全ページ、写真は1枚1ページ。スキャンは補正画像のみを結合します。')+'</small></section>';
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s),status=q('p'),links=q('.docLinks'),view=q('.docView'),list=q('.docFiles');
  if(!isInvoice)links.firstElementChild.textContent='開く';
  if(!save){q('.docInputs').style.display='none';list.style.display='none';q('small').style.display='none'}
  let row=initial,url='',busy=false;
  q('strong').textContent=label+' ｜ '+row.project;
  dialog.setAttribute('aria-label',label);
  const refs=()=>isInvoice?(R.valid(row.invoiceFile)?[row.invoiceFile]:[]):R.refs(row);
  const source=isInvoice?sourceFor(row):null;
  let attached=!!(isInvoice&&refs().length&&!source);
  const draft=isInvoice&&!source&&!row.saleLink&&String(row.id).startsWith('sheet-sales-')?NoggyInvoice.draftFromSale(row):null;
  if(source||draft){
   const edit=document.createElement('button');
   edit.className='primary';edit.textContent='請求書で編集';
   edit.onclick=()=>{if(NoggyInvoice.editFromSale(source||draft,row.saleLink||draft?.saleLink))dialog.close()};
   q('.docInputs').prepend(edit);
  }
  let dispose;
  async function preview(blob,current){
   const active=()=>dialog.open&&url===current;
   try{
    const lib=await import('./vendor/pdf.min.mjs?v=134');
    lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs?v=134',document.baseURI).href;
    const data=await blob.arrayBuffer();
    if(!active())return;
    const task=lib.getDocument({data,isEvalSupported:false,enableXfa:false});
    dispose=()=>{task.destroy().catch(()=>{})};
    const pdf=await task.promise;
    if(!active())return;
    view.innerHTML='<div class="docNav"><button class="quiet">前へ</button><span aria-live="polite"></span><button class="quiet">次へ</button></div><canvas></canvas>';
    const bar=view.firstElementChild,canvas=view.lastElementChild,prev=bar.firstElementChild,next=bar.lastElementChild;
    let pos=1;
    async function show(n){
     if(!active()||n<1||n>pdf.numPages)return;
     prev.disabled=next.disabled=true;
     try{
      const page=await pdf.getPage(n);
      if(!active())return;
      const size=page.getViewport({scale:1}),scale=Math.min(1600/size.width,2400/size.height);
      const viewport=page.getViewport({scale});
      canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
      page.cleanup();pos=n;
      bar.children[1].textContent=n+' / '+pdf.numPages+' ページ';
     }catch(e){if(active())bar.children[1].textContent='上のリンクからPDFを開いてください'}
     finally{prev.disabled=pos===1;next.disabled=pos===pdf.numPages}
    }
    prev.onclick=()=>show(pos-1);next.onclick=()=>show(pos+1);
    await show(1);
   }catch{
    if(!active())return;
    const frame=document.createElement('iframe');frame.title=label+'PDF';frame.src=current;view.replaceChildren(frame);
   }
  }
  function clear(){
   dispose?.();dispose=null;
   view.replaceChildren();links.hidden=true;
   if(url){URL.revokeObjectURL(url);url=''}
  }
  function lock(value){
   busy=value;dialog.querySelectorAll('section button').forEach(b=>b.disabled=value);
  }
  function persist(files){
   const change=isInvoice?{invoiceFile:files[0]||null}:{receipts:files};
   if(!save(change))throw Error('保存できませんでした。売上を開き直してください。');
   row={...row,...change};if(isInvoice)attached=!!files.length;
  }
  function fileList(){
   list.replaceChildren();if(!save)return;
   refs().forEach((ref,i)=>{
    const line=document.createElement('div'),name=document.createElement('span');
    name.textContent=(i+1)+'. '+ref.name;line.append(name);
    function action(text,handler){
     const b=document.createElement('button');b.textContent=text;b.className='quiet';b.onclick=handler;line.append(b);
    }
    if(isInvoice&&source)action(attached?'転記分を表示':'添付を表示',()=>{attached=!attached;run()});
    if(i)action('↑',()=>run(async()=>{const files=refs();[files[i-1],files[i]]=[files[i],files[i-1]];persist(files)}));
    action('解除',()=>{if(confirm(ref.name+' をこの売上から外しますか？'))run(async()=>persist(refs().filter((_,j)=>i!==j)))});
    list.append(line);
   });
  }
  async function run(change){
   if(busy||!dialog.open)return;
   lock(true);clear();status.textContent='PDFを準備中…';
   try{
    if(change)await change();
    if(!dialog.open)return;
    fileList();lock(true);
    if(attached&&source)q(".docInputs .primary").textContent="転記分を編集";
    else if(source)q(".docInputs .primary").textContent="請求書で編集";
    const files=refs();
    if(!isInvoice&&!files.length){status.textContent='領収書を追加すると、1つのPDFにまとめて表示します。';return}
    if(draft){
     const total=NoggyInvoice.calculate(draft).total;
     status.textContent='売上から請求書の下書きを作成できます。住所・担当者・撮影日・明細は必要に応じて補ってください。'+
      (draft.expenses.length?'立替金は合計1行です。税率は仮に10%としています。':'')+
      (total!==Number(row.invoice)?' 要確認：元の請求額 ¥'+Number(row.invoice).toLocaleString('ja-JP')+' ／ 下書き ¥'+total.toLocaleString('ja-JP'):'');
     if(!attached)return;
    }
    const result=isInvoice?await invoice(row,source,attached):await combine(files);
    if(!dialog.open)return;
    status.textContent=[draft?status.textContent:result.note,result.count?result.count+'ページ':''].filter(Boolean).join(' ｜ ');
    if(!result.blob)return;
    url=URL.createObjectURL(result.blob);
    for(const a of links.querySelectorAll('a'))a.href=url;
    links.lastElementChild.download=safe(row.project)+'_'+label+'.pdf';links.hidden=false;
    preview(result.blob,url);
   }catch(e){fileList();status.textContent=e.message||'PDFを作成できませんでした。'}
   finally{lock(false)}
  }
  function add(files){
   if(!files?.length)return;
   if(isInvoice&&refs().length&&!confirm('添付した請求書を入れ替えますか？'))return;
   run(async()=>{
    const next=isInvoice?[]:refs();
    for(const file of files){
     const ref=await R.add(file);
     if(isInvoice&&ref.type!=='application/pdf')throw Error('請求書はPDFを選択してください。');
     if(!next.some(r=>r.id===ref.id))next.push(ref);
    }
    if(next.length>30)throw Error('領収書は1案件30ファイルまでです。');
    if(dialog.open)persist(next);
   });
  }
  for(const kind of isInvoice?['pdf']:['pdf','photo']){
   const picker=q('[data-pick'+kind+']');picker.multiple=!isInvoice;
   q('[data-'+kind+']').onclick=()=>picker.click();
   picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';add(files)};
  }
  if(!isInvoice)q('[data-scan]').onclick=async()=>{
   try{const files=await NoggyScanner.open();if(files?.length)add([files[0]])}
   catch(e){status.textContent=e.message}
  };
  q('[data-close]').onclick=()=>dialog.close();
  dialog.onclose=()=>{clear();dialog.remove()};
  dialog.showModal();run();
 }
 return {open,sourceFor,invoice,combine};
})();
