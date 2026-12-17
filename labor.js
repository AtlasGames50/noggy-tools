'use strict';
window.NoggyLabor=(()=>{
const $=id=>document.getElementById(id), key='noggy-tools-labor-v1', copy=v=>JSON.parse(JSON.stringify(v)), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), yen=n=>'¥'+Math.round(n).toLocaleString('ja-JP'), id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,9);
const roles=[['1st',[33000,30000,28000]],['2nd',[28000,25000,23000]],['3rd',[23000,20000,18000]],['4th',[18000,15000,13000]],['見習い',[13000,10000]]];
const mkRate=(name,mode,value)=>({id:id(),name,mode,value});
const defaults=()=>({roles:roles.map(([name,prices])=>({name,prices:prices.join(',')})),rates:[mkRate('機材チェック','fixed',50),mkRate('早朝③','hour',200),mkRate('早朝②','hour',150),mkRate('早朝①','hour',125),mkRate('基本（100%）','fixed',100),mkRate('深夜①','hour',125),mkRate('深夜②','hour',150),mkRate('深夜③','hour',200),mkRate('移動日','fixed',50),mkRate('ミールチャージ','yen',2000),mkRate('キャンセルフィー','fixed',100),mkRate('ロケハン','fixed',100),mkRate('基本（100% / 1h）','hour',100)]});
const blank=()=>({id:id(),project:'',company:'',staff:[]});
let state={master:defaults(),draft:blank(),history:[]};try{const x=JSON.parse(localStorage.getItem(key)||'null');if(x?.master?.rates&&x?.master?.roles&&Array.isArray(x.draft?.staff)&&Array.isArray(x.history))state=x}catch{}
function persist(){try{localStorage.setItem(key,JSON.stringify(state));return true}catch{const n=$('laborNotice');if(n)n.textContent='端末への保存に失敗しました。空き容量を確認してください。';return false}}
const parse=v=>{const m=/^(\d{1,2}):([0-5]\d)$/.exec(String(v));return m?+m[1]*60+ +m[2]:null};
const clock=v=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
const duration=(a,b)=>{const x=parse(a),y=parse(b);return x===null||y===null||y<x?null:y-x};
// Migrate old 0–23 hour inputs without splitting the shooting day.
function migrateDay(d){if(d.extendedTime)return;const x=parse(d.start),y=parse(d.end);if(x!==null&&y!==null&&y<x)d.end=clock(y+1440);for(const r of d.rows){let a=parse(r.start),b=parse(r.end);if(a!==null&&x!==null&&a<x&&a<1440&&parse(d.end)>=1440){a+=1440;r.start=clock(a)}if(a!==null&&b!==null&&b<a&&b<1440){b+=1440;r.end=clock(b)} }d.extendedTime=true}
for(const draft of [state.draft,...state.history])for(const s of draft.staff||[])for(const d of s.days||[]){migrateDay(d);delete d.auto;}
const num=v=>String(v).trim()!==''&&Number.isFinite(+v)&&+v>=0?+v:null;
const fmtMin=m=>Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0')+'m':'');
// Rate categories follow the source master: 100% per day is fixed; hourly categories use 0.1 day per hour times the selected multiplier.
const isCheck=r=>r?.mode==='fixed'&&/^機材チェック(?:\s|[（(]|$)/.test(r.name||'');
function calcRow(s,r){const b=num(s.base),v=num(r.rate?.value);if(b===null||b<=0||v===null||!r.rate?.name)return null;if(r.rate.mode==='yen')return v;if(r.rate.mode==='fixed'){if(!isCheck(r.rate)&&r.start&&r.end&&duration(r.start,r.end)===null)return null;return b*v/100;}const mins=duration(r.start,r.end);return mins!==null?b*v/100*mins/600:null}
function calcStaff(s){let raw=0,invalid=0;for(const d of s.days){if(!d.date||!d.rows.length)invalid++;for(const r of d.rows){const v=calcRow(s,r);if(v===null)invalid++;else raw+=v}}const b=num(s.base),n=num(s.count);if(!(b>0)||!(n>=1)||!Number.isInteger(n)||!s.role||!s.days.length)invalid++;const days=b>0?Math.round((raw/b+Number.EPSILON)*100)/100:0;const subtotal=Math.round((b||0)*days*(n||0));return {raw,invalid,days,subtotal,tax:Math.round(subtotal*.1),gross:subtotal+Math.round(subtotal*.1)}}
const perPerson=s=>calcStaff({...s,count:1});
function totals(d){return d.staff.reduce((a,s)=>{const t=calcStaff(s);return {net:a.net+t.subtotal,tax:a.tax+t.tax,gross:a.gross+t.gross,invalid:a.invalid+t.invalid,count:a.count+(num(s.count)||0)}},{net:0,tax:0,gross:0,invalid:0,count:0})}
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const rolePrices=role=>String(state.master.roles.find(r=>r.name===role)?.prices||'').split(/[,、\s]+/).filter(v=>num(v)>0);
const basicRate=()=>state.master.rates.find(r=>r.mode==='fixed'&&r.name.startsWith('基本'))||{id:'manual-basic',name:'基本',mode:'fixed',value:100};
const overRate=()=>state.master.rates.find(r=>r.mode==='hour'&&r.name.startsWith('深夜①'))||{id:'manual-over',name:'超過',mode:'hour',value:125};
const newRow=(rate=basicRate(),start='08:00',end='18:00')=>({id:id(),rate:copy(rate),start,end});
const newDay=()=>({id:id(),date:today(),extendedTime:true,rows:[newRow()]});
function newStaff(){const role=state.master.roles[0]?.name||'1st';return {id:id(),role,name:'',base:rolePrices(role)[0]||33000,count:1,fold:false,days:[newDay()]}}
function option(value,label,selected){return '<option value="'+esc(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+esc(label)+'</option>'}
function input(k,v,mode='text',type='text'){return '<input type="'+type+'" data-field="'+k+'" inputmode="'+mode+'" value="'+esc(v)+'" aria-label="'+esc(k)+'" autocomplete="off">'}
const label=(t,html)=>'<label><span>'+t+'</span>'+html+'</label>';
const act=(a,t,cl='quiet')=>'<button type="button" class="'+cl+'" data-act="'+a+'">'+t+'</button>';
function rateLabel(r){if(isCheck(r))return '機材チェック　'+(+r.value/100)+'d';const name=r.name.replace(/\s*[（(]\d+%\s*(?:\/\s*\d+h)?[）)]\s*$/,'');return name+'　'+(r.mode==='yen'?yen(+r.value):r.value+'%'+(r.mode==='hour'?' / h':'（定額）'))}
function selectRate(r){const rates=state.master.rates,matched=rates.find(x=>x.id===r.rate.id&&x.name===r.rate.name&&x.mode===r.rate.mode&&(isCheck(x)||+x.value===+r.rate.value));return '<select data-field="rate" aria-label="料金区分">'+(!matched?option('__saved',rateLabel(r.rate)+'（保存時）','__saved'):'')+rates.map(x=>option(x.id,isCheck(x)?'機材チェック':rateLabel(x),matched?.id)).join('')+'</select>'}
function timeButton(k,v){return '<button type="button" class="laborTime" data-time="'+k+'" aria-label="'+(k==='start'?'開始時刻':'終了時刻')+'">'+(v?esc(v):'<span class="laborTimeEmpty">--:--</span>')+'</button>'}
function checkSelect(r){const v=+r.rate.value;return '<select data-field="checkDays" aria-label="機材チェック日数">'+(![50,100].includes(v)?option(v,(v/100)+'d（保存時）',v):'')+option(50,'0.5d',v)+option(100,'1d',v)+'</select>'}
function renderRow(s,r){const sum='<div class="laborLineSum"><small>小計</small><strong data-rowtotal>'+(calcRow(s,r)===null?'未確定':yen(calcRow(s,r)))+'</strong></div>';return '<div class="laborLine" data-r="'+esc(r.id)+'"><div class="laborRateHead">'+selectRate(r)+act('delRow','×','quiet laborDelete')+'</div>'+(isCheck(r.rate)?'<div class="laborCheckDays">'+checkSelect(r)+sum+'</div>':'<div class="laborTimes">'+timeButton('start',r.start)+'<span class="laborDash">〜</span>'+timeButton('end',r.end)+sum+'</div>')+'</div>'}
function renderDay(s,d){return '<section class="laborDay" data-d="'+esc(d.id)+'"><div class="laborDayHead">'+label('稼働日',input('date',d.date,'text','date'))+act('delDay','×','quiet laborDelete')+'</div><div class="laborButtons">'+act('addRow','＋ 料金区分')+'</div><div class="laborLines">'+d.rows.map(r=>renderRow(s,r)).join('')+'</div></section>'}
function renderStaff(s,i){const t=calcStaff(s),one=perPerson(s),multiple=Number(s.count)>1,prices=rolePrices(s.role);return '<section class="panel laborStaff" data-s="'+esc(s.id)+'"><div class="laborStaffHead">'+act('up','↑')+act('down','↓')+'<button type="button" class="laborFold" data-act="fold"><b>'+String(i+1).padStart(2,'0')+'　撮影 '+esc(s.role)+'　'+esc(s.name)+'</b><strong data-staffhead>'+yen(t.subtotal)+'</strong><span>'+(s.fold?'⌄':'⌃')+'</span></button>'+act('delStaff','×','quiet laborDelete')+'</div>'+(s.fold?'':'<div class="laborStaffBody"><div class="laborFields">'+label('役職','<select data-field="role">'+(!state.master.roles.some(r=>r.name===s.role)?option(s.role,s.role,s.role):'')+state.master.roles.map(r=>option(r.name,r.name,s.role)).join('')+'</select>')+label('氏名',input('name',s.name))+label('基本単価','<select data-field="basePreset">'+(!prices.includes(String(s.base))?option(s.base,yen(+s.base||0)+'（個別）',s.base):'')+prices.map(v=>option(v,yen(+v),s.base)).join('')+'</select>')+label('単価手入力（円）',input('base',s.base,'numeric'))+label('人数',input('count',s.count,'numeric'))+'</div>'+(i>0?'<div class="laborCopyAction">'+act('copyFirst','先頭の助手の稼働明細をコピー')+'</div>':'')+s.days.map(d=>renderDay(s,d)).join('')+act('addDay','＋ 稼働日','lineadd')+'<div class="laborSubtotal"><span data-days>'+(multiple?s.count+'名合計':t.days.toFixed(2)+' d')+'</span><span data-net>税抜 '+yen(t.subtotal)+'</span><b data-gross>税込 '+yen(t.gross)+'</b></div><div class="laborSubtotal laborPerPerson" data-person'+(multiple?'':' hidden')+'><span>1人あたり</span><span data-personnet>税抜 '+yen(one.subtotal)+'</span><b data-persongross>税込 '+yen(one.gross)+'</b><span data-persondays>稼働時間 '+one.days.toFixed(2)+'d</span></div></div>')+'</section>'}
function render(){const d=state.draft;$('laborProject').value=d.project;$('laborCompany').value=d.company;$('laborStaffs').innerHTML=d.staff.map(renderStaff).join('')||'<p class="empty">助手を追加してください。</p>';update()}
function update(){const d=state.draft,t=totals(d);$('laborCount').textContent=t.count+'名';$('laborNet').textContent=yen(t.net);$('laborGross').textContent=yen(t.gross);$('laborNotice').textContent=t.invalid?'未確定の入力があります（'+t.invalid+'件）。出力前に修正してください。':'';for(const s of d.staff){const el=$('laborStaffs').querySelector('[data-s="'+s.id+'"]');if(!el)continue;const a=calcStaff(s),one=perPerson(s),multiple=Number(s.count)>1,person=el.querySelector('[data-person]');if(person)person.hidden=!multiple;for(const [k,v] of [['staffhead',yen(a.subtotal)],['days',multiple?s.count+'名合計':a.days.toFixed(2)+' d'],['net','税抜 '+yen(a.subtotal)],['gross','税込 '+yen(a.gross)],['personnet','税抜 '+yen(one.subtotal)],['persongross','税込 '+yen(one.gross)],['persondays','稼働時間 '+one.days.toFixed(2)+'d']]){const x=el.querySelector('[data-'+k+']');if(x)x.textContent=v}for(const day of s.days){const de=el.querySelector('[data-d="'+day.id+'"]');if(!de)continue;for(const r of day.rows){const x=de.querySelector('[data-r="'+r.id+'"] [data-rowtotal]');if(x)x.textContent=calcRow(s,r)===null?'未確定':yen(calcRow(s,r))}}}window.NoggyPreview?.refresh('labor')}
function changed(){update();persist()}
function locate(el){const s=state.draft.staff.find(s=>s.id===el.closest('[data-s]')?.dataset.s),d=s?.days.find(d=>d.id===el.closest('[data-d]')?.dataset.d),r=d?.rows.find(r=>r.id===el.closest('[data-r]')?.dataset.r);return {s,d,r}}
function change(e){const el=e.target,k=el.dataset.field;if(!k)return;const {s,d,r}=locate(el);if(!s)return;if(k==='rate'&&r){const x=state.master.rates.find(x=>x.id===el.value);if(x){const wasCheck=isCheck(r.rate),oldValue=r.rate.value;r.rate=copy(x);if(isCheck(r.rate)){r.rate.value=wasCheck?oldValue:([50,100].includes(+x.value)?+x.value:50);}}render();persist();return}if(k==='checkDays'&&r&&isCheck(r.rate)){const value=+el.value;if([50,100].includes(value))r.rate.value=value;changed();return}if(k==='role'){s.role=el.value;s.base=rolePrices(s.role)[0]||'';render();persist();return}if(k==='basePreset'){s.base=el.value;render();persist();return}(r||d||s)[k]=el.value;if(k==='base'){const preset=el.closest('[data-s]').querySelector('[data-field="basePreset"]');if(preset){if(!Array.from(preset.options).some(o=>o.value===s.base)){const o=document.createElement('option');o.value=s.base;o.textContent=yen(+s.base||0)+'（個別）';preset.append(o)}preset.value=s.base}}changed()}
function copyFirstDays(source,target){target.days=source.days.map(d=>({...copy(d),id:id(),rows:d.rows.map(r=>({...copy(r),id:id()}))}));}
function click(e){const time=e.target.closest('[data-time]');if(time){openTime(time);return}const b=e.target.closest('[data-act]');if(!b)return;const {s,d,r}=locate(b);if(!s)return;const a=b.dataset.act,staff=state.draft.staff,i=staff.indexOf(s);if(a==='fold')s.fold=!s.fold;else if(a==='up'&&i>0)[staff[i-1],staff[i]]=[staff[i],staff[i-1]];else if(a==='down'&&i<staff.length-1)[staff[i+1],staff[i]]=[staff[i],staff[i+1]];else if(a==='delStaff'){if(!confirm('この助手を削除しますか？'))return;staff.splice(i,1)}else if(a==='copyFirst'&&i>0){if(!staff[0].days.length){alert('先頭の助手に稼働明細がありません。');return}if(s.days.length&&!confirm('先頭の助手の稼働日・料金区分・時刻で、この助手の稼働明細を置き換えますか？'))return;copyFirstDays(staff[0],s)}else if(a==='addDay')s.days.push(newDay());else if(a==='delDay'&&d){if(!confirm('この稼働日を削除しますか？'))return;s.days=s.days.filter(x=>x!==d)}else if(a==='addRow'&&d){d.rows.push(newRow(overRate(),d.rows.slice().reverse().find(row=>!isCheck(row.rate)&&row.end)?.end||'',''))}else if(a==='delRow'&&r){d.rows=d.rows.filter(x=>x!==r)}render();persist()}
function renderMaster(){const m=state.master;$('laborMasterRows').innerHTML='<h3>役職・基本単価（複数はカンマ区切り）</h3>'+m.roles.map((r,i)=>'<div class="laborMasterRow" data-roleindex="'+i+'">'+input('name',r.name)+input('prices',r.prices)+act('removeRole','×','quiet laborDelete')+'</div>').join('')+act('addRole','＋ 役職')+'<h3>料金区分</h3>'+m.rates.map((r,i)=>'<div class="laborMasterRow laborRate" data-rateindex="'+i+'">'+input('name',r.name)+'<select data-field="mode">'+[['fixed','固定（基本単価比 %）'],['hour','時間制（倍率 %）'],['yen','定額（円）']].map(([v,l])=>option(v,l,r.mode)).join('')+'</select>'+input('value',r.value,'decimal')+act('rateUp','↑')+act('rateDown','↓')+act('removeRate','×','quiet laborDelete')+'</div>').join('')+act('addRate','＋ 料金区分')}
let masterBefore=null;
function openMaster(){masterBefore=copy(state.master);renderMaster();$('laborMasterDialog').showModal()}
function saveMaster(){const m=state.master;if(m.roles.some(r=>!r.name.trim()||!String(r.prices).split(/[,、\s]+/).filter(Boolean).length||String(r.prices).split(/[,、\s]+/).filter(Boolean).some(v=>!(num(v)>0)))||new Set(m.roles.map(r=>r.name)).size!==m.roles.length||m.rates.some(r=>!r.name.trim()||num(r.value)===null)){alert('名称・単価・倍率を確認してください。役職名は重複できません。');return}masterBefore=null;persist();$('laborMasterDialog').close();render()}
function masterEvent(e){const el=e.target,k=el.dataset.field,ri=el.closest('[data-roleindex]')?.dataset.roleindex,ci=el.closest('[data-rateindex]')?.dataset.rateindex;const m=state.master;if(k){const r=ri!==undefined?m.roles[+ri]:ci!==undefined?m.rates[+ci]:null;if(r)r[k]=el.value;return}const b=el.closest('[data-act]');if(!b)return;const a=b.dataset.act;if(a==='addRole')m.roles.push({name:'新規役職',prices:'30000'});else if(a==='addRate')m.rates.push(mkRate('新規料金区分','hour',100));else if(a==='removeRole')m.roles.splice(+ri,1);else if(a==='removeRate')m.rates.splice(+ci,1);else if(a==='rateUp'&&+ci>0)[m.rates[+ci-1],m.rates[+ci]]=[m.rates[+ci],m.rates[+ci-1]];else if(a==='rateDown'&&+ci<m.rates.length-1)[m.rates[+ci+1],m.rates[+ci]]=[m.rates[+ci],m.rates[+ci+1]];renderMaster()}
function saveHistory(){if(!state.draft.staff.length||totals(state.draft).invalid){alert('助手と未確定の入力を確認してください。');return}const snapshot={...copy(state.draft),savedAt:new Date().toISOString()};const i=state.history.findIndex(h=>h.id===snapshot.id);if(i<0)state.history.unshift(snapshot);else state.history[i]=snapshot;if(persist())$('laborNotice').textContent='履歴に保存しました。'}
function openHistory(){$('laborHistoryRows').innerHTML=state.history.map(h=>'<div class="laborHistoryRow"><button class="quiet" data-load="'+esc(h.id)+'">'+esc(h.project||'案件名未入力')+'　'+yen(totals(h).gross)+'<br><small>'+esc(h.savedAt.slice(0,10))+'</small></button><button class="quiet laborDelete" data-remove="'+esc(h.id)+'">×</button></div>').join('')||'<p>履歴はありません。</p>';$('laborHistoryDialog').showModal()}
function fresh(){if(state.draft.staff.length&&!confirm('新規見積もりに切り替えますか？ 未保存の入力は消えます。'))return;state.draft=blank();render();persist()}
// Shared PDF/image/preview pagination. Keep a complete assistant together whenever possible.
const PDF_NOTE='※計算の際に生じる端数は小数点第3位を四捨五入いたします。';
function pdfNames(s){const name=String(s.name||'').trim();if(+s.count<=1)return name;return /[,、，／/;；]/.test(name)?name.split(/\s*[,、，／/;；]\s*/).filter(Boolean).join('　／　'):name.replace(/[\s　]+/g,'　　')}
function plan(ctx,data){
 const ranges=data.staff.flatMap(s=>s.days.map(d=>({start:d.date})));if(ctx)ctx.font='600 16px sans-serif';const dateLines=ctx?.measureText?NoggyDates.displayLines(ranges,ctx,620):NoggyDates.lines(ranges,58);const firstY=195+Math.max(1,dateLines.length)*22,otherY=65,bottom=1057;
 function paginate(step){
 const pages=[[]], current=()=>pages[pages.length-1], cap=()=>Math.floor((bottom-(pages.length===1?firstY:otherY))/step)+1, fullCap=Math.floor((bottom-otherY)/step)+1, room=()=>cap()-current().length, next=()=>{if(current().length)pages.push([])}, add=lines=>current().push(...lines);
 if(cap()<6)return null;
 for(let si=0;si<data.staff.length;si++){
  const s=data.staff[si], t=calcStaff(s), head={kind:'staff',role:'撮影 '+s.role,count:s.count+'名',name:pdfNames(s),base:yen(+s.base)}, continued={...head,continued:true};
  const groups=s.days.map(d=>({date:String(d.date||'').slice(5).replace('-','/'),rows:d.rows.map((r,i)=>({kind:'row',date:i?'':String(d.date||'').slice(5).replace('-','/'),text:rateLabel(r.rate),time:!isCheck(r.rate)&&(r.rate.mode==='hour'||r.rate.mode==='fixed')&&r.start&&r.end?r.start+'〜'+r.end:'—',sum:calcRow(s,r)===null?'未確定':yen(calcRow(s,r))}))})).filter(g=>g.rows.length);
  const multiple=Number(s.count)>1,one=perPerson(s);const tail=[{kind:'sub',net:yen(t.subtotal),gross:yen(t.gross),days:multiple?'':t.days.toFixed(2)+'d',label:multiple?s.count+'名合計':''}];if(multiple)tail.push({kind:'person',label:'1人あたり',net:yen(one.subtotal),gross:yen(one.gross),days:one.days.toFixed(2)+'d'});
  if(si===data.staff.length-1)tail.push({kind:'note',text:PDF_NOTE});
  const columns={kind:'columns'};
  const size=2+groups.reduce((n,g)=>n+g.rows.length,0)+tail.length;
  const gap=current().length?1:0;
  if(size+gap<=room()){if(gap)add([{kind:'gap'}]);add([head,columns,...groups.flatMap(g=>g.rows),...tail]);continue}
  if(size<=fullCap&&current().length){next();add([head,columns,...groups.flatMap(g=>g.rows),...tail]);continue}
  if(size<=fullCap&&pages.length===1&&!current().length&&size>cap()){ /* first page has less room; keep first page useful by splitting only if necessary */ }
  // Large assistant: split at a shooting-day boundary if possible. Repeat identity, date, and keep final totals with final details.
  if(current().length)next();add([head,columns]);
  for(let gi=0;gi<groups.length;gi++){
   const g=groups[gi], last=gi===groups.length-1, reserve=last?tail.length:0;let offset=0;
   if(g.rows.length+reserve<=fullCap-2&&g.rows.length+reserve>room()&&current().length>2){next();add([continued,columns])}
   while(offset<g.rows.length){
    let remaining=g.rows.length-offset;
    if(remaining+reserve<=room()){const part=g.rows.slice(offset);if(offset)part[0]={...part[0],date:g.date};add(part);offset=g.rows.length;break}
    if(room()===0||(last&&remaining<=1)){next();add([continued,columns]);continue}
    let take=Math.min(room(),remaining-(last?1:0));
    if(last&&remaining>=4&&remaining-take<3)take=remaining-3;
    if(take<=0){next();add([continued,columns]);continue}
    const part=g.rows.slice(offset,offset+take);if(offset)part[0]={...part[0],date:g.date};add(part);offset+=take;
    if(offset<g.rows.length){next();add([continued,columns])}
   }
  }
  add(tail);
 }
 return {pages,step,splits:pages.flat().filter(l=>l.continued).length};
 }
 const candidates=[27,25,23,21,19].map(paginate).filter(Boolean);if(!candidates.length)throw Error('稼働日が多すぎて帳票に収まりません。');candidates.sort((a,b)=>a.pages.length-b.pages.length||a.splits-b.splits||b.step-a.step);const best=candidates[0];
 const metrics=best.pages.map((page,i)=>{const start=i===0?firstY:otherY;const step=Math.min(27,Math.max(best.step,(bottom-start)/Math.max(1,page.length-1)));return {start,step}});return {...best,dateLines,metrics};
}
function draw(canvas,p,index,data,scale=1){
 const W=794,H=1122;canvas.width=Math.round(W*scale);canvas.height=Math.round(H*scale);const c=canvas.getContext('2d');c.scale(scale,scale);c.fillStyle='#fff';c.fillRect(0,0,W,H);const ink='#202020',muted='#555555',line='#d6d6d6';c.fillStyle=ink;const fit=(t,x,y,max)=>c.fillText(String(t),x,y,max);
 if(index===0){c.fillStyle='#555555';c.fillRect(42,36,5,29);c.fillStyle=ink;c.font='bold 26px sans-serif';c.textAlign='left';fit('撮影部人件費見積書',58,61,690);c.font='bold 13px sans-serif';fit('作品名',51,118,68);c.font='16px sans-serif';fit(data.project||'—',128,118,615);const dates=p.dateLines||[],h=Math.max(1,dates.length)*22+13;c.fillStyle='#f0f0f0';c.fillRect(42,133,710,h);c.fillStyle='#444444';c.font='bold 13px sans-serif';fit('稼働日',51,152,68);c.fillStyle='#222222';c.font='600 16px sans-serif';(dates.length?dates:['—']).forEach((v,i)=>fit(v,128,152+i*22,615));}
 else{c.fillStyle=muted;c.font='bold 14px sans-serif';c.textAlign='left';fit('撮影部人件費見積書（続き）',42,30,710);}
 const metric=p.metrics[index],step=metric.step;let y=metric.start;const fs=n=>Math.max(n===12?10:11,Math.round(n*step/27));let stripe=0;
 const band=(color)=>{c.fillStyle=color;c.fillRect(42,y-step*.67,710,step-1)};const rule=(color=line)=>{c.strokeStyle=color;c.lineWidth=.65;c.beginPath();c.moveTo(42,y+step*.29);c.lineTo(752,y+step*.29);c.stroke()};
 for(const l of p.pages[index]){
  if(l.kind==='gap'){y+=step;continue}
  if(l.kind==='staff'){
   stripe=0;band('#e2e2e2');c.fillStyle='#555555';c.fillRect(42,y-step*.67,4,step-1);c.fillStyle=ink;c.font='bold '+fs(15)+'px sans-serif';c.textAlign='left';fit(l.role+(l.continued?'（続）':''),50,y,115);fit(l.count,180,y,48);fit(l.name,245,y,355);c.textAlign='right';fit(l.base,743,y,125);c.textAlign='left';
  }else if(l.kind==='columns'){
   band('#f3f3f3');c.fillStyle=muted;c.font='bold '+fs(12)+'px sans-serif';c.textAlign='left';fit('日付',49,y,65);fit('料金区分',120,y,320);fit('時間',450,y,145);c.textAlign='right';fit('小計',747,y,120);c.textAlign='left';c.strokeStyle='#dcdcdc';c.beginPath();c.moveTo(42,y+step*.29);c.lineTo(752,y+step*.29);c.stroke();
  }else if(l.kind==='sub'||l.kind==='person'){
   band(l.kind==='person'?'#f3f3f3':'#eaeaea');c.fillStyle=ink;c.font='bold '+fs(14)+'px sans-serif';c.textAlign='left';if(l.label)fit(l.label,50,y,105);c.textAlign='right';fit('税抜 '+l.net,345,y,185);fit('税込 '+l.gross,545,y,190);if(l.days)fit('稼働時間 '+l.days,743,y,190);c.textAlign='left';
  }else if(l.kind==='note'){
   c.fillStyle='#444444';c.font=fs(12)+'px sans-serif';fit(l.text,42,y,710);
  }else{
   if(l.date)stripe++;if(stripe%2)band('#f9f9f9');c.fillStyle=ink;c.font=(l.date?'600 ':'')+fs(13)+'px sans-serif';fit(l.date,49,y,65);c.font=fs(13)+'px sans-serif';fit(l.text,120,y,320);fit(l.time,450,y,145);c.font='600 '+fs(13)+'px sans-serif';c.textAlign='right';fit(l.sum,747,y,120);c.textAlign='left';rule();
  }
  y+=step;
 }
 c.fillStyle='#666666';c.font='12px sans-serif';c.textAlign='right';c.fillText((index+1)+' / '+p.pages.length,752,1090);
}
function exportFile(kind){if(!state.draft.staff.length||totals(state.draft).invalid){alert('助手と未確定の入力を確認してください。');return}window.NoggyExport.openLabor(kind,copy(state.draft))}
let timeSession=null;
function openTime(button){const {s,d,r}=locate(button);if(!s||!d||!r)return;const k=button.dataset.time,obj=r,v=obj[k]||'';timeSession={s,d,r,k,obj,digits:v.replace(':','')};$('laborTimeTitle').textContent=k==='start'?'開始時刻':'終了時刻';$('laborTimeInput').value=timeSession.digits;refreshTime();$('laborTimeDialog').showModal();$('laborTimeInput').focus();$('laborTimeInput').select()}
function digitsToTime(digits){if(!/^\d{1,4}$/.test(digits))return null;const p=digits.padStart(4,'0'),h=+p.slice(0,2),m=+p.slice(2);return m<60?clock(h*60+m):null}
function refreshTime(){const t=timeSession;if(!t)return;const p=t.digits.padStart(4,'0');$('laborTimeValue').textContent=t.digits?p.slice(0,2)+':'+p.slice(2):'--:--';$('laborTimeError').textContent=t.digits&&!digitsToTime(t.digits)?'分は00〜59で入力してください。':'';$('laborTimeOK').disabled=!digitsToTime(t.digits)}
function commitTime(clear=false){const t=timeSession;if(!t)return;const v=clear?'':digitsToTime(t.digits);if(v===null)return;if(!clear&&t.k==='end'&&parse(t.obj.start)!==null&&parse(v)<parse(t.obj.start)){$('laborTimeError').textContent='翌日の時刻は24時以降で入力してください（例：27:00）。';return}t.obj[t.k]=v;$('laborTimeDialog').close();render();persist()}
function initTime(){
 document.body.insertAdjacentHTML('beforeend','<dialog id="laborTimeDialog" aria-labelledby="laborTimeTitle"><div class="pickerhead"><h2 id="laborTimeTitle">時刻入力</h2><button type="button" class="iconbtn" id="laborTimeClose" aria-label="閉じる">×</button></div><input id="laborTimeInput" type="text" inputmode="numeric" autocomplete="off" aria-label="時刻を数字で入力" placeholder="例：2500"><div id="laborTimeValue" aria-live="polite"></div><p class="laborTimeHint">500 → 05:00　2500 → 25:00<br>翌日は24時以降で入力</p><div id="laborTimeError" role="status"></div><div class="laborTimeActions"><button type="button" class="quiet" id="laborTimeClear">未入力にする</button><button type="button" class="primary" id="laborTimeOK">確定</button></div></dialog>');
 const input=$('laborTimeInput');
 $('laborTimeClose').onclick=()=>$('laborTimeDialog').close();
 $('laborTimeDialog').addEventListener('close',()=>{timeSession=null});
 function readTime(){
  if(!timeSession)return;
  const digits=input.value.normalize('NFKC').replace(/[^0-9]/g,'').slice(0,4);
  if(input.value!==digits)input.value=digits;
  timeSession.digits=digits;refreshTime()
 }
 input.addEventListener('input',e=>{if(!e.isComposing)readTime()});
 input.addEventListener('compositionend',readTime);
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();readTime();commitTime()}});
 $('laborTimeOK').onclick=()=>{readTime();commitTime()};
 $('laborTimeClear').onclick=()=>commitTime(true)
}

