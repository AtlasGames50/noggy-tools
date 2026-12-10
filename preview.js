'use strict';
window.NoggyPreview=(()=>{
const $=id=>document.getElementById(id),states={labor:{index:0,dirty:true,timer:null},order:{index:0,dirty:true,timer:null},list:{index:0,dirty:true,timer:null},invoice:{index:0,dirty:true,timer:null}};
const clamp=(v,min,max)=>Math.max(min,Math.min(Math.max(min,max),v)),ratioFor=k=>k==='order'?1122/794:794/1122;
const MARGIN=6,CHROME=64,FOLD_W=76,FOLD_H=36,MIN_W=124,key='noggy-tools-floating-preview-v1';
let providers,ready=false,collapsed=false,drag=null,resizing=null,widths={},position={x:1,y:1},resizeObserver;
function loadPrefs(){try{const v=JSON.parse(localStorage.getItem(key)||'null');if(!v)return;collapsed=!!v.collapsed;
const pos=Number.isFinite(v.position?.x)?v.position:v.position?.[v.expanded?'large':'small'];if(pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y))position={x:clamp(pos.x,0,1),y:clamp(pos.y,0,1)};
for(const k of ['order','list','invoice','labor']){const w=v.widths?.[k]??v.sizes?.[k]?.[v.expanded?'large':'small']?.width??v.sizes?.[k]?.small?.width;if(Number.isFinite(w)&&w>0)widths[k]=w}
}catch{}}
function savePrefs(){try{localStorage.setItem(key,JSON.stringify({collapsed,position,widths}))}catch{}}
const current=()=> !$('labor').hidden?'labor':!$('invoice').hidden?'invoice':$('listContent').hidden?'order':'list';
const enabled=()=>!$('equipment').hidden||!$('invoice').hidden||!$('labor').hidden;
const visible=k=>enabled()&&k===current();
function calcLayout(bounds,kind,pos,customWidth=null,folded=false){
 const ratio=ratioFor(kind),spaceW=Math.max(1,bounds.width-2*MARGIN),spaceH=Math.max(1,bounds.height-2*MARGIN);
 const maxW=Math.max(1,Math.min(spaceW,Math.max(1,spaceH-CHROME)*ratio)),minW=Math.min(MIN_W,maxW);
 const preferred=Math.min(kind==='order'?230:184,spaceW*.49);
 const width=folded?Math.min(spaceW,FOLD_W):clamp(customWidth??preferred,minW,maxW);
 const height=folded?Math.min(spaceH,FOLD_H):Math.min(spaceH,CHROME+width/ratio);
 const maxX=Math.max(0,spaceW-width),maxY=Math.max(0,spaceH-height),originX=bounds.left+MARGIN,originY=bounds.top+MARGIN;
 return {width,height,left:originX+maxX*clamp(pos.x,0,1),top:originY+maxY*clamp(pos.y,0,1),maxX,maxY,originX,originY,minW,maxW,ratio};
}
function bounds(){const r=$(current()==='labor'?'laborContent':current()==='invoice'?'invoiceContent':current()==='order'?'content':'listContent').getBoundingClientRect(),vv=window.visualViewport;
const l=Math.max(r.left,vv?.offsetLeft||0),t=Math.max(r.top,vv?.offsetTop||0),right=Math.min(r.right,(vv?.offsetLeft||0)+(vv?.width||window.innerWidth)),bottom=Math.min(r.bottom,(vv?.offsetTop||0)+(vv?.height||window.innerHeight));return {left:l,top:t,width:Math.max(1,right-l),height:Math.max(1,bottom-t)}}
function geometry(){const kind=current();return calcLayout(bounds(),kind,position,widths[kind],collapsed)}
function anchor(g,left,top){if(g.maxX)position.x=clamp((left-g.originX)/g.maxX,0,1);else position.x=0;if(g.maxY)position.y=clamp((top-g.originY)/g.maxY,0,1);else position.y=0}
function layout(){if(!enabled())return null;const box=$('floatingPreview'),g=geometry();box.style.width=g.width+'px';box.style.height=g.height+'px';box.style.left=g.left+'px';box.style.top=g.top+'px';box.classList.toggle('collapsed',collapsed);return g}
function sync(){const k=current(),box=$('floatingPreview'),open=visible(k);box.hidden=!open;const fold=$('previewCollapse');fold.setAttribute('aria-expanded',String(!collapsed));fold.setAttribute('aria-label',collapsed?'プレビューを展開':'プレビューを折りたたむ');fold.title=collapsed?'展開':'折りたたむ';fold.textContent=collapsed?'+':'−';if(open)layout()}
function render(k){const s=states[k],canvas=$('floatingPreviewCanvas'),status=$('floatingPreviewStatus'),prev=$('floatingPreviewPrev'),next=$('floatingPreviewNext');if(!ready||!providers||!visible(k)||collapsed)return;const g=layout();try{
if(s.dirty||!s.plan){const d=providers[k](),ctx=document.createElement('canvas').getContext('2d');s.data=d;s.plan=k==='order'?NoggyExport.plan(ctx,d.rows,d.shootRanges):k==='invoice'?NoggyInvoice.plan(ctx,d):k==='labor'?NoggyLabor.plan(ctx,d):NoggyListPrint.plan(ctx,d.meta,d.rows,d.company);s.dirty=false}
const pages=k==='order'?s.plan:s.plan.pages,count=pages.length;s.index=clamp(s.index,0,count-1);const d=s.data,scale=(g?.width||0)>260?.65:.36;
if(k==='order')NoggyExport.draw(canvas,pages[s.index],s.index+1,count,d.project,d.total,d.unknown,d.rows.length,scale);else if(k==='invoice')NoggyInvoice.draw(canvas,s.plan,s.index,d,scale);else if(k==='labor')NoggyLabor.draw(canvas,s.plan,s.index,d,scale);else NoggyListPrint.draw(canvas,s.plan,s.index,d.meta,scale);
canvas.hidden=false;status.textContent=(s.index+1)+' / '+count;status.title=(s.index+1)+' / '+count+' ページ';prev.disabled=s.index===0;next.disabled=s.index>=count-1;
}catch(err){s.dirty=true;canvas.hidden=true;prev.disabled=next.disabled=true;status.textContent='表示不可';status.title=err?.message||'作成できませんでした'}}
function refresh(k){const s=states[k];if(!s)return;s.dirty=true;clearTimeout(s.timer);if(!providers)return;sync();if(visible(k))s.timer=setTimeout(()=>render(k),120)}
function present(){sync();if(visible(current()))render(current())}
function toggleCollapse(){const old=layout();collapsed=!collapsed;if(old)anchor(geometry(),old.left,old.top);savePrefs();present()}
function capture(e){try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}$('floatingPreview').classList.add('moving')}
function release(d){$('floatingPreview').classList.remove('moving');try{if(d.target.hasPointerCapture(d.id))d.target.releasePointerCapture(d.id)}catch{}}
function startDrag(e){if(e.button!==0||drag||resizing)return;const g=layout();if(!g)return;e.preventDefault();drag={id:e.pointerId,target:e.currentTarget,x:e.clientX,y:e.clientY,left:g.left,top:g.top};capture(e)}
function moveDrag(e){if(!drag||drag.id!==e.pointerId)return;if(e.cancelable)e.preventDefault();anchor(geometry(),drag.left+e.clientX-drag.x,drag.top+e.clientY-drag.y);layout()}
function endDrag(e){if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;release(d);savePrefs()}
function startResize(e){if(e.button!==0||drag||resizing||collapsed)return;const g=layout();if(!g)return;e.preventDefault();resizing={id:e.pointerId,target:e.currentTarget,kind:current(),x:e.clientX,y:e.clientY,g};capture(e)}
function resizeTo(kind,width,left,top){widths[kind]=width;const g=geometry();anchor(g,left,top);layout()}
function moveResize(e){const r=resizing;if(!r||e.pointerId!==r.id||r.kind!==current()||collapsed)return;if(e.cancelable)e.preventDefault();
 // Project the pointer movement onto the page diagonal: width and height always change together.
 const g=r.g,dx=e.clientX-r.x,dy=e.clientY-r.y,inv=1/g.ratio;
 const delta=(dx+dy*inv)/(1+inv*inv),now=geometry();
 resizeTo(r.kind,clamp(g.width+delta,now.minW,now.maxW),g.left,g.top)}
