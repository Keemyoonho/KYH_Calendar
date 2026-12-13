// Independent, owner-synced library. Legacy date notes remain intact.
let noteLibrary={categories:{},notes:{}},activeNoteCategory='all',libraryDraft=null,libraryBusy=false;
let viewedNoteId='';
let noteSelection=null;
function cleanNoteHtml(value){
 const template=document.createElement('template');template.innerHTML=String(value||'');
 const output=document.createElement('div');
 const allowed=new Set(['B','STRONG','I','EM','U','S','STRIKE','DEL','UL','OL','LI','P','DIV','BR']);
 function copy(node,parent){
  if(node.nodeType===3){
   // HTML source indentation between blocks is not an intentional blank line.
   const block=n=>n?.nodeType===1&&['P','DIV','UL','OL','LI'].includes(n.tagName);
   if(/^[\t\r\n ]*$/.test(node.textContent)&&/[\r\n]/.test(node.textContent)&&(block(node.previousSibling)||block(node.nextSibling)))return;
   parent.appendChild(document.createTextNode(node.textContent.replace(/\r\n?/g,'\n')));return;
  }
  if(node.nodeType!==1)return;
  if(node.tagName==='INPUT'&&node.type==='checkbox'){
    const input=document.createElement('input');input.type='checkbox';input.checked=node.hasAttribute('checked');
    input.toggleAttribute('checked',input.checked);input.setAttribute('contenteditable','false');parent.appendChild(input);return;
  }
  if(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','MATH','FORM','INPUT','BUTTON','VIDEO','AUDIO'].includes(node.tagName))return;
  if(node.tagName==='IMG'){
   const src=node.getAttribute('src')||'',asset=node.getAttribute('data-asset');
   if(!src&&/^img_[a-f0-9]{64}$/.test(asset)){
     const image=document.createElement('img');image.dataset.asset=asset;image.alt='첨부 이미지';parent.appendChild(image);return;
   }
   if(/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(src)&&src.length<700000){const img=document.createElement('img');img.src=src;img.alt=(node.getAttribute('alt')||'첨부 이미지').slice(0,200);parent.appendChild(img);}return;
  }
  let target=parent;
  if(allowed.has(node.tagName)){target=document.createElement(node.tagName.toLowerCase());parent.appendChild(target);}
  for(const child of node.childNodes)copy(child,target);
 }
 for(const node of template.content.childNodes)copy(node,output);
 return output.innerHTML;
}
function noteRichHtml(note){return typeof note.html==='string'?cleanNoteHtml(note.html):escapeHtml(note.text||'').replace(/\n/g,'<br>');}
function rememberNoteSelection(){
 const body=document.getElementById('libraryNoteBody'),selection=getSelection();
 if(selection.rangeCount&&body.contains(selection.anchorNode)&&body.contains(selection.focusNode))noteSelection=selection.getRangeAt(0).cloneRange();
 document.querySelectorAll('[data-note-command]').forEach(button=>button.setAttribute('aria-pressed',String(document.queryCommandState(button.dataset.noteCommand))));
}
function restoreNoteSelection(){
 const body=document.getElementById('libraryNoteBody');body.focus();const selection=getSelection();
 if(noteSelection&&body.contains(noteSelection.commonAncestorContainer)){selection.removeAllRanges();selection.addRange(noteSelection);}
 else {const range=document.createRange();range.selectNodeContents(body);range.collapse(false);selection.removeAllRanges();selection.addRange(range);}
}
function formatLibraryNote(command){
 if(!libraryDraft||libraryBusy||!['bold','italic','underline','strikeThrough','insertUnorderedList'].includes(command))return;
 restoreNoteSelection();document.execCommand('styleWithCSS',false,false);document.execCommand(command,false,null);editLibraryNote();rememberNoteSelection();
}
function chooseNoteImage(){if(!libraryDraft||libraryBusy)return;rememberNoteSelection();document.getElementById('noteImageFile').click();}
async function insertNoteImage(file){
 if(!file||!libraryDraft||libraryBusy)return;
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>500*1024){editorStatus('PNG·JPG·WebP·GIF 이미지(500KB 이하)를 선택해 주세요.');return;}
 const draft=libraryDraft,epoch=authEpoch,savedRange=noteSelection?.cloneRange();
 try{
  const src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
  if(libraryDraft!==draft||epoch!==authEpoch||libraryBusy)return;
  const body=document.getElementById('libraryNoteBody');
  if(body.innerHTML.length+src.length>2*1024*1024){editorStatus('메모당 이미지 포함 2MB까지 넣을 수 있습니다.');return;}
  noteSelection=savedRange;restoreNoteSelection();
  document.execCommand('insertHTML',false,cleanNoteHtml(`<img src="${src}" alt="첨부 이미지"><br>`));editLibraryNote();rememberNoteSelection();
 }catch(e){editorStatus('이미지를 불러오지 못했습니다. 다시 선택해 주세요.');}
}
function pasteLibraryNote(event){
 event.preventDefault();if(libraryBusy||!libraryDraft)return;
 rememberNoteSelection();
 const file=Array.from(event.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'));
 if(file){insertNoteImage(file);return;}
 const rich=event.clipboardData?.getData('text/html'),plain=event.clipboardData?.getData('text/plain')||'';
 const html=rich?cleanNoteHtml(rich):escapeHtml(plain.replace(/\r\n?/g,'\n')).replace(/\n/g,'<br>');
 if(html.length+document.getElementById('libraryNoteBody').innerHTML.length>2*1024*1024){editorStatus('붙여넣을 내용이 너무 큽니다.');return;}
 restoreNoteSelection();document.execCommand('insertHTML',false,html);editLibraryNote();rememberNoteSelection();
}
function setNoteSurface(mode){
 document.getElementById('notesPanel').dataset.surface=mode;
 document.getElementById('noteReader').hidden=mode!=='read';
 document.getElementById('noteEditor').hidden=mode!=='edit';
}
function renderNoteReader(){
 const note=libraryNotes()[viewedNoteId];
 if(!note){viewedNoteId='';setNoteSurface('list');return;}
 document.getElementById('noteReaderTitle').textContent=note.title||'제목 없는 메모';
 document.getElementById('noteReaderMeta').textContent=libraryCategories()[noteCategoryOf(note)];
 byId('notePin').textContent=note.pinned?'고정 해제':'상단 고정';
 const body=byId('noteReaderBody');
 if(body.dataset.id!==viewedNoteId||body.dataset.rev!==String(note.updatedAt)||body.dataset.query!==byId('readerQuery').value){
   body.dataset.rev=String(note.updatedAt);body.dataset.id=viewedNoteId;
   searchReader();
 }
}
function editViewedNote(){if(viewedNoteId)return openLibraryNote(viewedNoteId,true);}
const safeNoteKey=k=>/^[a-zA-Z0-9_-]+$/.test(k);
const noteClone=v=>JSON.parse(JSON.stringify(v??null));
function receiveNoteLibrary(data){noteLibrary=data.noteLibrary&&typeof data.noteLibrary==='object'?data.noteLibrary:{categories:{},notes:{}};}
function hasLibraryDraft(){return libraryBusy||!!libraryDraft?.dirty;}
function libraryCategories(){return {...Object.fromEntries(Object.entries(noteLibrary.categories||{}).filter(([id,c])=>safeNoteKey(id)&&!['all','legacy','uncategorized','trash'].includes(id)&&typeof c?.name==='string').sort((a,b)=>Number(!!b[1].pinned)-Number(!!a[1].pinned)||(a[1].createdAt||0)-(b[1].createdAt||0)).map(([id,c])=>[id,c.name])),uncategorized:'미분류'};}
function libraryNotes(){
 const result={};
 for(const [date,n] of Object.entries(dateNotes))if(isSafeCalendarDate(date)&&noteText(n))result['date_'+date]={title:date+' 메모',text:noteText(n),category:'legacy',updatedAt:n.updatedAt||0};
 for(const [id,n] of Object.entries(noteLibrary.notes||{}))if(safeNoteKey(id)){if(n?.deleted)delete result[id];else if(n&&typeof n==='object')result[id]=n;}
 return result;
}
function libraryStatus(message){document.getElementById('notesStatus').textContent=message;}
function editorStatus(message){document.getElementById('noteEditorStatus').textContent=message;}
function noteCategoryOf(n){return Object.hasOwn(libraryCategories(),n.category)?n.category:'uncategorized';}
function renderNotesPanel(){
 const categories=libraryCategories(),notes=Object.values(libraryNotes());
 byId('trashButton').textContent='휴지통 · '+trashNotes().length;
 byId('trashButton').setAttribute('aria-pressed',String(activeNoteCategory==='trash'));
 byId('newNote').hidden=activeNoteCategory==='trash';
 if(activeNoteCategory!=='trash'&&activeNoteCategory!=='all'&&!Object.hasOwn(categories,activeNoteCategory))activeNoteCategory='all';
 document.getElementById('noteCategories').innerHTML=Object.entries({all:'모든 메모',...categories}).map(([id,name])=>`<button type="button" class="notes-folder ${activeNoteCategory===id?'selected':''}" onclick="selectNoteCategory('${id}')" aria-pressed="${activeNoteCategory===id}"><span>${noteLibrary.categories?.[id]?.pinned?'📌':'▱'} ${escapeHtml(name)}</span><small>${id==='all'?notes.length:notes.filter(n=>noteCategoryOf(n)===id).length}</small></button>`).join('');
 document.getElementById('notesCategoryTitle').textContent=activeNoteCategory==='all'?'모든 메모':activeNoteCategory==='trash'?'휴지통':categories[activeNoteCategory];
 document.getElementById('noteCategoryActions').innerHTML=Object.hasOwn(noteLibrary.categories||{},activeNoteCategory)?`<button type="button" onclick="pinNoteCategory()">${noteLibrary.categories[activeNoteCategory].pinned?'📌 고정 해제':'상단 고정'}</button><button type="button" onclick="renameNoteCategory()">이름 수정</button><button type="button" onclick="deleteNoteCategory()">카테고리 삭제</button>`:'';
 renderNoteCards();
 // Background sync never replaces an in-progress editor.
 if(libraryDraft)updateNoteCategoryOptions();
 if(viewedNoteId&&document.getElementById('notesPanel').dataset.surface==='read')renderNoteReader();
}
function renderNoteCards(){
 const query=document.getElementById('notesSearch').value.trim().toLocaleLowerCase();
 if(activeNoteCategory==='trash'){renderTrash(query);return;}
 const entries=Object.entries(libraryNotes()).filter(([,n])=>(activeNoteCategory==='all'||noteCategoryOf(n)===activeNoteCategory)&&`${n.title||''} ${n.text||''}`.toLocaleLowerCase().includes(query)).sort((a,b)=>Number(!!b[1].pinned)-Number(!!a[1].pinned)||(Number(b[1].updatedAt)||0)-(Number(a[1].updatedAt)||0));
 document.getElementById('notesCount').textContent=`${entries.length}개의 메모`;
 document.getElementById('notesBody').innerHTML=entries.map(([id,n])=>`<button class="note-card" type="button" onclick="openLibraryNote('${id}')"><div class="note-card-paper"><strong>${n.pinned?'📌 ':''}${escapeHtml(n.title||'제목 없는 메모')}</strong><p>${escapeHtml(n.text||'내용 없음')}</p></div><div class="note-card-caption"><strong>${escapeHtml(n.title||'제목 없는 메모')}</strong><small>${escapeHtml(libraryCategories()[noteCategoryOf(n)])}${Number(n.updatedAt)>0?' · '+new Date(n.updatedAt).toLocaleDateString('ko-KR'):''}</small></div></button>`).join('')||'<div class="notes-empty">'+(query?'검색 결과가 없습니다.':'아직 메모가 없습니다.<br>새 메모를 추가해 보세요.')+'</div>';
}
function selectNoteCategory(id){if(!canLeaveLibraryNote())return;libraryDraft=null;viewedNoteId='';setNoteSurface('list');activeNoteCategory=id;renderNotesPanel();}
function uniqueNoteId(prefix){return prefix+'_'+Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');}
async function addNoteCategory(){
 const input=document.getElementById('newNoteCategory'),name=input.value.trim();if(!name||name.length>60)return;
 const id=uniqueNoteId('cat'),createdAt=Date.now();
 if(await writeNoteRecord('categories',id,null,{name,createdAt,pinned:false})){input.value='';selectNoteCategory(id);}
}
async function pinNoteCategory(){
 const id=activeNoteCategory,base=noteLibrary.categories?.[id];if(!base)return;const pinned=!base.pinned;
 await writeNoteRecord('categories',id,base,{...base,pinned});
}
async function renameNoteCategory(){
 const id=activeNoteCategory,base=noteClone(noteLibrary.categories?.[id]);if(!base)return;
 const name=prompt('카테고리 이름',base.name)?.trim();if(!name||name.length>60)return;
 await writeNoteRecord('categories',id,base,{...base,name});
}
async function deleteNoteCategory(){
 const id=activeNoteCategory,base=noteClone(noteLibrary.categories?.[id]);if(!base||!confirm('카테고리를 삭제할까요? 포함된 메모는 미분류로 이동합니다.'))return;
 await writeNoteRecord('categories',id,base,null);
}
function canLeaveLibraryNote(){
 if(libraryBusy)return false;
 if(!libraryDraft?.dirty)return true;
 if(!confirm('저장하지 않은 입력과 이 기기의 임시 저장본을 버릴까요?'))return false;
 clearDraft();return true;
}
function newLibraryNote(){
 if(!canLeaveLibraryNote())return;
 libraryDraft={id:uniqueNoteId('note'),base:null,title:'',text:'',category:activeNoteCategory==='all'?'uncategorized':activeNoteCategory,dirty:false};showLibraryEditor();
}
async function openLibraryNote(id,editing=false){
 if(!safeNoteKey(id)||!canLeaveLibraryNote())return;
 const n=libraryNotes()[id];if(!n)return;
 viewedNoteId=id;
 if(!editing){byId('readerQuery').value='';libraryDraft=null;setNoteSurface('read');renderNoteReader();document.getElementById('noteReaderTitle').focus({preventScroll:true});document.getElementById('noteReader').scrollIntoView({block:'nearest'});return;}
 const base=noteClone(noteLibrary.notes?.[id]);
 const host=document.createElement('div');host.innerHTML=noteRichHtml(n);
 if(host.querySelector('img[data-asset]')){
   const epoch=authEpoch;libraryStatus('이미지 불러오는 중…');
   if(!await hydrateImages(host,id)){libraryStatus('이미지를 불러올 수 없습니다. 연결을 확인해 주세요.');return;}
   if(epoch!==authEpoch||viewedNoteId!==id||libraryDraft||!canSync())return;
   libraryStatus('');
 }
 libraryDraft={id,base,title:n.title||'',text:n.text||'',html:host.innerHTML,category:noteCategoryOf(n),dirty:false};showLibraryEditor();
}
function updateNoteCategoryOptions(){
 const select=document.getElementById('libraryNoteCategory'),category=libraryDraft.category;
 select.innerHTML=Object.entries(libraryCategories()).map(([id,name])=>`<option value="${id}">${escapeHtml(name)}</option>`).join('');
 select.value=Object.hasOwn(libraryCategories(),category)?category:'uncategorized';
}
function showLibraryEditor(){
 setNoteSurface('edit');
 document.getElementById('noteEditor').hidden=false;updateNoteCategoryOptions();
 document.getElementById('libraryNoteTitle').value=libraryDraft.title;
 document.getElementById('libraryNoteBody').innerHTML=noteRichHtml(libraryDraft);noteSelection=null;
 editorStatus('');document.getElementById('noteEditor').scrollIntoView({block:'nearest'});document.getElementById('libraryNoteTitle').focus({preventScroll:true});
}
function editLibraryNote(){if(!libraryDraft||libraryBusy)return;Object.assign(libraryDraft,{title:document.getElementById('libraryNoteTitle').value,text:document.getElementById('libraryNoteBody').innerText,html:cleanNoteHtml(document.getElementById('libraryNoteBody').innerHTML),category:document.getElementById('libraryNoteCategory').value,dirty:true});editorStatus('임시 저장 중…');clearTimeout(draftTimer);draftTimer=setTimeout(persistDraft,300);}
function closeLibraryNote(){if(!canLeaveLibraryNote())return;libraryDraft=null;viewedNoteId='';setNoteSurface('list');byId('noteReaderBody').replaceChildren();delete byId('noteReaderBody').dataset.id;}
function reloadLibraryNote(){if(!libraryDraft||!canLeaveLibraryNote())return;const id=libraryDraft.id;libraryDraft=null;if(libraryNotes()[id])openLibraryNote(id,true);else{document.getElementById('noteEditor').hidden=true;libraryStatus('저장된 메모가 없습니다.');}}
async function saveLibraryNote(){
 if(!libraryDraft||libraryBusy)return;editLibraryNote();persistDraft();const draft=noteClone(libraryDraft);
 if(!draft.title.trim()&&!draft.text.trim()&&!draft.html.includes('<img ')){editorStatus('제목 또는 내용을 입력해 주세요.');return;}
 if(draft.title.length>150||draft.text.length>20000){editorStatus('본문은 최대 20,000자까지 저장할 수 있습니다.');return;}
 if(draft.html.length>2*1024*1024){editorStatus('이미지를 포함한 메모 크기가 2MB를 넘습니다. 이미지를 줄여 주세요.');return;}
 const record={pinned:!!draft.base?.pinned,title:draft.title.trim(),text:draft.text,html:draft.html,category:draft.category,updatedAt:Date.now()};
 const saved=await writeNoteRecord('notes',draft.id,draft.base,record,true);
 if(saved&&libraryDraft?.id===draft.id){libraryDraft.base=noteClone(record);libraryDraft.dirty=false;clearDraft();editorStatus('서버 저장 완료 ✓');}else editorStatus('저장되지 않았습니다. 위 안내를 확인해 주세요.');
}

function noteText(record){return typeof record?.text==='string'?record.text:'';}
let dateNotes={},draftTimer=0;
const draftPrefix='kyh_note_draft_';
function persistDraft(){
  if(!libraryDraft?.dirty||!canSync())return;
  try{
    localStorage.setItem(draftPrefix+libraryDraft.id,JSON.stringify(libraryDraft));
    editorStatus('이 기기에 임시 저장됨');
  }catch{editorStatus('임시 저장 공간이 부족합니다. 저장 버튼을 눌러주세요.');}
}
function clearDraft(){
  clearTimeout(draftTimer);
  try{if(libraryDraft)localStorage.removeItem(draftPrefix+libraryDraft.id);}catch{}
  checkDraft();
}
function checkDraft(){
  const host=byId('localDrafts');
  host.replaceChildren();
  try{
    for(const key of Object.keys(localStorage).filter(k=>k.startsWith(draftPrefix))){
      const d=JSON.parse(localStorage.getItem(key));if(!d?.dirty||!safeNoteKey(d.id))continue;
      const btn=document.createElement('button');
      btn.textContent='임시 저장본 열기 · '+(d.title||'제목 없음');
      btn.onclick=()=>{
        if(!canLeaveLibraryNote())return;
        libraryDraft=d;viewedNoteId=d.id;showLibraryEditor();
        editorStatus('이 기기에서 복구함 · 저장을 눌러 동기화하세요.');
      };
      host.appendChild(btn);
    }
  }catch{}
}
window.addEventListener('pagehide',persistDraft);
document.addEventListener('visibilitychange',()=>{if(document.hidden)persistDraft();});
function insertCheckbox(){
  if(!libraryDraft||libraryBusy)return;
  restoreNoteSelection();
  document.execCommand('insertHTML',false,'<input type="checkbox" contenteditable="false">&nbsp;');
  editLibraryNote();rememberNoteSelection();
}
document.addEventListener('change',e=>{
  if(!e.target.matches('#libraryNoteBody input[type=checkbox]'))return;
  e.target.toggleAttribute('checked',e.target.checked);
  editLibraryNote();
});
async function separateImages(record,id,epoch){
  const host=document.createElement('div');host.innerHTML=record.html;
  for(const img of host.querySelectorAll('img[src]')){
    const src=img.getAttribute('src');
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src));
    const key='img_'+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
    if(epoch!==authEpoch||!canSync())throw Error('signed out');
    if(!noteLibrary.notes?.[id]?.html?.includes(key))await DATA_REF.child('noteImages/'+id+'/'+key).set(src);
    img.removeAttribute('src');img.dataset.asset=key;
  }
  record.html=host.innerHTML;
}
async function hydrateImages(host,id){
  try{
    const epoch=authEpoch;
    await Promise.all(Array.from(host.querySelectorAll('img[data-asset]'),async img=>{
      const src=(await DATA_REF.child('noteImages/'+id+'/'+img.dataset.asset).once('value')).val();
      if(epoch!==authEpoch||!canSync()||!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(src))throw Error('missing');
      img.src=src;img.dataset.key=img.dataset.asset;img.removeAttribute('data-asset');
    }));
    return true;
  }catch{return false;}
}
async function writeNoteRecord(kind,id,base,record,images=false){
  if(libraryBusy||!canSync()||!safeNoteKey(id))return false;
  const epoch=authEpoch;
  libraryBusy=true;byId('noteEditor').inert=true;libraryStatus('저장 중…');
  try{
    if(images)await separateImages(record,id,epoch);
    const result=await DATA_REF.child('noteLibrary/'+kind+'/'+id).transaction(current=>{
      if(epoch!==authEpoch||!canSync()||!same(current,base))return;
      return record;
    },undefined,false);
    if(epoch!==authEpoch||!canSync())return false;
    const saved=result.snapshot.val();
    if(saved)(noteLibrary[kind]||={})[id]=saved;
    else if(noteLibrary[kind])delete noteLibrary[kind][id];
    libraryStatus(result.committed?'서버 저장 완료 ✓':'다른 기기에서 변경되었습니다. 작성 중인 내용을 유지했습니다.');
    return result.committed;
  }catch{libraryStatus('저장 실패 · 연결을 확인하고 다시 저장해 주세요.');return false;}
  finally{
    libraryBusy=false;byId('noteEditor').inert=false;
    if(epoch===authEpoch&&canSync())renderNotesPanel();
  }
}
async function pinNote(){
  const id=viewedNoteId,base=noteLibrary.notes?.[id]||null,n=libraryNotes()[id];
  if(n)await writeNoteRecord('notes',id,base,{...n,pinned:!n.pinned});
}
let hitIndex=0;
function searchReader(){
  const note=libraryNotes()[viewedNoteId];if(!note)return;
  const body=byId('noteReaderBody'),term=byId('readerQuery').value.trim().toLowerCase();
  body.dataset.query=byId('readerQuery').value;
  const loaded=new Map(Array.from(body.querySelectorAll('img[src][data-key]'),img=>[img.dataset.key,img.src]));
  body.innerHTML=noteRichHtml(note)||'내용 없음';
  body.querySelectorAll('img[data-asset]').forEach(img=>{
    if(loaded.has(img.dataset.asset)){
      img.src=loaded.get(img.dataset.asset);img.dataset.key=img.dataset.asset;img.removeAttribute('data-asset');
    }
  });
  body.querySelectorAll('input').forEach(input=>input.disabled=true);
  hydrateImages(body,viewedNoteId).then(ok=>{if(!ok&&body.querySelector('[data-asset]'))libraryStatus('일부 첨부 이미지를 불러오지 못했습니다.');});
  const walker=document.createTreeWalker(body,NodeFilter.SHOW_TEXT),texts=[];
  while(term&&walker.nextNode())texts.push(walker.currentNode);
  for(const node of texts){
    const raw=node.data,lower=raw.toLowerCase(),frag=document.createDocumentFragment();
    let offset=0,i;
    while((i=lower.indexOf(term,offset))!==-1){
      const mark=document.createElement('mark');mark.textContent=raw.slice(i,i+term.length);
      frag.append(raw.slice(offset,i),mark);offset=i+term.length;
    }
    if(offset){frag.append(raw.slice(offset));node.replaceWith(frag);}
  }
  hitIndex=-1;nextHit();
}
function nextHit(){
  const marks=byId('noteReaderBody').querySelectorAll('mark');
  if(marks.length){
    marks[hitIndex]?.classList.remove('hit');
    hitIndex=(hitIndex+1)%marks.length;
    marks[hitIndex].classList.add('hit');marks[hitIndex].scrollIntoView({block:'nearest'});
  }
  byId('hitCount').textContent=byId('readerQuery').value?(marks.length?`${hitIndex+1}/${marks.length}`:'0건'):'';
}
const trashLifetime=30*86400000;
function trashNotes(){
  return Object.entries(noteLibrary.notes||{}).filter(([id,n])=>safeNoteKey(id)&&n?.deleted&&n.deletedAt&&n.deletedAt+trashLifetime>Date.now());
}
function renderTrash(q){
  const rows=trashNotes().filter(([,n])=>[n.title,n.text].join(' ').toLowerCase().includes(q));
  byId('notesCount').textContent='삭제일로부터 30일간 보관';
  byId('notesBody').innerHTML=rows.map(([id,n])=>`<div class="trash-card"><b>${escapeHtml(n.title||'제목 없는 메모')}</b><small>${Math.ceil((n.deletedAt+trashLifetime-Date.now())/86400000)}일 남음</small><button onclick="restoreNote('${id}')">복원</button></div>`).join('')||'보관된 메모가 없습니다.';
}
async function deleteLibraryNote(){
  if(!libraryDraft||libraryBusy)return;
  const {id,base}=libraryDraft,n=libraryNotes()[id];
  if(!n){closeLibraryNote();return;}
  if(!confirm('저장된 메모를 휴지통으로 이동할까요? 미저장 수정은 버려지고 30일 동안 복원할 수 있습니다.'))return;
  if(await writeNoteRecord('notes',id,base,{...n,deleted:true,deletedAt:Date.now()})){
    clearDraft();libraryDraft=null;viewedNoteId='';setNoteSurface('list');renderNotesPanel();
  }
}
async function restoreNote(id){
  const base=noteLibrary.notes?.[id];if(!base?.deletedAt||Date.now()>=base.deletedAt+trashLifetime)return;
  const n={...base,category:noteCategoryOf(base)};delete n.deleted;delete n.deletedAt;
  if(await writeNoteRecord('notes',id,base,n))selectNoteCategory('all');
}
const expiring=new Set();
async function expireTrash(){
  const epoch=authEpoch;
  for(const [id,n] of Object.entries(noteLibrary.notes||{})){
    if(!canSync()||epoch!==authEpoch||restoring)return;
    if(!safeNoteKey(id)||expiring.has(id)||!n?.deleted||!n.deletedAt||Date.now()<n.deletedAt+trashLifetime)continue;
    expiring.add(id);
    try{
      // Replace expired date-note overrides with a tombstone so a legacy source cannot reappear.
      const result=await DATA_REF.child('noteLibrary/notes/'+id).transaction(now=>
        epoch===authEpoch&&canSync()&&same(now,n)?(id.startsWith('date_')?{deleted:true}:null):undefined,undefined,false);
      if(result.committed&&epoch===authEpoch&&canSync())await DATA_REF.child('noteImages/'+id).remove();
    }catch{libraryStatus('휴지통 정리는 다음 연결 때 다시 시도합니다.');}
    finally{expiring.delete(id);}
  }
}
setInterval(expireTrash,3600000);
