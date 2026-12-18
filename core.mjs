import {generalBank, generalEntries} from './general-bank.mjs?v=16';
import {DEFAULT_ABOUT, runOfShow} from './lead.mjs?v=16';
export {DEFAULT_ABOUT};
export const VERSION = 4;
export const RATINGS = ['strong', 'mixed', 'weak'];
export const RECOMMENDATIONS = ['Strong yes', 'Yes', 'Lean yes', 'Lean no', 'No'];
export const DECISIONS = ['pass', 'fail'];
export const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const str = value => typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
const list = value => Array.isArray(value) ? value.filter(x => typeof x === 'string' && x.trim()) : [];
const followupExamples = value => ({clearAnswer:str(value?.clearAnswer), vagueAnswer:str(value?.vagueAnswer)});
const genericQuestions = new Set([
  'Tell me about yourself and what brought you to this opportunity.',
  'What experience are you most proud of that relates to this role?',
  'Tell me about a challenge you faced and how you worked through it.',
  'How do you like to collaborate and receive feedback?',
  'What questions do you have for us?'
]);

export function newCandidate(profile = {}) {
  return { id:uid(), name:'', role:profile.title || '', email:'', date:'', resume:null,
    resumeVersion:uid(), jobDescription:profile.jobDescription || '', mustHaves:profile.mustHaves || '',
    seniority:profile.seniority || '', companyContext:profile.companyContext || '', duration:Number(profile.duration) || 60,
    questions:[], questionArchive:[], claims:[], clarifications:[], resumeSummary:'', askAbout:[], experience:[],
    packImportedAt:null, packResumeVersion:null, packHistory:[],
    recommendation:'', summaryText:'', summaryGeneratedAt:null,
    // My pass / not-pass call (People tab), when the interview first started, and notes taken on Lead-mode steps.
    decision:'', interviewedAt:'', lead:{notes:{}, done:[]},
    // Legacy fields from earlier versions, kept so nothing recorded is lost.
    strengths:'', concerns:'', impression:'', nextSteps:'', listeningNotes:'', questionsForMyTurn:'',
    generalResponses:{}, selectedKey:null, notesRevision:0, guideVersion:0, timer:{elapsed:0, runningSince:null} };
}
// The opening read to every candidate. Built in so it never has to be typed; editable in Prepare.
export const DEFAULT_OPENING = [
  'Thanks for joining us today. Here is how the interview will go.',
  '1. Introductions: briefly tell us about yourself as a person, your life and your hobbies. Not your work experience yet, as we will go through that in detail.',
  '2. Your experience: start with the earliest role on your resume and go one by one. After you finish each role, pause so we can ask questions about it.',
  '3. Your questions: we will leave time at the end for you to ask us anything.',
  'We have a lot to cover, so I may stop you now and then to keep us on time. Is that OK?'
].join('\n');
export function newState() { const c = newCandidate(); return {version:VERSION, introduction:DEFAULT_OPENING, aboutMe:DEFAULT_ABOUT, roleProfiles:[], candidates:[c], currentId:c.id, leadMode:false}; }

