function occursOn(item, dateStr) {
  if (!item?.date || dateStr < item.date) return false;
  if (item.repeatEnd && dateStr > item.repeatEnd) return false;
  const repeat = item.repeat || 'none';
  if (repeat === 'none') return item.date === dateStr;
  const base = parseLocalDate(item.date), target = parseLocalDate(dateStr);
  const diffDays = Math.round((target-base)/86400000);
  if (repeat === 'weekly') return Array.isArray(item.repeatDays) && item.repeatDays.length
    ? item.repeatDays.includes(target.getDay()) : diffDays >= 0 && diffDays % 7 === 0;
  if (repeat === 'monthly') return target.getDate() === base.getDate();
  if (repeat === 'yearly') return target.getMonth() === base.getMonth() && target.getDate() === base.getDate();
  return item.date === dateStr;
}

function getEventsForDate(dateStr) {
  return events.flatMap((event,i)=>eventOccurrencesOn(event,dateStr).map(e=>({...e,_i:i})));
}

function eventOccurrencesOn(event,dateStr) {
  const exceptions=event.exceptions || {};
  const result=[];
  if(occursOn(event,dateStr) && !exceptions[dateStr]) result.push({...event,_originalDate:dateStr});
  for(const [original,change] of Object.entries(exceptions)) {
    if(isSafeCalendarDate(original) && change && !change.cancelled && change.date===dateStr && occursOn(event,original))
      result.push({...event,...change,_originalDate:original,_changed:true});
  }
  return result;
}

function updateEventRepeatUI() {
  document.getElementById('evtChecklistRow').hidden=document.getElementById('evtRepeat').value==='none';
  document.getElementById('eventRepeatOptions').hidden=!!editOccurrence;
  document.getElementById('evtWeekdays').hidden=document.getElementById('evtRepeat').value!=='weekly';
}

function eventRepeatLabel(event) {
  if(event.repeat!=='weekly') return repeatLabel(event.repeat);
  const days=event.repeatDays?.length?event.repeatDays:[parseLocalDate(event.date).getDay()];
  return '매주 '+days.map(d=>['일','월','화','수','목','금','토'][d]).join('·');
}

function nextOccurrence(item, fromStr=todayStr(), maxDays=730) {
  if(!item.repeat||item.repeat==='none')return item.date>=fromStr?item.date:'';
  if(item.repeatEnd&&item.repeatEnd<fromStr&&!item.exceptions)return '';
  const start=parseLocalDate(fromStr);
  for(let i=0;i<=maxDays;i++){
    const candidate=new Date(start);candidate.setDate(start.getDate()+i);
    const str=dateString(candidate);
    if(eventOccurrencesOn(item,str).length)return str;
  }
  return '';
}

function renderDashboard() {
  const monthExpenses=getLedgerEntriesForMonth(cur.getFullYear(),cur.getMonth()).filter(entry=>entry.type==='expense');
  document.getElementById('dashboardMonthExpense').textContent=formatWon(monthExpenses.reduce((sum,entry)=>sum+(Number(entry.amount)||0),0));
  document.getElementById('dashboardMonthExpenseSub').textContent=`${cur.getMonth()+1}월 · ${monthExpenses.length}건의 지출`;
  const today=todayStr();
  const todayEvents=getEventsForDate(today).sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99'));
  const todayExpenses=getLedgerEntriesForDate(today).filter(entry=>entry.type==='expense');
  const expenseTotal=todayExpenses.reduce((sum,entry)=>sum+(Number(entry.amount)||0),0);
  document.getElementById('todayScheduleValue').textContent=`${todayEvents.length}개`;
  document.getElementById('todayScheduleSub').textContent=todayEvents.length ? todayEvents.slice(0,2).map(event=>event.title).join(' · ') : '등록된 일정이 없어요';
  document.getElementById('todayExpenseValue').textContent=formatWon(expenseTotal);
  document.getElementById('todayExpenseSub').textContent=todayExpenses.length ? `${todayExpenses.length}건의 지출` : '지출 내역이 없어요';

  const candidates=events.filter(e=>e.dday??!!e.deadline).map((event,i)=>{
    const target=event.deadline || nextOccurrence(event,today);
    return target ? {...event,_i:i,_target:target} : null;
  }).filter(Boolean).filter(event=>event._target>=today).sort((a,b)=>a._target.localeCompare(b._target));
  const nearest=candidates[0];
  if(nearest){
    const diff=Math.round((parseLocalDate(nearest._target)-parseLocalDate(today))/86400000);
    document.getElementById('todayDdayValue').textContent=diff===0?'D-Day':`D-${diff}`;
    document.getElementById('todayDdaySub').textContent=`${nearest.title} · ${fmtDate(nearest._target)}`;
  }else{
    document.getElementById('todayDdayValue').textContent='없음';
    document.getElementById('todayDdaySub').textContent='예정된 마감이 없어요';
  }

  const pinned=events.filter(e=>e.pinned).map((event,i)=>({...event,_i:i,_next:nextOccurrence(event,today)}))
    .filter(event=>event.pinned&&event._next).sort((a,b)=>a._next.localeCompare(b._next)).slice(0,6);
  const strip=document.getElementById('importantStrip');
  strip.classList.toggle('show',pinned.length>0);
  strip.innerHTML=pinned.length ? `<span class="important-label">📌 중요 일정</span>${pinned.map(event=>
    `<button class="important-item" type="button" onclick="openPinnedEvent('${event._next}')">${fmtDate(event._next)} · ${escapeHtml(event.title)}</button>`
  ).join('')}` : '';
}

