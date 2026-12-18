import {generalBank} from './general-bank.mjs?v=16';
import {VERSION, RECOMMENDATIONS, newState, newCandidate, migrateState, consolidate, normalizeQuestion, uid, parsePack, importIssues,
  importGuideIntoWorkspace, restoreFromHistory, hasCandidateContent, normalizeExperience, interviewItems, scorecard, buildSummary, notesForAI,
  encodeBackup, decodeBackup, peopleList, DEFAULT_OPENING, DEFAULT_ABOUT, leadNotes} from './core.mjs?v=16';
import {runOfShow, roleGroups, roleLabel, steerText, STEER_FOR, ROLE_PROBES} from './lead.mjs?v=16';

// ---------- helpers ----------
const $ = id => document.getElementById(id);
// Builds DOM safely: strings always become text nodes, never HTML.
// No long dashes anywhere in the UI, including text that comes from packs.
const plain = v => String(v).replace(/\s*\u2014\s*/g, ' - ').replace(/\u2013/g, '-');
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = plain(v);
    else if (k === 'vars') for (const [name, value] of Object.entries(v)) el.style.setProperty(name, value);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : plain(kid));
  return el;
}
const PALETTE = ['#7a5fa8', '#3f7f64', '#b4683a', '#3f6a9e', '#a2475a', '#66772a', '#2f7d86', '#8a5a2b'];
const companyKey = name => (String(name || '').toLowerCase().match(/[\p{L}\p{N}]+/u) || [''])[0];
function companyColor(c, name) {
  const key = companyKey(name);
  const order = [...new Set(c.experience.map(e => companyKey(e.company)).filter(Boolean))];
  let i = order.indexOf(key);
  if (i < 0) { i = 0; for (const ch of key) i = (i * 31 + ch.charCodeAt(0)) >>> 0; }
  return PALETTE[i % PALETTE.length];
}
const fmtTime = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const fmtDate = iso => { if (!iso) return ''; const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso), d = day ? new Date(+day[1], day[2] - 1, +day[3]) : new Date(iso); return isNaN(d) ? iso : d.toLocaleDateString(undefined, {day:'numeric', month:'short', year:'numeric'}); };
const isTyping = el => el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
const grow = el => { if (!el || !el.isConnected) return; el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; };
const growAll = root => requestAnimationFrame(() => root.querySelectorAll('textarea.grow').forEach(grow));

// ---------- state & storage ----------
let state = newState(), db, saveTimer, saveQueue = Promise.resolve(), changeSequence = 0, toastTimer, tickTimer;
let view = sessionStorage.getItem('iv-view') || 'prepare', editingText = false, editingHighlights = false, roleEditing = false;
let pendingPack = null, pendingBackup = null;
const ai = {status:null, busy:false, progress:null};
const current = () => state.candidates.find(c => c.id === state.currentId) || state.candidates[0];
const displayName = c => c.name.trim() || 'New interview';

function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500); }
function status(text, error = false) { $('save-text').textContent = text; $('save-status').classList.toggle('error', error); }
function openDB() { return new Promise((resolve, reject) => { const req = indexedDB.open('interview-workspace', 1); req.onupgradeneeded = () => req.result.createObjectStore('workspace'); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
function dbGet(key) { return new Promise((resolve, reject) => { const req = db.transaction('workspace', 'readonly').objectStore('workspace').get(key); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); }); }
function dbPut(key, value) { return new Promise((resolve, reject) => { const tx = db.transaction('workspace', 'readwrite'); tx.objectStore('workspace').put(value, key); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); }); }
function saveNow() {
  clearTimeout(saveTimer);
  if (!db) { status('Storage unavailable - back up your work', true); return Promise.resolve(); }
  const sequence = changeSequence, snapshot = structuredClone(state); status('Saving…');
  saveQueue = saveQueue.catch(() => {}).then(() => dbPut('state', snapshot))
    .then(() => { if (sequence === changeSequence) status('Saved on this device'); autoBackup(); })
    .catch(() => { status('Could not save - back up your work', true); toast('Storage could not save your changes. Download a workspace backup.'); });
  return saveQueue;
}
function save() { changeSequence++; status(db ? 'Saving…' : 'Storage unavailable - back up your work', !db); clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
function download(content, name, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], {type}), url = URL.createObjectURL(blob), a = h('a', {href:url, download:name});
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
async function copyText(text, fallbackEl) {
  try { await navigator.clipboard.writeText(text); toast('Copied.'); }
  catch { if (fallbackEl) { fallbackEl.focus(); fallbackEl.select(); } toast('Clipboard unavailable - text selected, press ⌘C / Ctrl+C.'); }
}

// ---------- menu ----------
let menuCleanup = null;
function closeMenu() { $('menu').hidden = true; menuCleanup?.(); menuCleanup = null; }
function showMenu(anchor, entries) {
  closeMenu();
  const menu = $('menu');
  menu.replaceChildren(...entries.map(item => item === '-' ? h('hr') : h('button', {type:'button', role:'menuitem', class:item.danger ? 'danger' : null, disabled:item.disabled,
    text:item.label, onclick:() => { closeMenu(); item.action(); }})));
  menu.hidden = false;
  const r = anchor.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = Math.max(8, Math.min(r.right - mw, innerWidth - mw - 8)) + 'px';
  menu.style.top = (r.bottom + mh + 8 > innerHeight ? Math.max(8, r.top - mh - 4) : r.bottom + 4) + 'px';
  menu.querySelector('button:not(:disabled)')?.focus();
  const outside = e => { if (!menu.contains(e.target) && e.target !== anchor) closeMenu(); };
  const key = e => {
    if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); anchor.focus(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const buttons = [...menu.querySelectorAll('button:not(:disabled)')], i = buttons.indexOf(document.activeElement);
      buttons[(i + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus(); e.preventDefault();
    }
  };
  setTimeout(() => document.addEventListener('mousedown', outside), 0); document.addEventListener('keydown', key, true);
  menuCleanup = () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key, true); };
}

// ---------- items ----------
// In Lead mode the list is the run of show: opening, about you, each role (oldest first) followed by its
// questions, their questions, close. Manager and technical questions stay at the end as extras.
function items() {
  const c = current(), base = interviewItems(c);
  if (!state.leadMode) return base;
  const byKey = new Map(base.map(i => [i.key, i]));
  const show = runOfShow(c, {opening:state.introduction, about:state.aboutMe}).map(step => step.cue
    ? {...step, kind:'cue', status:c.lead.done.includes(step.key) ? 'asked' : 'unasked', rating:'', notes:c.lead.notes[step.key] || '', minutes:0}
    : byKey.has(step.key) ? {...byKey.get(step.key), leadRole:step.group || null} : null).filter(Boolean);
  return [...show, ...base.filter(i => i.kind === 'general')];
}
function selectedItem() {
  const list = items(), c = current();
  return list.find(i => i.key === c.selectedKey) || list[0] || null;
}
function entryFor(c, key) {
  if (key.startsWith('lead:')) return {
    get notes() { return c.lead.notes[key] || ''; },
    set notes(v) { if (v) c.lead.notes[key] = v; else delete c.lead.notes[key]; },
    get status() { return c.lead.done.includes(key) ? 'asked' : 'unasked'; },
    set status(v) { c.lead.done = c.lead.done.filter(k => k !== key); if (v === 'asked') c.lead.done.push(key); },
    rating:'', text:''};
  if (key.startsWith('q:')) return c.questions.find(q => q.id === key.slice(2));
  const id = key.slice(2);
  c.generalResponses[id] ||= {text:'', notes:'', followup:'', rating:'', status:'unasked'};
  return c.generalResponses[id];
}
function select(key) { current().selectedKey = key; editingText = false; save(); renderInterview(); }
function move(step) {
  const list = items(), sel = selectedItem(); if (!sel) return;
  const next = list[list.findIndex(x => x.key === sel.key) + step];
  if (next) select(next.key);
}
function setStatus(key, value) { const c = current(); entryFor(c, key).status = value; c.notesRevision++; save(); }
function askedNext() {
  const sel = selectedItem(); if (!sel) return;
  if (sel.status !== 'asked') setStatus(sel.key, 'asked');
  const list = items(), i = list.findIndex(x => x.key === sel.key);
  if (state.leadMode && !current().timer.runningSince && !elapsed(current())) { startTimer(); tick(); }
  const next = state.leadMode ? list[i + 1] : list.slice(i + 1).find(x => x.status === 'unasked') || list[i + 1];
  if (next) select(next.key); else { renderInterview(); toast('That was the last step. Open Debrief when you are done.'); }
}
function skip() {
  const sel = selectedItem(); if (!sel) return;
  const wasSkipped = sel.status === 'skipped';
  setStatus(sel.key, wasSkipped ? 'unasked' : 'skipped');
  if (wasSkipped) renderInterview(); else move(1);
}
function rate(key, value) {
  const c = current(), e = entryFor(c, key);
  e.rating = e.rating === value ? '' : value;
  if (e.rating && e.status !== 'asked') e.status = 'asked';
  c.notesRevision++; save(); renderInterview();
}
function startTimer(c = current()) {
  if (c.timer.runningSince) return;
  c.timer.runningSince = Date.now();
  if (!c.interviewedAt) c.interviewedAt = new Date().toISOString();
  if (!c.date) c.date = localDay();
}
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function elapsed(c = current()) { return c.timer.elapsed + (c.timer.runningSince ? Date.now() - c.timer.runningSince : 0); }

