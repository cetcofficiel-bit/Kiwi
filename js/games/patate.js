// PATATE CHAUDE : la patate brûlante passe de main en main. Quand tu l'as, trouve vite un mot
// qui contient la syllabe affichée (ex. « TRA » → « quatre »… non ! « trappe » !) pour la refiler
// au suivant. Personne ne sait quand elle explose. Boum = un cœur en moins. Dernier en vie gagne.
// Les mots sont vérifiés dans le Wiktionnaire (API publique, contenu sous licence CC BY-SA) ;
// si le Wiktionnaire ne répond pas, le mot est accepté de bonne foi.
import { h } from '../dom.js';
import { pack, unpack, norm } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { toast, confetti, shake } from '../fx.js';

const SYL = {
  facile: ['an', 'on', 'ou', 'er', 'es', 're', 'te', 'le', 'en', 'in', 'ra', 'ma', 'ch', 'ai', 'ti', 'la', 'de', 'ne', 'pa', 'ar', 'or', 'oi', 'au', 'is', 'it', 'ri', 'ca', 'ta', 'mo', 'ro', 'li', 'po', 'sa', 'tu', 'pe', 'ge', 'ba', 'co', 'me', 'se'],
  normal: ['tra', 'pre', 'con', 'tre', 'eau', 'oir', 'que', 'gra', 'pla', 'bri', 'cro', 'ion', 'ais', 'ent', 'ous', 'ell', 'ett', 'ati', 'ant', 'ier', 'eur', 'our', 'ach', 'ois', 'ill', 'ass', 'ign', 'ble', 'cha', 'cou', 'man', 'mon', 'par', 'por', 'ren', 'sion', 'tion', 'ment', 'pro', 'dis'],
  dur: ['oux', 'gn', 'ph', 'ui', 'oeu', 'aill', 'euil', 'ouill', 'ique', 'isme', 'able', 'eux', 'aine', 'erie', 'ance', 'ence', 'oire', 'ure', 'ade', 'age', 'ode', 'ule', 'ope', 'ave', 'ive', 'ize', 'yl', 'xi', 'ky', 'za', 'ju', 'vr', 'bl', 'pt', 'mn', 'cl', 'sc', 'fl', 'gr', 'oc'],
};
const MIN_TURN = 5000, FUSE = [14000, 30000], BOOM_SHOW = 2200;
const pickSyl = (level, last) => { const l = SYL[level] || SYL.normal; let s; do s = l[(Math.random() * l.length) | 0]; while (s === last && l.length > 1); return s; };

