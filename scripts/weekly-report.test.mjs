import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../site/index.html',import.meta.url),'utf8');
const core=html.match(/<script>([\s\S]*?)<\/script>/)[1].split('const $=')[0];
const script=readFileSync(new URL('../site/weekly-report.js',import.meta.url),'utf8');

class Node {
 constructor(value){this.value=value;this.children=[];this.listeners={};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;this.value=null;}
 addEventListener(event,fn){this.listeners[event]=fn;}
 cloneNode(){const copy=new Node(this.value);copy.append(...this.children.map(n=>n.cloneNode()));return copy;}
 get text(){return [this.value,...this.children.map(n=>n.text)].filter(Boolean).join(' ');}
 showModal(){}
 focus(){this.focused=true;}
 scrollIntoView(){this.scrolled=true;}
}
class Clock extends Date {
 constructor(...args){super(...(args.length?args:['2026-12-03T20:00:00Z']));}
}
const record=(plat,client,action,rawDate,line)=>({plat,client,surveyor:'Sample Surveyor',action,rawDate,line});
function exercise() {
 const working={fetchedAt:'2026-12-03T20:00:00Z',problems:[],data:[
  record('10000','Pine Ridge','Review returned digital','11-13-2026',2),
  record('10000','Pine Ridge','Mylars received','12-01-2026',3),
  record('10001','Cedar Ridge','Review returned digital','11-19-2026',4),
  record('10002','Filed Project','Review returned digital','11-18-2026',5),
  record('10002','Filed Project','Filed','11-20-2026',6),
  record('10003','Reopened Project','Review returned digital','11-18-2026',7),
  record('10003','Reopened Project','Review received physical','11-20-2026',8),
  record('10004','Public Works Parcel','Review returned digital','11-28-2026',9),
  record('10004','Public Works Parcel','Mylars to Public Work','12-02-2026',10)
 ]};
 const tags=Object.fromEntries(['weeklyOpen','weeklyClose','weeklyReport','weeklyReportTitle','weeklyContent','weeklyPrint','weeklyPrintSheet'].map(id=>[id,new Node()]));
 let resolve,printed=[];
 const context={working,Date:Clock,Intl,AbortSignal,$:id=>tags[id],el:(_,text)=>new Node(text),stageLabels:{inreview:'New / in review'},document:{body:{classList:{add(){},remove(){}}}},window:{print:()=>printed.push(tags.weeklyPrintSheet.text)},fetch:()=>new Promise(r=>{resolve=r;})};
 vm.runInNewContext(core+'\n'+script,context);
 tags.weeklyOpen.listeners.click();
 return {content:tags.weeklyContent,print:tags.weeklyPrint,printed,reply:res=>resolve(res)};
}
test('weekly report shows and prints current returned projects with most recent action first',async()=>{
 const {content,print,printed,reply}=exercise();
 assert.match(content.text,/Returned \/ waiting \(2\).*Pine Ridge.*10000.*Sample Surveyor.*Latest: Mylars received \(Dec 1, 2026\) · Returned Nov 13, 2026.*Cedar Ridge/);
 assert.doesNotMatch(content.text,/Filed Project/);
 assert.match(content.text,/Filing prep .*Public Works Parcel.*Mylars to Public Works .*Dec 2, 2026.*Review returned Nov 28, 2026/);
 assert.equal((content.text.match(/Public Works Parcel/g)||[]).length,1);
 const waiting=content.children.find(n=>n.children[0]?.value==='Returned / waiting (2)');
 assert.doesNotMatch(waiting.text,/Reopened Project/);
 assert.equal(content.children[1].value,'Jump to Returned / waiting (2)');
 content.children[1].listeners.click();
 assert.equal(waiting.focused,true);
 assert.equal(waiting.scrolled,true);
 assert.equal(print.disabled,true);
 print.listeners.click();
 assert.equal(printed.length,0);
 reply({ok:true,json:async()=>({startedAt:'2026-12-02T20:00:00Z',checkedAt:'2026-12-03T20:00:00Z',gone:[]})});
 await new Promise(setImmediate);
 assert.equal(print.disabled,false);
 print.listeners.click();
 assert.match(printed[0],/Returned \/ waiting \(2\).*Likely completed in the last 30 days/);
 assert.doesNotMatch(printed[0],/Loading 30-day history/);
});
test('returned statuses are still printable when completion history is unavailable',async()=>{
 const {print,printed,reply}=exercise();
 reply({ok:false});
 await new Promise(setImmediate);
 assert.equal(print.disabled,false);
 print.listeners.click();
 assert.match(printed[0],/Returned \/ waiting \(2\).*Completion history is unavailable/);
});
