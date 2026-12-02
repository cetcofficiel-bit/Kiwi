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

// Bruit blanc filtré (cartes qui claquent, souffle…)
let noiseBuf = null;
export function noise({ at = 0, dur = 0.08, vol = 0.4, freq = 2500, q = 0.8, type = 'bandpass', attack = 0.003 } = {}) {
  const c = ensure(); if (!c) return;
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t0 = c.currentTime + at;
  const src = c.createBufferSource();
  src.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
}

// Accès bas niveau pour l'ambiance sonore (Loup-Garou).
export function audio() { const c = ensure(); return c ? { ctx: c, out: master, noiseBuf: () => { noise({ vol: 0.0001, dur: 0.01 }); return noiseBuf; } } : null; }
export { tone };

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
  card: () => { noise({ dur: 0.07, vol: 0.5, freq: 3200, q: 0.7 }); tone(180, { dur: 0.06, vol: 0.25, type: 'triangle' }); },
  deal: () => noise({ dur: 0.12, vol: 0.22, freq: 1800, q: 0.5, attack: 0.02 }),
  folle: () => notes([659, 880, 1175, 1568], 0.06, { type: 'square', vol: 0.22 }),
  penalty: () => { tone(330, { to: 160, dur: 0.3, vol: 0.3, type: 'sawtooth' }); noise({ at: 0.05, dur: 0.2, vol: 0.2, freq: 600 }); },
  drop: () => tone(500, { to: 180, dur: 0.15, vol: 0.35, type: 'triangle' }),
};

export function buzz(pattern = 15) {
  if (store.settings.vibrate && navigator.vibrate) { try { navigator.vibrate(pattern); } catch { /* ignoré */ } }
}