function openPinnedEvent(dateStr){openDetailModal({stopPropagation(){}},dateStr);}

function openAddModal(date,idx,originalDate=''){
  editIdx=(idx!==undefined)?idx:-1;const isEdit=editIdx>=0;
  editOccurrence=originalDate;
  editSource=isEdit?events[editIdx]:null;
  document.getElementById('modalTitle').textContent=isEdit?'\u270F\uFE0F 일정 수정':'\u{1F4DD} 일정 추가';
  const e=isEdit?(originalDate?{...editSource,date:originalDate,...editSource.exceptions?.[originalDate]}:editSource):{};
  if(originalDate) document.getElementById('modalTitle').textContent='이번 회차만 수정';
  document.getElementById('evtScopeNote').textContent=originalDate?'이 회차의 날짜·시간·내용만 변경됩니다.':isEdit&&e.repeat&&e.repeat!=='none'?'반복 일정 전체를 수정합니다. 개별 변경·취소 기록은 유지됩니다.':'';
  document.getElementById('evtTitle').value=e.title||'';document.getElementById('evtDate').value=e.date||date||todayStr();document.getElementById('evtCat').value=e.cat||'school';document.getElementById('evtMemo').value=e.memo||'';
  const ut=!!(e.start);document.getElementById('useTime').checked=ut;document.getElementById('timeFields').style.display=ut?'block':'none';document.getElementById('evtStart').value=e.start||'';document.getElementById('evtEnd').value=e.end||'';
  const ud=!!(e.deadline);document.getElementById('useDeadline').checked=ud;document.getElementById('deadlineFields').style.display=ud?'block':'none';document.getElementById('evtDeadline').value=e.deadline||'';document.getElementById('evtDeadlineMemo').value=e.deadlineMemo||'';
  const ul=!!(e.link);document.getElementById('useLink').checked=ul;document.getElementById('linkFields').style.display=ul?'block':'none';document.getElementById('evtLink').value=e.link||'';document.getElementById('evtLinkLabel').value=e.linkLabel||'';
  document.getElementById('evtRepeat').value=e.repeat||'none';document.getElementById('evtRepeatEnd').value=e.repeatEnd||'';document.getElementById('evtPinned').checked=!!e.pinned;
  byId('evtDday').checked=e.dday??!!e.deadline;
  byId('evtSubject').value=e.subject||'';
  byId('evtTask').value=e.task||'';
  byId('evtDdayRow').hidden=!!originalDate;
  document.getElementById('evtChecklist').checked=!!e.checklist;
  const selected=e.repeatDays?.length?e.repeatDays:[parseLocalDate(e.date||date||todayStr()).getDay()];
  document.querySelectorAll('#evtWeekdays input').forEach(input=>input.checked=selected.includes(Number(input.value)));
  updateEventRepeatUI();
  document.getElementById('addOverlay').classList.add('open');setTimeout(()=>document.getElementById('evtTitle').focus(),100);
}
function closeAddModal(){document.getElementById('addOverlay').classList.remove('open');editIdx=-1;editOccurrence='';editSource=null;}
function closeAddOutside(e){if(e.target.id==='addOverlay')closeAddModal();}

