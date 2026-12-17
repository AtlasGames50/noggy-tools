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
function lineData(ctx,rows,meta,company,size,width=TW-14,gap=3,scale=1){const map=Object.fromEntries(groups.map(g=>[g,[]]));
function style(v,defaultBold){const pts=Number(v?.size);return {size:[8,9,10,11,12,14,16].includes(pts)?Math.max(10,pts*4/3*scale):size,bold:typeof v?.bold==='boolean'?v.bold:defaultBold,color:/^#[0-9a-f]{6}$/i.test(str(v?.color))?v.color:'#111111'}}
function add(g,parts,id,max=width){let runs=[],width=0,maxSize=0;function flush(){if(!runs.length)return;map[g].push({runs,text:runs.map(r=>r.text).join(''),size:maxSize,h:maxSize+gap,id});runs=[];width=0;maxSize=0}
for(const part of parts){const st=part.style;font(ctx,st.size,st.bold);let run=null;for(const ch of str(part.text).replace(/\r\n?/g,'\n')){if(ch==='\n'){flush();run=null;continue}if(!runs.length&&/^\s$/.test(ch))continue;const next=run?run.text+ch:ch;const nextWidth=ctx.measureText(next).width,delta=nextWidth-(run?.width||0);if(runs.length&&width+delta>max){flush();run=null;if(/^\s$/.test(ch))continue}if(!run){run={...st,text:ch,width:ctx.measureText(ch).width};runs.push(run);width+=run.width}else{width+=delta;run.text=next;run.width=nextWidth}maxSize=Math.max(maxSize,st.size)}}flush()}
rows.forEach((r,i)=>{if(!map[r.group]||r.group==='備考')throw Error('未分類の機材があります');const parts=[{text:(str(r.editedName).trim()||str(r.name))+' × '+(str(r.qty)||'—'),style:style(r.nameStyle,true)}];if(r.note)parts.push({text:'　'+str(r.note),style:style(r.noteStyle,false)});add(r.group,parts,i);if(r.memo)add(r.group,[{text:'  MEMO：'+str(r.memo),style:style(null,false)}],i)});if(str(meta.remarks))add('備考',[{text:meta.remarks,style:style(null,false)}],-1,TW-14);return map}
const height=a=>a.reduce((n,l)=>n+l.h,0);
function splitIndex(a){if(a.length<2)return a.length;const total=height(a);let h=0,best=a.length,score=total,any=false;for(let i=1;i<a.length;i++){h+=a[i-1].h;if(a[i-1].id===a[i].id)continue;const s=Math.abs(total-2*h);if(!any||s<score){any=true;score=s;best=i}}return best}
// Each category is wrapped at its actual column width before measuring.
function geometry(data,lh,available,compact=false,narrow=null,allowSplit=false,pad=compact?6:12){
 const h=lines=>HEAD+Math.max(8,height(lines)+pad);
 const block=(name,x,w,lines,columns=null)=>({name,x,w,lines,columns,h:columns?HEAD+Math.max(8,...columns.map(a=>height(a)+pad)):h(lines)});
 const full=name=>block(name,0,TW,data[name]);
 const half=(name,x)=>block(name,x,HALF,narrow[name]);
 const single=name=>({h:h(data[name]),blocks:[{...full(name),y:0}]});
 const bands=[];
 function pushBand(blocks,total){bands.push({blocks,h:total})}
 // Keep the familiar CAMERA/MEDIA + MONITOR arrangement only when it actually saves space.
 const leftHas=data.CAMERA.length||data['MEDIA/READER'].length,rightHas=data.MONITOR.length;
 const stacked=['CAMERA','MEDIA/READER','MONITOR'].map(single);
 if(narrow&&leftHas&&rightHas){
  const ca=half('CAMERA',0),me=half('MEDIA/READER',0),mo=half('MONITOR',HALF);
  const left=ca.h+me.h,right=mo.h,total=Math.max(left,right);
  if(stacked.reduce((n,v)=>n+v.h,0)-total>=lh&& (allowSplit||Math.min(left,right)/total>=.55)){
   const extra=total-left;if(data['MEDIA/READER'].length&&(!data.CAMERA.length||height(narrow['MEDIA/READER'])>=height(narrow.CAMERA)))me.h+=extra;else ca.h+=extra;
   mo.h=total;pushBand([{...ca,y:0},{...me,y:ca.h},{...mo,y:0}],total);
  }else bands.push(...stacked);
 }else bands.push(...stacked);
 function flexible(name){
  const one=full(name);
  if(allowSplit&&narrow){
   const lines=narrow[name],mid=splitIndex(lines),l=lines.slice(0,mid),r=lines.slice(mid);
   if(l.length&&r.length&&l[0].id!==r[0].id){
    const two=block(name,0,TW,[],[l,r]);
    if(one.h-two.h>=lh&&Math.min(height(l),height(r))/Math.max(height(l),height(r))>=.55){
     pushBand([{...two,y:0}],two.h);return
    }
   }
  }
  pushBand([{...one,y:0}],one.h)
 }
 flexible('LENSES');flexible('ACCESSORISE');
 const fb=['FILTERS','BATTERY'].map(single);
 if(narrow&&data.FILTERS.length&&data.BATTERY.length){
  const fi=half('FILTERS',0),ba=half('BATTERY',HALF),total=Math.max(fi.h,ba.h);
  if(fb.reduce((n,v)=>n+v.h,0)-total>=lh&&(allowSplit||Math.min(fi.h,ba.h)/total>=.55)){
   fi.h=ba.h=total;pushBand([{...fi,y:0},{...ba,y:0}],total)
  }else bands.push(...fb)
 }else bands.push(...fb);
 flexible('OTHERS');bands.push(single('備考'));
 const total=bands.reduce((n,v)=>n+v.h,0);
 // Distribute only a small amount of spare room to populated full-width bands.
 // Empty categories stay compact; do not stretch ACCESSORIES or force the table to the footer.
 let spare=Math.max(0,available-total);
 for(const band of bands){if(!spare)break;if(band.blocks.length!==1)continue;const b=band.blocks[0];if(!b.lines.length&&!b.columns)continue;
  const extra=Math.min(spare,8);b.h+=extra;band.h+=extra;spare-=extra
 }
 return {bands,total:bands.reduce((n,v)=>n+v.h,0),available,pad}
}
function planBase(ctx,meta,rows,company='',compact=false){
 const presets=[{size:13,gap:3,pad:12,scale:1,split:false},{size:13,gap:2,pad:8,scale:1,split:false},{size:13,gap:2,pad:8,scale:1,split:true},{size:12,gap:2,pad:6,scale:1,split:false},{size:12,gap:2,pad:6,scale:1,split:true},{size:11,gap:2,pad:6,scale:1,split:true},{size:10,gap:2,pad:6,scale:10/13,split:true}];
 for(const p of presets){
  const hd=header(ctx,meta,p.size),lh=p.size+3,avail=BOTTOM-hd.y-hd.sender.length*lh-16;
  if(avail<0)continue;
  const data=lineData(ctx,rows,meta,company,p.size,TW-14,p.gap,p.scale),narrow=lineData(ctx,rows,meta,company,p.size,HALF-14,p.gap,p.scale);
  const g=geometry(data,lh,avail,compact,narrow,p.split,p.pad);
  if(g.total<=avail)return {size:p.size,header:hd,pages:[{data,g}],company}
 }
 // Never truncate equipment or shrink indefinitely: use further A4 sheets at a readable size.
 const size=11,hd=header(ctx,meta,size),lh=size+3,avail=BOTTOM-hd.y-hd.sender.length*lh-16,data=lineData(ctx,rows,meta,company,size,TW-14,2,1);
 const empty=()=>Object.fromEntries(groups.map(g=>[g,[]])),shape=d=>geometry(d,lh,avail,true,null,false,6);
 if(shape(empty()).total>avail)throw Error('案件情報が長すぎてA4に収まりません。入力内容を短くしてください。');
 const cursor=Object.fromEntries(groups.map(g=>[g,0])),pages=[];
 while(groups.some(g=>cursor[g]<data[g].length)){
  const page=empty();let added=0,full=false;
  for(const name of groups){
   while(cursor[name]<data[name].length){
    const start=cursor[name];let end=start+1;
    while(end<data[name].length&&data[name][end].id===data[name][start].id)end++;
    const chunk=data[name].slice(start,end);page[name].push(...chunk);
    if(shape(page).total<=avail){cursor[name]=end;added+=chunk.length;continue}
    page[name].splice(-chunk.length);
    if(added){full=true;break}
    // A single exceptionally long item may itself need to continue on the next page.
    for(const line of chunk){page[name].push(line);if(shape(page).total>avail){page[name].pop();break}cursor[name]++;added++}
    full=true;break
   }
   if(full)break
  }
  if(!added)throw Error('帳票を分割できません');
  pages.push({data:page,g:shape(page)})
 }
 if(!pages.length){const page=empty();pages.push({data:page,g:shape(page)})}
 return {size,header:hd,pages,company}
}

function plan(ctx,meta,rows,company=''){const all=orderedCrew(meta),full={...meta,crew:all,hasAdditionalCamera:all.some(r=>!r.first&&isCameraRole(r.role))};
try{const normal=planBase(ctx,full,rows,company,false);if(normal.pages.length===1||all.length<=2)return normal;try{const compact=planBase(ctx,full,rows,company,true);if(compact.pages.length<normal.pages.length)return compact}catch{}return normal}catch(err){if(!all.length)throw err}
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
 function body(lines,x,y,w,h){box(x,y,w,h);ctx.textAlign='left';let yy=y+g.pad/2;for(const line of lines){let xx=x+7;for(const run of line.runs){font(ctx,run.size,run.bold);ctx.fillStyle=/^#[0-9a-f]{6}$/i.test(run.color||'')?run.color:'#111111';ctx.fillText(run.text,xx,yy+line.size-run.size,Math.max(1,x+w-7-xx));xx+=run.width}yy+=line.h}}
 function block(b,y){const x=X+b.x,w=b.w,h=b.h;heading(b.name==='ACCESSORISE'?'ACCESSORIES':b.name,x,y,w,true);if(b.columns){body(b.columns[0],x,y+HEAD,w/2,h-HEAD);body(b.columns[1],x+w/2,y+HEAD,w/2,h-HEAD)}else body(b.lines,x,y+HEAD,w,h-HEAD)}
 ctx.fillStyle=accent;ctx.fillRect(X,19,5,24);txt('機材リスト',X+12,13,TW-12,35,24,true,'left');
 let y=49;txt(hd.checks[0],X,y,456,hd.checkH,size,false,'left');txt(hd.checks[1],X+456,y,272,hd.checkH,size,false,'right');y+=hd.checkH;
 let xx=X;['会社名','担当者','連絡先','作品名'].forEach((label,k)=>{const w=hd.topWidths[k];heading(label,xx,y,w);box(xx,y+HEAD,w,hd.mainH);txt(hd.top[k],xx,y+HEAD,w,hd.mainH,k===2?hd.phoneTop.size:size);xx+=w});y+=HEAD+hd.mainH;
 hd.lines.forEach((a,k)=>{const h=hd.heights[k];let x=X;for(const d of a){if(d.l){box(x,y,d.l,h,true);txt(d.label,x,y,d.l,h,10,true)}if(d.key==='dates'){ctx.fillStyle='#f3f7fa';ctx.fillRect(x+d.l,y,d.w-d.l,h)}box(x+d.l,y,d.w-d.l,h);txt(d.lines,x+d.l,y,Math.min(d.w-d.l,d.contentW??(d.w-d.l)),h,d.fontSize,d.key==='dates',d.key==='dates'?'left':'center');x+=d.w}y+=h});
 if(page.crewContinuation){txt('撮影部（続き）',X,y+8,TW,24,12,true,'left');txt(hd.sender,X,y+38,TW,hd.sender.length*lh+8,size,true);return}
 for(const band of g.bands){for(const b of band.blocks)block(b,y+b.y);y+=band.h}
 txt(hd.sender,X,y+4,TW,hd.sender.length*lh+8,size,true);
}
return {plan,draw,geometry};
})();