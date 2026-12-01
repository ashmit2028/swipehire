// admin.js: placement cell screens (overview, drives, shortlists, recruiter approval, policies).

async function renderDashboard(page) {
  const d = await api('GET', '/api/admin/dashboard');
  const t = d.totals;
  const funnel = Object.fromEntries(d.funnel.map((f) => [f.status, f.n]));
  const funnelRows = ['applied', 'shortlisted', 'oa', 'interview', 'offer'].map((s) => {
    // count everyone who reached at least this stage
    const reached = STAGES.slice(STAGES.indexOf(s)).reduce((sum, k) => sum + (funnel[k] || 0), 0)
      + (s === 'applied' ? (funnel.rejected || 0) + (funnel.withdrawn || 0) : 0);
    return { label: STATUS[s].label, n: reached };
  });
  const maxF = Math.max(1, ...funnelRows.map((f) => f.n));

  page.innerHTML = `<div class="page-head"><div><h1>Placement overview</h1><p>Live numbers for the ${new Date().getFullYear()} season.</p></div>
      <div class="row"><button class="btn" data-report>${icon('download')} Placement report (Excel)</button>
      <a class="btn btn-primary" href="#drives">${icon('plus')} Post a drive</a></div></div>
    ${t.pendingRecruiters ? `<a class="banner tone-super" href="#recruiters" style="text-decoration:none">${icon('shield')}<div><b>${t.pendingRecruiters} recruiter${t.pendingRecruiters > 1 ? 's' : ''} waiting for approval.</b> Review them before they can post.</div></a>` : ''}
    <div class="stats">
      <div class="stat"><span>Students placed</span><b>${t.placed} <small class="faint" style="font:600 14px var(--body)">of ${t.students}</small></b></div>
      <div class="stat"><span>Placement rate</span><b>${t.placementRate}%</b></div>
      <div class="stat"><span>Open drives</span><b>${t.openDrives}</b></div>
      <div class="stat"><span>Applications</span><b>${t.applications}</b></div>
    </div>
    <div class="two-col" style="margin-top:14px">
      <section class="panel"><h2>Hiring funnel</h2><p class="faint">Applications that reached each stage.</p>
        <div class="bars" style="margin-top:14px">${funnelRows.map((f) => `<div class="bar-row" style="grid-template-columns:92px 1fr 40px"><span>${f.label}</span><div class="track"><i style="width:${(f.n / maxF) * 100}%"></i></div><b>${f.n}</b></div>`).join('')}</div></section>
      <section class="panel"><h2>Placed by branch</h2><p class="faint">Students with an accepted offer.</p>
        <div class="bars" style="margin-top:14px">${d.byBranch.map((b) => `<div class="bar-row"><span>${esc(b.branch)}</span><div class="track"><i style="width:${b.students ? (b.placed / b.students) * 100 : 0}%"></i></div><span class="faint">${b.placed}/${b.students}</span></div>`).join('')}</div></section>
    </div>
    <div class="two-col" style="margin-top:14px">
      <section class="panel"><h2>Recruiter reply rates</h2><p class="faint">Shown to students on every card.</p>
        ${d.companies.length ? `<div style="margin-top:10px">${d.companies.map((c) => {
    const r = replyBadge(c.reply);
    return `<div class="check-row" style="align-items:center">${companyMark(c.name, c.color)}<div class="grow"><b class="small">${esc(c.name)}</b><div class="faint">${c.reply.overdue} overdue${c.reply.avgDays !== null ? ` · replies in ${c.reply.avgDays}d` : ''}</div></div><span class="badge tone-${r.tone}">${esc(r.text)}</span></div>`;
  }).join('')}</div>` : emptyHtml('No data yet', 'Reply rates appear once students apply.')}</section>
      <section class="panel"><h2>Recent placements</h2>
        ${d.placements.length ? `<div style="margin-top:10px">${d.placements.map((p) => `<div class="check-row"><div class="avatar">${esc(initials(p.name))}</div><div class="grow"><b class="small">${esc(p.name)}</b> <span class="faint">${esc(p.branch)}</span><div class="faint">${esc(p.title)} · ${esc(p.company)} · ${esc(money(p.amount, p.unit))}</div></div></div>`).join('')}</div>`
    : emptyHtml('No placements yet', 'Accepted offers show up here.')}</section>
    </div>`;
  $('[data-report]', page).onclick = (e) => {
    e.currentTarget.disabled = true;
    downloadReport().catch((ex) => toast(ex.message)).finally(() => { e.currentTarget && (e.currentTarget.disabled = false); });
  };
}

