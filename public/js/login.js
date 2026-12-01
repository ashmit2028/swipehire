// login.js: landing page, log in, sign up (UC-01).

function renderLanding(mode = 'login') {
  $('#app').innerHTML = `
    ${window.DemoBackend ? window.DemoBackend.barHtml() : ''}
    <div class="landing">
      <section class="landing-art">
        <a class="wordmark" href="#"><span>Swipe<b>Hire</b></span><small>TIET</small></a>
        <h1>Placements, one swipe at a time.</h1>
        <p>Only the drives you’re eligible for. Swipe right and your CV and cover letter go out. Recruiters review you without your name, so skills come first.</p>
        <div class="mini-deck" aria-hidden="true">
          <div class="mini-card"></div>
          <div class="mini-card"></div>
          <div class="mini-card">
            <div class="stamp s-right">APPLY</div>
            <div class="row">${companyMark('K', '#2F5D8A')}<div><b>SDE Intern</b><div class="faint">Kestrel Cloud · Bengaluru</div></div></div>
            <div class="match" style="margin-top:16px"><span class="match-num" style="color:var(--apply);font-size:30px">86%</span><div class="match-bar"><i style="width:86%;background:var(--apply)"></i></div></div>
            <div class="row wrap" style="margin-top:12px;gap:6px"><span class="chip ok">Java</span><span class="chip ok">SQL</span><span class="chip miss">AWS</span></div>
          </div>
        </div>
        <div class="landing-facts">
          <div><b>1 swipe</b>to apply, no forms</div>
          <div><b>Blind</b>first review by recruiters</div>
          <div><b>10 s</b>to undo any swipe</div>
        </div>
      </section>
      <section class="auth" id="auth"></section>
    </div>
    <button class="btn btn-ghost icon-btn" data-theme-landing aria-label="${esc(Theme.label())}" title="${esc(Theme.label())}" style="position:absolute;top:${window.DemoBackend ? 44 : 12}px;right:12px">${icon('moon')}</button>`;
  $('[data-theme-landing]').onclick = (e) => { Theme.set(Theme.next()); e.currentTarget.title = Theme.label(); toast(Theme.label()); };
  renderAuth(mode);
}

