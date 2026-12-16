'use strict';
(()=>{
const selector='input:not([type]),input[type=text],input[type=search],input[type=tel],input[type=number],input[type=email],input[type=url],textarea';
function eligible(t){return t instanceof HTMLElement&&t.matches(selector)&&!t.closest('.nf-dialog,#syncDialog')&&!t.disabled&&!t.hasAttribute('data-invoice-fixed')}
function prepare(t){if(!eligible(t))return false;if(t.dataset.toolsKeyboard!=='1'){t.dataset.toolsKeyboard='1';t.dataset.toolsInputMode=t.getAttribute('inputmode')||t.type||'text';t.dataset.noggyJapanese='1';t.dataset.noggyIdle='1';t.readOnly=true;t.inputMode='none';t.autocomplete='off'}return true}
function scan(root){if(root.nodeType!==1&&root.nodeType!==9)return; if(root.nodeType===1)prepare(root);root.querySelectorAll?.(selector).forEach(prepare)}
// iOS can otherwise create a page-wide text selection from a long press.
function keyboardText(t){const el=t?.nodeType===1?t:t?.parentElement;return !!el?.closest('.nf-dialog textarea,.nf-dialog input:not([type=range]):not([type=color]):not([type=checkbox]):not([type=radio]),.nf-dialog [contenteditable=true],#syncDialog input')}
document.addEventListener('selectstart',e=>{if(!keyboardText(e.target)&&e.cancelable)e.preventDefault()},true);
document.addEventListener('selectionchange',()=>{const sel=window.getSelection?.();if(sel&&!sel.isCollapsed&&(!keyboardText(sel.anchorNode)||!keyboardText(sel.focusNode))){sel.removeAllRanges()}});
scan(document);new MutationObserver(records=>{for(const r of records)for(const node of r.addedNodes)scan(node)}).observe(document.body,{childList:true,subtree:true});
document.addEventListener('pointerdown',ev=>{const t=ev.target;if(prepare(t)&&ev.cancelable)ev.preventDefault()},{capture:true,passive:false});
document.addEventListener('click',ev=>{const t=ev.target;if(!prepare(t))return;ev.preventDefault();ev.stopPropagation();window.NoggyFlick.open(t)},true);
document.addEventListener('keydown',ev=>{if((ev.key==='Enter'||ev.key===' ')&&prepare(ev.target)){ev.preventDefault();window.NoggyFlick.open(ev.target)}},true);
document.addEventListener('focusin',ev=>{prepare(ev.target)},true);
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>{if(e.cancelable)e.preventDefault()},{passive:false,capture:true});
document.addEventListener('touchmove',e=>{if(e.touches.length>1&&e.cancelable)e.preventDefault()},{passive:false,capture:true});
document.addEventListener('wheel',e=>{if((e.ctrlKey||e.metaKey)&&e.cancelable)e.preventDefault()},{passive:false,capture:true});
})();
