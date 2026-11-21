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

const SLOT_COUNT = 10;           // 주 메모 슬롯 (4 -> 10)
const BUY_SLOT_COUNT = 20;       // Buy list 슬롯 개수
let curSlot = 0;
let curBuySlot = 0;
let slots  = Array.from({length: SLOT_COUNT}, () => ({ title: '', body: '' }));
// buySlots: 각 슬롯이 {title, items:[{text,done}]}
let buySlots = Array.from({length: BUY_SLOT_COUNT}, () => ({ title: '', items: [] }));
let events = [];
let eventChecks = {};
const eventChecksBusy = new Set();
let todos  = [];
let transactions = [];
let monthlyBudgets = {};
let categoryBudgets = {},budgetDrafts={},budgetSaving=new Set();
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
let syncTimer = null;
let isRemoteUpdate = false;

function makeBuySlots(){ return Array.from({length: BUY_SLOT_COUNT}, () => ({ title: '', items: [] })); }

// 예전 buys(단일 배열) 데이터를 슬롯 구조로 변환
function normalizeBuySlots(data){
  if (Array.isArray(data.buySlots)){
    return Array.from({length:BUY_SLOT_COUNT},(_,i)=>{const s=data.buySlots[i];return {title:s?.title||'',items:Array.isArray(s?.items)?s.items:[]};});
  }
  const bs = makeBuySlots();
  if (Array.isArray(data.buys)) bs[0].items = data.buys;  // 기존 데이터 이전
  return bs;
}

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

let legacyGoalsDeleting=false;
async function purgeRetiredMonthlyGoals(data) {
  if(!canSync()||legacyGoalsDeleting)return;
  if(!data||!Object.prototype.hasOwnProperty.call(data,'monthlyGoals')){
    document.body.dataset.legacyMonthlyGoals='deleted';return;
  }
  legacyGoalsDeleting=true;
  document.body.dataset.legacyMonthlyGoals='deleting';
  try {
    // User explicitly requested deletion of ONLY calendar/monthlyGoals.
    await DATA_REF.update({monthlyGoals:null});
    document.body.dataset.legacyMonthlyGoals='deleted';
  } catch(e) {
    document.body.dataset.legacyMonthlyGoals='failed';
    setSyncStatus('err','기존 월별 목표 삭제 실패 — 새로고침해 다시 시도해 주세요.');
  } finally {legacyGoalsDeleting=false;}
}


let retiredTrackingDeleting=false;
async function purgeRetiredTracking(data) {
  if(!canSync()||retiredTrackingDeleting)return;
  // Explicitly retired diet/goal sections only. Other records are untouched here.
  try {localStorage.removeItem('yoonho_diet_records');} catch(e) {}
  if(!data||(!Object.hasOwn(data,'dietRecords')&&!Object.hasOwn(data,'goalTracker'))) {
    document.body.dataset.retiredTracking='deleted';return;
  }
  retiredTrackingDeleting=true;
  document.body.dataset.retiredTracking='deleting';
  try {
    await DATA_REF.update({dietRecords:null,goalTracker:null});
    document.body.dataset.retiredTracking='deleted';
    setSyncStatus('ok','이전 다이어트·목표 기록 삭제 완료');
  } catch(e) {
    document.body.dataset.retiredTracking='failed';
    setSyncStatus('err','이전 다이어트·목표 기록 삭제 실패 — 새로고침해 다시 시도해 주세요.');
  } finally {retiredTrackingDeleting=false;}
}

function startRealtimeSync() {
  if(!isCalendarOwner())return;
  const epoch=authEpoch;
  syncReady=false;DATA_REF.off();
  setSyncStatus('syncing', '연결 중...');
  DATA_REF.on('value', (snapshot) => {
    if(epoch!==authEpoch||!isCalendarOwner())return;
    const data = snapshot.val();
    eventChecks = data?.eventChecks && typeof data.eventChecks==='object' ? data.eventChecks : {};
    isRemoteUpdate = true;
    if (data) {
      events = Array.isArray(data.events) ? data.events : [];
      todos  = Array.isArray(data.todos)  ? data.todos  : [];
      transactions = Array.isArray(data.transactions) ? data.transactions : [];
      monthlyBudgets = data.monthlyBudgets && typeof data.monthlyBudgets === 'object' ? data.monthlyBudgets : {};
      categoryBudgets = data.categoryBudgets && typeof data.categoryBudgets==='object' ? data.categoryBudgets : {};
      fixedExpenses = Array.isArray(data.fixedExpenses) ? data.fixedExpenses : [];

      buySlots = normalizeBuySlots(data);
      loadMonthlySections(data);
      if (curBuySlot >= BUY_SLOT_COUNT) curBuySlot = 0;
    } else {
      events = []; todos = [];
      transactions = []; monthlyBudgets = {}; categoryBudgets = {}; fixedExpenses = [];
      buySlots = makeBuySlots();
    }
    render();
    renderTodos();
    renderBuySlot();
    syncReady=true;document.body.classList.remove('auth-locked');
    if(typeof receiveDateNotes==='function')receiveDateNotes(data||{});
    if(detailDate)renderDetail(detailDate);


    render();
    setSyncStatus('ok', '실시간 동기화 중');
    isRemoteUpdate = false;
    saveLocal();
    purgeScheduleMemos(data);
    purgeRetiredMonthlyGoals(data);
    purgeRetiredTracking(data);
    if(typeof purgeRetiredDiary==='function')purgeRetiredDiary(data||{});
  }, (error) => {
    if(epoch!==authEpoch)return;
    lockCalendar('데이터 접근이 거부되었거나 연결에 실패했습니다. 본인 전용 Firebase 규칙을 확인해 주세요.');
    setSyncStatus('err', '접근 차단 — 기존 기록 보존');
  });
}

function pushToFirebase() {
  if (isRemoteUpdate || !canSync()) return;
  setSyncStatus('syncing', '저장 중...');
  const payload = {
    events,
    todos,
    transactions,
    monthlyBudgets,
    monthlyGoals: null, // Retired data: remove rather than restore from older clients.
    monthlyBuyLists,
    monthlySectionsVersion: 1,
    fixedExpenses,
    diaryRecords: null,
    diaryImports: null,
    dietRecords: null,
    goalTracker: null,
    buySlots,
    slots: null,
    quickMemo: null,
    updatedAt: Date.now(),
  };
  DATA_REF.update(payload)
    .then(() => setSyncStatus('ok', '실시간 동기화 중'))
    .catch(() => {
      setSyncStatus('err', '저장 실패 — 로컬에 임시 저장');
      saveLocal();
    });
}

