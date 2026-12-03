// Salon en temps réel (Supabase Realtime) :
// - "presence" donne la liste des joueurs connectés ;
// - le joueur arrivé en premier est l'hôte : il fait tourner le jeu et
//   diffuse l'état complet ("state") à chaque changement ;
// - les autres envoient leurs actions ("act") à l'hôte ;
// - si l'hôte part, le suivant reprend automatiquement avec le dernier état.
// Mode Salon : un "écran" (TV/PC) rejoint le salon sans être joueur. Il devient
// l'hôte en priorité et affiche le jeu en grand ; les téléphones servent de manettes.
import { sb } from './supa.js';
import { GAMES, GAME_LIST } from './games/index.js';
import { MAX_PLAYERS } from './config.js';
import { newId } from './store.js';
import { warmContent } from './content.js';

export class Room {
  constructor(code, me) {
    this.code = code;
    this.me = me;
    this.players = [];
    this.screens = [];
    this.state = null;
    this.hostId = null;
    this.offset = 0;
    this.status = 'connecting';
    this.listeners = {};
    const k = `kiwi.joined.${code}`;
    this.joinedAt = Number(sessionStorage.getItem(k)) || Date.now();
    sessionStorage.setItem(k, String(this.joinedAt));
  }

  on(type, fn) { (this.listeners[type] = this.listeners[type] || []).push(fn); return this; }
  emit(type, data) { (this.listeners[type] || []).forEach((fn) => fn(data)); }

  get isHost() { return this.hostId === this.me.id; }
  get isScreen() { return this.me.role === 'screen'; }
  // Le mode Salon est actif dès qu'un écran est connecté au salon.
  get salon() { return this.screens.length > 0 || this.isScreen; }
  // Premier joueur arrivé : en mode Salon, il peut piloter depuis son téléphone.
  // (une NumWorks reliée par sa passerelle ne pilote pas : elle n'a pas les menus)
  get vipId() { return (this.players.find((p) => p.canHost !== false) || this.players[0])?.id || null; }
  // Un joueur NumWorks ne participe qu'aux jeux que son appli sait afficher.
  canPlay(p, game = this.state?.game) { return !p || !Array.isArray(p.supports) || p.supports.includes(game); }
  canLead(id = this.me.id) { return id === this.hostId || (this.salon && id === this.vipId); }
  byId(id) { return this.players.find((p) => p.id === id) || this.state?.known?.[id] || null; }
  remaining(hostTs) { return hostTs + this.offset - Date.now(); }

