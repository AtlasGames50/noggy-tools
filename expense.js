'use strict';
window.NoggyExpense=(()=>{
const key='noggy-tools-accounting-v1',tabs=[['sales','売上記録'],['expenses','経費記録'],['advances','立替記録'],['summary','確定申告'],['master','マスタ']];
const standard='給料賃金 外注工賃 減価償却費 貸倒金 地代家賃 利子割引料 租税公課 荷造運賃 水道光熱費 旅費交通費 通信費 広告宣伝費 接待交際費 損害保険料 修繕費 消耗品費 福利厚生費 雑費'.split(' ');
const aliases=new Map(Object.entries({'交通費':'旅費交通費','交際費':'接待交際費','広告費':'広告宣伝費','給与賃金':'給料賃金','家代家賃':'地代家賃','減価償却':'減価償却費'}));
const canonical=name=>aliases.get(name)||name;
const categoryDefaults=standard.map(name=>[name,null]);
function categories(rows=[]){
 return [...new Set([...standard,...state.master.categories.map(x=>canonical(x.name)),...rows.map(r=>canonical(r.category))])];
}
function rateFor(name){
 const list=state.master.categories;
 return (list.find(x=>x.name===name)||list.find(x=>canonical(x.name)===name))?.rate??'';
}
function breakdown(rows){
 return categories(rows).map(name=>{
  const entries=rows.filter(r=>canonical(r.category)===name);
  return {name,entries,total:sum(entries,costCalc)};
 });
}
function summaryRows(rows){
 const list=breakdown(rows);
 return '<section class="acctCard"><div class="receiptHead"><h2>収支内訳書 ｜ 経費</h2><button class="quiet" id="monthlyCsv">月別CSV</button></div><p class="acctNote">按分後の金額です。科目を開くと明細を確認できます。</p>'+
 list.map(({name,entries,total},i)=>(i===18?'<h3>独自科目・申告先を確認</h3>':'')+
 '<details class="taxDetails"><summary>'+esc(name)+' <small>'+entries.length+'件</small><strong>'+money(total)+'</strong></summary>'+
 entries.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(r=>'<button class="taxRow" data-tax-edit="'+esc(r.id)+'"><small>'+esc(r.date)+'</small><span>'+esc(r.content)+'</span><b>'+money(costCalc(r))+'</b></button>').join('')+(!entries.length?'<p class="acctNote">記録なし</p>':'')+'</details>').join('')+'</section>';
}
function exportMonthly(){
 const rows=filter('expenses'), months=Array.from({length:12},(_,i)=>i+1);
 const years=year==='all'?[...new Set(rows.map(r=>recordYear('expenses',r)))].sort():[year];
 const csv=[['年','経費科目',...months.map(m=>m+'月'),'年間合計']];
 for(const y of years){
  const group=rows.filter(r=>recordYear('expenses',r)===y);
  for(const {name,entries,total} of [...breakdown(group),{name:'経費計',entries:group,total:sum(group,costCalc)}]){
   csv.push([y,name,...months.map(m=>sum(entries.filter(r=>Number(r.date.slice(5,7))===m),costCalc)),total]);
  }
 }
 const quote=v=>'"'+String(v).replace(/^([\s]*[=+@-])/,"'$1").replaceAll('"','""')+'"';
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 a.download='Noggy_経費_'+year+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
const defaultMaster=()=>({categories:categoryDefaults.map(([name,rate])=>({name,rate:rate===null?'':String(rate)})),payments:['現金','クレジットカード','交通系ICカード','スマホ決済'],receipts:['銀行振込','現金手渡し'],contents:[]});
const empty=()=>({sales:[],expenses:[],advances:[],master:defaultMaster()});
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const num=v=>v!==''&&v!=null&&Number.isFinite(Number(v))?Number(v):null;
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
const money=v=>v==null?'—':'¥'+Number(v).toLocaleString('ja-JP',{maximumFractionDigits:2});
const signedMoney=v=>v==null?'—':v===0?'±0円':(v>0?'+':'-')+Math.abs(v).toLocaleString('ja-JP',{maximumFractionDigits:2})+'円';
const sum=(a,f)=>round(a.reduce((n,r)=>n+(f(r)??0),0));
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
let snapshot=null,state=empty(),active='sales',year='all',edit=null,root,dlg,loadFailed=false;
function restore(){try{const raw=localStorage.getItem(key);snapshot=raw;if(raw){const x=JSON.parse(raw);if(!x||!['sales','expenses','advances'].every(k=>Array.isArray(x[k]))||!x.master||!['categories','payments','receipts','contents'].every(k=>Array.isArray(x.master[k])))throw Error('保存形式');state=x;for(const name of standard)if(!state.master.categories.some(c=>canonical(c.name)===name))state.master.categories.push({name,rate:''})}}catch{loadFailed=true}}
function commit(next){if(loadFailed){alert('保存データを読み込めなかったため、上書きを中止しました。');return false}try{if(localStorage.getItem(key)!==snapshot){alert('他の画面または同期で記録が変更されました。再読み込みしてください。');return false}const serialized=JSON.stringify(next);localStorage.setItem(key,serialized);snapshot=serialized;state=next;return true}catch{alert('端末への保存に失敗しました。空き容量を確認してください。');return false}}
const clone=x=>JSON.parse(JSON.stringify(x));
// New records store reimbursable advances as a single tax-inclusive amount.
function normalizeSale(r){
 if(r.advanceInclusive===true)return r;
 const labor=num(r.labor),advance=num(r.advance)??0,rate=Number(r.advanceTaxRate??10),oldTax=num(r.tax);
 const oldCombined=r.laborTax===undefined&&r.advanceTax===undefined&&oldTax!==null;
 const laborTax=oldCombined?(labor===null?oldTax:Math.min(oldTax,round(labor*.1))):num(r.laborTax);
 const advanceTax=oldCombined?round(oldTax-laborTax):(num(r.advanceTax)??round(advance*rate/100));
 const next={...r,advanceInclusive:true,equipment:r.equipment??'0',advance:String(round(advance+advanceTax)),serviceTax:laborTax===null?'':String(laborTax),legacyReview:true};
 delete next.tax;delete next.laborTax;delete next.advanceTax;delete next.advanceTaxRate;return next;
}
function priorBasis(row){
 const reg=v=>String(v||'').normalize('NFKC').toUpperCase().replace(/[\s-]/g,'').replace(/^(\d{13})$/,'T$1');
 const name=v=>String(v||'').normalize('NFKC').toUpperCase().replace(/\s/g,'');
 const id=reg(row.clientInvoiceNo),company=name(row.client);
 if(id&&!/^T\d{13}$/.test(id))return 'labor';
 if(!id&&!company)return 'labor';
 const same=state.sales.filter(x=>x.id!==row.id&&(id?reg(x.clientInvoiceNo)===id:name(x.client)===company));
 if(!id&&new Set(same.map(x=>reg(x.clientInvoiceNo)).filter(Boolean)).size>1)return 'labor';
 const last=same.filter(x=>x.withholding==='あり').reverse().sort((a,b)=>(b.basisSavedAt||0)-(a.basisSavedAt||0)||b.date.localeCompare(a.date))[0];
 return last?.withholdingBasis==='combined'?'combined':'labor';
}
function basisSelect(r){
 const basis=r.withholdingBasis||'labor';
 return '<label id="acctBasis"><span>源泉徴収の対象（税抜）</span><select data-field="withholdingBasis">'+opt('labor','人件費のみ',basis)+opt('combined','人件費＋機材費',basis)+'</select></label>';
}
function saleCalc(raw){
 const r=normalizeSale(raw),labor=num(r.labor),equipment=num(r.equipment)??0,advance=num(r.advance)??0,invoice=num(r.invoice),serviceBase=labor===null?null:round(labor+equipment);
 const standardTax=serviceBase===null?null:Math.floor(serviceBase/10);
 const residual=invoice===null||serviceBase===null?null:round(invoice-serviceBase-advance);
 // Keep explicit amounts, including zero. Only reconcile a one-yen rounding difference on new manual entries.
 const reconcile=r.matchInvoice===true&&!r.saleLink&&serviceBase>0&&Number.isSafeInteger(residual)&&residual>=0&&Math.abs(residual-standardTax)<=1;
 const tax=num(r.serviceTax)??(reconcile?residual:standardTax),calculatedInvoice=serviceBase===null||tax===null?null:round(serviceBase+tax+advance);
 const base=r.withholdingBasis==='combined'?serviceBase:labor;
 const autoWithheld=base===null?null:Math.floor((Math.min(base,1000000)*1021+Math.max(0,base-1000000)*2042)/10000);
 const withheld=r.withholding==='あり'?(num(r.withheld)??autoWithheld):r.withholding==='なし'?0:null,received=num(r.received),expected=(invoice??calculatedInvoice)===null||withheld===null?null:round((invoice??calculatedInvoice)-withheld),difference=received===null||expected===null?null:round(received-expected);
 return {standardTax,residual,labor,equipment,serviceBase,withholdingBase:base,advance,invoice,tax,calculatedInvoice,legacy:!!r.legacyReview,withheld,received,expected,difference,paid:!!r.paidDate};
}
function costCalc(r){const amount=num(r.amount),rate=num(r.rate);return amount===null||rate===null?null:round(amount*rate/100)}
function recordYear(k,r){return (k==='sales'?(r.paidDate||r.dueDate||r.date):r.date||'').slice(0,4)}
function filter(k){return state[k].filter(r=>year==='all'||recordYear(k,r)===year)}
function aggregate(sales,expenses,advances){const paid=sales.filter(r=>saleCalc(r).paid),unpaid=sales.filter(r=>!saleCalc(r).paid);return {paidSales:sum(paid,r=>saleCalc(r).serviceBase),allSales:sum(sales,r=>saleCalc(r).serviceBase),paidInvoice:sum(paid,r=>saleCalc(r).invoice),allInvoice:sum(sales,r=>saleCalc(r).invoice),received:sum(paid,r=>saleCalc(r).received),unpaid:sum(unpaid,r=>saleCalc(r).invoice),expenses:sum(expenses,costCalc),advance:sum(advances,r=>num(r.amount)),unsettledAdvance:sum(advances.filter(r=>r.settled!=='済'),r=>num(r.amount)),withheld:sum(paid,r=>saleCalc(r).withheld)}}
const status=(v)=>'<span class="acctStatus '+(v==='済'?'acctDone':'')+'">'+esc(v)+'</span>';
const metric=(label,value)=>'<div class="acctMetric"><small>'+esc(label)+'</small><strong>'+money(value)+'</strong></div>';
const item=(label,v)=>'<div><small>'+esc(label)+'</small><span>'+esc(v??'—')+'</span></div>';
const opt=(v,label,selected)=>'<option value="'+esc(v)+'"'+(String(v)===String(selected)?' selected':'')+'>'+esc(label)+'</option>';
let saleOrder='date-desc',saleScope='all';
const orders=[['date-desc','発行日・新しい順'],['date-asc','発行日・古い順'],['shootStart-desc','撮影日・新しい順'],['shootStart-asc','撮影日・古い順'],['dueDate-asc','支払期日・早い順']];
const scopes=[['all','すべて'],['month','今月入金予定（未入金）'],['late','先月以前の期限・未入金'],['past','期日超過・未入金'],['open','未入金すべて'],['paid','入金済み'],['missing','期日未設定・未入金']];
function salesView(rows){
 const now=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Tokyo'}),month=now.slice(0,7);
 const [key,dir]=saleOrder.split('-');
 return rows.filter(r=>{
  const due=r.dueDate,paid=!!r.paidDate;
  if(saleScope==='all')return true;
  if(saleScope==='paid')return paid;
  if(paid)return false;
  if(saleScope==='open')return true;
  if(saleScope==='missing')return !due;
  if(!validDate(due))return false;
  if(saleScope==='month')return due.slice(0,7)===month;
  return saleScope==='late'?due.slice(0,7)<month:due<now;
 }).sort((a,b)=>{
  if(!a[key]||!b[key])return Number(!!b[key])-Number(!!a[key]);
  return a[key].localeCompare(b[key])*(dir==='asc'?1:-1);
 });
}
function saleTools(){
 const menu=(name,items,value,label)=>'<select id="'+name+'" aria-label="'+label+'">'+items.map(([id,text])=>opt(id,text,value)).join('')+'</select>';
 return '<div class="saleTools">'+menu('saleOrder',orders,saleOrder,'並び替え')+menu('saleScope',scopes,saleScope,'入金状況で絞り込み')+'</div>';
}
function openSaleDoc(btn){
 const id=btn.dataset.saleDoc,row=state.sales.find(x=>x.id===id);
 if(!row)return;
 NoggySaleDocs.open(row,btn.dataset.kind==='invoice',patch=>{
  const next=clone(state),target=next.sales.find(x=>x.id===id);
  if(!target)return false;
  Object.assign(target,patch);
  if(!commit(next))return false;
  render();return true;
 });
}
let actionHome;
function positionSalesMenu(){
 const button=$('expenseMenuToggle');
 if(!button)return;
 if(!actionHome){actionHome=document.createComment('expense-action');button.before(actionHome)}
 if(active==='sales'||active==='expenses')root.querySelector('.acctHeadActions').prepend(button);
 else actionHome.after(button);
}
let expenseOrder='desc',expenseCategory='';
function expenseRow(r){
 const date=String(r.date||'').slice(year==='all'?2:5).replaceAll('-','/');
 const count=window.NoggyReceipts?.refs(r).length||0;
 const detail=[canonical(r.category)||'未分類',r.method,count?'領収書'+count+'件':''].filter(Boolean).join(' ・ ');
 const cost=costCalc(r);
 const rate=cost==null?'割合未設定':Number(r.rate)===100?'100%':r.rate+'% 計上 '+money(cost);
 return '<button type="button" class="costRow" data-edit="'+esc(r.id)+'">'+
  '<time>'+esc(date)+'</time><span class="costTitle">'+esc(r.content||'名称未入力')+'</span>'+
  '<strong>'+money(num(r.amount))+'</strong><small>'+esc(detail)+'</small><small>'+esc(rate)+'</small></button>';
}
function renderExpenses(b){
 const all=filter('expenses'),names=categories(all);
 if(!names.includes(expenseCategory))expenseCategory='';
 const rows=all.filter(r=>!expenseCategory||canonical(r.category)===expenseCategory);
 rows.sort((a,b)=>(expenseOrder==='desc'?-1:1)*String(a.date).localeCompare(String(b.date)));
 const canRead=!loadFailed&&window.NoggyImport;
 b.innerHTML=(canRead?'<div class="costActions"><button type="button" class="primary" id="taxRead">領収書・IC履歴を読み込む</button><button class="quiet" id="openPasses">定期区間（'+(state.master.railPasses||[]).length+'件）</button></div>':'')+
  '<div class="acctMetrics costTotals">'+metric('支払金額',sum(rows,r=>num(r.amount)))+metric('経費計上額',sum(rows,costCalc))+'</div>'+
  '<div class="costToolbar"><div class="saleTools"><select id="taxFilter" aria-label="項目で絞り込み">'+opt('','すべての項目',expenseCategory)+names.map(c=>opt(c,c,expenseCategory)).join('')+
  '</select><select id="costOrder" aria-label="日付順">'+opt('desc','日付・新しい順',expenseOrder)+opt('asc','日付・古い順',expenseOrder)+'</select></div>'+
  '<div class="acctListHead"><h2>経費記録</h2><small>タップで編集</small><small>'+rows.length+(expenseCategory?' / '+all.length:'')+'件</small></div></div>'+
  (rows.length?'<div class="costLedger">'+rows.map(expenseRow).join('')+'</div>':'<p class="acctEmpty">'+(expenseCategory?'この項目の経費はありません。':'記録はありません。「＋ 追加」から入力してください。')+'</p>');
 $('taxFilter').onchange=e=>{expenseCategory=e.target.value;render();b.scrollTop=0};
 $('costOrder').onchange=e=>{expenseOrder=e.target.value;render();b.scrollTop=0};
 if(!canRead)return;
  $('openPasses').onclick=()=>{active='master';render();b.scrollTop=0};
  $('taxRead').onclick=()=>NoggyImport.start({state,year,rateFor,categories:categories(),blank,esc,validDate,commitRows(rows){
   const next=clone(state);for(const {kind,row} of rows)next[kind].push(row);
   if(!commit(next))return false;
   active=rows[0].kind;expenseCategory='';b.scrollTop=0;
   if(year!=='all'&&rows.some(x=>x.row.date.slice(0,4)!==year))year='all';
   render();return true;
  }});
}
function render(){if(!root)return;positionSalesMenu();const y=new Set([today().slice(0,4),'2027',...['sales','expenses','advances'].flatMap(k=>state[k].map(r=>recordYear(k,r))).filter(Boolean)]);$('acctYear').innerHTML=opt('all','全年',year)+[...y].sort().reverse().map(v=>opt(v,v+'年',year)).join('');$('acctYear').value=year;$('acctYear').hidden=active==='master';$('acctAdd').hidden=!['sales','expenses','advances'].includes(active);if($('menuExpenseAdd'))$('menuExpenseAdd').disabled=$('acctAdd').hidden||loadFailed;root.querySelectorAll('[data-acct-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.acctTab===active)));const b=$('acctBody'),offset=b.querySelector('.saleLedger')?.scrollLeft||0;if(active==='expenses'){renderExpenses(b);return}if(active==='summary'){renderSummary(b);return}if(active==='master'){renderMaster(b);mountPasses(b);return}const rows=active==='sales'?salesView(filter(active)):filter(active),a=aggregate(active==='sales'?rows:filter('sales'),filter('expenses'),filter('advances'));let header=active==='sales'?metric('売上（税抜人件費・機材費）',a.allSales)+metric('未入金請求額',a.unpaid):metric('立替合計',a.advance)+metric('未精算',a.unsettledAdvance);b.innerHTML='<div class="acctMetrics">'+header+'</div>'+(active==='sales'?saleTools():'')+'<div class="acctListHead"><h2>'+tabs.find(t=>t[0]===active)[1]+'</h2>'+(active==='sales'&&rows.length?'<small class="saleHelp">タップで編集　左右にスクロール</small>':'')+'<small>'+rows.length+'件</small></div>'+ (rows.length?recordList(rows):active==='sales'&&saleScope!=='all'?'<p class="acctEmpty">該当する売上はありません。</p>':'<p class="acctEmpty">記録はありません。「＋ 追加」から入力してください。</p>');
 if(active==='sales'){
  $('saleOrder').onchange=e=>{saleOrder=e.target.value;render();b.scrollTop=0};
  $('saleScope').onchange=e=>{
   saleScope=e.target.value;
   if(['month','late','past'].includes(saleScope))year='all';
   render();b.scrollTop=0;
  };
 }
 if(offset&&b.querySelector('.saleLedger'))b.querySelector('.saleLedger').scrollLeft=offset;

}
function saleRow(r){
 const c=saleCalc(r);
 const cell=(label,value,extra='')=>'<span class="saleCell '+extra+'"><small>'+label+'</small>'+esc(value||'—')+'</span>';
 const day=v=>v?String(v).replace(/-/g,'/'):'—';
 const delta=c.difference;
 return '<div class="saleWrap"><button type="button" class="saleRow" data-edit="'+esc(r.id)+'">'+
  '<span class="saleTitle">'+
  '<span class="saleCompany" aria-label="会社名 '+esc(r.client||'未入力')+'">'+esc(r.client||'—')+'</span>'+
  '<span class="saleShoot" aria-label="撮影日 '+esc(day(r.shootStart))+'">'+esc(day(r.shootStart).replace(/^\d{2}(?=\d{2}\/)/,''))+'</span>'+
  '<strong>'+esc(r.project||'案件名未入力')+'</strong>'+
  '<span class="saleReg" aria-label="登録番号 '+esc(r.clientInvoiceNo||'未入力')+'">'+esc(r.clientInvoiceNo||'—')+'</span>'+
  (c.legacy?'<small>要確認</small>':'')+(c.paid?'<span class="salePaid" aria-label="入金済み">済</span>':'<span class="saleOpen" aria-label="未入金">未</span>')+'</span>'+
  '<span class="saleDates">'+cell('請求日',day(r.date))+cell('支払期日',day(r.dueDate))+cell('入金日',day(r.paidDate))+'</span>'+
  '<span class="saleAmounts">'+cell('請求金額',money(c.invoice),'saleTotal')+cell('人件費(税抜)',money(c.labor))+cell('機材費(税抜)',money(c.equipment))+cell('立替金(税込)',money(c.advance))+cell('消費税',money(c.tax))+cell('入金額',money(c.received))+cell('源泉徴収額',c.withheld===null?'未確認':money(c.withheld))+cell('差額',signedMoney(delta),delta<0?'saleShort':delta>0?'saleOver':'')+'</span></button>'+
  '<span class="saleDocBar"><button type="button" data-sale-doc="'+esc(r.id)+'" data-kind="invoice" aria-label="請求書PDFを表示">請求書</button><button type="button" data-sale-doc="'+esc(r.id)+'" data-kind="receipts" aria-label="領収書PDFを表示・追加">領収書</button></span></div>';
}
function recordList(rows){
 const items=active==='sales'?rows:rows.slice().sort((a,b)=>b.date.localeCompare(a.date));
 if(active!=='sales')return items.map(recordCard).join('');
 return '<div class="saleLedger" tabindex="0" role="region" aria-label="売上明細、横スクロールで全項目を表示"><div class="saleTable">'+items.map(saleRow).join('')+'</div></div>';
}
function recordCard(r){const title=r.content||r.category,details=item('項目',canonical(r.category))+item('支払金額',money(num(r.amount)))+item('按分割合',r.rate+'%')+item(active==='advances'?'按分額（参考）':'経費計上額',money(costCalc(r)));return '<article class="acctCard"><div class="acctCardHead"><div><small>'+esc(r.date)+'</small><h3>'+esc(title||'名称未入力')+'</h3></div>'+status(r.settled||'—')+'</div><div class="acctDetails">'+details+'</div>'+(r.note?'<p class="acctNote">'+esc(r.note)+'</p>':'')+(window.NoggyReceipts?.refs(r).length?'<div class="receiptCardLink"><button class="quiet" type="button" data-edit="'+esc(r.id)+'">領収書 '+window.NoggyReceipts.refs(r).length+'件を見る</button></div>':'')+'<div class="acctActions"><button type="button" class="quiet" data-edit="'+esc(r.id)+'">編集</button><button type="button" class="quiet acctDelete" data-delete="'+esc(r.id)+'">削除</button></div></article>'}
function renderSummary(b){const sales=filter('sales'),expenses=filter('expenses'),advances=filter('advances'),a=aggregate(sales,expenses,advances);b.innerHTML='<section class="acctCard receiptExportCard"><div class="receiptHead"><h2>領収書の一括出力</h2><small>'+esc(year==='all'?'全年':year+'年')+'</small></div><button id="acctReceiptExport" type="button" class="quiet">選択年度の領収書をZIP保存</button><p id="acctReceiptExportStatus" class="muted" role="status"></p></section><p class="acctNote">売上の年区分：振込日、未入金は支払期日（未入力時は請求日）。経費・立替は日付で集計。</p><div class="acctMetrics">'+metric('売上合計（入金済・税抜人件費・機材費）',a.paidSales)+metric('経費合計',a.expenses)+metric('売上 − 経費（参考）',a.paidSales-a.expenses)+metric('売上合計（未入金含）',a.allSales)+metric('請求金額合計（入金済）',a.paidInvoice)+metric('請求金額合計（未入金含）',a.allInvoice)+metric('入金額',a.received)+metric('未入金合計（請求額）',a.unpaid)+metric('源泉徴収額（入金済）',a.withheld)+metric('未精算立替金',a.unsettledAdvance)+'</div>'+summaryRows(expenses)+'<p class="acctNote">参考集計です。確定申告上の所得額・税額を確定するものではありません。立替記録は経費合計に含めません。</p>'}
function field(k,label,v='',mode='text'){return '<label><span>'+esc(label)+'</span><input data-field="'+k+'" type="'+(mode==='date'?'date':'text')+'" '+(mode==='date'?'':'inputmode="'+mode+'" autocomplete="off"')+' value="'+esc(v)+'"></label>'}
function select(k,label,values,v){const all=[...new Set([...values,...(v&&!values.includes(v)?[v]:[])])];return '<label><span>'+esc(label)+'</span><select data-field="'+k+'">'+opt('','選択',v)+all.map(x=>opt(x,x,v)).join('')+'</select></label>'}
function mountPasses(body){
 const passes=state.master.railPasses||[];
 const card=document.createElement('section');
 card.className='acctCard railPasses';
 body.prepend(card);
 function list(){
  card.innerHTML=`<div class="receiptHead"><h2>定期区間</h2><button type="button" class="primary" id="passNew">＋ 登録</button></div>
  <p class="acctNote">IC履歴の読み込み時に利用日と登録駅を照合します。更新時は「継続」で次の期間を追加できます。</p>`+
  passes.map((p,i)=>`<div class="passItem"><small>${esc(p.card)}　${p.end<today()?'期限切れ':p.start>today()?'利用開始前':'有効期間内'}</small>
   <strong>${esc(p.from)} ↔ ${esc(p.to)}</strong>
   <span>${esc([p.line,p.via].filter(Boolean).join(' ／ '))}</span>
   <span>${esc(p.start)} 〜 ${esc(p.end)}</span>
   <div class="acctActions"><button class="quiet" data-renew="${i}">継続</button><button class="quiet" data-change="${i}">編集</button><button class="quiet acctDelete" data-remove="${i}">削除</button></div></div>`).join('');
 }
 function form(i,renew=false){
  const old=passes[i],p=old?{...old}:{card:'PASMO',start:today()};
  if(renew){
   const day=new Date(p.end+'T00:00:00Z');day.setUTCDate(day.getUTCDate()+1);
   p.start=day.toISOString().slice(0,10);p.end='';i=undefined;
  }
  const input=(name,title,type='text',optional=false)=>`<label>${title}<input name="${name}" type="${type}" value="${esc(p[name]||'')}" ${optional?'':'required'} maxlength="120"></label>`;
  card.innerHTML=`<h2>定期区間の${renew?'継続':old?'編集':'登録'}</h2><form id="passForm">
  <label>交通系IC<select name="card">${['PASMO','Suica','その他'].map(v=>opt(v,v,p.card)).join('')}</select></label>
  <div class="passPair">${input('from','出発駅')}${input('to','到着駅')}</div>
  ${input('line','路線名（任意）','text',true)}
  ${input('via','経由駅・途中駅（任意、読点で区切る）','text',true)}
  <div class="passPair">${input('start','有効開始日','date')}${input('end','有効終了日','date')}</div>
  <p role="alert"></p><div class="acctActions"><button type="button" class="quiet" id="passCancel">キャンセル</button><button type="submit" class="primary">保存</button></div></form>`;
  $('passCancel').onclick=list;
  $('passForm').onsubmit=e=>{
   e.preventDefault();
   const data=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,v.trim()]));
   const error=msg=>card.querySelector('[role=alert]').textContent=msg;
   const norm=s=>s.normalize('NFKC').replace(/\s/g,'').replace(/駅$/,'');
   if(!norm(data.from)||!norm(data.to)||norm(data.from)===norm(data.to))return error('異なる出発駅と到着駅を入力してください。');
   if(!validDate(data.start)||!validDate(data.end)||data.end<data.start)return error('有効期間を確認してください。');
   if(passes.some((v,j)=>i!==j&&v.card===data.card&&v.line===data.line&&v.via===data.via&&[v.from,v.to].map(norm).sort().join('|')===[data.from,data.to].map(norm).sort().join('|')&&v.start<=data.end&&data.start<=v.end))return error('同じ定期区間の有効期間が重複しています。');
   const next=clone(state);next.master.railPasses??=[];
   next.master.railPasses[i??passes.length]=data;
   if(commit(next))render();
  };
  body.scrollTop=0;
 }
 card.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='passNew')form();
  if(b.dataset.change!==undefined)form(Number(b.dataset.change));
  if(b.dataset.renew!==undefined)form(Number(b.dataset.renew),true);
  if(b.dataset.remove!==undefined&&confirm('定期区間を削除しますか？ 登録済みの経費は残ります。')){
   const next=clone(state);next.master.railPasses.splice(Number(b.dataset.remove),1);
   if(commit(next))render();
  }
 };
 list();
}
function renderMaster(b){b.innerHTML='<section class="acctCard"><h2>経費項目・按分割合</h2><p class="acctNote">空欄は記録ごとに設定。変更は新規記録に適用します。</p>'+state.master.categories.map((r,i)=>'<div class="acctMasterRow"><span>'+esc(canonical(r.name))+'</span><input type="text" inputmode="decimal" aria-label="'+esc(r.name)+'の按分割合" data-rate="'+i+'" value="'+esc(r.rate)+'"><span>%</span><button class="quiet" '+(standard.includes(canonical(r.name))?'disabled aria-label="標準科目"':'')+' data-master-delete="categories" data-index="'+i+'">×</button></div>').join('')+'<div class="acctMasterAdd"><input id="acctNewCategory" type="text" placeholder="項目名" aria-label="追加する項目"><button class="quiet" data-master-add="categories">追加</button></div></section>'+[['payments','支払方法'],['receipts','入金方法'],['contents','内容の定型文']].map(([k,label])=>'<section class="acctCard"><h2>'+label+'</h2>'+state.master[k].map((v,i)=>'<div class="acctSummaryRow"><span>'+esc(v)+'</span><button class="quiet" data-master-delete="'+k+'" data-index="'+i+'">×</button></div>').join('')+'<div class="acctMasterAdd"><input type="text" id="acctNew'+k+'" aria-label="追加する'+label+'" placeholder="'+label+'"><button class="quiet" data-master-add="'+k+'">追加</button></div></section>').join('');window.NoggyGoogle?.mount(b)}
function blank(k){return k==='sales'?{date:today(),dueDate:'',paidDate:'',clientInvoiceNo:'',client:'',shootStart:'',project:'',invoice:'',labor:'',equipment:'0',advance:'0',advanceInclusive:true,serviceTax:'',received:'',withholding:'未確認',withheld:'',method:state.master.receipts[0]||'',note:'後日精算'}:{date:today(),category:'',content:'',amount:'',rate:'',method:'',note:'',settled:k==='advances'?'未':'経費'}}
function receiptFields(){
 return '<section class="receiptBox"><div class="receiptHead"><h3>領収書・レシート</h3><span id="acctReceiptCount" class="muted"></span></div><div class="receiptActions"><button id="acctReceiptCamera" type="button" class="primary">カメラでスキャン</button><button id="acctReceiptFiles" type="button" class="quiet">写真・PDFを選択</button></div><input id="acctReceiptFilesInput" type="file" accept="image/jpeg,image/png,image/heic,image/heif,application/pdf,.heic,.heif,.pdf" multiple hidden><p id="acctReceiptStatus" role="status" class="muted"></p><div id="acctReceiptList"></div><small>スキャンは自動切り抜き・台形補正に対応。補正画像と撮影原本を保存します。1ファイル10MBまで。</small></section>';
}
function renderReceipts(){
 if(!edit||!$('acctReceiptList'))return;
 const refs=window.NoggyReceipts?.refs(edit.row)||[];
 $('acctReceiptCount').textContent=refs.length+'件';
 $('acctReceiptList').innerHTML=(refs.length?'<button type="button" class="quiet" data-bundle>領収書PDFを開く</button>':'')+refs.map((r,i)=>'<div class="receiptItem"><span class="receiptFileName">'+esc(r.name)+'</span><button type="button" class="quiet" data-receipt-view="'+i+'">表示</button><button type="button" class="quiet receiptRemove" data-receipt-remove="'+i+'">解除</button></div>').join('');
}
async function attachReceipts(input){
 const current=edit,files=[...(input.files||[])];input.value='';
 if(!current||!files.length||current.receiptBusy)return;
 if(!window.NoggyReceipts){$('acctReceiptStatus').textContent='領収書機能の読み込みに失敗しました。アプリを更新してください。';return}
 current.receiptBusy=true;
 $('acctSave').disabled=true;$('acctReceiptCamera').disabled=true;$('acctReceiptFiles').disabled=true;
 const status=$('acctReceiptStatus');status.textContent='端末に保存中…';
 const messages=[];
 try{
  for(const file of files){
   if(edit!==current)break;
   try{
    const ref=await window.NoggyReceipts.add(file);
    if(edit!==current)break;
    const refs=window.NoggyReceipts.refs(current.row);
    if(!refs.some(r=>r.id===ref.id)){if(refs.length>=30)throw Error('1記録につき30ファイルまでです');current.row.receipts=[...refs,ref]}
   }catch(e){messages.push(file.name+'：'+e.message)}
  }
 }finally{
  current.receiptBusy=false;
  if(edit===current){renderReceipts();status.textContent=messages.length?messages.join(' / '):'端末保存済み。記録を保存すると共有対象になります。';$('acctSave').disabled=false;$('acctReceiptCamera').disabled=false;$('acctReceiptFiles').disabled=false}
 }
}
function bindReceiptFields(){
 if(!$('acctReceiptList'))return;
 $('acctReceiptCamera').onclick=async()=>{
  const current=edit;if(!current||current.receiptBusy)return;
  if((window.NoggyReceipts?.refs(current.row)||[]).length>28){$('acctReceiptStatus').textContent='スキャンと撮影原本の2ファイル分の空きを確保してください（1記録30ファイルまで）';return}
  try{
   if(!window.NoggyScanner)throw Error('スキャン機能を読み込めません。アプリを更新してください');
   current.receiptBusy=true;$('acctSave').disabled=true;
   const files=await window.NoggyScanner.open();
   current.receiptBusy=false;
   if(edit!==current)return;
   if(files?.length)await attachReceipts({files,value:''});
  }catch(e){if(edit===current)$('acctReceiptStatus').textContent=e.message}
  finally{current.receiptBusy=false;if(edit===current)$('acctSave').disabled=false}
 };
 $('acctReceiptFiles').onclick=()=>$('acctReceiptFilesInput').click();
 
 $('acctReceiptFilesInput').onchange=e=>attachReceipts(e.target);
 $('acctReceiptList').onclick=async e=>{
  const b=e.target.closest('button');if(!b||!edit||edit.receiptBusy)return;
  const refs=window.NoggyReceipts?.refs(edit.row)||[];
  if(b.hasAttribute('data-bundle')){NoggySaleDocs.open({project:edit.row.content||'明細',receipts:refs},false,null);return}
  if(b.dataset.receiptView!==undefined){const r=refs[Number(b.dataset.receiptView)];if(r)try{await window.NoggyReceipts.open(r)}catch(err){$('acctReceiptStatus').textContent=err.message}}
  else if(b.dataset.receiptRemove!==undefined&&confirm('この記録との紐づけを解除しますか？ 保存した原本は削除しません。')){edit.row.receipts=refs.filter((_,i)=>i!==Number(b.dataset.receiptRemove));renderReceipts()}
 };
 renderReceipts();
}
function openRecord(id){const old=state[active].find(r=>r.id===id);edit={kind:active,id:old?.id||'',row:old?clone(old):blank(active)};if(active==='sales')edit.row=normalizeSale(edit.row);const r=edit.row,sale=active==='sales';if(sale){
 edit.legacyTax=!!r.legacyReview;
 if(!old)r.matchInvoice=true;
 if(!r.withholdingBasis)r.withholdingBasis=r.withholding==='あり'?'labor':priorBasis(r);
 }$('acctDialogTitle').textContent=(old?'編集：':'追加：')+tabs.find(t=>t[0]===active)[1];$('acctFormFields').innerHTML=sale?field('date','請求日',r.date,'date')+field('dueDate','支払期日',r.dueDate,'date')+field('paidDate','入金日',r.paidDate,'date')+'<label style="grid-column:1/-1"><span>登録番号</span><input type="text" data-field="clientInvoiceNo" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="T＋数字13桁" value="'+esc(r.clientInvoiceNo)+'"></label>'+field('client','会社名',r.client)+field('shootStart','撮影日',r.shootStart,'date')+field('project','案件名',r.project)+field('invoice','請求金額',r.invoice,'numeric')+field('labor','人件費（税抜）',r.labor,'numeric')+field('equipment','機材費（税抜）',r.equipment,'numeric')+field('serviceTax','消費税',r.serviceTax,'decimal')+field('advance','立替金（税込合計）',r.advance,'numeric')+select('withholding','源泉徴収',['未確認','あり','なし'],r.withholding)+basisSelect(r)+field('withheld','源泉徴収額',r.withheld,'numeric')+field('received','振込金額（入金額）',r.received,'numeric')+'<label><span>入金差額（自動）</span><output id="acctDifference" style="display:flex;align-items:center;min-height:40px;padding:7px 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);font-size:16px;font-weight:600;overflow-wrap:anywhere" aria-live="polite">—</output></label>'+select('method','入金方法',state.master.receipts,r.method)+field('note','備考',r.note):field('date','日付',r.date,'date')+select('category','申告科目',categories(),canonical(r.category))+field('content','内容',r.content)+ (state.master.contents.length?select('template','内容の定型文',state.master.contents,''):'')+field('amount','金額',r.amount,'numeric')+field('rate','按分割合（%）',r.rate,'decimal')+select('method','支払方法',state.master.payments,r.method)+field('note','備考',r.note)+ (active==='advances'?select('settled','精算',['未','済'],r.settled):'');if(!sale){$('acctFormFields').insertAdjacentHTML('beforeend',receiptFields());bindReceiptFields()}$('saleDelete').hidden=!((sale||active==='expenses')&&old);$('acctSave').disabled=false;$('acctFormError').textContent='';updatePreview();dlg.showModal();dlg.querySelector('.acctDialogBody').scrollTop=0}
