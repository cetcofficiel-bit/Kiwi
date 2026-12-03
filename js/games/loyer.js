// LOYER MYSTÈRE : une annonce d'appartement (ville, quartier, surface, étage, meublé…),
// chacun devine le loyer mensuel. Plus on est proche, plus on marque.
// Les annonces sont imaginées par le jeu ; les loyers sont calculés à partir des loyers
// moyens réels au m² (charges comprises) observés en 2025 dans les villes de plus de
// 100 000 habitants (Observatoire LocService 2026), corrigés selon le logement.
import { h } from '../dom.js';
import { timer, pack, unpack } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { shake, toast } from '../fx.js';

const REVEAL = 7000;
let lastKey = '';
let draft = { key: '', val: '' };

// Loyer moyen au m², charges comprises, 2025 (Observatoire LocService 2026)
export const CITIES = [
  ['Paris', 39.26], ['Boulogne-Billancourt', 35.17], ['Montreuil', 26.49], ['Nice', 24.01, 1], ['Saint-Denis', 23.74],
  ['Argenteuil', 22.33], ['Aix-en-Provence', 21.92], ['Annecy', 21.04], ['Lyon', 20.46], ['Bordeaux', 20.12],
  ['Villeurbanne', 20.04], ['Montpellier', 19.68], ['Lille', 18.96], ['Nantes', 18.8], ['Marseille', 18.78, 1],
  ['Strasbourg', 18.2], ['Rennes', 17.74], ['Toulouse', 17.6], ['Amiens', 17.1], ['Angers', 16.85], ['Dijon', 16.73],
  ['Rouen', 16.6], ['Grenoble', 16.41], ['Tours', 16.38], ['Caen', 16.07], ['Reims', 15.97], ['Besançon', 15.89],
  ['Toulon', 15.5, 1], ['Metz', 15], ['Nancy', 14.96], ['Le Havre', 14.83, 1], ['Nîmes', 14.79], ['Orléans', 14.51],
  ['Clermont-Ferrand', 14.33], ['Brest', 14.32, 1], ['Le Mans', 13.68], ['Perpignan', 12.75], ['Mulhouse', 12.75],
  ['Limoges', 12.72], ['Saint-Étienne', 11.41],
];

const QUARTIERS = [
  ['Hyper-centre', 1.08], ['Centre historique', 1.07], ['Quartier de la gare', 1], ['Quartier résidentiel calme', 1],
  ['Près de l’université', 0.97], ['Quartier qui monte', 0.98], ['Périphérie, bien desservie', 0.92], ['Quartier pavillonnaire', 0.94],
];
const TYPES = [
  // nom, pièces, surface min-max, poids
  ['Studio', 1, 14, 30, 3], ['T2', 2, 30, 52, 4], ['T3', 3, 50, 78, 3], ['T4', 4, 70, 100, 2], ['T5', 5, 95, 135, 1],
];
const FACADES = ['#F3D9B1', '#E9C7A2', '#D7E3EA', '#F1E4C8', '#E6B8A2', '#CFE0C3', '#EEDFE9', '#DCD3C4'];
const ROOFS = ['#8A4B3A', '#5B6B7A', '#7B5E57', '#46505A'];

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
function weighted(list, w) { let t = list.reduce((s, x) => s + w(x), 0) * Math.random(); for (const x of list) { t -= w(x); if (t <= 0) return x; } return list[0]; }
function gauss() { return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }

