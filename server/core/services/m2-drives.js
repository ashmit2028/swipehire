// M2 Drive and Eligibility Management (FR-04, FR-05, FR-06, FR-20) + placement cell admin tools
const { fail, cleanText, cleanList, nowIso, parseList } = require('../util');
const { eligibility } = require('../logic');
const {
  getSettings, getProfile, notify, companyReply, jobRow, shapeJob, publicUser, isProfileComplete, eligibilityOptions, audit,
} = require('./common');
const { BRANCHES, BATCHES } = require('./m1-auth-profile');

function readJobInput(body, { partial = false } = {}) {
  const out = {};
  const title = cleanText(body.title, 100);
  if (!partial || body.title !== undefined) {
    if (title.length < 3) fail(400, 'Give the drive a title.');
    out.title = title;
  }
  if (!partial || body.type !== undefined) {
    if (!['job', 'internship', 'gig'].includes(body.type)) fail(400, 'Type must be job, internship or campus gig.');
    out.type = body.type;
  }
  if (!partial || body.deadline !== undefined) {
    const d = new Date(body.deadline);
    if (Number.isNaN(d.getTime())) fail(400, 'Set a valid deadline.');
    out.deadline = d.toISOString();
  }
  if (!partial || body.min_cgpa !== undefined) {
    const c = Number(body.min_cgpa || 0);
    if (!(c >= 0 && c <= 10)) fail(400, 'Minimum CGPA must be between 0 and 10.');
    out.min_cgpa = c;
  }
  if (!partial || body.max_backlogs !== undefined) {
    const b = body.max_backlogs === '' || body.max_backlogs === null || body.max_backlogs === undefined ? null : Number(body.max_backlogs);
    if (b !== null && !(Number.isInteger(b) && b >= 0)) fail(400, 'Allowed backlogs must be a whole number.');
    out.max_backlogs = b;
  }
  if (!partial || body.branches !== undefined) out.branches = JSON.stringify(cleanList(body.branches).filter((b) => BRANCHES.includes(b)));
  if (!partial || body.batches !== undefined) out.batches = JSON.stringify((body.batches || []).map(Number).filter((b) => BATCHES.includes(b)));
  if (!partial || body.skills !== undefined) out.skills = JSON.stringify(cleanList(body.skills, 15));
  for (const k of ['pay', 'location']) if (!partial || body[k] !== undefined) out[k] = cleanText(body[k], 80);
  if (!partial || body.description !== undefined) out.description = cleanText(body.description, 3000);
  if (partial && body.status !== undefined) {
    if (!['open', 'closed'].includes(body.status)) fail(400, 'Status must be open or closed.');
    out.status = body.status;
  }
  return out;
}

async function listJobs({ db, user, now }) {
  const where = user.role === 'recruiter' ? 'WHERE j.company_id = ?' : '';
  const params = user.role === 'recruiter' ? [user.company_id] : [];
  const rows = await db.all(`SELECT j.*, c.name AS company_name, c.color AS company_color, c.type AS company_type,
      (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status != 'withdrawn') AS applicants,
      (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status IN ('shortlisted','oa','interview','offer')) AS shortlisted
      FROM jobs j JOIN companies c ON c.id = j.company_id ${where} ORDER BY j.status, j.deadline`, params);
  return { jobs: rows.map(shapeJob), now: nowIso(now) };
}