// ---------- header & views ----------
function renderHeader() {
  const c = current();
  $('header-name').textContent = displayName(c);
  $('header-role').textContent = c.role.trim();
  document.querySelectorAll('.tabs [data-view]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.view === view)));
  document.querySelectorAll('main .view').forEach(s => { s.hidden = s.dataset.view !== view; });
  const asked = c.questions.filter(q => q.status === 'asked').length;
  $('tab-interview').textContent = c.questions.length ? `Interview ${asked}/${c.questions.length}` : 'Interview';
  document.title = c.name.trim() ? `${c.name.trim()} · Interviewspace` : 'Interviewspace';
}
function go(next) {
  view = next; sessionStorage.setItem('iv-view', view);
  if (view !== 'interview') document.body.classList.remove('focus');
  renderAll(); scrollTo({top:0});
}
function renderAll() {
  renderHeader();
  if (view === 'prepare') renderPrepare();
  if (view === 'interview') renderInterview();
  if (view === 'debrief') renderDebrief();
  if (view === 'people') renderPeople();
  if (!$('role-drawer').hidden) renderRole();
}

// ---------- prepare ----------
function renderPrepare() {
  const c = current(), root = $('view-prepare');
  for (const key of ['name', 'role', 'date']) if (document.activeElement !== $(key)) $(key).value = c[key];
  $('duration').value = String([20, 30, 45, 60, 90].includes(c.duration) ? c.duration : 60);
  if (document.activeElement !== $('introduction')) $('introduction').value = state.introduction;
  if (document.activeElement !== $('about-me')) $('about-me').value = state.aboutMe;
  // My opening and About me are only for when I lead.
  for (const el of root.querySelectorAll('.lead-only')) el.hidden = !state.leadMode;
  renderResume();
  const hasPack = !!(c.questions.length || c.resumeSummary || c.experience.length);
  $('prepare-empty').hidden = hasPack;
  root.querySelector('.highlights-card').hidden = !hasPack;

  $('highlights').textContent = c.resumeSummary || 'No highlights yet.';
  $('highlights').hidden = editingHighlights; $('highlights-edit').hidden = !editingHighlights;
  $('edit-highlights').textContent = editingHighlights ? 'Done' : 'Edit';
  if (editingHighlights && document.activeElement !== $('highlights-edit')) $('highlights-edit').value = c.resumeSummary;
  $('ask-about').replaceChildren(...(c.askAbout.length ? c.askAbout.map(a => h('li', {text:a})) : [h('li', {class:'muted', text:'Nothing flagged.'})]));

  // Every role, oldest first, marked Relevant or Not relevant to this job so I know where to spend the time.
  const groups = roleGroups(c).groups, focus = groups.filter(g => g.relevant).length;
  $('experience-section').hidden = !groups.length;
  $('experience-count').textContent = groups.length ? `${groups.length} roles · ${focus} relevant` : '';
  $('experience-partial').hidden = !groups.length || c.experience.some(e => e.summary || typeof e.relevant === 'boolean');
  $('experience-grid').replaceChildren(...groups.map((g, n) => {
    const mark = g.relevant ? ['focus', 'Relevant'] : ['skim', 'Not relevant'];
    const open = () => { state.leadMode = true; c.selectedKey = `lead:role:${n}`; save(); go('interview'); };
    const flip = () => {
      let e = c.experience[g.idx];
      if (!e) { e = normalizeExperience({company:g.company, role:g.role, years:g.years, start:String(g.start || '')}); c.experience.push(e); }
      e.relevant = !g.relevant; save(); renderPrepare();
    };
    return h('div', {class:'exp ' + mark[0], vars:{'--c':companyColor(c, g.company)}},
      h('button', {class:'exp-mark ' + mark[0], type:'button', text:mark[1], title:(g.guessed ? 'Best guess from the role title. ' : '') + 'Click to change.', onclick:flip}),
      h('div', {class:'exp-main'},
        h('div', {class:'exp-head'}, h('button', {class:'exp-company link', type:'button', text:g.company, title:'Open this role in Lead mode', onclick:open}),
          g.role ? h('span', {class:'exp-role', text:g.role}) : null, g.years ? h('span', {class:'tag', text:g.years}) : null),
        g.relevanceNote ? h('div', {class:'exp-note', text:g.relevanceNote}) : null,
        g.summary ? h('div', {class:'exp-summary', text:g.summary}) : null),
      h('span', {class:'exp-count muted small', text:g.keys.length ? `${g.keys.length} question${g.keys.length > 1 ? 's' : ''}` : 'No questions'}));
  }));
  growAll(root);
}
function renderResume() {
  const file = current().resume;
  $('resume-name').textContent = file ? `${file.name} · ${(file.size / 1048576).toFixed(1)} MB` : 'No resume attached';
  $('upload-resume').textContent = file ? 'Replace' : 'Attach resume';
  $('open-resume').hidden = $('remove-resume').hidden = !file;
}

// ---------- interview ----------
function renderInterview() {
  if (view !== 'interview') return;
  const c = current(), list = items(), sel = selectedItem();
  if (sel && c.selectedKey !== sel.key) c.selectedKey = sel.key;
  renderHeader(); $('lead-toggle').setAttribute('aria-pressed', String(!!state.leadMode)); renderList(c, list, sel); renderCard(c, sel); renderContext(c, sel); renderBar(c, sel);
}
function itemClasses(i, sel) {
  return ['qitem', i.status, i.rating ? 'r-' + i.rating : '', sel && i.key === sel.key ? 'current' : '', i.kind === 'cue' ? 'cue cue-' + i.cue : '', i.kind === 'cue' && i.group ? (i.group.relevant ? 'focus' : 'skim') : '', i.kind !== 'cue' && i.leadRole ? 'in-role' : ''].filter(Boolean).join(' ');
}
function renderList(c, list, sel) {
  const cueItem = i => {
    const g = i.group, mark = g ? (g.relevant ? 'Relevant' : 'Not relevant') : '';
    return h('div', {class:itemClasses(i, sel), role:'button', tabindex:'0', 'data-key':i.key, 'aria-current':sel && i.key === sel.key ? 'true' : null,
      vars:g ? {'--c':companyColor(c, g.company)} : null,
      onclick:() => select(i.key), onkeydown:e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(i.key); } }},
      h('span', {class:'state', 'aria-hidden':'true'}),
      h('span', {class:'body'}, g
        ? [h('span', {class:'topic'}, h('b', {text:g.company}), g.years ? h('span', {class:'muted', text:` · ${g.years}`}) : null),
           g.role ? h('span', {class:'where', text:g.role}) : null, mark ? h('span', {class:'mark ' + (g.relevant ? 'focus' : 'skim'), text:mark}) : null]
        : h('span', {class:'topic', text:i.title})));
  };
  const make = i => {
    if (i.kind === 'cue') return cueItem(i);
    const q = i.q, where = i.kind === 'resume' && !state.leadMode && (q.company || q.years || q.role)
      ? h('span', {class:'where', vars:{'--c':companyColor(c, q.company)}}, q.company ? h('b', {text:q.company}) : null, q.years ? ` · ${q.years}` : '', q.role ? h('br') : null, q.role || '')
      : null;
    const more = i.kind === 'resume' ? h('button', {class:'more', type:'button', 'aria-label':`More actions for question ${i.number}`, text:'⋯',
      onclick:e => { e.stopPropagation(); questionMenu(e.currentTarget, q); }}) : null;
    return h('div', {class:itemClasses(i, sel), role:'button', tabindex:'0', 'data-key':i.key, 'aria-current':sel && i.key === sel.key ? 'true' : null,
      onclick:() => select(i.key), onkeydown:e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); select(i.key); } }},
      h('span', {class:'state', 'aria-hidden':'true'}),
      h('span', {class:'body'}, where, h('span', {class:'topic'}, `${i.number}. `, i.title,
        i.kind === 'resume' ? h('span', {class:'prio ' + i.priority, text:PRIORITY[i.priority]}) : null)),
      more);
  };
  if (state.leadMode) {
    const show = list.filter(i => i.kind !== 'general'), manager = list.filter(i => i.group === 'manager'), tech = list.filter(i => i.group === 'technical');
    $('qlist').replaceChildren(
      h('div', {class:'qgroup', text:'Run of show'}), ...showBlocks(show, make),
      h('button', {class:'btn small ghost add-q', type:'button', text:'+ Add question', onclick:addQuestion}),
      h('div', {class:'qgroup', text:'Extra: manager questions'}), ...manager.map(make),
      h('div', {class:'qgroup', text:'Extra: technical questions'}), ...tech.map(make));
    $('interview-empty').hidden = true;
    $('qlist').querySelector('.current')?.scrollIntoView({block:'nearest'});
    return;
  }
  const resume = list.filter(i => i.kind === 'resume'), manager = list.filter(i => i.group === 'manager'), tech = list.filter(i => i.group === 'technical');
  $('qlist').replaceChildren(
    h('div', {class:'qgroup', text:'Resume questions'}), ...resume.map(make),
    h('button', {class:'btn small ghost add-q', type:'button', text:'+ Add question', onclick:addQuestion}),
    h('div', {class:'qgroup', text:'Manager questions'}), ...manager.map(make),
    h('div', {class:'qgroup', text:'Technical questions'}), ...tech.map(make));
  $('interview-empty').hidden = true;
  $('qlist').querySelector('.current')?.scrollIntoView({block:'nearest'});
}
// Each role and its questions sit together in one block, so the order is easy to follow.
function showBlocks(show, make) {
  const out = []; let block = null;
  for (const i of show) {
    if (i.kind === 'cue' && i.cue === 'role') { block = h('div', {class:'role-block ' + (i.group?.relevant ? 'focus' : 'skim'), vars:{'--c':companyColor(current(), i.group?.company)}}, make(i)); out.push(block); }
    else if (i.kind === 'cue') { block = null; out.push(make(i)); } else if (block && i.leadRole) block.append(make(i));
    else { block = null; out.push(make(i)); }
  }
  return out;
}
const PRIORITY = {must:'Must', should:'Should', optional:'Optional'};
function questionMenu(anchor, q) {
  const c = current(), i = c.questions.indexOf(q);
  const setPriority = p => () => { q.priority = p; save(); renderInterview(); };
  const swap = d => () => { const j = i + d; [c.questions[i], c.questions[j]] = [c.questions[j], c.questions[i]]; save(); renderInterview(); };
  showMenu(anchor, [
    {label:(q.priority === 'must' ? '✓ ' : '') + 'Must ask', action:setPriority('must')},
    {label:(q.priority === 'should' ? '✓ ' : '') + 'Should ask', action:setPriority('should')},
    {label:(q.priority === 'optional' ? '✓ ' : '') + 'Optional', action:setPriority('optional')}, '-',
    {label:'Move up', disabled:i <= 0, action:swap(-1)},
    {label:'Move down', disabled:i >= c.questions.length - 1, action:swap(1)}, '-',
    {label:'Remove question', danger:true, action:() => {
      c.questionArchive.push({...q, archivedAt:new Date().toISOString()});
      c.questions.splice(i, 1);
      const next = c.questions[i] || c.questions[i - 1];
      c.selectedKey = next ? 'q:' + next.id : null; save(); renderInterview(); toast('Question removed. Its notes are kept in the archive.');
    }}]);
}
function addQuestion() {
  const c = current(), q = normalizeQuestion({id:uid(), title:'Custom question', text:'', manual:true, priority:'should', minutes:5});
  c.questions.push(q); c.selectedKey = 'q:' + q.id; editingText = true; save(); renderInterview();
}
function insertLine(prefix) {
  const ta = $('notes'); if (!ta) return;
  const pos = document.activeElement === ta ? ta.selectionStart : ta.value.length;
  const before = ta.value.slice(0, pos), after = ta.value.slice(pos);
  const text = (before && !before.endsWith('\n') ? '\n' : '') + prefix;
  ta.value = before + text + after;
  ta.focus(); ta.selectionStart = ta.selectionEnd = (before + text).length;
  ta.dispatchEvent(new Event('input'));
}
function cueNotes(c, sel) {
  const notes = h('textarea', {id:'notes', class:'grow notes', rows:'5', 'aria-label':'Notes',
    placeholder:sel.cue === 'theirs' ? 'What did they ask? It shows what they care about.' : 'Notes…',
    oninput:e => { grow(e.target); entryFor(c, sel.key).notes = e.target.value; c.notesRevision++; save(); }});
  notes.value = sel.notes || '';
  return notes;
}
function navRow(sel, extra = null) {
  const list = items(), index = list.findIndex(x => x.key === sel.key);
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const next = list[index + 1];
  return h('div', {class:'nav'},
    h('button', {class:'btn', type:'button', text:'← Previous', disabled:index <= 0, onclick:() => move(-1), title:'Previous (←)'}),
    extra, h('span', {class:'spacer'}),
    next && state.leadMode ? h('span', {class:'muted small next-up', text:`Next: ${next.kind === 'cue' ? next.title : next.number + '. ' + next.title}`}) : null,
    h('button', {class:'btn primary', type:'button', onclick:askedNext, title:'Go to the next step'},
      'Next →', h('span', {class:'kbd', text:mac ? '⌘↵' : 'Ctrl+↵'})));
}
function renderCueCard(c, sel) {
  const g = sel.group, chips = [h('span', {class:'tag company', text:'Lead'})];
  if (g) {
    chips.push(h('span', {class:'tag company', vars:{'--c':companyColor(c, g.company)}, text:g.company}));
    if (g.role) chips.push(h('span', {class:'tag', text:g.role}));
    if (g.years) chips.push(h('span', {class:'tag', text:g.years}));
    chips.push(h('span', {class:'tag ' + (g.relevant ? 'good' : 'bad'), text:g.relevant ? 'Relevant' : 'Not relevant'}));
  }
  const probes = g ? h('div', {class:'probes'}, h('h3', {text:'Ask about any role'}),
    ...ROLE_PROBES.map(p => h('button', {class:'dig-chip', type:'button', text:p, title:'Add to notes', onclick:() => insertLine(`↳ asked: ${p}\n`)}))) : null;
  $('qcard').replaceChildren(
    h('div', {class:'chips'}, ...chips),
    h('p', {class:'qtopic', text:g ? `Role · ${roleLabel(g)}` : sel.title}),
    h('div', {class:'say'}, h('h3', {text:'Say'}), ...sel.say.map(line => h('p', {class:'say-line', text:line}))),
    h('p', {class:'tip', text:sel.tip}),
    ...[probes, cueNotes(c, sel), navRow(sel)].filter(Boolean));
  growAll($('qcard'));
}
function renderCard(c, sel) {
  const card = $('qcard');
  if (!sel) { card.replaceChildren(h('p', {class:'muted', text:'No questions.'})); return; }
  if (sel.kind === 'cue') { renderCueCard(c, sel); return; }
  const q = sel.q, item = sel.item, chips = [];
  if (sel.kind === 'resume') {
    if (q.company) chips.push(h('span', {class:'tag company', vars:{'--c':companyColor(c, q.company)}, text:q.company}));
    if (q.role) chips.push(h('span', {class:'tag', text:q.role}));
    if (q.years) chips.push(h('span', {class:'tag', text:q.years}));
    if (q.page) chips.push(h('span', {class:'tag', text:`p.${q.page}`}));
    chips.push(h('span', {class:'tag prio-tag ' + q.priority, text:{must:'Must ask', should:'Should ask', optional:'Optional'}[q.priority]}));
  } else chips.push(h('span', {class:'tag company', text:sel.group === 'technical' ? 'Technical' : 'Manager'}));
  if (sel.competency) chips.push(h('span', {class:'tag', text:sel.competency}));
  chips.push(h('span', {class:'muted small', text:`${sel.minutes} min`}));

  const entry = sel.kind === 'resume' ? q : c.generalResponses[item.id];
  const textNode = editingText
    ? h('div', {}, h('textarea', {id:'qtext-edit', class:'grow qtext-edit', rows:'2', 'aria-label':'Question text', oninput:e => {
        grow(e.target); const en = entryFor(c, sel.key);
        if (sel.kind === 'resume') en.text = e.target.value;
        else en.text = e.target.value.trim() === item.text ? '' : e.target.value;
        save();
      }}), h('button', {class:'btn small', type:'button', text:'Done', onclick:() => {
        editingText = false; const en = entryFor(c, sel.key);
        if (sel.kind === 'resume' && en.manual && (!en.title || en.title === 'Custom question')) en.title = en.text.split(/[.?!\n]/)[0].trim().slice(0, 60) || 'Custom question';
        save(); renderInterview(); }}))
    : h('p', {class:'qtext', text:sel.text || 'Write the question…'});

  const rateRow = h('div', {class:'rate', role:'group', 'aria-label':'Rate the answer'}, h('span', {class:'label', text:'Answer'}),
    ...[['strong', 'Strong'], ['mixed', 'Mixed'], ['weak', 'Weak']].map(([r, label], n) =>
      h('button', {type:'button', 'data-r':r, 'aria-pressed':String(sel.rating === r), title:`${label} (${n + 1})`, text:label, onclick:() => rate(sel.key, r)})));

  const tagbar = h('div', {class:'tagbar'},
    h('button', {type:'button', text:'👍 Strength', onclick:() => insertLine('👍 ')}),
    h('button', {type:'button', text:'⚠ Concern', onclick:() => insertLine('⚠ ')}),
    h('button', {type:'button', text:'❓ Unclear', onclick:() => insertLine('❓ ')}));

  const notes = h('textarea', {id:'notes', class:'grow notes', rows:'7', 'aria-label':'Notes', placeholder:'Notes… tag a strength, concern or open point with the buttons above.',
    oninput:e => {
      grow(e.target); const en = entryFor(c, sel.key); en.notes = e.target.value; c.notesRevision++;
      if (en.status === 'unasked' && e.target.value.trim()) {
        en.status = 'asked';
        const li = $('qlist').querySelector(`[data-key="${CSS.escape(sel.key)}"]`); if (li) li.className = itemClasses({...sel, status:'asked'}, sel);
        renderBar(c, selectedItem()); renderHeader();
      }
      save();
    }});
  notes.value = entry?.notes || '';

  const nav = navRow(sel, [
    h('button', {class:'btn ghost', type:'button', text:sel.status === 'skipped' ? 'Unskip' : 'Skip', onclick:skip, title:'Skip (S)'}),
    sel.status === 'asked' ? h('button', {class:'btn ghost small', type:'button', text:'Mark not asked', onclick:() => { setStatus(sel.key, 'unasked'); renderInterview(); }}) : null]);

  card.replaceChildren(
    h('div', {class:'chips'}, ...chips),
    h('div', {class:'card-head'}, h('p', {class:'qtopic', text:`Question ${sel.number} · ${sel.title}`}),
      editingText ? null : h('button', {class:'link small', type:'button', text:'Edit question', onclick:() => { editingText = true; renderInterview(); }})),
    ...[textNode, rateRow, tagbar, notes, nav].filter(Boolean));
  if (editingText) { const ta = $('qtext-edit'); ta.value = sel.text; requestAnimationFrame(() => { grow(ta); ta.focus(); }); }
  growAll(card);
}
const bullets = values => h('ul', {class:'bullets'}, ...values.map(v => h('li', {text:v})));
function renderContext(c, sel) {
  const box = $('qcontext');
  if (!sel) { box.replaceChildren(); return; }
  const parts = [];
  // Lead mode: what to focus on in this role, and ready phrases for steering. Always visible, nothing to click.
  if (state.leadMode) {
    const role = sel.kind === 'cue' ? sel.group : sel.leadRole;
    if (sel.kind === 'cue' && role && (role.summary || role.relevanceNote)) parts.push(h('div', {class:'box ' + (role.relevant === false ? 'skim' : 'resume')},
      h('h3', {text:role.relevant === false ? 'Keep short' : role.relevant ? 'Focus' : 'From the resume'}),
      role.relevanceNote ? h('p', {class:'small strong', text:role.relevanceNote}) : null, role.summary ? h('p', {class:'small', text:role.summary}) : null));
    const cue = sel.kind === 'cue' ? sel.cue : role || sel.kind === 'resume' ? 'role' : '';
    const steer = STEER_FOR[cue] || [];
    if (steer.length) parts.push(h('div', {class:'box steer'}, h('h3', {text:'If they…'}),
      ...steer.map(id => { const [when, phrase] = steerText(id, role?.company); return h('div', {class:'steer-item'}, h('b', {text:when}), h('span', {text:`“${phrase}”`})); })));
    if (sel.kind === 'cue') { box.replaceChildren(...parts); return; }
  }
  const src = sel.kind === 'resume' ? sel.q : sel.item;
  if (sel.kind === 'resume') {
    const q = sel.q, statement = q.resumeQuote || q.claim;
    if (statement || q.resumeContextNote) parts.push(h('div', {class:'box resume'}, h('h3', {text:'From the resume'}),
      statement ? h('blockquote', {text:q.resumeQuote ? `“${statement}”` : statement}) : null,
      q.resumeContextNote ? h('p', {class:'small', text:q.resumeContextNote}) : null,
      h('div', {class:'src', text:[q.page ? `Page ${q.page}` : '', q.company, q.role].filter(Boolean).join(' · ')})));
  }
  const why = sel.kind === 'resume' ? src.purpose : src.why;
  if (why) parts.push(h('div', {class:'box why'}, h('h3', {text:'Why ask'}), h('p', {class:'small', text:why})));
  if (src.listenFor?.length) parts.push(h('div', {class:'box listen'}, h('h3', {text:'Listen for'}), bullets(src.listenFor)));
  if (src.redFlags?.length) parts.push(h('div', {class:'box flags'}, h('h3', {text:'Red flags'}), bullets(src.redFlags)));
  if (src.answer) parts.push(h('details', {class:'box answer'}, h('summary', {text:'Show answer'}), h('p', {text:src.answer})));
  const dig = [...new Set(src.digDeeper || [])];
  if (dig.length) parts.push(h('div', {class:'box dig'}, h('h3', {text:'Dig deeper'}),
    ...dig.map(d => h('button', {class:'dig-chip', type:'button', text:d, title:'Add to notes', onclick:() => insertLine(`↳ asked: ${d}\n`)}))));
  box.replaceChildren(...parts);
}
const gapBefore = (it, prev) => it.kind === 'general' ? prev.group !== it.group : state.leadMode && it.kind === 'cue' && it.cue !== 'about';
function renderBar(c, sel) {
  const e = elapsed(c);
  $('timer-display').textContent = fmtTime(e);
  $('timer-budget').textContent = `/ ${c.duration} min`;
  $('timer-toggle').textContent = c.timer.runningSince ? 'Pause' : e ? 'Resume' : 'Start';
  const all = items();
  $('progress-dots').replaceChildren(...all.map((it, n) => h('button', {type:'button',
    class:[it.status, it.rating, it.kind === 'cue' ? 'cue' : '', sel && sel.key === it.key ? 'current' : '', n && gapBefore(it, all[n - 1]) ? 'gap' : ''].filter(Boolean).join(' '),
    title:it.kind === 'cue' ? it.title : `${it.number}. ${it.title}`, 'aria-label':it.kind === 'cue' ? `Step: ${it.title}` : `Question ${it.number}: ${it.status}${it.rating ? ', ' + it.rating : ''}`, onclick:() => select(it.key)})));
  // Pacing: elapsed time against the plan (5 minutes of opening, then each question's minutes).
  let pace = '';
  if (e > 0 && sel?.kind === 'resume') {
    const i = c.questions.findIndex(q => q.id === sel.q.id);
    const behind = Math.floor(e / 60000) - (5 + c.questions.slice(0, i).reduce((s, q) => s + q.minutes, 0));
    if (behind > 2) pace = `Behind by ${behind} min`;
  }
  $('pace').hidden = !pace; $('pace').textContent = pace;
}
function tick() {
  clearInterval(tickTimer);
  if (current().timer.runningSince) tickTimer = setInterval(() => { if (view === 'interview') renderBar(current(), selectedItem()); }, 1000);
}

