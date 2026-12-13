let studySessions={},quickLinks={},clock=null;
function toggleTools(id){
  const panel=byId(id),show=panel.hidden;
  document.querySelectorAll('.tool-panel').forEach(el=>{el.hidden=true;});
  document.querySelectorAll('[aria-controls].tool-toggle').forEach(el=>el.setAttribute('aria-expanded',String(show&&el.getAttribute('aria-controls')===id)));
  panel.hidden=!show;
  if(show){
    renderStudy();renderSearch();
    if(id==='searchPanel')byId('searchTerm').focus();
  }
}
function visitDay(date){
  if(!isSafeCalendarDate(date))return;
  cur=parseLocalDate(date);render();openPinnedEvent(date);
}
function dayButton(date,title,hint){
  return `<button class="line day-link" onclick="visitDay('${date}')"><strong>${escapeHtml(title)}</strong><span>${escapeHtml(hint)} · ${date}</span></button>`;
}
function renderSearch(){
  if(byId('searchPanel').hidden)return;
  const q=byId('searchTerm').value.trim().toLowerCase(),found=[];
  for(const event of events){
    const matches=e=>[e.title,e.subject,e.task,e.memo].join(' ').toLowerCase().includes(q);
    if(matches(event)){
      const start=nextOccurrence(event,event.date);
      if(start)found.push([start,event.title,eventRepeatLabel(event)||'일정']);
    }
    for(const [date,change] of Object.entries(event.exceptions||{})){
      if(!change.cancelled&&matches(change)&&occursOn(event,date))found.push([change.date,change.title,'변경된 회차']);
    }
  }
  byId('searchResults').innerHTML=q?found.sort((a,b)=>b[0].localeCompare(a[0])).map(row=>dayButton(...row)).join('')||'검색 결과가 없습니다.':'제목, 과목, 메모로 지난 일정도 검색할 수 있어요.';
}
function addSchoolEvent(){
  openAddModal(currentMonthKey()===todayStr().slice(0,7)?todayStr():currentMonthKey()+'-01');
  byId('evtTask').value='과제';byId('evtDday').checked=true;
  byId('evtSubject').value=byId('subjectFilter').value;
}
function renderStudy(){
  if(viewMode!=='schedule')return;
  const today=todayStr(),key=currentMonthKey();
  const subjects=[...new Set([...events.map(e=>e.subject),...Object.values(studySessions).map(s=>s.subject)].filter(Boolean))].sort();
  byId('subjects').innerHTML=subjects.map(s=>`<option value="${escapeHtml(s)}"></option>`).join('');
  if(!byId('studyPanel').hidden){
    const filter=byId('subjectFilter'),subject=subjects.includes(filter.value)?filter.value:'';
    filter.innerHTML='<option value="">전체 과목</option>'+subjects.map(s=>`<option>${escapeHtml(s)}</option>`).join('');
    filter.value=subject;
    const tasks=events.filter(e=>(e.subject||e.task||['exam','school'].includes(e.cat))&&(!subject||subject===e.subject))
      .map(e=>({e,date:nextOccurrence(e,today)}))
      .filter(({e,date})=>date||e.deadline>=today)
      .sort((a,b)=>(a.e.deadline||a.date).localeCompare(b.e.deadline||b.date));
    byId('studyTasks').innerHTML=tasks.map(({e,date})=>
      dayButton(date||e.date,[e.subject,e.title].filter(Boolean).join(' · '),[e.task,e.deadline?'마감 '+e.deadline:'일정'].filter(Boolean).join(' · '))).join('')||'앞으로 예정된 학업 일정이 없습니다.';
    const totals=new Map();
    for(const s of Object.values(studySessions)){
      if(s.date.startsWith(key)&&(!subject||subject===s.subject))totals.set(s.subject,(totals.get(s.subject)||0)+s.seconds);
    }
    byId('studyTotals').innerHTML=[...totals].map(([name,n])=>`<div class="line"><span>${escapeHtml(name)}</span><b>${duration(n)}</b></div>`).join('')||'아직 집중 기록이 없습니다.';
    byId('studyMonth').textContent=key.replace('-','년 ')+'월 과목별 집중 시간';
  }
  if(!byId('ratePanel').hidden){
    const rates=new Map();
    for(let d=1;d<=new Date(cur.getFullYear(),cur.getMonth()+1,0).getDate();d++){
      const date=key+'-'+String(d).padStart(2,'0');if(date>today)break;
      for(const e of getEventsForDate(date).filter(hasEventChecklist)){
        const r=rates.get(e.checkId)||{title:e.title,done:0,count:0};
        r.count++;if(isEventChecked(e))r.done++;rates.set(e.checkId,r);
      }
    }
    byId('rateRows').innerHTML=[...rates.values()].map(r=>`<div class="line"><span>${escapeHtml(r.title)}</span><b>${r.done} / ${r.count}회 · ${Math.round(100*r.done/r.count)}%</b></div>`).join('')||'선택한 달에 수행 체크를 사용하는 지난 일정이 없습니다.';
  }
  byId('linkList').innerHTML=Object.entries(quickLinks).filter(([id,l])=>safeNoteKey(id)&&safeEventUrl(l.url)).map(([id,l])=>
    `<div class="quick-link"><a href="${escapeHtml(safeEventUrl(l.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.name)} ↗</a><button onclick="removeQuickLink('${id}')" aria-label="${escapeHtml(l.name)} 삭제">×</button></div>`).join('');
}
function addQuickLink(){
  const name=byId('linkName').value.trim(),url=safeEventUrl(byId('linkUrl').value.trim());
  if(!name||!url)return alert('이름과 http 또는 https 주소를 입력해 주세요.');
  const id=newId();quickLinks[id]={name,url};
  changeValue('quickLinks/'+id,null,quickLinks[id]);byId('linkName').value=byId('linkUrl').value='';renderStudy();
}
function removeQuickLink(id){
  if(!confirm('이 링크를 삭제할까요?'))return;
  changeValue('quickLinks/'+id,quickLinks[id],null);delete quickLinks[id];renderStudy();
}
function duration(n){return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');}
function elapsed(){return clock?Math.max(0,Math.floor((clock.ms+(clock.start?Date.now()-clock.start:0))/1000)):0;}
function tickClock(){byId('clockTime').textContent=duration(elapsed());}
function resumeClock(){
  try{clock=JSON.parse(localStorage.getItem('kyh_clock')||'null');}catch{clock=null;}
  updateClock();
}
function updateClock(){
  if(clock)byId('clockSubject').value=clock.subject;
  byId('clockSubject').disabled=!!clock;
  byId('clockToggle').textContent=clock?.start?'일시정지':clock?'계속':'시작';
  byId('clockFinish').disabled=!clock;
  byId('clockBadge').textContent=clock?' · 집중 중':'';
  tickClock();
  try{localStorage.setItem('kyh_clock',JSON.stringify(clock));}catch{}
}
function toggleClock(){
  if(!clock){
    const subject=byId('clockSubject').value.trim();
    if(!subject)return byId('clockSubject').focus();
    clock={id:newId(),subject,date:todayStr(),start:Date.now(),ms:0};
  }else if(clock.start){clock.ms+=Date.now()-clock.start;clock.start=0;}
  else clock.start=Date.now();
  updateClock();
}
function finishClock(){
  if(!clock||!canSync())return;
  const {id,subject,date}=clock,seconds=elapsed();
  if(seconds){
    studySessions[id]={subject,date,seconds};
    changeValue('studySessions/'+id,null,studySessions[id]);
  }
  clock=null;updateClock();renderStudy();
}
setInterval(()=>{if(clock?.start)tickClock();},1000);
