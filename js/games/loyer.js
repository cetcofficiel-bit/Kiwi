// LOYER MYSTÈRE : une annonce de logement, un loyer caché. Chacun estime, le plus proche gagne.
// Trois sortes de logements, toujours signalées clairement (voir js/loyer/sources.js) :
//   - logements RÉELS de la communauté (vraies photos, vrai loyer, accord de publication) ;
//   - loyers RÉELS officiels de Singapour (HDB, data.gov.sg) ;
//   - annonces IMAGINÉES au loyer ESTIMÉ (jamais présentées comme réelles).
import { h } from '../dom.js';
import { timer, pack, unpack } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { shake, toast } from '../fx.js';
import { makeEstimated, fetchCommunity, fetchSingapore, shuffle } from '../loyer/sources.js';
import { tileMap } from '../loyer/map.js';

const REVEAL = 9000;
const LEVELS = {
  facile: { full: 0.05, zero: 0.6, mult: 1, hint: true, map: true },
  normal: { full: 0.03, zero: 0.5, mult: 1, hint: false, map: true },
  expert: { full: 0.02, zero: 0.35, mult: 1.25, hint: false, map: false },
};
const BADGES = {
  community: ['Logement réel', 'real'],
  sg: ['Loyer réel · Singapour', 'real'],
  estimated: ['Annonce imaginée · loyer estimé', 'est'],
};
let lastKey = '';
let draft = { key: '', val: '' };
let gal = { key: '', i: 0 };
let mapMode = 'plan';

// Points : 100 % sous `full` d'écart, puis décroissance linéaire jusqu'à 0 à `zero`
export function pointsFor(guess, truth, level = 'normal') {
  const L = LEVELS[level] || LEVELS.normal;
  const pct = Math.abs(guess - truth) / truth;
  if (pct <= L.full) return Math.round(1000 * L.mult);
  return Math.max(0, Math.round(1000 * L.mult * (1 - (pct - L.full) / (L.zero - L.full))));
}

const CUR = { EUR: '€', SGD: 'S$', CHF: 'CHF', GBP: '£', USD: '$', CAD: '$ CA' };
export const money = (n, cur = 'EUR') => (cur === 'EUR' ? `${Math.round(n).toLocaleString('fr-FR')} €` : `${Math.round(n).toLocaleString('fr-FR')} ${CUR[cur] || cur}`);
const parse = (s) => {
  const t = String(s).replace(/[\s  €$]/g, '').replace(',', '.');
  if (!/^\d*\.?\d+$/.test(t)) return NaN;
  return Number(t);
};
const floorName = (f) => (f == null ? null : f < 0 ? 'Sous-sol' : f === 0 ? 'Rez-de-chaussée' : f === 1 ? '1er étage' : `${f}e étage`);

