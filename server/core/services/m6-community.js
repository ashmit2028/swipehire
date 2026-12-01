// M6 Community and Communication (FR-22, FR-23, FR-24): referrals, interview vault, hackathon team-up,
// chat and notifications.
const { fail, cleanText, nowIso, parseList } = require('../util');
const { getProfile, notify, isProfileComplete } = require('./common');

// ----- Ask a senior (FR-22) -----

async function seniors({ db, query }) {
  const companyId = Number(query.company_id) || null;
  const rows = await db.all(`SELECT u.id, u.name, p.branch, p.batch, p.bio, p.interned_at,
      (SELECT COUNT(*) FROM referrals r WHERE r.senior_id = u.id AND r.status = 'accepted') AS helped
      FROM users u JOIN student_profiles p ON p.user_id = u.id WHERE u.role = 'senior' ORDER BY u.name`);
  const companies = Object.fromEntries((await db.all('SELECT id, name, color FROM companies')).map((c) => [c.id, c]));
  return {
    seniors: rows
      .map((r) => ({ ...r, interned_at: parseList(r.interned_at).map((id) => companies[id]).filter(Boolean) }))
      .filter((r) => !companyId || r.interned_at.some((c) => c.id === companyId)),
  };
}

async function requestReferral({ db, user, body, now }) {
  const senior = await db.get("SELECT u.id, u.name, p.interned_at FROM users u JOIN student_profiles p ON p.user_id = u.id WHERE u.id = ? AND u.role = 'senior'", [body.senior_id]);
  if (!senior) fail(404, 'Senior not found.');
  const companyId = Number(body.company_id);
  if (!parseList(senior.interned_at).map(Number).includes(companyId)) fail(400, `${senior.name} hasn't interned at that company.`);
  const message = cleanText(body.message, 800);
  if (message.length < 20) fail(400, 'Write a short note (at least 20 characters) so the senior knows who you are.');
  if (await db.get("SELECT 1 FROM referrals WHERE student_id = ? AND senior_id = ? AND company_id = ? AND status = 'pending'", [user.id, senior.id, companyId])) {
    fail(409, 'You already have a pending request with this senior for this company.');
  }
  const id = (await db.run('INSERT INTO referrals (student_id, senior_id, company_id, message, created_at) VALUES (?, ?, ?, ?, ?)',
    [user.id, senior.id, companyId, message, nowIso(now)])).id;
  await notify(db, senior.id, `${user.name} asked you for a referral.`, '#requests', now, { email: true });
  return { id };
}

async function referrals({ db, user }) {
  const col = user.role === 'senior' ? 'r.senior_id' : 'r.student_id';
  const rows = await db.all(`SELECT r.*, s.name AS student_name, sn.name AS senior_name, c.name AS company_name, c.color AS company_color,
      p.branch, p.batch, p.cgpa, p.skills
      FROM referrals r JOIN users s ON s.id = r.student_id JOIN users sn ON sn.id = r.senior_id
      JOIN companies c ON c.id = r.company_id JOIN student_profiles p ON p.user_id = r.student_id
      WHERE ${col} = ? ORDER BY r.status = 'pending' DESC, r.created_at DESC`, [user.id]);
  return { referrals: rows.map((r) => ({ ...r, skills: parseList(r.skills) })) };
}

async function respondReferral({ db, user, params, body, now }) {
  const r = await db.get('SELECT r.*, c.name AS company_name FROM referrals r JOIN companies c ON c.id = r.company_id WHERE r.id = ? AND r.senior_id = ?', [params.id, user.id]);
  if (!r) fail(404, 'Request not found.');
  if (r.status !== 'pending') fail(409, 'You already answered this request.');
  if (!['accepted', 'declined'].includes(body.status)) fail(400, 'Accept or decline the request.');
  const reply = cleanText(body.reply, 800);
  if (reply.length < 5) fail(400, 'Add a short reply for the student.');
  await db.run('UPDATE referrals SET status = ?, reply = ? WHERE id = ?', [body.status, reply, r.id]);
  await notify(db, r.student_id, `${user.name} ${body.status} your referral request for ${r.company_name}.`, '#community-requests', now, { email: true });
  return { ok: true };
}

// ----- Interview vault (FR-23) -----

