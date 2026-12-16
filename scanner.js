'use strict';
window.NoggyScanner=(()=>{
 const math=()=>window.NoggyScanMath, make=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt)e.textContent=txt;return e};
 const button=(txt,cls,fn)=>{const b=make('button',cls,txt);b.type='button';b.onclick=fn;return b};
 const canvas=()=>document.createElement('canvas');
 function frame(video,max=3000){const c=canvas(),s=Math.min(1,max/Math.max(video.videoWidth,video.videoHeight));c.width=Math.round(video.videoWidth*s);c.height=Math.round(video.videoHeight*s);c.getContext('2d').drawImage(video,0,0,c.width,c.height);return c}
 function detect(source){const c=canvas(),s=Math.min(1,300/Math.max(source.width,source.height));c.width=Math.round(source.width*s);c.height=Math.round(source.height*s);const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,c.width,c.height);const p=math().detect(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height);return p?.map(v=>({x:Math.min(source.width-1,v.x/s),y:Math.min(source.height-1,v.y/s)}))||null}
 const blob=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('画像の保存に失敗しました')),'image/jpeg',.94));
 const rect=(w,h)=>[{x:w*.08,y:h*.08},{x:w*.92,y:h*.08},{x:w*.92,y:h*.92},{x:w*.08,y:h*.92}];
 async function open(){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('この端末ではカメラスキャンを利用できません。Safariまたは対応ブラウザを使用してください');
  return new Promise((resolve,reject)=>{
   const d=make('dialog','scanDialog');d.setAttribute('aria-label','領収書スキャン');
   const header=make('div','scanHead'),title=make('h2','','領収書をスキャン'),cancel=button('閉じる','quiet',()=>finish(null));header.append(title,cancel);
   const msg=make('p','scanMessage','カメラの使用を許可してください'),stage=make('div','scanStage'),controls=make('div','scanControls'),v=make('video'),overlay=canvas();
   v.autoplay=true;v.muted=true;v.playsInline=true;v.setAttribute('playsinline','');overlay.className='scanOverlay';stage.append(v,overlay);d.append(header,msg,stage,controls);document.body.append(d);
   let stream=null,timer=null,closed=false,capturing=false,stable=0,last=null,source=null,points=null,auto=true,busy=false;
   function stop(){clearTimeout(timer);if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}v.srcObject=null}
   function finish(value,error){if(closed)return;closed=true;stop();if(d.open)d.close();d.remove();document.removeEventListener('visibilitychange',visibility);error?reject(error):resolve(value)}
   function visibility(){if(document.hidden&&stream)finish(null)}
   document.addEventListener('visibilitychange',visibility);d.addEventListener('cancel',e=>{e.preventDefault();finish(null)});d.addEventListener('close',()=>finish(null));
   function drawOverlay(p,w,h){overlay.width=w;overlay.height=h;const ctx=overlay.getContext('2d');if(!p)return;ctx.beginPath();p.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.fillStyle='#62b5ff26';ctx.fill();ctx.lineWidth=Math.max(2,w/150);ctx.strokeStyle='#77c5ff';ctx.stroke()}
   function loop(){
    if(closed||capturing||!stream)return;
    try{if(v.videoWidth&&v.readyState>=2){
     const small=frame(v,300),p=detect(small);drawOverlay(p,small.width,small.height);
     if(p){const norm=p.map(q=>({x:q.x/small.width,y:q.y/small.height}));stable=last&&norm.every((q,i)=>Math.hypot(q.x-last[i].x,q.y-last[i].y)<.018)?stable+1:1;last=norm;msg.textContent=auto?(stable>=3?'枠を検出しました。そのまま保持してください':'領収書の枠を検出中…'):'枠を検出しました。スキャンを押してください';if(auto&&stable>=5){capture(norm);return}}
     else{stable=0;last=null;msg.textContent='領収書の四隅を映してください。暗めの無地の背景を推奨します。'}
    }}catch{stable=0;last=null}
    timer=setTimeout(loop,220);
   }
   async function start(){
    if(closed)return;capturing=false;stable=0;last=null;source=null;points=null;stage.replaceChildren(v,overlay);overlay.className='scanOverlay';controls.replaceChildren();
    const toggle=button(auto?'自動撮影 ON':'自動撮影 OFF','quiet',()=>{auto=!auto;stable=0;toggle.textContent=auto?'自動撮影 ON':'自動撮影 OFF'});toggle.setAttribute('aria-pressed',String(auto));toggle.addEventListener('click',()=>toggle.setAttribute('aria-pressed',String(auto)));
    controls.append(toggle,button('スキャン','primary',()=>capture(last)));
    try{
     const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1920}}});
     if(closed){incoming.getTracks().forEach(t=>t.stop());return}
     stream=incoming;v.srcObject=stream;await v.play();if(!closed)loop();
    }catch(e){finish(null,Error('カメラを起動できません。カメラのアクセス許可を確認してください。'))}
   }
   function capture(norm){
    if(capturing||closed||!v.videoWidth)return;
    capturing=true;source=frame(v);stop();
    try{
     const found=detect(source)||norm?.map(q=>({x:Math.min(source.width-1,q.x*source.width),y:Math.min(source.height-1,q.y*source.height)}));
     points=found||rect(source.width,source.height);
     if(found&&math().valid(points,source.width,source.height)){try{result(correctedCanvas());return}catch{}}
     review()
    }catch(e){finish(null,e)}
   }
   function correctedCanvas(){
    const w=source.width,h=source.height,ctx=source.getContext('2d',{willReadFrequently:true}),r=math().rectify(ctx.getImageData(0,0,w,h).data,w,h,points),out=canvas();
    out.width=r.width;out.height=r.height;const oc=out.getContext('2d'),img=oc.createImageData(r.width,r.height);img.data.set(r.data);oc.putImageData(img,0,0);return out
   }
   function review(){
    const w=source.width,h=source.height;const preview=canvas(),scale=Math.min(1,1000/Math.max(w,h));preview.width=Math.round(w*scale);preview.height=Math.round(h*scale);preview.className='scanReview';
    stage.replaceChildren(preview);controls.replaceChildren();msg.textContent='四隅を確認してください。必要に応じて青い点をドラッグできます。';
    function redraw(){const c=preview.getContext('2d');c.drawImage(source,0,0,preview.width,preview.height);c.beginPath();points.forEach((q,i)=>i?c.lineTo(q.x*scale,q.y*scale):c.moveTo(q.x*scale,q.y*scale));c.closePath();c.fillStyle='#62b5ff26';c.fill();c.strokeStyle='#4da6ff';c.lineWidth=3;c.stroke();for(const q of points){c.beginPath();c.arc(q.x*scale,q.y*scale,Math.max(7,preview.width/65),0,Math.PI*2);c.fillStyle='#fff';c.fill();c.strokeStyle='#356591';c.lineWidth=3;c.stroke()}}
    let drag=-1;function xy(e){const r=preview.getBoundingClientRect();return {x:Math.max(0,Math.min(w-1,(e.clientX-r.left)/r.width*w)),y:Math.max(0,Math.min(h-1,(e.clientY-r.top)/r.height*h))}}
    preview.onpointerdown=e=>{const p=xy(e);drag=points.reduce((i,q,j)=>Math.hypot(q.x-p.x,q.y-p.y)<Math.hypot(points[i].x-p.x,points[i].y-p.y)?j:i,0);preview.setPointerCapture(e.pointerId);e.preventDefault()};
    preview.onpointermove=e=>{if(drag<0)return;points[drag]=xy(e);redraw()};preview.onpointerup=preview.onpointercancel=()=>drag=-1;
    controls.append(button('撮り直す','quiet',start),button('スキャン結果を確認','primary',()=>{
     try{result(correctedCanvas())}catch(e){msg.textContent=e.message}
    }));redraw()
   }
   function result(out){
    stage.replaceChildren(out);out.className='scanReview';msg.textContent='余白を切り取り、台形補正しました。文字が欠けていないか確認してください。';controls.replaceChildren();
    controls.append(button('四隅を調整','quiet',review),button('このスキャンを使用','primary',async()=>{
     if(busy)return;busy=true;for(const b of controls.querySelectorAll('button'))b.disabled=true;
     try{const stamp=new Date().toISOString().replace(/[:.]/g,'-'),original=await blob(source),corrected=await blob(out);const files=[new File([corrected],'領収書-スキャン-'+stamp+'.jpg',{type:'image/jpeg'}),new File([original],'領収書-撮影原本-'+stamp+'.jpg',{type:'image/jpeg'})];finish(files)}catch(e){busy=false;msg.textContent=e.message;for(const b of controls.querySelectorAll('button'))b.disabled=false}
    }));
   }
   d.showModal();start();
  })
 }
 return {open};
})();