function init(){initTime();const page=$('labor');page.innerHTML='<div class="laborHeader"><div class="pageTitleBar"><h1>人件費見積もり</h1></div><div class="laborButtons"><button id="laborNew" class="quiet">新規</button><button id="laborSave" class="quiet">履歴保存</button><button id="laborHistory" class="quiet">履歴</button><button id="laborMaster" class="quiet">単価設定</button></div></div><div id="laborContent" class="content"><section class="panel laborProject"><div class="laborFields"><label><span>作品名・案件名</span><input id="laborProject" autocomplete="off"></label><label><span>制作会社</span><input id="laborCompany" autocomplete="off"></label></div></section><div class="laborSummary"><div><small>助手</small><b id="laborCount"></b></div><div><small>税抜合計</small><b id="laborNet"></b></div><div><small>税込合計</small><b id="laborGross"></b></div></div><p id="laborNotice" role="status"></p><div class="laborSectionHead"><h2>撮影部</h2><button id="laborAdd" class="primary">＋ 助手追加</button></div><div id="laborStaffs"></div><div class="laborButtons laborExport"><button id="laborPDF" class="quiet">PDF保存</button><button id="laborImage" class="quiet">画像保存</button></div></div>';document.body.insertAdjacentHTML('beforeend','<dialog id="laborMasterDialog"><div class="pickerhead"><h2>人件費マスター</h2><button id="laborMasterClose" class="iconbtn">×</button></div><div id="laborMasterRows"></div><button id="laborMasterSave" class="primary">保存</button></dialog><dialog id="laborHistoryDialog"><div class="pickerhead"><h2>人件費見積もり履歴</h2><button id="laborHistoryClose" class="iconbtn">×</button></div><div id="laborHistoryRows"></div></dialog>');$('laborProject').oninput=e=>{state.draft.project=e.target.value;changed()};$('laborCompany').oninput=e=>{state.draft.company=e.target.value;changed()};$('laborStaffs').addEventListener('input',e=>{if(e.target.tagName!=='SELECT')change(e)});$('laborStaffs').addEventListener('change',e=>{if(e.target.tagName==='SELECT')change(e)});$('laborStaffs').onclick=click;$('laborAdd').onclick=()=>{state.draft.staff.push(newStaff());render();persist()};$('laborNew').onclick=fresh;$('laborSave').onclick=saveHistory;$('laborHistory').onclick=openHistory;$('laborMaster').onclick=openMaster;$('laborPDF').onclick=()=>exportFile('pdf');$('laborImage').onclick=()=>exportFile('png');$('laborMasterRows').oninput=e=>{if(e.target.tagName!=='SELECT')masterEvent(e)};$('laborMasterRows').onchange=e=>{if(e.target.tagName==='SELECT')masterEvent(e)};$('laborMasterRows').onclick=e=>{if(e.target.closest('button'))masterEvent(e)};$('laborMasterSave').onclick=saveMaster;$('laborMasterClose').onclick=()=>$('laborMasterDialog').close();$('laborMasterDialog').addEventListener('close',()=>{if(masterBefore){state.master=masterBefore;masterBefore=null}});$('laborHistoryClose').onclick=()=>$('laborHistoryDialog').close();$('laborHistoryRows').onclick=e=>{const load=e.target.closest('[data-load]'),remove=e.target.closest('[data-remove]');if(load){const h=state.history.find(h=>h.id===load.dataset.load);if(h&&confirm('保存済み見積もりを開きますか？')){state.draft=copy(h);$('laborHistoryDialog').close();render();persist()}}else if(remove&&confirm('履歴を削除しますか？')){state.history=state.history.filter(h=>h.id!==remove.dataset.remove);persist();$('laborHistoryDialog').close();openHistory()}};render()}
function resetDraft(){if(!confirm('現在の人件費見積もりの入力をリセットしますか？ 保存済み履歴と単価設定は保持します。'))return;state.draft=blank();render();persist()}
return {init,resetDraft,previewData:()=>copy(state.draft),plan,draw,calcRow,calcStaff,totals};
})();