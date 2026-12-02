// Navigation façon console : flèches / manette, curseur lumineux qui glisse
// d'un élément à l'autre, A = valider, B = retour.
import { sfx } from './sfx.js';

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]):not([type=hidden]), textarea, select, [tabindex="0"]';
let mode = 'pointer';
let glider;
let backHandler = () => history.back();

export function setBackHandler(fn) { backHandler = fn; }

function setMode(m) {
  if (mode === m) return;
  mode = m;
  document.body.dataset.input = m;
  window.dispatchEvent(new CustomEvent('kiwi:input', { detail: m }));
}
export const inputMode = () => mode;

function visible(el) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none' && !el.closest('[inert],[aria-hidden="true"]');
}

function scope() {
  const modals = [...document.querySelectorAll('.modal-root')];
  return modals.length ? modals[modals.length - 1] : document.getElementById('app');
}

function candidates() {
  return [...scope().querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[data-nonav]') && visible(el));
}

function move(dir) {
  const list = candidates();
  if (!list.length) return;
  const cur = document.activeElement;
  if (!cur || !list.includes(cur)) { focusEl(list.find((e) => e.matches('[data-autofocus]')) || list[0]); return; }
  const a = cur.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of list) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const dx = bx - ax, dy = by - ay;
    let main, cross;
    if (dir === 'left') { if (b.right > a.left + 4 && dx >= -4) continue; main = -dx; cross = Math.abs(dy); }
    else if (dir === 'right') { if (b.left < a.right - 4 && dx <= 4) continue; main = dx; cross = Math.abs(dy); }
    else if (dir === 'up') { if (b.bottom > a.top + 4 && dy >= -4) continue; main = -dy; cross = Math.abs(dx); }
    else { if (b.top < a.bottom - 4 && dy <= 4) continue; main = dy; cross = Math.abs(dx); }
    if (main <= 0) continue;
    const score = main + cross * 2.2;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) focusEl(best);
}

function focusEl(el) {
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  sfx.tick();
}

function isTyping(el) {
  return el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'color'].includes(el.type)));
}

function onKey(e) {
  const dirs = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const typing = isTyping(document.activeElement);
  if (dirs[e.key]) {
    if (typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return;
    if (document.activeElement?.type === 'range' || document.activeElement?.getAttribute('role') === 'slider') return;
    setMode('key');
    e.preventDefault();
    move(dirs[e.key]);
  } else if (e.key === 'Escape') {
    if (typing) { document.activeElement.blur(); return; }
    setMode('key');
    sfx.back();
    backHandler();
  } else if (e.key === 'Tab') setMode('key');
}

// Manette (Gamepad API)
const pad = { last: {}, t: 0 };
function pollPad(t) {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  if (pads.length) {
    const g = pads[0];
    const ax = g.axes[0] || 0, ay = g.axes[1] || 0;
    const state = {
      up: g.buttons[12]?.pressed || ay < -0.6, down: g.buttons[13]?.pressed || ay > 0.6,
      left: g.buttons[14]?.pressed || ax < -0.6, right: g.buttons[15]?.pressed || ax > 0.6,
      a: g.buttons[0]?.pressed, b: g.buttons[1]?.pressed,
    };
    for (const d of ['up', 'down', 'left', 'right']) {
      if (state[d] && (!pad.last[d] || t - pad.t > 170)) {
        if (!pad.last[d] || t - pad.t > 170) { setMode('pad'); move(d); pad.t = t; }
      }
    }
    if (state.a && !pad.last.a) { setMode('pad'); const el = document.activeElement; if (el && el !== document.body) { el.click(); } }
    if (state.b && !pad.last.b) { setMode('pad'); sfx.back(); backHandler(); }
    pad.last = state;
  }
  requestAnimationFrame(pollPad);
}

// Curseur lumineux
function placeGlider() {
  const el = document.activeElement;
  const show = (mode === 'key' || mode === 'pad') && el && el !== document.body && el.closest('#app, .modal-root');
  if (!show) { glider.classList.remove('on'); return; }
  const r = el.getBoundingClientRect();
  const st = getComputedStyle(el);
  glider.style.transform = `translate(${r.left - 6}px, ${r.top - 6}px)`;
  glider.style.width = `${r.width + 12}px`;
  glider.style.height = `${r.height + 12}px`;
  glider.style.borderRadius = `calc(${st.borderTopLeftRadius} + 6px)`;
  glider.classList.add('on');
}

export function initNav() {
  glider = document.getElementById('glider');
  document.body.dataset.input = mode;
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', (e) => setMode(e.pointerType === 'touch' ? 'touch' : 'pointer'), { passive: true });
  window.addEventListener('mousemove', () => { if (mode === 'key' || mode === 'pad') setMode('pointer'); }, { passive: true });
  window.addEventListener('gamepadconnected', () => setMode('pad'));
  requestAnimationFrame(pollPad);
  (function loop() { placeGlider(); requestAnimationFrame(loop); })();
}

// Donne le focus au premier élément utile d'une nouvelle page (clavier/manette).
export function autofocus(root) {
  if (mode !== 'key' && mode !== 'pad') return;
  const el = root.querySelector('[data-autofocus]') || root.querySelector(FOCUSABLE);
  if (el && !root.contains(document.activeElement)) el.focus({ preventScroll: true });
}
