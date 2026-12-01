// M4 Application and Offer Tracking (FR-15 to FR-19)
const { fail, cleanText, nowIso, parseList } = require('../util');
const { matchScore } = require('../logic');
const {
  getSettings, getProfile, notify, notifyCompany, notifyAdmins, companyReply, candidateCode, audit,
} = require('./common');

const ACTIVE = ['applied', 'shortlisted', 'oa', 'interview'];
const STAGE_ORDER = ['applied', 'shortlisted', 'oa', 'interview', 'offer'];

// FR-16: student's tracker
async function myApplications({ db, user, now }) {
  const rows = await db.all(`SELECT a.*, j.title, j.type, j.deadline, j.location, c.name AS company_name, c.color AS company_color, j.company_id,
                         o.id AS offer_id, o.status AS offer_status
                       FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
                       LEFT JOIN offers o ON o.app_id = a.id
                       WHERE a.student_id = ? ORDER BY a.applied_at DESC`, [user.id]);
  const settings = await getSettings(db);
  return {
    applications: rows.map((r) => {
      const waitingDays = (now - new Date(r.applied_at)) / 86400000;
      return { ...r, is_super: !!r.is_super, overdue: r.status === 'applied' && waitingDays > settings.overdue_days, thread: `app-${r.id}` };
    }),
  };
}

async function loadCompanyApp(db, user, id) {
  const app = await db.get(`SELECT a.*, j.company_id, j.title, c.name AS company_name FROM applications a
                      JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id WHERE a.id = ?`, [id]);
  if (!app || app.company_id !== user.company_id) fail(404, 'Application not found.');
  return app;
}

// Recruiter pipeline: names are visible only after a match (shortlisted onwards).
async function pipeline({ db, user }) {
  const rows = await db.all(`SELECT a.*, j.title, j.skills AS job_skills, u.name, u.email, p.branch, p.batch, p.cgpa, p.skills,
                         o.amount, o.unit, o.status AS offer_status
                       FROM applications a JOIN jobs j ON j.id = a.job_id JOIN users u ON u.id = a.student_id
                       JOIN student_profiles p ON p.user_id = u.id LEFT JOIN offers o ON o.app_id = a.id
                       WHERE j.company_id = ? AND a.status != 'applied' ORDER BY a.responded_at DESC`, [user.company_id]);
  return {
    applications: rows.map((r) => {
      const revealed = r.recruiter_decision === 'shortlist';
      return {
        id: r.id, job_id: r.job_id, title: r.title, status: r.status, is_super: !!r.is_super,
        name: revealed ? r.name : candidateCode(r.id), email: revealed ? r.email : null,
        branch: r.branch, batch: r.batch, cgpa: r.cgpa, skills: parseList(r.skills),
        match: matchScore({ skills: r.skills, cgpa: r.cgpa }, { skills: r.job_skills }),
        oa_date: r.oa_date, interview_date: r.interview_date, applied_at: r.applied_at, responded_at: r.responded_at,
        offer: r.amount ? { amount: r.amount, unit: r.unit, status: r.offer_status } : null,
        thread: revealed ? `app-${r.id}` : null,
      };
    }),
  };
}

// FR-15: move a candidate to OA or Interview with a date.
async function moveStage({ db, user, params, body, now }) {
  const app = await loadCompanyApp(db, user, params.id);
  const stage = body.stage;
  if (!['oa', 'interview'].includes(stage)) fail(400, 'Stage must be OA or interview.');
  if (!ACTIVE.includes(app.status) || app.status === 'applied') fail(409, 'Shortlist the candidate first.');
  if (STAGE_ORDER.indexOf(stage) <= STAGE_ORDER.indexOf(app.status)) fail(409, 'Candidates can only move forward.');
  const date = new Date(body.date);
  if (Number.isNaN(date.getTime())) fail(400, 'Pick a date and time.');
  await db.run(`UPDATE applications SET status = ?, ${stage}_date = ?, reminder_sent = 0 WHERE id = ?`, [stage, date.toISOString(), app.id]);
  const label = stage === 'oa' ? 'Online assessment' : 'Interview';
  await notify(db, app.student_id, `${label} scheduled for ${app.title} at ${app.company_name} on ${date.toUTCString().slice(0, 22)} (UTC).`, '#tracker', now, { email: true });
  await db.run('INSERT INTO messages (thread, sender_id, text, sent_at) VALUES (?, NULL, ?, ?)',
    [`app-${app.id}`, `${label} scheduled for ${date.toUTCString().slice(0, 22)} (UTC).`, nowIso(now)]);
  return { ok: true };
}

