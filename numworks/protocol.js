// KiwiLink : protocole binaire léger entre une NumWorks et sa passerelle (PC/téléphone).
// Indépendant du transport : on lui donne des octets, il rend des messages.
//
// Trame (petit-boutiste / little-endian) :
//   0  'K' 'L'           signature (2 octets)
//   2  version            1 octet  (KL_VERSION)
//   3  type               1 octet  (MSG.*)
//   4  séquence           2 octets
//   6  longueur données   2 octets (<= KL_MAX_PAYLOAD)
//   8  données            variable
//   8+n CRC16             2 octets (CRC-16/CCITT-FALSE sur les octets 0 .. 8+n-1)
//
// Le même format est implémenté en C++ dans native/protocol.cpp ; les tests
// croisés (tests/) vérifient que les deux côtés produisent les mêmes octets.

export const KL_MAGIC0 = 0x4b; // 'K'
export const KL_MAGIC1 = 0x4c; // 'L'
export const KL_VERSION = 1;
export const KL_HEADER = 8;
export const KL_MAX_PAYLOAD = 480;
export const KL_MAX_FRAME = KL_HEADER + KL_MAX_PAYLOAD + 2;

export const MSG = {
  HELLO: 0x01, JOIN_ROOM: 0x02, LEAVE_ROOM: 0x03, ROOM_STATE: 0x04, PLAYER_ACTION: 0x05,
  PLAYER_LIST: 0x06, ACK: 0x07, ERROR: 0x08, PING: 0x09, PONG: 0x0a, GAME_STATE: 0x0b, RESYNC: 0x0c,
  VIEW: 0x0d, IMAGE: 0x0e,
};
export const MSG_NAME = Object.fromEntries(Object.entries(MSG).map(([k, v]) => [v, k]));

// Messages qui doivent être acquittés (et renvoyés s'ils se perdent).
// Les états (ROOM_STATE, GAME_STATE, PLAYER_LIST) portent leur propre version : le plus récent gagne.
export const RELIABLE = new Set([MSG.JOIN_ROOM, MSG.LEAVE_ROOM, MSG.PLAYER_ACTION, MSG.RESYNC]);

export const ERR = { VERSION: 1, FRAME: 2, UNKNOWN_TYPE: 3, NOT_IN_ROOM: 4, REFUSED: 5, UNSUPPORTED_GAME: 6, ROOM_NOT_FOUND: 7 };
export const ROLE = { CALCULATOR: 1, BRIDGE: 2 };
export const GAME = { NONE: 0, CONNECT4: 1, GENERIC: 0x20 };
export const ACTION = { C4_DROP: 1 };
export const ROOM_PHASE = { NONE: 0, LOBBY: 1, INTRO: 2, GAME: 3, RESULTS: 4 };
export const C4_PHASE = { PLAY: 2, ROUND_OVER: 3, FINISHED: 4 };

// ---------- écrans génériques (VIEW) ----------
// La passerelle décrit l'écran du joueur avec quelques éléments simples ; l'appli
// les dessine et renvoie des actions génériques. Chaque jeu Kiwi a son adaptateur
// (adapters.js) : la calculatrice n'a pas besoin de connaître les règles.
export const W = { TEXT: 1, CHOICES: 2, INPUT: 3, SLIDER: 4, BUTTON: 5, HAND: 6, CARD: 7, ROWS: 8, CANVAS: 9 };
// drapeaux communs : interactif, numéroté (touches 1 à 9) / principal, en grille 2 x 2, déjà envoyé
export const WF = { ACTIVE: 1, NUMBERED: 2, GRID: 4, DONE: 8 };
// styles de TEXT
export const TS = { NORMAL: 0, LARGE: 1, MUTED: 2, CARD: 3, TITLE: 4, GOOD: 5, BAD: 6, SECRET: 7 };
// drapeaux d'une ligne (CHOICES / ROWS) : désactivée, bonne, mauvaise, moi, en gras
export const IF = { DISABLED: 1, GOOD: 2, BAD: 4, ME: 8, BOLD: 16 };
// actions génériques de la calculatrice (PLAYER_ACTION, jeu GENERIC)
export const UI = { CHOOSE: 1, TEXT: 2, SLIDE: 3, PRESS: 4, CARD: 5, STROKE: 6 };
export const STROKE = { START: 0, ADD: 1, END: 2, UNDO: 3, CLEAR: 4 };
// Carte Folle : couleurs et symboles transmis tels quels (un octet chacun)
export const CARD_COLORS = 'rygbw';
// toile de dessin (Gribouille) : 100 x 75 pixels, 4 bits par pixel, palette fixe
export const CANVAS_W = 100, CANVAS_H = 75;
export const PALETTE = ['#FFFFFF', '#1E3A2F', '#F0466A', '#FF8A3D', '#FFC23D', '#5CB83F', '#4C8DFF', '#A78BFA', '#8B5A2B'];