async function downloadReport() {
  const r = await api('GET', '/api/admin/report');
  const stage = (k) => (STATUS[k] ? STATUS[k].label : 'Not applied');
  await exportExcel(`TIET-placement-report-${new Date().toISOString().slice(0, 10)}.xlsx`, [
    {
      name: 'Students',
      rows: r.students.map((x) => ({
        Name: x.name, 'Roll no': x.roll_no || '', Email: x.email, Branch: x.branch || '', Batch: x.batch || '',
        CGPA: x.cgpa ?? '', Backlogs: x.backlogs, 'CGPA verified': x.verification_status === 'verified' ? 'Yes' : 'No',
        Applications: x.applications, 'Furthest stage': stage(x.furthest_stage),
        'Placed at': x.placed_company, Role: x.placed_role,
        'Package (₹/yr)': x.package ? (x.package.unit === 'month' ? x.package.amount * 12 : x.package.amount) : '',
      })),
    },
    {
      name: 'Drives',
      rows: r.drives.map((d) => ({
        Company: d.company, Drive: d.title, Type: JOB_TYPES[d.type], 'Min CGPA': d.min_cgpa, Branches: d.branches,
        Deadline: new Date(d.deadline).toLocaleDateString('en-IN'), Status: d.status, Applicants: d.applicants, Shortlisted: d.shortlisted, Hired: d.hired,
      })),
    },
  ]);
}

async function renderAdminDrives(page) {
  const { jobs } = await api('GET', '/api/jobs');
  page.innerHTML = `<div class="page-head"><div><h1>Drives</h1><p>Every drive and campus gig, with its eligibility rules. Students only see drives they qualify for.</p></div>
    <button class="btn btn-primary" data-new>${icon('plus')} Post a drive or gig</button></div>
    ${drivesListHtml(jobs, { showCompany: true })}`;
  $('[data-new]', page).onclick = () => openDriveForm({ admin: true, onSaved: () => renderAdminDrives(page) });
  bindDriveToggles(page, () => renderAdminDrives(page));
}

async function renderShortlists(page, jobId) {
  const { jobs } = await api('GET', '/api/jobs');
  const withShortlist = jobs.filter((j) => j.applicants > 0);
  jobId = Number(jobId) || (withShortlist[0] && withShortlist[0].id);
  page.innerHTML = `<div class="page-head"><div><h1>Shortlists</h1><p>Check who each company shortlisted and publish the list. Every shortlisted student is notified at once.</p></div></div>
    ${withShortlist.length ? `<div class="two-col" style="grid-template-columns:minmax(0,320px) 1fr">
      <div class="list" style="align-self:start">${withShortlist.map((j) => `<a class="list-row clickable" href="#shortlists-${j.id}" style="${j.id === jobId ? 'background:var(--maroon-tint)' : ''}">
        ${companyMark(j.company_name, j.company_color)}<div class="grow"><b class="small">${esc(j.title)}</b><div class="faint">${esc(j.company_name)} · ${j.shortlisted}/${j.applicants} shortlisted</div></div>
        ${j.shortlist_published_at ? `<span class="badge tone-apply">${icon('check')}</span>` : ''}</a>`).join('')}</div>
      <div id="sl-detail">${loadingHtml()}</div></div>`
    : emptyHtml('No applications yet', 'Shortlists appear once students apply to drives.')}`;
  if (!jobId) return;
  const { job, applicants } = await api('GET', `/api/admin/jobs/${jobId}/applicants`);
  const short = applicants.filter((a) => ['shortlisted', 'oa', 'interview', 'offer'].includes(a.status));
  $('#sl-detail').innerHTML = `<section class="panel">
      <div class="spread"><div><h2>${esc(job.title)}</h2><p class="faint">${esc(job.company_name)} · ${applicants.length} applicants</p></div>
        <div class="row"><button class="btn" data-xls>${icon('download')} Excel</button>
        <button class="btn btn-primary" data-publish ${short.length ? '' : 'disabled'}>${job.shortlist_published_at ? 'Publish again' : 'Publish shortlist'}</button></div></div>
      ${job.shortlist_published_at ? `<p class="small" style="margin-top:8px;color:var(--apply)">Published ${fmtDate(job.shortlist_published_at, true)}</p>` : ''}
      <div class="table-wrap" style="margin-top:14px;border:0"><table class="table"><thead><tr><th>Student</th><th>Branch</th><th>CGPA</th><th>Status</th></tr></thead><tbody>
        ${applicants.map((a) => `<tr><td><b class="small">${esc(a.name)}</b><div class="faint">${esc(a.email)}</div></td><td class="small">${esc(a.branch)} · ${esc(a.batch)}</td><td class="small">${esc(a.cgpa)}</td><td>${statusBadge(a.status)}${a.is_super ? ' <span class="badge tone-super">Super</span>' : ''}</td></tr>`).join('')}
      </tbody></table></div></section>`;
  $('[data-xls]', page).onclick = () => exportExcel(`${job.company_name}-${job.title}-applicants.xlsx`.replace(/[\s/]+/g, '-'), [{
    name: 'Applicants',
    rows: applicants.map((a) => ({
      Name: a.name, 'Roll no': a.roll_no || '', Email: a.email, Branch: a.branch, Batch: a.batch, CGPA: a.cgpa,
      Status: STATUS[a.status].label, 'Super Apply': a.is_super ? 'Yes' : '', Applied: new Date(a.applied_at).toLocaleDateString('en-IN'),
    })),
  }]).catch((ex) => toast(ex.message));
  const pub = $('[data-publish]', page);
  pub.onclick = async () => {
    if (!(await confirmDialog({ title: 'Publish this shortlist?', text: `${short.length} student${short.length === 1 ? '' : 's'} will be notified that they’re on the ${esc(job.company_name)} shortlist.`, confirm: 'Publish' }))) return;
    try { const r = await api('POST', `/api/admin/jobs/${jobId}/publish`); toast(`Shortlist published. ${r.notified} student${r.notified === 1 ? '' : 's'} notified.`); renderShortlists(page, jobId); } catch (ex) { toast(ex.message); }
  };
}

