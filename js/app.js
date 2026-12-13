const firebaseConfig = {
  apiKey: "AIzaSyA1YO9eS9g-O43Z-zgvtyajgSt9pFUIvHE",
  authDomain: "keemyoonho-calender.firebaseapp.com",
  databaseURL: "https://keemyoonho-calender-default-rtdb.firebaseio.com",
  projectId: "keemyoonho-calender",
  storageBucket: "keemyoonho-calender.firebasestorage.app",
  messagingSenderId: "375920725462",
  appId: "1:375920725462:web:14226256300504b8d86877",
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();
const DATA_REF = db.ref('calendar');

function moneyDigits(value){return String(value??'').replace(/,/g,'');}
function formatMoneyInputValue(value){const digits=moneyDigits(value);return /^\d*$/.test(digits)?digits.replace(/\B(?=(\d{3})+(?!\d))/g,','):String(value);}
function readMoneyInput(input){
  const digits=moneyDigits(input.value),amount=digits===''?0:Number(digits);
  const valid=/^\d*$/.test(digits)&&Number.isSafeInteger(amount)&&amount>=0;
  input.setCustomValidity(valid?'':'0 이상의 정수를 입력해 주세요. 너무 큰 금액은 입력할 수 없습니다.');
  if(!valid){input.reportValidity();return NaN;}return amount;
}
function formatMoneyTyping(input){
  input.setCustomValidity('');
  const raw=input.value;if(!/^[\d,]*$/.test(raw))return;
  const cursor=input.selectionStart??raw.length,count=moneyDigits(raw.slice(0,cursor)).length;
  input.value=formatMoneyInputValue(raw);
  let pos=0,seen=0;while(pos<input.value.length&&seen<count){if(/\d/.test(input.value[pos]))seen++;pos++;}
  input.setSelectionRange(pos,pos);
}
function initMoneyInputs(){
  document.querySelectorAll('[data-money]').forEach(input=>{
    input.addEventListener('input',e=>{if(!e.isComposing)formatMoneyTyping(input);});
    input.addEventListener('compositionend',()=>formatMoneyTyping(input));
    input.addEventListener('beforeinput',e=>{
      const pos=input.selectionStart;if(input.selectionEnd!==pos)return;
      if(e.inputType==='deleteContentBackward'&&pos>1&&input.value[pos-1]===','){
        e.preventDefault();input.setRangeText('',pos-2,pos,'end');input.dispatchEvent(new Event('input',{bubbles:true}));
      }else if(e.inputType==='deleteContentForward'&&input.value[pos]===','){
        e.preventDefault();input.setRangeText('',pos,pos+2,'end');input.dispatchEvent(new Event('input',{bubbles:true}));
      }
    });
  });
}

function updateThemeButton() {
  const button = document.getElementById('themeToggle');
  if (!button) return;
  const isDark = document.documentElement.dataset.theme === 'dark';
  button.innerHTML = isDark ? '&#9728;&#65039;' : '&#127769;';
  const label = isDark ? '라이트 모드로 전환' : '다크 모드로 전환';
  button.setAttribute('aria-label', label);
  button.title = label;
}

function toggleTheme() {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = nextTheme;
  localStorage.setItem('yoonho_theme', nextTheme);
  updateThemeButton();
}

const CATS = {
  school:   { label: '학교 관련', color: '#7a7a7a', bg: '#f3f3f3', border: '#7a7a7a' },
  exam:     { label: '시험 관련', color: '#6c6c6c', bg: '#f3f3f3', border: '#6c6c6c' },
  personal: { label: '개인 일정', color: '#a4a4a4', bg: '#fbfbfb', border: '#a4a4a4' },
  diet:     { label: '다이어트',   color: '#828282', bg: '#fafafa', border: '#828282' },
  anniv:    { label: '기념일',    color: '#525252', bg: '#f4f4f4', border: '#525252' },
  etc:      { label: '그 외',    color: '#a5a5a5', bg: '#fbfbfb', border: '#a5a5a5' },
};

const TRANSACTION_CATS = {
  expense: {
    food:      { label: '🍚 식비', color: '#a5a5a5' },
    transport: { label: '🚌 교통', color: '#888888' },
    shopping:  { label: '🛍️ 쇼핑', color: '#525252' },
    education: { label: '📚 교육', color: '#818181' },
    fixed:     { label: '🏠 고정비', color: '#787878' },
    health:    { label: '💊 건강', color: '#6c6c6c' },
    leisure:   { label: '🎮 여가', color: '#a4a4a4' },
    etc:       { label: '📌 기타 지출', color: '#898989' },
  },
  income: {
    salary:    { label: '💼 급여', color: '#7e7e7e' },
    allowance: { label: '💵 용돈', color: '#8c8c8c' },
    sidejob:   { label: '🧑‍💻 부수입', color: '#818181' },
    refund:    { label: '↩️ 환급', color: '#727272' },
    etcIncome: { label: '✨ 기타 수입', color: '#828282' },
  },
};

const PAYMENT_LABELS = { card: '카드', cash: '현금', transfer: '계좌이체', etc: '기타' };

const BUY_SLOT_COUNT = 20;       // Buy list 슬롯 개수
let curBuySlot = 0;
let buySlots = Array.from({length: BUY_SLOT_COUNT}, () => ({ title: '', items: [] }));
let events = [];
let eventChecks = {};
let todos  = [];
let transactions = [];
let monthlyBudgets = {};
let categoryBudgets = {};
let monthlyBuyLists = {};
let fixedExpenses = [];
let cur = new Date();
let detailDate = '';
let editIdx = -1;
let editOccurrence = '';
let editSource = null;
let editTransactionIdx = -1;
let editTransactionSource = null;
let editFixedExpenseIdx = -1;
let ledgerDetailDateValue = '';
let viewMode = ['ledger','notes'].includes(localStorage.getItem('yoonho_view_mode')) ? localStorage.getItem('yoonho_view_mode') : 'schedule';

function setSyncStatus(state, msg) {
  const dot = document.getElementById('syncDot');
  const msgEl = document.getElementById('syncMsg');
  dot.className = 'sync-dot ' + state;
  msgEl.textContent = msg;
  if (state === 'ok') {
    const now = new Date();
    document.getElementById('syncTime').textContent =
      `마지막 동기화 ${now.getHours()}:${String(now.getMinutes()).padStart(2,'0')}`;
  }
}

// ── 일정 / 가계부 모드 ──
function setViewMode(mode) {
  viewMode = ['ledger','notes'].includes(mode) ? mode : 'schedule';
  localStorage.setItem('yoonho_view_mode', viewMode);
  updateViewMode();
  render();
}

function updateViewMode() {
  const isLedger = viewMode === 'ledger', isNotes = viewMode === 'notes';
  document.body.classList.toggle('ledger-view', isLedger);
  document.body.classList.toggle('notes-view', isNotes);
  document.getElementById('notesModeBtn').classList.toggle('active', isNotes);
  document.getElementById('notesModeBtn').setAttribute('aria-selected', String(isNotes));
  document.getElementById('notesPanel').hidden = !isNotes;
  document.getElementById('scheduleModeBtn').classList.toggle('active', !isLedger && !isNotes);
  document.getElementById('ledgerModeBtn').classList.toggle('active', isLedger);
  document.getElementById('scheduleModeBtn').setAttribute('aria-selected', String(!isLedger && !isNotes));
  document.getElementById('ledgerModeBtn').setAttribute('aria-selected', String(isLedger));
  document.getElementById('scheduleLegend').style.display = isLedger || isNotes ? 'none' : 'flex';
  document.getElementById('ledgerLegend').style.display = isLedger ? 'flex' : 'none';
  document.getElementById('ledgerSummary').classList.toggle('show', isLedger);
  document.getElementById('ledgerActions').classList.toggle('show', isLedger);
  document.querySelector('.header-title').textContent = isLedger ? "💰 Keemyoonho's 가계부" : "📅 Keemyoonho's 스케줄표";
  if(isNotes)document.querySelector('.header-title').textContent = "📝 Keemyoonho's 메모";
  document.querySelector('.header-sub').textContent = isNotes ? "Keemyoonho's Personal Notes" : isLedger ? "Keemyoonho's Personal Ledger" : "Keemyoonho's Personal Schedule";
}

function formatWon(amount) {
  return `${Math.round(Number(amount) || 0).toLocaleString('ko-KR')}원`;
}

function currentMonthKey() {
  return `${cur.getFullYear()}-${String(cur.getMonth()+1).padStart(2,'0')}`;
}

function parseLocalDate(dateStr) {
  const [y,m,d] = dateStr.split('-').map(Number);
  return new Date(y,m-1,d);
}

function dateString(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
function safeEventUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)?url.href:'';}catch(e){return '';}}
function isSafeCalendarDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);}
function escapeHtml(value='') {
  return String(value).replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
}