// Empreinte 16 bits d'une clé d'écran (FNV-1a) : quand elle change, la calculatrice
// remet à zéro la sélection et la saisie.
export function viewKey(str) {
  let h = 0x811c9dc5;
  for (const ch of te.encode(String(str))) { h ^= ch; h = Math.imul(h, 0x01000193) >>> 0; }
  return ((h >>> 16) ^ h) & 0xffff || 1;
}

// ---------- CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) ----------
const CRC_TABLE = (() => {
  const t = new Uint16Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i << 8;
    for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff;
    t[i] = c;
  }
  return t;
})();

export function crc16(bytes, start = 0, end = bytes.length) {
  let crc = 0xffff;
  for (let i = start; i < end; i++) crc = ((crc << 8) & 0xffff) ^ CRC_TABLE[((crc >> 8) ^ bytes[i]) & 0xff];
  return crc;
}

// ---------- trames ----------
export function encodeFrame(type, seq, payload = new Uint8Array(0)) {
  if (payload.length > KL_MAX_PAYLOAD) throw new RangeError(`KiwiLink : données trop longues (${payload.length} > ${KL_MAX_PAYLOAD})`);
  const out = new Uint8Array(KL_HEADER + payload.length + 2);
  out[0] = KL_MAGIC0; out[1] = KL_MAGIC1; out[2] = KL_VERSION; out[3] = type & 0xff;
  out[4] = seq & 0xff; out[5] = (seq >> 8) & 0xff;
  out[6] = payload.length & 0xff; out[7] = (payload.length >> 8) & 0xff;
  out.set(payload, KL_HEADER);
  const c = crc16(out, 0, KL_HEADER + payload.length);
  out[KL_HEADER + payload.length] = c & 0xff;
  out[KL_HEADER + payload.length + 1] = c >> 8;
  return out;
}

// Décodeur de flux : accepte des morceaux de taille quelconque, retrouve le
// début des trames après un octet corrompu, ignore les trames dont le CRC est faux.
export class FrameDecoder {
  constructor() { this.buf = new Uint8Array(KL_MAX_FRAME * 2); this.len = 0; this.stats = { frames: 0, badCrc: 0, dropped: 0, badVersion: 0, tooLong: 0 }; }

  push(chunk) {
    const frames = [];
    for (let off = 0; off < chunk.length;) {
      const n = Math.min(chunk.length - off, this.buf.length - this.len);
      this.buf.set(chunk.subarray(off, off + n), this.len);
      this.len += n; off += n;
      this._drain(frames);
    }
    return frames;
  }

  _shift(k) { this.buf.copyWithin(0, k, this.len); this.len -= k; }

