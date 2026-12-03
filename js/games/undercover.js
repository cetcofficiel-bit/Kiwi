// L'INFILTRÉ (id « undercover ») : tout le monde a le même mot… sauf un joueur qui a un mot proche.
// Chacun donne un indice, puis on vote pour éliminer l'infiltré.
import { h, icon } from '../dom.js';
import { content, shuffle } from '../content.js';
import { timer, btn, pack, unpack, norm, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { toast, shake, confetti } from '../fx.js';

const CLUE_MS = 40000, VOTE_MS = 45000, OUT_MS = 6000, READY_MS = 45000;

let revealed = false;
let showWord = false;
let lastKey = '';

export default {
  id: 'undercover', name: 'L\'Infiltré', color: '#33466B', min: 3, max: 10, tag: 'Bluff · 3 à 10',
  desc: 'Tout le monde a le même mot, sauf un imposteur qui a un mot proche. Démasquez-le !',
  icon: '<svg viewBox="0 0 100 100"><path d="M20 40q30-26 60 0z" fill="#fff"/><rect x="12" y="38" width="76" height="8" rx="4" fill="#fff"/><circle cx="34" cy="60" r="11" fill="none" stroke="#5EEAD4" stroke-width="6"/><circle cx="66" cy="60" r="11" fill="none" stroke="#5EEAD4" stroke-width="6"/><path d="M45 60h10" stroke="#5EEAD4" stroke-width="6"/><path d="M34 80q16-8 32 0" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/></svg>',
  settings: [],

  async start(ctx) {
    revealed = false; showWord = false;
    const pair = await content.pair();
    const ids = shuffle(ctx.ids);
    const und = ids[(Math.random() * ids.length) | 0];
    const roles = Object.fromEntries(ids.map((id) => [id, id === und ? 'u' : 'c']));
    // l'infiltré ne commence jamais
    const order = ids[0] === und ? [...ids.slice(1), und] : ids;
    return {
      phase: 'reveal', ids, alive: order, ready: {}, round: 1, clues: {}, turn: 0,
      deadline: ctx.now + READY_MS, votes: {}, lastOut: null,
      secret: pack({ roles, civil: pair.civil, und: pair.undercover }),
    };
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type === 'ready' && g.phase === 'reveal' && g.alive.includes(from)) { g.ready[from] = true; return true; }
    if (type === 'clue' && g.phase === 'clue' && g.alive[g.turn] === from) {
      const w = String(data || '').trim().slice(0, 24);
      const sec = unpack(g.secret);
      const word = sec.roles[from] === 'u' ? sec.und : sec.civil;
      if (!w || norm(w).includes(norm(word))) return false;
      pushClue(g, from, w);
      return nextTurn(ctx);
    }
    if (type === 'vote' && g.phase === 'vote' && g.alive.includes(from) && g.alive.includes(data) && data !== from) {
      g.votes[from] = data;
      return true;
    }
    return false;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    // joueurs partis = éliminés
    const gone = g.alive.filter((id) => !ctx.ids.includes(id));
    if (gone.length && g.phase !== 'out') {
      const sec = unpack(g.secret);
      const cur = g.alive[g.turn];
      g.alive = g.alive.filter((id) => ctx.ids.includes(id));
      if (gone.some((id) => sec.roles[id] === 'u')) return end(ctx, 'c', "L'infiltré a quitté la partie");
      if (g.alive.length <= 2) return end(ctx, 'u');
      if (g.phase === 'clue') { const i = g.alive.indexOf(cur); g.turn = i >= 0 ? i : Math.min(g.turn, g.alive.length - 1); if (i < 0) g.deadline = now + CLUE_MS; }
      return true;
    }
    if (g.phase === 'reveal' && (g.alive.every((id) => g.ready[id]) || now >= g.deadline)) {
      g.phase = 'clue'; g.turn = 0; g.deadline = now + CLUE_MS; g.clues[g.round] = [];
      return true;
    }
    if (g.phase === 'clue' && now >= g.deadline) { pushClue(g, g.alive[g.turn], '…'); return nextTurn(ctx); }
    if (g.phase === 'vote' && (g.alive.every((id) => g.votes[id]) || now >= g.deadline)) {
      const count = {};
      Object.values(g.votes).forEach((t) => { if (g.alive.includes(t)) count[t] = (count[t] || 0) + 1; });
      const max = Math.max(0, ...Object.values(count));
      let top = Object.keys(count).filter((id) => count[id] === max);
      if (!top.length) top = [...g.alive];
      const out = top[(Math.random() * top.length) | 0];
      const role = unpack(g.secret).roles[out];
      g.lastOut = { id: out, role, tie: top.length > 1, votes: count[out] || 0 };
      g.alive = g.alive.filter((id) => id !== out);
      g.phase = 'out'; g.until = now + OUT_MS;
      return true;
    }
    if (g.phase === 'out' && now >= g.until) {
      if (g.lastOut.role === 'u') return end(ctx, 'c');
      if (g.alive.length <= 2) return end(ctx, 'u');
      g.round++; g.clues[g.round] = []; g.turn = 0; g.votes = {}; g.phase = 'clue'; g.deadline = now + CLUE_MS;
      return true;
    }
    return false;
  },

  view(v) {
    const { g, me, room } = v;
    const sec = unpack(g.secret) || { roles: {} };
    const myWord = sec.roles[me.id] === 'u' ? sec.und : sec.civil;
    const inGame = g.ids.includes(me.id);
    const alive = g.alive.includes(me.id);
    const P = (id) => v.byId(id) || { id, name: '???' };

    const wordPill = inGame ? h('button', { class: 'pill word-pill', type: 'button', onClick: () => { showWord = !showWord; sfx.tick(); v.rerender(); } },
      icon(I.eye), showWord ? `Ton mot : ${myWord}` : 'Voir mon mot') : v.tv ? null : h('span', { class: 'pill' }, 'Spectateur');

    if (g.phase === 'reveal') {
      if (!inGame) {
        return h('div', { class: 'center-stage', 'data-key': 'uc-wait' }, h('span', { class: 'uc-mask big', 'aria-hidden': 'true', html: this.icon }),
          h('h2', { class: 'stage-title' }, 'Regardez votre mot sur votre téléphone'),
          h('p', { class: 'muted' }, `Prêts : ${Object.keys(g.ready).length} / ${g.alive.length}`));
      }
      return h('div', { class: 'uc center-stage', 'data-key': 'uc-reveal' },
        h('p', { class: 'eyebrow' }, 'Ton mot secret'),
        h('button', { class: `flip ${revealed ? 'on' : ''}`, type: 'button', 'aria-pressed': revealed ? 'true' : 'false', 'data-autofocus': '1',
          onClick: () => { revealed = !revealed; sfx.pop(); buzz(15); v.rerender(); } },
        h('span', { class: 'flip-in' },
          h('span', { class: 'flip-face front' }, h('span', { class: 'uc-mask', 'aria-hidden': 'true', html: this.icon }), h('b', null, 'Touche pour révéler'), h('small', null, 'Vérifie que personne ne regarde')),
          h('span', { class: 'flip-face back' }, h('small', null, 'TON MOT'), h('b', { class: 'uc-word' }, myWord), h('small', null, 'Touche pour cacher')))),
        g.ready[me.id]
          ? h('p', { class: 'muted' }, `Prêt ! On attend les autres (${Object.keys(g.ready).length}/${g.alive.length})`)
          : btn("C'est bon, je l'ai", () => v.act('ready'), { cls: 'primary big' }),
        h('p', { class: 'muted small' }, 'Tu ne sais pas si tu es l\'infiltré : écoute bien les indices des autres.'));
    }

    if (g.phase === 'out') {
      const o = g.lastOut;
      const p = P(o.id);
      return h('div', { class: 'center-stage uc-out', 'data-key': `uc-out-${g.round}` },
        h('p', { class: 'eyebrow' }, o.tie ? 'Égalité : le hasard a tranché' : `${o.votes} vote${o.votes > 1 ? 's' : ''}`),
        h('div', { class: 'out-avatar pop' }, avatar(p, 120)),
        h('h2', { class: 'stage-title' }, `${p.name} était…`),
        h('div', { class: `role-card ${o.role === 'u' ? 'und' : 'civ'}` }, o.role === 'u' ? 'UNDERCOVER !' : 'Civil'));
    }

    const clueBoard = h('div', { class: 'clue-board' },
      g.ids.map((id) => {
        const p = P(id);
        const dead = !g.alive.includes(id);
        const cur = g.phase === 'clue' && g.alive[g.turn] === id;
        const words = Object.keys(g.clues).sort((a, b) => a - b).map((r) => (g.clues[r].find((c) => c.id === id) || {}).w).filter(Boolean);
        return h('div', { class: `clue-row ${dead ? 'dead' : ''} ${cur ? 'current' : ''}`, 'data-key': `cr-${id}` },
          avatar(p, 42), h('span', { class: 'clue-name' }, p.name, id === me.id ? h('em', null, ' (toi)') : null),
          h('span', { class: 'clue-words' }, words.map((w, i) => h('span', { class: 'clue-word pop', 'data-key': `w-${i}` }, w)),
            cur ? h('span', { class: 'typing', 'aria-label': 'écrit' }, h('i'), h('i'), h('i')) : null));
      }));

    if (g.phase === 'clue') {
      const curId = g.alive[g.turn];
      const myTurn = curId === me.id;
      const send = (e) => {
        e.preventDefault();
        const input = e.target.querySelector('input');
        const w = input.value.trim();
        if (!w) return;
        if (norm(w).includes(norm(myWord))) { shake(input); toast('Interdit de donner ton mot !', 'warn'); sfx.wrong(); return; }
        v.act('clue', w); sfx.select(); input.value = '';
      };
      return h('div', { class: 'uc', 'data-key': 'uc-clue' },
        h('div', { class: 'quiz-head' }, h('span', { class: 'pill dark' }, `Manche ${g.round} · Indices`), wordPill, h('span', { class: 'grow' }), timer(room, g.deadline, CLUE_MS)),
        myTurn
          ? h('form', { class: 'clue-form glass pop', onSubmit: send, 'data-key': 'myturn' },
            h('label', { for: 'clue-in' }, 'À toi ! Donne un indice en un mot'),
            h('div', { class: 'row gap' }, h('input', { id: 'clue-in', maxlength: '24', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'send', placeholder: 'Ton indice…', 'data-autofocus': '1' }),
              h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Envoyer' }, icon(I.send), h('span', null, 'Envoyer'))))
          : h('div', { class: 'turn-banner glass', 'data-key': 'turn-other' }, avatar(P(curId), 44), h('b', null, `${P(curId).name} réfléchit…`)),
        clueBoard);
    }

    // vote
    const canVote = alive;
    const voted = g.votes[me.id];
    return h('div', { class: 'uc', 'data-key': 'uc-vote' },
      h('div', { class: 'quiz-head' }, h('span', { class: 'pill dark' }, `Manche ${g.round} · Vote`), wordPill, h('span', { class: 'grow' }), timer(room, g.deadline, VOTE_MS)),
      h('h2', { class: 'stage-title left' }, v.tv ? 'Votez sur vos téléphones !' : canVote ? "Qui est l'infiltré ?" : 'Les survivants votent…'),
      h('div', { class: 'vote-grid' },
        g.alive.map((id, i) => {
          const p = P(id);
          const clues = Object.keys(g.clues).sort((a, b) => a - b).map((r) => (g.clues[r].find((c) => c.id === id) || {}).w).filter(Boolean);
          return h('button', {
            class: `vote-card ${voted === id ? 'picked' : ''}`, type: 'button', 'data-key': `v-${id}`, style: { '--i': i },
            disabled: !canVote || id === me.id, onClick: () => { v.act('vote', id); sfx.select(); buzz(20); },
          },
          avatar(p, 64), h('b', null, p.name, id === me.id ? ' (toi)' : ''), h('small', null, clues.join(' · ') || '—'),
          g.votes[id] ? icon(I.check, 'voted-badge') : null);
        })),
      h('p', { class: 'muted' }, `${Object.keys(g.votes).length} / ${g.alive.length} ont voté`));
  },

  splash(v) {
    const g = v.g;
    if (g.phase === 'clue') return { key: `clue-${g.round}`, title: `Manche ${g.round}`, sub: 'Chacun donne un indice, à tour de rôle' };
    if (g.phase === 'vote') return { key: `vote-${g.round}`, title: 'Place au vote !', sub: "Qui est l'infiltré ?", color: '#F0466A' };
    return null;
  },

  after(v) {
    const g = v.g;
    const key = `${g.phase}-${g.round}-${g.turn}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.phase === 'clue' && g.alive[g.turn] === v.me.id) { sfx.go(); buzz([30, 50, 30]); }
    if (g.phase === 'vote') sfx.whoosh();
    if (g.phase === 'out') { if (g.lastOut.role === 'u') { sfx.win(); confetti(90); } else sfx.wrong(); }
  },
};

function pushClue(g, id, w) { (g.clues[g.round] = g.clues[g.round] || []).push({ id, w }); }

function nextTurn(ctx) {
  const g = ctx.g;
  g.turn++;
  if (g.turn >= g.alive.length) { g.phase = 'vote'; g.votes = {}; g.deadline = ctx.now + VOTE_MS; }
  else g.deadline = ctx.now + CLUE_MS;
  return true;
}

function end(ctx, side, why = null) {
  const g = ctx.g;
  const sec = unpack(g.secret);
  const und = Object.keys(sec.roles).find((id) => sec.roles[id] === 'u');
  if (side === 'c') {
    g.winners = g.ids.filter((id) => id !== und);
    g.winners.forEach((id) => ctx.score(id, g.alive.includes(id) ? 400 : 300));
    g.endTitle = why || 'Les civils gagnent !';
  } else {
    g.winners = [und];
    ctx.score(und, 500 + 100 * g.round);
    g.endTitle = "L'infiltré gagne !";
  }
  g.endSub = `Mot des civils : ${sec.civil} · Mot de l'infiltré : ${sec.und}`;
  g.undId = und;
  ctx.finish();
  return true;
}