function repeatLabel(repeat){return ({weekly:'매주',monthly:'매월',yearly:'매년'})[repeat]||'';}

// ── 캘린더 ──
function todayStr() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
}
function fmtTime(t) {
  if (!/^\d{2}:\d{2}$/.test(t||'')) return '';
  const [h,m] = t.split(':');
  const hh=+h, ampm=hh>=12?'오후':'오전', hd=hh===0?12:hh>12?hh-12:hh;
  return `${ampm} ${hd}:${m}`;
}
function fmtDate(d) {
  if (!d) return '';
  const [y,m,day] = d.split('-');
  return `${+m}월 ${+day}일`;
}
function deadlineStatus(dStr) {
  if (!dStr) return null;
  const today = new Date(); today.setHours(0,0,0,0);
  const dl = parseLocalDate(dStr); dl.setHours(0,0,0,0);
  const diff = Math.ceil((dl-today)/86400000);
  if (diff<0) return {cls:'overdue',icon:'\u{1F6A8}',text:`마감 ${Math.abs(diff)}일 초과`};
  if (diff<=3) return {cls:'urgent',icon:'\u26A0\uFE0F',text:diff===0?'오늘 마감!':`마감 D-${diff}`};
  return {cls:'normal',icon:'\u{1F4C5}',text:`마감 ${fmtDate(dStr)} (D-${diff})`};
}
function toggleSection(id,cb) { document.getElementById(id).style.display = cb.checked?'block':'none'; }

