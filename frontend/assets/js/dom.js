// Tiny DOM helpers. Text always goes in through textContent, never innerHTML.
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

let toastTimer;
export function toast(msg, ms = 4200) {
  const t = $('[data-toast]');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

export const cap = (s) => String(s || '').replace(/\b\w/g, (m) => m.toUpperCase());
const SPECIAL = { sql: 'SQL', aws: 'AWS', 'ci/cd': 'CI/CD', 'rest apis': 'REST APIs', 'power bi': 'Power BI', r: 'R', numpy: 'NumPy', 'scikit-learn': 'scikit-learn', javascript: 'JavaScript', linux: 'Linux', git: 'Git', docker: 'Docker', excel: 'Excel', tableau: 'Tableau', pandas: 'pandas', python: 'Python', java: 'Java' };
// Display name for a skill: keeps acronyms and brand spellings right.
export const nm = (s) => SPECIAL[String(s).toLowerCase()] || cap(s);
// "none" means the skill isn't on the profile yet.
export const lvl = (l) => (!l || l === 'None' ? 'none yet' : l);
export const pct = (n) => (n == null || Number.isNaN(+n) ? '–' : `${Math.round(+n)}%`);
