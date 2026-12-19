import { $, $$, h, clear, toast, cap, pct, nm, lvl } from './dom.js?v=3';
import { api, store, ApiError } from './api.js?v=3';
import { ShaderCanvas } from './shader-canvas.js?v=3';
import { TWIN } from './twin.glsl.js?v=3';

const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
const DEMO = { python: 'Advanced', statistics: 'Intermediate', sql: 'Beginner', 'machine learning': 'Beginner' };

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

/* ---------------------------------------------------------------- visual */
let twin = null;
const canvas = $('[data-twin]');
try {
  twin = new ShaderCanvas(canvas, TWIN, { scale: 0.75, maxDpr: 1.5, alpha: true, uniforms: { uPtr: [0, 0], uGlow: 0, uPulse: 0 } });
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) twin.speed = 0.08;
  let tx = 0, ty = 0, px = 0, py = 0;
  addEventListener('pointermove', (e) => { tx = (e.clientX / innerWidth) * 2 - 1; ty = (e.clientY / innerHeight) * 2 - 1; }, { passive: true });
  (function ease() { px += (tx - px) * 0.04; py += (ty - py) * 0.04; twin.set('uPtr', [px, py]); requestAnimationFrame(ease); })();
} catch { canvas.classList.add('fallback'); }

let glow = 0, pulse = 0;
function setGlow(v) {
  const target = Math.max(0, Math.min(1, v));
  const step = () => { glow += (target - glow) * 0.06; if (twin) twin.set('uGlow', glow); if (Math.abs(target - glow) > 0.003) requestAnimationFrame(step); };
  step();
}
function flash() {
  pulse = 1;
  const step = () => { pulse *= 0.94; if (twin) twin.set('uPulse', pulse); if (pulse > 0.01) requestAnimationFrame(step); else if (twin) twin.set('uPulse', 0); };
  step();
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
const ORDER = ['you', 'verify', 'match', 'path'];
let tab = 'you';
function go(next) {
  if (next !== 'you' && !st.cid) { toast('Save your skills first, then verify them.'); next = 'you'; }
  tab = next;
  $$('.pill button').forEach((b) => b.classList.toggle('on', b.dataset.tab === next));
  $$('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== next; });
  if (next === 'verify') loadVerify();
  if (next === 'match') loadMatch();
  if (next === 'path') loadPath();
  markDone();
}
function markDone() {
  const done = { you: !!st.cid, verify: !!st.profile && Object.values(st.profile.skills).some((s) => s.basis === 'verified'), match: !!st.role, path: !!st.path };
  $$('.pill button').forEach((b) => b.classList.toggle('done', !!done[b.dataset.tab]));
}
$$('.pill button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));

/* ---------------------------------------------------------------- 01 you */
function renderClaims() {
  const list = clear($('[data-claims]'));
  const names = Object.keys(st.claims);
  $('[data-claims-empty]').hidden = names.length > 0;
  for (const s of names) {
    const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': `${nm(s)} level` },
      LEVELS.map((lv) => h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(st.claims[s] === lv), class: st.claims[s] === lv ? 'on' : '',
        onclick: () => { st.claims[s] = lv; save(); renderClaims(); },
      }, lv)));
    list.append(h('li', { class: 'claim' },
      h('b', {}, nm(s)),
      seg,
      h('button', { type: 'button', class: 'x', 'aria-label': `Remove ${nm(s)}`, onclick: () => { delete st.claims[s]; save(); renderClaims(); } }, '×')));
  }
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
    st.path = null; st.fits = null;
    go('verify');
  } catch (e) { toast(e.message); } finally { saving = false; $('[data-save]').disabled = false; }
});

/* ---------------------------------------------------------------- 02 verify */
function showVerifyPart(part) {
  $('[data-verify-list]').hidden = part !== 'list';
  $('[data-test]').hidden = part !== 'test';
  $('[data-result]').hidden = part !== 'result';
}
async function loadVerify() {
  if (st.attempt) return;
  showVerifyPart('list');
  try {
    st.profile = await withCandidate(() => api(`/api/candidates/${st.cid}`));
    if (st.profile.github_username) $('[data-gh-user]').value = st.profile.github_username;
    renderVerify(); updateReadout(); markDone();
  } catch (e) { toast(e.message); }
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
    list.append(h('li', { class: 'vitem' },
      h('div', { class: 'name' }, nm(s.skill), h('span', { class: `badge ${tone}` }, s.badge.toLowerCase())),
      h('div', { class: 'meta' }, meta), h('div', { class: 'act' }, act)));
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
  const code = $('[data-t-code]');
  code.hidden = !q.code || q.type === 'debug'; code.textContent = q.code || '';
  const opts = clear($('[data-t-opts]'));
  const out = $('[data-t-out]'); const codein = $('[data-t-codein]');
  out.hidden = q.type !== 'output'; out.value = '';
  const isCode = q.type === 'code' || q.type === 'debug';
  codein.hidden = !isCode; codein.value = isCode ? (q.starter || q.code || '') : '';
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
$('[data-t-codein]').addEventListener('input', syncSubmit);
$('[data-t-codein]').addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget; const s = t.selectionStart; t.setRangeText('    ', s, t.selectionEnd, 'end'); syncSubmit(); }
});
for (const el of [$('[data-t-out]'), $('[data-t-codein]')]) el.addEventListener('paste', () => { st.meta.pastes++; });
document.addEventListener('visibilitychange', () => { if (document.hidden && st.attempt) st.meta.tab_switches++; });

