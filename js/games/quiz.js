// QUIZ EXPRESS : questions chrono, plus on répond vite, plus on gagne de points.
import { h, icon } from '../dom.js';
import { content } from '../content.js';
import { timer, pack, unpack, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { shake } from '../fx.js';

const SHAPES = [
  '<svg viewBox="0 0 70 70"><path d="M35 8l30 52H5z" fill="#fff"/></svg>',
  '<svg viewBox="0 0 70 70"><circle cx="35" cy="35" r="28" fill="#fff"/></svg>',
  '<svg viewBox="0 0 70 70"><rect x="9" y="9" width="52" height="52" rx="12" fill="#fff"/></svg>',
  '<svg viewBox="0 0 70 70"><path d="M35 5l9 20 22 2-17 14 5 22-19-12-19 12 5-22L4 27l22-2z" fill="#fff"/></svg>',
];
const COLORS = ['#F0466A', '#4C8DFF', '#E89A00', '#1FA774'];
const INTRO = 3000, REVEAL = 4500;

let lastKey = '';

export default {
  id: 'quiz', name: 'Quiz Express', color: '#FF8A3D', min: 1, max: 10, tag: 'Questions chrono · 1 à 10',
  desc: 'Réponds plus vite que tes potes : la bonne réponse rapporte jusqu\'à 1 000 points.',
  icon: '<svg viewBox="0 0 100 100"><path d="M14 18h72a8 8 0 0 1 8 8v40a8 8 0 0 1-8 8H44L26 90V74H14a8 8 0 0 1-8-8V26a8 8 0 0 1 8-8z" fill="#fff"/><path d="M40 38a10 10 0 1 1 14 9c-3 1.5-4 3-4 6" stroke="#FF8A3D" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="50" cy="63" r="4.5" fill="#FF8A3D"/></svg>',
  settings: [
    { key: 'count', label: 'Questions', options: [5, 10, 15], def: 10 },
    { key: 'time', label: 'Temps', options: [10, 15, 20], def: 15, unit: ' s' },
  ],

  async start(ctx) {
    const qs = await content.quiz(ctx.settings.count || 10);
    const g = {
      n: qs.length, i: 0, phase: 'q', time: (ctx.settings.time || 15) * 1000,
      secret: pack(qs.map((q) => q.correct)), q: strip(qs[0]), all: qs.map(strip), answers: {}, gained: {}, correct: null,
      players: ctx.ids,
    };
    ask(g, ctx.now);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'answer' || g.phase !== 'q' || g.answers[from] || !g.players.includes(from)) return false;
    const c = Number(data);
    if (!(c >= 0 && c < 4)) return false;
    g.answers[from] = { c, t: ctx.now - g.startAt };
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'intro' && now >= g.until) return ask(g, now);
    if (g.phase === 'q') {
      const present = g.players.filter((id) => ctx.ids.includes(id));
      const allIn = present.length > 0 && present.every((id) => g.answers[id]);
      if (now >= g.deadline || allIn) {
        const correct = unpack(g.secret)[g.i];
        g.correct = correct;
        g.gained = {};
        for (const [id, a] of Object.entries(g.answers)) {
          if (a.c === correct) {
            const pts = Math.round(500 + 500 * Math.max(0, 1 - a.t / g.time));
            g.gained[id] = pts; ctx.score(id, pts);
          }
        }
        g.phase = 'reveal'; g.until = now + REVEAL;
        return true;
      }
    }
    if (g.phase === 'reveal' && now >= g.until) {
      if (g.i + 1 < g.n) { g.i++; g.q = g.all[g.i]; return ask(g, now); }
      ctx.finish();
      return true;
    }
    return false;
  },

  view(v) {
    const { g, room, me } = v;
    const mine = g.answers[me.id];
    if (g.phase === 'intro') {
      return h('div', { class: 'quiz center-stage', 'data-key': 'quiz-intro' },
        h('div', { class: 'big-count pop' }, timer(room, g.until, INTRO, { big: true })),
        h('h2', { class: 'stage-title' }, `${g.n} questions, prêts ?`),
        h('p', { class: 'muted' }, 'Plus tu réponds vite, plus tu gagnes de points.'));
    }
    const reveal = g.phase === 'reveal';
    const answered = Object.keys(g.answers);
    return h('div', { class: 'quiz', 'data-key': 'quiz-main' },
      h('div', { class: 'quiz-head' },
        h('span', { class: 'pill dark' }, `Question ${g.i + 1} / ${g.n}`),
        h('span', { class: 'pill' }, g.q.category),
        h('span', { class: 'grow' }),
        reveal ? h('span', { class: 'pill ok' }, 'Réponse !') : timer(room, g.deadline, g.time)),
      v.salon && !v.tv
        ? h('div', { class: 'pad-hint glass', 'data-key': `q-${g.i}` }, icon(I.tv), h('span', null, "La question est sur l'écran"))
        : h('div', { class: 'question glass', 'data-key': `q-${g.i}` }, h('h2', null, g.q.question)),
      h('div', { class: 'answers' },
        g.q.answers.map((a, i) => {
          const state = reveal ? (i === g.correct ? 'right' : mine?.c === i ? 'wrongpick' : 'dim') : mine ? (mine.c === i ? 'picked' : 'dim') : '';
          return h('button', {
            class: `answer ${state}`, type: 'button', 'data-key': `a-${g.i}-${i}`, style: { '--c': COLORS[i], '--i': i },
            disabled: !!mine || reveal || v.tv, 'aria-label': `Réponse ${i + 1} : ${a}`,
            onClick: () => { sfx.select(); buzz(20); v.act('answer', i); },
          },
          h('span', { class: 'answer-shape', 'aria-hidden': 'true', html: SHAPES[i] }),
          h('span', { class: 'answer-text' }, a),
          reveal && i === g.correct ? icon(I.check, 'answer-check') : null);
        })),
      h('div', { class: 'quiz-foot' },
        reveal
          ? h('div', { class: 'gains' }, v.players.map((p) => h('div', { class: `gain ${g.gained[p.id] ? 'up' : ''}`, 'data-key': `g-${p.id}` },
            avatar(p, 40), h('b', null, g.gained[p.id] ? `+${g.gained[p.id]}` : '0'), h('span', null, `${v.s.scores[p.id] || 0} pts`))))
          : h('div', { class: 'who-answered' },
            h('span', { class: 'muted' }, v.tv ? 'Répondez sur vos téléphones !' : mine ? 'Réponse envoyée ! On attend les autres…' : 'Touche une réponse'),
            h('div', { class: 'row gap-s' }, v.players.map((p) => h('span', { class: `mini ${answered.includes(p.id) ? 'done' : ''}`, 'data-key': `m-${p.id}`, title: p.name }, avatar(p, 34), answered.includes(p.id) ? icon(I.check, 'mini-check') : null))))));
  },

  splash(v) {
    const g = v.g;
    if (g.phase !== 'q' || g.i === 0) return null;
    return { key: `q-${g.i}`, title: g.i === g.n - 1 ? 'Dernière question !' : `Question ${g.i + 1}`, sub: g.q.category };
  },

  after(v, root) {
    const g = v.g;
    const key = `${g.i}-${g.phase}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.phase === 'q') sfx.whoosh();
    if (g.phase === 'reveal') {
      const mine = g.answers[v.me.id];
      if (v.tv) sfx.correct();
      else if (mine && mine.c === g.correct) { sfx.correct(); buzz([20, 40, 20]); } else { sfx.wrong(); buzz(120); shake(root.querySelector('.answer.wrongpick') || root.querySelector('.question')); }
    }
  },
};

function strip(q) { return { category: q.category, question: q.question, answers: q.answers }; }
function ask(g, now) { g.phase = 'q'; g.startAt = now; g.deadline = now + g.time; g.answers = {}; g.gained = {}; g.correct = null; return true; }

