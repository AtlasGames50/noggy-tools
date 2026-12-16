import assert from 'node:assert/strict';
import {createSyncEngine} from './sync-engine.mjs';
const owner='u',key='order.draft',doc=(version,payload)=>({owner_id:owner,document_key:key,version,payload});
const a={project:'A'},b={project:'B'},c={project:'C'};
const meta={enabled:true,owner,device:'d',bases:{},conflicts:{}};
let local={[key]:a},remote=[],saved=0,archives=[],applied=0;
const store={capture:async()=>JSON.parse(JSON.stringify(local)),saveMeta:async()=>{saved++},backup:async v=>archives.push(v),
applyIfIdle:async(pulls,ack)=>{for(const p of pulls)local[p.key]=p.remote.payload;await ack();applied++;return true}};
const api={authorize:async()=>owner,read:async()=>remote,write:async(k,v,p)=>{const old=remote[0];if((old?.version||0)!==v)return {status:'conflict',document:old};const d=doc(v+1,p);remote=[d];return {status:'saved',document:d}}};
const e=createSyncEngine({store,api,meta});
assert.equal((await e.cycle()).status,'synced');assert.equal(remote[0].version,1);
local[key]=b;assert.equal((await e.cycle()).status,'synced');assert.equal(remote[0].version,2);
remote=[doc(3,c)];assert.equal((await e.cycle()).status,'reload');assert.equal(local[key].project,'C');
local[key]=a;remote=[doc(4,b)];assert.equal((await e.cycle()).status,'conflict');assert.equal(local[key].project,'A');
assert.equal((await e.cycle({key,version:4,local:a,use:'local'})).status,'synced');assert.equal(remote[0].payload.project,'A');assert.equal(archives.length,1);
remote=[{...doc(6,b),owner_id:'other'}];await assert.rejects(e.cycle());
assert.ok(saved>0);assert.equal(applied,1);
console.log('sync engine checks passed');