async function createJob({ db, user, body, now }) {
  if (user.role === 'recruiter' && !user.approved) fail(403, 'The placement cell has not approved your account yet.');
  const input = readJobInput(body);
  let companyId = user.company_id;
  if (user.role === 'admin') {
    companyId = Number(body.company_id);
    if (!await db.get('SELECT 1 FROM companies WHERE id = ?', [companyId])) fail(400, 'Choose a company or campus poster.');
  }
  if (input.type === 'gig' && user.role !== 'admin') fail(403, 'Only the placement cell posts campus gigs.');

  const id = (await db.run(`INSERT INTO jobs (company_id, posted_by, title, type, pay, location, description, skills, min_cgpa,
      branches, max_backlogs, batches, deadline, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
    companyId, user.id, input.title, input.type, input.pay, input.location, input.description, input.skills,
    input.min_cgpa, input.branches, input.max_backlogs, input.batches, input.deadline, nowIso(now),
  ])).id;

  // FR-06: only eligible students are told about a new drive.
  const job = await jobRow(db, id);
  let notified = 0;
  for (const s of await db.all("SELECT u.id FROM users u WHERE u.role = 'student'")) {
    const p = await getProfile(db, s.id);
    if (!isProfileComplete(p)) continue;
    const e = eligibility(p, job, await eligibilityOptions(db, s.id, now));
    if (e.eligible) {
      await notify(db, s.id, `New ${job.type === 'gig' ? 'campus gig' : job.type}: ${job.title} at ${job.company_name}`, '#discover', now);
      notified += 1;
    }
  }
  await audit(db, user.id, 'drive.create', `${job.title} at ${job.company_name} (${notified} students notified)`, now);
  return { job: shapeJob(job), notified };
}

async function updateJob({ db, user, params, body, now }) {
  const job = await db.get('SELECT * FROM jobs WHERE id = ?', [params.id]);
  if (!job) fail(404, 'Drive not found.');
  if (user.role === 'recruiter' && job.company_id !== user.company_id) fail(403, 'You can only edit your own company’s drives.');
  const input = readJobInput(body, { partial: true });
  const keys = Object.keys(input);
  if (!keys.length) fail(400, 'Nothing to update.');
  await db.run(`UPDATE jobs SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => input[k]), job.id]);
  await audit(db, user.id, input.status ? `drive.${input.status === 'closed' ? 'close' : 'reopen'}` : 'drive.update', job.title, now);
  return { job: shapeJob(await jobRow(db, job.id)) };
}

// ----- Placement cell (admin) -----

async function listRecruiters({ db, now }) {
  const rows = await db.all(`SELECT u.*, c.name AS company_name FROM users u JOIN companies c ON c.id = u.company_id
                       WHERE u.role = 'recruiter' ORDER BY u.approved, u.created_at DESC`);
  const recruiters = [];
  for (const r of rows) {
    recruiters.push({ ...publicUser(r), company_name: r.company_name, created_at: r.created_at, reply: await companyReply(db, r.company_id, now) });
  }
  return { recruiters };
}

async function approveRecruiter({ db, user, params, now }) {
  const r = await db.get("SELECT * FROM users WHERE id = ? AND role = 'recruiter'", [params.id]);
  if (!r) fail(404, 'Recruiter not found.');
  await db.run('UPDATE users SET approved = 1 WHERE id = ?', [r.id]);
  await notify(db, r.id, 'The placement cell approved your account. You can post drives now.', '#jobs', now, { email: true });
  await audit(db, user.id, 'recruiter.approve', `${r.name} <${r.email}>`, now);
  return { ok: true };
}

async function getAdminSettings({ db }) {
  return { settings: await getSettings(db) };
}

async function updateSettings({ db, user, body, now }) {
  const allowed = { super_quota: [0, 20], undo_seconds: [3, 60], overdue_days: [1, 30], one_offer_policy: [0, 1], require_verification: [0, 1] };
  const before = await getSettings(db);
  const changes = [];
  for (const [key, [min, max]] of Object.entries(allowed)) {
    if (body[key] === undefined) continue;
    const v = Number(body[key] === true ? 1 : body[key] === false ? 0 : body[key]);
    if (!(Number.isInteger(v) && v >= min && v <= max)) fail(400, `${key.replace(/_/g, ' ')} must be between ${min} and ${max}.`);
    const updated = await db.run('UPDATE settings SET value = ? WHERE setting_key = ?', [String(v), key]);
    if (!updated.changes) await db.run('INSERT INTO settings (setting_key, value) VALUES (?, ?)', [key, String(v)]);
    if (before[key] !== v) changes.push(`${key}: ${before[key]} → ${v}`);
  }
  if (changes.length) await audit(db, user.id, 'policy.update', changes.join(', '), now);
  return { settings: await getSettings(db) };
}

async function jobApplicants({ db, params }) {
  const job = await jobRow(db, params.id);
  if (!job) fail(404, 'Drive not found.');
  const rows = await db.all(`SELECT a.id, a.status, a.is_super, a.applied_at, u.name, u.email, p.branch, p.batch, p.cgpa, p.roll_no
                       FROM applications a JOIN users u ON u.id = a.student_id JOIN student_profiles p ON p.user_id = u.id
                       WHERE a.job_id = ? AND a.status != 'withdrawn' ORDER BY a.status, p.cgpa DESC`, [job.id]);
  return { job: shapeJob(job), applicants: rows };
}

