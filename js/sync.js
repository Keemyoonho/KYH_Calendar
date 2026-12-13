// Keep the existing RTDB array format. Queue only changed records, not entire calendar snapshots.
const byId = id => document.getElementById(id);
const newId = () => 'k_' + Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
const clone = value => JSON.parse(JSON.stringify(value ?? null));
function canonical(value) {
  if(!value || typeof value!=='object')return value??null;
  const pairs=Object.keys(value).sort().map(k=>[k,canonical(value[k])]).filter(([,v])=>v!==null);
  return pairs.length ? Object.fromEntries(pairs) : null;
}
const same = (a,b) => JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function identified(items) {
  const seen=new Set();
  return (Array.isArray(items)?items:[]).filter(Boolean).map(item=>{
    if(item.id&&!seen.has(item.id)){seen.add(item.id);return item;}
    // Old records have no IDs. Both devices derive the same one until their first write.
    const str=JSON.stringify(canonical(item));
    let h=2166136261;
    for(let i=0;i<str.length;i++)h=Math.imul(h^str.charCodeAt(i),16777619);
    let id='old_'+(h>>>0).toString(36);
    while(seen.has(id))id+='_';
    seen.add(id);
    return {...item,id};
  });
}
function listDelta(path,before,after,slot=false) {
  const a=identified(slot?before?.items:before),b=identified(slot?after?.items:after);
  const old=new Map(a.map(x=>[x.id,x])),next=new Map(b.map(x=>[x.id,x]));
  const changes=[];
  for(const id of new Set([...old.keys(),...next.keys()])){
    if(!same(old.get(id),next.get(id)))changes.push({id,from:old.get(id)??null,to:next.get(id)??null});
  }
  const previous=a.filter(x=>next.has(x.id)).map(x=>x.id);
  const order=b.filter(x=>old.has(x.id)).map(x=>x.id);
  const delta={path,slot,changes};
  if(!same(previous,order))Object.assign(delta,{previous,order});
  if(slot&&(before?.title||'')!==(after?.title||''))delta.title={from:before?.title||'',to:after?.title||''};
  if(changes.length||delta.title||delta.order)return delta;
}
function mergeDelta(current,op,preview=false) {
  const valid=(now,change)=>preview||same(now,change.from)||same(now,change.to);
  if(!op.changes)return valid(current,op)?op.to:undefined;
  if(!current&&op.seed)current=op.seed;
  const items=identified(op.slot?current?.items:current);
  for(const change of op.changes){
    const i=items.findIndex(x=>x.id===change.id);
    if(!valid(items[i],change))return;
    if(change.to===null){if(i>=0)items.splice(i,1);}
    else if(i<0)items.push(change.to);
    else items[i]=change.to;
  }
  if(op.order){
    const group=new Map(items.filter(x=>op.order.includes(x.id)).map(x=>[x.id,x]));
    if(!preview&&!same([...group.keys()],op.previous)&&!same([...group.keys()],op.order))return;
    const sorted=op.order.filter(id=>group.has(id)).map(id=>group.get(id));
    let index=0;
    items.forEach((item,i)=>{if(group.has(item.id))items[i]=sorted[index++];});
  }
  if(!op.slot)return items.length?items:null;
  if(op.title&&!valid(current?.title||'',op.title))return;
  return {...current,title:op.title?.to??current?.title??'',items};
}

const queueKey='kyh_pending_v3';
let pending=[],writing=false,retryTimer=0,tryCount=0,blocked=false,durable=true;
let roots={},liveRefs=[],flushScheduled=false;
const watched=['events','transactions','fixedExpenses','todos','buySlots','monthlyBuyLists','monthlyBudgets',
  'categoryBudgets','eventChecks','dateNotes','noteLibrary','studySessions','quickLinks','monthlySectionsVersion','buys'];
