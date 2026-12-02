// CARTE FOLLE : jeu de cartes de défausse. Pose une carte de la même couleur
// ou du même symbole que celle du dessus ; premier à vider sa main gagne la manche.
// Cartes spéciales : +2, Inversion, Passe, Joker (choix de couleur), Joker +4.
import { h, icon } from '../dom.js';
import { shuffle } from '../content.js';
import { timer, btn, pack, unpack, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { confetti, bubbleAt, shake } from '../fx.js';
import { store } from '../store.js';

const TURN_MS = 25000, DECIDE_MS = 12000, ROUND_MS = 9000, HAND = 7, CATCH_GRACE = 1500;

export const COLORS = {
  r: { name: 'Rouge', hex: '#F0466A', d: '#A8213F' },
  y: { name: 'Jaune', hex: '#FFC531', d: '#B07A00' },
  g: { name: 'Vert', hex: '#2FB765', d: '#18783D' },
  b: { name: 'Bleu', hex: '#3F8CFF', d: '#1E56C2' },
};
const ORDER_C = 'rygbw';
const ORDER_V = '0123456789SRDWF';
const SVG_REV = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 16a12 12 0 0 1 21-6l3 3"/><path d="M33 6v8h-8"/><path d="M32 24a12 12 0 0 1-21 6l-3-3"/><path d="M7 34v-8h8"/></svg>';
const SVG_SKIP = '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"><circle cx="20" cy="20" r="14"/><path d="M10 30 30 10"/></svg>';
const NAMES = { D: '+2', R: 'Inversion', S: 'Passe', W: 'Joker', F: 'Joker +4' };

let pickFor = null;
let flyFrom = null;
let lastSeq = -1;
let lastTurn = '';
let lastMatch = null;

export const value = (c) => (/\d/.test(c.v) ? Number(c.v) : c.c === 'w' ? 50 : 20);
export const label = (c) => (/\d/.test(c.v) ? c.v : c.v === 'D' ? '+2' : c.v === 'F' ? '+4' : '');
export const cardName = (c) => (c.c === 'w' ? NAMES[c.v] : `${NAMES[c.v] || c.v} ${COLORS[c.c].name.toLowerCase()}`);

export function buildDeck() {
  const deck = [];
  let i = 0;
  for (const c of 'rygb') {
    deck.push({ i: i++, c, v: '0' });
    for (let k = 0; k < 2; k++) for (const v of '123456789DRS') deck.push({ i: i++, c, v });
  }
  for (let k = 0; k < 4; k++) { deck.push({ i: i++, c: 'w', v: 'W' }); deck.push({ i: i++, c: 'w', v: 'F' }); }
  return deck;
}

export function playable(card, g) {
  if (!card || !g.top) return false;
  if (card.c === 'w') return true;
  if (card.c === g.color) return true;
  return g.top.c !== 'w' && card.v === g.top.v;
}

export default {
  id: 'cards', name: 'Carte Folle', color: '#F0466A', min: 2, max: 8, tag: 'Cartes · 2 à 8',
  desc: 'Même couleur ou même symbole : pose tes cartes, piège les autres avec des +2 et des Jokers, et crie « Folle ! » à la dernière.',
  icon: '<svg viewBox="0 0 110 100"><rect x="14" y="22" width="40" height="58" rx="8" fill="#FFE27A" transform="rotate(-16 34 51)"/><rect x="56" y="22" width="40" height="58" rx="8" fill="#5EEAD4" transform="rotate(16 76 51)"/><rect x="35" y="16" width="40" height="60" rx="8" fill="#fff"/><text x="55" y="58" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="700" font-size="30" fill="#F0466A">+2</text></svg>',
  settings: [{ key: 'rounds', label: 'Manches', options: [1, 2, 3], def: 1 }],

  async start(ctx) {
    pickFor = null; flyFrom = null; lastSeq = -1; lastTurn = '';
    const order = shuffle(ctx.ids).slice(0, 8);
    const g = { order, participants: [...order], rounds: ctx.settings.rounds || 1, roundNo: 0, tally: Object.fromEntries(order.map((id) => [id, 0])), seq: 0, ev: [] };
    newRound(g, ctx.now);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (g.phase !== 'play' || !g.order.includes(from)) return false;
    const sec = unpack(g.sec);
    const cur = g.order[g.turn];
    const hand = sec.hands[from];
    const now = ctx.now;

    if (type === 'play' && from === cur) {
      const i = Number(data?.i);
      const card = hand.find((c) => c.i === i);
      if (!card || (g.pending && i !== sec.drawnI) || !playable(card, g)) return false;
      if (card.c === 'w' && !COLORS[data.color]) return false;
      sec.hands[from] = hand.filter((c) => c.i !== i);
      sec.discard.push(card);
      g.top = card;
      g.color = card.c === 'w' ? data.color : card.c;
      g.pile = [...g.pile, { ...card, rot: ((card.i * 37) % 34) - 17 }].slice(-6);
      g.pending = null; sec.drawnI = null;
      push(g, { t: 'play', by: from, card, color: g.color });
      const left = sec.hands[from].length;
      if (left === 1) g.oneAt[from] = now;
      if (left !== 1 && left !== 0) delete g.said[from];
      const n = g.order.length;
      let steps = 1;
      if (card.v === 'R') { if (n === 2) steps = 2; else g.dir *= -1; push(g, { t: 'rev', by: from, dir: g.dir }); }
      if (card.v === 'S') { steps = 2; push(g, { t: 'skip', to: nextId(g, 1) }); }
      if (card.v === 'D' || card.v === 'F') {
        const victim = nextId(g, 1);
        const k = drawN(sec, victim, card.v === 'D' ? 2 : 4);
        delete g.said[victim];
        push(g, { t: 'draw', by: victim, n: k, forced: true });
        steps = 2;
      }
      sync(g, sec);
      if (!left) return endRound(ctx, from);
      advance(g, steps, now);
      return true;
    }

    if (type === 'draw' && from === cur && !g.pending) {
      const k = drawN(sec, from, 1);
      delete g.said[from];
      push(g, { t: 'draw', by: from, n: k });
      const card = sec.hands[from][sec.hands[from].length - 1];
      sync(g, sec);
      if (k && playable(card, g)) { g.pending = from; sec.drawnI = card.i; g.deadline = now + DECIDE_MS; g.sec = pack(sec); return true; }
      advance(g, 1, now);
      return true;
    }

    if (type === 'keep' && from === cur && g.pending === from) {
      g.pending = null; sec.drawnI = null; g.sec = pack(sec);
      advance(g, 1, now);
      return true;
    }

    if (type === 'folle' && hand.length <= 2 && !g.said[from]) {
      g.said[from] = true;
      push(g, { t: 'folle', by: from });
      return true;
    }

    if (type === 'catch' && data !== from && g.order.includes(data) && sec.hands[data]?.length === 1 && !g.said[data] && now - (g.oneAt[data] || 0) >= CATCH_GRACE) {
      const k = drawN(sec, data, 2);
      push(g, { t: 'catch', by: from, to: data, n: k });
      sync(g, sec);
      return true;
    }
    return false;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    const gone = g.order.filter((id) => !ctx.ids.includes(id));
    if (gone.length) {
      const sec = unpack(g.sec);
      const cur = g.order[g.turn];
      for (const id of gone) {
        sec.deck.unshift(...(sec.hands[id] || []));
        delete sec.hands[id];
        const idx = g.order.indexOf(id);
        g.order.splice(idx, 1);
        if (idx < g.turn) g.turn--;
        push(g, { t: 'left', by: id });
      }
      if (g.order.length < 2) { sync(g, sec); return finish(ctx); }
      if (gone.includes(cur)) { g.turn = ((g.turn % g.order.length) + g.order.length) % g.order.length; g.pending = null; sec.drawnI = null; g.deadline = now + TURN_MS; }
      sync(g, sec);
      return true;
    }
    if (g.phase === 'play' && now >= g.deadline) {
      const sec = unpack(g.sec);
      const cur = g.order[g.turn];
      if (g.pending) { g.pending = null; sec.drawnI = null; }
      else { const k = drawN(sec, cur, 1); delete g.said[cur]; push(g, { t: 'draw', by: cur, n: k, auto: true }); }
      sync(g, sec);
      advance(g, 1, now);
      return true;
    }
    if (g.phase === 'round' && now >= g.until) {
      if (g.roundNo < g.rounds) { newRound(g, now); return true; }
      return finish(ctx);
    }
    return false;
  },

  view(v) {
    const { g, me } = v;
    const sec = unpack(g.sec) || { hands: {} };
    const P = (id) => v.byId(id) || { id, name: '???' };
    const inGame = g.order.includes(me.id) && !v.tv;
    const myHand = sortHand(sec.hands[me.id] || []);
    const cur = g.order[g.turn];
    const myTurn = g.phase === 'play' && cur === me.id;
    const canPlay = (c) => myTurn && (!g.pending || c.i === sec.drawnI) && playable(c, g);
    const anyPlayable = myHand.some(canPlay);

    const seats = h('div', { class: 'cf-seats' }, g.order.map((id, k) => {
      const p = P(id);
      const n = g.counts[id] || 0;
      const active = g.phase === 'play' && id === cur;
      const catchable = inGame && id !== me.id && n === 1 && !g.said[id] && g.phase === 'play';
      return h('div', { class: `cf-seat ${active ? 'active' : ''} ${id === me.id ? 'me' : ''}`, 'data-pid': id, 'data-key': `seat-${id}`, style: { '--i': k } },
        h('span', { class: 'cf-seat-av' }, avatar(p, v.tv ? 72 : 46), active ? timer(v.room, g.deadline, g.pending ? DECIDE_MS : TURN_MS) : null),
        h('span', { class: 'cf-seat-txt' }, h('b', null, p.name, id === me.id ? h('em', null, ' (toi)') : null),
          h('span', { class: 'cf-backs', 'aria-label': `${n} carte${n > 1 ? 's' : ''}` },
            Array.from({ length: Math.min(n, 10) }, (_, j) => h('i', { style: { '--j': j } })),
            h('small', null, String(n)))),
        g.said[id] && n <= 2 ? h('span', { class: 'cf-folle-tag pop' }, 'Folle !') : null,
        catchable ? h('button', { class: 'cf-catch', type: 'button', onClick: () => { v.act('catch', id); buzz(20); } }, 'Contre-Folle !') : null);
    }));

    const ringCol = COLORS[g.color] || { hex: '#1E2533', d: '#000' };
    const table = h('div', { class: 'cf-table', style: { '--cc': ringCol.hex, '--cd': ringCol.d } },
      h('div', { class: `cf-ring ${g.dir < 0 ? 'ccw' : ''}`, 'aria-hidden': 'true' }),
      h('button', {
        class: `cf-deck ${myTurn && !g.pending ? 'can' : ''} ${myTurn && !g.pending && !anyPlayable ? 'hint' : ''}`, type: 'button', disabled: !(myTurn && !g.pending),
        'aria-label': 'Piocher une carte', onClick: () => { v.act('draw'); sfx.deal(); },
      },
      [0, 1, 2].map((j) => h('span', { class: 'cf-card back', style: { '--j': j } }, backFace())),
      myTurn && !g.pending ? h('span', { class: 'cf-deck-lbl' }, 'Piocher') : null),
      h('div', { class: 'cf-pile', 'aria-label': `Carte du dessus : ${g.top ? cardName(g.top) : ''}` },
        g.pile.map((c, k) => h('span', { class: `cf-pc ${k === g.pile.length - 1 ? 'top' : ''}`, 'data-key': `pc-${c.i}`, style: { '--rot': `${c.rot}deg` } }, cardEl(c))),
        h('div', { class: 'cf-color', style: { '--cc': ringCol.hex }, 'data-key': 'color' }, h('i'), COLORS[g.color]?.name || '')));

    const status = g.phase === 'round' ? '' : myTurn
      ? (g.pending ? 'Tu as pioché une carte jouable : pose-la ou garde-la' : anyPlayable ? 'À toi ! Pose une carte' : 'Aucune carte possible : pioche !')
      : `Au tour de ${P(cur).name}…`;

    const hand = inGame ? h('div', { class: `cf-hand ${myTurn ? 'my-turn' : ''}`, style: { '--n': Math.max(1, myHand.length) }, 'data-key': 'hand' },
      myHand.map((c, k) => {
        const ok = canPlay(c);
        return h('button', {
          class: `cf-hc ${ok ? 'ok' : ''} ${g.pending && c.i === sec.drawnI ? 'drawn' : ''}`, type: 'button', 'data-key': `hc-${c.i}`, style: { '--i': k },
          'aria-label': cardName(c), 'aria-disabled': ok ? 'false' : 'true', 'data-autofocus': ok && !myHand.slice(0, k).some(canPlay) ? '1' : null,
          onClick: (e) => {
            if (!ok) { shake(e.currentTarget); if (myTurn) sfx.wrong(); return; }
            flyFrom = { r: e.currentTarget.getBoundingClientRect(), at: Date.now() };
            if (c.c === 'w') { pickFor = c.i; sfx.select(); v.rerender(); return; }
            v.act('play', { i: c.i }); sfx.card(); buzz(12);
          },
        }, cardEl(c));
      })) : null;

    const myN = myHand.length;
    const tools = inGame && g.phase === 'play' ? h('div', { class: 'cf-tools' },
      h('button', { class: `btn cf-folle-btn ${myN <= 2 && !g.said[me.id] ? 'ready' : ''}`, type: 'button', disabled: !(myN <= 2 && !g.said[me.id]),
        onClick: () => { v.act('folle'); sfx.folle(); buzz([20, 30, 20]); } }, g.said[me.id] ? 'Folle ! annoncé' : 'Folle !'),
      g.pending === me.id ? btn('Garder la carte', () => v.act('keep'), { cls: 'ghost' }) : null,
      h('span', { class: `cf-status ${myTurn ? 'mine' : ''}` }, status)) : h('p', { class: 'cf-status center' }, status);

    const picker = pickFor != null && myTurn ? h('div', { class: 'cf-picker', 'data-key': 'picker', role: 'dialog', 'aria-label': 'Choisis une couleur' },
      h('div', { class: 'cf-picker-box glass pop' },
        h('b', null, 'Choisis la couleur'),
        h('div', { class: 'cf-picker-grid' }, Object.entries(COLORS).map(([k, c], j) => h('button', {
          class: 'cf-pick', type: 'button', style: { '--cc': c.hex, '--cd': c.d, '--i': j }, 'data-autofocus': j === 0 ? '1' : null,
          onClick: () => { const i = pickFor; pickFor = null; v.act('play', { i, color: k }); sfx.card(); buzz(12); v.rerender(); },
        }, c.name))),
        btn('Annuler', () => { pickFor = null; v.rerender(); }, { cls: 'ghost' }))) : null;
    if (pickFor != null && !myTurn) pickFor = null;

    const head = h('div', { class: 'quiz-head cf-head' },
      h('span', { class: 'pill dark' }, g.rounds > 1 ? `Manche ${g.roundNo} / ${g.rounds}` : 'Carte Folle'),
      h('button', { class: 'pill cf-rules-btn', type: 'button', onClick: () => { sfx.select(); rulesModal(); } }, '?', h('span', null, 'Règles')),
      h('span', { class: 'grow' }),
      g.rounds > 1 ? h('span', { class: 'pill' }, `Tes points : ${v.s.scores?.[me.id] || 0}`) : null);

    if (g.phase === 'round') return h('div', { class: 'cf', 'data-key': `cf-round-${g.roundNo}` }, head, roundEnd(v, g, P));

    return h('div', { class: `cf ${v.tv ? 'tv' : ''}`, 'data-key': `cf-${g.roundNo}` },
      head, seats, table, v.tv ? feed(g, P) : null, tools, hand, picker);
  },

  splash(v) {
    const g = v.g;
    if (g.phase === 'play' && g.roundNo > 1) return { key: `r-${g.roundNo}`, title: `Manche ${g.roundNo}`, sub: 'Nouvelle donne !' };
    if (g.phase === 'round') return { key: `end-${g.roundNo}`, title: `${v.byId(g.roundWin.id)?.name || '???'} vide sa main !`, sub: `+${g.roundWin.pts} points`, color: '#F0466A' };
    return null;
  },

  after(v, root) {
    const g = v.g;
    const me = v.me.id;
    if (lastMatch !== v.s.matchId) { lastMatch = v.s.matchId; lastSeq = -1; }
    if (lastSeq < 0) { lastSeq = g.seq; return; }
    const fresh = g.ev.filter((e) => e.k > lastSeq);
    lastSeq = g.seq;
    const seat = (id) => root.querySelector(`.cf-seat[data-pid="${id}"] .cf-seat-av`);
    const pile = root.querySelector('.cf-pile');
    const deck = root.querySelector('.cf-deck');
    let delay = 0;
    for (const e of fresh) {
      if (e.t === 'play') {
        sfx.card();
        const to = pile?.getBoundingClientRect();
        let from = null;
        if (e.by === me && flyFrom && Date.now() - flyFrom.at < 2500) from = flyFrom.r;
        else from = around(seat(e.by), to);
        if (to && from) fly(cardEl(e.card), from, to, { rot: ((e.card.i * 37) % 34) - 17, delay });
        if (e.card.c === 'w') setTimeout(() => bubbleAt(pile, COLORS[e.color]?.name || ''), 450);
        if (e.by === me) flyFrom = null;
      } else if (e.t === 'draw') {
        const target = e.by === me && !v.tv ? root.querySelector('.cf-hand') : seat(e.by);
        const to = target ? around(target, deck?.getBoundingClientRect(), e.by === me) : null;
        const from = deck?.getBoundingClientRect();
        for (let j = 0; j < e.n; j++) { if (from && to) fly(backCard(), from, to, { delay: delay + j * 110, dur: 380 }); setTimeout(() => sfx.deal(), delay + j * 110); }
        if (e.forced) { setTimeout(() => { bubbleAt(seat(e.by), `+${e.n}`); sfx.penalty(); }, delay + 200); if (e.by === me) buzz([60, 40, 60]); }
        delay += e.n * 60;
      } else if (e.t === 'skip') {
        setTimeout(() => { bubbleAt(seat(e.to), 'Passe !'); sfx.wrong(); }, 350);
      } else if (e.t === 'rev') {
        setTimeout(() => bubbleAt(pile, 'Inversion !'), 350); sfx.whoosh();
      } else if (e.t === 'folle') {
        if (e.by !== me) sfx.folle();
        bubbleAt(seat(e.by), 'Folle !');
      } else if (e.t === 'catch') {
        sfx.penalty();
        bubbleAt(seat(e.to), 'Contre-Folle ! +2');
        const el = root.querySelector(`.cf-seat[data-pid="${e.to}"]`); shake(el);
        if (e.to === me) buzz([80, 50, 80]);
      }
    }
    const turnKey = `${g.roundNo}-${g.seq}-${g.order[g.turn]}`;
    if (g.phase === 'play' && g.order[g.turn] === me && lastTurn !== turnKey && !lastTurn.endsWith(`-${me}`)) { buzz(25); sfx.tick(); }
    lastTurn = g.phase === 'play' ? turnKey : '';
    if (g.phase === 'round' && fresh.length) {
      if (g.roundWin.id === me) { sfx.win(); confetti(120); } else sfx.leave();
    }
  },

  idle() { pickFor = null; },
};

// ---------- logique ----------
function push(g, e) { g.seq++; g.ev = [...g.ev, { ...e, k: g.seq }].slice(-12); }

function sync(g, sec) {
  g.counts = Object.fromEntries(g.order.map((id) => [id, (sec.hands[id] || []).length]));
  g.left = sec.deck.length;
  g.sec = pack(sec);
}

function nextId(g, steps) {
  const n = g.order.length;
  return g.order[(((g.turn + g.dir * steps) % n) + n) % n];
}

function advance(g, steps, now) {
  const n = g.order.length;
  g.turn = (((g.turn + g.dir * steps) % n) + n) % n;
  g.pending = null;
  g.deadline = now + TURN_MS;
}

function drawOne(sec) {
  if (!sec.deck.length && sec.discard.length > 1) {
    const top = sec.discard.pop();
    sec.deck = shuffle(sec.discard);
    sec.discard = [top];
  }
  return sec.deck.pop() || null;
}

function drawN(sec, id, n) {
  let k = 0;
  for (; k < n; k++) { const c = drawOne(sec); if (!c) break; sec.hands[id].push(c); }
  return k;
}

function newRound(g, now) {
  const deck = shuffle(buildDeck());
  const hands = Object.fromEntries(g.order.map((id) => [id, deck.splice(0, HAND)]));
  // première carte retournée : un chiffre
  let top = deck.pop();
  while (!/\d/.test(top.v)) { deck.unshift(top); top = deck.pop(); }
  const sec = { hands, deck, discard: [top], drawnI: null };
  Object.assign(g, {
    roundNo: g.roundNo + 1, phase: 'play', top, color: top.c, pile: [{ ...top, rot: -4 }], dir: 1,
    turn: g.roundNo % g.order.length, pending: null, said: {}, oneAt: {}, roundWin: null, reveal: null, deadline: now + TURN_MS + 1500,
  });
  push(g, { t: 'deal' });
  sync(g, sec);
}

function endRound(ctx, winner) {
  const g = ctx.g;
  const sec = unpack(g.sec);
  const reveal = {};
  let pts = 0;
  for (const id of g.order) {
    if (id === winner) continue;
    const hand = sortHand(sec.hands[id] || []);
    const sum = hand.reduce((s, c) => s + value(c), 0);
    reveal[id] = { cards: hand, pts: sum };
    pts += sum;
  }
  ctx.score(winner, pts);
  g.tally[winner] = (g.tally[winner] || 0) + pts;
  g.roundWin = { id: winner, pts };
  g.reveal = reveal;
  g.phase = 'round';
  g.until = ctx.now + ROUND_MS;
  push(g, { t: 'win', by: winner });
  return true;
}

function finish(ctx) {
  const g = ctx.g;
  const sc = ctx.s.scores;
  const ids = g.participants.filter((id) => sc[id] != null);
  const max = Math.max(0, ...ids.map((id) => sc[id] || 0));
  g.winners = g.order.length === 1 && max === 0 ? [...g.order] : ids.filter((id) => (sc[id] || 0) === max);
  const name = ctx.room.byId(g.winners[0])?.name || '???';
  g.endTitle = g.winners.length > 1 ? 'Égalité au sommet !' : `${name} gagne la partie !`;
  g.endSub = 'Les points : cartes restantes des autres (chiffres = leur valeur, +2 / Inversion / Passe = 20, Jokers = 50).';
  g.phase = 'done';
  ctx.finish();
  return true;
}

export function sortHand(hand) {
  return [...hand].sort((a, b) => ORDER_C.indexOf(a.c) - ORDER_C.indexOf(b.c) || ORDER_V.indexOf(a.v) - ORDER_V.indexOf(b.v));
}

// ---------- rendu des cartes ----------
export function cardEl(c) {
  const col = COLORS[c.c];
  const lbl = label(c);
  const sym = c.v === 'R' ? SVG_REV : c.v === 'S' ? SVG_SKIP : null;
  const corner = () => (sym ? h('i', { class: 'cf-sym', html: sym }) : lbl);
  return h('span', { class: `cf-card ${c.c === 'w' ? 'wild' : ''} v-${c.v}`, style: col ? { '--cc': col.hex, '--cd': col.d } : null },
    h('span', { class: 'cf-face' },
      h('span', { class: 'cf-corner tl' }, corner()),
      h('span', { class: 'cf-mid' }, c.c === 'w' ? h('span', { class: 'cf-wheel' }, c.v === 'F' ? h('b', null, '+4') : null) : sym ? h('span', { class: 'cf-sym big', html: sym }) : h('b', null, lbl)),
      h('span', { class: 'cf-corner br' }, corner())));
}

function backFace() {
  return h('span', { class: 'cf-face' }, h('span', { class: 'cf-back-logo' }, 'Carte', h('br'), 'Folle'));
}
function backCard() { return h('span', { class: 'cf-card back' }, backFace()); }

// rectangle de la taille d'une carte, centré sur un élément
function around(el, ref, low = false) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const w = (ref?.width || 80) * 0.6, hh = (ref?.height || 120) * 0.6;
  return { left: r.left + r.width / 2 - w / 2, top: (low ? r.top + 20 : r.top + r.height / 2 - hh / 2), width: w, height: hh };
}