function saveEvent(){

  const title=document.getElementById('evtTitle').value.trim();const date=document.getElementById('evtDate').value;
  if(!title){document.getElementById('evtTitle').focus();return;}if(!date){document.getElementById('evtDate').focus();return;}
  const ut=document.getElementById('useTime').checked,ud=document.getElementById('useDeadline').checked,ul=document.getElementById('useLink').checked;
  const repeat=document.getElementById('evtRepeat').value;
  if(editIdx>=0 && events[editIdx]!==editSource){alert('다른 기기에서 일정이 갱신되었습니다. 창을 닫고 다시 수정해 주세요.');return;}
  const repeatDays=Array.from(document.querySelectorAll('#evtWeekdays input:checked'),input=>Number(input.value));
  if(!editOccurrence && repeat==='weekly' && !repeatDays.length){alert('반복할 요일을 하나 이상 선택해 주세요.');return;}
  const repeatEnd=document.getElementById('evtRepeatEnd').value;
  if(!editOccurrence && repeat!=='none' && repeatEnd && repeatEnd<date){alert('반복 종료일은 시작일 이후로 지정해 주세요.');return;}
  if(ul&&document.getElementById('evtLink').value.trim()&&!safeEventUrl(document.getElementById('evtLink').value)){alert('링크는 http:// 또는 https:// 주소만 사용할 수 있습니다.');return;}
  const obj={title,date,dday:byId('evtDday').checked,subject:byId('evtSubject').value.trim(),task:byId('evtTask').value,cat:document.getElementById('evtCat').value,memo:document.getElementById('evtMemo').value.trim(),
    start:ut?document.getElementById('evtStart').value:'',end:ut?document.getElementById('evtEnd').value:'',
    deadline:ud?document.getElementById('evtDeadline').value:'',deadlineMemo:ud?document.getElementById('evtDeadlineMemo').value.trim():'',
    link:ul?document.getElementById('evtLink').value.trim():'',linkLabel:ul?document.getElementById('evtLinkLabel').value.trim():'',
    repeat,repeatEnd:repeat==='none'?'':document.getElementById('evtRepeatEnd').value,pinned:document.getElementById('evtPinned').checked};
  if(editOccurrence){
    const {repeat:ignoredRepeat,repeatEnd:ignoredEnd,...change}=obj;
    events[editIdx]={...editSource,exceptions:{...editSource.exceptions,[editOccurrence]:change}};
  }else{
    obj.repeatDays=repeat==='weekly'?repeatDays:[];
    obj.checklist=repeat!=='none'&&document.getElementById('evtChecklist').checked;
    if(obj.checklist&&!editSource?.checkId)obj.checkId='evt_'+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16)).join('_');
    if(editIdx>=0)events[editIdx]={...editSource,...obj};else events.push({...obj,id:newId()});
  }
  render();closeAddModal();if(detailDate)renderDetail(detailDate);
  pushToFirebase();
}

function openDetailModal(e,dateStr){

  e.stopPropagation();detailDate=dateStr;
  document.getElementById('eventCheckStatus').textContent='';
  const parts=dateStr.split('-');const d=new Date(+parts[0],+parts[1]-1,+parts[2]);
  const days=['일','월','화','수','목','금','토'];
  document.getElementById('detailDate').textContent=`${+parts[1]}월 ${+parts[2]}일 (${days[d.getDay()]})`;
  renderDetail(dateStr);document.getElementById('detailOverlay').classList.add('open');
}
function closeDetailModal(){document.getElementById('detailOverlay').classList.remove('open');detailDate='';}
function closeDetailOutside(e){if(e.target.id==='detailOverlay')closeDetailModal();}

