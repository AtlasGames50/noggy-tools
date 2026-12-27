'use strict';
window.NoggyImport=(()=>{
 const clean=s=>s.normalize('NFKC').replace(/[ \t　]+/g,' ').trim();
 // Only expand known IC labels. Names such as 都立大学 and 市川 keep their first character.
 const stationLabels=new Map([
  ['地六本木','六本木'],['地恵比寿','恵比寿'],['地新橋','新橋'],
  ['六本木一','六本木一丁目'],['地六本木一','六本木一丁目'],['地六本木一丁目','六本木一丁目'],
  ['都新橋','新橋'],['都中延','中延'],['都五反田','五反田'],['都六本木','六本木'],
  ['市新横','新横浜'],['市新横浜','新横浜'],['市仲町','仲町台'],['市仲町台','仲町台'],
  ['東急新横','新横浜'],['東急新横浜','新横浜'],['東急大井','大井町'],['東急大井町','大井町']
 ]);
 const stationName=label=>stationLabels.get(label)??label;
 function suggest(s){
  for(const [re,c] of [
   [/パーマセル|養生テープ|乾電池|ケーブル|コピー用紙/,'消耗品費'],
   [/iCloud|携帯電話料金|通信料金|インターネット利用料/i,'通信費'],
   [/タクシー|駐車料金|宿泊料|乗車券/,'旅費交通費'],
   [/修理代|修理費/,'修繕費'],[/宅急便運賃|宅配便運賃/,'荷造運賃'],
   [/電気料金|水道料金|ガス料金/,'水道光熱費']
  ])if(re.test(s))return c;
  return '';
 }
 function parse(raw,mode,y){
  const lines=clean(raw).replace(/(\d) *([年月./-]) *(?=\d)/g,'$1$2').split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const compact=lines.map(l=>l.replace(/\s/g,''));
  const excluded=/物販|チャージ|入金|現金|バス等|精算|券購|オート|購物|買物/;
  const datePattern=/^(?:(20\d{2})[年./-])?(\d{1,2})[月./-](\d{1,2})日?(?!\d)/;
  const rail=mode==='rail'||(mode==='auto'&&(
   compact.some(l=>/残[額高]履歴|利用場所.*残額/.test(l))||
   compact.some(l=>datePattern.test(l)&&/入.+出|定.+出|物販|チャージ|バス等/.test(l))||
   (compact.some(l=>/^(?:[*P]?[入定]|\*A).+/.test(l))&&compact.some(l=>/^[*P]?出.+/.test(l)))
  ));
  const dateOf=l=>{
   const m=rail?l.match(datePattern):l.match(/(?:^|[^0-9])(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})(?:日|\D|$)/);
   if(!m)return '';
   return [m[1]||y,m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-');
  };
  if(rail){
   const rows=[];
   let skipped=0,unread=0,origin='',date='';
   // PASMO can put the date between entry and exit. Only an explicit debit is a fare.
   const station=/^[\p{L}々ヶー・()]+$/u;
   const clear=()=>{origin='';date=''};
   const entry=/^(?:[*P]?[入定]|\*A)(.+)$/;
   const stripBalance=s=>s.replace(/[¥\\][\d,]+円?$/,'');
   for(const line of compact){
    const day=dateOf(line);
    const body=day?line.replace(datePattern,''):line;
    if(excluded.test(body)){skipped++;clear();continue}
    if(day){
     if(date||body&&entry.test(body)){if(origin)unread++;clear()}
     date=day;
     if(!body)continue;
    }
    const debit=body.match(/[-−–﹣][¥\\]?(\d{1,3}(?:,\d{3})+|\d+)円?$/);
    const route=stripBalance(debit?body.slice(0,debit.index):body);
    const start=route.match(entry);
    let destination='';
    if(start){
     if(origin){unread++;clear()}
     const pair=start[1].match(/^(.+?)[*P]?出(.+)$/);
     if(pair&&date&&debit){
      origin=stripBalance(pair[1]);destination=pair[2];
     }else if(!debit&&!body.includes('+')){
      origin=start[1];continue;
     }else{unread++;clear();continue}
    }else if(/^[*P]?出/.test(route)){
     destination=route.replace(/^[*P]?出/,'');
    }else{
     if(origin)unread++;
     clear();continue;
    }
    const amount=debit?debit[1].replaceAll(',',''):'';
    if(date&&station.test(origin)&&station.test(destination)&&Number(amount)>0){
     rows.push({date,content:stationName(origin)+' → '+stationName(destination),category:'旅費交通費',amount,method:'交通系ICカード',hint:'鉄道運賃（差額）'});
    }else unread++;
    clear();
   }
   if(origin)unread++;
   return {rail:true,rows,info:'鉄道 '+rows.length+'件 ／ 除外 '+skipped+'件 ／ 判別不可 '+unread+'件。差額が読める乗車のみ表示します。年・区間・運賃をご確認ください。'};
  }
  const t=lines.join('\n'), totals=lines.map(l=>l.replaceAll(' ','')).filter(l=>/^(?:総合計|合計金額|ご請求金額|お支払金額|領収金額|合計|税込合計|お買上計|GrandTotal|Total)[:：税込()¥￥]*[\d,]+円?$/i.test(l));
  const amount=/USD|CNY|EUR|\$|元\b/i.test(t)||!totals.length?'':totals.at(-1).replace(/\D/g,'');
  const vendor=lines.find(l=>/Amazon|楽天市場|Yahoo!|メルカリ|Apple|セブン.?イレブン|ローソン|ファミリーマート|店$|ZOZOTOWN|Alibaba|AliExpress/i.test(l.replaceAll(' ','')));
  const store=vendor?.replace(/([ァ-ヶー]) +(?=[ァ-ヶー])/g,'$1').replace(/^20\d\d[年./-]\d{1,2}[月./-]\d{1,2}日?\s*/,'');
  const item=lines.find(l=>suggest(l));
  return {rows:[{date:lines.map(dateOf).find(Boolean)||'',content:[...new Set([store,item].filter(Boolean))].join(' ').slice(0,90),amount,category:Number(amount)>=100000?'':suggest(t),hint:totals.at(-1)||'金額を確認してください'}],info:'1ファイルを1取引として集計。複数の領収書は別ファイルで取り込んでください。'};
 }
 // Run optional third-party readers in an opaque origin without app storage access.
 function reader(){
  const frame=document.createElement('iframe');frame.hidden=true;frame.sandbox='allow-scripts';
  frame.srcdoc=`<!doctype html><meta charset="utf-8"><script>
  let worker;
  const cdn="https://cdn.jsdelivr.net/npm/";
  async function ocr(input){
   if(!worker){
    await new Promise((ok,no)=>{const s=document.createElement("script");s.src=cdn+"tesseract.js@6.0.1/dist/tesseract.min.js";s.onload=ok;s.onerror=no;document.head.append(s)});
    worker=await Tesseract.createWorker("jpn+eng",1,{cacheMethod:"none",workerPath:cdn+"tesseract.js@6.0.1/dist/worker.min.js",corePath:cdn+"tesseract.js-core@6.0.0"});
   }
   return (await worker.recognize(input)).data.text;
  }
  onmessage=async e=>{
   if(e.source!==parent)return;
   const {file,pdf}=e.data;
   try{
    let text="";
    if(pdf){
     const base=cdn+"pdfjs-dist@4.10.38/build/";
     const lib=await import(base+"pdf.min.mjs");lib.GlobalWorkerOptions.workerSrc=base+"pdf.worker.min.mjs";
     const doc=await lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,cMapUrl:cdn+"pdfjs-dist@4.10.38/cmaps/",cMapPacked:true}).promise;
     for(let n=1;n<=doc.numPages;n++){
      const p=await doc.getPage(n),items=(await p.getTextContent()).items;
      let prev=null,line="";
      for(const it of items){if(!it.str)continue;const y=it.transform[5];line+=(prev!==null&&Math.abs(y-prev)>3?"\\n":" ")+it.str;prev=y}
      if(line.trim().length<6){
       const c=document.createElement("canvas"),v=p.getViewport({scale:Math.min(2,2200/Math.max(...p.view.slice(2)))});
       c.width=v.width;c.height=v.height;await p.render({canvasContext:c.getContext("2d"),viewport:v}).promise;line=await ocr(c);c.width=0;
      }
      text+=line+"\\n";p.cleanup();
     }
     await doc.destroy();
    }else{
     const img=await createImageBitmap(file),c=document.createElement('canvas'),scale=Math.min(1,2500/Math.max(img.width,img.height));
     c.width=img.width*scale;c.height=img.height*scale;c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();text=await ocr(c);
    }
    e.ports[0].postMessage({text});
   }catch{e.ports[0].postMessage({error:true})}
  };
  <\/script>`;
  const ready=new Promise(ok=>frame.onload=ok);document.body.append(frame);
  return {frame,async read(file,pdf){
   await ready;
   return new Promise((ok,no)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();no(Error('時間切れ'))},120000);
    channel.port1.onmessage=e=>{clearTimeout(timer);channel.port1.close();e.data.error?no(Error('読取失敗')):ok(e.data.text)};
    frame.contentWindow.postMessage({file,pdf},'*',[channel.port2]);
   });
  }};
 }
 function passHint(passes,card,date,route){
  if(!date||!card)return '';
  const norm=s=>stationName(s.normalize('NFKC').replace(/\s/g,'').replace(/駅$/,''));
  const trip=route.split('→').map(norm);
  if(trip.length!==2||trip.some(x=>!x))return '';
  return passes.filter(p=>p.card===card&&p.start<=date&&date<=p.end).map(p=>{
   const stops=new Set([p.from,p.to,...p.via.split(/[、,，→／/]/)].map(norm));
   const hits=trip.filter(s=>stops.has(s));
   if(!hits.length)return '';
   return (hits.length===2?'両駅が定期の登録駅':'定期の登録駅：'+hits[0])+'（'+p.from+' ↔ '+p.to+(p.line?'・'+p.line:'')+'）';
  }).filter(Boolean).join(' ／ ');
 }
 function start({state,year,rateFor,categories,blank,esc,validDate,commitRows}){
  const d=document.createElement('dialog');d.id='taxImport';d.setAttribute('aria-label','領収書・IC履歴の取り込み');
  const y=year==='all'?new Date().getFullYear():year;
  const passes=state.master.railPasses||[];
  const cards=[...new Set(passes.map(p=>p.card))];
  d.innerHTML=`<div class="taxTop"><strong>領収書・IC履歴</strong><button class="quiet" id="done">閉じる</button></div>
   <div class="taxScroll"><button type="button" class="quiet" id="inboxGet">ChatGPTの受信箱を確認</button><div id="inboxList"></div><p>PDF・JPEG・PNGなど、各10MBまで。読取用プログラムをネットから取得し、端末内で解析します。原本は登録時に既存の保存・同期設定に従います。</p>
   <div class="taxBar"><label>形式<select id="mode"><option value="auto">自動判別</option><option value="receipt">領収書</option><option value="rail">鉄道のみ</option></select></label>
   <label>IC履歴の利用年<input type="number" id="icYear" value="${y}" min="2000" max="2099"></label></div>
   ${passes.length?'<label>定期区間の照合<select id="passCard"><option value="">照合しない</option>'+cards.map(c=>'<option '+(cards.length===1?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select></label><p>利用日に有効な定期の登録駅を表示します。金額は履歴の差額のままです。</p>':''}
   <div class="taxBar"><button class="primary" id="pick">写真・PDFを選択</button><button id="camera" class="quiet">撮影</button></div>
   <input hidden type="file" multiple accept="image/jpeg,image/png,image/heic,image/heif,application/pdf" id="files"><input hidden type="file" accept="image/*" capture="environment" id="photo">
   <button class="quiet" id="fullRate" hidden>チェックした行を事業割合100%にする</button><div id="groups"></div></div>
   <div class="taxTop"><span role="status"></span><button class="primary" id="submitRows" disabled>選択分を登録</button></div>`;
  document.body.append(d);d.showModal();
  const q=id=>d.querySelector('#'+id),status=d.querySelector('[role=status]'),seen=new Set(),originals=new Map();
  const history=[...state.expenses,...state.advances];
  const saved=new Set(history.flatMap(r=>NoggyReceipts.refs(r).map(x=>x.id)));
  let busy=false,engine;
  const selected=()=>Array.from(d.querySelectorAll('.taxEntry')).filter(el=>el.querySelector('[name=include]').checked);
  const refresh=()=>{const n=selected().length;q('fullRate').hidden=!n;q('submitRows').disabled=busy||!n;q('submitRows').textContent=n?n+'件を登録':'選択分を登録'};
  function lock(value){busy=value;for(const id of ['pick','camera','mode','icYear'])q(id).disabled=value;refresh()}
  d.onchange=refresh;
  q('fullRate').onclick=()=>{for(const el of selected())el.querySelector('[name=rate]').value='100'};
  d.oncancel=e=>{e.preventDefault();q('done').click()};
  q('done').onclick=()=>{if(!originals.size&&!busy&&!selected().length||confirm('未登録の読み取り結果を破棄して閉じますか？'))d.close()};
  d.onclose=()=>{engine?.frame.remove();d.remove()};
  if(q('passCard'))q('passCard').onchange=()=>d.querySelectorAll('.taxEntry').forEach(el=>el.updatePass?.());
  function entry(r,id){
   const el=document.createElement('div');el.className='taxEntry';el.dataset.source=id;
   const opts=(arr,v)=>arr.map(x=>'<option '+(x===v?'selected':'')+'>'+esc(x)+'</option>').join('');
   const duplicate=history.some(x=>x.date===r.date&&Number(x.amount)===Number(r.amount));
   el.innerHTML=`<label class="taxCheck"><input type="checkbox" name="include"> 登録する ${duplicate?'（同日・同額あり）':''}</label>
    <small>${esc(r.hint||'')}</small>
    <div class="taxBar"><label>登録先<select name="kind"><option value="expenses">経費</option><option value="advances">立替</option></select></label>
    <label>日付<input name="date" type="date" value="${esc(r.date)}" required></label></div>
    <label>店舗・内容・区間<input name="content" value="${esc(r.content)}" required></label>
    <div class="taxBar"><label>金額（円）<input name="amount" type="number" inputmode="numeric" min="1" value="${esc(r.amount)}" required></label>
    <label>事業割合（%）<input name="rate" type="number" min="0" max="100" step="any" value="${esc(rateFor(r.category)||'')}" required></label></div>
    <label>申告科目<select name="category" required><option value="">選択してください</option>${opts(categories,r.category)}</select></label>
    <label>支払方法<select name="method"><option value="">未選択</option>${opts([...new Set([...state.master.payments,...(r.method?[r.method]:[])])],r.method)}</select></label>`;
   el.querySelector('[name=category]').onchange=e=>el.querySelector('[name=rate]').value=rateFor(e.target.value);
   if(q('passCard')&&r.method==='交通系ICカード'){
    const hint=document.createElement('div');hint.className='passHint';
    el.querySelector('small').after(hint);
    el.updatePass=()=>{hint.textContent=passHint(passes,q('passCard').value,el.querySelector('[name=date]').value,el.querySelector('[name=content]').value)};
    el.addEventListener('input',el.updatePass);el.updatePass();
   }
   return el;
  }
  const online=async(action,payload)=>{
   if(!navigator.onLine)throw Error('オフラインです。端末内の読み取りは使えます。');
   if(!window.NoggyExpenseOnline)throw Error('共有機能を読み込み中です。再度お試しください。');
   return window.NoggyExpenseOnline(action,payload);
  };
  function draft(raw){
   const text=x=>typeof x==='string'?x.slice(0,350):'';
   return {date:validDate(text(raw.date))?raw.date:'',category:categories.includes(raw.category)?raw.category:'',
    content:text(raw.content),amount:Number.isSafeInteger(raw.amount)&&raw.amount>0?String(raw.amount):'',
    hint:'AI候補　'+text(raw.hint),method:raw.method==='交通系ICカード'?raw.method:''};
  }
  const imported=new Set(history.map(x=>x.inboxKey).filter(Boolean));
  const localRefs=new Map();
  async function inbox(){
   if(busy)return;
   const area=q('inboxList');
   if(area.querySelector('.taxEntry')&&!confirm('受信箱の未保存の編集を破棄して再取得しますか？'))return;
   lock(true);status.textContent='受信中…';
   try{
    const items=await online('list');
    area.replaceChildren();
    for(const item of items){
     const group=document.createElement('section');
     const title=document.createElement('strong');
     title.textContent=new Date(item.created_at).toLocaleDateString('ja-JP')+(item.drafts?'　仕分け候補':'　依頼中');
     group.append(title);
     const remove=document.createElement('button');remove.className='quiet';remove.textContent='受信箱から削除';
     remove.onclick=async()=>{
      if(busy||!confirm('この依頼と候補を削除しますか？ 登録済みの経費は残ります。'))return;
      lock(true);try{await online('remove',{id:item.id});group.remove()}catch(e){status.textContent=e.message}finally{lock(false)}
     };
     group.append(remove);
     const source='chat-'+item.id;
     if(item.drafts){
      const ref=item.source_hash&&await window.NoggySyncStorage?.read('noggy-receipt-'+item.source_hash);
      if(ref?.blob&&NoggyReceipts.valid(ref.ref)&&ref.ref.id===item.source_hash){
       localRefs.set(source,ref.ref);
       const view=document.createElement('button');view.className='quiet';view.textContent='原本を見る';
       view.onclick=()=>NoggyReceipts.open(ref.ref).catch(e=>status.textContent=e.message);group.append(view);
      }else group.insertAdjacentHTML('beforeend','<p>原本は添付されません。必要に応じて登録後に添付してください。</p>');
      if(saved.has(item.source_hash))group.insertAdjacentHTML('beforeend','<p class="taxWarn">同じ原本の登録があります。</p>');
      let n=0;
      item.drafts.forEach((r,i)=>{
       const key=item.id+':'+i;if(imported.has(key))return;
       const el=entry(draft(r),source);el.dataset.inboxKey=key;group.append(el);n++;
      });
      if(!n)group.append('すべて登録済み');
     }else group.insertAdjacentHTML('beforeend','<p>Supabaseを接続したChatGPTで「Noggy Toolsの仕分け待ちを解析して」と依頼してください。</p>');
     area.append(group);
    }
    status.textContent=items.length?'確認した行を選択':'受信箱は空です';
   }catch(e){status.textContent=e.message}finally{lock(false)}
  }
  q('inboxGet').onclick=inbox;
  function aiActions(box,area,results,all,id){
   const panel=document.createElement('details');
   panel.innerHTML='<summary>オンライン仕分け</summary><p>「読取テキストを修正」で送信前に不要な情報を消せます。原本画像は送信しません。</p><div class="taxBar"><button class="primary" type="button">AIで解析</button><button class="quiet" type="button">ChatGPTに依頼</button></div><p>AIで解析はOpenAI APIを利用します（別料金）。ChatGPTに依頼は共有DBに保存し、別途ChatGPTで処理を依頼する方式です。</p><p role="status"></p>';
   box.insertBefore(panel,all);
   const [analyze,queue]=panel.querySelectorAll('button'),message=panel.querySelector('[role=status]');
   async function run(direct){
    if(busy)return;
    const text=area.value.trim(),year=q('icYear').value;
    if(!text||text.length>15500||!/^20\d{2}$/.test(year)){message.textContent='読取テキスト（1〜15,500文字）と利用年を確認してください。';return}
    if(!confirm(direct?'読取テキストをOpenAI APIに送信します。利用料が発生します。解析しますか？':'読取テキストを本人用の共有DBに保存します。ChatGPTで依頼すると解析されます。送信しますか？'))return;
    lock(true);message.textContent='処理中…';analyze.disabled=queue.disabled=true;
    try{
     const data=parse(text,q('mode').value,year),rail=data.rail;
     if(!direct){
      await NoggyReceipts.add(originals.get(id));
      await online('submit',{text:JSON.stringify({year,rail:!!rail,text}),hash:id});
      message.textContent='依頼を保存しました。ChatGPTで「Noggy Toolsの仕分け待ちを解析して」と送ってください。候補は受信箱に届きます。';return;
     }
     const response=await online('analyze',{text,year,rail:!!rail});
     if(response?.error==='missing_key')throw Error('APIキー未設定です。「ChatGPTに依頼」は利用できます。');
     if(!response?.rows?.length)throw Error('候補を取得できません。読取結果は変更していません。');
     let rows=response.rows.map(draft);
     if(rail){
      // Never let the model introduce unverified fares or ignored transactions.
      const remaining=rows.slice();
      rows=data.rows.map(r=>{
       const i=remaining.findIndex(x=>x.date===r.date&&x.amount===r.amount);
       if(i<0)return r;
       const x=remaining.splice(i,1)[0];
       return {...r,hint:r.hint+(x.content&&x.content!==r.content?' ／ AI区間候補：'+x.content:'')};
      });
     }
     if(!rows.length)throw Error('差額を確認できる鉄道利用がありません。');
     const total=rows.reduce((a,x)=>a+Number(x.amount),0);
     const original=data.rows.reduce((a,x)=>a+Number(x.amount),0);
     if(!confirm('候補 '+rows.length+'件・合計 '+total.toLocaleString()+'円'+(original&&original!==total?'（読取額 '+original.toLocaleString()+'円と不一致）':'')+'。この原本の編集を候補に置き換えますか？'))return;
     results.replaceChildren(...rows.map(r=>entry(r,id)));all.hidden=rows.length<2;
     box.querySelector('details+p').textContent=rail?data.info:'AI候補　合計 '+total.toLocaleString()+'円';
     message.textContent='原本と明細の合計・用途を確認してください。';
    }catch(e){message.textContent=e.message}finally{if(message.textContent==='処理中…')message.textContent='';analyze.disabled=queue.disabled=false;lock(false)}
   }
   analyze.onclick=()=>run(true);queue.onclick=()=>run(false);
  }
  async function load(input){
   const files=Array.from(input.files);input.value='';if(busy||!files.length)return;
   lock(true);
   try{
    for(const [i,file] of files.entries()){
     if(!d.open)return;
     status.textContent='解析中 '+(i+1)+' / '+files.length;
     const box=document.createElement('section');q('groups').append(box);
     box.innerHTML='<strong>'+esc(file.name)+'</strong>';
     try{
      if(file.size>10485760||!file.size)throw Error('ファイルサイズを確認してください');
      const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),x=>x.toString(16).padStart(2,'0')).join('');
      if(seen.has(id))throw Error('同じファイルを選択済みです');
      seen.add(id);originals.set(id,file);
      if(saved.has(id))box.insertAdjacentHTML('beforeend','<p class="taxWarn">登録済みの原本です。未登録の明細だけを選んでください。</p>');
      const url=URL.createObjectURL(file.slice(0,file.size,/\.pdf$/i.test(file.name)||file.type==='application/pdf'?'application/pdf':/^image\/(jpeg|png|heic|heif)$/.test(file.type)?file.type:'application/octet-stream'));d.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
      const pdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name);
      if(!pdf&&!/^image\/(jpeg|png|heic|heif)$/.test(file.type))throw Error('対応形式を確認してください');
      box.insertAdjacentHTML('beforeend','<a target="_blank" rel="noopener" href="'+url+'">原本を見る</a><details><summary>読取テキストを修正</summary><textarea rows="6"></textarea><button class="quiet">再判定</button></details><p></p><div class="results"></div>');
      const all=document.createElement('button');all.className='quiet';all.textContent='この原本の全行を選択・解除';
      box.insertBefore(all,box.querySelector('.results'));
      all.onclick=()=>{const checks=[...box.querySelectorAll('[name=include]')];const on=checks.some(t=>!t.checked);checks.forEach(t=>t.checked=on);refresh()};
      const area=box.querySelector('textarea'),results=box.querySelector('.results');
      const show=()=>{
       const data=parse(area.value,q('mode').value,q('icYear').value);
       box.querySelector('details+p').textContent=data.info;
       all.hidden=data.rows.length<2;results.replaceChildren(...data.rows.map(r=>entry(r,id)));
       refresh();
      };
      aiActions(box,area,results,all,id);
      box.querySelector('button').onclick=()=>{if(!results.children.length||confirm('このファイルの編集内容を読取テキストから作り直しますか？'))show()};
      try{engine??=reader();area.value=await engine.read(file,pdf)}catch{engine.frame.remove();engine=null}
      if(!d.open)return;
      if(!area.value.trim())box.insertAdjacentHTML('afterbegin','<p class="taxWarn">読取失敗。原本から手入力するか、テキストを貼り付けて再判定してください。</p>');
      show();
     }catch(e){box.append(' ・ '+e.message)}
    }
    status.textContent='確認した行にチェック';
   }finally{lock(false)}
  }
  for(const [btn,id] of [['pick','files'],['camera','photo']]){
   q(btn).onclick=()=>q(id).click();q(id).onchange=()=>load(q(id));
  }
  q('submitRows').onclick=async()=>{
   if(busy)return;
   const batch=[];let possible=false;
   for(const el of selected()){
    const values={};
    for(const t of el.querySelectorAll('[name]')){
     if(!t.reportValidity())return;
     values[t.name]=t.value.trim();
    }
    const {kind,date,category,amount,rate,content,method}=values;
    if(!validDate(date)||!content){status.textContent='日付と内容を確認してください';el.scrollIntoView();return}
    const id=el.dataset.source;
    if(saved.has(localRefs.get(id)?.id||id)||[...history,...batch.map(b=>b.row)].some(x=>x.date===date&&Number(x.amount)===Number(amount)))possible=true;
    batch.push({kind,id,row:{...blank(kind),...(el.dataset.inboxKey?{inboxKey:el.dataset.inboxKey}:{}),id:crypto.randomUUID(),date,category,amount,rate,content,method}});
   }
   if(!batch.length||possible&&!confirm('登録済みの原本または同日・同額の明細があります。重複していないことを確認しましたか？'))return;
   if(!confirm(batch.length+'件を保存します。未選択の行は破棄されます。よろしいですか？'))return;
   lock(true);q('done').disabled=true;status.textContent='保存中';
   try{
    const refs=new Map();
    for(const b of batch){
     if(b.row.inboxKey){
      if(localRefs.has(b.id))b.row.receipts=[localRefs.get(b.id)];
      continue;
     }
     if(!refs.has(b.id))refs.set(b.id,await NoggyReceipts.add(originals.get(b.id)));
     b.row.receipts=[refs.get(b.id)];
    }
    if(commitRows(batch)){d.close();return}
    status.textContent='保存できませんでした';
   }catch(e){status.textContent=e.message}
   finally{q('done').disabled=false;lock(false)}
  };
 }
 return {start,parse};
})();
