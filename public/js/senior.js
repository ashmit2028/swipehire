// senior.js: seniors answer referral requests (FR-22) and share interview experiences (FR-23).

async function renderRequests(page) {
  const { referrals } = await api('GET', '/api/referrals');
  const pending = referrals.filter((r) => r.status === 'pending');
  page.innerHTML = `<div class="page-head"><div><h1>Referral requests</h1>
      <p>${pending.length ? `${pending.length} student${pending.length > 1 ? 's are' : ' is'} waiting for your reply.` : 'Juniors who want a referral or advice will appear here.'}</p></div></div>
    ${referrals.length ? referrals.map((r) => `<article class="panel">
      <div class="row" style="align-items:flex-start"><div class="avatar">${esc(initials(r.student_name))}</div>
        <div class="grow"><div class="spread"><h3>${esc(r.student_name)}</h3>
          <span class="badge tone-${{ pending: 'super', accepted: 'apply', declined: 'neutral' }[r.status]}">${r.status === 'pending' ? 'Waiting for you' : r.status[0].toUpperCase() + r.status.slice(1)}</span></div>
          <div class="faint">${esc(r.branch)} · Batch of ${esc(r.batch)} · CGPA ${esc(r.cgpa)} · for <b>${esc(r.company_name)}</b></div>
          <p style="margin-top:10px">${esc(r.message)}</p>
          <div class="row wrap" style="gap:6px;margin-top:10px">${r.skills.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>
          ${r.reply ? `<p class="small" style="margin-top:12px;padding:10px 12px;background:var(--paper);border-radius:8px"><b>Your reply:</b> ${esc(r.reply)}</p>` : ''}
          ${r.status === 'pending' ? `<div class="row" style="margin-top:14px;justify-content:flex-end">
            <button class="btn btn-sm" data-respond="${r.id}" data-status="declined">Decline</button>
            <button class="btn btn-sm btn-primary" data-respond="${r.id}" data-status="accepted">Refer</button></div>` : ''}
        </div></div></article>`).join('')
    : `<div class="panel">${emptyHtml('No requests yet', 'Make sure your profile lists the companies you interned at so juniors can find you.', '<a class="btn" href="#profile">Edit profile</a>')}</div>`}`;

  $$('[data-respond]', page).forEach((b) => {
    b.onclick = () => {
      const r = referrals.find((x) => x.id === Number(b.dataset.respond));
      const accept = b.dataset.status === 'accepted';
      const box = openModal(`<h2>${accept ? `Refer ${esc(r.student_name)}` : `Decline ${esc(r.student_name)}’s request`}</h2>
        <p class="muted">${accept ? `Let them know what happens next at ${esc(r.company_name)}.` : 'A short, kind reason helps them improve.'}</p>
        <form class="stack" style="margin-top:14px"><label class="field"><span>Reply</span><textarea name="reply" rows="4">${accept ? `Happy to refer you to the ${esc(r.company_name)} team. ` : ''}</textarea></label>
          <div class="error-text"></div><div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button>
          <button class="btn ${accept ? 'btn-primary' : 'btn-danger'}" type="submit">${accept ? 'Send referral' : 'Decline'}</button></div></form>`);
      handleForm($('form', box), async (v) => {
        await api('POST', `/api/referrals/${r.id}/respond`, { status: b.dataset.status, reply: v.reply });
        closeModal(); toast(accept ? 'Referral sent' : 'Request declined'); renderRequests(page);
      });
    };
  });
}

async function renderSeniorVault(page) {
  page.innerHTML = `<div class="page-head"><div><h1>Interview vault</h1><p>Round-by-round experiences from seniors and students. Share yours to help juniors prepare.</p></div></div><div id="vault">${loadingHtml()}</div>`;
  await renderVault($('#vault'));
}

registerPage('senior', 'requests', renderRequests);
registerPage('senior', 'vault', renderSeniorVault);
registerPage('senior', 'profile', renderProfile);