function syncSaleFields(r,c){
 $('acctBasis').hidden=r.withholding!=='あり';
 $('acctBasis').querySelector('select').value=r.withholdingBasis||'labor';
 dlg.querySelector('[data-field="withheld"]').readOnly=r.withholding!=='あり';
 for(const [key,value] of [['serviceTax',c.tax],['withheld',c.withheld]]){
  const field=dlg.querySelector('[data-field="'+key+'"]');if(!field)continue;
  const display=value===null?'':String(value);if(field.value!==display)field.value=display;
  field.dataset.autoValue=field.value;
 }
 const out=$('acctDifference');if(out){out.textContent=signedMoney(c.difference);out.style.color=c.difference===null||c.difference===0?'var(--ink)':c.difference<0?'#a34a44':'var(--accent)';}
}
function saleTaxInfo(r,c){
 let html='';
 if(c.standardTax===null)return html;
 if(c.tax!==c.standardTax){
  const label=num(r.serviceTax)===null?'請求額から逆算':'確定税額';
  html+='<p class="acctNote" style="grid-column:1/-1;color:#8a480c;margin:0">'+label+' '+money(c.tax)+' ／ 通常の10%計算 '+money(c.standardTax)+'（'+signedMoney(round(c.tax-c.standardTax))+'）。請求書と照合してください。</p>';
 }
 if(!r.saleLink&&Number.isSafeInteger(c.residual)&&c.residual>=0&&c.residual!==c.tax){
  html+='<button class="quiet" style="grid-column:1/-1" type="button" id="useResidual">請求額から消費税を逆算（'+money(c.residual)+'）</button>';
 }
 return html;
}
function updatePreview(){if(!edit)return;const r=edit.row;let html;if(edit.kind==='sales'){const c=saleCalc(r);syncSaleFields(r,c);html=saleTaxInfo(r,c)+
 (c.invoice!=null&&c.calculatedInvoice!=null&&c.invoice!==c.calculatedInvoice?'<p class="acctNote" style="grid-column:1/-1;color:#a33129;margin:0">請求金額と内訳の差は'+signedMoney(round(c.invoice-c.calculatedInvoice))+'です。請求書の金額と消費税を確認してください。</p>':'')}else html=item(edit.kind==='advances'?'按分額（参考）':'経費計上額',money(costCalc(r)));$('acctCalculated').innerHTML=html+(edit.legacyTax?'<p class="acctNote">旧版の立替金に旧版の立替金消費税を加算しました。請求書の税込立替金と消費税を照合して保存してください。</p>':'')}
