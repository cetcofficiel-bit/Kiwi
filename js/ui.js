// Petits composants partagés.
import { h, icon } from './dom.js';
import { avatar } from './avatar.js';
import { sfx } from './sfx.js';

export const I = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="12" rx="6"/><path d="M7 11v4M5 13h4"/><circle cx="16" cy="12" r="1" fill="currentColor"/><circle cx="18" cy="14" r="1" fill="currentColor"/></svg>',
  join: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.2-7 8-7s7 2.5 8 7"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="3"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  crown: '<svg viewBox="0 0 24 24"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="#FFB020" stroke="#9A6300" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12l16-8-6 16-3-6z"/></svg>',
  door: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h8M10 12h11M18 9l3 3-3 3"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  trophy: '<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z" fill="#FFB020" stroke="#9A6300" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3" fill="none" stroke="#9A6300" stroke-width="1.6" stroke-linecap="round"/><path d="M10 14h4l1 4H9z" fill="#FFB020" stroke="#9A6300" stroke-width="1.6" stroke-linejoin="round"/><rect x="7" y="18" width="10" height="3" rx="1.5" fill="#9A6300"/></svg>',
  qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 14h3v3M21 14v.01M14 21h3M21 18v3M17.5 17.5h.01"/></svg>',
  scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10"/></svg>',
  tv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="13" rx="3"/><path d="M8 21h8M12 17v4"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/></svg>',
  eraser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21h13M4 15l9-9 6 6-9 9H8z"/></svg>',
};

export function btn(label, onClick, { cls = '', ico = null, attrs = {} } = {}) {
  return h('button', { class: `btn ${cls}`, type: 'button', onClick: (e) => { sfx.select(); onClick?.(e); }, ...attrs }, ico ? icon(ico) : null, label != null ? h('span', null, label) : null);
}

export function chip(p, { you = false, host = false, extra = null, size = 44, key } = {}) {
  return h('div', { class: 'pchip', 'data-key': key || (p ? `p-${p.id}` : null), 'data-pid': p?.id },
    h('span', { class: 'pchip-av' }, avatar(p, size), host ? icon(I.crown, 'crown') : null),
    h('span', { class: 'pchip-name' }, p?.name || '???', you ? h('em', null, ' (toi)') : null),
    p?.platform === 'numworks' ? h('span', { class: 'calc-badge', title: 'Joue sur une calculatrice NumWorks' }, 'NumWorks') : null,
    extra);
}

// Compte à rebours : mis à jour par un ticker global (pas de re-rendu).
export function timer(room, deadline, totalMs, { big = false } = {}) {
  const until = deadline + room.offset;
  const rem = Math.max(0, until - Date.now());
  return h('div', { class: `timer${big ? ' big' : ''}`, role: 'timer', 'data-until': String(until), 'data-total': String(totalMs), style: { '--p': (rem / totalMs).toFixed(3) } },
    h('span', { class: 't' }, String(Math.ceil(rem / 1000))));
}

let ticking = false;
export function startTicker() {
  if (ticking) return; ticking = true;
  setInterval(() => {
    const now = Date.now();
    for (const el of document.querySelectorAll('[data-until]')) {
      const rem = Math.max(0, Number(el.dataset.until) - now);
      const total = Number(el.dataset.total) || 1;
      el.style.setProperty('--p', (rem / total).toFixed(3));
      const sec = Math.ceil(rem / 1000);
      const t = el.querySelector('.t');
      if (t && t.textContent !== String(sec)) {
        t.textContent = String(sec);
        if (sec > 0 && sec <= 3 && el.isConnected && !el.closest('[data-quiet]')) sfx.count();
      }
      el.classList.toggle('urgent', rem > 0 && rem <= 5000);
    }
  }, 100);
}

export function pill(text, cls = '') { return h('span', { class: `pill ${cls}` }, text); }

// Modale de confirmation (la navigation clavier/manette reste dedans).
export function confirmBox(title, text, okLabel = 'Oui', cancelLabel = 'Annuler') {
  return new Promise((resolve) => {
    const close = (v) => { root.classList.add('out'); setTimeout(() => root.remove(), 200); resolve(v); };
    const root = h('div', { class: 'modal-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'modal glass pop' },
        h('h2', null, title), text ? h('p', null, text) : null,
        h('div', { class: 'row gap center' },
          btn(cancelLabel, () => close(false), { cls: 'ghost', attrs: { 'data-autofocus': '1' } }),
          btn(okLabel, () => close(true), { cls: 'danger' }))));
    root.addEventListener('click', (e) => { if (e.target === root) close(false); });
    root._close = () => close(false);
    document.body.appendChild(root);
    setTimeout(() => root.querySelector('[data-autofocus]')?.focus(), 30);
  });
}

// Encodage léger des infos secrètes (mots, bonnes réponses) dans l'état partagé.
export const pack = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).split('').reverse().join('');
export const unpack = (s) => { try { return JSON.parse(decodeURIComponent(escape(atob(s.split('').reverse().join(''))))); } catch { return null; } };

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]/g, '');

export function lev(a, b) {
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
