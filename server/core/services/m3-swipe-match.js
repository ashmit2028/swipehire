// M3 Swipe and Matching (FR-07 to FR-14)
const { fail, cleanText, nowIso, parseList } = require('../util');
const { eligibility, matchScore, coverLetter, aiLetterPrompt } = require('../logic');
const {
  getSettings, getProfile, isProfileComplete, isPlaced, notify, notifyCompany, companyReply, jobRow, shapeJob, candidateCode, eligibilityOptions, audit,
} = require('./common');

async function superUsed(db, studentId, now) {
  const weekAgo = nowIso(new Date(now.getTime() - 7 * 86400000));
  return (await db.get('SELECT COUNT(*) AS n FROM applications WHERE student_id = ? AND is_super = 1 AND applied_at > ?', [studentId, weekAgo])).n;
}

// The student's deck: only eligible drives, sorted by match score (UC-02 steps 1-2).
async function deck({ db, user, now }) {
  const profile = await getProfile(db, user.id);
  const settings = await getSettings(db);
  const superLeft = Math.max(0, settings.super_quota - await superUsed(db, user.id, now));
  if (!isProfileComplete(profile)) return { profileComplete: false, cards: [], hidden: [], superLeft };

  const opts = await eligibilityOptions(db, user.id, now);
  const placed = opts.placed;
  const jobs = await db.all(`SELECT j.*, c.name AS company_name, c.type AS company_type, c.color AS company_color, c.about AS company_about
                       FROM jobs j JOIN companies c ON c.id = j.company_id
                       WHERE j.status = 'open' AND j.id NOT IN (SELECT job_id FROM swipes WHERE student_id = ?)`, [user.id]);
  const replyCache = {};
  const cards = [];
  const hidden = [];
  for (const job of jobs) {
    const e = eligibility(profile, job, opts);
    if (!e.eligible) {
      if (new Date(job.deadline) >= now) hidden.push({ id: job.id, title: job.title, company_name: job.company_name, type: job.type, reasons: e.reasons });
      continue;
    }
    if (!(job.company_id in replyCache)) replyCache[job.company_id] = await companyReply(db, job.company_id, now);
    cards.push({ ...shapeJob(job), match: matchScore(profile, job), reply: replyCache[job.company_id] });
  }
  cards.sort((a, b) => b.match.score - a.match.score || new Date(a.deadline) - new Date(b.deadline));
  return {
    profileComplete: true, placed, cards, hidden, superLeft, undoSeconds: settings.undo_seconds,
    verification: { required: opts.requireVerified, status: profile.verification_status, note: profile.verification_note },
  };
}

async function previewLetter({ db, user, params }) {
  const job = await jobRow(db, params.jobId);
  if (!job) fail(404, 'Drive not found.');
  return { letter: coverLetter(user.name, await getProfile(db, user.id), job, job.company_name) };
}

// AI cover letter: the prompt is built here so the server and the browser demo write the same way.
async function letterPrompt({ db, user, params }) {
  const job = await jobRow(db, params.jobId);
  if (!job) fail(404, 'Drive not found.');
  return { prompt: aiLetterPrompt(user.name, await getProfile(db, user.id), job, job.company_name) };
}

async function aiLetter({ db, user, params, ctx }) {
  if (!ctx || !ctx.ai) fail(503, 'AI writing is not set up on this server. Use the standard letter, or ask your admin to add an API key.');
  const { prompt } = await letterPrompt({ db, user, params });
  let text;
  try {
    text = await ctx.ai(prompt);
  } catch (err) {
    fail(502, 'The AI service did not answer. Try again in a minute.');
  }
  if (!text || text.length < 50) fail(502, 'The AI service returned an empty letter. Try again.');
  return { letter: text.trim() };
}

