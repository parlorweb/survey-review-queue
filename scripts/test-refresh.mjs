import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../site/index.html',import.meta.url),'utf8');
const js=html.match(/<script>([\s\S]*?)<\/script>/)[1];
class Tag {
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.childNodes=[];this.events={};this.attrs={};this.dataset={};this.value='';this.classList={toggle:(name,on)=>{this[name]=on;}};}
 append(...n){this.childNodes.push(...n);}
 replaceChildren(...n){this.childNodes=n;}
 addEventListener(event,fn){this.events[event]=fn;}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this.attrs[k];}
}
const tags=new Map([...html.matchAll(/<([a-z0-9]+)[^>]*\bid="([^"]+)"/g)].map(([,tag,id])=>[id,new Tag(tag)]));
const filters=[...html.matchAll(/<button type="button" class="score" data-filter="([^"]+)"/g)].map(([,filter])=>{const tag=new Tag('button');tag.dataset.filter=filter;return tag;});
const document={getElementById:id=>tags.get(id)??null,createElement:tag=>new Tag(tag),querySelectorAll:()=>filters};
tags.get('bucket').value='all';
class FrozenDate extends Date {constructor(...args){super(...(args.length?args:['2026-12-03T19:00:00Z']));}static now(){return +new FrozenDate();}}
const req=[];
const fetch=(url,options)=>new Promise((resolve,reject)=>req.push({url,options,resolve,reject}));
const context=vm.createContext({document,window:{addEventListener(){}},location:{protocol:'https:'},Date:FrozenDate,Intl,fetch,AbortController,setTimeout,clearTimeout});
vm.runInContext(js,context);
const status=()=>tags.get('feedStatus').textContent;
const metric=id=>tags.get(id).textContent;
const markup=node=>[node.textContent,...node.childNodes.map(markup)].filter(Boolean).join(' ');
const checkURL=vm.runInContext('COUNTY_CHECK',context);
const button=tags.get('refresh');
const reply=(i,value)=>req[i].resolve(new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}}));
const settle=()=>new Promise(resolve=>setImmediate(resolve));
assert.equal(req[0].url,'./county-status.json');
const first={fetchedAt:'2026-12-03T18:00:00Z',problems:[],data:[
 {plat:'202601p',action:'Review received digital',rawDate:'11-01-2026',client:'Oak Ridge',surveyor:'Jane Example',line:2},
 {plat:'202602p',action:'Review received physical',rawDate:'',client:'Hidden Creek',surveyor:'Alex Example',line:3},
 {plat:'202603p',action:'Review returned digital',rawDate:'11-30-2026',client:'Cedar Creek',surveyor:'Lee Example',line:5}
]};
reply(0,first);await settle();
assert.match(status(),/Scheduled snapshot.+10:00:00 AM Pacific/);
assert.equal(metric('nOverdue'),'1');assert.equal(metric('nCheck'),'1');
assert.match(html,/<th scope="col">Timing<\/th><th scope="col">Review stage<\/th>/);
assert.match(html,/<th scope="col">Return date<\/th><th scope="col">Latest action<\/th>/);
assert.ok(html.includes('field-atlas-wide.css'));
const returned=tags.get('returnedQueue').childNodes[0].childNodes;
assert.equal(returned.length,3);
assert.match(markup(returned[0]),/Cedar Creek/);
assert.equal(markup(returned[1]),'Nov 30, 2026');
assert.equal(markup(returned[2]),'Review returned digital');
let click=button.events.click();
assert.equal(status(),'Checking county status…');assert.equal(button.disabled,true);
assert.equal(req[1].url,checkURL);assert.equal(req[1].options.credentials,'omit');assert.equal(req[1].options.cache,'no-store');assert.equal(req[1].options.redirect,'error');
assert.equal(metric('nOverdue'),'1');
const updated={...first,fetchedAt:'2026-12-03T19:00:01Z',data:[...first.data,{...first.data[0],action:'Review to Co. Surveyor',rawDate:'12-02-2026',line:4}]};
reply(1,updated);await click;
assert.match(status(),/^County checked at .+11:00:01 AM Pacific\.$/);
assert.equal(metric('nInReview'),'0');assert.equal(metric('nRouted'),'1');
assert.match(markup(tags.get('queue')),/Oak Ridge.*Jane Example.*With County Surveyor/);
const mainRows=tags.get('queue').childNodes;
const dataRow=mainRows.find(r=>r.className==='queue-row');
const historyRow=mainRows.find(r=>r.className==='history-row');
assert.equal(dataRow.childNodes.length,5);
assert.equal(dataRow.childNodes[2].className,'timing-cell');
assert.equal(dataRow.childNodes[3].className,'stage-cell');
assert.equal(historyRow.hidden,true);
const chevron=dataRow.childNodes[4].childNodes[0];
assert.equal(chevron.attrs['aria-controls'],historyRow.attrs.id);
chevron.events.click();
assert.equal(chevron.attrs['aria-expanded'],'true');
assert.equal(historyRow.hidden,false);
assert.match(markup(historyRow),/Open receipt.*Latest/);
chevron.events.click();
assert.equal(historyRow.hidden,true);
assert.equal(metric('count'),'1 project');
click=button.events.click();assert.equal(req[2].url,checkURL);
reply(2,{...updated,fetchedAt:'2026-12-03T19:00:03Z'});await click;
assert.match(status(),/11:00:03 AM Pacific — no changes\.$/);
click=button.events.click();assert.equal(req[3].url,checkURL);
req[3].resolve(new Response('Not available',{status:502}));await click;
assert.match(status(),/Refresh failed.+11:00:03 AM Pacific/);assert.equal(metric('nRouted'),'1');
assert.match(markup(tags.get('queue')),/Jane Example/);assert.equal(button.disabled,false);
click=button.events.click();reply(4,{...updated,data:[]});await click;
assert.match(status(),/Refresh failed.+11:00:03 AM Pacific/);assert.equal(metric('nCheck'),'1');
filters[4].events.click();
assert.equal(filters[4].attrs['aria-pressed'],'true');assert.equal(tags.get('checkSection').open,true);assert.equal(metric('checkBadge'),'1');
assert.match(markup(tags.get('checkQueue')),/202602p.*Review received physical \(date unverified\)/);
const search=tags.get('search');search.value='EXAMPLE Jane';search.events.input();
assert.match(markup(tags.get('queue')),/Oak Ridge/);assert.doesNotMatch(markup(tags.get('checkQueue')),/202602p/);
assert.equal(req.filter(x=>x.url==='./county-status.json').length,1);
console.log('Refresh exercised: initial snapshot, click/real route, success, unchanged, invalid/failed retention, filter and search.');


