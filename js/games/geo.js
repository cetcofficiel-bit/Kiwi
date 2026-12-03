// VU DU CIEL : une photo aérienne (IGN), chacun pose son épingle sur la carte de France.
// Plus on est près, plus on marque. On peut se déplacer et zoomer dans la vue aérienne.
import { h } from '../dom.js';
import { timer, pack, unpack } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { toast } from '../fx.js';
import { Slippy, km } from '../geo/slippy.js';
import { pickPlaces } from '../geo/places.js';

const REVEAL = 9000;
const LEVELS = {
  facile: { scale: 300, zoom: 16, label: 'Lieux célèbres' },
  normal: { scale: 200, zoom: 16, label: 'Villes de France' },
  expert: { scale: 150, zoom: 15, label: 'Campagne au hasard' },
};
const FRANCE = [46.6, 2.45];
let lastKey = '';
let viewer = null, guessMap = null, revealMap = null;
let draft = { key: '', at: null };
let expanded = false;
let curV = null;  // dernier contexte d'affichage (les cartes sont créées une seule fois)

export function geoPoints(d, level = 'normal') {
  if (d <= 0.5) return 1000;
  return Math.round(1000 * Math.exp(-d / (LEVELS[level] || LEVELS.normal).scale));
}
const fmtKm = (d) => (d < 1 ? `${Math.round(d * 1000)} m` : d < 10 ? `${d.toFixed(1).replace('.', ',')} km` : `${Math.round(d)} km`);