// "Page 1 · Veritas Technologies / Cohesity · Team Leader - Support · Nov 2022-Apr 2026"
export function parseSource(source) {
  const parts = str(source).split(/\s+·\s+/).map(x => x.trim()).filter(Boolean);
  let page = '', years = '';
  if (parts[0] && /^p(?:age|\.)?\s*\d+/i.test(parts[0])) page = parts.shift().match(/\d+/)[0];
  if (parts.length > 1 && /\b(?:19|20)\d{2}\b|present|current/i.test(parts[parts.length - 1])) years = parts.pop();
  const company = parts[0] || '';
  const role = parts[1] && /^[A-Z0-9]/.test(parts[1]) && !/\bbullet\b|\bsection\b/i.test(parts[1]) ? parts[1] : '';
  return {page, company, role, years};
}
// "WNS · Lead Associate (SME), Operations (2011-18) - Coach former peers"
export function parseTitle(title) {
  const m = str(title).match(/^(.+?)\s+·\s+(.+?)\s+\(([^()]*\d[^()]*)\)\s+[—–-]\s+(.+)$/);
  return m ? {company:m[1].trim(), role:m[2].trim(), years:m[3].trim(), topic:m[4].trim()} : {company:'', role:'', years:'', topic:''};
}
export function normalizeQuestion(q = {}) {
  const fromSource = parseSource(q.source), fromTitle = parseTitle(q.title);
  const legacyDig = [str(q.followupStrong), str(q.followupWeak)].filter(x => x.trim());
  const rating = RATINGS.includes(q.rating) ? q.rating : q.evidence === 'supported' ? 'strong' : q.evidence === 'partial' ? 'mixed' : '';
  return { id:str(q.id) || uid(),
    title:fromTitle.topic || str(q.title),
    text:str(q.text), purpose:str(q.purpose), claim:str(q.claim), source:str(q.source),
    claimType:q.claimType === 'quote' ? 'quote' : 'paraphrase', resumeQuote:str(q.resumeQuote), resumeContextNote:str(q.resumeContextNote),
    company:str(q.company) || fromTitle.company || fromSource.company, role:str(q.role) || fromTitle.role || fromSource.role,
    years:str(q.years) || fromTitle.years || fromSource.years, page:str(q.page) || fromSource.page,
    competency:str(q.competency), priority:['must','should','optional'].includes(q.priority) ? q.priority : 'should',
    minutes:Math.max(1, Math.min(30, Number(q.minutes) || 5)), kind:q.kind === 'practical' ? 'practical' : 'experience',
    listenFor:list(q.listenFor).length ? list(q.listenFor) : list(q.strongSignals),
    redFlags:list(q.redFlags).length ? list(q.redFlags) : list(q.weakSignals),
    digDeeper:list(q.digDeeper).length ? list(q.digDeeper) : legacyDig,
    answer:str(q.answer),
    // Legacy guidance kept for older packs; not shown on the card.
    strongAnswer:str(q.strongAnswer), weakAnswer:str(q.weakAnswer), strongSignals:list(q.strongSignals), weakSignals:list(q.weakSignals),
    followupStrong:str(q.followupStrong), followupWeak:str(q.followupWeak),
    followupStrongExamples:followupExamples(q.followupStrongExamples), followupWeakExamples:followupExamples(q.followupWeakExamples),
    notes:str(q.notes), followup:str(q.followup), rating,
    status:['asked','skipped'].includes(q.status) ? q.status : q.asked ? 'asked' : 'unasked',
    evidence:['supported','partial','unclear'].includes(q.evidence) ? q.evidence : 'unexplored',
    manual:!!q.manual, priorVersions:Array.isArray(q.priorVersions) ? q.priorVersions : [] };
}
export function normalizeExperience(e = {}) {
  return {company:str(e.company), role:str(e.role), start:str(e.start), end:str(e.end), years:str(e.years),
    page:str(e.page), summary:str(e.summary), relevant:typeof e.relevant === 'boolean' ? e.relevant : null, relevanceNote:str(e.relevanceNote)};
}
export function experienceFromClaims(claims) {
  const groups = new Map();
  for (const cl of Array.isArray(claims) ? claims : []) {
    const key = str(cl?.source); if (!key) continue;
    if (!groups.has(key)) groups.set(key, {...parseSource(key), texts:[]});
    groups.get(key).texts.push(str(cl.text));
  }
  return [...groups.values()].map(g => normalizeExperience({company:g.company, role:g.role, years:g.years, page:g.page, summary:g.texts.filter(Boolean).join(' · ')}));
}
function normalizeGeneral(entry) {
  return {text:str(entry?.text), notes:str(entry?.notes), followup:str(entry?.followup),
    rating:RATINGS.includes(entry?.rating) ? entry.rating : '',
    status:['asked','skipped'].includes(entry?.status) ? entry.status : entry?.asked === true ? 'asked' : 'unasked'};
}
function normalizeCandidate(old, legacyVersion) {
  const c = {...newCandidate(), ...old};
  c.id = str(old.id) || uid(); c.resumeVersion = str(old.resumeVersion) || uid();
  for (const key of ['name','role','email','date','jobDescription','mustHaves','seniority','companyContext','resumeSummary','recommendation','summaryText',
    'strengths','concerns','impression','nextSteps','listeningNotes','questionsForMyTurn']) c[key] = str(old[key]);
  c.duration = Number(old.duration) || 60;
  c.decision = DECISIONS.includes(old.decision) ? old.decision : '';
  c.interviewedAt = str(old.interviewedAt);
  c.lead = normalizeLead(old.lead);
  c.generalResponses = {};
  for (const {id} of generalBank) if (old.generalResponses?.[id]) c.generalResponses[id] = normalizeGeneral(old.generalResponses[id]);
  c.questions = (Array.isArray(old.questions) ? old.questions : [])
    .filter(q => q && !(legacyVersion && genericQuestions.has(q.text) && !q.asked && !q.notes && !q.followup)).map(normalizeQuestion);
  c.questionArchive = Array.isArray(old.questionArchive) ? old.questionArchive : [];
  c.claims = Array.isArray(old.claims) ? old.claims : []; c.clarifications = list(old.clarifications);
  c.askAbout = list(old.askAbout).length ? list(old.askAbout) : c.clarifications;
  c.experience = Array.isArray(old.experience) && old.experience.length ? old.experience.map(normalizeExperience) : experienceFromClaims(c.claims);
  c.timer = old.timer && typeof old.timer.elapsed === 'number' ? {elapsed:old.timer.elapsed, runningSince:old.timer.runningSince || null} : {elapsed:0, runningSince:null};
  c.notesRevision = Number(old.notesRevision) || 0; c.guideVersion = Number(old.guideVersion) || 0;
  if (!c.selectedKey && old.selectedQuestionId) c.selectedKey = 'q:' + old.selectedQuestionId;
  c.packHistory = (Array.isArray(old.packHistory) ? old.packHistory : []).filter(h => h && typeof h === 'object').map(h => ({...normalizeCandidate({...h, packHistory:[]}, legacyVersion), savedAt:str(h.savedAt)}));
  delete c.savedBeforeImportAt; delete c.snapshotOf; delete c.selectedQuestionId; delete c.guideMode; delete c.selectedGeneralId; delete c.guideRoleContext; delete c.summaryDraft;
  return c;
}
// Notes on Lead-mode steps (opening, about you, each role, their questions, close), keyed by step.
export function normalizeLead(lead) {
  const valid = k => /^lead:(welcome|about|theirs|close|role:\d{1,2})$/.test(k);
  const notes = {};
  for (const [k, v] of Object.entries(lead?.notes && typeof lead.notes === 'object' ? lead.notes : {}).slice(0, 100))
    if (valid(k) && typeof v === 'string') notes[k] = v;
  const done = [...new Set((Array.isArray(lead?.done) ? lead.done : []).filter(k => typeof k === 'string' && valid(k)))].slice(0, 100);
  return {notes, done};
}
const normName = value => str(value).normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function sameCandidateName(a, b) { return !!normName(a) && normName(a) === normName(b); }
export function pausedCopy(c) {
  return {...c, timer:{elapsed:c.timer.elapsed + (c.timer.runningSince ? Date.now() - c.timer.runningSince : 0), runningSince:null}};
}
export function historyCopy(c, savedAt = new Date().toISOString()) {
  const {packHistory, ...rest} = pausedCopy(c);
  return {...structuredCloneSafe(rest), savedAt};
}
function structuredCloneSafe(value) {
  // Blobs (resumes) are kept by reference; everything else is copied.
  const {resume, ...rest} = value;
  return {...structuredClone(rest), resume:resume || null};
}
// One record per person: earlier copies become that person's pack history.
export function consolidate(candidates, currentId) {
  const order = [], groups = new Map();
  for (const c of candidates) {
    const key = normName(c.name);
    if (!key) { order.push([c]); continue; }
    if (!groups.has(key)) { groups.set(key, []); order.push(groups.get(key)); }
    groups.get(key).push(c);
  }
  const idMap = new Map(), result = [];
  for (const group of order) {
    if (group.length === 1) { result.push(group[0]); continue; }
    const live = group.filter(c => !c.savedBeforeImportAt);
    const byNewest = (a, b) => str(b.packImportedAt || b.savedBeforeImportAt).localeCompare(str(a.packImportedAt || a.savedBeforeImportAt));
    const primary = group.find(c => c.id === currentId && !c.savedBeforeImportAt) || [...(live.length ? live : group)].sort(byNewest)[0];
    const history = [...primary.packHistory];
    for (const c of group) {
      if (c === primary) continue;
      idMap.set(c.id, primary.id);
      history.push({...historyCopy(c, str(c.savedBeforeImportAt || c.packImportedAt)), packHistory:undefined});
      history.push(...c.packHistory);
    }
    for (const h of history) { delete h.packHistory; delete h.savedBeforeImportAt; delete h.snapshotOf; }
    primary.packHistory = history.sort((a, b) => str(b.savedAt).localeCompare(str(a.savedAt)));
    result.push(primary);
  }
  return {candidates:result, currentId:idMap.get(currentId) || currentId};
}
export function migrateState(raw) {
  if (!raw || !Array.isArray(raw.candidates) || !raw.candidates.length) return newState();
  const legacy = raw.version !== VERSION && raw.version !== 3;
  const normalized = raw.candidates.filter(c => c && typeof c === 'object').map(old => {
    const c = normalizeCandidate(old, legacy);
    if (old.savedBeforeImportAt) c.savedBeforeImportAt = str(old.savedBeforeImportAt);
    return c;
  });
  if (!normalized.length) return newState();
  const {candidates, currentId} = consolidate(normalized, str(raw.currentId));
  for (const c of candidates) delete c.savedBeforeImportAt;
  const state = {version:VERSION, introduction:str(raw.introduction).trim() ? str(raw.introduction) : DEFAULT_OPENING,
    aboutMe:str(raw.aboutMe).trim() ? str(raw.aboutMe) : DEFAULT_ABOUT, roleProfiles:Array.isArray(raw.roleProfiles) ? raw.roleProfiles : [], candidates, currentId, leadMode:raw.leadMode === true};
  if (!state.candidates.some(c => c.id === state.currentId)) state.currentId = state.candidates[0].id;
  return state;
}
export function restoreFromHistory(state, candidateId, index) {
  const candidates = state.candidates.map(c => {
    if (c.id !== candidateId || !c.packHistory[index]) return c;
    const chosen = c.packHistory[index], rest = c.packHistory.filter((_, i) => i !== index);
    const {savedAt, ...data} = chosen;
    return {...newCandidate(), ...data, id:c.id, packHistory:[historyCopy(c), ...rest]};
  });
  return {...state, candidates};
}

