// Helpers shared by the module services.
const { parseList, nowIso } = require('../util');
const { replyStats } = require('../logic');

const DEFAULT_SETTINGS = {
  super_quota: 3,          // Super Applies per student per week (FR-11)
  one_offer_policy: 1,     // accepting an offer withdraws other applications (FR-18)
  undo_seconds: 10,        // undo window for the last swipe (FR-12)
  overdue_days: 3,         // unanswered applications older than this hurt the reply rate
  require_verification: 1, // CGPA and backlogs must be verified by the placement cell before applying
};

async function getSettings(db) {
  const out = { ...DEFAULT_SETTINGS };
  for (const row of await db.all('SELECT setting_key, value FROM settings')) out[row.setting_key] = Number(row.value);
  return out;
}

async function getProfile(db, userId) {
  const p = await db.get('SELECT * FROM student_profiles WHERE user_id = ?', [userId]);
  if (!p) return null;
  return { ...p, skills: parseList(p.skills), interned_at: parseList(p.interned_at) };
}

function isProfileComplete(p) {
  return !!(p && p.branch && p.batch && p.cgpa !== null && p.cgpa !== undefined && p.skills && p.skills.length);
}

// A student is "placed" once they accept an offer for a job or internship (not a campus gig).
async function isPlaced(db, studentId) {
  return !!await db.get(`SELECT 1 FROM offers o JOIN applications a ON a.id = o.app_id JOIN jobs j ON j.id = a.job_id
                   WHERE a.student_id = ? AND o.status = 'accepted' AND j.type != 'gig'`, [studentId]);
}

// In-app notification; with { email: true } it is also emailed (see server/mailer.js).
async function notify(db, userId, text, link = null, now = new Date(), { email = false } = {}) {
  await db.run('INSERT INTO notifications (user_id, text, link, created_at) VALUES (?, ?, ?, ?)', [userId, text, link, nowIso(now)]);
  if (email) {
    const u = await db.get('SELECT email, name FROM users WHERE id = ?', [userId]);
    if (u) await queueEmail(db, u.email, text, `Hi ${u.name.split(' ')[0]},\n\n${text}`, link, now);
  }
}

async function queueEmail(db, to, subject, body, link, now = new Date()) {
  await db.run('INSERT INTO emails (to_email, subject, body, link, created_at) VALUES (?, ?, ?, ?, ?)',
    [to, String(subject).slice(0, 290), body, link, nowIso(now)]);
}

async function notifyCompany(db, companyId, text, link, now, opts) {
  for (const r of await db.all("SELECT id FROM users WHERE role = 'recruiter' AND company_id = ? AND approved = 1", [companyId])) {
    await notify(db, r.id, text, link, now, opts);
  }
}

async function notifyAdmins(db, text, link, now, opts) {
  for (const r of await db.all("SELECT id FROM users WHERE role = 'admin'")) await notify(db, r.id, text, link, now, opts);
}

// Activity log of important actions (NFR-01: accountability).
async function audit(db, actorId, action, details = '', now = new Date()) {
  await db.run('INSERT INTO audit_log (actor_id, action, details, created_at) VALUES (?, ?, ?, ?)',
    [actorId, action, String(details).slice(0, 490), nowIso(now)]);
}

async function companyReply(db, companyId, now) {
  const apps = await db.all(`SELECT a.applied_at, a.responded_at, a.status FROM applications a
                       JOIN jobs j ON j.id = a.job_id WHERE j.company_id = ?`, [companyId]);
  return replyStats(apps, { now, overdueDays: (await getSettings(db)).overdue_days });
}

function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, role: u.role, company_id: u.company_id, approved: !!u.approved, email_verified: !!u.email_verified };
}

async function jobRow(db, id) {
  return await db.get(`SELECT j.*, c.name AS company_name, c.type AS company_type, c.color AS company_color, c.about AS company_about
                 FROM jobs j JOIN companies c ON c.id = j.company_id WHERE j.id = ?`, [id]);
}

function shapeJob(j) {
  return {
    ...j,
    skills: parseList(j.skills),
    branches: parseList(j.branches),
    batches: parseList(j.batches).map(Number),
  };
}

// Anonymous label used during blind review (FR-13).
const candidateCode = (appId) => `C-${1000 + Number(appId) * 7}`;

// Options for logic.eligibility() that come from the database.
async function eligibilityOptions(db, studentId, now) {
  const s = await getSettings(db);
  return { now, placed: await isPlaced(db, studentId), onePolicy: !!s.one_offer_policy, requireVerified: !!s.require_verification };
}

module.exports = {
  DEFAULT_SETTINGS, getSettings, getProfile, isProfileComplete, isPlaced, eligibilityOptions,
  notify, queueEmail, notifyCompany, notifyAdmins, audit, companyReply, publicUser, jobRow, shapeJob, candidateCode,
};
