import { h, icon, $ } from './dom.js';
import { store } from './store.js';
import { initNav, setBackHandler, autofocus, inputMode } from './nav.js';
import { sfx } from './sfx.js';
import { avatar } from './avatar.js';
import { I, startTicker } from './ui.js';
import home, { KIWI_SVG } from './views/home.js';
import join from './views/join.js';
import profile from './views/profile.js';
import settings from './views/settings.js';
import roomView, { currentRoom, leaveGuard } from './views/room.js';
import { makeCode } from './room.js';
import { confirmBox } from './ui.js';
import { initPWA } from './pwa.js';

const ROUTES = [
  [/^#?\/?$/, home],
  [/^#\/join$/, join],
  [/^#\/profile$/, profile],
  [/^#\/settings$/, settings],
  [/^#\/r\/([A-Za-z]{4})(?:\/(\w+))?$/, roomView, (m) => ({ code: m[1].toUpperCase(), game: m[2] })],
  [/^#\/tv\/([A-Za-z]{4})$/, roomView, (m) => ({ code: m[1].toUpperCase(), tv: true })],
];

const NAV = [
  { id: 'home', label: 'Jouer', href: '#/', ico: I.play },
  { id: 'join', label: 'Rejoindre', href: '#/join', ico: I.join },
  { id: 'profile', label: 'Profil', href: '#/profile', ico: null },
  { id: 'settings', label: 'Réglages', href: '#/settings', ico: I.gear },
];

let cleanup = null;
let current = null;
let currentHash = null;
let restoring = false;

function shell() {
  const me = store.profile;
  const app = $('#app');
  app.textContent = '';
  app.appendChild(h('div', { class: 'shell' },
    h('nav', { class: 'side glass', 'aria-label': 'Navigation principale' },
      h('a', { class: 'logo', href: '#/', 'aria-label': 'Kiwi, accueil' },
        h('span', { class: 'logo-art spin-slow', 'aria-hidden': 'true', html: KIWI_SVG }), h('span', { class: 'logo-txt' }, 'kiwi')),
      h('div', { class: 'side-items' }, NAV.map((n) => h('a', { class: 'side-item', href: n.href, 'data-nav-id': n.id, onClick: () => sfx.select() },
        n.ico ? icon(n.ico) : h('span', { class: 'ico av-ico' }, avatar(me, 34)), h('span', null, n.label))))),
    h('div', { class: 'stage' },
      h('header', { class: 'topbar' },
        h('div', { class: 'tb-title glass' }, h('span', { class: 'tb-ico', id: 'tb-ico' }), h('span', { id: 'tb-title' }, 'Kiwi')),
        h('div', { class: 'tb-hints glass', id: 'tb-hints', 'aria-hidden': 'true' }),
        h('div', { class: 'tb-status glass' }, h('span', { class: 'net-dot', id: 'net-dot', title: 'Connexion' }), h('span', { id: 'clock' }, ''))),
      h('main', { id: 'view', class: 'view', tabindex: '-1' }))));
  updateHints();
  tickClock();
}

function updateHints() {
  const el = $('#tb-hints');
  if (!el) return;
  const m = inputMode();
  el.textContent = '';
  const k = (key, label) => h('span', { class: 'hint' }, h('kbd', null, key), label);
  if (m === 'pad') el.append(k('A', 'Valider'), k('B', 'Retour'), k('✥', 'Naviguer'));
  else if (m === 'touch') el.append(h('span', { class: 'hint' }, 'Touche pour jouer'));
  else el.append(k('Entrée', 'Valider'), k('Échap', 'Retour'), k('← →', 'Naviguer'));
}

function tickClock() {
  const c = $('#clock');
  if (c) c.textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const dot = $('#net-dot');
  if (dot) dot.classList.toggle('off', !navigator.onLine);
}

function match(hash) {
  for (const [re, view, params] of ROUTES) {
    const m = hash.match(re);
    if (m) return { view, params: params ? params(m) : {} };
  }
  return { view: home, params: {} };
}

async function route() {
  const hash = location.hash || '#/';
  if (restoring) { restoring = false; return; }
  // "#/tv" seul : on crée un salon pour cet écran
  if (/^#\/tv\/?$/.test(hash)) { location.replace(`#/tv/${makeCode()}`); return; }
  // Retour arrière (geste Android, bouton Précédent…) en pleine partie : on demande avant de quitter
  if (current === roomView && hash !== currentHash && !leaveGuard.ok && ['game', 'intro'].includes(currentRoom?.state?.phase)) {
    const ok = await confirmBox('Quitter la partie ?', 'La partie continuera sans toi.', 'Quitter');
    if (!ok) { restoring = true; location.hash = currentHash; return; }
  }
  leaveGuard.ok = false;
  let { view, params } = match(hash);
  if (!store.profile && view !== profile && !params.tv) { params = { next: hash }; view = profile; }
  if (!$('.shell')) shell();
  // rafraîchit l'avatar du menu si le profil a changé
  const av = $('.av-ico');
  if (av && store.profile) { av.textContent = ''; av.appendChild(avatar(store.profile, 34)); }

  const el = $('#view');
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  if (current && store.settings.motion) {
    el.classList.add('leaving');
    await new Promise((r) => setTimeout(r, 160));
  }
  el.classList.remove('leaving');
  el.textContent = '';
  el.scrollTop = 0;
  const page = h('div', { class: `page page-${view.nav}` });
  el.appendChild(page);
  current = view;
  currentHash = hash;
  document.body.classList.toggle('tv-page', !!params.tv);
  cleanup = view.mount(page, params) || null;

  $('#tb-title').textContent = params.tv ? `Écran du salon ${params.code}` : view === roomView ? `Salon ${params.code}` : view.title;
  $('#tb-ico').innerHTML = view.icon || '';
  document.body.classList.toggle('in-room', view === roomView);
  document.title = view === roomView ? `Salon ${params.code} · Kiwi` : `${view.title} · Kiwi`;
  document.querySelectorAll('.side-item').forEach((a) => a.classList.toggle('active', a.dataset.navId === view.nav));
  sfx.whoosh();
  requestAnimationFrame(() => autofocus(page));
}

// Effet "tilt" 3D + reflet sur les cartes
function initTilt() {
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !store.settings.motion) return;
    const t = e.target.closest?.('.tilt');
    document.querySelectorAll('.tilt.tilting').forEach((x) => { if (x !== t) { x.classList.remove('tilting'); x.style.removeProperty('--rx'); x.style.removeProperty('--ry'); } });
    if (!t) return;
    const r = t.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    t.classList.add('tilting');
    t.style.setProperty('--rx', `${((0.5 - py) * 10).toFixed(2)}deg`);
    t.style.setProperty('--ry', `${((px - 0.5) * 12).toFixed(2)}deg`);
    t.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    t.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
  }, { passive: true });
  // petit son quand la souris passe sur un élément interactif
  let lastHover = null;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const t = e.target.closest?.('.tile, .hero-card, .side-item, .pick, .answer, .vote-card, .word-choice');
    if (t && t !== lastHover && !t.disabled) { lastHover = t; sfx.tick(); }
    if (!t) lastHover = null;
  });
}

function boot() {
  document.documentElement.dataset.motion = store.settings.motion ? 'on' : 'off';
  initPWA();
  initNav();
  initTilt();
  startTicker();
  setBackHandler(() => {
    const modal = [...document.querySelectorAll('.modal-root')].pop();
    if (modal) { modal._close?.(); return; }
    if (current === roomView) { $('.room-bar .icon-btn.danger')?.click(); return; }
    if ((location.hash || '#/') !== '#/') location.hash = '#/';
  });
  window.addEventListener('kiwi:input', updateHints);
  // Sur téléphone : le champ où l'on tape reste visible au-dessus du clavier
  document.addEventListener('focusin', (e) => {
    const t = e.target;
    if (inputMode() !== 'touch' || !t.matches?.('input:not([type=range]), textarea')) return;
    setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320);
  });
  window.addEventListener('hashchange', route);
  window.addEventListener('online', tickClock);
  window.addEventListener('offline', tickClock);
  setInterval(tickClock, 10000);
  route();
}

boot();
