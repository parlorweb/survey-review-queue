'use strict';
(() => {
 const section=$('queueCalendarView'), list=$('queueListView'), listBtn=$('listViewButton'), calendarBtn=$('calendarViewButton');
 if(!section||!list||!listBtn||!calendarBtn)return;
 let view='list', offset=0;
 const rangeFmt=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
 const dayFmt=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'});
 const shortDate=stamp=>rangeFmt.format(new Date(stamp));
 const dayLabel=stamp=>dayFmt.format(new Date(stamp));
 function setView(next){
  view=next;section.hidden=next!=='calendar';list.hidden=next!=='list';
  listBtn.setAttribute('aria-pressed',String(next==='list'));
  calendarBtn.setAttribute('aria-pressed',String(next==='calendar'));
  render();
 }
 listBtn.addEventListener('click',()=>setView('list'));
 calendarBtn.addEventListener('click',()=>setView('calendar'));
 $('calendarPrev').addEventListener('click',()=>{offset-=30;render();});
 $('calendarNext').addEventListener('click',()=>{offset+=30;render();});
 $('calendarToday').addEventListener('click',()=>{offset=0;render();});
 function goToProject(plat){
  setBucket('all');$('search').value=plat;
  setView('list');
 }
 function card(row,{state=row.state,label='',stamp=null,extra=''}={}){
  const b=el('button',null,'calendar-card');
  b.type='button';b.dataset.state=state;b.dataset.stage=row.stage??'';
  b.setAttribute('aria-label','View '+row.plat+' '+(row.client||'')+' in list');
  b.append(el('strong',row.client||row.plat),el('small',[row.client?row.plat:'',row.surveyor].filter(Boolean).join(' · ')));
  if(label)b.append(el('span',label));
  if(stamp!==null)b.append(el('small',date(stamp)+(extra?' · '+extra:''),'calendar-date'));
  else if(extra)b.append(el('small',extra,'calendar-date'));
  b.addEventListener('click',()=>goToProject(row.plat));
  return b;
 }
 function column(label,rows,build,{overdue=false}={}){
  const col=el('section',null,'calendar-column'+(overdue?' overdue':''));
  const head=el('div',null,'calendar-column-heading');head.append(el('h3',label),el('span',String(rows.length),'calendar-column-count'));
  const body=el('div',null,'calendar-column-body');
  if(rows.length)build(body,rows);else body.append(el('p','No targets','calendar-empty'));
  col.append(head,body);return col;
 }
 function lane(title,rows,build,autoOpen=false){
  if(!rows.length)return null;
  const d=el('details',null,'calendar-lane');d.open=autoOpen;
  d.append(el('summary',title+' ('+rows.length+')'));
  const body=el('div',null,'calendar-lane-body');
  for(const row of rows)body.append(build(row));
  d.append(body);return d;
 }
 const sortByDue=(a,b)=>a.due-b.due||a.plat.localeCompare(b.plat,'en-US',{numeric:true});
 const showLabel=r=>{
  const handoffs=currentHandoffs(r).map(key=>HANDOFF_LABELS[key]);
  return [...new Set([r.stage?stageLabels[r.stage]:recordedStage(r),...handoffs].filter(Boolean))].join(' · ');
 };
 const dueCard=r=>card(r,{label:showLabel(r),stamp:r.due,extra:r.left<0?Math.abs(r.left)+'d late':r.left===0?'Due today':r.left+'d left'});
 window.renderSurveyCalendar=({model,visible,visibleReturned,matchingHandoffs,bucket,rejections})=>{
  if(view!=='calendar')return;
  const board=$('calendarBoard'), lanes=$('calendarLanes'), notice=$('calendarNotice');
  if(!working){$('calendarSummary').textContent='Waiting for county data.';board.replaceChildren();lanes.replaceChildren();return;}
  const today=pacificDay(), start=today+offset*DAY, end=start+29*DAY;
  $('calendarRange').textContent=shortDate(start)+' – '+date(end);
  const filterIsHandoff=bucket==='filing-prep'||Object.hasOwn(HANDOFF_LABELS,bucket);
  const eligible=filterIsHandoff?matchingHandoffs:visible;
  const active=eligible.filter(r=>open(r.state)&&r.due!==null).sort(sortByDue);
  const inside=active.filter(r=>r.due>=start&&r.due<=end);
  const overdue=active.filter(r=>r.due<today&&(r.due<start||r.due>end));
  const futureOutside=active.filter(r=>r.due>=today&&(r.due<start||r.due>end));
  const issues=eligible.filter(r=>r.state==='check');
  const activeKeys=new Set(active.map(r=>norm(r.plat))), issueKeys=new Set(issues.map(r=>norm(r.plat)));
  const handoffs=(bucket==='all'||filterIsHandoff?matchingHandoffs:[]).filter(r=>!activeKeys.has(norm(r.plat))&&!issueKeys.has(norm(r.plat)));
  const handoffKeys=new Set(handoffs.map(r=>norm(r.plat)));
  const waiting=['all','returned'].includes(bucket)?visibleReturned:[];
  const other=eligible.filter(r=>r.state==='other'&&!handoffKeys.has(norm(r.plat)));
  $('calendarSummary').textContent=inside.length+' target'+(inside.length===1?'':'s')+' in this window · '+active.filter(r=>r.due<today).length+' past due';
  const notes=[];
  if(futureOutside.length)notes.push(futureOutside.length+' active target'+(futureOutside.length===1?'':'s')+' outside this window; use the date arrows.');
  if(rejections.length)notes.push(rejections.length+' unassigned county row'+(rejections.length===1?'':'s')+' need a check.');
  notice.hidden=!notes.length;notice.textContent=notes.join(' ');
  const cols=[column('Past due',overdue,(body,rows)=>rows.forEach(r=>body.append(dueCard(r))),{overdue:true})];
  for(let startOfWeek=start;startOfWeek<=end;startOfWeek+=7*DAY){
   const stop=Math.min(end,startOfWeek+6*DAY);
   const items=inside.filter(r=>r.due>=startOfWeek&&r.due<=stop);
   cols.push(column(shortDate(startOfWeek)+' – '+shortDate(stop),items,(body,rows)=>{
    let last=null;
    for(const row of rows){
     if(last!==row.due){last=row.due;body.append(el('p',dayLabel(last),'calendar-day-label'));}
     body.append(dueCard(row));
    }
   }));
  }
  board.replaceChildren(...cols);
  const groups=[
   lane('Needs a check',issues,r=>card(r,{state:'check',label:recordedStage(r),extra:r.tentative!==null?'Tentative target '+date(r.tentative):'Target not verified'}),true),
   lane('Returned / waiting',waiting,r=>card(r,{state:'returned',label:recordedStage(r),stamp:r.close?.stamp??null,extra:'Returned · no countdown'}),bucket==='returned'),
   lane('Filing prep',handoffs,r=>card(r,{state:'handoff',label:r.handoffs.map(key=>HANDOFF_LABELS[key]).join(' / '),stamp:r.latest?.stamp??null,extra:'Handoff date'}),filterIsHandoff),
   lane('No review clock',other,r=>card(r,{state:'other',label:recordedStage(r)}),bucket==='other')
  ].filter(Boolean);
  lanes.replaceChildren(...groups);
 };
})();
