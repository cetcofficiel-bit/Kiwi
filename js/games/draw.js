// GRIBOUILLE : un joueur dessine, les autres devinent le mot le plus vite possible.
import { h, icon } from '../dom.js';
import { content, shuffle } from '../content.js';
import { timer, btn, pack, unpack, norm, lev, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { shake } from '../fx.js';

const CHOOSE_MS = 15000, END_MS = 5000;
const PALETTE = ['#1E3A2F', '#F0466A', '#FF8A3D', '#FFC23D', '#5CB83F', '#4C8DFF', '#A78BFA', '#8B5A2B'];
const SIZES = [4, 9, 18];

// --- état local de la toile (ne passe pas par l'état partagé) ---
let canvas = null, cx = null;
let strokes = [];
let current = null;
let canDraw = false;
let tool = { color: PALETTE[0], size: 1, eraser: false };
let buf = [];
let flushT = null;
let room = null;
let seq = 0;
let lastKey = '';
let lastChat = 0;

function ensureCanvas() {
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = 1200; canvas.height = 900;
  canvas.className = 'draw-canvas';
  canvas.setAttribute('aria-label', 'Zone de dessin');
  canvas.setAttribute('role', 'img');
  cx = canvas.getContext('2d');
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [+((e.clientX - r.left) / r.width).toFixed(4), +((e.clientY - r.top) / r.height).toFixed(4)]; };
  canvas.addEventListener('pointerdown', (e) => {
    if (!canDraw) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = pos(e);
    current = { id: `${room.me.id.slice(0, 6)}-${++seq}`, c: tool.eraser ? '#FFFFFF' : tool.color, w: SIZES[tool.size] * (tool.eraser ? 2.2 : 1), pts: [p] };
    strokes.push(current);
    drawStroke(current, 0);
    room.fx({ t: 's', id: current.id, c: current.c, w: current.w, p: [p] });
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!current) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs) { const p = pos(ev); current.pts.push(p); buf.push(p); }
    drawStroke(current, Math.max(0, current.pts.length - evs.length - 1));
    if (!flushT) flushT = setTimeout(flush, 45);
  });
  const up = () => { if (current) { flush(); current = null; } };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  redraw();
  return canvas;
}

function flush() {
  clearTimeout(flushT); flushT = null;
  if (!current || !buf.length) return;
  room.fx({ t: 'a', id: current.id, p: buf });
  buf = [];
}

function drawStroke(s, from) {
  if (!cx) return;
  const W = canvas.width, H = canvas.height;
  cx.strokeStyle = s.c; cx.fillStyle = s.c;
  cx.lineWidth = s.w * (W / 1000);
  cx.lineCap = 'round'; cx.lineJoin = 'round';
  if (s.pts.length === 1) { cx.beginPath(); cx.arc(s.pts[0][0] * W, s.pts[0][1] * H, cx.lineWidth / 2, 0, 7); cx.fill(); return; }
  cx.beginPath();
  const a = s.pts[Math.max(0, from)];
  cx.moveTo(a[0] * W, a[1] * H);
  for (let i = Math.max(1, from + 1); i < s.pts.length; i++) cx.lineTo(s.pts[i][0] * W, s.pts[i][1] * H);
  cx.stroke();
}

function redraw() {
  if (!cx) return;
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, canvas.width, canvas.height);
  for (const s of strokes) drawStroke(s, 0);
}

function clearAll() { strokes = []; current = null; buf = []; redraw(); }

