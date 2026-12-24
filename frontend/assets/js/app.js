import { $, $$, h, clear, toast, cap, pct, nm, lvl } from './dom.js?v=6';
import { api, store, ApiError } from './api.js?v=6';
import { TwinScene } from './twin-scene.js?v=6';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const DEMO = { python: 'Advanced', statistics: 'Intermediate', sql: 'Beginner', 'machine learning': 'Beginner' };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SVG = 'http://www.w3.org/2000/svg';
const two = (n) => String(n).padStart(2, '0');

const st = {
  ...{ claims: {}, role: null, hpw: 10 },
  ...store.get(),
  taxonomy: {},       // canonical skill -> aliases
  assessable: [],
  profile: null,      // server view of claims + verification
  fits: null,
  path: null,
  attempt: null,
  deadline: 0,
  pick: null,
  meta: { tab_switches: 0, pastes: 0 },
};
const save = () => store.set({ cid: st.cid, token: st.token, claims: st.claims, role: st.role, hpw: st.hpw });

/* ---------------------------------------------------------------- the twin (hero) */
// Every claimed skill is a node on the left ring; a skill the server marks verified moves to the right ring,
// labelled with its confidence. The right ring's solid share = sum of verified confidence / (100 x skills).
let twin = null;
try { twin = new TwinScene($('[data-twin]'), { reduced: REDUCED }); } catch { $('[data-twin]').classList.add('off'); }
function syncTwin() {
  if (!twin) return;
  twin.setSkills(Object.keys(st.claims).map((s) => {
    const p = st.profile?.skills?.[s];
    const verified = p?.basis === 'verified';
    return { id: s, label: nm(s), verified, conf: verified ? p.confidence : null };
  }));
}
function flash() { twin?.pulse(); }