  connect(preferredGame) {
    this.preferredGame = GAMES[preferredGame] ? preferredGame : 'quiz';
    const ch = sb.channel(`kiwi-${this.code}`, { config: { presence: { key: this.me.id }, broadcast: { self: false } } });
    this.ch = ch;
    ch.on('presence', { event: 'sync' }, () => this._sync());
    ch.on('presence', { event: 'join' }, ({ newPresences }) => {
      // pas de notification pour les joueurs déjà présents quand on arrive
      if (!this.connectedAt || Date.now() - this.connectedAt < 2500) return;
      newPresences.forEach((p) => p.id !== this.me.id && this.emit('joined', p));
    });
    ch.on('presence', { event: 'leave' }, ({ leftPresences }) => leftPresences.forEach((p) => this.emit('left', p)));
    ch.on('broadcast', { event: 'state' }, ({ payload }) => this._recvState(payload));
    ch.on('broadcast', { event: 'act' }, ({ payload }) => { if (this.isHost) this._handle(payload.from, payload.type, payload.data); });
    // un nouveau venu demande l'état : l'hôte (ou l'ancien hôte, si un écran vient d'arriver) le renvoie
    ch.on('broadcast', { event: 'hello' }, ({ payload }) => { if (this.state && (this.isHost || this.state.host === this.me.id)) this._send(); this.emit('hello', payload); });
    ch.on('broadcast', { event: 'fx' }, ({ payload }) => this.emit('fx', payload));
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        this.status = 'online';
        this.connectedAt = Date.now();
        await ch.track(this._meta());
        this._hello();
        setTimeout(() => this._maybeInit(), 1400);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        this.status = status === 'CLOSED' ? 'closed' : 'offline';
      }
      this.emit('status', this.status);
    });
    this._timer = setInterval(() => this._tick(), 250);
    // Onglet caché pendant une partie (téléphone en veille, autre appli…) :
    // le navigateur ralentit ou gèle la page, donc l'hôte passe la main.
    this._onVis = () => {
      clearTimeout(this._awayT);
      if (document.hidden) {
        this._awayT = setTimeout(() => { if (document.hidden && this._busy()) this._setAway(true); }, 2500);
      } else this._setAway(false);
    };
    document.addEventListener('visibilitychange', this._onVis);
    window.addEventListener('pagehide', this._onVis);
  }

  _meta() {
    const m = { id: this.me.id, name: this.me.name, color: this.me.color, face: this.me.face, joinedAt: this.joinedAt, away: !!this.away, role: this.me.role || 'player' };
    // champs optionnels : joueur NumWorks (via passerelle USB)
    if (this.me.platform) m.platform = this.me.platform;
    if (this.me.canHost === false) m.canHost = false;
    if (Array.isArray(this.me.supports)) m.supports = this.me.supports;
    return m;
  }

  _busy() { return this.state?.phase === 'game' || this.state?.phase === 'intro'; }

  _setAway(v) {
    if (!!this.away === v) return;
    this.away = v;
    if (this.ch && this.status === 'online') this.ch.track(this._meta());
    this._elect();
    this.emit('players', this.players);
  }

  _hello() {
    this._lastHello = Date.now();
    this.ch?.send({ type: 'broadcast', event: 'hello', payload: { from: this.me.id } });
  }

  // L'hôte reste le même tant qu'il est là et actif (il est noté dans l'état).
  // Sinon, le premier joueur actif arrivé reprend la main avec le dernier état connu.
  _elect() {
    const prev = this.hostId;
    const active = (p) => !(p.id === this.me.id ? this.away : p.away);
    // un écran TV est l'hôte idéal (toujours allumé) ; une passerelle NumWorks n'héberge jamais,
    // sauf s'il n'y a personne d'autre (elle sait quand même faire tourner la logique)
    const all = [...this.screens, ...this.players];
    const able = all.filter((p) => p.canHost !== false);
    const cands = able.length ? able : all;
    const cur = this.state?.host;
    const curP = cur && cands.find((p) => p.id === cur);
    const screenFree = this.screens.find(active);
    // un écran qui arrive récupère la main tant qu'aucune partie n'est en cours
    if (screenFree && curP && curP.role !== 'screen' && !this._busy()) this.hostId = screenFree.id;
    else this.hostId = curP && active(curP) ? cur : (cands.find(active) || cands[0])?.id || null;
    if (this.isHost && this.state && this.state.host !== this.me.id) { this.state.host = this.me.id; this._commit(); }
    if (prev && prev !== this.hostId && this.isHost) this.emit('host');
  }

  leave() {
    clearInterval(this._timer);
    clearTimeout(this._awayT);
    document.removeEventListener('visibilitychange', this._onVis);
    window.removeEventListener('pagehide', this._onVis);
    if (this.ch) { try { this.ch.untrack(); } catch { /* déjà fermé */ } sb.removeChannel(this.ch); }
    this.ch = null;
    this.listeners = {};
  }

  // ---------- présence ----------
  _sync() {
    const raw = this.ch.presenceState();
    const list = Object.values(raw).map((metas) => metas[0]).filter(Boolean);
    list.sort((a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1));
    const prevIds = this.players.map((p) => p.id);
    const all = list.map(({ id, name, color, face, joinedAt, away, role, platform, canHost, supports }) => ({
      id, name, color, face, joinedAt, away: !!away, role: role || 'player',
      ...(platform ? { platform } : {}), ...(canHost === false ? { canHost: false } : {}), ...(Array.isArray(supports) ? { supports } : {}),
    }));
    this.players = all.filter((p) => p.role !== 'screen');
    this.screens = all.filter((p) => p.role === 'screen');
    // délai de grâce : un joueur qui perd la connexion quelques secondes reste dans la partie
    this.leftAt = this.leftAt || {};
    const now = Date.now();
    for (const id of prevIds) if (!this.players.some((p) => p.id === id)) this.leftAt[id] = now;
    for (const p of this.players) delete this.leftAt[p.id];
    this._elect();
    if (this.isHost && this.state) {
      // mémorise les joueurs (pour afficher ceux qui sont partis)
      this.state.known = this.state.known || {};
      for (const p of this.players) this.state.known[p.id] = { id: p.id, name: p.name, color: p.color, face: p.face, ...(p.platform ? { platform: p.platform } : {}) };
      const g = GAMES[this.state.game];
      if (this.state.phase === 'game' && g?.playersChanged) g.playersChanged(this._ctx());
      this._commit();
    }
    this.emit('players', this.players);
  }

  activeIds() {
    const now = Date.now();
    const grace = Object.entries(this.leftAt || {}).filter(([, t]) => now - t < 8000).map(([id]) => id);
    return [...this.players.filter((p) => this.canPlay(p)).map((p) => p.id), ...grace];
  }

  get full() {
    if (this.isScreen) return false;
    const i = this.players.findIndex((p) => p.id === this.me.id);
    return i >= MAX_PLAYERS;
  }

  _maybeInit() {
    if (!this.ch || this.state || !this.isHost) return;
    const settings = {};
    for (const g of GAME_LIST) settings[g.id] = Object.fromEntries((g.settings || []).map((s) => [s.key, s.def]));
    this.state = {
      createdAt: Date.now(), v: 1, phase: 'lobby', game: this.preferredGame,
      settings, scores: {}, g: null, results: null, matchId: null, known: {}, host: this.me.id, champ: { table: {}, games: [] },
    };
    for (const p of this.players) this.state.known[p.id] = { id: p.id, name: p.name, color: p.color, face: p.face };
    this._commit();
  }

  // ---------- état ----------
  _recvState(s) {
    const cur = this.state;
    if (cur && (s.createdAt > cur.createdAt || (s.createdAt === cur.createdAt && s.v < cur.v))) return;
    this.offset = Date.now() - s.sentAt;
    delete s.sentAt;
    this.state = s;
    this._elect();
    this.emit('state', s);
  }

  _commit() {
    if (!this.state) return;
    this.state.v++;
    this.emit('state', this.state);
    if (!this._pending) {
      this._pending = true;
      setTimeout(() => { this._pending = false; this._send(); }, 20);
    }
  }

  _send() {
    if (!this.ch || !this.state) return;
    this.ch.send({ type: 'broadcast', event: 'state', payload: { ...this.state, sentAt: Date.now() } });
  }

  // ---------- actions ----------
  act(type, data = null) {
    if (this.isHost) this._handle(this.me.id, type, data);
    else this.ch?.send({ type: 'broadcast', event: 'act', payload: { from: this.me.id, type, data } });
  }

  fx(payload, self = false) {
    this.ch?.send({ type: 'broadcast', event: 'fx', payload: { from: this.me.id, ...payload } });
    if (self) this.emit('fx', { from: this.me.id, ...payload });
  }

  _ctx() {
    const s = this.state;
    return {
      room: this, s, g: s.g, now: Date.now(),
      players: this.players, ids: this.activeIds(),
      settings: s.settings[s.game] || {},
      score: (id, pts) => { s.scores[id] = (s.scores[id] || 0) + pts; },
      finish: () => this._finish(),
    };
  }

  async _handle(from, type, data) {
    const s = this.state;
    if (!s) return;
    const fromHost = this.canLead(from);
    const playing = s.phase === 'game' || s.phase === 'intro';
    switch (type) {
      case 'pickGame':
        if (fromHost && !playing && GAMES[data]) { s.game = data; s.phase = 'lobby'; s.results = null; this._commit(); }
        return;
      case 'setting':
        if (fromHost && s.settings[s.game] && data && data.key in s.settings[s.game]) { s.settings[s.game][data.key] = data.value; this._commit(); }
        return;
      case 'toLobby':
        if (fromHost) { s.phase = 'lobby'; s.g = null; s.results = null; this._commit(); }
        return;
      case 'resetChamp':
        if (fromHost && !playing) { s.champ = { table: {}, games: [] }; this._commit(); }
        return;
      case 'start':
        if (fromHost && !playing) this._start();
        return;
      default: {
        if (s.phase !== 'game') return;
        const g = GAMES[s.game];
        let changed = false;
        try { changed = g.action(this._ctx(), from, type, data); } catch (e) { console.error('[kiwi] action', type, e); return; }
        if (changed !== false) this._commit();
      }
    }
  }

  // Lancement : compte à rebours de 3 secondes (phase "intro"), pendant lequel
  // le contenu du jeu se charge. Le jeu démarre vraiment à la fin du décompte.
  _start() {
    const s = this.state;
    const game = GAMES[s.game];
    if (this.players.filter((p) => this.canPlay(p, s.game)).length < game.min) return;
    s.scores = {};
    for (const p of this.players) if (this.canPlay(p, s.game)) s.scores[p.id] = 0;
    s.matchId = newId();
    s.results = null;
    s.g = null;
    s.phase = 'intro';
    s.introUntil = Date.now() + INTRO_MS;
    warmContent();
    this._commit();
  }

  async _begin() {
    const s = this.state;
    if (this._beginning) return;
    this._beginning = true;
    const matchId = s.matchId;
    try {
      const g = await GAMES[s.game].start(this._ctx());
      if (this.state === s && s.matchId === matchId && s.phase === 'intro') { s.g = g; s.phase = 'game'; }
    } catch (e) {
      console.error(e);
      s.phase = 'lobby';
    }
    this._beginning = false;
    this._commit();
  }

  _finish() {
    const s = this.state;
    // seuls ceux qui ont vraiment joué sont classés (au 4 à la suite, les spectateurs ne marquent pas)
    const only = s.g?.participants;
    const ranking = Object.entries(s.scores).filter(([id]) => !only || only.includes(id))
      .map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score);
    const winners = s.g?.winners || null;
    s.results = { ranking, winners, title: s.g?.endTitle || null, champGain: champion(s, ranking, winners) };
    s.phase = 'results';
  }

  _tick() {
    // pas encore reçu l'état du salon : on redemande régulièrement
    if (!this.state && this.ch && this.status === 'online' && !this.isHost && Date.now() - (this._lastHello || 0) > 3000) this._hello();
    if (!this.isHost || !this.state) return;
    if (this.state.phase === 'intro') { if (Date.now() >= this.state.introUntil) this._begin(); return; }
    if (this.state.phase !== 'game') return;
    const g = GAMES[this.state.game];
    // une erreur dans un jeu ne doit pas bloquer la boucle du salon (on ne la signale qu'une fois)
    try { if (g.tick && g.tick(this._ctx())) this._commit(); } catch (e) { if (!this._tickErr) { this._tickErr = true; console.error('[kiwi] tick', e); } }
  }
}