  _drain(frames) {
    for (;;) {
      // se caler sur la signature
      let i = 0;
      while (i < this.len && !(this.buf[i] === KL_MAGIC0 && (i + 1 >= this.len || this.buf[i + 1] === KL_MAGIC1))) i++;
      if (i) { this.stats.dropped += i; this._shift(i); }
      if (this.len < KL_HEADER) return;
      const plen = this.buf[6] | (this.buf[7] << 8);
      if (plen > KL_MAX_PAYLOAD) { this.stats.tooLong++; this.stats.dropped++; this._shift(1); continue; }
      const total = KL_HEADER + plen + 2;
      if (this.len < total) return;
      const got = this.buf[KL_HEADER + plen] | (this.buf[KL_HEADER + plen + 1] << 8);
      if (crc16(this.buf, 0, KL_HEADER + plen) !== got) { this.stats.badCrc++; this.stats.dropped++; this._shift(1); continue; }
      const version = this.buf[2];
      const frame = { version, type: this.buf[3], seq: this.buf[4] | (this.buf[5] << 8), payload: this.buf.slice(KL_HEADER, KL_HEADER + plen) };
      if (version !== KL_VERSION) this.stats.badVersion++;
      this.stats.frames++;
      frames.push(frame);
      this._shift(total);
    }
  }
}

// ---------- lecture / écriture des données ----------
const te = new TextEncoder();
const td = new TextDecoder();

export class Writer {
  constructor(max = KL_MAX_PAYLOAD) { this.b = new Uint8Array(max); this.n = 0; }
  u8(v) { this._room(1); this.b[this.n++] = v & 0xff; return this; }
  u16(v) { this._room(2); this.b[this.n++] = v & 0xff; this.b[this.n++] = (v >> 8) & 0xff; return this; }
  u32(v) { this._room(4); for (let k = 0; k < 4; k++) this.b[this.n++] = (v >>> (8 * k)) & 0xff; return this; }
  bytes(a) { this._room(a.length); this.b.set(a, this.n); this.n += a.length; return this; }
  // chaîne UTF-8 préfixée par sa longueur (1 octet), coupée proprement à `max` octets
  str(s, max = 24) { const a = utf8Cut(String(s ?? ''), max); this.u8(a.length); return this.bytes(a); }
  ascii(s, n) { const a = new Uint8Array(n); for (let k = 0; k < n; k++) a[k] = (String(s).charCodeAt(k) || 0x20) & 0x7f; return this.bytes(a); }
  done() { return this.b.slice(0, this.n); }
  _room(k) { if (this.n + k > this.b.length) throw new RangeError('KiwiLink : message trop long'); }
}

export class Reader {
  constructor(b) { this.b = b; this.n = 0; }
  get left() { return this.b.length - this.n; }
  u8() { this._need(1); return this.b[this.n++]; }
  u16() { this._need(2); const v = this.b[this.n] | (this.b[this.n + 1] << 8); this.n += 2; return v; }
  u32() { this._need(4); let v = 0; for (let k = 3; k >= 0; k--) v = (v * 256) + this.b[this.n + k]; this.n += 4; return v; }
  bytes(k) { this._need(k); const a = this.b.slice(this.n, this.n + k); this.n += k; return a; }
  str() { return td.decode(this.bytes(this.u8())); }
  ascii(k) { return String.fromCharCode(...this.bytes(k)).trim(); }
  _need(k) { if (this.n + k > this.b.length) throw new RangeError('KiwiLink : données tronquées'); }
}

export function utf8Cut(s, max) {
  let a = te.encode(s);
  if (a.length <= max) return a;
  let end = max;
  while (end > 0 && (a[end] & 0xc0) === 0x80) end--; // ne pas couper un caractère en deux
  return a.slice(0, end);
}