async function renderRecruiters(page) {
  const { recruiters } = await api('GET', '/api/admin/recruiters');
  page.innerHTML = `<div class="page-head"><div><h1>Recruiters</h1><p>Approve recruiters before they can post drives or see candidates. Company emails only; Gmail and similar are blocked at sign-up.</p></div></div>
    <div class="list">${recruiters.map((r) => {
    const reply = replyBadge(r.reply);
    return `<div class="list-row"><div class="avatar" style="background:${r.approved ? 'var(--ink-2)' : 'var(--super)'}">${esc(initials(r.name))}</div>
      <div class="grow"><b>${esc(r.name)}</b> <span class="faint">${esc(r.company_name)}</span><div class="faint">${esc(r.email)} · joined ${fmtDate(r.created_at)}</div></div>
      ${r.approved ? `<span class="badge tone-${reply.tone}">${esc(reply.text)}</span>` : `<button class="btn btn-sm btn-primary" data-approve="${r.id}">Approve</button>`}</div>`;
  }).join('')}</div>`;
  $$('[data-approve]', page).forEach((b) => {
    b.onclick = async () => { b.disabled = true; try { await api('POST', `/api/admin/recruiters/${b.dataset.approve}/approve`); toast('Recruiter approved'); renderRecruiters(page); } catch (ex) { toast(ex.message); b.disabled = false; } };
  });
}

async function renderPolicies(page) {
  const { settings: s } = await api('GET', '/api/admin/settings');
  page.innerHTML = `<div class="page-head"><div><h1>Policies</h1><p>Rules are settings, not code, so they can change between seasons without a new release.</p></div></div>
    <form class="panel stack" style="max-width:620px">
      <label class="check" style="align-items:flex-start"><input type="checkbox" name="one_offer_policy" ${s.one_offer_policy ? 'checked' : ''}>
        <span><b>One-offer policy</b><br><span class="small muted">When a student accepts an offer, their other offers are declined and active applications withdrawn. They still see campus gigs.</span></span></label>
      <label class="check" style="align-items:flex-start;margin-top:16px"><input type="checkbox" name="require_verification" ${s.require_verification ? 'checked' : ''}>
        <span><b>Verify CGPA before applying</b><br><span class="small muted">Students upload a marksheet; drives stay hidden until the placement cell verifies their CGPA and backlogs.</span></span></label>
      <div class="form-grid" style="margin-top:18px">
        <label class="field"><span>Super Applies per week</span><input type="number" name="super_quota" min="0" max="20" value="${s.super_quota}"></label>
        <label class="field"><span>Undo window (seconds)</span><input type="number" name="undo_seconds" min="3" max="60" value="${s.undo_seconds}"></label>
        <label class="field"><span>Mark recruiter overdue after (days)</span><input type="number" name="overdue_days" min="1" max="30" value="${s.overdue_days}"></label>
      </div>
      <div class="error-text"></div>
      <div class="row" style="justify-content:flex-end"><button class="btn btn-primary" type="submit">Save policies</button></div>
    </form>`;
  handleForm($('form', page), async (v) => {
    await api('PUT', '/api/admin/settings', { ...v, one_offer_policy: v.one_offer_policy ? 1 : 0, require_verification: v.require_verification ? 1 : 0 });
    App.meta = await api('GET', '/api/meta');
    toast('Policies saved');
  });
}

