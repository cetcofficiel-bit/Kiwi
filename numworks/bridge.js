// Passerelle NumWorks <-> salon Kiwi.
// La calculatrice parle KiwiLink (via un transport : USB, ou simulé pour les tests) ;
// la passerelle la représente dans le salon comme un vrai joueur (Presence Supabase),
// transmet ses actions à l'hôte (événement `act`) et lui renvoie un écran compact.
// Elle n'héberge jamais la partie (canHost: false) et n'envoie à la calculatrice que
// ce qui la concerne (jamais tout le JSON du salon, jamais les secrets des autres).
// js/room.js et les jeux sont chargés à la demande (ils importent Supabase depuis un CDN) :
// la page reste utilisable pour brancher la calculatrice même si le CDN est injoignable.
import {
  KiwiLink, MSG, Payload, ROLE, GAME, ACTION, ERR, ROOM_PHASE, C4_PHASE, rgb565,
  W, TS, IF, UI, STROKE, PALETTE, CANVAS_H, IMAGE_ROWS, viewKey, encodeView, encodeImage, decodeUiAction,
} from './protocol.js';
import { Raster } from './raster.js';

let GAMES = {};
let ADAPTERS = {};
let argText = (a) => String.fromCharCode(...a);
let DRAW_SIZES = [4, 9, 18];
async function loadKiwi() {
  const [{ Room }, games, adapters] = await Promise.all([import('../js/room.js'), import('../js/games/index.js'), import('./adapters.js')]);
  GAMES = games.GAMES;
  ({ ADAPTERS, argText, DRAW_SIZES } = adapters);
  return Room;
}

// Tous les jeux de Kiwi sont jouables sur NumWorks (4 à la suite a son écran dédié,
// les autres passent par les écrans génériques).
export const SUPPORTED_GAMES = ['quiz', 'undercover', 'wolf', 'cards', 'draw', 'pilepoil', 'onde', 'connect4'];
const PHASE = { lobby: ROOM_PHASE.LOBBY, intro: ROOM_PHASE.INTRO, game: ROOM_PHASE.GAME, results: ROOM_PHASE.RESULTS };
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

// Planification immédiate qui n'est pas ralentie quand l'onglet est en arrière-plan
// (contrairement à setTimeout, bridé à 1 s par le navigateur).
const soon = (() => {
  if (typeof MessageChannel === 'undefined') return (fn) => setTimeout(fn, 0);
  const ch = new MessageChannel();
  const q = [];
  ch.port1.onmessage = () => { const fns = q.splice(0); fns.forEach((fn) => fn()); };
  return (fn) => { q.push(fn); if (q.length === 1) ch.port2.postMessage(0); };
})();

export class NumWorksBridge {
  constructor({ profile, log = () => {}, onChange = () => {}, RoomClass = null, keepAliveMs = 3000 } = {}) {
    this.profile = profile; this.log = log; this.onChange = onChange; this.RoomClass = RoomClass; this.keepAliveMs = keepAliveMs;
    this.link = null; this.transport = null; this.room = null;
    this.calc = null;          // infos du HELLO de la calculatrice
    this.last = {};            // derniers contenus envoyés (pour n'envoyer que les changements)
    this.counters = { actions: 0, refused: 0, states: 0, views: 0, images: 0 };
    this.view = null;          // dernier écran générique envoyé
    this.viewVersion = 0;
    this.raster = new Raster();
    this.rasterKey = null;
    this.heal = 0;             // ligne de la toile renvoyée à chaque entretien
    this.strokeN = 0;
    this.actLatency = null;    // délai action calculatrice -> nouvel état reçu (ms)
    this._timer = setInterval(() => this._tick(), 100);
  }

  get me() {
    return { ...this.profile, role: 'player', platform: 'numworks', canHost: false, supports: SUPPORTED_GAMES };
  }
  get calcAlive() { return !!this.link && !!this.link.lastRx && Date.now() - this.link.lastRx < 6000; }