function inputEvent(e){const t=e.target,k=t.dataset.field;if(!edit||!k)return;
 // The custom keyboard emits input followed by change. Ignore duplicate text change events.
 if(e.type==='change'&&t.tagName==='INPUT'&&t.type==='text')return;
 const r=edit.row;
 if(edit.kind==='sales'&&(k==='serviceTax'||k==='withheld')){
  if(k==='withheld'&&r.withholding!=='あり'){updatePreview();return}
  if(t.value!==t.dataset.autoValue){
   r[k]=t.value;
   if(k==='serviceTax')r.taxManual=t.value!=='';
  }
  updatePreview();return
 }
 if(edit.kind==='sales'&&(k==='labor'||k==='equipment')&&r.saleLink&&!r.taxManual&&t.value!==r[k]){
  const base=saleCalc(r).serviceBase;
  if(base!==null&&num(r.serviceTax)===Math.floor(base/10))r.serviceTax='';
 }
 if(edit.kind==='sales'){
  if(k==='advance'&&num(t.value)!==num(r.advance))delete r.advanceBreakdown;
  if(k==='withholdingBasis'&&r[k]!==t.value){r.withheld='';edit.basisChosen=true}
  if(k==='withholding'&&r.withholding!==t.value)r.withheld='';
  if((k==='client'||k==='clientInvoiceNo')&&r[k]!==t.value&&!edit.basisChosen&&!edit.id){
   r.withholdingBasis=priorBasis({...r,[k]:t.value});
  }
 }
 r[k]=t.value;if(k==='category'){r.rate=rateFor(r.category);dlg.querySelector('[data-field="rate"]').value=r.rate}if(k==='template'&&t.value){r.content=t.value;dlg.querySelector('[data-field="content"]').value=t.value}updatePreview()}
