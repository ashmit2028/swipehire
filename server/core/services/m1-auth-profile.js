// M1 Authentication and Profile (FR-01, FR-02, FR-03)
// + email verification, forgot password, login rate limiting, document uploads (resume, marksheet)
const bcrypt = require('bcryptjs');
const { fail, cleanText, cleanList, nowIso, randomToken, sha256 } = require('../util');
const { checkEmailForRole, checkCompanyEmail } = require('../logic');
const {
  getProfile, isProfileComplete, publicUser, getSettings, queueEmail, notify, notifyAdmins, audit,
} = require('./common');

const BRANCHES = ['COE', 'CSE', 'ENC', 'ECE', 'EE', 'ME', 'CHE', 'CIE', 'BT'];
const BATCHES = [2026, 2027, 2028, 2029];
const MAX_FAILED_LOGINS = 5;      // per email…
const LOCK_MINUTES = 15;          // …within this many minutes
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const COMMON_PASSWORDS = ['password', 'password1', '12345678', '123456789', 'qwerty123', 'iloveyou', 'thapar123', 'abcd1234', 'password123'];

function checkPassword(password) {
  if (password.length < 8) fail(400, 'Use a password with at least 8 characters.');
  if (password.length > 100) fail(400, 'That password is too long.');
  if (COMMON_PASSWORDS.includes(password.toLowerCase())) fail(400, 'That password is too common. Pick something harder to guess.');
}

// Creates a one-time token (verify email / reset password) and emails the link.
async function sendTokenEmail(db, user, kind, now, ctx) {
  const token = randomToken();
  const hours = kind === 'verify' ? 48 : 1;
  await db.run("UPDATE tokens SET used_at = ? WHERE user_id = ? AND kind = ? AND used_at IS NULL", [nowIso(now), user.id, kind]);
  await db.run('INSERT INTO tokens (user_id, kind, token_hash, expires_at) VALUES (?, ?, ?, ?)',
    [user.id, kind, await sha256(token), nowIso(new Date(now.getTime() + hours * 3600000))]);
  const link = `#${kind}-${token}`;
  const first = user.name.split(' ')[0];
  if (kind === 'verify') {
    await queueEmail(db, user.email, 'Confirm your SwipeHire TIET email',
      `Hi ${first},\n\nConfirm your email to start applying (the link works for 48 hours).`, link, now);
  } else {
    await queueEmail(db, user.email, 'Reset your SwipeHire TIET password',
      `Hi ${first},\n\nSomeone asked to reset your password. If it was you, use the link below within 1 hour. If not, ignore this email.`, link, now);
  }
  // Without a mail server (development and the browser demo) the link is returned so it can be shown on screen.
  return ctx && ctx.devMode ? link : null;
}

async function useToken(db, kind, token, now) {
  const row = await db.get('SELECT * FROM tokens WHERE token_hash = ? AND kind = ?', [await sha256(cleanText(token, 100)), kind]);
  if (!row || row.used_at) fail(400, 'This link was already used or is not valid. Ask for a new one.');
  if (new Date(row.expires_at) < now) fail(400, 'This link has expired. Ask for a new one.');
  await db.run('UPDATE tokens SET used_at = ? WHERE id = ?', [nowIso(now), row.id]);
  return row;
}

async function register({ db, body, now, ctx }) {
  const role = cleanText(body.role, 20);
  const name = cleanText(body.name, 80);
  const email = cleanText(body.email, 120).toLowerCase();
  const password = String(body.password || '');

  if (!['student', 'recruiter', 'senior'].includes(role)) fail(400, 'Choose student, recruiter or senior.');
  if (name.length < 2) fail(400, 'Enter your full name.');
  const emailError = checkEmailForRole(email, role);
  if (emailError) fail(400, emailError);
  checkPassword(password);
  if (await db.get('SELECT 1 FROM users WHERE email = ?', [email])) fail(409, 'This email is already registered. Log in instead.');

  return db.tx(async (db) => {
    let companyId = null;
    let approved = 1;
    if (role === 'recruiter') {
      const companyName = cleanText(body.company, 80);
      if (companyName.length < 2) fail(400, 'Enter your company name.');
      const companyEmailError = checkCompanyEmail(email, companyName);
      if (companyEmailError) fail(400, companyEmailError);
      const existing = await db.get('SELECT id FROM companies WHERE lower(name) = lower(?)', [companyName]);
      companyId = existing ? existing.id
        : (await db.run('INSERT INTO companies (name, type, color) VALUES (?, ?, ?)', [companyName, 'company', '#3D5A80'])).id;
      approved = 0; // the placement cell approves every new recruiter (SRS 3.2.4)
    }

    const hash = bcrypt.hashSync(password, 10);
    const id = (await db.run(
      'INSERT INTO users (name, email, password_hash, role, company_id, approved, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
      [name, email, hash, role, companyId, approved, nowIso(now)],
    )).id;
    if (role === 'student' || role === 'senior') await db.run('INSERT INTO student_profiles (user_id) VALUES (?)', [id]);
    const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
    const devLink = await sendTokenEmail(db, user, 'verify', now, ctx);
    if (role === 'recruiter') await notifyAdmins(db, `${name} from ${body.company} is waiting for approval.`, '#recruiters', now);
    return { user: publicUser(user), devLink };
  });
}

