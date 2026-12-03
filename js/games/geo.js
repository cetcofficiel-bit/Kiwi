// OÙ SUIS-JE ? (à la GeoGuessr) : tu es lâché quelque part dans le monde, dans une photo à 360°
// prise au sol. Regarde autour de toi, avance le long de la rue, cherche des indices (panneaux,
// langue, conduite à gauche…), puis pose ton épingle sur la carte. Plus tu es près, plus tu gagnes.
// Photos : Google Street View (si une clé Google Maps est configurée), sinon Mapillary (monde) et
// Panoramax (France), chargées par chaque joueur chez ces services.
import { h } from '../dom.js';
import { timer, pack, unpack } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { toast } from '../fx.js';
import { Slippy, km } from '../geo/slippy.js';
import { Pano } from '../geo/pano.js';
import { ZONES } from '../geo/world.js';
import { pickSpots, openPic, placeName, hasMapillary } from '../geo/street.js';
import { GStreet, GMap } from '../geo/gmaps.js';
import { MlyStreet } from '../geo/mly.js';

const REVEAL = 10000, MAX = 5000;
let lastKey = '';
let viewer = null, guessMap = null, revealMap = null;
let gViewer = null, gGuess = null, gReveal = null; // versions Google, créées une seule fois par page (facturation)
let mViewer = null, mBroken = false;               // visionneuse officielle Mapillary
let draft = { key: '', at: null };
let expanded = false;
let curV = null;          // dernier contexte d'affichage (les cartes sont créées une seule fois)
let walk = { key: '', spot: null, pic: null, steps: 0, busy: false, credit: '', failed: false };

export function geoPoints(d, zone = 'monde') {
  if (d <= 0.05) return MAX;
  return Math.round(MAX * Math.exp(-d / (ZONES[zone] || ZONES.monde).scale));
}
const fmtKm = (d) => (d < 1 ? `${Math.round(d * 1000)} m` : d < 10 ? `${d.toFixed(1).replace('.', ',')} km` : `${Math.round(d).toLocaleString('fr-FR')} km`);
const wrapLng = (x) => ((((x + 180) % 360) + 360) % 360) - 180;

