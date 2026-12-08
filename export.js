'use strict';
/* Shared raster layout: 297 x 210 mm, 300 dpi; no external libraries or network. */
const NoggyExport=(()=>{
const W=1122,H=794,PW=3508,PH=2480,M=31,HEAD=95,TH=28,BOTTOM=743,LH=15;
const widths=[36,90,123,240,48,48,75,235,165], labels=['No.','会社名','カテゴリー','機材名','日数','数量','単価（円）','URL','MEMO'];
const family='-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans CJK JP", sans-serif';
const byId=id=>document.getElementById(id), str=v=>String(v??'');
let generation=0,urls=[];
function clearFiles(){urls.forEach(u=>URL.revokeObjectURL(u));urls=[];byId('exportFiles').replaceChildren()}
function font(ctx,n=12,bold=false){ctx.font=(bold?'600 ':'400 ')+n+'px '+family}
function wrap(ctx,value,max){const out=[];for(const part of str(value).split(/\r?\n/)){let line='';for(const ch of part){if(line&&ctx.measureText(line+ch).width>max){out.push(line);line=ch}else line+=ch}out.push(line)}return out.length?out:['']}
function fit(ctx,value,max){let s=str(value);if(ctx.measureText(s).width<=max)return s;while(s&&ctx.measureText(s+'…').width>max)s=s.slice(0,-1);return s+'…'}
function price(v){if(v==null||v==='')return '';if(typeof v==='number')return v.toLocaleString('ja-JP');return str(v)}
function values(r,i){return [i+1,r.company,r.category,r.name,r.days,r.qty,price(r.price),r.url,r.memo]}
function plan(ctx,rows){font(ctx,12);let pages=[[]],y=HEAD+TH;
 for(let i=0;i<rows.length;i++){const cells=values(rows[i],i).map((v,k)=>wrap(ctx,v,widths[k]-10)),n=Math.max(...cells.map(a=>a.length));let start=0;
 while(start<n){let capacity=Math.floor((BOTTOM-y-8)/LH);if(capacity<1){pages.push([]);y=HEAD+TH;continue}
 if(start===0&&n>capacity&&n<=Math.floor((BOTTOM-HEAD-TH-8)/LH)&&pages.at(-1).length){pages.push([]);y=HEAD+TH;continue}
 const take=Math.min(n-start,capacity),height=Math.max(24,take*LH+8);if(y+height>BOTTOM){pages.push([]);y=HEAD+TH;continue}
 pages.at(-1).push({index:i,y,height,cells:cells.map(a=>a.slice(start,start+take)),continuation:start>0});y+=height;start+=take;
 if(start<n){pages.push([]);y=HEAD+TH}
 }}
 return pages;
}
function draw(canvas,page,pageNo,pageCount,project,total,unknown,count){canvas.width=PW;canvas.height=PH;const ctx=canvas.getContext('2d',{alpha:false});ctx.setTransform(PW/W,0,0,PH/H,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.textBaseline='top';ctx.fillStyle='#30483f';font(ctx,23,true);ctx.fillText('機材オーダーシート',M,23);font(ctx,13);ctx.fillText(fit(ctx,'案件名：'+(project||'—'),710),M,55);font(ctx,12);ctx.textAlign='right';ctx.fillText('登録 '+count+' 行　｜　'+pageNo+' / '+pageCount,W-M,31);ctx.fillText('合計（税抜・数値単価分） '+total,W-M,57);ctx.textAlign='left';
 ctx.fillStyle='#e4efe8';ctx.fillRect(M,HEAD,W-2*M,TH);let x=M;ctx.strokeStyle='#c5d5ca';ctx.lineWidth=.7;for(let k=0;k<widths.length;k++){font(ctx,12,true);ctx.fillStyle='#30483f';ctx.fillText(labels[k],x+5,HEAD+8);ctx.strokeRect(x,HEAD,widths[k],TH);x+=widths[k]}
 for(const row of page){x=M;ctx.fillStyle=row.index%2?'#f7faf8':'#fff';ctx.fillRect(M,row.y,W-2*M,row.height);for(let k=0;k<widths.length;k++){ctx.strokeStyle='#d7e2da';ctx.strokeRect(x,row.y,widths[k],row.height);font(ctx,12);ctx.fillStyle=k===7?'#406c63':'#30483f';const lines=row.cells[k];for(let l=0;l<lines.length;l++){ctx.save();ctx.beginPath();ctx.rect(x+2,row.y+1,widths[k]-4,row.height-2);ctx.clip();ctx.fillText(lines[l],x+5,row.y+5+l*LH);ctx.restore()}if(k===0&&row.continuation&&!lines.length){font(ctx,11);ctx.fillText('続',x+5,row.y+5)}x+=widths[k]}}
 font(ctx,11);ctx.fillStyle='#64776c';ctx.fillText(fit(ctx,unknown||'※ 未入力の空行は出力していません。',W-2*M-110),M,760);ctx.textAlign='right';ctx.fillText('A4 横　'+pageNo+'/'+pageCount,W-M,760);ctx.textAlign='left';
}
function toBlob(canvas,type,quality){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('画像の生成に失敗しました')),type,quality))}
function pdf(jpegs,portrait=false){const encoder=new TextEncoder(),parts=[],offsets=[0];let pos=0;const add=v=>{const a=typeof v==='string'?encoder.encode(v):v;parts.push(a);pos+=a.byteLength};const object=(n,body)=>{offsets[n]=pos;add(n+' 0 obj\n');add(body);add('\nendobj\n')};add('%PDF-1.4\n%');add(new Uint8Array([226,227,207,211,10]));object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,'<< /Type /Pages /Count '+jpegs.length+' /Kids ['+jpegs.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');const w=portrait?595.275591:841.889764,h=portrait?841.889764:595.275591,iw=portrait?PH:PW,ih=portrait?PW:PH;
 for(let i=0;i<jpegs.length;i++){const p=3+i*3,img=p+1,content=p+2,bytes=jpegs[i];object(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');offsets[img]=pos;add(img+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+iw+' /Height '+ih+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.byteLength+' >>\nstream\n');add(bytes);add('\nendstream\nendobj\n');const stream='q\n'+w+' 0 0 '+h+' 0 0 cm\n/Im0 Do\nQ\n';object(content,'<< /Length '+encoder.encode(stream).byteLength+' >>\nstream\n'+stream+'endstream')}
 const xref=pos;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');return new Blob(parts,{type:'application/pdf'})
}
function fileCard(blob,name,preview){const u=URL.createObjectURL(blob);urls.push(u);const card=document.createElement('div');card.className='exportFile';if(preview){const image=document.createElement('img');image.src=u;image.alt=name;card.append(image)}const label=document.createElement('strong');label.textContent=name;const a=document.createElement('a');a.href=u;a.download=name;a.textContent='保存';card.append(label,a);if(typeof navigator.share==='function'&&typeof File==='function'){const file=new File([blob],name,{type:blob.type});if(!navigator.canShare||navigator.canShare({files:[file]})){const b=document.createElement('button');b.className='quiet';b.textContent='共有・保存';b.onclick=()=>navigator.share({files:[file]}).catch(e=>{if(e.name!=='AbortError')byId('exportStatus').textContent='共有できませんでした。「保存」をお試しください。'});card.append(b)}}byId('exportFiles').append(card)}
async function open(kind,project,rows,total,unknown){const token=++generation;clearFiles();const dialog=byId('exportDialog');byId('exportTitle').textContent=kind==='pdf'?'PDF保存 · A4横':'画像保存 · A4横';byId('exportStatus').textContent='帳票を作成中…';if(!dialog.open)dialog.showModal();let canvas;
 try{if(!rows.length){byId('exportStatus').textContent='出力する機材・メモがありません。';return}await document.fonts?.ready;canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');const pages=plan(ctx,rows),jpegs=[],base=(project||'機材オーダー').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,90);for(let i=0;i<pages.length;i++){if(token!==generation)return;draw(canvas,pages[i],i+1,pages.length,project,total,unknown,rows.length);const blob=await toBlob(canvas,kind==='pdf'?'image/jpeg':'image/png',.94);if(token!==generation)return;if(kind==='pdf')jpegs.push(new Uint8Array(await blob.arrayBuffer()));else fileCard(blob,base+'_'+String(i+1).padStart(2,'0')+'.png',true);byId('exportStatus').textContent='作成中 '+(i+1)+' / '+pages.length+' ページ';await new Promise(r=>setTimeout(r,0))}
 if(token!==generation)return;if(kind==='pdf')fileCard(pdf(jpegs),base+'.pdf',false);byId('exportStatus').textContent='A4横向き（297 × 210 mm）・'+pages.length+'ページ。保存または共有を選択してください。';
 }catch(e){if(token===generation)byId('exportStatus').textContent='出力に失敗しました：'+e.message}finally{if(canvas){canvas.width=1;canvas.height=1}}}

async function openList(kind,meta,rows,company){const token=++generation;clearFiles();const dialog=byId('exportDialog');byId('exportTitle').textContent=kind==='pdf'?'PDF保存 · A4縦':'画像保存 · A4縦';byId('exportStatus').textContent='帳票を作成中…';if(!dialog.open)dialog.showModal();let canvas;
 try{await document.fonts?.ready;canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');const result=NoggyListPrint.plan(ctx,meta,rows,company),jpegs=[],base=(meta.project||'撮影機材オーダー表').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,90)+'_機材リスト';for(let i=0;i<result.pages.length;i++){if(token!==generation)return;NoggyListPrint.draw(canvas,result,i,meta);const blob=await toBlob(canvas,kind==='pdf'?'image/jpeg':'image/png',.95);if(token!==generation)return;if(kind==='pdf'){jpegs.push(new Uint8Array(await blob.arrayBuffer()));if(i===0){const u=URL.createObjectURL(blob);urls.push(u);const img=document.createElement('img');img.src=u;img.alt='PDFプレビュー 1ページ目';img.style.cssText='width:100%;height:auto;border:1px solid #dce7df';byId('exportFiles').append(img)}}else fileCard(blob,base+'_'+String(i+1).padStart(2,'0')+'.png',true);byId('exportStatus').textContent='作成中 '+(i+1)+' / '+result.pages.length+' ページ';await new Promise(r=>setTimeout(r,0))}
 if(token!==generation)return;if(kind==='pdf')fileCard(pdf(jpegs,true),base+'.pdf',false);byId('exportStatus').textContent='A4縦向き（210 × 297 mm）・'+result.pages.length+'ページ。保存または共有を選択してください。';
 }catch(e){if(token===generation)byId('exportStatus').textContent='出力に失敗しました：'+e.message}finally{if(canvas){canvas.width=1;canvas.height=1}}}

byId('closeExport').onclick=()=>byId('exportDialog').close();byId('exportDialog').addEventListener('close',()=>{generation++;clearFiles()});
return {open,openList,plan,pdf,draw};
})();