// NFR-01: after 5 wrong passwords in 15 minutes the account is locked for a while.
async function login({ db, body, now }) {
  const email = cleanText(body.email, 120).toLowerCase();
  const since = nowIso(new Date(now.getTime() - LOCK_MINUTES * 60000));
  const recent = await db.all('SELECT success, at FROM login_attempts WHERE email = ? AND at > ? ORDER BY id DESC', [email, since]);
  const failures = [];
  for (const r of recent) { if (r.success) break; failures.push(r); }
  if (failures.length >= MAX_FAILED_LOGINS) {
    const unlock = new Date(new Date(failures[MAX_FAILED_LOGINS - 1].at).getTime() + LOCK_MINUTES * 60000);
    const mins = Math.max(1, Math.ceil((unlock - now) / 60000));
    fail(429, `Too many wrong passwords. Try again in ${mins} minute${mins > 1 ? 's' : ''}, or reset your password.`);
  }
  const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  const ok = !!user && bcrypt.compareSync(String(body.password || ''), user.password_hash);
  await db.run('INSERT INTO login_attempts (email, success, at) VALUES (?, ?, ?)', [email, ok ? 1 : 0, nowIso(now)]);
  if (!ok) {
    const left = MAX_FAILED_LOGINS - failures.length - 1;
    fail(401, left > 0 && failures.length >= 2 ? `Email or password is incorrect. ${left} attempt${left > 1 ? 's' : ''} left.` : 'Email or password is incorrect.');
  }
  return { user: publicUser(user) };
}

async function verifyEmail({ db, body, now }) {
  const row = await useToken(db, 'verify', body.token, now);
  await db.run('UPDATE users SET email_verified = 1 WHERE id = ?', [row.user_id]);
  return { ok: true };
}

async function resendVerification({ db, user, now, ctx }) {
  if (user.email_verified) return { ok: true, devLink: null };
  const row = await db.get('SELECT * FROM users WHERE id = ?', [user.id]);
  return { ok: true, devLink: await sendTokenEmail(db, row, 'verify', now, ctx) };
}

// Always answers the same way, so nobody can find out which emails are registered.
async function forgotPassword({ db, body, now, ctx }) {
  const email = cleanText(body.email, 120).toLowerCase();
  const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  let devLink = null;
  if (user) devLink = await sendTokenEmail(db, user, 'reset', now, ctx);
  return { ok: true, devLink };
}

async function resetPassword({ db, body, now }) {
  const password = String(body.password || '');
  checkPassword(password);
  const row = await useToken(db, 'reset', body.token, now);
  await db.run('UPDATE users SET password_hash = ?, password_changed_at = ?, email_verified = 1 WHERE id = ?',
    [bcrypt.hashSync(password, 10), nowIso(now), row.user_id]);
  await db.run('DELETE FROM login_attempts WHERE email = (SELECT email FROM users WHERE id = ?)', [row.user_id]);
  await audit(db, row.user_id, 'password.reset', 'Password changed with an emailed link', now);
  return { ok: true };
}

async function me({ db, user }) {
  const profile = await getProfile(db, user.id);
  const company = user.company_id ? await db.get('SELECT * FROM companies WHERE id = ?', [user.company_id]) : null;
  const unread = (await db.get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = 0', [user.id])).n;
  const docs = await db.all('SELECT kind, file_name, size, uploaded_at FROM documents WHERE user_id = ?', [user.id]);
  const fresh = publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id]));
  return {
    user: fresh, profile, company, profileComplete: isProfileComplete(profile), unread,
    documents: Object.fromEntries(docs.map((d) => [d.kind, d])),
  };
}

