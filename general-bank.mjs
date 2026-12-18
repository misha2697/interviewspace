// General questions available in every interview. Guidance only: only the
// interviewer's own notes are candidate evidence.
export const generalBank = [
  {
    id: 'coach', group: 'manager', title: 'Coach one engineer', competency: 'Developing engineers', minutes: 5,
    text: 'Tell me about one engineer who was struggling. What did you work on with them first?',
    why: 'Shows what their coaching looks like day to day.',
    listenFor: ['One named problem, not "performance"', 'A concrete first step they took', 'How they checked it worked'],
    redFlags: ['Jumps straight to a PIP', 'Only "set expectations and checked in"'],
    digDeeper: ['What could they handle alone a few weeks later?']
  },
  {
    id: 'escalation', group: 'manager', title: 'Friction with Tier 2', competency: 'Working with Tier 2 on escalation quality', minutes: 5,
    text: 'Tell me about a time Tier 2 said your team sent a ticket up too early. How did you handle it?',
    why: 'Shows how they work through disagreement and improve escalations.',
    listenFor: ['Read the actual ticket with both sides', 'Found what was missing', 'Changed how the team escalates'],
    redFlags: ['Takes a side without looking', 'Blames Tier 2 or the engineer'],
    digDeeper: ['What did the next engineer do differently?']
  },
  {
    id: 'ticket', group: 'manager', title: 'Work through a real ticket', competency: 'Hands-on team guidance', minutes: 5,
    text: 'Think of a ticket where a Tier 1 engineer got stuck. What was the first thing you checked together?',
    why: 'Shows how they narrow down a problem and teach someone to do it.',
    listenFor: ['Reproduce before guessing', 'Asked the customer one precise question', 'Let the engineer drive'],
    redFlags: ['Took the ticket over', 'No order to the checks'],
    digDeeper: ['What did that check tell you?']
  },
  {
    id: 'api', group: 'technical', title: 'Explain an API', competency: 'Hands-on team guidance', minutes: 4,
    text: 'An engineer asks, "What’s the difference between an API and a REST API?" How would you explain it?',
    why: 'Checks they can explain the basics simply to a junior engineer.',
    listenFor: ['API = a way for programs to talk', 'REST = over HTTP with URLs and methods', 'Uses a simple example'],
    redFlags: ['Can’t explain without jargon', 'Mixes up API and UI'],
    digDeeper: ['How would you show them one in Postman?'],
    answer: 'An API is any defined way for one program to ask another for data or actions. A REST API does this over HTTP: each thing has a URL, and you use methods like GET, POST, PUT and DELETE, usually with JSON.'
  },
  {
    id: 'rest-post', group: 'technical', title: 'Create a record via REST', competency: 'Hands-on team guidance', minutes: 4,
    text: 'A customer’s integration calls our REST API to create a record. What method does it use, what does it send, and what comes back?',
    why: 'Checks basic API knowledge Tier 1 needs to triage integration tickets.',
    listenFor: ['POST', 'JSON body plus an auth token in a header', 'Status code like 201 and the new ID'],
    redFlags: ['Says GET', 'No idea what comes back'],
    digDeeper: ['Where does the token go?'],
    answer: 'POST to the resource URL. It sends a JSON body and an auth token in a header (e.g. Authorization: Bearer …). It gets back a status code (201 Created, or 200) and JSON with the new record or its ID.'
  },
  {
    id: 'http-errors', group: 'technical', title: 'Read 4xx and 5xx errors', competency: 'Hands-on team guidance', minutes: 4,
    text: 'The same call now returns 400, 401, 403 or 404. What does each tell you, and what would you check first?',
    why: 'Shows they can read an error and send the engineer to the right check.',
    listenFor: ['401 = not authenticated, 403 = no permission', '400 = bad body, 404 = wrong URL or ID', '5xx = our side, escalate with the request ID'],
    redFlags: ['Treats all errors as "a bug"', 'Mixes up 401 and 403'],
    digDeeper: ['What would you include if you escalate a 500?'],
    answer: '400: the request body or fields are wrong. 401: token missing or expired. 403: logged in but not allowed. 404: wrong URL or ID. 429: rate limited, slow down. 5xx: server side, so escalate with the time, request ID and payload.'
  },
  {
    id: 'har', group: 'technical', title: 'Capture a browser problem', competency: 'Working with Tier 2 on escalation quality', minutes: 4,
    text: 'A page won’t load for one user only. What would you ask them to capture so Tier 2 can see what happened?',
    why: 'Checks they know what evidence makes a front-end escalation useful.',
    listenFor: ['HAR file from DevTools Network tab', 'Console errors, time and user', 'Tried incognito or another browser'],
    redFlags: ['Only "a screenshot"', 'Escalates with no evidence'],
    digDeeper: ['How would you explain to a customer how to get a HAR?'],
    answer: 'Open DevTools → Network, reproduce, save a HAR file; copy any Console errors. Note the failing request, its status code, the time and the user. Also try incognito or another browser to rule out extensions and cache.'
  },
  {
    id: 'sso', group: 'technical', title: 'SSO login outage', competency: 'Hands-on team guidance', minutes: 4,
    text: 'A customer’s users suddenly can’t log in through SSO. What would your team check before escalating?',
    why: 'Shows a calm, ordered first response to a high-impact issue.',
    listenFor: ['Everyone or only some users?', 'Recent IdP change or expired certificate', 'Exact error and when it started'],
    redFlags: ['Escalates straight away with no scope', 'Asks users to reset passwords'],
    digDeeper: ['Who would you tell while it’s being fixed?'],
    answer: 'Scope it (all users or some), get the exact error and start time, ask whether the IdP config or signing certificate changed, and try a test login. Then escalate with those details and keep the customer updated.'
  },
  {
    id: 'good-escalation', group: 'technical', title: 'A good escalation ticket', competency: 'Working with Tier 2 on escalation quality', minutes: 3,
    text: 'What makes a good escalation ticket from Tier 1 to Tier 2?',
    why: 'Shows what quality bar they would set for their team.',
    listenFor: ['Steps to reproduce, expected vs actual', 'Evidence: logs, HAR, screenshots', 'What was already tried, impact'],
    redFlags: ['"Just the customer’s words"', 'No mention of what was tried'],
    digDeeper: ['How would you check your team does this?'],
    answer: 'A clear summary; steps to reproduce; expected vs actual; affected account and users; logs, HAR or screenshots; what Tier 1 already tried; business impact and urgency.'
  },
  {
    id: 'integration', group: 'technical', title: 'Broken integration', competency: 'Hands-on team guidance', minutes: 4,
    text: 'A customer says activities used to log to Salesforce and stopped today. What would you ask first?',
    why: 'Shows how they pin down what failed before asking the customer to reconnect.',
    listenFor: ['All users or one?', 'When did it last work, what changed', 'Checks the connection and permissions'],
    redFlags: ['"Reconnect it" as the first step', 'No question about scope or timing'],
    digDeeper: ['What would tell you where the activity stopped?'],
    answer: 'Scope (all users or one), when it last worked, and what changed (password, permissions, field changes). Check the connection status and any sync error log, then try one test activity.'
  }
];

export const universalDigDeeper = ['Can you walk me through one example?', 'Which part did you do yourself?', 'What happened next?'];

export function generalEntries(candidate) {
  return generalBank.flatMap(item => {
    const entry = candidate.generalResponses?.[item.id];
    if (!entry) return [];
    const status = ['asked', 'skipped'].includes(entry.status) ? entry.status : entry.asked ? 'asked' : 'unasked';
    if (status === 'unasked' && !entry.notes?.trim() && !entry.rating && !entry.text?.trim()) return [];
    return [{id:item.id, title:item.title, text:entry.text || item.text, competency:item.competency,
      status, asked:status === 'asked',
      rating:entry.rating || '', notes:entry.notes || '', followup:entry.followup || ''}];
  });
}