// ---------- contenu des messages ----------
export const Payload = {
  hello: { enc: ({ role, appVersion = 1, maxPayload = KL_MAX_PAYLOAD, name = '' }) => new Writer().u8(KL_VERSION).u8(role).u16(appVersion).u16(maxPayload).str(name, 24).done(),
    dec: (b) => { const r = new Reader(b); return { protocol: r.u8(), role: r.u8(), appVersion: r.u16(), maxPayload: r.u16(), name: r.str() }; } },

  joinRoom: { enc: ({ code, name = '' }) => new Writer().ascii(String(code).toUpperCase(), 4).str(name, 16).done(),
    dec: (b) => { const r = new Reader(b); return { code: r.ascii(4), name: r.left ? r.str() : '' }; } },

  ack: { enc: ({ seq, type }) => new Writer().u16(seq).u8(type).done(),
    dec: (b) => { const r = new Reader(b); return { seq: r.u16(), type: r.u8() }; } },

  error: { enc: ({ code, message = '' }) => new Writer().u8(code).str(message, 60).done(),
    dec: (b) => { const r = new Reader(b); return { code: r.u8(), message: r.left ? r.str() : '' }; } },

  ping: { enc: ({ time, nonce = 0 }) => new Writer().u32(time >>> 0).u16(nonce).done(),
    dec: (b) => { const r = new Reader(b); return { time: r.u32(), nonce: r.u16() }; } },

  // ROOM_STATE : où en est le salon, et un message court à afficher sur la calculatrice
  roomState: { enc: ({ code = '', phase = ROOM_PHASE.NONE, game = GAME.NONE, gameName = '', players = 0, inGame = false, message = '' }) =>
    new Writer().ascii(code, 4).u8(phase).u8(game).str(gameName, 20).u8(players).u8(inGame ? 1 : 0).str(message, 40).done(),
  dec: (b) => { const r = new Reader(b); return { code: r.ascii(4), phase: r.u8(), game: r.u8(), gameName: r.str(), players: r.u8(), inGame: !!r.u8(), message: r.str() }; } },

  // PLAYER_LIST : drapeaux bit0 = moi, bit1 = meneur, bit2 = NumWorks, bit3 = absent
  playerList: { enc: (list) => { const w = new Writer().u8(Math.min(list.length, 10)); for (const p of list.slice(0, 10)) w.u8(p.flags || 0).u16(p.color565 || 0).str(p.name, 16); return w.done(); },
    dec: (b) => { const r = new Reader(b); const n = r.u8(); return Array.from({ length: n }, () => ({ flags: r.u8(), color565: r.u16(), name: r.str() })); } },

  action: { enc: ({ game, action, args = [] }) => new Writer().u8(game).u8(action).u8(args.length).bytes(Uint8Array.from(args)).done(),
    dec: (b) => { const r = new Reader(b); const game = r.u8(), action = r.u8(); return { game, action, args: [...r.bytes(r.u8())] }; } },

  // GAME_STATE du 4 à la suite : 42 cases sur 2 bits (11 octets), ligne gagnante sur 42 bits (6 octets)
  connect4: {
    enc: (s) => {
      const w = new Writer().u8(GAME.CONNECT4).u16(s.version & 0xffff).u8(s.phase).u8(s.me ?? 0xff).u8(s.turn).u8(s.round).u8(s.need)
        .u8(s.wins[0]).u8(s.wins[1]).u8(s.winner ?? 0xff).u16(s.seconds == null ? 0xffff : Math.max(0, Math.min(0xfffe, Math.round(s.seconds))));
      w.bytes(packBoard(s.board)).bytes(packMask(s.line || []));
      return w.str(s.names[0], 16).str(s.names[1], 16).done();
    },
    dec: (b) => {
      const r = new Reader(b);
      const s = { game: r.u8(), version: r.u16(), phase: r.u8(), me: r.u8(), turn: r.u8(), round: r.u8(), need: r.u8(), wins: [r.u8(), r.u8()], winner: r.u8(), seconds: r.u16() };
      if (s.me === 0xff) s.me = null;
      if (s.winner === 0xff) s.winner = null;
      if (s.seconds === 0xffff) s.seconds = null;
      s.board = unpackBoard(r.bytes(11));
      s.line = unpackMask(r.bytes(6));
      s.names = [r.str(), r.str()];
      return s;
    },
  },
};

