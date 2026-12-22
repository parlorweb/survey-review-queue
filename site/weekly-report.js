'use strict';
(() => {
 const open=$('weeklyOpen'), close=$('weeklyClose'), dialog=$('weeklyReport'), content=$('weeklyContent'), print=$('weeklyPrint');
 const timeFormat=new Intl.DateTimeFormat('en-US',{timeZone:PACIFIC,dateStyle:'medium',timeStyle:'short'});
 const displayTime=instant=>timeFormat.format(new Date(instant))+' Pacific';
 const validTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
 const validId=s=>typeof s==='string'&&/^(?:[A-Z]{1,6})?\d[\dA-Z .#()/-]{0,29}$/i.test(s);
 function section(title,entries,empty){
  const part=el('section',null,'weekly-group');part.append(el('h3',title+' ('+entries.length+')'));
  if(!entries.length){part.append(el('p',empty,'weekly-empty'));return part;}
  const list=el('ul',null);
  for(const {name,detail} of entries){
   const row=el('li',null);row.append(el('strong',name));
   if(detail)row.append(el('span',detail));
   list.append(row);
  }
  part.append(list);return part;
 }
 const historyText=r=>{const prior=priorHandoff(r);return prior?' · Earlier handoff: '+prior:'';};
 const project=(r,detail='')=>({name:r.client||r.plat,detail:[r.client?r.plat:'',r.surveyor,r.stage?stageLabels[r.stage]:'',detail].filter(Boolean).join(' · ')});
 let drawing=0;
 async function draw(){
  const revision=++drawing;
  print.disabled=true;
  const source=working,today=pacificDay();
  $('weeklyReportTitle').textContent='Weekly survey review report';
  content.replaceChildren();
  if(!source){content.append(el('p','No county results loaded yet. Check the county status and reopen the report.'));return;}
  const {results,rejected}=evaluate(source,today);
  const rows=workingRows(results);
  const handoffs=handoffRows(results).map(r=>project(r,r.handoffs.map(key=>HANDOFF_LABELS[key]).join(' / ')+' ('+date(r.latest.stamp)+')'+
   (r.close?.kind==='return'?' · Review returned '+date(r.close.stamp):'')+historyText(r)));
  const waiting=returnedRows(results).sort((a,b)=>b.latest.stamp-a.latest.stamp)
   .map(r=>project(r,'Latest: '+r.latest.actions.join(' / ')+' ('+date(r.latest.stamp)+')'+
    (r.latest.stamp!==r.close.stamp?' · Returned '+date(r.close.stamp):'')+historyText(r)));
  const waitingSection=section('Returned / waiting',waiting,'No returned reviews in the current county queue.');
  const jump=el('button','Jump to Returned / waiting ('+waiting.length+')','weekly-jump');
  jump.type='button';
  waitingSection.tabIndex=-1;
  jump.addEventListener('click',()=>{waitingSection.focus({preventScroll:true});waitingSection.scrollIntoView({block:'start'});});
  const dateRows=state=>rows.filter(r=>r.state===state).map(r=>project(r,'Target '+date(r.due)));
  content.append(
   el('p','Queue as of '+displayTime(source.fetchedAt)+'. Includes all projects, regardless of current filters.','weekly-meta'),
   jump,
   section('Past due',dateRows('overdue'),'No past-due reviews.'),
   section('Due today',dateRows('due'),'Nothing due today.'),
   section('Coming up in the next 7 days',dateRows('soon'),'Nothing coming due in the next 7 days.'),
   section('Needs a check',[
    ...rows.filter(r=>r.state==='check').map(r=>project(r,'Latest recorded: '+recordedStage(r)+' · '+r.issues.join(' '))),
    ...rejected.map(issue=>({name:'Unassigned county row',detail:issue}))
   ],'No reviews flagged for a check.'),
   waitingSection);
  if(handoffs.length)content.append(section('Filing prep',handoffs,''));
  const done=el('div','Loading 30-day history…');
  content.append(done);
  try{
   const res=await fetch('./weekly-history.json',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(7000)});
   if(!res.ok)throw Error();
   const history=await res.json();
   if(!validTime(history?.startedAt)||!validTime(history?.checkedAt)||!Array.isArray(history?.gone)||history.gone.length>10000)throw Error();
   const current=new Set(source.data.map(r=>norm(r.plat)));
   const cutoff=today-29*DAY;
   const gone=history.gone.filter(r=>validId(r?.id)&&validTime(r?.firstMissing)&&pacificDay(new Date(r.firstMissing))>=cutoff&&pacificDay(new Date(r.firstMissing))<=today&&!current.has(norm(r.id)))
     .sort((a,b)=>Date.parse(b.firstMissing)-Date.parse(a.firstMissing))
     .map(r=>({name:r.id,detail:'First off list '+date(pacificDay(new Date(r.firstMissing)))}));
   const part=section('Likely completed in the last 30 days',gone,'No confirmed disappearances in the history collected so far.');
   const started=pacificDay(new Date(history.startedAt));
   part.append(el('p','Off the county list on two scheduled checks at least three hours apart. This does not confirm filing. History starts '+date(started)+'; last checked '+displayTime(history.checkedAt)+'.'+(started>cutoff?' The full 30-day history is not available yet.':''),'weekly-meta'));
   done.replaceChildren(part);
  }catch{done.replaceChildren(el('p','Completion history is unavailable right now. The sections above still use the current queue.','weekly-meta'));}
  finally{if(revision===drawing)print.disabled=false;}
 }
 open.addEventListener('click',()=>{dialog.showModal();void draw();});
 close.addEventListener('click',()=>dialog.close());
 print.addEventListener('click',()=>{
  if(print.disabled)return;
  const sheet=$('weeklyPrintSheet');
  sheet.replaceChildren(el('h1','Weekly survey review report'),content.cloneNode(true));
  document.body.classList.add('weekly-printing');
  try{window.print();}finally{document.body.classList.remove('weekly-printing');sheet.replaceChildren();}
 });
})();

