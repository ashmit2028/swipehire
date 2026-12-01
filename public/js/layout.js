// layout.js: the app frame (sidebar, top bar, bottom tabs), notifications, and the page router.

const App = { me: null, meta: null, pages: {}, cleanup: null };

// Each role file registers its pages: registerPage('student', 'discover', renderFn)
function registerPage(role, key, render) {
  (App.pages[role] = App.pages[role] || {})[key] = render;
}

function currentRoute() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, ''));
  const i = raw.indexOf('-');
  return i === -1 ? { key: raw, arg: '' } : { key: raw.slice(0, i), arg: raw.slice(i + 1) };
}

function go(key) {
  if (location.hash === `#${key}`) renderRoute(); else location.hash = key;
}

function renderShell() {
  const { user } = App.me;
  const nav = NAV[user.role];
  const tabs = nav.filter((n) => !n.desktopOnly).slice(0, 5);
  const extra = nav.filter((n) => n.desktopOnly);
  const subtitle = App.me.company ? App.me.company.name : ROLE_LABEL[user.role];
  const navLink = (n) => `<a href="#${n.key}" data-key="${n.key}">${icon(n.icon)}<span>${esc(n.label)}</span></a>`;

  $('#app').innerHTML = `
    ${window.DemoBackend ? window.DemoBackend.barHtml() : ''}
    <div class="shell">
      <aside class="sidebar" aria-label="Main menu">
        <a class="wordmark" href="#"><span>Swipe<b>Hire</b></span><small>TIET</small></a>
        <nav>${nav.map(navLink).join('')}
          <a href="#notifications" data-key="notifications">${icon('bell')}<span>Notifications</span><span class="count" data-unread hidden></span></a>
        </nav>
        <div class="me row" style="position:relative">
          <div class="avatar">${esc(initials(user.name))}</div>
          <div class="grow"><div style="font-weight:600" class="small">${esc(user.name)}</div><div class="faint">${esc(subtitle)}</div></div>
          <button class="btn btn-ghost icon-btn" title="${esc(Theme.label())}" aria-label="${esc(Theme.label())}" data-theme-toggle>${icon('moon')}</button>
          <button class="btn btn-ghost icon-btn" title="Log out" aria-label="Log out" data-logout>${icon('logout')}</button>
        </div>
      </aside>
      <div class="content">
        <header class="topbar">
          <a class="wordmark" href="#"><span>Swipe<b>Hire</b></span><small>TIET</small></a>
          <div class="row" style="gap:2px; position:relative">
            <a class="btn btn-ghost icon-btn" href="#notifications" aria-label="Notifications">${icon('bell')}<span class="count" data-unread hidden></span></a>
            <button class="btn btn-ghost icon-btn" aria-label="Menu" data-menu><span class="avatar" style="width:30px;height:30px;font-size:11px">${esc(initials(user.name))}</span></button>
          </div>
        </header>
        <div id="global-banner"></div>
        <main class="main" id="page" tabindex="-1"></main>
      </div>
      <nav class="tabbar" aria-label="Main menu">${tabs.map(navLink).join('')}</nav>
    </div>`;

  $$('[data-logout]').forEach((b) => { b.onclick = logout; });
  $$('[data-theme-toggle]').forEach((b) => {
    b.onclick = () => { Theme.set(Theme.next()); b.title = Theme.label(); b.setAttribute('aria-label', Theme.label()); toast(Theme.label()); };
  });
  $('[data-menu]').onclick = (e) => {
    e.stopPropagation();
    const holder = e.currentTarget.parentElement;
    const existing = $('.popover', holder);
    if (existing) { existing.remove(); return; }
    const pop = el(`<div class="popover" role="menu">
      <div class="notif"><b>${esc(user.name)}</b><div class="faint">${esc(user.email)}</div></div>
      ${extra.map((n) => `<a class="notif row" href="#${n.key}" role="menuitem">${icon(n.icon)} ${esc(n.label)}</a>`).join('')}
      <a class="notif row" href="#" role="menuitem" data-theme-item>${icon('moon')} ${esc(Theme.label())}</a>
      ${Install.available() ? `<a class="notif row" href="#" role="menuitem" data-install>${icon('phone')} Install the app</a>` : ''}
      <a class="notif row" href="#" role="menuitem" data-out>${icon('logout')} Log out</a></div>`);
    holder.appendChild(pop);
    pop.querySelector('[data-out]').onclick = (ev) => { ev.preventDefault(); logout(); };
    pop.querySelector('[data-theme-item]').onclick = (ev) => { ev.preventDefault(); Theme.set(Theme.next()); toast(Theme.label()); };
    const inst = pop.querySelector('[data-install]');
    if (inst) inst.onclick = (ev) => { ev.preventDefault(); Install.prompt(); };
    setTimeout(() => document.addEventListener('click', () => pop.remove(), { once: true }));
  };
  updateUnread(App.me.unread);
  renderGlobalBanner();
}