const named=(plat,action,rawDate,client,line)=>({plat,action,rawDate,client,line,surveyor:'Sample Surveyor'});
search.value='';search.events.input();
click=button.events.click();
reply(5,{...updated,fetchedAt:'2026-12-03T19:01:00Z',data:[...updated.data,
 named('202604p','Mylars to Planning','12-01-2026','Signed only by Planning',12),
 named('202605p','Mylars to Public Work','12-02-2026','Public Works handoff',13),
 named('202605p','Mylars to Planning','12-02-2026','Public Works handoff',19),
 named('202601p','Mylars to Planning','12-03-2026','Oak Ridge',14),
 named('202606p','Mylars to Public Works','12-01-2026','Reopened later',15),
 named('202606p','Review received digital','12-02-2026','Reopened later',16),
 named('202607p','Mylars to Planning','12-01-2026','Filed later',17),
 named('202607p','Filed','12-02-2026','Filed later',18)
]});
await click;
const bucket=tags.get('bucket');
const filingTab=filters.find(f=>f.dataset.filter==='filing-prep');
assert.ok(filingTab,'Filing prep has a top filter');
assert.match(html,/<option value="filing-prep">Filing prep<\/option>/);
assert.equal(metric('nFilingPrep'),'3','count projects, not handoffs');
filingTab.events.click();
assert.equal(bucket.value,'filing-prep');
assert.equal(filingTab.attrs['aria-pressed'],'true');
assert.equal(tags.get('attentionSection').hidden,true);
assert.equal(tags.get('workingSection').hidden,true);
assert.equal(tags.get('returnedSection').hidden,true);
assert.equal(tags.get('handoffSection').hidden,false);
assert.equal(tags.get('handoffSection').open,true);
assert.equal(metric('handoffBadge'),'3');
assert.match(markup(tags.get('handoffQueue')),/202605p.*Mylars to Public Works \/ Mylars to Planning/);
assert.doesNotMatch(markup(tags.get('handoffQueue')),/Filed later|Reopened later/);
search.value='202605p';search.events.input();
assert.equal(bucket.value,'filing-prep');
assert.equal(metric('handoffBadge'),'1');
assert.equal(metric('nFilingPrep'),'3','top count stays global while searching');
search.value='';search.events.input();
filingTab.events.click();
assert.equal(bucket.value,'all');
assert.equal(filingTab.attrs['aria-pressed'],'false');
assert.equal(tags.get('attentionSection').hidden,false);
assert.equal(tags.get('workingSection').hidden,false);
bucket.value='mylar-public-works';bucket.events.change();
assert.equal(tags.get('handoffSection').open,true);
assert.equal(metric('handoffBadge'),'1');
assert.match(markup(tags.get('handoffQueue')),/Public Works handoff.*Dec 2, 2026.*Mylars to Public Works/);
assert.doesNotMatch(markup(tags.get('handoffQueue')),/Reopened later/);
bucket.value='mylar-planning';bucket.events.change();
assert.equal(metric('handoffBadge'),'3');
assert.doesNotMatch(markup(tags.get('handoffQueue')),/Filed later/);
assert.equal(metric('nOverdue'),'1','a mylar handoff does not restart or close an active clock');