// FR-09 / FR-10 / FR-11: record a swipe; right and super swipes create an application.
async function swipe({ db, user, body, now }) {
  const direction = body.direction;
  if (!['left', 'up', 'right', 'super'].includes(direction)) fail(400, 'Swipe left, right, up or Super Apply.');
  const job = await jobRow(db, body.job_id);
  if (!job) fail(404, 'Drive not found.');
  const profile = await getProfile(db, user.id);
  if (!isProfileComplete(profile)) fail(400, 'Complete your profile before applying.');
  if (direction !== 'left' && direction !== 'up' && !user.email_verified) fail(403, 'Confirm your email address first. We sent you a link when you signed up.');
  const settings = await getSettings(db);
  const e = eligibility(profile, job, await eligibilityOptions(db, user.id, now));
  if (!e.eligible && direction !== 'left') fail(403, `You're not eligible: ${e.reasons[0]}.`);

  const existing = await db.get('SELECT * FROM swipes WHERE student_id = ? AND job_id = ?', [user.id, job.id]);
  if (existing && existing.direction !== 'up') fail(409, 'You already swiped on this drive.');

  return db.tx(async (db) => {
    let applicationId = null;
    if (direction === 'right' || direction === 'super') {
      if (direction === 'super' && await superUsed(db, user.id, now) >= settings.super_quota) {
        fail(429, 'No Super Applies left this week.');
      }
      const letter = direction === 'super' && cleanText(body.cover_letter, 4000)
        ? cleanText(body.cover_letter, 4000)
        : coverLetter(user.name, profile, job, job.company_name);
      applicationId = (await db.run(`INSERT INTO applications (student_id, job_id, cover_letter, is_super, applied_at)
                              VALUES (?, ?, ?, ?, ?)`, [user.id, job.id, letter, direction === 'super' ? 1 : 0, nowIso(now)])).id;
      await notifyCompany(db, job.company_id, `${direction === 'super' ? 'Super Apply' : 'New application'} for ${job.title}`, '#candidates', now);
    }
    let swipeId;
    if (existing) {
      await db.run('UPDATE swipes SET direction = ?, swiped_at = ? WHERE id = ?', [direction, nowIso(now), existing.id]);
      swipeId = existing.id;
    } else {
      swipeId = (await db.run('INSERT INTO swipes (student_id, job_id, direction, swiped_at) VALUES (?, ?, ?, ?)',
        [user.id, job.id, direction, nowIso(now)])).id;
    }
    return {
      swipe_id: swipeId,
      application_id: applicationId,
      undo_until: nowIso(new Date(now.getTime() + settings.undo_seconds * 1000)),
      superLeft: Math.max(0, settings.super_quota - await superUsed(db, user.id, now)),
    };
  });
}

// FR-12: the last swipe can be undone within the undo window.
async function undo({ db, user, params, now }) {
  const s = await db.get('SELECT * FROM swipes WHERE id = ? AND student_id = ?', [params.id, user.id]);
  if (!s) fail(404, 'Swipe not found.');
  const { undo_seconds: secs } = await getSettings(db);
  if (now - new Date(s.swiped_at) > (secs + 2) * 1000) fail(410, `Undo is only possible within ${secs} seconds.`);
  return db.tx(async (db) => {
    const app = await db.get('SELECT * FROM applications WHERE student_id = ? AND job_id = ?', [user.id, s.job_id]);
    if (app) {
      if (app.status !== 'applied') fail(409, 'The recruiter already responded, so this can’t be undone.');
      await db.run('DELETE FROM applications WHERE id = ?', [app.id]);
    }
    await db.run('DELETE FROM swipes WHERE id = ?', [s.id]);
    return { ok: true, job_id: s.job_id };
  });
}

async function saved({ db, user, now }) {
  const profile = await getProfile(db, user.id);
  const opts = await eligibilityOptions(db, user.id, now);
  const rows = await db.all(`SELECT j.*, c.name AS company_name, c.color AS company_color, c.type AS company_type, s.id AS swipe_id
                       FROM swipes s JOIN jobs j ON j.id = s.job_id JOIN companies c ON c.id = j.company_id
                       WHERE s.student_id = ? AND s.direction = 'up' ORDER BY j.deadline`, [user.id]);
  return {
    jobs: rows.map((j) => ({
      ...shapeJob(j),
      match: matchScore(profile, j),
      eligibility: eligibility(profile, j, opts),
    })),
  };
}