const collections=['events','transactions','fixedExpenses','todos'];
let lastLists={},changedRoots=new Set();
function validOperation(op){
  if(!op||typeof op.path!=='string')return false;
  if(op.changes)return Array.isArray(op.changes)&&(collections.includes(op.path)||/^(buySlots\/(?:[1-9]|1\d)|monthlyBuyLists\/\d{4}-\d{2})$/.test(op.path));
  return /^(monthlyBudgets\/\d{4}-\d{2}|categoryBudgets\/\d{4}-\d{2}\/[a-z]+|eventChecks\/evt_[a-f0-9_]+\/\d{4}-\d{2}-\d{2}|(?:studySessions|quickLinks)\/[a-zA-Z0-9_-]+)$/.test(op.path)&&!op.path.split('/').some(k=>['__proto__','constructor','prototype'].includes(k));
}
function persistQueue(){
  try{
    if(pending.length)localStorage.setItem(queueKey,JSON.stringify(pending));
    else localStorage.removeItem(queueKey);
    durable=true;
  }catch{durable=false;}
}
function updateQueueStatus(){
  byId('resolveChanges').hidden=!blocked;
  if(blocked)setSyncStatus('err','다른 기기와 수정 충돌');
  else if(pending.length&&!durable)setSyncStatus('err','기기에 저장할 공간 부족 · 창을 닫지 마세요');
  else if(retryTimer)setSyncStatus('err','저장 대기 · 자동 재시도 중');
  else if(pending.length)setSyncStatus('syncing','저장 중 · '+pending.length+'건');
  else setSyncStatus('ok','실시간 동기화 중');
}
function enqueue(...ops){
  if(!canSync())return;
  pending.push(...ops.filter(Boolean).map(clone));
  persistQueue();
  updateQueueStatus();
  flushChanges();
}
function changeValue(path,from,to){
  if(!same(from,to))enqueue({path,from:from??null,to:to??null});
}
function currentListState(){
  const state={events,transactions,fixedExpenses,todos};
  buySlots.forEach((s,i)=>{if(i)state['buySlots/'+i]=s;});
  for(const [k,s] of Object.entries(monthlyBuyLists))state['monthlyBuyLists/'+k]=s;
  return state;
}
function pushToFirebase(){
  if(!canSync())return;
  const state=currentListState(),changes=[];
  for(const [path,value] of Object.entries(state)){
    const op=listDelta(path,lastLists[path],value,path.includes('/'));
    if(op){
      if(path.startsWith('monthlyBuyLists/')&&!roots.monthlySectionsVersion&&!roots.monthlyBuyLists&&lastLists[path]?.items?.length)op.seed=lastLists[path];
      changes.push(op);
    }
  }
  lastLists=clone(state);
  if(changes.length)enqueue(...changes);
}
function scheduleSync(){pushToFirebase();}
function assignPath(data,path,value){
  const keys=path.split('/'),last=keys.pop();
  for(const k of keys)data=data[k]??={};
  if(value==null)delete data[last];else data[last]=clone(value);
}
function valueAt(data,path){return path.split('/').reduce((obj,k)=>obj?.[k],data)??null;}
// Edit an existing item directly when its ID and position still match.
// Membership/order changes use an atomic list transaction to avoid shifted indexes.
function recordWrite(op){
  if(op.title||op.order||op.changes?.length!==1)return null;
  const change=op.changes[0];
  if(!change.from||!change.to)return null;
  const listPath=op.path+(op.slot?'/items':'');
  const items=valueAt(roots,listPath);
  if(!Array.isArray(items))return null;
  const index=items.findIndex(x=>x?.id===change.id);
  if(index<0)return null;
  return {path:listPath+'/'+index,from:change.from,to:change.to};
}
async function flushChanges(){
  if(!pending.length||writing||blocked||retryTimer||!canSync())return;
  const epoch=authEpoch,op=pending[0];
  writing=true;
  try{
    // Wait for the first server value. Transactions can otherwise start at null on a cold client.
    let target=recordWrite(op)||op;
    const commit=part=>DATA_REF.child(part.path).transaction(now=>{
      if(epoch!==authEpoch||!canSync())return;
      return mergeDelta(now,part);
    },undefined,false);
    let result=await commit(target);
    if(!result.committed&&target!==op&&epoch===authEpoch&&canSync()){
      target=op;result=await commit(op);
    }
    if(epoch!==authEpoch||!canSync()||pending[0]!==op)return;
    if(!result.committed){blocked=true;return;}
    pending.shift();persistQueue();tryCount=0;
    assignPath(roots,target.path,result.snapshot.val());
    markChanged(op.path.split('/')[0]);
  }catch(err){
    if(epoch===authEpoch&&canSync()){
      retryTimer=setTimeout(()=>{retryTimer=0;flushChanges();},Math.min(30000,1000*2**tryCount++));
    }
  }finally{
    writing=false;
    if(canSync()){updateQueueStatus();flushChanges();}
  }
}
function resolvePending(keep){
  const first=pending[0];if(!first||!blocked||writing)return;
  if(!confirm(keep?'충돌한 항목에 이 기기의 수정을 적용할까요?':'충돌한 수정 한 건을 버리고 서버 기록을 사용할까요?'))return;
  if(keep){
    const now=valueAt(roots,first.path),desired=mergeDelta(now,first,true);
    const replacement=first.changes?listDelta(first.path,now,desired,first.slot):{path:first.path,from:now,to:desired};
    pending.splice(0,1,...(replacement?[replacement]:[]));
  }else pending.shift();
  blocked=false;persistQueue();byId('syncDialog').close();
  markChanged(first.path.split('/')[0]);updateQueueStatus();flushChanges();
}
function describeConflict(){
  const op=pending[0];if(!op)return;
  const current=valueAt(roots,op.path);
  const summarize=x=>x===null||x===undefined?'없음':x.title||x.text||JSON.stringify(x).slice(0,120);
  const changes=op.changes?.map(c=>[identified(op.slot?current?.items:current).find(i=>i.id===c.id),c.to])??[[current,op.to]];
  if(op.title)changes.push([current?.title,op.title.to]);
  byId('syncDiff').textContent=op.path+'\n'+changes.map(([a,b])=>'서버  '+summarize(a)+'\n이 기기  '+summarize(b)).join('\n')+(op.order?'\n목록 순서 변경':'');
  byId('syncDialog').showModal();
}
function unsubscribeCalendar(){
  for(const [ref,handler] of liveRefs)ref.off('value',handler);
  liveRefs=[];clearTimeout(retryTimer);retryTimer=0;changedRoots.clear();
}
function markChanged(key){
  changedRoots.add(key);
  if(!canSync()||flushScheduled)return;
  flushScheduled=true;
  queueMicrotask(()=>{
    flushScheduled=false;
    if(canSync()&&changedRoots.size)applyRemote();
  });
}
function applyRemote(){
  const keys=changedRoots;changedRoots=new Set();
  const data={...roots};
  if(keys.has('buySlots')||keys.has('monthlyBuyLists')||keys.has('buys')){keys.add('buySlots');keys.add('monthlyBuyLists');}
  for(const k of keys){
    if(k!=='noteLibrary')data[k]=clone(data[k]);
  }
  for(const op of pending)if(keys.has(op.path.split('/')[0])){
    assignPath(data,op.path,mergeDelta(valueAt(data,op.path),op,true));
  }
  const reuse=(old,value)=>same(old,value)?old:value;
  const before={events,transactions,fixedExpenses,eventChecks,monthlyBudgets,categoryBudgets};
  if(keys.has('events'))events=reuse(events,identified(data.events));
  if(keys.has('todos'))todos=reuse(todos,identified(data.todos));
  if(keys.has('transactions'))transactions=reuse(transactions,identified(data.transactions));
  if(keys.has('fixedExpenses'))fixedExpenses=reuse(fixedExpenses,identified(data.fixedExpenses));
  if(keys.has('monthlyBudgets'))monthlyBudgets=reuse(monthlyBudgets,data.monthlyBudgets||{});
  if(keys.has('categoryBudgets'))categoryBudgets=reuse(categoryBudgets,data.categoryBudgets||{});
  if(keys.has('eventChecks'))eventChecks=reuse(eventChecks,data.eventChecks||{});
  if(keys.has('quickLinks'))quickLinks=data.quickLinks||{};
  if(keys.has('studySessions'))studySessions=data.studySessions||{};
  if(keys.has('buySlots')||keys.has('monthlyBuyLists')||keys.has('buys')){
    const oldMonth=monthlyBuyLists,oldSlots=buySlots;
    buySlots=normalizeBuySlots(data);
    loadMonthlySections(data);
    for(const s of [...buySlots,...Object.values(monthlyBuyLists)])s.items=identified(s.items);
    buySlots=reuse(oldSlots,buySlots);monthlyBuyLists=reuse(oldMonth,monthlyBuyLists);
    if(oldSlots!==buySlots||oldMonth!==monthlyBuyLists||keys.size>=watched.length)renderBuySlot();
  }
  if(keys.has('todos'))renderTodos();
  if(keys.has('noteLibrary')||keys.has('dateNotes')){
    dateNotes=data.dateNotes||{};receiveNoteLibrary(data);
    if(viewMode==='notes')renderNotesPanel();
    expireTrash();
  }
  const initial=keys.size>=watched.length;
  if(!initial){
    const after={events,transactions,fixedExpenses,eventChecks,monthlyBudgets,categoryBudgets};
    for(const k of Object.keys(before))if(before[k]===after[k])keys.delete(k);
  }
  const ledger=keys.has('transactions')||keys.has('fixedExpenses');
  if(ledger)invalidateLedger();
  if(ledger||keys.has('events')||keys.has('eventChecks')||keys.has('monthlyBudgets')||keys.has('categoryBudgets')){
    if(viewMode!=='notes')render();
    if(detailDate)renderDetail(detailDate);
    if(ledgerDetailDateValue)renderLedgerDetail(ledgerDetailDateValue);
  }else if(keys.has('quickLinks')||keys.has('studySessions'))renderStudy();
  lastLists=clone(currentListState());
}
function startRealtimeSync(){
  if(!isCalendarOwner())return;
  unsubscribeCalendar();syncReady=false;
  const epoch=authEpoch,waiting=new Set(watched);
  roots={};blocked=false;
  try{pending=JSON.parse(localStorage.getItem(queueKey)||'[]').filter(validOperation);}catch{pending=[];}
  setSyncStatus('syncing','연결 중…');
  for(const key of watched){
    const ref=DATA_REF.child(key);
    const handler=snapshot=>{
      if(epoch!==authEpoch||!isCalendarOwner())return;
      roots[key]=snapshot.val();waiting.delete(key);
      if(syncReady){markChanged(key);return;}
      changedRoots.add(key);
      if(waiting.size)return;
      syncReady=true;applyRemote();document.body.classList.remove('auth-locked');
      updateQueueStatus();flushChanges();checkDraft();resumeClock();
    };
    liveRefs.push([ref,handler]);
    ref.on('value',handler,()=>{if(epoch===authEpoch)lockCalendar('기록을 불러올 수 없습니다. 계정과 연결을 확인해 주세요.');});
  }
}
function manualRefresh(){
  if(!canSync())return;
  if(blocked){describeConflict();return;}
  if(pending.length){clearTimeout(retryTimer);retryTimer=0;flushChanges();updateQueueStatus();return;}
  startRealtimeSync();
}
window.addEventListener('online',()=>{clearTimeout(retryTimer);retryTimer=0;flushChanges();});
window.addEventListener('beforeunload',e=>{
  if(pending.length||hasLibraryDraft()||restoring){e.preventDefault();e.returnValue='';}
});
