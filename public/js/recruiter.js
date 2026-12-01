// recruiter.js: blind candidate review (UC-03), pipeline (FR-15), and drives.

function candidateCardHtml(c) {
  const color = matchColor(c.match.score);
  return `
    <div class="card-band" style="background:#3a3d4a">
      <span class="letter">?</span>
      <div class="row" style="gap:12px"><span class="avatar blind" aria-hidden="true">${icon('eyeoff')}</span>
        <div><div style="font:700 18px var(--display)">${esc(c.code)}</div><div class="small" style="opacity:.8">for ${esc(c.job_title)}</div></div>
        ${c.is_super ? `<span class="badge tone-super" style="margin-left:auto">${icon('star')} Super Apply</span>` : ''}</div>
    </div>
    <div class="card-body">
      <dl class="kv"><dt>Branch</dt><dd>${esc(c.branch)} · Batch of ${esc(c.batch)}</dd><dt>CGPA</dt><dd>${esc(c.cgpa)}</dd>
        <dt>Backlogs</dt><dd>${esc(c.backlogs)}</dd></dl>
      <div class="match"><span class="match-num" style="color:${color};font-size:34px">${c.match.score}%</span>
        <div class="grow"><div class="small" style="font-weight:600;margin-bottom:6px">Fit for this role</div><div class="match-bar"><i style="width:${c.match.score}%;background:${color}"></i></div></div></div>
      <div class="row wrap" style="gap:6px">${c.skills.map((s) => `<span class="chip ${c.match.matched.includes(s) ? 'ok' : ''}">${esc(s)}</span>`).join('')}</div>
      ${c.projects ? `<p class="small"><b>Built:</b> ${esc(c.projects.split('\n')[0])}</p>` : ''}
      <div class="card-foot" style="align-items:center">
        <span>${icon('clock')}Applied ${timeAgo(c.applied_at)}</span>
        <button class="btn btn-sm" data-letter="${c.id}">${icon('doc')} Cover letter</button>
      </div>
    </div>`;
}

