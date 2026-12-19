// Same-origin JSON client for the Flask API. The candidate token travels in a header, never in a URL.
const LS = 'skilltwin.v2';

export const store = {
  get() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } },
  set(patch) { const next = { ...store.get(), ...patch }; try { localStorage.setItem(LS, JSON.stringify(next)); } catch { /* private mode */ } return next; },
  clear() { try { localStorage.removeItem(LS); } catch { /* ignore */ } },
};

export class ApiError extends Error {
  constructor(msg, status, data) { super(msg); this.status = status; this.data = data; }
}

export async function api(path, { method = 'GET', body, timeout = 70000 } = {}) {
  const s = store.get();
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (s.token) headers['X-Candidate-Token'] = s.token;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal, credentials: 'same-origin' });
  } catch (e) {
    throw new ApiError(e.name === 'AbortError' ? 'The server took too long to answer. Try again in a moment.' : 'Could not reach the server. Check your connection.', 0);
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status})`, res.status, data);
  return data;
}
