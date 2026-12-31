'use strict';
window.NoggyInvoice=(()=>{
const $=id=>document.getElementById(id), KEY='noggy-invoice-v1', PROFILE='noggy-invoice-profile-v1', HISTORY='noggy-invoice-history-v1';
const fields=[['department','所属'],['name','氏名'],['zip','郵便番号'],['address','住所'],['tel','電話番号'],['mail','通常のメールアドレス'],['lightupMail','株式会社ライトアップ用メールアドレス'],['registration','登録番号（任意）'],['bank','振込先']];
const blankProfile={department:'撮影部',name:'',zip:'',address:'',tel:'',mail:'',lightupMail:'',registration:'',bank:''};
const get=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))||f}catch{return f}};
const put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{if($('invStatus'))$('invStatus').textContent='端末への保存に失敗しました。空き容量を確認してください。';return false}};
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'});
const profile=()=>({...blankProfile,...get(PROFILE,{})});
const SEAL='noggy-local-seal-v1';
let seal=get(SEAL,null), sealImage=null, loading=null;
function loadSeal(){
 sealImage=null;
 if(!seal?.id||!seal.png?.startsWith('data:image/png;base64,'))return Promise.resolve();
 const image=new Image(),current=seal;
 image.src=current.png;
 return image.decode().then(()=>{
  if(seal!==current)return;
  sealImage=image;
  window.NoggyPreview?.refresh('invoice');
 }).catch(()=>{});
}
loading=loadSeal();
async function readySeal(x){
 if(!x.sealId)return;
 await loading;
 if(!sealImage||x.sealId!==seal?.id)throw Error('請求元・振込先設定で元の電子印鑑を登録するか、押印をオフにしてください。');
}
async function prepareSeal(file){
 const bytes=await file.arrayBuffer(),header=new DataView(bytes);
 if(bytes.byteLength<24||header.getUint32(0)!==0x89504e47||header.getUint32(4)!==0x0d0a1a0a)throw Error('PNGファイルを選択してください。');
 if(header.getUint32(16)*header.getUint32(20)>16000000)throw Error('画像を1600万画素以内に縮小してください。');
 const image=new Image(),url=URL.createObjectURL(file);
 try{image.src=url;await image.decode()}catch{throw Error('PNGを読み込めませんでした。')}finally{URL.revokeObjectURL(url)}
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 const w=canvas.width=image.naturalWidth,h=canvas.height=image.naturalHeight;
 ctx.drawImage(image,0,0);
 const pixels=ctx.getImageData(0,0,w,h).data;
 let left=w,right=-1,top=h,bottom=-1;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(!pixels[(y*w+x)*4+3])continue;
  left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=y;
 }
 if(right<0)throw Error('画像がすべて透明です。');
 const width=right-left+1,height=bottom-top+1,scale=Math.min(1,240/Math.max(width,height));
 canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
 ctx.imageSmoothingQuality='high';
 ctx.drawImage(image,left,top,width,height,0,0,canvas.width,canvas.height);
 const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
 return {id,png:canvas.toDataURL('image/png')};
}
function sealControls(){
 const area=$('invSeal'),draft=d;
 area.innerHTML=`<strong>電子印鑑</strong>
 <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
 <img alt="登録した電子印鑑" width="48" height="48" style="object-fit:contain" hidden>
 <button type="button" class="quiet" id="sealChoose">${seal?'PNGを変更':'電子印鑑登録（PNG）'}</button>
 <input type="file" accept=".png,image/png" id="sealFile" hidden>
 ${seal?'<button type="button" class="quiet" id="sealRemove">削除</button>':''}</div>
 <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="sealOn" style="width:20px;height:20px">この請求書に押印する</label>
 <small role="status">画像はこの端末のブラウザにのみ保存されます。</small>`;
 const toggle=$('sealOn'),file=$('sealFile'),status=area.querySelector('small');
 if(seal){const img=area.querySelector('img');img.src=seal.png;img.hidden=false}
 toggle.checked=!!d.sealId;toggle.disabled=!seal&&!d.sealId;
 if(d.sealId&&d.sealId!==seal?.id)status.textContent='元のPNGを再登録するか、押印をオフにしてください。';
 toggle.onchange=()=>{d.sealId=toggle.checked?seal.id:'';sealControls();update()};
 $('sealChoose').onclick=()=>file.click();
 if(seal)$('sealRemove').onclick=()=>{
  if(!confirm('電子印鑑を削除しますか？ 過去の請求書を押印付きで再出力するには元のPNGが必要です。'))return;
  localStorage.removeItem(SEAL);seal=null;sealImage=null;d.sealId='';sealControls();update();
 };
 file.onchange=async()=>{
  const f=file.files[0];if(!f)return;
  status.textContent='画像を調整中…';
  try{
   const next=await prepareSeal(f);
   if(d!==draft||!file.isConnected)return;
   if(seal&&seal.id!==next.id&&!confirm('印鑑を変更しますか？ 過去の請求書を押印付きで再出力するには元のPNGが必要です。')){sealControls();return}
   if(!put(SEAL,next))throw Error('保存できません。空き容量を確認してください。');
   seal=next;loading=loadSeal();d.sealId=next.id;sealControls();update();
  }catch(e){status.textContent=e.message;file.value=''}
 };
}
const fresh=()=>({historyId:'',issue:today(),shoot:'',shootEnd:'',shootRanges:null,version:'1',clientInvoiceNo:'',company:'',contact:'',recipientZip:'',recipientAddress:'',project:'',saleProject:'',projectNo:'',due:'',role:'撮影助手(チーフ)',roleCustom:'',issuer:profile(),labor:[{unit:'',days:'1'}],equipment:[],expenses:[]});
let d={...fresh(),...get(KEY,{})};d.issuer={...profile(),...d.issuer};
for(const k of ['labor','equipment','expenses'])if(!Array.isArray(d[k]))d[k]=[];
const roleOptions=['撮影助手(チーフ)','撮影助手(セカンド)','撮影助手(サード)','手入力'];
const legacyRoles={'1st':roleOptions[0],'2nd':roleOptions[1],'3rd':roleOptions[2]};
function normalizeRole(x){if(legacyRoles[x.role])x.role=legacyRoles[x.role];else if(!roleOptions.includes(x.role)){x.roleCustom=x.role==='その他'?'':x.role||'';x.role='手入力'}return x}
function roleName(x){return legacyRoles[x.role]||(x.role==='手入力'?x.roleCustom||'':x.role==='その他'?'':x.role||'')}
function selectedMail(x){const q=x.issuer||{};const company=String(x.company||'').normalize('NFKC').replace(/\s/g,'');return company==='株式会社ライトアップ'?(q.lightupMail||q.mail||''):(q.mail||'')}
function formatZip(value){const z=String(value||'').normalize('NFKC').replace(/\D/g,'').slice(0,7);return z.length>3?z.slice(0,3)+'-'+z.slice(3):z}
// JP phone formatting patterns derived from Google libphonenumber metadata (Apache-2.0); see phone-metadata-LICENSE.txt.
const jpPhoneFormats=[["(\\d{3})(\\d{3})(\\d{3})","(?:12|57|99)0","$1-$2-$3"],["(\\d{4})(\\d)(\\d{4})","1(?:267|3(?:7[247]|9[278])|466|5(?:47|58|64)|6(?:3[245]|48|5[4-68]))|499[2468]|5(?:769|979[2-69])|7468|8(?:3(?:8[7-9]|96[2457-9])|477|51[2-9])|9(?:802|9(?:1[23]|69))|1(?:45|58)[67]","$1-$2-$3"],["(\\d{2})(\\d{3})(\\d{4})","60","$1-$2-$3"],["(\\d)(\\d{4})(\\d{4})","3|4(?:2(?:0|9[02-69])|7(?:0[019]|1))|6[1-9]","$1-$2-$3"],["(\\d{2})(\\d{3})(\\d{4})","1(?:1|5(?:4[018]|5[017])|77|88|9[69])|2(?:2[127]|3[0-269]|4[59]|5(?:[1-3]|5[0-69]|9(?:17|99))|6(?:2|4[016-9])|7(?:[1-35]|8[0189])|8(?:[16]|3[0134]|9[0-5])|9(?:[028]|17))|4(?:2(?:[13-79]|8[014-6])|3[0-57]|[45]|6[248]|7[2-47]|9[29])|5(?:2|3(?:[045]|9(?:[0-58]|6[4-9]|7[0-35689]))|4[0-369]|5[29]|8[02389]|9[0-3])|7(?:2[02-46-9]|34|[58]|6[0249]|7[57]|9(?:[23]|4[0-59]|5[01569]|6[0167]))|8(?:2(?:[1258]|4[0-39]|9[0169])|3(?:[29]|60|7(?:[017-9]|6[6-8]))|49|51|6(?:[0-24]|36[2-57-9]|5(?:[0-389]|5[23])|6(?:[01]|9[178])|7(?:2[2-468]|3[78])|9[0145])|7[0-468]|8[68])|9(?:4[15]|5[138]|7[156]|8[189]|9(?:[1289]|3(?:31|4[357])|4[0178]))|(?:8294|96)[1-3]|2(?:57|93)[015-9]|(?:223|8699)[014-9]|(?:25[0468]|422|838)[01]|(?:48|8292|9[23])[1-9]|(?:47[59]|59[89]|8(?:68|9))[019]","$1-$2-$3"],["(\\d{3})(\\d{2})(\\d{4})","[14]|[289][2-9]|5[3-9]|7[2-4679]","$1-$2-$3"],["(\\d{3})(\\d{3})(\\d{4})","800","$1-$2-$3"],["(\\d{2})(\\d{4})(\\d{4})","[25-9]","$1-$2-$3"]].map(([pattern,leading,replacement])=>[new RegExp('^(?:'+pattern+')$'),new RegExp('^(?:'+leading+')'),replacement]);
function formatPhone(value){const raw=String(value||'').normalize('NFKC').trim();if(!raw)return '';if(/[^0-9\s()-]/.test(raw))return raw;const digits=raw.replace(/\D/g,'');if(digits.startsWith('0')&&!digits.startsWith('00')&&(digits.length===10||digits.length===11)){const national=digits.slice(1);for(const [pattern,leading,replacement] of jpPhoneFormats){if(leading.test(national)&&pattern.test(national))return '0'+national.replace(pattern,replacement)}}return raw}
normalizeRole(d);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>{const n=Number(String(v??'').normalize('NFKC').replace(/,/g,''));return Number.isFinite(n)&&n>=0?n:0};
const yen=v=>'¥'+v.toLocaleString('ja-JP',{maximumFractionDigits:0});
function newHistoryId(){return typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function prepareHistory(rows,draft,makeId=newHistoryId){const h=Array.isArray(rows)?rows.slice():[];const record=JSON.parse(JSON.stringify(draft));let i=record.historyId?h.findIndex(r=>r.historyId===record.historyId):-1;
if(i>=0&&numberOf(h[i])&&numberOf(record)&&numberOf(h[i])!==numberOf(record)){i=-1;record.historyId=''}
if(i<0&&!record.historyId&&record.shoot)i=h.findIndex(r=>!r.historyId&&r.shoot&&numberOf(r)===numberOf(record)&&String(r.projectNo||'')===String(record.projectNo||'')&&String(r.company||'')===String(record.company||'')&&String(r.project||'')===String(record.project||''));
record.historyId=(i>=0&&h[i].historyId)||record.historyId||makeId();if(i>=0)h[i]=record;else h.unshift(record);return {rows:h,record}}
const invoiceDates=x=>NoggyDates.raw(x.shootRanges,x.shoot,x.shootEnd);
function syncInvoiceDates(x){x.shootRanges=invoiceDates(x);x.shoot=NoggyDates.first(x.shootRanges);x.shootEnd=NoggyDates.last(x.shootRanges);return x}
const numberOf=x=>{const first=NoggyDates.first(invoiceDates(x))||NoggyDates.iso(x.issue);return first?first.replace(/-/g,'')+'V'+Math.max(1,Math.floor(num(x.version))):''};
const date=v=>String(v||'').replace(/-/g,'/');
// Multiply decimal strings before rounding to whole yen. Avoid e.g. 50 * 0.29 = 14.49999...
function lineYen(row){
 if(row.direct)return num(row.directYen);
 const parts=[row.unit,row.days].map(v=>String(v??'').normalize('NFKC').replace(/,/g,'').trim());
 if(parts.some(v=>!/^\d*\.?\d+$/.test(v)||v.length>28))return Math.round(num(row.unit)*num(row.days));
 const digits=parts.reduce((n,v)=>n+(v.split('.')[1]||'').length,0);
 const scale=10n**BigInt(digits),product=parts.reduce((n,v)=>n*BigInt(v.replace('.','')),1n);
 return Number((product+scale/2n)/scale);
}
const hasValue=v=>String(v??'').trim()!=='';
const isGross=r=>r.gross!=null;
const rateOf=r=>String(r.tax)==='8'?8:10;
function receiptLine(r){
 const rate=rateOf(r),gross=num(r.gross),estimated=!hasValue(r.receiptTax);
 const taxYen=estimated?Math.round(gross*rate/(100+rate)):num(r.receiptTax);
 const whole=v=>/^\d+$/.test(String(v??'').normalize('NFKC').replace(/,/g,'').trim())&&Number.isSafeInteger(num(v));
 const error=!whole(r.gross)||(!estimated&&!whole(r.receiptTax))||taxYen>gross;
 return {...r,tax:String(rate),gross,taxYen,estimated,error,amount:gross-taxYen};
}
function calculate(x){
 const priced=r=>hasValue(r.direct?r.directYen:r.unit);
 const labor=x.labor.filter(priced).map(r=>({...r,amount:lineYen(r)}));
 const equipment=x.equipment.filter(r=>hasValue(r.name)||priced(r)).map(r=>({...r,amount:lineYen(r)}));
 const expenses=x.expenses.filter(r=>hasValue(r.name)||hasValue(r.amount)||hasValue(r.gross)||hasValue(r.receiptTax)).map(r=>
  isGross(r)?receiptLine(r):{...r,amount:Math.round(num(r.amount)),tax:String(rateOf(r))});
 const sum=rows=>rows.reduce((s,r)=>s+r.amount,0);
 const l=sum(labor),e=sum(equipment),base=l+e,standardTax=Math.floor(base/10);
 const tax=x.originalTax?.base===base&&Number.isSafeInteger(x.originalTax.tax)&&x.originalTax.tax>=0&&Math.abs(x.originalTax.tax-standardTax)<=1?x.originalTax.tax:standardTax;
 const rates=['10','8'].filter(rate=>expenses.some(r=>r.tax===rate));
 const breakdown=rates.map(rate=>{
  const rows=expenses.filter(r=>r.tax===rate);
  const net=sum(rows),legacy=sum(rows.filter(r=>!isGross(r)));
  const vat=Math.floor(legacy*Number(rate)/100)+rows.reduce((s,r)=>s+(r.taxYen??0),0);
  return {rate,net,vat,gross:net+vat,estimated:rows.some(r=>r.estimated)};
 });
 const expense=sum(expenses),expenseTax=breakdown.reduce((s,r)=>s+r.vat,0),advance=expense+expenseTax;
 return {labor,equipment,expenses,l,e,base,tax,expense,expenseTax,advance,rates,breakdown,total:base+tax+advance};
}
function advanceSummary(c){
 if(!c.expenses.length)return [];
 if(!c.expenses.some(isGross))return [['立替金合計',c.expense],[taxLabel(c),c.expenseTax]];
 return [['立替金（税込）',c.advance]];
}
function checkReceiptTax(){
 const rows=calculate(d).expenses.filter(isGross);
 const possible=rows.filter(r=>!r.estimated&&Math.abs(r.taxYen-Math.round(r.gross*rateOf(r)/(100+rateOf(r))))>1);
 const notes=[];
 if(d.expenses.some(r=>!isGross(r)&&hasValue(r.amount)))notes.push('旧明細に税込額が未入力の行があります。旧税抜額から計算したまま進めます。');
 if(possible.length)notes.push(possible.length+'件で入力税額が税率からの目安と2円以上異なります。税率と領収書を確認してください。');
 return !notes.length||confirm(notes.join('\n')+'\n支払額は変わりません。このまま進めますか？');
}
function amountsValid(){
 for(const group of ['labor','equipment']){
  const index=d[group].findIndex(r=>{
   if(!r.direct)return false;
   const v=String(r.directYen??'').normalize('NFKC').trim();
   return !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v)||!Number.isSafeInteger(num(v));
  });
  if(index!==-1){
   saveNotice((group==='labor'?'人件費':'機材費')+'の'+(index+1)+'行目に金額を円単位で入力してください。',true);
   $('invoice').querySelector('[data-group="'+group+'"][data-i="'+index+'"][data-k="directYen"]')?.focus();
   return false;
  }
 }
 const c=calculate(d);
 if(c.expenses.some(r=>r.error)){
  saveNotice('立替金の税込額と消費税額を円単位で確認してください。税額は税込額以下にしてください。',true);return false;
 }
 return true;
}
const taxLabel=c=>'立替金消費税'+(c.rates.length===1?'（'+c.rates[0]+'%）':'');
const totalLabel=c=>c.expenses.length?'ご請求金額（税込・立替金含む）':'ご請求金額（税込）';
function plan(ctx,x){const c=calculate(x),pages=[];let p,y;
function newPage(first=false){p=[];pages.push(p);y=first?0:65;if(!first){t('請求書（続き）',26,30,13,true);t(numberOf(x),394,30,8,false,'right');line(26,48,394,48)}}
function t(v,x,y,size=8,bold=false,align='left',max=0,color='#222'){p.push(['t',String(v??''),x,y,size,bold,align,max,color])}
function line(x1,y1,x2,y2,color='#aaa',w=.5){p.push(['l',x1,y1,x2,y2,color,w])}
function rect(x,y,w,h,color){p.push(['r',x,y,w,h,color])}
function need(h){if(y+h>578){newPage();return true}return false}
function fitText(v,x,y,w,size=8,bold=false,align='left'){t(v,x,y,size,bold,align,w)}
newPage(true);
t('請求書',210,32,20,true,'center');
[['発行日',date(x.issue)],['請求番号',numberOf(x)],['登録番号',x.issuer.registration]].forEach((r,i)=>{t(r[0],285,51+i*12,7.5);fitText(r[1],327,51+i*12,67,7.5)});
fitText(x.company,26,87,210,13,true);fitText(x.contact?x.contact+' 様':x.company?'御中':'',26,103,210,10);
line(26,109,230,109,'#555',.7);
t(x.recipientZip?'〒'+x.recipientZip:'',26,121,7.5);fitText(x.recipientAddress,26,133,207,7.5);
const q=x.issuer;
line(251,94,394,94,'#999',.7);line(394,94,394,165,'#999',.7);line(394,165,251,165,'#999',.7);line(251,165,251,94,'#999',.7);
[q.name,q.zip?'〒'+q.zip:'',q.address,'℡：'+formatPhone(q.tel),'Mail：'+selectedMail(x)].forEach((v,i)=>fitText(v,257,106+i*12,x.sealId&&i<2?102:131,7.5));
t('下記の通り、ご請求申し上げます。',26,158,8);
rect(26,184,368,34,'#f0f1f2');t('ご請求金額',38,205,10,true);fitText(yen(c.total),350,206,220,23,true,'right');t('（税込）',384,205,8,false,'right');
const hasProjectNo=String(x.projectNo??'').trim()!=='';let detailY=242;
for(const r of [['案件名',x.project],...(hasProjectNo?[['案件番号',x.projectNo]]:[])]){t(r[0],27,detailY,8,true);fitText(r[1],98,detailY,296,8);line(26,detailY+5,394,detailY+5);detailY+=14}
if(ctx)ctx.font='600 9px sans-serif';const shootLines=ctx?.measureText?NoggyDates.displayLines(invoiceDates(x),ctx,286):NoggyDates.lines(invoiceDates(x),48);
for(let i=0;i<shootLines.length;){if(detailY+20>550){newPage();detailY=y}const count=Math.min(shootLines.length-i,Math.max(1,Math.floor((550-detailY-8)/13)));const height=count*13+9;rect(26,detailY-9,368,height,'#f3f4f5');t(i===0?'撮影日':'撮影日（続き）',33,detailY+3,8,true);for(let j=0;j<count;j++)fitText(shootLines[i+j],98,detailY+3+j*13,286,9,true);detailY+=height;i+=count}
y=detailY+10;
function section(title,head,rows,sum,kind){if(!rows.length)return;
function header(){if(kind==='labor')t('役職：'+roleName(x),394,y+5,8,false,'right');else t(title,26,y+5,9,true);
y+=9;rect(26,y,368,14,'#e3e5e7');head.forEach((r,i)=>t(r[0],r[1],y+10,7.8,true,r[2]));y+=14}
need(48);header();for(const [i,r] of rows.entries()){if(need(i===rows.length-1?30:15))header();
r.forEach((cell,j)=>{const h=head[j];fitText(cell,h[1],y+11,h[3],7.8,false,h[2])});line(26,y+15,394,y+15);y+=15}
t('小計',311,y+11,7.8,false,'right');fitText(yen(sum),326,y+11,60,8,true,'left');y+=20}
const common=[['単価',200,'left',60],['日数',311,'right',48],['金額',326,'left',60]];
function feeSection(kind,rows,sum){
 const labor=kind==='labor',onlyAmount=rows.every(r=>r.direct);
 const head=[[labor?'内容':'機材名',33,'left',onlyAmount?285:160],...(onlyAmount?[]:common.slice(0,2)),common[2]];
 const cells=rows.map(r=>{
  const values=[labor?'撮影助手費':r.name];
  if(!onlyAmount)values.push(r.direct?'':num(r.unit).toLocaleString('ja-JP'),r.direct?'':String(r.days??''));
  values.push(r.amount.toLocaleString('ja-JP'));
  return values;
 });
 section(labor?'':'機材費',head,cells,sum,kind);
}
feeSection('labor',c.labor,c.l);
feeSection('equipment',c.equipment,c.e);
if(c.expenses.length&&c.expenses.every(isGross)){
 const rows=c.expenses.map(r=>[date(r.date),r.name,r.tax+'%',r.gross.toLocaleString('ja-JP')]);
 section('立替金明細',[['日付',33,'left',60],['内容',99,'left',185],['税率',312,'right',30],['金額（税込）',326,'left',60]],rows,c.advance,'expenses');
}else if(c.expenses.some(isGross)){
 const rows=c.expenses.map(r=>[date(r.date),r.name,r.tax+'%',r.amount.toLocaleString('ja-JP')]);
 section('立替金明細',[['日付',33,'left',70],['内容',109,'left',166],['税率',312,'right',30],['金額（税抜）',326,'left',60]],rows,c.expense,'expenses');
}else{
section('立替金明細',[['日付',33,'left',89],['内容',130,'left',184],['金額（税抜）',326,'left',60]],c.expenses.map(r=>[date(r.date),r.name+(c.rates.length===2&&r.tax==='8'?' ※':''),r.amount.toLocaleString('ja-JP')]),c.expense,'expenses');
if(c.rates.length===2){need(12);t('※ 軽減税率対象',33,y-5,6.5)}
}
const summary=[['合計',c.base],['消費税（10%）',c.tax]];summary.push(...advanceSummary(c));
need(12*summary.length+62);line(26,y,394,y,'#444',.9);y+=12;
summary.forEach(r=>{t(r[0],242,y,8);t(yen(r[1]),386,y,8,false,'right');y+=12});
rect(26,y-3,368,23,'#353a40');t(totalLabel(c),36,y+12,8.7,true,'left',235,'#fff');t(yen(c.total),384,y+13,15,true,'right',120,'#fff');y+=33;
t('支払期日',26,y,8,true);t(date(x.due),94,y,8);line(26,y+6,394,y+6);y+=17;t('振込先',26,y,8,true);fitText(q.bank,94,y,300,7.2);return {pages}}
function draw(canvas,p,i,x,scale=1){canvas.width=Math.round(2480*scale);canvas.height=Math.round(3508*scale);const ctx=canvas.getContext('2d',{alpha:false});ctx.setTransform(canvas.width/420,0,0,canvas.height/594,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,420,594);ctx.textBaseline='alphabetic';
for(const a of p.pages[i]){if(a[0]==='t'){const [,v,x,y,size,bold,align,max,color]=a;ctx.font=(bold?'600 ':'400 ')+size+'px -apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';ctx.textAlign=align;ctx.fillStyle=color;if(max)ctx.fillText(v,x,y,max);else ctx.fillText(v,x,y)}else if(a[0]==='l'){ctx.strokeStyle=a[5];ctx.lineWidth=a[6];ctx.beginPath();ctx.moveTo(a[1],a[2]);ctx.lineTo(a[3],a[4]);ctx.stroke()}else{ctx.fillStyle=a[5];ctx.fillRect(a[1],a[2],a[3],a[4])}}
if(i===0&&x.sealId&&x.sealId===seal?.id&&sealImage){
 const width=sealImage.naturalWidth,height=sealImage.naturalHeight,k=24/Math.max(width,height);
 ctx.drawImage(sealImage,375-width*k/2,112-height*k/2,width*k,height*k);
}
if(p.pages.length>1){ctx.fillStyle='#555';ctx.font='7px sans-serif';ctx.textAlign='center';ctx.fillText((i+1)+' / '+p.pages.length,210,585)}}
const field=(k,label,type='text',obj=d,prefix='',wide=false,mode='')=>'<label class="invField'+(wide?' invWide':'')+'"><span>'+label+'</span><input type="'+type+'" aria-label="'+esc(label)+'" data-field="'+prefix+k+'" value="'+esc(obj[k])+'"'+(mode?' inputmode="'+mode+'"':'')+(type==='text'?' autocomplete="off"':'')+(prefix==='issuer.'&&k==='registration'&&obj[k]?' readonly aria-readonly="true" data-invoice-fixed="1"':'')+'></label>';
const cell=(k,v,i,group,type='text',mode='',label=k)=>'<input aria-label="'+esc(label)+'" type="'+type+'" '+(mode?'inputmode="'+mode+'" ':'')+'data-group="'+group+'" data-i="'+i+'" data-k="'+k+'" value="'+esc(v)+'">';
const labeled=(label,html,wide=false)=>'<label class="invField'+(wide?' invWide':'')+'"><span>'+label+'</span>'+html+'</label>';
function expenseFields(r,i){
 const input=(k,label)=>labeled(label,cell(k,r[k]??'',i,'expenses','text','numeric',label));
 return input('gross','支払額（税込・円）')+
  input('receiptTax','消費税（概算）')+
  '<small class="invWide" style="color:#476078;line-height:1.55" data-receipt-info="'+i+'"></small>';
}
function renderRows(k){const box=$('inv-'+k),rows=d[k];if(!rows.length){box.innerHTML='<div class="invEmpty">'+(k==='labor'?'撮影助手費の明細を追加できます。':k==='equipment'?'機材費の明細はありません。':'立替金の明細はありません。')+'</div>';return}
box.innerHTML=rows.map((r,i)=>{const title=k==='labor'?'撮影助手費':k==='equipment'?'機材':'立替金';const remove='<button type="button" class="invRemove" data-remove="'+k+'" data-i="'+i+'" aria-label="'+title+'の明細'+(i+1)+'を削除">×</button>';const head='<div class="invItemHead"><strong>'+title+' '+String(i+1).padStart(2,'0')+'</strong>'+(k==='expenses'?'':'<button type="button" class="quiet" style="margin-left:auto;font-size:12px;padding:5px 9px" data-price-mode="'+k+'" data-i="'+i+'">'+(r.direct?'単価×日数に戻す':'金額を直接入力')+'</button>')+remove+'</div>';
const fields=k==='expenses'?labeled('日付',cell('date',r.date,i,k,'date','','日付'))+labeled('税率','<select aria-label="税率" data-group="'+k+'" data-i="'+i+'" data-k="tax"><option value="10" '+(r.tax==='10'?'selected':'')+'>10%</option><option value="8" '+(r.tax==='8'?'selected':'')+'>8%</option></select>')+labeled('内容',cell('name',r.name,i,k,'text','','内容'),true)+expenseFields(r,i):(k==='equipment'?labeled('機材名',cell('name',r.name,i,k,'text','','機材名'),true):'')+(r.direct?labeled('金額（税抜・円）',cell('directYen',r.directYen??'',i,k,'text','numeric','金額（税抜・円）'),true):labeled('単価（円）',cell('unit',r.unit,i,k,'text','decimal','単価'))+labeled('日数',cell('days',r.days,i,k,'text','decimal','日数'))+'<div class="invItemAmount invWide"><span>金額</span><output data-amount="'+k+':'+i+'"></output></div>');
return '<div class="invItem">'+head+'<div class="invGrid">'+fields+'</div></div>'}).join('')}
function zipPanel(kind){const issuer=kind==='issuer';return '<div class="invZipBlock invWide"><div class="invZipLine">'+(issuer?field('zip','郵便番号','text',d.issuer,'issuer.',false,'numeric'):field('recipientZip','郵便番号','text',d,'',false,'numeric'))+'<button type="button" class="quiet invZipSearch" data-zip-retry="'+kind+'">住所検索</button></div><div class="invZipPanel" id="invZip-'+kind+'" role="status" aria-live="polite"></div></div>'}
const cardHead=(title,icon)=>'<div class="invCardHead"><span class="invSectionIcon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="'+icon+'"/></svg></span><h2>'+title+'</h2></div>';
const card=(title,icon,body)=>'<section class="listPaper invCard">'+cardHead(title,icon)+body+'</section>';
const grid=body=>'<div class="invGrid">'+body+'</div>';
const detailCard=(title,icon,key,add,sum,extra='')=>card(title,icon,extra+'<div id="inv-'+key+'" class="invItems"></div><div class="invFoot invDetailFoot"><button class="quiet" type="button" data-add="'+key+'">＋ '+add+'</button><strong id="'+sum+'"></strong></div>');
// Keep distinct offices and conflicting registrations selectable.
function pastRecipients(query){
 const R=NoggyRegistry,needle=R.name(query),target=R.identity(query),groups=new Map();
 if(!needle)return [];
 const invoices=get(HISTORY,[]),sales=get('noggy-tools-accounting-v1',{}).sales;
 function add(row,sale){
  const company=String((sale?row?.client:row?.company)||'').trim(),key=R.name(company);
  if(!key.includes(needle)&&!R.compatible(target,R.identity(company)))return;
  const address=String(row.recipientAddress||'').trim(),zip=formatZip(row.recipientZip);
  const no=R.number(row.clientInvoiceNo);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push({company,address,zip:zip.length===8?zip:'',no:/^T\d{13}$/.test(no)?no:'',since:row.regSince||'',date:String((sale?row.date:row.issue)||'')});
 }
 if(Array.isArray(invoices))invoices.forEach(r=>add(r,false));
 if(Array.isArray(sales))sales.forEach(r=>{add(r,true);if(r.invoiceSource)add(r.invoiceSource,false)});
 const results=[];
 for(const rows of groups.values()){
  rows.sort((a,b)=>b.date.localeCompare(a.date));
  const unique=values=>[...new Set(values.filter(Boolean))];
  const addresses=unique(rows.map(r=>R.addr(r.address))),numbers=unique(rows.map(r=>r.no));
  const seen=new Set();
  for(const r of rows){
   const addr=R.addr(r.address);
   if(!addr&&addresses.length&&(!r.no||rows.some(x=>x.address&&x.no===r.no)||(addresses.length===1&&numbers.length===1)))continue;
   const same=rows.filter(x=>R.addr(x.address)===addr);
   const choices=unique(same.map(x=>x.no));
   if(!r.no&&choices.length>1)continue;
   const no=r.no||choices[0]||(addresses.length===1&&numbers.length===1?numbers[0]:'');
   const zip=r.zip||same.find(x=>x.zip&&(!x.no||x.no===no))?.zip||'';
   const id=JSON.stringify([addr,no,addr?'':zip]);
   if(seen.has(id))continue;
   seen.add(id);
   results.push({...r,no,zip,since:no?rows.find(x=>x.no===no&&x.since)?.since||'':''});
  }
 }
 return results.sort((a,b)=>b.date.localeCompare(a.date));
}
let selectedRecipient=null;
function previousByNumber(no){
 const R=NoggyRegistry,rows=new Map();
 function add(x){
  if(!x||R.number(x.clientInvoiceNo)!==no)return;
  const company=String(x.company||x.client||'').trim(),address=String(x.recipientAddress||'').trim();
  if(!company)return;
  const zip=formatZip(x.recipientZip),key=company+'|'+address;
  if(!rows.has(key)||!rows.get(key).zip)rows.set(key,{company,address,zip:zip.length===8?zip:'',no,since:x.regSince||''});
 }
 const history=get(HISTORY,[]),sales=get('noggy-tools-accounting-v1',{}).sales;
 if(Array.isArray(history))history.forEach(add);
 if(Array.isArray(sales))sales.forEach(x=>{add(x.invoiceSource);if(!x.invoiceSource||R.number(x.invoiceSource.clientInvoiceNo)!==no)add(x)});
 return [...rows.values()];
}
async function searchNumber(select,online=false){
 cancelLookup();
 const token=regJob,R=NoggyRegistry,no=R.number(regInput().value);
 if(!/^T\d{13}$/.test(no)){regStatus('登録番号はT＋数字13桁、または数字13桁で入力してください。');regInput().focus();return}
 regInput().value=d.clientInvoiceNo=no;update();
 const saved=previousByNumber(no),panel=$('recipientRegStatus');
 function button(text,action){
  const b=document.createElement('button');
  b.type='button';b.className='quiet invZipChoice';
  b.style.cssText='display:block;width:100%;white-space:normal;text-align:left;overflow-wrap:anywhere';
  b.textContent=text;b.onclick=()=>{if(token===regJob)action()};panel.append(b);
 }
 function offer(r,source){
  const early=r.since&&d.issue&&d.issue<r.since;
  button([r.company,r.zip?'〒'+r.zip:'',r.address||'住所の記録なし',early?'発行日が登録日前です':''].filter(Boolean).join('　'),()=>{
   if(early){regStatus('登録日は'+r.since+'です。発行日を確認してください。');return}
   const same=!!r.address&&R.addr(r.address)===R.addr(d.recipientAddress);
   const zip=r.zip||(same?d.recipientZip:'');
   if((d.company&&R.name(d.company)!==R.name(r.company)||d.recipientAddress&&!same||d.recipientZip&&zip!==d.recipientZip)&&!confirm('会社名・郵便番号・住所を選んだ候補に置き換えますか？ 候補にない項目は空欄になります。'))return;
   select({...r,zip});
   regStatus(source+'から入力しました。'+(!zip?'郵便番号をご確認ください。':''));
  });
 }
 if(saved.length&&!online){
  regStatus('取引履歴から請求先を選択してください。');
  saved.forEach(r=>offer(r,'取引履歴'));
  button('国税庁の法人データでも検索',()=>searchNumber(select,true));return;
 }
 const order=[...new Set([R.part(R.addr(d.recipientAddress)),2,3,1,4,5].filter(Boolean))];
 let failure='';
 for(const [i,region] of order.entries()){
  if(token!==regJob)return;
  regStatus('法人データを検索中 '+(i+1)+'/5（初回は各地域約20MB）');
  button('検索を中止',()=>{cancelLookup();regStatus('検索を中止しました。')});
  try{
   const blob=await R.archive(region);
   if(token!==regJob)return;
   const data=await new Promise((resolve,reject)=>{
    const worker=regWorker=new Worker('./registry.js?v=139');
    function finish(value){
     worker.terminate();if(regWorker===worker)regWorker=null;
     if(value&&!value.error)resolve(value);else reject(Error('法人データを読めませんでした。'));
    }
    worker.onmessage=e=>finish(e.data);worker.onerror=()=>finish();
    worker.postMessage({blob,region,registration:no});
   });
   if(token!==regJob)return;
   const hit=data.records.find(x=>x.no===no);
   if(!hit)continue;
   const stamp=data.asOf.replace(/(....)(..)(..)/,'$1/$2/$3');
   const zip=saved.find(x=>x.zip&&R.addr(x.address)===R.addr(hit.loc))?.zip||'';
   regStatus('国税庁 '+stamp+' 時点 ｜ 選択して反映');
   offer({no,company:hit.title,address:hit.loc,since:hit.since,zip},'国税庁の法人データ');return;
  }catch(e){failure=e.message||'法人データを取得できませんでした。';if(failure.includes('ログイン'))break}
 }
 if(token===regJob)regStatus(failure||'該当する法人がありません。登録番号をご確認ください。');
}
function bindRecipients(){
 selectedRecipient=null;
 const panel=$('invRecipients'),input=$('invoice').querySelector('[data-field="company"]');
 input.autocomplete='off';
 input.setAttribute('aria-controls',panel.id);
 function close(){panel.replaceChildren()}
 function select(r){
  const old=zipJobs.recipient;
  clearTimeout(old?.timer);old?.controller?.abort();delete zipJobs.recipient;
  $('invZip-recipient').replaceChildren();
  const early=r.since&&d.issue&&d.issue<r.since;
  const fields={company:r.company,recipientZip:r.zip,recipientAddress:r.address,clientInvoiceNo:early?'':r.no};
  for(const [k,v] of Object.entries(fields)){
   d[k]=v;$('invoice').querySelector('[data-field="'+k+'"]').value=v;
  }
  selectedRecipient=fields;
  d.regAuto=!!d.clientInvoiceNo;d.regSince=r.since;
  close();cancelLookup();
  if(early)regStatus('登録日前の発行です。請求先の番号をご確認ください。');
  else if(d.clientInvoiceNo)regStatus('取引履歴の番号を入力しました。請求先をご確認ください。');
  else lookupRegistration();
  update();
 }
 function show(){
  close();
  const rows=pastRecipients(input.value);
  if(!rows.length)return;
  const title=document.createElement('small');title.textContent='過去の取引先から選択';panel.append(title);
  for(const r of rows){
   const btn=document.createElement('button');btn.type='button';btn.className='quiet invZipChoice';btn.style.flex='none';
   const name=document.createElement('strong'),detail=document.createElement('small');
   name.textContent=r.company;detail.style.display='block';
   detail.textContent=[r.zip?'〒'+r.zip:'',r.address,r.no].filter(Boolean).join('　')||'会社名のみ';
   btn.append(name,detail);btn.onclick=()=>select(r);panel.append(btn);
  }
 }
 $('regSearch').onclick=()=>searchNumber(select);
 regInput().onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();searchNumber(select)}};
 input.onfocus=show;input.oninput=show;
 input.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Escape')close();
  if(e.key==='ArrowDown'&&panel.querySelector('button')){e.preventDefault();panel.querySelector('button').focus()}
 };
 panel.onkeydown=e=>{
  if(e.key==='Escape'){input.focus();close()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();const next=e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling;
   if(next?.tagName==='BUTTON')next.focus();else if(e.key==='ArrowUp')input.focus();
  }
 };
}
function render(){syncInvoiceDates(d);normalizeRole(d);d.issuer={...profile(),...d.issuer};d.recipientZip=formatZip(d.recipientZip);d.issuer.zip=formatZip(d.issuer.zip);d.issuer.tel=formatPhone(d.issuer.tel);
const box=$('invoice');
const issue=card('発行情報','M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6',grid(field('issue','発行日','date')+field('version','バージョン','text',d,'',false,'numeric')));
const recipient=card('請求先','M4 21V5h16v16M9 21v-4h6v4M8 9h1m6 0h1M8 13h1m6 0h1',grid(field('company','会社名','text',d,'',true)+'<div id="invRecipients" class="invZipPanel invWide" style="max-height:32vh;overflow:auto" aria-live="polite"></div>'+field('contact','担当者','text',d,'',true)+zipPanel('recipient')+field('recipientAddress','住所','text',d,'',true)+field('clientInvoiceNo','登録番号（任意）','text',d,'',true)+'<div class="invWide" style="font-size:12px;overflow-wrap:anywhere"><button type="button" class="quiet" id="regSearch">番号で検索</button> <button type="button" class="quiet" id="regRetry">会社名・住所で照合</button><div id="recipientRegStatus" style="margin-top:6px" role="status"></div></div>'));
const project=card('案件情報','M3 7h7l2 2h9v11H3zM3 7V4h7l2 3',grid(field('project','案件名')+field('saleProject','売上名').replace('<input ','<input placeholder="空欄なら案件名と同じ" ')+field('projectNo','案件番号（任意）','text',d,'',true)+'<div id="invShootRanges" class="invWide"></div>'+field('due','支払期日','date',d,'',true)));
const role='<div class="invRoleBlock"><label class="invField"><span>役職</span><select data-field="role" aria-label="役職">'+roleOptions.map(v=>'<option '+(d.role===v?'selected':'')+'>'+v+'</option>').join('')+'</select></label><div id="invCustomRole" '+(d.role==='手入力'?'':'hidden')+'>'+field('roleCustom','役職（手入力）')+'</div></div>';
const labor=detailCard('撮影助手費','M4 7h16v13H4zM9 7V4h6v3M4 12h16','labor','明細追加','invLaborSum',role);
const equip=detailCard('機材費','M4 7h16v13H4zM8 7V4h8v3M4 11h16','equipment','機材追加','invEquipSum');
const expenses=detailCard('立替金明細','M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6','expenses','立替金追加','invExpenseSum');
const summary=card('集計','M5 4h14v16H5zM8 8h8M8 12h2m4 0h2M8 16h2m4 0h2','<div id="invSummary"></div>');
const issuerFields=field('department','所属','text',d.issuer,'issuer.')+field('name','氏名','text',d.issuer,'issuer.')+zipPanel('issuer')+field('address','住所','text',d.issuer,'issuer.',true)+field('tel','電話番号','tel',d.issuer,'issuer.',true)+field('mail','通常のメールアドレス','text',d.issuer,'issuer.',true)+field('lightupMail','株式会社ライトアップ用メールアドレス','text',d.issuer,'issuer.',true)+field('registration','登録番号（任意）','text',d.issuer,'issuer.',true)+field('bank','振込先','text',d.issuer,'issuer.',true);
const profileCard='<details class="listPaper invCard invProfile" id="invProfile"><summary>請求元・振込先設定</summary>'+grid(issuerFields+'<div class="invWide" id="invSeal" style="display:grid;gap:10px"></div>'+'<div class="invEffectiveMail">今回のメールアドレス<output id="invEffectiveMail"></output></div>')+'<div class="invFoot invProfileFoot"><button class="quiet" id="invImport">初期設定を読込</button><button class="primary" id="invDefault">デフォルト保存</button><input id="invFile" type="file" accept=".json,application/json" hidden></div></details>';
box.innerHTML='<div class="heading invHeading pageTitleBar"><h1>請求書作成</h1><div class="invHeadingActions"><button class="quiet" id="invNew">新規</button><button class="quiet" id="invSave">履歴保存</button></div></div><div id="invSaveNotice" class="invSaveNotice" role="status" aria-live="polite" hidden></div><div class="content invContent" id="invoiceContent"><section class="invHero"><small>ご請求金額（税込）</small><strong id="invTotal"></strong><span id="invNumber"></span></section><div class="invFormCards">'+issue+recipient+project+labor+equip+expenses+summary+profileCard+'</div><div id="invStatus" role="status"></div></div><div class="invActions"><button class="quiet" id="invImage">画像保存</button><button class="primary" id="invPDF">PDF保存</button></div>';
sealControls();bindRecipients();NoggyDates.mount($('invShootRanges'),d.shootRanges,rows=>{d.shootRanges=rows;syncInvoiceDates(d);update()},'撮影日（任意）');for(const k of ['labor','equipment','expenses'])renderRows(k);history();update(false);lookupRegistration()}
let noticeTimer=null;
function saveNotice(message,error=false){const el=$('invSaveNotice');if(!el)return;clearTimeout(noticeTimer);el.textContent=message;el.classList.toggle('invSaveError',error);el.hidden=false;if(!error)noticeTimer=setTimeout(()=>{if(el.isConnected)el.hidden=true},4000)}
function saveHistory(){if(!regValid())return false;try{const raw=localStorage.getItem(HISTORY),old=raw===null?[]:JSON.parse(raw);if(!Array.isArray(old))throw Error('履歴データを読み込めません');const next=prepareHistory(old,d);const encoded=JSON.stringify(next.rows);localStorage.setItem(HISTORY,encoded);if(localStorage.getItem(HISTORY)!==encoded)throw Error('履歴の保存を確認できません');d=next.record;const draftSaved=put(KEY,d);history();saveNotice('履歴に保存しました'+'（'+next.rows.length+'件）'+(draftSaved?'':'／編集中データの自動保存に失敗しました'));return true}catch(err){saveNotice('履歴保存に失敗しました。'+(err?.name==='QuotaExceededError'?'端末の保存容量が不足しています。':err?.name==='SecurityError'?'ブラウザの保存設定を確認してください。':'端末の保存設定・空き容量を確認してください。'),true);return false}}
let shownHistory;function history(){const list=$('invHistory');if(!list)return;const a=get(HISTORY,[]);shownHistory=JSON.stringify(a);list.innerHTML=a.length?a.map((r,i)=>'<article class="invHistoryRow"><button type="button" class="invHistoryOpen" data-history="'+i+'"><strong>'+esc(r.project||'案件名未入力')+'</strong><span>'+esc(r.company||'請求先未入力')+'</span><span class="invHistoryMeta">'+esc(numberOf(r)||'請求番号未設定')+'　'+esc(NoggyDates.label(invoiceDates(r)))+'</span><span class="invHistoryAmount">'+esc(yen(calculate(r).total))+'</span></button><button type="button" class="quiet invHistoryDelete" data-delhistory="'+i+'" aria-label="この請求書を履歴から削除">削除</button></article>').join(''):'<p class="invHistoryEmpty">履歴はありません。</p>'}
function openHistory(){const modal=$('invHistoryDialog');history();if(!modal.open)modal.showModal()}
function bindHistory(){const modal=$('invHistoryDialog');$('closeInvHistory').onclick=()=>modal.close();modal.addEventListener('click',e=>{const btn=e.target.closest('button');if(!btn)return;const a=btn.dataset;if(a.history!==undefined){const r=get(HISTORY,[])[+a.history];if(!r)return;const loaded=JSON.stringify(r);const saved=get(HISTORY,[]);const isDirty=!saved.some(item=>JSON.stringify(item)===JSON.stringify(d));const hasData=!!(d.project||d.saleProject||d.company||d.shoot||d.projectNo||d.contact||d.labor.some(r=>hasValue(r.unit)||hasValue(r.directYen))||d.equipment.length||d.expenses.length);if(isDirty&&hasData&&JSON.stringify(d)!==loaded&&!confirm('現在の未保存の入力内容は置き換わります。履歴の請求書を開きますか？'))return;d=JSON.parse(loaded);modal.close();render();update();$('invoiceContent').scrollTop=0;return}if(a.delhistory!==undefined&&confirm('この請求書を履歴から削除しますか？')){const h=get(HISTORY,[]);if(JSON.stringify(h)!==shownHistory){history();alert('履歴が変更されました。内容をご確認ください。');return}const item=h[+a.delhistory];if(!item||!NoggyExpense.preserveInvoice(item,h))return;h.splice(+a.delhistory,1);if(put(HISTORY,h))history();else alert('履歴を削除できませんでした。')}})}
function update(save=true){const role=$('invCustomRole');if(role)role.hidden=d.role!=='手入力';if($('invEffectiveMail'))$('invEffectiveMail').textContent=selectedMail(d)||'未設定';const c=calculate(d);$('invTotal').textContent=yen(c.total);$('invNumber').textContent=numberOf(d)||'発行日を入力してください';$('invLaborSum').textContent='小計 '+yen(c.l);$('invEquipSum').textContent='小計 '+yen(c.e);$('invExpenseSum').textContent='税込 '+yen(c.advance);
d.expenses.forEach((r,i)=>{
 const info=$('invoice').querySelector('[data-receipt-info="'+i+'"]');
 const input=$('invoice').querySelector('[data-group="expenses"][data-i="'+i+'"][data-k="receiptTax"]');
 if(!info||!input)return;
 input.disabled=!isGross(r);
 if(!isGross(r)){
  info.textContent='旧明細の税抜額 '+yen(num(r.amount))+' を集計中です。領収書の税込額を入力すると置き換わります。';
  info.style.color='#874514';
  return;
 }
 info.style.color='#476078';
 const row=receiptLine(r);
 input.placeholder=hasValue(r.gross)?'目安 '+Math.round(row.gross*rateOf(r)/(100+rateOf(r))):'任意';
 info.textContent=!hasValue(r.gross)?'領収書の税込額を入力してください。税率が混在する場合は税率別に明細を追加します。':row.error?'税込額と税額を確認してください。':'税抜 '+yen(row.amount)+' ／ '+(row.estimated?'推定税額 ':'記載税額 ')+yen(row.taxYen);
});
for(const k of ['labor','equipment'])d[k].forEach((r,i)=>{const o=$('invoice').querySelector('[data-amount="'+k+':'+i+'"]');if(o)o.textContent=yen(lineYen(r))});
const sums=[['合計',c.base],['消費税（10%）',c.tax]];if(c.expenses.length)sums.push(['立替金（税込）',c.advance]);sums.push([totalLabel(c),c.total]);$('invSummary').innerHTML=sums.map(([k,v],i)=>'<div class="invFoot '+(i===sums.length-1?'invGrand':'')+'"><span>'+k+'</span><strong>'+yen(v)+'</strong></div>').join('');if(hasValue(d.originalInvoice)&&num(d.originalInvoice)!==c.total){
 const warning=document.createElement('p');warning.style.color='#a33129';
 warning.textContent='元の売上の請求額 '+yen(num(d.originalInvoice))+' と異なります。明細を確認してください。';
 $('invSummary').append(warning);
}
if(save)put(KEY,d);window.NoggyPreview?.refresh('invoice')}
const zipJobs={},zipCache=new Map();
function zipValue(kind){return kind==='issuer'?d.issuer.zip:d.recipientZip}
function addressValue(kind){return kind==='issuer'?d.issuer.address:d.recipientAddress}
function useAddress(kind,value){if(kind==='issuer')d.issuer.address=value;else d.recipientAddress=value;const field=$('invoice').querySelector('[data-field="'+(kind==='issuer'?'issuer.address':'recipientAddress')+'"]');if(field)field.value=value;if(kind==='recipient')lookupRegistration(true);update()}
function showZip(kind,values){const el=$('invZip-'+kind);if(!el)return;el.replaceChildren();if(!values.length){el.textContent='該当する住所がありません。手入力してください。';return}const caption=document.createElement('small');caption.textContent='住所候補を選択し、番地・建物名・階数を追記してください。';el.append(caption);
for(const v of values){const b=document.createElement('button');b.type='button';b.className='quiet invZipChoice';b.textContent=v;b.onclick=()=>{const old=addressValue(kind)||'';if(old&&old!==v&&!old.startsWith(v)&&!confirm('入力済みの住所を候補で置き換えますか？'))return;useAddress(kind,old.startsWith(v)?old:v);el.textContent='住所を入力しました。番地等を追記してください。'};el.append(b)}}
function lookupZip(kind,force=false){const code=formatZip(zipValue(kind)).replace('-','');const prev=zipJobs[kind];if(prev?.code===code&&!force)return;if(prev?.timer)clearTimeout(prev.timer);prev?.controller?.abort();const job={code,controller:null,timer:null};zipJobs[kind]=job;const el=$('invZip-'+kind);if(!el)return;el.textContent='';if(code.length!==7){if(force)el.textContent='郵便番号を7桁入力してください。';return}
job.timer=setTimeout(async()=>{if(zipJobs[kind]!==job)return;try{el.textContent='住所候補を検索中…';if(zipCache.has(code)){showZip(kind,zipCache.get(code));return}
const controller=new AbortController();job.controller=controller;const timeout=setTimeout(()=>controller.abort(),8000);let data;try{const res=await fetch('https://zipcloud.ibsnet.co.jp/api/search?zipcode='+encodeURIComponent(code),{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});if(!res.ok)throw Error('HTTP '+res.status);data=await res.json()}finally{clearTimeout(timeout)}
if(zipJobs[kind]!==job||el!==$('invZip-'+kind))return;if(data.status!==200)throw Error('検索できませんでした');const values=[...new Set((data.results||[]).map(r=>[r.address1,r.address2,r.address3].join('')).filter(Boolean))];zipCache.set(code,values);showZip(kind,values)
}catch(err){if(zipJobs[kind]===job&&el===$('invZip-'+kind))el.textContent='住所検索が利用できません。再検索または手入力してください。'}},250)}
let regWorker,regTimer,regJob=0;
function cancelLookup(){
 clearTimeout(regTimer);regTimer=null;regWorker?.terminate();regWorker=null;regJob++;
}
function regStatus(message){
 const el=$('recipientRegStatus');if(el)el.textContent=message;
}
function regInput(){return $('invoice').querySelector('[data-field="clientInvoiceNo"]')}
function regValid(){
 if(!amountsValid())return false;
 const no=NoggyRegistry.number(d.clientInvoiceNo);
 if(no&&!/^T\d{13}$/.test(no)){saveNotice('請求先のインボイス番号をT＋数字13桁で入力してください。',true);regInput()?.focus();return false}
 d.clientInvoiceNo=no;if(regInput())regInput().value=no;return true;
}
function lookupRegistration(reset=false){
 cancelLookup();
 const token=regJob,R=NoggyRegistry,company=R.name(d.company),address=R.addr(d.recipientAddress),region=R.part(address);
 if(reset&&d.regAuto){d.clientInvoiceNo='';d.regAuto=false;delete d.regSince;regInput().value=''}
 if(d.clientInvoiceNo){regStatus(d.regAuto?'自動入力済み。請求先と番号をご確認ください。':'「番号で検索」で請求先を探せます。');return}
 if(!company||!address){regStatus('会社名と本店住所を入力すると照合します。');return}
 const history=get(HISTORY,[]);
 const known=new Set((Array.isArray(history)?history:[]).filter(x=>R.name(x.company)===company&&R.addr(x.recipientAddress)===address&&/^T\d{13}$/.test(x.clientInvoiceNo)).map(x=>x.clientInvoiceNo));
 const fill=(no,note,since='')=>{
  if(token!==regJob||d.clientInvoiceNo)return;
  d.clientInvoiceNo=no;d.regAuto=true;d.regSince=since;regInput().value=no;regStatus(note);update();
 };
 if(known.size===1){
  const no=[...known][0],since=history.find(x=>x.clientInvoiceNo===no&&x.regSince)?.regSince||'';
  if(since&&d.issue&&d.issue<since){regStatus('登録日前の発行です。請求先の番号をご確認ください。');return}
  fill(no,'同じ会社名・住所の請求履歴から入力しました。',since);return
 }
 if(!region||!/[0-9]/.test(address)){regStatus('都道府県から番地まで入力してください。');return}
 regStatus('法人の登録情報を照合します。初回は地域ごとに約20MBを取得します。');
 regTimer=setTimeout(async()=>{
  try{
   const blob=await R.archive(region);
   if(token!==regJob)return;
   regStatus('国税庁の登録データを照合中…');
   regTimer=null;const worker=regWorker=new Worker('./registry.js?v=139');
   const stop=()=>{worker.terminate();if(worker===regWorker)regWorker=null};
   worker.onerror=()=>{stop();if(token===regJob)regStatus('照合できません。番号を手入力してください。')};
   worker.onmessage=({data})=>{
    stop();if(token!==regJob)return;
    if(data.error){regStatus('データを読めませんでした。番号を手入力してください。');return}
    const stamp=data.asOf.replace(/(....)(..)(..)/,'$1/$2/$3');
    if(!data.records.length){regStatus('該当する法人がありません。会社名・本店住所を確認してください。');return}
    if(data.records.length>1){
     regStatus('同じ住所に複数の候補があります。請求先を選択してください。');
     const panel=$('recipientRegStatus');
     for(const r of data.records){
      const b=document.createElement('button');
      b.type='button';b.className='quiet invZipChoice';
      b.disabled=!!d.issue&&d.issue<r.since;
      b.textContent=[r.title,r.loc,r.no,b.disabled?'発行日時点で未登録':''].filter(Boolean).join('　');
      b.onclick=()=>fill(r.no,'国税庁 '+stamp+' 時点 ｜ '+r.title+'　'+r.loc,r.since);
      panel.append(b);
     }
     return;
    }
    const r=data.records[0];
    if(d.issue&&d.issue<r.since){regStatus('登録日は'+r.since+'です。発行日時点の登録状況をご確認ください。');return}
    fill(r.no,'国税庁 '+stamp+' 時点 ｜ '+r.title+'　'+r.loc,r.since);
   };
   worker.postMessage({blob,company,address,region,rawName:d.company});
  }catch(e){if(token===regJob){regTimer=null;regStatus(e.message||'照合できません。手入力してください。')}}
 },850);
}
function transferSale(){
 syncInvoiceDates(d);
 if(!NoggyDates.valid(invoiceDates(d))){alert('撮影日の開始日・終了日を確認してください。');return}
 if(!NoggyDates.iso(d.issue)||!NoggyDates.iso(d.due)||!d.company.trim()||!d.project.trim()){
  alert('発行日・支払期日・会社名・案件名を確認してください。');return
 }
 if(!regValid()||!checkReceiptTax())return;
 if(!d.clientInvoiceNo&&(regWorker||regTimer)&&!confirm('登録番号を照合中です。番号を空欄のまま転記しますか？'))return;
 const c=calculate(d);
 if(![c.l,c.e,c.expense,c.expenseTax,c.tax,c.total].every(x=>Number.isSafeInteger(x)&&x>=0)||!c.total){alert('請求金額を確認してください。');return}
 const link=d.saleLink||d.historyId||newHistoryId();
 const fields={date:d.issue,dueDate:d.due,clientInvoiceNo:d.clientInvoiceNo,client:d.company.trim(),shootStart:d.shoot,project:String(d.saleProject||'').trim()||d.project.trim(),invoice:String(c.total),labor:String(c.l),equipment:String(c.e),advance:String(c.advance),advanceBreakdown:c.breakdown,advanceInclusive:true,serviceTax:String(c.tax)};
 const saved=NoggyExpense.transferSale(fields,link,d);
 if(saved){
  d.saleLink=saved.link;
  if(hasValue(d.originalInvoice)){d.originalInvoice=fields.invoice;update(false)}
  const ok=put(KEY,d);
  const message=saved.message+(ok?'':' 下書きは保存できませんでした。売上記録から開き直してください。');
  saveNotice(message,!ok);alert(message);
 }
}
function draftFromSale(row){
 const direct=value=>({direct:true,directYen:String(value),unit:'',days:''});
 const draft={...fresh(),issue:row.date,due:row.dueDate||'',shoot:row.shootStart||'',
  company:row.client,clientInvoiceNo:row.clientInvoiceNo||'',project:row.project,
  role:'手入力',roleCustom:'',saleLink:'from-sale:'+row.id,originalInvoice:row.invoice,
  labor:[direct(row.labor)],equipment:num(row.equipment)?[{name:'機材費',...direct(row.equipment)}]:[],
  expenses:num(row.advance)?[{date:'',name:'立替金',gross:String(row.advance),tax:'10',receiptTax:''}]:[]};
 const base=num(row.labor)+num(row.equipment);
 // Preserve the original one-yen rounding only while the imported base is unchanged.
 if(hasValue(row.serviceTax)&&Number.isSafeInteger(num(row.serviceTax))&&Math.abs(num(row.serviceTax)-Math.floor(base/10))<=1)
  draft.originalTax={base,tax:num(row.serviceTax)};
 return draft;
}
function editFromSale(source,link){
 const next={...fresh(),...JSON.parse(JSON.stringify(source)),saleLink:link};
 const current=JSON.stringify(d);
 const hasData=d.project||d.company||d.shoot||d.contact||d.projectNo||d.saleProject||d.recipientAddress||d.recipientZip||d.clientInvoiceNo||d.equipment.length||d.expenses.length||d.labor.some(r=>hasValue(r.unit)||hasValue(r.directYen));
 if(hasData&&current!==JSON.stringify(next)&&!confirm('作成中の請求書を置き換えます。未保存の変更は失われます。売上の請求書を開きますか？'))return false;
 cancelLookup();d=next;
 document.querySelector('nav button[data-tab="1"]').click();
 render();$('invoiceContent').scrollTop=0;
 if(put(KEY,d))saveNotice('編集後は「売上記録に転記」でこの売上を更新できます。');
 else saveNotice('下書きを保存できませんでした。空き容量を確認してください。',true);
 return true;
}
function init(){render();
 function dismiss(e){
  const panel=$('invRecipients');
  if(panel?.childElementCount&&!panel.contains(e.target)&&e.target.dataset?.field!=='company'&&!e.target.closest?.('label')?.querySelector('[data-field="company"]'))panel.replaceChildren();
 }
 document.addEventListener('pointerdown',dismiss,true);
 document.addEventListener('focusin',dismiss,true);
 bindHistory();const box=$('invoice');function input(e){const t=e.target,k=t.dataset.field;if(k){
 const repeatChange=e.type==='change'&&d[k]===t.value;
 if(k==='company'&&selectedRecipient&&NoggyRegistry.name(t.value)!==NoggyRegistry.name(selectedRecipient.company)){
  for(const field of ['recipientZip','recipientAddress']){
   if(d[field]===selectedRecipient[field]){d[field]='';box.querySelector('[data-field="'+field+'"]').value=''}
  }
  selectedRecipient=null;
 }
 if(k==='company'&&d.clientInvoiceNo&&d.company&&NoggyRegistry.name(t.value)!==NoggyRegistry.name(d.company)){
  d.clientInvoiceNo='';d.regAuto=false;delete d.regSince;regInput().value='';
 }
 if(k==='issuer.registration'&&t.dataset.invoiceFixed){t.value=d.issuer.registration;return}if(k==='recipientZip'||k==='issuer.zip'){const v=formatZip(t.value);t.value=v;if(k==='issuer.zip')d.issuer.zip=v;else d.recipientZip=v;lookupZip(k==='issuer.zip'?'issuer':'recipient')}else if(k==='issuer.tel'){const v=formatPhone(t.value);t.value=v;d.issuer.tel=v}else if(k.startsWith('issuer.'))d.issuer[k.slice(7)]=t.value;else d[k]=t.value;
 if((k==='company'||k==='recipientAddress'||k==='issue')&&!repeatChange)lookupRegistration(true);
 if(k==='clientInvoiceNo'&&!repeatChange){cancelLookup();d.regAuto=false;delete d.regSince;regStatus('「番号で検索」で請求先を探せます。');if(e.type==='change'){d[k]=NoggyRegistry.number(t.value);t.value=d[k]}}
 update()}else if(t.dataset.group){const row=d[t.dataset.group][Number(t.dataset.i)],key=t.dataset.k;
 if(t.dataset.group==='expenses'&&key==='gross'&&!isGross(row)){
  if(!hasValue(t.value))return;
  delete row.amount;row.receiptTax='';
 }
 row[key]=t.value;update()}}
box.addEventListener('input',input);box.addEventListener('change',input);
box.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset;
if(a.priceMode){
 const k=a.priceMode,row=d[k][+a.i];
 row.direct=!row.direct;
 if(row.direct&&row.directYen==null&&hasValue(row.unit)&&hasValue(row.days))row.directYen=String(lineYen({...row,direct:false}));
 renderRows(k);update();
 $('inv-'+k).querySelector('[data-i="'+a.i+'"][data-k="'+(row.direct?'directYen':'unit')+'"]')?.focus();
 return;
}
if(a.zipRetry){lookupZip(a.zipRetry,true);return}if(a.add){const k=a.add;d[k].push(k==='labor'?{unit:'',days:'1'}:k==='equipment'?{name:'',unit:'',days:'1'}:{date:d.shoot||today(),name:'',gross:'',receiptTax:'',tax:'10'});renderRows(k);update();return}
if(a.remove){d[a.remove].splice(+a.i,1);renderRows(a.remove);update();return}
switch(b.id){case 'regRetry':if(!d.clientInvoiceNo||confirm('現在の番号をクリアして再照合しますか？')){d.regAuto=true;lookupRegistration(true);update()}break;case 'invNew':if(confirm('新しい請求書を作成しますか？現在の内容は履歴保存ボタンで履歴に残せます。')){d=fresh();d.sealId=seal?.id||"";render();update()}break;
case 'invSave':saveHistory();break;
case 'invDefault':if(put(PROFILE,d.issuer))$('invStatus').textContent='請求元・振込先の既定値を端末に保存しました。';break;
case 'invImport':$('invFile').click();break;
case 'invPDF':case 'invImage':if(!regValid()||!checkReceiptTax())break;if(!NoggyDates.valid(invoiceDates(d))){saveNotice('撮影日の開始日・終了日を確認してください。',true);break}NoggyExport.openInvoice(b.id==='invPDF'?'pdf':'png',JSON.parse(JSON.stringify(d)));break;
}});
box.addEventListener('change',async e=>{if(e.target.id!=='invFile')return;try{const f=e.target.files[0];if(!f)return;const v=JSON.parse(await f.text());if(v.kind==='noggy-invoice-mail-settings'){if(typeof v.mail!=='string'||typeof v.lightupMail!=='string'||!v.mail.includes('@')||!v.lightupMail.includes('@'))throw Error('メールアドレス設定が不正です');const mails={mail:v.mail,lightupMail:v.lightupMail};if(put(PROFILE,{...profile(),...mails})){d.issuer={...d.issuer,...mails};render();update();$('invProfile').open=true;$('invStatus').textContent='メールアドレス2件を既定値に追加しました。'}return}const p={...blankProfile};for(const [k] of fields){if(typeof v[k]!=='string'){if(k==='lightupMail')continue;throw Error('設定項目が不足しています')}p[k]=v[k]}p.zip=formatZip(p.zip);p.tel=formatPhone(p.tel);d.issuer=p;if(put(PROFILE,p)){render();update();$('invProfile').open=true;$('invStatus').textContent='初期設定を読み込み、端末に保存しました。'}}catch(err){$('invStatus').textContent='初期設定を読み込めません：'+err.message}});
}
function resetDraft(){if(!confirm('現在の請求書の入力をリセットしますか？ 保存済み履歴と請求元の既定値は保持します。'))return;d=fresh();d.sealId=seal?.id||"";render();update()}
return {init,readySeal,draftFromSale,editFromSale,transferSale,resetDraft,invoiceDates,syncInvoiceDates,openHistory,prepareHistory,calculate,plan,draw,numberOf,formatZip,formatPhone,selectedMail,roleName,normalizeRole,previewData:()=>JSON.parse(JSON.stringify(d))};
})();
NoggyInvoice.init();
