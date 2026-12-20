'use strict';
const NoggyListPrint=(()=>{
const W=794,H=1122,X=33,TW=728,HALF=364,BOTTOM=1070,HEAD=19;
const groups=['CAMERA','MEDIA/READER','MONITOR','LENSES','ACCESSORISE','FILTERS','BATTERY','OTHERS','備考'];
const str=v=>String(v??''),family='-apple-system, BlinkMacSystemFont,"Hiragino Sans","Noto Sans CJK JP",sans-serif';
function font(ctx,n,bold=false){ctx.font=(bold?'600 ':'400 ')+n+'px '+family}
function wrap(ctx,v,max){const out=[];for(const part of str(v).split(/\r?\n/)){let line='';for(const ch of part){if(line&&ctx.measureText(line+ch).width>max){out.push(line);line=ch}else line+=ch}out.push(line)}return out.length?out:['']}
function honor(v,s){const t=str(v).trim();return !t||/^(?:[-ー—－]|未定|なし|未入力|tbd)$/i.test(t)||/(?:様|氏|殿|さん|先生)$/.test(t)?t:t+s}
function phone(ctx,v,max,size){const text=str(v).replace(/\s+/g,'');let n=size;font(ctx,n);while(n>5&&ctx.measureText(text).width>max){n-=.5;font(ctx,n)}return {text,size:n}}
function crewEntries(v,roles=['2nd','3rd','4th','見習い']){const a=Array.isArray(v)?v.filter(r=>r&&str(r.role).trim()).map(r=>({role:str(r.role).trim(),name:str(r.name)})):Object.keys(v||{}).flatMap(role=>(Array.isArray(v[role])?v[role]:[v[role]]).map(name=>({role,name:str(name)})));return a.sort((a,b)=>(roles.includes(a.role)?roles.indexOf(a.role):roles.length)-(roles.includes(b.role)?roles.indexOf(b.role):roles.length))}
function isCameraRole(role){return /cam$/i.test(str(role).trim())||/カメ(?:ラ)?$/.test(str(role).trim())}
function orderedCrew(m){if(Array.isArray(m.crew))return m.crew.filter(r=>r&&typeof r==='object');return [{first:true,role:'1st'},...crewEntries(m.cameras,['Bcam','Ccam','Bカメ','Cカメ']).map(r=>({...r,role:({'Bカメ':'Bcam','Cカメ':'Ccam'})[r.role]||r.role})),...(str(m.dit).trim()||str(m.ditTel).trim()?[{role:'DIT',name:m.dit,tel:m.ditTel}]:[]),...crewEntries(m.assistants)]}
function header(ctx,m,size){font(ctx,size);const topWidths=[234,156,132,206],topValues=[m.production,honor(m.contact,'様'),m.phone,m.project],top=topValues.map((v,i)=>i===2?[str(v).replace(/\s+/g,'')]:wrap(ctx,v,topWidths[i]-12)),lh=size+3;const phoneTop=phone(ctx,m.phone,topWidths[2]-12,size);font(ctx,size);const ver=str(m.version).trim().replace(/^ver\.?\s*/i,'');const checks=[wrap(ctx,m.checkShop,440),wrap(ctx,ver?'Ver.'+ver:'',250)];const checkH=Math.max(22,Math.max(...checks.map(x=>x.length))*lh+7);const mainH=Math.max(39,Math.max(...top.map(x=>x.length))*lh+10);
const crew=orderedCrew(m),blank=w=>({label:'',value:'',w,l:0,fit:true});
const mainLabel=(m.hasAdditionalCamera??crew.some(r=>!r.first&&isCameraRole(r.role)))?'MainCam':'CAMERAMAN';
// Give every name field in the same printed row the same width, regardless of role.
function roleWidth(label){font(ctx,10,true);return Math.min(116,Math.max(33,Math.ceil(ctx.measureText(label).width)+12))}
function crewCell(label,value,key=''){return {label,value,key,l:roleWidth(label),fit:true}}
const main=crewCell(mainLabel,undefined,'camera');
const defs=[[{label:'使用日',key:'dates',w:TW,l:100}],[{label:'返却日',key:'returnDate',w:260,l:100},{label:'撮影場所',key:'location',w:468,l:132}]];if(!str(m.returnDate).trim())defs[1]=[{label:'撮影場所',key:'location',w:TW,l:100}];
const explicit=crew.some(r=>Number.isInteger(r.row)&&r.row>0);
let row=m.crewContinuation?[]:[main],logical=m.crewContinuation?(crew[0]?.row||1):1;
function telMin(d){font(ctx,9);return Math.max(70,Math.min(130,Math.ceil(ctx.measureText(str(d.value??m[d.key]).replace(/\s+/g,'')).width)+12))}
function minimumWidth(cells){return cells.reduce((n,d)=>n+d.l+(d.label==='TEL'?telMin(d):45),0)}
function balanced(cells){
 const labelTotal=cells.reduce((n,d)=>n+d.l,0),available=TW-labelTotal;
 // Equal value widths by default. Reserve only the extra width needed for a legible telephone number.
 const minimums=cells.map(d=>d.label==='TEL'?telMin(d):45),values=Array(cells.length).fill(0);
 let free=cells.map((_,i)=>i),remaining=available;
 while(free.length){const share=remaining/free.length,large=free.filter(i=>minimums[i]>share);
 if(!large.length){const base=Math.floor(share),extra=remaining-base*free.length;free.forEach((i,j)=>values[i]=base+(j<extra?1:0));break}
 for(const i of large){values[i]=minimums[i];remaining-=values[i]}free=free.filter(i=>!large.includes(i))}
 return cells.map((d,i)=>({...d,w:d.l+values[i]}))
}
function finishRow(force=false){if(!row.length&&!force)return;if(row.length)defs.push(balanced(row));else defs.push([blank(TW)]);row=[]}
function appendCells(cells){if(row.length&&minimumWidth([...row,...cells])>TW)finishRow();row.push(...cells)}
for(const r of crew){
 if(explicit){const next=Number(r.row)||logical;while(logical<next){finishRow(true);logical++}}
 if(r.first){const cells=[crewCell('1st',undefined,'ac')];if(m.acTelVisible!==false)cells.push(crewCell('TEL',undefined,'acTel'));appendCells(cells);continue}
 if(!str(r.role).trim())continue;
 const name=isCameraRole(r.role)||r.role==='DIT'?honor(r.name,'氏'):str(r.name);
 const cells=[crewCell(r.role,name)];if(str(r.tel).trim())cells.push(crewCell('TEL',r.tel));appendCells(cells)
}
finishRow();
const lines=defs.map(a=>a.map(d=>{font(ctx,size);const v=d.value??(d.key==='camera'||d.key==='dit'?honor(m[d.key],'氏'):m[d.key]);const valueMax=Math.min(d.w-d.l,d.contentW??(d.w-d.l))-10;if(d.label==='TEL'){const f=phone(ctx,v,valueMax,size);return {...d,lines:[f.text],fontSize:f.size}}let n=size;if(d.fit){while(n>9&&ctx.measureText(str(v)).width>valueMax){n-=.5;font(ctx,n)}}if(d.key==='dates')font(ctx,n,true);return {...d,lines:d.key==='dates'&&NoggyDates.first(m.shootRanges)?NoggyDates.displayLines(m.shootRanges,ctx,valueMax):wrap(ctx,v,valueMax),fontSize:n}}));const heights=lines.map(a=>Math.max(23,Math.max(...a.map(d=>d.lines.length*(d.fontSize+3)))+7));font(ctx,size);const sender=wrap(ctx,'発注者：'+str(m.sender),TW-12);const y=49+checkH+HEAD+mainH+heights.reduce((a,b)=>a+b,0);return {topWidths,top,phoneTop,checks,checkH,mainH,lines,heights,sender,y,lh}}
function lineData(ctx,rows,meta,company,size){const map=Object.fromEntries(groups.map(g=>[g,[]]));
function style(v,defaultBold){const pts=Number(v?.size);return {size:[8,9,10,11,12,14,16].includes(pts)?pts*4/3:size,bold:typeof v?.bold==='boolean'?v.bold:defaultBold,color:/^#[0-9a-f]{6}$/i.test(str(v?.color))?v.color:'#111111'}}
function add(g,parts,id,max=HALF-14){
 if(g==='備考')return addWrapped(g,parts,id,max);
 let runs=[];
 function flush(){
  if(!runs.length)return;
  let factor=1;
  for(let i=0;i<8;i++){
   let width=0;
   for(const r of runs){font(ctx,r.originalSize*factor,r.bold);width+=ctx.measureText(r.text).width}
   if(width<=max)break;
   factor*=max/width*.995;
  }
  let maxSize=0;
  for(const r of runs){r.size=r.originalSize*factor;font(ctx,r.size,r.bold);r.width=ctx.measureText(r.text).width;maxSize=Math.max(maxSize,r.size)}
  map[g].push({runs,text:runs.map(r=>r.text).join(''),size:maxSize,h:maxSize+3,id});runs=[];
 }
 for(const part of parts){
  const st=part.style,lines=str(part.text).replace(/\r\n?/g,'\n').split('\n');
  lines.forEach((line,i)=>{if(i)flush();if(!runs.length)line=line.trimStart();if(line)runs.push({...st,originalSize:st.size,text:line})});
 }
 flush();
}
function addWrapped(g,parts,id,max=HALF-14){let runs=[],width=0,maxSize=0;function flush(){if(!runs.length)return;map[g].push({runs,text:runs.map(r=>r.text).join(''),size:maxSize,h:maxSize+3,id});runs=[];width=0;maxSize=0}
for(const part of parts){const st=part.style;font(ctx,st.size,st.bold);let run=null;for(const ch of str(part.text).replace(/\r\n?/g,'\n')){if(ch==='\n'){flush();run=null;continue}if(!runs.length&&/^\s$/.test(ch))continue;const next=run?run.text+ch:ch;const nextWidth=ctx.measureText(next).width,delta=nextWidth-(run?.width||0);if(runs.length&&width+delta>max){flush();run=null;if(/^\s$/.test(ch))continue}if(!run){run={...st,text:ch,width:ctx.measureText(ch).width};runs.push(run);width+=run.width}else{width+=delta;run.text=next;run.width=nextWidth}maxSize=Math.max(maxSize,st.size)}}flush()}
rows.forEach((r,i)=>{if(!map[r.group]||r.group==='備考')throw Error('未分類の機材があります');const parts=[{text:(str(r.editedName).trim()||str(r.name))+' × '+(str(r.qty)||'—'),style:style(r.nameStyle,true)}];if(r.note)parts.push({text:(/^[\r\n]/.test(str(r.note))?'':'　')+str(r.note),style:style(r.noteStyle,false)});add(r.group,parts,i);if(r.memo)add(r.group,[{text:'  MEMO：'+str(r.memo),style:style(null,false)}],i)});if(str(meta.remarks))add('備考',[{text:meta.remarks,style:style(null,false)}],-1,TW-14);return map}
const height=a=>a.reduce((n,l)=>n+l.h,0);
function splitIndex(a){if(a.length<2)return a.length;const total=height(a);let h=0,best=a.length,score=total,any=false;for(let i=1;i<a.length;i++){h+=a[i-1].h;if(a[i-1].id===a[i].id)continue;const s=Math.abs(total-2*h);if(!any||s<score){any=true;score=s;best=i}}return best}
// Only vertical dimensions adapt. Preserve the original category positions,
 // half-width columns, splitIndex, text styles, and horizontal separators.
function geometry(data,lh,available,compact=false){
 const pad=12,reserve=compact?0:2*lh,min=compact?12:24;
 const need=(name,split=false,floor=min)=>{
  const a=data[name],mid=split?splitIndex(a):a.length;
  return Math.max(floor,Math.max(height(a.slice(0,mid)),height(a.slice(mid)))+pad+reserve)
 };
 let ca=need('CAMERA'),me=need('MEDIA/READER');
 const mo=need('MONITOR'),top=Math.max(ca+me+2*HEAD,mo+HEAD);
 // The shared top band must be rectangular. Assign any necessary left-side
 // height to the populated blocks in proportion to their content, not a fixed ratio.
 const leftExtra=top-ca-me-2*HEAD;
 if(leftExtra>0){
  const ch=height(data.CAMERA),mh=height(data['MEDIA/READER']);
  const add=ch+mh?Math.floor(leftExtra*ch/(ch+mh)):Math.floor(leftExtra/2);
  ca+=add;me+=leftExtra-add
 }
 const le=need('LENSES',true)+HEAD,ac=need('ACCESSORISE',true)+HEAD,
 fb=Math.max(need('FILTERS'),need('BATTERY'))+HEAD,ot=need('OTHERS',true)+HEAD,
 re=need('備考',false,compact?12:30)+HEAD;
 return {ca,me,top,le,ac,fb,ot,re,total:top+le+ac+fb+ot+re,available}
}
function planBase(ctx,meta,rows,company='',compact=false){
 // Preserve two spare lines first; only consume the reserve if that is needed to fit A4.
 for(const tight of (compact?[true]:[false,true])){
  for(const size of [13,12,11,10]){
   const hd=header(ctx,meta,size),lh=size+3,avail=BOTTOM-hd.y-hd.sender.length*lh-16;
   if(avail<(tight?160:400))continue;
   const data=lineData(ctx,rows,meta,company,size),g=geometry(data,lh,avail,tight);
   if(g.total<=avail)return {size,header:hd,pages:[{data,g}],company}
  }
 }
const size=11,hd=header(ctx,meta,size),lh=size+3,avail=BOTTOM-hd.y-hd.sender.length*lh-16,data=lineData(ctx,rows,meta,company,size);const empty=()=>Object.fromEntries(groups.map(g=>[g,[]]));if(geometry(empty(),lh,avail,compact).total>avail)throw Error('案件情報が長すぎてA4に収まりません。入力内容を短くしてください。');const cursor=Object.fromEntries(groups.map(g=>[g,0])),pages=[];while(groups.some(g=>cursor[g]<data[g].length)){const page=empty();let progress=true,added=0;while(progress){progress=false;for(const g of groups){if(cursor[g]>=data[g].length)continue;page[g].push(data[g][cursor[g]]);if(geometry(page,lh,avail,compact).total<=avail){cursor[g]++;progress=true;added++}else page[g].pop()}}if(!added)throw Error('帳票を分割できません');pages.push({data:page,g:geometry(page,lh,avail,compact)})}if(!pages.length){const page=empty();pages.push({data:page,g:geometry(page,lh,avail,compact)})}return {size,header:hd,pages,company}}

function plan(ctx,meta,rows,company=''){const all=orderedCrew(meta),full={...meta,crew:all,hasAdditionalCamera:all.some(r=>!r.first&&isCameraRole(r.role))};
try{const normal=planBase(ctx,full,rows,company,false);if(normal.pages.length===1)return normal;try{const compact=planBase(ctx,full,rows,company,true);if(compact.pages.length<normal.pages.length)return compact}catch{}return normal}catch(err){if(!all.length)throw err}
try{return planBase(ctx,full,rows,company,true)}catch{}
const batches=[];let batch=[];
for(const r of all){const next=[...batch,r],hd=header(ctx,{...full,crew:next},11),avail=BOTTOM-hd.y-hd.sender.length*14-16;if(batch.length&&avail<280){batches.push(batch);batch=[r]}else batch=next}if(batch.length)batches.push(batch);
const primary=planBase(ctx,{...full,crew:batches[0]||[]},rows,company,true),pages=primary.pages.map(x=>({...x,header:primary.header,size:primary.size}));
for(const a of batches.slice(1)){const more=planBase(ctx,{...full,crew:a,crewContinuation:true},[],company,true);for(const page of more.pages)pages.push({...page,header:more.header,size:more.size,crewContinuation:true})}return {...primary,pages}
}
function draw(canvas,result,i,meta,scale=1){canvas.width=Math.round(2480*scale);canvas.height=Math.round(3508*scale);const ctx=canvas.getContext('2d',{alpha:false});ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);ctx.strokeStyle='#a5b6c7';ctx.lineWidth=.85;ctx.textBaseline='top';const page=result.pages[i],size=page.size??result.size,hd=page.header??result.header,{data,g}=page,lh=size+3;
 const ink='#29465f',border='#a5b6c7',labelFill='#edf2f7',sectionFill='#dce7f1',accent='#547793';
 function box(x,y,w,h,gray=false){if(gray){ctx.fillStyle=labelFill;ctx.fillRect(x,y,w,h)}ctx.strokeStyle=border;ctx.lineWidth=.85;ctx.strokeRect(x,y,w,h)}
 function txt(text,x,y,w,h,n=size,bold=false,align='center'){font(ctx,n,bold);ctx.textAlign=align;ctx.fillStyle=bold?ink:'#222222';const a=Array.isArray(text)?text:[str(text)],step=n+3,yy=y+Math.max(3,(h-a.length*step)/2);for(let l=0;l<a.length;l++)ctx.fillText(a[l],align==='center'?x+w/2:align==='right'?x+w-5:x+5,yy+l*step,w-10);ctx.textAlign='left'}
 function heading(label,x,y,w,section=false){ctx.fillStyle=section?sectionFill:labelFill;ctx.fillRect(x,y,w,HEAD);ctx.strokeStyle=border;ctx.strokeRect(x,y,w,HEAD);if(section){ctx.fillStyle=accent;ctx.fillRect(x+1,y+1,3,HEAD-2)}txt(label,x+(section?7:0),y,w-(section?7:0),HEAD,11,true,section?'left':'center')}
 function body(lines,x,y,w,h){box(x,y,w,h);ctx.textAlign='left';let yy=y+6;for(const line of lines){let xx=x+7;for(const run of line.runs){font(ctx,run.size,run.bold);ctx.fillStyle=/^#[0-9a-f]{6}$/i.test(run.color||'')?run.color:'#111111';ctx.fillText(run.text,xx,yy+line.size-run.size,Math.max(1,x+w-7-xx));xx+=run.width}yy+=line.h}}
 function block(name,x,y,w,h,split=false){heading(name==='ACCESSORISE'?'ACCESSORIES':name,x,y,w,true);const lines=data[name];if(split){const mid=splitIndex(lines);body(lines.slice(0,mid),x,y+HEAD,w/2,h-HEAD);body(lines.slice(mid),x+w/2,y+HEAD,w/2,h-HEAD)}else body(lines,x,y+HEAD,w,h-HEAD)}
 ctx.fillStyle=accent;ctx.fillRect(X,19,5,24);txt('機材リスト',X+12,13,TW-12,35,24,true,'left');
 let y=49;txt(hd.checks[0],X,y,456,hd.checkH,size,false,'left');txt(hd.checks[1],X+456,y,272,hd.checkH,size,false,'right');y+=hd.checkH;
 let xx=X;['会社名','担当者','連絡先','作品名'].forEach((label,k)=>{const w=hd.topWidths[k];heading(label,xx,y,w);box(xx,y+HEAD,w,hd.mainH);txt(hd.top[k],xx,y+HEAD,w,hd.mainH,k===2?hd.phoneTop.size:size);xx+=w});y+=HEAD+hd.mainH;
 hd.lines.forEach((a,k)=>{const h=hd.heights[k];let x=X;for(const d of a){if(d.l){box(x,y,d.l,h,true);txt(d.label,x,y,d.l,h,10,true)}if(d.key==='dates'){ctx.fillStyle='#f3f7fa';ctx.fillRect(x+d.l,y,d.w-d.l,h)}box(x+d.l,y,d.w-d.l,h);txt(d.lines,x+d.l,y,Math.min(d.w-d.l,d.contentW??(d.w-d.l)),h,d.fontSize,d.key==='dates',d.key==='dates'?'left':'center');x+=d.w}y+=h});
 if(page.crewContinuation){txt('撮影部（続き）',X,y+8,TW,24,12,true,'left');txt(hd.sender,X,y+38,TW,hd.sender.length*lh+8,size,true);return}
 const {top,le,ac,fb,ot,re}=g; // Do not force unused vertical space into category boxes.
 const cameraH=g.ca+HEAD;block('CAMERA',X,y,HALF,cameraH);block('MEDIA/READER',X,y+cameraH,HALF,top-cameraH);block('MONITOR',X+HALF,y,HALF,top);y+=top;block('LENSES',X,y,TW,le,true);y+=le;block('ACCESSORISE',X,y,TW,ac,true);y+=ac;block('FILTERS',X,y,HALF,fb);block('BATTERY',X+HALF,y,HALF,fb);y+=fb;block('OTHERS',X,y,TW,ot,true);y+=ot;block('備考',X,y,TW,re);y+=re;
 txt(hd.sender,X,y+4,TW,hd.sender.length*lh+8,size,true);
}
return {plan,draw,geometry};
})();