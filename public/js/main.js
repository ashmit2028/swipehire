// main.js: starts the app. Shows the landing page, or the dashboard for whoever is logged in.

async function boot() {
  // Links from emails
  const hash = decodeURIComponent(location.hash.replace(/^#/, ''));
  if (hash.startsWith('verify-')) await confirmEmail(hash.slice(7));
  if (hash.startsWith('reset-')) { renderResetPassword(hash.slice(6)); return; }

  const session = Session.get();
  if (!session || !session.token) {
    App.me = null;
    App.meta = await api('GET', '/api/meta').catch(() => null);
    renderLanding();
    return;
  }
  $('#app').innerHTML = loadingHtml();
  try {
    [App.me, App.meta] = await Promise.all([api('GET', '/api/me'), api('GET', '/api/meta')]);
  } catch (ex) {
    if (ex.status !== 401) {
      $('#app').innerHTML = `<div class="main">${emptyHtml('We couldn’t load SwipeHire', ex.message, '<button class="btn" onclick="boot()">Try again</button>')}</div>`;
    }
    return;
  }
  renderShell();
  // New students and seniors start on their profile.
  if (['student', 'senior'].includes(App.me.user.role) && !App.me.profileComplete && !location.hash) {
    history.replaceState(null, '', '#profile');
  }
  await renderRoute();
}

if (window.DemoBackend) window.DemoBackend.ready.then(boot); else boot();

// Installable app: cache the app files so it opens fast and works offline (not in the demo page).
if ('serviceWorker' in navigator && !window.DemoBackend && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