async function renderCandidates(page) {
  const [deckData, stats] = await Promise.all([api('GET', '/api/recruiter/deck'), api('GET', '/api/recruiter/stats')]);
  if (!deckData.approved) {
    page.innerHTML = `<div class="page-head"><div><h1>Candidates</h1></div></div>
      <div class="banner tone-super">${icon('lock')}<div><b>Waiting for approval.</b> The placement cell checks every new recruiter. You’ll get a notification once you can post drives and review candidates.</div></div>`;
    return;
  }
  const reply = replyBadge(stats.reply);
  page.innerHTML = `
    <div class="page-head"><div><h1>Candidates</h1><p>Blind review: names, photos and emails stay hidden until you shortlist. Super Applies come first.</p></div></div>
    <div class="discover">
      <div class="deck-wrap">
        <div class="deck" id="deck"></div>
        <div class="deck-actions" id="deck-actions">
          <button class="round skip" data-dir="left" aria-label="Pass" title="Pass (←)">${icon('x')}</button>
          <button class="round apply" data-dir="right" aria-label="Shortlist" title="Shortlist (→)">${icon('heart')}</button>
        </div>
        <div class="keys"><kbd>←</kbd> pass <kbd>→</kbd> shortlist</div>
      </div>
      <aside class="stack">
        <div class="panel"><h3>Your reply rate</h3>
          <div class="side-stat" style="margin-top:8px"><b>${stats.reply.rate === null ? '—' : `${stats.reply.rate}%`}</b><span class="badge tone-${reply.tone}">${esc(reply.text)}</span></div>
          <p class="faint" style="margin-top:6px">Students see this on every card. ${stats.reply.avgDays !== null ? `You reply in ${stats.reply.avgDays} days on average.` : ''}</p></div>
        <div class="panel"><h3>Overdue</h3>
          <p class="faint" style="margin-top:4px">${stats.overdue.length ? `Waiting more than ${stats.overdueDays} days. These lower your reply rate.` : 'No one has waited more than 3 days. Nice.'}</p>
          ${stats.overdue.map((o) => `<div class="row small" style="margin-top:8px"><span class="dot" style="color:var(--skip)"></span><b style="white-space:nowrap">${esc(o.code)}</b><span class="muted">${esc(o.title)} · ${timeAgo(o.applied_at)}</span></div>`).join('')}</div>
      </aside>
    </div>`;

  const deck = createDeck({
    root: $('#deck'),
    items: deckData.cards,
    allowUp: false,
    stamps: { right: 'SHORTLIST', left: 'PASS' },
    renderCard: candidateCardHtml,
    onSwipe: async (dir, c) => {
      const r = await api('POST', `/api/recruiter/applications/${c.id}/decision`, { decision: dir === 'right' ? 'shortlist' : 'reject' });
      if (r.match) {
        openModal(`<div class="match-hero">
          <div class="pair"><span class="avatar" style="background:${esc(App.me.company.color)}">${esc(initials(App.me.company.name))}</span><span class="avatar">${esc(initials(r.student.name))}</span></div>
          <h2>It’s a match</h2><p>You shortlisted <b>${esc(r.student.name)}</b> for ${esc(c.job_title)}.</p><p class="faint">${esc(r.student.email)}</p>
          <div class="modal-actions" style="justify-content:center"><button class="btn" onclick="closeModal()">Keep reviewing</button><a class="btn btn-primary" href="#chat-${r.thread}" onclick="closeModal()">Open chat</a></div></div>`);
      } else toast('Passed. The candidate has been told.');
    },
    onEmpty: () => {
      $('#deck-actions').hidden = true;
      $('#deck').style.height = 'auto';
      $('#deck').innerHTML = `<div class="panel">${emptyHtml('Queue cleared', 'You’ve reviewed every application. Move shortlisted candidates forward in your pipeline.', '<a class="btn btn-primary" href="#pipeline">Open pipeline</a>')}</div>`;
    },
  });
  App.cleanup = () => deck.destroy();
  $$('[data-dir]', $('#deck-actions')).forEach((b) => { b.onclick = () => deck.swipe(b.dataset.dir); });
  $('#deck').addEventListener('click', (e) => {
    const b = e.target.closest('[data-letter]');
    if (!b) return;
    const c = deckData.cards.find((x) => x.id === Number(b.dataset.letter));
    openModal(`<h2>Cover letter</h2><p class="faint">${esc(c.code)} · ${esc(c.job_title)}</p><div class="letter-box" style="margin-top:12px">${esc(c.cover_letter)}</div>`);
  });
}

// ---------- Pipeline ----------

