// student.js: every student screen (Discover, Saved, Tracker, Offers, Career help, Community, Profile).

// ---------- Discover: the swipe deck (UC-02) ----------

function jobCardHtml(job) {
  const left = timeLeft(job.deadline);
  const reply = replyBadge(job.reply);
  const color = matchColor(job.match.score);
  const skills = [...job.match.matched.map((s) => `<span class="chip ok">${icon('check')}${esc(s)}</span>`),
    ...job.match.missing.map((s) => `<span class="chip miss" title="You don't list this skill yet">${esc(s)}</span>`)].join('');
  return `
    <div class="card-band" style="background:${esc(job.company_color)}">
      <span class="letter">${esc(job.company_name[0])}</span>
      <div class="co">${esc(job.company_name)} <span class="badge" style="background:rgba(255,255,255,.2);color:#fff">${esc(JOB_TYPES[job.type])}</span></div>
    </div>
    <div class="card-body">
      <div>
        <h2 class="card-title">${esc(job.title)}</h2>
        <div class="card-meta" style="margin-top:8px">
          ${job.pay ? `<span>${icon('money')}${esc(job.pay)}</span>` : ''}
          ${job.location ? `<span>${icon('pin')}${esc(job.location)}</span>` : ''}
        </div>
      </div>
      <div class="match">
        <span class="match-num" style="color:${color}">${job.match.score}%</span>
        <div class="grow"><div class="small" style="font-weight:600;margin-bottom:6px">${matchWord(job.match.score)}</div>
          <div class="match-bar"><i style="width:${job.match.score}%;background:${color}"></i></div></div>
      </div>
      ${skills ? `<div><div class="faint" style="margin-bottom:6px">${job.match.missing.length ? `Missing ${job.match.missing.length} of ${job.skills.length} skills` : 'You have every skill listed'}</div><div class="row wrap" style="gap:6px">${skills}</div></div>` : ''}
      ${job.description ? `<p class="small muted" style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(job.description)}</p>` : ''}
      <div class="card-foot">
        <span class="${left.urgent ? 'urgent' : ''}">${icon('clock')}${esc(left.text)}</span>
        <span class="badge tone-${reply.tone}" title="${esc(reply.detail)}">${icon('reply')}${esc(reply.text)}</span>
      </div>
    </div>`;
}