function tick() {
  const left = Math.max(0, Math.round((st.deadline - Date.now()) / 1000));
  const t = $('[data-t-time]');
  t.textContent = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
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
    $('[data-res-ring]').style.setProperty('--p', String(Math.round(r.confidence || 0)));
    $('[data-res-conf]').textContent = Math.round(r.confidence || 0);
    $('[data-res-skill]').textContent = `${nm(r.skill)} · ${r.badge.toLowerCase()}`;
    $('[data-res-title]').textContent = r.demonstrated_level ? `You showed ${r.demonstrated_level}.` : 'No level shown yet.';
    $('[data-res-sub]').textContent = r.demonstrated_level && r.demonstrated_level !== r.claimed_level ? `You claimed ${r.claimed_level}. Your fit now uses the level you showed.` : `You claimed ${r.claimed_level}, and the test agrees.`;
    const split = clear($('[data-res-split]'));
    for (const [k, v] of [['Test', r.assessment_score], ['Evidence', r.verified_evidence_score ?? r.evidence_score], ['Consistency', r.consistency_score]]) split.append(h('div', {}, h('dt', {}, k), h('dd', {}, pct(v))));
    const weak = clear($('[data-res-weak]'));
    for (const m of (r.weaknesses?.missed_concepts || []).slice(0, 4)) weak.append(h('li', {}, m.study));
    $('[data-res-explain]').textContent = '';
    flash();
    api(`/api/verification/results/${r.result_id}/explain`, { method: 'POST', body: { use_ai: true } })
      .then((x) => { $('[data-res-explain]').textContent = x.summary || ''; })
      .catch(() => {});
    st.profile = await api(`/api/candidates/${st.cid}`).catch(() => st.profile);
    st.fits = null; st.path = null; updateReadout(); markDone();
  } catch (e) { toast(e.message); loadVerify(); }
}
$('[data-res-back]').addEventListener('click', () => loadVerify());
$('[data-res-next]').addEventListener('click', () => go('match'));

/* ---------------------------------------------------------------- 03 match */
async function loadMatch() {
  if (!st.fits) clear($('[data-fits]')).append(h('li', { class: 'loading' }, 'Scoring every role from your verified levels…'));
  try {
    const [ver, decl] = await withCandidate(() => Promise.all([
      api('/api/career/fit-all', { method: 'POST', body: { candidate_id: st.cid } }),
      api('/api/career/fit-all', { method: 'POST', body: { candidate_id: st.cid, trust_declared: true } }),
    ]));
    st.fits = Object.entries(ver.fits).map(([role, v]) => ({ role, v, d: decl.fits[role] ?? v })).sort((a, b) => b.v - a.v);
    if (!st.role || !ver.fits[st.role]) { st.role = st.fits[0].role; save(); }
    renderFits(); await loadGap(); updateReadout(); markDone();
  } catch (e) { toast(e.message); }
}
function renderFits() {
  const list = clear($('[data-fits]'));
  for (const f of st.fits) {
    const btn = h('button', { type: 'button', class: 'fit', 'aria-pressed': String(f.role === st.role), onclick: () => { st.role = f.role; st.path = null; save(); renderFits(); loadGap(); updateReadout(); } },
      h('span', {}, f.role),
      h('span', { class: 'pct' }, pct(f.v), h('small', {}, `claimed ${pct(f.d)}`)),
      h('i', { class: 'track' }), h('i', { class: 'claim-bar' }), h('i', { class: 'ver-bar' }));
    btn.querySelector('.claim-bar').style.width = `${f.d}%`;
    btn.querySelector('.ver-bar').style.width = `${f.v}%`;
    list.append(h('li', {}, btn));
  }
}
async function loadGap() {
  try {
    const box = $('[data-gap]'); box.hidden = false;
    clear($('[data-gaps]')).append(h('li', { class: 'loading' }, `Measuring your gaps for ${st.role}…`));
    st.path = await api('/api/career/reverse-engineer', { method: 'POST', body: { candidate_id: st.cid, role: st.role, hours_per_week: st.hpw, explain: false } });
    $('[data-gap-title]').textContent = `${st.role} · what the role needs`;
    const list = clear($('[data-gaps]'));
    const rows = [...st.path.role_skills].sort((a, b) => (a.status === 'meets') - (b.status === 'meets') || (b.importance - a.importance));
    for (const s of rows) list.append(h('li', {}, h('span', { class: `dot ${s.status}` }), h('span', {}, nm(s.skill)), h('span', { class: 'lv' }, `${lvl(s.current_level)} → ${s.required_level}`)));
    updateReadout(); markDone();
  } catch (e) { toast(e.message); }
}
$('[data-gap-next]').addEventListener('click', () => go('path'));