async function renderPipeline(page) {
  const { applications } = await api('GET', '/api/recruiter/pipeline');
  const cols = [
    { key: 'shortlisted', label: 'Shortlisted' }, { key: 'oa', label: 'Online test' }, { key: 'interview', label: 'Interview' },
    { key: 'offer', label: 'Offer' }, { key: 'closed', label: 'Closed' },
  ].map((c) => ({ ...c, items: applications.filter((a) => (c.key === 'closed' ? ['rejected', 'withdrawn'].includes(a.status) : a.status === c.key)) }));

  page.innerHTML = `<div class="page-head"><div><h1>Pipeline</h1><p>Move shortlisted candidates through the online test, interview and offer. Students see every step on their tracker.</p></div>
      ${applications.length ? `<button class="btn" data-export>${icon('download')} Excel</button>` : ''}</div>
    ${applications.length ? `<div class="board">${cols.map((c) => `<section class="column ${c.items.length ? '' : 'is-empty'}" aria-label="${c.label}"><h3>${c.label} <span class="n">${c.items.length}</span></h3>
      ${c.items.map((a) => `<div class="tcard">
        <div class="spread"><h4>${esc(a.name)}</h4><span class="faint">${a.match.score}%</span></div>
        <div class="faint">${esc(a.title)} · ${esc(a.branch)} · CGPA ${esc(a.cgpa)}</div>
        ${a.oa_date && a.status === 'oa' ? `<p class="small muted" style="margin-top:6px">${icon('clock')} OA ${fmtDate(a.oa_date, true)}</p>` : ''}
        ${a.interview_date && a.status === 'interview' ? `<p class="small muted" style="margin-top:6px">${icon('clock')} Interview ${fmtDate(a.interview_date, true)}</p>` : ''}
        ${a.offer ? `<p class="small" style="margin-top:6px"><b>${esc(money(a.offer.amount, a.offer.unit))}</b> · ${esc(a.offer.status)}</p>` : ''}
        ${c.key === 'closed' ? `<div class="row">${statusBadge(a.status)}</div>` : `<div class="row wrap" style="gap:6px">
          ${a.status === 'shortlisted' ? `<button class="btn btn-sm" data-stage="oa" data-id="${a.id}">Schedule test</button>` : ''}
          ${['shortlisted', 'oa'].includes(a.status) ? `<button class="btn btn-sm" data-stage="interview" data-id="${a.id}">Interview</button>` : ''}
          ${['shortlisted', 'oa', 'interview'].includes(a.status) ? `<button class="btn btn-sm btn-apply" data-offer="${a.id}">Offer</button>
            <button class="btn btn-sm btn-ghost" data-reject="${a.id}" aria-label="Reject">${icon('x')}</button>` : ''}
          ${a.thread ? `<a class="btn btn-sm btn-ghost" href="#chat-${a.thread}" aria-label="Chat">${icon('chat')}</a>
            <button class="btn btn-sm btn-ghost" data-resume="${a.id}" aria-label="Resume" title="Resume">${icon('doc')}</button>` : ''}</div>`}
      </div>`).join('') || '<p class="faint" style="padding:4px">Nothing here</p>'}</section>`).join('')}</div>`
    : emptyHtml('No one in your pipeline yet', 'Shortlist candidates from the blind review queue to see them here.', '<a class="btn btn-primary" href="#candidates">Review candidates</a>')}`;

  const find = (id) => applications.find((a) => a.id === Number(id));
  const exp = $('[data-export]', page);
  if (exp) {
    exp.onclick = () => exportExcel(`${App.me.company.name}-pipeline.xlsx`.replace(/\s+/g, '-'), [{
      name: 'Pipeline',
      rows: applications.map((a) => ({
        Candidate: a.name, Email: a.email || '(hidden until shortlisted)', Role: a.title, Stage: STATUS[a.status].label,
        Branch: a.branch, Batch: a.batch, CGPA: a.cgpa, 'Match %': a.match.score,
        'Online test': a.oa_date ? new Date(a.oa_date).toLocaleString('en-IN') : '',
        Interview: a.interview_date ? new Date(a.interview_date).toLocaleString('en-IN') : '',
        Offer: a.offer ? `${money(a.offer.amount, a.offer.unit)} (${a.offer.status})` : '',
      })),
    }]).catch((ex) => toast(ex.message));
  }
  $$('[data-resume]', page).forEach((b) => {
    b.onclick = async () => {
      try { openDocument(await api('GET', `/api/recruiter/applications/${b.dataset.resume}/resume`)); } catch (ex) { toast(ex.message); }
    };
  });
  $$('[data-stage]', page).forEach((b) => {
    b.onclick = () => {
      const a = find(b.dataset.id);
      const label = b.dataset.stage === 'oa' ? 'online test' : 'interview';
      const box = openModal(`<h2>Schedule ${label}</h2><p class="muted">${esc(a.name)} · ${esc(a.title)}. They’ll get a notification and a reminder.</p>
        <form class="stack" style="margin-top:14px"><label class="field"><span>Date and time</span><input type="datetime-local" name="date" value="${localInputValue(Date.now() + 2 * 86400000)}"></label>
          <div class="error-text"></div><div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" type="submit">Schedule</button></div></form>`);
      handleForm($('form', box), async (v) => {
        await api('POST', `/api/recruiter/applications/${a.id}/stage`, { stage: b.dataset.stage, date: new Date(v.date).toISOString() });
        closeModal(); toast(`${label[0].toUpperCase() + label.slice(1)} scheduled`); renderPipeline(page);
      });
    };
  });
  $$('[data-offer]', page).forEach((b) => {
    b.onclick = () => {
      const a = find(b.dataset.offer);
      const box = openModal(`<h2>Send an offer</h2><p class="muted">${esc(a.name)} · ${esc(a.title)}</p>
        <form class="form-grid" style="margin-top:14px">
          <label class="field"><span>Amount (₹)</span><input type="number" name="amount" min="1" placeholder="1200000"></label>
          <label class="field"><span>Per</span><select name="unit"><option value="year">Year (CTC)</option><option value="month">Month (stipend)</option></select></label>
          <label class="field"><span>Joining bonus (₹)</span><input type="number" name="joining_bonus" min="0" value="0"></label>
          <label class="field"><span>Location</span><input type="text" name="location"></label>
          <label class="field"><span>Start date</span><input type="date" name="start_date"></label>
          <label class="check" style="align-self:end;height:42px"><input type="checkbox" name="ppo"> Includes a PPO</label>
          <div class="error-text full"></div>
          <div class="modal-actions full"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-apply" type="submit">Send offer</button></div></form>`);
      handleForm($('form', box), async (v) => {
        await api('POST', `/api/recruiter/applications/${a.id}/offer`, v);
        closeModal(); toast('Offer sent'); renderPipeline(page);
      });
    };
  });
  $$('[data-reject]', page).forEach((b) => {
    b.onclick = async () => {
      const a = find(b.dataset.reject);
      if (!(await confirmDialog({ title: `Reject ${a.name}?`, text: 'They’ll see “Rejected” on their tracker.', confirm: 'Reject', danger: true }))) return;
      try { await api('POST', `/api/recruiter/applications/${a.id}/reject`); toast('Candidate rejected'); renderPipeline(page); } catch (ex) { toast(ex.message); }
    };
  });
}