// ---------- lead mode ----------
function toggleLead() {
  const c = current();
  state.leadMode = !state.leadMode;
  // Starting to lead a fresh interview: begin at the opening.
  if (state.leadMode && !c.lead.done.length && !c.questions.some(q => q.status !== 'unasked')) c.selectedKey = 'lead:welcome';
  save(); renderInterview();
}

// ---------- people ----------
const CALLS = [['pass', 'Pass'], ['fail', 'Not passed']];
function setDecision(c, value) {
  c.decision = c.decision === value ? '' : value; changeSequence++;
  saveNow().then(() => autoBackup(true));
}
function decisionButtons(c, onChange) {
  return CALLS.map(([value, label]) => h('button', {type:'button', role:'radio', class:'call ' + value, 'aria-checked':String(c.decision === value), text:label,
    onclick:() => { setDecision(c, value); onChange(); }}));
}
function renderPeople() {
  const rows = peopleList(state), byId = new Map(state.candidates.map(c => [c.id, c]));
  const passed = rows.filter(r => r.decision === 'pass').length, failed = rows.filter(r => r.decision === 'fail').length;
  $('people-count').textContent = rows.length ? `${rows.length} people · ${passed} passed · ${failed} not passed · ${rows.length - passed - failed} undecided` : '';
  $('people-empty').hidden = !!rows.length; $('people-table').hidden = !rows.length;
  $('people-body').replaceChildren(...rows.map(r => {
    const c = byId.get(r.id);
    const open = async () => { state.currentId = r.id; editingText = false; dropBlank(); changeSequence++; await saveNow(); go('debrief'); tick(); };
    return h('tr', {class:r.decision ? 'row-' + r.decision : null},
      h('th', {scope:'row'}, h('button', {class:'link', type:'button', text:r.name, title:'Open this interview', onclick:open})),
      h('td', {text:r.role || '-'}),
      h('td', {text:r.date ? fmtDate(r.date) : '-'}),
      h('td', {text:r.recommendation || '-', class:r.recommendation ? null : 'muted'}),
      h('td', {}, h('div', {class:'decision', role:'radiogroup', 'aria-label':`Call for ${r.name}`}, ...decisionButtons(c, renderPeople))));
  }));
}