function scheduleSync() {
  if (isRemoteUpdate || !canSync()) return;

  saveLocal();
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushToFirebase, 1500);
}



function manualRefresh() {
  if(!canSync())return;
  clearTimeout(syncTimer);startRealtimeSync();
}

function saveLocal() {
  if(!canSync())return;
  try {
    localStorage.setItem('yoonho_v2', JSON.stringify(events));
    localStorage.setItem('yoonho_monthly_sections', JSON.stringify({monthlyBuyLists,monthlySectionsVersion:1}));
    localStorage.setItem('yoonho_todos', JSON.stringify(todos));
    localStorage.setItem('yoonho_transactions', JSON.stringify(transactions));
    localStorage.setItem('yoonho_monthly_budgets', JSON.stringify(monthlyBudgets));
    localStorage.setItem('yoonho_fixed_expenses', JSON.stringify(fixedExpenses));

    localStorage.setItem('yoonho_buySlots', JSON.stringify(buySlots));
  } catch(e) {}
}

function loadLocal() {
  if(!canSync())return;
  try { events = JSON.parse(localStorage.getItem('yoonho_v2') || '[]'); } catch(e) {}
  try { todos  = JSON.parse(localStorage.getItem('yoonho_todos') || '[]'); } catch(e) {}
  try { transactions = JSON.parse(localStorage.getItem('yoonho_transactions') || '[]'); } catch(e) { transactions = []; }
  try { monthlyBudgets = JSON.parse(localStorage.getItem('yoonho_monthly_budgets') || '{}'); } catch(e) { monthlyBudgets = {}; }
  try { fixedExpenses = JSON.parse(localStorage.getItem('yoonho_fixed_expenses') || '[]'); } catch(e) { fixedExpenses = []; }

  try {
    const b = JSON.parse(localStorage.getItem('yoonho_buySlots'));
    if (Array.isArray(b)) buySlots = normalizeBuySlots({buySlots:b});
    else {
      const oldB = JSON.parse(localStorage.getItem('yoonho_buys') || '[]');
      buySlots = makeBuySlots();
      if (Array.isArray(oldB)) buySlots[0].items = oldB;
    }
  } catch(e) { buySlots = makeBuySlots(); }

  try { loadMonthlySections(JSON.parse(localStorage.getItem('yoonho_monthly_sections') || '{}')); } catch(e) { loadMonthlySections({}); }

  render(); renderTodos(); renderBuySlot();
}

// ── Todo ──
function renderTodos() {
  document.getElementById('todoList').innerHTML = todos.map((t,i) =>
    `<li class="todo-item">
      <input type="checkbox" ${t.done?'checked':''} onchange="toggleTodo(${i})" />
      <span class="${t.done?'done':''}" onclick="toggleTodo(${i})">${escapeHtml(t.text)}</span>
      <button class="del-todo" onclick="delTodo(${i})">&#10005;</button>
    </li>`
  ).join('');
  renderDashboard();
}
function addTodo() {
  const inp = document.getElementById('todoInput');
  const text = inp.value.trim(); if (!text) return;
  todos.push({ text, done: false });
  renderTodos(); inp.value = ''; scheduleSync();
}
function toggleTodo(i) { todos[i].done = !todos[i].done; renderTodos(); scheduleSync(); }
function delTodo(i) { todos.splice(i,1); renderTodos(); scheduleSync(); }
function todoKey(e) { if(e.key==='Enter') addTodo(); }

