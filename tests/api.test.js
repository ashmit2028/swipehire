// Automated versions of test cases TC-01 to TC-08 from Section 2.1.3 of the report,
// plus unit tests for the business rules. Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../server/db');
const { createApp } = require('../server/index');
const logic = require('../server/core/logic');

// A fresh server with its own in-memory database and a clock we can move forward.
// Set TEST_MYSQL_URL=mysql://root:pass@127.0.0.1:3306 to run the same tests on MySQL/MariaDB.
let dbCounter = 0;
async function freshDb() {
  if (!process.env.TEST_MYSQL_URL) return openDb(':memory:');
  const mysql = require('mysql2/promise');
  const name = `swipehire_test_${process.pid}_${dbCounter += 1}`;
  const conn = await mysql.createConnection(process.env.TEST_MYSQL_URL);
  await conn.query(`DROP DATABASE IF EXISTS ${name}`);
  await conn.query(`CREATE DATABASE ${name} CHARACTER SET utf8mb4`);
  await conn.end();
  return openDb(null, { url: `${process.env.TEST_MYSQL_URL.replace(/\/$/, '')}/${name}` });
}

const fakeMailer = { configured: false, processQueue: async () => {} };

test('load balancer health reports database availability without returning database errors', async (t) => {
  let available = true;
  const db = { get: async () => {
    if (!available) throw new Error('Private database details');
    return { 1: 1 };
  } };
  const app = await createApp({ db, secret: 'test-secret', mailer: fakeMailer });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${server.address().port}/api/health`;
  const ok = await fetch(url);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await ok.json(), { ok: true });
  available = false;
  const unavailable = await fetch(url);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), { ok: false });
});

test('cloud startup requires deployment settings before opening a database', async (t) => {
  const old = process.env.SWIPEHIRE_CLOUD;
  process.env.SWIPEHIRE_CLOUD = '1';
  t.after(() => {
    if (old === undefined) delete process.env.SWIPEHIRE_CLOUD;
    else process.env.SWIPEHIRE_CLOUD = old;
  });
  await assert.rejects(createApp({ mailer: fakeMailer }), /Cloud mode requires/);
});

async function startServer({ ai = null } = {}) {
  const db = await freshDb();
  const clock = { now: new Date() };
  const app = await createApp({ db, secret: 'test-secret', clock: () => clock.now, mailer: fakeMailer, ai });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  server.unref();
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  const login = async (email) => (await call('POST', '/api/auth/login', { email, password: 'demo1234' })).body.token;
  const advance = (seconds) => { clock.now = new Date(clock.now.getTime() + seconds * 1000); };
  return { db, call, login, advance, close: () => { server.closeAllConnections(); server.close(); db.close(); } };
}

test('TC-01: thapar.edu email registers; Gmail is refused', async () => {
  const s = await startServer();
  const ok = await s.call('POST', '/api/auth/register', { role: 'student', name: 'Abc Student', email: 'abc_be24@thapar.edu', password: 'longpassword' });
  assert.equal(ok.status, 200);
  assert.ok(ok.body.token);
  const bad = await s.call('POST', '/api/auth/register', { role: 'student', name: 'Abc Student', email: 'abc@gmail.com', password: 'longpassword' });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /thapar\.edu/);
  const recruiterGmail = await s.call('POST', '/api/auth/register', { role: 'recruiter', name: 'R', email: 'hr@gmail.com', password: 'longpassword', company: 'X' });
  assert.equal(recruiterGmail.status, 400);
  const wrongDomain = await s.call('POST', '/api/auth/register', { role: 'recruiter', name: 'Riya', email: 'hr@randomsite.com', password: 'longpassword', company: 'Zestly' });
  assert.equal(wrongDomain.status, 400);
  assert.match(wrongDomain.body.error, /doesn't match Zestly/);
  const rightDomain = await s.call('POST', '/api/auth/register', { role: 'recruiter', name: 'Riya', email: 'riya@acmelabs.com', password: 'longpassword', company: 'Acme Labs' });
  assert.equal(rightDomain.status, 200);
  const dup = await s.call('POST', '/api/auth/register', { role: 'student', name: 'Abc Student', email: 'abc_be24@thapar.edu', password: 'longpassword' });
  assert.equal(dup.status, 409);
  s.close();
});

test('TC-02: Kabir (ME, CGPA 6.7, 1 backlog) does not see the SDE Intern drive, and sees why', async () => {
  const s = await startServer();
  const token = await s.login('kabir.singh@thapar.edu');
  const deck = (await s.call('GET', '/api/deck', null, token)).body;
  assert.ok(!deck.cards.some((c) => c.title === 'SDE Intern'));
  const hidden = deck.hidden.find((h) => h.title === 'SDE Intern');
  assert.ok(hidden);
  assert.ok(hidden.reasons.some((r) => r.includes('CGPA 7.5')));
  assert.ok(hidden.reasons.some((r) => r.includes('COE, CSE, ENC')));
  s.close();
});

test('TC-03: swipe right creates an application with a cover letter; undo removes the next one', async () => {
  const s = await startServer();
  const token = await s.login('riya.sharma@thapar.edu');
  const deck = (await s.call('GET', '/api/deck', null, token)).body;
  const [first, second] = deck.cards;
  const a = await s.call('POST', '/api/swipes', { job_id: first.id, direction: 'right' }, token);
  assert.equal(a.status, 200);
  const b = await s.call('POST', '/api/swipes', { job_id: second.id, direction: 'right' }, token);
  const undone = await s.call('POST', `/api/swipes/${b.body.swipe_id}/undo`, null, token);
  assert.equal(undone.status, 200);
  const apps = (await s.call('GET', '/api/applications', null, token)).body.applications;
  const firstApp = apps.find((x) => x.job_id === first.id);
  assert.ok(firstApp);
  assert.match(firstApp.cover_letter, /Riya Sharma/);
  assert.ok(!apps.some((x) => x.job_id === second.id));
  // Undo only works inside the 10-second window
  const c = await s.call('POST', '/api/swipes', { job_id: second.id, direction: 'left' }, token);
  s.advance(15);
  const late = await s.call('POST', `/api/swipes/${c.body.swipe_id}/undo`, null, token);
  assert.equal(late.status, 410);
  s.close();
});

test('TC-04: the 4th Super Apply in a week is refused (limit 3)', async () => {
  const s = await startServer();
  const token = await s.login('riya.sharma@thapar.edu');
  const cards = (await s.call('GET', '/api/deck', null, token)).body.cards;
  assert.ok(cards.length >= 4);
  for (let i = 0; i < 3; i += 1) {
    const r = await s.call('POST', '/api/swipes', { job_id: cards[i].id, direction: 'super', cover_letter: 'Edited letter' }, token);
    assert.equal(r.status, 200, r.body.error);
  }
  const fourth = await s.call('POST', '/api/swipes', { job_id: cards[3].id, direction: 'super' }, token);
  assert.equal(fourth.status, 429);
  assert.match(fourth.body.error, /No Super Applies left/);
  s.close();
});

test('TC-05: recruiter sees no name before the swipe; a right swipe makes a match and opens chat', async () => {
  const s = await startServer();
  const token = await s.login('priya@zestly.in');
  const deck = (await s.call('GET', '/api/recruiter/deck', null, token)).body;
  assert.ok(deck.cards[0].is_super, 'Super Apply is shown first');
  const raw = JSON.stringify(deck.cards);
  assert.ok(!raw.includes('Rohan') && !raw.includes('@thapar.edu'), 'names and emails are hidden');
  const decision = await s.call('POST', `/api/recruiter/applications/${deck.cards[0].id}/decision`, { decision: 'shortlist' }, token);
  assert.equal(decision.body.match, true);
  assert.equal(decision.body.student.name, 'Rohan Verma');
  const studentToken = await s.login('rohan@thapar.edu');
  const threads = (await s.call('GET', '/api/threads', null, studentToken)).body.threads;
  assert.ok(threads.some((t) => t.key === decision.body.thread));
  const recruiterThreads = (await s.call('GET', '/api/threads', null, token)).body.threads;
  assert.ok(recruiterThreads.some((t) => t.key === decision.body.thread));
  s.close();
});

test('TC-06: an application unanswered for more than 3 days is overdue and lowers the reply rate', async () => {
  const s = await startServer();
  const token = await s.login('priya@zestly.in');
  const before = (await s.call('GET', '/api/recruiter/stats', null, token)).body;
  assert.ok(before.overdue.length >= 1);
  s.advance(4 * 86400);
  const after = (await s.call('GET', '/api/recruiter/stats', null, token)).body;
  assert.ok(after.overdue.length > before.overdue.length);
  assert.ok(after.reply.rate < before.reply.rate);
  s.close();
});

test('TC-07: Riya accepts one of two offers; the other is declined and active applications are withdrawn', async () => {
  const s = await startServer();
  const token = await s.login('riya.sharma@thapar.edu');
  const { offers } = (await s.call('GET', '/api/offers', null, token)).body;
  assert.equal(offers.length, 2);
  const result = (await s.call('POST', `/api/offers/${offers[1].id}/accept`, null, token)).body;
  assert.equal(result.declined, 1);
  assert.ok(result.withdrawn >= 2);
  const after = (await s.call('GET', '/api/offers', null, token)).body.offers;
  assert.deepEqual(after.map((o) => o.status).sort(), ['accepted', 'declined']);
  const apps = (await s.call('GET', '/api/applications', null, token)).body.applications;
  assert.ok(apps.filter((a) => ['interview', 'shortlisted'].includes(a.status)).length === 0);
  const deck = (await s.call('GET', '/api/deck', null, token)).body;
  assert.ok(deck.cards.length > 0 && deck.cards.every((c) => c.type === 'gig'), 'only campus gigs are shown');
  s.close();
});

test('TC-08: a student cannot open recruiter or admin pages', async () => {
  const s = await startServer();
  const token = await s.login('riya.sharma@thapar.edu');
  assert.equal((await s.call('GET', '/api/recruiter/pipeline', null, token)).status, 403);
  assert.equal((await s.call('GET', '/api/admin/settings', null, token)).status, 403);
  assert.equal((await s.call('GET', '/api/deck')).status, 401);
  s.close();
});

test('Placement cell: a new drive notifies only eligible students', async () => {
  const s = await startServer();
  const token = await s.login('placement@thapar.edu');
  const companies = (await s.call('GET', '/api/meta')).body.companies;
  const kestrel = companies.find((c) => c.name === 'Kestrel Cloud');
  const created = await s.call('POST', '/api/jobs', {
    company_id: kestrel.id, title: 'Cloud Intern', type: 'internship', deadline: new Date(Date.now() + 86400000 * 5).toISOString(),
    min_cgpa: 8.5, branches: ['COE'], max_backlogs: 0, batches: [2027], skills: ['AWS'],
  }, token);
  assert.equal(created.status, 200, created.body.error);
  assert.equal(created.body.notified, 3); // Riya (8.6), Ananya (9.1) and Sana (8.9) are COE with CGPA >= 8.5
  const dash = (await s.call('GET', '/api/admin/dashboard', null, token)).body;
  assert.ok(dash.totals.students >= 9);
  s.close();
});

test('Hackathon team-up: mutual right swipe makes a team match', async () => {
  const s = await startServer();
  const token = await s.login('riya.sharma@thapar.edu');
  const deck = (await s.call('GET', '/api/team/deck', null, token)).body.cards;
  const meher = deck.find((c) => c.name === 'Meher Kaur');
  const r = await s.call('POST', '/api/team/swipes', { target_id: meher.id, direction: 'right' }, token);
  assert.equal(r.body.match, true);
  s.close();
});

test('Business rules: match score, eligibility and email checks', () => {
  const m = logic.matchScore({ skills: '["React","SQL"]', cgpa: 8 }, { skills: '["React","SQL","AWS","Java"]' });
  assert.equal(m.score, Math.round(0.5 * 85 + 0.8 * 15));
  assert.deepEqual(m.missing, ['AWS', 'Java']);
  assert.equal(logic.checkEmailForRole('hr@yahoo.com', 'recruiter') !== null, true);
  assert.equal(logic.checkEmailForRole('hr@acme.com', 'recruiter'), null);
  const e = logic.eligibility({ cgpa: 7, branch: 'ME', backlogs: 0, batch: 2027 }, { min_cgpa: 7.5, branches: '["COE"]', deadline: '2999-01-01', status: 'open' });
  assert.equal(e.eligible, false);
  assert.equal(e.reasons.length, 2);
  const ats = logic.atsCheck('');
  assert.equal(ats.score < 25, true);
});

// ---------- Version 2 features ----------

const tokenFrom = (devLink) => devLink.replace(/^#(verify|reset)-/, '');
const fakePdf = Buffer.from('%PDF-1.4\n% SwipeHire test resume\n1 0 obj << /Type /Catalog >> endobj\n'.repeat(4)).toString('base64');

test('New student: email confirmation, marksheet verification, then applying works', async () => {
  const s = await startServer();
  const reg = await s.call('POST', '/api/auth/register', { role: 'student', name: 'Neel Test', email: 'neel_be24@thapar.edu', password: 'swipe-hire-2027' });
  assert.equal(reg.status, 200);
  assert.match(reg.body.devLink, /^#verify-[0-9a-f]+$/);
  const t = reg.body.token;
  await s.call('PUT', '/api/profile', { branch: 'COE', batch: 2027, cgpa: 8.2, backlogs: 0, skills: ['React', 'SQL'] }, t);

  let deck = (await s.call('GET', '/api/deck', null, t)).body;
  assert.equal(deck.cards.length, 0, 'no drives before the marksheet is verified');
  assert.ok(deck.hidden[0].reasons[0].includes('Upload your marksheet'));

  const up = await s.call('POST', '/api/documents/marksheet', { file_name: 'sem5.pdf', mime: 'application/pdf', data: fakePdf }, t);
  assert.equal(up.status, 200, up.body.error);
  deck = (await s.call('GET', '/api/deck', null, t)).body;
  assert.ok(deck.hidden[0].reasons[0].includes('verifying'));

  const admin = await s.login('placement@thapar.edu');
  const list = (await s.call('GET', '/api/admin/verifications', null, admin)).body.students;
  const neel = list.find((x) => x.email === 'neel_be24@thapar.edu');
  assert.equal(neel.verification_status, 'pending');
  const bad = await s.call('POST', `/api/admin/verifications/${neel.id}`, { status: 'rejected' }, admin);
  assert.equal(bad.status, 400, 'a rejection needs a reason');
  assert.equal((await s.call('POST', `/api/admin/verifications/${neel.id}`, { status: 'verified' }, admin)).status, 200);

  deck = (await s.call('GET', '/api/deck', null, t)).body;
  assert.ok(deck.cards.length > 0);
  const blocked = await s.call('POST', '/api/swipes', { job_id: deck.cards[0].id, direction: 'right' }, t);
  assert.equal(blocked.status, 403, 'email must be confirmed before applying');
  assert.equal((await s.call('POST', '/api/auth/verify', { token: tokenFrom(reg.body.devLink) })).status, 200);
  assert.equal((await s.call('POST', '/api/swipes', { job_id: deck.cards[0].id, direction: 'right' }, t)).status, 200);
  assert.equal((await s.call('POST', '/api/auth/verify', { token: tokenFrom(reg.body.devLink) })).status, 400, 'links work once');

  // Changing a verified CGPA sends it back for checking
  await s.call('PUT', '/api/profile', { branch: 'COE', batch: 2027, cgpa: 9.5, backlogs: 0, skills: ['React', 'SQL'] }, t);
  const me = (await s.call('GET', '/api/me', null, t)).body;
  assert.equal(me.profile.verification_status, 'pending');
  s.close();
});

test('Forgot password: reset link works once, old logins stop working, weak passwords refused', async () => {
  const s = await startServer();
  const oldToken = await s.login('kabir.singh@thapar.edu');
  const unknown = await s.call('POST', '/api/auth/forgot', { email: 'nobody@thapar.edu' });
  assert.equal(unknown.status, 200, 'same answer for unknown emails');
  const f = await s.call('POST', '/api/auth/forgot', { email: 'kabir.singh@thapar.edu' });
  assert.match(f.body.devLink, /^#reset-/);
  const token = tokenFrom(f.body.devLink);
  assert.equal((await s.call('POST', '/api/auth/reset', { token, password: 'password123' })).status, 400);
  s.advance(5);
  assert.equal((await s.call('POST', '/api/auth/reset', { token, password: 'new-strong-pass-9' })).status, 200);
  assert.equal((await s.call('POST', '/api/auth/reset', { token, password: 'another-pass-77' })).status, 400);
  assert.equal((await s.call('GET', '/api/me', null, oldToken)).status, 401, 'old session is signed out');
  const login = await s.call('POST', '/api/auth/login', { email: 'kabir.singh@thapar.edu', password: 'new-strong-pass-9' });
  assert.equal(login.status, 200);
  s.close();
});

test('Login is locked after 5 wrong passwords', async () => {
  const s = await startServer();
  for (let i = 0; i < 5; i += 1) {
    assert.equal((await s.call('POST', '/api/auth/login', { email: 'dev@thapar.edu', password: 'wrong-pass' })).status, 401);
  }
  const locked = await s.call('POST', '/api/auth/login', { email: 'dev@thapar.edu', password: 'demo1234' });
  assert.equal(locked.status, 429);
  s.advance(16 * 60);
  assert.equal((await s.call('POST', '/api/auth/login', { email: 'dev@thapar.edu', password: 'demo1234' })).status, 200);
  s.close();
});

test('Resume PDF: upload updates the resume text; recruiters see it only after a match', async () => {
  const s = await startServer();
  const rohan = await s.login('rohan@thapar.edu');
  const text = 'Rohan Verma resume. Education B.E. CSE. Projects: built a Chrome extension used by 500 students. Skills React Node.js';
  const up = await s.call('POST', '/api/documents/resume', { file_name: 'rohan.pdf', mime: 'application/pdf', data: fakePdf, text }, rohan);
  assert.equal(up.body.extracted, true);
  assert.equal((await s.call('GET', '/api/me', null, rohan)).body.profile.resume_text, text);
  const wrongType = await s.call('POST', '/api/documents/resume', { file_name: 'r.png', mime: 'image/png', data: fakePdf }, rohan);
  assert.equal(wrongType.status, 400);

  const priya = await s.login('priya@zestly.in');
  const card = (await s.call('GET', '/api/recruiter/deck', null, priya)).body.cards[0];
  assert.equal((await s.call('GET', `/api/recruiter/applications/${card.id}/resume`, null, priya)).status, 403);
  await s.call('POST', `/api/recruiter/applications/${card.id}/decision`, { decision: 'shortlist' }, priya);
  const doc = await s.call('GET', `/api/recruiter/applications/${card.id}/resume`, null, priya);
  assert.equal(doc.status, 200);
  assert.equal(doc.body.file_name, 'rohan.pdf');
  const emails = (await s.call('GET', '/api/admin/emails', null, await s.login('placement@thapar.edu'))).body.emails;
  assert.ok(emails.some((e) => e.to_email === 'rohan@thapar.edu' && /match/i.test(e.subject)), 'the match was emailed');
  s.close();
});

test('AI cover letter: works when configured, explains when not', async () => {
  const off = await startServer();
  const t1 = await off.login('riya.sharma@thapar.edu');
  const job = (await off.call('GET', '/api/deck', null, t1)).body.cards[0];
  assert.equal((await off.call('GET', '/api/meta')).body.ai, false);
  assert.equal((await off.call('POST', `/api/cover-letter/${job.id}/ai`, null, t1)).status, 503);
  const prompt = (await off.call('GET', `/api/cover-letter/${job.id}/prompt`, null, t1)).body.prompt;
  assert.match(prompt, /Riya Sharma/);
  assert.match(prompt, new RegExp(job.title));
  off.close();

  let seen = '';
  const on = await startServer({ ai: async (p) => { seen = p; return `Dear ${job.company_name} hiring team,\n\nThis is a test letter written by a fake AI for the test suite.\n\nRegards,\nRiya Sharma`; } });
  const t2 = await on.login('riya.sharma@thapar.edu');
  assert.equal((await on.call('GET', '/api/meta')).body.ai, true);
  const r = await on.call('POST', `/api/cover-letter/${job.id}/ai`, null, t2);
  assert.equal(r.status, 200);
  assert.match(r.body.letter, /fake AI/);
  assert.match(seen, /never invent/);
  on.close();
});

test('Interview reminders go out a day before, once', async () => {
  const { runReminders } = require('../server/core/services/m4-tracking');
  const s = await startServer();
  const later = new Date(Date.now() + 20 * 3600000); // Ananya's interview is ~40 h after seeding
  assert.equal(await runReminders(s.db, later), 3); // Ananya, Riya (interviews) and Sana (online test)
  assert.equal(await runReminders(s.db, later), 0, 'not sent twice');
  const ananya = await s.login('ananya@thapar.edu');
  const notes = (await s.call('GET', '/api/notifications', null, ananya)).body.notifications;
  assert.ok(notes.some((n) => n.text.startsWith('Reminder: your interview')));
  s.close();
});

test('Activity log, placement report and email log are for the placement cell only', async () => {
  const s = await startServer();
  const admin = await s.login('placement@thapar.edu');
  const vikram = (await s.call('GET', '/api/admin/recruiters', null, admin)).body.recruiters.find((r) => !r.approved);
  await s.call('POST', `/api/admin/recruiters/${vikram.id}/approve`, null, admin);
  await s.call('PUT', '/api/admin/settings', { super_quota: 5 }, admin);
  const log = (await s.call('GET', '/api/admin/audit', null, admin)).body.entries;
  assert.equal(log[0].action, 'policy.update');
  assert.equal(log[1].action, 'recruiter.approve');
  const rep = (await s.call('GET', '/api/admin/report', null, admin)).body;
  assert.equal(rep.students.find((x) => x.name === 'Nikhil Rana').placed_company, 'Quantix Capital');
  assert.ok(rep.drives.length >= 10);
  const riya = await s.login('riya.sharma@thapar.edu');
  assert.equal((await s.call('GET', '/api/admin/audit', null, riya)).status, 403);
  assert.equal((await s.call('GET', '/api/admin/report', null, riya)).status, 403);
  s.close();
});