async function unsave({ db, user, params }) {
  await db.run("DELETE FROM swipes WHERE student_id = ? AND job_id = ? AND direction = 'up'", [user.id, params.jobId]);
  return { ok: true };
}

// ----- Recruiter side: blind review (FR-13, FR-14) -----

async function recruiterDeck({ db, user }) {
  if (!user.approved) return { approved: false, cards: [] };
  const rows = await db.all(`SELECT a.*, j.title, j.skills AS job_skills, j.min_cgpa, j.type AS job_type, p.branch, p.batch, p.cgpa, p.backlogs,
                         p.skills, p.projects, p.bio
                       FROM applications a JOIN jobs j ON j.id = a.job_id JOIN student_profiles p ON p.user_id = a.student_id
                       WHERE j.company_id = ? AND a.status = 'applied'
                       ORDER BY a.is_super DESC, a.applied_at ASC`, [user.company_id]);
  return {
    approved: true,
    cards: rows.map((r) => ({
      id: r.id,
      code: candidateCode(r.id),            // no name, photo or email before a match
      job_id: r.job_id,
      job_title: r.title,
      is_super: !!r.is_super,
      applied_at: r.applied_at,
      cover_letter: r.cover_letter.replace(/^I'm [^,]+,/m, "I'm a candidate,").replace(/\n[^\n]+$/, '\n[Name hidden until match]'),
      branch: r.branch,
      batch: r.batch,
      cgpa: r.cgpa,
      backlogs: r.backlogs,
      skills: parseList(r.skills),
      projects: r.projects,
      bio: r.bio,
      match: matchScore({ skills: r.skills, cgpa: r.cgpa }, { skills: r.job_skills }),
    })),
  };
}

async function decide({ db, user, params, body, now }) {
  if (!user.approved) fail(403, 'The placement cell has not approved your account yet.');
  const app = await db.get(`SELECT a.*, j.company_id, j.title, c.name AS company_name FROM applications a
                      JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id WHERE a.id = ?`, [params.id]);
  if (!app || app.company_id !== user.company_id) fail(404, 'Application not found.');
  if (app.status !== 'applied') fail(409, 'You already reviewed this candidate.');
  const decision = body.decision;
  if (!['shortlist', 'reject'].includes(decision)) fail(400, 'Decision must be shortlist or reject.');

  return db.tx(async (db) => {
    if (decision === 'reject') {
      await db.run("UPDATE applications SET status = 'rejected', recruiter_decision = 'reject', responded_at = ? WHERE id = ?", [nowIso(now), app.id]);
      await notify(db, app.student_id, `${app.company_name} won't be moving forward with your ${app.title} application.`, '#tracker', now);
      return { status: 'rejected' };
    }
    await db.run("UPDATE applications SET status = 'shortlisted', recruiter_decision = 'shortlist', responded_at = ? WHERE id = ?", [nowIso(now), app.id]);
    const thread = `app-${app.id}`;
    await db.run('INSERT INTO messages (thread, sender_id, text, sent_at) VALUES (?, NULL, ?, ?)',
      [thread, `It's a match. ${app.company_name} shortlisted this application for ${app.title}. Say hello!`, nowIso(now)]);
    await notify(db, app.student_id, `It's a match! ${app.company_name} shortlisted you for ${app.title}.`, `#chat-${thread}`, now, { email: true });
    const student = await db.get('SELECT name, email FROM users WHERE id = ?', [app.student_id]);
    return { status: 'shortlisted', match: true, thread, student };
  });
}

module.exports = { deck, previewLetter, letterPrompt, aiLetter, swipe, undo, saved, unsave, recruiterDeck, decide, superUsed };