async function renderDiscover(page) {
  const data = await api('GET', '/api/deck');
  const quota = (App.meta && App.meta.settings.super_quota) || 3;
  let superLeft = data.superLeft;

  if (!data.profileComplete) {
    page.innerHTML = `<div class="page-head"><div><h1>Discover</h1></div></div>
      ${emptyHtml('Finish your profile to see drives', 'We use your branch, batch, CGPA, backlogs and skills to show only the drives you can apply to.', '<a class="btn btn-primary" href="#profile">Complete profile</a>')}`;
    return;
  }

  page.innerHTML = `
    <div class="page-head"><div><h1>Discover</h1>
      <p>${data.cards.length ? `${data.cards.length} drive${data.cards.length > 1 ? 's' : ''} you’re eligible for, best match first.` : 'No new drives right now.'}</p></div></div>
    ${data.placed ? `<div class="banner tone-apply">${icon('award')}<div><b>You’re placed.</b> Under the one-offer policy you now see campus gigs only.</div></div>` : ''}
    ${verificationBanner(data.verification)}
    <div class="discover">
      <div class="deck-wrap">
        <div class="deck" id="deck"></div>
        <div class="deck-actions" id="deck-actions">
          <button class="round skip" data-dir="left" aria-label="Skip" title="Skip (←)">${icon('x')}</button>
          <button class="round sm save" data-dir="up" aria-label="Save for later" title="Save (↑)">${icon('bookmark')}</button>
          <button class="round sm super" data-super aria-label="Super Apply" title="Super Apply">${icon('star')}</button>
          <button class="round apply" data-dir="right" aria-label="Apply" title="Apply (→)">${icon('heart')}</button>
        </div>
        <div class="keys">Drag the card, or use <kbd>←</kbd> skip <kbd>↑</kbd> save <kbd>→</kbd> apply</div>
      </div>
      <aside class="stack">
        <div class="panel">
          <div class="spread"><h3>Super Apply</h3>${icon('star', 'tone-super')}</div>
          <div class="side-stat" style="margin-top:8px"><b id="super-left">${superLeft}</b><span class="muted">of ${quota} left this week</span></div>
          <p class="faint" style="margin-top:6px">You edit the cover letter, and the recruiter sees you first.</p>
        </div>
        <div class="panel">
          <h3>Hidden from you</h3>
          <p class="faint" style="margin-top:4px">${data.hidden.length ? `${data.hidden.length} drive${data.hidden.length > 1 ? 's' : ''} don’t match your profile.` : 'You qualify for every open drive.'}</p>
          ${data.hidden.map((h) => `<details style="margin-top:10px"><summary class="small" style="cursor:pointer"><b>${esc(h.title)}</b> · ${esc(h.company_name)}</summary>
            <ul class="reason-list">${h.reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></details>`).join('')}
        </div>
      </aside>
    </div>`;

  const actions = $('#deck-actions');
  const undoToast = (msg, swipeRes, job) => toast(msg, {
    action: 'Undo',
    countdown: true,
    seconds: data.undoSeconds || 10,
    onAction: async () => {
      try {
        await api('POST', `/api/swipes/${swipeRes.swipe_id}/undo`);
        deck.undo(job);
        if (swipeRes.superLeft !== undefined) {
          const r = await api('GET', '/api/deck');
          superLeft = r.superLeft;
          $('#super-left').textContent = superLeft;
        }
        toast('Undone');
      } catch (ex) { toast(ex.message); }
    },
  });

  const deck = createDeck({
    root: $('#deck'),
    items: data.cards,
    renderCard: jobCardHtml,
    onSwipe: async (dir, job) => {
      const res = await api('POST', '/api/swipes', { job_id: job.id, direction: dir });
      const msg = { left: 'Skipped', up: 'Saved for later', right: `Applied to ${job.company_name}. CV and cover letter sent.` }[dir];
      undoToast(msg, dir === 'right' ? res : { swipe_id: res.swipe_id }, job);
    },
    onEmpty: () => {
      actions.hidden = true;
      $('#deck').style.height = 'auto';
      const waiting = data.verification && data.verification.required && data.verification.status !== 'verified';
      if (waiting) {
        $('#deck').innerHTML = `<div class="panel">${emptyHtml('Drives appear after verification', 'Once the placement cell verifies your CGPA, every drive you qualify for shows up here as a card.')}</div>`;
        return;
      }
      $('#deck').innerHTML = `<div class="panel">${emptyHtml('You’re all caught up', 'You’ve seen every drive you’re eligible for. We’ll notify you when a new one opens.',
        '<div class="row" style="justify-content:center"><a class="btn" href="#saved">Saved jobs</a><a class="btn btn-primary" href="#tracker">Open tracker</a></div>')}</div>`;
    },
  });
  App.cleanup = () => deck.destroy();

  $$('[data-dir]', actions).forEach((b) => { b.onclick = () => deck.swipe(b.dataset.dir); });
  $('[data-super]', actions).onclick = () => openSuperApply(deck.current(), superLeft, async (res, job) => {
    superLeft = res.superLeft;
    $('#super-left').textContent = superLeft;
    await deck.swipe('right', { silent: true, stampText: 'SUPER' });
    undoToast(`Super Applied to ${job.company_name}. You’ll be shown first.`, res, job);
  });
}

function verificationBanner(v) {
  if (!v || !v.required || v.status === 'verified') return '';
  const text = {
    none: '<b>Verify your CGPA to start applying.</b> Upload your latest marksheet; the placement cell checks it, usually within a day.',
    pending: '<b>The placement cell is checking your marksheet.</b> Drives will appear here as soon as it’s verified.',
    rejected: `<b>Your marksheet wasn’t accepted.</b> ${esc(v.note || '')} Upload a clearer copy from your profile.`,
  }[v.status];
  return `<div class="banner tone-${v.status === 'rejected' ? 'skip' : 'super'}">${icon('badge')}<div class="grow small">${text}</div>
    ${v.status !== 'pending' ? '<a class="btn btn-sm" href="#profile">Upload marksheet</a>' : ''}</div>`;
}

async function openSuperApply(job, superLeft, done) {
  if (!job) return;
  if (superLeft <= 0) { toast('No Super Applies left this week.'); return; }
  const { letter } = await api('GET', `/api/cover-letter/${job.id}`);
  const box = openModal(`
    <h2>Super Apply to ${esc(job.company_name)}</h2>
    <p class="muted">Edit your cover letter. Super applications are shown to the recruiter first. You have ${superLeft} left this week.</p>
    <form class="stack" style="margin-top:14px">
      <label class="field"><span class="spread">Cover letter for ${esc(job.title)}<button type="button" class="btn btn-sm btn-ghost" data-ai hidden>${icon('wand')} Write with AI</button></span><textarea name="cover_letter" rows="12">${esc(letter)}</textarea></label>
      <div class="error-text" role="alert"></div>
      <div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">${icon('star')} Super Apply</button></div>
    </form>`);
  bindAiButton($('[data-ai]', box), $('textarea', box), job.id);
  handleForm($('form', box), async (v) => {
    const res = await api('POST', '/api/swipes', { job_id: job.id, direction: 'super', cover_letter: v.cover_letter });
    closeModal();
    await done(res, job);
  });
}

// "Write with AI" fills a textarea with a personal letter (shown only when AI is available).
async function bindAiButton(btn, textarea, jobId) {
  if (!btn || !(await aiAvailable())) return;
  btn.hidden = false;
  btn.onclick = async () => {
    const before = textarea.value;
    btn.disabled = true;
    btn.innerHTML = `${icon('wand')} Writing…`;
    textarea.setAttribute('aria-busy', 'true');
    try {
      textarea.value = await writeLetterWithAI(jobId, (text) => { textarea.value = text; });
      toast('Draft written. Read it and edit anything that isn’t right.');
    } catch (ex) {
      textarea.value = before;
      toast(ex.message);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon('wand')} Rewrite with AI`;
      textarea.removeAttribute('aria-busy');
    }
  };
}

// ---------- Saved jobs ----------

async function renderSaved(page) {
  const { jobs } = await api('GET', '/api/saved');
  page.innerHTML = `<div class="page-head"><div><h1>Saved</h1><p>Drives you swiped up on. Apply before the deadline.</p></div></div>
    ${jobs.length ? `<div class="list">${jobs.map((j) => {
    const left = timeLeft(j.deadline);
    return `<div class="list-row">${companyMark(j.company_name, j.company_color)}
      <div class="grow"><b>${esc(j.title)}</b><div class="faint">${esc(j.company_name)} · ${j.match.score}% match · <span class="${left.urgent ? 'urgent' : ''}">${esc(left.text)}</span></div>
        ${j.eligibility.eligible ? '' : `<div class="small" style="color:var(--skip);margin-top:4px">${esc(j.eligibility.reasons[0])}</div>`}</div>
      <div class="row"><button class="btn btn-sm btn-ghost" data-remove="${j.id}">Remove</button>
        ${j.eligibility.eligible ? `<button class="btn btn-sm btn-apply" data-apply="${j.id}">Apply</button>` : ''}</div></div>`;
  }).join('')}</div>`
    : emptyHtml('Nothing saved yet', 'Swipe up on a card in Discover to keep it here for later.', '<a class="btn" href="#discover">Go to Discover</a>')}`;
  $$('[data-apply]', page).forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try { await api('POST', '/api/swipes', { job_id: Number(b.dataset.apply), direction: 'right' }); toast('Applied. CV and cover letter sent.'); renderSaved(page); } catch (ex) { toast(ex.message); b.disabled = false; }
    };
  });
  $$('[data-remove]', page).forEach((b) => {
    b.onclick = async () => { await api('DELETE', `/api/saved/${b.dataset.remove}`); renderSaved(page); };
  });
}

// ---------- Tracker (FR-16) ----------

async function renderTracker(page) {
  const { applications } = await api('GET', '/api/applications');
  const cols = [...STAGES.map((s) => ({ key: s, label: STATUS[s].label, items: applications.filter((a) => a.status === s) })),
    { key: 'closed', label: 'Closed', items: applications.filter((a) => ['rejected', 'withdrawn'].includes(a.status)) }];
  const active = applications.filter((a) => !['rejected', 'withdrawn'].includes(a.status)).length;
  const upcoming = applications.filter((a) => ['oa', 'interview'].includes(a.status))
    .map((a) => ({ a, ev: calendarEvent(a) })).filter((x) => x.ev && x.ev.end > new Date())
    .sort((x, y) => x.ev.start - y.ev.start);
  page.innerHTML = `<div class="page-head"><div><h1>Tracker</h1><p>${active} active application${active === 1 ? '' : 's'}. Cards move to the next stage as recruiters move you forward.</p></div></div>
    ${upcoming.length ? `<section class="panel" style="margin-bottom:16px"><h3>Coming up</h3>
      ${upcoming.map(({ a, ev }) => `<div class="check-row" style="align-items:center">${companyMark(a.company_name, a.company_color)}
        <div class="grow"><b class="small">${esc(ev.title)}</b><div class="faint">${fmtDate(ev.start.toISOString(), true)} · reminder a day before</div></div>
        <div class="row" style="gap:6px"><a class="btn btn-sm btn-ghost" href="${esc(googleCalendarUrl(ev))}" target="_blank" rel="noopener">${icon('calendar')} Google</a>
          <button class="btn btn-sm" data-ics="${a.id}">${icon('download')} .ics</button></div></div>`).join('')}</section>` : ''}
    ${applications.length ? `<div class="board">${cols.map((c) => `
      <section class="column ${c.items.length ? '' : 'is-empty'}" aria-label="${esc(c.label)}"><h3>${esc(c.label)} <span class="n">${c.items.length}</span></h3>
        ${c.items.map((a) => `<div class="tcard">
          <div class="row" style="margin:0;align-items:flex-start">${companyMark(a.company_name, a.company_color)}
            <div class="grow"><h4>${esc(a.title)}</h4><div class="faint">${esc(a.company_name)}</div></div></div>
          ${c.key === 'closed' ? `<div class="row">${statusBadge(a.status)}</div>` : stageProgress(a.status)}
          <p class="small ${a.overdue ? 'urgent' : 'muted'}" style="margin-top:8px">${esc(nextStepText(a))}</p>
          <div class="row" style="justify-content:space-between">
            <span class="faint">Applied ${fmtDate(a.applied_at)}${a.is_super ? ' · <span class="badge tone-super">Super</span>' : ''}</span>
            ${a.recruiter_decision === 'shortlist' && a.status !== 'withdrawn' ? `<a class="btn btn-sm btn-ghost" href="#chat-${a.thread}">${icon('chat')} Chat</a>` : ''}
          </div></div>`).join('') || '<p class="faint" style="padding:4px">Nothing here</p>'}
      </section>`).join('')}</div>`
    : emptyHtml('No applications yet', 'Swipe right on a drive in Discover and it shows up here.', '<a class="btn btn-primary" href="#discover">Discover drives</a>')}`;
  $$('[data-ics]', page).forEach((b) => {
    b.onclick = () => {
      const a = applications.find((x) => x.id === Number(b.dataset.ics));
      const ev = calendarEvent(a);
      saveFile(`${a.company_name}-${a.status === 'oa' ? 'online-test' : 'interview'}.ics`.replace(/\s+/g, '-').toLowerCase(),
        new Blob([icsFile(ev)], { type: 'text/calendar' }));
    };
  });
}

// ---------- Offers (FR-17, FR-18, UC-04) ----------

async function renderOffers(page) {
  const [{ offers, policy }, { applications }] = await Promise.all([api('GET', '/api/offers'), api('GET', '/api/applications')]);
  const pending = offers.filter((o) => o.status === 'pending');
  const best = pending.length > 1 ? pending.reduce((a, b) => (yearlyValue(b) > yearlyValue(a) ? b : a)) : null;
  const activeApps = applications.filter((a) => ['applied', 'shortlisted', 'oa', 'interview'].includes(a.status) && a.type !== 'gig').length;

  page.innerHTML = `<div class="page-head"><div><h1>Offers</h1>
      <p>${pending.length > 1 ? 'Compare your offers side by side before you accept one.' : 'Your offers appear here once a recruiter sends one.'}</p></div></div>
    ${policy && pending.length ? `<div class="banner tone-maroon">${icon('info')}<div class="small"><b>One-offer policy is on.</b> Accepting an offer declines your other offers and withdraws your ${activeApps} active application${activeApps === 1 ? '' : 's'}. Campus gigs are not affected.</div></div>` : ''}
    ${offers.length ? `<div class="offer-grid">${offers.map((o) => `
      <article class="offer ${o === best ? 'best' : ''} ${o.status === 'declined' ? 'dim' : ''}">
        <div class="card-band" style="background:${esc(o.company_color)}"><span class="letter">${esc(o.company_name[0])}</span>
          <div class="co">${esc(o.company_name)}</div></div>
        <div style="padding:16px 18px">
          <div class="spread"><b>${esc(o.title)}</b>${o.status === 'pending' ? (o === best ? '<span class="badge tone-apply">Highest value</span>' : '') : `<span class="badge tone-${o.status === 'accepted' ? 'apply' : 'neutral'}">${o.status === 'accepted' ? 'Accepted' : 'Declined'}</span>`}</div>
          <div class="offer-amount" style="margin-top:10px">${esc(money(o.amount, o.unit))}</div>
          <dl>
            <dt>Joining bonus</dt><dd>${o.joining_bonus ? `₹${Number(o.joining_bonus).toLocaleString('en-IN')}` : 'None'}</dd>
            <dt>Location</dt><dd>${esc(o.location || o.job_location || '—')}</dd>
            <dt>Start date</dt><dd>${o.start_date ? fmtDate(o.start_date) : '—'}</dd>
            <dt>PPO</dt><dd>${o.ppo ? 'Yes' : 'No'}</dd>
            <dt>First-year value</dt><dd>₹${yearlyValue(o).toLocaleString('en-IN')}</dd>
          </dl>
        </div>
        ${o.status === 'pending' ? `<div class="actions"><button class="btn btn-danger btn-sm" data-decline="${o.id}">Decline</button>
          <button class="btn btn-apply btn-sm grow" data-accept="${o.id}">Accept offer</button></div>` : ''}
      </article>`).join('')}</div>`
    : emptyHtml('No offers yet', 'Keep going. Offers from recruiters show up here and in your notifications.', '<a class="btn" href="#tracker">Open tracker</a>')}`;

  $$('[data-accept]', page).forEach((b) => {
    b.onclick = async () => {
      const o = offers.find((x) => x.id === Number(b.dataset.accept));
      const others = pending.length - 1;
      const ok = await confirmDialog({
        title: `Accept ${o.company_name}’s offer?`,
        text: `You’ll join as <b>${esc(o.title)}</b> at ${esc(money(o.amount, o.unit))}.`
          + (o.type !== 'gig' && (others || (policy && activeApps)) ? `<br><br>This also ${[others ? `declines ${others} other offer${others > 1 ? 's' : ''}` : '', policy && activeApps ? `withdraws ${activeApps} active application${activeApps > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ')}. You can’t undo this.` : ''),
        confirm: 'Accept offer',
      });
      if (!ok) return;
      try {
        const r = await api('POST', `/api/offers/${o.id}/accept`);
        toast(`Congratulations! Offer accepted.${r.withdrawn ? ` ${r.withdrawn} application${r.withdrawn > 1 ? 's' : ''} withdrawn.` : ''}`, { seconds: 5 });
        renderOffers(page);
      } catch (ex) { toast(ex.message); }
    };
  });
  $$('[data-decline]', page).forEach((b) => {
    b.onclick = async () => {
      const o = offers.find((x) => x.id === Number(b.dataset.decline));
      if (!(await confirmDialog({ title: `Decline ${o.company_name}’s offer?`, text: 'The recruiter will be told. You can’t undo this.', confirm: 'Decline offer', danger: true }))) return;
      try { await api('POST', `/api/offers/${o.id}/decline`); toast('Offer declined'); renderOffers(page); } catch (ex) { toast(ex.message); }
    };
  });
}