  // ---------- calculatrice ----------
  attach(transport) {
    this.detach();
    this.transport = transport;
    const link = (this.link = new KiwiLink(transport, { role: ROLE.BRIDGE, ackTimeout: 250 }));
    link.on('HELLO', (f) => {
      try { this.calc = Payload.hello.dec(f.payload); } catch { this.calc = { name: '?' }; }
      // les HELLO répétés pendant l'attente arrivent parfois groupés : un seul message au journal
      if (Date.now() - (this._helloLogged || 0) > 3000) this.log(`Calculatrice : ${this.calc.name || 'NumWorks'} (protocole ${this.calc.protocol}, appli v${this.calc.appVersion})`);
      this._helloLogged = Date.now();
      link.send(MSG.HELLO, Payload.hello.enc({ role: ROLE.BRIDGE, appVersion: 2, name: 'Kiwi' }));
      this.pushAll(true);
      this.onChange();
    });
    link.on('RESYNC', () => this.pushAll(true));
    link.on('JOIN_ROOM', (f) => {
      try {
        const { code } = Payload.joinRoom.dec(f.payload);
        if (!/^[A-Z]{4}$/.test(code)) return this._error(ERR.ROOM_NOT_FOUND, 'Code invalide');
        this.log(`La calculatrice demande le salon ${code}`);
        this.join(code);
      } catch { this._error(ERR.FRAME, 'Message illisible'); }
    });
    link.on('LEAVE_ROOM', () => { this.log('La calculatrice quitte le salon'); this.leave(); });
    link.on('PLAYER_ACTION', (f) => this._action(f));
    link.on('rtt', () => this.onChange());
    link.on('lost', ({ type }) => this.log(`Message ${type} non acquitté par la calculatrice`));
    link.on('versionMismatch', (v) => this.log(`Version KiwiLink ${v} non gérée`));
    transport.onClose?.((why) => { this.log(`Liaison fermée (${why || '—'})`); this.link = null; this.onChange(); });
    // le transport USB tourne en continu : on s'y accroche pour l'entretien du lien
    transport.onTick?.(() => this._tick());
    this.onChange();
  }

  detach() {
    if (this.transport) { try { this.transport.close?.(); } catch { /* déjà fermé */ } }
    this.transport = null; this.link = null; this.calc = null; this.last = {}; this.view = null;
  }

  _error(code, message) { this.link?.send(MSG.ERROR, Payload.error.enc({ code, message })); }
  _refuse(message) { this.counters.refused++; this._error(ERR.REFUSED, message); }

  _action(f) {
    let a;
    try { a = Payload.action.dec(f.payload); } catch { return this._error(ERR.FRAME, 'Action illisible'); }
    const s = this.room?.state;
    if (!s) return this._error(ERR.NOT_IN_ROOM, 'Pas dans un salon');
    this._actAt = performance.now();
    if (a.game === GAME.CONNECT4 && a.action === ACTION.C4_DROP) {
      const g = s.g;
      const col = a.args[0];
      // vérifications rapides pour répondre tout de suite ; l'hôte Kiwi reste seul juge du coup
      if (s.game !== 'connect4' || s.phase !== 'game' || !g) return this._refuse('Pas de partie en cours');
      if (g.phase !== 'play' || g.p[g.turn] !== this.profile.id) return this._refuse("Ce n'est pas ton tour");
      if (!(col >= 0 && col < 7)) return this._refuse('Colonne invalide');
      this.counters.actions++;
      this.room.act('drop', col);
      this.log(`Coup de la calculatrice : colonne ${col + 1}`);
      return undefined;
    }
    if (a.game === GAME.GENERIC) {
      const ui = decodeUiAction(a);
      const v = this.view;
      if (!v || ui.key !== v.key16) return this._refuse('Trop tard : l’écran a changé');
      if (ui.type === UI.STROKE) return this._stroke(ui);
      const ad = ADAPTERS[s.game];
      if (!ad || s.phase !== 'game' || !s.g) return this._refuse('Pas de partie en cours');
      ui.value = v.values[ui.id]?.[ui.args[0]];
      if (ui.type === UI.TEXT) ui.text = argText(ui.args);
      this.counters.actions++;
      let err = null;
      try { err = ad.act(this._ctx(), ui); } catch (e) { err = 'Action impossible'; console.error(e); }
      if (err) return this._refuse(err);
      return undefined;
    }
    return this._error(ERR.UNSUPPORTED_GAME, 'Action inconnue');
  }