export default {
  id: 'geo', name: 'Vu du Ciel', color: '#2B7BBF', min: 1, max: 10, tag: 'Géographie · 1 à 10',
  desc: 'Une vue aérienne de la France : promène-toi dedans, puis pose ton épingle sur la carte. Plus tu es près, plus tu gagnes.',
  icon: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="36" fill="#fff"/><path d="M26 40c8-6 14 2 20-4s10 2 16 0 10 6 12 10M24 60c10-4 16 4 24 0s14 4 22-2" stroke="#8FD3A6" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M50 22a14 14 0 0 1 14 14c0 11-14 26-14 26S36 47 36 36a14 14 0 0 1 14-14z" fill="#F0466A"/><circle cx="50" cy="36" r="5.5" fill="#fff"/></svg>',
  settings: [
    { key: 'level', label: 'Lieux', options: ['facile', 'normal', 'expert'], labels: { facile: 'Célèbres', normal: 'Villes', expert: 'Campagne' }, def: 'facile' },
    { key: 'rounds', label: 'Manches', options: [5, 8, 10], def: 5 },
    { key: 'time', label: 'Temps', options: [45, 60, 90], def: 60, unit: ' s' },
  ],

  async start(ctx) {
    const level = ctx.settings.level || 'facile';
    const n = ctx.settings.rounds || 5;
    const places = await pickPlaces(level, n);
    return {
      n: places.length, i: 0, level, time: (ctx.settings.time || 60) * 1000, players: ctx.ids,
      // les coordonnées doivent être publiques (la photo est chargée par chaque joueur) ; le nom du lieu reste secret
      spots: places.map((p) => [+p.lat.toFixed(5), +p.lng.toFixed(5)]), secret: pack(places.map((p) => p.name)),
      phase: 'q', deadline: ctx.now + (ctx.settings.time || 60) * 1000, answers: {}, gained: {}, dist: {}, place: null,
    };
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'guess' || g.phase !== 'q' || !g.players.includes(from) || from in g.answers) return false;
    const [lat, lng] = Array.isArray(data) ? data.map(Number) : [];
    if (!(lat > 35 && lat < 55 && lng > -10 && lng < 15)) return false;
    g.answers[from] = [+lat.toFixed(5), +lng.toFixed(5)];
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'q') {
      const present = g.players.filter((id) => ctx.ids.includes(id));
      if (now >= g.deadline || (present.length && present.every((id) => id in g.answers))) {
        const spot = g.spots[g.i];
        g.place = unpack(g.secret)[g.i];
        g.gained = {}; g.dist = {};
        for (const [id, at] of Object.entries(g.answers)) {
          const d = km(spot, at);
          g.dist[id] = Math.round(d * 100) / 100;
          g.gained[id] = geoPoints(d, g.level);
          if (g.gained[id]) ctx.score(id, g.gained[id]);
        }
        const min = Math.min(...Object.values(g.dist));
        g.best = Object.keys(g.dist).filter((id) => g.dist[id] === min);
        g.phase = 'reveal'; g.until = now + REVEAL;
        return true;
      }
    }
    if (g.phase === 'reveal' && now >= g.until) {
      if (g.i + 1 < g.n) { g.i++; g.phase = 'q'; g.deadline = now + g.time; g.answers = {}; g.gained = {}; g.dist = {}; g.place = null; g.best = []; return true; }
      ctx.finish();
      return true;
    }
    return false;
  },

  view(v) {
    const { g, room, me } = v;
    const reveal = g.phase === 'reveal';
    const mine = g.answers[me.id];
    const playing = g.players.includes(me.id) && !v.tv;
    const key = `${g.i}`;
    if (draft.key !== key) { draft = { key, at: null }; expanded = false; }
    const answered = Object.keys(g.answers);

    const send = () => {
      if (!draft.at) { toast('Touche la carte pour poser ton épingle', 'warn'); sfx.wrong(); return; }
      sfx.select(); buzz(20);
      v.act('guess', draft.at);
    };

    const head = h('div', { class: 'quiz-head' },
      h('span', { class: 'pill dark' }, `Manche ${g.i + 1} / ${g.n}`),
      h('span', { class: 'pill' }, LEVELS[g.level]?.label || ''),
      h('span', { class: 'grow' }),
      reveal ? h('span', { class: 'pill ok' }, 'Réponse !') : timer(room, g.deadline, g.time));

    if (reveal) {
      const rows = Object.keys(g.dist).sort((a, b) => g.dist[a] - g.dist[b]);
      return h('div', { class: 'geo', 'data-key': 'geo' }, head,
        h('div', { class: 'geo-reveal-card glass pop', 'data-key': `geor-${g.i}` },
          h('span', { class: 'eyebrow' }, 'C’était'), h('b', null, g.place || '?')),
        h('div', { class: 'geo-reveal-slot', 'data-keep': '1', 'data-key': 'geo-reveal-slot' }),
        h('div', { class: 'pp-rank' }, rows.map((id, k) => {
          const p = v.byId(id) || { id, name: '???' };
          return h('div', { class: `score-row ${g.best?.includes(id) ? 'found' : ''}`, 'data-key': `geos-${id}`, style: { '--i': k } },
            avatar(p, 32), h('span', { class: 'grow' }, p.name), h('span', { class: 'muted' }, fmtKm(g.dist[id])), h('b', { class: 'pp-gain' }, `+${g.gained[id] || 0}`));
        })),
        !rows.length ? h('p', { class: 'muted center' }, 'Personne n’a posé d’épingle !') : null,
        h('p', { class: 'ly-note muted small' }, 'Photographies aériennes et cartes © IGN (Géoplateforme, Licence Ouverte)'));
    }

    return h('div', { class: `geo ${v.tv ? 'tv' : ''}`, 'data-key': 'geo' }, head,
      h('div', { class: `geo-stage ${expanded ? 'big-map' : ''}`, 'data-key': 'geo-stage' },
        h('div', { class: 'geo-view-slot', 'data-keep': '1', 'data-key': 'geo-view-slot' }),
        playing ? h('div', { class: 'geo-guess' },
          h('div', { class: 'geo-guess-slot', 'data-keep': '1', 'data-key': 'geo-guess-slot' }),
          h('div', { class: 'geo-guess-bar' },
            h('button', { class: 'btn ghost small geo-expand', type: 'button', onClick: () => { expanded = !expanded; v.rerender(); setTimeout(() => guessMap?.render(), 50); } }, expanded ? 'Réduire la carte' : 'Agrandir la carte'),
            mine ? h('span', { class: 'geo-sent' }, 'Épingle posée !') : h('button', { class: 'btn primary', type: 'button', onClick: send }, h('span', null, 'Valider')))) : null),
      h('div', { class: 'who-answered' },
        h('span', { class: 'muted' }, v.tv ? 'Posez vos épingles sur vos téléphones !' : mine ? 'On attend les autres…' : 'Déplace-toi dans la photo, puis pose ton épingle sur la carte'),
        h('div', { class: 'row gap-s' }, v.players.map((p) => h('span', { class: `mini ${answered.includes(p.id) ? 'done' : ''}`, 'data-key': `m-${p.id}`, title: p.name }, avatar(p, 34))))));
  },

  splash(v) {
    const g = v.g;
    if (g.phase !== 'q') return null;
    return { key: `geo-${g.i}`, title: g.i === g.n - 1 ? 'Dernière manche !' : `Manche ${g.i + 1}`, sub: 'Où sommes-nous ?' };
  },

  after(v, root) {
    curV = v;
    const g = v.g;
    const key = `${g.i}-${g.phase}`;
    const fresh = key !== lastKey;
    lastKey = key;
    const spot = g.spots[g.i];
    const viewSlot = root.querySelector('.geo-view-slot');
    if (viewSlot) {
      if (!viewer) viewer = new Slippy({ provider: 'photo', minZoom: 13, maxZoom: 18, label: 'Vue aérienne : glisse pour te déplacer' });
      if (viewSlot.firstChild !== viewer.el || viewSlot.childNodes.length > 1) viewSlot.replaceChildren(viewer.el);
      if (fresh) {
        const d = 0.045;
        viewer.setBounds([[spot[0] - d, spot[1] - d * 1.4], [spot[0] + d, spot[1] + d * 1.4]]);
        viewer.setView(spot, LEVELS[g.level]?.zoom || 16);
      }
      viewer.render();
    }
    const guessSlot = root.querySelector('.geo-guess-slot');
    if (guessSlot) {
      if (!guessMap) {
        guessMap = new Slippy({ provider: 'plan', center: FRANCE, zoom: 5, minZoom: 5, maxZoom: 14, label: 'Carte de France : touche pour poser ton épingle',
          onTap: (at) => { const c = curV; if (!c || c.g.answers[c.me.id] || c.g.phase !== 'q') return; draft.at = [+at[0].toFixed(5), +at[1].toFixed(5)]; sfx.tick(); guessMap.setMarkers([{ at: draft.at, color: c.me.color, big: true }]); } });
      }
      if (guessSlot.firstChild !== guessMap.el || guessSlot.childNodes.length > 1) guessSlot.replaceChildren(guessMap.el);
      if (fresh) { guessMap.setView(FRANCE, 5); guessMap.setMarkers([]); }
      guessMap.render();
    }
    const revealSlot = root.querySelector('.geo-reveal-slot');
    if (revealSlot) {
      if (!revealMap) revealMap = new Slippy({ provider: 'plan', center: FRANCE, zoom: 5, minZoom: 4, maxZoom: 15, label: 'Carte des réponses' });
      if (revealSlot.firstChild !== revealMap.el || revealSlot.childNodes.length > 1) revealSlot.replaceChildren(revealMap.el);
      if (fresh) {
        const marks = Object.entries(g.answers).map(([id, at]) => { const p = v.byId(id) || {}; return { at, color: p.color || '#1E3A2F', label: p.name }; });
        revealMap.setMarkers([...marks, { at: spot, color: '#1E3A2F', flag: true, big: true, label: '' }]);
        revealMap.setLines(marks.map((m) => ({ from: m.at, to: spot, color: m.color })));
        requestAnimationFrame(() => revealMap.fit([spot, ...marks.map((m) => m.at)], 50));
        if (g.best?.includes(v.me.id) && g.answers[v.me.id]) { sfx.correct(); buzz([20, 40, 20]); } else sfx.pop();
      }
      revealMap.render();
    }
  },

  idle() { lastKey = ''; curV = null; },
};
