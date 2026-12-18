// Lead mode: the interview as one run of show. Opening, About me (then theirs), then every role on the resume
// (oldest first) with a line to read and that role's questions right after it, then their questions and the close.
// No step timers: Next walks through it all in order.
const str = value => typeof value === 'string' ? value : '';
const firstName = c => str(c.name).trim().split(/\s+/)[0] || '';
const norm = text => str(text).trim().toLowerCase();
const firstYear = text => Number((str(text).match(/\b(19|20)\d{2}\b/) || [0])[0]);

// What I say about myself after the opening. Editable in Prepare.
export const DEFAULT_ABOUT = [
  'A bit about me first. I’m a Senior Support Engineer here.',
  'I’ve been with the company for almost 11 years. I joined Bigtincan as the second person on the support team, when it was one product, and stayed as it grew into Showpad’s seven products.',
  'I helped design the Tier 1 and Tier 2 model we still use today.',
  'These days I’m the Tier 2 escalation point: the complex cases that come down to logs, APIs or a database query.',
  'I also helped train our Tier 1 team in India, so this role matters a lot to me.'
].join('\n');
export const YOUR_TURN = 'Now your turn: tell us a bit about yourself as a person. Where you’re from, what you enjoy outside work.';

// When a role has no mark from the pack, a simple guess against what this job needs: support, customers, escalations, leading a team.
const RELEVANT_WORDS = /support|customer|client|service desk|help ?desk|escalat|ticket|incident|success|saas|troubleshoot|technical|team lead|shift lead|supervis|manag|coach|mentor/i;
export const guessRelevant = g => RELEVANT_WORDS.test([g.role, g.summary, g.relevanceNote].join(' '));

// Asked about every role, as in chronological (Topgrading style) interviews.
export const ROLE_PROBES = [
  'What were you hired to do there?',
  'What are you most proud of in that role?',
  'What was the hardest part, and how did you handle it?',
  'How many people did you lead or work with?',
  'Why did you move on?'
];

export const STEER = {
  work: ['Talks about work', 'We’ll cover your work in detail next. For now, tell us about you outside work.'],
  ahead: ['Jumps ahead', 'Let’s stay on {company} for now. We’ll get to the next role in a moment.'],
  long: ['Talks too long', 'Sorry to jump in, I want to make sure we get to all your roles.'],
  pause: ['Doesn’t pause', 'Let me stop you there, I have a couple of questions on this role.'],
  vague: ['Stays vague', 'Can you give me one specific example?'],
  we: ['Says “we”', 'What was your part in that, personally?'],
  numbers: ['No results', 'How did you know it worked? Any numbers?'],
  late: ['Short on time', 'We’re a little short on time, so let’s keep this one brief.'],
  last: ['Few minutes left', 'We have about five minutes left. Any last question for us?']
};
export const STEER_FOR = {welcome:[], about:['work', 'long'], role:['ahead', 'pause', 'long', 'vague', 'we', 'numbers', 'late'], theirs:['last'], close:[]};
export const steerText = (id, company = '') => [STEER[id][0], STEER[id][1].replace('{company}', company || 'this role')];

const sameCompany = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

// Every role, oldest first: the resume's experience, with each question attached to its role.
// A question whose role is not in the experience list becomes a role of its own, placed by year.
export function roleGroups(c) {
  const groups = [...(c.experience || [])].map((e, i) => ({e, i}))
    .sort((a, b) => (firstYear(a.e.start || a.e.years) || 9999) - (firstYear(b.e.start || b.e.years) || 9999) || a.i - b.i)
    .map(({e, i}) => ({idx:i, company:str(e.company).trim(), role:str(e.role).trim(), years:str(e.years).trim() || [e.start, e.end].filter(Boolean).join('-'),
      start:firstYear(e.start || e.years), relevant:typeof e.relevant === 'boolean' ? e.relevant : null, guessed:typeof e.relevant !== 'boolean', relevanceNote:str(e.relevanceNote), summary:str(e.summary), keys:[]}))
    .filter(g => g.company);
  const loose = [];
  for (const q of c.questions || []) {
    if (!str(q.company).trim()) { loose.push('q:' + q.id); continue; }
    const same = groups.filter(g => sameCompany(g.company, q.company)), qYear = firstYear(q.years), qRole = norm(q.role);
    let g = same.find(g => qRole && norm(g.role) === qRole)
      || same.find(g => qRole && norm(g.role) && (norm(g.role).includes(qRole) || qRole.includes(norm(g.role))))
      || same.find(g => qYear && g.start === qYear)
      || (same.length === 1 && !same[0].extra ? same[0] : null);
    if (!g && same.length && !qRole) g = same[same.length - 1];
    if (!g) {
      g = {idx:-1, company:str(q.company).trim(), role:str(q.role).trim(), years:str(q.years).trim(), start:qYear, relevant:null, guessed:true, relevanceNote:'', summary:'', keys:[], extra:true};
      const at = groups.findIndex(x => (x.start || 9999) > (qYear || 9999));
      if (at < 0) groups.push(g); else groups.splice(at, 0, g);
    }
    g.keys.push('q:' + q.id);
  }
  for (const g of groups) if (g.relevant === null) { g.relevant = guessRelevant(g); g.guessed = true; }
  return {groups, loose};
}

export const roleLabel = g => [g.company, g.role].filter(Boolean).join(' · ');

// The run of show: cue steps (key "lead:…") with each role's question keys right after it.
export function runOfShow(c, {opening = '', about = ''} = {}) {
  const name = firstName(c), lines = text => str(text).split('\n').map(l => l.trim()).filter(Boolean);
  const {groups, loose} = roleGroups(c), steps = [];
  steps.push({key:'lead:welcome', cue:'welcome', title:'Opening',
    say:lines(opening).length ? lines(opening) : [`Thanks for joining${name ? ', ' + name : ''}. Here is how the interview will go.`],
    tip:'Get their OK to interrupt. It makes steering easy later.'});
  steps.push({key:'lead:about', cue:'about', title:'About me', say:[...(lines(about).length ? lines(about) : lines(DEFAULT_ABOUT)), YOUR_TURN],
    tip:'Keep yours to a minute. Then let them talk about themselves, not work yet.'});
  groups.forEach((g, i) => {
    steps.push({key:`lead:role:${i}`, cue:'role', title:roleLabel(g), group:g,
      say:[i === 0 ? `Let’s start with ${g.company}${g.role ? `, ${g.role}` : ''}.` : `Next, ${g.company}${g.role ? `, ${g.role}` : ''}.`],
      tip:g.relevant === false ? 'Not relevant to this job. Let them summarise, then move on.'
        : g.keys.length ? 'Let them finish. Then ask the questions that follow.' : 'No prepared questions. Let them finish, then use one or two questions below.'});
    steps.push(...g.keys.map(key => ({key, cue:'', group:g})));
  });
  steps.push(...loose.map(key => ({key, cue:''})));
  steps.push({key:'lead:theirs', cue:'theirs', title:'Their questions', say:['That’s everything from us. What would you like to ask us?'],
    tip:'Note what they ask. It shows what they care about.'});
  steps.push({key:'lead:close', cue:'close', title:'Close',
    say:[`Thanks for your time today${name ? ', ' + name : ''}.`, 'Next steps: we’ll come back to you within [X] days.'],
    tip:'Then make your Pass / Not passed call in Debrief.'});
  return steps;
}