function countUp(el, to, ms = 900) {
  if (REDUCED) { el.textContent = String(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / ms); const e = 1 - Math.pow(1 - k, 3);
    el.textContent = String(Math.round(to * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------------------------------------------------------------- server */
const chip = $('[data-server]');
function setChip(state, label) { chip.classList.remove('ok', 'bad'); if (state) chip.classList.add(state); $('[data-server-label]').textContent = label; }

async function wake() {
  const slow = setTimeout(() => setChip(null, 'Waking server'), 1500);
  try {
    await api('/api/health', { timeout: 90000 });
    const ai = await api('/api/ai/status').catch(() => ({}));
    setChip('ok', ai.configured ? 'Live · AI on' : 'Live · AI off');
  } catch {
    setChip('bad', 'Offline');
  } finally { clearTimeout(slow); }
}

// The free host can restart and forget profiles. Rebuild from this browser's copy, then retry once.
async function withCandidate(fn) {
  if (!st.cid) throw new ApiError('Save your skills first.', 400);
  try { return await fn(); } catch (e) {
    if (!(e.status === 404 || e.status === 401) || !/candidate|token/i.test(e.message)) throw e;
    await createCandidate();
    await api(`/api/candidates/${st.cid}/claims`, { method: 'PUT', body: { claims: st.claims, replace: true } });
    toast('The server restarted and lost your profile, so I rebuilt it from this browser. Test results need a retake.', 6500);
    return fn();
  }
}
async function createCandidate() {
  const r = await api('/api/candidates', { method: 'POST', body: {} });
  st.cid = r.candidate_id; st.token = r.token; save();
}

/* ---------------------------------------------------------------- tabs */
let tab = 'you';
function placeInd() {
  const b = $('.pill button.on'); const ind = $('[data-ind]');
  if (!b || !ind) return;
  ind.style.width = `${b.offsetWidth}px`;
  ind.style.transform = `translateX(${b.offsetLeft}px)`;
  ind.parentElement.classList.add('ready');
}
function go(next) {
  if (next !== 'you' && !st.cid) { toast('Save your skills first, then verify them.'); next = 'you'; }
  tab = next;
  $$('.pill button').forEach((b) => {
    b.classList.toggle('on', b.dataset.tab === next);
    if (b.dataset.tab === next) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
  placeInd();
  $$('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== next; if (!v.hidden) v.scrollTop = 0; });
  if (next === 'verify') loadVerify();
  if (next === 'match') loadMatch();
  if (next === 'path') loadPath();
  markDone();
}
function markDone() {
  const done = { you: !!st.cid, verify: !!st.profile && Object.values(st.profile.skills).some((s) => s.basis === 'verified'), match: !!st.role && !!st.cid, path: !!st.path };
  $$('.pill button').forEach((b) => b.classList.toggle('done', !!done[b.dataset.tab]));
  $('[data-prog]').style.setProperty('--prog', String(Object.values(done).filter(Boolean).length / 4));
}
$$('.pill button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
addEventListener('resize', placeInd);
if (document.fonts?.ready) document.fonts.ready.then(placeInd);

/* ---------------------------------------------------------------- 01 you */
function renderClaims() {
  const list = clear($('[data-claims]'));
  const names = Object.keys(st.claims);
  $('[data-claims-empty]').hidden = names.length > 0;
  $('.listhead').hidden = names.length === 0;
  names.forEach((s, i) => {
    const verified = st.profile?.skills?.[s]?.basis === 'verified';
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': `${nm(s)} level` },
      LEVELS.map((lv) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(st.claims[s] === lv), class: st.claims[s] === lv ? 'on' : '',
        onclick: () => { st.claims[s] = lv; save(); renderClaims(); },
      }, lv)));
    list.append(h('li', { class: `claim${verified ? ' is-ver' : ''}` },
      h('span', { class: 'idx num' }, two(i + 1)),
      h('span', { class: 'glyph', title: verified ? 'Verified' : 'Claimed, not proven yet' }),
      h('b', {}, nm(s)),
      seg,
      h('button', { type: 'button', class: 'x', 'aria-label': `Remove ${nm(s)}`, onclick: () => { delete st.claims[s]; save(); renderClaims(); } }, '×')));
  });
  syncTwin();
}

function findSkill(text) {
  const t = String(text || '').trim().toLowerCase();
  if (!t) return null;
  if (st.taxonomy[t]) return t;
  for (const [k, aliases] of Object.entries(st.taxonomy)) if (aliases.some((a) => a.trim() === t)) return k;
  return null;
}
function extract(text) {
  const low = ` ${String(text).toLowerCase().replace(/[\n\r\t,;|/()]+/g, ' ')} `;
  const found = new Set();
  for (const [k, aliases] of Object.entries(st.taxonomy)) {
    for (const raw of aliases) {
      const a = raw.trim();
      if (a.length < 2) continue;
      const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^a-z0-9+#])${esc}($|[^a-z0-9+#])`).test(low)) { found.add(k); break; }
    }
  }
  return [...found];
}

$('[data-extract]').addEventListener('click', () => {
  const found = extract($('[data-cv]').value);
  let added = 0;
  for (const s of found) if (!st.claims[s]) { st.claims[s] = 'Intermediate'; added++; }
  save(); renderClaims();
  $('[data-extract-note]').textContent = found.length ? `Found ${found.length} skill${found.length === 1 ? '' : 's'}, ${added} new. Set each level honestly.` : 'No known skills found in that text.';
});
$('[data-demo]').addEventListener('click', () => { st.claims = { ...DEMO }; save(); renderClaims(); toast('Demo profile loaded: a Python-strong student aiming at ML.'); });
function addTyped() {
  const input = $('[data-skill-add]');
  const s = findSkill(input.value);
  if (!s) { toast(input.value.trim() ? `SkillTwin doesn't track "${input.value.trim()}" yet.` : 'Type a skill name first.'); return; }
  if (!st.claims[s]) st.claims[s] = 'Intermediate';
  input.value = ''; save(); renderClaims();
}
$('[data-skill-add-btn]').addEventListener('click', addTyped);
$('[data-skill-add]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } });

let saving = false;
$('[data-save]').addEventListener('click', async () => {
  if (saving) return;
  if (!Object.keys(st.claims).length) { toast('Add at least one skill first.'); return; }
  if (!st.cid && !$('[data-age]').checked) { toast('Please confirm you are 18 or older to save a profile.'); return; }
  saving = true; $('[data-save]').disabled = true;
  try {
    if (!st.cid) await createCandidate();
    await withCandidate(() => api(`/api/candidates/${st.cid}/claims`, { method: 'PUT', body: { claims: st.claims, replace: true } }));
    st.path = null; st.fits = null; gapCache.clear();
    go('verify');
  } catch (e) { toast(e.message); } finally { saving = false; $('[data-save]').disabled = false; }
});

/* ---------------------------------------------------------------- 02 verify */
function showVerifyPart(part) {
  $('[data-verify-list]').hidden = part !== 'list';
  $('[data-test]').hidden = part !== 'test';
  $('[data-result]').hidden = part !== 'result';
  const v = $('[data-view="verify"]'); if (v) v.scrollTop = 0;
}
async function loadVerify() {
  if (st.attempt) return;
  showVerifyPart('list');
  if (!st.profile) clear($('[data-vlist]')).append(...skRows(Math.min(6, Math.max(2, Object.keys(st.claims).length)), 'Loading your skills…'));
  try {
    st.profile = await withCandidate(() => api(`/api/candidates/${st.cid}`));
    if (st.profile.github_username) $('[data-gh-user]').value = st.profile.github_username;
    renderVerify(); updateReadout(); markDone();
  } catch (e) { if (!st.profile) loadFailed('[data-vlist]'); toast(e.message); }
}
function renderVerify() {
  const list = clear($('[data-vlist]'));
  const skills = Object.values(st.profile.skills).sort((a, b) => (b.assessable - a.assessable) || a.skill.localeCompare(b.skill));
  const sel = clear($('[data-gh-skill]'));
  for (const s of skills) {
    sel.append(h('option', { value: s.skill }, nm(s.skill)));
    const verified = s.basis === 'verified';
    const tone = s.badge === 'VERIFIED' ? 'good' : s.badge === 'SELF-DECLARED' ? '' : 'warn';
    const meta = verified
      ? `Claimed ${s.declared_level} · shown ${s.demonstrated_level} · ${pct(s.confidence)} confidence`
      : s.assessable ? `Claimed ${s.declared_level} · not tested yet` : `Claimed ${s.declared_level} · no test yet, counts at 80%`;
    const act = s.assessable
      ? h('button', { type: 'button', class: verified ? 'ghost' : 'btn', onclick: () => startTest(s.skill) }, verified ? 'Retake' : 'Take test')
      : h('span', { class: 'mono muted' }, 'No test');
    const meter = h('span', { class: 'mini', 'aria-hidden': 'true' }, h('i'));
    meter.firstChild.style.width = `${verified ? Math.max(0, Math.min(100, Math.round(s.confidence || 0))) : 0}%`;
    list.append(h('li', { class: `vitem${verified ? ' is-ver' : ''}` },
      h('span', { class: 'glyph', 'aria-hidden': 'true' }),
      h('div', { class: 'name' }, nm(s.skill), h('span', { class: `badge ${tone}` }, s.badge.toLowerCase())),
      h('div', { class: 'meta' }, meta), meter, h('div', { class: 'act' }, act)));
  }
}

$('[data-gh-add]').addEventListener('click', async (e) => {
  const btn = e.currentTarget; const note = $('[data-gh-note]');
  const user = $('[data-gh-user]').value.trim(); const url = $('[data-gh-url]').value.trim(); const skill = $('[data-gh-skill]').value;
  if (!/^[A-Za-z0-9-]{1,39}$/.test(user)) { note.textContent = 'Enter a valid GitHub username.'; return; }
  if (!/^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}\/?$/.test(url)) { note.textContent = 'Use a link like https://github.com/you/repo'; return; }
  btn.disabled = true; note.textContent = 'Checking the repo…';
  try {
    await withCandidate(() => api(`/api/candidates/${st.cid}`, { method: 'PATCH', body: { github_username: user } }));
    const r = await withCandidate(() => api('/api/verification/evidence', { method: 'POST', body: { candidate_id: st.cid, skill, type: 'github', url, title: url.split('/').slice(-1)[0] } }));
    const ev = r.evidence;
    note.textContent = `${cap(ev.status)} · strength ${Math.round((ev.strength || 0) * 100)}%${ev.limitations ? `. ${ev.limitations}` : ''}`;
    st.profile = r.profile ? { ...st.profile, ...r.profile } : st.profile;
    renderVerify(); updateReadout(); flash();
  } catch (err) { note.textContent = err.message; } finally { btn.disabled = false; }
});

/* the test */
let timerId = 0;
// Line numbers beside the code box. The box never wraps lines, so one number per line stays aligned.
function updateGutter() {
  const ta = $('[data-t-codein]'); const g = $('[data-t-gutter]');
  const n = Math.max(1, ta.value.split('\n').length);
  if (g.dataset.n !== String(n)) { g.textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n'); g.dataset.n = String(n); }
  g.scrollTop = ta.scrollTop;
}
async function startTest(skill) {
  try {
    const a = await withCandidate(() => api('/api/verification/attempts', { method: 'POST', body: { candidate_id: st.cid, skill } }));
    st.meta = { tab_switches: 0, pastes: 0 };
    showVerifyPart('test');
    renderAttempt(a);
  } catch (e) { toast(e.message); }
}
function renderAttempt(a) {
  st.attempt = a;
  st.deadline = Date.now() + (a.seconds_remaining || 0) * 1000;
  const q = a.question;
  $('[data-t-skill]').textContent = `${nm(a.skill)} test`;
  $('[data-t-pos]').textContent = `Question ${q.position} · ${a.min_questions}–${a.max_questions}`;
  $('[data-t-bar]').style.width = `${Math.min(100, ((q.position - 1) / a.max_questions) * 100)}%`;
  $('[data-t-cat]').textContent = `${q.category_label} · ${q.type === 'code' || q.type === 'debug' ? 'write code' : q.type === 'output' ? 'type the output' : 'pick one'}`;
  const prompt = clear($('[data-t-prompt]'));
  String(q.prompt).split('`').forEach((part, i) => prompt.append(i % 2 ? h('code', {}, part) : part));
  // Read-only code, one element per line so CSS can number the lines (the numbers are not copied with the code).
  const code = clear($('[data-t-code]'));
  code.hidden = !q.code || q.type === 'debug';
  for (const line of String(q.code || '').replace(/\n+$/, '').split('\n')) code.append(h('span', { class: 'ln' }, line));
  const opts = clear($('[data-t-opts]'));
  const out = $('[data-t-out]'); const codein = $('[data-t-codein]');
  out.hidden = q.type !== 'output'; out.value = '';
  const isCode = q.type === 'code' || q.type === 'debug';
  codein.hidden = !isCode; $('[data-t-editor]').hidden = !isCode;
  codein.value = isCode ? (q.starter || q.code || '') : '';
  codein.scrollTop = 0; updateGutter();
  $('[data-t-run]').hidden = !isCode;
  $('[data-t-run]').textContent = isCode ? `Run sample tests (${q.sample_runs_left ?? 0} left)` : '';
  clear($('[data-t-runs]'));
  if (isCode && q.visible_tests) for (const t of q.visible_tests) $('[data-t-runs]').append(h('li', { class: 'muted' }, `${t.call}  →  ${t.expected}`));
  st.pick = null;
  for (const o of q.options || []) {
    const looksCode = /^(SELECT|WITH|UPDATE|INSERT|DELETE|WHERE|def |for |while |return |print\(|import |\[|\{)|\n/.test(o.text.trim());
    opts.append(h('button', {
      type: 'button', role: 'radio', 'aria-checked': 'false', class: `opt${looksCode ? ' code-like' : ''}`,
      onclick: (e) => { st.pick = o.id; $$('.opt', opts).forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget))); syncSubmit(); },
    }, o.text));
  }
  syncSubmit();
  clearInterval(timerId); tick(); timerId = setInterval(tick, 1000);
  (isCode ? codein : q.type === 'output' ? out : opts.firstChild)?.focus?.({ preventScroll: true });
}
function syncSubmit() {
  const q = st.attempt?.question; if (!q) return;
  const ok = q.type === 'output' ? !!$('[data-t-out]').value.trim() : (q.type === 'code' || q.type === 'debug') ? !!$('[data-t-codein]').value.trim() : !!st.pick;
  $('[data-t-submit]').disabled = !ok;
}
$('[data-t-out]').addEventListener('input', syncSubmit);
$('[data-t-codein]').addEventListener('input', () => { syncSubmit(); updateGutter(); });
$('[data-t-codein]').addEventListener('scroll', updateGutter, { passive: true });
$('[data-t-codein]').addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget; const s = t.selectionStart; t.setRangeText('    ', s, t.selectionEnd, 'end'); syncSubmit(); }
});
for (const el of [$('[data-t-out]'), $('[data-t-codein]')]) el.addEventListener('paste', () => { st.meta.pastes++; });
document.addEventListener('visibilitychange', () => { if (document.hidden && st.attempt) st.meta.tab_switches++; });

function tick() {
  const left = Math.max(0, Math.round((st.deadline - Date.now()) / 1000));
  const t = $('[data-t-time]');
  t.textContent = `${two(Math.floor(left / 60))}:${two(left % 60)}`;
  t.classList.toggle('low', left < 120);
  if (left <= 0 && st.attempt) { clearInterval(timerId); finishTest(true); }
}

let busy = false;
$('[data-t-submit]').addEventListener('click', async () => {
  const a = st.attempt; if (!a || busy) return;
  const q = a.question;
  const answer = q.type === 'output' ? $('[data-t-out]').value : (q.type === 'code' || q.type === 'debug') ? $('[data-t-codein]').value : st.pick;
  busy = true; $('[data-t-submit]').disabled = true;
  try {
    const r = await api(`/api/verification/attempts/${a.attempt_id}/answer`, { method: 'POST', body: { candidate_id: st.cid, question_id: q.id, answer, client_meta: st.meta } });
    if (r.finished || r.attempt.status !== 'in_progress') await showResult(r.attempt);
    else renderAttempt(r.attempt);
  } catch (e) { toast(e.message); syncSubmit(); } finally { busy = false; }
});
$('[data-t-run]').addEventListener('click', async (e) => {
  const a = st.attempt; if (!a) return;
  const btn = e.currentTarget; btn.disabled = true;
  try {
    const r = await api(`/api/verification/attempts/${a.attempt_id}/run`, { method: 'POST', body: { candidate_id: st.cid, question_id: a.question.id, code: $('[data-t-codein]').value } });
    const runs = clear($('[data-t-runs]'));
    if (r.rejected) runs.append(h('li', { class: 'fail' }, r.rejected));
    else {
      if (r.fatal) runs.append(h('li', { class: 'fail' }, r.fatal));
      if (r.timed_out) runs.append(h('li', { class: 'fail' }, 'Timed out. Check for an endless loop.'));
      for (const t of r.results || []) runs.append(h('li', { class: t.passed ? 'pass' : 'fail' }, `${t.passed ? 'pass' : 'fail'}  ${t.call}${t.got !== undefined && !t.passed ? `  →  got ${t.got}` : ''}`));
      runs.append(h('li', { class: 'muted' }, `${r.passed}/${r.total} sample tests passed · hidden tests decide the grade`));
    }
    a.question.sample_runs_left = r.runs_left;
    btn.textContent = `Run sample tests (${r.runs_left ?? 0} left)`;
    btn.disabled = !(r.runs_left > 0);
  } catch (err) { toast(err.message); btn.disabled = false; }
});
$('[data-t-quit]').addEventListener('click', () => {
  if (confirm('Stop the test now? Answers so far are graded. Too few answers means no result.')) finishTest(false);
});
async function finishTest(timeUp) {
  const a = st.attempt; if (!a) return;
  try {
    const r = await api(`/api/verification/attempts/${a.attempt_id}/finish`, { method: 'POST', body: { candidate_id: st.cid } });
    if (r.result_id) await showResult(r);
    else { st.attempt = null; clearInterval(timerId); toast(timeUp ? 'Time is up. Not enough answers for a result.' : 'Test stopped. Not enough answers for a result.'); loadVerify(); }
  } catch (e) { toast(e.message); }
}

async function showResult(a) {
  clearInterval(timerId); st.attempt = null;
  if (!a.result_id) { toast('Test ended without a result.'); loadVerify(); return; }
  try {
    const r = await api(`/api/verification/results/${a.result_id}`);
    showVerifyPart('result');
    const conf = Math.round(r.confidence || 0);
    const meter = $('[data-res-ring]');
    meter.style.setProperty('--p', '0');
    requestAnimationFrame(() => requestAnimationFrame(() => meter.style.setProperty('--p', String(conf))));
    countUp($('[data-res-conf]'), conf);
    $('[data-res-skill]').textContent = `${nm(r.skill)} · ${r.badge.toLowerCase()}`;
    $('[data-res-title]').textContent = r.demonstrated_level ? `You showed ${r.demonstrated_level}.` : 'No level shown yet.';
    $('[data-res-sub]').textContent = r.demonstrated_level && r.demonstrated_level !== r.claimed_level ? `You claimed ${r.claimed_level}. Your fit now uses the level you showed.` : `You claimed ${r.claimed_level}, and the test agrees.`;
    const split = clear($('[data-res-split]'));
    for (const [k, v] of [['Test', r.assessment_score], ['Evidence', r.verified_evidence_score ?? r.evidence_score], ['Consistency', r.consistency_score]]) split.append(h('div', {}, h('dt', {}, k), h('dd', { class: 'num' }, pct(v))));
    const weak = clear($('[data-res-weak]'));
    for (const m of (r.weaknesses?.missed_concepts || []).slice(0, 4)) weak.append(h('li', {}, m.study));
    $('[data-res-explain]').textContent = '';
    api(`/api/verification/results/${r.result_id}/explain`, { method: 'POST', body: { use_ai: true } })
      .then((x) => { $('[data-res-explain]').textContent = x.summary || ''; })
      .catch(() => {});
    st.profile = await api(`/api/candidates/${st.cid}`).catch(() => st.profile);
    st.fits = null; st.path = null; gapCache.clear(); renderClaims(); updateReadout(); markDone();
    flash();
  } catch (e) { toast(e.message); loadVerify(); }
}
$('[data-res-back]').addEventListener('click', () => loadVerify());
$('[data-res-next]').addEventListener('click', () => go('match'));

/* ---------------------------------------------------------------- skeletons: grey shapes of what is about to load */
const bone = (cls) => h('i', { class: `sk ${cls}` });
const loadingNote = (text) => h('span', { class: 'sr', role: 'status' }, text);
const loadFailed = (sel, tag = 'li') => { const box = $(sel); if (box.querySelector('.sk')) clear(box).append(h(tag, { class: 'empty muted' }, 'Could not load this. Open the step again to retry.')); };
const skRows = (n, text) => [h('li', { class: 'sk-note' }, loadingNote(text)), ...Array.from({ length: n }, () => h('li', { class: 'sk-row', 'aria-hidden': 'true' }, bone('sk-dot'), bone('sk-line'), bone('sk-tag')))];
const skPoster = (side) => h('div', { class: `poster sk-poster ${side}`, 'aria-hidden': 'true' }, bone('sk-art'), bone('sk-line w70'), bone('sk-num'), bone('sk-line w90'), bone('sk-line w50'));
const skPhase = () => h('li', { class: 'phase sk-phase', 'aria-hidden': 'true' }, h('span', { class: 'node' }), bone('sk-line w50'), bone('sk-line w90'), bone('sk-line w70'), bone('sk-line w90'), bone('sk-line w50'));

/* ---------------------------------------------------------------- 03 match: curved carousel of role posters */
const car = { pos: 0, target: 0, els: [], gapEls: new Map(), raf: 0, drag: null, moved: false, init: false };
const gapCache = new Map(); // role -> gaps from /api/gap-analysis, cleared whenever the profile changes
let gapTimer = 0;

async function loadMatch() {
  if (!st.fits) { car.els = []; clear($('[data-fits]')).append(loadingNote('Scoring every role from your verified levels…'), skPoster('l'), skPoster('r'), skPoster('c')); }
  try {
    const [ver, decl] = await withCandidate(() => Promise.all([
      api('/api/career/fit-all', { method: 'POST', body: { candidate_id: st.cid } }),
      api('/api/career/fit-all', { method: 'POST', body: { candidate_id: st.cid, trust_declared: true } }),
    ]));
    st.fits = Object.entries(ver.fits).map(([role, v]) => ({ role, v, d: decl.fits[role] ?? v })).sort((a, b) => b.v - a.v);
    if (!st.role || !ver.fits[st.role]) { st.role = st.fits[0].role; save(); }
    renderFits(); await loadGap(); updateReadout(); markDone();
  } catch (e) { if (!st.fits) loadFailed('[data-fits]', 'div'); toast(e.message); }
}

// Small seeded generator so each role always gets the same artwork.
function rng(seedText) {
  let a = 2166136261;
  for (const ch of seedText) { a ^= ch.charCodeAt(0); a = Math.imul(a, 16777619); }
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function svgEl(tag, attrs = {}) { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v)); return el; }
// Abstract poster art drawn in code. The cobalt share always equals the role's verified fit.
function posterArt(role, fit) {
  const r = rng(role); const W = 200, H = 128; const f = Math.max(0, Math.min(100, fit)) / 100;
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'art', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'xMidYMid slice' });
  const kind = Math.floor(r() * 3);
  const ink = '#111214', cobalt = '#2B3BFF', grey = '#8E8B84';
  if (kind === 0) {
    // concentric orbits; one cobalt arc sweeps the fit
    const cx = 60 + r() * 80, cy = 44 + r() * 40;
    for (let i = 1; i <= 7; i++) svg.append(svgEl('circle', { cx, cy, r: i * 13, fill: 'none', stroke: i % 3 ? grey : ink, 'stroke-width': i % 3 ? 0.6 : 0.9, opacity: (0.55 + i * 0.05).toFixed(2) }));
    const R = 46, c = 2 * Math.PI * R;
    svg.append(svgEl('circle', { cx, cy, r: R, fill: 'none', stroke: cobalt, 'stroke-width': 5, 'stroke-dasharray': `${(c * f).toFixed(1)} ${c.toFixed(1)}`, transform: `rotate(-90 ${cx} ${cy})`, 'stroke-linecap': 'round' }));
    svg.append(svgEl('circle', { cx, cy, r: 3, fill: ink }));
  } else if (kind === 1) {
    // dot field; the first `fit` share of dots are solid cobalt, the rest are hollow claims
    const cols = 16, rows = 9, total = cols * rows, lit = Math.round(total * f); const ph = r() * 6, fr = 0.35 + r() * 0.4;
    let k = 0;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++, k++) {
      const rad = 1.4 + 2.6 * (0.5 + 0.5 * Math.sin(x * fr + y * 0.6 + ph));
      const on = k < lit;
      svg.append(svgEl('circle', { cx: (8 + x * 12.3).toFixed(1), cy: (10 + y * 13.5).toFixed(1), r: rad.toFixed(2), fill: on ? cobalt : 'none', stroke: on ? 'none' : ink, 'stroke-width': 0.7, opacity: on ? 1 : 0.6 }));
    }
  } else {
    // contour lines; a cobalt band whose height is the fit
    const amp = 6 + r() * 10, fr = 0.03 + r() * 0.04, ph = r() * 6;
    for (let i = 0; i < 14; i++) {
      const y0 = 8 + i * 8.6; let d = '';
      for (let x = 0; x <= W; x += 8) d += `${x ? 'L' : 'M'}${x} ${(y0 + amp * Math.sin(x * fr + ph + i * 0.35)).toFixed(1)}`;
      const on = i >= 14 - Math.round(14 * f);
      svg.append(svgEl('path', { d, fill: 'none', stroke: on ? cobalt : (i % 4 ? grey : ink), 'stroke-width': on ? 1.6 : 0.7 }));
    }
  }
  return svg;
}

