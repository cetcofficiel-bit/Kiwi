// Effets visuels : confettis, toasts, bulles au-dessus des avatars.
import { h } from './dom.js';
import { store } from './store.js';

const COLORS = ['#5CB83F', '#FFB020', '#FF8A3D', '#4C8DFF', '#F0466A', '#A78BFA', '#5EEAD4'];

export function confetti(amount = 140) {
  if (!store.settings.motion) return;
  const cv = h('canvas', { class: 'confetti', 'aria-hidden': 'true' });
  document.body.appendChild(cv);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = (cv.width = innerWidth * dpr), H = (cv.height = innerHeight * dpr);
  const c = cv.getContext('2d');
  const parts = Array.from({ length: amount }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35,
    vx: (Math.random() - 0.5) * 22 * dpr, vy: (-Math.random() * 22 - 8) * dpr,
    r: (5 + Math.random() * 7) * dpr, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
    col: COLORS[(Math.random() * COLORS.length) | 0], shape: Math.random() < 0.5,
  }));
  const t0 = performance.now();
  (function frame(t) {
    const life = (t - t0) / 2600;
    c.clearRect(0, 0, W, H);
    for (const p of parts) {
      p.vy += 0.55 * dpr; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.a += p.va;
      c.save(); c.globalAlpha = Math.max(0, 1 - life); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = p.col;
      if (p.shape) c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); else { c.beginPath(); c.arc(0, 0, p.r / 1.4, 0, 7); c.fill(); }
      c.restore();
    }
    if (life < 1) requestAnimationFrame(frame); else cv.remove();
  })(t0);
}

export function toast(msg, kind = 'info') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = h('div', { class: `toast toast-${kind}`, role: 'status' }, msg);
  box.appendChild(t);
  setTimeout(() => t.classList.add('out'), 2600);
  setTimeout(() => t.remove(), 3000);
}

// Petite bulle façon "statut" au-dessus d'un élément (avatar).
export function bubbleAt(target, text) {
  if (!target) return;
  const r = target.getBoundingClientRect();
  const b = h('div', { class: 'float-bubble', style: { left: `${r.left + r.width / 2}px`, top: `${r.top - 6}px` } }, text);
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 2200);
}

// Fait "trembler" un élément (mauvaise réponse...).
export function shake(el) {
  if (!el || !store.settings.motion) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
}

// Grande annonce animée entre deux phases ("Question 5", "Place au vote !"…).
// Elle ne bloque pas les clics : le jeu reste jouable dessous.
export function splash({ title, sub = '', color = '#5CB83F', ms = 1500 }) {
  document.querySelectorAll('.splash').forEach((x) => x.remove());
  const motion = store.settings.motion;
  const el = h('div', { class: `splash ${motion ? '' : 'calm'}`, style: { '--c': color, '--ms': `${ms}ms` }, 'aria-live': 'polite' },
    h('div', { class: 'splash-band' },
      h('div', { class: 'splash-title' }, title),
      sub ? h('div', { class: 'splash-sub' }, sub) : null));
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms + 50);
}
