// M5 Career Assistant (FR-21): ATS resume check, skill-gap roadmap
const { cleanText, parseList } = require('../util');
const { atsCheck, skillGap, eligibility } = require('../logic');
const { getProfile } = require('./common');

// The skills most often asked for in open drives, used as ATS keywords.
async function demandSkills(db) {
  const counts = new Map();
  for (const j of await db.all("SELECT skills FROM jobs WHERE status = 'open'")) {
    for (const s of parseList(j.skills)) counts.set(s, (counts.get(s) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
}

async function career({ db, user, now }) {
  const profile = await getProfile(db, user.id);
  const jobs = await db.all(`SELECT j.*, c.name AS company_name FROM jobs j JOIN companies c ON c.id = j.company_id
                       WHERE j.status = 'open' AND j.type != 'gig'`);
  // Skill gap only looks at drives the student qualifies for academically.
  const academic = jobs.filter((j) => eligibility(profile, j, { now }).eligible); // ignores verification on purpose
  return {
    ats: atsCheck(profile.resume_text, await demandSkills(db)),
    gap: skillGap(profile, academic),
    demand: (await demandSkills(db)).slice(0, 10),
    hasResume: !!(profile.resume_text && profile.resume_text.trim()),
  };
}

async function checkResume({ db, body }) {
  return { ats: atsCheck(cleanText(body.text, 10000), await demandSkills(db)) };
}

module.exports = { career, checkResume };