export default {
  id: 'draw', name: 'Gribouille', color: '#4C8DFF', min: 2, max: 10, tag: 'Dessin · 2 à 10',
  desc: 'Chacun son tour, un joueur dessine un mot secret. Les autres devinent le plus vite possible.',
  icon: '<svg viewBox="0 0 100 100"><path d="M10 78q14-26 26-6t28-8" stroke="#FFE27A" stroke-width="7" fill="none" stroke-linecap="round"/><path d="M60 14l22 22-38 38-26 4 4-26z" fill="#fff"/><path d="M60 14l22 22" stroke="#1E3A2F" stroke-width="5"/></svg>',
  settings: [
    { key: 'time', label: 'Temps', options: [60, 80, 100], def: 80, unit: ' s' },
    { key: 'turns', label: 'Tours', options: [1, 2], def: 1 },
  ],

  async start(ctx) {
    const turns = ctx.settings.turns || 1;
    const base = shuffle(ctx.ids);
    const order = [];
    for (let t = 0; t < turns; t++) order.push(...base);
    const words = await content.words(order.length * 3);
    const g = {
      order, turn: -1, phase: 'choose', time: (ctx.settings.time || 80) * 1000,
      bank: pack(words), chat: [], guessed: {}, hint: '', word: null, revealWord: null, msg: 0,
    };
    nextTurn(g, ctx);
    return g;
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    const drawer = g.order[g.turn];
    if (type === 'choose' && g.phase === 'choose' && from === drawer) { pick(g, ctx, Number(data) || 0); return true; }
    if (type === 'guess' && g.phase === 'draw' && from !== drawer && !(from in g.guessed)) {
      const txt = String(data || '').trim().slice(0, 40);
      if (!txt) return false;
      const word = unpack(g.word);
      const a = norm(txt), b = norm(word);
      if (a && a === b) {
        const rem = Math.max(0, g.deadline - ctx.now);
        const pts = 100 + Math.round(300 * (rem / g.time));
        g.guessed[from] = pts; ctx.score(from, pts); ctx.score(drawer, 80);
        say(g, { id: from, kind: 'ok' });
      } else if (a && b.length > 3 && lev(a, b) === 1) say(g, { id: from, kind: 'close' });
      else say(g, { id: from, kind: 'msg', txt });
      return true;
    }
    return false;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    const drawer = g.order[g.turn];
    if (g.phase !== 'end' && !ctx.ids.includes(drawer)) { endTurn(g, now, 'Le dessinateur est parti'); return true; }
    if (g.phase === 'choose' && now >= g.deadline) { pick(g, ctx, 0); return true; }
    if (g.phase === 'draw') {
      const guessers = ctx.ids.filter((id) => id !== drawer);
      if (now >= g.deadline || (guessers.length && guessers.every((id) => id in g.guessed))) { endTurn(g, now); return true; }
      const word = unpack(g.word);
      const frac = 1 - (g.deadline - now) / g.time;
      const want = frac > 0.75 && word.length >= 5 ? 2 : frac > 0.5 ? 1 : 0;
      if (want > (g.revealed?.length || 0)) {
        const idx = [...word].map((ch, i) => (/[\p{L}\d]/u.test(ch) && !(g.revealed || []).includes(i) ? i : -1)).filter((i) => i >= 0);
        if (idx.length > 1) { g.revealed = [...(g.revealed || []), idx[(Math.random() * idx.length) | 0]]; g.hint = mask(word, g.revealed); return true; }
      }
    }
    if (g.phase === 'end' && now >= g.until) {
      if (!nextTurn(g, ctx)) ctx.finish();
      return true;
    }
    return false;
  },

  view(v) {
    const { g, me } = v;
    room = v.room;
    const drawer = g.order[g.turn];
    const P = (id) => v.byId(id) || { id, name: '???' };
    const isDrawer = drawer === me.id;
    canDraw = isDrawer && g.phase === 'draw';
    const head = h('div', { class: 'quiz-head' },
      h('span', { class: 'pill dark' }, `Tour ${g.turn + 1} / ${g.order.length}`),
      h('span', { class: 'pill' }, avatar(P(drawer), 24), ` ${P(drawer).name} dessine`),
      h('span', { class: 'grow' }),
      g.phase === 'draw' ? timer(v.room, g.deadline, g.time) : g.phase === 'choose' ? timer(v.room, g.deadline, CHOOSE_MS) : null);

    if (g.phase === 'choose') {
      const choices = (unpack(g.choices) || []);
      return h('div', { class: 'draw', 'data-key': `dr-choose-${g.turn}` }, head,
        isDrawer
          ? h('div', { class: 'center-stage' }, h('h2', { class: 'stage-title' }, 'Choisis ton mot'),
            h('div', { class: 'row gap wrap center' }, choices.map((w, i) => btn(w, () => v.act('choose', i), { cls: 'word-choice pop', attrs: { style: `--i:${i}`, 'data-autofocus': i === 0 ? '1' : null } }))))
          : h('div', { class: 'center-stage' }, h('div', { class: 'bob' }, avatar(P(drawer), 110)), h('h2', { class: 'stage-title' }, `${P(drawer).name} choisit un mot…`)));
    }

    const word = isDrawer || g.phase === 'end' ? unpack(g.word) : null;
    const found = me.id in g.guessed;
    const hintRow = h('div', { class: 'hint-row', 'aria-live': 'polite' },
      isDrawer ? h('span', { class: 'hint-label' }, 'Dessine : ', h('b', null, word))
        : g.phase === 'end' ? h('span', { class: 'hint-label' }, "C'était : ", h('b', null, unpack(g.word)))
          : h('span', { class: 'hint-letters', 'aria-label': `Mot de ${g.hint.replace(/[^_\p{L}\d]/gu, '').length} lettres` }, [...g.hint].map((ch, i) => h('span', { class: ch === '_' ? 'blank' : ch === ' ' ? 'space' : 'letter', 'data-key': `h-${i}-${ch}` }, ch === '_' ? '' : ch))));

    const tools = isDrawer && g.phase === 'draw' ? h('div', { class: 'tools' },
      h('div', { class: 'row gap-s wrap' }, PALETTE.map((c) => h('button', {
        class: `swatch ${!tool.eraser && tool.color === c ? 'on' : ''}`, type: 'button', style: { background: c }, 'aria-label': `Couleur ${c}`,
        onClick: () => { tool.color = c; tool.eraser = false; sfx.tick(); v.rerender(); },
      }))),
      h('div', { class: 'row gap-s' },
        SIZES.map((s, i) => h('button', { class: `tool-btn size ${tool.size === i ? 'on' : ''}`, type: 'button', 'aria-label': `Taille ${i + 1}`, onClick: () => { tool.size = i; sfx.tick(); v.rerender(); } }, h('span', { class: 'dot', style: { width: `${6 + i * 6}px`, height: `${6 + i * 6}px` } }))),
        h('button', { class: `tool-btn ${tool.eraser ? 'on' : ''}`, type: 'button', 'aria-label': 'Gomme', onClick: () => { tool.eraser = !tool.eraser; sfx.tick(); v.rerender(); } }, icon(I.eraser)),
        h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Annuler le dernier trait', onClick: () => {
          const mine = [...strokes].reverse().find((s) => s.id.startsWith(me.id.slice(0, 6)));
          if (mine) { strokes = strokes.filter((s) => s !== mine); redraw(); v.room.fx({ t: 'undo', id: mine.id }); sfx.back(); }
        } }, icon(I.undo)),
        h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Tout effacer', onClick: () => { clearAll(); v.room.fx({ t: 'clear' }); sfx.leave(); } }, icon(I.trash)))) : null;

    const guessForm = !isDrawer && !v.tv && g.phase === 'draw'
      ? (found ? h('p', { class: 'found-msg pop' }, icon(I.check), ' Trouvé ! +', String(g.guessed[me.id]))
        : h('form', { class: 'guess-form', onSubmit: (e) => {
          e.preventDefault();
          const inp = e.target.querySelector('input');
          const t = inp.value.trim(); if (!t) return;
          v.act('guess', t); inp.value = '';
        } }, h('input', { id: 'guess-in', placeholder: 'Ta réponse…', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'send', maxlength: '40', 'data-autofocus': '1', 'aria-label': 'Ta réponse' }),
        h('button', { class: 'btn primary', type: 'submit', 'aria-label': 'Envoyer' }, icon(I.send))))
      : null;

    const board = h('div', { class: 'board-col' }, hintRow,
      h('div', { class: `canvas-slot ${canDraw ? 'can-draw' : ''}`, 'data-keep': '1' }),
      tools,
      guessForm,
      g.phase === 'end' ? h('div', { class: 'end-banner pop' }, g.endWhy || `${Object.keys(g.guessed).length} joueur(s) ont trouvé`) : null);

    const side = h('div', { class: 'side-col glass' },
      h('div', { class: 'scores' }, [...v.players].sort((a, b) => (v.s.scores[b.id] || 0) - (v.s.scores[a.id] || 0)).map((p) => h('div', {
        class: `score-row ${p.id in g.guessed ? 'found' : ''} ${p.id === drawer ? 'drawer' : ''}`, 'data-key': `s-${p.id}`,
      }, avatar(p, 32), h('span', { class: 'grow' }, p.name), h('b', null, String(v.s.scores[p.id] || 0)), p.id in g.guessed ? icon(I.check, 'ok-ico') : null))),
      h('div', { class: 'chat', 'aria-live': 'polite' }, g.chat.map((m) => {
        const p = P(m.id);
        if (m.kind === 'ok') return h('div', { class: 'msg ok', 'data-key': `c-${m.k}` }, h('b', null, p.name), ' a trouvé !');
        if (m.kind === 'close') return h('div', { class: 'msg close', 'data-key': `c-${m.k}` }, h('b', null, p.name), ' est tout proche !');
        if (m.kind === 'sys') return h('div', { class: 'msg sys', 'data-key': `c-${m.k}` }, `C'est au tour de ${p.name} de dessiner`);
        return h('div', { class: 'msg', 'data-key': `c-${m.k}` }, h('b', null, `${p.name} `), m.txt);
      })));

    return h('div', { class: `draw ${isDrawer ? 'is-drawer' : ''}`, 'data-key': `dr-play-${g.turn}` }, head, h('div', { class: 'draw-layout' }, board, side));
  },

  splash(v) {
    const g = v.g;
    const name = v.byId(g.order[g.turn])?.name || '???';
    if (g.phase === 'draw') return { key: `draw-${g.turn}`, title: g.order[g.turn] === v.me.id ? 'À toi de dessiner !' : `${name} dessine !`, sub: `Tour ${g.turn + 1} / ${g.order.length}` };
    if (g.phase === 'end') return { key: `end-${g.turn}`, title: 'Fin du tour !', sub: `C'était : ${unpack(g.word)}`, color: '#1E3A2F' };
    return null;
  },

  after(v, root) {
    const g = v.g;
    const slot = root.querySelector('.canvas-slot');
    if (slot && !slot.contains(ensureCanvas())) slot.appendChild(canvas);
    const chat = root.querySelector('.chat');
    if (chat && g.msg !== lastChat) { chat.scrollTop = chat.scrollHeight; }
    const key = `${g.turn}-${g.phase}`;
    if (key !== lastKey) {
      if (g.phase === 'choose') clearAll();
      if (g.phase === 'draw') { sfx.go(); if (g.order[g.turn] === v.me.id) buzz([30, 50, 30]); }
      if (g.phase === 'end') sfx.pop();
      lastKey = key;
    }
    if (g.msg !== lastChat) {
      const last = g.chat[g.chat.length - 1];
      if (last?.kind === 'ok') { if (last.id === v.me.id) { sfx.correct(); buzz([20, 40, 20]); } else sfx.pop(); }
      else if (last?.kind === 'close' && last.id === v.me.id) { sfx.tick(); shake(root.querySelector('.guess-form')); }
      lastChat = g.msg;
    }
  },

  // Quelqu'un arrive ou recharge la page : le dessinateur lui renvoie le dessin.
  onHello(v) {
    const g = v.g;
    if (!g || g.phase !== 'draw' || g.order[g.turn] !== v.me.id || !strokes.length) return;
    const parts = [];
    let cur = [], pts = 0;
    for (const s of strokes) {
      cur.push({ id: s.id, c: s.c, w: s.w, p: s.pts });
      pts += s.pts.length;
      if (pts > 1500) { parts.push(cur); cur = []; pts = 0; }
    }
    if (cur.length) parts.push(cur);
    const sid = Date.now();
    parts.forEach((part, i) => setTimeout(() => v.room.fx({ t: 'sync', sid, i, part }), i * 120));
  },

  onFx(v, f) {
    if (!f || f.from === v.me.id) return;
    ensureCanvas();
    if (f.t === 's') { const s = { id: f.id, c: f.c, w: f.w, pts: f.p }; strokes.push(s); drawStroke(s, 0); }
    else if (f.t === 'a') { const s = strokes.find((x) => x.id === f.id); if (s) { const from = s.pts.length - 1; s.pts.push(...f.p); drawStroke(s, from); } }
    else if (f.t === 'undo') { strokes = strokes.filter((x) => x.id !== f.id); redraw(); }
    else if (f.t === 'clear') clearAll();
    else if (f.t === 'sync') {
      if (f.i === 0) strokes = [];
      for (const x of f.part) if (!strokes.some((s) => s.id === x.id)) strokes.push({ id: x.id, c: x.c, w: x.w, pts: x.p });
      redraw();
    }
  },
};

