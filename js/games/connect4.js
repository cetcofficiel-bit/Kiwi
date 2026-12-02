// 4 À LA SUITE : aligne 4 jetons avant ton adversaire. Les autres regardent.
import { h } from '../dom.js';
import { timer } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { confetti } from '../fx.js';

const COLS = 7, ROWS = 6, MOVE_MS = 30000, OVER_MS = 4000;
const TOKENS = ['#F0466A', '#FFB020'];
let lastKey = '';

export default {
  id: 'connect4', name: '4 à la suite', color: '#E89A00', min: 2, max: 10, tag: 'Duel · 2 joueurs + public',
  desc: 'Duel de jetons : aligne-en 4 avant ton adversaire. Les autres joueurs regardent et encouragent.',
  icon: '<svg viewBox="0 0 100 100"><rect x="10" y="14" width="80" height="72" rx="12" fill="#fff"/><g fill="#F0466A"><circle cx="28" cy="70" r="8"/><circle cx="50" cy="50" r="8"/><circle cx="72" cy="30" r="8"/></g><g fill="#4C8DFF"><circle cx="50" cy="70" r="8"/><circle cx="72" cy="70" r="8"/><circle cx="72" cy="50" r="8"/></g><g fill="#E8EEF0"><circle cx="28" cy="30" r="8"/><circle cx="50" cy="30" r="8"/><circle cx="28" cy="50" r="8"/></g></svg>',
  settings: [{ key: 'bo', label: 'Manches gagnantes', options: [1, 2, 3], def: 2 }],

  async start(ctx) {
    // les deux joueurs qui ont joué le moins récemment s'affrontent
    const ids = ctx.ids;
    const last = ctx.s.c4last || [];
    const fresh = ids.filter((id) => !last.includes(id));
    const duo = [...fresh, ...ids.filter((id) => last.includes(id))].slice(0, 2);
    ctx.s.c4last = duo;
    return newBoard({ p: duo, participants: duo, wins: { [duo[0]]: 0, [duo[1]]: 0 }, need: ctx.settings.bo || 2, starter: 0, game: 0 }, ctx.now);
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'drop' || g.phase !== 'play' || g.p[g.turn] !== from) return false;
    return drop(g, ctx, Number(data));
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    const gone = g.p.filter((id) => !ctx.ids.includes(id));
    if (gone.length && g.phase !== 'done') {
      const other = g.p.find((id) => !gone.includes(id));
      g.winners = other ? [other] : [];
      if (other) ctx.score(other, 300);
      g.endTitle = other ? 'Victoire par forfait' : 'Partie annulée';
      g.phase = 'done';
      ctx.finish();
      return true;
    }
    if (g.phase === 'play' && now >= g.deadline) {
      const free = [...Array(COLS).keys()].filter((c) => g.b[c] === 0);
      return drop(g, ctx, free[(Math.random() * free.length) | 0]);
    }
    if (g.phase === 'over' && now >= g.until) {
      const champ = g.p.find((id) => g.wins[id] >= g.need);
      if (champ) {
        g.winners = [champ]; ctx.score(champ, 300);
        g.endTitle = `${ctx.room.byId(champ)?.name || 'Un joueur'} gagne le duel !`;
        g.phase = 'done';
        ctx.finish();
        return true;
      }
      g.starter = 1 - g.starter; g.game++;
      Object.assign(g, newBoard(g, now));
      return true;
    }
    return false;
  },

  view(v) {
    const { g, me } = v;
    const P = (id) => v.byId(id) || { id, name: '???' };
    const myIdx = g.p.indexOf(me.id);
    const myTurn = g.phase === 'play' && g.p[g.turn] === me.id;
    const side = (i) => {
      const p = P(g.p[i]);
      const active = g.phase === 'play' && g.turn === i;
      return h('div', { class: `duelist glass ${active ? 'active' : ''}`, 'data-key': `du-${i}`, style: { '--tok': TOKENS[i] } },
        h('span', { class: 'tok-dot' }), avatar(p, 64), h('b', null, p.name, g.p[i] === me.id ? ' (toi)' : ''),
        h('span', { class: 'wins' }, Array.from({ length: g.need }, (_, k) => h('i', { class: k < g.wins[g.p[i]] ? 'on' : '' }))),
        active ? timer(v.room, g.deadline, MOVE_MS) : null);
    };
    const status = g.phase === 'over'
      ? (g.winner != null ? `${P(g.p[g.winner]).name} gagne la manche !` : 'Match nul !')
      : myTurn ? 'À toi de jouer !' : myIdx < 0 && !v.tv ? 'Tu regardes le duel' : `Au tour de ${P(g.p[g.turn]).name}…`;

    return h('div', { class: 'c4', 'data-key': `c4-${g.game}` },
      h('div', { class: 'quiz-head' }, h('span', { class: 'pill dark' }, `Manche ${g.game + 1}`), h('span', { class: `pill ${myTurn ? 'ok' : ''}` }, status)),
      h('div', { class: 'c4-layout' },
        side(0),
        h('div', { class: `c4-board ${myTurn ? 'mine' : ''}`, style: { '--tok': TOKENS[g.turn] }, role: 'grid', 'aria-label': 'Plateau' },
          [...Array(COLS).keys()].map((c) => h('button', {
            class: 'c4-col', type: 'button', disabled: !myTurn || g.b[c] !== 0, 'aria-label': `Colonne ${c + 1}`, 'data-autofocus': c === 3 ? '1' : null,
            onClick: () => { v.act('drop', c); buzz(15); },
          },
          h('span', { class: 'ghost-tok' }),
          [...Array(ROWS).keys()].map((r) => {
            const idx = r * COLS + c;
            const val = g.b[idx];
            const win = g.line?.includes(idx);
            return h('span', { class: `cell ${win ? 'win' : ''}`, 'data-key': `cell-${idx}` },
              val ? h('span', { class: 'tok', 'data-key': `t-${idx}-${val}`, style: { background: TOKENS[val - 1], '--fall': `${(r + 1) * -100}%` } }) : null);
          })))),
        side(1)));
  },

  splash(v) {
    const g = v.g;
    if (g.phase === 'play' && g.game > 0) return { key: `game-${g.game}`, title: `Manche ${g.game + 1}`, sub: 'Nouveau plateau !' };
    if (g.phase === 'over') {
      const name = g.winner != null ? (v.byId(g.p[g.winner])?.name || '???') : null;
      return { key: `over-${g.game}`, title: name ? `${name} gagne la manche !` : 'Match nul !', color: name ? TOKENS[g.winner] : '#1E3A2F' };
    }
    return null;
  },

  after(v) {
    const g = v.g;
    const key = `${g.game}-${g.moves}-${g.phase}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.moves) sfx.drop();
    if (g.phase === 'over') {
      if (g.winner != null && g.p[g.winner] === v.me.id) { sfx.win(); confetti(); buzz([30, 60, 30]); } else sfx.leave();
    } else if (g.phase === 'play' && g.p[g.turn] === v.me.id) buzz(25);
  },
};

function newBoard(g, now) {
  return { ...g, b: Array(COLS * ROWS).fill(0), turn: g.starter, phase: 'play', deadline: now + MOVE_MS, winner: null, line: null, moves: 0 };
}

function drop(g, ctx, c) {
  if (!(c >= 0 && c < COLS)) return false;
  let row = -1;
  for (let r = ROWS - 1; r >= 0; r--) if (g.b[r * COLS + c] === 0) { row = r; break; }
  if (row < 0) return false;
  const val = g.turn + 1;
  g.b[row * COLS + c] = val;
  g.moves++;
  const line = findLine(g.b, row, c, val);
  if (line) {
    g.line = line; g.winner = g.turn; g.wins[g.p[g.turn]]++;
    ctx.score(g.p[g.turn], 100);
    g.phase = 'over'; g.until = ctx.now + OVER_MS;
  } else if (g.b.every((x) => x)) {
    g.phase = 'over'; g.until = ctx.now + OVER_MS; g.winner = null;
  } else {
    g.turn = 1 - g.turn; g.deadline = ctx.now + MOVE_MS;
  }
  return true;
}

function findLine(b, r, c, v) {
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const line = [r * COLS + c];
    for (const s of [1, -1]) {
      let rr = r + dr * s, cc = c + dc * s;
      while (rr >= 0 && rr < ROWS && cc >= 0 && cc < COLS && b[rr * COLS + cc] === v) { line.push(rr * COLS + cc); rr += dr * s; cc += dc * s; }
    }
    if (line.length >= 4) return line;
  }
  return null;
}