/* ---------------------------------------------------------------- 04 path */
const hpw = $('[data-hpw]');
hpw.value = st.hpw; $('[data-hpw-out]').textContent = `${st.hpw} h`;
let hpwTimer;
hpw.addEventListener('input', () => {
  st.hpw = +hpw.value; save(); $('[data-hpw-out]').textContent = `${st.hpw} h`;
  clearTimeout(hpwTimer); hpwTimer = setTimeout(() => { st.path = null; loadPath(); }, 350);
});
async function loadPath() {
  if (!st.role) { await loadMatch(); }
  if (!st.role) return;
  try {
    if (!st.path || st.path.role !== st.role) {
      clear($('[data-phases]')).append(h('li', { class: 'loading' }, 'Computing your shortest path…'));
      st.path = await withCandidate(() => api('/api/career/reverse-engineer', { method: 'POST', body: { candidate_id: st.cid, role: st.role, hours_per_week: st.hpw, explain: false } }));
    }
    renderPath(); updateReadout(); markDone();
  } catch (e) { toast(e.message); }
}
function renderPath() {
  const p = st.path;
  const title = clear($('[data-path-title]'));
  title.append(`${Math.round(p.total_hours)} hours to `, h('em', {}, p.role), '.');
  $('[data-path-sub]').textContent = `About ${Math.ceil(p.weeks)} weeks at ${st.hpw} h a week. ${p.compression?.statement || ''}`;
  const moves = clear($('[data-moves]'));
  for (const m of p.best_next_moves || []) moves.append(h('div', { class: 'move' }, h('span', { class: 'mono muted' }, 'Next move'), h('b', {}, nm(m.skill)), h('span', { class: 'g' }, `+${m.fit_gain_pct}% fit`), h('span', { class: 'h' }, `${Math.round(m.hours)} h${m.unlocks?.length ? ` · unlocks ${m.unlocks.map(nm).join(', ')}` : ''}`)));
  const phases = clear($('[data-phases]'));
  const byPhase = {};
  for (const s of p.steps) (byPhase[s.phase] ||= []).push(s);
  for (const ph of p.phases) {
    const steps = (byPhase[ph.phase] || []).map((s) => h('li', { class: 'step' },
      h('div', {}, h('b', {}, nm(s.skill)), h('span', { class: 'hrs' }, `${Math.round(s.effort_hours)} h · ${lvl(s.current_level)} → ${s.required_level}`)),
      h('div', { class: 'why' }, s.why),
      s.project ? h('div', { class: 'proj' }, `Build: ${s.project}`) : null));
    phases.append(h('li', { class: 'phase' }, h('header', {}, h('b', { class: 'mono' }, `Phase ${ph.phase}`), h('span', { class: 'mono muted' }, `${Math.round(ph.hours)} h`)), h('ol', { class: 'steps' }, steps)));
  }
  if (!p.steps.length) phases.append(h('li', { class: 'empty muted' }, 'Nothing left to learn for this role. Verify more skills to make that official.'));
}
$('[data-ask]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('[data-ask-q]').value.trim(); if (!q || !st.role) return;
  const out = clear($('[data-ask-a]')); out.textContent = 'Thinking…';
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
  setGlow(fit == null ? 0.08 : fit / 100);
}

/* ---------------------------------------------------------------- forget */
$('[data-forget]').addEventListener('click', async () => {
  if (!confirm('Delete your SkillTwin profile, test results and evidence from the server and this browser?')) return;
  try { if (st.cid) await api(`/api/candidates/${st.cid}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404 && e.status !== 401) { toast(e.message); return; } }
  store.clear(); location.reload();
});

/* ---------------------------------------------------------------- boot */
(async function boot() {
  renderClaims(); updateReadout();
  await wake();
  try {
    const [sk, ver] = await Promise.all([api('/api/skills'), api('/api/verification/skills')]);
    for (const s of sk.skills) st.taxonomy[s.canonical_name] = s.aliases;
    st.assessable = ver.assessable || [];
    const dl = clear($('[data-skill-list]'));
    for (const k of Object.keys(st.taxonomy).sort()) dl.append(h('option', { value: k }));
  } catch (e) { toast(e.message); }
  if (st.cid) {
    try { st.profile = await withCandidate(() => api(`/api/candidates/${st.cid}`)); updateReadout(); markDone(); } catch { /* shown when needed */ }
  }
})();