export function packBoard(board) {
  const out = new Uint8Array(11);
  for (let i = 0; i < 42; i++) out[i >> 2] |= (board[i] & 3) << ((i & 3) * 2);
  return out;
}
export function unpackBoard(bytes) { return Array.from({ length: 42 }, (_, i) => (bytes[i >> 2] >> ((i & 3) * 2)) & 3); }
export function packMask(cells) { const out = new Uint8Array(6); for (const i of cells) if (i >= 0 && i < 42) out[i >> 3] |= 1 << (i & 7); return out; }
export function unpackMask(bytes) { const out = []; for (let i = 0; i < 42; i++) if (bytes[i >> 3] & (1 << (i & 7))) out.push(i); return out; }

// Couleur CSS #RRGGBB -> RGB565 (format de l'écran NumWorks)
export function rgb565(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return 0;
  const v = parseInt(m[1], 16);
  return (((v >> 19) & 0x1f) << 11) | (((v >> 10) & 0x3f) << 5) | ((v >> 3) & 0x1f);
}

// ---------- VIEW : encodage avec budget ----------
// Le message doit tenir dans KL_MAX_PAYLOAD : si besoin on raccourcit les textes, puis
// on retire les éléments non interactifs en partant de la fin.
function encWidget(w, x, lim) {
  x.u8(w.k).u8(w.id || 0).u8(w.flags || 0);
  const t = (s, m) => x.str(s, Math.max(4, Math.min(m, lim)));
  switch (w.k) {
    case W.TEXT: x.u8(w.style || 0).u16(w.color ? rgb565(w.color) : 0); t(w.text, 200); break;
    case W.CHOICES: case W.ROWS: {
      const items = (w.items || []).slice(0, w.k === W.ROWS ? 10 : 12);
      if (w.k === W.CHOICES) x.u8(w.selected ?? 0xff);
      x.u8(items.length);
      for (const it of items) { x.u16(it.color ? rgb565(it.color) : 0).u8(it.flags || 0); t(it.label, 30); t(it.right || '', 12); }
      break;
    }
    case W.INPUT: x.u8(w.mode || 0).u8(w.maxLen || 24); t(w.placeholder || '', 30); t(w.unit || '', 12); break;
    case W.SLIDER: {
      x.u8(Math.round(w.value ?? 50)).u8(w.target == null ? 0xff : Math.round(w.target)); t(w.left, 20); t(w.right, 20);
      const marks = (w.marks || []).slice(0, 10);
      x.u8(marks.length);
      for (const m of marks) x.u8(Math.round(m.v)).u16(rgb565(m.color));
      break;
    }
    case W.BUTTON: t(w.label, 24); break;
    case W.HAND: {
      const cards = (w.cards || []).slice(0, 40);
      x.u8(cards.length);
      for (const c of cards) x.u8(CARD_COLORS.indexOf(c.c)).u8(c.v.charCodeAt(0)).u8(c.ok ? 1 : 0).u8(c.i);
      break;
    }
    case W.CARD: x.u8(CARD_COLORS.indexOf(w.card.c)).u8(w.card.v.charCodeAt(0)).u8(CARD_COLORS.indexOf(w.color)).u8(w.dir < 0 ? 1 : 0).u8(Math.min(255, w.deck || 0)); t(w.info || '', 30); break;
    case W.CANVAS: x.u8(CANVAS_W).u8(CANVAS_H); break;
    default: throw new Error(`élément inconnu ${w.k}`);
  }
}

export function encodeView(v) {
  let widgets = [...(v.widgets || [])].filter(Boolean);
  for (let lim = 200; ; lim = Math.max(8, lim >> 1)) {
    try {
      const x = new Writer();
      x.u16(v.key & 0xffff).u16(v.version & 0xffff).u16(v.accent ? rgb565(v.accent) : 0);
      x.str(v.title || '', 22).str(v.sub || '', Math.min(48, Math.max(12, lim)));
      x.u16(v.seconds == null ? 0xffff : Math.max(0, Math.min(0xfffe, Math.round(v.seconds))));
      x.u16(v.total == null ? 0xffff : Math.max(1, Math.min(0xfffe, Math.round(v.total))));
      x.u8(Math.min(widgets.length, 16));
      for (const w of widgets.slice(0, 16)) encWidget(w, x, lim);
      return x.done();
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      if (lim <= 8) {
        const i = widgets.map((w) => !(w.flags & WF.ACTIVE)).lastIndexOf(true);
        if (i < 0) throw e;
        widgets = widgets.filter((_, k) => k !== i);
      }
    }
  }
}

