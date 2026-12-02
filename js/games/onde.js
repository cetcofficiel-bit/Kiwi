// MÊME ONDE : un spectre entre deux idées opposées (Froid ↔ Chaud).
// Le guide voit où se cache la cible et donne un indice ; les autres
// placent leur curseur. Plus on est près, plus on marque (le guide aussi).
import { h, icon } from '../dom.js';
import { content, shuffle } from '../content.js';
import { timer, pack, unpack, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { shake, toast } from '../fx.js';

const CLUE_MS = 60000, GUESS_MS = 45000, REVEAL_MS = 7000;
const BANDS = [[4, 400], [10, 250], [18, 100]]; // distance max → points

let lastKey = '';
let myVal = 50;
let myTurn = '';
let sendT = 0;

export default {
  id: 'onde', name: 'Même Onde', color: '#14A3B8', min: 2, max: 10, tag: 'Intuition · 2 à 10',
  desc: "Un indice, un curseur : devine où se cache la cible entre deux idées opposées. Êtes-vous sur la même longueur d'onde ?",
  icon: '<svg viewBox="0 0 100 100"><path d="M10 72a40 40 0 0 1 80 0z" fill="#fff"/><path d="M50 72L40 34a40 40 0 0 1 20 0z" fill="#FFE27A"/><path d="M50 72L45 34a40 40 0 0 1 10 0z" fill="#FF8A3D"/><path d="M50 72L30 40" stroke="#1E3A2F" stroke-width="5" stroke-linecap="round"/><circle cx="50" cy="72" r="7" fill="#1E3A2F"/></svg>',
  settings: [{ key: 'turns', label: 'Tours', options: [1, 2], def: 1 }],

  async start(ctx) {
    const turns = ctx.settings.turns || 1;
    const base = shuffle(ctx.ids);
    const order = [];
    for (let t = 0; t < turns; t++) order.push(...base);
    const specs = await content.spectrums(order.length);
    const g = { order, specs, turn: -1, guesses: {}, locked: {}, gained: {}, clue: null };
    nextTurn(g, ctx);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    const guide = g.order[g.turn];
    if (type === 'clue' && g.phase === 'clue' && from === guide) {
      const c = String(data || '').trim().slice(0, 40);
      if (!c) return false;
      g.clue = c; g.phase = 'guess'; g.deadline = ctx.now + GUESS_MS;
      return true;
    }
    if (type === 'move' && g.phase === 'guess' && from !== guide && !g.locked[from]) {
      const val = Math.max(0, Math.min(100, Number(data)));
      if (!Number.isFinite(val)) return false;
      g.guesses[from] = Math.round(val * 10) / 10;
      return true;
    }
    if (type === 'lock' && g.phase === 'guess' && from !== guide) {
      if (!(from in g.guesses)) g.guesses[from] = 50;
      g.locked[from] = true;
      return true;
    }
    return false;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    const guide = g.order[g.turn];
    if ((g.phase === 'clue' || g.phase === 'guess') && !ctx.ids.includes(guide)) { reveal(g, ctx, true); return true; }
    if (g.phase === 'clue' && now >= g.deadline) { g.clue = '(pas d\'indice)'; g.phase = 'guess'; g.deadline = now + GUESS_MS; return true; }
    if (g.phase === 'guess') {
      const guessers = ctx.ids.filter((id) => id !== guide);
      if (now >= g.deadline || (guessers.length && guessers.every((id) => g.locked[id]))) { reveal(g, ctx); return true; }
    }
    if (g.phase === 'reveal' && now >= g.until) {
      if (!nextTurn(g, ctx)) ctx.finish();
      return true;
    }
    return false;
  },

  view(v) {
    const { g, me, room } = v;
    const guide = g.order[g.turn];
    const P = (id) => v.byId(id) || { id, name: '???' };
    const isGuide = guide === me.id && !v.tv;
    const [left, right] = g.specs[g.turn];
    const target = g.phase === 'reveal' ? g.target : isGuide ? unpack(g.secret) : null;
    const canMove = g.phase === 'guess' && !isGuide && !v.tv && !g.locked[me.id] && room.players.some((p) => p.id === me.id);
    // nouveau tour : le curseur repart du milieu
    const tk = `${g.turn}`;
    if (myTurn !== tk) { myTurn = tk; myVal = 50; }

    const send = (val, force = false) => {
      myVal = val;
      const now = Date.now();
      if (force || now - sendT > 140) { sendT = now; v.act('move', val); }
      v.rerender();
    };

    // ---- le cadran (demi-cercle) ----
    const others = Object.entries(g.guesses).filter(([id]) => id !== me.id || !canMove);
    const needles = others.map(([id, val]) => ({ val, color: P(id).color || '#1E3A2F', locked: !!g.locked[id] }));
    if (canMove) needles.push({ val: myVal, color: '#1E3A2F', me: true });
    const fromPointer = (e, el) => {
      const r = el.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
      let a = Math.atan2(CY - y, x - CX);
      if (a < 0) a = x < CX ? Math.PI : 0;
      return Math.round((1 - a / Math.PI) * 1000) / 10;
    };
    const dial = h('div', {
      class: `dial ${g.phase} ${canMove ? 'can-move' : ''}`, 'data-key': `dial-${g.turn}`,
      ...(canMove ? {
        role: 'slider', tabindex: '0', 'aria-label': `Ta position entre ${left} et ${right}`, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(myVal)), 'data-autofocus': '1',
        onPointerdown: (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget._drag = true; send(fromPointer(e, e.currentTarget)); },
        onPointermove: (e) => { if (e.currentTarget._drag) send(fromPointer(e, e.currentTarget)); },
        onPointerup: (e) => { e.currentTarget._drag = false; send(myVal, true); },
        onPointercancel: (e) => { e.currentTarget._drag = false; },
        onKeydown: (e) => {
          const step = e.shiftKey ? 5 : 1;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); send(Math.max(0, myVal - step), true); sfx.tick(); }
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); send(Math.min(100, myVal + step), true); sfx.tick(); }
        },
      } : {}),
    },
    h('div', { class: 'dial-svg', 'data-html': '1', html: dialSVG(target, needles, g.phase === 'reveal') }),
    others.map(([id, val], k) => {
      const [x, y] = polar(val, R + 26);
      return h('span', { class: `dial-av ${g.locked[id] ? 'locked' : ''}`, 'data-key': `da-${id}`, style: { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, '--i': k } }, avatar(P(id), 34));
    }),
    h('span', { class: 'dial-end left' }, left),
    h('span', { class: 'dial-end right' }, right));

    const bar = h('div', { class: 'onde-bar', 'data-key': `ob-${g.turn}` }, dial);

    const head = h('div', { class: 'quiz-head' },
      h('span', { class: 'pill dark' }, `Tour ${g.turn + 1} / ${g.order.length}`),
      h('span', { class: 'pill' }, avatar(P(guide), 24), ` Guide : ${P(guide).name}`),
      h('span', { class: 'grow' }),
      g.phase === 'clue' ? timer(room, g.deadline, CLUE_MS) : g.phase === 'guess' ? timer(room, g.deadline, GUESS_MS) : null);

    let panel;
    if (g.phase === 'clue') {
      panel = isGuide
        ? h('form', { class: 'clue-form glass pop', 'data-key': `oc-${g.turn}`, onSubmit: (e) => {
          e.preventDefault();
          const inp = e.target.querySelector('input');
          const c = inp.value.trim();
          if (!c) { shake(inp); return; }
          if (c.toLowerCase().includes(left.toLowerCase()) || c.toLowerCase().includes(right.toLowerCase())) { shake(inp); sfx.wrong(); toast('Pas les mots du spectre !', 'warn'); return; }
          sfx.select(); v.act('clue', c); inp.value = '';
        } },
        h('label', { for: 'onde-in' }, 'Tu vois la cible ! Donne un indice qui la place sur le spectre'),
        h('p', { class: 'muted small' }, `Ex. pour « ${left} ↔ ${right} », un mot, un objet, une personne… qui se situe à l'endroit de la cible.`),
        h('div', { class: 'row gap' },
          h('input', { id: 'onde-in', maxlength: '40', autocomplete: 'off', autocorrect: 'off', enterkeyhint: 'send', placeholder: 'Ton indice…', 'data-autofocus': '1' }),
          h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Envoyer' }, icon(I.send), h('span', null, 'Envoyer'))))
        : h('div', { class: 'turn-banner glass', 'data-key': `ow-${g.turn}` }, avatar(P(guide), 44), h('b', null, `${P(guide).name} cherche un indice…`), h('span', { class: 'typing' }, h('i'), h('i'), h('i')));
    } else if (g.phase === 'guess') {
      panel = h('div', { class: 'onde-clue glass pop', 'data-key': `ocl-${g.turn}` },
        h('span', { class: 'eyebrow' }, `L'indice de ${P(guide).name}`), h('b', null, `« ${g.clue} »`),
        canMove ? h('p', { class: 'muted small' }, 'Glisse ton curseur, puis valide.') : isGuide ? h('p', { class: 'muted small' }, 'Les autres placent leur curseur…') : null);
    } else {
      panel = h('div', { class: 'onde-result', 'data-key': `or-${g.turn}` },
        h('div', { class: 'onde-clue glass' }, h('span', { class: 'eyebrow' }, g.skipped ? 'Tour passé' : `Indice : « ${g.clue} »`),
          h('b', null, g.skipped ? 'Le guide est parti' : `${P(guide).name} gagne +${g.gained[guide] || 0}`)),
        h('div', { class: 'pp-rank' }, Object.entries(g.guesses).sort((a, b) => Math.abs(a[1] - g.target) - Math.abs(b[1] - g.target)).map(([id, val], k) =>
          h('div', { class: `score-row ${(g.gained[id] || 0) >= 250 ? 'found' : ''}`, 'data-key': `ors-${id}`, style: { '--i': k } },
            avatar(P(id), 32), h('span', { class: 'grow' }, P(id).name), h('span', { class: 'muted' }, `écart ${Math.round(Math.abs(val - g.target))}`), h('b', { class: 'pp-gain' }, `+${g.gained[id] || 0}`)))));
    }

    return h('div', { class: 'onde', 'data-key': 'onde' }, head, panel, bar,
      canMove ? h('div', { class: 'row center' }, h('button', { class: 'btn primary big', type: 'button', onClick: () => { send(myVal, true); v.act('lock'); sfx.select(); buzz(25); } }, h('span', null, 'Je valide'))) : null,
      g.phase === 'guess' && !canMove ? h('p', { class: 'muted center' }, v.tv ? 'Placez votre curseur sur vos téléphones !' : g.locked[me.id] ? 'Validé ! On attend les autres…' : '') : null);
  },

  splash(v) {
    const g = v.g;
    const name = v.byId(g.order[g.turn])?.name || '???';
    const [l, r] = g.specs[g.turn];
    if (g.phase === 'clue') return { key: `oc-${g.turn}`, title: g.order[g.turn] === v.me.id ? "C'est toi le guide !" : `${name} est le guide`, sub: `${l} ↔ ${r}` };
    if (g.phase === 'guess') return { key: `og-${g.turn}`, title: `« ${g.clue} »`, sub: 'Placez vos curseurs !' };
    return null;
  },

  after(v) {
    const g = v.g;
    const key = `${g.turn}-${g.phase}`;
    if (key === lastKey) return;
    lastKey = key;
    if (g.phase === 'clue' && g.order[g.turn] === v.me.id) buzz([30, 50, 30]);
    if (g.phase === 'reveal') {
      const pts = g.gained[v.me.id] || 0;
      if (pts >= 400) { sfx.win(); buzz([30, 50, 30, 50]); } else if (pts > 0) sfx.correct(); else sfx.pop();
    }
  },
};