function saveRecord(){if(!edit||edit.receiptBusy)return;const r=edit.row,k=edit.kind,errors=[];if(!validDate(r.date))errors.push('日付');if(k==='sales'){
 const reg=String(r.clientInvoiceNo??'').normalize('NFKC').toUpperCase().replace(/[\s-]/g,'');
 r.clientInvoiceNo=/^[0-9]{13}$/.test(reg)?'T'+reg:reg;
 if(reg&&!/^T[0-9]{13}$/.test(r.clientInvoiceNo))errors.push('インボイス番号（T＋数字13桁）');
 if(!r.client.trim()||!r.project.trim())errors.push('クライアント名・案件名');for(const x of ['invoice','labor'])if(num(r[x])===null||num(r[x])<0)errors.push(x==='invoice'?'請求金額':'人件費');for(const x of ['equipment','advance','serviceTax','received','withheld'])if(r[x]!==''&&(num(r[x])===null||num(r[x])<0))errors.push('金額');for(const x of ['dueDate','paidDate','shootStart'])if(r[x]&&!validDate(r[x]))errors.push('支払期日・入金日・撮影日');}else{if(!r.category||!r.content.trim())errors.push('項目・内容');if(num(r.amount)===null||num(r.amount)<0)errors.push('金額');if(num(r.rate)===null||num(r.rate)<0||num(r.rate)>100)errors.push('按分割合（0〜100）')}if(errors.length){$('acctFormError').textContent='確認してください：'+[...new Set(errors)].join('、');return}const next=clone(state),id=edit.id|| (globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2)),row={...r,id};delete row.template;if(k==='sales'){if(row.withholding==='あり'&&(edit.basisChosen||!edit.id||state.sales.find(x=>x.id===id)?.withholding!=='あり'))row.basisSavedAt=Date.now();delete row.tax;delete row.laborTax;delete row.advanceTax;delete row.advanceTaxRate;delete row.legacyReview;row.advanceInclusive=true;}const i=next[k].findIndex(x=>x.id===id);if(i<0)next[k].push(row);else next[k][i]=row;if(commit(next)){if(year!=='all'&&recordYear(k,row)!==year)year=recordYear(k,row);dlg.close();render()}}
