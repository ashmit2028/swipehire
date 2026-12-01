// helpers.js: small reusable functions for building screens.

// Escape text before putting it into HTML (prevents script injection).
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// Turn an HTML string into a DOM element.
function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function companyMark(name, color, size = '') {
  return `<div class="co-mark ${size}" style="background:${esc(color || '#4d505c')}">${esc(String(name || '?')[0])}</div>`;
}

function fmtDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  if (withTime) Object.assign(opts, { hour: 'numeric', minute: '2-digit' });
  return d.toLocaleString('en-IN', opts);
}

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// Feature 19: deadline countdown ("18h left", highlighted under a day)
function timeLeft(iso) {
  const ms = new Date(iso) - Date.now();
  if (ms <= 0) return { text: 'Closed', urgent: true };
  const h = ms / 3600000;
  if (h < 1) return { text: `${Math.max(1, Math.round(ms / 60000))}m left`, urgent: true };
  if (h < 24) return { text: `${Math.floor(h)}h left`, urgent: true };
  const d = Math.floor(h / 24);
  return { text: `${d} day${d > 1 ? 's' : ''} left`, urgent: false };
}

function money(amount, unit) {
  const n = Number(amount) || 0;
  if (unit === 'year') return n >= 100000 ? `₹${(n / 100000).toFixed(n % 100000 ? 1 : 0)} LPA` : `₹${n.toLocaleString('en-IN')} / yr`;
  return `₹${n.toLocaleString('en-IN')} / month`;
}

function yearlyValue(offer) {
  return (offer.unit === 'month' ? offer.amount * 12 : offer.amount) + (offer.joining_bonus || 0);
}

function loadingHtml() {
  return '<div class="loading"><div class="spinner" role="status" aria-label="Loading"></div></div>';
}

function emptyHtml(title, text, action = '') {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}

function statusBadge(status) {
  const s = STATUS[status] || { label: status, tone: 'neutral' };
  return `<span class="badge tone-${s.tone}">${esc(s.label)}</span>`;
}

