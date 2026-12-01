// Browser-only backend for the live demo.
// It runs the SAME server code (server/core: routes, services, business rules) against an
// SQLite database compiled to JavaScript (sql.js), so the demo needs no server at all.
const initSqlJs = require('sql.js/dist/sql-asm-memory-growth.js');
const schema = require('../server/core/schema');
const { seed } = require('../server/core/seed');
const { matchRoute } = require('../server/core/routes');
const { runRoute } = require('../server/core/dispatch');
const { runReminders } = require('../server/core/services/m4-tracking');

const STORE_KEY = 'swipehire.demo.db.v2';

const clean = (params) => (Array.isArray(params) ? params : [params])
  .map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));

// Same tiny interface as server/db.js, implemented on sql.js
function wrap(raw) {
  const db = {
    kind: 'sqljs',
    serial: true,
    async get(sql, p = []) {
      const st = raw.prepare(sql);
      st.bind(clean(p));
      const row = st.step() ? st.getAsObject() : undefined;
      st.free();
      return row;
    },
    async all(sql, p = []) {
      const st = raw.prepare(sql);
      st.bind(clean(p));
      const rows = [];
      while (st.step()) rows.push(st.getAsObject());
      st.free();
      return rows;
    },
    async run(sql, p = []) {
      raw.run(sql, clean(p));
      const changes = raw.getRowsModified();
      const id = raw.exec('SELECT last_insert_rowid()')[0].values[0][0];
      return { id: Number(id), changes };
    },
    exec: async (sql) => raw.exec(sql),
    depth: 0,
    async tx(fn) {
      // nested transactions are folded into the outer one
      if (db.depth > 0) return fn(db);
      db.depth += 1;
      raw.exec('BEGIN');
      try {
        const r = await fn(db);
        raw.exec('COMMIT');
        return r;
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      } finally {
        db.depth -= 1;
      }
    },
  };
  return db;
}

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i += 1) out[i] = s.charCodeAt(i);
  return out;
}

let raw = null;
let db = null;

// sql.js prints a notice about its pure-JavaScript build; we use it on purpose (no WebAssembly needed).
const warn = console.warn;
console.warn = (...a) => { if (!String(a[0]).includes('asm.js build is deprecated')) warn(...a); };

const ready = initSqlJs().then(async (SQL) => {
  console.warn = warn;
  let saved = null;
  try { saved = localStorage.getItem(STORE_KEY); } catch { /* storage unavailable */ }
  try {
    raw = saved ? new SQL.Database(fromBase64(saved)) : new SQL.Database();
  } catch {
    raw = new SQL.Database();
  }
  raw.run('PRAGMA foreign_keys = ON');
  db = wrap(raw);
  await db.exec(schema);
  await migrate();
  await seed(db);
});

// Demo data saved by the first version of the demo is missing newer tables/columns: start fresh.
async function migrate() {
  const cols = raw.exec('PRAGMA table_info(settings)');
  const names = cols.length ? cols[0].values.map((r) => r[1]) : [];
  if (names.includes('key')) {
    raw.close();
    raw = new (await initSqlJs()).Database();
    db = wrap(raw);
    await db.exec(schema);
  }
}

function persist() {
  try { localStorage.setItem(STORE_KEY, toBase64(raw.export())); } catch { /* keep in memory only */ }
  raw.run('PRAGMA foreign_keys = ON'); // export() resets pragmas
}

async function request(method, url, body, token) {
  await ready;
  await new Promise((r) => setTimeout(r, 60)); // feel like a network call
  const found = matchRoute(method, url);
  if (!found) return { status: 404, data: { error: 'No such API endpoint.' } };
  const [uid, issued] = token && token.startsWith('demo.') ? token.slice(5).split('.').map(Number) : [null, null];
  const now = new Date();
  const result = await runRoute({
    db, route: found.route, params: found.params, query: found.query,
    body: body === undefined ? {} : JSON.parse(JSON.stringify(body)), userId: uid, issuedAt: issued || null, now,
    ctx: { devMode: true, ai: null }, // no mail server here; AI runs in the page (see helpers.js)
  });
  if (result.status === 200 && found.route.session) result.data.token = `demo.${result.data.user.id}.${now.getTime()}`;
  // The jobs a real server runs on timers: reminders, and "sending" email (logged only in the demo).
  await runReminders(db, now);
  await db.run("UPDATE emails SET status = 'logged' WHERE status = 'queued'");
  if (method !== 'GET' || found.route.session) persist();
  return { status: result.status, data: JSON.parse(JSON.stringify(result.data)) };
}

function reset() {
  try { localStorage.removeItem(STORE_KEY); localStorage.removeItem('swipehire.session'); } catch { /* ignore */ }
  location.hash = '';
  location.reload();
}

function barHtml() {
  return '<div class="demo-bar"><span>Live demo<span class="long">: the full app runs in your browser with sample data</span>. Password: demo1234</span>'
    + '<button type="button" onclick="DemoBackend.reset()">Reset demo data</button></div>';
}

window.DemoBackend = { ready, request, reset, barHtml };