function masterAction(b){const k=b.dataset.masterAdd||b.dataset.masterDelete;if(!['categories','payments','receipts','contents'].includes(k))return;const next=clone(state);if(b.dataset.masterAdd){const input=$(k==='categories'?'acctNewCategory':'acctNew'+k),v=input.value.trim();if(!v||k==='categories'&&standard.includes(canonical(v))||next.master[k].some(x=>(k==='categories'?x.name:x)===v))return;next.master[k].push(k==='categories'?{name:v,rate:''}:v)}else{if(!confirm('このマスタ項目を削除しますか？既存記録は残ります。'))return;next.master[k].splice(Number(b.dataset.index),1)}if(commit(next))render()}
function init(){root=$('placeholder');restore();root.innerHTML='<div class="acctHead"><div class="heading pageTitleBar"><h1 id="placeholderTitle">経費管理</h1><div class="acctHeadActions"><select id="acctYear" aria-label="集計年"></select><button class="primary" id="acctAdd" type="button">＋ 追加</button></div></div><div class="acctTabs" role="tablist">'+tabs.map(([k,v])=>'<button type="button" role="tab" data-acct-tab="'+k+'">'+v+'</button>').join('')+'</div>'+(loadFailed?'<p class="acctNote">保存データの読み込みに失敗しました。上書きは停止しています。</p>':'')+'</div><div id="acctBody" class="acctBody"></div>';document.body.insertAdjacentHTML('beforeend','<dialog id="acctDialog" aria-labelledby="acctDialogTitle"><div class="pickerhead"><h2 id="acctDialogTitle"></h2><button type="button" id="acctClose" class="iconbtn" aria-label="閉じる">×</button></div><div class="acctDialogBody"><div id="acctFormFields" class="acctFormFields"></div><div id="acctCalculated" class="acctDetails"></div><p id="acctFormError" role="alert"></p></div><div class="acctDialogFoot"><button id="saleDelete" hidden type="button" class="quiet acctDelete">削除</button><button id="acctCancel" class="quiet" type="button">キャンセル</button><button id="acctSave" class="primary" type="button">保存</button></div></dialog>');dlg=$('acctDialog');$('acctYear').onchange=e=>{year=e.target.value;render();$('acctBody').scrollTop=0};$('acctAdd').onclick=()=>openRecord();$('acctClose').onclick=$('acctCancel').onclick=()=>dlg.close();$('acctSave').onclick=saveRecord;
 $('acctCalculated').onclick=e=>{
  if(e.target.id!=='useResidual'||edit?.kind!=='sales')return;
  const c=saleCalc(edit.row);
  if(!confirm('逆算した税額 '+money(c.residual)+' を使用しますか？ 通常の税額との差は'+signedMoney(c.residual-c.standardTax)+'です。請求書と照合してください。'))return;
  edit.row.serviceTax=String(c.residual);edit.row.taxManual=true;updatePreview();
 };
 $('saleDelete').onclick=()=>{
  if(!edit?.id||!['sales','expenses'].includes(edit.kind))return;
  const kind=edit.kind,title=kind==='sales'?edit.row.project:edit.row.content;
  if(!confirm('「'+title+'」の'+(kind==='sales'?'売上':'経費')+'記録を削除しますか？'))return;
  const next=clone(state);next[kind]=next[kind].filter(r=>r.id!==edit.id);
  if(commit(next)){dlg.close();render()}
 };dlg.addEventListener('close',()=>{edit=null});dlg.addEventListener('input',inputEvent);dlg.addEventListener('change',inputEvent);root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.saleDoc)return openSaleDoc(b);if(b.id==='monthlyCsv')return exportMonthly();if(b.dataset.taxEdit){active='expenses';render();openRecord(b.dataset.taxEdit);return}if(b.dataset.acctTab){active=b.dataset.acctTab;render();$('acctBody').scrollTop=0}else if(b.id==='acctReceiptExport'){const status=$('acctReceiptExportStatus');b.disabled=true;try{const rows=['expenses','advances'].flatMap(kind=>filter(kind).map(row=>({kind,row})));window.NoggyReceipts.exportYear(rows,year==='all'?'全年':year,(i,n)=>{status.textContent='取得中 '+i+'/'+n}).then(()=>{status.textContent='ZIP出力を開始しました'}).catch(err=>{status.textContent=err.message}).finally(()=>{b.disabled=false})}catch(err){status.textContent=err.message;b.disabled=false}}else if(b.dataset.edit)openRecord(b.dataset.edit);else if(b.dataset.delete){if(confirm('この記録を削除しますか？')){const next=clone(state);next[active]=next[active].filter(r=>r.id!==b.dataset.delete);if(commit(next))render()}}else if(b.dataset.masterAdd||b.dataset.masterDelete)masterAction(b)});root.addEventListener('change',e=>{const t=e.target;if(t.dataset.rate===undefined)return;const v=t.value.trim(),n=num(v);if(v!==''&&(n===null||n<0||n>100)){alert('按分割合は0〜100で入力してください。');render();return}const next=clone(state);next.master.categories[Number(t.dataset.rate)].rate=v;if(!commit(next))render()});render()}