// ---------- Career help (M5) ----------

function atsHtml(ats) {
  const color = ats.score >= 75 ? 'var(--apply)' : ats.score >= 50 ? 'var(--super)' : 'var(--skip)';
  return `<div class="row" style="gap:20px;align-items:center;flex-wrap:wrap">
      <div class="ats-ring" style="--p:${ats.score};--ring-color:${color}"><div><b>${ats.score}</b><span class="faint">out of 100</span></div></div>
      <div class="grow" style="min-width:200px"><h3>${ats.score >= 75 ? 'Recruiter-ready' : ats.score >= 50 ? 'Almost there' : 'Needs work'}</h3>
        <p class="muted small" style="margin-top:4px">Applicant tracking systems scan for clear sections, contact details, strong verbs, numbers and the skills drives ask for. ${ats.words} words checked.</p></div>
    </div>
    <div style="margin-top:14px">${ats.checks.map((c) => `<div class="check-row">
      <span class="check-mark ${c.ok ? 'tone-apply' : 'tone-super'}">${icon(c.ok ? 'check' : 'info')}</span>
      <div class="grow"><div class="spread"><b class="small">${esc(c.label)}</b><span class="faint">${c.points}/${c.max}</span></div>
        ${c.tip ? `<p class="small muted" style="margin-top:2px">${esc(c.tip)}</p>` : ''}</div></div>`).join('')}</div>`;
}