function renderAuth(mode) {
  const box = $('#auth');
  if (mode === 'login') {
    box.innerHTML = `
      <h2>Log in</h2>
      <p class="muted">Students and seniors use their @thapar.edu email.</p>
      <form class="stack" style="margin-top:18px" novalidate>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" placeholder="name@thapar.edu" required></label>
        <label class="field"><span class="spread">Password <a href="#" data-mode="forgot" class="small" style="font-weight:500">Forgot password?</a></span><input type="password" name="password" autocomplete="current-password" required></label>
        <div class="error-text" role="alert"></div>
        <button class="btn btn-primary btn-block" type="submit">Log in</button>
      </form>
      <p class="small muted" style="margin-top:14px">New here? <a href="#" data-mode="register">Create an account</a></p>
      ${App.meta?.demoAccounts ? `<div class="divider">Try a demo account (password demo1234)</div>
      <div class="demo-accounts">${DEMO_ACCOUNTS.map((a) => `
        <button type="button" data-email="${esc(a.email)}"><span class="avatar" style="background:${a.color}">${esc(initials(a.name))}</span>
          <span class="grow"><b class="small">${esc(a.name)}</b><span class="faint" style="display:block">${esc(a.note)}</span></span></button>`).join('')}
      </div>` : ''}`;
    const form = $('form', box);
    handleForm(form, async (v) => signedIn(await api('POST', '/api/auth/login', v)));
    $$('[data-email]', box).forEach((b) => {
      b.onclick = async () => {
        b.disabled = true;
        try { signedIn(await api('POST', '/api/auth/login', { email: b.dataset.email, password: 'demo1234' })); } catch (ex) { toast(ex.message); b.disabled = false; }
      };
    });
  } else if (mode === 'forgot') {
    box.innerHTML = `
      <h2>Reset your password</h2>
      <p class="muted">Enter your account email. We’ll send a link that works for one hour.</p>
      <form class="stack" style="margin-top:18px" novalidate>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" required></label>
        <div class="error-text" role="alert"></div>
        <button class="btn btn-primary btn-block" type="submit">Send reset link</button>
      </form>
      <p class="small muted" style="margin-top:14px"><a href="#" data-mode="login">Back to log in</a></p>`;
    handleForm($('form', box), async (v) => {
      if (!v.email.includes('@')) throw new Error('Enter your email address.');
      const r = await api('POST', '/api/auth/forgot', v);
      if (r.devLink) showDevLink(r.devLink, 'Email isn’t set up on this server, so here is the reset link it would have sent.');
      else {
        box.querySelector('form').outerHTML = `<div class="banner tone-apply" style="margin-top:18px">${icon('mail')}<div class="small">If ${esc(v.email)} has an account, a reset link is on its way. Check your inbox and spam folder.</div></div>`;
      }
    });
  } else {
    box.innerHTML = `
      <h2>Create your account</h2>
      <p class="muted">Pick who you are. Students and seniors need a @thapar.edu email; recruiters need an email on their company’s own domain.</p>
      <form class="stack" style="margin-top:18px" novalidate>
        <div class="toggle-group" role="radiogroup" aria-label="I am a">
          <label><input type="radio" name="role" value="student" checked><span>Student</span></label>
          <label><input type="radio" name="role" value="senior"><span>Senior / alumni</span></label>
          <label><input type="radio" name="role" value="recruiter"><span>Recruiter</span></label>
        </div>
        <label class="field"><span>Full name</span><input type="text" name="name" autocomplete="name" required></label>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" placeholder="name@thapar.edu" required></label>
        <label class="field" data-company hidden><span>Company</span><input type="text" name="company" placeholder="Company name"><small class="muted">Use an email on this company’s domain, e.g. you@zestly.in for Zestly.</small></label>
        <label class="field"><span>Password <span class="hint">(at least 8 characters)</span></span><input type="password" name="password" autocomplete="new-password" required></label>
        <div class="error-text" role="alert"></div>
        <button class="btn btn-primary btn-block" type="submit">Create account</button>
      </form>
      <p class="small muted" style="margin-top:14px">Already registered? <a href="#" data-mode="login">Log in</a></p>`;
    const form = $('form', box);
    $$('input[name=role]', form).forEach((r) => {
      r.onchange = () => {
        const recruiter = form.role.value === 'recruiter';
        $('[data-company]', form).hidden = !recruiter;
        form.email.placeholder = recruiter ? 'you@company.com' : 'name@thapar.edu';
      };
    });
    handleForm(form, async (v) => {
      const res = await api('POST', '/api/auth/register', v);
      if (res.user.role !== 'recruiter') history.replaceState(null, '', '#profile');
      await signedIn(res);
      if (res.devLink) showDevLink(res.devLink, 'Email isn’t set up on this server, so here is the confirmation link we would have emailed you.');
    });
  }
  $$('[data-mode]', box).forEach((a) => { a.onclick = (e) => { e.preventDefault(); renderAuth(a.dataset.mode); }; });
}

async function signedIn({ token, user }) {
  Session.set({ token, user });
  await boot();
  if (user.role === 'recruiter' && !user.approved) toast('Account created. The placement cell will approve it shortly.', { seconds: 5 });
}

// Opened from the emailed link: #reset-<token>
function renderResetPassword(token) {
  renderLanding('login');
  const box = $('#auth');
  box.innerHTML = `
    <h2>Choose a new password</h2>
    <p class="muted">At least 8 characters. After this, you’ll be logged out everywhere else.</p>
    <form class="stack" style="margin-top:18px" novalidate>
      <label class="field"><span>New password</span><input type="password" name="password" autocomplete="new-password" required></label>
      <label class="field"><span>Type it again</span><input type="password" name="again" autocomplete="new-password" required></label>
      <div class="error-text" role="alert"></div>
      <button class="btn btn-primary btn-block" type="submit">Save new password</button>
    </form>`;
  handleForm($('form', box), async (v) => {
    if (v.password !== v.again) throw new Error('The two passwords don’t match.');
    await api('POST', '/api/auth/reset', { token, password: v.password });
    Session.clear();
    history.replaceState(null, '', location.pathname + location.search);
    renderLanding('login');
    toast('Password changed. Log in with your new password.', { seconds: 5 });
  });
}

// Opened from the emailed link: #verify-<token>
async function confirmEmail(token) {
  history.replaceState(null, '', location.pathname + location.search);
  try {
    await api('POST', '/api/auth/verify', { token });
    toast('Email confirmed. You’re all set.', { seconds: 4 });
  } catch (ex) {
    toast(ex.message, { seconds: 6 });
  }
}