function nextTurn(g, ctx) {
  do { g.turn++; } while (g.turn < g.order.length && !ctx.ids.includes(g.order[g.turn]));
  if (g.turn >= g.order.length) return false;
  g.secret = pack(Math.round(8 + Math.random() * 84));
  g.phase = 'clue'; g.deadline = ctx.now + CLUE_MS; g.clue = null; g.guesses = {}; g.locked = {}; g.gained = {}; g.target = null; g.skipped = false;
  return true;
}

function reveal(g, ctx, skipped = false) {
  const t = unpack(g.secret);
  const guide = g.order[g.turn];
  g.target = t;
  g.skipped = skipped;
  g.gained = {};
  const got = [];
  for (const [id, val] of Object.entries(g.guesses)) {
    const d = Math.abs(val - t);
    const band = BANDS.find(([max]) => d <= max);
    const pts = band ? band[1] : 0;
    g.gained[id] = pts; got.push(pts);
    if (pts) ctx.score(id, pts);
  }
  if (!skipped && got.length) {
    const gp = Math.round(got.reduce((a, b) => a + b, 0) / got.length);
    g.gained[guide] = gp;
    if (gp) ctx.score(guide, gp);
  }
  g.phase = 'reveal'; g.until = ctx.now + REVEAL_MS;
}