// Une annonce imaginée et son loyer « réaliste »
export function makeListing(used = new Set()) {
  let city;
  do { city = pick(CITIES); } while (used.has(city[0]) && used.size < CITIES.length);
  used.add(city[0]);
  const [name, perM2, coast] = city;
  const [type, rooms, smin, smax] = weighted(TYPES, (t) => t[4]);
  const surface = Math.round(rnd(smin, smax));
  const q = coast && Math.random() < 0.3 ? ['Bord de mer', 1.1] : pick(QUARTIERS);
  const floors = 3 + ((Math.random() * 5) | 0);
  const floor = Math.random() < 0.15 ? 0 : 1 + ((Math.random() * (floors - 1)) | 0);
  const furnished = Math.random() < (rooms === 1 ? 0.6 : 0.3);
  const lift = floor >= 3 ? Math.random() < 0.7 : Math.random() < 0.3;
  const balcony = Math.random() < 0.25;
  const terrace = !balcony && Math.random() < 0.1;
  const parking = Math.random() < 0.25;
  const cellar = Math.random() < 0.3;
  const dpe = weighted(['A', 'B', 'C', 'D', 'E', 'F', 'G'], (l) => ({ A: 1, B: 2, C: 5, D: 7, E: 5, F: 3, G: 2 })[l]);
  let k = q[1];
  k *= Math.pow(surface / 45, -0.22);           // le m² coûte plus cher dans les petites surfaces
  if (furnished) k *= 1.1;
  if (floor === 0) k *= 0.95;
  if (floor === floors - 1 && floor > 0) k *= 1.03;
  if (floor >= 4 && !lift) k *= 0.96;
  if (balcony) k *= 1.03;
  if (terrace) k *= 1.07;
  if (parking) k *= 1.04;
  if (cellar) k *= 1.01;
  if ('AB'.includes(dpe)) k *= 1.02;
  if ('FG'.includes(dpe)) k *= 0.95;
  k *= 1 + Math.max(-0.1, Math.min(0.1, gauss() * 0.05));  // chaque annonce a sa part de hasard
  const rent = Math.max(150, Math.round((perM2 * surface * k) / 5) * 5);
  const listing = {
    city: name, quartier: q[0], type, rooms, surface, floor, floors, furnished, lift, balcony, terrace, parking, cellar, dpe,
    look: { facade: pick(FACADES), roof: pick(ROOFS), cols: 3 + ((Math.random() * 2) | 0), win: (Math.random() * 3) | 0 },
  };
  return { listing, rent, perM2 };
}

// Points : 1 000 si on est à moins de 3 %, puis on perd 20 points par % d'écart (0 à 50 %)
export function pointsFor(guess, truth) {
  const pct = Math.abs(guess - truth) / truth;
  if (pct <= 0.03) return 1000;
  return Math.max(0, Math.round(1000 * (1 - pct * 2)));
}

export const euros = (n) => `${Math.round(n).toLocaleString('fr-FR')} €`;
const parse = (s) => {
  const t = String(s).replace(/[\s  €]/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$/.test(t)) return NaN;
  return Number(t);
};
const floorName = (f) => (f === 0 ? 'Rez-de-chaussée' : f === 1 ? '1er étage' : `${f}e étage`);

