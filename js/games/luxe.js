// LUXE OU PAS LUXE : deux objets qui se ressemblent, l'un coûte une fortune, l'autre presque
// rien. Tout le monde vote pour celui qui est « le luxe ». Plus tu réponds vite, plus tu gagnes.
// Deux sources :
//  - les objets de la soirée : chaque joueur photographie ses propres affaires et donne leur prix
//    (les photos circulent seulement entre les joueurs du salon, rien n'est enregistré) ;
//  - le catalogue Kiwi : paires décrites, illustrations originales, prix indicatifs.
import { h } from '../dom.js';
import { timer, pack, unpack } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { toast, confetti } from '../fx.js';
import { newId } from '../store.js';
import { PAIRS, art, CATEGORIES, CAT_ART } from '../luxe/catalogue.js';

const REVEAL = 6500, COLLECT_MS = 120000, MAX_ITEMS = 3;
const TINTS = [['#7C5CE0', '#F0466A'], ['#1FA774', '#E89A00'], ['#3F8CFF', '#B5543B']];
const IMG = new Map();   // photos reçues (id -> data URL), jamais envoyées au serveur
const MINE = new Map();  // mes photos (renvoyées aux joueurs qui arrivent)
let lastKey = '';
let roomRef = null;
let form = { cat: 'Vêtement', label: '', price: '', img: null };

const euros = (n) => (n < 100 && n % 1 ? `${n.toFixed(2).replace('.', ',')} €` : `${Math.round(n).toLocaleString('fr-FR')} €`);
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Paires d'objets de la soirée : même catégorie si possible, écart de prix net, propriétaires différents
export function pairItems(items) {
  const left = [...items].sort((a, b) => b.price - a.price);
  const pairs = [];
  const take = (pred) => {
    for (let i = 0; i < left.length; i++) for (let j = left.length - 1; j > i; j--) {
      const a = left[i], b = left[j];
      if (a.price >= b.price * 1.8 && pred(a, b)) { pairs.push([a, b]); left.splice(j, 1); left.splice(i, 1); return true; }
    }
    return false;
  };
  while (take((a, b) => a.cat === b.cat && a.owner !== b.owner)) { /* même catégorie, deux joueurs */ }
  while (take((a, b) => a.cat === b.cat)) { /* même catégorie */ }
  while (take(() => true)) { /* duel libre */ }
  return pairs;
}

function catalogueRounds(n) {
  return shuffle(PAIRS).slice(0, n).map(([cat, kind, ld, lp, cd, cp]) => ({ src: 'cat', cat, lux: { desc: ld, price: lp, art: kind }, cheap: { desc: cd, price: cp, art: kind } }));
}

function buildRounds(g, ctx) {
  const sec = unpack(g.secret) || { prices: {} };
  const items = Object.entries(g.items).map(([id, it]) => ({ id, ...it, price: sec.prices[id] })).filter((x) => x.price > 0);
  const party = pairItems(items).map(([a, b]) => ({ src: 'photo', cat: a.cat === b.cat ? a.cat : 'Duel libre', lux: { desc: a.label, price: a.price, img: a.id, owner: a.owner, art: CAT_ART[a.cat] }, cheap: { desc: b.label, price: b.price, img: b.id, owner: b.owner, art: CAT_ART[b.cat] } }));
  let rounds = g.source === 'catalogue' ? [] : party.slice(0, g.n);
  if (g.source !== 'soiree' || !rounds.length) rounds = [...rounds, ...catalogueRounds(g.n - rounds.length)];
  if (g.source === 'soiree' && !party.length) g.notice = 'Pas assez d’objets avec des prix assez différents : place au catalogue !';
  rounds = shuffle(rounds).slice(0, g.n);
  // le luxe est à gauche ou à droite au hasard ; les prix restent secrets jusqu'à la révélation
  const pub = (x) => ({ desc: x.desc || '', img: x.img || null, owner: x.owner || null, art: x.art || 'bag' });
  const answers = [];
  g.rounds = rounds.map((r) => {
    const luxLeft = Math.random() < 0.5;
    const [A, B] = luxLeft ? [r.lux, r.cheap] : [r.cheap, r.lux];
    answers.push({ lux: luxLeft ? 0 : 1, prices: [A.price, B.price] });
    return { src: r.src, cat: r.cat, a: pub(A), b: pub(B) };
  });
  g.secret = pack({ ...sec, answers });
  g.n = g.rounds.length;
  g.i = 0;
  ask(g, ctx.now);
}

