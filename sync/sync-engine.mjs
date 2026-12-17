import {DOCUMENTS,canonical,planDocument,resolveConflict} from './sync-core.mjs?v=109';
const same=(a,b)=>canonical(a)===canonical(b);
export const labels={'order.draft':'Order下書き','equipment.list':'機材リスト','equipment.history':'機材履歴','invoice.draft':'請求書下書き','invoice.profile':'請求元設定','invoice.history':'請求履歴','labor.state':'人件費・履歴・単価','expense.state':'経費管理・マスター'};
export function createSyncEngine({store,api,meta}) {
 let busy=false;
 const saveMeta=()=>store.saveMeta(meta);
 function check(doc,key){if(doc&&(doc.owner_id!==meta.owner||doc.document_key!==key))throw Error('共有データの所有者が一致しません')}
 async function cycle(choice=null){
  if(busy)return {status:'busy'};
  busy=true;
  try {
   if(!meta.enabled)return {status:'disabled'};
   if(await api.authorize()!==meta.owner)throw Error('同期アカウントが異なります');
   const map=new Map();
   for(const doc of await api.read()){
    if(!Object.hasOwn(DOCUMENTS,doc.document_key)||map.has(doc.document_key))throw Error('共有データ形式が不正です');
    check(doc,doc.document_key);map.set(doc.document_key,doc);
   }
   const local=await store.capture(),pulls=[];
   for(const key of Object.keys(DOCUMENTS)){
    const doc=map.get(key)||null,base=meta.bases[key]||null;
    let p=planDocument({local:local[key],remote:doc,base});
    if(choice?.key===key){
     if(p.action!=='conflict'||!doc||doc.version!==choice.version||!same(local[key],choice.local))throw Error('内容が変わりました。競合を再確認してください');
     await store.backup({key,local:local[key],remote:doc,base,reason:'conflict-resolution'});
     p=resolveConflict(p,choice.use);
    }
    if(p.action==='blocked')throw Error(labels[key]+' の形式を確認してください');
    if(p.action==='none')continue;
    if(p.action==='conflict'){meta.conflicts[key]={...p,key};await saveMeta();continue}
    if(p.action==='ack'){meta.bases[key]=p.base;delete meta.conflicts[key];await saveMeta();continue}
    if(p.action==='push'){
     const result=await api.write(key,p.expected,p.payload,meta.device);check(result.document,key);
     if(result.status==='saved'&&result.document&&same(result.document.payload,p.payload)){
      meta.bases[key]=result.document;delete meta.conflicts[key];await saveMeta();
     }else if(result.status==='conflict'){
      meta.conflicts[key]={action:'conflict',key,reason:'write-race',local:p.payload,remote:result.document||null,base};await saveMeta();
     }else throw Error('サーバー保存結果を確認できません');
     continue;
    }
    if(p.action==='pull')pulls.push({key,remote:p.remote,local:local[key],base});
   }
   if(pulls.length){
    const applied=await store.applyIfIdle(pulls,async()=>{for(const p of pulls){meta.bases[p.key]=p.remote;delete meta.conflicts[p.key]}await saveMeta()});
    if(applied)return {status:'reload'};
    return {status:'waiting',conflicts:Object.keys(meta.conflicts)};
   }
   const conflicts=Object.keys(meta.conflicts);
   return {status:conflicts.length?'conflict':'synced',conflicts};
  }finally{busy=false}
 }
 return {cycle,get busy(){return busy}};
}