click=button.events.click();
reply(6,{...first,fetchedAt:'2026-12-03T19:02:00Z',data:[
 named('990001p','Unrecognized review action','04-03-2024','Sample Parcel',10),
 named('990001p','Review returned digital','04-10-2024','Sample Parcel',11),
 named('990001p','Mylars to Planning','09-18-2024','Sample Parcel',12),
 named('990001p','Mylars to Assessors','07-27-2026','Sample Parcel',13),
 named('202501p','Review received digital','11-01-2026','Open Review',14),
 named('202501p','Mylars to Assessors','12-02-2026','Open Review',15),
 named('202502p','Review returned digital','11-25-2026','Recent Flag',16),
 named('202502p','Mylars to Assessors','11-27-2026','Recent Flag',17),
 named('202502p','Unrecognized review action','11-29-2026','Recent Flag',18),
 named('202503p','Review received digital','11-15-2026','Same-day handoff',19),
 named('202503p','Review returned digital','11-15-2026','Same-day handoff',20),
 named('202503p','Mylars to Assessors','11-16-2026','Same-day handoff',21),
 named('202504p','Review to Co. Surveyor','11-13-2026','Same-day return',22),
 named('202504p','Review received digital','11-01-2026','Same-day return',23),
 named('202504p','Review returned digital','11-15-2026','Same-day return',24),
 named('202504p','Review received digital','11-15-2026','Same-day return',25)
]});
await click;
bucket.value='mylar-assessor';bucket.events.change();
assert.match(markup(tags.get('handoffQueue')),/Sample Parcel.*Jul 27, 2026.*Waiting on Assessor.*Earlier handoff: Mylars to Planning \(Sep 18, 2024\).*Historical review flag/);
assert.equal(metric('nOverdue'),'1','assessor handoff does not stop an active review');
bucket.value='check';bucket.events.change();
assert.doesNotMatch(markup(tags.get('checkQueue')),/Sample Parcel/);
assert.match(markup(tags.get('checkQueue')),/Recent Flag/);
assert.doesNotMatch(markup(tags.get('checkQueue')),/Same-day handoff|Same-day return/);
assert.match(markup(tags.get('checkQueue')),/Recent Flag.*Mylars to Assessors/);

bucket.value='all';bucket.events.change();
assert.doesNotMatch(markup(tags.get('returnedQueue')),/Sample Parcel|Same-day handoff/,'a returned review with a handoff has one listing');
assert.match(markup(tags.get('returnedQueue')),/Same-day return.*Nov 15, 2026/);
assert.match(markup(tags.get('handoffQueue')),/Sample Parcel.*Waiting on Assessor.*Review returned Apr 10, 2024/);
const activeModel=vm.runInContext('working',context);
click=button.events.click();
reply(7,{...activeModel,fetchedAt:'2026-12-03T19:03:00Z',data:[...activeModel.data,
 named('990001p','Mylars submitted / paid','12-03-2026','Sample Parcel',22)
]});
await click;
assert.doesNotMatch(markup(tags.get('checkQueue')),/Sample Parcel/,'later paperwork does not revive a historical flag');
assert.doesNotMatch(markup(tags.get('handoffQueue')),/Sample Parcel/,'the old handoff is not shown as current');
assert.match(markup(tags.get('returnedQueue')),/Sample Parcel.*Earlier handoff: Waiting on Assessor/);

