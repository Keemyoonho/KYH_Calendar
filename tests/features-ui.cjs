// Run against a memory-only RTDB double. No production network requests.
const {chromium}=require(process.env.CALENDAR_PLAYWRIGHT||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
function mock(){
 const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const date=iso(new Date()),key=date.slice(0,7),first=key+'-01';
 const prev=iso(new Date(new Date().getFullYear(),new Date().getMonth()-1,1)).slice(0,7);
 const data=window.data=JSON.parse(localStorage.getItem('db')||'null')||{
   events:[{title:'운동',date:first,cat:'personal',repeat:'weekly',checklist:true,checkId:'evt_aaa'},
    {title:'기말 시험',date,subject:'전자회로',cat:'exam',task:'시험',dday:true},
    {title:'지난 학기 과제',date:'2024-06-01',cat:'school'}],
   todos:[{text:'여행',done:false}],monthlySectionsVersion:1,
   buySlots:[{title:'',items:[]},{title:'학용품',items:[{text:'계산기',category:'tech',price:50000},{text:'노트',price:3000}]}],
   monthlyBuyLists:{[key]:{title:'',items:[{text:'교재',price:42000}]}},
   transactions:[{type:'expense',date:'2024-01-01',category:'food',title:'식비',repeat:'monthly',amount:125000},
    {type:'expense',date:'2024-01-12',category:'shopping',title:'정기배송',repeat:'monthly',amount:30000}],
   fixedExpenses:[{title:'통신비',active:true,day:1,category:'fixed',startDate:'2024-01-01',amount:40000}],
   monthlyBudgets:{[prev]:500000},categoryBudgets:{[prev]:{food:180000}},
   noteLibrary:{categories:{test:{name:'전자공학'}},notes:{a:{title:'강의',text:'기말 범위',category:'test'}}}
 };
 let handlers=[];
 const copy=v=>JSON.parse(JSON.stringify(v??null));
 const value=k=>k?k.split('/').reduce((obj,t)=>obj?.[t],data):data;
 const snap=k=>({val:()=>copy(value(k))});
 window.notify=k=>handlers.filter(([name])=>!k||k===name||k.startsWith(name+'/')).forEach(([name,fn])=>fn(snap(name)));
 window.writeCount=0;
 const put=(key,v)=>{
   if(!key){Object.keys(data).forEach(k=>delete data[k]);Object.assign(data,copy(v));}
   else{let o=data,keys=key.split('/'),last=keys.pop();keys.forEach(k=>o=o[k]??={});
     if(v==null)delete o[last];else o[last]=copy(v);}
   localStorage.setItem('db',JSON.stringify(data));window.writeCount++;window.notify(key);
 };
 function ref(k=''){
   return {child:t=>ref(k?k+'/'+t:t),on(type,fn){handlers.push([k,fn]);fn(snap(k));},off(type,fn){handlers=handlers.filter(r=>r[1]!==fn);},
   async once(){return snap(k);},async set(v){put(k,v);},async remove(){put(k,null);},
   async transaction(fn){
     if(window.fail)throw Error('offline');
     if(window.hold)await new Promise(resolve=>window.release=resolve);
     const result=fn(copy(value(k)));
     if(result!==undefined)put(k,result);
     return {committed:result!==undefined,snapshot:snap(k)};
   }};
 }
 const auth={get currentUser(){return {uid:OWNER_UID}},onAuthStateChanged(fn){fn(this.currentUser)}};
 window.firebase={initializeApp(){},database(){return {ref:()=>ref()}},auth:()=>auth};
}
(async()=>{
 const browser=await chromium.launch({headless:true,channel:process.env.KYH_BROWSER||'msedge'});
 const errors=[];
 try{
 const page=await browser.newPage({viewport:{width:1280,height:920},acceptDownloads:true});
 page.setDefaultTimeout(4000);
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 page.on('dialog',d=>d.accept());
 await page.addInitScript(mock);
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!=='https://local.test')return route.abort();
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(!/^(index\.html|(css|js|assets)\/[a-z0-9_./-]+)$/i.test(file)||file.includes('..'))return route.abort();
  return route.fulfill({path:path.join(root,file)});
 });
 const run=fn=>page.evaluate(fn);
 await page.goto('https://local.test/');
 assert.equal(await run(()=>canSync()),true);
 assert.equal(await run(()=>writeCount),0);
 assert.match(await page.innerText('#todayDdaySub'),/기말/);
 await page.click('[aria-controls=searchPanel]');await page.fill('#searchTerm','지난 학기');
 await page.click('#searchResults button');assert.match(await page.innerText('#detailBody'),/과제/);
 await page.click('#detailOverlay .detail-close');await page.click('.today-jump');
 await run(()=>{const d=currentMonthKey()+'-01';openPinnedEvent(d);});
 await page.click('.event-completion input');await page.click('#detailOverlay .detail-close');
 await page.click('[aria-controls=ratePanel]');assert.match(await page.innerText('#rateRows'),/1 \//);
 await page.click('[aria-controls=studyPanel]');await page.fill('#clockSubject','전자회로');await page.click('#clockToggle');
 await run(()=>clock.start-=60000);await page.click('#clockFinish');assert.match(await page.innerText('#studyTotals'),/00:01/);
 await page.click('[aria-controls=linksPanel]');await page.fill('#linkName','LMS');await page.fill('#linkUrl','https://example.org/');await page.click('#linksPanel button[type=submit]');
 assert.equal(await page.getAttribute('#linkList a','href'),'https://example.org/');
 console.log('schedule, checks, study, links ok');
 await run(()=>{fail=true;toggleTodo(0);manualRefresh()});
 assert.equal(await run(()=>pending.length),1);
 await page.reload();assert.equal(await run(()=>data.todos[0].done),true);
 await run(()=>{hold=true;toggleTodo(0);data.todos.push({text:'다른 기기',done:false});notify('todos');hold=false;release();});
 assert.deepEqual(await run(()=>todos.map(t=>t.done)),[false,false]);
 await run(()=>{hold=true;toggleTodo(0);data.todos[0].text='다른 이름';notify('todos');hold=false;release();});
 assert.equal(await run(()=>blocked),true);
 await page.click('#resolveChanges');await page.click('#syncDialog button:nth-of-type(2)');
 assert.equal(await run(()=>todos[0].text),'다른 이름');
 console.log('retry, refresh, merge and conflict ok');
 await page.click('#buyChoose');await page.click('#buyMenu button:nth-child(2)');
 assert.match(await page.innerText('#buyCost'),/53,000/);
 await page.locator('#buyList .grip').first().press('ArrowDown');
 assert.equal(await run(()=>data.buySlots[1].items[0].text),'노트');
 await page.locator('#buyList input').first().click();assert.equal(await page.inputValue('#transactionAmount'),'3,000');
 await page.click('#transactionOverlay .btn-save');
 assert.equal(await run(()=>data.transactions.at(-1).title),'노트');
 await page.locator('.buy-month-add').last().click();
 assert.equal(await run(()=>data.monthlyBuyLists[currentMonthKey()].items.length),2);
 await page.click('#ledgerModeBtn');await page.click('#budgetDisplay');await page.click('#budgetDialog .line button');await page.click('#budgetDialog .primary');
 assert.match(await page.innerText('#categoryBars'),/69.4%/);
 assert.equal(await run(()=>monthlyBudgets[currentMonthKey()]),500000);
 assert.equal(await run(()=>byId('spendTrend').children.length),6);
 await run(()=>{deleteTransaction(0,'2026-11-01');actOnSeries('one');});
 assert.deepEqual(await run(()=>['10','11','12'].map(m=>getLedgerEntriesForDate('2026-'+m+'-01').some(x=>x.title==='식비'))),[true,false,true]);
 await run(()=>{editTransaction(1,'2026-11-12');actOnSeries('future');byId('transactionAmount').value='24,000';saveTransaction()});
 assert.deepEqual(await run(()=>['10','11','12'].map(m=>getLedgerEntriesForDate('2026-'+m+'-12').find(x=>x.title==='정기배송').amount)),[30000,24000,24000]);
 await run(()=>{chooseSeries('fixed',0,'2026-11-01',true);actOnSeries('future')});
 assert.deepEqual(await run(()=>['10','11','12'].map(m=>getLedgerEntriesForDate('2026-'+m+'-01').some(x=>x.title==='통신비'))),[true,false,false]);
 console.log('shopping, ledger, recurring scope, budget ok');
 await page.click('#notesModeBtn');await page.click('.note-card');await page.click('#notePin');
 await page.fill('#readerQuery','기말');assert.equal(await page.locator('#noteReaderBody mark').count(),1);
 await page.click('#noteReader .todo-add-btn');await page.click('button[title="체크박스 넣기"]');
 await page.locator('#libraryNoteBody input').check();
 await page.fill('#libraryNoteTitle','기말고사');await run(()=>persistDraft());await page.reload();
 await page.click('#localDrafts button');assert.equal(await page.inputValue('#libraryNoteTitle'),'기말고사');
 await page.setInputFiles('#noteImageFile',path.join(root,'assets/favicon-16x16.png'));
 await page.waitForSelector('#libraryNoteBody img');await page.click('#noteEditor .todo-add-btn');
 await page.waitForFunction(()=>!libraryBusy);
 assert.equal(await run(()=>data.noteLibrary.notes.a.html.includes('data-asset')),true);
 assert.equal(await run(()=>data.noteLibrary.notes.a.html.includes('data:image')),false);
 await page.click('#noteEditor button[onclick="closeLibraryNote()"]');await page.click('.note-card');
 await page.waitForSelector('#noteReaderBody img[src]');
 assert.equal(await page.isChecked('#noteReaderBody input'),true);
 await page.click('#noteReader .todo-add-btn');await page.click('button[onclick="deleteLibraryNote()"]');
 await page.click('#trashButton');await page.click('.trash-card button');assert.match(await page.innerText('#notesBody'),/기말고사/);
 console.log('notes, drafts, image storage, trash ok');
 await run(async()=>{
   const copy=await makeBackup(backupData(data));await parseBackup(JSON.stringify(copy));
   copy.data.todos[0].text='bad';
   try{await parseBackup(JSON.stringify(copy));throw Error('corrupt backup accepted');}catch(e){if(e.message.includes('accepted'))throw e;}
   const source=await makeBackup({...backupData(data),todos:[{text:'복원',done:false}]});
   await manageBackup(new File([JSON.stringify(source)],'test.json'));
 });
 assert.equal(await run(()=>data.todos[0].text),'복원');
 console.log('backup ok');
 for(const width of [1280,390,320]){
   await page.setViewportSize({width,height:900});
   for(const theme of ['dark','light']){
     await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
     for(const mode of ['schedule','ledger','notes']){
       await page.evaluate(m=>{setViewMode(m);if(m==='schedule'&&byId('studyPanel').hidden)toggleTools('studyPanel');},mode);
       const overflow=await run(()=>document.documentElement.scrollWidth-innerWidth);
       assert.ok(overflow<2,mode+' '+width+' overflow '+overflow);
       if(process.env.KYH_PREVIEW&&width!==320&&theme===(width===1280?'dark':'light')){
         await run(()=>window.scrollTo(0,0));
         await page.screenshot({path:path.join(process.env.KYH_PREVIEW,mode+width+'.png'),fullPage:true});
       }
     }
   }
 }
 assert.deepEqual(errors,[]);
 console.log('320/390/1280 light/dark layouts ok');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
