'use strict';
function noggyReport(state,calc,docs={}){
 const years={};
 const salesHead=['請求日','支払期日','入金日','登録番号','会社名','撮影日','案件名','請求金額','人件費（税抜）','機材費（税抜）','立替金（税込）','消費税','入金額','源泉徴収額','差額','入金状況','請求書','領収書','備考','記録ID'];
 const costHead=['日付','内容','科目','支払金額','事業割合（%）','経費額','支払方法','備考','領収書','記録ID'];
 function init(y){
  const tabs={'売上記録':[salesHead],'経費記録':[costHead],'立替記録':[['日付','内容','科目','支払金額','精算状況','支払方法','備考','領収書','記録ID']],'未入金一覧':[salesHead],'取引先一覧':[['会社名','登録番号','件数','請求総額','未入金額']],'月別収支':[['月','売上（税抜）','請求額','入金額','経費額','売上－経費','立替支払額','源泉徴収額']],'確定申告用集計':[['区分','項目','金額（円）']]};
  for(let i=1;i<=12;i++)tabs['月別収支'].push([i+'月',0,0,0,0,0,0,0]);
  years[y]=tabs;return tabs;
 }
 init('2026');init('2027');
 for(const k of ['sales','expenses','advances'])for(const r of state[k]){
  const date=k==='sales'?(r.paidDate||r.dueDate||r.date):r.date;
  if(!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(date))throw Error('日付を確認してください');
  const y=date.slice(0,4),t=years[y]||init(y),m=t['月別収支'][+date.slice(5,7)],files=docs[r.id]||{},refs=files.receipts||'';
  if(k==='sales'){
   const c=calc.saleCalc(r),a=[r.date,r.dueDate,r.paidDate,r.clientInvoiceNo,r.client,r.shootStart,r.project,c.invoice,c.labor,c.equipment,c.advance,c.tax,c.received,c.withheld,c.difference,c.paid?'済':'未',files.invoice||'',refs,r.note,r.id];
   t['売上記録'].push(a);
   if(!c.paid)t['未入金一覧'].push(a);
   const list=t['取引先一覧'];let client=list.slice(1).find(v=>v[0]===r.client&&v[1]===r.clientInvoiceNo);
   if(!client){client=[r.client,r.clientInvoiceNo,0,0,0];list.push(client)}
   client[2]++;client[3]+=c.invoice||0;if(!c.paid)client[4]+=c.invoice||0;
   m[1]+=c.serviceBase||0;m[2]+=c.invoice||0;
   if(c.paid){m[3]+=c.received||0;m[7]+=c.withheld||0}
  }else{
   const a=[r.date,r.content,r.category,Number(r.amount)],b=[r.method,r.note,refs,r.id];
   if(k==='expenses'){
    const cost=calc.costCalc(r);t['経費記録'].push([...a,r.rate===''?'':Number(r.rate),cost,...b]);m[4]+=cost||0;
   }else{t['立替記録'].push([...a,r.settled,...b]);m[6]+=Number(r.amount)||0}
  }
  m[5]=m[1]-m[4];
 }
 for(const t of Object.values(years)){
  const ms=t['月別収支'],sum=ms[0].map((_,i)=>i?ms.slice(1).reduce((n,r)=>n+r[i],0):'年間計');ms.push(sum);
  const cats=new Map();let missing=0;
  for(const a of t['経費記録'].slice(1)){cats.set(a[2],(cats.get(a[2])||0)+(a[5]||0));if(a[5]==null)missing++}
  t['確定申告用集計'].push(['参考','売上（税抜）',sum[1]],...Array.from(cats,([k,v])=>['経費',k,v]),['合計','経費',sum[4]],['参考','売上－経費',sum[5]],['入金済','源泉徴収額（確認分）',sum[7]],['要確認','経費額未確定（件）',missing],['集計基準','売上は入金日、未入金は支払期日、期日なしは請求日。経費・立替は支払日。','']);
  for(const rows of Object.values(t))for(const row of rows)for(let i=0;i<row.length;i++)if(row[i]==null)row[i]='';
 }
 return years;
}