export function decodeView(b) {
  const r = new Reader(b);
  const v = { key: r.u16(), version: r.u16(), accent: r.u16(), title: r.str(), sub: r.str(), seconds: r.u16(), total: r.u16(), widgets: [] };
  const n = r.u8();
  for (let i = 0; i < n; i++) {
    const w = { k: r.u8(), id: r.u8(), flags: r.u8() };
    switch (w.k) {
      case W.TEXT: w.style = r.u8(); w.color = r.u16(); w.text = r.str(); break;
      case W.CHOICES: case W.ROWS: {
        if (w.k === W.CHOICES) w.selected = r.u8();
        w.items = Array.from({ length: r.u8() }, () => ({ color: r.u16(), flags: r.u8(), label: r.str(), right: r.str() }));
        break;
      }
      case W.INPUT: w.mode = r.u8(); w.maxLen = r.u8(); w.placeholder = r.str(); w.unit = r.str(); break;
      case W.SLIDER: w.value = r.u8(); w.target = r.u8(); w.left = r.str(); w.right = r.str(); w.marks = Array.from({ length: r.u8() }, () => ({ v: r.u8(), color: r.u16() })); break;
      case W.BUTTON: w.label = r.str(); break;
      case W.HAND: w.cards = Array.from({ length: r.u8() }, () => ({ c: CARD_COLORS[r.u8()], v: String.fromCharCode(r.u8()), ok: !!r.u8(), i: r.u8() })); break;
      case W.CARD: w.card = { c: CARD_COLORS[r.u8()], v: String.fromCharCode(r.u8()) }; w.color = CARD_COLORS[r.u8()]; w.dir = r.u8() ? -1 : 1; w.deck = r.u8(); w.info = r.str(); break;
      case W.CANVAS: w.w = r.u8(); w.h = r.u8(); break;
      default: throw new RangeError('élément inconnu');
    }
    v.widgets.push(w);
  }
  return v;
}

// IMAGE : lignes de la toile (4 bits par pixel, pixel de gauche dans les bits de poids faible)
export const IMAGE_ROWS = 9;
export function encodeImage({ id, key, y0, rows, pixels }) {
  const x = new Writer().u8(id).u16(key).u8(y0).u8(rows);
  const row = CANVAS_W >> 1;
  const out = new Uint8Array(rows * row);
  for (let y = 0; y < rows; y++) for (let k = 0; k < row; k++) {
    const p = (y0 + y) * CANVAS_W + 2 * k;
    out[y * row + k] = (pixels[p] & 15) | ((pixels[p + 1] & 15) << 4);
  }
  return x.bytes(out).done();
}
export function decodeImage(b) {
  const r = new Reader(b);
  const m = { id: r.u8(), key: r.u16(), y0: r.u8(), rows: r.u8() };
  m.data = r.bytes(m.rows * (CANVAS_W >> 1));
  return m;
}

// Actions génériques : [type, clé (2 octets), id de l'élément, arguments…]
export function decodeUiAction(a) {
  const [k0, k1, id, ...rest] = a.args;
  return { type: a.action, key: k0 | (k1 << 8), id, args: rest };
}
export function encodeUiAction({ type, key, id, args = [] }) {
  return Payload.action.enc({ game: GAME.GENERIC, action: type, args: [key & 0xff, key >> 8, id, ...args] });
}