export default {
  id: 'geo', name: 'Où suis-je ?', color: '#2B7BBF', min: 1, max: 10, tag: 'Géographie · 1 à 10',
  desc: 'Lâché quelque part dans le monde, en photo à 360° : regarde autour de toi, balade-toi dans la rue, puis devine où tu es sur la carte.',
  icon: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="34" fill="#fff"/><path d="M22 44c8 2 10-6 18-4s6 10 14 8 8-8 16-6 8 6 10 6M24 62c8-2 12 4 20 2s10-6 18-4 8 4 14 2" stroke="#8FD3A6" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="66" cy="34" r="12" fill="#FFE27A"/><path d="M66 22v-6M66 52v-6" stroke="#fff" stroke-width="3"/><path d="M48 52a12 12 0 0 1 12 12c0 9-12 22-12 22S36 73 36 64a12 12 0 0 1 12-12z" fill="#F0466A"/><circle cx="48" cy="64" r="4.5" fill="#fff"/></svg>',
  settings: [
    { key: 'zone', label: 'Où', options: ['monde', 'europe', 'france'], labels: { monde: 'Monde', europe: 'Europe', france: 'France' }, def: 'monde' },
    { key: 'move', label: 'Déplacements', options: ['libre', 'fixe'], labels: { libre: 'Balade', fixe: 'Sur place' }, def: 'libre' },
    { key: 'rounds', label: 'Manches', options: [3, 5, 8], def: 5 },
    { key: 'time', label: 'Temps', options: [60, 120, 180], def: 120, unit: ' s' },
  ],

  async start(ctx) {
    const zone = ctx.settings.zone || 'monde';
    const n = ctx.settings.rounds || 5;
    const time = (ctx.settings.time || 120) * 1000;
    const spots = await pickSpots(zone, n);
    const g = {
      zone, move: ctx.settings.move || 'libre', n: spots.length, i: 0, time, players: ctx.ids,
      // la photo de départ est publique (chaque joueur la charge) ; la position et la ville restent secrètes
      refs: spots.map((s) => ({ s: s.s, ref: s.ref })), secret: pack(spots.map((s) => ({ at: s.at, near: s.near }))),
      worldOk: hasMapillary() || spots[0]?.s === 'g', google: spots[0]?.s === 'g',
      phase: spots.length ? 'q' : 'none', deadline: ctx.now + time, answers: {}, gained: {}, dist: {}, place: null, spot: null, best: [],
    };
    if (!spots.length) g.until = ctx.now + 9000;
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'guess' || g.phase !== 'q' || !g.players.includes(from) || from in g.answers) return false;
    const [lat, lng] = Array.isArray(data) ? data.map(Number) : [];
    if (!(Math.abs(lat) <= 85 && Math.abs(lng) <= 180)) return false;
    g.answers[from] = [+lat.toFixed(5), +lng.toFixed(5)];
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'none') { if (now >= g.until) { ctx.finish(); return true; } return false; }
    if (g.phase === 'q') {
      const present = g.players.filter((id) => ctx.ids.includes(id));
      if (now >= g.deadline || (present.length && present.every((id) => id in g.answers))) {
        const sec = unpack(g.secret)[g.i];
        g.spot = sec.at.map((x) => +x.toFixed(5));
        g.place = `Près de ${sec.near}`;
        g.gained = {}; g.dist = {};
        for (const [id, at] of Object.entries(g.answers)) {
          const d = km(g.spot, at);
          g.dist[id] = Math.round(d * 100) / 100;
          g.gained[id] = geoPoints(d, g.zone);
          if (g.gained[id]) ctx.score(id, g.gained[id]);
        }
        const min = Math.min(...Object.values(g.dist));
        g.best = Object.keys(g.dist).filter((id) => g.dist[id] === min);
        g.phase = 'reveal'; g.until = now + REVEAL;
        // nom précis du lieu (ville, pays), s'il arrive à temps
        const room = ctx.room, i = g.i;
        placeName(g.spot).then((name) => { const s = room._ctx(); if (name && s.g === g && g.i === i && g.phase === 'reveal') { g.place = name; room._commit(); } });
        return true;
      }
    }
    if (g.phase === 'reveal' && now >= g.until) {
      if (g.i + 1 < g.n) { g.i++; g.phase = 'q'; g.deadline = now + g.time; g.answers = {}; g.gained = {}; g.dist = {}; g.place = null; g.spot = null; g.best = []; return true; }
      ctx.finish();
      return true;
    }
    return false;
  },

  view(v) {
    const { g, room, me } = v;
    const Z = ZONES[g.zone] || ZONES.monde;
    if (g.phase === 'none') {
      return h('div', { class: 'geo', 'data-key': 'geo' },
        h('div', { class: 'empty glass' }, h('h2', { class: 'stage-title' }, 'Aucune photo trouvée'),
          h('p', { class: 'muted' }, 'Les services de photos (Mapillary, Panoramax) n’ont pas répondu. Vérifie la connexion et relance une partie.')));
    }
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
      h('span', { class: 'pill' }, Z.label),
      g.zone !== 'france' && !g.worldOk ? h('span', { class: 'pill', title: 'Ajoute une clé Mapillary pour des photos du monde entier' }, 'Surtout la France') : null,
      h('span', { class: 'grow' }),
      reveal ? h('span', { class: 'pill ok' }, 'Réponse !') : timer(room, g.deadline, g.time));

    if (reveal) {
      const rows = Object.keys(g.dist).sort((a, b) => g.dist[a] - g.dist[b]);
      return h('div', { class: 'geo', 'data-key': 'geo' }, head,
        h('div', { class: 'geo-reveal-card glass pop', 'data-key': `geor-${g.i}` },
          h('span', { class: 'eyebrow' }, 'Tu étais'), h('b', null, g.place || '?')),
        h('div', { class: 'geo-reveal-slot', 'data-keep': '1', 'data-key': 'geo-reveal-slot' }),
        h('div', { class: 'pp-rank' }, rows.map((id, k) => {
          const p = v.byId(id) || { id, name: '???' };
          return h('div', { class: `score-row ${g.best?.includes(id) ? 'found' : ''}`, 'data-key': `geos-${id}`, style: { '--i': k } },
            avatar(p, 32), h('span', { class: 'grow' }, p.name), h('span', { class: 'muted' }, fmtKm(g.dist[id])), h('b', { class: 'pp-gain' }, `+${g.gained[id] || 0}`));
        })),
        !rows.length ? h('p', { class: 'muted center' }, 'Personne n’a posé d’épingle !') : null,
        h('p', { class: 'ly-note muted small' }, g.google ? 'Images et cartes © Google · Lieux : Nominatim (OpenStreetMap)' : `${walk.credit ? `${walk.credit} · ` : walk.mly ? 'Images Mapillary, CC BY-SA 4.0 · ' : ''}Cartes © OpenStreetMap / IGN · Lieux : Nominatim (OpenStreetMap)`));
    }

    const canWalk = g.move === 'libre' && !v.tv;
    const goog = g.google;
    const native = goog || (g.refs[g.i]?.s === 'm' && !mBroken); // visionneuse avec sa propre navigation
    return h('div', { class: `geo ${v.tv ? 'tv' : ''}`, 'data-key': 'geo' }, head,
      h('div', { class: `geo-stage ${expanded ? 'big-map' : ''}`, 'data-key': 'geo-stage' },
        h('div', { class: 'geo-view' },
          h('div', { class: 'geo-view-slot', 'data-keep': '1', 'data-key': 'geo-view-slot' }),
          !native && walk.failed ? h('div', { class: 'geo-fail' }, 'Cette photo ne s’affiche pas. Pose ton épingle au hasard… ou avance !') : null,
          canWalk && native ? h('div', { class: 'geo-walk' },
            h('button', { class: 'geo-step home', type: 'button', 'aria-label': 'Revenir au départ', title: 'Revenir au départ', onClick: () => { sfx.tick(); (goog ? gViewer : mViewer)?.home(); } }, '⌂')) : null,
          canWalk && !native ? h('div', { class: 'geo-walk' },
            h('button', { class: 'geo-step', type: 'button', disabled: !walk.pic?.prev || walk.busy, 'aria-label': 'Reculer', onClick: () => step(-1) }, '◀'),
            h('button', { class: 'geo-step home', type: 'button', disabled: !walk.steps || walk.busy, 'aria-label': 'Revenir au départ', title: 'Revenir au départ', onClick: () => step(0) }, '⌂'),
            h('button', { class: 'geo-step', type: 'button', disabled: !walk.pic?.next || walk.busy, 'aria-label': 'Avancer', onClick: () => step(1) }, '▶')) : null,
          !native && walk.credit ? h('small', { class: 'geo-credit' }, walk.credit) : null),
        playing ? h('div', { class: 'geo-guess' },
          h('div', { class: 'geo-guess-slot', 'data-keep': '1', 'data-key': 'geo-guess-slot' }),
          h('div', { class: 'geo-guess-bar' },
            h('button', { class: 'btn ghost small geo-expand', type: 'button', onClick: () => { expanded = !expanded; v.rerender(); setTimeout(() => guessMap?.render(), 50); } }, expanded ? 'Réduire la carte' : 'Agrandir la carte'),
            mine ? h('span', { class: 'geo-sent' }, 'Épingle posée !') : h('button', { class: 'btn primary', type: 'button', onClick: send }, h('span', null, 'Valider')))) : null),
      h('div', { class: 'who-answered' },
        h('span', { class: 'muted' }, v.tv ? 'Explorez et posez vos épingles sur vos téléphones !' : mine ? 'On attend les autres…' : canWalk ? (native ? 'Balade-toi avec les flèches au sol ou en cliquant sur la route, puis pose ton épingle' : 'Regarde autour de toi, avance avec ◀ ▶, puis pose ton épingle') : 'Regarde autour de toi, puis pose ton épingle'),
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
    if (g.phase === 'none') return;
    const Z = ZONES[g.zone] || ZONES.monde;
    const key = `${g.i}-${g.phase}`;
    const fresh = key !== lastKey;
    lastKey = key;
    const goog = g.google;
    const useMly = g.refs[g.i]?.s === 'm' && !mBroken;
    const viewSlot = root.querySelector('.geo-view-slot');
    if (viewSlot) {
      if (useMly) {
        if (!mViewer) mViewer = new MlyStreet();
        if (viewSlot.firstChild !== mViewer.el || viewSlot.childNodes.length > 1) viewSlot.replaceChildren(mViewer.el);
        const wk = `m${g.i}-${g.refs[g.i]?.ref}`;
        if (walk.key !== wk) {
          walk = { key: wk, spot: g.refs[g.i], pic: null, steps: 0, busy: false, credit: '', failed: false, mly: true };
          mViewer.show(g.refs[g.i].ref, { move: g.move === 'libre' && !v.tv }).catch((e) => {
            // visionneuse Mapillary indisponible : on repasse sur la visionneuse Kiwi
            console.warn('[kiwi] MapillaryJS', e); mBroken = true; walk.key = ''; curV?.rerender();
          });
        }
      } else if (goog) {
        if (!gViewer) gViewer = new GStreet();
        if (viewSlot.firstChild !== gViewer.el || viewSlot.childNodes.length > 1) viewSlot.replaceChildren(gViewer.el);
        const wk = `g${g.i}-${g.refs[g.i]?.ref}`;
        if (walk.key !== wk) {
          walk = { key: wk, spot: g.refs[g.i], pic: null, steps: 0, busy: false, credit: '', failed: false };
          gViewer.show(g.refs[g.i].ref, { move: g.move === 'libre' && !v.tv }).catch((e) => { console.warn('[kiwi] Street View', e); toast('Google Street View ne répond pas', 'warn'); });
        }
      } else {
        if (!viewer) viewer = new Pano({ label: 'Photo du lieu' });
        if (viewSlot.firstChild !== viewer.el || viewSlot.childNodes.length > 1) viewSlot.replaceChildren(viewer.el);
        const wk = `${g.i}-${g.refs[g.i]?.ref}`;
        if (walk.key !== wk) {
          walk = { key: wk, spot: g.refs[g.i], pic: null, steps: 0, busy: false, credit: '', failed: false };
          go(g.refs[g.i], false);
        }
        viewer.render();
      }
    }
    const onTap = (at) => {
      const c = curV; if (!c || c.g.answers[c.me.id] || c.g.phase !== 'q') return;
      draft.at = [+at[0].toFixed(5), +wrapLng(at[1]).toFixed(5)]; sfx.tick();
      (c.g.google ? gGuess : guessMap)?.setMarkers([{ at: draft.at, color: c.me.color, big: true }]);
    };
    const guessSlot = root.querySelector('.geo-guess-slot');
    if (guessSlot) {
      let map;
      if (goog) map = gGuess ||= new GMap({ center: Z.center, zoom: Z.zoom, minZoom: Z.minZoom, onTap });
      else map = guessMap ||= new Slippy({ provider: Z.provider, center: Z.center, zoom: Z.zoom, minZoom: Z.minZoom, maxZoom: 17, label: 'Carte : touche pour poser ton épingle', onTap });
      if (guessSlot.firstChild !== map.el || guessSlot.childNodes.length > 1) guessSlot.replaceChildren(map.el);
      if (fresh) { map.minZoom = Z.minZoom; map.setProvider(Z.provider); map.setView(Z.center, Z.zoom); map.setMarkers([]); }
      map.render();
    }
    const revealSlot = root.querySelector('.geo-reveal-slot');
    if (revealSlot && g.spot) {
      let map;
      if (goog) map = gReveal ||= new GMap({ center: Z.center, zoom: Z.zoom, minZoom: 1 });
      else map = revealMap ||= new Slippy({ provider: Z.provider, center: Z.center, zoom: Z.zoom, minZoom: 1, maxZoom: 15, label: 'Carte des réponses' });
      if (revealSlot.firstChild !== map.el || revealSlot.childNodes.length > 1) revealSlot.replaceChildren(map.el);
      if (fresh) {
        map.setProvider(Z.provider);
        const marks = Object.entries(g.answers).map(([id, at]) => { const p = v.byId(id) || {}; return { at, color: p.color || '#1E3A2F', label: p.name }; });
        map.setMarkers([...marks, { at: g.spot, color: '#1E3A2F', flag: true, big: true, label: '' }]);
        map.setLines(marks.map((m) => ({ from: m.at, to: g.spot, color: m.color })));
        requestAnimationFrame(() => map.fit([g.spot, ...marks.map((m) => m.at)], 50));
        if (g.best?.includes(v.me.id) && g.answers[v.me.id]) { sfx.correct(); buzz([20, 40, 20]); } else sfx.pop();
      }
      map.render();
    }
  },

  idle() { lastKey = ''; curV = null; walk = { key: '', spot: null, pic: null, steps: 0, busy: false, credit: '', failed: false }; },
};

