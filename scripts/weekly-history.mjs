import {readFile,writeFile} from 'node:fs/promises';
const ID=/^(?:[A-Z]{1,6})?\d[\dA-Z .#()/-]{0,29}$/i;
const time=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT/.test(x)&&Number.isFinite(Date.parse(x));
const day=86400000;
const key=x=>x.toLowerCase();
const rows=(xs,validate)=>Array.isArray(xs)&&xs.length<=10000&&xs.every(validate);
export function advance(previous,snapshot){
 if(!time(snapshot?.fetchedAt)||!rows(snapshot?.data,r=>typeof r?.plat==='string'&&ID.test(r.plat))||!snapshot.data.length)throw Error('Invalid county snapshot');
 const stamp=snapshot.fetchedAt, now=Date.parse(stamp);
 if(previous&&(
  previous.version!==1||!time(previous.startedAt)||!time(previous.checkedAt)||
  Date.parse(previous.startedAt)>Date.parse(previous.checkedAt)||
  !rows(previous.seen,r=>typeof r?.id==='string'&&ID.test(r.id)&&time(r.lastSeen))||
  !rows(previous.missing,r=>typeof r?.id==='string'&&ID.test(r.id)&&time(r.lastSeen)&&time(r.firstMissing))||
  !rows(previous.gone,r=>typeof r?.id==='string'&&ID.test(r.id)&&time(r.lastSeen)&&time(r.firstMissing)&&time(r.confirmedMissing))
 ))throw Error('Invalid prior history');
 if(previous&&Date.parse(previous.checkedAt)>=now)return previous;
 const current=new Map(snapshot.data.map(r=>[key(r.plat),r.plat]));
 if(previous&&previous.seen.length>=8&&current.size*2<previous.seen.length){
  // Keep the last healthy history rather than treating a partial source as completion.
  return previous;
 }
 const missing=new Map((previous?.missing??[]).map(r=>[key(r.id),r]));
 for(const r of previous?.seen??[]){const k=key(r.id);if(!current.has(k)&&!missing.has(k))missing.set(k,{...r,firstMissing:stamp});}
 const recent=(r)=>now-Date.parse(r.firstMissing)<=31*day;
 const gone=new Map((previous?.gone??[]).filter(r=>recent(r)&&!current.has(key(r.id))).map(r=>[key(r.id),r]));
 for(const [k,r] of missing){
  if(current.has(k)){missing.delete(k);continue;}
  if(now-Date.parse(r.firstMissing)>=3*60*60*1000){
   if(recent(r))gone.set(k,{...r,confirmedMissing:stamp});
   missing.delete(k);
  }
 }
 return {version:1,startedAt:previous?.startedAt??stamp,checkedAt:stamp,
  seen:[...current.values()].map(id=>({id,lastSeen:stamp})),missing:[...missing.values()],gone:[...gone.values()]};
}
if(process.argv.length===6){
 const [priorPath,snapshotPath,statePath,reportPath]=process.argv.slice(2);
 const read=async p=>JSON.parse(await readFile(p,'utf8'));
 const state=advance(priorPath==='-'?null:await read(priorPath),await read(snapshotPath));
 await writeFile(statePath,JSON.stringify(state)+'\n');
 // Do not publish present IDs, pending candidates, names or raw county records in the report ledger.
 await writeFile(reportPath,JSON.stringify({startedAt:state.startedAt,checkedAt:state.checkedAt,gone:state.gone.map(({id,firstMissing})=>({id,firstMissing}))})+'\n');
}