// ---------- CGPA verification (SRS 3.2.4) ----------
async function renderVerifications(page, filter) {
  filter = filter || 'pending';
  const { students } = await api('GET', '/api/admin/verifications');
  const count = (st) => students.filter((x) => x.verification_status === st).length;
  const shown = students.filter((x) => (filter === 'all' ? true : x.verification_status === filter));
  const tone = { pending: 'super', verified: 'apply', rejected: 'skip', none: 'neutral' };
  const label = { pending: 'Waiting', verified: 'Verified', rejected: 'Rejected', none: 'No marksheet' };
  page.innerHTML = `<div class="page-head"><div><h1>Verify CGPA</h1><p>Check each marksheet against the CGPA and backlogs the student entered. Drives open for them once you verify.</p></div></div>
    <div class="tabs" role="tablist">${[['pending', `Waiting (${count('pending')})`], ['rejected', `Rejected (${count('rejected')})`], ['none', `No marksheet (${count('none')})`], ['verified', `Verified (${count('verified')})`]]
    .map(([k, l]) => `<button role="tab" class="${k === filter ? 'active' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    ${shown.length ? `<div class="list">${shown.map((x) => `<div class="list-row" style="align-items:flex-start;flex-wrap:wrap">
      <div class="avatar">${esc(initials(x.name))}</div>
      <div class="grow" style="min-width:200px"><div class="row" style="margin:0;gap:8px"><b>${esc(x.name)}</b><span class="badge tone-${tone[x.verification_status]}">${label[x.verification_status]}</span></div>
        <div class="faint">${esc(x.email)}${x.roll_no ? ` · ${esc(x.roll_no)}` : ''}</div>
        <dl class="kv" style="margin-top:8px"><dt>Says</dt><dd>${esc(x.branch || '—')} · ${esc(x.batch || '—')} · CGPA ${esc(x.cgpa ?? '—')} · ${esc(x.backlogs)} backlog${x.backlogs === 1 ? '' : 's'}</dd>
          ${x.file_name ? `<dt>File</dt><dd>${esc(x.file_name)} <span class="faint">· ${fmtDate(x.uploaded_at, true)}</span></dd>` : ''}
          ${x.verification_note ? `<dt>Note</dt><dd>${esc(x.verification_note)}</dd>` : ''}</dl></div>
      ${x.file_name ? `<div class="row" style="gap:6px"><button class="btn btn-sm btn-ghost" data-open="${x.id}">${icon('doc')} Open</button>
        ${x.verification_status !== 'verified' ? `<button class="btn btn-sm btn-danger" data-reject="${x.id}">Reject</button><button class="btn btn-sm btn-apply" data-ok="${x.id}">Verify</button>` : ''}</div>` : ''}
    </div>`).join('')}</div>` : emptyHtml(filter === 'pending' ? 'Nothing to check' : 'No students here', filter === 'pending' ? 'New marksheets appear here as students upload them.' : '')}`;
  $$('[data-f]', page).forEach((b) => { b.onclick = () => renderVerifications(page, b.dataset.f); });
  $$('[data-open]', page).forEach((b) => {
    b.onclick = async () => { try { openDocument(await api('GET', `/api/admin/verifications/${b.dataset.open}/marksheet`)); } catch (ex) { toast(ex.message); } };
  });
  $$('[data-ok]', page).forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try { await api('POST', `/api/admin/verifications/${b.dataset.ok}`, { status: 'verified' }); toast('Verified. The student can apply now.'); renderVerifications(page, filter); } catch (ex) { toast(ex.message); b.disabled = false; }
    };
  });
  $$('[data-reject]', page).forEach((b) => {
    b.onclick = () => {
      const x = students.find((y) => y.id === Number(b.dataset.reject));
      const box = openModal(`<h2>Reject ${esc(x.name)}’s marksheet?</h2><p class="muted">Tell them what to fix. They’ll get this by email too.</p>
        <form class="stack" style="margin-top:14px"><label class="field"><span>Reason</span><textarea name="note" rows="3" placeholder="The CGPA on the grade card is 7.9, not 8.4. Correct it in your profile."></textarea></label>
        <div class="error-text"></div><div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-danger" type="submit">Reject</button></div></form>`);
      handleForm($('form', box), async (v) => {
        await api('POST', `/api/admin/verifications/${x.id}`, { status: 'rejected', note: v.note });
        closeModal(); toast('Rejected. The student has been told why.'); renderVerifications(page, filter);
      });
    };
  });
}