  // ---------- Gribouille : traits dessinés sur la calculatrice ----------
  _stroke(ui) {
    const s = this.room.state;
    const g = s.g;
    if (s.game !== 'draw' || s.phase !== 'game' || g?.phase !== 'draw' || g.order[g.turn] !== this.profile.id) return this._refuse('Ce n’est pas à toi de dessiner');
    const [op, color, size, ...xy] = ui.args;
    const pts = [];
    for (let i = 0; i + 1 < xy.length; i += 2) pts.push([+((xy[i] + 0.5) / 100).toFixed(4), +((xy[i + 1] + 0.5) / CANVAS_H).toFixed(4)]);
    const fx = (f) => { this.room.fx(f); this.raster.fx(f); };
    if (op === STROKE.START) {
      const eraser = color === 0;
      const w = DRAW_SIZES[Math.min(2, size)] * (eraser ? 2.2 : 1);
      this.curStroke = `${this.profile.id.slice(0, 6)}-n${++this.strokeN}`;
      fx({ t: 's', id: this.curStroke, c: eraser ? '#FFFFFF' : PALETTE[color] || PALETTE[1], w: +w.toFixed(1), p: pts.length ? pts : [[0.5, 0.5]] });
    } else if (op === STROKE.ADD && this.curStroke && pts.length) fx({ t: 'a', id: this.curStroke, p: pts });
    else if (op === STROKE.END) this.curStroke = null;
    else if (op === STROKE.UNDO) {
      const mine = [...this.raster.strokes].reverse().find((x) => x.id.startsWith(this.profile.id.slice(0, 6)));
      if (mine) fx({ t: 'undo', id: mine.id });
      this._sendImage(true);
    } else if (op === STROKE.CLEAR) { fx({ t: 'clear' }); this._sendImage(true); }
    return undefined;
  }

  _onFx(f) {
    const s = this.room?.state;
    if (s?.game !== 'draw' || f.from === this.profile.id) return;
    this.raster.fx(f);
    this._imageSoon();
  }

  // Quelqu'un arrive : si la calculatrice dessine, elle lui renvoie le dessin (comme draw.js)
  _onHello() {
    const s = this.room?.state;
    const g = s?.g;
    if (s?.game !== 'draw' || g?.phase !== 'draw' || g.order[g.turn] !== this.profile.id || !this.raster.strokes.length) return;
    const parts = [];
    let cur = [], n = 0;
    for (const x of this.raster.strokes) { cur.push({ id: x.id, c: x.c, w: x.w, p: x.pts }); n += x.pts.length; if (n > 1500) { parts.push(cur); cur = []; n = 0; } }
    if (cur.length) parts.push(cur);
    const sid = Date.now();
    parts.forEach((part, i) => setTimeout(() => this.room?.fx({ t: 'sync', sid, i, part }), i * 120));
  }

  _imageSoon() {
    if (this._imgPending) return;
    this._imgPending = true;
    const wait = Math.max(0, 50 - (performance.now() - (this._imgAt || 0)));
    const run = () => { this._imgPending = false; this._sendImage(false); };
    if (wait < 5) soon(run); else setTimeout(run, wait);
  }

