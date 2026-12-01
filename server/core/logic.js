// Business rules of SwipeHire TIET.
// Pure functions only (no database), so they are easy to explain and to test.

const { parseList } = require('./util');

const FREE_EMAIL_DOMAINS = [
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'outlook.com', 'hotmail.com',
  'live.com', 'icloud.com', 'protonmail.com', 'proton.me', 'rediffmail.com', 'aol.com',
  'zoho.com', 'mail.com', 'gmx.com', 'yandex.com',
];
const COLLEGE_DOMAIN = 'thapar.edu';

const norm = (s) => String(s || '').trim().toLowerCase();
const domainOf = (email) => norm(email).split('@')[1] || '';
const fmt1 = (n) => (Number.isInteger(Number(n)) ? Number(n).toFixed(1) : String(Number(n)));

// FR-01 / FR-02: who may register with which email.
// Recruiter email must belong to the company typed at sign-up.
// "Zestly" + priya@zestly.in passes; "Zestly" + priya@randomsite.com fails.
// Also accepts initials: "Tata Consultancy Services" + hr@tcs.com.
function checkCompanyEmail(email, company) {
  const labels = domainOf(email).split('.');
  const generic = ['co', 'com', 'org', 'net', 'ac', 'edu', 'gov'];
  while (labels.length > 1 && (generic.includes(labels[labels.length - 1]) || labels[labels.length - 1].length <= 3)) {
    labels.pop();
    if (labels.length && !generic.includes(labels[labels.length - 1])) break;
  }
  const brand = (labels[labels.length - 1] || '').replace(/[^a-z0-9]/g, '');
  const words = String(company || '').toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|inc|llp|llc|corp|corporation)\b/g, ' ')
    .split(/[^a-z0-9]+/).filter(Boolean);
  const joined = words.join('');
  const initials = words.map((w) => w[0]).join('');
  if (brand.length >= 2 && words.length && (joined.includes(brand) || brand.includes(words[0]) || brand === initials)) return null;
  return `Your email domain doesn't match ${String(company).trim()}. Use your official ${String(company).trim()} email address.`;
}

function checkEmailForRole(email, role) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) {
    return 'Enter a valid email address.';
  }
  const domain = domainOf(email);
  if (role === 'student' || role === 'senior' || role === 'admin') {
    if (domain !== COLLEGE_DOMAIN) {
      return `Use your @${COLLEGE_DOMAIN} email. Other addresses can't register as a ${role}.`;
    }
  }
  if (role === 'recruiter') {
    if (FREE_EMAIL_DOMAINS.includes(domain)) {
      return 'Use your company email. Free providers like Gmail, Yahoo and Outlook are not accepted for recruiters.';
    }
    if (domain === COLLEGE_DOMAIN) return 'Recruiters must use a company email, not a thapar.edu address.';
  }
  return null;
}

// Feature 13: match score = skills (85%) + CGPA (15%), plus the missing skills.
function matchScore(profile, job) {
  const required = parseList(job.skills);
  const have = new Set(parseList(profile.skills).map(norm));
  const matched = required.filter((s) => have.has(norm(s)));
  const missing = required.filter((s) => !have.has(norm(s)));
  const skillPart = required.length ? matched.length / required.length : 1;
  const cgpa = Math.max(0, Math.min(10, Number(profile.cgpa) || 0));
  const score = Math.round(skillPart * 85 + (cgpa / 10) * 15);
  return { score, matched, missing };
}

// Feature 7 / FR-07: decide if a student can see a drive, and explain why not.
function eligibility(profile, job, { now = new Date(), placed = false, onePolicy = true, requireVerified = false } = {}) {
  const reasons = [];
  // SRS 3.2.4: CGPA and backlogs are verified by the placement cell before they count.
  if (requireVerified && profile.verification_status && profile.verification_status !== 'verified') {
    reasons.push({
      none: 'Upload your marksheet so the placement cell can verify your CGPA and backlogs',
      pending: 'The placement cell is verifying your CGPA and backlogs',
      rejected: 'Your marksheet was not accepted. Upload it again from your profile',
    }[profile.verification_status]);
  }
  const branches = parseList(job.branches);
  const batches = parseList(job.batches).map(Number);
  const cgpa = Number(profile.cgpa) || 0;
  const backlogs = Number(profile.backlogs) || 0;

  if (job.min_cgpa && cgpa < Number(job.min_cgpa)) {
    reasons.push(`Needs CGPA ${fmt1(job.min_cgpa)}; yours is ${fmt1(cgpa)}`);
  }
  if (branches.length && !branches.includes(profile.branch)) {
    reasons.push(`Open to ${branches.join(', ')} only`);
  }
  if (job.max_backlogs !== null && job.max_backlogs !== undefined && backlogs > Number(job.max_backlogs)) {
    reasons.push(Number(job.max_backlogs) === 0
      ? `No active backlogs allowed; you have ${backlogs}`
      : `Allows at most ${job.max_backlogs} active backlog(s); you have ${backlogs}`);
  }
  if (batches.length && !batches.includes(Number(profile.batch))) {
    reasons.push(`Only for the ${batches.join(', ')} batch`);
  }
  if (new Date(job.deadline) < now) reasons.push('The deadline has passed');
  if (job.status && job.status !== 'open') reasons.push('This drive is closed');
  if (placed && onePolicy && job.type !== 'gig') {
    reasons.push("You've accepted an offer, so the one-offer policy applies (campus gigs stay open)");
  }
  return { eligible: reasons.length === 0, reasons };
}