// Calendar is a separate view of the same model; test actual entry controls and refresh.
const calendarJS=await readFile(new URL('../site/calendar.js',import.meta.url),'utf8');
vm.runInContext(calendarJS,context);
assert.equal(tags.get('listViewButton').attrs['aria-pressed'],undefined,'default is list before interaction');
search.value='';bucket.value='all';bucket.events.change();
click=button.events.click();
reply(8,{...first,fetchedAt:'2026-12-03T19:04:00Z',data:[
 named('991001p','Review received digital','10-20-2026','Old deadline',30),
 named('991002p','Review received digital','11-03-2026','Today deadline',31),
 named('991002p','Review to Co. Surveyor','11-25-2026','Today deadline',32),
 named('991003p','Review received digital','11-15-2026','Future deadline',33),
 named('991004p','Review received digital','11-15-2026','Returned project',34),
 named('991004p','Review returned digital','11-30-2026','Returned project',35),
 named('991005p','Mylars to Assessor','12-01-2026','Assessor project',36),
 named('991006p','Review received digital','11-22-2026','Handoff with active clock',37),
 named('991006p','Mylars to Planning','12-02-2026','Handoff with active clock',38),
 named('991007p','Review received digital','','Unverified date',39)
]});
await click;
const calBtn=tags.get('calendarViewButton'),listBtn=tags.get('listViewButton');
calBtn.events.click();
assert.equal(calBtn.attrs['aria-pressed'],'true');
assert.equal(tags.get('queueListView').hidden,true);
assert.equal(tags.get('queueCalendarView').hidden,false);
assert.match(tags.get('calendarRange').textContent,/Dec 3 – Jan 1, 2027/);
const calendarBoard=tags.get('calendarBoard'),calendarLanes=tags.get('calendarLanes');
assert.equal(calendarBoard.childNodes.length,6,'overdue rail plus five week columns');
assert.match(markup(calendarBoard),/Past due.*Old deadline.*Today deadline.*With County Surveyor.*Future deadline.*Handoff with active clock/);
assert.doesNotMatch(markup(calendarBoard),/Returned project|Assessor project|Unverified date/);
assert.match(markup(calendarLanes),/Needs a check.*991007p.*Review received digital \(date unverified\).*Returned \/ waiting.*Returned project.*Filing prep.*Assessor project/);
assert.doesNotMatch(markup(calendarLanes),/Handoff with active clock/,'active due date prevents duplicate filing card');
tags.get('calendarNext').events.click();
assert.match(tags.get('calendarRange').textContent,/Jan 2 – Jan 31, 2027/);
assert.doesNotMatch(markup(calendarBoard),/Today deadline|Future deadline/);
assert.match(markup(calendarBoard),/Old deadline/,'overdue remains visible');
tags.get('calendarToday').events.click();
assert.match(markup(calendarBoard),/Today deadline/);
bucket.value='returned';bucket.events.change();
assert.doesNotMatch(markup(calendarBoard),/Old deadline|Future deadline/);
assert.match(markup(calendarLanes),/Returned project/);
assert.doesNotMatch(markup(calendarLanes),/Assessor project/);
bucket.value='filing-prep';bucket.events.change();
assert.match(markup(calendarBoard),/Handoff with active clock/);
assert.match(markup(calendarLanes),/Assessor project/);
assert.doesNotMatch(markup(calendarLanes),/Returned project/);
bucket.value='all';bucket.events.change();
search.value='Future deadline';search.events.input();
assert.match(markup(calendarBoard),/Future deadline/);
assert.doesNotMatch(markup(calendarBoard),/Old deadline|Today deadline/);
assert.equal(metric('nOverdue'),'1','calendar search leaves global metrics intact');
const findByText=(node,text)=>node.textContent===text?node:node.childNodes.map(n=>findByText(n,text)).find(Boolean);
function findButton(node){if(node.tagName==='BUTTON')return node;return node.childNodes.map(findButton).find(Boolean);}
const projectCard=findButton(calendarBoard);
assert.ok(projectCard);
projectCard.events.click();
assert.equal(tags.get('queueListView').hidden,false);
assert.equal(tags.get('queueCalendarView').hidden,true);
assert.equal(listBtn.attrs['aria-pressed'],'true');
assert.equal(search.value,'991003p');
console.log('Calendar exercised: rolling weeks, overdue rail, stage, filters, search, no-clock lanes, navigation and return to list.');
