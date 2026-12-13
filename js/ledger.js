function fixedOccursOn(item, dateStr) {
  if (!item?.active || (item.endDate && dateStr>item.endDate) || item.skipped?.[dateStr]) return false;
  if (item.startDate && dateStr < item.startDate) return false;
  const target = parseLocalDate(dateStr);
  const lastDay = new Date(target.getFullYear(), target.getMonth()+1, 0).getDate();
  return target.getDate() === Math.min(Math.max(Number(item.day)||1,1),lastDay);
}

const dayCache=new Map(),monthCache=new Map();
function invalidateLedger(){dayCache.clear();monthCache.clear();}
function getLedgerEntriesForDate(dateStr) {
  if(dayCache.has(dateStr))return dayCache.get(dateStr);
  const repeated = transactions.map((tx,i)=>({...tx,_i:i,_source:'transaction'})).filter(tx=>occursOn(tx,dateStr)&&!tx.skipped?.[dateStr]);
  const fixed = fixedExpenses.map((item,i)=>({
    id:item.id, type:'expense', amount:item.amount, title:item.title, date:dateStr,
    category:item.category||'fixed', payment:item.payment||'card', memo:'고정비',
    repeat:'monthly', _i:i, _source:'fixed'
  })).filter((_,i)=>fixedOccursOn(fixedExpenses[i],dateStr));
  const rows=[...repeated,...fixed];
  if(dayCache.size>500)dayCache.clear();
  dayCache.set(dateStr,rows);
  return rows;
}

