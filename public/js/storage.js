// storage.js: remembers who is logged in, and talks to the backend REST API.

const Session = {
  key: 'swipehire.session',
  get() {
    try { return JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { return this._mem || null; }
  },
  set(value) {
    this._mem = value;
    try { localStorage.setItem(this.key, JSON.stringify(value)); } catch { /* storage blocked: keep in memory */ }
  },
  clear() {
    this._mem = null;
    try { localStorage.removeItem(this.key); } catch { /* ignore */ }
  },
};

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Every screen calls api('GET', '/api/deck') etc. The answer is JSON.
// In the browser-only demo, window.DemoBackend answers instead of a real server.
async function api(method, path, body) {
  const session = Session.get();
  const token = session && session.token;
  let status;
  let data;
  if (window.DemoBackend) {
    ({ status, data } = await window.DemoBackend.request(method, path, body, token));
  } else {
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'Can’t reach the server. Check that it is running and try again.');
    }
    status = res.status;
    data = await res.json().catch(() => ({}));
  }
  if (status === 401 && token) {
    Session.clear();
    location.hash = '';
    if (typeof boot === 'function') boot();
  }
  if (status >= 400) throw new ApiError(status, data.error || 'Something went wrong.');
  return data;
}
