// REST API: every endpoint, who may call it, and which module handles it.
// The same table is used by the Express server and by the in-browser demo.
const m1 = require('./services/m1-auth-profile');
const m2 = require('./services/m2-drives');
const m3 = require('./services/m3-swipe-match');
const m4 = require('./services/m4-tracking');
const m5 = require('./services/m5-career');
const m6 = require('./services/m6-community');

const S = ['student'];
const R = ['recruiter'];
const A = ['admin'];
const ANY = ['student', 'recruiter', 'admin', 'senior'];

// [method, path, roles (null = public), handler, options]
const routes = [
  // M1 Authentication and Profile
  ['GET', '/api/meta', null, m1.meta],
  ['POST', '/api/auth/register', null, m1.register, { session: true }],
  ['POST', '/api/auth/login', null, m1.login, { session: true }],
  ['POST', '/api/auth/verify', null, m1.verifyEmail],
  ['POST', '/api/auth/forgot', null, m1.forgotPassword],
  ['POST', '/api/auth/reset', null, m1.resetPassword],
  ['POST', '/api/auth/resend', ANY, m1.resendVerification],
  ['GET', '/api/me', ANY, m1.me],
  ['PUT', '/api/profile', ['student', 'senior'], m1.updateProfile],
  ['POST', '/api/documents/:kind', ['student', 'senior'], m1.uploadDocument],
  ['GET', '/api/documents/:kind', ['student', 'senior'], m1.myDocument],

  // M2 Drive and Eligibility Management
  ['GET', '/api/jobs', ['recruiter', 'admin'], m2.listJobs],
  ['POST', '/api/jobs', ['recruiter', 'admin'], m2.createJob],
  ['PATCH', '/api/jobs/:id', ['recruiter', 'admin'], m2.updateJob],
  ['GET', '/api/admin/dashboard', A, m2.dashboard],
  ['GET', '/api/admin/recruiters', A, m2.listRecruiters],
  ['POST', '/api/admin/recruiters/:id/approve', A, m2.approveRecruiter],
  ['GET', '/api/admin/settings', A, m2.getAdminSettings],
  ['PUT', '/api/admin/settings', A, m2.updateSettings],
  ['GET', '/api/admin/jobs/:id/applicants', A, m2.jobApplicants],
  ['POST', '/api/admin/jobs/:id/publish', A, m2.publishShortlist],
  ['GET', '/api/admin/verifications', A, m2.verifications],
  ['GET', '/api/admin/verifications/:id/marksheet', A, m2.marksheet],
  ['POST', '/api/admin/verifications/:id', A, m2.decideVerification],
  ['GET', '/api/admin/audit', A, m2.auditLog],
  ['GET', '/api/admin/emails', A, m2.emailLog],
  ['GET', '/api/admin/report', A, m2.report],

  // M3 Swipe and Matching
  ['GET', '/api/deck', S, m3.deck],
  ['GET', '/api/cover-letter/:jobId', S, m3.previewLetter],
  ['GET', '/api/cover-letter/:jobId/prompt', S, m3.letterPrompt],
  ['POST', '/api/cover-letter/:jobId/ai', S, m3.aiLetter, { lock: false }],
  ['POST', '/api/swipes', S, m3.swipe],
  ['POST', '/api/swipes/:id/undo', S, m3.undo],
  ['GET', '/api/saved', S, m3.saved],
  ['DELETE', '/api/saved/:jobId', S, m3.unsave],
  ['GET', '/api/recruiter/deck', R, m3.recruiterDeck],
  ['POST', '/api/recruiter/applications/:id/decision', R, m3.decide],

  // M4 Application and Offer Tracking
  ['GET', '/api/applications', S, m4.myApplications],
  ['GET', '/api/offers', S, m4.myOffers],
  ['POST', '/api/offers/:id/accept', S, m4.acceptOffer],
  ['POST', '/api/offers/:id/decline', S, m4.declineOffer],
  ['GET', '/api/recruiter/pipeline', R, m4.pipeline],
  ['GET', '/api/recruiter/stats', R, m4.recruiterStats],
  ['POST', '/api/recruiter/applications/:id/stage', R, m4.moveStage],
  ['POST', '/api/recruiter/applications/:id/offer', R, m4.sendOffer],
  ['POST', '/api/recruiter/applications/:id/reject', R, m4.rejectLater],
  ['GET', '/api/recruiter/applications/:id/resume', R, m4.candidateResume],

  // M5 Career Assistant
  ['GET', '/api/career', S, m5.career],
  ['POST', '/api/career/ats', S, m5.checkResume],

  // M6 Community and Communication
  ['GET', '/api/seniors', S, m6.seniors],
  ['GET', '/api/referrals', ['student', 'senior'], m6.referrals],
  ['POST', '/api/referrals', S, m6.requestReferral],
  ['POST', '/api/referrals/:id/respond', ['senior'], m6.respondReferral],
  ['GET', '/api/experiences', ANY, m6.experiences],
  ['POST', '/api/experiences', ['student', 'senior'], m6.shareExperience],
  ['GET', '/api/team/deck', S, m6.teamDeck],
  ['POST', '/api/team/swipes', S, m6.teamSwipe],
  ['GET', '/api/threads', ['student', 'recruiter'], m6.threads],
  ['GET', '/api/threads/:key/messages', ['student', 'recruiter'], m6.messages],
  ['POST', '/api/threads/:key/messages', ['student', 'recruiter'], m6.sendMessage],
  ['GET', '/api/notifications', ANY, m6.notifications],
  ['POST', '/api/notifications/read', ANY, m6.readNotifications],
].map(([method, path, roles, handler, opts = {}]) => ({ method, path, roles, handler, ...opts }));

// Find the route for a request and pull out :params (used by the browser demo).
function matchRoute(method, url) {
  const [pathname, qs = ''] = url.split('?');
  for (const r of routes) {
    if (r.method !== method) continue;
    const names = [];
    const re = new RegExp(`^${r.path.replace(/:(\w+)/g, (_, n) => { names.push(n); return '([^/]+)'; })}$`);
    const m = re.exec(pathname);
    if (m) {
      const params = Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
      const query = Object.fromEntries(new URLSearchParams(qs));
      return { route: r, params, query };
    }
  }
  return null;
}

module.exports = { routes, matchRoute };
