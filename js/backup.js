let restoring=false;
const backupRoots=[...watched,'noteImages'];
const backupData=source=>Object.fromEntries(backupRoots.filter(k=>source?.[k]!=null).map(k=>[k,source[k]]));
async function checksum(data){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function assertBackup(ok){if(!ok)throw Error('백업 형식 또는 데이터가 올바르지 않습니다.');}
function validateBackup(data){
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  const map=x=>object(x)||Array.isArray(x);
  const rows=x=>Array.isArray(x)&&x.every(object);
  const date=x=>isSafeCalendarDate(x)&&dateString(parseLocalDate(x))===x;
  const string=x=>typeof x==='string';
  const money=x=>Number.isSafeInteger(x)&&x>=0;
  assertBackup(object(data)&&Object.keys(data).length&&Object.keys(data).every(k=>backupRoots.includes(k)));
  function walk(x,level){
    if(!map(x))return;
    assertBackup(level<30);
    for(const [k,v] of Object.entries(x)){
      assertBackup(/^[A-Za-z0-9_-]+$/.test(k)&&!['__proto__','prototype','constructor'].includes(k));
      walk(v,level+1);
    }
  }
  walk(data,0);
  for(const key of collections)assertBackup(!data[key]||rows(data[key]));
  for(const e of data.events||[]){
    assertBackup(string(e.title)&&date(e.date)&&Object.hasOwn(CATS,e.cat||'etc'));
    if(e.repeatDays)assertBackup(Array.isArray(e.repeatDays)&&e.repeatDays.every(n=>Number.isInteger(n)&&n>=0&&n<=6));
    for(const [k,v] of Object.entries(e.exceptions||{}))assertBackup(date(k)&&(v.cancelled||date(v.date)));
  }
  for(const t of data.transactions||[])assertBackup(string(t.title)&&date(t.date)&&money(t.amount)&&['expense','income'].includes(t.type));
  for(const f of data.fixedExpenses||[])assertBackup(string(f.title)&&money(f.amount)&&(!f.startDate||date(f.startDate)));
  for(const t of data.todos||[])assertBackup(string(t.text));
  for(const key of ['buySlots','monthlyBuyLists']){
    for(const s of Object.values(data[key]||{}))if(s)assertBackup(object(s)&&(!s.items||rows(s.items)));
  }
  for(const [k,n] of Object.entries(data.monthlyBudgets||{}))assertBackup(/^\d{4}-\d{2}$/.test(k)&&money(n));
  for(const cats of Object.values(data.categoryBudgets||{}))assertBackup(object(cats)&&Object.values(cats).every(money));
  for(const n of Object.values(data.noteLibrary?.notes||{}))assertBackup(object(n)&&(!n.html||string(n.html))&&(!n.deletedAt||Number.isSafeInteger(n.deletedAt)));
  for(const s of Object.values(data.studySessions||{}))assertBackup(string(s.subject)&&date(s.date)&&money(s.seconds));
  for(const l of Object.values(data.quickLinks||{}))assertBackup(string(l.name)&&!!safeEventUrl(l.url));
  return data;
}
async function makeBackup(data){
  return {format:'kyh-calendar-v1',created:new Date().toISOString(),checksum:await checksum(data),data};
}
async function parseBackup(text){
  const backup=JSON.parse(text);
  assertBackup(backup?.format==='kyh-calendar-v1'&&backup.data&&backup.checksum===await checksum(backup.data));
  return validateBackup(backup.data);
}
async function downloadBackup(data,label){
  const payload=await makeBackup(data);
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=`KYH-${label}-${payload.created.replace(/\D/g,'').slice(0,14)}.json`;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function manageBackup(file){
  const status=byId('backupStatus');
  if(restoring)return;
  if(!canSync()||pending.length||hasLibraryDraft()||expiring.size){
    status.textContent='동기화와 메모 저장을 마친 뒤 다시 시도해 주세요.';return;
  }
  const hold=()=>{};
  const epoch=authEpoch;restoring=true;byId('backupActions').disabled=true;
  const ready=()=>canSync()&&epoch===authEpoch&&!pending.length&&!hasLibraryDraft();
  try{
    status.textContent='기록 확인 중…';
    const incoming=file?await parseBackup(await file.text()):null;
    // Keep a complete root snapshot in the RTDB cache while the restore transaction runs.
    if(file)DATA_REF.on('value',hold);
    const current=backupData((await DATA_REF.once('value')).val());
    if(!ready())throw Error('연결 상태나 기록이 변경되었습니다.');
    if(!file){
      if(!Object.keys(current).length)throw Error('내보낼 기록이 없습니다.');
      await downloadBackup(current,'backup');status.textContent='백업 파일을 만들었습니다.';return;
    }
    if(same(current,incoming)){status.textContent='현재 기록과 동일합니다.';return;}
    const summary=`일정 ${incoming.events?.length||0}개 · 거래 ${incoming.transactions?.length||0}개 · 메모 ${Object.values(incoming.noteLibrary?.notes||{}).filter(n=>!n.deleted).length}개`;
    if(!confirm(summary+'\n모든 기기의 동기화 기록을 이 백업으로 교체합니다. 진행할까요?')){status.textContent='복원을 취소했습니다.';return;}
    if(Object.keys(current).length){
      await downloadBackup(current,'before-restore');
      if(!confirm('현재 기록을 별도 파일로 내보냈습니다. 파일이 저장되었는지 확인한 후 복원을 확정해 주세요.')){status.textContent='복원을 취소했습니다.';return;}
    }
    const result=await DATA_REF.transaction(now=>{
      if(!ready()||!same(backupData(now),current))return;
      const copy={...now};
      for(const k of backupRoots)delete copy[k];
      return {...copy,...incoming};
    },undefined,false);
    if(!result.committed)throw Error('다른 기기에서 기록이 변경되어 복원을 중단했습니다.');
    status.textContent='복원 완료 · '+summary;
  }catch(error){
    status.textContent=/^[가-힣]/.test(error.message)?error.message:'요청을 완료하지 못했습니다. 백업 파일이나 연결을 확인해 주세요.';
  }finally{
    if(file)DATA_REF.off('value',hold);
    restoring=false;byId('backupActions').disabled=false;byId('backupFile').value='';
  }
}
