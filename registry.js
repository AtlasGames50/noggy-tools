'use strict';
const NoggyRegistry=(()=>{
 const prefs='北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');
 const clean=s=>String(s||'').normalize('NFKC').toUpperCase().replace(/\s+/g,'');
 const name=s=>clean(s).replace(/\(株\)/g,'株式会社').replace(/\(有\)/g,'有限会社').replace(/御中$/,'');
 // Keep exact names for saved records. Only relax the comparison for lookup.
 function identity(value){
  let s=String(value||'').normalize('NFKC').toUpperCase().replace(/御中\s*$/,'').trim();
  let kind='';
  const suffix=s.match(/(?:[\s,]+|(?<=[ぁ-龯]))(CO\.?\s*,?\s*LTD|INCORPORATED|INC|CORPORATION|CORP|LIMITED|LTD|LLC)\.?$/);
  if(suffix){
   const label=suffix[1];
   kind=label==='LLC'?'合同会社':/^(LIMITED|LTD|CO)/.test(label)&&!label.startsWith('CORP')?'有限・株':'株式会社';
   s=s.slice(0,suffix.index);
  }
  s=name(s).replace(/\(同\)/g,'合同会社');
  const legal=s.match(/^(株式会社|有限会社|合同会社|合資会社|合名会社)|(株式会社|有限会社|合同会社|合資会社|合名会社)$/);
  if(legal){kind=legal[0];s=s.replace(legal[0],'')}
  const core=s.replace(/[.・]+$/,'').replace(/・/g,'');
  // Only use known readings, never a guessed transliteration.
  return {kind,core:core==='ザワン'?'THEONE':core};
 }
 function compatible(a,b){
  if(!a.core||a.core!==b.core)return false;
  if(!a.kind||!b.kind||a.kind===b.kind)return true;
  return [a.kind,b.kind].includes('有限・株')&&[a.kind,b.kind].some(x=>x==='株式会社'||x==='有限会社');
 }
 const addr=s=>clean(s).replace(/^〒?\d{3}-?\d{4}/,'').replace(/[‐‑‒–—―−]/g,'-').replace(/(\d)ー(?=\d)/g,'$1-').replace(/(\d)号(?=[^0-9-]|$)/g,'$1').replace(/(\d)(丁目|番地の|番地|番|号)/g,'$1-').replace(/-+$/,'');
 const pref=s=>prefs.find(p=>s.startsWith(p))||'';
 const part=s=>{const i=prefs.indexOf(pref(s))+1;return !i?0:i<=11?1:i===13?2:i<=22?3:i<=28?4:5};
 const matches=(a,b)=>{
  if(!a||!b)return false;
  if(a===b)return true;
  const short=a.length<b.length?a:b,long=short===a?b:a;
  return /\d+-\d+(-\d+)?$/.test(short)&&long.startsWith(short)&&/^[^0-9-]/.test(long.slice(short.length));
 };
 const number=v=>clean(v).replace(/-/g,'').replace(/^(\d{13})$/,'T$1');
 if(typeof window==='undefined'){
  // The first member of the NTA ZIP is the CSV. Its sizes are in the central directory.
  self.onmessage=async({data:{blob,company,address="",region,rawName,registration}})=>{
   try{
    const buf=await blob.arrayBuffer(),v=new DataView(buf);
    let end=buf.byteLength-22;
    while(end>0&&v.getUint32(end,true)!==0x06054b50)end--;
    const cd=v.getUint32(end+16,true),size=v.getUint32(cd+20,true);
    if(!end||v.getUint32(cd,true)!==0x02014b50||v.getUint16(8,true)!==8||v.getUint32(cd+24,true)>250000000)throw Error();
    const len=v.getUint16(26,true),start=30+len+v.getUint16(28,true);
    const file=new TextDecoder().decode(new Uint8Array(buf,30,len));
    if(!new RegExp('^h_all_([0-9]{8})_00'+region+'[.]csv$').test(file))throw Error();
    const stream=blob.slice(start,start+size).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream());
    const reader=stream.getReader(),found=new Map();let carry='';
    const target=identity(rawName||company),hasLot=/\d+-\d+/.test(address);
    // Skip other municipalities before normalizing the full address.
    const municipality=address.match(/^[一-龯々ぁ-んァ-ン]+?[市区郡]/)?.[0];
    const scan=line=>{
     if(registration&&!line.includes(registration))return;
     if(municipality&&!line.includes(municipality))return;
     const r=line.split(',');
     if(r.length!==24||r[4]!=='2'||r[9]||r[10]||r[3]!=='0')return;
     const title=r[18].slice(1,-1);
     const loc=r[11].slice(1,-1),no=r[1].slice(1,-1);
     if(registration){if(no===registration)found.set(no,{no,title,loc,since:r[7]});return}
     if(!matches(address,addr(loc)))return;
     if(name(title)!==company&&!(hasLot&&compatible(target,identity(title))))return;
     if(/^T\d{13}$/.test(no))found.set(no,{no,title,loc,since:r[7]});
    };
    for(;;){const {value,done}=await reader.read();if(done)break;const lines=(carry+value).split('\n');carry=lines.pop();lines.forEach(scan)}
    if(carry)scan(carry);
    self.postMessage({asOf:file.slice(6,14),records:[...found.values()]});
   }catch{self.postMessage({error:true})}
  };
 }
 const jobs=new Map();
 async function archive(region){
  if(jobs.has(region))return jobs.get(region);
  const job=(async()=>{
   const path='./nta-corporations-'+region;
   let cache,hit;
   try{cache=await caches.open('noggy-registry-data');hit=await cache.match(path)}catch{}
   if(hit&&Date.now()-Number(hit.headers.get('x-fetched'))<86400000)return hit.blob();
   if(!window.NoggyRegistryZip)throw Error('端末共有にログインするか手入力してください');
   const blob=await window.NoggyRegistryZip(region);
   if(!(blob instanceof Blob)||blob.size<1000000||await blob.slice(0,2).text()!=='PK')throw Error('法人データを取得できません');
   try{await cache?.put(path,new Response(blob,{headers:{'x-fetched':String(Date.now())}}))}catch{}
   return blob;
  })();
  jobs.set(region,job);
  try{return await job}finally{jobs.delete(region)}
 }
 return {name,addr,part,number,archive,identity,compatible};
})();