function getLedgerEntriesForMonth(year, monthIndex) {
  const base=new Date(year,monthIndex,1);
  year=base.getFullYear();monthIndex=base.getMonth();
  const cacheKey=year+"/"+monthIndex;
  if(monthCache.has(cacheKey))return monthCache.get(cacheKey);
  const days = new Date(year,monthIndex+1,0).getDate();
  const entries=[];
  for(let day=1;day<=days;day++){
    const dateStr=`${year}-${String(monthIndex+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    getLedgerEntriesForDate(dateStr).forEach(entry=>entries.push({...entry,_occurrenceDate:dateStr}));
  }
  if(monthCache.size>15)monthCache.clear();
  monthCache.set(cacheKey,entries);
  return entries;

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
  byId('budgetDisplay').textContent=budget?formatWon(budget):'목표 설정';
  document.getElementById('budgetProgressBar').style.width = `${Math.min(percent,100)}%`;
  document.getElementById('budgetCaption').textContent = budget > 0
    ? `${percent}% 사용 · ${formatWon(Math.abs(budget-expense))} ${expense>budget?"초과":"남음"}`
    : '예산을 설정해 주세요';
}

function renderFixedExpenses() {
  const list=document.getElementById('fixedExpenseList');
  list.innerHTML=fixedExpenses.length?fixedExpenses.map((item,i)=>{
    const cat=TRANSACTION_CATS.expense[item.category]||TRANSACTION_CATS.expense.fixed;
    return `<div class="fixed-item"><div class="fixed-main"><div class="fixed-title">${escapeHtml(item.title)}</div><div class="fixed-meta">매월 ${Number(item.day)||1}일 · ${cat.label} · ${PAYMENT_LABELS[item.payment]||'기타'}${item.startDate?` · ${fmtDate(item.startDate)}부터`:''}${item.endDate?' · '+escapeHtml(item.endDate)+'까지':''}${item.active?'':' · 일시정지'}</div></div><div class="fixed-amount">−${formatWon(item.amount)}</div><div><button class="small-action" onclick="editFixedExpense(${i})">수정</button> <button class="small-action" onclick="deleteFixedExpense(${i})">삭제</button></div></div>`;
  }).join(''):'<div class="panel-hint">등록된 고정비가 없어요.</div>';
}

let fixedSource=null,editingSeries=null;
function openFixedExpenseModal(idx,scope=null) {
  editingSeries=scope;
  editFixedExpenseIdx=idx!==undefined?idx:-1;
  const item=editFixedExpenseIdx>=0?fixedExpenses[editFixedExpenseIdx]:{};
  fixedSource=item;
  document.getElementById('fixedExpenseModalTitle').textContent=editFixedExpenseIdx>=0?'✏️ 고정비 수정':'🏦 고정비 추가';
  document.getElementById('fixedExpenseTitle').value=item.title||'';
  document.getElementById('fixedExpenseAmount').value=formatMoneyInputValue(item.amount||'');
  document.getElementById('fixedExpenseDay').value=item.day||1;
  document.getElementById('fixedExpenseStart').value=scope?.date||item.startDate||`${currentMonthKey()}-01`;
  document.getElementById('fixedExpenseCategory').value=item.category||'fixed';
  document.getElementById('fixedExpensePayment').value=item.payment||'card';
  document.getElementById('fixedExpenseActive').checked=item.active!==false;
  document.getElementById('fixedExpenseOverlay').classList.add('open');
  setTimeout(()=>document.getElementById('fixedExpenseTitle').focus(),100);
}
function closeFixedExpenseModal(){document.getElementById('fixedExpenseOverlay').classList.remove('open');editFixedExpenseIdx=-1;}
function closeFixedExpenseOutside(e){if(e.target.id==='fixedExpenseOverlay')closeFixedExpenseModal();}
function saveFixedExpense(){
  if(editFixedExpenseIdx>=0&&fixedSource!==fixedExpenses[editFixedExpenseIdx])return alert('고정비가 변경되었습니다. 다시 열어주세요.');
  const title=document.getElementById('fixedExpenseTitle').value.trim();
  const amount=readMoneyInput(document.getElementById('fixedExpenseAmount'));
  if(!Number.isFinite(amount))return;
  const day=Math.min(31,Math.max(1,Math.round(Number(document.getElementById('fixedExpenseDay').value)||1)));
  if(!title){document.getElementById('fixedExpenseTitle').focus();return;}if(amount<=0){document.getElementById('fixedExpenseAmount').focus();return;}
  const previous=editFixedExpenseIdx>=0?fixedExpenses[editFixedExpenseIdx]:null;
  const item={...previous,id:previous?.id||newId(),title,amount,day,startDate:document.getElementById('fixedExpenseStart').value,category:document.getElementById('fixedExpenseCategory').value,payment:document.getElementById('fixedExpensePayment').value,active:document.getElementById('fixedExpenseActive').checked};
  if(editingSeries){
    if(!item.startDate||item.startDate<editingSeries.date)return alert('선택한 회차 이후의 시작일을 입력해 주세요.');
    splitSeries(editingSeries,'future');item.id=newId();fixedExpenses.push(item);
  }else if(editFixedExpenseIdx>=0)fixedExpenses[editFixedExpenseIdx]=item;else fixedExpenses.push(item);
  closeFixedExpenseModal();ledgerChanged();
}
function editFixedExpense(idx){manageFixedExpense(idx,false);}
function deleteFixedExpense(idx){manageFixedExpense(idx,true);}
function manageFixedExpense(idx,remove){
  const item=fixedExpenses[idx],month=parseLocalDate(currentMonthKey()+'-01');
  month.setDate(Math.min(item.day,new Date(cur.getFullYear(),cur.getMonth()+1,0).getDate()));
  const date=dateString(month);
  if(fixedOccursOn(item,date))chooseSeries('fixed',idx,date,remove);
  else if(!remove)openFixedExpenseModal(idx);
  else if(confirm('이 고정비의 과거 및 향후 내역을 모두 삭제할까요?')){fixedExpenses.splice(idx,1);ledgerChanged();}
}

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
  input.disabled=existing||!expense||!!editingSeries;
  if(existing||!expense||editingSeries)input.value='1';
  const count=Number(input.value),active=expense&&!existing&&count>1;
  const repeat=document.getElementById('transactionRepeat'),end=document.getElementById('transactionRepeatEnd');
  const locked=editingSeries?.mode==="one"||active||!!(existing&&editTransactionSource?.installment);
  repeat.disabled=locked;end.disabled=locked;
  if(locked){repeat.value='none';end.value='';}
  const parts=active?installmentParts(Number(moneyDigits(document.getElementById('transactionAmount').value)),document.getElementById('transactionDate').value,count):[];
  document.getElementById('installmentPreview').textContent=existing
    ?'수정은 선택한 내역 1건에만 적용됩니다. 할부 분할은 새 지출 추가 시 설정하세요.'
    :parts.length?`총액을 ${count}개월로 분할 · ${parts[0].date} ~ ${parts.at(-1).date} · 첫 회 ${formatWon(parts[0].amount)}, 마지막 회 ${formatWon(parts.at(-1).amount)} (수수료 제외). 날짜가 없는 달은 말일로 등록됩니다.`
    :'총 결제금액을 입력하세요. 2~60개월 선택 시 첫 결제일부터 매달 나누어 등록하며 반복과 중복 적용되지 않습니다.';
}

function openTransactionModal(type='expense', date, idx,scope=null) {
  editingSeries=scope;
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
  if(scope){
    const source=scope.source;
    setTransactionType(source.type||'expense',source.category);
    byId('transactionModalTitle').textContent=scope.mode==='one'?'이번 회차 수정':'이 회차부터 수정';
    byId('transactionAmount').value=formatMoneyInputValue(source.amount);
    byId('transactionTitle').value=source.title;
    byId('transactionPayment').value=source.payment||'card';
    byId('transactionMemo').value=source.memo||'';
    if(scope.mode==='future'){byId('transactionRepeat').value=source.repeat;byId('transactionRepeatEnd').value=source.repeatEnd||'';}
  }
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
  if(editingSeries&&((editingSeries.kind==='fixed'?fixedExpenses:transactions)!==editingSeries.list||editingSeries.list[editingSeries.idx]!==editingSeries.source))return alert('내역이 변경되었습니다. 다시 열어주세요.');
  if(editingSeries?.mode==='future'&&date<editingSeries.date)return alert('선택한 회차 이후의 날짜를 입력해 주세요.');
  const previous = editTransactionIdx >= 0 ? transactions[editTransactionIdx] : null;
  const monthsInput=document.getElementById('transactionInstallments');
  const months=!previous&&document.getElementById('transactionType').value==='expense'?Number(monthsInput.value):1;
  if(!Number.isInteger(months)||months<1||months>60){alert('할부 개월은 1~60 사이의 정수로 입력해 주세요.');monthsInput.focus();return;}
  const parts=months>1?installmentParts(amount,date,months):[];
  if(months>1&&!parts.length){alert('유효한 날짜와 할부 개월 수 이상의 총액을 입력해 주세요.');return;}
  const tx = {
    ...previous,
    id: previous?.id || newId(),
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
  if(tx.repeat!=='none'&&tx.repeatEnd&&tx.repeatEnd<date)return alert('반복 종료일을 확인해 주세요.');
  if(editingSeries){
    if(editingSeries.mode==='future'&&editingSeries.source.skipped)tx.skipped=editingSeries.source.skipped;
    splitSeries(editingSeries,editingSeries.mode);
  }
  if (editTransactionIdx >= 0) transactions[editTransactionIdx] = tx;
  else if(months>1){
    transactions.push(...parts.map((part,i)=>({...tx,...part,id:tx.id+'_'+(i+1),repeat:'none',repeatEnd:'',installment:{groupId:tx.id,total:amount,months,number:i+1}})));
  }else transactions.push(tx);
  closeTransactionModal();ledgerChanged();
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
          ? `<button class="txn-action-btn" onclick="chooseSeries('fixed',${tx._i},'${dateStr}',false)">✏️ 고정비 수정</button><button class="txn-action-btn" onclick="chooseSeries('fixed',${tx._i},'${dateStr}',true)">🗑 삭제</button>`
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

function openTransactionFromDetail(type, dateStr) { closeLedgerDetailModal(); openTransactionModal(type, dateStr); }

function ledgerChanged(){
  invalidateLedger();pushToFirebase();render();
  if(ledgerDetailDateValue)renderLedgerDetail(ledgerDetailDateValue);
}
function deleteTransaction(idx,date){chooseSeries('transaction',idx,date,true);}
function editTransaction(idx,date){chooseSeries('transaction',idx,date,false);}
let seriesChoice;
function chooseSeries(kind,idx,date,remove){
  const list=kind==='fixed'?fixedExpenses:transactions,source=list[idx];
  if(!source)return;
  seriesChoice={kind,list,idx,date,remove,source};
  if(kind!=='fixed'&&(!source.repeat||source.repeat==='none'))return actOnSeries('all');
  byId('seriesTitle').textContent=(remove?'삭제':'수정')+'할 범위';
  byId('seriesItem').textContent=source.title+' · '+date;
  byId('seriesDialog').showModal();
}
function splitSeries({kind,list,idx,date,source},mode){
  if(mode==='one')list[idx]={...source,skipped:{...source.skipped,[date]:true}};
  else if(mode==='future'&&date>(source.startDate||source.date||'')){
    const end=parseLocalDate(date);end.setDate(end.getDate()-1);
    list[idx]={...source,[kind==='fixed'?'endDate':'repeatEnd']:dateString(end)};
  }else list.splice(idx,1);
}
function actOnSeries(mode){
  byId('seriesDialog').close();
  const {kind,list,idx,date,remove,source}=seriesChoice;
  if(list!==(kind==='fixed'?fixedExpenses:transactions)||list[idx]!==source)return alert('내역이 변경되었습니다. 다시 선택해 주세요.');
  if(remove){
    if(mode==='all'&&!confirm(source.repeat&&source.repeat!=='none'||kind==='fixed'?'과거 내역을 포함한 모든 회차를 삭제할까요?':'이 내역을 삭제할까요?'))return;
    splitSeries(seriesChoice,mode);ledgerChanged();return;
  }
  closeLedgerDetailModal();
  const scope=mode==='all'?null:{...seriesChoice,mode};
  if(kind==='fixed'&&mode!=='one')openFixedExpenseModal(idx,scope);
  else openTransactionModal(source.type||'expense',date,scope?undefined:idx,scope);
}
function monthExpense(year,month){
  const rows=getLedgerEntriesForMonth(year,month).filter(e=>e.type==='expense');
  const total=rows.reduce((sum,t)=>sum+Number(t.amount),0);
  return {rows,total};
}
function budgetRow(label,spent,target,total){
  const pct=target?spent/target*100:total?spent/total*100:0;
  const unit=target?'사용':'비중';
  return `<div class="usage-row"><span>${label}</span><span>${formatWon(spent)}${target?' / '+formatWon(target):''}</span>
    <strong>${Math.round(pct*10)/10}% ${unit}</strong>
    <div class="category-bar-track"><div class="category-bar-fill" style="width:${Math.min(100,pct)}%"></div></div>
    ${target?`<small>${formatWon(Math.abs(target-spent))} ${spent>target?'초과':'남음'}</small>`:''}</div>`;
}
function renderLedgerStats(){
  const y=cur.getFullYear(),m=cur.getMonth(),key=currentMonthKey();
  const {rows,total}=monthExpense(y,m),prev=monthExpense(y,m-1).total;
  const days=new Date(y,m+1,0).getDate(),today=todayStr(),goal=monthlyBudgets[key]||0;
  const remaining=key===today.slice(0,7)?days-Number(today.slice(-2))+1:key>today.slice(0,7)?days:0;
  byId('averageDailyExpense').textContent=formatWon(total/days);
  byId('previousMonthComparison').textContent=prev?((total-prev)/prev).toLocaleString('ko-KR',{style:'percent',signDisplay:'exceptZero'}):'비교 없음';
  byId('monthlyExpenseCount').textContent=rows.length+'건';
  byId('dailyAllowance').textContent=goal&&remaining?formatWon(Math.max(0,Math.floor((goal-total)/remaining))):'—';
  byId('dailyLabel').textContent=remaining?'하루 사용 가능 · '+remaining+'일':'종료한 달';
  const totals={};
  for(const t of rows){const cat=t.category||'etc';totals[cat]=(totals[cat]||0)+Number(t.amount);}
  const targets=categoryBudgets[key]||{};
  const cats=Object.keys(TRANSACTION_CATS.expense).filter(k=>targets[k]||totals[k]).sort((a,b)=>(totals[b]||0)-(totals[a]||0));
  byId('categoryBars').innerHTML=(goal?budgetRow('전체',total,goal,total):'')+
    cats.map(k=>budgetRow(TRANSACTION_CATS.expense[k].label,totals[k]||0,targets[k],total)).join('')||
    '<div class="panel-hint">이번 달 지출이나 예산이 아직 없습니다.</div>';
  const trend=Array.from({length:6},(_,i)=>({month:new Date(y,m-5+i,1).getMonth()+1,sum:monthExpense(y,m-5+i).total}));
  const high=Math.max(1,...trend.map(t=>t.sum));
  byId('spendTrend').innerHTML=trend.map(({month,sum})=>`<div><small>${formatWon(sum)}</small><i style="height:${sum/high*72}px"></i><span>${month}월</span></div>`).join('');
  const plans=new Map();
  for(const t of transactions){
    if(!t.installment||t.date<=today||t.type!=='expense')continue;
    const id=t.installment.groupId;
    const group=plans.get(id)||{name:t.title,end:t.date,sum:0,n:0};
    group.n++;group.sum+=Number(t.amount);if(t.date>group.end)group.end=t.date;
    plans.set(id,group);
  }
  byId('installmentPlans').innerHTML=[...plans.values()].sort((a,b)=>a.end.localeCompare(b.end)).map(p=>
    `<div class="line"><b>${escapeHtml(p.name)}</b><span>${p.n}회 · ${formatWon(p.sum)} · ${escapeHtml(p.end)} 종료</span></div>`).join('')||'남은 할부가 없습니다.';
  byId('installmentTotal').textContent=formatWon([...plans.values()].reduce((sum,p)=>sum+p.sum,0));
}
let budgetBase;
function openBudget(){
  const key=currentMonthKey();
  budgetBase={total:monthlyBudgets[key]||0,...categoryBudgets[key]};
  byId('budgetTitle').textContent=key.replace('-','년 ')+'월 목표 설정';
  byId('budgetFields').innerHTML=Object.entries({total:{label:'전체 지출'},...TRANSACTION_CATS.expense}).map(([k,cat])=>
    `<label class="line">${cat.label}<input data-category="${k}" type="text" inputmode="numeric" placeholder="미설정" oninput="formatMoneyTyping(this)" value="${formatMoneyInputValue(budgetBase[k]||'')}"></label>`).join('');
  byId('budgetHint').textContent='빈칸이나 0으로 저장하면 해당 목표가 해제됩니다.';
  byId('budgetDialog').showModal();
}
function copyBudget(){
  const prev=dateString(new Date(cur.getFullYear(),cur.getMonth()-1,1)).slice(0,7);
  const amounts={total:monthlyBudgets[prev],...categoryBudgets[prev]};
  let count=0;
  for(const field of byId('budgetFields').querySelectorAll('input')){
    const n=amounts[field.dataset.category];
    if(n){field.value=formatMoneyInputValue(n);count++;}
  }
  byId('budgetHint').textContent=count?`지난달 목표 ${count}개를 불러왔습니다. 저장하면 적용됩니다.`:'지난달 목표가 없습니다.';
}
function saveBudget(){
  if(!canSync())return;
  const key=currentMonthKey(),ops=[];
  for(const field of byId('budgetFields').querySelectorAll('input')){
    const cat=field.dataset.category,number=readMoneyInput(field);
    if(!Number.isFinite(number))return;
    const from=budgetBase[cat]||null,to=number||null;
    if(from!==to)ops.push({path:cat==='total'?'monthlyBudgets/'+key:'categoryBudgets/'+key+'/'+cat,from,to});
  }
  const data={monthlyBudgets,categoryBudgets};
  ops.forEach(op=>assignPath(data,op.path,op.to));
  if(ops.length)enqueue(...ops);
  byId('budgetDialog').close();renderLedgerSummary();renderLedgerStats();
}