// ---------- debrief ----------
const AI_OPTIONS = {type:'tldr', format:'plain-text', length:'short', expectedInputLanguages:['en'], outputLanguage:'en'};
const AI_BLOCK = /AI overview \(on-device\)\n(?:.+\n)*\n?/;
function withAIBlock(summary, text) {
  if (!text) return summary;
  const block = ['AI overview (on-device)', ...text.replace(/\n\s*\n/g, '\n').trim().split('\n')];
  return [summary, '', ...block].join('\n');
}
const generatedSummary = c => withAIBlock(buildSummary(c), c.aiOverview || '');
// Keeps the summary fresh until the interviewer edits it; returns true if it was edited (and so left alone).
function refreshSummary(force = false) {
  const c = current(), edited = !!c.summaryText && c.summaryText !== c.summaryGenerated;
  if (force || !edited) {
    const fresh = generatedSummary(c);
    if (fresh !== c.summaryText) { c.summaryText = fresh; c.summaryGenerated = fresh; c.summaryGeneratedAt = new Date().toISOString(); save(); }
  }
  return edited && !force;
}
function renderDebrief() {
  const c = current();
  refreshSummary();
  $('recommendation').replaceChildren(...RECOMMENDATIONS.map(r => h('button', {type:'button', role:'radio', 'aria-checked':String(c.recommendation === r), text:r,
    onclick:() => { c.recommendation = c.recommendation === r ? '' : r; save(); renderDebrief(); }})));
  $('decision').replaceChildren(...decisionButtons(c, renderDebrief));
  const card = scorecard(c);
  $('scorecard').replaceChildren(...(card.length ? card.map(s => h('li', {}, h('span', {text:s.name}), h('span', {class:`tag ${s.label.replace(/\s/g, '')}`, text:s.label})))
    : [h('li', {class:'muted', text:'Add must-haves in Role ▸ to see coverage.'})]));
  const answered = interviewItems(c).filter(i => i.status !== 'unasked' || i.rating), stepNotes = leadNotes(c);
  $('answers').replaceChildren(...stepNotes.map(n => h('li', {},
    h('span', {}, h('button', {type:'button', text:n.title, onclick:() => { state.leadMode = true; c.selectedKey = n.key; go('interview'); }})),
    h('span', {class:'muted small', text:'Notes'}))),
    ...(answered.length ? answered.map(i => h('li', {},
    h('span', {}, h('button', {type:'button', text:`${i.number}. ${i.title}`, onclick:() => { c.selectedKey = i.key; go('interview'); }})),
    i.status === 'skipped' ? h('span', {class:'tag', text:'Skipped'}) : i.rating ? h('span', {class:`tag ${i.rating}`, text:i.rating[0].toUpperCase() + i.rating.slice(1)}) : h('span', {class:'muted small', text:'Not rated'})))
    : [h('li', {class:'muted', text:'Nothing asked yet.'})]));
  if (document.activeElement !== $('summary')) $('summary').value = c.summaryText;
  renderAI(); renderEarlierNotes(c); autoBackup(true);
  growAll($('view-debrief'));
}
async function checkAI() {
  if (!('Summarizer' in self)) { ai.status = 'unsupported'; return; }
  try { ai.status = await self.Summarizer.availability(AI_OPTIONS); } catch { ai.status = 'unavailable'; }
}
function renderAI() {
  const row = $('ai-row'), c = current();
  if (ai.status === null) { row.hidden = true; return; }
  row.hidden = false;
  const hasNotes = !!notesForAI(c).trim();
  const downloading = ai.progress !== null && ai.progress < 1;
  if (ai.busy) { row.replaceChildren(h('span', {text:downloading ? 'Downloading on-device AI…' : 'Writing AI overview…'}), ...(downloading ? [h('progress', {max:'1', value:String(ai.progress)})] : [])); return; }
  if (ai.status === 'available') row.replaceChildren(h('span', {text:'On-device AI is ready. Notes never leave this computer.'}),
    h('button', {class:'btn small', type:'button', disabled:!hasNotes, text:c.aiOverview ? 'Redo AI overview' : '✨ Add AI overview', onclick:runAI}));
  else if (ai.status === 'downloadable' || ai.status === 'downloading') row.replaceChildren(h('span', {text:'Chrome can run AI on this computer. Notes never leave it.'}),
    h('button', {class:'btn small', type:'button', disabled:!hasNotes, text:'Enable on-device AI (one-time download)', onclick:runAI}));
  else row.replaceChildren(h('span', {class:'muted', text:'On-device AI isn’t available in this browser. The summary is built from your ratings and notes.'}));
}
async function runAI() {
  const c = current(), text = notesForAI(c);
  if (!text.trim()) { toast('Add notes or ratings first.'); return; }
  ai.busy = true; ai.progress = null; renderAI();
  let summarizer;
  try {
    // Chrome's built-in Summarizer runs on this device; nothing is sent to a server.
    summarizer = await self.Summarizer.create({...AI_OPTIONS,
      sharedContext:`Private notes an interviewer took during a job interview for the role "${c.role || 'open role'}". Ratings are the interviewer's own.`,
      monitor(m) { m.addEventListener('downloadprogress', e => { ai.progress = e.loaded; renderAI(); }); }});
    const out = await summarizer.summarize(text.slice(0, 12000), {context:'Summarize the candidate\'s strengths and concerns. Use only what the notes say.'});
    c.aiOverview = String(out || '').trim();
    if (refreshSummary()) { c.summaryText = withAIBlock(c.summaryText.replace(AI_BLOCK, ''), c.aiOverview); toast('AI overview added to your edited summary.'); }
    save();
  } catch (error) { toast(`On-device AI could not run: ${error?.message || 'unknown error'}`); }
  finally { summarizer?.destroy?.(); ai.busy = false; ai.progress = null; await checkAI(); if (view === 'debrief') renderDebrief(); }
}
function renderEarlierNotes(c) {
  const sections = [['Listening notes', c.listeningNotes], ['Questions for my turn', c.questionsForMyTurn], ['Strengths', c.strengths], ['Concerns', c.concerns], ['Impression', c.impression], ['Next steps', c.nextSteps]];
  const followups = [...c.questions.filter(q => q.followup.trim()).map(q => `${q.title}: ${q.followup.trim()}`),
    ...Object.entries(c.generalResponses).filter(([, e]) => e.followup?.trim()).map(([id, e]) => `${generalBank.find(g => g.id === id)?.title || id}: ${e.followup.trim()}`)];
  if (followups.length) sections.push(['Follow-ups', followups.join('\n')]);
  const filled = sections.filter(([, v]) => String(v || '').trim());
  $('earlier-notes').hidden = !filled.length;
  $('earlier-notes-body').replaceChildren(h('div', {class:'legacy'}, h('p', {class:'muted small', text:'Notes from the earlier version of Interviewspace.'}),
    ...filled.flatMap(([title, value]) => [h('h3', {text:title}), h('p', {text:value})])));
}