function renderDetail(dateStr){


  const dayEvts=getEventsForDate(dateStr).sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99'));
  let html='';if(!dayEvts.length)html='<div class="no-event">등록된 일정이 없어요</div>';
  dayEvts.forEach(e=>{
    const cat=CATS[e.cat]||CATS.etc;const dl=deadlineStatus(e.deadline);
    let timeHtml='';if(e.start){timeHtml=`<div class="evt-time">\u23F0 ${fmtTime(e.start)}`;if(e.end)timeHtml+=` ~ ${fmtTime(e.end)}`;timeHtml+='</div>';}
    let dlHtml='';if(dl){dlHtml=`<div class="evt-deadline ${dl.cls}">${dl.icon} ${dl.text}${e.deadlineMemo?` — ${escapeHtml(e.deadlineMemo)}`:''}</div>`;}
    let linkHtml='';const safeLink=safeEventUrl(e.link);if(safeLink){linkHtml=`<div class="evt-link">\u{1F517} <a href="${escapeHtml(safeLink)}" target="_blank" rel="noopener">${escapeHtml(e.linkLabel||safeLink)}</a></div>`;}
    html+=`<div class="evt-card" style="background:${cat.bg};border-left-color:${cat.border}">
      <div class="evt-card-top"><div><span class="cat-badge" style="background:${cat.color}">${cat.label}</span>${e.repeat&&e.repeat!=='none'?`<span class="repeat-tag">${repeatLabel(e.repeat)}</span>`:''}${e.pinned?'<span class="pin-tag">📌 중요</span>':''}</div>
      <div class="evt-actions">${e.repeat&&e.repeat!=='none'?`<button class="evt-action-btn" onclick="editEvent(${e._i},'${dateStr}','${e._originalDate}')">이번 회차 수정</button><button class="evt-action-btn" onclick="cancelOccurrence(${e._i},'${e._originalDate}','${dateStr}')">이번 회차 취소</button>`:''}<button class="evt-action-btn" onclick="editEvent(${e._i},'${dateStr}')">${e.repeat&&e.repeat!=='none'?'전체 수정':'수정'}</button><button class="evt-action-btn" onclick="delEvent(${e._i},'${dateStr}')">${e.repeat&&e.repeat!=='none'?'전체 삭제':'삭제'}</button></div></div>
      ${e.repeat&&e.repeat!=='none'?`<div class="repeat-note">${eventRepeatLabel(events[e._i])}${e._changed?' · 이번 회차 변경됨':''}</div>`:''}
      <div class="evt-title">${escapeHtml(e.title)}</div>${timeHtml}${dlHtml}${e.memo?`<div class="evt-memo">\u{1F4CC} ${escapeHtml(e.memo)}</div>`:''}${linkHtml}
      <div class="panel-hint">${[e.subject,e.task].filter(Boolean).map(x=>escapeHtml(x)).join(' · ')}</div>${eventCheckHtml(e,dateStr)}
    </div>`;
  });
  const spent=getLedgerEntriesForDate(dateStr).filter(t=>t.type==='expense').reduce((sum,t)=>sum+t.amount,0);
  if(spent)html+='<p class="line">이날 지출 <strong>'+formatWon(spent)+'</strong></p>';
  html+=`<button class="detail-add-btn" onclick="openAddFromDetail('${dateStr}')">+ 이 날 일정 추가</button>`;


  document.getElementById('detailBody').innerHTML=html;

}

function hasEventChecklist(event){return !!event.checklist&&['weekly','monthly','yearly'].includes(event.repeat)&&/^evt_[a-f0-9_]+$/.test(event.checkId||'');}
function isEventChecked(event){return eventChecks[event.checkId]?.[event._originalDate]===true;}
function eventCheckHtml(event,date){
  if(!hasEventChecklist(event))return '';
  const done=isEventChecked(event);
  return `<label class="event-completion"><input type="checkbox" ${done?'checked':''}  onchange="setEventCheck('${event.checkId}','${event._originalDate}','${date}',this.checked)" /><span>${done?'수행 완료':'수행했으면 체크'}</span></label>`;
}
function setEventCheck(id,original,date,done){
  if(!canSync()||!isSafeCalendarDate(original))return;
  const occurrence=getEventsForDate(date).find(e=>e.checkId===id&&e._originalDate===original&&hasEventChecklist(e));
  if(!occurrence)return;
  const old=eventChecks[id]?.[original]??null;
  (eventChecks[id]||={})[original]=!!done;
  changeValue('eventChecks/'+id+'/'+original,old,!!done);
  render();if(detailDate)renderDetail(detailDate);
}
function editEvent(idx,dateStr,originalDate=''){closeDetailModal();openAddModal(dateStr,idx,originalDate);}
function cancelOccurrence(idx,originalDate,dateStr){
  if(!confirm('이 회차만 취소할까요? 다른 날짜의 반복 일정은 유지됩니다.'))return;
  const source=events[idx];
  source.exceptions={...source.exceptions,[originalDate]:{cancelled:true}};
  render();renderDetail(dateStr);pushToFirebase();
}
function delEvent(idx,dateStr){if(!confirm(events[idx].repeat&&events[idx].repeat!=='none'?'모든 회차와 개별 변경 기록을 삭제할까요?':'삭제할까요?'))return;events.splice(idx,1);render();renderDetail(dateStr);pushToFirebase();}
function openAddFromDetail(dateStr){closeDetailModal();openAddModal(dateStr);}