// FR-20: publish the shortlist in one step; shortlisted students are notified.
async function publishShortlist({ db, user, params, now }) {
  const job = await jobRow(db, params.id);
  if (!job) fail(404, 'Drive not found.');
  const rows = await db.all("SELECT student_id FROM applications WHERE job_id = ? AND status IN ('shortlisted','oa','interview','offer')", [job.id]);
  if (!rows.length) fail(400, 'No one has been shortlisted for this drive yet.');
  for (const r of rows) await notify(db, r.student_id, `You're on the published shortlist for ${job.title} at ${job.company_name}.`, '#tracker', now, { email: true });
  await db.run('UPDATE jobs SET shortlist_published_at = ? WHERE id = ?', [nowIso(now), job.id]);
  await audit(db, user.id, 'shortlist.publish', `${job.title} at ${job.company_name}: ${rows.length} students`, now);
  return { notified: rows.length };
}

async function dashboard({ db, now }) {
  const one = async (sql, p = []) => (await db.get(sql, p)).n;
  const students = await one("SELECT COUNT(*) AS n FROM users WHERE role = 'student'");
  const placed = await one(`SELECT COUNT(DISTINCT a.student_id) AS n FROM offers o JOIN applications a ON a.id = o.app_id
                      JOIN jobs j ON j.id = a.job_id WHERE o.status = 'accepted' AND j.type != 'gig'`);
  const byBranch = await db.all(`SELECT p.branch, COUNT(*) AS students,
      SUM(CASE WHEN EXISTS (SELECT 1 FROM offers o JOIN applications a ON a.id = o.app_id JOIN jobs j ON j.id = a.job_id
          WHERE a.student_id = p.user_id AND o.status = 'accepted' AND j.type != 'gig') THEN 1 ELSE 0 END) AS placed
      FROM student_profiles p JOIN users u ON u.id = p.user_id WHERE u.role = 'student' AND p.branch IS NOT NULL
      GROUP BY p.branch ORDER BY students DESC`);
  const funnel = await db.all('SELECT status, COUNT(*) AS n FROM applications GROUP BY status');
  const companies = [];
  for (const c of await db.all("SELECT id, name, color FROM companies WHERE type = 'company' ORDER BY name")) {
    const reply = await companyReply(db, c.id, now);
    if (reply.rate !== null || reply.overdue) companies.push({ ...c, reply });
  }
  const placements = await db.all(`SELECT u.name, p.branch, c.name AS company, j.title, o.amount, o.unit FROM offers o
      JOIN applications a ON a.id = o.app_id JOIN users u ON u.id = a.student_id JOIN student_profiles p ON p.user_id = u.id
      JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
      WHERE o.status = 'accepted' ORDER BY o.created_at DESC LIMIT 8`);
  return {
    totals: {
      students,
      placed,
      placementRate: students ? Math.round((placed / students) * 100) : 0,
      openDrives: await one("SELECT COUNT(*) AS n FROM jobs WHERE status = 'open'"),
      applications: await one("SELECT COUNT(*) AS n FROM applications WHERE status != 'withdrawn'"),
      pendingRecruiters: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'recruiter' AND approved = 0"),
    },
    byBranch,
    funnel,
    companies,
    placements,
  };
}

// ----- Marksheet verification (SRS 3.2.4) -----

async function verifications({ db }) {
  const rows = await db.all(`SELECT u.id, u.name, u.email, p.roll_no, p.branch, p.batch, p.cgpa, p.backlogs,
      p.verification_status, p.verification_note, d.file_name, d.mime, d.size, d.uploaded_at
      FROM users u JOIN student_profiles p ON p.user_id = u.id
      LEFT JOIN documents d ON d.user_id = u.id AND d.kind = 'marksheet'
      WHERE u.role = 'student' ORDER BY CASE p.verification_status WHEN 'pending' THEN 0 WHEN 'none' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END, d.uploaded_at`);
  return { students: rows };
}

async function marksheet({ db, params }) {
  const doc = await db.get("SELECT file_name, mime, data FROM documents WHERE user_id = ? AND kind = 'marksheet'", [params.id]);
  if (!doc) fail(404, 'No marksheet uploaded.');
  return doc;
}