// ---------- role drawer ----------
function renderRole() {
  const c = current();
  $('role-title').textContent = c.role.trim() || 'Role';
  $('role-view').hidden = roleEditing; $('role-form').hidden = !roleEditing;
  $('role-edit').textContent = roleEditing ? 'Done' : 'Edit';
  if (roleEditing) {
    $('role-profile').replaceChildren(new Option('Choose a saved role…', ''), ...state.roleProfiles.map(p => new Option(p.title || 'Untitled role', p.id)));
    for (const key of ['jobDescription', 'mustHaves', 'seniority', 'companyContext']) if (document.activeElement !== $(key)) $(key).value = c[key];
    growAll($('role-form'));
    return;
  }
  const must = c.mustHaves.split('\n').map(s => s.replace(/^[-•*●\s]+/, '').trim()).filter(Boolean);
  const parts = [];
  if (c.seniority.trim()) parts.push(h('h3', {text:'Seniority'}), h('p', {text:c.seniority}));
  parts.push(h('h3', {text:'Length'}), h('p', {text:`${c.duration} minutes`}));
  if (must.length) parts.push(h('h3', {text:'Must-haves'}), bullets(must));
  if (c.jobDescription.trim()) parts.push(h('h3', {text:'Job description'}), h('p', {text:c.jobDescription}));
  if (c.companyContext.trim()) parts.push(h('h3', {text:'Company context'}), h('p', {text:c.companyContext}));
  if (!must.length && !c.jobDescription.trim()) parts.push(h('p', {class:'muted', text:'No role details yet. Import a pack or choose Edit.'}));
  $('role-view').replaceChildren(...parts);
}
function openRole() { $('role-drawer').hidden = false; $('role-open').setAttribute('aria-expanded', 'true'); roleEditing = false; renderRole(); $('role-close').focus(); }
function closeRole() { $('role-drawer').hidden = true; $('role-open').setAttribute('aria-expanded', 'false'); $('role-open').focus(); }