function resetView(){if(!confirm('表示条件を初期化しますか？ 保存済みの売上・経費・立替記録、領収書、マスタは削除しません。'))return;if(dlg?.open)dlg.close();active='sales';year='all';saleOrder='date-desc';saleScope='all';expenseOrder='desc';expenseCategory='';render();$('acctBody').scrollTop=0}
function exportPDF(){
 if(loadFailed){alert('保存データを読み込めないため、出力できません。');return}
 const title=tabs.find(t=>t[0]===active)?.[1]||'経費管理',period=(year==='all'?'全年':year+'年')+(active==='sales'&&saleScope!=='all'?' ／ '+scopes.find(x=>x[0]===saleScope)[1]:'');
 const groups=[],sorted=k=>filter(k).slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))),amount=v=>money(v),val=v=>String(v??'—');
 const sales=active==='sales'?salesView(filter('sales')):sorted('sales'),expenses=sorted('expenses'),advances=sorted('advances'),a=aggregate(sales,expenses,advances);
 if(active==='sales'){groups.push({title:'売上記録（'+sales.length+'件）',rows:[['売上（税抜人件費・機材費） '+amount(a.allSales),'未入金請求額 '+amount(a.unpaid)],...sales.map(r=>{const c=saleCalc(r);return [val(r.date)+'　'+val(r.project)+'　'+(r.clientInvoiceNo?'インボイス番号 '+r.clientInvoiceNo+'　':'')+val(r.client),'請求額 '+amount(c.invoice)+'　人件費（税抜） '+amount(c.labor)+'　機材費（税抜） '+amount(c.equipment),'消費税 '+amount(c.tax)+'　立替金（税込） '+amount(c.advance)+'　入金額 '+amount(c.received),'源泉徴収 '+(r.withholding==='未確認'?'未確認':amount(c.withheld))+'　差額 '+signedMoney(c.difference),'撮影開始日 '+val(r.shootStart||'—')+'　支払期日 '+val(r.dueDate||'—')+'　振込日 '+val(r.paidDate||'—'),...(r.note?[r.note]:[])]})]})}
 else if(active==='expenses'||active==='advances'){const rows=active==='expenses'?expenses:advances;groups.push({title:title+'（'+rows.length+'件）',rows:[[active==='expenses'?'支払金額 '+amount(sum(rows,r=>num(r.amount)))+'　経費計上額 '+amount(a.expenses):'立替合計 '+amount(a.advance)+'　未精算 '+amount(a.unsettledAdvance)],...rows.map(r=>[val(r.date)+'　'+val(r.content)+'　'+val(r.category),'支払金額 '+amount(num(r.amount))+'　按分 '+val(r.rate)+'%　'+(active==='advances'?'按分額（参考） ':'経費計上額 ')+amount(costCalc(r)),...(r.settled?['精算状態 '+r.settled]:[]),...(r.note?[r.note]:[]), '領収書 '+(window.NoggyReceipts?.refs(r).length||0)+'件'])]})}
 else if(active==='summary'||active==='master'){
 const metrics=[['売上合計（入金済・税抜人件費・機材費）',a.paidSales],['経費合計',a.expenses],['売上 − 経費（参考）',a.paidSales-a.expenses],['売上合計（未入金含）',a.allSales],['請求金額合計（入金済）',a.paidInvoice],['請求金額合計（未入金含）',a.allInvoice],['入金額',a.received],['未入金合計（請求額）',a.unpaid],['源泉徴収額（入金済）',a.withheld],['未精算立替金',a.unsettledAdvance]];
 
 groups.push({title:'確定申告・参考集計',rows:metrics.map(([k,v])=>[k+'　'+amount(v)])},{title:'経費項目別集計',rows:breakdown(expenses).map(c=>[c.name+'　'+amount(c.total)])},{title:'集計条件',rows:[['売上の年区分：振込日、未入金は支払期日（未入力時は請求日）。経費・立替は日付で集計。'],['参考集計です。確定申告上の所得額・税額を確定するものではありません。立替記録は経費合計に含めません。']]})
 }
 window.NoggyExport.openAccounting({title:active==='master'?'確定申告':title,period,groups});
}
// Preserve the only editable source of older sales before removing history.
function preserveInvoice(record,history){
 const link=record.saleLink||record.historyId;
 if(!link)return true;
 if(loadFailed||edit||localStorage.getItem(key)!==snapshot){
  alert('経理データを確認できません。再読み込みしてから削除してください。');return false;
 }
 const pending=state.sales.filter(r=>r.saleLink===link&&!r.invoiceSource);
 if(!pending.length)return true;
 if(pending.length!==1||history.filter(x=>(x.saleLink||x.historyId)===link).length!==1){
  alert('転記元が複数あります。残す請求書を売上記録に再転記してから削除してください。');return false;
 }
 const next=clone(state);
 next.sales.find(r=>r.saleLink===link).invoiceSource=clone(record);
 return commit(next);
}
function transferSale(values,link,source){
 if(loadFailed||edit){alert('売上の編集中または読込エラーです。転記を中止しました。');return}
 const clean=s=>String(s||'').normalize('NFKC').replace(/\s/g,'').toLowerCase();
 const next=clone(state);
 let index=next.sales.findIndex(r=>r.saleLink===link);
 if(link.startsWith('from-sale:')){
  index=next.sales.findIndex(r=>r.id===link.slice('from-sale:'.length));
  if(index<0||(next.sales[index].saleLink&&next.sales[index].saleLink!==link)){
   alert('転記元の売上が削除または変更されています。売上記録を開き直してください。');return
  }
  source={...source,originalInvoice:values.invoice};
 }
 if(index<0){
  const same=next.sales.filter(r=>clean(r.client)===clean(values.client)&&clean(r.project)===clean(values.project)&&(r.shootStart?r.shootStart===values.shootStart:r.date===values.date));
  if(same.length>1){alert('同じ会社名・案件名・日付の売上が複数あります。売上記録をご確認ください。');return}
  if(same.length===1){
   if(!confirm('同じ会社・案件・日付の売上があります。既存の売上を更新しますか？ キャンセルで転記を中止します。'))return;
   index=next.sales.indexOf(same[0]);
  }
 }
 const old=index<0?null:normalizeSale(next.sales[index]);
 if(old?.saleLink)link=old.saleLink;
 if(old&&(clean(old.client)!==clean(values.client)||clean(old.project)!==clean(values.project))&&!confirm('転記先は「'+old.client+' ／ '+old.project+'」です。この売上を上書きしますか？ 別案件はキャンセルして請求書の「新規」から作成してください。'))return;
 if(old?.clientInvoiceNo&&!values.clientInvoiceNo&&clean(old.client)===clean(values.client))values.clientInvoiceNo=old.clientInvoiceNo;
 const summary=[old?'売上記録を更新':'売上記録に追加',values.client,values.clientInvoiceNo||'取引先番号 未入力',values.project,...(values.shootStart?['撮影開始 '+values.shootStart]:[]),'発行 '+values.date+' ／ 期日 '+values.dueDate,'人件費 '+money(values.labor)+' ／ 機材費 '+money(values.equipment),'消費税 '+money(values.serviceTax)+' ／ 立替金（税込） '+money(values.advance),'請求額 '+(old?money(old.invoice)+' → ':'')+money(values.invoice),'請求書の明細も売上に保存します。履歴は変更しません。'];
 if(old&&link.startsWith('from-sale:')&&Number(old.invoice)!==Number(values.invoice)&&
   !confirm('元の請求額 '+money(old.invoice)+' を '+money(values.invoice)+' に変更します。入金額と源泉徴収額は変わりません。続けますか？'))return;
 if(old)summary.push('入金情報・源泉徴収の設定・備考は保持します。');
 if(!confirm(summary.join('\n')))return;
 const row={...(old||blank('sales')),...values,matchInvoice:false,taxManual:false,saleLink:link,id:old?.id||crypto.randomUUID()};
 if(!old)row.withholdingBasis=priorBasis(row);
 if(index<0)next.sales.push(row);else next.sales[index]=row;
 row.invoiceSource={...clone(source),saleLink:link};
 if(!commit(next))return;
 active='sales';saleScope='all';if(year!=='all')year=recordYear('sales',row);render();
 return {link,message:old?'売上記録を更新しました。':'売上記録に転記しました。'};
}
return {init,preserveInvoice,transferSale,saleCalc,costCalc,aggregate,recordYear,resetView,exportPDF};
})();