export default {
  id: 'loyer', name: 'Loyer Mystère', color: '#B5543B', min: 1, max: 10, tag: 'Immobilier · 1 à 10',
  desc: 'Une annonce d’appartement, un loyer caché : devine combien ça coûte par mois. Le plus proche rafle les points !',
  icon: '<svg viewBox="0 0 100 100"><path d="M14 48 50 18l36 30v38H14z" fill="#fff"/><path d="M8 50 50 14l42 36" stroke="#FFE27A" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 46a14 14 0 1 0 0 22M38 54h18M38 61h18" stroke="#B5543B" stroke-width="6" fill="none" stroke-linecap="round"/></svg>',
  settings: [
    { key: 'rounds', label: 'Annonces', options: [5, 8, 10], def: 5 },
    { key: 'time', label: 'Temps', options: [20, 30, 45], def: 30, unit: ' s' },
  ],

  async start(ctx) {
    const n = ctx.settings.rounds || 5;
    const used = new Set();
    const all = Array.from({ length: n }, () => makeListing(used));
    const g = {
      n, i: 0, time: (ctx.settings.time || 30) * 1000, players: ctx.ids,
      all: all.map((x) => x.listing), secret: pack(all.map((x) => [x.rent, x.perM2])),
      answers: {}, gained: {}, truth: null, perM2: null, exact: [],
    };
    ask(g, ctx.now);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'guess' || g.phase !== 'q' || !g.players.includes(from) || from in g.answers) return false;
    const v = Number(data);
    if (!Number.isFinite(v) || v <= 0 || v > 100000) return false;
    g.answers[from] = Math.round(v);
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'q') {
      const present = g.players.filter((id) => ctx.ids.includes(id));
      if (now >= g.deadline || (present.length && present.every((id) => id in g.answers))) {
        const [truth, perM2] = unpack(g.secret)[g.i];
        g.truth = truth; g.perM2 = perM2; g.gained = {}; g.exact = [];
        for (const [id, v] of Object.entries(g.answers)) {
          const pts = pointsFor(v, truth);
          g.gained[id] = pts;
          if (pts >= 1000) g.exact.push(id);
          if (pts) ctx.score(id, pts);
        }
        const errs = Object.entries(g.answers).map(([id, v]) => [id, Math.abs(v - truth)]);
        const min = Math.min(...errs.map((e) => e[1]));
        g.best = errs.filter((e) => e[1] === min).map((e) => e[0]);
        g.phase = 'reveal'; g.until = now + REVEAL;
        return true;
      }
    }
    if (g.phase === 'reveal' && now >= g.until) {
      if (g.i + 1 < g.n) { g.i++; return ask(g, now); }
      ctx.finish();
      return true;
    }
    return false;
  },

  view(v) {
    const { g, room, me } = v;
    const L = g.all[g.i];
    const mine = g.answers[me.id];
    const playing = g.players.includes(me.id) && !v.tv;
    const reveal = g.phase === 'reveal';
    const answered = Object.keys(g.answers);
    const key = `${g.i}`;
    if (draft.key !== key) draft = { key, val: '' };

    const send = (e) => {
      e.preventDefault();
      const inp = e.currentTarget.querySelector('input[type=text]');
      const val = parse(inp.value);
      if (!Number.isFinite(val) || val <= 0) { shake(inp); sfx.wrong(); toast('Tape un loyer en euros (ex. 850)', 'warn'); return; }
      sfx.select(); buzz(20);
      v.act('guess', Math.round(val));
    };

    const form = h('form', { class: 'ly-form glass', onSubmit: send, 'data-key': `lyf-${g.i}` },
      h('label', { for: 'ly-in', class: 'eyebrow' }, 'Ton estimation du loyer mensuel'),
      h('div', { class: 'pp-field' },
        h('input', {
          id: 'ly-in', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', 'data-autofocus': '1', 'aria-label': 'Loyer en euros', value: draft.val,
          onInput: (e) => { draft.val = e.target.value; const n = parse(e.target.value); const r = e.target.form.querySelector('input[type=range]'); if (Number.isFinite(n) && r) r.value = String(Math.min(5000, n)); },
        }),
        h('span', { class: 'pp-field-unit' }, '€ / mois')),
      h('input', {
        type: 'range', min: '150', max: '5000', step: '10', value: String(parse(draft.val) || 900), class: 'ly-range', 'aria-label': 'Régler le loyer au curseur',
        onInput: (e) => { draft.val = e.target.value; e.target.form.querySelector('input[type=text]').value = Number(e.target.value).toLocaleString('fr-FR'); },
      }),
      h('button', { class: 'btn primary big', type: 'submit' }, h('span', null, 'Valider')));

    return h('div', { class: 'pp ly', 'data-key': 'ly' },
      h('div', { class: 'quiz-head' },
        h('span', { class: 'pill dark' }, `Annonce ${g.i + 1} / ${g.n}`),
        h('span', { class: 'pill' }, L.city),
        h('span', { class: 'grow' }),
        reveal ? h('span', { class: 'pill ok' }, 'Loyer révélé !') : timer(room, g.deadline, g.time)),
      card(L, g.i),
      reveal ? revealView(v, L)
        : playing
          ? (mine != null
            ? h('div', { class: 'pp-sent glass pop', 'data-key': `lys-${g.i}` }, h('span', { class: 'muted' }, 'Ton estimation'), h('b', null, `${euros(mine)} / mois`), h('span', { class: 'muted small' }, 'On attend les autres…'))
            : form)
          : h('p', { class: 'muted center pp-wait' }, v.tv ? 'Estimez le loyer sur vos téléphones !' : 'La partie est en cours…'),
      !reveal ? h('div', { class: 'who-answered' },
        h('span', { class: 'muted' }, `${answered.length} / ${g.players.length} ont répondu`),
        h('div', { class: 'row gap-s' }, v.players.map((p) => h('span', { class: `mini ${answered.includes(p.id) ? 'done' : ''}`, 'data-key': `m-${p.id}`, title: p.name }, avatar(p, 34))))) : null,
      h('p', { class: 'ly-note muted small' }, 'Annonces imaginées par le jeu · loyers calculés d’après les loyers moyens réels au m² en 2025 (Observatoire LocService)'));
  },

  splash(v) {
    const g = v.g;
    if (g.phase !== 'q' || g.i === 0) return null;
    return { key: `ly-${g.i}`, title: g.i === g.n - 1 ? 'Dernière annonce !' : `Annonce ${g.i + 1}`, sub: g.all[g.i].city };
  },

  after(v) {
    const g = v.g;
    const key = `${g.i}-${g.phase}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.phase === 'reveal') {
      if (g.exact.includes(v.me.id)) { sfx.win(); buzz([30, 50, 30, 50]); }
      else if (g.best?.includes(v.me.id)) { sfx.correct(); buzz([20, 40, 20]); }
      else sfx.pop();
    }
  },
};

function ask(g, now) { g.phase = 'q'; g.deadline = now + g.time; g.answers = {}; g.gained = {}; g.truth = null; g.perM2 = null; g.exact = []; g.best = []; return true; }

// ---------- l'annonce ----------
function card(L, i) {
  const chips = [
    floorName(L.floor) + (L.floor > 0 ? ` sur ${L.floors - 1}` : ''),
    L.furnished ? 'Meublé' : 'Vide',
    L.lift ? 'Ascenseur' : L.floor >= 2 ? 'Sans ascenseur' : null,
    L.balcony ? 'Balcon' : null, L.terrace ? 'Terrasse' : null, L.parking ? 'Parking' : null, L.cellar ? 'Cave' : null,
  ].filter(Boolean);
  return h('article', { class: 'ly-card glass', 'data-key': `lyc-${i}` },
    h('div', { class: 'ly-art', 'aria-hidden': 'true', html: facade(L) }),
    h('div', { class: 'ly-info' },
      h('span', { class: 'eyebrow' }, 'À louer'),
      h('h2', null, `${L.type === 'Studio' ? 'Studio' : `Appartement ${L.type}`} · ${L.surface} m²`),
      h('p', { class: 'ly-where' }, h('b', null, L.city), ` · ${L.quartier}`),
      h('div', { class: 'ly-chips' }, chips.map((c) => h('span', { class: 'ly-chip' }, c)),
        h('span', { class: `ly-dpe d${L.dpe}`, title: 'Diagnostic de performance énergétique' }, `DPE ${L.dpe}`)),
      h('p', { class: 'muted small' }, `${L.rooms} pièce${L.rooms > 1 ? 's' : ''} · charges comprises`)));
}

// Façade dessinée : l'appartement est la rangée de fenêtres éclairées
function facade(L) {
  const { cols, facade: col, roof, win } = L.look;
  const W = 160, fh = 34, floors = L.floors, top = 30, H = top + floors * fh + 8;
  const ww = 18, gap = (W - 20 - cols * ww) / (cols - 1);
  let s = `<svg viewBox="0 0 ${W + 40} ${H + 6}"><rect x="0" y="${H - 2}" width="${W + 40}" height="8" rx="4" fill="#8FD3A6"/>`;
  s += `<path d="M14 ${top + 2} L${W / 2 + 20} 6 L${W + 26} ${top + 2} Z" fill="${roof}"/>`;
  s += `<rect x="20" y="${top}" width="${W}" height="${floors * fh}" fill="${col}" stroke="#1E3A2F" stroke-opacity=".25" stroke-width="2"/>`;
  for (let f = 0; f < floors; f++) {
    const level = floors - 1 - f;  // f = 0 en haut
    const y = top + f * fh + 8;
    const mine = level === L.floor;
    for (let c = 0; c < cols; c++) {
      const x = 30 + c * (ww + gap);
      if (level === 0 && c === Math.floor(cols / 2)) { s += `<rect x="${x - 2}" y="${y - 2}" width="${ww + 4}" height="${fh - 4}" rx="${win ? 8 : 2}" fill="#6B4E3D"/>`; continue; }
      s += `<rect x="${x}" y="${y}" width="${ww}" height="${fh - 14}" rx="${win === 2 ? 9 : 3}" fill="${mine ? '#FFD84D' : '#9CC3D9'}" stroke="#1E3A2F" stroke-opacity=".35" stroke-width="1.5"/>`;
    }
    if (mine && (L.balcony || L.terrace)) s += `<rect x="24" y="${y + fh - 10}" width="${W - 8}" height="4" fill="#1E3A2F" opacity=".7"/><path d="M24 ${y + fh - 18}h${W - 8}" stroke="#1E3A2F" stroke-opacity=".5" stroke-width="2" stroke-dasharray="3 4"/>`;
    if (mine) s += `<circle cx="${W + 30}" cy="${y + 10}" r="9" fill="#F0466A"/><path d="M${W + 30} ${y + 24} l-6 -9 h12 z" fill="#F0466A"/><circle cx="${W + 30}" cy="${y + 10}" r="3.5" fill="#fff"/>`;
  }
  return `${s}</svg>`;
}

function revealView(v, L) {
  const { g } = v;
  const entries = Object.entries(g.answers).map(([id, val]) => ({ id, val, p: v.byId(id) || { id, name: '???' } }))
    .sort((a, b) => Math.abs(a.val - g.truth) - Math.abs(b.val - g.truth));
  return h('div', { class: 'pp-reveal', 'data-key': `lyr-${g.i}` },
    h('div', { class: 'pp-truth pop' }, h('span', { class: 'eyebrow' }, 'Le loyer'), h('b', null, `${euros(g.truth)} / mois`),
      h('span', { class: 'ly-m2' }, `soit ${(g.truth / L.surface).toFixed(1).replace('.', ',')} €/m² · moyenne à ${L.city} : ${String(g.perM2).replace('.', ',')} €/m²`)),
    h('div', { class: 'pp-rank' }, entries.map((e, k) => {
      const pct = Math.round(((e.val - g.truth) / g.truth) * 100);
      return h('div', { class: `score-row ${g.best.includes(e.id) ? 'found' : ''}`, 'data-key': `lyr-${e.id}`, style: { '--i': k } },
        avatar(e.p, 32), h('span', { class: 'grow' }, e.p.name, g.exact.includes(e.id) ? h('b', { class: 'pp-exact' }, ' Pile !') : null),
        h('span', { class: 'muted' }, `${euros(e.val)} (${pct > 0 ? '+' : ''}${pct} %)`),
        h('b', { class: 'pp-gain' }, `+${g.gained[e.id] || 0}`));
    })),
    !entries.length ? h('p', { class: 'muted center' }, "Personne n'a répondu à temps !") : null);
}