async function updateProfile({ db, user, body, now }) {
  const cgpa = Number(body.cgpa);
  const backlogs = Number(body.backlogs ?? 0);
  const batch = Number(body.batch);
  const branch = cleanText(body.branch, 10);
  if (!BRANCHES.includes(branch)) fail(400, 'Choose your branch.');
  if (!BATCHES.includes(batch) && user.role === 'student') fail(400, 'Choose your graduating batch.');
  if (!(cgpa >= 0 && cgpa <= 10)) fail(400, 'CGPA must be between 0 and 10.');
  if (!(Number.isInteger(backlogs) && backlogs >= 0 && backlogs < 30)) fail(400, 'Active backlogs must be a whole number, 0 or more.');
  const skills = cleanList(body.skills);
  if (user.role === 'student' && !skills.length) fail(400, 'Add at least one skill so we can match you to jobs.');

  const before = await getProfile(db, user.id);
  const academicChanged = before && (before.branch !== branch || Number(before.batch) !== batch
    || Number(before.cgpa) !== Math.round(cgpa * 100) / 100 || Number(before.backlogs) !== backlogs);
  // Verified academic details that change must be checked again by the placement cell.
  let status = before ? before.verification_status : 'none';
  if (user.role === 'student' && academicChanged && status === 'verified') {
    const hasMarksheet = await db.get("SELECT 1 FROM documents WHERE user_id = ? AND kind = 'marksheet'", [user.id]);
    status = hasMarksheet ? 'pending' : 'none';
    if (hasMarksheet) await notifyAdmins(db, `${user.name} changed their academic details. Please verify again.`, '#verifications', now);
  }

  const resumeText = body.resume_text === undefined ? (before && before.resume_text) : cleanText(body.resume_text, 8000);
  await db.run(`UPDATE student_profiles SET roll_no = ?, branch = ?, batch = ?, cgpa = ?, backlogs = ?, skills = ?,
          projects = ?, resume_text = ?, bio = ?, interned_at = ?, verification_status = ? WHERE user_id = ?`, [
    cleanText(body.roll_no, 20), branch, batch || null, Math.round(cgpa * 100) / 100, backlogs,
    JSON.stringify(skills), cleanText(body.projects, 2000), resumeText,
    cleanText(body.bio, 300), JSON.stringify((body.interned_at || []).map(Number).filter(Boolean)), status, user.id,
  ]);
  return me({ db, user });
}

// Resume (PDF) and marksheet (PDF/JPG/PNG) uploads. Files arrive as base64 text.
async function uploadDocument({ db, user, params, body, now }) {
  const kind = params.kind;
  if (!['resume', 'marksheet'].includes(kind)) fail(404, 'Unknown document type.');
  if (kind === 'marksheet' && user.role !== 'student') fail(403, 'Only students upload marksheets.');
  const allowed = kind === 'resume' ? ['application/pdf'] : ['application/pdf', 'image/jpeg', 'image/png'];
  const mime = cleanText(body.mime, 60);
  if (!allowed.includes(mime)) fail(400, kind === 'resume' ? 'Upload your resume as a PDF.' : 'Upload a PDF, JPG or PNG.');
  const data = String(body.data || '').replace(/^data:[^,]+,/, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(data)) fail(400, 'The file could not be read. Try again.');
  const size = Math.floor((data.length * 3) / 4);
  if (size > MAX_FILE_BYTES) fail(413, 'The file is larger than 2 MB. Compress it and try again.');
  if (size < 100) fail(400, 'The file looks empty.');
  const fileName = cleanText(body.file_name, 150) || `${kind}.pdf`;

  return db.tx(async (db) => {
    await db.run('DELETE FROM documents WHERE user_id = ? AND kind = ?', [user.id, kind]);
    await db.run('INSERT INTO documents (user_id, kind, file_name, mime, size, data, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [user.id, kind, fileName, mime, size, data, nowIso(now)]);
    let extracted = false;
    if (kind === 'resume') {
      const text = cleanText(body.text, 8000);
      if (text.length > 40) {
        await db.run('UPDATE student_profiles SET resume_text = ? WHERE user_id = ?', [text, user.id]);
        extracted = true;
      }
    } else {
      await db.run("UPDATE student_profiles SET verification_status = 'pending', verification_note = NULL WHERE user_id = ?", [user.id]);
      await notifyAdmins(db, `${user.name} uploaded a marksheet for verification.`, '#verifications', now);
    }
    return { ok: true, extracted, size };
  });
}

async function myDocument({ db, user, params }) {
  const doc = await db.get('SELECT file_name, mime, data FROM documents WHERE user_id = ? AND kind = ?', [user.id, params.kind]);
  if (!doc) fail(404, 'You haven’t uploaded this yet.');
  return doc;
}

async function meta({ db, ctx }) {
  const s = await getSettings(db);
  return {
    branches: BRANCHES,
    batches: BATCHES,
    companies: await db.all('SELECT id, name, type, color FROM companies ORDER BY type, name'),
    settings: {
      super_quota: s.super_quota, undo_seconds: s.undo_seconds, one_offer_policy: !!s.one_offer_policy,
      require_verification: !!s.require_verification,
    },
    ai: !!(ctx && ctx.ai),
    devMode: !!(ctx && ctx.devMode),
    demoAccounts: ctx?.demoAccounts !== false,
  };
}

module.exports = {
  register, login, verifyEmail, resendVerification, forgotPassword, resetPassword,
  me, updateProfile, uploadDocument, myDocument, meta, BRANCHES, BATCHES, notify,
};