  // Lignes modifiées de la toile -> calculatrice (par paquets de 9 lignes)
  _sendImage(force) {
    const v = this.view;
    if (!this.link || !v?.canvas) return;
    this._imgAt = performance.now();
    const d = this.raster.dirty;
    if (force) d.fill(1);
    for (let y = 0; y < CANVAS_H;) {
      if (!d[y]) { y++; continue; }
      let n = 1;
      while (y + n < CANVAS_H && n < IMAGE_ROWS && d[y + n]) n++;
      this.link.send(MSG.IMAGE, encodeImage({ id: 2, key: v.key16, y0: y, rows: n, pixels: this.raster.px }));
      this.counters.images++;
      for (let k = 0; k < n; k++) d[y + k] = 0;
      y += n;
    }
  }

  // ---------- salon ----------
  async join(code) {
    code = String(code).toUpperCase();
    if (this.room?.code === code) { this.pushAll(true); return; }
    this.leave();
    if (!this.RoomClass) {
      try { this.RoomClass = await loadKiwi(); } catch (e) {
        this.log(`Impossible de charger Kiwi (connexion Internet ?) : ${e.message || e}`);
        this._error(ERR.NOT_IN_ROOM, 'Pas de connexion Internet');
        return;
      }
    } else if (!Object.keys(ADAPTERS).length) { try { await loadKiwi(); } catch { /* jeux génériques indisponibles */ } }
    if (this.room) this.leave();
    const room = (this.room = new this.RoomClass(code, this.me));
    room.on('state', () => this._schedule()).on('players', () => this._schedule()).on('status', () => this._schedule())
      .on('fx', (f) => this._onFx(f)).on('hello', () => this._onHello());
    room.connect('connect4');
    this.log(`Connexion au salon ${code}…`);
    this.pushAll(true);
    this.onChange();
  }

  leave() {
    if (!this.room) return;
    this.room.leave();
    this.room = null;
    this.pushAll(true);
    this.onChange();
  }

  _schedule() {
    if (this._pending) return;
    this._pending = true;
    soon(() => {
      this._pending = false;
      if (this._actAt) { this.actLatency = Math.round(performance.now() - this._actAt); this._actAt = 0; }
      this.pushAll(false);
      this.onChange();
    });
  }

  _tick() {
    const now = Date.now();
    if (now - (this._lastTick || 0) < 40) return;
    this._lastTick = now;
    this.link?.tick();
    if (this.link && now - (this._lastPing || 0) > 2000) { this._lastPing = now; this.link.ping(); }
    // renvoi périodique des états (ils ne sont pas acquittés)
    if (this.link && now - (this._lastPush || 0) > this.keepAliveMs) {
      this.pushAll(true);
      // la toile se « soigne » quelques lignes à la fois
      if (this.view?.canvas && !this.view.drawer) { for (let k = 0; k < IMAGE_ROWS; k++) this.raster.dirty[(this.heal + k) % CANVAS_H] = 1; this.heal = (this.heal + IMAGE_ROWS) % CANVAS_H; this._imageSoon(); }
    }
  }

  // ---------- contexte des adaptateurs ----------
  _ctx() {
    const r = this.room;
    const s = r.state;
    const P = (id) => r.byId(id) || { id, name: '???', color: '#888888' };
    return { room: r, s, g: s.g, me: this.profile.id, P, name: (id) => (id ? P(id).name || '???' : '—') };
  }