function requiredText(obj, key, path, errors, max = 20000) {
  if (typeof obj?.[key] !== 'string' || !obj[key].trim()) errors.push(`${path}${key} must contain text.`);
  else if (obj[key].length > max) errors.push(`${path}${key} is too long.`);
}
function textList(obj, key, path, errors, {required = false, max = 12} = {}) {
  const value = obj?.[key];
  if (value === undefined && !required) return;
  if (!Array.isArray(value) || value.some(x => typeof x !== 'string' || x.length > 2000) || value.length > max || (required && !value.length))
    errors.push(`${path}${key} must be a list of short text items.`);
}
export function parsePack(text) {
  if (typeof text !== 'string' || text.length > 3000000) throw new Error('Choose an interview pack smaller than 3 MB.');
  let raw; try { raw = JSON.parse(text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '')); } catch { throw new Error('This is not valid JSON. Paste only the complete pack or import its .json file.'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('The pack must contain a JSON object.');
  if (raw.type === 'interview-summary') throw new Error('This is an old summary file. Summaries are now made on the Debrief tab.');
  const errors = [], v2 = raw.schemaVersion === 2;
  if (![1, 2].includes(raw.schemaVersion)) errors.push('schemaVersion must be 1 or 2.');
  if (raw.type !== 'interview-pack') errors.push('type must be interview-pack.');
  if (!raw.candidate || typeof raw.candidate !== 'object') errors.push('candidate is required.');
  else { requiredText(raw.candidate, 'name', 'candidate.', errors, 300); requiredText(raw.candidate, 'role', 'candidate.', errors, 1000); }
  if (!raw.resume || typeof raw.resume !== 'object') errors.push('resume is required.');
  else if (v2) {
    if (!str(raw.resume.highlights).trim() && !str(raw.resume.summary).trim()) errors.push('resume.highlights must contain text.');
    textList(raw.resume, 'askAbout', 'resume.', errors);
    if (raw.resume.experience !== undefined) {
      if (!Array.isArray(raw.resume.experience) || raw.resume.experience.length > 30) errors.push('resume.experience must be a list.');
      else raw.resume.experience.forEach((e, i) => { requiredText(e, 'company', `resume.experience[${i}].`, errors, 300); if (e?.relevant !== undefined && typeof e.relevant !== 'boolean') errors.push(`resume.experience[${i}].relevant must be true or false.`); });
    }
  } else {
    requiredText(raw.resume, 'summary', 'resume.', errors);
    if (!Array.isArray(raw.resume.claims) || !raw.resume.claims.length) errors.push('resume.claims needs at least one source-backed claim.');
    else raw.resume.claims.forEach((cl, i) => { for (const k of ['text', 'source']) requiredText(cl, k, `resume.claims[${i}].`, errors); });
    if (!Array.isArray(raw.resume.clarifications) || raw.resume.clarifications.some(x => typeof x !== 'string')) errors.push('resume.clarifications must be a list of text items.');
  }
  if (!Array.isArray(raw.questions) || !raw.questions.length || raw.questions.length > 40) errors.push('Include between 1 and 40 questions.');
  else {
    const ids = new Set();
    raw.questions.forEach((q, i) => {
      const path = `questions[${i}].`;
      const required = v2 ? ['id', 'text', 'purpose', 'competency'] : ['id', 'text', 'purpose', 'claim', 'source', 'competency', 'strongAnswer', 'weakAnswer', 'followupStrong', 'followupWeak'];
      for (const k of required) requiredText(q, k, path, errors);
      if (q?.claimType && !['quote', 'paraphrase'].includes(q.claimType)) errors.push(`${path}claimType must be quote or paraphrase.`);
      if (ids.has(q?.id)) errors.push(`Question ID ${q.id} is duplicated.`); ids.add(q?.id);
      if (!['must', 'should', 'optional'].includes(q?.priority)) errors.push(`${path}priority must be must, should, or optional.`);
      if (!Number.isFinite(q?.minutes) || q.minutes < 1 || q.minutes > 30) errors.push(`${path}minutes must be between 1 and 30.`);
      if (v2) { textList(q, 'listenFor', path, errors, {required:true}); textList(q, 'redFlags', path, errors, {required:true}); textList(q, 'digDeeper', path, errors); }
      else {
        for (const k of ['strongSignals', 'weakSignals']) if (!Array.isArray(q?.[k]) || !q[k].length || q[k].some(x => typeof x !== 'string')) errors.push(`${path}${k} needs a list of evidence signals.`);
        for (const k of ['followupStrongExamples', 'followupWeakExamples']) if (q?.[k] !== undefined) {
          if (!q[k] || typeof q[k] !== 'object' || Array.isArray(q[k])) errors.push(`${path}${k} must contain clearAnswer and vagueAnswer.`);
          else for (const answer of ['clearAnswer', 'vagueAnswer']) requiredText(q[k], answer, `${path}${k}.`, errors, 2000);
        }
      }
    });
  }
  if (errors.length) throw new Error(errors.slice(0, 8).join('\n'));
  return raw;
}
export function hasCandidateContent(c) {
  return !!(c.resume || c.questions.length || Object.keys(c.lead?.notes || {}).length || c.questionArchive.length || generalEntries(c).length || c.resumeSummary || c.summaryText.trim() ||
    ['name','role','email','date','jobDescription','mustHaves','companyContext','seniority','strengths','concerns','impression','nextSteps','recommendation','decision','listeningNotes','questionsForMyTurn'].some(k => str(c[k]).trim()));
}
const packDuration = pack => Number(pack.roleRequirements?.duration || pack.roleContext?.duration || pack.preparationContext?.interviewMinutes) || 60;
export function importIssues(pack, c, state) {
  const warnings = [], name = pack.candidate.name;
  const differentPerson = !!c.name.trim() && !sameCandidateName(c.name, name);
  const existing = differentPerson ? state?.candidates.find(x => sameCandidateName(x.name, name)) : null;
  if (existing) warnings.push(`${name} already has an interview. It will be updated; the current version moves to Earlier packs.`);
  else if (differentPerson) warnings.push(`This opens a new interview for ${name}. ${c.name} stays saved.`);
  else if (hasCandidateContent(c)) warnings.push(`This replaces the current pack for ${name}. The current version moves to Earlier packs.`);
  const duration = packDuration(pack), budget = pack.questions.reduce((sum, q) => sum + q.minutes, 0);
  if (budget > duration - 5) warnings.push(`Planned questions take ${budget} minutes. Reserve time for the candidate’s questions.`);
  return {errors:[], warnings, differentPerson};
}
export function applyPack(c, pack) {
  const fresh = newCandidate(), samePerson = !c.name.trim() || sameCandidateName(c.name, pack.candidate.name);
  const keepResume = samePerson && c.resume && (!pack.resume.filename || c.resume.name === pack.resume.filename);
  const roleContext = pack.roleRequirements || pack.roleContext || {};
  const questions = pack.questions.map(normalizeQuestion);
  // Re-importing a pack for the same person keeps the answers already recorded on matching questions.
  if (samePerson) for (const q of questions) {
    const old = (c.questions || []).find(o => o.id === q.id) || (c.questions || []).find(o => o.title && o.title === q.title);
    if (old) Object.assign(q, {status:old.status, rating:old.rating, notes:old.notes, followup:old.followup});
  }
  const duration = Number(roleContext.duration || pack.preparationContext?.interviewMinutes);
  const claims = (Array.isArray(pack.resume.claims) ? pack.resume.claims : []).map(cl => ({id:str(cl.id) || uid(), text:str(cl.text), source:str(cl.source), competency:str(cl.competency)}));
  const experience = Array.isArray(pack.resume.experience) && pack.resume.experience.length ? pack.resume.experience.map(normalizeExperience) : experienceFromClaims(claims);
  const result = {...fresh, id:c.id, name:pack.candidate.name, role:pack.candidate.role, email:str(pack.candidate.email), date:str(pack.candidate.date),
    resume:keepResume ? c.resume : null, resumeVersion:keepResume ? c.resumeVersion : fresh.resumeVersion,
    questions, resumeSummary:str(pack.resume.highlights) || str(pack.resume.summary), claims,
    clarifications:list(pack.resume.clarifications), askAbout:list(pack.resume.askAbout).length ? list(pack.resume.askAbout) : list(pack.resume.clarifications),
    experience, packImportedAt:new Date().toISOString(), guideVersion:c.guideVersion + 1,
    decision:samePerson ? c.decision || '' : '', interviewedAt:samePerson ? c.interviewedAt || '' : '',
    lead:samePerson ? normalizeLead(c.lead) : fresh.lead, generalResponses:samePerson ? c.generalResponses || {} : {}, timer:samePerson && c.timer ? c.timer : fresh.timer,
    selectedKey:questions[0] ? 'q:' + questions[0].id : null, packHistory:Array.isArray(c.packHistory) ? c.packHistory : []};
  for (const key of ['jobDescription', 'mustHaves', 'companyContext', 'seniority']) result[key] = str(roleContext[key]);
  if ([20, 30, 45, 60, 90].includes(duration)) result.duration = duration;
  result.packResumeVersion = result.resumeVersion;
  return result;
}
export function importGuideIntoWorkspace(state, pack) {
  const current = state.candidates.find(c => c.id === state.currentId) || state.candidates[0];
  const {differentPerson} = importIssues(pack, current, state);
  let target = differentPerson ? state.candidates.find(c => sameCandidateName(c.name, pack.candidate.name)) || null : current;
  const candidates = state.candidates.map(c => c.id === current.id ? pausedCopy(c) : c);
  if (!target) target = newCandidate();
  const base = candidates.find(c => c.id === target.id) || target;
  const withHistory = hasCandidateContent(base) ? {...base, packHistory:[historyCopy(base), ...base.packHistory]} : base;
  const imported = applyPack(withHistory, pack);
  const index = candidates.findIndex(c => c.id === imported.id);
  if (index >= 0) candidates[index] = imported; else candidates.push(imported);
  return {...state, candidates, currentId:imported.id};
}

// ---- Interview items: resume questions and general questions in one list ----
export function interviewItems(c) {
  const resume = c.questions.map((q, i) => ({key:'q:' + q.id, kind:'resume', number:i + 1, q, title:q.title || q.text || 'Untitled question', text:q.text,
    competency:q.competency, priority:q.priority, minutes:q.minutes, status:q.status, rating:q.rating, notes:q.notes}));
  const general = generalBank.map((item, i) => {
    const entry = c.generalResponses?.[item.id] || normalizeGeneral({});
    return {key:'g:' + item.id, kind:'general', number:resume.length + i + 1, group:item.group, item, title:item.title, text:entry.text || item.text,
      competency:item.competency, priority:'optional', minutes:item.minutes, status:entry.status, rating:entry.rating, notes:entry.notes};
  });
  return [...resume, ...general];
}

// ---- Notes, tags and summary ----
const TAG_KINDS = {'👍':'strength', '⚠':'concern', '⚠️':'concern', '❓':'unclear', '↳':'probe'};
export function parseNoteLines(notes) {
  return str(notes).split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const m = line.match(/^(?:\[(\d{1,3}:\d{2})\]\s*)?(👍|⚠️|⚠|❓|↳)\s*(?:asked:\s*)?(.*)$/u);
    if (m) return {kind:TAG_KINDS[m[2]], time:m[1] || '', text:m[3].trim()};
    const t = line.match(/^\[(\d{1,3}:\d{2})\]\s*(.*)$/);
    return {kind:'note', time:t?.[1] || '', text:(t ? t[2] : line).trim()};
  }).filter(l => l.text || l.kind === 'note');
}
const ratingScore = {strong:3, mixed:2, weak:1};
export function scorecard(c) {
  const items = interviewItems(c);
  const names = [...new Set(str(c.mustHaves).split('\n').map(s => s.replace(/^[-•*●\s]+/, '').trim()).filter(Boolean))];
  return names.map(name => {
    const related = items.filter(i => i.competency.trim().toLowerCase() === name.toLowerCase() && (i.kind === 'resume' || i.status !== 'unasked' || i.rating));
    const rated = related.filter(i => i.rating);
    let label = related.length ? 'Not rated' : 'No question';
    if (rated.length) {
      const avg = rated.reduce((s, i) => s + ratingScore[i.rating], 0) / rated.length;
      label = avg >= 2.5 ? 'Strong' : avg >= 1.75 ? 'Mixed' : 'Weak';
    }
    return {name, label, rated:rated.length, asked:related.filter(i => i.status === 'asked').length, total:related.length};
  });
}
// A few short lines for a manager: who, the call, and how each rated answer went.
// Only answers that were rated are mentioned; nothing is inferred.
const joinNames = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
export function buildSummary(c) {
  const rated = interviewItems(c).filter(i => i.rating);
  const names = r => rated.filter(i => i.rating === r).map(i => i.title.replace(/[.\s]+$/, ''));
  const header = [c.name.trim() || 'Candidate', c.role.trim()].filter(Boolean).join(', ') + (interviewDate(c) ? ` (${interviewDate(c)})` : '') + '.';
  const call = c.decision === 'pass' ? 'Pass' : c.decision === 'fail' ? 'Not passed' : '';
  const verdict = [c.recommendation ? `Recommendation: ${c.recommendation}.` : '', call ? `My call: ${call}.` : ''].filter(Boolean).join(' ');
  const lines = [['strong', 'Strong answers on'], ['mixed', 'Mixed answers on'], ['weak', 'Weak answers on']]
    .map(([r, label]) => names(r).length ? `${label} ${joinNames(names(r))}.` : '').filter(Boolean);
  return [header, verdict, ...(lines.length ? lines : ['No answers rated yet.'])].filter(Boolean).join('\n');
}
// Notes taken on Lead-mode steps, in interview order, with the step's title.
export function leadNotes(c) {
  const notes = c.lead?.notes || {};
  return runOfShow(c).filter(s => s.cue && str(notes[s.key]).trim()).map(s => ({key:s.key, title:s.title, notes:notes[s.key]}));
}
// Plain notes for the on-device summarizer. Never sent off the device.
export function notesForAI(c) {
  const parts = [];
  for (const i of interviewItems(c)) {
    if (!i.notes.trim() && !i.rating) continue;
    parts.push(`Question: ${i.title}${i.rating ? ` (interviewer rating: ${i.rating})` : ''}\n${parseNoteLines(i.notes).filter(l => l.kind !== 'probe').map(l => ({strength:'Positive: ', concern:'Concern: ', unclear:'Unclear: ', note:''}[l.kind]) + l.text).join('\n')}`);
  }
  for (const step of leadNotes(c)) parts.push(`${step.title}:\n${step.notes.trim()}`);
  if (c.listeningNotes.trim()) parts.push('Other notes:\n' + c.listeningNotes.trim());
  return parts.join('\n\n');
}