export const INTRO_MS = 3600;
export const CHAMP_POINTS = [10, 7, 5, 3];

// Championnat de la soirée : chaque partie rapporte des points selon la place
// (10 / 7 / 5 / 3, puis 1 point pour avoir participé). Les ex aequo partagent la place.
function champion(s, ranking, winners) {
  const champ = (s.champ = s.champ || { table: {}, games: [] });
  const isWin = (id) => (winners ? winners.includes(id) : false);
  const order = [...ranking].sort((a, b) => (isWin(b.id) - isWin(a.id)) || b.score - a.score);
  const gain = {};
  let place = 0;
  order.forEach((r, i) => {
    const prev = order[i - 1];
    if (i > 0 && !(isWin(r.id) === isWin(prev.id) && r.score === prev.score)) place = i;
    const pts = place < CHAMP_POINTS.length ? CHAMP_POINTS[place] : 1;
    gain[r.id] = pts;
    const t = (champ.table[r.id] = champ.table[r.id] || { pts: 0, wins: 0, played: 0 });
    t.pts += pts; t.played += 1; if (place === 0) t.wins += 1;
  });
  champ.games.push({ game: s.game, top: order.filter((r) => gain[r.id] === CHAMP_POINTS[0]).map((r) => r.id) });
  if (champ.games.length > 30) champ.games.shift();
  return gain;
}

export function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 4 }, () => A[(Math.random() * A.length) | 0]).join('');
}
