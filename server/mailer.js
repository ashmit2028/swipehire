// Sends the emails that the services put in the "emails" table.
// With SMTP settings it really sends them; without, it marks them "logged" (development mode)
// so they still show up in the placement cell's Email log.
//
//   SMTP_HOST=smtp.gmail.com SMTP_PORT=587 SMTP_USER=you@gmail.com SMTP_PASS=app-password
//   MAIL_FROM="SwipeHire TIET <you@gmail.com>"  APP_URL=https://your-app.onrender.com
const nodemailer = require('nodemailer');

function createMailer(env = process.env) {
  const configured = !!(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  const appUrl = (env.APP_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, '');
  const transport = configured
    ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT) || 587,
      secure: Number(env.SMTP_PORT) === 465,
      requireTLS: env.SWIPEHIRE_CLOUD === '1',
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    })
    : null;

  const fullLink = (link) => (link ? `${appUrl}/${link.startsWith('#') ? link : `#${link}`}` : appUrl);

  async function processQueue(db) {
    const queued = await db.all("SELECT * FROM emails WHERE status = 'queued' ORDER BY id LIMIT 20");
    for (const m of queued) {
      if (!transport) {
        await db.run("UPDATE emails SET status = 'logged' WHERE id = ?", [m.id]);
        continue;
      }
      try {
        const url = fullLink(m.link);
        await transport.sendMail({
          from: env.MAIL_FROM || env.SMTP_USER,
          to: m.to_email,
          subject: m.subject,
          text: `${m.body}\n\nOpen SwipeHire TIET: ${url}\n\nYou get this email because you have a SwipeHire TIET account.`,
          html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#17171c;max-width:520px">
            <p style="font-size:20px;font-weight:bold;margin:0 0 16px">Swipe<span style="color:#7b1c2b">Hire</span> TIET</p>
            ${m.body.split('\n').filter(Boolean).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}
            <p><a href="${url}" style="display:inline-block;background:#7b1c2b;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Open SwipeHire</a></p>
            <p style="color:#80838f;font-size:12px">You get this email because you have a SwipeHire TIET account.</p></div>`,
        });
        await db.run("UPDATE emails SET status = 'sent', sent_at = ? WHERE id = ?", [new Date().toISOString(), m.id]);
      } catch (err) {
        await db.run("UPDATE emails SET status = 'failed', error = ? WHERE id = ?", [String(err.message).slice(0, 400), m.id]);
      }
    }
  }

  return { configured, processQueue };
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

module.exports = { createMailer };
