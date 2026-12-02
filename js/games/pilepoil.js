// PILE POIL : une question dont la réponse est un nombre. Chacun estime,
// le plus proche gagne. Révélation sur une ligne graduée avec les avatars.
import { h, icon } from '../dom.js';
import { content } from '../content.js';
import { timer, pack, unpack, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { shake, toast } from '../fx.js';

const REVEAL = 6500;
const RANK_PTS = [400, 250, 150];
let lastKey = '';

// les années s'écrivent sans espace (1789, pas 1 789)
export const fmt = (n, unit = 'x') => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 3, useGrouping: unit !== '' }));
const parse = (s) => {
  const t = String(s).replace(/\s| | /g, '').replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(t)) return NaN;
  return Number(t);
};

export default {
  id: 'pilepoil', name: 'Pile Poil', color: '#E8569B', min: 1, max: 10, tag: 'Estimation · 1 à 10',
  desc: 'Hauteur, année, distance… Donne le chiffre le plus proche de la réalité. Dans le mille : gros bonus !',
  icon: '<svg viewBox="0 0 100 100"><path d="M14 30a8 8 0 0 1 8-8h36l26 28-26 28H22a8 8 0 0 1-8-8z" fill="#fff"/><circle cx="66" cy="50" r="6" fill="#E8569B"/><text x="36" y="58" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="700" font-size="24" fill="#E8569B">123</text><circle cx="84" cy="22" r="9" fill="#FFE27A"/><path d="M84 16v12M78 22h12" stroke="#E8569B" stroke-width="3" stroke-linecap="round"/></svg>',
  settings: [
    { key: 'rounds', label: 'Questions', options: [5, 8, 10], def: 8 },
    { key: 'time', label: 'Temps', options: [20, 30, 45], def: 30, unit: ' s' },
  ],

  async start(ctx) {
    const qs = await content.numbers(ctx.settings.rounds || 8);
    const g = {
      n: qs.length, i: 0, time: (ctx.settings.time || 30) * 1000, players: ctx.ids,
      all: qs.map(({ category, question, unit }) => ({ category, question, unit })), secret: pack(qs.map((q) => q.answer)),
      answers: {}, gained: {}, truth: null, exact: [],
    };
    ask(g, ctx.now);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    if (type !== 'guess' || g.phase !== 'q' || !g.players.includes(from) || from in g.answers) return false;
    const v = Number(data);
    if (!Number.isFinite(v)) return false;
    g.answers[from] = v;
    return true;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    if (g.phase === 'q') {
      const present = g.players.filter((id) => ctx.ids.includes(id));
      if (now >= g.deadline || (present.length && present.every((id) => id in g.answers))) {
        const truth = unpack(g.secret)[g.i];
        g.truth = truth;
        g.gained = {};
        g.exact = [];
        const errs = Object.entries(g.answers).map(([id, v]) => ({ id, err: Math.abs(v - truth) })).sort((a, b) => a.err - b.err);
        let rank = 0;
        errs.forEach((e, k) => {
          if (k > 0 && e.err !== errs[k - 1].err) rank = k;
          let pts = rank < RANK_PTS.length ? RANK_PTS[rank] : 50;
          const rel = truth === 0 ? e.err : e.err / Math.abs(truth);
          if (rel <= 0.01) { pts += 300; g.exact.push(e.id); }
          g.gained[e.id] = pts;
          ctx.score(e.id, pts);
        });
        g.best = errs.length ? errs.filter((e) => e.err === errs[0].err).map((e) => e.id) : [];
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
    const q = g.all[g.i];
    const mine = g.answers[me.id];
    const playing = g.players.includes(me.id) && !v.tv;
    const reveal = g.phase === 'reveal';
    const answered = Object.keys(g.answers);

    const send = (e) => {
      e.preventDefault();
      const inp = e.target.querySelector('input');
      const val = parse(inp.value);
      if (!Number.isFinite(val)) { shake(inp); sfx.wrong(); toast('Tape un nombre (ex. 1 250 ou 4,5)', 'warn'); return; }
      sfx.select(); buzz(20);
      v.act('guess', val);
    };

    return h('div', { class: 'pp', 'data-key': 'pp' },
      h('div', { class: 'quiz-head' },
        h('span', { class: 'pill dark' }, `Question ${g.i + 1} / ${g.n}`),
        h('span', { class: 'pill' }, q.category),
        h('span', { class: 'grow' }),
        reveal ? h('span', { class: 'pill ok' }, 'Réponse !') : timer(room, g.deadline, g.time)),
      h('div', { class: 'question glass pp-q', 'data-key': `ppq-${g.i}` },
        h('h2', null, q.question),
        q.unit ? h('span', { class: 'pp-unit' }, `Réponse en ${q.unit}`) : h('span', { class: 'pp-unit' }, 'Réponse : une année')),

      reveal ? revealView(v, q)
        : playing
          ? (mine != null
            ? h('div', { class: 'pp-sent glass pop', 'data-key': `pps-${g.i}` }, h('span', { class: 'muted' }, 'Ta réponse'), h('b', null, `${fmt(mine, q.unit)} ${q.unit}`), h('span', { class: 'muted small' }, 'On attend les autres…'))
            : h('form', { class: 'pp-form glass', onSubmit: send, 'data-key': `ppf-${g.i}` },
              h('label', { for: 'pp-in', class: 'eyebrow' }, 'Ton estimation'),
              h('div', { class: 'pp-field' },
                h('input', { id: 'pp-in', inputmode: 'decimal', autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'send', placeholder: '0', 'data-autofocus': '1', 'aria-label': 'Ton estimation' }),
                q.unit ? h('span', { class: 'pp-field-unit' }, q.unit) : null),
              h('button', { class: 'btn primary big', type: 'submit' }, h('span', null, 'Valider'))))
          : h('p', { class: 'muted center pp-wait' }, v.tv ? 'Répondez sur vos téléphones !' : 'La partie est en cours…'),

      !reveal ? h('div', { class: 'who-answered' },
        h('span', { class: 'muted' }, `${answered.length} / ${g.players.length} ont répondu`),
        h('div', { class: 'row gap-s' }, v.players.map((p) => h('span', { class: `mini ${answered.includes(p.id) ? 'done' : ''}`, 'data-key': `m-${p.id}`, title: p.name }, avatar(p, 34), answered.includes(p.id) ? icon(I.check, 'mini-check') : null)))) : null);
  },

  splash(v) {
    const g = v.g;
    if (g.phase !== 'q' || g.i === 0) return null;
    return { key: `pp-${g.i}`, title: g.i === g.n - 1 ? 'Dernière question !' : `Question ${g.i + 1}`, sub: g.all[g.i].category };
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

function ask(g, now) { g.phase = 'q'; g.deadline = now + g.time; g.answers = {}; g.gained = {}; g.truth = null; g.exact = []; g.best = []; return true; }

// Ligne graduée : la bonne réponse et les estimations de chacun
function revealView(v, q) {
  const { g } = v;
  const truth = g.truth;
  const entries = Object.entries(g.answers).map(([id, val]) => ({ id, val, p: v.byId(id) || { id, name: '???' } }));
  const vals = [truth, ...entries.map((e) => e.val)];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const useLog = lo > 0 && hi / lo > 30;
  const tf = (x) => (useLog ? Math.log10(x) : x);
  let a = tf(lo), b = tf(hi);
  if (a === b) { a -= 1; b += 1; }
  const pad = (b - a) * 0.08;
  a -= pad; b += pad;
  const pos = (x) => `${(((tf(x) - a) / (b - a)) * 100).toFixed(2)}%`;
  const sorted = [...entries].sort((x, y) => Math.abs(x.val - truth) - Math.abs(y.val - truth));
  return h('div', { class: 'pp-reveal', 'data-key': `ppr-${g.i}` },
    h('div', { class: 'pp-truth pop' }, h('span', { class: 'eyebrow' }, 'La bonne réponse'), h('b', null, `${fmt(truth, q.unit)} ${q.unit}`)),
    h('div', { class: 'pp-line glass', role: 'img', 'aria-label': 'Estimations de chacun sur une ligne graduée' },
      h('div', { class: 'pp-track' }),
      h('div', { class: 'pp-flag', style: { left: pos(truth) } }, h('span', null, fmt(truth, q.unit))),
      entries.map((e, k) => h('div', { class: `pp-mark ${g.exact.includes(e.id) ? 'exact' : ''}`, 'data-key': `pm-${e.id}`, style: { left: pos(e.val), '--i': k, '--row': k % 3 } },
        avatar(e.p, 36), h('span', { class: 'pp-mark-val' }, fmt(e.val, q.unit))))),
    h('div', { class: 'pp-rank' }, sorted.map((e, k) => h('div', { class: `score-row ${g.best.includes(e.id) ? 'found' : ''}`, 'data-key': `pr-${e.id}`, style: { '--i': k } },
      avatar(e.p, 32), h('span', { class: 'grow' }, e.p.name, g.exact.includes(e.id) ? h('b', { class: 'pp-exact' }, ' Pile poil !') : null),
      h('span', { class: 'muted' }, `${fmt(e.val, q.unit)} ${q.unit}`),
      h('b', { class: 'pp-gain' }, `+${g.gained[e.id] || 0}`)))),
    !entries.length ? h('p', { class: 'muted center' }, "Personne n'a répondu à temps !") : null);
}
