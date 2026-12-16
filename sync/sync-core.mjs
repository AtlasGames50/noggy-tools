// Pure planning core. No network, no storage writes, no credentials.
export const DOCUMENTS=Object.freeze({
  'order.draft':{storage:'idb',key:'draft'},
  'equipment.list':{storage:'idb',key:'equipment-list'},
  'equipment.history':{storage:'idb',key:'equipment-history-v1'},
  'invoice.draft':{storage:'local',key:'noggy-invoice-v1'},
  'invoice.profile':{storage:'local',key:'noggy-invoice-profile-v1'},
  'invoice.history':{storage:'local',key:'noggy-invoice-history-v1'},
  'labor.state':{storage:'local',key:'noggy-tools-labor-v1'},
  'expense.state':{storage:'local',key:'noggy-tools-accounting-v1'}
});
export function canonical(value) {
  if(value===undefined)return undefined;
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(v=>canonical(v)??'null').join(',')+']';
  return '{'+Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
const equal=(a,b)=>canonical(a)===canonical(b);
const validPayload=v=>v!==null&&typeof v==='object';
function validDoc(doc) {
  return doc&&Number.isSafeInteger(doc.version)&&doc.version>0&&validPayload(doc.payload);
}
// Undefined local means the key is absent, not an instruction to delete.
export function planDocument({local,remote=null,base=null}) {
  if(local!==undefined&&!validPayload(local))return {action:'blocked',reason:'invalid-local'};
  if(remote!==null&&!validDoc(remote))return {action:'blocked',reason:'invalid-remote'};
  if(base!==null&&!validDoc(base))return {action:'blocked',reason:'invalid-base'};
  if(!remote){
    if(base)return {action:'conflict',reason:'remote-missing',local,base,remote};
    return local===undefined?{action:'none'}:{action:'push',expected:0,payload:local};
  }
  if(base&&remote.version<base.version)return {action:'conflict',reason:'remote-version-regressed',local,base,remote};
  if(base&&remote.version===base.version&&!equal(remote.payload,base.payload))return {action:'blocked',reason:'inconsistent-revision'};
  if(equal(local,remote.payload))return {action:'ack',base:remote};
  if(!base){
    return local===undefined?{action:'pull',remote}:{action:'conflict',reason:'initial-different',local,base,remote};
  }
  if(local===undefined)return {action:'conflict',reason:'local-missing',local,base,remote};
  const localChanged=!equal(local,base.payload),remoteChanged=!equal(remote.payload,base.payload);
  if(!localChanged)return {action:'pull',remote};
  if(!remoteChanged)return {action:'push',expected:remote.version,payload:local};
  return {action:'conflict',reason:'both-changed',local,base,remote};
}
// Explicit choice of a version does not bypass the server revision check.
// Callers must durably save both versions before applying any resolution.
export function resolveConflict(conflict,choice) {
  if(conflict?.action!=='conflict'||!validDoc(conflict.remote))throw Error('No current remote revision');
  if(choice==='remote')return {action:'pull',remote:conflict.remote};
  if(choice==='local'&&validPayload(conflict.local))return {action:'push',expected:conflict.remote.version,payload:conflict.local};
  throw Error('Invalid conflict resolution');
}