// Reminder to confirm the email address (shown on every page until done).
function renderGlobalBanner() {
  const slot = $('#global-banner');
  if (!slot) return;
  const u = App.me.user;
  if (u.email_verified) { slot.innerHTML = ''; return; }
  slot.innerHTML = `<div class="banner tone-super" style="margin:12px 16px 0;border-radius:12px">${icon('mail')}
    <div class="grow small"><b>Confirm your email.</b> We sent a link to ${esc(u.email)}. ${u.role === 'student' ? 'You can apply once it’s confirmed.' : ''}</div>
    <button class="btn btn-sm" data-resend>Send again</button></div>`;
  $('[data-resend]', slot).onclick = async (e) => {
    e.target.disabled = true;
    try {
      const r = await api('POST', '/api/auth/resend');
      if (r.devLink) showDevLink(r.devLink, 'Email isn’t set up on this server, so here is your confirmation link.');
      else toast('Sent. Check your inbox.');
    } catch (ex) { toast(ex.message); e.target.disabled = false; }
  };
}

// Without a mail server (development / demo) the server returns the emailed link so it can be used directly.
function showDevLink(link, text) {
  openModal(`<h2>Check your email</h2><p class="muted">${esc(text)}</p>
    <div class="banner tone-neutral" style="margin-top:14px">${icon('mail')}<div class="small">In the real app this link arrives by email.</div></div>
    <div class="modal-actions"><button class="btn" onclick="closeModal()">Close</button><a class="btn btn-primary" href="${esc(link)}" onclick="closeModal()">Open the link</a></div>`);
}

// "Install the app" (PWA) — offered when the browser supports it.
const Install = {
  event: null,
  available() { return !!this.event; },
  async prompt() {
    if (!this.event) return;
    this.event.prompt();
    const { outcome } = await this.event.userChoice;
    this.event = null;
    if (outcome === 'accepted') toast('Installed. Open SwipeHire from your home screen.');
  },
};
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); Install.event = e; });

function updateUnread(n) {
  $$('[data-unread]').forEach((b) => { b.hidden = !n; b.textContent = n > 9 ? '9+' : n; });
}

async function refreshMe() {
  try {
    App.me = await api('GET', '/api/me');
    updateUnread(App.me.unread);
  } catch { /* handled by api() */ }
}

async function renderRoute() {
  if (!App.me) return;
  if (App.cleanup) { App.cleanup(); App.cleanup = null; }
  const role = App.me.user.role;
  const pages = App.pages[role];
  let { key, arg } = currentRoute();
  if (key === 'notifications') {
    // shared page
  } else if (!pages[key]) {
    key = NAV[role][0].key;
    arg = '';
    history.replaceState(null, '', `#${key}`);
  }
  $$('.sidebar nav a, .tabbar a').forEach((a) => a.classList.toggle('active', a.dataset.key === key));
  const page = $('#page');
  page.innerHTML = loadingHtml();
  window.scrollTo(0, 0);
  try {
    if (key === 'notifications') await renderNotifications(page);
    else await pages[key](page, arg);
  } catch (ex) {
    page.innerHTML = emptyHtml('This page didn’t load', ex.message, '<button class="btn" onclick="renderRoute()">Try again</button>');
  }
  refreshMe();
}

async function renderNotifications(page) {
  const { notifications } = await api('GET', '/api/notifications');
  page.innerHTML = `<div class="page-head"><div><h1>Notifications</h1><p>Updates on your applications, matches and messages.</p></div></div>
    ${notifications.length ? `<div class="list">${notifications.map((n) => `
      <a class="notif ${n.is_read ? '' : 'unread'}" href="${esc(n.link || '#')}">${esc(n.text)}<div class="faint">${timeAgo(n.created_at)}</div></a>`).join('')}</div>`
    : emptyHtml('You’re all caught up', 'New matches, interview dates and offers will show up here.')}`;
  await api('POST', '/api/notifications/read');
  updateUnread(0);
}

function logout() {
  Session.clear();
  App.me = null;
  location.hash = '';
  boot();
}

window.addEventListener('hashchange', () => {
  if (/^#(verify|reset)-/.test(location.hash)) { boot(); return; }
  if (App.me) renderRoute();
});