// ---------- balade : charger une photo, avancer, reculer, revenir au départ ----------
async function go(spot, keepView, delta = 0) {
  if (!spot || !viewer) return;
  const key = walk.key;
  walk.busy = true; curV?.rerender();
  try {
    const pic = await openPic(spot);
    if (walk.key !== key) return;
    const ok = await viewer.show(pic.url, { pano: pic.pano, keepView, heading: pic.heading, hd: pic.hd });
    if (walk.key !== key) return;
    walk.pic = pic; walk.credit = pic.credit; walk.failed = !ok; walk.steps = Math.max(0, walk.steps + delta);
    // on prépare la suite pour que le pas suivant soit instantané
    for (const nb of [pic.next, pic.prev]) if (nb) openPic(nb).then((p) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = p.url; }).catch(() => {});
  } catch (e) {
    console.warn('[kiwi] photo indisponible', e);
    if (walk.key === key) walk.failed = true;
  }
  if (walk.key === key) { walk.busy = false; curV?.rerender(); }
}
function step(dir) {
  if (walk.busy) return;
  sfx.tick();
  if (dir === 0) { walk.steps = 0; go(walk.spot, false); return; }
  const nb = dir > 0 ? walk.pic?.next : walk.pic?.prev;
  if (nb) go(nb, true, 1);
}
