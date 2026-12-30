// No company names or addresses leave the browser. Only relay published corporate ZIP files.
const cors={'Access-Control-Allow-Origin':'https://atlasgames50.github.io','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reject=status=>new Response(null,{status,headers:cors});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return reject(204);
 if(req.method!=='POST')return reject(405);
 const authorization=req.headers.get('Authorization')||'';
 if(!/^Bearer \S+$/.test(authorization))return reject(401);
 try{
  const base=Deno.env.get('SUPABASE_URL'),headers={authorization,apikey:Deno.env.get('SUPABASE_ANON_KEY'),'Content-Type':'application/json'};
  const user=await fetch(base+'/auth/v1/user',{headers});
  if(!user.ok||!(await user.json()).id)return reject(401);
  const gate=await fetch(base+'/rest/v1/rpc/noggy_sync_access',{method:'POST',headers,body:'{}'});
  if(!gate.ok||await gate.json()!==true)return reject(403);
  const {part}=await req.json();
  if(!Number.isInteger(part)||part<1||part>5)return reject(400);
  const url='https://www.invoice-kohyo.nta.go.jp/download/zenken/';
  const page=await fetch(url);
  if(!page.ok)return reject(502);
  const ids=Array.from((await page.text()).matchAll(/doDownload\('(\d+)','2','01'\)/g),m=>m[1]);
  if(ids.length!==5)return reject(502);
  const zip=await fetch(url+'dlfile?dlFilKanriNo='+ids[part-1]+'&jinkakukbn=2&type=01');
  if(!zip.ok||!zip.headers.get('content-disposition')?.includes('_00'+part+'.zip'))return reject(502);
  return new Response(zip.body,{headers:{...cors,'Content-Type':'application/octet-stream','Cache-Control':'private, max-age=3600'}});
 }catch{return reject(502)}
});
