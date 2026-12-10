'use strict';
const NoggyDates=(()=>{
const str=v=>String(v??''),day=86400000;
function iso(v){const s=str(v).trim().replace(/\//g,'-');if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return '';const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s?s:''}
const ms=v=>Date.parse(v+'T00:00:00Z'),fromMs=v=>new Date(v).toISOString().slice(0,10);
function raw(rows,start='',end=''){return Array.isArray(rows)?rows.map(r=>({start:iso(r?.start),end:iso(r?.end)})):iso(start)||iso(end)?[{start:iso(start),end:iso(end)}]:[]}
function valid(rows){return raw(rows).every(r=>(!r.end||!!r.start)&&(!r.start||!r.end||r.start<=r.end))}
function ranges(rows){const sorted=raw(rows).filter(r=>r.start&&(!r.end||r.start<=r.end)).map(r=>({start:r.start,end:r.end||r.start})).sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));const merged=[];for(const r of sorted){const prev=merged.at(-1);if(prev&&ms(r.start)<=ms(prev.end)+day){if(r.end>prev.end)prev.end=r.end}else merged.push({...r})}return merged}
function count(rows){return ranges(rows).reduce((n,r)=>n+Math.round((ms(r.end)-ms(r.start))/day)+1,0)}
function first(rows){return ranges(rows)[0]?.start||''}
function last(rows){return ranges(rows).at(-1)?.end||''}
function tokens(rows){const fmt=v=>v.replace(/-/g,'/');let year='';return ranges(rows).map(r=>{const sy=r.start.slice(0,4),ey=r.end.slice(0,4),start=year===sy?fmt(r.start).slice(5):fmt(r.start),end=sy===ey?fmt(r.end).slice(5):fmt(r.end);year=ey;return start+(r.start===r.end?'':'-'+end)})}
function label(rows){return tokens(rows).join(',')}
function wrapTokens(items,fits){const out=[];let line='';for(const token of items){const next=line?line+','+token:token;if(line&&!fits(next)){out.push(line+',');line=token}else line=next}if(line)out.push(line);return out}
function lines(rows,max=54){return wrapTokens(tokens(rows),v=>v.length<=max)}
function measuredLines(rows,ctx,max){return wrapTokens(tokens(rows),v=>ctx.measureText(v+',').width<=max)}
function displayLines(rows,ctx,max){const out=[];let line='';for(const token of tokens(rows)){const next=line?line+',  '+token:token;if(line&&ctx.measureText(next+',').width>max){out.push(line+',');line=token}else line=next}if(line)out.push(line);return out}
function mount(host,rows,onChange,caption='撮影日'){if(!host)return;let values=raw(rows);if(!values.length)values=[{start:'',end:''}];host.classList.add('ngDateEditor');host.innerHTML='<div class="ngDateHead"><strong>'+caption+'</strong><output class="ngDateCount"></output></div><div class="ngDateRows"></div><button type="button" class="quiet ngDateAdd">＋ 日程追加</button><div class="ngDateHint">1日だけの場合は終了日を空欄にしてください。</div><div class="ngDateError" role="status"></div><div class="ngDateSummary"></div>';
const list=host.querySelector('.ngDateRows'),summary=host.querySelector('.ngDateSummary'),counter=host.querySelector('.ngDateCount'),error=host.querySelector('.ngDateError');
function refresh(){const ok=valid(values);counter.textContent=count(values)+'日';summary.replaceChildren();const ts=tokens(values);ts.forEach((t,i)=>{const span=document.createElement('span');span.className='ngDateToken';span.textContent=t+(i<ts.length-1?',':'');summary.append(span)});error.textContent=ok?'':'終了日は開始日以降に設定してください。';for(const [i,r] of values.entries()){const a=list.querySelector('[data-ng-date-start="'+i+'"]'),b=list.querySelector('[data-ng-date-end="'+i+'"]');if(a&&b){b.min=r.start||'';b.setCustomValidity(r.end&&(!r.start||r.end<r.start)?'開始日以降を選択してください。':'')}}}
function draw(){list.replaceChildren();values.forEach((r,i)=>{const row=document.createElement('div');row.className='ngDateRow';const make=(title,key,val)=>{const l=document.createElement('label');const sp=document.createElement('span');sp.textContent=title;const inp=document.createElement('input');inp.type='date';inp.value=val;inp.setAttribute('aria-label',caption+' '+(i+1)+' '+title);inp.setAttribute('data-ng-date-'+key,String(i));inp.addEventListener('input',()=>{values[i][key]=iso(inp.value);refresh();onChange(raw(values))});l.append(sp,inp);return l};const del=document.createElement('button');del.type='button';del.className='ngDateRemove';del.textContent='×';del.setAttribute('aria-label','日程 '+(i+1)+' を削除');del.onclick=()=>{values.splice(i,1);if(!values.length)values.push({start:'',end:''});draw();onChange(raw(values))};row.append(make('開始日','start',r.start),make('終了日（任意）','end',r.end),del);list.append(row)});refresh()}
host.querySelector('.ngDateAdd').onclick=()=>{values.push({start:'',end:''});draw();onChange(raw(values))};draw()}
return {iso,raw,valid,ranges,count,first,last,tokens,label,lines,measuredLines,displayLines,mount};
})();