async function decideVerification({ db, user, params, body, now }) {
  const student = await db.get(`SELECT u.id, u.name, p.cgpa, p.backlogs FROM users u JOIN student_profiles p ON p.user_id = u.id
                                WHERE u.id = ? AND u.role = 'student'`, [params.id]);
  if (!student) fail(404, 'Student not found.');
  if (!['verified', 'rejected'].includes(body.status)) fail(400, 'Choose verify or reject.');
  const note = cleanText(body.note, 400);
  if (body.status === 'rejected' && note.length < 5) fail(400, 'Tell the student why, so they can fix it.');
  if (body.status === 'verified' && !(await db.get("SELECT 1 FROM documents WHERE user_id = ? AND kind = 'marksheet'", [student.id]))) {
    fail(400, 'There is no marksheet to verify yet.');
  }
  await db.run('UPDATE student_profiles SET verification_status = ?, verification_note = ? WHERE user_id = ?', [body.status, note || null, student.id]);
  await notify(db, student.id, body.status === 'verified'
    ? 'The placement cell verified your CGPA and backlogs. You can apply to drives now.'
    : `The placement cell couldn't verify your marksheet: ${note}`, body.status === 'verified' ? '#discover' : '#profile', now, { email: true });
  await audit(db, user.id, `verification.${body.status === 'verified' ? 'approve' : 'reject'}`,
    `${student.name} (CGPA ${student.cgpa}, ${student.backlogs} backlogs)${note ? `: ${note}` : ''}`, now);
  return { ok: true };
}

// ----- Activity log, email log, Excel report -----

async function auditLog({ db }) {
  return {
    entries: await db.all(`SELECT a.*, u.name AS actor_name, u.role AS actor_role FROM audit_log a
                           LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 200`),
  };
}

async function emailLog({ db }) {
  const rows = await db.all('SELECT id, to_email, subject, body, link, status, error, created_at, sent_at FROM emails ORDER BY id DESC LIMIT 100');
  // One-time login links (verify / reset) are secret: never show them, even to the placement cell.
  return { emails: rows.map((m) => ({ ...m, link: /^#(verify|reset)-/.test(m.link || '') ? '(private one-time link)' : m.link })) };
}

async function report({ db }) {
  const students = await db.all(`SELECT u.id, u.name, u.email, p.roll_no, p.branch, p.batch, p.cgpa, p.backlogs, p.verification_status,
      (SELECT COUNT(*) FROM applications a WHERE a.student_id = u.id AND a.status != 'withdrawn') AS applications
      FROM users u JOIN student_profiles p ON p.user_id = u.id WHERE u.role = 'student' ORDER BY p.branch, u.name`);
  const placedRows = await db.all(`SELECT a.student_id, c.name AS company, j.title, j.type, o.amount, o.unit, o.joining_bonus, o.location
      FROM offers o JOIN applications a ON a.id = o.app_id JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id
      WHERE o.status = 'accepted' AND j.type != 'gig'`);
  const placed = Object.fromEntries(placedRows.map((r) => [r.student_id, r]));
  const stageOrder = ['applied', 'shortlisted', 'oa', 'interview', 'offer'];
  const furthest = {};
  for (const a of await db.all("SELECT student_id, status FROM applications WHERE status IN ('applied','shortlisted','oa','interview','offer')")) {
    if (stageOrder.indexOf(a.status) > stageOrder.indexOf(furthest[a.student_id] || 'none')) furthest[a.student_id] = a.status;
  }
  const drives = await db.all(`SELECT j.title, c.name AS company, j.type, j.min_cgpa, j.branches, j.deadline, j.status,
      (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status != 'withdrawn') AS applicants,
      (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id AND a.status IN ('shortlisted','oa','interview','offer')) AS shortlisted,
      (SELECT COUNT(*) FROM applications a JOIN offers o ON o.app_id = a.id WHERE a.job_id = j.id AND o.status = 'accepted') AS hired
      FROM jobs j JOIN companies c ON c.id = j.company_id ORDER BY c.name, j.title`);
  return {
    students: students.map((s) => ({
      ...s,
      furthest_stage: furthest[s.id] || 'none',
      placed_company: placed[s.id] ? placed[s.id].company : '',
      placed_role: placed[s.id] ? placed[s.id].title : '',
      package: placed[s.id] ? placed[s.id] : null,
    })),
    drives: drives.map((d) => ({ ...d, branches: parseList(d.branches).join(', ') || 'All' })),
  };
}

module.exports = {
  listJobs, createJob, updateJob, listRecruiters, approveRecruiter, getAdminSettings, updateSettings,
  jobApplicants, publishShortlist, dashboard, verifications, marksheet, decideVerification, auditLog, emailLog, report,
};
