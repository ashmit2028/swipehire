// Small shared helpers used by every module.

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Stop the request with an HTTP status and a message the UI can show.
function fail(status, message) {
  throw new HttpError(status, message);
}

// Lists (skills, branches…) are stored as JSON text in the database.
function parseList(text) {
  if (Array.isArray(text)) return text;
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function nowIso(now = new Date()) {
  return now.toISOString();
}

function cleanText(v, max = 2000) {
  if (v === undefined || v === null) return '';
  return String(v).trim().slice(0, max);
}

function cleanList(v, max = 30) {
  const arr = Array.isArray(v) ? v : String(v || '').split(',');
  const out = [];
  for (const item of arr) {
    const s = cleanText(item, 60);
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out.slice(0, max);
}

// Random token for email links (works in Node 20+ and in browsers).
function randomToken(bytes = 24) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// SHA-256 as hex. We store only the hash of a token, never the token itself.
async function sha256(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

module.exports = { HttpError, fail, parseList, nowIso, cleanText, cleanList, randomToken, sha256 };
