import { h, icon, render } from '../dom.js';
import { store, newId } from '../store.js';
import { qrSVG, showQR } from '../qr.js';
import { Room, INTRO_MS, CHAMP_POINTS } from '../room.js';
import { GAMES, GAME_LIST } from '../games/index.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { toast, bubbleAt, confetti, splash } from '../fx.js';
import { btn, chip, I, confirmBox } from '../ui.js';
import { autofocus } from '../nav.js';
import { KIWI_SVG } from './home.js';

const EMOTES = ['GG', 'Hâte !', 'Mdr', 'Allez !', 'Nooon', '?!'];

// Identité d'un écran TV (pas un joueur).
function tvIdentity() {
  let id = null;
  try { id = localStorage.getItem('kiwi.tvId'); if (!id) { id = `tv-${newId()}`; localStorage.setItem('kiwi.tvId', id); } } catch { id = `tv-${newId()}`; }
  return { id, name: 'Écran', color: '#1E3A2F', face: 0, role: 'screen' };
}
export let currentRoom = null;
export const leaveGuard = { ok: false };

export default {
  title: 'Salon', nav: 'home', icon: I.home,
  mount(page, { code, game, tv = false }) {
    const me = tv ? tvIdentity() : store.profile;
    const room = new Room(code, me);
    currentRoom = room;
    if (location.hostname === 'localhost') window.__kiwiRoom = room; // aide aux tests en local
    let raf = 0;
    let lastMatch = null;
    let lastPhase = null;
    let lastSplash = null;
    let primed = false;
    let lastIntro = null;
    let timers = [];

    const v = {
      room, me,
      get s() { return room.state; },
      get g() { return room.state?.g; },
      get players() { return room.players; },
      get isHost() { return room.isHost; },
      get tv() { return room.isScreen; },
      get salon() { return room.salon; },
      byId: (id) => room.byId(id),
      act: (t, d) => room.act(t, d),
      rerender: () => schedule(),
    };

    const link = () => `${location.origin}${location.pathname}#/r/${code}`;
    const copy = async () => {
      try { await navigator.clipboard.writeText(link()); toast('Lien copié ! Envoie-le à tes potes'); } catch { toast(`Code du salon : ${code}`); }
    };
    const share = async () => {
      if (navigator.share) { try { await navigator.share({ title: 'Kiwi', text: `Rejoins mon salon Kiwi : ${code}`, url: link() }); } catch { /* annulé */ } } else copy();
    };

    function codeBlock(big = false) {
      return h('div', { class: `code-block ${big ? 'big' : ''}` },
        h('span', { class: 'code-label' }, 'CODE'),
        h('span', { class: 'code-letters', 'aria-label': `Code ${code.split('').join(' ')}` }, code.split('').map((l, i) => h('span', { class: 'code-l', style: { '--i': i } }, l))),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Copier le lien du salon', onClick: () => { sfx.select(); copy(); } }, icon(I.copy)),
        navigator.share ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Partager', onClick: () => { sfx.select(); share(); } }, icon(I.share)) : null);
    }

    const crownId = () => (room.salon ? room.vipId : room.hostId);
    const emoteBtns = (list) => list.map((e) => h('button', { class: 'emote', type: 'button', onClick: () => { room.fx({ t: 'emote', e }, true); buzz(10); } }, e));
    const siteUrl = () => `${location.host}${location.pathname}`.replace(/\/$/, '');

    function bar() {
      const s = room.state;
      const gm = s ? GAMES[s.game] : null;
      if (room.isScreen) {
        return h('div', { class: 'room-bar tv-bar glass' },
          h('span', { class: 'tv-logo', 'aria-hidden': 'true', html: KIWI_SVG }),
          h('span', { class: 'tv-bar-txt' }, 'Rejoins sur ', h('b', null, siteUrl()), ' avec le code'),
          codeBlock(),
          s && s.phase !== 'lobby' && gm ? h('span', { class: 'pill game-pill', style: { '--c': gm.color } }, gm.name) : null,
          h('div', { class: 'bar-players', 'aria-label': 'Joueurs' }, room.players.map((p) => h('span', { class: `bar-av ${p.away ? 'away' : ''}`, 'data-key': `ba-${p.id}`, 'data-pid': p.id, title: p.name },
            avatar(p, 44), p.id === crownId() ? icon(I.crown, 'crown') : null))),
          h('span', { class: 'grow' }),
          h('button', { class: 'icon-btn danger', type: 'button', 'aria-label': "Fermer l'écran du salon", onClick: () => leave() }, icon(I.x)));
      }
      return h('div', { class: 'room-bar glass' },
        codeBlock(),
        room.salon ? h('span', { class: 'pill tv-pill', title: 'Un écran TV affiche la partie' }, icon(I.tv), h('span', null, 'Écran')) : null,
        s && s.phase !== 'lobby' && gm ? h('span', { class: 'pill game-pill', style: { '--c': gm.color } }, gm.name) : null,
        h('div', { class: 'bar-players', 'aria-label': 'Joueurs' }, room.players.map((p) => h('span', { class: `bar-av ${p.away ? 'away' : ''}`, 'data-key': `ba-${p.id}`, 'data-pid': p.id, title: p.away ? `${p.name} (absent)` : p.name },
          avatar(p, 40), p.id === crownId() ? icon(I.crown, 'crown') : null))),
        h('span', { class: 'grow' }),
        h('div', { class: 'emotes', 'aria-label': 'Réactions' }, emoteBtns(EMOTES.slice(0, 4))),
        h('button', { class: 'icon-btn danger', type: 'button', 'aria-label': 'Quitter le salon', onClick: () => leave() }, icon(I.door)));
    }

    // Choix du jeu + réglages + bouton Lancer (hôte, ou premier joueur en mode Salon)
    function leadPanel(i = 1) {
      const s = room.state;
      const gm = GAMES[s.game];
      const able = room.players.filter((p) => room.canPlay(p, gm.id)).length;
      const enough = able >= gm.min;
      const sets = s.settings[s.game] || {};
      return h('div', { class: 'glass host-panel', style: { '--i': i } },
        h('span', { class: 'eyebrow' }, 'Choisir le jeu'),
        h('div', { class: 'picker' }, GAME_LIST.map((g) => h('button', {
          class: `pick ${g.id === s.game ? 'on' : ''}`, type: 'button', style: { '--c': g.color }, 'aria-pressed': g.id === s.game ? 'true' : 'false',
          onClick: () => { sfx.select(); room.act('pickGame', g.id); },
        }, h('span', { class: 'pick-art', 'aria-hidden': 'true', html: g.icon }), h('span', null, g.name)))),
        (gm.settings || []).map((st) => h('div', { class: 'setting-line', 'data-key': `st-${gm.id}-${st.key}` },
          h('span', { class: 'eyebrow' }, st.label),
          h('div', { class: 'seg', role: 'radiogroup', 'aria-label': st.label }, st.options.map((o) => h('button', {
            class: sets[st.key] === o ? 'on' : '', type: 'button', role: 'radio', 'aria-checked': sets[st.key] === o ? 'true' : 'false',
            onClick: () => { sfx.tick(); room.act('setting', { key: st.key, value: o }); },
          }, `${st.labels?.[o] ?? o}${st.unit || ''}`))))),
        startBtn('start-btn'),
        !enough ? h('p', { class: 'muted center' }, `Il faut au moins ${gm.min} joueurs pour ${gm.name}.`) : null,
        calcNote(gm));
    }

    // Joueurs sur NumWorks : ils ne jouent qu'aux jeux que leur appli connaît
    function calcNote(gm) {
      const calcs = room.players.filter((p) => p.platform === 'numworks');
      if (!calcs.length) return null;
      const ok = calcs.every((p) => room.canPlay(p, gm.id));
      return h('p', { class: 'muted small center', 'data-key': 'calc-note' }, ok
        ? `${calcs.map((p) => p.name).join(', ')} joue${calcs.length > 1 ? 'nt' : ''} sur NumWorks.`
        : `${gm.name} n'existe pas encore sur NumWorks : ${calcs.map((p) => p.name).join(', ')} regarde${calcs.length > 1 ? 'nt' : ''}.`);
    }

    function startBtn(cls) {
      const gm = GAMES[room.state.game];
      const able = room.players.filter((p) => room.canPlay(p, gm.id)).length;
      const enough = able >= gm.min;
      return h('button', { class: `btn primary huge ${cls}`, type: 'button', disabled: !enough, 'data-autofocus': cls === 'start-btn' ? '1' : null,
        onClick: () => { sfx.go(); room.act('start'); } },
      h('span', null, enough ? `Lancer ${gm.name}` : `Encore ${gm.min - able} joueur${gm.min - able > 1 ? 's' : ''}…`));
    }

    function waitingCard(i = 1) {
      const lead = room.byId(room.salon ? room.vipId : room.hostId);
      return h('div', { class: 'glass waiting', style: { '--i': i } },
        h('span', { class: 'typing big', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        h('b', null, room.salon && !lead ? 'Choisissez le jeu sur l\'écran' : `${lead?.name || "L'hôte"} choisit le jeu`),
        h('p', { class: 'muted' }, 'Prépare-toi, ça va commencer !'));
    }

    function gameBanner(i = 0) {
      const gm = GAMES[room.state.game];
      return h('div', { class: 'game-banner', style: { '--c': gm.color, '--i': i }, 'data-key': `gb-${gm.id}` },
        h('span', { class: 'banner-art', 'aria-hidden': 'true', html: gm.icon }),
        h('div', null, h('span', { class: 'eyebrow light' }, 'PROCHAIN JEU'), h('h2', null, gm.name), h('p', null, gm.desc), h('span', { class: 'pill light' }, gm.tag)));
    }

    function playersGrid(size = 56) {
      const gm = GAMES[room.state.game];
      return h('div', { class: 'player-grid' },
        room.players.map((p) => chip(p, { you: p.id === me.id, host: p.id === crownId(), size })),
        Array.from({ length: Math.max(0, gm.min - room.players.length) }, (_, i) => h('div', { class: 'pchip empty', 'data-key': `empty-${i}` }, h('span', { class: 'empty-av' }, '+'), h('span', { class: 'pchip-name muted' }, 'En attente…'))));
    }

    function lobby() {
      if (room.isScreen) return tvLobby();
      if (room.salon) return padLobby();
      const lead = room.canLead();
      return h('div', { class: 'lobby-wrap', 'data-key': 'lobby' },
        h('div', { class: 'lobby' },
          h('div', { class: 'lobby-left stagger' },
            h('div', { class: 'invite glass', style: { '--i': 0 } },
              h('h2', null, 'Invite tes potes'),
              h('p', { class: 'muted' }, 'Ils scannent le QR code, tapent le code sur Kiwi, ou tu leur envoies le lien.'),
              h('div', { class: 'invite-row' },
                h('button', { class: 'invite-qr', type: 'button', 'data-keep': '1', 'aria-label': 'Agrandir le QR code', onClick: () => { sfx.select(); showQR(link(), code); } }),
                codeBlock(true)),
              h('div', { class: 'row gap-s wrap' },
                btn('QR code', () => showQR(link(), code), { cls: 'ghost qr-btn', ico: I.qr }),
                btn('Copier le lien', copy, { cls: 'ghost', ico: I.copy }),
                navigator.share ? btn('Partager', share, { cls: 'ghost', ico: I.share }) : null)),
            h('div', { class: 'glass players-card', style: { '--i': 1 } },
              h('div', { class: 'row between' }, h('h2', null, 'Dans le salon'), h('span', { class: 'pill' }, `${room.players.length} / 10`)),
              playersGrid(),
              h('div', { class: 'emotes wide' }, emoteBtns(EMOTES))),
            champCard(null, 2)),
          h('div', { class: 'lobby-right stagger' }, gameBanner(0), lead ? leadPanel(1) : waitingCard(1))),
        lead ? h('div', { class: 'mobile-cta' }, startBtn('cta-start')) : null);
    }

    // Téléphone en mode Salon : une manette simple, le jeu est sur l'écran
    function padLobby() {
      const lead = room.canLead();
      return h('div', { class: 'pad-lobby stagger', 'data-key': 'pad-lobby' },
        h('div', { class: 'pad-hello glass', style: { '--i': 0 } },
          h('span', { class: 'bob' }, avatar(me, 104)),
          h('h2', null, `C'est bon ${me.name} !`),
          h('p', { class: 'muted' }, "Regarde l'écran : ton téléphone sert de manette."),
          lead ? h('span', { class: 'pill vip-pill' }, icon(I.crown), " Tu es le capitaine : c'est toi qui lances") : null),
        lead ? leadPanel(1) : waitingCard(1),
        h('div', { class: 'glass pad-emotes', style: { '--i': 2 } }, h('span', { class: 'eyebrow' }, "Réagir sur l'écran"), h('div', { class: 'emotes wide' }, emoteBtns(EMOTES))),
        lead ? h('div', { class: 'mobile-cta' }, startBtn('cta-start')) : null);
    }

    // Écran TV : grand QR code, code du salon, joueurs qui arrivent
    function tvLobby() {
      return h('div', { class: 'tv-lobby', 'data-key': 'tv-lobby' },
        h('div', { class: 'tv-join glass' },
          h('span', { class: 'eyebrow' }, 'Sortez vos téléphones !'),
          h('div', { class: 'tv-qr', 'data-keep': '1' }),
          h('p', { class: 'tv-join-txt' }, 'Scannez, ou allez sur', h('br'), h('b', null, siteUrl()), h('br'), 'et tapez le code'),
          h('div', { class: 'code-letters tv-code', 'aria-label': `Code ${code.split('').join(' ')}` }, code.split('').map((l, i) => h('span', { class: 'code-l', style: { '--i': i } }, l)))),
        h('div', { class: 'tv-main stagger' },
          h('div', { class: 'glass players-card', style: { '--i': 0 } },
            h('div', { class: 'row between' }, h('h2', null, 'Dans le salon'), h('span', { class: 'pill' }, `${room.players.length} / 10`)),
            room.players.length ? playersGrid(72) : h('p', { class: 'tv-empty' }, h('span', { class: 'typing big', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), ' En attente des joueurs…'),
            room.players.length ? h('p', { class: 'muted small' }, "Le joueur avec la couronne peut aussi choisir le jeu et lancer depuis son téléphone.") : null),
          gameBanner(1),
          leadPanel(2),
          champCard(null, 3)));
    }

    function champCard(gain = null, i = 2) {
      const c = room.state.champ || { table: {}, games: [] };
      const rows = Object.entries(c.table).map(([id, t]) => ({ id, ...t, p: room.byId(id) || { id, name: '???' } }))
        .sort((a, b) => b.pts - a.pts || b.wins - a.wins);
      const head = h('div', { class: 'champ-head' }, icon(I.trophy, 'champ-ico'), h('h2', null, 'Championnat de la soirée'),
        c.games.length ? h('span', { class: 'pill' }, `${c.games.length} partie${c.games.length > 1 ? 's' : ''}`) : null);
      if (!rows.length) {
        return h('div', { class: 'glass champ', style: { '--i': i }, 'data-key': 'champ' }, head,
          h('p', { class: 'muted' }, `Chaque partie rapporte des points : ${CHAMP_POINTS.join(', ')} aux 4 premiers, 1 point aux autres. Le classement apparaît après la première partie.`));
      }
      const max = rows[0].pts || 1;
      let place = 0;
      return h('div', { class: 'glass champ', style: { '--i': i }, 'data-key': 'champ' }, head,
        h('div', { class: 'champ-list' }, rows.map((r, k) => {
          if (k > 0 && r.pts !== rows[k - 1].pts) place = k;
          return h('div', { class: `champ-row ${place === 0 ? 'lead' : ''} ${r.id === me.id ? 'me' : ''}`, 'data-key': `ch-${r.id}`, style: { '--w': `${Math.max(4, (r.pts / max) * 100).toFixed(1)}%`, '--i': k } },
            h('b', { class: 'champ-pos' }, place === 0 ? icon(I.crown, 'champ-crown') : String(place + 1)),
            avatar(r.p, 36),
            h('span', { class: 'champ-name' }, r.p.name, r.id === me.id ? h('em', null, ' (toi)') : null),
            h('span', { class: 'champ-bar', 'aria-hidden': 'true' }, h('i')),
            gain && gain[r.id] ? h('span', { class: 'champ-gain' }, `+${gain[r.id]}`) : null,
            h('b', { class: 'champ-pts' }, `${r.pts} pts`));
        })),
        room.isHost && !gain ? h('button', { class: 'link-btn', type: 'button', onClick: async () => {
          if (await confirmBox('Remettre le championnat à zéro ?', 'Tous les points de la soirée seront effacés.', 'Remettre à zéro')) room.act('resetChamp');
        } }, 'Remettre à zéro') : null);
    }

    function countdown() {
      const s = room.state;
      const gm = GAMES[s.game];
      const elapsed = INTRO_MS - Math.max(0, room.remaining(s.introUntil));
      return h('div', { class: 'countdown', 'data-key': `cd-${s.matchId}`, style: { '--c': gm.color } },
        h('span', { class: 'cd-art', 'aria-hidden': 'true', html: gm.icon }),
        h('h2', { class: 'cd-title' }, gm.name),
        h('p', { class: 'cd-desc' }, gm.desc),
        h('div', { class: 'cd-nums', role: 'timer' }, ['3', '2', '1', 'Go !'].map((t, i) => h('span', { class: `cd-num ${i === 3 ? 'go' : ''}`, style: { animationDelay: `${Math.round(i * 900 - elapsed)}ms` } }, t))),
        h('div', { class: 'cd-players' }, room.players.map((p, i) => h('span', { class: 'cd-av', 'data-key': `cda-${p.id}`, style: { '--i': i } }, avatar(p, 52)))));
    }

    function results() {
      const s = room.state;
      const r = s.results;
      const rank = r.ranking.map((x) => ({ ...x, p: room.byId(x.id) || { id: x.id, name: '???' } }));
      const podium = [rank[1], rank[0], rank[2]];
      const winners = r.winners || (rank[0] ? [rank[0].id] : []);
      return h('div', { class: 'results', 'data-key': `res-${s.matchId}` },
        h('h1', { class: 'stage-title pop' }, r.title || (winners.includes(me.id) ? 'Bravo, tu gagnes !' : `${rank[0]?.p.name || ''} gagne !`)),
        s.g?.endSub ? h('p', { class: 'muted center' }, s.g.endSub) : null,
        h('div', { class: 'podium' }, podium.map((x, i) => (x ? h('div', { class: `step step-${[2, 1, 3][i]} ${winners.includes(x.id) ? 'winner' : ''}`, style: { '--i': [1, 0, 2][i] } },
          h('span', { class: 'step-av' }, avatar(x.p, [84, 110, 76][i]), winners.includes(x.id) ? icon(I.crown, 'crown big') : null),
          h('b', null, x.p.name), h('span', { class: 'step-score' }, `${x.score} pts`),
          h('span', { class: 'step-block' }, String([2, 1, 3][i]))) : h('div', { class: 'step empty' })))),
        rank.length > 3 ? h('div', { class: 'rest glass' }, rank.slice(3).map((x, i) => h('div', { class: 'score-row' }, h('b', null, `${i + 4}`), avatar(x.p, 32), h('span', { class: 'grow' }, x.p.name), h('b', null, `${x.score} pts`)))) : null,
        h('div', { class: 'results-champ' }, champCard(r.champGain || {}, 0)),
        room.canLead()
          ? h('div', { class: 'row gap center wrap results-cta' }, btn('Rejouer', () => room.act('start'), { cls: 'primary big', attrs: { 'data-autofocus': '1' } }), btn('Changer de jeu', () => room.act('toLobby'), { cls: 'ghost big' }))
          : h('p', { class: 'muted center' }, room.salon ? 'Le capitaine choisit la suite…' : "En attente de l'hôte pour la suite…"));
    }

    function body() {
      if (room.status === 'offline' || room.status === 'closed') {
        return h('div', { class: 'center-stage', 'data-key': 'off' }, h('span', { class: 'loader', html: KIWI_SVG }), h('h2', { class: 'stage-title' }, 'Connexion perdue…'), h('p', { class: 'muted' }, 'On essaie de se reconnecter.'), btn("Retour à l'accueil", () => { location.hash = '#/'; }, { cls: 'ghost' }));
      }
      if (!room.state) {
        return h('div', { class: 'center-stage', 'data-key': 'load' }, h('span', { class: 'loader', html: KIWI_SVG }), h('h2', { class: 'stage-title' }, `Connexion au salon ${code}…`));
      }
      if (room.full) return h('div', { class: 'center-stage', 'data-key': 'full' }, h('h2', { class: 'stage-title' }, 'Salon plein (10 joueurs max)'), btn("Retour à l'accueil", () => { location.hash = '#/'; }, { cls: 'primary' }));
      const s = room.state;
      if (s.phase === 'lobby') return lobby();
      if (s.phase === 'intro') return countdown();
      if (s.phase === 'results' && s.results) return results();
      const gm = GAMES[s.game];
      return h('div', { class: `game-wrap ${room.isScreen ? 'tv' : room.salon ? 'pad' : ''}`, 'data-key': `game-${s.game}-${s.matchId}`, style: { '--c': gm.color } }, gm.view(v));
    }

    function draw() {
      raf = 0;
      if (!page.isConnected) return;
      const root = render(page, h('div', { class: 'room', 'data-key': 'room' }, bar(), h('div', { class: 'room-body' }, body())));
      for (const qr of root.querySelectorAll('.tv-qr, .invite-qr')) {
        if (!qr.dataset.done) { qr.dataset.done = '1'; qrSVG(link()).then((svg) => { qr.innerHTML = svg || `<span class="tv-qr-fallback">${code}</span>`; }); }
      }
      const s = room.state;
      if (!s) return;
      const gm = GAMES[s.game];
      // on n'annonce rien de ce qui s'est passé avant notre arrivée
      if (!primed) { primed = true; lastSplash = s.phase === 'game' ? (gm.splash?.(v)?.key ?? null) : null; if (s.phase === 'results') lastMatch = s.matchId; if (s.phase === 'intro') lastIntro = s.matchId; }
      // un jeu qui change l'ambiance (fond, sons) la rend quand la partie se termine
      if (s.phase !== 'game') GAME_LIST.forEach((x) => x.idle?.());
      if (s.phase === 'game') {
        gm.after?.(v, root);
        const sp = gm.splash?.(v);
        if (sp && sp.key !== lastSplash) { lastSplash = sp.key; splash({ ...sp, color: sp.color || gm.color }); sfx.whoosh(); }
      }
      if (s.phase !== lastPhase) { lastPhase = s.phase; page.closest('.view')?.scrollTo({ top: 0 }); autofocus(root); }
      if (s.phase === 'intro' && s.matchId !== lastIntro) {
        lastIntro = s.matchId; lastSplash = null;
        const elapsed = INTRO_MS - Math.max(0, room.remaining(s.introUntil));
        timers.forEach(clearTimeout);
        timers = [0, 900, 1800, 2700].map((t, i) => (t >= elapsed - 100 ? setTimeout(() => { if (i < 3) { sfx.count(); buzz(15); } else { sfx.go(); buzz([30, 40, 60]); } }, t - elapsed) : null));
      }
      if (s.phase === 'results' && s.matchId && s.matchId !== lastMatch) {
        lastMatch = s.matchId;
        const winners = s.results.winners || [s.results.ranking[0]?.id];
        const won = winners.includes(me.id);
        if (s.results.ranking.some((x) => x.id === me.id)) store.addResult(s.game, won);
        splash({ title: 'Fin de partie !', sub: gm.name, color: gm.color, ms: 1300 });
        sfx.whoosh();
        timers.push(setTimeout(() => { if (won) { sfx.win(); confetti(180); buzz([40, 60, 40, 60, 80]); } else sfx.pop(); }, 1100));
      }
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(draw); }

    async function leave() {
      const ok = room.isScreen
        ? await confirmBox("Fermer l'écran du salon ?", 'Les joueurs pourront continuer sur leurs téléphones.', 'Fermer')
        : await confirmBox('Quitter le salon ?', room.state?.phase === 'game' ? 'La partie continue sans toi.' : null, 'Quitter');
      if (ok) { sfx.leave(); leaveGuard.ok = true; location.hash = '#/'; }
    }
    v.leave = leave;

    room.on('state', schedule).on('players', schedule).on('status', schedule)
      .on('joined', (p) => { sfx.pop(); toast(p.role === 'screen' ? "Un écran TV s'est connecté : regardez-le !" : `${p.name} a rejoint le salon`); })
      .on('left', (p) => { sfx.leave(); toast(p.role === 'screen' ? "L'écran TV s'est déconnecté" : `${p.name} a quitté le salon`); })
      .on('host', () => toast("Tu es maintenant l'hôte du salon"))
      .on('hello', () => { if (room.state?.phase === 'game') GAMES[room.state.game].onHello?.(v); })
      .on('fx', (f) => {
        if (f.t === 'emote') {
          sfx.emote();
          const el = page.querySelector(`.lobby [data-pid="${f.from}"] .pchip-av`) || page.querySelector(`.bar-av[data-pid="${f.from}"]`);
          bubbleAt(el, String(f.e).slice(0, 12));
        } else if (room.state?.phase === 'game') GAMES[room.state.game].onFx?.(v, f);
      });
    room.connect(game);
    if (!tv) store.addRecentRoom(code);
    leaveGuard.ok = false;
    // L'écran ne se met pas en veille tant qu'on est dans le salon (téléphones et TV)
    let lock = null;
    const wake = async () => { try { if ('wakeLock' in navigator && document.visibilityState === 'visible' && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch { /* refusé */ } };
    const onVisWake = () => { if (document.visibilityState === 'visible') wake(); };
    wake();
    document.addEventListener('visibilitychange', onVisWake);
    // Bouton/geste « retour » du téléphone : on reste dans le salon et on demande
    // confirmation si une partie est en cours (sinon retour à l'accueil).
    const roomHash = location.hash;
    history.pushState({ kiwiRoom: code }, '', location.href);
    const onPop = async () => {
      // un changement d'adresse (lien, menu…) est géré par le routeur ; ici seulement le « retour »
      if (leaveGuard.ok || !page.isConnected || location.hash !== roomHash) return;
      const busy = ['game', 'intro'].includes(room.state?.phase);
      const ok = !busy || await confirmBox('Quitter la partie ?', 'La partie continuera sans toi.', 'Quitter');
      if (ok) { leaveGuard.ok = true; location.hash = '#/'; } else history.pushState({ kiwiRoom: code }, '', location.href);
    };
    window.addEventListener('popstate', onPop);
    draw();
    return () => {
      GAME_LIST.forEach((x) => x.idle?.());
      room.leave(); currentRoom = null; cancelAnimationFrame(raf); timers.forEach(clearTimeout);
      document.querySelectorAll('.splash').forEach((x) => x.remove());
      document.removeEventListener('visibilitychange', onVisWake);
      window.removeEventListener('popstate', onPop);
      lock?.release().catch(() => {});
    };
  },
};
