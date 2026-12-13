

function makeBuySlots(){ return Array.from({length: BUY_SLOT_COUNT}, () => ({ title: '', items: [] })); }

// 예전 buys(단일 배열) 데이터를 슬롯 구조로 변환
function normalizeBuySlots(data){
  if (data.buySlots&&typeof data.buySlots==='object'){
    return Array.from({length:BUY_SLOT_COUNT},(_,i)=>{const s=data.buySlots[i];return {title:s?.title||'',items:Array.isArray(s?.items)?s.items:[]};});
  }
  const bs = makeBuySlots();
  if (Array.isArray(data.buys)) bs[0].items = data.buys;  // 기존 데이터 이전
  return bs;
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

}
function addTodo() {
  const inp = document.getElementById('todoInput');
  const text = inp.value.trim(); if (!text) return;
  todos.push({ id:newId(), text, done: false });
  renderTodos(); inp.value = ''; scheduleSync();
}
function toggleTodo(i) { todos[i].done = !todos[i].done; renderTodos(); scheduleSync(); }
function delTodo(i) { todos.splice(i,1); renderTodos(); scheduleSync(); }
function todoKey(e) { if(e.key==='Enter') addTodo(); }

// 월별 구매 목록. 기존 첫 슬롯은 실제 현재 달에 한 번만 이어받는다.
function loadMonthlySections(data) {
  monthlyBuyLists=Object.fromEntries(Object.entries(data.monthlyBuyLists||{}).map(([key,list])=>[key,{title:list.title||'',items:Array.isArray(list.items)?list.items:[]}]));
  const key=todayStr().slice(0,7);
  if(!data.monthlySectionsVersion && data.monthlyBuyLists==null && buySlots[0].items.length) {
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
  if(document.activeElement!==byId('buySlotTitle')) document.getElementById('buySlotTitle').value = curBuySlot===0?'이 달의 구매 리스트':slot.title || '';
  byId('buySlotTitle').hidden=curBuySlot===0;
  byId('buyChoose').textContent=(curBuySlot?slot.title||'구매 리스트 '+(curBuySlot+1):'이 달의 구매 리스트')+' ▾';
  byId('buyCost').textContent=plannedCost(slot);
  if(!byId('buyMenu').hidden)renderBuyMenu();
  document.getElementById('buySlotTitle').title=curBuySlot===0?currentMonthKey()+' 구매 목록':'';
  document.getElementById('buySlotIndicator').textContent = `${curBuySlot+1} / ${BUY_SLOT_COUNT}`;
  document.getElementById('buySlotPrev').disabled = curBuySlot === 0;
  document.getElementById('buySlotNext').disabled = curBuySlot === BUY_SLOT_COUNT-1;
  document.getElementById('buyList').innerHTML = slot.items.map((b,i) =>
    `<li class="todo-item" data-index="${i}">
      <button class="grip" aria-label="물품 순서 변경, 위아래 방향키 사용" onpointerdown="startBuyDrag(event,${i})" onkeydown="keyBuy(event,${i})">⠿</button>
      <input type="checkbox" class="buy-accent" ${b.done?'checked':''} onchange="toggleBuy(${i})" />
      <div class="buy-item-content"><span class="${b.done?'done':''}" onclick="toggleBuy(${i})"><span role="img" aria-label="${(BUY_CATEGORIES[b.category]||BUY_CATEGORIES.other).label}">${(BUY_CATEGORIES[b.category]||BUY_CATEGORIES.other).icon}</span> ${safeEventUrl(b.link)?`<a href="${escapeHtml(safeEventUrl(b.link))}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${escapeHtml(b.text)}</a>`:escapeHtml(b.text)}</span>${b.description?`<div class="buy-item-description">${escapeHtml(b.description)}</div>`:''}${b.price!==''&&b.price!=null&&Number.isFinite(Number(b.price))?`<div class="buy-item-price">${Number(b.price).toLocaleString('ko-KR')}원</div>`:''}</div>
      ${curBuySlot!==0?`<button class="buy-month-add" type="button" onclick="copyBuyToMonth(${i})" title="${currentMonthKey()} 구매 리스트에 추가" aria-label="${escapeHtml(b.text)} 이 달의 구매 리스트에 추가">＋</button>`:''}
      <button class="goal-edit" type="button" onclick="editBuy(${i})" aria-label="구매 항목 ${i+1} 수정">수정</button>
      <button class="del-todo" onclick="delBuy(${i})">&#10005;</button>
    </li>`
  ).join('');

}
function saveBuySlotTitle() {
  if(curBuySlot===0)return;
  buySlots[curBuySlot].title = document.getElementById('buySlotTitle').value;
  byId('buyChoose').textContent=(buySlots[curBuySlot].title||'구매 리스트 '+(curBuySlot+1))+' ▾';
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
  target.items.push({...item,id:newId(),done:false});
  scheduleSync();
  status.textContent=`${item.text} · ${key} 구매 리스트에 추가했습니다.`;
}
function changeBuySlot(d) { curBuySlot = Math.max(0, Math.min(BUY_SLOT_COUNT-1, curBuySlot+d)); renderBuySlot(); }
function goBuySlot(i) { byId('buyMenu').hidden=true;byId('buyChoose').setAttribute('aria-expanded','false');curBuySlot = i; renderBuySlot(); }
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
  }else currentBuyList().items.push({...fields,id:newId(),done:false});
  cancelBuyEdit();renderBuySlot();scheduleSync();
}
function toggleBuy(i){
  const item=currentBuyList().items[i];
  item.done=!item.done;renderBuySlot();scheduleSync();
  if(!item.done||!confirm('이 구매를 가계부 지출에도 등록할까요?'))return;
  openTransactionModal('expense',todayStr());
  byId('transactionAmount').value=formatMoneyInputValue(item.price||'');
  byId('transactionTitle').value=item.text;
  byId('transactionMemo').value=item.description||'';
  byId('transactionCategory').value=({medicine:'health',supplement:'health',food:'food'})[item.category]||'shopping';
}
function delBuy(i) { currentBuyList().items.splice(i,1); renderBuySlot(); scheduleSync(); }
function buyKey(e) { if(e.key==='Enter'&&!e.isComposing&&e.target.tagName==='INPUT'){e.preventDefault();addBuy();} }


function plannedCost(list){
  const items=(list?.items||[]).filter(item=>!item.done);
  const unknown=items.filter(x=>!x.price&&x.price!==0).length;
  return `예정 ${items.length}개 · ${formatWon(items.reduce((sum,x)=>sum+(Number(x.price)||0),0))}${unknown?' (가격 미정 '+unknown+'개)':''}`;
}
function toggleBuyMenu(){
  const menu=byId('buyMenu');menu.hidden=!menu.hidden;
  byId('buyChoose').setAttribute('aria-expanded',String(!menu.hidden));renderBuyMenu();
}
function renderBuyMenu(){
  byId('buyMenu').innerHTML=buySlots.map((slot,i)=>`<button class="line" aria-pressed="${i===curBuySlot}" onclick="goBuySlot(${i})"><strong>${i+1}. ${i?escapeHtml(slot.title||'구매 리스트'):'이 달의 구매 리스트'}</strong><span>${plannedCost(i?slot:monthlyBuyLists[currentMonthKey()])}</span></button>`).join('');
}
function moveBuy(i,j){
  const items=currentBuyList().items;
  if(i===j||!items[i]||!items[j])return;
  items.splice(j,0,...items.splice(i,1));renderBuySlot();scheduleSync();
}
function keyBuy(e,i){
  if(!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();const j=i+(e.key==='ArrowUp'?-1:1);
  moveBuy(i,j);byId('buyList').querySelectorAll('.grip')[j]?.focus();
}
function startBuyDrag(e,i){
  const button=e.currentTarget,items=currentBuyList().items;
  button.setPointerCapture(e.pointerId);
  let target=null;
  button.onpointermove=ev=>{
    target?.classList.remove('drop');
    target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('#buyList [data-index]');
    target?.classList.add('drop');
  };
  button.onpointerup=()=>{
    target?.classList.remove('drop');
    if(target&&items===currentBuyList().items)moveBuy(i,Number(target.dataset.index));
  };
  button.onlostpointercapture=()=>{target?.classList.remove('drop');button.onpointermove=button.onpointerup=null;};
}
