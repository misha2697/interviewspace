// Lead mode: the interview as a run of steps (welcome, about you, each role oldest first, their questions, close),
// each with a time budget, what to say, and phrases for steering the candidate back on track.
const str = value => typeof value === 'string' ? value : '';
const firstName = c => str(c.name).trim().split(/\s+/)[0] || '';
const key = (company, role) => `${str(company).trim().toLowerCase()}|${str(role).trim().toLowerCase()}`;
const firstYear = text => Number((str(text).match(/\b(19|20)\d{2}\b/) || [0])[0]);

// Roles to walk through, oldest first. Taken from the questions (packs list them oldest first);
// falls back to the resume's experience when no question names a company.
export function roleGroups(c) {
  const groups = [], byKey = new Map();
  for (const q of c.questions) {
    if (!str(q.company).trim()) continue;
    const k = key(q.company, q.role);
    if (!byKey.has(k)) { const g = {company:q.company.trim(), role:str(q.role).trim(), years:str(q.years).trim(), keys:[], minutes:0}; byKey.set(k, g); groups.push(g); }
    const g = byKey.get(k); g.keys.push('q:' + q.id); g.minutes += Number(q.minutes) || 0;
    if (!g.years && q.years) g.years = str(q.years).trim();
  }
  if (groups.length) return groups;
  return [...(c.experience || [])].map((e, i) => ({e, i}))
    .sort((a, b) => (firstYear(a.e.start || a.e.years) || 9999) - (firstYear(b.e.start || b.e.years) || 9999) || a.i - b.i)
    .map(({e}) => ({company:str(e.company).trim(), role:str(e.role).trim(), years:str(e.years).trim() || [e.start, e.end].filter(Boolean).join('-'), keys:[], minutes:0}))
    .filter(g => g.company);
}

export const STEER = {
  work: ['Work in the intro', 'We’ll cover your work in detail next. For now, tell us about you outside work.'],
  ahead: ['Jumped ahead', 'Let’s stay on {company} for now. We’ll get to that role next.'],
  long: ['Talking too long', 'Sorry to jump in. I want to save time for your later roles.'],
  pause: ['Not pausing', 'Let me pause you there. I have a couple of questions on this role.'],
  vague: ['Vague answer', 'Can you give me one specific example?'],
  we: ['Says “we”', 'What was your part in that, personally?'],
  late: ['Running late', 'We’re a little short on time, so let’s keep this one brief.'],
  last: ['Few minutes left', 'We have about five minutes left. Any last question for us?']
};

function fixedMinutes(duration) {
  return duration >= 45 ? {welcome:2, about:5, questions:10, close:3} : {welcome:1, about:3, questions:5, close:2};
}

export function buildPhases(c, opening = '') {
  const duration = Number(c.duration) || 60, fixed = fixedMinutes(duration), name = firstName(c);
  const groups = roleGroups(c);
  const left = Math.max(groups.length, duration - fixed.welcome - fixed.about - fixed.questions - fixed.close);
  // Every role gets a base share for the walkthrough, plus its planned question minutes.
  const weights = groups.map(g => 5 + g.minutes), total = weights.reduce((s, w) => s + w, 0) || 1;
  const minutes = weights.map(w => Math.max(1, Math.floor(left * w / total)));
  let spare = left - minutes.reduce((s, m) => s + m, 0);
  const byWeight = weights.map((w, i) => i).sort((a, b) => weights[b] - weights[a]);
  for (let n = 0; spare > 0 && byWeight.length; n++, spare--) minutes[byWeight[n % byWeight.length]]++;

  const phases = [{kind:'welcome', label:'Welcome', minutes:fixed.welcome,
    say:str(opening).trim() ? str(opening).split('\n').map(l => l.trim()).filter(Boolean) : [`Thanks for joining${name ? ', ' + name : ''}. Here is the plan for the hour:`,
      '1. A short intro about you as a person. Not work yet.',
      '2. Your roles, starting with the earliest. After each role, pause so we can ask questions.',
      '3. Time at the end for your questions.',
      'We have a lot to cover, so I may jump in now and then to keep us on time. Is that OK?'],
    tip:'Get their OK to interrupt. It makes steering easy later.', steer:[]},
  {kind:'about', label:'About you', minutes:fixed.about,
    say:['Tell us a bit about yourself outside work: where you’re from, what you enjoy, your hobbies.'],
    tip:'Keep it light. Ask one friendly follow-up, then move on.', steer:['work', 'long']}];
  groups.forEach((g, i) => phases.push({kind:'role', label:g.company, minutes:minutes[i], group:g,
    say:[i === 0
      ? `Let’s start with ${g.company}${g.role ? ` as ${g.role}` : ''}. Walk us through what you did there, then pause for our questions.`
      : `Thanks. Next: ${g.company}${g.role ? ` as ${g.role}` : ''}. Same again: walk us through it, then pause.`],
    tip:g.keys.length ? 'Let them finish. Then ask the questions below.' : 'Let them finish. Then ask one or two clarifying questions.',
    steer:['ahead', 'pause', 'long', 'vague', 'we', 'late']}));
  phases.push({kind:'questions', label:'Their questions', minutes:fixed.questions,
    say:['That’s everything from us. What would you like to ask us?'],
    tip:'Note what they ask. It shows what they care about.', steer:['last']},
  {kind:'close', label:'Close', minutes:fixed.close,
    say:[`Thanks for your time today${name ? ', ' + name : ''}.`, 'Next steps: we’ll come back to you within [X] days.'],
    tip:'Then make your Pass / Not passed call in Debrief.', steer:[]});
  return phases;
}

export const steerText = (id, phase) => [STEER[id][0], STEER[id][1].replace('{company}', phase.group?.company || 'this role')];

// Time used in each step, from the interview timer. starts[i] = timer reading when step i began.
export function phaseTimes(lead, count, elapsedMs) {
  const phase = Math.min(lead.phase, count - 1);
  return Array.from({length:count}, (_, i) => {
    if (i > phase) return null;
    const start = lead.starts[i] ?? 0, end = i < phase ? lead.starts[i + 1] ?? elapsedMs : elapsedMs;
    return Math.max(0, end - start);
  });
}
export function paceState(usedMs, minutes) {
  if (usedMs === null) return '';
  const budget = minutes * 60000;
  return usedMs > budget ? 'over' : usedMs > budget * 0.8 ? 'near' : 'ok';
}
// Move to step `to`; steps skipped over start now, steps after it are forgotten.
export function goToPhase(lead, to, elapsedMs) {
  const starts = lead.starts.slice(0, Math.min(lead.phase, to) + 1);
  while (starts.length <= to) starts.push(elapsedMs);
  return {phase:to, starts};
}