  // ---------- état compact pour la calculatrice ----------
  roomStatePayload() {
    const r = this.room;
    if (!r) return Payload.roomState.enc({ code: '', phase: ROOM_PHASE.NONE, message: 'Pas de salon' });
    const s = r.state;
    if (!s) {
      const msg = r.status === 'offline' ? 'Connexion perdue...' : r.players.some((p) => p.canHost !== false) ? 'Connexion au salon...' : 'En attente d’un joueur sur PC ou téléphone';
      return Payload.roomState.enc({ code: r.code, phase: ROOM_PHASE.LOBBY, players: r.players.length, message: msg });
    }
    const gm = GAMES[s.game];
    const game = s.game === 'connect4' ? GAME.CONNECT4 : ADAPTERS[s.game] ? GAME.GENERIC : GAME.NONE;
    const lead = r.byId(r.salon ? r.vipId : r.hostId);
    let message = '';
    if (s.phase === 'lobby') message = game ? `${lead?.name || "L'hôte"} va lancer la partie` : `${gm?.name || 'Ce jeu'} : chargement…`;
    else if (s.phase === 'intro') message = 'Ça commence !';
    else if (s.phase === 'results') {
      const w = s.results?.winners?.[0] || s.results?.ranking?.[0]?.id;
      message = s.results?.title || (w ? `${r.byId(w)?.name || '?'} gagne !` : 'Partie terminée');
    }
    return Payload.roomState.enc({ code: r.code, phase: PHASE[s.phase] || ROOM_PHASE.LOBBY, game, gameName: gm?.name || '', players: r.players.length, inGame: s.phase === 'game' && !!game, message });
  }

  playerListPayload() {
    const r = this.room;
    if (!r) return Payload.playerList.enc([]);
    const lead = r.salon ? r.vipId : r.hostId;
    return Payload.playerList.enc(r.players.map((p) => ({
      name: p.name, color565: rgb565(p.color),
      flags: (p.id === this.profile.id ? 1 : 0) | (p.id === lead ? 2 : 0) | (p.platform === 'numworks' ? 4 : 0) | (p.away ? 8 : 0),
    })));
  }

  gameStatePayload() {
    const r = this.room;
    const s = r?.state;
    if (!s || s.phase !== 'game' || s.game !== 'connect4' || !s.g) return null;
    const g = s.g;
    const idx = g.p.indexOf(this.profile.id);
    return Payload.connect4.enc({
      version: s.v,
      phase: g.phase === 'over' ? C4_PHASE.ROUND_OVER : g.phase === 'done' ? C4_PHASE.FINISHED : C4_PHASE.PLAY,
      me: idx >= 0 ? idx : null,
      turn: g.turn, round: (g.game || 0) + 1, need: g.need,
      wins: [g.wins[g.p[0]] || 0, g.wins[g.p[1]] || 0],
      winner: g.winner ?? null,
      seconds: g.phase === 'play' && g.deadline ? Math.max(0, r.remaining(g.deadline) / 1000) : null,
      board: g.b, line: g.line || [],
      names: [r.byId(g.p[0])?.name || '?', r.byId(g.p[1])?.name || '?'],
    });
  }

  // Écran générique du moment (ou null : la calculatrice affiche son écran de salon / 4 à la suite)
  genericView() {
    const r = this.room;
    const s = r?.state;
    if (!s) return null;
    const gm = GAMES[s.game];
    const accent = gm?.color || '#5CB83F';
    const c = () => this._ctx();
    let v = null;
    if (s.phase === 'intro') {
      v = { key: `intro-${s.matchId}`, title: gm?.name || 'Kiwi', sub: 'La partie va commencer', deadline: s.introUntil, total: 3600,
        widgets: [{ k: W.TEXT, style: TS.TITLE, text: gm?.name || 'Kiwi' }, { k: W.TEXT, style: TS.NORMAL, text: gm?.desc || '' }, { k: W.TEXT, style: TS.MUTED, text: 'Prépare-toi…' }] };
    } else if (s.phase === 'game' && s.g && ADAPTERS[s.game]) {
      try { v = ADAPTERS[s.game].view(c()); } catch (e) { console.error(e); v = { key: 'err', widgets: [{ k: W.TEXT, style: TS.BAD, text: 'Écran indisponible pour ce moment du jeu' }] }; }
      v.title = v.title || gm?.name;
    } else if (s.phase === 'results' && s.results) {
      const ctx = c();
      const res = s.results;
      const win = (res.winners || []).includes(this.profile.id);
      v = { key: `results-${s.matchId}`, title: 'Résultats', sub: gm?.name || '',
        widgets: [{ k: W.TEXT, style: win ? TS.GOOD : TS.LARGE, text: res.title || (win ? 'Tu as gagné !' : 'Partie terminée') },
          s.g?.endSub ? { k: W.TEXT, style: TS.MUTED, text: s.g.endSub } : null,
          { k: W.ROWS, items: (res.ranking || []).slice(0, 10).map((x, i) => ({ label: `${i + 1}. ${ctx.name(x.id)}`, color: ctx.P(x.id).color, right: `${x.score} pts${res.champGain?.[x.id] ? ` · +${res.champGain[x.id]}` : ''}`, flags: (x.id === this.profile.id ? IF.ME | IF.BOLD : 0) | ((res.winners || []).includes(x.id) ? IF.GOOD : 0) })) },
          { k: W.TEXT, style: TS.MUTED, text: "L'hôte relance quand il veut" }] };
    }
    if (!v) return null;
    v.accent = v.accent || accent;
    v.widgets = (v.widgets || []).filter(Boolean);
    return v;
  }