// ---------- candidates ----------
const stats = c => `${c.questions.length} questions · ${c.questions.filter(q => q.status === 'asked').length} asked`;
function renderCandidates() {
  const sorted = [...state.candidates].sort((a, b) => String(b.packImportedAt || b.date || '').localeCompare(String(a.packImportedAt || a.date || '')));
  $('candidate-list').replaceChildren(...sorted.map(c => {
    const open = async () => {
      state.currentId = c.id; editingText = false; dropBlank(); changeSequence++; await saveNow();
      $('candidate-dialog').close(); renderAll(); tick();
    };
    const history = c.packHistory.length ? h('details', {class:'history'}, h('summary', {text:`Earlier packs (${c.packHistory.length})`}),
      h('ul', {}, ...c.packHistory.map((p, i) => h('li', {}, h('span', {text:`${fmtDate(p.savedAt || p.packImportedAt) || 'Earlier'} · ${stats(p)}`}),
        h('button', {class:'btn small', type:'button', text:'Restore', onclick:() => {
          if (!confirm(`Restore this earlier pack for ${displayName(c)}? The current version moves to Earlier packs.`)) return;
          state = restoreFromHistory(state, c.id, i); state.currentId = c.id; save(); $('candidate-dialog').close(); renderAll(); toast('Earlier pack restored.');
        }}))))) : null;
    return h('li', {class:c.id === state.currentId ? 'current' : null},
      h('div', {class:'cand-row'}, h('button', {class:'who', type:'button', onclick:open},
        h('strong', {text:displayName(c)}), h('span', {text:[c.role, fmtDate(c.date), stats(c)].filter(Boolean).join(' · ')})),
        h('button', {class:'btn small', type:'button', text:c.id === state.currentId ? 'Open' : 'Switch', onclick:open})), history);
  }));
}
// A new interview I never typed anything into is not kept once I leave it.
function dropBlank() {
  const before = state.candidates.length;
  state.candidates = state.candidates.filter(x => x.id === state.currentId || hasCandidateContent(x));
  return before !== state.candidates.length;
}
function newInterview() {
  if (hasCandidateContent(current())) { const fresh = newCandidate(); state.candidates.push(fresh); state.currentId = fresh.id; }
  save(); if ($('candidate-dialog').open) $('candidate-dialog').close(); go('prepare'); $('name').focus();
}
function deleteInterview() {
  const c = current();
  if (!confirm(`Delete the interview for ${displayName(c)}? Its notes and earlier packs are removed from this device. This cannot be undone.`)) return;
  state.candidates = state.candidates.filter(x => x.id !== c.id);
  if (!state.candidates.length) state.candidates.push(newCandidate());
  state.currentId = state.candidates[0].id; changeSequence++; saveNow(); renderAll(); toast('Interview deleted.');
}