async function experiences({ db, query }) {
  const companyId = Number(query.company_id) || null;
  const rows = await db.all(`SELECT e.*, u.name AS author, u.role AS author_role, c.name AS company_name, c.color AS company_color
      FROM experiences e JOIN users u ON u.id = e.author_id JOIN companies c ON c.id = e.company_id
      ${companyId ? 'WHERE e.company_id = ?' : ''} ORDER BY e.year DESC, e.created_at DESC`, companyId ? [companyId] : []);
  return { experiences: rows.map((r) => ({ ...r, rounds: parseList(r.rounds) })) };
}

async function shareExperience({ db, user, body, now }) {
  const companyId = Number(body.company_id);
  if (!await db.get('SELECT 1 FROM companies WHERE id = ?', [companyId])) fail(400, 'Choose the company.');
  const role = cleanText(body.role, 80);
  if (role.length < 2) fail(400, 'Enter the role you interviewed for.');
  const year = Number(body.year);
  if (!(year >= 2015 && year <= new Date(now).getFullYear() + 1)) fail(400, 'Enter the year of the interview.');
  const rounds = (Array.isArray(body.rounds) ? body.rounds : String(body.rounds || '').split('\n'))
    .map((r) => cleanText(r, 400)).filter(Boolean).slice(0, 8);
  if (!rounds.length) fail(400, 'Describe at least one round.');
  if (!['selected', 'rejected', 'pending'].includes(body.verdict)) fail(400, 'Choose the result.');
  const id = (await db.run('INSERT INTO experiences (company_id, author_id, role, year, rounds, verdict, tips, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [companyId, user.id, role, year, JSON.stringify(rounds), body.verdict, cleanText(body.tips, 1000), nowIso(now)])).id;
  return { id };
}

// ----- Hackathon team-up (FR-24) -----

async function teamDeck({ db, user }) {
  const rows = await db.all(`SELECT u.id, u.name, p.branch, p.batch, p.skills, p.projects, p.bio FROM users u
      JOIN student_profiles p ON p.user_id = u.id
      WHERE u.role = 'student' AND u.id != ? AND p.branch IS NOT NULL
        AND u.id NOT IN (SELECT target_id FROM team_swipes WHERE student_id = ?)
      ORDER BY u.id`, [user.id, user.id]);
  const mine = new Set(parseList((await getProfile(db, user.id))?.skills).map((s) => s.toLowerCase()));
  return {
    cards: rows.map((r) => {
      const skills = parseList(r.skills);
      // Teammates are more useful when they bring skills you don't have.
      const complementary = skills.filter((s) => !mine.has(s.toLowerCase()));
      return { ...r, skills, complementary };
    }).sort((a, b) => b.complementary.length - a.complementary.length),
  };
}

async function teamSwipe({ db, user, body, now }) {
  const target = await db.get("SELECT id, name FROM users WHERE id = ? AND role = 'student'", [body.target_id]);
  if (!target || target.id === user.id) fail(404, 'Student not found.');
  if (!['left', 'right'].includes(body.direction)) fail(400, 'Swipe left or right.');
  if (!isProfileComplete(await getProfile(db, user.id))) fail(400, 'Complete your profile before teaming up.');
  const prev = await db.run('UPDATE team_swipes SET direction = ?, swiped_at = ? WHERE student_id = ? AND target_id = ?', [body.direction, nowIso(now), user.id, target.id]);
  if (!prev.changes) {
    await db.run('INSERT INTO team_swipes (student_id, target_id, direction, swiped_at) VALUES (?, ?, ?, ?)', [user.id, target.id, body.direction, nowIso(now)]);
  }
  if (body.direction === 'right' && await db.get("SELECT 1 FROM team_swipes WHERE student_id = ? AND target_id = ? AND direction = 'right'", [target.id, user.id])) {
    const exists = await db.get('SELECT id FROM team_matches WHERE (student_a = ? AND student_b = ?) OR (student_a = ? AND student_b = ?)', [user.id, target.id, target.id, user.id]);
    const id = exists ? exists.id : (await db.run('INSERT INTO team_matches (student_a, student_b, created_at) VALUES (?, ?, ?)', [user.id, target.id, nowIso(now)])).id;
    if (!exists) {
      await db.run('INSERT INTO messages (thread, sender_id, text, sent_at) VALUES (?, NULL, ?, ?)', [`team-${id}`, 'You both want to team up for the next hackathon. Plan your idea here.', nowIso(now)]);
      await notify(db, target.id, `${user.name} wants to team up with you too. It's a match!`, `#chat-team-${id}`, now);
    }
    return { match: true, thread: `team-${id}`, name: target.name };
  }
  return { match: false };
}

// ----- Chat -----

async function threadAccess(db, user, key) {
  const m = /^(app|team)-(\d+)$/.exec(key || '');
  if (!m) fail(404, 'Chat not found.');
  const id = Number(m[2]);
  if (m[1] === 'app') {
    const a = await db.get(`SELECT a.*, j.company_id, j.title, c.name AS company_name, u.name AS student_name FROM applications a
                      JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = j.company_id JOIN users u ON u.id = a.student_id
                      WHERE a.id = ?`, [id]);
    const allowed = a && a.recruiter_decision === 'shortlist'
      && ((user.role === 'student' && a.student_id === user.id) || (user.role === 'recruiter' && a.company_id === user.company_id));
    if (!allowed) fail(404, 'Chat not found.');
    return {
      key,
      title: user.role === 'student' ? a.company_name : a.student_name,
      subtitle: a.title,
      otherId: user.role === 'student' ? null : a.student_id,
      companyId: a.company_id,
      studentId: a.student_id,
    };
  }
  const t = await db.get(`SELECT t.*, ua.name AS a_name, ub.name AS b_name FROM team_matches t JOIN users ua ON ua.id = t.student_a
                    JOIN users ub ON ub.id = t.student_b WHERE t.id = ?`, [id]);
  if (!t || (t.student_a !== user.id && t.student_b !== user.id)) fail(404, 'Chat not found.');
  const other = t.student_a === user.id ? { id: t.student_b, name: t.b_name } : { id: t.student_a, name: t.a_name };
  return { key, title: other.name, subtitle: 'Hackathon team', otherId: other.id };
}

async function threads({ db, user }) {
  const keys = [];
  if (user.role === 'student') {
    for (const a of await db.all("SELECT id FROM applications WHERE student_id = ? AND recruiter_decision = 'shortlist'", [user.id])) keys.push(`app-${a.id}`);
    for (const t of await db.all('SELECT id FROM team_matches WHERE student_a = ? OR student_b = ?', [user.id, user.id])) keys.push(`team-${t.id}`);
  } else if (user.role === 'recruiter') {
    for (const a of await db.all("SELECT a.id FROM applications a JOIN jobs j ON j.id = a.job_id WHERE j.company_id = ? AND a.recruiter_decision = 'shortlist'", [user.company_id])) keys.push(`app-${a.id}`);
  }
  const list = [];
  for (const key of keys) {
    const info = await threadAccess(db, user, key);
    const last = await db.get('SELECT * FROM messages WHERE thread = ? ORDER BY id DESC LIMIT 1', [key]);
    list.push({ ...info, last });
  }
  list.sort((a, b) => String(b.last?.sent_at || '').localeCompare(String(a.last?.sent_at || '')));
  return { threads: list };
}

async function messages({ db, user, params, query }) {
  const info = await threadAccess(db, user, params.key);
  const after = Number(query.after) || 0;
  const rows = await db.all(`SELECT m.*, u.name AS sender_name FROM messages m LEFT JOIN users u ON u.id = m.sender_id
                       WHERE m.thread = ? AND m.id > ? ORDER BY m.id`, [info.key, after]);
  return { thread: info, messages: rows };
}

async function sendMessage({ db, user, params, body, now }) {
  const info = await threadAccess(db, user, params.key);
  const text = cleanText(body.text, 2000);
  if (!text) fail(400, 'Type a message first.');
  const id = (await db.run('INSERT INTO messages (thread, sender_id, text, sent_at) VALUES (?, ?, ?, ?)', [info.key, user.id, text, nowIso(now)])).id;
  // Tell the other side (for app threads, every recruiter of the company or the student).
  if (info.otherId) await notify(db, info.otherId, `New message from ${user.name}`, `#chat-${info.key}`, now);
  else if (info.companyId) {
    for (const r of await db.all("SELECT id FROM users WHERE role = 'recruiter' AND company_id = ?", [info.companyId])) {
      await notify(db, r.id, `New message from ${user.name}`, `#chat-${info.key}`, now);
    }
  }
  return { message: await db.get('SELECT m.*, u.name AS sender_name FROM messages m LEFT JOIN users u ON u.id = m.sender_id WHERE m.id = ?', [id]) };
}

// ----- Notifications -----

async function notifications({ db, user }) {
  return { notifications: await db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 40', [user.id]) };
}

async function readNotifications({ db, user }) {
  await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [user.id]);
  return { ok: true };
}

module.exports = {
  seniors, requestReferral, referrals, respondReferral, experiences, shareExperience,
  teamDeck, teamSwipe, threads, messages, sendMessage, notifications, readNotifications,
};