function endResize(e){if(!resizing||e.pointerId!==resizing.id)return;const r=resizing;resizing=null;release(r);savePrefs();render(current())}
function bindPointer(el,start,move,end){el.addEventListener('pointerdown',start);el.addEventListener('pointermove',move,{passive:false});for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,end);el.addEventListener('contextmenu',e=>e.preventDefault())}
function init(p){providers=p;loadPrefs();$('previewCollapse').onclick=toggleCollapse;$('floatingPreviewPrev').onclick=()=>{states[current()].index--;render(current())};$('floatingPreviewNext').onclick=()=>{states[current()].index++;render(current())};
const grip=$('previewGrip'),handle=$('previewResize');bindPointer(grip,startDrag,moveDrag,endDrag);bindPointer(handle,startResize,moveResize,endResize);
grip.addEventListener('keydown',e=>{const offsets={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]},d=offsets[e.key];if(!d)return;const g=layout();if(!g)return;e.preventDefault();anchor(g,g.left+d[0],g.top+d[1]);layout();savePrefs()});
handle.addEventListener('keydown',e=>{const dir=['ArrowRight','ArrowDown','+','='].includes(e.key)?1:['ArrowLeft','ArrowUp','-'].includes(e.key)?-1:0;if(!dir||collapsed)return;const g=layout();if(!g)return;e.preventDefault();resizeTo(current(),clamp(g.width+dir*16,g.minW,g.maxW),g.left,g.top);savePrefs();render(current())});
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>setTimeout(present,0)));window.addEventListener('resize',layout);window.visualViewport?.addEventListener('resize',layout);window.visualViewport?.addEventListener('scroll',layout);
if(typeof ResizeObserver==='function'){resizeObserver=new ResizeObserver(layout);for(const id of ['equipment','content','listContent','laborContent'])resizeObserver.observe($(id))}
sync();Promise.resolve(document.fonts?.ready).catch(()=>{}).then(()=>{ready=true;present()})}
return {init,refresh,render,calcLayout};
})();