// ---- Backup ----
async function encodeResume(file) {
  if (!(file instanceof Blob)) return null;
  const bytes = new Uint8Array(await file.arrayBuffer()); let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return {name:file.name || 'resume', type:file.type, lastModified:file.lastModified || 0, data:btoa(binary)};
}
function decodeResume(resume) {
  if (!resume) return null;
  if (typeof resume.data !== 'string' || resume.data.length > 15000000 || typeof resume.name !== 'string') throw new Error('A resume in this backup is invalid or exceeds 10 MB.');
  let binary; try { binary = atob(resume.data); } catch { throw new Error('A resume in this backup is damaged.'); }
  return new File([Uint8Array.from(binary, x => x.charCodeAt(0))], resume.name, {type:str(resume.type), lastModified:Number(resume.lastModified) || 0});
}
export async function encodeBackup(state) {
  const encode = async c => ({...pausedCopy(c), resume:await encodeResume(c.resume),
    packHistory:await Promise.all((c.packHistory || []).map(async h => ({...h, resume:await encodeResume(h.resume)})))});
  const candidates = await Promise.all(state.candidates.map(encode));
  return JSON.stringify({schemaVersion:1, type:'interview-workspace-backup', exportedAt:new Date().toISOString(), workspace:{...state, candidates}}, null, 2);
}
export function decodeBackup(text) {
  let raw; try { raw = JSON.parse(text); } catch { throw new Error('Choose a valid workspace backup JSON file.'); }
  if (raw?.type !== 'interview-workspace-backup' || raw.schemaVersion !== 1 || !Array.isArray(raw.workspace?.candidates) || !raw.workspace.candidates.length) throw new Error('This file is not an Interviewspace workspace backup.');
  if (raw.workspace.candidates.length > 1000) throw new Error('This backup contains too many interviews.');
  const restored = raw.workspace;
  const check = c => {
    if (!c || typeof c !== 'object' || !Array.isArray(c.questions)) throw new Error('An interview in this backup is incomplete.');
    for (const key of ['name', 'role', 'email', 'date', 'recommendation', 'decision', 'interviewedAt']) if (c[key] !== undefined && typeof c[key] !== 'string') throw new Error(`Invalid interview ${key} in backup.`);
    if (typeof c.name !== 'string') throw new Error('Invalid interview name in backup.');
    if (c.questions.some(q => !q || typeof q.text !== 'string')) throw new Error('A question in this backup is incomplete.');
    c.resume = decodeResume(c.resume);
  };
  for (const c of restored.candidates) {
    check(c);
    if (c.packHistory !== undefined && !Array.isArray(c.packHistory)) throw new Error('An interview history in this backup is invalid.');
    for (const h of c.packHistory || []) check(h);
  }
  return migrateState(restored);
}

// ---- People tab: one row per interviewed person, newest first ----
export function interviewDate(c) {
  const d = str(c.date) || str(c.interviewedAt).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}
export function peopleList(state) {
  return state.candidates.filter(c => str(c.name).trim())
    .map(c => ({id:c.id, name:c.name.trim(), role:str(c.role), date:interviewDate(c), decision:c.decision || '', recommendation:str(c.recommendation),
      asked:c.questions.filter(q => q.status === 'asked').length, total:c.questions.length}))
    .sort((a, b) => (b.date || '0').localeCompare(a.date || '0') || a.name.localeCompare(b.name));
}