// ---------- lien fiable au-dessus d'un transport ----------
// transport : { send(Uint8Array) -> Promise|void, onData(cb), onClose?(cb) }
export class KiwiLink {
  constructor(transport, { role = ROLE.BRIDGE, ackTimeout = 400, retries = 5, now = () => Date.now(), log = null } = {}) {
    this.t = transport; this.role = role; this.ackTimeout = ackTimeout; this.retries = retries; this.now = now; this.log = log;
    this.dec = new FrameDecoder();
    this.seq = 1;
    this.pending = new Map(); // seq -> { frame, type, tries, at }
    this.seen = [];           // dernières séquences reçues (détection des doublons)
    this.handlers = {};
    this.lastRx = 0;
    this.rtt = null;
    this.stats = { sent: 0, received: 0, retransmits: 0, duplicates: 0, failed: 0 };
    transport.onData((bytes) => this._onBytes(bytes));
  }

  on(type, fn) { (this.handlers[type] = this.handlers[type] || []).push(fn); return this; }
  _emit(type, ...a) { (this.handlers[type] || []).forEach((fn) => fn(...a)); }

  send(type, payload = new Uint8Array(0)) {
    const seq = this.seq;
    this.seq = (this.seq % 0xffff) + 1;
    const frame = encodeFrame(type, seq, payload);
    if (RELIABLE.has(type)) this.pending.set(seq, { frame, type, tries: 1, at: this.now() });
    this.stats.sent++;
    this._write(frame);
    return seq;
  }

  _write(frame) {
    try { const p = this.t.send(frame); if (p && p.catch) p.catch((e) => this._emit('error', e)); } catch (e) { this._emit('error', e); }
  }

  // À appeler régulièrement (ex. toutes les 100 ms) : renvoie les messages non acquittés.
  tick() {
    const now = this.now();
    for (const [seq, p] of this.pending) {
      if (now - p.at < this.ackTimeout) continue;
      if (p.tries > this.retries) { this.pending.delete(seq); this.stats.failed++; this._emit('lost', { seq, type: p.type }); continue; }
      p.tries++; p.at = now; this.stats.retransmits++;
      this._write(p.frame);
    }
  }

  ping() { return this.send(MSG.PING, Payload.ping.enc({ time: this.now() >>> 0, nonce: (Math.random() * 0xffff) | 0 })); }

  _onBytes(bytes) {
    for (const f of this.dec.push(bytes)) {
      this.lastRx = this.now();
      if (f.version !== KL_VERSION) { this.send(MSG.ERROR, Payload.error.enc({ code: ERR.VERSION, message: `Version ${f.version} non gérée` })); this._emit('versionMismatch', f.version); continue; }
      // une appli qui (re)démarre recommence ses numéros de séquence à 1
      if (f.type === MSG.HELLO) this.seen = [];
      if (f.type === MSG.ACK) {
        try { const a = Payload.ack.dec(f.payload); if (this.pending.delete(a.seq)) this._emit('acked', a); } catch { /* ignoré */ }
        continue;
      }
      if (RELIABLE.has(f.type)) {
        this.send(MSG.ACK, Payload.ack.enc({ seq: f.seq, type: f.type }));
        if (this.seen.includes(f.seq)) { this.stats.duplicates++; continue; }
        this.seen.push(f.seq); if (this.seen.length > 64) this.seen.shift();
      }
      this.stats.received++;
      if (f.type === MSG.PING) { this.send(MSG.PONG, f.payload); continue; }
      if (f.type === MSG.PONG) {
        try { const p = Payload.ping.dec(f.payload); this.rtt = ((this.now() >>> 0) - p.time + 0x100000000) % 0x100000000; this._emit('rtt', this.rtt); } catch { /* ignoré */ }
        continue;
      }
      this._emit('message', f);
      this._emit(MSG_NAME[f.type] || 'unknown', f);
    }
  }

  // remet le lien à zéro après une reconnexion (nouvelle calculatrice ou appli relancée)
  reset() { this.dec = new FrameDecoder(); this.pending.clear(); this.seen = []; }
}