// ---------- Drives (FR-04): shared with the placement cell ----------

function driveFormHtml({ admin }) {
  const companies = App.meta.companies;
  const deadline = localInputValue(Date.now() + 7 * 86400000);
  return `<form class="form-grid" style="margin-top:14px">
    ${admin ? `<label class="field full"><span>Company or campus poster</span><select name="company_id">${companies.map((c) => `<option value="${c.id}">${esc(c.name)}${c.type === 'campus' ? ' (campus)' : ''}</option>`).join('')}</select></label>` : ''}
    <label class="field full"><span>Title</span><input type="text" name="title" placeholder="SDE Intern"></label>
    <label class="field"><span>Type</span><select name="type"><option value="internship">Internship</option><option value="job">Full-time job</option>${admin ? '<option value="gig">Campus gig</option>' : ''}</select></label>
    <label class="field"><span>Deadline</span><input type="datetime-local" name="deadline" value="${deadline}"></label>
    <label class="field"><span>Pay</span><input type="text" name="pay" placeholder="₹60,000 / month"></label>
    <label class="field"><span>Location</span><input type="text" name="location" placeholder="Bengaluru"></label>
    <div class="field full"><span>Skills needed</span>${chipsInput('skills', [])}</div>
    <label class="field full"><span>Description</span><textarea name="description" rows="3"></textarea></label>
    <fieldset class="full" style="border:1px solid var(--line);border-radius:12px;padding:14px;margin:0">
      <legend class="small" style="font-weight:600;padding:0 6px">Eligibility rules</legend>
      <div class="form-grid">
        <label class="field"><span>Minimum CGPA</span><input type="number" name="min_cgpa" step="0.1" min="0" max="10" value="0"></label>
        <label class="field"><span>Max active backlogs <span class="hint">(blank = any)</span></span><input type="number" name="max_backlogs" min="0" value="0"></label>
        <div class="field full"><span>Branches <span class="hint">(none = all)</span></span><div class="toggle-group">${App.meta.branches.map((b) => `<label><input type="checkbox" data-multi name="branches" value="${b}"><span>${b}</span></label>`).join('')}</div></div>
        <div class="field full"><span>Batches <span class="hint">(none = all)</span></span><div class="toggle-group">${App.meta.batches.map((b) => `<label><input type="checkbox" data-multi name="batches" value="${b}"><span>${b}</span></label>`).join('')}</div></div>
      </div>
    </fieldset>
    <div class="error-text full" role="alert"></div>
    <div class="modal-actions full"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn btn-primary" type="submit">Post drive</button></div>
  </form>`;
}

function openDriveForm({ admin = false, onSaved }) {
  const box = openModal(`<h2>Post a drive</h2><p class="muted">Only students who meet the rules will see it and be notified.</p>${driveFormHtml({ admin })}`);
  handleForm($('form', box), async (v) => {
    const body = { ...v, skills: readChips(v.skills), batches: (v.batches || []).map(Number), deadline: new Date(v.deadline).toISOString() };
    if (body.company_id) body.company_id = Number(body.company_id);
    const r = await api('POST', '/api/jobs', body);
    closeModal();
    toast(`Drive posted. ${r.notified} eligible student${r.notified === 1 ? '' : 's'} notified.`, { seconds: 5 });
    onSaved();
  });
}

