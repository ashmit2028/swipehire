// Security and authorization layer (Figure 1.1): runs a route after checking login and role.
const { HttpError } = require('./util');
const { publicUser } = require('./services/common');

// With SQLite there is one shared connection, so requests run one at a time.
// This keeps every transaction separate. (MySQL uses a connection pool instead.)
let queue = Promise.resolve();
function serialize(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

// ctx carries things that differ between the real server and the browser demo:
//   ai(prompt) -> text      (only when an AI key is configured)
//   devMode                 (no mail server: return verification/reset links directly)
async function runRoute({ db, route, params = {}, query = {}, body = {}, userId = null, issuedAt = null, now = new Date(), ctx = {} }) {
  const work = async () => {
    try {
      let user = null;
      if (route.roles) {
        const row = userId ? await db.get('SELECT * FROM users WHERE id = ?', [userId]) : null;
        if (!row) return { status: 401, data: { error: 'Please log in again.' } };
        // Tokens issued before a password reset stop working.
        if (issuedAt && row.password_changed_at && new Date(row.password_changed_at).getTime() > issuedAt + 1000) {
          return { status: 401, data: { error: 'Your password was changed. Please log in again.' } };
        }
        if (!route.roles.includes(row.role)) {
          return { status: 403, data: { error: 'This page is not available for your role.' } };
        }
        user = publicUser(row);
      }
      const data = await route.handler({ db, user, params, query, body: body || {}, now, ctx });
      return { status: 200, data };
    } catch (err) {
      if (err instanceof HttpError) return { status: err.status, data: { error: err.message } };
      console.error(err);
      return { status: 500, data: { error: 'Something went wrong on our side. Try again.' } };
    }
  };
  return db.serial && route.lock !== false ? serialize(work) : work();
}

module.exports = { runRoute };