// 월별 목표와 구매 목록. 기존 첫 슬롯은 실제 현재 달에 한 번만 이어받는다.
function loadMonthlySections(data) {
  monthlyBuyLists=Object.fromEntries(Object.entries(data.monthlyBuyLists||{}).map(([key,list])=>[key,{title:list.title||'',items:Array.isArray(list.items)?list.items:[]}]));
  const key=todayStr().slice(0,7);
  if(!data.monthlySectionsVersion && !Object.prototype.hasOwnProperty.call(data,'monthlyBuyLists') && buySlots[0].items.length) {
    monthlyBuyLists[key]={title:buySlots[0].title,items:buySlots[0].items.map(item=>({...item}))};
  }
}
function currentBuyList() {
  if(curBuySlot!==0)return buySlots[curBuySlot];
  const key=currentMonthKey();
  if(!monthlyBuyLists[key])monthlyBuyLists[key]={title:'',items:[]};
  return monthlyBuyLists[key];
}
// ── Buy list 슬롯 ──
const BUY_CATEGORIES={tech:{icon:'💻',label:'테크'},food:{icon:'🍎',label:'음식'},medicine:{icon:'💊',label:'약품'},supplement:{icon:'🧴',label:'영양제'},cosmetics:{icon:'💄',label:'화장품'},clothing:{icon:'👕',label:'의류'},care:{icon:'🧼',label:'케어'},other:{icon:'📦',label:'그 외'}};
let buyEditor=null;
let buyFormContext='';
function showBuyForm(){
  buyFormContext=buyContext();
  document.getElementById('buyForm').hidden=false;
  document.getElementById('buyOpenButton').hidden=true;
  document.getElementById('buyOpenButton').setAttribute('aria-expanded','true');
}
function openBuyForm(){cancelBuyEdit();showBuyForm();document.getElementById('buyInput').focus();}
function buyContext(){return curBuySlot===0?'month:'+currentMonthKey():'slot:'+curBuySlot;}
function cancelBuyEdit(){
  buyEditor=null;
  for(const id of ['buyInput','buyDescription','buyPrice','buyLink'])document.getElementById(id).value='';
  document.getElementById('buyCategory').value='other';
  document.getElementById('buySaveButton').textContent='추가';
  buyFormContext='';
  document.getElementById('buyForm').hidden=true;
  document.getElementById('buyOpenButton').hidden=false;
  document.getElementById('buyOpenButton').setAttribute('aria-expanded','false');
}
function editBuy(i){
  const item=currentBuyList().items[i];if(!item)return;
  buyEditor={item,context:buyContext()};
  showBuyForm();
  document.getElementById('buyInput').value=item.text||'';
  document.getElementById('buyDescription').value=item.description||'';
  document.getElementById('buyLink').value=item.link||'';
  document.getElementById('buyCategory').value=BUY_CATEGORIES[item.category]?item.category:'other';
  document.getElementById('buyPrice').value=formatMoneyInputValue(item.price??'');
  document.getElementById('buySaveButton').textContent='수정 저장';
  document.getElementById('buyCancelEdit').hidden=false;
  document.getElementById('buyInput').focus();
}
function renderBuySlot() {
  if(buyFormContext&&buyFormContext!==buyContext())cancelBuyEdit();
  const slot = currentBuyList();
  document.getElementById('buySlotTitle').value = curBuySlot===0?'이 달의 구매 리스트':slot.title || '';
  document.getElementById('buySlotTitle').readOnly=curBuySlot===0;
  document.getElementById('buySlotTitle').title=curBuySlot===0?currentMonthKey()+' 구매 목록':'';
  document.getElementById('buySlotIndicator').textContent = `${curBuySlot+1} / ${BUY_SLOT_COUNT}`;
  document.getElementById('buySlotPrev').disabled = curBuySlot === 0;
  document.getElementById('buySlotNext').disabled = curBuySlot === BUY_SLOT_COUNT-1;
  document.getElementById('buyList').innerHTML = slot.items.map((b,i) =>
    `<li class="todo-item">
      <input type="checkbox" class="buy-accent" ${b.done?'checked':''} onchange="toggleBuy(${i})" />
      <div class="buy-item-content"><span class="${b.done?'done':''}" onclick="toggleBuy(${i})"><span role="img" aria-label="${(BUY_CATEGORIES[b.category]||BUY_CATEGORIES.other).label}">${(BUY_CATEGORIES[b.category]||BUY_CATEGORIES.other).icon}</span> ${safeEventUrl(b.link)?`<a href="${escapeHtml(safeEventUrl(b.link))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${escapeHtml(b.text)}</a>`:escapeHtml(b.text)}</span>${b.description?`<div class="buy-item-description">${escapeHtml(b.description)}</div>`:''}${b.price!==''&&b.price!=null&&Number.isFinite(Number(b.price))?`<div class="buy-item-price">${Number(b.price).toLocaleString('ko-KR')}원</div>`:''}</div>
      ${curBuySlot!==0?`<button class="buy-month-add" type="button" onclick="copyBuyToMonth(${i})" title="${currentMonthKey()} 구매 리스트에 추가" aria-label="${escapeHtml(b.text)} 이 달의 구매 리스트에 추가">＋</button>`:''}
      <button class="goal-edit" type="button" onclick="editBuy(${i})" aria-label="구매 항목 ${i+1} 수정">수정</button>
      <button class="del-todo" onclick="delBuy(${i})">&#10005;</button>
    </li>`
  ).join('');
  document.getElementById('buySlotDots').innerHTML = Array.from({length: BUY_SLOT_COUNT}, (_,i) =>
    `<div class="buy-slot-dot ${i===curBuySlot?'active':''}" onclick="goBuySlot(${i})"></div>`
  ).join('');
}
function saveBuySlotTitle() {
  if(curBuySlot===0)return;
  buySlots[curBuySlot].title = document.getElementById('buySlotTitle').value;
  scheduleSync();
}
function copyBuyToMonth(i){
  if(curBuySlot===0)return;
  const item=currentBuyList().items[i];if(!item)return;
  const status=document.getElementById('buyMonthStatus');
  if(!canSync()){status.textContent='로그인과 서버 연결을 확인해 주세요.';return;}
  const key=currentMonthKey();
  const target=monthlyBuyLists[key]||(monthlyBuyLists[key]={title:'',items:[]});
  const same=other=>['text','description','category','price','link'].every(field=>String(other[field]??'')===String(item[field]??''));
  if(target.items.some(same)){status.textContent=`${key} 구매 리스트에 이미 추가된 물품입니다.`;return;}
  target.items.push({...item,done:false});
  scheduleSync();
  status.textContent=`${item.text} · ${key} 구매 리스트에 추가했습니다.`;
}
function changeBuySlot(d) { curBuySlot = Math.max(0, Math.min(BUY_SLOT_COUNT-1, curBuySlot+d)); renderBuySlot(); }
function goBuySlot(i) { curBuySlot = i; renderBuySlot(); }
function addBuy() {
  const inp = document.getElementById('buyInput');
  const text = inp.value.trim(); if (!text) {inp.focus();return;}
  const priceInput=document.getElementById('buyPrice');
  const parsed=readMoneyInput(priceInput);if(!Number.isFinite(parsed))return;
  const price=priceInput.value===''?'':parsed;
  const category=document.getElementById('buyCategory').value;
  const rawLink=document.getElementById('buyLink').value.trim(),link=safeEventUrl(rawLink);
  if(rawLink&&!link){alert('링크는 https:// 또는 http:// 주소를 입력해 주세요.');return;}
  const fields={text,link,description:document.getElementById('buyDescription').value.trim(),category:BUY_CATEGORIES[category]?category:'other',price};
  if(buyEditor){
    if(buyEditor.context!==buyContext()||!currentBuyList().items.includes(buyEditor.item)){alert('목록이 변경되었습니다. 항목의 수정 버튼을 다시 눌러주세요.');cancelBuyEdit();return;}
    Object.assign(buyEditor.item,fields);
  }else currentBuyList().items.push({...fields,done:false});
  cancelBuyEdit();renderBuySlot();scheduleSync();
}
function toggleBuy(i) { currentBuyList().items[i].done = !currentBuyList().items[i].done; renderBuySlot(); scheduleSync(); }
function delBuy(i) { currentBuyList().items.splice(i,1); renderBuySlot(); scheduleSync(); }
function buyKey(e) { if(e.key==='Enter'&&!e.isComposing&&e.target.tagName==='INPUT'){e.preventDefault();addBuy();} }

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

function fixedOccursOn(item, dateStr) {
  if (!item?.active) return false;
  if (item.startDate && dateStr < item.startDate) return false;
  const target = parseLocalDate(dateStr);
  const lastDay = new Date(target.getFullYear(), target.getMonth()+1, 0).getDate();
  return target.getDate() === Math.min(Math.max(Number(item.day)||1,1),lastDay);
}

function getLedgerEntriesForDate(dateStr) {
  const repeated = transactions.map((tx,i)=>({...tx,_i:i,_source:'transaction'})).filter(tx=>occursOn(tx,dateStr));
  const fixed = fixedExpenses.map((item,i)=>({
    id:item.id, type:'expense', amount:item.amount, title:item.title, date:dateStr,
    category:item.category||'fixed', payment:item.payment||'card', memo:'고정비',
    repeat:'monthly', _i:i, _source:'fixed'
  })).filter((_,i)=>fixedOccursOn(fixedExpenses[i],dateStr));
  return [...repeated,...fixed];
}

function getLedgerEntriesForMonth(year, monthIndex) {
  const days = new Date(year,monthIndex+1,0).getDate();
  const entries=[];
  for(let day=1;day<=days;day++){
    const dateStr=`${year}-${String(monthIndex+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    getLedgerEntriesForDate(dateStr).forEach(entry=>entries.push({...entry,_occurrenceDate:dateStr}));
  }
  return entries;
}

function nextOccurrence(item, fromStr=todayStr(), maxDays=730) {
  const start=parseLocalDate(fromStr);
  for(let i=0;i<=maxDays;i++){
    const candidate=new Date(start);candidate.setDate(start.getDate()+i);
    const str=dateString(candidate);
    if(eventOccurrencesOn(item,str).length)return str;
  }
  return '';
}

function renderLedgerSummary() {
  const key = currentMonthKey();
  const monthTransactions = getLedgerEntriesForMonth(cur.getFullYear(),cur.getMonth());
  const income = monthTransactions.filter(t => t.type === 'income').reduce((sum,t) => sum + (Number(t.amount) || 0), 0);
  const expense = monthTransactions.filter(t => t.type === 'expense').reduce((sum,t) => sum + (Number(t.amount) || 0), 0);
  const balance = income - expense;
  const budget = Number(monthlyBudgets[key]) || 0;
  const percent = budget > 0 ? Math.round((expense / budget) * 100) : 0;
  document.getElementById('monthIncome').textContent = formatWon(income);
  document.getElementById('monthExpense').textContent = formatWon(expense);
  const balanceEl = document.getElementById('monthBalance');
  balanceEl.textContent = `${balance < 0 ? '−' : ''}${formatWon(Math.abs(balance))}`;
  balanceEl.classList.toggle('negative', balance < 0);
  const budgetInput = document.getElementById('monthlyBudgetInput');
  if (document.activeElement !== budgetInput) budgetInput.value = formatMoneyInputValue(budget || '');
  document.getElementById('budgetProgressBar').style.width = `${Math.min(percent,100)}%`;
  document.getElementById('budgetCaption').textContent = budget > 0
    ? `${percent}% 사용 · ${formatWon(Math.max(budget-expense,0))} 남음`
    : '예산을 설정해 주세요';
}

function saveMonthlyBudget() {
  const key = currentMonthKey();
  const amount = readMoneyInput(document.getElementById('monthlyBudgetInput'));
  if(!Number.isFinite(amount))return;
  if (amount) monthlyBudgets[key] = Math.round(amount);
  else delete monthlyBudgets[key];
  renderLedgerSummary();
  renderLedgerStats();
  pushToFirebase();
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

  const candidates=events.map((event,i)=>{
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

  const pinned=events.map((event,i)=>({...event,_i:i,_next:nextOccurrence(event,today)}))
    .filter(event=>event.pinned&&event._next).sort((a,b)=>a._next.localeCompare(b._next)).slice(0,6);
  const strip=document.getElementById('importantStrip');
  strip.classList.toggle('show',pinned.length>0);
  strip.innerHTML=pinned.length ? `<span class="important-label">📌 중요 일정</span>${pinned.map(event=>
    `<button class="important-item" type="button" onclick="openPinnedEvent('${event._next}')">${fmtDate(event._next)} · ${escapeHtml(event.title)}</button>`
  ).join('')}` : '';
}

function openPinnedEvent(dateStr){openDetailModal({stopPropagation(){}},dateStr);}

function renderLedgerStats() {
  const year=cur.getFullYear(),month=cur.getMonth();
  const entries=getLedgerEntriesForMonth(year,month).filter(entry=>entry.type==='expense');
  const total=entries.reduce((sum,entry)=>sum+(Number(entry.amount)||0),0);
  const previousDate=new Date(year,month-1,1);
  const previousEntries=getLedgerEntriesForMonth(previousDate.getFullYear(),previousDate.getMonth()).filter(entry=>entry.type==='expense');
  const previousTotal=previousEntries.reduce((sum,entry)=>sum+(Number(entry.amount)||0),0);
  const days=new Date(year,month+1,0).getDate();
  document.getElementById('averageDailyExpense').textContent=formatWon(total/days);
  const comparison=previousTotal?Math.round(((total-previousTotal)/previousTotal)*100):0;
  document.getElementById('previousMonthComparison').textContent=previousTotal?`${comparison>0?'+':''}${comparison}%`:'비교 없음';
  document.getElementById('monthlyExpenseCount').textContent=`${entries.length}건`;
  const totals={};entries.forEach(entry=>{totals[entry.category]=(totals[entry.category]||0)+(Number(entry.amount)||0);});
  const key=currentMonthKey(),goal=Number(monthlyBudgets[key])||0;
  const active=document.activeElement,focused=active?.closest('#categoryBars')?{id:active.id,start:active.selectionStart,end:active.selectionEnd}:null;
  const totalInput=document.getElementById('statsBudgetInput');
  if(document.activeElement!==totalInput)totalInput.value=budgetDrafts[key+'/total']??formatMoneyInputValue(goal||'');
  document.getElementById('statsBudgetSummary').textContent=budgetUsage(total,goal);
  document.getElementById('statsBudgetFill').style.width=`${goal?Math.min(total/goal*100,100):0}%`;
  const sorted=Object.keys(TRANSACTION_CATS.expense).sort((a,b)=>(totals[b]||0)-(totals[a]||0));
  document.getElementById('categoryBars').innerHTML=sorted.map(category=>{
    const amount=totals[category]||0,target=Number(categoryBudgets[key]?.[category])||0;
    const cat=TRANSACTION_CATS.expense[category]||TRANSACTION_CATS.expense.etc;
    const percent=target?amount/target*100:0,value=budgetDrafts[key+'/'+category]??formatMoneyInputValue(target||'');
    return `<div class="category-goal-row"><div class="category-goal-head"><strong>${cat.label}</strong><span>${formatWon(amount)}</span></div><div class="category-bar-track"><div class="category-bar-fill" style="width:${Math.min(percent,100)}%"></div></div><div class="category-goal-controls"><label for="categoryBudget_${category}">목표 금액</label><input id="categoryBudget_${category}" type="text" inputmode="numeric" value="${escapeHtml(value)}" placeholder="미설정" aria-label="${cat.label} 목표 금액" oninput="editBudgetDraft('${category}',this)"><span>원</span><button type="button" class="budget-save" onclick="saveStatsBudget('${category}')">저장</button></div><div class="panel-hint">${budgetUsage(amount,target)}</div></div>`;
  }).join('');
  if(focused){const input=document.getElementById(focused.id);if(input){input.focus({preventScroll:true});input.setSelectionRange(focused.start,focused.end);}}
}
function budgetUsage(amount,target){
 if(!target)return `지출 ${formatWon(amount)} · 목표 미설정`;
 const percent=Math.round(amount/target*1000)/10;
 return `목표 ${formatWon(target)} · ${percent}% 소비 · ${formatWon(Math.abs(target-amount))} ${amount>target?'초과':'남음'}`;
}
function editBudgetDraft(category,input){formatMoneyTyping(input);budgetDrafts[currentMonthKey()+'/'+category]=input.value;}
async function saveStatsBudget(category){
 const key=currentMonthKey(),path=key+'/'+category,status=document.getElementById('statsBudgetStatus');
 if(category!=='total'&&!Object.hasOwn(TRANSACTION_CATS.expense,category))return;
 if(!canSync()){status.textContent='로그인과 서버 연결을 확인해 주세요.';return;}
 if(budgetSaving.has(path))return;
 const input=document.getElementById(category==='total'?'statsBudgetInput':'categoryBudget_'+category),amount=readMoneyInput(input);
 if(!Number.isFinite(amount))return;
 const epoch=authEpoch,value=amount?Math.round(amount):null,draft=input.value;
 budgetSaving.add(path);status.textContent='저장 중…';
 try{
  await DATA_REF.child(category==='total'?'monthlyBudgets/'+key:'categoryBudgets/'+key+'/'+category).set(value);
  if(epoch!==authEpoch||!canSync())return;
  if(category==='total')monthlyBudgets[key]=value;else(categoryBudgets[key]||={})[category]=value;
  if(budgetDrafts[path]===draft)delete budgetDrafts[path];
  status.textContent=`${key} 목표 저장 완료`;
  renderLedgerSummary();renderLedgerStats();
 }catch(e){status.textContent='저장 실패 — 입력은 유지됩니다. 다시 저장해 주세요.';}
 finally{budgetSaving.delete(path);}
}

function renderFixedExpenses() {
  const list=document.getElementById('fixedExpenseList');
  list.innerHTML=fixedExpenses.length?fixedExpenses.map((item,i)=>{
    const cat=TRANSACTION_CATS.expense[item.category]||TRANSACTION_CATS.expense.fixed;
    return `<div class="fixed-item"><div class="fixed-main"><div class="fixed-title">${escapeHtml(item.title)}</div><div class="fixed-meta">매월 ${Number(item.day)||1}일 · ${cat.label} · ${PAYMENT_LABELS[item.payment]||'기타'}${item.startDate?` · ${fmtDate(item.startDate)}부터`:''}${item.active?'':' · 일시정지'}</div></div><div class="fixed-amount">−${formatWon(item.amount)}</div><div><button class="small-action" onclick="openFixedExpenseModal(${i})">수정</button> <button class="small-action" onclick="deleteFixedExpense(${i})">삭제</button></div></div>`;
  }).join(''):'<div class="panel-hint">등록된 고정비가 없어요.</div>';
}

function openFixedExpenseModal(idx) {
  editFixedExpenseIdx=idx!==undefined?idx:-1;
  const item=editFixedExpenseIdx>=0?fixedExpenses[editFixedExpenseIdx]:{};
  document.getElementById('fixedExpenseModalTitle').textContent=editFixedExpenseIdx>=0?'✏️ 고정비 수정':'🏦 고정비 추가';
  document.getElementById('fixedExpenseTitle').value=item.title||'';
  document.getElementById('fixedExpenseAmount').value=formatMoneyInputValue(item.amount||'');
  document.getElementById('fixedExpenseDay').value=item.day||1;
  document.getElementById('fixedExpenseStart').value=item.startDate||`${currentMonthKey()}-01`;
  document.getElementById('fixedExpenseCategory').value=item.category||'fixed';
  document.getElementById('fixedExpensePayment').value=item.payment||'card';
  document.getElementById('fixedExpenseActive').checked=item.active!==false;
  document.getElementById('fixedExpenseOverlay').classList.add('open');
  setTimeout(()=>document.getElementById('fixedExpenseTitle').focus(),100);
}
function closeFixedExpenseModal(){document.getElementById('fixedExpenseOverlay').classList.remove('open');editFixedExpenseIdx=-1;}
function closeFixedExpenseOutside(e){if(e.target.id==='fixedExpenseOverlay')closeFixedExpenseModal();}
function saveFixedExpense(){
  const title=document.getElementById('fixedExpenseTitle').value.trim();
  const amount=readMoneyInput(document.getElementById('fixedExpenseAmount'));
  if(!Number.isFinite(amount))return;
  const day=Math.min(31,Math.max(1,Math.round(Number(document.getElementById('fixedExpenseDay').value)||1)));
  if(!title){document.getElementById('fixedExpenseTitle').focus();return;}if(amount<=0){document.getElementById('fixedExpenseAmount').focus();return;}
  const previous=editFixedExpenseIdx>=0?fixedExpenses[editFixedExpenseIdx]:null;
  const item={id:previous?.id||`${Date.now()}_fixed`,title,amount,day,startDate:document.getElementById('fixedExpenseStart').value,category:document.getElementById('fixedExpenseCategory').value,payment:document.getElementById('fixedExpensePayment').value,active:document.getElementById('fixedExpenseActive').checked};
  if(editFixedExpenseIdx>=0)fixedExpenses[editFixedExpenseIdx]=item;else fixedExpenses.push(item);
  closeFixedExpenseModal();render();pushToFirebase();
}
function deleteFixedExpense(idx){if(!confirm('이 고정비를 삭제할까요?'))return;fixedExpenses.splice(idx,1);render();pushToFirebase();}

function setTransactionType(type, selectedCategory) {
  const safeType = type === 'income' ? 'income' : 'expense';
  document.getElementById('transactionType').value = safeType;
  document.getElementById('expenseTypeBtn').classList.toggle('active', safeType === 'expense');
  document.getElementById('incomeTypeBtn').classList.toggle('active', safeType === 'income');
  const categories = TRANSACTION_CATS[safeType];
  const select = document.getElementById('transactionCategory');
  select.innerHTML = Object.entries(categories).map(([value,cat]) =>
    `<option value="${value}">${cat.label}</option>`
  ).join('');
  if (selectedCategory && categories[selectedCategory]) select.value = selectedCategory;
  const isEdit = editTransactionIdx >= 0;
  document.getElementById('transactionModalTitle').textContent = isEdit
    ? (safeType === 'income' ? '✏️ 수입 수정' : '✏️ 지출 수정')
    : (safeType === 'income' ? '💰 수입 추가' : '💳 지출 추가');
  updateInstallmentUI();
}

function installmentParts(amount,date,months){
  if(!Number.isSafeInteger(amount)||amount<months||!Number.isInteger(months)||months<2||months>60||!/^\d{4}-\d{2}-\d{2}$/.test(date))return [];
  const [year,month,day]=date.split('-').map(Number);
  if(dateString(new Date(year,month-1,day))!==date)return [];
  const base=Math.floor(amount/months),remainder=amount%months;
  return Array.from({length:months},(_,i)=>{
    const target=new Date(year,month-1+i,1),last=new Date(target.getFullYear(),target.getMonth()+1,0).getDate();
    target.setDate(Math.min(day,last));
    return {amount:base+(i<remainder?1:0),date:dateString(target)};
  });
}
function updateInstallmentUI(){
  const input=document.getElementById('transactionInstallments');
  const expense=document.getElementById('transactionType').value==='expense';
  const existing=editTransactionIdx>=0;
  document.getElementById('installmentFields').hidden=!expense;
  input.disabled=existing||!expense;
  if(existing||!expense)input.value='1';
  const count=Number(input.value),active=expense&&!existing&&count>1;
  const repeat=document.getElementById('transactionRepeat'),end=document.getElementById('transactionRepeatEnd');
  const locked=active||!!(existing&&editTransactionSource?.installment);
  repeat.disabled=locked;end.disabled=locked;
  if(locked){repeat.value='none';end.value='';}
  const parts=active?installmentParts(Number(moneyDigits(document.getElementById('transactionAmount').value)),document.getElementById('transactionDate').value,count):[];
  document.getElementById('installmentPreview').textContent=existing
    ?'수정은 선택한 내역 1건에만 적용됩니다. 할부 분할은 새 지출 추가 시 설정하세요.'
    :parts.length?`총액을 ${count}개월로 분할 · ${parts[0].date} ~ ${parts.at(-1).date} · 첫 회 ${formatWon(parts[0].amount)}, 마지막 회 ${formatWon(parts.at(-1).amount)} (수수료 제외). 날짜가 없는 달은 말일로 등록됩니다.`
    :'총 결제금액을 입력하세요. 2~60개월 선택 시 첫 결제일부터 매달 나누어 등록하며 반복과 중복 적용되지 않습니다.';
}

function openTransactionModal(type='expense', date, idx) {
  editTransactionIdx = idx !== undefined ? idx : -1;
  const isEdit = editTransactionIdx >= 0;
  const tx = isEdit ? transactions[editTransactionIdx] : {};
  editTransactionSource=isEdit?tx:null;
  document.getElementById('transactionInstallments').value='1';
  const txType = isEdit ? tx.type : type;
  setTransactionType(txType, tx.category);
  document.getElementById('transactionAmount').value = formatMoneyInputValue(tx.amount || '');
  document.getElementById('transactionTitle').value = tx.title || '';
  document.getElementById('transactionDate').value = tx.date || date || todayStr();
  document.getElementById('transactionPayment').value = tx.payment || 'card';
  document.getElementById('transactionRepeat').value = tx.repeat || 'none';
  document.getElementById('transactionRepeatEnd').value = tx.repeatEnd || '';
  document.getElementById('transactionMemo').value = tx.memo || '';
  updateInstallmentUI();
  document.getElementById('transactionOverlay').classList.add('open');
  setTimeout(() => document.getElementById('transactionAmount').focus(), 100);
}

function closeTransactionModal() {
  document.getElementById('transactionOverlay').classList.remove('open');
  editTransactionIdx = -1;
  editTransactionSource = null;
}
function closeTransactionOutside(e) { if (e.target.id === 'transactionOverlay') closeTransactionModal(); }

function saveTransaction() {
  if(editTransactionIdx>=0&&transactions[editTransactionIdx]!==editTransactionSource){alert('다른 기기에서 내역이 변경되었습니다. 창을 닫고 다시 수정해 주세요.');return;}
  const amount = readMoneyInput(document.getElementById('transactionAmount'));
  if(!Number.isFinite(amount))return;
  const title = document.getElementById('transactionTitle').value.trim();
  const date = document.getElementById('transactionDate').value;
  if (amount <= 0) { document.getElementById('transactionAmount').focus(); return; }
  if (!title) { document.getElementById('transactionTitle').focus(); return; }
  if (!date) { document.getElementById('transactionDate').focus(); return; }
  const previous = editTransactionIdx >= 0 ? transactions[editTransactionIdx] : null;
  const monthsInput=document.getElementById('transactionInstallments');
  const months=!previous&&document.getElementById('transactionType').value==='expense'?Number(monthsInput.value):1;
  if(!Number.isInteger(months)||months<1||months>60){alert('할부 개월은 1~60 사이의 정수로 입력해 주세요.');monthsInput.focus();return;}
  const parts=months>1?installmentParts(amount,date,months):[];
  if(months>1&&!parts.length){alert('유효한 날짜와 할부 개월 수 이상의 총액을 입력해 주세요.');return;}
  const tx = {
    ...previous,
    id: previous?.id || `${Date.now()}_${Math.random().toString(36).slice(2,8)}`,
    type: document.getElementById('transactionType').value,
    amount,
    title,
    date,
    category: document.getElementById('transactionCategory').value,
    payment: document.getElementById('transactionPayment').value,
    repeat: document.getElementById('transactionRepeat').value,
    repeatEnd: document.getElementById('transactionRepeatEnd').value,
    memo: document.getElementById('transactionMemo').value.trim(),
  };
  if (editTransactionIdx >= 0) transactions[editTransactionIdx] = tx;
  else if(months>1){
    transactions.push(...parts.map((part,i)=>({...tx,...part,id:tx.id+'_'+(i+1),repeat:'none',repeatEnd:'',installment:{groupId:tx.id,total:amount,months,number:i+1}})));
  }else transactions.push(tx);
  closeTransactionModal();
  render();
  if (ledgerDetailDateValue === date) renderLedgerDetail(date);
  pushToFirebase();
}

function safeEventUrl(value){try{const url=new URL(String(value||''));return ['http:','https:'].includes(url.protocol)?url.href:'';}catch(e){return '';}}
function isSafeCalendarDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);}
function escapeHtml(value='') {
  return String(value).replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
}

function openLedgerDetailModal(e, dateStr) {

  e.stopPropagation();
  ledgerDetailDateValue = dateStr;
  const parts = dateStr.split('-');
  const d = new Date(+parts[0], +parts[1]-1, +parts[2]);
  const days = ['일','월','화','수','목','금','토'];
  document.getElementById('ledgerDetailDate').textContent = `${+parts[1]}월 ${+parts[2]}일 (${days[d.getDay()]}) 가계부`;
  renderLedgerDetail(dateStr);
  document.getElementById('ledgerDetailOverlay').classList.add('open');
}

function closeLedgerDetailModal() {
  document.getElementById('ledgerDetailOverlay').classList.remove('open');
  ledgerDetailDateValue = '';
}
function closeLedgerDetailOutside(e) { if (e.target.id === 'ledgerDetailOverlay') closeLedgerDetailModal(); }

function renderLedgerDetail(dateStr) {
  const dayTransactions = getLedgerEntriesForDate(dateStr);
  let html = '';
  if (!dayTransactions.length) html = '<div class="no-event">등록된 수입·지출이 없어요</div>';
  dayTransactions.forEach(tx => {
    const type = tx.type === 'income' ? 'income' : 'expense';
    const cat = TRANSACTION_CATS[type][tx.category] || Object.values(TRANSACTION_CATS[type])[0];
    const sign = type === 'income' ? '+' : '−';
    html += `<div class="txn-card" style="border-left-color:${cat.color}">
      <div class="txn-card-top">
        <div><div class="txn-category">${cat.label}</div><div class="txn-title">${escapeHtml(tx.title)}</div></div>
        <div class="txn-amount ${type}">${sign}${formatWon(tx.amount)}</div>
      </div>
      <div class="txn-meta">${PAYMENT_LABELS[tx.payment] || '기타'}${tx.installment?` <span class="repeat-tag">할부 ${escapeHtml(tx.installment.number)}/${escapeHtml(tx.installment.months)}회차</span>`:''}${tx.repeat&&tx.repeat!=='none'?` <span class="repeat-tag">${repeatLabel(tx.repeat)}</span>`:''}${tx._source==='fixed'?'<span class="repeat-tag">고정비</span>':''}${tx.memo ? ` · ${escapeHtml(tx.memo)}` : ''}</div>
      <div class="txn-actions">
        ${tx._source==='fixed'
          ? `<button class="txn-action-btn" onclick="editFixedFromDetail(${tx._i})">✏️ 고정비 수정</button><button class="txn-action-btn" onclick="deleteFixedFromDetail(${tx._i},'${dateStr}')">🗑 삭제</button>`
          : `<button class="txn-action-btn" onclick="editTransaction(${tx._i},'${dateStr}')">✏️ 수정</button><button class="txn-action-btn" onclick="deleteTransaction(${tx._i},'${dateStr}')">🗑 삭제</button>`}
      </div>
    </div>`;
  });
  html += `<div class="ledger-detail-actions">
    <button class="btn-expense" onclick="openTransactionFromDetail('expense','${dateStr}')">− 지출 추가</button>
    <button class="btn-income" onclick="openTransactionFromDetail('income','${dateStr}')">+ 수입 추가</button>
  </div>`;

  document.getElementById('ledgerDetailBody').innerHTML = html;
}

function editTransaction(idx, dateStr) { closeLedgerDetailModal(); openTransactionModal('expense', dateStr, idx); }
function deleteTransaction(idx, dateStr) {
  if (!confirm('이 내역을 삭제할까요?')) return;
  transactions.splice(idx,1);
  render(); renderLedgerDetail(dateStr); pushToFirebase();
}
function openTransactionFromDetail(type, dateStr) { closeLedgerDetailModal(); openTransactionModal(type, dateStr); }
function editFixedFromDetail(idx){closeLedgerDetailModal();openFixedExpenseModal(idx);}
function deleteFixedFromDetail(idx,dateStr){if(!confirm('이 고정비를 삭제할까요?'))return;fixedExpenses.splice(idx,1);render();renderLedgerDetail(dateStr);pushToFirebase();}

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
  const dl = new Date(dStr); dl.setHours(0,0,0,0);
  const diff = Math.ceil((dl-today)/86400000);
  if (diff<0) return {cls:'overdue',icon:'\u{1F6A8}',text:`마감 ${Math.abs(diff)}일 초과`};
  if (diff<=3) return {cls:'urgent',icon:'\u26A0\uFE0F',text:diff===0?'오늘 마감!':`마감 D-${diff}`};
  return {cls:'normal',icon:'\u{1F4C5}',text:`마감 ${fmtDate(dStr)} (D-${diff})`};
}
function toggleSection(id,cb) { document.getElementById(id).style.display = cb.checked?'block':'none'; }

function render() {


  const y=cur.getFullYear(), m=cur.getMonth();
  document.getElementById('monthLabel').textContent=`${y}년 ${m+1}월`;
  renderLedgerSummary();
  renderDashboard();

  renderBuySlot();
  renderLedgerStats();
  renderFixedExpenses();
  const first=new Date(y,m,1).getDay(), lastDay=new Date(y,m+1,0).getDate(), prevLast=new Date(y,m,0).getDate();
  const today=new Date(); let html='';
  for(let i=0;i<42;i++){
    let day,cls='day',dateStr;
    if(i<first){day=prevLast-first+1+i;const pm=m===0?12:m,py=m===0?y-1:y;dateStr=`${py}-${String(pm).padStart(2,'0')}-${String(day).padStart(2,'0')}`;cls+=' other-month';}
    else if(i>=first+lastDay){day=i-first-lastDay+1;const nm=m===11?1:m+2,ny=m===11?y+1:y;dateStr=`${ny}-${String(nm).padStart(2,'0')}-${String(day).padStart(2,'0')}`;cls+=' other-month';}
    else{day=i-first+1;dateStr=`${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;if(day===today.getDate()&&m===today.getMonth()&&y===today.getFullYear())cls+=' today';}
    let badges='', clickHandler='', expenseFooter='';
    if(viewMode==='notes'){
      badges=dateNoteBadge(dateStr);
      clickHandler=`selectNoteDate('${dateStr}')`;
      if(dateStr===selectedNoteDate)cls+=' note-selected';
    }else if(viewMode==='ledger'){
      const dayTx=getLedgerEntriesForDate(dateStr);
      const income=dayTx.filter(t=>t.type==='income').reduce((sum,t)=>sum+(Number(t.amount)||0),0);
      const expense=dayTx.filter(t=>t.type==='expense').reduce((sum,t)=>sum+(Number(t.amount)||0),0);
      if(income)badges+=`<div class="money-badge income" onclick="openLedgerDetailModal(event,'${dateStr}')">+${formatWon(income)}</div>`;
      if(expense)badges+=`<div class="money-badge expense" onclick="openLedgerDetailModal(event,'${dateStr}')">−${formatWon(expense)}</div>`;
      clickHandler=`openLedgerDetailModal(event,'${dateStr}')`;
    }else{
      const dayEvts=getEventsForDate(dateStr).sort((a,b)=>(a.start||'99:99').localeCompare(b.start||'99:99'));
      badges=dayEvts.map(e=>{const cat=CATS[e.cat]||CATS.etc;const dl=deadlineStatus(e.deadline);const warn=dl&&(dl.cls==='urgent'||dl.cls==='overdue')?' \u26A0':'';const t=e.start?` ${fmtTime(e.start)}`:'';const flags=`${hasEventChecklist(e)?(isEventChecked(e)?'✓ ':'☐ '):''}${e.pinned?'📌 ':''}${e.repeat&&e.repeat!=='none'?'↻ ':''}`;return `<div class="event-badge" style="background:${cat.color}" onclick="openDetailModal(event,'${dateStr}')">${flags}${escapeHtml(e.title)}${t}${warn}</div>`;}).join('');

      if(dayEvts.length)badges+=`<span class="mobile-event-marker" role="img" aria-label="일정 ${dayEvts.length}개, 날짜를 눌러 확인"></span>`;
      const dayExpense=getLedgerEntriesForDate(dateStr).filter(t=>t.type==='expense').reduce((sum,t)=>sum+(Number(t.amount)||0),0);
      if(dayExpense){cls+=' has-expense-summary';expenseFooter=`<div class="schedule-expense-summary">−${formatWon(dayExpense)}</div>`;}
      clickHandler=`openDetailModal(event,'${dateStr}')`;
    }

    html+=`<div class="${cls}" onclick="${clickHandler}"><div class="day-num">${day}</div><div class="events">${badges}</div>${expenseFooter}</div>`;
  }
  document.getElementById('daysGrid').innerHTML=html;
  if(viewMode==='notes')renderNotesPanel();
}
function changeMonth(d){cur.setDate(1);cur.setMonth(cur.getMonth()+d);render();}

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
  const obj={title,date,cat:document.getElementById('evtCat').value,memo:document.getElementById('evtMemo').value.trim(),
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
    if(editIdx>=0)events[editIdx]={...editSource,...obj};else events.push(obj);
  }
  saveLocal();render();closeAddModal();if(detailDate)renderDetail(detailDate);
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
      ${eventCheckHtml(e,dateStr)}
    </div>`;
  });
  html+=`<button class="detail-add-btn" onclick="openAddFromDetail('${dateStr}')">+ 이 날 일정 추가</button>`;


  document.getElementById('detailBody').innerHTML=html;

}

function hasEventChecklist(event){return !!event.checklist&&['weekly','monthly','yearly'].includes(event.repeat)&&/^evt_[a-f0-9_]+$/.test(event.checkId||'');}
function isEventChecked(event){return eventChecks[event.checkId]?.[event._originalDate]===true;}
function eventCheckHtml(event,date){
  if(!hasEventChecklist(event))return '';
  const done=isEventChecked(event),busy=eventChecksBusy.has(event.checkId+'/'+event._originalDate);
  return `<label class="event-completion"><input type="checkbox" ${done?'checked':''} ${busy?'disabled':''} onchange="setEventCheck('${event.checkId}','${event._originalDate}','${date}',this.checked)" /><span>${done?'수행 완료':'수행했으면 체크'}${busy?' · 저장 중…':''}</span></label>`;
}
async function setEventCheck(id,original,date,done){
  const key=id+'/'+original;
  const status=document.getElementById('eventCheckStatus');
  if(!canSync()){status.textContent='서버 연결과 로그인을 확인해 주세요.';if(detailDate)renderDetail(detailDate);return;}
  const occurrence=getEventsForDate(date).find(e=>e.checkId===id&&e._originalDate===original&&hasEventChecklist(e));
  if(!occurrence||eventChecksBusy.has(key)||!isSafeCalendarDate(original))return;
  const epoch=authEpoch;
  eventChecksBusy.add(key);status.textContent='저장 중…';if(detailDate)renderDetail(detailDate);
  try{
    // Separate subtree and original occurrence date preserve checks through moves and general event saves.
    await DATA_REF.child('eventChecks/'+key).set(!!done);
    if(epoch!==authEpoch||!canSync())return;
    (eventChecks[id]||={})[original]=!!done;
    status.textContent='서버 저장 완료';
  }catch(error){if(epoch===authEpoch)status.textContent='저장 실패 — 연결 확인 후 다시 체크해 주세요.';}
  finally{eventChecksBusy.delete(key);if(epoch===authEpoch&&canSync()){render();if(detailDate)renderDetail(detailDate);}}
}

function editEvent(idx,dateStr,originalDate=''){closeDetailModal();openAddModal(dateStr,idx,originalDate);}
function cancelOccurrence(idx,originalDate,dateStr){
  if(!confirm('이 회차만 취소할까요? 다른 날짜의 반복 일정은 유지됩니다.'))return;
  const source=events[idx];
  source.exceptions={...source.exceptions,[originalDate]:{cancelled:true}};
  saveLocal();render();renderDetail(dateStr);pushToFirebase();
}
function delEvent(idx,dateStr){if(!confirm(events[idx].repeat&&events[idx].repeat!=='none'?'모든 회차와 개별 변경 기록을 삭제할까요?':'삭제할까요?'))return;events.splice(idx,1);saveLocal();render();renderDetail(dateStr);pushToFirebase();}
function openAddFromDetail(dateStr){closeDetailModal();openAddModal(dateStr);}

document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeAddModal();closeDetailModal();closeTransactionModal();closeLedgerDetailModal();closeFixedExpenseModal();}});

initMoneyInputs(); updateThemeButton(); updateViewMode(); render(); startSecurity();
