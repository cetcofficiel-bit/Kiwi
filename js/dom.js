// Mini-moteur de rendu : h() crée des éléments, morph() met à jour le DOM
// existant sans tout recréer (les animations ne se rejouent pas, la saisie
// en cours est conservée).

const kebab = (s) => (s.startsWith('--') ? s : s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()));

export function on(el, type, fn) {
  el._h = el._h || {};
  if (!(type in el._h)) el.addEventListener(type, (e) => el._h[type] && el._h[type](e));
  el._h[type] = fn;
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') on(el, k.slice(2).toLowerCase(), v);
      else if (k === 'class') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
      else if (k === 'style' && typeof v === 'object') {
        el.setAttribute('style', Object.entries(v).filter(([, x]) => x != null).map(([sk, sv]) => `${kebab(sk)}:${sv}`).join(';'));
      } else if (k === 'html') el.innerHTML = v;
      else if (k === 'value') { el.value = v; el.setAttribute('value', v); }
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false || k === true) continue;
    if (Array.isArray(k)) append(el, k);
    else if (k instanceof Node) el.appendChild(k);
    else el.appendChild(document.createTextNode(String(k)));
  }
}

export const icon = (svg, cls = 'ico') => h('span', { class: cls, 'aria-hidden': 'true', html: svg });

const sameKind = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || a.tagName === b.tagName);
const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') : null);

export function morph(from, to) {
  // attributs
  for (const a of [...from.attributes]) if (!to.hasAttribute(a.name)) from.removeAttribute(a.name);
  for (const a of [...to.attributes]) if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
  // écouteurs
  if (from._h) for (const t of Object.keys(from._h)) if (!to._h || !(t in to._h)) from._h[t] = null;
  if (to._h) for (const [t, fn] of Object.entries(to._h)) on(from, t, fn);
  // valeurs de formulaire
  if ((from.tagName === 'INPUT' || from.tagName === 'TEXTAREA') && to.hasAttribute('value')) {
    if (document.activeElement !== from && from.value !== to.value) from.value = to.value;
  }
  if (from.tagName === 'INPUT' && (from.type === 'checkbox' || from.type === 'radio')) from.checked = to.hasAttribute('checked');
  if (from.hasAttribute('data-keep')) return;
  if (to.hasAttribute('data-html')) { if (from.innerHTML !== to.innerHTML) from.innerHTML = to.innerHTML; return; }
  morphChildren(from, to);
}

function morphChildren(parent, to) {
  const newKids = [...to.childNodes];
  const oldKids = [...parent.childNodes];
  const keyed = new Map();
  const unkeyed = [];
  for (const n of oldKids) { const k = keyOf(n); if (k) keyed.set(k, n); else unkeyed.push(n); }
  let ui = 0;
  const used = new Set();
  newKids.forEach((nn, i) => {
    const k = keyOf(nn);
    let match = null;
    if (k) {
      const c = keyed.get(k);
      if (c && sameKind(c, nn)) match = c;
    } else {
      const c = unkeyed[ui];
      if (c) { ui++; if (sameKind(c, nn)) match = c; }
    }
    let node = nn;
    if (match) {
      used.add(match);
      if (match.nodeType === 1) morph(match, nn);
      else if (match.data !== nn.data) match.data = nn.data;
      node = match;
    }
    const cur = parent.childNodes[i];
    if (cur !== node) parent.insertBefore(node, cur || null);
  });
  for (const n of oldKids) if (!used.has(n) && n.parentNode === parent) parent.removeChild(n);
}

// Remplace le contenu de `container` par `el` en le "morphant" si possible.
export function render(container, el) {
  const cur = container.firstElementChild;
  if (cur && sameKind(cur, el) && keyOf(cur) === keyOf(el)) morph(cur, el);
  else { container.textContent = ''; container.appendChild(el); }
  return container.firstElementChild;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
