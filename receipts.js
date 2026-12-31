'use strict';
window.NoggyReceipts=(()=>{
 const MAX=10485760, TYPES={'image/jpeg':'jpg','image/png':'png','image/heic':'heic','image/heif':'heif','application/pdf':'pdf'};
 const db=()=>window.NoggySyncStorage, key=id=>'noggy-receipt-'+id;
 const enc=new TextEncoder();
 const hex=buf=>Array.from(new Uint8Array(buf),v=>v.toString(16).padStart(2,'0')).join('');
 const digest=async blob=>hex(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
 const valid=r=>r&&/^[0-9a-f]{64}$/.test(r.id)&&Object.hasOwn(TYPES,r.type)&&r.ext===TYPES[r.type]&&Number.isInteger(r.size)&&r.size>0&&r.size<=MAX;
 function refs(row){return Array.isArray(row?.receipts)?row.receipts.filter(valid):[]}
 function allRefs(state){return [...new Map(['sales','expenses','advances'].flatMap(k=>(Array.isArray(state?.[k])?state[k]:[]).flatMap(row=>valid(row.invoiceFile)?[...refs(row),row.invoiceFile]:refs(row))).map(r=>[r.id,r])).values()]}
 async function kind(file){const b=new Uint8Array(await file.slice(0,32).arrayBuffer());const str=(a,z)=>String.fromCharCode(...b.slice(a,z));
  if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
  if([137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))return 'image/png';
  if(str(0,5)==='%PDF-')return 'application/pdf';
  if(str(4,8)==='ftyp'){const brands=str(8,32);if(/heic|heix|hevc|hevx/.test(brands))return 'image/heic';if(/mif1|msf1/.test(brands))return 'image/heif'}
  throw Error('JPEG・PNG・HEIC・HEIF・PDFのみ登録できます');
 }
 async function add(file){
  if(!file.size||file.size>MAX)throw Error('1ファイル10MB以内にしてください');
  const type=await kind(file),blob=file.slice(0,file.size,type),id=await digest(blob),ref={id,type,ext:TYPES[type],size:blob.size,name:String(file.name||'領収書').slice(0,180)};
  const old=await db().read(key(id));if(!old?.blob)await db().write(key(id),{blob,ref,uploadedOwner:null});
  return ref;
 }
 const path=(owner,r)=>{if(!valid(r)||! /^[0-9a-f-]{36}$/i.test(owner))throw Error('領収書の識別情報が不正です');return owner+'/'+r.id+'.'+r.ext};
 async function checked(blob,r){if(!(blob instanceof Blob)||blob.size!==r.size||await digest(blob)!==r.id)throw Error('領収書の内容が一致しません');return blob.slice(0,blob.size,r.type)}
 async function download(bucket,owner,r){const {data,error}=await bucket.download(path(owner,r));if(error||!data)throw Error('領収書を取得できません');return checked(data,r)}
 // Only newly referenced local files need uploading. The cloud document is written after its originals exist.
 async function ensureCloud(bucket,owner,state,base){
  const previous=new Set(allRefs(base).map(r=>r.id));
  for(const r of allRefs(state)){
   const local=await db().read(key(r.id));
   if(local?.uploadedOwner===owner||previous.has(r.id))continue;
   if(!local?.blob){await download(bucket,owner,r);continue}
   const blob=await checked(local.blob,r);
   const {error}=await bucket.upload(path(owner,r),blob,{contentType:r.type,upsert:false});
   if(error){try{await download(bucket,owner,r)}catch{throw Error('領収書のクラウド保存に失敗しました：'+error.message)}}
   await db().write(key(r.id),{...local,uploadedOwner:owner});
  }
 }
 async function getBlob(r){
  if(!valid(r))throw Error('領収書の識別情報が不正です');
  const local=await db().read(key(r.id));if(local?.blob)return checked(local.blob,r);
  if(!navigator.onLine)throw Error('この領収書はまだ端末に保存されていません。オンラインで開いてください');
  const cloud=await window.NoggyReceiptCloud?.();
  if(!cloud)throw Error('領収書を取得するには共有ログインが必要です');
  const blob=await download(cloud.bucket,cloud.owner,r);
  try{await db().write(key(r.id),{blob,ref:r,uploadedOwner:cloud.owner})}catch{/* opening remains available when cache quota is full */}
  return blob;
 }
 function saveBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 function safeName(n){return String(n||'receipt').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,100)}
 function correctionTools(img,ref){
  const detail=document.createElement('details');detail.className='receiptCorrection';
  const summary=document.createElement('summary');summary.textContent='表示補正・トリミング';detail.append(summary);
  const canvas=document.createElement('canvas');canvas.setAttribute('aria-label','補正後の領収書');canvas.hidden=true;
  const controls=document.createElement('div');controls.className='receiptCropFields';
  const values={top:0,right:0,bottom:0,left:0};let turn=0;
  function redraw(){
   if(!img.naturalWidth)return;
   const w=img.naturalWidth,h=img.naturalHeight,sw=Math.max(1,Math.round(w*(100-values.left-values.right)/100)),sh=Math.max(1,Math.round(h*(100-values.top-values.bottom)/100)),scale=Math.min(1,2200/Math.max(sw,sh)),dw=Math.round(sw*scale),dh=Math.round(sh*scale);
   canvas.width=turn%2?dh:dw;canvas.height=turn%2?dw:dh;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(turn*Math.PI/2);ctx.drawImage(img,Math.round(w*values.left/100),Math.round(h*values.top/100),sw,sh,-dw/2,-dh/2,dw,dh);canvas.hidden=false;
  }
  for(const [key,label] of [['top','上'],['right','右'],['bottom','下'],['left','左']]){
   const box=document.createElement('label'),input=document.createElement('input');input.type='range';input.min=0;input.max=40;input.value=0;input.setAttribute('aria-label',label+'の切り取り割合');box.append(label,input);input.oninput=()=>{values[key]=Number(input.value);redraw()};controls.append(box)
  }
  const actions=document.createElement('div');actions.className='receiptActions';
  const rotate=document.createElement('button');rotate.type='button';rotate.className='quiet';rotate.textContent='90°回転';rotate.onclick=()=>{turn=(turn+1)%4;redraw()};
  const save=document.createElement('button');save.type='button';save.className='primary';save.textContent='補正画像を保存';save.onclick=()=>{if(!canvas.hidden)canvas.toBlob(blob=>{if(blob)saveBlob(blob,safeName(ref.name).replace(/\.[^.]+$/,'')+'-補正.jpg')},'image/jpeg',.94)};
  actions.append(rotate,save);detail.append(controls,canvas,actions);
  const note=document.createElement('small');note.textContent='補正は閲覧・別ファイル出力用です。登録した原本は変更しません。';detail.append(note);
  detail.addEventListener('toggle',()=>{if(detail.open)redraw()});img.addEventListener('load',()=>{if(detail.open)redraw()});
  return detail;
 }
 async function open(r){
  const blob=await getBlob(r),d=document.createElement('dialog');d.className='receiptViewer';d.setAttribute('aria-label','領収書');
  const title=document.createElement('strong');title.textContent=r.name;
  const controls=document.createElement('div');controls.className='receiptActions';
  const close=document.createElement('button');close.className='quiet';close.textContent='閉じる';close.onclick=()=>d.close();
  const save=document.createElement('button');save.className='primary';save.textContent='原本を保存';save.onclick=()=>saveBlob(blob,safeName(r.name).replace(/\.[^.]+$/,'')+'.'+r.ext);controls.append(save,close);
  const url=URL.createObjectURL(blob);d.append(title);
  if(r.type.startsWith('image/')){const img=document.createElement('img');img.src=url;img.alt='領収書の原本';img.onerror=()=>{img.replaceWith(document.createTextNode('画像を表示できません。「原本を保存」で確認してください。'))};d.append(img,correctionTools(img,r))}
  else {const p=document.createElement('p');p.textContent='PDF原本を保存して確認できます。';d.append(p)}
  d.append(controls);document.body.append(d);d.addEventListener('close',()=>{URL.revokeObjectURL(url);d.remove()},{once:true});d.showModal();
 }
 // ZIP32, uncompressed; preserves original bytes. UTF-8 filenames and CRC32.
 const crcTable=Uint32Array.from({length:256},(_,i)=>{for(let j=0;j<8;j++)i=i&1?0xedb88320^(i>>>1):i>>>1;return i>>>0});
 function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0}
 async function zip(entries){
  let offset=0;const parts=[],central=[];
  for(const e of entries){
   const name=enc.encode(e.name),data=new Uint8Array(await e.blob.arrayBuffer()),crc=crc32(data),h=new Uint8Array(30),c=new Uint8Array(46),v=new DataView(h.buffer),w=new DataView(c.buffer);
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);
   w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);
   parts.push(h,name,data);central.push(c,name);offset+=h.length+name.length+data.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,central.reduce((n,p)=>n+p.length,0),true);v.setUint32(16,offset,true);
  return new Blob([...parts,...central,end],{type:'application/zip'});
 }
 async function exportYear(rows,year,onProgress=()=>{}){
  const selected=rows.flatMap(({kind,row})=>refs(row).map(ref=>({kind,row,ref})));
  if(!selected.length)throw Error('対象の領収書がありません');
  if(selected.length>1000||selected.reduce((n,x)=>n+x.ref.size,0)>100*1024*1024)throw Error('一括出力は100MB・1000ファイルまでです。対象年を絞ってください');
  const entries=[],index=[];
  for(let i=0;i<selected.length;i++){
   const {kind,row,ref}=selected[i];onProgress(i+1,selected.length);
   const name=String(i+1).padStart(4,'0')+'_'+safeName(row.date)+'_'+safeName(row.content)+'_'+ref.id.slice(0,8)+'.'+ref.ext;
   entries.push({name,blob:await getBlob(ref)});
   index.push({file:name,originalName:ref.name,kind,date:row.date,content:row.content,category:row.category,amount:row.amount,recordId:row.id,sha256:ref.id});
  }
  entries.push({name:'領収書一覧.json',blob:new Blob([JSON.stringify(index,null,2)],{type:'application/json'})});
  saveBlob(await zip(entries),'NoggyTools-領収書-'+safeName(year)+'.zip');
 }
 return {add,refs,allRefs,ensureCloud,getBlob,open,exportYear,valid,zip,crc32};
})();
