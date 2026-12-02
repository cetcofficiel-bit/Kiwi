// Passerelle NumWorks <-> salon Kiwi.
// La calculatrice parle KiwiLink (via un transport : USB, ou simulé pour les tests) ;
// la passerelle la représente dans le salon comme un vrai joueur (Presence Supabase),
// transmet ses coups à l'hôte (événement `act`) et lui renvoie un état compact.
// Elle n'héberge jamais la partie (canHost: false) et n'envoie à la calculatrice que
// ce qui la concerne (jamais tout le JSON du salon).
// js/room.js et les jeux sont chargés à la demande (ils importent Supabase depuis un CDN) :
// la page reste utilisable pour brancher la calculatrice même si le CDN est injoignable.
let GAMES = {};
async function loadKiwi() {
  const [{ Room }, games] = await Promise.all([import('../js/room.js'), import('../js/games/index.js')]);
  GAMES = games.GAMES;
  return Room;
}
import {
  KiwiLink, MSG, Payload, ROLE, GAME, ACTION, ERR, ROOM_PHASE, C4_PHASE, rgb565,
} from './protocol.js';

export const SUPPORTED_GAMES = ['connect4'];
const PHASE = { lobby: ROOM_PHASE.LOBBY, intro: ROOM_PHASE.INTRO, game: ROOM_PHASE.GAME, results: ROOM_PHASE.RESULTS };
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export class NumWorksBridge {
  constructor({ profile, log = () => {}, onChange = () => {}, RoomClass = null, keepAliveMs = 4000 } = {}) {
    this.profile = profile; this.log = log; this.onChange = onChange; this.RoomClass = RoomClass; this.keepAliveMs = keepAliveMs;
    this.link = null; this.transport = null; this.room = null;
    this.calc = null;          // infos du HELLO de la calculatrice
    this.last = {};            // derniers contenus envoyés (pour n'envoyer que les changements)
    this.counters = { actions: 0, refused: 0, states: 0 };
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
    const link = (this.link = new KiwiLink(transport, { role: ROLE.BRIDGE }));
    link.on('HELLO', (f) => {
      try { this.calc = Payload.hello.dec(f.payload); } catch { this.calc = { name: '?' }; }
      // les HELLO répétés pendant l'attente arrivent parfois groupés : un seul message au journal
      if (Date.now() - (this._helloLogged || 0) > 3000) this.log(`Calculatrice : ${this.calc.name || 'NumWorks'} (protocole ${this.calc.protocol}, appli v${this.calc.appVersion})`);
      this._helloLogged = Date.now();
      link.send(MSG.HELLO, Payload.hello.enc({ role: ROLE.BRIDGE, appVersion: 1, name: 'Kiwi' }));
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
    this.onChange();
  }

  detach() {
    if (this.transport) { try { this.transport.close?.(); } catch { /* déjà fermé */ } }
    this.transport = null; this.link = null; this.calc = null; this.last = {};
  }

  _error(code, message) { this.link?.send(MSG.ERROR, Payload.error.enc({ code, message })); }

  _action(f) {
    let a;
    try { a = Payload.action.dec(f.payload); } catch { return this._error(ERR.FRAME, 'Action illisible'); }
    const s = this.room?.state;
    if (!s) return this._error(ERR.NOT_IN_ROOM, 'Pas dans un salon');
    if (a.game === GAME.CONNECT4 && a.action === ACTION.C4_DROP) {
      const g = s.g;
      const col = a.args[0];
      // vérifications rapides pour répondre tout de suite ; l'hôte Kiwi reste seul juge du coup
      if (s.game !== 'connect4' || s.phase !== 'game' || !g) return this._error(ERR.REFUSED, 'Pas de partie en cours');
      if (g.phase !== 'play' || g.p[g.turn] !== this.profile.id) { this.counters.refused++; return this._error(ERR.REFUSED, "Ce n'est pas ton tour"); }
      if (!(col >= 0 && col < 7)) return this._error(ERR.REFUSED, 'Colonne invalide');
      this.counters.actions++;
      this.room.act('drop', col);
      this.log(`Coup de la calculatrice : colonne ${col + 1}`);
      return undefined;
    }
    return this._error(ERR.UNSUPPORTED_GAME, 'Action inconnue');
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
    }
    if (this.room) this.leave();
    const room = (this.room = new this.RoomClass(code, this.me));
    room.on('state', () => this._schedule()).on('players', () => this._schedule()).on('status', () => this._schedule());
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
    this._pending = setTimeout(() => { this._pending = null; this.pushAll(false); this.onChange(); }, 30);
  }

  _tick() {
    this.link?.tick();
    if (this.link && Date.now() - (this._lastPing || 0) > 2000) { this._lastPing = Date.now(); this.link.ping(); }
    // renvoi périodique des états (ils ne sont pas acquittés)
    if (this.link && Date.now() - (this._lastPush || 0) > this.keepAliveMs) this.pushAll(true);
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
    const game = s.game === 'connect4' ? GAME.CONNECT4 : GAME.NONE;
    const lead = r.byId(r.salon ? r.vipId : r.hostId);
    let message = '';
    let inGame = false;
    if (s.phase === 'lobby') message = game ? `${lead?.name || "L'hôte"} va lancer la partie` : `${gm?.name || 'Ce jeu'} : pas encore sur NumWorks`;
    else if (s.phase === 'intro') message = game ? 'Ça commence !' : 'Partie lancée : regarde les autres écrans';
    else if (s.phase === 'game') {
      inGame = game === GAME.CONNECT4;
      message = inGame ? '' : `Partie de ${gm?.name || '?'} en cours : regarde l’écran des autres`;
    } else if (s.phase === 'results') {
      const w = s.results?.winners?.[0] || s.results?.ranking?.[0]?.id;
      message = s.results?.title || (w ? `${r.byId(w)?.name || '?'} gagne !` : 'Partie terminée');
    }
    return Payload.roomState.enc({ code: r.code, phase: PHASE[s.phase] || ROOM_PHASE.LOBBY, game, gameName: gm?.name || '', players: r.players.length, inGame, message });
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
  }

  destroy() { clearInterval(this._timer); this.leave(); this.detach(); }
}