function drivesListHtml(jobs, { showCompany }) {
  return jobs.length ? `<div class="table-wrap"><table class="table"><thead><tr><th>Drive</th><th>Rules</th><th>Deadline</th><th>Applicants</th><th></th></tr></thead><tbody>
    ${jobs.map((j) => {
    const left = timeLeft(j.deadline);
    const rules = [j.min_cgpa ? `CGPA ${j.min_cgpa}+` : '', j.branches.length ? j.branches.join('/') : 'All branches', j.max_backlogs === null ? '' : `≤${j.max_backlogs} backlogs`].filter(Boolean).join(' · ');
    return `<tr><td><div class="row">${companyMark(j.company_name, j.company_color)}<div><b>${esc(j.title)}</b><div class="faint">${showCompany ? `${esc(j.company_name)} · ` : ''}${esc(JOB_TYPES[j.type])}</div></div></div></td>
      <td class="small muted">${esc(rules)}</td>
      <td class="small">${j.status === 'closed' ? '<span class="badge tone-neutral">Closed</span>' : `<span class="${left.urgent ? 'urgent' : ''}">${esc(left.text)}</span>`}</td>
      <td class="small"><b>${j.applicants}</b> <span class="muted">· ${j.shortlisted} shortlisted</span></td>
      <td style="text-align:right"><button class="btn btn-sm btn-ghost" data-toggle="${j.id}" data-status="${j.status === 'open' ? 'closed' : 'open'}">${j.status === 'open' ? 'Close' : 'Reopen'}</button></td></tr>`;
  }).join('')}</tbody></table></div>` : emptyHtml('No drives yet', 'Post your first drive to start receiving applications.');
}

function bindDriveToggles(page, rerender) {
  $$('[data-toggle]', page).forEach((b) => {
    b.onclick = async () => {
      try { await api('PATCH', `/api/jobs/${b.dataset.toggle}`, { status: b.dataset.status }); toast(b.dataset.status === 'closed' ? 'Drive closed' : 'Drive reopened'); rerender(); } catch (ex) { toast(ex.message); }
    };
  });
}

async function renderRecruiterJobs(page) {
  const [{ jobs }, stats] = await Promise.all([api('GET', '/api/jobs'), api('GET', '/api/recruiter/stats')]);
  const count = (s) => (stats.counts.find((c) => c.status === s) || { n: 0 }).n;
  page.innerHTML = `<div class="page-head"><div><h1>Drives</h1><p>${esc(App.me.company.name)} on SwipeHire TIET.</p></div>
      ${App.me.user.approved ? `<button class="btn btn-primary" data-new>${icon('plus')} Post a drive</button>` : ''}</div>
    ${App.me.user.approved ? '' : `<div class="banner tone-super">${icon('lock')}<div><b>Waiting for approval.</b> You can post drives once the placement cell approves your account.</div></div>`}
    <div class="stats">
      <div class="stat"><span>Reply rate</span><b>${stats.reply.rate === null ? '—' : `${stats.reply.rate}%`}</b></div>
      <div class="stat"><span>Average reply time</span><b>${stats.reply.avgDays === null ? '—' : `${stats.reply.avgDays}d`}</b></div>
      <div class="stat"><span>Waiting for review</span><b>${count('applied')}</b></div>
      <div class="stat"><span>Offers sent</span><b>${count('offer')}</b></div>
    </div>
    <div class="section-title"><h2>Your drives</h2></div>
    ${drivesListHtml(jobs, { showCompany: false })}`;
  const btn = $('[data-new]', page);
  if (btn) btn.onclick = () => openDriveForm({ onSaved: () => renderRecruiterJobs(page) });
  bindDriveToggles(page, () => renderRecruiterJobs(page));
}

registerPage('recruiter', 'candidates', renderCandidates);
registerPage('recruiter', 'pipeline', renderPipeline);
registerPage('recruiter', 'jobs', renderRecruiterJobs);