// ---------- Activity log and email log ----------
const ACTION_LABEL = {
  'recruiter.approve': 'Approved recruiter', 'policy.update': 'Changed policies', 'shortlist.publish': 'Published shortlist',
  'drive.create': 'Posted drive', 'drive.update': 'Edited drive', 'drive.close': 'Closed drive', 'drive.reopen': 'Reopened drive',
  'verification.approve': 'Verified CGPA', 'verification.reject': 'Rejected marksheet', 'offer.send': 'Sent offer',
  'offer.accept': 'Accepted offer', 'password.reset': 'Reset password',
};

async function renderActivity(page, tab) {
  tab = tab || 'log';
  page.innerHTML = `<div class="page-head"><div><h1>Activity and email</h1><p>Who did what, and every email the system sent. Kept for accountability.</p></div></div>
    <div class="tabs" role="tablist"><button role="tab" class="${tab === 'log' ? 'active' : ''}" data-t="log">Activity log</button><button role="tab" class="${tab === 'email' ? 'active' : ''}" data-t="email">Email log</button></div>
    <div id="act">${loadingHtml()}</div>`;
  $$('[data-t]', page).forEach((b) => { b.onclick = () => { history.replaceState(null, '', `#activity-${b.dataset.t}`); renderActivity(page, b.dataset.t); }; });
  const box = $('#act');
  if (tab === 'log') {
    const { entries } = await api('GET', '/api/admin/audit');
    box.innerHTML = entries.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>
      ${entries.map((e) => `<tr><td class="small" style="white-space:nowrap">${fmtDate(e.created_at, true)}</td><td class="small"><b>${esc(e.actor_name || 'System')}</b><div class="faint">${esc(ROLE_LABEL[e.actor_role] || '')}</div></td>
        <td class="small">${esc(ACTION_LABEL[e.action] || e.action)}</td><td class="small muted">${esc(e.details || '')}</td></tr>`).join('')}</tbody></table></div>`
      : emptyHtml('No activity yet', 'Approvals, policy changes and offers will be listed here.');
  } else {
    const { emails } = await api('GET', '/api/admin/emails');
    const st = { sent: ['apply', 'Sent'], logged: ['neutral', 'Logged only'], queued: ['super', 'Sending'], failed: ['skip', 'Failed'] };
    box.innerHTML = `${App.meta.devMode ? `<div class="banner tone-neutral">${icon('info')}<div class="small">No mail server is set up, so emails are logged here instead of being sent. Add SMTP settings (see the README) to send them for real.</div></div>` : ''}
      ${emails.length ? `<div class="list">${emails.map((m) => `<details class="list-row" style="display:block"><summary class="spread" style="cursor:pointer;list-style:none">
        <span class="grow"><b class="small">${esc(m.subject)}</b><span class="faint" style="display:block">to ${esc(m.to_email)} · ${fmtDate(m.created_at, true)}</span></span>
        <span class="badge tone-${st[m.status][0]}">${st[m.status][1]}</span></summary>
        <div class="letter-box" style="margin-top:10px">${esc(m.body)}${m.link ? `

Link: ${esc(m.link.startsWith('#verify') || m.link.startsWith('#reset') ? '(private one-time link)' : m.link)}` : ''}${m.error ? `

Error: ${esc(m.error)}` : ''}</div></details>`).join('')}</div>`
    : emptyHtml('No emails yet', 'Matches, interview dates, offers and reminders are emailed to students.')}`;
  }
}

registerPage('admin', 'dashboard', renderDashboard);
registerPage('admin', 'verifications', renderVerifications);
registerPage('admin', 'activity', renderActivity);
registerPage('admin', 'drives', renderAdminDrives);
registerPage('admin', 'shortlists', renderShortlists);
registerPage('admin', 'recruiters', renderRecruiters);
registerPage('admin', 'policies', renderPolicies);