// ---------- vérification Wiktionnaire (faite par l'hôte, avec cache) ----------
const API = 'https://fr.wiktionary.org/w/api.php';
const CACHE = new Map();
async function api(params) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 3000);
  try {
    const r = await fetch(`${API}?${new URLSearchParams({ format: 'json', origin: '*', ...params })}`, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
const isFrench = (data) => Object.values(data?.query?.pages || {}).some((p) => !('missing' in p) && (p.categories || []).some((c) => /en français/i.test(c.title)));
export async function checkWord(word) {
  const w = word.toLowerCase();
  if (CACHE.has(w)) return CACHE.get(w);
  let res;
  try {
    const exact = await api({ action: 'query', redirects: '1', prop: 'categories', cllimit: 'max', titles: w });
    if (isFrench(exact)) res = 'ok';
    else {
      // sans accent ? (« ecole » → « école ») : on cherche les titres qui s'écrivent pareil sans accents
      const sug = await api({ action: 'opensearch', search: w, limit: '10', namespace: '0' });
      const same = (sug?.[1] || []).filter((x) => norm(x) === norm(w) && x.toLowerCase() !== w).slice(0, 5);
      res = same.length && isFrench(await api({ action: 'query', redirects: '1', prop: 'categories', cllimit: 'max', titles: same.join('|') })) ? 'ok' : 'unknown';
    }
  } catch { res = 'offline'; }
  if (res !== 'offline') CACHE.set(w, res);
  return res;
}

// ---------- état ----------
function alive(g, ctx) { return g.order.filter((id) => g.lives[id] > 0 && ctx.ids.includes(id)); }
function nextHolder(g, ctx) {
  const n = g.order.length;
  const from = g.order.indexOf(g.holder);
  for (let k = 1; k <= n; k++) { const id = g.order[(from + k) % n]; if (g.lives[id] > 0 && ctx.ids.includes(id)) return id; }
  return null;
}
function newBomb(g, now) {
  const sec = unpack(g.secret) || {};
  sec.boomAt = now + FUSE[0] + Math.random() * (FUSE[1] - FUSE[0]);
  g.secret = pack(sec);
}
function pass(g, ctx, to) {
  g.holder = to; g.turnAt = ctx.now; g.turn++;
  g.syl = pickSyl(g.level, g.syl);
  const sec = unpack(g.secret);
  sec.boomAt = Math.max(sec.boomAt, ctx.now + MIN_TURN);
  g.secret = pack(sec);
}
function eliminate(g, ctx, id) {
  g.out.push(id);
  ctx.score(id, g.out.length * 150);
}
function endIfOver(g, ctx) {
  const left = alive(g, ctx);
  if (left.length > 1) return false;
  for (const id of left) ctx.score(id, 1000);
  g.phase = 'over'; g.until = ctx.now + 2500; g.winner = left[0] || null;
  if (g.winner) { g.winners = [g.winner]; g.endTitle = `${ctx.room.byId(g.winner)?.name || 'Un joueur'} survit à la patate !`; }
  return true;
}

let lastSeen = '';
let draft = '';
let typing = { turn: -1, text: '' };
let lastSent = 0;

export default {
  id: 'patate', name: 'Patate Chaude', color: '#E0702C', min: 2, max: 12, tag: 'Mots · 2 à 12',
  desc: 'La patate va exploser ! Trouve un mot qui contient la syllabe pour la refiler au suivant. Boum = un cœur en moins.',
  icon: '<svg viewBox="0 0 100 100"><ellipse cx="48" cy="58" rx="32" ry="26" fill="#E8B26A" transform="rotate(-14 48 58)"/><circle cx="38" cy="52" r="3" fill="#A86A2C"/><circle cx="56" cy="64" r="3" fill="#A86A2C"/><circle cx="48" cy="46" r="2.5" fill="#A86A2C"/><path d="M66 36c6-10 14-12 20-8" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M84 20l4 6-6 2" stroke="#FFE27A" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
  settings: [
    { key: 'lives', label: 'Cœurs', options: [1, 2, 3], def: 2 },
    { key: 'level', label: 'Syllabes', options: ['facile', 'normal', 'dur'], labels: { facile: 'Faciles', normal: 'Normales', dur: 'Corsées' }, def: 'normal' },
    { key: 'check', label: 'Dictionnaire', options: ['wiki', 'libre'], labels: { wiki: 'Wiktionnaire', libre: 'Confiance' }, def: 'wiki' },
  ],

  start(ctx) {
    const order = [...ctx.ids].sort(() => Math.random() - 0.5);
    const lives = Object.fromEntries(order.map((id) => [id, ctx.settings.lives || 2]));
    const g = {
      order, lives, level: ctx.settings.level || 'normal', check: ctx.settings.check || 'wiki',
      holder: order[0], turn: 0, turnAt: ctx.now, syl: '', used: [], words: [], out: [],
      phase: 'play', boom: null, pending: null, secret: pack({}),
    };
    g.syl = pickSyl(g.level, '');
    newBomb(g, ctx.now);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'word' || g.phase !== 'play' || from !== g.holder || g.pending) return false;
    const raw = String(data || '').trim().slice(0, 30);
    const n = norm(raw);
    if (n.length < 3 || !/^[\p{L}' -]+$/u.test(raw)) return reject(g, ctx, from, 'Trop court');
    if (!n.includes(norm(g.syl))) return reject(g, ctx, from, `Il faut « ${g.syl.toUpperCase()} »`);
    if (g.used.includes(n)) return reject(g, ctx, from, 'Déjà utilisé');
    if (g.check === 'libre') return accept(g, ctx, from, raw, n, true);
    // vérification asynchrone : la patate continue de chauffer pendant ce temps
    g.pending = { by: from, word: raw, turn: g.turn, at: ctx.now };
    const room = ctx.room;
    checkWord(raw).then((res) => {
      const c = room._ctx();
      const gg = c.g;
      if (!gg || gg !== g || gg.pending?.turn !== g.turn || gg.phase !== 'play') return;
      gg.pending = null;
      if (res === 'unknown') reject(gg, c, from, 'Pas dans le dictionnaire');
      else accept(gg, c, from, raw, n, res === 'ok');
      room._commit();
    });
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'over') { if (now < g.until) return false; ctx.finish(); return true; }
    if (g.phase === 'boom') {
      if (now < g.until) return false;
      if (endIfOver(g, ctx)) return true;
      g.phase = 'play'; g.boom = null;
      const to = g.lives[g.holder] > 0 && ctx.ids.includes(g.holder) ? g.holder : nextHolder(g, ctx);
      pass(g, ctx, to); newBomb(g, now);
      return true;
    }
    // vérification restée sans réponse (hôte changé en cours de route…) : le joueur peut réessayer
    if (g.pending && now - (g.pending.at || 0) > 8000) { g.pending = null; return true; }
    // le porteur a quitté le salon : on passe au suivant
    if (!ctx.ids.includes(g.holder)) {
      if (endIfOver(g, ctx)) return true;
      g.pending = null; pass(g, ctx, nextHolder(g, ctx)); return true;
    }
    if (now >= unpack(g.secret).boomAt && !g.pending) {
      g.lives[g.holder]--;
      if (g.lives[g.holder] <= 0) eliminate(g, ctx, g.holder);
      g.boom = { id: g.holder, syl: g.syl, n: g.turn };
      g.phase = 'boom'; g.until = now + BOOM_SHOW;
      return true;
    }
    return false;
  },

  view(v) {
    const { g, me } = v;
    const holder = v.byId(g.holder) || { id: g.holder, name: '?' };
    const mine = g.holder === me.id && g.phase === 'play' && !v.tv;
    const live = typing.turn === g.turn ? typing.text : '';
    const n = g.order.length;
    const seats = g.order.map((id, k) => {
      const p = v.byId(id) || { id, name: '?' };
      const ang = (k / n) * Math.PI * 2 - Math.PI / 2;
      const dead = g.lives[id] <= 0;
      return h('div', { class: `pc-seat ${id === g.holder ? 'hold' : ''} ${dead ? 'dead' : ''} ${g.boom?.id === id ? 'boomed' : ''}`, 'data-key': `pc-${id}`, 'data-pid': id,
        style: { left: `${50 + Math.cos(ang) * 40}%`, top: `${50 + Math.sin(ang) * 38}%` } },
        avatar(p, n > 8 ? 40 : 52),
        h('span', { class: 'pc-name' }, p.name),
        h('span', { class: 'pc-lives', 'aria-label': `${g.lives[id]} cœur(s)` }, dead ? '💀' : '❤️'.repeat(g.lives[id])),
        id === g.holder && live ? h('span', { class: 'pc-typing' }, live) : null);
    });
    const hk = g.order.indexOf(g.holder);
    const ang = (hk / n) * 360 - 90;
    const status = g.phase === 'boom'
      ? h('h2', { class: 'stage-title pc-status boom' }, `BOUM ! ${(v.byId(g.boom.id) || {}).name || '?'} ${g.lives[g.boom.id] > 0 ? 'perd un cœur' : 'est éliminé'}`)
      : g.phase === 'over'
        ? h('h2', { class: 'stage-title pc-status' }, g.winner ? `${(v.byId(g.winner) || {}).name} survit à la patate !` : 'Plus personne !')
        : h('h2', { class: 'stage-title pc-status' }, mine ? 'À toi ! Vite, un mot !' : `${holder.name} a la patate…`);
    const submit = (e) => {
      e.preventDefault();
      const inp = e.currentTarget.querySelector('input');
      const w = inp.value.trim();
      if (!w) return;
      v.act('word', w);
      sfx.select();
    };
    return h('div', { class: 'pc', 'data-key': 'pc' },
      h('div', { class: 'quiz-head' },
        h('span', { class: 'pill dark' }, `${g.used.length} mot${g.used.length > 1 ? 's' : ''}`),
        h('span', { class: 'pill' }, g.check === 'wiki' ? 'Wiktionnaire' : 'Sur l’honneur'),
        h('span', { class: 'grow' })),
      status,
      h('div', { class: `pc-table ${g.phase}`, 'data-key': 'pc-table' },
        seats,
        h('div', { class: 'pc-center' },
          h('div', { class: `pc-potato ${g.phase === 'boom' ? 'exploded' : ''}`, 'data-key': `pot-${g.boom ? 'b' + g.boom.n : 'p'}`, style: { '--a': `${ang}deg` } },
            h('span', { class: 'pc-arrow', 'aria-hidden': 'true' }),
            h('span', { class: 'pc-body', 'aria-hidden': 'true', html: POTATO }),
            g.phase === 'boom' ? h('span', { class: 'pc-blast', 'aria-hidden': 'true' }, '💥') : null),
          h('div', { class: 'pc-syl', 'data-key': `syl-${g.turn}` }, (g.phase === 'boom' ? g.boom.syl : g.syl).toUpperCase()),
          g.pending ? h('div', { class: 'pc-check' }, `« ${g.pending.word} » … vérification`) : null)),
      mine ? h('form', { class: 'pc-form', onSubmit: submit, 'data-key': `pc-form-${g.turn}` },
        h('input', { id: 'pc-in', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'send', maxlength: '30', placeholder: 'Ton mot…', 'aria-label': 'Ton mot', value: draft,
          onInput: (e) => { draft = e.target.value; const now = Date.now(); if (now - lastSent > 120) { lastSent = now; v.room.fx({ t: 'pc-type', turn: g.turn, text: draft.slice(0, 30) }); } } }),
        h('button', { class: 'btn primary', type: 'submit', disabled: !!g.pending }, h('span', null, 'Passer !'))) : null,
      g.words.length ? h('div', { class: 'pc-words' }, g.words.slice(-8).reverse().map((w, k) => h('span', { class: `pc-word ${w.ok ? '' : 'unchecked'}`, 'data-key': `w-${g.used.length - k}`, title: w.ok ? '' : 'Non vérifié (Wiktionnaire injoignable)' },
        avatar(v.byId(w.by) || { id: w.by }, 22), w.word))) : null,
      g.check === 'wiki' ? h('p', { class: 'ly-note muted small' }, 'Vérification : Wiktionnaire (fr.wiktionary.org), licence CC BY-SA.') : null);
  },

  after(v, root) {
    const g = v.g;
    const key = `${g.turn}-${g.phase}-${g.used.length}`;
    if (key === lastSeen) return;
    const prev = lastSeen;
    lastSeen = key;
    if (g.phase === 'boom') {
      sfx.penalty(); buzz(g.boom.id === v.me.id ? [80, 40, 160] : 40);
      shake(root.querySelector('.pc-table'));
      return;
    }
    if (g.phase === 'over') { if (g.winner === v.me.id) { sfx.win(); confetti(); } return; }
    if (!prev.startsWith(`${g.turn}-`)) {
      draft = '';
      if (g.holder === v.me.id && !v.tv) {
        sfx.go(); buzz([30, 30, 30]);
        const inp = root.querySelector('#pc-in');
        if (inp) { inp.value = ''; inp.focus({ preventScroll: true }); }
      } else sfx.whoosh();
    }
  },

  onFx(v, f) {
    if (f?.t === 'pc-type' && f.turn === v.g.turn && f.from === v.g.holder) { typing = { turn: f.turn, text: String(f.text || '').slice(0, 30) }; v.rerender(); }
    if (f?.t === 'pc-no' && f.to === v.me.id) { toast(f.why, 'warn'); sfx.wrong(); buzz(60); shake(document.querySelector('.pc-form')); }
  },
  idle() { lastSeen = ''; draft = ''; typing = { turn: -1, text: '' }; },
};

function accept(g, ctx, from, raw, n, ok) {
  g.used.push(n);
  g.words.push({ by: from, word: raw, ok });
  if (g.words.length > 30) g.words.shift();
  ctx.score(from, 100 + 10 * n.length);
  pass(g, ctx, nextHolder(g, ctx));
  return true;
}
function reject(g, ctx, to, why) {
  ctx.room.fx({ t: 'pc-no', to, why }, true);
  return false;
}

const POTATO = '<svg viewBox="0 0 120 100"><path d="M86 30c8-14 18-18 26-12" stroke="#5B4636" stroke-width="5" fill="none" stroke-linecap="round"/><circle class="pc-spark" cx="112" cy="18" r="7" fill="#FFB020"/><ellipse cx="56" cy="58" rx="44" ry="34" fill="#E8B26A" transform="rotate(-12 56 58)"/><ellipse cx="46" cy="48" rx="16" ry="9" fill="#F4CF94" transform="rotate(-12 46 48)"/><circle cx="40" cy="64" r="3.5" fill="#A86A2C"/><circle cx="66" cy="72" r="3.5" fill="#A86A2C"/><circle cx="72" cy="50" r="3" fill="#A86A2C"/><circle cx="30" cy="54" r="2.5" fill="#A86A2C"/></svg>';