const BRANCH_NAMES = {
  COE: 'Computer Engineering', CSE: 'Computer Science and Engineering', ECE: 'Electronics and Communication',
  EE: 'Electrical Engineering', ME: 'Mechanical Engineering', CHE: 'Chemical Engineering',
  CIE: 'Civil Engineering', BT: 'Biotechnology', ENC: 'Electronics and Computer', MBA: 'MBA',
};

function joinWords(list) {
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

// Feature 14: cover letter written from the profile and the job.
function coverLetter(name, profile, job, companyName) {
  const { matched, missing } = matchScore(profile, job);
  const firstProject = String(profile.projects || '').split('\n').map((s) => s.trim()).find(Boolean);
  const branch = BRANCH_NAMES[profile.branch] || profile.branch || 'engineering';
  const lines = [
    `Dear ${companyName} hiring team,`,
    '',
    `I'm ${name}, a ${branch} student at Thapar Institute of Engineering & Technology `
      + `(batch of ${profile.batch || '—'}, CGPA ${fmt1(profile.cgpa || 0)}). I'd like to apply for the ${job.title} role.`,
    '',
  ];
  const body = [];
  if (matched.length) body.push(`I've worked hands-on with ${joinWords(matched.slice(0, 4))}, which this role asks for.`);
  if (firstProject) body.push(`Most recently I built ${firstProject.replace(/\.$/, '')}.`);
  if (missing.length) body.push(`I'm actively building my ${joinWords(missing.slice(0, 2))} skills as well.`);
  if (!body.length) body.push('I learn quickly and enjoy building things end to end.');
  lines.push(body.join(' '), '', `I'd welcome the chance to talk about how I can contribute to ${companyName}.`, '', 'Regards,', name);
  return lines.join('\n');
}

// Feature 14 (AI): instructions for writing a personal cover letter with an AI model.
function aiLetterPrompt(name, profile, job, company) {
  const { matched, missing } = matchScore(profile, job);
  return [
    'Write a cover letter for a university student applying through the campus placement portal.',
    'Rules: 150 to 220 words. Plain text only, no markdown, no placeholders like [Company].',
    'Be specific and honest: use only the facts below and never invent experience, numbers or employers.',
    'Mention the matching skills naturally. If skills are missing, you may say the student is learning them.',
    `Start with "Dear ${company} hiring team," and end with "Regards," followed by the student's name on its own line.`,
    'Reply with the letter only.',
    '',
    'STUDENT',
    `Name: ${name}`,
    `Programme: ${BRANCH_NAMES[profile.branch] || profile.branch} at Thapar Institute of Engineering & Technology, batch of ${profile.batch}, CGPA ${profile.cgpa}`,
    `Skills: ${parseList(profile.skills).join(', ') || 'not listed'}`,
    `Projects: ${String(profile.projects || 'not listed').replace(/\n/g, '; ')}`,
    profile.bio ? `About: ${profile.bio}` : '',
    profile.resume_text ? `Resume (excerpt): ${String(profile.resume_text).slice(0, 1500)}` : '',
    '',
    'JOB',
    `Company: ${company}${job.company_about ? ` (${job.company_about})` : ''}`,
    `Role: ${job.title} (${job.type === 'gig' ? 'campus gig' : job.type}), ${job.location || ''}`,
    `Description: ${job.description || 'not given'}`,
    `Skills asked for: ${parseList(job.skills).join(', ')}`,
    `Student has: ${matched.join(', ') || 'none of them yet'}; missing: ${missing.join(', ') || 'none'}`,
  ].filter((l) => l !== '').join('\n');
}

// Feature 15: ATS resume check, score out of 100 with suggestions.
const ACTION_VERBS = ['built', 'led', 'designed', 'developed', 'implemented', 'improved', 'launched', 'created',
  'managed', 'optimized', 'optimised', 'analyzed', 'analysed', 'automated', 'reduced', 'increased', 'organised',
  'organized', 'deployed', 'trained', 'won', 'mentored', 'coordinated'];

function atsCheck(text, demandSkills = []) {
  const t = String(text || '');
  const lower = t.toLowerCase();
  const words = t.split(/\s+/).filter(Boolean).length;
  const checks = [];
  const add = (label, got, max, tip) => checks.push({ label, points: Math.round(got), max, ok: got >= max, tip: got >= max ? null : tip });

  add('Length', words >= 250 && words <= 900 ? 15 : words >= 120 ? 8 : words > 0 ? 3 : 0, 15,
    words < 250 ? `Your resume has ${words} words. Aim for 250 to 900 so recruiters see enough detail.`
      : 'Trim to under 900 words; one page is ideal for freshers.');

  const sections = { education: /education|academic/, projects: /project/, skills: /skill/, experience: /experience|internship|intern\b/ };
  const foundSections = Object.keys(sections).filter((k) => sections[k].test(lower));
  const missingSections = Object.keys(sections).filter((k) => !foundSections.includes(k));
  add('Sections', foundSections.length * 5, 20, `Add clear headings for: ${missingSections.join(', ')}.`);

  const hasEmail = /[^\s@]+@[^\s@]+\.[^\s@]+/.test(t);
  const hasPhone = /(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/.test(t);
  const hasLink = /(github\.com|linkedin\.com|portfolio|https?:\/\/)/.test(lower);
  add('Contact details', (hasEmail ? 5 : 0) + (hasPhone ? 5 : 0) + (hasLink ? 5 : 0), 15,
    `Add your ${[!hasEmail && 'email', !hasPhone && 'phone number', !hasLink && 'GitHub or LinkedIn link'].filter(Boolean).join(', ')}.`);

  const verbs = ACTION_VERBS.filter((v) => new RegExp(`\\b${v}\\b`).test(lower));
  add('Action verbs', Math.min(15, verbs.length * 3), 15, 'Start bullet points with strong verbs like built, led, improved or automated.');

  const numbers = (t.match(/\d+(\.\d+)?\s?(%|x|k|\+|users|students|ms|hrs?)/gi) || []).length;
  add('Measurable results', Math.min(15, numbers * 5), 15, 'Add numbers to show impact, e.g. "cut load time by 40%" or "used by 300 students".');

  const demand = demandSkills.slice(0, 12);
  const hits = demand.filter((s) => lower.includes(norm(s)));
  const kwScore = demand.length ? (hits.length / demand.length) * 20 : 20;
  const misses = demand.filter((s) => !hits.includes(s)).slice(0, 5);
  add('In-demand keywords', kwScore, 20, `Mention skills recruiters here ask for, if you have them: ${misses.join(', ')}.`);

  const score = Math.min(100, checks.reduce((s, c) => s + c.points, 0));
  return { score, words, checks };
}

// Feature 16: which skill to learn to qualify for more jobs.
function skillGap(profile, jobs) {
  const counts = new Map();
  for (const job of jobs) {
    const { missing, score } = matchScore(profile, job);
    for (const skill of missing) {
      const key = norm(skill);
      const entry = counts.get(key) || { skill, jobs: 0, unlocks: 0, companies: new Set() };
      entry.jobs += 1;
      entry.companies.add(job.company_name || '');
      // Would learning only this skill lift the match to 70% or more?
      const req = parseList(job.skills).length || 1;
      if (score < 70 && score + Math.round(85 / req) >= 70) entry.unlocks += 1;
      counts.set(key, entry);
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.unlocks - a.unlocks || b.jobs - a.jobs)
    .slice(0, 6)
    .map((e) => ({ skill: e.skill, jobs: e.jobs, unlocks: e.unlocks, companies: [...e.companies].filter(Boolean).slice(0, 3) }));
}

// Feature 18 / FR-19: recruiter reply rate and average reply time.
function replyStats(apps, { now = new Date(), overdueDays = 3 } = {}) {
  let responded = 0;
  let overdue = 0;
  let totalDays = 0;
  const limit = overdueDays * 24 * 3600 * 1000;
  for (const a of apps) {
    if (a.status === 'withdrawn' && !a.responded_at) continue;
    if (a.responded_at) {
      responded += 1;
      totalDays += (new Date(a.responded_at) - new Date(a.applied_at)) / 86400000;
    } else if (now - new Date(a.applied_at) > limit) {
      overdue += 1;
    }
  }
  const judged = responded + overdue;
  return {
    rate: judged ? Math.round((responded / judged) * 100) : null,
    avgDays: responded ? Math.round((totalDays / responded) * 10) / 10 : null,
    responded,
    overdue,
  };
}

module.exports = {
  FREE_EMAIL_DOMAINS, COLLEGE_DOMAIN, BRANCH_NAMES,
  checkEmailForRole, checkCompanyEmail, matchScore, eligibility, coverLetter, aiLetterPrompt, atsCheck, skillGap, replyStats,
};