function renderFits() {
  const wrap = clear($('[data-fits]'));
  car.gapEls.clear();
  car.els = st.fits.map((f, i) => {
    const gaps = h('span', { class: 'p-gap-list' }, gapCache.has(f.role) ? gapText(gapCache.get(f.role)) : '…');
    car.gapEls.set(f.role, gaps);
    const btn = h('button', {
      type: 'button', class: 'poster', 'aria-pressed': String(f.role === st.role),
      'aria-label': `${f.role}: verified fit ${pct(f.v)}, claims alone ${pct(f.d)}`,
      onclick: () => { if (car.moved) return; selectIndex(i); },
    },
      h('span', { class: 'p-art' }, posterArt(f.role, f.v)),
      h('span', { class: 'p-top mono' }, h('span', {}, two(i + 1)), h('span', {}, i === 0 ? 'Best verified fit' : 'Role')),
      h('span', { class: 'p-role' }, f.role),
      h('span', { class: 'p-fit' }, h('b', { class: 'num' }, String(Math.round(f.v))), h('span', { class: 'pc' }, '%'), h('small', { class: 'mono' }, `claims ${pct(f.d)}`)),
      h('span', { class: 'p-gaps' }, h('span', { class: 'mono muted' }, 'Top gaps'), gaps));
    wrap.append(btn);
    return btn;
  });
  const idx = Math.max(0, st.fits.findIndex((f) => f.role === st.role));
  car.target = car.init ? Math.round(car.pos + wrapRel(idx - car.pos, car.els.length)) : idx;
  if (!car.init) { car.pos = idx; car.init = true; }
  layoutCarousel(); runCarousel(); updateCarMeta();
  loadPosterGaps();
}
const gapText = (gaps) => (gaps.length ? gaps.slice(0, 3).map((g) => nm(g.skill)).join(' · ') : 'None, you meet every requirement');
async function loadPosterGaps() {
  const roles = st.fits.map((f) => f.role).filter((r) => !gapCache.has(r));
  await Promise.all(roles.map(async (role) => {
    try {
      const r = await api('/api/gap-analysis', { method: 'POST', body: { candidate_id: st.cid, role } });
      gapCache.set(role, r.gaps || []);
      const el = car.gapEls.get(role); if (el) el.textContent = gapText(r.gaps || []);
    } catch { const el = car.gapEls.get(role); if (el) el.textContent = '–'; }
  }));
}

