// Sons d'interface synthétisés (aucun fichier audio à charger).
import { store } from './store.js';

let ctx = null;
let master = null;

function ensure() {
  if (!store.settings.sound) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  master.gain.value = 0.25 * store.settings.volume;
  return ctx;
}

// Débloque l'audio au premier geste (règle des navigateurs).
['pointerdown', 'keydown', 'touchstart'].forEach((t) => window.addEventListener(t, () => ensure(), { once: true, passive: true }));

function tone(freq, { at = 0, dur = 0.09, type = 'sine', vol = 0.5, to = null, attack = 0.005 } = {}) {
  const c = ensure(); if (!c) return;
  const t0 = c.currentTime + at;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}

const notes = (list, step = 0.08, opts = {}) => list.forEach((f, i) => tone(f, { at: i * step, dur: step * 1.6, ...opts }));

export const sfx = {
  tick: () => tone(1320, { dur: 0.035, vol: 0.18, type: 'triangle' }),
  select: () => { tone(660, { dur: 0.06, vol: 0.35, type: 'triangle' }); tone(990, { at: 0.05, dur: 0.08, vol: 0.35, type: 'triangle' }); },
  back: () => { tone(520, { dur: 0.06, vol: 0.3, type: 'triangle' }); tone(350, { at: 0.05, dur: 0.09, vol: 0.3, type: 'triangle' }); },
  pop: () => tone(300, { to: 900, dur: 0.12, vol: 0.4, type: 'sine' }),
  leave: () => tone(700, { to: 220, dur: 0.18, vol: 0.3, type: 'sine' }),
  whoosh: () => tone(200, { to: 600, dur: 0.16, vol: 0.12, type: 'sine', attack: 0.04 }),
  count: () => tone(1000, { dur: 0.05, vol: 0.3, type: 'square' }),
  go: () => notes([784, 1175], 0.09, { type: 'square', vol: 0.25 }),
  correct: () => notes([523, 659, 784, 1047], 0.07, { type: 'triangle', vol: 0.4 }),
  wrong: () => { tone(220, { dur: 0.18, vol: 0.3, type: 'sawtooth' }); tone(180, { at: 0.12, dur: 0.22, vol: 0.3, type: 'sawtooth' }); },
  win: () => notes([523, 659, 784, 1047, 784, 1047, 1319], 0.1, { type: 'triangle', vol: 0.45 }),
  emote: () => tone(880, { to: 1400, dur: 0.1, vol: 0.25 }),
  drop: () => tone(500, { to: 180, dur: 0.15, vol: 0.35, type: 'triangle' }),
};

export function buzz(pattern = 15) {
  if (store.settings.vibrate && navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* ignoré */ } }
}