function fly(node, from, to, { rot = 0, delay = 0, dur = 430 } = {}) {
  if (!store.settings.motion || !node.animate) return;
  node.classList.add('cf-fly');
  Object.assign(node.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
  node.style.setProperty('--cw', `${from.width}px`);
  document.body.appendChild(node);
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const sc = to.width / from.width;
  const a = node.animate([
    { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) rotate(${rot / 2 - 8}deg) scale(${(1 + sc) / 2 * 1.08})`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(${sc})`, opacity: 1 },
  ], { duration: dur, delay, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' });
  a.onfinish = () => node.remove();
  setTimeout(() => node.remove(), dur + delay + 500);
}

function feed(g, P) {
  const txt = (e) => {
    if (e.t === 'play') return `${P(e.by).name} pose ${cardName(e.card)}${e.card.c === 'w' ? ` → ${COLORS[e.color].name}` : ''}`;
    if (e.t === 'draw') return `${P(e.by).name} pioche ${e.n} carte${e.n > 1 ? 's' : ''}${e.auto ? ' (temps écoulé)' : ''}`;
    if (e.t === 'folle') return `${P(e.by).name} crie « Folle ! »`;
    if (e.t === 'catch') return `${P(e.by).name} prend ${P(e.to).name} en défaut : +2 !`;
    if (e.t === 'skip') return `${P(e.to).name} passe son tour`;
    if (e.t === 'rev') return 'Le sens du jeu change !';
    return null;
  };
  return h('div', { class: 'cf-feed' }, g.ev.slice(-5).map((e) => { const t = txt(e); return t ? h('span', { class: 'cf-feed-line', 'data-key': `ev-${e.k}` }, t) : null; }));
}

function roundEnd(v, g, P) {
  const w = P(g.roundWin.id);
  const sc = v.s.scores || {};
  const rows = g.order.filter((id) => id !== g.roundWin.id);
  return h('div', { class: 'cf-round' },
    h('div', { class: 'cf-round-win glass pop' }, h('span', { class: 'bob' }, avatar(w, 96)),
      h('h2', { class: 'stage-title' }, `${w.name} vide sa main !`),
      h('span', { class: 'cf-plus' }, `+${g.roundWin.pts} pts`)),
    h('div', { class: 'cf-reveal' }, rows.map((id, k) => h('div', { class: 'cf-rev-row glass', 'data-key': `rv-${id}`, style: { '--i': k } },
      avatar(P(id), 40), h('b', { class: 'cf-rev-name' }, P(id).name),
      h('span', { class: 'cf-rev-cards' }, (g.reveal[id]?.cards || []).map((c) => h('span', { class: 'cf-mini', 'data-key': `m-${c.i}` }, cardEl(c)))),
      h('span', { class: 'cf-rev-pts' }, `${g.reveal[id]?.pts || 0} pts`)))),
    g.rounds > 1 ? h('div', { class: 'cf-totals' }, h('span', { class: 'eyebrow' }, 'Total'),
      [...g.participants].sort((a, b) => (sc[b] || 0) - (sc[a] || 0)).map((id) => h('span', { class: 'pill', 'data-key': `tt-${id}` }, avatar(P(id), 26), `${P(id).name} · ${sc[id] || 0}`))) : null,
    h('div', { class: 'row center gap' }, timer(v.room, g.until, ROUND_MS), h('span', { class: 'muted' }, g.roundNo < g.rounds ? 'Manche suivante…' : 'Résultats…')));
}

function rulesModal() {
  const close = () => { root.classList.add('out'); setTimeout(() => root.remove(), 200); };
  const ex = (c) => h('span', { class: 'cf-mini' }, cardEl(c));
  const line = (cards, title, txt) => h('div', { class: 'cf-rule' }, h('span', { class: 'cf-rule-cards' }, cards.map(ex)), h('div', null, h('b', null, title), h('span', null, txt)));
  const root = h('div', { class: 'modal-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Règles de Carte Folle' },
    h('div', { class: 'modal glass pop cf-rules' },
      h('h2', null, 'Règles de Carte Folle'),
      h('p', null, h('b', null, 'But : '), 'être le premier à poser toutes ses cartes.'),
      h('ol', { class: 'cf-rule-steps' },
        h('li', null, 'Chacun reçoit 7 cartes. À ton tour, pose une carte de la ', h('b', null, 'même couleur'), ' ou du ', h('b', null, 'même chiffre / symbole'), ' que celle du dessus.'),
        h('li', null, 'Tu ne peux pas jouer ? ', h('b', null, 'Pioche une carte.'), ' Si elle va, tu peux la poser tout de suite.'),
        h('li', null, 'Quand il te reste 1 carte, appuie sur ', h('b', null, '« Folle ! »'), '. Si quelqu\'un te prend avant (« Contre-Folle »), tu pioches 2 cartes.')),
      h('div', { class: 'cf-rule-list' },
        line([{ i: 1, c: 'r', v: 'D' }], '+2', 'Le suivant pioche 2 cartes et passe son tour.'),
        line([{ i: 2, c: 'b', v: 'R' }], 'Inversion', 'Le sens du jeu change (à 2 joueurs : rejoue).'),
        line([{ i: 3, c: 'g', v: 'S' }], 'Passe', 'Le joueur suivant passe son tour.'),
        line([{ i: 4, c: 'w', v: 'W' }], 'Joker', 'Se pose sur tout. Tu choisis la couleur.'),
        line([{ i: 5, c: 'w', v: 'F' }], 'Joker +4', 'Tu choisis la couleur, le suivant pioche 4 et passe son tour.')),
      h('p', { class: 'muted small' }, 'Points : le gagnant de la manche marque la valeur des cartes restantes des autres (chiffres = leur valeur, +2 / Inversion / Passe = 20, Jokers = 50).'),
      h('div', { class: 'row center' }, btn('Compris !', close, { cls: 'primary', attrs: { 'data-autofocus': '1' } }))));
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  root._close = close;
  document.body.appendChild(root);
  setTimeout(() => root.querySelector('[data-autofocus]')?.focus(), 30);
}
