import test from 'node:test';
import assert from 'node:assert/strict';
import {advance} from './weekly-history.mjs';
const snap=(n,ids)=>({fetchedAt:new Date(Date.UTC(2026,11,3,n)).toISOString(),data:ids.map(plat=>({plat,client:'Omitted'}))});
test('tracks absence only across checks spaced at least three hours and removes reappearing IDs',()=>{
 let s=advance(null,snap(0,['202603p','14000']));
 assert.equal(s.gone.length,0);
 s=advance(s,snap(4,['14000']));
 assert.equal(s.missing.length,1);assert.equal(s.gone.length,0);
 s=advance(s,snap(5,['14000']));
 assert.equal(s.gone.length,0);
 s=advance(s,snap(8,['14000']));
 assert.deepEqual(s.gone.map(r=>[r.id,r.firstMissing]),[['202603p',snap(4,[]).fetchedAt]]);
 s=advance(s,snap(12,['202603P','14000']));
 assert.equal(s.gone.length,0);assert.equal(s.missing.length,0);
});
test('partial and out-of-order snapshots do not produce completions',()=>{
 const s=advance(null,snap(0,Array.from({length:10},(_,i)=>'1400'+i)));
 assert.equal(advance(s,snap(4,['14001'])),s);
 assert.equal(advance(s,snap(-1,['14001'])),s);
 assert.throws(()=>advance({},snap(4,['14000'])));
});
test('prior ledger prunes entries outside the rolling date buffer',()=>{
 let s=advance(null,snap(0,['202603p','14000']));
 s=advance(s,snap(4,['14000']));s=advance(s,snap(8,['14000']));
 s=advance(s,snap(32*24,['14000']));
 assert.equal(s.gone.length,0);
});