function ask(g, now) { g.phase = 'q'; g.startAt = now; g.deadline = now + g.time; g.votes = {}; g.gained = {}; g.result = null; return true; }

export default {
  id: 'luxe', name: 'Luxe ou pas Luxe', color: '#C9A227', min: 2, max: 10, tag: 'Ambiance · 2 à 10',
  desc: 'Deux objets qui se ressemblent : un coûte une fortune, l’autre trois fois rien. Lequel est le luxe ? Prenez aussi vos propres affaires en photo !',
  icon: '<svg viewBox="0 0 100 100"><path d="M18 70 26 30l16 16 8-22 8 22 16-16 8 40z" fill="#FFE27A"/><rect x="18" y="70" width="64" height="10" rx="4" fill="#fff"/><circle cx="26" cy="28" r="5" fill="#fff"/><circle cx="50" cy="22" r="5" fill="#fff"/><circle cx="74" cy="28" r="5" fill="#fff"/></svg>',
  settings: [
    { key: 'source', label: 'Objets', options: ['mix', 'soiree', 'catalogue'], labels: { mix: 'Soirée + catalogue', soiree: 'Nos objets', catalogue: 'Catalogue' }, def: 'mix' },
    { key: 'rounds', label: 'Duels', options: [6, 10, 15], def: 10 },
    { key: 'time', label: 'Temps', options: [10, 15, 20], def: 15, unit: ' s' },
  ],

  async start(ctx) {
    const source = ctx.settings.source || 'mix';
    const g = { source, n: ctx.settings.rounds || 10, time: (ctx.settings.time || 15) * 1000, players: ctx.ids, items: {}, ready: {}, secret: pack({ prices: {} }), rounds: [] };
    if (source === 'catalogue') buildRounds(g, ctx);
    else { g.phase = 'collect'; g.deadline = ctx.now + COLLECT_MS; }
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (g.phase === 'collect') {
      if (type === 'item' && data && g.players.includes(from)) {
        const mine = Object.values(g.items).filter((x) => x.owner === from).length;
        const price = Number(data.price);
        if (mine >= MAX_ITEMS || !(price > 0 && price < 1e6) || !CATEGORIES.includes(data.cat) || typeof data.id !== 'string') return false;
        g.items[data.id.slice(0, 40)] = { owner: from, cat: data.cat, label: String(data.label || '').slice(0, 60) };
        const sec = unpack(g.secret); sec.prices[data.id.slice(0, 40)] = Math.round(price * 100) / 100; g.secret = pack(sec);
        return true;
      }
      if (type === 'unitem' && g.items[data]?.owner === from) { delete g.items[data]; return true; }
      if (type === 'ready' && g.players.includes(from)) { g.ready[from] = true; return true; }
      if (type === 'go' && ctx.room.canLead(from)) { buildRounds(g, ctx); return true; }
      return false;
    }
    if (type !== 'vote' || g.phase !== 'q' || !g.players.includes(from) || from in g.votes) return false;
    const c = Number(data);
    if (c !== 0 && c !== 1) return false;
    g.votes[from] = { c, t: ctx.now - g.startAt };
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    const present = g.players.filter((id) => ctx.ids.includes(id));
    if (g.phase === 'collect') {
      if (now >= g.deadline || (present.length && present.every((id) => g.ready[id]))) { buildRounds(g, ctx); return true; }
      return false;
    }
    if (g.phase === 'q' && (now >= g.deadline || (present.length && present.every((id) => id in g.votes)))) {
      const res = unpack(g.secret).answers[g.i];
      g.result = res;
      g.gained = {};
      for (const [id, v] of Object.entries(g.votes)) if (v.c === res.lux) { const pts = 500 + Math.round(500 * Math.max(0, 1 - v.t / g.time)); g.gained[id] = pts; ctx.score(id, pts); }
      g.phase = 'reveal'; g.until = now + REVEAL;
      return true;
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
    roomRef = room;
    if (g.phase === 'collect') return collectView(v);
    const r = g.rounds[g.i];
    const reveal = g.phase === 'reveal';
    const mine = g.votes[me.id];
    const playing = g.players.includes(me.id) && !v.tv;
    const tint = TINTS[g.i % TINTS.length];
    const card = (side, k) => {
      const isLux = reveal && g.result.lux === k;
      const voters = Object.entries(g.votes).filter(([, x]) => x.c === k).map(([id]) => v.byId(id) || { id, name: '?' });
      const img = side.img ? IMG.get(side.img) : null;
      const owner = side.owner ? v.byId(side.owner) : null;
      return h('div', { class: `lx-card glass ${reveal ? (isLux ? 'lux' : 'cheap') : ''} ${mine?.c === k ? 'picked' : ''}`, 'data-key': `lx-${g.i}-${k}`, style: { '--i': k } },
        h('span', { class: 'lx-letter' }, k ? 'B' : 'A'),
        h('div', { class: 'lx-visual' }, img ? h('img', { src: img, alt: side.desc || 'Objet' }) : side.img ? h('div', { class: 'lx-wait' }, 'Photo en route…') : h('div', { class: 'lx-art', 'data-html': true, html: art(side.art, tint[k]) })),
        h('p', { class: 'lx-desc' }, side.desc || ''),
        reveal ? h('div', { class: 'lx-price pop' }, isLux ? h('b', null, '👑 Luxe') : h('b', null, 'Pas luxe'), h('span', null, euros(g.result.prices[k])), owner ? h('small', null, `à ${owner.name}`) : null) : null,
        playing && !reveal ? h('button', { class: 'btn primary lx-vote', type: 'button', disabled: !!mine, onClick: () => { sfx.select(); buzz(20); v.act('vote', k); } }, h('span', null, mine?.c === k ? 'Voté !' : 'C’est le luxe !')) : null,
        h('div', { class: 'lx-voters' }, voters.map((p) => avatar(p, 28))));
    };
    return h('div', { class: 'lx', 'data-key': 'lx' },
      h('div', { class: 'quiz-head' },
        h('span', { class: 'pill dark' }, `Duel ${g.i + 1} / ${g.n}`),
        h('span', { class: 'pill' }, r.src === 'photo' ? `Objets de la soirée · ${r.cat}` : r.cat),
        h('span', { class: 'grow' }),
        reveal ? h('span', { class: 'pill ok' }, 'Révélation !') : timer(room, g.deadline, g.time)),
      g.notice && g.i === 0 && !reveal ? h('p', { class: 'ly-notice' }, g.notice) : null,
      h('h2', { class: 'stage-title lx-q' }, reveal ? (g.gained[me.id] ? `Bien vu ! +${g.gained[me.id]}` : mine ? 'Raté !' : 'Révélation') : 'Lequel est le luxe ?'),
      h('div', { class: 'lx-duel' }, card(r.a, 0), h('span', { class: 'lx-vs', 'aria-hidden': 'true' }, 'VS'), card(r.b, 1)),
      r.src === 'cat' ? h('p', { class: 'ly-note muted small' }, 'Catalogue Kiwi : objets décrits sans marque, prix indicatifs.') : null);
  },

  splash(v) {
    const g = v.g;
    if (g.phase !== 'q' || g.i === 0) return null;
    return { key: `lx-${g.i}`, title: g.i === g.n - 1 ? 'Dernier duel !' : `Duel ${g.i + 1}`, sub: 'Luxe ou pas luxe ?' };
  },

  after(v) {
    const g = v.g;
    const key = `${g.i}-${g.phase}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.phase === 'reveal') {
      if (g.gained[v.me.id]) { sfx.correct(); buzz([20, 40, 20]); if (g.gained[v.me.id] > 900) confetti(40); } else sfx.wrong();
    }
  },

  // photos des objets : elles circulent entre joueurs, sans passer par l'état du salon
  onFx(v, f) {
    if (f?.t === 'lx-img' && typeof f.data === 'string' && f.data.startsWith('data:image/') && f.data.length < 200000) { IMG.set(f.id, f.data); v.rerender(); }
  },
  onHello(v) { for (const [id, data] of MINE) v.room.fx({ t: 'lx-img', id, data }); },
  idle() { lastKey = ''; form = { cat: 'Vêtement', label: '', price: '', img: null }; },
};

// ---------- collecte des objets ----------
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 480 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7);
}

function collectView(v) {
  const { g, room, me } = v;
  const mine = Object.entries(g.items).filter(([, x]) => x.owner === me.id);
  const total = Object.keys(g.items).length;
  const playing = g.players.includes(me.id) && !v.tv;
  const add = async (e) => {
    e.preventDefault();
    const price = Number(String(form.price).replace(',', '.').replace(/\s/g, ''));
    if (!form.img) { toast('Prends d’abord une photo de ton objet', 'warn'); return; }
    if (!(price > 0)) { toast('Indique le prix de ton objet', 'warn'); return; }
    const id = newId().slice(0, 20);
    IMG.set(id, form.img); MINE.set(id, form.img);
    room.fx({ t: 'lx-img', id, data: form.img });
    v.act('item', { id, cat: form.cat, label: form.label.trim(), price });
    sfx.select();
    form = { cat: form.cat, label: '', price: '', img: null };
    v.rerender();
  };
  return h('div', { class: 'lx lx-collect', 'data-key': 'lx-collect' },
    h('div', { class: 'quiz-head' },
      h('span', { class: 'pill dark' }, 'Objets de la soirée'), h('span', { class: 'pill' }, `${total} objet${total > 1 ? 's' : ''}`),
      h('span', { class: 'grow' }), timer(room, g.deadline, COLLECT_MS)),
    h('h2', { class: 'stage-title' }, v.tv ? 'Photographiez vos affaires sur vos téléphones !' : 'Prends en photo jusqu’à 3 de tes affaires'),
    h('p', { class: 'muted center' }, 'Un objet cher, un objet pas cher… et donne son vrai prix (même approximatif). Pas de visage sur les photos ! Elles ne sont vues que par les joueurs du salon et ne sont enregistrées nulle part.'),
    playing && mine.length < MAX_ITEMS ? h('form', { class: 'lx-form glass', onSubmit: add, 'data-key': 'lx-form' },
      h('label', { class: 'lx-shot' }, form.img ? h('img', { src: form.img, alt: 'Ta photo' }) : h('span', null, '📷 Prendre une photo'),
        h('input', { type: 'file', accept: 'image/*', capture: 'environment', onChange: async (e) => { const f = e.target.files[0]; if (!f) return; try { form.img = await shrink(f); v.rerender(); } catch { toast('Photo illisible', 'warn'); } } })),
      h('div', { class: 'lx-fields' },
        h('label', null, 'Catégorie', h('select', { onChange: (e) => { form.cat = e.target.value; } }, CATEGORIES.map((c) => h('option', { selected: c === form.cat }, c)))),
        h('label', null, 'Description (facultatif)', h('input', { maxlength: '60', value: form.label, placeholder: 'ex. Sweat noir', onInput: (e) => { form.label = e.target.value; } })),
        h('label', null, 'Prix payé (€)', h('input', { inputmode: 'decimal', value: form.price, placeholder: 'ex. 35', onInput: (e) => { form.price = e.target.value; } })),
        h('button', { class: 'btn primary', type: 'submit' }, h('span', null, 'Ajouter')))) : null,
    mine.length ? h('div', { class: 'lx-mine' }, mine.map(([id, x]) => h('div', { class: 'lx-item glass', 'data-key': `mi-${id}` },
      IMG.get(id) ? h('img', { src: IMG.get(id), alt: '' }) : null, h('span', null, x.label || x.cat),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Retirer', onClick: () => v.act('unitem', id) }, '×')))) : null,
    h('div', { class: 'row center gap' },
      playing ? h('button', { class: 'btn big', type: 'button', disabled: !!g.ready[me.id], onClick: () => { sfx.select(); v.act('ready'); } }, h('span', null, g.ready[me.id] ? 'Prêt !' : 'J’ai fini')) : null,
      room.canLead() ? h('button', { class: 'btn primary big', type: 'button', onClick: () => v.act('go') }, h('span', null, 'Lancer les duels')) : null),
    h('div', { class: 'who-answered' }, h('span', { class: 'muted' }, `${Object.keys(g.ready).length} / ${g.players.length} ont fini`),
      h('div', { class: 'row gap-s' }, v.players.map((p) => h('span', { class: `mini ${g.ready[p.id] ? 'done' : ''}`, 'data-key': `m-${p.id}`, title: p.name }, avatar(p, 34))))));
}