// ---------- dessin du cadran ----------
const W = 400, H = 232, CX = 200, CY = 214, R = 176;
function polar(v, r) {
  const a = Math.PI * (1 - v / 100);
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
}
function wedge(v1, v2, r) {
  const [x1, y1] = polar(Math.max(0, v1), r);
  const [x2, y2] = polar(Math.min(100, v2), r);
  return `M${CX} ${CY}L${x1.toFixed(1)} ${y1.toFixed(1)}A${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}Z`;
}
function dialSVG(target, needles, reveal) {
  let ticks = '';
  for (let t = 0; t <= 100; t += 5) {
    const [x1, y1] = polar(t, R - (t % 25 === 0 ? 16 : 9));
    const [x2, y2] = polar(t, R - 2);
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#fff" stroke-opacity=".7" stroke-width="${t % 25 === 0 ? 3 : 1.6}" stroke-linecap="round"/>`;
  }
  const colors = ['#FFE27A', '#FFB020', '#FF6B2C'];
  const bands = target == null ? '' : `<g class="dial-bands ${reveal ? 'reveal' : ''}">${BANDS.slice().reverse().map(([d, pts], k) => {
    return `<path d="${wedge(target - d, target + d, R)}" fill="${colors[k]}" stroke="#fff" stroke-width="1.5"/>`;
  }).join('')}${BANDS.map(([d, pts], k) => {
    const prev = k === 0 ? 0 : BANDS[k - 1][0];
    const label = (side) => { const [x, y] = polar(Math.max(1, Math.min(99, target + side * (k === 0 ? 0 : (prev + d) / 2))), R * 0.8); return `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="700" font-size="${k === 0 ? 15 : 12}" fill="#5A2A00">${pts}</text>`; };
    return k === 0 ? label(0) : label(-1) + label(1);
  }).join('')}<line x1="${CX}" y1="${CY}" x2="${polar(target, R + 6)[0].toFixed(1)}" y2="${polar(target, R + 6)[1].toFixed(1)}" stroke="#7A2E00" stroke-width="2" stroke-dasharray="4 4"/></g>`;
  const ns = needles.map((n) => {
    const [x, y] = polar(n.val, R - 8);
    return n.me
      ? `<g class="dial-needle me"><line x1="${CX}" y1="${CY}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#1E3A2F" stroke-width="9" stroke-linecap="round"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11" fill="#fff" stroke="#1E3A2F" stroke-width="5"/></g>`
      : `<line class="dial-needle" x1="${CX}" y1="${CY}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${n.color}" stroke-width="5" stroke-linecap="round" stroke-opacity="${n.locked ? 1 : .55}"/>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
<defs><linearGradient id="dialGrad" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#4C8DFF"/><stop offset=".5" stop-color="#A78BFA"/><stop offset="1" stop-color="#F0466A"/></linearGradient></defs>
<path d="${wedge(0, 100, R + 12)}" fill="#1E3A2F"/>
<path d="${wedge(0, 100, R)}" fill="url(#dialGrad)"/>
${bands}${ticks}${ns}
<circle cx="${CX}" cy="${CY}" r="20" fill="#1E3A2F"/><circle cx="${CX}" cy="${CY}" r="8" fill="#A8E063"/>
</svg>`;
}