function render() {


  const y=cur.getFullYear(), m=cur.getMonth();
  document.getElementById('monthLabel').textContent=`${y}년 ${m+1}월`;
  if(viewMode==='notes'){renderNotesPanel();return;}
  renderDashboard();
  if(viewMode==='ledger'){
    renderLedgerSummary();renderLedgerStats();renderFixedExpenses();
  }else{
    renderBuySlot();renderStudy();renderSearch();
  }
  const first=new Date(y,m,1).getDay(), lastDay=new Date(y,m+1,0).getDate(), prevLast=new Date(y,m,0).getDate();
  const today=new Date(); let html='';
  for(let i=0;i<42;i++){
    let day,cls='day',dateStr;
    if(i<first){day=prevLast-first+1+i;const pm=m===0?12:m,py=m===0?y-1:y;dateStr=`${py}-${String(pm).padStart(2,'0')}-${String(day).padStart(2,'0')}`;cls+=' other-month';}
    else if(i>=first+lastDay){day=i-first-lastDay+1;const nm=m===11?1:m+2,ny=m===11?y+1:y;dateStr=`${ny}-${String(nm).padStart(2,'0')}-${String(day).padStart(2,'0')}`;cls+=' other-month';}
    else{day=i-first+1;dateStr=`${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;if(day===today.getDate()&&m===today.getMonth()&&y===today.getFullYear())cls+=' today';}
    let badges='', clickHandler='', expenseFooter='';
    if(viewMode==='ledger'){
      const dayTx=getLedgerEntriesForDate(dateStr);
      const income=dayTx.filter(t=>t.type==='income').reduce((sum,t)=>sum+(Number(t.amount)||0),0);
      const expense=dayTx.filter(t=>t.type==='expense').reduce((sum,t)=>sum+(Number(t.amount)||0),0);
      if(income)badges+=`<div class="money-badge income" onclick="openLedgerDetailModal(event,'${dateStr}')">+${cellMoney(income)}</div>`;
      if(expense)badges+=`<div class="money-badge expense" onclick="openLedgerDetailModal(event,'${dateStr}')">−${cellMoney(expense)}</div>`;
      clickHandler=`openLedgerDetailModal(event,'${dateStr}')`;
    }else{
      const dayEvts=getEventsForDate(dateStr).sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99'));
      badges=dayEvts.map(e=>{const cat=CATS[e.cat]||CATS.etc;const dl=deadlineStatus(e.deadline);const warn=dl&&(dl.cls==='urgent'||dl.cls==='overdue')?' \u26A0':'';const t=e.start?` ${fmtTime(e.start)}`:'';const flags=`${hasEventChecklist(e)?(isEventChecked(e)?'✓ ':'☐ '):''}${e.pinned?'📌 ':''}${e.repeat&&e.repeat!=='none'?'↻ ':''}`;return `<div class="event-badge" style="background:${cat.color}" onclick="openDetailModal(event,'${dateStr}')">${flags}${escapeHtml(e.title)}${t}${warn}</div>`;}).join('');

      if(dayEvts.length)badges+=`<span class="mobile-event-marker" role="img" aria-label="일정 ${dayEvts.length}개, 날짜를 눌러 확인"></span>`;
      const dayExpense=getLedgerEntriesForDate(dateStr).filter(t=>t.type==='expense').reduce((sum,t)=>sum+(Number(t.amount)||0),0);
      if(dayExpense){cls+=' has-expense-summary';expenseFooter=`<div class="schedule-expense-summary">−${cellMoney(dayExpense)}</div>`;}
      clickHandler=`openDetailModal(event,'${dateStr}')`;
    }

    html+=`<div class="${cls}" onclick="${clickHandler}"><div class="day-num">${day}</div><div class="events">${badges}</div>${expenseFooter}</div>`;
  }
  document.getElementById('daysGrid').innerHTML=html;

}
function changeMonth(d){cur.setDate(1);cur.setMonth(cur.getMonth()+d);render();}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')){closeAddModal();closeDetailModal();closeTransactionModal();closeLedgerDetailModal();closeFixedExpenseModal();}});

function goToday(){
  cur=new Date();render();
  document.querySelector('.day.today')?.scrollIntoView({block:'nearest'});
}
function cellMoney(n){
  const exact=formatWon(n);
  if(n<1000)return exact;
  const units=[[1e12,'조'],[1e8,'억'],[1e4,'만'],[1e3,'천']];
  const [scale,unit]=units.find(([s])=>n>=s);
  const compact=Number((n/scale).toFixed(n/scale<100?1:0))+unit;
  return '<span class="exact-value">'+exact+'</span><span class="small-value" aria-label="'+exact+'">'+compact+'</span>';
}
let shownDay=todayStr();
function refreshDay(){
  if(!canSync()||shownDay===todayStr())return;
  if(currentMonthKey()===shownDay.slice(0,7))cur=new Date();
  shownDay=todayStr();render();
}
setInterval(refreshDay,60000);
document.addEventListener('visibilitychange',refreshDay);
initMoneyInputs(); updateThemeButton(); updateViewMode(); render(); startSecurity();