async function renderCareer(page) {
  const [data, deck] = await Promise.all([api('GET', '/api/career'), api('GET', '/api/deck')]);
  page.innerHTML = `<div class="page-head"><div><h1>Career help</h1><p>A resume check and the skills that would open up more drives for you. Cover letters are written for you on every swipe.</p></div></div>
    <div class="two-col">
      <section class="panel">
        <h2>Resume check</h2>
        <div id="ats" style="margin-top:14px">${data.hasResume ? atsHtml(data.ats) : emptyHtml('Add your resume', 'Paste your resume text in your profile, or below, to get a score.')}</div>
        <details style="margin-top:16px"><summary class="small" style="cursor:pointer;font-weight:600">Check a different version</summary>
          <form class="stack" style="margin-top:10px"><textarea name="text" rows="8" placeholder="Paste resume text here"></textarea>
            <div class="error-text"></div><button class="btn" type="submit">Check this version</button></form></details>
      </section>
      <section class="panel">
        <h2>Skills to learn next</h2>
        <p class="faint" style="margin-top:4px">Based on drives you already qualify for by CGPA, branch and batch.</p>
        ${data.gap.length ? `<div style="margin-top:12px">${data.gap.map((g, i) => `<div class="check-row">
            <span class="check-mark tone-violet" style="font-weight:700;font-size:12px">${i + 1}</span>
            <div class="grow"><b>${esc(g.skill)}</b>
              <p class="small muted">Asked for in ${g.jobs} drive${g.jobs > 1 ? 's' : ''}${g.companies.length ? ` (${esc(g.companies.join(', '))})` : ''}.${g.unlocks ? ` Learning it lifts ${g.unlocks} to a 70%+ match.` : ''}</p></div></div>`).join('')}</div>`
    : emptyHtml('No gaps found', 'You already have every skill the open drives ask for.')}
        <div class="section-title" style="margin-top:18px"><h3>Most requested on campus</h3></div>
        <div class="row wrap" style="gap:6px">${data.demand.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>
      </section>
    </div>
    <section class="panel" style="margin-top:14px">
      <h2>Cover letter writer</h2>
      <p class="faint" style="margin-top:4px">Every right swipe sends a letter written from your profile. Preview it here, or write a more personal one${App.meta.ai || window.DemoBackend ? ' with AI' : ''} for a Super Apply.</p>
      ${deck.cards.length ? `<div class="row wrap" style="margin-top:12px"><select data-job style="max-width:420px">${deck.cards.map((c) => `<option value="${c.id}">${esc(c.title)} · ${esc(c.company_name)}</option>`).join('')}</select>
        <button class="btn btn-sm btn-ghost" data-ai hidden>${icon('wand')} Write with AI</button>
        <button class="btn btn-sm" data-copy>Copy</button></div>
        <textarea data-letter rows="12" style="margin-top:12px" aria-label="Cover letter"></textarea>`
    : `<p class="small muted" style="margin-top:10px">Drives you can apply to will appear here.</p>`}
    </section>`;
  const sel = $('[data-job]', page);
  if (sel) {
    const ta = $('[data-letter]', page);
    const load = async () => { ta.value = (await api('GET', `/api/cover-letter/${sel.value}`)).letter; };
    sel.onchange = load;
    await load();
    const aiBtn = $('[data-ai]', page);
    if (await aiAvailable()) {
      aiBtn.hidden = false;
      aiBtn.onclick = async () => {
        aiBtn.disabled = true; aiBtn.innerHTML = `${icon('wand')} Writing…`;
        const before = ta.value;
        try { ta.value = await writeLetterWithAI(sel.value, (t) => { ta.value = t; }); } catch (ex) { ta.value = before; toast(ex.message); }
        aiBtn.disabled = false; aiBtn.innerHTML = `${icon('wand')} Rewrite with AI`;
      };
    }
    $('[data-copy]', page).onclick = async () => {
      try { await navigator.clipboard.writeText(ta.value); toast('Copied'); } catch { ta.select(); toast('Press Ctrl+C to copy'); }
    };
  }
  handleForm($('details form', page), async (v) => {
    const { ats } = await api('POST', '/api/career/ats', v);
    $('#ats').innerHTML = atsHtml(ats);
    $('#ats').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

// ---------- Community (M6) ----------

async function renderCommunity(page, tab) {
  tab = tab || 'seniors';
  const tabs = [['seniors', 'Ask a senior'], ['vault', 'Interview vault'], ['team', 'Hackathon team-up'], ['requests', 'My requests']];
  page.innerHTML = `<div class="page-head"><div><h1>Community</h1><p>Referrals from seniors, real interview experiences, and teammates for the next hackathon.</p></div></div>
    <div class="tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${k === tab}" class="${k === tab ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
    <div id="tab-body">${loadingHtml()}</div>`;
  $$('[data-tab]', page).forEach((b) => { b.onclick = () => { history.replaceState(null, '', `#community-${b.dataset.tab}`); renderCommunity(page, b.dataset.tab); }; });
  const body = $('#tab-body');
  if (tab === 'seniors') await renderSeniorsTab(body);
  if (tab === 'vault') await renderVault(body);
  if (tab === 'team') await renderTeamUp(body);
  if (tab === 'requests') await renderMyRequests(body);
}

async function renderSeniorsTab(body, companyId = '') {
  const { seniors } = await api('GET', `/api/seniors${companyId ? `?company_id=${companyId}` : ''}`);
  const companies = App.meta.companies.filter((c) => c.type === 'company');
  body.innerHTML = `<div class="spread" style="margin-bottom:12px"><p class="muted small">Seniors who interned at a company can refer you or share tips.</p>
      <select style="width:auto" aria-label="Filter by company"><option value="">All companies</option>${companies.map((c) => `<option value="${c.id}" ${String(c.id) === String(companyId) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    ${seniors.length ? `<div class="list">${seniors.map((s) => `<div class="list-row">
      <div class="avatar" style="background:var(--violet)">${esc(initials(s.name))}</div>
      <div class="grow"><b>${esc(s.name)}</b> <span class="faint">${esc(s.branch)} · ${esc(s.batch)}${s.helped ? ` · referred ${s.helped}` : ''}</span>
        <p class="small muted">${esc(s.bio)}</p>
        <div class="row wrap" style="gap:6px;margin-top:6px">${s.interned_at.map((c) => `<span class="chip">${esc(c.name)}</span>`).join('')}</div></div>
      <button class="btn btn-sm" data-ask="${s.id}">Ask for referral</button></div>`).join('')}</div>`
    : emptyHtml('No seniors for this company yet', 'Try another company, or read interview experiences in the vault.')}`;
  $('select', body).onchange = (e) => renderSeniorsTab(body, e.target.value);
  $$('[data-ask]', body).forEach((b) => {
    b.onclick = () => {
      const s = seniors.find((x) => x.id === Number(b.dataset.ask));
      const box = openModal(`<h2>Ask ${esc(s.name)} for a referral</h2><p class="muted">Keep it short: who you are, which role, and why you’re a fit.</p>
        <form class="stack" style="margin-top:14px">
          <label class="field"><span>Company</span><select name="company_id">${s.interned_at.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
          <label class="field"><span>Message</span><textarea name="message" rows="5" placeholder="Hi ${esc(s.name.split(' ')[0])}, I’m in third year ${esc(App.me.profile.branch || '')} and applying for…"></textarea></label>
          <div class="error-text" role="alert"></div>
          <div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button type="submit" class="btn btn-primary">Send request</button></div>
        </form>`);
      handleForm($('form', box), async (v) => {
        await api('POST', '/api/referrals', { senior_id: s.id, company_id: Number(v.company_id), message: v.message });
        closeModal();
        toast(`Request sent to ${s.name}`);
      });
    };
  });
}

async function renderVault(body, companyId = '') {
  const { experiences } = await api('GET', `/api/experiences${companyId ? `?company_id=${companyId}` : ''}`);
  const companies = App.meta.companies;
  const verdict = { selected: ['apply', 'Selected'], rejected: ['skip', 'Not selected'], pending: ['neutral', 'Result pending'] };
  body.innerHTML = `<div class="spread" style="margin-bottom:12px">
      <select style="width:auto" aria-label="Filter by company"><option value="">All companies</option>${companies.map((c) => `<option value="${c.id}" ${String(c.id) === String(companyId) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <button class="btn btn-sm" data-share>${icon('plus')} Share yours</button></div>
    ${experiences.length ? experiences.map((e) => `<article class="panel">
      <div class="row" style="align-items:flex-start">${companyMark(e.company_name, e.company_color)}
        <div class="grow"><div class="spread"><h3>${esc(e.role)} · ${esc(e.company_name)}</h3><span class="badge tone-${verdict[e.verdict][0]}">${verdict[e.verdict][1]}</span></div>
          <div class="faint">${esc(e.year)} · by ${esc(e.author)}${e.author_role === 'senior' ? ' (senior)' : ''}</div></div></div>
      <ol class="round-list small">${e.rounds.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
      ${e.tips ? `<p class="small" style="margin-top:10px;padding:10px 12px;background:var(--paper);border-radius:8px"><b>Tip:</b> ${esc(e.tips)}</p>` : ''}
    </article>`).join('') : emptyHtml('No experiences for this company yet', 'Be the first to share how your interview went.')}`;
  $('select', body).onchange = (ev) => renderVault(body, ev.target.value);
  $('[data-share]', body).onclick = () => openShareExperience(() => renderVault(body, companyId));
}

function openShareExperience(after) {
  const box = openModal(`<h2>Share an interview experience</h2><p class="muted">Help juniors prepare. Describe each round on its own line.</p>
    <form class="form-grid" style="margin-top:14px">
      <label class="field full"><span>Company</span><select name="company_id">${App.meta.companies.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Role</span><input type="text" name="role" placeholder="SDE Intern"></label>
      <label class="field"><span>Year</span><input type="number" name="year" value="${new Date().getFullYear()}"></label>
      <label class="field full"><span>Rounds <span class="hint">(one per line)</span></span><textarea name="rounds" rows="4" placeholder="Online test: 2 DSA questions in 90 minutes"></textarea></label>
      <label class="field full"><span>Result</span><select name="verdict"><option value="selected">Selected</option><option value="rejected">Not selected</option><option value="pending">Result pending</option></select></label>
      <label class="field full"><span>Tips for juniors</span><textarea name="tips" rows="3"></textarea></label>
      <div class="error-text full" role="alert"></div>
      <div class="modal-actions full"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button type="submit" class="btn btn-primary">Share</button></div>
    </form>`);
  handleForm($('form', box), async (v) => {
    await api('POST', '/api/experiences', { ...v, company_id: Number(v.company_id), year: Number(v.year) });
    closeModal();
    toast('Thanks for sharing!');
    after();
  });
}

async function renderTeamUp(body) {
  const { cards } = await api('GET', '/api/team/deck');
  body.innerHTML = `<p class="muted small" style="margin-bottom:14px;text-align:center">Swipe right on classmates you’d team up with. If they swipe right on you too, a chat opens.</p>
    <div class="deck-wrap"><div class="deck" id="team-deck" style="height:400px"></div>
      <div class="deck-actions" id="team-actions"><button class="round skip" data-dir="left" aria-label="Pass">${icon('x')}</button>
        <button class="round apply" data-dir="right" aria-label="Team up">${icon('users')}</button></div></div>`;
  const deck = createDeck({
    root: $('#team-deck'),
    items: cards,
    allowUp: false,
    stamps: { right: 'TEAM UP', left: 'PASS' },
    renderCard: (s) => `<div class="card-band" style="background:var(--violet);height:96px"><span class="letter">${esc(s.name[0])}</span>
        <div class="co">${esc(s.branch)} · Batch of ${esc(s.batch)}</div></div>
      <div class="card-body"><h2 class="card-title">${esc(s.name)}</h2><p class="muted">${esc(s.bio || '')}</p>
        <div><div class="faint" style="margin-bottom:6px">Skills (highlighted ones are new to your team)</div>
          <div class="row wrap" style="gap:6px">${s.skills.map((k) => `<span class="chip ${s.complementary.includes(k) ? 'ok' : ''}">${esc(k)}</span>`).join('')}</div></div>
        ${s.projects ? `<p class="small"><b>Built:</b> ${esc(s.projects.split('\n')[0])}</p>` : ''}</div>`,
    onSwipe: async (dir, s) => {
      const r = await api('POST', '/api/team/swipes', { target_id: s.id, direction: dir });
      if (r.match) {
        openModal(`<div class="match-hero"><div class="pair"><span class="avatar" style="background:var(--maroon)">${esc(initials(App.me.user.name))}</span><span class="avatar" style="background:var(--violet)">${esc(initials(r.name))}</span></div>
          <h2>Team match!</h2><p class="muted">You and ${esc(r.name)} both want to team up.</p>
          <div class="modal-actions" style="justify-content:center"><button class="btn" onclick="closeModal()">Keep swiping</button><a class="btn btn-primary" href="#chat-${r.thread}" onclick="closeModal()">Open chat</a></div></div>`);
      }
    },
    onEmpty: () => { $('#team-actions').hidden = true; $('#team-deck').style.height = 'auto'; $('#team-deck').innerHTML = emptyHtml('That’s everyone for now', 'New classmates appear here as they join.'); },
  });
  App.cleanup = () => deck.destroy();
  $$('[data-dir]', body).forEach((b) => { b.onclick = () => deck.swipe(b.dataset.dir); });
}

async function renderMyRequests(body) {
  const { referrals } = await api('GET', '/api/referrals');
  const tone = { pending: 'neutral', accepted: 'apply', declined: 'skip' };
  body.innerHTML = referrals.length ? `<div class="list">${referrals.map((r) => `<div class="list-row" style="align-items:flex-start">
      ${companyMark(r.company_name, r.company_color)}
      <div class="grow"><div class="spread"><b>${esc(r.company_name)} · ${esc(r.senior_name)}</b><span class="badge tone-${tone[r.status]}">${esc(r.status[0].toUpperCase() + r.status.slice(1))}</span></div>
        <p class="small muted" style="margin-top:4px">${esc(r.message)}</p>
        ${r.reply ? `<p class="small" style="margin-top:8px;padding:10px 12px;background:var(--paper);border-radius:8px"><b>${esc(r.senior_name)}:</b> ${esc(r.reply)}</p>` : ''}</div></div>`).join('')}</div>`
    : emptyHtml('No requests yet', 'Ask a senior who interned at your target company for a referral.');
}

// ---------- Profile (FR-03) — shared by students and seniors ----------

async function renderProfile(page) {
  const { profile, user } = App.me;
  const p = profile || {};
  const isSenior = user.role === 'senior';
  const companies = App.meta.companies.filter((c) => c.type === 'company');
  page.innerHTML = `<div class="page-head"><div><h1>Profile</h1>
      <p>${isSenior ? 'Juniors see your branch, bio and the companies you interned at.' : 'Recruiters see this during blind review, without your name or photo. Your CGPA and backlogs are verified by the placement cell.'}</p></div></div>
    <form class="panel form-grid">
      <label class="field"><span>Branch</span><select name="branch"><option value="">Choose</option>${App.meta.branches.map((b) => `<option ${p.branch === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
      <label class="field"><span>Graduating batch</span><select name="batch"><option value="">Choose</option>${[2024, 2025, 2026, ...App.meta.batches].filter((v, i, a) => a.indexOf(v) === i).map((b) => `<option ${Number(p.batch) === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
      <label class="field"><span>CGPA</span><input type="number" name="cgpa" step="0.01" min="0" max="10" value="${esc(p.cgpa ?? '')}"></label>
      <label class="field"><span>Active backlogs</span><input type="number" name="backlogs" min="0" step="1" value="${esc(p.backlogs ?? 0)}"></label>
      <label class="field"><span>Roll number <span class="hint">(optional)</span></span><input type="text" name="roll_no" value="${esc(p.roll_no || '')}"></label>
      <div class="field full"><span>Skills</span>${chipsInput('skills', p.skills || [])}</div>
      ${isSenior ? `<fieldset class="field full" style="border:0;padding:0;margin:0"><span>Companies you interned at</span><div class="toggle-group">${companies.map((c) => `<label><input type="checkbox" name="interned_at" data-multi value="${c.id}" ${(p.interned_at || []).map(Number).includes(c.id) ? 'checked' : ''}><span>${esc(c.name)}</span></label>`).join('')}</div></fieldset>` : ''}
      <label class="field full"><span>One-line bio</span><input type="text" name="bio" maxlength="300" value="${esc(p.bio || '')}" placeholder="Full-stack builder who loves clean UIs"></label>
      ${isSenior ? '' : `<label class="field full"><span>Projects <span class="hint">(one per line; the first one goes into your cover letters)</span></span><textarea name="projects" rows="3">${esc(p.projects || '')}</textarea></label>
      <label class="field full"><span>Resume text <span class="hint">(paste it here for the resume check)</span></span><textarea name="resume_text" rows="8">${esc(p.resume_text || '')}</textarea></label>`}
      <div class="error-text full" role="alert"></div>
      <div class="full row" style="justify-content:flex-end"><button type="submit" class="btn btn-primary">Save profile</button></div>
    </form>`;
  handleForm($('form', page), async (v) => {
    const wasComplete = App.me.profileComplete;
    App.me = await api('PUT', '/api/profile', { ...v, skills: readChips(v.skills), interned_at: (v.interned_at || []).map(Number) });
    toast('Profile saved');
    if (!wasComplete && App.me.profileComplete && !isSenior) go('discover');
    else if (!isSenior) renderDocuments($('#documents'));
  });
  if (!isSenior) {
    page.querySelector('form').insertAdjacentHTML('beforebegin', '<div id="documents" style="margin-bottom:14px"></div>');
    renderDocuments($('#documents'));
  }
}

// Resume PDF (text is read for the resume check) and marksheet (verified by the placement cell).
function renderDocuments(box) {
  const docs = App.me.documents || {};
  const p = App.me.profile || {};
  const status = p.verification_status || 'none';
  const vInfo = {
    none: ['neutral', 'Not verified', 'Upload your latest grade card. The placement cell checks your CGPA and backlogs against it.'],
    pending: ['super', 'Checking', 'The placement cell is checking it, usually within a day.'],
    verified: ['apply', 'Verified', 'Your CGPA and backlogs are verified. Changing them sends them for checking again.'],
    rejected: ['skip', 'Not accepted', p.verification_note || 'Upload a clearer copy.'],
  }[status];
  const fileRow = (kind, title, desc, accept, extra) => {
    const d = docs[kind];
    return `<div class="check-row" style="align-items:center">
      <span class="check-mark tone-${d ? 'apply' : 'neutral'}">${icon(d ? 'check' : 'doc')}</span>
      <div class="grow"><div class="row" style="gap:8px;margin:0"><b class="small">${title}</b>${extra || ''}</div>
        <p class="small muted">${d ? `${esc(d.file_name)} · ${(d.size / 1024).toFixed(0)} KB · uploaded ${fmtDate(d.uploaded_at)}` : desc}</p></div>
      <div class="row" style="gap:6px">${d ? `<button type="button" class="btn btn-sm btn-ghost" data-view="${kind}">View</button>` : ''}
        <label class="btn btn-sm">${icon('upload')} <span>${d ? 'Replace' : 'Upload'}</span><input type="file" accept="${accept}" data-upload="${kind}" class="sr-only"></label></div></div>`;
  };
  box.innerHTML = `<section class="panel"><h2>Documents</h2>
    ${fileRow('resume', 'Resume (PDF)', 'Upload a PDF. We read its text for the resume check, and recruiters can open it after a match.', 'application/pdf')}
    ${fileRow('marksheet', 'Marksheet', vInfo[2], 'application/pdf,image/jpeg,image/png', `<span class="badge tone-${vInfo[0]}">${vInfo[1]}</span>`)}
    ${docs.marksheet ? `<p class="small muted" style="padding-left:34px">${esc(vInfo[2])}</p>` : ''}
    <p class="faint" style="margin-top:6px">PDF, JPG or PNG up to 2 MB.</p></section>`;

  $$('[data-upload]', box).forEach((input) => {
    input.onchange = async () => {
      const file = input.files[0];
      if (!file) return;
      const kind = input.dataset.upload;
      if (file.size > 2 * 1024 * 1024) { toast('That file is over 2 MB. Compress it and try again.'); return; }
      const label = input.parentElement;
      label.querySelector('span').textContent = 'Uploading…';
      try {
        let text = '';
        if (kind === 'resume') {
          try { text = await pdfToText(file); } catch { text = ''; }
        }
        const r = await api('POST', `/api/documents/${kind}`, { file_name: file.name, mime: file.type, data: await fileToBase64(file), text });
        App.me = await api('GET', '/api/me');
        if (kind === 'resume') {
          toast(r.extracted ? 'Resume uploaded. Your resume check has been updated.' : 'Resume uploaded. We couldn’t read its text, so paste it below for the resume check.', { seconds: 5 });
          const ta = $('textarea[name=resume_text]');
          if (ta && r.extracted) ta.value = App.me.profile.resume_text;
        } else {
          toast('Marksheet uploaded. The placement cell will verify it soon.', { seconds: 5 });
        }
        renderDocuments(box);
      } catch (ex) {
        toast(ex.message);
        renderDocuments(box);
      }
    };
  });
  $$('[data-view]', box).forEach((b) => {
    b.onclick = async () => {
      const doc = await api('GET', `/api/documents/${b.dataset.view}`);
      openDocument(doc);
    };
  });
}

// Show an uploaded document: images inline, PDFs as a download.
function openDocument(doc) {
  if (doc.mime.startsWith('image/')) {
    openModal(`<h2>${esc(doc.file_name)}</h2><img class="doc-preview" alt="${esc(doc.file_name)}" src="data:${esc(doc.mime)};base64,${doc.data}" style="width:100%;margin-top:12px;border-radius:8px;border:1px solid var(--line)">`);
  } else {
    saveFile(doc.file_name, base64ToBlob(doc.data, doc.mime));
  }
}

registerPage('student', 'discover', renderDiscover);
registerPage('student', 'saved', renderSaved);
registerPage('student', 'tracker', renderTracker);
registerPage('student', 'offers', renderOffers);
registerPage('student', 'career', renderCareer);
registerPage('student', 'community', renderCommunity);
registerPage('student', 'profile', renderProfile);