async function sendOffer({ db, user, params, body, now }) {
  const app = await loadCompanyApp(db, user, params.id);
  if (!['shortlisted', 'oa', 'interview'].includes(app.status)) fail(409, 'Only shortlisted candidates can get an offer.');
  const amount = Number(body.amount);
  if (!(amount > 0)) fail(400, 'Enter the offer amount.');
  const unit = body.unit === 'month' ? 'month' : 'year';
  return db.tx(async (db) => {
    await db.run(`INSERT INTO offers (app_id, amount, unit, joining_bonus, location, start_date, ppo, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [app.id, amount, unit, Number(body.joining_bonus) || 0,
      cleanText(body.location, 80), cleanText(body.start_date, 20), body.ppo ? 1 : 0, nowIso(now)]);
    await db.run("UPDATE applications SET status = 'offer' WHERE id = ?", [app.id]);
    await notify(db, app.student_id, `You have an offer from ${app.company_name} for ${app.title}!`, '#offers', now, { email: true });
    await audit(db, user.id, 'offer.send', `${app.title} at ${app.company_name}: ₹${amount} per ${unit}`, now);
    return { ok: true };
  });
}

async function rejectLater({ db, user, params, now }) {
  const app = await loadCompanyApp(db, user, params.id);
  if (!['shortlisted', 'oa', 'interview'].includes(app.status)) fail(409, 'This candidate is not in an active stage.');
  await db.run("UPDATE applications SET status = 'rejected' WHERE id = ?", [app.id]);
  await notify(db, app.student_id, `${app.company_name} won't be moving forward with your ${app.title} application.`, '#tracker', now);
  return { ok: true };
}

async function recruiterStats({ db, user, now }) {
  const reply = await companyReply(db, user.company_id, now);
  const counts = await db.all(`SELECT a.status, COUNT(*) AS n FROM applications a JOIN jobs j ON j.id = a.job_id
                         WHERE j.company_id = ? GROUP BY a.status`, [user.company_id]);
  const overdueDays = (await getSettings(db)).overdue_days;
  const cutoff = nowIso(new Date(now.getTime() - overdueDays * 86400000));
  const overdue = (await db.all(`SELECT a.id, a.applied_at, j.title FROM applications a JOIN jobs j ON j.id = a.job_id
                          WHERE j.company_id = ? AND a.status = 'applied' AND a.applied_at < ?`, [user.company_id, cutoff]))
    .map((r) => ({ ...r, code: candidateCode(r.id) }));
  return { reply, counts, overdue, overdueDays };
}

// FR-17: offers side by side
async function myOffers({ db, user }) {
  return {
    offers: (await db.all(`SELECT o.*, a.job_id, j.title, j.type, j.location AS job_location, c.name AS company_name, c.color AS company_color
                    FROM offers o JOIN applications a ON a.id = o.app_id JOIN jobs j ON j.id = a.job_id
                    JOIN companies c ON c.id = j.company_id WHERE a.student_id = ? ORDER BY o.created_at`, [user.id]))
      .map((o) => ({ ...o, ppo: !!o.ppo })),
    policy: !!(await getSettings(db)).one_offer_policy,
  };
}

async function loadMyOffer(db, user, id) {
  const offer = await db.get(`SELECT o.*, a.student_id, j.company_id, j.type, j.title, c.name AS company_name FROM offers o
                        JOIN applications a ON a.id = o.app_id JOIN jobs j ON j.id = a.job_id
                        JOIN companies c ON c.id = j.company_id WHERE o.id = ?`, [id]);
  if (!offer || offer.student_id !== user.id) fail(404, 'Offer not found.');
  if (offer.status !== 'pending') fail(409, `You already ${offer.status} this offer.`);
  return offer;
}

// FR-18 / UC-04: accept one offer, decline the rest, apply the one-offer policy.
async function acceptOffer({ db, user, params, now }) {
  const offer = await loadMyOffer(db, user, params.id);
  const policy = !!(await getSettings(db)).one_offer_policy;
  return db.tx(async (db) => {
    await db.run("UPDATE offers SET status = 'accepted' WHERE id = ?", [offer.id]);
    await notifyCompany(db, offer.company_id, `${user.name} accepted your offer for ${offer.title}.`, '#pipeline', now);

    let declined = 0;
    let withdrawn = 0;
    if (offer.type !== 'gig') {
      const others = await db.all(`SELECT o.id, j.company_id, j.title FROM offers o JOIN applications a ON a.id = o.app_id
                             JOIN jobs j ON j.id = a.job_id WHERE a.student_id = ? AND o.status = 'pending' AND o.id != ? AND j.type != 'gig'`, [user.id, offer.id]);
      for (const o of others) {
        await db.run("UPDATE offers SET status = 'declined' WHERE id = ?", [o.id]);
        await notifyCompany(db, o.company_id, `${user.name} declined your offer for ${o.title}.`, '#pipeline', now);
        declined += 1;
      }
      if (policy) {
        const active = await db.all(`SELECT a.id, j.company_id, j.title FROM applications a JOIN jobs j ON j.id = a.job_id
                               WHERE a.student_id = ? AND a.status IN ('applied','shortlisted','oa','interview') AND j.type != 'gig'`, [user.id]);
        for (const a of active) {
          await db.run("UPDATE applications SET status = 'withdrawn' WHERE id = ?", [a.id]);
          await notifyCompany(db, a.company_id, `A candidate for ${a.title} withdrew after accepting another offer.`, '#pipeline', now);
          withdrawn += 1;
        }
      }
      await notifyAdmins(db, `${user.name} is placed at ${offer.company_name} (${offer.title}).`, '#dashboard', now);
    }
    await audit(db, user.id, 'offer.accept', `${offer.title} at ${offer.company_name} (${declined} other offers declined, ${withdrawn} applications withdrawn)`, now);
    return { ok: true, declined, withdrawn, policy };
  });
}

async function declineOffer({ db, user, params, now }) {
  const offer = await loadMyOffer(db, user, params.id);
  await db.run("UPDATE offers SET status = 'declined' WHERE id = ?", [offer.id]);
  await notifyCompany(db, offer.company_id, `${user.name} declined your offer for ${offer.title}.`, '#pipeline', now);
  return { ok: true };
}

// Recruiters can open a candidate's resume only after a match (privacy: NFR-02).
async function candidateResume({ db, user, params }) {
  const app = await loadCompanyApp(db, user, params.id);
  if (app.recruiter_decision !== 'shortlist') fail(403, 'Resumes unlock after you shortlist the candidate.');
  const doc = await db.get("SELECT file_name, mime, data FROM documents WHERE user_id = ? AND kind = 'resume'", [app.student_id]);
  if (!doc) fail(404, 'This candidate hasn’t uploaded a resume PDF yet.');
  return doc;
}

// Reminder a day before each online test or interview (in-app + email). Run by a timer.
async function runReminders(db, now = new Date()) {
  const soon = nowIso(new Date(now.getTime() + 24 * 3600000));
  const rows = await db.all(`SELECT a.id, a.student_id, a.status, a.oa_date, a.interview_date, j.title, c.name AS company_name
      FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
      WHERE a.reminder_sent = 0 AND ((a.status = 'oa' AND a.oa_date > ? AND a.oa_date <= ?)
         OR (a.status = 'interview' AND a.interview_date > ? AND a.interview_date <= ?))`, [nowIso(now), soon, nowIso(now), soon]);
  for (const r of rows) {
    const when = r.status === 'oa' ? r.oa_date : r.interview_date;
    const label = r.status === 'oa' ? 'online test' : 'interview';
    const hours = Math.max(1, Math.round((new Date(when) - now) / 3600000));
    await notify(db, r.student_id, `Reminder: your ${label} for ${r.title} at ${r.company_name} is in about ${hours} hour${hours > 1 ? 's' : ''}.`, '#tracker', now, { email: true });
    await db.run('UPDATE applications SET reminder_sent = 1 WHERE id = ?', [r.id]);
  }
  return rows.length;
}

module.exports = {
  candidateResume, runReminders,
  myApplications, pipeline, moveStage, sendOffer, rejectLater, recruiterStats, myOffers, acceptOffer, declineOffer, getProfile,
};