// ---------- import ----------
function openImport() {
  pendingPack = null; $('import-error').hidden = true; $('import-preview').hidden = true; $('import-entry').hidden = false; $('import-text').value = '';
  $('import-dialog').showModal();
}
function previewPack(text) {
  $('import-error').hidden = true;
  try {
    const pack = parsePack(text), issues = importIssues(pack, current(), state);
    pendingPack = pack;
    const minutes = pack.questions.reduce((s, q) => s + q.minutes, 0);
    $('import-entry').hidden = true;
    $('import-preview').replaceChildren(h('div', {class:'preview-sum'},
      h('strong', {text:`${pack.candidate.name} · ${pack.candidate.role}`}),
      h('span', {class:'muted', text:`${pack.questions.length} questions · ${minutes} min · pack format ${pack.schemaVersion}`}),
      ...issues.warnings.map(w => h('div', {class:'warn', text:w}))),
      h('div', {class:'nav'}, h('button', {class:'btn ghost', type:'button', text:'Back', onclick:() => { $('import-preview').hidden = true; $('import-entry').hidden = false; pendingPack = null; }}),
        h('span', {class:'spacer'}), h('button', {class:'btn primary', type:'button', text:'Import', onclick:applyImport})));
    $('import-preview').hidden = false;
    $('import-preview').querySelector('.btn.primary').focus();
  } catch (error) { pendingPack = null; $('import-error').textContent = error.message; $('import-error').hidden = false; }
}
async function applyImport() {
  if (!pendingPack) return;
  state = importGuideIntoWorkspace(state, pendingPack); pendingPack = null; editingText = false;
  $('import-dialog').close(); view = 'prepare'; sessionStorage.setItem('iv-view', view);
  changeSequence++; await saveNow(); renderAll(); tick(); toast(`Pack imported for ${displayName(current())}.`);
}
async function readPackFile(file) {
  if (!file) return;
  if (file.size > 3000000) { $('import-error').textContent = 'Choose an interview pack smaller than 3 MB.'; $('import-error').hidden = false; return; }
  previewPack(await file.text());
}

// ---------- backup ----------
async function backup() {
  try { await saveNow(); download(await encodeBackup(state), `interviewspace-backup-${new Date().toISOString().slice(0, 10)}.json`); toast('Backup downloaded.'); }
  catch { toast('Could not create the backup.'); }
}
async function restoreFile(file) {
  if (!file) return;
  if (file.size > 100000000) { toast('Choose a workspace backup smaller than 100 MB.'); return; }
  try {
    pendingBackup = decodeBackup(await file.text());
    $('restore-preview').replaceChildren(h('p', {class:'muted small', text:'Restore adds these interviews. Interviews for the same person are merged; older versions go to Earlier packs. Nothing is deleted.'}),
      h('ul', {class:'bullets'}, ...pendingBackup.candidates.map(c => h('li', {text:`${displayName(c)} · ${c.role || 'No role'} · ${stats(c)}${c.resume ? ' · resume' : ''}`}))));
    $('restore-dialog').showModal();
  } catch (error) { pendingBackup = null; toast(error.message); }
}
function confirmRestore() {
  if (!pendingBackup) return;
  const ids = new Set(state.candidates.map(c => c.id));
  for (const c of pendingBackup.candidates) { if (ids.has(c.id)) c.id = uid(); ids.add(c.id); }
  const merged = consolidate([...state.candidates, ...pendingBackup.candidates], state.currentId);
  state.candidates = merged.candidates; state.currentId = merged.currentId;
  if (!state.introduction.trim()) state.introduction = pendingBackup.introduction;
  for (const p of pendingBackup.roleProfiles) if (!state.roleProfiles.some(x => x.title === p.title)) state.roleProfiles.push(p);
  pendingBackup = null; $('restore-dialog').close(); save(); renderAll(); toast('Backup restored.');
}

// ---------- automatic backups (to a folder on this computer) ----------
// The folder handle stays in this browser's storage; files never leave the computer.
const backupDir = {handle:null, permission:'', lastAt:0, busy:false};
async function checkBackupDir() {
  if (!db) return;
  try { backupDir.handle = await dbGet('backupDir') || null; } catch { backupDir.handle = null; }
  backupDir.permission = backupDir.handle ? await backupDir.handle.queryPermission({mode:'readwrite'}).catch(() => 'denied') : '';
  renderBackupStatus();
}
function renderBackupStatus() {
  const b = $('backup-status');
  if (!('showDirectoryPicker' in self) || !db) { b.hidden = true; return; }
  b.hidden = false;
  const time = backupDir.lastAt ? new Date(backupDir.lastAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) : '';
  if (!backupDir.handle) { b.className = 'backup-pill warn'; b.textContent = 'Set up backups'; b.title = 'Choose a folder for automatic backups'; }
  else if (backupDir.permission !== 'granted') { b.className = 'backup-pill warn'; b.textContent = 'Backups paused · resume'; b.title = `Allow backups to “${backupDir.handle.name}” again`; }
  else { b.className = 'backup-pill'; b.textContent = time ? `Backed up ${time}` : 'Backups on'; b.title = `Backups go to “${backupDir.handle.name}”. Click to back up now.`; }
}
async function chooseBackupFolder() {
  if (!('showDirectoryPicker' in self)) { toast('Automatic backups need Chrome or Edge. Use ⋯ → Back up workspace instead.'); return; }
  try {
    const handle = await self.showDirectoryPicker({id:'interviewspace-backups', mode:'readwrite', startIn:'documents'});
    await dbPut('backupDir', handle);
    backupDir.handle = handle; backupDir.permission = 'granted';
    await writeBackup(); toast(`Backups will be saved to “${handle.name}”.`);
  } catch (error) { if (error?.name !== 'AbortError') toast('Could not use that folder.'); }
}
async function backupPillClick() {
  if (!backupDir.handle) return chooseBackupFolder();
  if (backupDir.permission !== 'granted') {
    backupDir.permission = await backupDir.handle.requestPermission({mode:'readwrite'}).catch(() => 'denied');
    if (backupDir.permission !== 'granted') { renderBackupStatus(); toast('Backups stay paused until you allow the folder.'); return; }
  }
  await saveNow(); await writeBackup(); if (backupDir.permission === 'granted') toast('Backed up.');
}
// Writes two files: one that always holds the latest state, and one per day as history.
// Debounced: important moments (Debrief, a Pass / Not passed call) back up within seconds, typing at most every 2 minutes.
function autoBackup(force = false) {
  if (!backupDir.handle || backupDir.permission !== 'granted') return Promise.resolve();
  const wait = force ? 1500 : Math.max(1500, 120000 - (Date.now() - backupDir.lastAt));
  if (backupDir.timer && backupDir.due <= Date.now() + wait) return Promise.resolve();
  clearTimeout(backupDir.timer); backupDir.due = Date.now() + wait;
  return new Promise(resolve => { backupDir.timer = setTimeout(() => { backupDir.timer = null; writeBackup().then(resolve); }, wait); });
}
async function writeBackup() {
  if (!backupDir.handle || backupDir.permission !== 'granted') return;
  if (backupDir.busy) { setTimeout(() => autoBackup(true), 0); return; }
  backupDir.busy = true;
  try {
    const text = await encodeBackup(state);
    for (const name of ['interviewspace-backup-latest.json', `interviewspace-backup-${localDay()}.json`]) {
      const file = await backupDir.handle.getFileHandle(name, {create:true}), out = await file.createWritable();
      await out.write(text); await out.close();
    }
    backupDir.lastAt = Date.now();
  } catch (error) {
    backupDir.permission = error?.name === 'NotAllowedError' ? 'prompt' : backupDir.permission;
    toast('Automatic backup failed. Use ⋯ → Back up workspace.');
  } finally { backupDir.busy = false; renderBackupStatus(); }
}

