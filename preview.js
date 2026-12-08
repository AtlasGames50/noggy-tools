'use strict';
window.NoggyPreview=(()=>{
const $=id=>document.getElementById(id),states={order:{index:0,dirty:true,timer:null},list:{index:0,dirty:true,timer:null}};let providers,ready=false;
const visible=k=>{const d=$(k+'Preview');return d?.open&&!d.closest('[hidden]')&&d.getClientRects().length>0};
function render(k){const s=states[k],canvas=$(k+'PreviewCanvas'),status=$(k+'PreviewStatus'),prev=$(k+'PreviewPrev'),next=$(k+'PreviewNext');if(!ready||!providers||!visible(k))return;try{
if(s.dirty||!s.plan){const d=providers[k](),ctx=document.createElement('canvas').getContext('2d');s.data=d;s.plan=k==='order'?NoggyExport.plan(ctx,d.rows):NoggyListPrint.plan(ctx,d.meta,d.rows,d.company);s.dirty=false}
const pages=k==='order'?s.plan:s.plan.pages,count=pages.length;s.index=Math.min(Math.max(0,s.index),count-1);const d=s.data;
if(k==='order')NoggyExport.draw(canvas,pages[s.index],s.index+1,count,d.project,d.total,d.unknown,d.rows.length,.36);else NoggyListPrint.draw(canvas,s.plan,s.index,d.meta,.36);
canvas.hidden=false;status.textContent=(s.index+1)+' / '+count+' ページ';prev.disabled=s.index===0;next.disabled=s.index>=count-1;
}catch(err){s.dirty=true;canvas.hidden=true;prev.disabled=next.disabled=true;status.textContent='プレビュー：'+(err?.message||'作成できませんでした')}}
function refresh(k){const s=states[k];if(!s)return;s.dirty=true;clearTimeout(s.timer);if(visible(k))s.timer=setTimeout(()=>render(k),180)}
function init(p){providers=p;for(const k of Object.keys(states)){const s=states[k],d=$(k+'Preview');d.addEventListener('toggle',()=>{if(d.open)refresh(k)});$(k+'PreviewPrev').onclick=()=>{s.index--;render(k)};$(k+'PreviewNext').onclick=()=>{s.index++;render(k)}}
$('previewJump').onclick=()=>{const k=$('listContent').hidden?'order':'list',d=$(k+'Preview'),host=d.closest('.content');d.open=true;host.scrollTop=0;refresh(k)};
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>{if(b.dataset.tab==='0')setTimeout(()=>refresh($('listContent').hidden?'order':'list'),0)}));
Promise.resolve(document.fonts?.ready).catch(()=>{}).then(()=>{ready=true;refresh('order');refresh('list')})}
return {init,refresh,render};
})();
