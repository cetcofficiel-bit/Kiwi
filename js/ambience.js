// Ambiance sonore synthétisée pour le Loup-Garou (aucun fichier audio) :
// nuit = vent + grillons + hurlements lointains ; jour = oiseaux.
import { audio, tone, noise } from './sfx.js';

let mode = null;
let nodes = [];
let timers = [];

function stopAll() {
  timers.forEach(clearTimeout); timers = [];
  const a = audio();
  for (const n of nodes) {
    try {
      if (n.gain && a) { n.gain.gain.setTargetAtTime(0.0001, a.ctx.currentTime, 0.6); setTimeout(() => { try { n.src.stop(); } catch { /* déjà arrêté */ } }, 2500); }
      else n.src?.stop();
    } catch { /* ignoré */ }
  }
  nodes = [];
}

const later = (ms, fn) => { timers.push(setTimeout(fn, ms)); };
const rnd = (a, b) => a + Math.random() * (b - a);

// Vent : bruit filtré dont la fréquence ondule lentement
function wind(vol = 0.05) {
  const a = audio(); if (!a) return;
  const { ctx } = a;
  const src = ctx.createBufferSource();
  src.buffer = a.noiseBuf(); src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 1.2;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lg = ctx.createGain(); lg.gain.value = 220;
  lfo.connect(lg); lg.connect(f.frequency);
  const g = ctx.createGain(); g.gain.value = 0.0001;
  g.gain.setTargetAtTime(vol, ctx.currentTime, 1.5);
  src.connect(f); f.connect(g); g.connect(a.out);
  src.start(); lfo.start();
  nodes.push({ src, gain: g }, { src: lfo });
}

function crickets() {
  if (mode !== 'night') return;
  const n = 2 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) tone(4300, { at: i * 0.07, dur: 0.035, vol: 0.035, type: 'square' });
  later(rnd(1400, 4200), crickets);
}

function distantHowl() {
  if (mode !== 'night') return;
  howl(0.12);
  later(rnd(16000, 30000), distantHowl);
}

function birds() {
  if (mode !== 'day') return;
  const base = rnd(2200, 3400);
  const n = 2 + ((Math.random() * 4) | 0);
  for (let i = 0; i < n; i++) tone(base, { at: i * 0.11, dur: 0.08, vol: 0.06, to: base * rnd(1.2, 1.6), type: 'sine' });
  later(rnd(1800, 5000), birds);
}

export const ambience = {
  set(next) {
    if (next === mode) return;
    stopAll();
    mode = next;
    if (!audio()) return;
    if (next === 'night') { wind(0.06); later(800, crickets); later(rnd(4000, 9000), distantHowl); }
    if (next === 'day') { wind(0.018); later(300, birds); }
  },
  stop() { mode = null; stopAll(); },
};

// Hurlement : glissando avec vibrato, deux voix
export function howl(vol = 0.3) {
  const a = audio(); if (!a) return;
  const { ctx } = a;
  const t0 = ctx.currentTime + 0.05;
  for (const [mul, v] of [[1, vol], [1.5, vol * 0.35]]) {
    const o = ctx.createOscillator(); o.type = 'sine';
    const f = (x) => x * mul;
    o.frequency.setValueAtTime(f(330), t0);
    o.frequency.exponentialRampToValueAtTime(f(560), t0 + 0.7);
    o.frequency.setValueAtTime(f(560), t0 + 1.6);
    o.frequency.exponentialRampToValueAtTime(f(300), t0 + 2.6);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.5;
    const vg = ctx.createGain(); vg.gain.value = 9 * mul;
    vib.connect(vg); vg.connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.4);
    g.gain.setValueAtTime(v, t0 + 1.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.7);
    o.connect(g); g.connect(a.out);
    o.start(t0); vib.start(t0); o.stop(t0 + 2.8); vib.stop(t0 + 2.8);
  }
}

// Cloche du village (annonce d'un mort)
export function bell(times = 1) {
  for (let i = 0; i < times; i++) {
    const at = i * 1.1;
    tone(196, { at, dur: 2.6, vol: 0.32, attack: 0.004 });
    tone(392 * 1.01, { at, dur: 1.8, vol: 0.14, attack: 0.004 });
    tone(523, { at, dur: 1.2, vol: 0.08, attack: 0.004 });
  }
}

// Coup de fusil du chasseur
export function shot() {
  noise({ dur: 0.5, vol: 0.9, freq: 900, q: 0.4, type: 'lowpass' });
  tone(90, { to: 40, dur: 0.4, vol: 0.5, type: 'triangle' });
}

// Bulles de potion
export function potion() {
  for (let i = 0; i < 6; i++) tone(rnd(500, 900), { at: i * 0.07, dur: 0.06, to: rnd(1000, 1600), vol: 0.12 });
}

// Coq au lever du jour (stylisé)
export function rooster() {
  [[600, 900, 0, 0.18], [900, 820, 0.2, 0.18], [820, 1100, 0.42, 0.5]].forEach(([f, to, at, dur]) => tone(f, { to, at, dur, vol: 0.12, type: 'sawtooth' }));
}

// Battement de cœur (vote serré)
export function heartbeat() {
  tone(70, { dur: 0.12, vol: 0.5, type: 'sine' });
  tone(60, { at: 0.22, dur: 0.14, vol: 0.4, type: 'sine' });
}