// ---------- events ----------
function bind() {
  document.querySelectorAll('.tabs [data-view]').forEach(b => b.addEventListener('click', () => go(b.dataset.view)));
  $('candidate-switch').addEventListener('click', () => { renderCandidates(); $('candidate-dialog').showModal(); });
  $('new-candidate').addEventListener('click', newInterview);
  $('import-pack').addEventListener('click', openImport);
  document.querySelectorAll('[data-action=import]').forEach(b => b.addEventListener('click', openImport));
  document.querySelectorAll('dialog [data-close]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));
  $('more-menu').addEventListener('click', e => showMenu(e.currentTarget, [
    {label:'New interview', action:newInterview},
    {label:'Back up workspace', action:backup},
    {label:'Restore backup…', action:() => $('backup-file').click()},
    {label:backupDir.handle ? `Change backup folder (${backupDir.handle.name})…` : 'Set up automatic backups…', action:chooseBackupFolder}, '-',
    {label:'Delete this interview', danger:true, action:deleteInterview}]));
  $('role-open').addEventListener('click', () => $('role-drawer').hidden ? openRole() : closeRole());
  $('role-close').addEventListener('click', closeRole);
  $('role-edit').addEventListener('click', () => { roleEditing = !roleEditing; renderRole(); });

  // Prepare
  for (const key of ['name', 'role', 'date']) $(key).addEventListener('input', e => { current()[key] = e.target.value; renderHeader(); save(); });
  $('duration').addEventListener('change', e => { current().duration = Number(e.target.value) || 60; save(); renderPrepare(); });
  $('introduction').addEventListener('input', e => { state.introduction = e.target.value; grow(e.target); save(); });
  $('reset-opening').addEventListener('click', () => {
    if (state.introduction !== DEFAULT_OPENING && !confirm('Replace your opening with the default text?')) return;
    state.introduction = DEFAULT_OPENING; $('introduction').value = DEFAULT_OPENING; grow($('introduction')); save(); if (view === 'interview') renderInterview();
  });
  $('about-me').addEventListener('input', e => { state.aboutMe = e.target.value; grow(e.target); save(); });
  $('reset-about').addEventListener('click', () => {
    if (state.aboutMe !== DEFAULT_ABOUT && !confirm('Replace your About me text with the default?')) return;
    state.aboutMe = DEFAULT_ABOUT; $('about-me').value = DEFAULT_ABOUT; grow($('about-me')); save();
  });
  $('edit-highlights').addEventListener('click', () => { editingHighlights = !editingHighlights; renderPrepare(); if (editingHighlights) { grow($('highlights-edit')); $('highlights-edit').focus(); } });
  $('highlights-edit').addEventListener('input', e => { current().resumeSummary = e.target.value; grow(e.target); save(); });
  $('start-interview').addEventListener('click', () => go('interview'));

  // Resume (stays on this device)
  $('upload-resume').addEventListener('click', () => $('resume-file').click());
  $('resume-file').addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    const okType = /\.(pdf|docx?)$/i.test(file.name) && ['', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type);
    if (!okType) { toast('Choose a PDF, DOC or DOCX resume.'); return; }
    if (file.size > 10485760) { toast('Choose a resume smaller than 10 MB.'); return; }
    if (current().resume && !confirm('Replace the attached resume?')) return;
    current().resume = file; current().resumeVersion = uid(); renderResume(); changeSequence++; await saveNow();
  });
  $('open-resume').addEventListener('click', () => { const file = current().resume; if (!file) return; const url = URL.createObjectURL(file); window.open(url, '_blank', 'noopener,noreferrer'); setTimeout(() => URL.revokeObjectURL(url), 60000); });
  $('remove-resume').addEventListener('click', () => { if (!confirm('Remove the attached resume from this interview?')) return; current().resume = null; renderResume(); save(); });

  // Role form
  for (const key of ['jobDescription', 'mustHaves', 'seniority', 'companyContext']) $(key).addEventListener('input', e => { current()[key] = e.target.value; if (e.target.tagName === 'TEXTAREA') grow(e.target); save(); });
  $('save-role').addEventListener('click', () => {
    const c = current(); if (!c.role.trim()) { toast('Enter the role title on the Prepare tab first.'); return; }
    const existing = state.roleProfiles.find(p => p.title === c.role);
    if (existing && !confirm('Update the saved profile for this role?')) return;
    const profile = {id:existing?.id || uid(), title:c.role, ...Object.fromEntries(['jobDescription', 'mustHaves', 'companyContext', 'seniority', 'duration'].map(k => [k, c[k]]))};
    state.roleProfiles = [...state.roleProfiles.filter(p => p.id !== profile.id), profile]; save(); renderRole(); toast('Role profile saved.');
  });
  $('role-profile').addEventListener('change', e => {
    const profile = state.roleProfiles.find(p => p.id === e.target.value), c = current(); if (!profile) return;
    if ((c.jobDescription || c.mustHaves) && !confirm('Replace the role details with this saved profile? Questions and notes stay.')) { e.target.value = ''; return; }
    for (const key of ['jobDescription', 'mustHaves', 'companyContext', 'seniority']) c[key] = profile[key] || '';
    c.duration = Number(profile.duration) || 60; c.role = profile.title; save(); renderAll(); toast('Role profile loaded.');
  });

  // Timer & interview bar
  $('timer-toggle').addEventListener('click', () => {
    const t = current().timer;
    if (t.runningSince) { t.elapsed += Date.now() - t.runningSince; t.runningSince = null; } else startTimer();
    save(); renderBar(current(), selectedItem()); tick();
  });
  $('timer-reset').addEventListener('click', () => { if (!confirm('Reset the timer to 0:00?')) return; current().timer = {elapsed:0, runningSince:null}; save(); renderBar(current(), selectedItem()); tick(); });
  $('focus-toggle').addEventListener('click', () => document.body.classList.toggle('focus'));
  $('lead-toggle').addEventListener('click', toggleLead);
  $('backup-status').addEventListener('click', backupPillClick);

  // Debrief
  $('summary').addEventListener('input', e => { current().summaryText = e.target.value; grow(e.target); save(); });
  $('generate-summary').addEventListener('click', () => {
    const c = current();
    if (c.summaryText && c.summaryText !== c.summaryGenerated && !confirm('Replace your edited summary with a fresh one?')) return;
    refreshSummary(true); $('summary').value = c.summaryText; grow($('summary')); toast('Summary regenerated.');
  });
  $('copy-summary').addEventListener('click', () => copyText($('summary').value, $('summary')));

  // Import dialog
  const drop = $('import-drop');
  drop.addEventListener('click', () => $('pack-file').click());
  drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('pack-file').click(); } });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); readPackFile(e.dataTransfer.files[0]); });
  $('pack-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; readPackFile(f); });
  $('preview-import').addEventListener('click', () => previewPack($('import-text').value));

  // Backup
  $('backup-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; restoreFile(f); });
  $('confirm-restore').addEventListener('click', confirmRestore);

  // Keyboard: ⌘/Ctrl+Enter works everywhere; other keys only when not typing.
  document.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || !$('menu').hidden) return;
    if (e.key === 'Escape' && !$('role-drawer').hidden) { closeRole(); return; }
    if (view !== 'interview') return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); askedNext(); return; }
    if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    const sel = selectedItem();
    if (e.key === 'ArrowRight') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
    else if (e.key === 's' || e.key === 'S') skip();
    else if (e.key === 'f' || e.key === 'F') document.body.classList.toggle('focus');
    else if (e.key === 'Escape') document.body.classList.remove('focus');
    else if (sel && ['1', '2', '3'].includes(e.key)) rate(sel.key, ['strong', 'mixed', 'weak'][Number(e.key) - 1]);
    else if (e.key === 'n' || e.key === 'N') { e.preventDefault(); $('notes')?.focus(); }
    else if (e.key === 'l' || e.key === 'L') toggleLead();
  });
  addEventListener('resize', () => document.querySelectorAll('textarea.grow').forEach(grow));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
}

// ---------- boot ----------
(async () => {
  bind();
  try {
    db = await openDB();
    const raw = await dbGet('state');
    // Keep a one-time copy of data from older versions before upgrading it.
    const backupKey = `state-v${raw?.version || 0}-backup`;
    if (raw && raw.version !== VERSION && !(await dbGet(backupKey))) await dbPut(backupKey, raw);
    state = migrateState(raw);
    if ((raw && raw.version !== VERSION) || dropBlank()) { changeSequence++; await saveNow(); } else status('Saved on this device');
  } catch { db = null; status('Storage unavailable - back up your work', true); }
  if (!['prepare', 'interview', 'debrief', 'people'].includes(view)) view = 'prepare';
  document.querySelector('.shell').inert = false;
  renderAll(); tick();
  // Ask the browser not to clear this app's storage when the disk is low.
  navigator.storage?.persist?.().catch(() => {});
  // Offline support once installed as an app (needs http(s); not available from file://).
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', {scope:'./'}).catch(() => {});
  await checkBackupDir();
  await checkAI(); if (view === 'debrief') renderAI();
})();
