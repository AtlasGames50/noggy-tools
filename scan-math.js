'use strict';
// Browser-only document detection and projective rectification. No camera frames leave the device.
window.NoggyScanMath=(()=>{
 const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
 const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x},0))/2;
 function hull(points){
  const a=points.slice().sort((p,q)=>p.x-q.x||p.y-q.y),lo=[],hi=[];
  for(const p of a){while(lo.length>=2&&cross(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p)}
  for(let i=a.length-1;i>=0;i--){const p=a[i];while(hi.length>=2&&cross(hi[hi.length-2],hi[hi.length-1],p)<=0)hi.pop();hi.push(p)}
  lo.pop();hi.pop();return lo.concat(hi);
 }
 function order(p){
  const cx=p.reduce((n,v)=>n+v.x,0)/4,cy=p.reduce((n,v)=>n+v.y,0)/4;
  const a=p.slice().sort((v,w)=>Math.atan2(v.y-cy,v.x-cx)-Math.atan2(w.y-cy,w.x-cx));
  const i=a.reduce((best,v,j)=>v.x+v.y<a[best].x+a[best].y?j:best,0);
  return a.slice(i).concat(a.slice(0,i))
 }
 function valid(p,w,h){return p?.length===4&&p.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&v.x>=0&&v.y>=0&&v.x<=w-1&&v.y<=h-1)&&p.every((v,i)=>cross(v,p[(i+1)%4],p[(i+2)%4])>1)&&area(p)>w*h*.015}
 function detect(data,w,h){
  const n=w*h;if(w<30||h<30)return null;
  const gray=new Uint8Array(n),hist=new Uint32Array(256);let total=0;
  for(let i=0,j=0;i<n;i++,j+=4){const v=(data[j]*77+data[j+1]*150+data[j+2]*29)>>8;gray[i]=v;hist[v]++;total+=v}
  let n0=0,s0=0,best=0,otsu=120;
  for(let t=0;t<255;t++){n0+=hist[t];s0+=t*hist[t];if(!n0||n0===n)continue;const d=s0/n0-(total-s0)/(n-n0),score=n0*(n-n0)*d*d;if(score>best){best=score;otsu=t}}
  let result=null,scoreBest=0;
  for(const t of [...new Set([Math.max(70,otsu),Math.max(100,otsu+20),180,210])]){
   const seen=new Uint8Array(n),queue=new Int32Array(n);
   for(let start=0;start<n;start++){
    if(seen[start]||gray[start]<=t)continue;
    let end=1,pos=0,touches=0;queue[0]=start;seen[start]=1;const rows=new Map();
    while(pos<end){const i=queue[pos++],x=i%w,y=(i/w)|0;let r=rows.get(y);if(!r){r=[x,x];rows.set(y,r)}else{r[0]=Math.min(r[0],x);r[1]=Math.max(r[1],x)}
     if(x<2||x>w-3||y<2||y>h-3)touches++;
     if(x>0&&!seen[i-1]&&gray[i-1]>t){seen[i-1]=1;queue[end++]=i-1}
     if(x<w-1&&!seen[i+1]&&gray[i+1]>t){seen[i+1]=1;queue[end++]=i+1}
     if(y>0&&!seen[i-w]&&gray[i-w]>t){seen[i-w]=1;queue[end++]=i-w}
     if(y<h-1&&!seen[i+w]&&gray[i+w]>t){seen[i+w]=1;queue[end++]=i+w}
    }
    if(end<n*.025||end>n*.9||touches>4)continue;
    const points=[];for(const [y,r] of rows){points.push({x:r[0],y},{x:r[1],y})}
    let poly=hull(points);if(poly.length<4)continue;const full=area(poly);
    while(poly.length>4){let ix=0,min=Infinity;for(let j=0;j<poly.length;j++){const a=Math.abs(cross(poly[(j+poly.length-1)%poly.length],poly[j],poly[(j+1)%poly.length]));if(a<min){min=a;ix=j}}poly.splice(ix,1)}
    poly=order(poly);const a=area(poly);if(!valid(poly,w,h)||a<n*.035||a/full<.91||end/a<.55)continue;
    const lengths=poly.map((p,i)=>dist(p,poly[(i+1)%4]));if(Math.min(...lengths)<Math.min(w,h)*.075)continue;
    const score=a*(a/full)*Math.min(1,end/a);
    if(score>scoreBest){scoreBest=score;result=poly}
   }
  }
  return result;
 }
 function transform(p,u,v){
  const [a,b,c,d]=p,dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x,dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y,den=dx1*dy2-dx2*dy1;
  if(Math.abs(den)<1e-8)throw Error('四隅を調整してください');
  const g=(dx3*dy2-dx2*dy3)/den,h=(dx1*dy3-dx3*dy1)/den,z=1+g*u+h*v;
  return {x:(a.x+(b.x-a.x+g*b.x)*u+(d.x-a.x+h*d.x)*v)/z,y:(a.y+(b.y-a.y+g*b.y)*u+(d.y-a.y+h*d.y)*v)/z}
 }
 function rectify(src,w,h,p,max=2600){
  if(!valid(p,w,h))throw Error('領収書の四隅を正しく指定してください');
  let dw=Math.max(dist(p[0],p[1]),dist(p[3],p[2])),dh=Math.max(dist(p[0],p[3]),dist(p[1],p[2]));
  const scale=Math.min(1,max/Math.max(dw,dh));dw=Math.max(2,Math.round(dw*scale));dh=Math.max(2,Math.round(dh*scale));
  const out=new Uint8ClampedArray(dw*dh*4);
  // Precompute the projective coefficients once for the full-resolution raster.
  const [a,b,c,d]=p,dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x,dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y,den=dx1*dy2-dx2*dy1;
  if(Math.abs(den)<1e-8)throw Error('四隅を調整してください');
  const g=(dx3*dy2-dx2*dy3)/den,k=(dx1*dy3-dx3*dy1)/den,ax=b.x-a.x+g*b.x,bx=d.x-a.x+k*d.x,ay=b.y-a.y+g*b.y,by=d.y-a.y+k*d.y;
  for(let y=0,i=0;y<dh;y++){const v=y/(dh-1);for(let x=0;x<dw;x++,i+=4){const u=x/(dw-1),z=1+g*u+k*v,sx=Math.max(0,Math.min(w-1,(a.x+ax*u+bx*v)/z)),sy=Math.max(0,Math.min(h-1,(a.y+ay*u+by*v)/z)),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy,j=(iy*w+ix)*4,j1=(iy*w+Math.min(ix+1,w-1))*4,j2=(Math.min(iy+1,h-1)*w+ix)*4,j3=(Math.min(iy+1,h-1)*w+Math.min(ix+1,w-1))*4;
   for(let q=0;q<3;q++)out[i+q]=(src[j+q]*(1-fx)+src[j1+q]*fx)*(1-fy)+(src[j2+q]*(1-fx)+src[j3+q]*fx)*fy;out[i+3]=255;
  }}
  return {data:out,width:dw,height:dh}
 }
 return {detect,rectify,transform,valid,order,area};
})();