// Signed distance from position x to the nearest copy, in poster steps, within [-n/2, n/2).
const wrapRel = (x, n) => ((((x % n) + n) % n) + n / 2) % n - n / 2;
function layoutCarousel() {
  const n = car.els.length; if (!n) return;
  const bw = $('[data-carousel]').clientWidth || 480;
  const W = car.els[0].offsetWidth || 200;
  const step = Math.min(0.92, (Math.PI * 2) / Math.max(n, 5));
  const r = W * 1.32;
  car.els.forEach((el, i) => {
    const rel = wrapRel(i - car.pos, n);
    const a = rel * step, ar = Math.abs(rel);
    // Concave cylinder: neighbours swing toward the viewer and turn to face the centre.
    const x = Math.sin(a) * r, z = (1 - Math.cos(a)) * r * 0.85;
    el.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${(-a).toFixed(4)}rad)`;
    el.style.opacity = String(Math.max(0, 1 - Math.max(0, ar - 0.15) * 0.55).toFixed(3));
    el.style.zIndex = String(100 - Math.round(ar * 10));
    el.style.visibility = ar < 1.75 && Math.abs(x) < bw * 0.62 ? 'visible' : 'hidden';
    el.classList.toggle('front', ar < 0.5);
    el.tabIndex = ar < 0.5 ? 0 : -1;
  });
}
function runCarousel() {
  const n = car.els.length; if (!n) return;
  if (REDUCED) { car.pos = car.target; layoutCarousel(); return; }
  if (car.raf) return;
  const loop = () => {
    car.raf = 0;
    if (!car.drag) {
      const d = car.target - car.pos;
      car.pos += d * 0.16;
      if (Math.abs(d) < 0.002) car.pos = car.target;
    }
    layoutCarousel();
    if (car.drag || car.pos !== car.target) car.raf = requestAnimationFrame(loop);
  };
  car.raf = requestAnimationFrame(loop);
}
function updateCarMeta() {
  const n = car.els.length; if (!n) return;
  const i = ((Math.round(car.target) % n) + n) % n;
  $('[data-car-pos]').textContent = `${two(i + 1)} / ${two(n)}`;
}
function selectIndex(i) {
  const n = car.els.length; if (!n) return;
  i = ((i % n) + n) % n;
  // aim at the nearest copy of i so the cylinder turns the short way round
  car.target = Math.round(car.pos + wrapRel(i - car.pos, n));
  runCarousel(); updateCarMeta();
  const f = st.fits[i];
  car.els.forEach((el, k) => el.setAttribute('aria-pressed', String(k === i)));
  $('[data-car-live]').textContent = `${f.role}, verified fit ${pct(f.v)}`;
  if (f.role !== st.role) {
    st.role = f.role; st.path = null; save(); updateReadout(); markDone();
    clearTimeout(gapTimer); gapTimer = setTimeout(loadGap, 220);
  }
}
const carousel = $('[data-carousel]');
$('[data-car-prev]').addEventListener('click', () => selectIndex(Math.round(car.target) - 1));
$('[data-car-next]').addEventListener('click', () => selectIndex(Math.round(car.target) + 1));
carousel.addEventListener('keydown', (e) => {
  if (!car.els.length) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); selectIndex(Math.round(car.target) - 1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); selectIndex(Math.round(car.target) + 1); }
  else if (e.key === 'Home') { e.preventDefault(); selectIndex(0); }
  else if (e.key === 'End') { e.preventDefault(); selectIndex(car.els.length - 1); }
});
carousel.addEventListener('pointerdown', (e) => {
  if (!car.els.length || e.target.closest('.arrow') || (e.pointerType === 'mouse' && e.button !== 0)) return;
  car.drag = { x: e.clientX, pos: car.pos, id: e.pointerId };
  car.moved = false;
});
carousel.addEventListener('pointermove', (e) => {
  const d = car.drag; if (!d || e.pointerId !== d.id) return;
  const dx = e.clientX - d.x;
  if (!car.moved && Math.abs(dx) > 6) { car.moved = true; carousel.setPointerCapture?.(e.pointerId); carousel.classList.add('dragging'); }
  if (!car.moved) return;
  const W = car.els[0].offsetWidth || 200;
  car.pos = d.pos - dx / (W * 1.05);
  layoutCarousel();
});
const endDrag = () => {
  if (!car.drag) return;
  car.drag = null; carousel.classList.remove('dragging');
  if (car.moved) { selectIndex(Math.round(car.pos)); setTimeout(() => { car.moved = false; }, 0); }
};
carousel.addEventListener('pointerup', endDrag);
carousel.addEventListener('pointercancel', endDrag);
new ResizeObserver(() => layoutCarousel()).observe(carousel);

async function loadGap() {
  try {
    const box = $('[data-gap]'); box.hidden = false;
    const role = st.role;
    clear($('[data-gaps]')).append(...skRows(6, `Measuring your gaps for ${role}…`));
    const p = await api('/api/career/reverse-engineer', { method: 'POST', body: { candidate_id: st.cid, role, hours_per_week: st.hpw, explain: false } });
    if (role !== st.role) return; // a newer pick is already on its way
    st.path = p;
    $('[data-gap-title]').textContent = `${st.role} · what the role needs`;
    const list = clear($('[data-gaps]'));
    const rows = [...st.path.role_skills].sort((a, b) => (a.status === 'meets') - (b.status === 'meets') || (b.importance - a.importance));
    for (const s of rows) list.append(h('li', {}, h('span', { class: `dot ${s.status}`, title: s.status }), h('span', {}, nm(s.skill)), h('span', { class: 'lv' }, `${lvl(s.current_level)} → ${s.required_level}`)));
    updateReadout(); markDone();
  } catch (e) { loadFailed('[data-gaps]'); toast(e.message); }
}
$('[data-gap-next]').addEventListener('click', () => go('path'));

/* ---------------------------------------------------------------- 04 path */
const hpw = $('[data-hpw]');
const paintRange = () => hpw.style.setProperty('--v', String((hpw.value - hpw.min) / (hpw.max - hpw.min)));
hpw.value = st.hpw; $('[data-hpw-out]').textContent = `${st.hpw} h`; paintRange();
let hpwTimer;
hpw.addEventListener('input', () => {
  st.hpw = +hpw.value; save(); $('[data-hpw-out]').textContent = `${st.hpw} h`; paintRange();
  clearTimeout(hpwTimer); hpwTimer = setTimeout(() => { st.path = null; loadPath(); }, 350);
});
async function loadPath() {
  if (!st.role) { await loadMatch(); }
  if (!st.role) return;
  try {
    if (!st.path || st.path.role !== st.role) {
      clear($('[data-phases]')).append(h('li', { class: 'sk-note' }, loadingNote('Computing your shortest path…')), skPhase(), skPhase(), skPhase());
      st.path = await withCandidate(() => api('/api/career/reverse-engineer', { method: 'POST', body: { candidate_id: st.cid, role: st.role, hours_per_week: st.hpw, explain: false } }));
    }
    renderPath(); updateReadout(); markDone();
  } catch (e) { if (!st.path) loadFailed('[data-phases]'); toast(e.message); }
}
const weeksText = (hours) => { const w = hours / Math.max(1, st.hpw); return w < 1 ? 'under a week' : `${Math.ceil(w)} wk`; };
function renderPath() {
  const p = st.path;
  const title = clear($('[data-path-title]'));
  title.append(`${Math.round(p.total_hours)} hours to `, h('span', { class: 'tone' }, `${p.role}.`));
  $('[data-path-sub]').textContent = `About ${Math.ceil(p.weeks)} weeks at ${st.hpw} h a week. ${p.compression?.statement || ''}`;
  const moves = clear($('[data-moves]'));
  (p.best_next_moves || []).forEach((m, i) => moves.append(h('div', { class: 'move' },
    h('span', { class: 'mono muted' }, `Next move ${two(i + 1)}`), h('b', {}, nm(m.skill)),
    h('span', { class: 'g num' }, `+${m.fit_gain_pct}% fit`),
    h('span', { class: 'h' }, `${Math.round(m.hours)} h${m.unlocks?.length ? ` · unlocks ${m.unlocks.map(nm).join(', ')}` : ''}`))));
  const phases = clear($('[data-phases]'));
  // Station 0 holds what the role needs that you already have (done); then one station per phase.
  const met = (p.role_skills || []).filter((s) => s.status === 'meets');
  if (met.length) {
    phases.append(h('li', { class: 'phase done' },
      h('span', { class: 'node', 'aria-hidden': 'true' }),
      h('header', {}, h('b', { class: 'mono' }, 'Already met'), h('span', { class: 'mono muted' }, `${met.length} skill${met.length === 1 ? '' : 's'}`)),
      h('p', { class: 'by mono' }, 'Done'),
      h('ol', { class: 'steps' }, met.map((s) => h('li', { class: 'step' },
        h('div', {}, h('b', {}, nm(s.skill)), h('span', { class: 'hrs' }, `${lvl(s.current_level)} · ${s.basis === 'verified' ? 'verified' : 'self-declared'}`)))))));
  }
  const byPhase = {};
  for (const s of p.steps) (byPhase[s.phase] ||= []).push(s);
  let cum = 0;
  for (const ph of p.phases) {
    cum += ph.hours;
    const steps = (byPhase[ph.phase] || []).map((s) => h('li', { class: 'step' },
      h('div', {}, h('b', {}, nm(s.skill)), h('span', { class: 'hrs' }, `${Math.round(s.effort_hours)} h · ${lvl(s.current_level)} → ${s.required_level}`)),
      h('div', { class: 'why' }, s.why),
      s.project ? h('div', { class: 'proj' }, `Build: ${s.project}`) : null));
    phases.append(h('li', { class: 'phase' },
      h('span', { class: 'node', 'aria-hidden': 'true' }),
      h('header', {}, h('b', { class: 'mono' }, `Phase ${ph.phase}`), h('span', { class: 'mono muted' }, `${Math.round(ph.hours)} h · ${weeksText(ph.hours)}`)),
      h('p', { class: 'by mono' }, `Done by week ${Math.max(1, Math.ceil(cum / Math.max(1, st.hpw)))}`),
      h('ol', { class: 'steps' }, steps)));
  }
  if (!p.steps.length) phases.append(h('li', { class: 'empty muted' }, 'Nothing left to learn for this role. Verify more skills to make that official.'));
}
$('[data-ask]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('[data-ask-q]').value.trim(); if (!q || !st.role) return;
  const out = clear($('[data-ask-a]')); out.append(loadingNote('Thinking…'), bone('sk-line w90'), bone('sk-line w70'));
  try {
    const r = await withCandidate(() => api('/api/career/copilot', { method: 'POST', body: { candidate_id: st.cid, role: st.role, message: q.slice(0, 500) } }));
    clear(out).append(r.text, h('span', { class: 'src' }, r.source?.startsWith('ai') ? 'Worded by AI from the computed path' : 'Computed answer'));
  } catch (err) { out.textContent = err.message; }
});

/* ---------------------------------------------------------------- readout */
function updateReadout() {
  const roleEl = $('[data-r-role]'); const fitEl = $('[data-r-fit]');
  roleEl.textContent = st.role || 'Pick a role';
  const fit = st.path?.role === st.role ? st.path.fit_pct : st.fits?.find((f) => f.role === st.role)?.v;
  fitEl.textContent = fit == null ? '–' : pct(fit);
  fitEl.parentElement.classList.toggle('hi', fit != null);
  const proven = st.profile ? Object.values(st.profile.skills).filter((s) => s.basis === 'verified').length : 0;
  $('[data-r-proven]').textContent = st.profile ? `${proven} of ${Object.keys(st.profile.skills).length}` : String(Object.keys(st.claims).length ? `0 of ${Object.keys(st.claims).length}` : 0);
  $('[data-r-hours]').textContent = st.path?.role === st.role ? `${Math.round(st.path.total_hours)} h` : '–';
  syncTwin();
}

/* ---------------------------------------------------------------- forget */
$('[data-forget]').addEventListener('click', async () => {
  if (!confirm('Delete your SkillTwin profile, test results and evidence from the server and this browser?')) return;
  try { if (st.cid) await api(`/api/candidates/${st.cid}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404 && e.status !== 401) { toast(e.message); return; } }
  store.clear(); location.reload();
});

/* ---------------------------------------------------------------- boot */
(async function boot() {
  renderClaims(); updateReadout(); markDone(); placeInd();
  await wake();
  try {
    const [sk, ver] = await Promise.all([api('/api/skills'), api('/api/verification/skills')]);
    for (const s of sk.skills) st.taxonomy[s.canonical_name] = s.aliases;
    st.assessable = ver.assessable || [];
    const dl = clear($('[data-skill-list]'));
    for (const k of Object.keys(st.taxonomy).sort()) dl.append(h('option', { value: k }));
  } catch (e) { toast(e.message); }
  if (st.cid) {
    try { st.profile = await withCandidate(() => api(`/api/candidates/${st.cid}`)); renderClaims(); updateReadout(); markDone(); } catch { /* shown when needed */ }
  }
})();