// ----- Toast (small message at the bottom) -----
let toastTimer = null;
function toast(message, { action, onAction, seconds = 3.5, countdown = false } = {}) {
  const box = $('#toast');
  clearInterval(toastTimer);
  let left = Math.ceil(seconds);
  box.innerHTML = `<span>${esc(message)}</span>${countdown ? `<span class="timer">${left}s</span>` : ''}${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  box.classList.add('show');
  if (action) {
    box.querySelector('button').onclick = () => { hideToast(); onAction && onAction(); };
  }
  const started = Date.now();
  toastTimer = setInterval(() => {
    const remaining = seconds - (Date.now() - started) / 1000;
    if (countdown && box.querySelector('.timer')) {
      const n = Math.max(0, Math.ceil(remaining));
      if (n !== left) { left = n; box.querySelector('.timer').textContent = `${n}s`; }
    }
    if (remaining <= 0) hideToast();
  }, 200);
}
function hideToast() {
  clearInterval(toastTimer);
  $('#toast').classList.remove('show');
}

// ----- Modal (popup window) -----
let lastFocus = null;
function openModal(html, { onOpen } = {}) {
  const modal = $('#modal');
  const box = $('#modal-box');
  lastFocus = document.activeElement;
  box.innerHTML = `<button type="button" class="btn btn-ghost icon-btn modal-close" aria-label="Close" onclick="closeModal()">${icon('x')}</button>${html}`;
  box.style.position = 'relative';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  modal.classList.add('open');
  document.body.style.overflow = 'hidden';
  const first = box.querySelector('input, textarea, select, button:not(.modal-close)');
  if (first) setTimeout(() => first.focus(), 30);
  if (onOpen) onOpen(box);
  return box;
}
function closeModal() {
  $('#modal').classList.remove('open');
  $('#modal-box').innerHTML = '';
  document.body.style.overflow = '';
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#modal').classList.contains('open')) closeModal();
});

// A confirm dialog built into the page (browser confirm() is not used).
function confirmDialog({ title, text, confirm = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const box = openModal(`<h2>${esc(title)}</h2><p class="muted">${text}</p>
      <div class="modal-actions"><button class="btn" data-no>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirm)}</button></div>`);
    box.querySelector('[data-no]').onclick = () => { closeModal(); resolve(false); };
    box.querySelector('[data-yes]').onclick = () => { closeModal(); resolve(true); };
  });
}

// Read a <form> into a plain object.
function formValues(form) {
  const out = {};
  for (const elx of form.elements) {
    if (!elx.name) continue;
    if (elx.type === 'checkbox') {
      if (elx.dataset.multi !== undefined) { (out[elx.name] = out[elx.name] || []); if (elx.checked) out[elx.name].push(elx.value); } else out[elx.name] = elx.checked;
    } else if (elx.type === 'radio') {
      if (elx.checked) out[elx.name] = elx.value;
    } else out[elx.name] = elx.value;
  }
  return out;
}

// Run a form submit: disable the button, show errors under the form.
function handleForm(form, fn) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    const err = form.querySelector('.error-text');
    if (err) err.textContent = '';
    if (btn) btn.disabled = true;
    try {
      await fn(formValues(form));
    } catch (ex) {
      if (err) err.textContent = ex.message; else toast(ex.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

// Skills input: type and press Enter or comma to add a chip.
function chipsInput(name, values = [], placeholder = 'Type a skill and press Enter') {
  const id = `chips-${name}-${Math.random().toString(36).slice(2, 7)}`;
  setTimeout(() => {
    const root = document.getElementById(id);
    if (!root) return;
    const input = root.querySelector('input[type=text]');
    const hidden = root.querySelector('input[type=hidden]');
    let items = [...values];
    const render = () => {
      $$('.chip', root).forEach((c) => c.remove());
      items.forEach((v, i) => {
        const c = el(`<span class="chip">${esc(v)}<button type="button" aria-label="Remove ${esc(v)}">×</button></span>`);
        c.querySelector('button').onclick = () => { items.splice(i, 1); render(); };
        root.insertBefore(c, input);
      });
      hidden.value = JSON.stringify(items);
    };
    const add = (v) => {
      const s = v.trim().replace(/,$/, '');
      if (s && !items.some((x) => x.toLowerCase() === s.toLowerCase())) items.push(s);
      input.value = '';
      render();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(input.value); }
      if (e.key === 'Backspace' && !input.value && items.length) { items.pop(); render(); }
    });
    input.addEventListener('change', () => add(input.value));
    root.addEventListener('click', () => input.focus());
    render();
  });
  return `<div class="chips-input" id="${id}"><input type="text" list="skill-list" placeholder="${esc(placeholder)}" aria-label="Add skill">
    <input type="hidden" name="${esc(name)}"></div>
    <datalist id="skill-list">${SKILL_SUGGESTIONS.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>`;
}

function readChips(value) {
  try { return JSON.parse(value || '[]'); } catch { return []; }
}

// datetime-local value for a date some hours from now
function localInputValue(date) {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

// ---------- Version 2 helpers ----------

// Load a library from a CDN only when it's first needed (PDF reader, Excel writer).
const scriptCache = {};
function loadScript(src) {
  if (!scriptCache[src]) {
    scriptCache[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => { delete scriptCache[src]; reject(new Error('Couldn’t load a needed library. Check your internet connection.')); };
      document.head.appendChild(s);
    });
  }
  return scriptCache[src];
}

const LIBS = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
};

// The Claude page runtime (only inside the published demo): downloads + AI writing.
async function claudeCapability(name) {
  try {
    return window.claude && typeof window.claude.use === 'function' ? await window.claude.use(name) : null;
  } catch {
    return null;
  }
}

// Save a generated file (Excel, calendar invite, resume) to the user's device.
async function saveFile(filename, blob) {
  if (window.DemoBackend) {
    const downloads = await claudeCapability('downloads');
    if (downloads) {
      try { await downloads.save({ filename, data: blob }); return true; } catch (ex) { toast('The download was cancelled.'); return false; }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

function base64ToBlob(data, mime) {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('Couldn’t read that file.'));
    r.readAsDataURL(file);
  });
}

// Pull the text out of a PDF in the browser (pdf.js), for the resume check.
async function pdfToText(file) {
  await loadScript(LIBS.pdf);
  await loadScript(LIBS.pdfWorker); // runs the PDF reader on the page itself
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
  const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const parts = [];
  for (let i = 1; i <= Math.min(doc.numPages, 5); i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    let lastY = null;
    for (const item of content.items) {
      const y = item.transform ? item.transform[5] : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) { parts.push(line.trim()); line = ''; }
      line += `${item.str}${item.hasEOL ? '\n' : ' '}`;
      lastY = y;
    }
    parts.push(line.trim());
  }
  return parts.filter(Boolean).join('\n').replace(/[ \t]+/g, ' ').trim();
}

// Build and save an Excel workbook: sheets = [{ name, rows: [ {Column: value} ] }]
async function exportExcel(filename, sheets) {
  await loadScript(LIBS.xlsx);
  const wb = window.XLSX.utils.book_new();
  for (const sh of sheets) {
    const ws = window.XLSX.utils.json_to_sheet(sh.rows.length ? sh.rows : [{ Note: 'No rows' }]);
    const cols = Object.keys(sh.rows[0] || { Note: '' });
    ws['!cols'] = cols.map((c) => ({ wch: Math.min(40, Math.max(c.length, ...sh.rows.map((r) => String(r[c] ?? '').length)) + 2) }));
    window.XLSX.utils.book_append_sheet(wb, ws, sh.name.slice(0, 31));
  }
  const out = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const ok = await saveFile(filename, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  if (ok) toast(`Saved ${filename}`);
}

// ---------- AI cover letters ----------
// On the real server the server calls the AI; in the published demo the page asks Claude directly.
async function aiAvailable() {
  if (window.DemoBackend) return !!(await claudeCapability('sample'));
  return !!(App.meta && App.meta.ai);
}

async function writeLetterWithAI(jobId, onText) {
  if (window.DemoBackend) {
    const sample = await claudeCapability('sample');
    if (!sample) throw new Error('AI writing isn’t available here.');
    const { prompt } = await api('GET', `/api/cover-letter/${jobId}/prompt`);
    try {
      const res = await sample(prompt, { onText: ({ text }) => onText && onText(text), modelTier: 'quick' });
      return res.text.trim();
    } catch (ex) {
      throw new Error(ex && ex.code === 'rate_limited' ? 'Too many AI requests. Wait a minute and try again.' : 'AI writing didn’t work this time. Try again.');
    }
  }
  const { letter } = await api('POST', `/api/cover-letter/${jobId}/ai`);
  return letter;
}

// ---------- Calendar invites (interviews and online tests) ----------
function icsDate(d) {
  return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function calendarEvent(app) {
  const start = app.status === 'oa' ? app.oa_date : app.interview_date;
  if (!start) return null;
  const kind = app.status === 'oa' ? 'Online test' : 'Interview';
  return {
    title: `${kind}: ${app.title} at ${app.company_name}`,
    start: new Date(start),
    end: new Date(new Date(start).getTime() + (app.status === 'oa' ? 90 : 60) * 60000),
    details: `${kind} for ${app.title} (${app.company_name}). Track it on SwipeHire TIET.`,
    location: app.location || '',
  };
}

function icsFile(ev) {
  const esc = (t) => String(t).replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SwipeHire TIET//EN', 'BEGIN:VEVENT',
    `UID:${icsDate(ev.start)}-${Math.random().toString(36).slice(2)}@swipehire`, `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(ev.start)}`, `DTEND:${icsDate(ev.end)}`, `SUMMARY:${esc(ev.title)}`, `DESCRIPTION:${esc(ev.details)}`,
    ev.location ? `LOCATION:${esc(ev.location)}` : '', 'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(ev.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}

function googleCalendarUrl(ev) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: ev.title, dates: `${icsDate(ev.start)}/${icsDate(ev.end)}`, details: ev.details, location: ev.location });
  return `https://calendar.google.com/calendar/render?${q}`;
}

// ---------- Theme (light / dark / follow the device) ----------
const Theme = {
  key: 'swipehire.theme',
  get() { try { return localStorage.getItem(this.key) || 'auto'; } catch { return this._v || 'auto'; } },
  set(v) { this._v = v; try { localStorage.setItem(this.key, v); } catch { /* ignore */ } this.apply(); },
  apply() {
    const pref = this.get();
    const dark = pref === 'dark' || (pref === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.content = dark ? '#111115' : '#7b1c2b';
  },
  next() { return { auto: 'light', light: 'dark', dark: 'auto' }[this.get()]; },
  label() { return { auto: 'Theme: match device', light: 'Theme: light', dark: 'Theme: dark' }[this.get()]; },
};
Theme.apply();
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => Theme.apply());
