'use strict';
window.NoggyPreview=(()=>{
const $=id=>document.getElementById(id),states={order:{index:0,dirty:true,timer:null},list:{index:0,dirty:true,timer:null}};
const clamp=(v,min,max)=>Math.max(min,Math.min(Math.max(min,max),v));
let providers,ready=false,shown=true,expanded=false,drag=null,lastKind='',lastScale=0,position={small:{x:1,y:1},large:{x:.5,y:.5}},resizeObserver;
const key='noggy-tools-floating-preview-v1';
function loadPrefs(){try{const v=JSON.parse(localStorage.getItem(key)||'null');if(!v)return;shown=v.shown!==false;expanded=!!v.expanded;for(const k of ['small','large']){const a=v.position?.[k];if(a&&Number.isFinite(a.x)&&Number.isFinite(a.y))position[k]={x:clamp(a.x,0,1),y:clamp(a.y,0,1)}}}catch{}}
function savePrefs(){try{localStorage.setItem(key,JSON.stringify({shown,expanded,position}))}catch{}}
const current=()=> $('listContent').hidden?'order':'list';
const enabled=()=>!$('equipment').hidden;
const visible=k=>shown&&enabled()&&k===current();
function calcLayout(bounds,kind,big,pos){const margin=6,chrome=64,ratio=kind==='order'?1122/794:794/1122,spaceW=Math.max(1,bounds.width-2*margin),spaceH=Math.max(1,bounds.height-2*margin);
const preferred=big?spaceW:Math.min(kind==='order'?230:184,spaceW*.49);
const fit=Math.max(1,(spaceH-chrome)*ratio);
const width=Math.min(spaceW,Math.max(Math.min(146,spaceW),Math.min(preferred,fit))),height=Math.min(spaceH,Math.max(64,width/ratio+chrome));
const maxX=Math.max(0,spaceW-width),maxY=Math.max(0,spaceH-height);
return {width,height,left:bounds.left+margin+maxX*clamp(pos.x,0,1),top:bounds.top+margin+maxY*clamp(pos.y,0,1),maxX,maxY,originX:bounds.left+margin,originY:bounds.top+margin}}
function bounds(){const host=expanded?$('equipment'):$(current()==='order'?'content':'listContent'),r=host.getBoundingClientRect(),vv=window.visualViewport;
const l=Math.max(r.left,vv?.offsetLeft||0),t=Math.max(r.top,vv?.offsetTop||0),right=Math.min(r.right,(vv?.offsetLeft||0)+(vv?.width||window.innerWidth)),bottom=Math.min(r.bottom,(vv?.offsetTop||0)+(vv?.height||window.innerHeight));
return {left:l,top:t,width:Math.max(1,right-l),height:Math.max(1,bottom-t)}}
function layout(){if(!shown||!enabled())return null;const box=$('floatingPreview'),kind=current(),g=calcLayout(bounds(),kind,expanded,position[expanded?'large':'small']);box.style.width=g.width+'px';box.style.height=g.height+'px';box.style.left=g.left+'px';box.style.top=g.top+'px';box.classList.toggle('expanded',expanded);return g}
function sync(){const k=current(),box=$('floatingPreview'),open=visible(k);box.hidden=!open;$('previewJump').textContent=shown?'PDF小窓':'PDF表示';$('previewJump').setAttribute('aria-pressed',String(shown));$('previewJump').title=shown?'PDF小窓を非表示':'PDF小窓を表示';const b=$('previewExpand');b.setAttribute('aria-pressed',String(expanded));b.setAttribute('aria-label',expanded?'プレビューを縮小':'プレビューを拡大');b.title=expanded?'縮小':'拡大';b.innerHTML=expanded?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h4V4m12 4h-4V4M8 20v-4H4m12 4v-4h4"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/></svg>';$('floatingPreviewTitle').textContent=k==='order'?'PDF・横':'PDF・縦';if(open)layout()}
function render(k){const s=states[k],canvas=$('floatingPreviewCanvas'),status=$('floatingPreviewStatus'),prev=$('floatingPreviewPrev'),next=$('floatingPreviewNext');if(!ready||!providers||!visible(k))return;layout();try{
if(s.dirty||!s.plan){const d=providers[k](),ctx=document.createElement('canvas').getContext('2d');s.data=d;s.plan=k==='order'?NoggyExport.plan(ctx,d.rows):NoggyListPrint.plan(ctx,d.meta,d.rows,d.company);s.dirty=false}
const pages=k==='order'?s.plan:s.plan.pages,count=pages.length;s.index=clamp(s.index,0,count-1);const d=s.data,scale=expanded?.65:.36;
if(k==='order')NoggyExport.draw(canvas,pages[s.index],s.index+1,count,d.project,d.total,d.unknown,d.rows.length,scale);else NoggyListPrint.draw(canvas,s.plan,s.index,d.meta,scale);
lastKind=k;lastScale=scale;canvas.hidden=false;status.textContent=(s.index+1)+' / '+count;status.title=(s.index+1)+' / '+count+' ページ';prev.disabled=s.index===0;next.disabled=s.index>=count-1;
}catch(err){s.dirty=true;canvas.hidden=true;prev.disabled=next.disabled=true;status.textContent='表示不可';status.title=err?.message||'作成できませんでした'}}
function refresh(k){const s=states[k];if(!s)return;s.dirty=true;clearTimeout(s.timer);if(!providers)return;sync();if(visible(k))s.timer=setTimeout(()=>render(k),120)}
function present(){sync();if(visible(current()))render(current())}
function setShown(v){shown=v;savePrefs();present()}
function toggleSize(){expanded=!expanded;savePrefs();present()}
function startDrag(e){if(e.button!==0||e.target.closest('button')||!shown||drag)return;const g=layout();if(!g)return;e.preventDefault();const target=e.currentTarget;drag={id:e.pointerId,target,x:e.clientX,y:e.clientY,left:g.left,top:g.top};try{target.setPointerCapture(e.pointerId)}catch{}$('floatingPreview').classList.add('moving')}
function moveDrag(e){if(!drag||drag.id!==e.pointerId)return;const g=layout();if(!g)return;if(e.cancelable)e.preventDefault();const left=clamp(drag.left+e.clientX-drag.x,g.originX,g.originX+g.maxX),top=clamp(drag.top+e.clientY-drag.y,g.originY,g.originY+g.maxY),pos=position[expanded?'large':'small'];if(g.maxX)pos.x=(left-g.originX)/g.maxX;if(g.maxY)pos.y=(top-g.originY)/g.maxY;layout()}
function endDrag(e){if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;$('floatingPreview').classList.remove('moving');try{if(d.target.hasPointerCapture(d.id))d.target.releasePointerCapture(d.id)}catch{}savePrefs()}
function init(p){providers=p;loadPrefs();$('previewJump').onclick=()=>setShown(!shown);$('previewHide').onclick=()=>setShown(false);$('previewExpand').onclick=toggleSize;$('floatingPreviewPrev').onclick=()=>{states[current()].index--;render(current())};$('floatingPreviewNext').onclick=()=>{states[current()].index++;render(current())};
for(const el of [$('previewGrip'),$('floatingPreviewCanvas')]){el.addEventListener('pointerdown',startDrag);el.addEventListener('pointermove',moveDrag,{passive:false});for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,endDrag);el.addEventListener('contextmenu',e=>e.preventDefault())}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>setTimeout(present,0)));window.addEventListener('resize',layout);window.visualViewport?.addEventListener('resize',layout);window.visualViewport?.addEventListener('scroll',layout);
if(typeof ResizeObserver==='function'){resizeObserver=new ResizeObserver(layout);for(const id of ['equipment','content','listContent'])resizeObserver.observe($(id))}
sync();Promise.resolve(document.fonts?.ready).catch(()=>{}).then(()=>{ready=true;present()})}
return {init,refresh,render,calcLayout};
})();
