// logic.js: small display rules. The real business rules (eligibility, match score,
// one-offer policy…) live on the server in server/core/logic.js.

function matchColor(score) {
  if (score >= 75) return 'var(--apply)';
  if (score >= 50) return 'var(--super)';
  return 'var(--skip)';
}

function matchWord(score) {
  if (score >= 75) return 'Strong match';
  if (score >= 50) return 'Fair match';
  return 'Stretch';
}

// Feature 18: recruiter reply-rate badge
function replyBadge(reply) {
  if (!reply || reply.rate === null || reply.rate === undefined) {
    return { text: 'New recruiter', tone: 'neutral', detail: 'No reply history yet' };
  }
  const days = reply.avgDays !== null ? `, usually in ${reply.avgDays} day${reply.avgDays === 1 ? '' : 's'}` : '';
  if (reply.rate >= 75) return { text: `Replies to ${reply.rate}%`, tone: 'apply', detail: `Replies to ${reply.rate}% of applicants${days}` };
  if (reply.rate >= 40) return { text: `Replies to ${reply.rate}%`, tone: 'super', detail: `Replies to ${reply.rate}% of applicants${days}` };
  return { text: `Rarely replies (${reply.rate}%)`, tone: 'skip', detail: `Has left most applications unanswered for over 3 days` };
}

function stageIndex(status) {
  return STAGES.indexOf(status);
}

function stageProgress(status) {
  const i = stageIndex(status);
  return `<div class="progress" aria-label="Stage ${i + 1} of ${STAGES.length}">${STAGES.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>`;
}

function nextStepText(app) {
  switch (app.status) {
    case 'applied': return app.overdue ? 'No reply yet. This recruiter is overdue.' : 'Waiting for the recruiter to review';
    case 'shortlisted': return 'Matched. Say hello in chat';
    case 'oa': return app.oa_date ? `Online test on ${fmtDate(app.oa_date, true)}` : 'Online test coming up';
    case 'interview': return app.interview_date ? `Interview on ${fmtDate(app.interview_date, true)}` : 'Interview coming up';
    case 'offer': return app.offer_status === 'accepted' ? 'You accepted this offer' : app.offer_status === 'declined' ? 'You declined this offer' : 'Compare and respond in Offers';
    case 'withdrawn': return 'Withdrawn by the one-offer policy';
    default: return '';
  }
}
