// SwipeHire TIET: Express server
// Serves the web app from /public and the REST API from /api.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { openDb } = require('./db');
const { routes } = require('./core/routes');
const { runRoute } = require('./core/dispatch');
const { runReminders } = require('./core/services/m4-tracking');
const { createMailer } = require('./mailer');
const { createAi } = require('./ai');

// Keep the login secret in a file so people stay logged in after a restart.
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(__dirname, '..', '.jwt-secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* first run */ }
  const secret = crypto.randomBytes(32).toString('hex');
  try { fs.writeFileSync(file, secret, { mode: 0o600 }); } catch { /* read-only disk: keep in memory */ }
  return secret;
}

async function createApp({ db, secret = loadSecret(), clock = () => new Date(), mailer = createMailer(), ai = createAi() } = {}) {
  db = db || await openDb();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // correct client IPs behind Render/Railway
  app.use(express.json({ limit: '4mb' }));

  // Security headers (NFR-01)
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
    next();
  });

  // Read the logged-in user from the "Authorization: Bearer <token>" header.
  const readToken = (req) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return {};
    try {
      const p = jwt.verify(token, secret);
      return { userId: p.sub, issuedAt: p.iat * 1000 };
    } catch {
      return {};
    }
  };

  const ctx = { ai, devMode: !mailer.configured };

  for (const route of routes) {
    app[route.method.toLowerCase()](route.path, async (req, res) => {
      const { userId, issuedAt } = readToken(req);
      const result = await runRoute({
        db, route, params: req.params, query: req.query, body: req.body, userId, issuedAt, now: clock(), ctx,
      });
      if (result.status === 200 && route.session) {
        result.data.token = jwt.sign({ sub: result.data.user.id, role: result.data.user.role }, secret, { expiresIn: '7d' });
      }
      res.status(result.status).json(result.data);
    });
  }
  app.use('/api', (req, res) => res.status(404).json({ error: 'No such API endpoint.' }));

  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));

  // Background jobs: send queued emails every 10 s, interview reminders every 5 min.
  const jobs = [
    setInterval(() => mailer.processQueue(db).catch((e) => console.error('mail:', e.message)), 10000),
    setInterval(() => runReminders(db, clock()).catch((e) => console.error('reminders:', e.message)), 5 * 60000),
  ];
  jobs.forEach((j) => j.unref());
  app.locals.db = db;
  app.locals.processEmails = () => mailer.processQueue(db);
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createApp().then((app) => {
    app.listen(port, () => {
      console.log(`SwipeHire TIET is running at http://localhost:${port}`);
      console.log(`Database: ${process.env.DATABASE_URL ? 'MySQL' : 'SQLite (swipehire.db)'} · Email: ${process.env.SMTP_HOST ? 'SMTP' : 'log only'} · AI letters: ${process.env.ANTHROPIC_API_KEY ? 'on' : 'off'}`);
      console.log('Demo accounts (password demo1234): riya.sharma@thapar.edu, kabir.singh@thapar.edu, priya@zestly.in, placement@thapar.edu, aditya.jain@thapar.edu');
    });
  }).catch((err) => {
    console.error('Could not start SwipeHire:', err.message);
    process.exit(1);
  });
}

module.exports = { createApp };
