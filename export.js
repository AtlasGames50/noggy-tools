'use strict';
/* Shared raster layout: 297 x 210 mm, 300 dpi; no external libraries or network. */
const NoggyExport=(()=>{
const W=1122,H=794,PW=3508,PH=2480,M=31,HEAD=95,TH=28,BOTTOM=743,ROWS_PER_PAGE=30,ROW_H=(BOTTOM-HEAD-TH)/ROWS_PER_PAGE;
const widths=[28,72,120,280,34,34,74,253,165], labels=['No.','会社名','カテゴリー','機材名','日数','数量','単価（円）','URL','MEMO'];
const family='-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
const byId=id=>document.getElementById(id), str=v=>String(v??'');
let generation=0,urls=[],shareFiles=[],sharing=false;
function clearFiles(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];shareFiles=[];byId('shareAllExport').hidden=true;byId('shareAllExport').disabled=false;byId('exportFiles').replaceChildren()}
function font(ctx,n=12,bold=false){ctx.font=(bold?'600 ':'400 ')+n+'px '+family}
function wrap(ctx,value,max){const out=[];for(const part of str(value).split(/\r?\n/)){let line='';for(const ch of part){if(line&&ctx.measureText(line+ch).width>max){out.push(line);line=ch}else line+=ch}out.push(line)}return out.length?out:['']}
function fit(ctx,value,max){let s=str(value);if(ctx.measureText(s).width<=max)return s;while(s&&ctx.measureText(s+'…').width>max)s=s.slice(0,-1);return s+'…'}
function price(v){if(v==null||v==='')return '';if(typeof v==='number')return v.toLocaleString('ja-JP');return str(v)}
function values(r,i){return [i+1,r.company,r.category,r.name,r.days,r.qty,price(r.price),r.url,r.memo]}
// Fixed A4 grid: one record occupies exactly one row, including long strings.
const singleLine=v=>str(v).replace(/\r\n|\r|\n/g,' ').replace(/\t/g,' ');
function cellFont(ctx,text,max,base=12,bold=false){font(ctx,base,bold);const measured=ctx.measureText(text).width;let n=measured>max?Math.max(.1,Math.floor(base*max/measured*100)/100):base;font(ctx,n,bold);while(n>.1&&ctx.measureText(text).width>max){n=Math.max(.1,Math.floor((n-.05)*100)/100);font(ctx,n,bold)}return n}
function plan(ctx,rows){const pages=[[]];for(let i=0;i<rows.length;i++){if(i&&i%ROWS_PER_PAGE===0)pages.push([]);pages.at(-1).push({index:i,y:HEAD+TH+(i%ROWS_PER_PAGE)*ROW_H,height:ROW_H,cells:values(rows[i],i).map(singleLine)})}return pages}
function draw(canvas,page,pageNo,pageCount,project,total,unknown,count,scale=1){canvas.width=Math.round(PW*scale);canvas.height=Math.round(PH*scale);const ctx=canvas.getContext('2d',{alpha:false});ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.textBaseline='top';ctx.fillStyle='#30483f';font(ctx,23,true);ctx.fillText('機材オーダーシート',M,23);font(ctx,13);ctx.fillText(fit(ctx,'案件名：'+(project||'—'),710),M,55);font(ctx,12);ctx.textAlign='right';ctx.fillText('登録 '+count+' 行　｜　'+pageNo+' / '+pageCount,W-M,31);ctx.fillText('合計（税抜・数値単価分） '+total,W-M,57);ctx.textAlign='left';
 ctx.fillStyle='#e4efe8';ctx.fillRect(M,HEAD,W-2*M,TH);let x=M;ctx.strokeStyle='#c5d5ca';ctx.lineWidth=.7;ctx.textBaseline='middle';
 for(let k=0;k<widths.length;k++){const w=widths[k];cellFont(ctx,labels[k],w-6,12,true);ctx.fillStyle='#30483f';ctx.textAlign='center';ctx.fillText(labels[k],x+w/2,HEAD+TH/2,w-6);ctx.strokeRect(x,HEAD,w,TH);x+=w}
 for(const row of page){x=M;ctx.fillStyle=row.index%2?'#f7faf8':'#fff';ctx.fillRect(M,row.y,W-2*M,row.height);
 for(let k=0;k<widths.length;k++){const w=widths[k],pad=4,max=w-pad*2,text=row.cells[k],center=[0,4,5].includes(k),right=k===6;
 ctx.strokeStyle='#d7e2da';ctx.strokeRect(x,row.y,w,row.height);ctx.save();ctx.beginPath();ctx.rect(x+1,row.y+1,w-2,row.height-2);ctx.clip();
 cellFont(ctx,text,max,12);ctx.fillStyle=k===7?'#406c63':'#30483f';ctx.textAlign=center?'center':right?'right':'left';ctx.fillText(text,center?x+w/2:right?x+w-pad:x+pad,row.y+row.height/2,max);ctx.restore();x+=w}}
 ctx.textBaseline='top';ctx.textAlign='left';
 font(ctx,11);ctx.fillStyle='#64776c';ctx.fillText(fit(ctx,unknown||'※ 未入力の空行は出力していません。',W-2*M-110),M,760);ctx.textAlign='right';ctx.fillText('A4 横　'+pageNo+'/'+pageCount,W-M,760);ctx.textAlign='left';
}
function toBlob(canvas,type,quality){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('画像の生成に失敗しました')),type,quality))}
function pdf(jpegs,portrait=false){const encoder=new TextEncoder(),parts=[],offsets=[0];let pos=0;const add=v=>{const a=typeof v==='string'?encoder.encode(v):v;parts.push(a);pos+=a.byteLength};const object=(n,body)=>{offsets[n]=pos;add(n+' 0 obj\n');add(body);add('\nendobj\n')};add('%PDF-1.4\n%');add(new Uint8Array([226,227,207,211,10]));object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,'<< /Type /Pages /Count '+jpegs.length+' /Kids ['+jpegs.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');const w=portrait?595.275591:841.889764,h=portrait?841.889764:595.275591,iw=portrait?PH:PW,ih=portrait?PW:PH;
 for(let i=0;i<jpegs.length;i++){const p=3+i*3,img=p+1,content=p+2,bytes=jpegs[i];object(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');offsets[img]=pos;add(img+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+iw+' /Height '+ih+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.byteLength+' >>\nstream\n');add(bytes);add('\nendstream\nendobj\n');const stream='q\n'+w+' 0 0 '+h+' 0 0 cm\n/Im0 Do\nQ\n';object(content,'<< /Length '+encoder.encode(stream).byteLength+' >>\nstream\n'+stream+'endstream')}
 const xref=pos;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(parts,{type:'application/pdf'})
}
function canShareFiles(files){if(!files.length||typeof navigator.share!=='function')return false;try{return !navigator.canShare||navigator.canShare({files})}catch{return false}}
function shareNative(files,token=generation){if(sharing||!canShareFiles(files))return;sharing=true;let result;try{result=navigator.share({files})}catch(err){sharing=false;if(token===generation)byId('exportStatus').textContent='共有を開始できませんでした。共有・保存を再度押してください。';return}Promise.resolve(result).catch(err=>{if(token===generation&&err?.name!=='AbortError')byId('exportStatus').textContent='共有を開けませんでした。共有・保存を再度押すか、ファイルを保存してください。'}).finally(()=>{sharing=false})}
function fileCard(blob,name,preview){const u=URL.createObjectURL(blob);urls.push(u);const card=document.createElement('div');card.className='exportFile';if(preview){const image=document.createElement('img');image.src=u;image.alt=name;card.append(image)}const label=document.createElement('strong');label.textContent=name;const a=document.createElement('a');a.href=u;a.download=name;a.textContent='保存';card.append(label,a);
if(typeof File==='function'){const file=new File([blob],name,{type:blob.type});shareFiles.push(file);if(canShareFiles([file])){const b=document.createElement('button');b.className='quiet';b.type='button';b.textContent='共有・保存';b.onclick=()=>shareNative([file]);card.append(b)}}byId('exportFiles').append(card)}
function finishExport(token,description){if(token!==generation)return;const files=shareFiles.slice(),btn=byId('shareAllExport'),can=canShareFiles(files);btn.hidden=!can;btn.textContent=files.length>1?'全ページを共有・保存':'共有・保存';btn.onclick=()=>shareNative(files,token);byId('exportStatus').textContent=description+(can?' 「共有・保存」で端末の共有メニューを開きます。':' この環境で一括共有が利用できない場合は、各ファイルの保存または共有を選択してください。');
if(can&&navigator.userActivation?.isActive===true)shareNative(files,token)}
const pad2=n=>String(n).padStart(2,'0');
function localStamp(d=new Date()){return String(d.getFullYear()).padStart(4,'0')+pad2(d.getMonth()+1)+pad2(d.getDate())+pad2(d.getHours())+pad2(d.getMinutes())+pad2(d.getSeconds())}
function orderBase(project,d=new Date()){const name=str(project).trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,90)||'案件名未入力';return localStamp(d)+'_'+name+'_機材オーダーシート'}
function listBase(meta){const start=str(meta.startDate).trim();return (/^\d{4}-\d{2}-\d{2}$/.test(start)?start.replaceAll('-',''):'使用開始日未入力')+'_機材リスト'}
function imageName(base,i,count){return base+(count>1?'_'+pad2(i+1):'')+'.png'}
async function open(kind,project,rows,total,unknown){const base=orderBase(project),token=++generation;clearFiles();const dialog=byId('exportDialog');byId('exportTitle').textContent=kind==='pdf'?'PDF保存 · A4横':'画像保存 · A4横';byId('exportStatus').textContent='帳票を作成中…';if(!dialog.open)dialog.showModal();let canvas;
 try{if(!rows.length){byId('exportStatus').textContent='出力する機材・メモがありません。';return}await document.fonts?.ready;canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');const pages=plan(ctx,rows),jpegs=[];for(let i=0;i<pages.length;i++){if(token!==generation)return;draw(canvas,pages[i],i+1,pages.length,project,total,unknown,rows.length);const blob=await toBlob(canvas,kind==='pdf'?'image/jpeg':'image/png',.94);if(token!==generation)return;if(kind==='pdf')jpegs.push(new Uint8Array(await blob.arrayBuffer()));else fileCard(blob,imageName(base,i,pages.length),true);byId('exportStatus').textContent='作成中 '+(i+1)+' / '+pages.length+' ページ';await new Promise(r=>setTimeout(r,0))}
 if(token!==generation)return;if(kind==='pdf')fileCard(pdf(jpegs),base+'.pdf',false);finishExport(token,'A4横向き（297 × 210 mm）・'+pages.length+'ページ。');
 }catch(e){if(token===generation)byId('exportStatus').textContent='出力に失敗しました：'+e.message}finally{if(canvas){canvas.width=1;canvas.height=1}}}

async function openList(kind,meta,rows,company){const base=listBase(meta),token=++generation;clearFiles();const dialog=byId('exportDialog');byId('exportTitle').textContent=kind==='pdf'?'PDF保存 · A4縦':'画像保存 · A4縦';byId('exportStatus').textContent='帳票を作成中…';if(!dialog.open)dialog.showModal();let canvas;
 try{await document.fonts?.ready;canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');const result=NoggyListPrint.plan(ctx,meta,rows,company),jpegs=[];for(let i=0;i<result.pages.length;i++){if(token!==generation)return;NoggyListPrint.draw(canvas,result,i,meta);const blob=await toBlob(canvas,kind==='pdf'?'image/jpeg':'image/png',.95);if(token!==generation)return;if(kind==='pdf'){jpegs.push(new Uint8Array(await blob.arrayBuffer()));if(i===0){const u=URL.createObjectURL(blob);urls.push(u);const img=document.createElement('img');img.src=u;img.alt='PDFプレビュー 1ページ目';img.style.cssText='width:100%;height:auto;border:1px solid #dce7df';byId('exportFiles').append(img)}}else fileCard(blob,imageName(base,i,result.pages.length),true);byId('exportStatus').textContent='作成中 '+(i+1)+' / '+result.pages.length+' ページ';await new Promise(r=>setTimeout(r,0))}
 if(token!==generation)return;if(kind==='pdf')fileCard(pdf(jpegs,true),base+'.pdf',false);finishExport(token,'A4縦向き（210 × 297 mm）・'+result.pages.length+'ページ。');
 }catch(e){if(token===generation)byId('exportStatus').textContent='出力に失敗しました：'+e.message}finally{if(canvas){canvas.width=1;canvas.height=1}}}

byId('closeExport').onclick=()=>byId('exportDialog').close();byId('exportDialog').addEventListener('close',()=>{generation++;clearFiles()});
return {open,openList,plan,pdf,draw};
})();