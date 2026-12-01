// chat.js: chat that opens after a match (recruiter + student) or a hackathon team match.

async function renderChat(page, threadKey) {
  const { threads } = await api('GET', '/api/threads');
  if (!threadKey && threads.length && window.matchMedia('(min-width: 900px)').matches) threadKey = threads[0].key;

  page.innerHTML = `
    <div class="page-head"><div><h1>Chats</h1><p>Chats open when both sides say yes: a recruiter shortlists you, or a classmate teams up with you.</p></div></div>
    <div class="chat-layout ${threadKey ? 'in-thread' : ''}">
      <div class="thread-list">${threads.length ? `<div class="list">${threads.map((t) => `
        <a class="list-row clickable" href="#chat-${t.key}" ${t.key === threadKey ? 'style="background:var(--maroon-tint)"' : ''}>
          <div class="avatar" style="background:${t.key.startsWith('team') ? 'var(--violet)' : 'var(--maroon)'}">${esc(initials(t.title))}</div>
          <div class="grow"><div class="spread"><b class="small">${esc(t.title)}</b><span class="faint">${t.last ? timeAgo(t.last.sent_at) : ''}</span></div>
            <div class="faint" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t.subtitle)}${t.last ? ` · ${esc(t.last.text)}` : ''}</div></div>
        </a>`).join('')}</div>`
    : emptyHtml('No chats yet', App.me.user.role === 'student'
      ? 'When a recruiter shortlists you, a chat opens here.'
      : 'Shortlist a candidate to start chatting with them.',
    `<a class="btn" href="#${App.me.user.role === 'student' ? 'discover' : 'candidates'}">${App.me.user.role === 'student' ? 'Discover jobs' : 'Review candidates'}</a>`)}
      </div>
      <section class="chat-box" id="chat-box" aria-live="polite"></section>
    </div>`;
  if (threadKey) await openThread(threadKey);
}

async function openThread(key) {
  const box = $('#chat-box');
  const { thread, messages } = await api('GET', `/api/threads/${encodeURIComponent(key)}/messages`);
  let lastId = messages.length ? messages[messages.length - 1].id : 0;
  const myId = App.me.user.id;
  const bubble = (m) => {
    if (!m.sender_id) return `<div class="bubble system">${esc(m.text)}</div>`;
    const mine = m.sender_id === myId;
    return `<div class="bubble ${mine ? 'me' : 'them'}">${!mine && thread.key.startsWith('app') && App.me.user.role === 'student' ? `<b class="small">${esc(m.sender_name)}</b><br>` : ''}${esc(m.text)}<time>${fmtDate(m.sent_at, true)}</time></div>`;
  };
  box.innerHTML = `
    <div class="chat-head">
      <a class="btn btn-ghost icon-btn" href="#chat" aria-label="Back to chats" style="${window.matchMedia('(min-width: 900px)').matches ? 'display:none' : ''}">${icon('arrowLeft')}</a>
      <div class="avatar">${esc(initials(thread.title))}</div>
      <div><b>${esc(thread.title)}</b><div class="faint">${esc(thread.subtitle)}</div></div>
    </div>
    <div class="messages" id="messages">${messages.map(bubble).join('')}</div>
    <form class="composer"><input type="text" name="text" placeholder="Write a message" autocomplete="off" aria-label="Message" maxlength="2000">
      <button class="btn btn-primary icon-btn" type="submit" aria-label="Send">${icon('send')}</button></form>`;
  const list = $('#messages');
  const scroll = () => { list.scrollTop = list.scrollHeight; };
  scroll();
  const append = (rows) => {
    for (const m of rows) { list.insertAdjacentHTML('beforeend', bubble(m)); lastId = Math.max(lastId, m.id); }
    if (rows.length) scroll();
  };
  const form = $('.composer', box);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = form.text.value.trim();
    if (!text) return;
    form.text.value = '';
    try {
      const { message } = await api('POST', `/api/threads/${encodeURIComponent(key)}/messages`, { text });
      append([message]);
    } catch (ex) { toast(ex.message); form.text.value = text; }
  });
  // Check for new messages every 4 seconds while the chat is open.
  const timer = setInterval(async () => {
    if (!box.isConnected) return clearInterval(timer);
    try {
      const res = await api('GET', `/api/threads/${encodeURIComponent(key)}/messages?after=${lastId}`);
      append(res.messages.filter((m) => m.id > lastId));
    } catch { /* ignore */ }
  }, 4000);
  App.cleanup = () => clearInterval(timer);
}

registerPage('student', 'chat', renderChat);
registerPage('recruiter', 'chat', renderChat);