  _viewPayload(force) {
    let v = null;
    try { v = this.genericView(); } catch (e) { console.error(e); }
    if (!v) { this.view = null; return null; }
    const key16 = viewKey(v.key);
    const r = this.room;
    const seconds = v.deadline ? Math.max(0, r.remaining(v.deadline) / 1000) : null;
    // empreinte sans le compte à rebours (la calculatrice décompte elle-même)
    const sig = JSON.stringify([v.key, v.title, v.sub, v.accent, v.deadline, v.total, v.widgets]);
    const changedKey = this.view?.key16 !== key16;
    if (!force && !changedKey && this.view?.sig === sig) return null;
    const values = {};
    for (const w of v.widgets) if (w.items) values[w.id] = w.items.map((it) => it.value);
    // Gribouille : la toile repart de zéro au début de chaque tour (choix du mot)
    if (s_isChoose(v.key) && this.rasterKey !== v.key) { this.raster.clear(); this.rasterKey = v.key; }
    if (v.canvas && this.rasterKey !== v.key) { this.rasterKey = v.key; this.raster.dirty.fill(1); }
    const g = this.room.state?.g;
    const drawer = !!v.canvas && g?.order?.[g.turn] === this.profile.id;
    this.view = { key16, key: v.key, sig, values, canvas: !!v.canvas, drawer };
    this.viewVersion = (this.viewVersion + 1) & 0xffff;
    return encodeView({ ...v, key: key16, version: this.viewVersion, seconds, total: v.total != null ? v.total / 1000 : null });
  }

  pushAll(force) {
    if (!this.link) return;
    this._lastPush = Date.now();
    const send = (key, type, payload) => {
      if (!payload) return;
      const h = hex(payload);
      if (!force && this.last[key] === h) return;
      this.last[key] = h;
      this.link.send(type, payload);
      this.counters.states++;
    };
    send('room', MSG.ROOM_STATE, this.roomStatePayload());
    send('players', MSG.PLAYER_LIST, this.playerListPayload());
    send('game', MSG.GAME_STATE, this.gameStatePayload());
    const hadCanvas = this.view?.canvas, prevKey = this.view?.key16;
    const vp = this._viewPayload(force);
    if (vp) {
      this.link.send(MSG.VIEW, vp);
      this.counters.views++;
      // nouvelle toile affichée : on l'envoie en entier (sauf au dessinateur, qui l'a déjà)
      if (this.view?.canvas && (!hadCanvas || prevKey !== this.view.key16)) this._sendImage(true);
    }
  }

  destroy() { clearInterval(this._timer); this.leave(); this.detach(); }
}

// Gribouille : la toile repart de zéro quand un nouveau tour commence (choix du mot)
function s_isChoose(key) { return /^draw-\d+-choose$/.test(key); }