function mask(word, revealed = []) {
  return [...word].map((ch, i) => (/[\p{L}\d]/u.test(ch) && !revealed.includes(i) ? '_' : ch)).join('');
}

function say(g, m) {
  g.msg = (g.msg || 0) + 1;
  g.chat.push({ k: g.msg, ...m });
  if (g.chat.length > 40) g.chat.shift();
}

function pick(g, ctx, i) {
  const choices = unpack(g.choices) || [];
  const word = choices[Math.max(0, Math.min(choices.length - 1, i))] || 'Kiwi';
  g.word = pack(word);
  g.revealed = [];
  g.hint = mask(word);
  g.phase = 'draw';
  g.deadline = ctx.now + g.time;
}

function endTurn(g, now, why = null) {
  g.phase = 'end'; g.until = now + END_MS; g.endWhy = why;
  if (!g.word) g.word = pack('?');
}

function nextTurn(g, ctx) {
  const bank = unpack(g.bank) || [];
  do { g.turn++; } while (g.turn < g.order.length && !ctx.ids.includes(g.order[g.turn]));
  if (g.turn >= g.order.length) return false;
  g.choices = pack(bank.slice(g.turn * 3, g.turn * 3 + 3).length === 3 ? bank.slice(g.turn * 3, g.turn * 3 + 3) : shuffle(bank).slice(0, 3));
  g.phase = 'choose'; g.deadline = ctx.now + CHOOSE_MS; g.word = null; g.guessed = {}; g.hint = ''; g.revealed = []; g.endWhy = null;
  say(g, { id: g.order[g.turn], kind: 'sys' });
  return true;
}