export default {
  id: 'loyer', name: 'Loyer Mystère', color: '#B5543B', min: 1, max: 10, tag: 'Immobilier · 1 à 10',
  desc: 'Un logement, un loyer caché : devine combien il coûte par mois. Vrais logements de la communauté, vrais loyers officiels de Singapour ou annonces estimées.',
  icon: '<svg viewBox="0 0 100 100"><path d="M14 48 50 18l36 30v38H14z" fill="#fff"/><path d="M8 50 50 14l42 36" stroke="#FFE27A" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M60 46a14 14 0 1 0 0 22M38 54h18M38 61h18" stroke="#B5543B" stroke-width="6" fill="none" stroke-linecap="round"/></svg>',
  settings: [
    { key: 'mode', label: 'Logements', options: ['mix', 'reel', 'estime'], labels: { mix: 'Tout', reel: 'Réels seulement', estime: 'Estimés' }, def: 'mix' },
    { key: 'zone', label: 'Zone', options: ['partout', 'idf', 'province'], labels: { partout: 'Partout', idf: 'Île-de-France', province: 'Hors IDF' }, def: 'partout' },
    { key: 'level', label: 'Niveau', options: ['facile', 'normal', 'expert'], labels: { facile: 'Facile', normal: 'Normal', expert: 'Expert' }, def: 'normal' },
    { key: 'rounds', label: 'Annonces', options: [5, 8, 10], def: 5 },
    { key: 'time', label: 'Temps', options: [20, 30, 45], def: 30, unit: ' s' },
  ],

  async start(ctx) {
    const set = ctx.settings;
    const n = set.rounds || 5;
    const mode = set.mode || 'mix', zone = set.zone || 'partout';
    const { sb } = await import('../supa.js');
    let real = [];
    if (mode !== 'estime') {
      const [com, sg] = await Promise.all([
        fetchCommunity(sb, { zone, max: n }).catch(() => []),
        zone === 'partout' ? fetchSingapore({ max: mode === 'reel' ? n : Math.ceil(n / 2) }).catch(() => []) : Promise.resolve([]),
      ]);
      // priorité aux logements de la communauté (les seuls avec de vraies photos)
      real = [...com, ...sg].slice(0, mode === 'mix' ? Math.ceil(n * 0.6) : n);
    }
    const used = new Set();
    const est = [];
    while (real.length + est.length < n) est.push(makeEstimated(used, zone));
    const all = shuffle([...real, ...est]);
    const g = {
      n: all.length, i: 0, time: (set.time || 30) * 1000, players: ctx.ids, level: set.level || 'normal',
      all: all.map((x) => x.pub), secret: pack(all.map((x) => [x.rent, x.avg])),
      notice: mode === 'reel' && est.length ? `Pas assez de logements réels disponibles : ${est.length} annonce${est.length > 1 ? 's' : ''} estimée${est.length > 1 ? 's' : ''}, signalée${est.length > 1 ? 's' : ''} comme telle${est.length > 1 ? 's' : ''}.` : null,
      answers: {}, gained: {}, truth: null, exact: [],
    };
    ask(g, ctx.now);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'guess' || g.phase !== 'q' || !g.players.includes(from) || from in g.answers) return false;
    const v = Number(data);
    if (!Number.isFinite(v) || v <= 0 || v > 1e6) return false;
    g.answers[from] = Math.round(v);
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'q') {
      const present = g.players.filter((id) => ctx.ids.includes(id));
      if (now >= g.deadline || (present.length && present.every((id) => id in g.answers))) {
        const [truth] = unpack(g.secret)[g.i];
        g.truth = truth; g.gained = {}; g.exact = [];
        for (const [id, v] of Object.entries(g.answers)) {
          const pts = pointsFor(v, truth, g.level);
          g.gained[id] = pts;
          if (Math.abs(v - truth) / truth <= LEVELS[g.level].full) g.exact.push(id);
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
    const lvl = LEVELS[g.level] || LEVELS.normal;
    const key = `${g.i}`;
    if (draft.key !== key) draft = { key, val: '' };
    if (gal.key !== key) gal = { key, i: 0 };
    const cur = CUR[L.currency] || L.currency;

    const send = (e) => {
      e.preventDefault();
      const inp = e.currentTarget.querySelector('input[type=text]');
      const val = parse(inp.value);
      if (!Number.isFinite(val) || val <= 0) { shake(inp); sfx.wrong(); toast(`Tape un loyer (ex. 850)`, 'warn'); return; }
      sfx.select(); buzz(20);
      v.act('guess', Math.round(val));
    };
    const max = L.currency === 'SGD' ? 8000 : 5000;
    const form = h('form', { class: 'ly-form glass', onSubmit: send, 'data-key': `lyf-${g.i}` },
      h('label', { for: 'ly-in', class: 'eyebrow' }, 'Ton estimation du loyer mensuel'),
      h('div', { class: 'pp-field' },
        h('input', {
          id: 'ly-in', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', 'aria-label': `Loyer en ${cur}`, value: draft.val,
          onInput: (e) => { draft.val = e.target.value; const n = parse(e.target.value); const r = e.target.form.querySelector('input[type=range]'); if (Number.isFinite(n) && r) r.value = String(Math.min(max, n)); },
        }),
        h('span', { class: 'pp-field-unit' }, `${cur} / mois`)),
      h('input', {
        type: 'range', min: '100', max: String(max), step: '10', value: String(parse(draft.val) || 900), class: 'ly-range', 'aria-label': 'Régler le loyer au curseur',
        onInput: (e) => { draft.val = e.target.value; e.target.form.querySelector('input[type=text]').value = Number(e.target.value).toLocaleString('fr-FR'); },
      }),
      h('button', { class: 'btn primary big', type: 'submit' }, h('span', null, 'Valider')));

    return h('div', { class: 'pp ly', 'data-key': 'ly' },
      h('div', { class: 'quiz-head' },
        h('span', { class: 'pill dark' }, `Annonce ${g.i + 1} / ${g.n}`),
        h('span', { class: `pill ly-badge ${BADGES[L.src][1]}` }, BADGES[L.src][0]),
        h('span', { class: 'grow' }),
        reveal ? h('span', { class: 'pill ok' }, 'Loyer révélé !') : timer(room, g.deadline, g.time)),
      g.notice && g.i === 0 && !reveal ? h('p', { class: 'ly-notice' }, g.notice) : null,
      listing(L, g, { showMap: lvl.map || reveal, hint: lvl.hint && !reveal ? L.hint : null, v }),
      reveal ? revealView(v, L)
        : playing
          ? (mine != null
            ? h('div', { class: 'pp-sent glass pop', 'data-key': `lys-${g.i}` }, h('span', { class: 'muted' }, 'Ton estimation'), h('b', null, `${money(mine, L.currency)} / mois`), h('span', { class: 'muted small' }, 'On attend les autres…'))
            : form)
          : h('p', { class: 'muted center pp-wait' }, v.tv ? 'Estimez le loyer sur vos téléphones !' : 'La partie est en cours…'),
      !reveal ? h('div', { class: 'who-answered' },
        h('span', { class: 'muted' }, `${answered.length} / ${g.players.length} ont répondu`),
        h('div', { class: 'row gap-s' }, v.players.map((p) => h('span', { class: `mini ${answered.includes(p.id) ? 'done' : ''}`, 'data-key': `m-${p.id}`, title: p.name }, avatar(p, 34))))) : null,
      h('p', { class: 'ly-note muted small' }, h('a', { href: 'loyer.html', target: '_blank', rel: 'noopener' }, 'Propose ton logement'), ' · ', h('a', { href: 'legal.html#credits', target: '_blank', rel: 'noopener' }, 'Sources et licences')));
  },

  splash(v) {
    const g = v.g;
    if (g.phase !== 'q' || g.i === 0) return null;
    const L = g.all[g.i];
    return { key: `ly-${g.i}`, title: g.i === g.n - 1 ? 'Dernière annonce !' : `Annonce ${g.i + 1}`, sub: `${L.city} · ${BADGES[L.src][0]}` };
  },

  after(v, root) {
    const g = v.g;
    const key = `${g.i}-${g.phase}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.phase === 'reveal') {
      countUp(root.querySelector('.ly-count'), g.truth, g.all[g.i].currency);
      if (g.exact.includes(v.me.id)) { sfx.win(); buzz([30, 50, 30, 50]); }
      else if (g.best?.includes(v.me.id)) { sfx.correct(); buzz([20, 40, 20]); }
      else sfx.pop();
    }
  },
};

function ask(g, now) { g.phase = 'q'; g.deadline = now + g.time; g.answers = {}; g.gained = {}; g.truth = null; g.exact = []; g.best = []; return true; }

// Révélation : le prix défile jusqu'au vrai loyer
function countUp(el, to, cur) {
  if (!el) return;
  const t0 = performance.now(), dur = 1300;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - (1 - k) ** 3;
    el.textContent = money(to * e, cur);
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- l'annonce ----------
function listing(L, g, { showMap, hint, v }) {
  const chips = [
    L.surfaceTypical ? `≈ ${L.surface} m² (typique)` : null,
    L.rooms ? `${L.rooms} pièce${L.rooms > 1 ? 's' : ''}` : null,
    floorName(L.floor) ? floorName(L.floor) + (L.floors ? ` sur ${L.floors - 1}` : '') : null,
    L.furnished == null ? null : L.furnished ? 'Meublé' : 'Vide',
    ...(L.features || []),
  ].filter(Boolean);
  return h('article', { class: `ly-card glass ${L.photos?.length ? 'has-photos' : ''}`, 'data-key': `lyc-${g.i}` },
    h('div', { class: 'ly-media' }, L.photos?.length ? gallery(L, v) : h('div', { class: 'ly-art', 'aria-hidden': 'true', html: L.look ? facade(L) : genericArt(L) })),
    h('div', { class: 'ly-info' },
      h('span', { class: 'eyebrow' }, L.src === 'estimated' ? 'Annonce imaginée' : 'À louer'),
      h('h2', null, `${L.title} · ${L.surfaceTypical ? '≈ ' : ''}${L.surface} m²`),
      h('p', { class: 'ly-where' }, h('b', null, L.city), L.quartier ? ` · ${L.quartier}` : ''),
      h('div', { class: 'ly-chips' }, chips.map((c) => h('span', { class: 'ly-chip' }, c)),
        L.dpe ? h('span', { class: `ly-dpe d${L.dpe}`, title: 'Diagnostic de performance énergétique' }, `DPE ${L.dpe}`) : null),
      L.description ? h('p', { class: 'ly-desc' }, L.description) : null,
      h('p', { class: 'muted small' }, L.currency === 'SGD' ? 'Loyer en dollars de Singapour (S$)' : L.chargesIncluded === false ? 'Loyer hors charges' : 'Loyer charges comprises'),
      hint ? h('p', { class: 'ly-hint' }, hint) : null),
    showMap && L.lat != null ? mapBlock(L) : null);
}

function mapBlock(L) {
  const fr = L.country === 'FR';
  const provider = fr ? mapMode : 'osm';
  const wrap = h('div', { class: 'ly-map-wrap' },
    tileMap(L.lat, L.lng, { zoom: L.mapZoom || 13, provider, label: L.src === 'estimated' ? `${L.city} (ville seulement)` : `${L.city} · position approximative` }),
    fr ? h('button', {
      class: 'ly-map-toggle', type: 'button',
      onClick: (e) => { mapMode = mapMode === 'plan' ? 'photo' : 'plan'; const w = e.currentTarget.closest('.ly-map-wrap'); w.replaceWith(mapBlock(L)); },
    }, mapMode === 'plan' ? 'Vue aérienne' : 'Plan') : null);
  return wrap;
}

// Galerie : flèches, vignettes, plein écran
function gallery(L, v) {
  const photos = L.photos;
  const show = (i, root) => {
    gal.i = (i + photos.length) % photos.length;
    const g = root.closest('.ly-gallery');
    g.querySelector('img.ly-photo').src = photos[gal.i].url;
    g.querySelector('.ly-photo-cap').textContent = caption(photos[gal.i], gal.i, photos.length);
    g.querySelectorAll('.ly-dots i').forEach((d, k) => d.classList.toggle('on', k === gal.i));
  };
  return h('div', { class: 'ly-gallery' },
    h('img', { class: 'ly-photo', src: photos[gal.i]?.url, alt: `Photo du logement (${photos[gal.i]?.room || 'pièce'})`, onClick: () => lightbox(photos) }),
    photos.length > 1 ? h('button', { class: 'ly-nav prev', type: 'button', 'aria-label': 'Photo précédente', onClick: (e) => show(gal.i - 1, e.currentTarget) }, '‹') : null,
    photos.length > 1 ? h('button', { class: 'ly-nav next', type: 'button', 'aria-label': 'Photo suivante', onClick: (e) => show(gal.i + 1, e.currentTarget) }, '›') : null,
    h('button', { class: 'ly-full', type: 'button', 'aria-label': 'Plein écran', onClick: () => lightbox(photos) }, '⤢'),
    h('div', { class: 'ly-dots', 'aria-hidden': 'true' }, photos.map((_, k) => h('i', { class: k === gal.i ? 'on' : '' }))),
    h('span', { class: 'ly-photo-cap' }, caption(photos[gal.i], gal.i, photos.length)));
}
const caption = (p, i, n) => `${i + 1}/${n} · ${p?.room || 'photo'} · © ${p?.author || '?'} (${p?.license || '?'})`;

function lightbox(photos) {
  let i = gal.i;
  const img = h('img', { src: photos[i].url, alt: '' });
  const cap = h('p', null, caption(photos[i], i, photos.length));
  const go = (d) => { i = (i + d + photos.length) % photos.length; img.src = photos[i].url; cap.textContent = caption(photos[i], i, photos.length); };
  const close = () => { document.removeEventListener('keydown', onKey, true); root.remove(); };
  // capturé avant les raccourcis du salon (Échap y propose de quitter la partie)
  const onKey = (e) => {
    if (!['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') close(); else go(e.key === 'ArrowLeft' ? -1 : 1);
  };
  const root = h('div', { class: 'ly-lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Photos en plein écran', onClick: (e) => { if (e.target === root) close(); } },
    img, cap,
    h('button', { class: 'ly-nav prev', type: 'button', 'aria-label': 'Photo précédente', onClick: () => go(-1) }, '‹'),
    h('button', { class: 'ly-nav next', type: 'button', 'aria-label': 'Photo suivante', onClick: () => go(1) }, '›'),
    h('button', { class: 'ly-close', type: 'button', 'aria-label': 'Fermer', onClick: close }, '×'));
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(root);
}

// Façade dessinée (annonces estimées) : l'appartement est la rangée de fenêtres éclairées
function facade(L) {
  const { cols, facade: col, roof, win } = L.look;
  const W = 160, fh = 34, floors = L.floors, top = 30, H = top + floors * fh + 8;
  const ww = 18, gap = (W - 20 - cols * ww) / (cols - 1);
  let s = `<svg viewBox="0 0 ${W + 40} ${H + 6}"><rect x="0" y="${H - 2}" width="${W + 40}" height="8" rx="4" fill="#8FD3A6"/>`;
  s += `<path d="M14 ${top + 2} L${W / 2 + 20} 6 L${W + 26} ${top + 2} Z" fill="${roof}"/>`;
  s += `<rect x="20" y="${top}" width="${W}" height="${floors * fh}" fill="${col}" stroke="#1E3A2F" stroke-opacity=".25" stroke-width="2"/>`;
  for (let f = 0; f < floors; f++) {
    const level = floors - 1 - f;
    const y = top + f * fh + 8;
    const mine = level === L.floor;
    for (let c = 0; c < cols; c++) {
      const x = 30 + c * (ww + gap);
      if (level === 0 && c === Math.floor(cols / 2)) { s += `<rect x="${x - 2}" y="${y - 2}" width="${ww + 4}" height="${fh - 4}" rx="${win ? 8 : 2}" fill="#6B4E3D"/>`; continue; }
      s += `<rect x="${x}" y="${y}" width="${ww}" height="${fh - 14}" rx="${win === 2 ? 9 : 3}" fill="${mine ? '#FFD84D' : '#9CC3D9'}" stroke="#1E3A2F" stroke-opacity=".35" stroke-width="1.5"/>`;
    }
    if (mine && (L.features || []).some((x) => x === 'Balcon' || x === 'Terrasse')) s += `<rect x="24" y="${y + fh - 10}" width="${W - 8}" height="4" fill="#1E3A2F" opacity=".7"/>`;
    if (mine) s += `<circle cx="${W + 30}" cy="${y + 10}" r="9" fill="#F0466A"/><path d="M${W + 30} ${y + 24} l-6 -9 h12 z" fill="#F0466A"/><circle cx="${W + 30}" cy="${y + 10}" r="3.5" fill="#fff"/>`;
  }
  return `${s}</svg>`;
}

// Logement réel sans photo (ex. Singapour) : grand immeuble stylisé
function genericArt(L) {
  const tall = L.country === 'SG';
  const floors = tall ? 12 : 4;
  let s = `<svg viewBox="0 0 200 ${tall ? 230 : 170}"><rect x="0" y="${tall ? 218 : 158}" width="200" height="10" rx="5" fill="#8FD3A6"/>`;
  s += `<rect x="45" y="10" width="110" height="${floors * 17 + 4}" fill="${tall ? '#E8EEF4' : '#F1E4C8'}" stroke="#1E3A2F" stroke-opacity=".25" stroke-width="2"/>`;
  for (let f = 0; f < floors; f++) for (let c = 0; c < 5; c++) s += `<rect x="${53 + c * 20}" y="${16 + f * 17}" width="13" height="9" rx="2" fill="${(f * 5 + c) % 7 === 3 ? '#FFD84D' : '#9CC3D9'}"/>`;
  return `${s}</svg>`;
}

function revealView(v, L) {
  const { g } = v;
  const entries = Object.entries(g.answers).map(([id, val]) => ({ id, val, p: v.byId(id) || { id, name: '???' } }))
    .sort((a, b) => Math.abs(a.val - g.truth) - Math.abs(b.val - g.truth));
  const perM2 = g.truth / L.surface;
  return h('div', { class: 'pp-reveal', 'data-key': `lyr-${g.i}` },
    h('div', { class: 'pp-truth pop' },
      h('span', { class: 'eyebrow' }, L.src === 'estimated' ? 'Le loyer estimé' : 'Le vrai loyer'),
      h('b', { class: 'ly-count' }, `${money(g.truth, L.currency)}`),
      h('span', { class: 'ly-m2' }, `par mois · soit ${perM2.toFixed(1).replace('.', ',')} ${CUR[L.currency] || L.currency}/m²${L.surfaceTypical ? ' (surface typique)' : ''}`)),
    h('div', { class: 'pp-rank' }, entries.map((e, k) => {
      const pct = Math.round(((e.val - g.truth) / g.truth) * 100);
      return h('div', { class: `score-row ${g.best.includes(e.id) ? 'found' : ''}`, 'data-key': `lyr-${e.id}`, style: { '--i': k } },
        avatar(e.p, 32), h('span', { class: 'grow' }, e.p.name, g.exact.includes(e.id) ? h('b', { class: 'pp-exact' }, ' Pile !') : null),
        h('span', { class: 'muted' }, `${money(e.val, L.currency)} (${pct > 0 ? '+' : ''}${pct} %)`),
        h('b', { class: 'pp-gain' }, `+${g.gained[e.id] || 0}`));
    })),
    !entries.length ? h('p', { class: 'muted center' }, "Personne n'a répondu à temps !") : null,
    h('div', { class: `ly-source ${L.src}` },
      h('b', null, L.src === 'estimated' ? 'Ce logement n’existe pas' : 'Source'),
      h('span', null, L.source.text),
      L.source.url ? h('a', { href: L.source.url, target: '_blank', rel: 'noopener nofollow' }, 'Voir la source') : null,
      L.src === 'community' ? h('button', { class: 'ly-report', type: 'button', onClick: () => report(L) }, 'Signaler cette annonce') : null));
}

async function report(L) {
  const reason = prompt('Pourquoi signaler cette annonce ? (photo qui ne t’appartient pas, contenu inapproprié, faux loyer…)');
  if (!reason || reason.trim().length < 3) return;
  try {
    const { sb } = await import('../supa.js');
    const { error } = await sb.from('loyer_reports').insert({ listing_id: L.id, reason: reason.trim().slice(0, 500) });
    toast(error ? 'Signalement impossible pour le moment' : 'Merci, l’annonce sera vérifiée', error ? 'warn' : 'ok');
  } catch { toast('Signalement impossible pour le moment', 'warn'); }
}
