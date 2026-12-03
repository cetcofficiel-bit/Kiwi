// Adaptateurs : chaque jeu Kiwi décrit ici ce que voit et peut faire un joueur NumWorks,
// avec les éléments génériques de protocol.js (texte, choix, saisie, curseur, cartes,
// toile…). L'hôte Kiwi reste seul juge : on ne fait qu'appeler room.act() comme le
// ferait un téléphone. Seules les informations de CE joueur sont envoyées (son rôle,
// son mot, sa main), jamais l'état secret des autres.
import { W, WF, TS, IF, UI, CARD_COLORS } from './protocol.js';
import { unpack } from '../js/ui.js';
import { ROLES } from '../js/games/wolf.js';
import { playable, COLORS as CARD_HEX } from '../js/games/cards.js';

const td = new TextDecoder();
export const argText = (args) => td.decode(Uint8Array.from(args));

const text = (t, style = TS.NORMAL, color = null) => ({ k: W.TEXT, style, color, text: t });
const button = (id, label, active = true) => ({ k: W.BUTTON, id, flags: active ? WF.ACTIVE : 0, label });
const rows = (items) => ({ k: W.ROWS, items });
const choices = (id, items, { active = true, numbered = true, grid = false, selected = null, done = false } = {}) => ({
  k: W.CHOICES, id, items, selected: selected ?? 0xff,
  flags: (active ? WF.ACTIVE : 0) | (numbered ? WF.NUMBERED : 0) | (grid ? WF.GRID : 0) | (done ? WF.DONE : 0),
});
const input = (id, placeholder, { mode = 0, maxLen = 24, unit = '' } = {}) => ({ k: W.INPUT, id, flags: WF.ACTIVE, mode, maxLen, placeholder, unit });

const fmtNum = (v) => (Math.round(v * 100) / 100).toLocaleString('fr-FR');

// Liste de joueurs à choisir (cible, vote…)
function playerItems(c, ids, { me = true } = {}) {
  return ids.map((id) => ({ label: c.name(id), color: c.P(id).color, flags: id === c.me && me ? IF.ME : 0 }));
}

// Classement par points de la partie
function scoreRows(c, ids, gained = {}, { limit = 8 } = {}) {
  const sc = c.s.scores || {};
  return rows([...ids].sort((a, b) => (sc[b] || 0) - (sc[a] || 0)).slice(0, limit).map((id) => ({
    label: c.name(id), color: c.P(id).color,
    right: gained[id] != null ? `+${gained[id]}` : `${sc[id] || 0} pts`,
    flags: (id === c.me ? IF.ME | IF.BOLD : 0) | (gained[id] ? IF.GOOD : 0),
  })));
}

// ---------------------------------------------------------------- Quiz Express
const QUIZ_COLORS = ['#F0466A', '#4C8DFF', '#E89A00', '#1FA774'];
const quiz = {
  view(c) {
    const g = c.g;
    const mine = g.answers[c.me];
    const sub = `Question ${g.i + 1}/${g.n} · ${g.q.category || ''}`;
    if (g.phase === 'q') {
      const playing = g.players.includes(c.me);
      return {
        key: `quiz-${g.i}-q`, sub, deadline: g.deadline, total: g.time,
        widgets: [
          text(g.q.question, TS.CARD),
          choices(1, g.q.answers.map((a, i) => ({ label: a, color: QUIZ_COLORS[i] })), { active: playing && !mine, grid: true, selected: mine?.c, done: !!mine }),
          text(mine ? 'Réponse envoyée ! On attend les autres…' : playing ? 'Touches 1 à 4, ou flèches puis OK' : 'Tu regardes cette partie', TS.MUTED),
          text(`${Object.keys(g.answers).length} / ${g.players.length} ont répondu`, TS.MUTED),
        ],
      };
    }
    const right = mine && mine.c === g.correct;
    return {
      key: `quiz-${g.i}-r`, sub, deadline: g.until,
      widgets: [
        text(right ? `Bonne réponse ! +${g.gained[c.me] || 0}` : mine ? 'Raté…' : 'Pas de réponse', right ? TS.GOOD : TS.BAD),
        choices(1, g.q.answers.map((a, i) => ({ label: a, color: QUIZ_COLORS[i], flags: i === g.correct ? IF.GOOD : mine?.c === i ? IF.BAD : IF.DISABLED })), { active: false, grid: true }),
        scoreRows(c, g.players, g.gained),
      ],
    };
  },
  act(c, a) {
    if (a.type === UI.CHOOSE && a.id === 1) c.room.act('answer', a.args[0]);
  },
};

// ---------------------------------------------------------------- Pile Poil
const pilepoil = {
  view(c) {
    const g = c.g;
    const q = g.all[g.i];
    const unit = q.unit || '';
    const mine = g.answers[c.me];
    const sub = `Question ${g.i + 1}/${g.n} · ${q.category || ''}`;
    if (g.phase === 'q') {
      const playing = g.players.includes(c.me);
      return {
        key: `pp-${g.i}-q`, sub, deadline: g.deadline, total: g.time,
        widgets: [
          text(q.question, TS.CARD),
          mine != null ? text(`Ta réponse : ${fmtNum(mine)} ${unit}`, TS.GOOD)
            : playing ? input(1, unit ? `Ton estimation (${unit})` : 'Une année', { mode: 1, maxLen: 14, unit }) : text('Tu regardes cette partie', TS.MUTED),
          text(mine != null ? 'On attend les autres…' : 'Chiffres, point pour les décimales, puis EXE', TS.MUTED),
        ],
      };
    }
    const sorted = Object.entries(g.answers).sort((a, b) => Math.abs(a[1] - g.truth) - Math.abs(b[1] - g.truth));
    return {
      key: `pp-${g.i}-r`, sub, deadline: g.until,
      widgets: [
        text(`Réponse : ${fmtNum(g.truth)} ${unit}`, TS.GOOD),
        g.exact.includes(c.me) ? text('Pile poil ! +300 de bonus', TS.LARGE, '#E8569B') : null,
        rows(sorted.slice(0, 8).map(([id, v]) => ({ label: `${c.name(id)} : ${fmtNum(v)}`, color: c.P(id).color, right: `+${g.gained[id] || 0}`, flags: (id === c.me ? IF.ME | IF.BOLD : 0) | (g.best?.includes(id) ? IF.GOOD : 0) }))),
        sorted.length ? null : text("Personne n'a répondu à temps !", TS.MUTED),
      ],
    };
  },
  act(c, a) {
    if (a.type !== UI.TEXT || a.id !== 1) return null;
    const v = Number(String(a.text).replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(v)) return 'Tape un nombre';
    c.room.act('guess', v);
    return null;
  },
};

// ---------------------------------------------------------------- Même Onde
const onde = {
  view(c) {
    const g = c.g;
    const guide = g.order[g.turn];
    const isGuide = guide === c.me;
    const [left, right] = g.specs[g.turn];
    const sub = `Tour ${g.turn + 1}/${g.order.length} · guide : ${c.name(guide)}`;
    const marks = Object.entries(g.guesses).filter(([id]) => id !== c.me || g.phase !== 'guess').map(([id, v]) => ({ v, color: c.P(id).color }));
    const slider = (opts) => ({ k: W.SLIDER, id: 3, left, right, marks, value: g.guesses[c.me] ?? 50, ...opts });
    if (g.phase === 'clue') {
      return {
        key: `onde-${g.turn}-clue`, sub, deadline: g.deadline, total: 60000,
        widgets: isGuide
          ? [text("Tu es le guide ! Place la cible avec un indice (mot, objet, personne…)", TS.SECRET),
            slider({ target: unpack(g.secret), flags: 0 }),
            input(2, 'Ton indice', { maxLen: 40 })]
          : [text(`${c.name(guide)} cherche un indice…`, TS.LARGE), slider({ flags: 0 })],
      };
    }
    if (g.phase === 'guess') {
      const locked = !!g.locked[c.me];
      return {
        key: `onde-${g.turn}-guess`, sub, deadline: g.deadline, total: 45000,
        widgets: [
          text(`« ${g.clue} »`, TS.CARD),
          isGuide ? slider({ target: unpack(g.secret), flags: 0 }) : slider({ flags: locked ? WF.DONE : WF.ACTIVE }),
          text(isGuide ? 'Les autres placent leur curseur…' : locked ? 'Validé ! On attend les autres…' : 'Gauche / Droite pour viser, OK pour valider', TS.MUTED),
        ],
      };
    }
    const gainedMe = g.gained[c.me] || 0;
    return {
      key: `onde-${g.turn}-reveal`, sub, deadline: g.until,
      widgets: [
        text(g.skipped ? 'Le guide est parti : tour passé' : `Indice « ${g.clue} » · ${isGuide ? 'tu gagnes' : 'toi'} +${gainedMe}`, gainedMe ? TS.GOOD : TS.BAD),
        { k: W.SLIDER, id: 3, left, right, marks, value: 50, target: g.target, flags: 0 },
        rows(Object.entries(g.guesses).sort((a, b) => Math.abs(a[1] - g.target) - Math.abs(b[1] - g.target)).slice(0, 8).map(([id, v]) => ({
          label: c.name(id), color: c.P(id).color, right: `+${g.gained[id] || 0}`, flags: id === c.me ? IF.ME | IF.BOLD : 0,
        }))),
      ],
    };
  },
  act(c, a) {
    if (a.type === UI.TEXT && a.id === 2) {
      const [left, right] = c.g.specs[c.g.turn];
      const t = a.text.trim();
      if (!t) return null;
      if (t.toLowerCase().includes(left.toLowerCase()) || t.toLowerCase().includes(right.toLowerCase())) return 'Pas les mots du spectre !';
      c.room.act('clue', t);
    }
    if (a.type === UI.SLIDE && a.id === 3) c.room.act('move', a.args[0]);
    if (a.type === UI.PRESS && a.id === 3) { if (a.args.length) c.room.act('move', a.args[0]); c.room.act('lock'); }
    return null;
  },
};

// ---------------------------------------------------------------- Undercover
const undercover = {
  view(c) {
    const g = c.g;
    const sec = unpack(g.secret) || { roles: {} };
    const word = sec.roles[c.me] === 'u' ? sec.und : sec.civil;
    const alive = g.alive.includes(c.me);
    const sub = `Manche ${g.round} · ${g.alive.length} en jeu`;
    const clueRows = (round) => (g.clues[round] || []).map((x) => ({ label: c.name(x.id), color: c.P(x.id).color, right: x.w, flags: x.id === c.me ? IF.ME : 0 }));
    const myWord = word ? text(`Ton mot : ${word}`, TS.SECRET) : null;
    if (g.phase === 'reveal') {
      return {
        key: 'uc-reveal', sub: 'Mémorise ton mot', deadline: g.deadline, total: 45000,
        widgets: [myWord, text("Attention : l'undercover a un mot proche… et il ne le sait pas forcément !", TS.MUTED),
          g.ready[c.me] ? text('Prêt ! On attend les autres…', TS.GOOD) : button(1, 'Je suis prêt')],
      };
    }
    if (!alive && g.phase !== 'out') return { key: `uc-dead-${g.phase}-${g.round}`, sub, deadline: g.deadline, widgets: [text('Tu es éliminé : regarde la suite sans rien dire !', TS.BAD), myWord, rows(clueRows(g.round))] };
    if (g.phase === 'clue') {
      const cur = g.alive[g.turn];
      const prev = g.round > 1 ? clueRows(g.round - 1) : [];
      return {
        key: `uc-clue-${g.round}-${g.turn}`, sub, deadline: g.deadline, total: 40000,
        widgets: [myWord,
          cur === c.me ? input(2, 'Ton indice (un mot)', { maxLen: 24 }) : text(`${c.name(cur)} donne un indice…`, TS.LARGE),
          rows([...clueRows(g.round), ...prev.map((r) => ({ ...r, flags: r.flags | IF.DISABLED }))])],
      };
    }
    if (g.phase === 'vote') {
      const mine = g.votes[c.me];
      const others = g.alive.filter((id) => id !== c.me);
      const count = (id) => Object.values(g.votes).filter((t) => t === id).length;
      return {
        key: `uc-vote-${g.round}`, sub: 'Qui est l’undercover ?', deadline: g.deadline, total: 45000,
        widgets: [
          choices(3, others.map((id) => ({ label: c.name(id), color: c.P(id).color, right: (g.clues[g.round] || []).find((x) => x.id === id)?.w || '', value: id })), { selected: mine ? others.indexOf(mine) : null }),
          text(mine ? `Ton vote : ${c.name(mine)} (tu peux changer)` : 'Vote pour éliminer un joueur', TS.MUTED),
          myWord,
          text(`${Object.keys(g.votes).length} / ${g.alive.length} ont voté${mine ? ` · ${count(mine)} voix contre ${c.name(mine)}` : ''}`, TS.MUTED),
        ],
      };
    }
    const o = g.lastOut;
    return {
      key: `uc-out-${g.round}`, sub, deadline: g.until,
      widgets: [text(`${c.name(o.id)} est éliminé${o.tie ? ' (égalité, tirage au sort)' : ''}`, TS.LARGE),
        text(o.role === 'u' ? "C'était l'undercover !" : "C'était un civil…", o.role === 'u' ? TS.GOOD : TS.BAD), myWord],
    };
  },
  act(c, a) {
    const g = c.g;
    if (a.type === UI.PRESS && a.id === 1) c.room.act('ready');
    if (a.type === UI.TEXT && a.id === 2) {
      const sec = unpack(g.secret) || { roles: {} };
      const word = sec.roles[c.me] === 'u' ? sec.und : sec.civil;
      const t = a.text.trim();
      const n = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
      if (!t) return null;
      if (word && n(t).includes(n(word))) return 'Pas ton mot !';
      c.room.act('clue', t);
    }
    if (a.type === UI.CHOOSE && a.id === 3 && a.value) c.room.act('vote', a.value);
    return null;
  },
};

// ---------------------------------------------------------------- Loup-Garou
const wolfTargets = (c, ids) => ids.map((id) => ({ label: c.name(id), color: c.P(id).color, value: id }));
const roleName = (r) => ROLES[r]?.name || '?';
const wolf = {
  view(c) {
    const g = c.g;
    const sec = unpack(g.sec) || { roles: {}, seen: [], wv: {} };
    const role = sec.roles[c.me];
    const alive = g.alive.includes(c.me);
    const R = ROLES[role];
    const others = g.alive.filter((id) => id !== c.me);
    const pack = Object.keys(sec.roles).filter((id) => sec.roles[id] === 'loup' && id !== c.me);
    const roleLine = R ? text(`Toi : ${R.name}${alive ? '' : ' (mort, chut !)'}`, TS.MUTED, R.color) : null;
    const base = { sub: `Nuit ${g.round} · ${g.alive.length} en vie` };
    switch (g.phase) {
      case 'roles':
        return {
          ...base, key: 'wolf-roles', sub: 'Ton rôle est secret', deadline: g.deadline, total: 45000,
          widgets: [text(`Tu es ${R?.name || '?'}`, TS.SECRET, R?.color), text(R?.short || '', TS.NORMAL),
            role === 'loup' && pack.length ? text(`Ta meute : ${pack.map(c.name).join(', ')}`, TS.BAD) : null,
            g.ready[c.me] ? text("Prêt ! On attend les autres…", TS.GOOD) : button(1, "J'ai compris")],
        };
      case 'dusk':
        return { ...base, key: `wolf-dusk-${g.round}`, deadline: g.until, widgets: [text('La nuit tombe sur le village…', TS.TITLE), text('Tout le monde ferme les yeux.', TS.MUTED), roleLine] };
      case 'night': {
        if (!alive) return { ...base, key: `wolf-night-dead-${g.round}-${g.step}`, deadline: g.deadline, widgets: [text('Tu es mort : regarde la nuit en silence', TS.SECRET), roleLine] };
        if (g.step === 'hunt') {
          if (role === 'loup') {
            const targets = g.alive.filter((id) => sec.roles[id] !== 'loup');
            const picks = pack.filter((id) => g.alive.includes(id)).map((id) => ({ label: c.name(id), color: c.P(id).color, right: sec.wv[id] ? c.name(sec.wv[id]) : '…' }));
            return {
              ...base, key: `wolf-hunt-${g.round}`, deadline: g.deadline, total: 40000,
              widgets: [text('Loups : choisissez votre victime', TS.BAD),
                choices(2, wolfTargets(c, targets), { selected: sec.wv[c.me] ? targets.indexOf(sec.wv[c.me]) : null }),
                picks.length ? rows(picks) : null],
            };
          }
          if (role === 'voy') {
            const seen = sec.seen.find((x) => x.round === g.round);
            if (seen) return { ...base, key: `wolf-seen-${g.round}`, deadline: g.deadline, widgets: [text(`${c.name(seen.id)} est ${roleName(seen.role)}`, TS.SECRET, ROLES[seen.role]?.color), text('Garde-le pour toi… ou presque !', TS.MUTED)] };
            return { ...base, key: `wolf-see-${g.round}`, deadline: g.deadline, total: 40000, widgets: [text('Voyante : qui veux-tu espionner ?', TS.SECRET), choices(3, wolfTargets(c, others))] };
          }
          return { ...base, key: `wolf-sleep-${g.round}`, deadline: g.deadline, widgets: [text('Tu dors… Les loups rôdent.', TS.SECRET), roleLine] };
        }
        // sorcière
        if (role === 'sorc' && !sec.wdone) {
          const poisonable = others;
          return {
            ...base, key: `wolf-witch-${g.round}-${sec.life ? 1 : 0}${sec.death ? 1 : 0}`, deadline: g.deadline, total: 25000,
            widgets: [text(sec.victim ? `Les loups ont attaqué ${c.name(sec.victim)}` : 'Les loups n’ont attaqué personne', TS.SECRET),
              sec.life && sec.victim && !sec.save ? button(4, `Sauver ${c.name(sec.victim)}`) : text(sec.save ? 'Potion de vie utilisée' : 'Plus de potion de vie', TS.MUTED),
              sec.death && !sec.kill ? text('Potion de mort : empoisonner…', TS.MUTED) : null,
              sec.death && !sec.kill ? choices(5, wolfTargets(c, poisonable), { numbered: false }) : null,
              button(6, 'Terminer ma nuit')],
          };
        }
        return { ...base, key: `wolf-sleep2-${g.round}`, deadline: g.deadline, widgets: [text('Tu dors… La sorcière prépare ses potions.', TS.SECRET), roleLine] };
      }
      case 'dawn':
        return {
          ...base, key: `wolf-dawn-${g.round}`, deadline: g.until,
          widgets: [text('Le jour se lève…', TS.TITLE),
            ...(g.news.length ? g.news.map((d) => text(`${c.name(d.id)} est mort${d.cause === 'poison' ? ' (empoisonné)' : ''} : ${roleName(d.role)}`, TS.BAD)) : [text("Personne n'est mort cette nuit !", TS.GOOD)]),
            roleLine],
        };
      case 'day': {
        const need = Math.floor(g.alive.length / 2) + 1;
        const skips = Object.keys(g.skip).filter((id) => g.alive.includes(id)).length;
        return {
          ...base, key: `wolf-day-${g.round}`, deadline: g.deadline, total: g.debate,
          widgets: [text('Débat ! Accusez, défendez-vous, bluffez à voix haute.', TS.LARGE),
            alive && !g.skip[c.me] ? button(7, 'Passer au vote') : text(alive ? 'Tu veux voter tout de suite' : 'Tu es mort : chut !', TS.MUTED),
            text(`${skips} / ${need} veulent voter`, TS.MUTED), roleLine,
            role === 'voy' && sec.seen.length ? rows(sec.seen.map((x) => ({ label: c.name(x.id), right: roleName(x.role), color: c.P(x.id).color }))) : null],
        };
      }
      case 'vote': {
        const mine = g.votes[c.me];
        return {
          ...base, key: `wolf-vote-${g.round}`, deadline: g.deadline, total: 50000,
          widgets: alive
            ? [text('Qui éliminer ?', TS.LARGE), choices(8, wolfTargets(c, others), { selected: mine ? others.indexOf(mine) : null }),
              text(`${Object.keys(g.votes).length} / ${g.alive.length} ont voté`, TS.MUTED), roleLine]
            : [text('Le village vote…', TS.LARGE), roleLine],
        };
      }
      case 'verdict': {
        const v = g.verdict || {};
        return {
          ...base, key: `wolf-verdict-${g.round}`, deadline: g.until,
          widgets: [v.id ? text(`${c.name(v.id)} est éliminé : ${roleName(v.role)}`, v.role === 'loup' ? TS.GOOD : TS.BAD) : text('Égalité : personne n’est éliminé', TS.LARGE), roleLine],
        };
      }
      case 'hunter':
        return {
          ...base, key: `wolf-hunter-${g.round}`, deadline: g.deadline, total: 25000,
          widgets: g.hunter === c.me
            ? [text('Tu es mort, chasseur : tire ta dernière balle !', TS.BAD), choices(9, wolfTargets(c, g.alive.filter((id) => id !== c.me)))]
            : [text(`${c.name(g.hunter)} (chasseur) vise quelqu'un…`, TS.LARGE), roleLine],
        };
      case 'shot': {
        const s = g.shotBy || {};
        return { ...base, key: `wolf-shot-${g.round}`, deadline: g.until, widgets: [text(`Le chasseur abat ${c.name(s.id)} : ${roleName(s.role)}`, TS.BAD), roleLine] };
      }
      default:
        return { ...base, key: `wolf-${g.phase}`, widgets: [roleLine] };
    }
  },
  act(c, a) {
    const CHOOSE_ACT = { 2: 'wolf', 3: 'see', 5: 'poison', 8: 'vote', 9: 'shoot' };
    const PRESS_ACT = { 1: 'ready', 4: 'save', 6: 'wdone', 7: 'skip' };
    if (a.type === UI.CHOOSE && CHOOSE_ACT[a.id] && a.value) c.room.act(CHOOSE_ACT[a.id], a.value);
    if (a.type === UI.PRESS && PRESS_ACT[a.id]) c.room.act(PRESS_ACT[a.id]);
    return null;
  },
};

// ---------------------------------------------------------------- Carte Folle
const CARD_ORDER_C = 'rygbw', CARD_ORDER_V = '0123456789SRDWF';
const sortHand = (hand) => [...hand].sort((a, b) => CARD_ORDER_C.indexOf(a.c) - CARD_ORDER_C.indexOf(b.c) || CARD_ORDER_V.indexOf(a.v) - CARD_ORDER_V.indexOf(b.v));
const cards = {
  view(c) {
    const g = c.g;
    const sec = unpack(g.sec) || { hands: {} };
    const hand = sortHand(sec.hands[c.me] || []);
    const cur = g.order[g.turn];
    const myTurn = cur === c.me && g.phase === 'play';
    const counts = g.order.map((id) => ({ label: c.name(id), color: c.P(id).color, right: `${g.counts?.[id] ?? '?'} carte${(g.counts?.[id] ?? 0) > 1 ? 's' : ''}${g.said?.[id] ? ' · Folle !' : ''}`, flags: (id === cur ? IF.BOLD | IF.GOOD : 0) | (id === c.me ? IF.ME : 0) }));
    if (g.phase === 'round') {
      const w = g.roundWin || {};
      return {
        key: `cards-round-${g.roundNo}`, sub: `Manche ${g.roundNo}/${g.rounds}`, deadline: g.until,
        widgets: [text(`${c.name(w.id)} gagne la manche ! +${w.pts || 0}`, w.id === c.me ? TS.GOOD : TS.LARGE),
          rows(Object.entries(g.reveal || {}).map(([id, r]) => ({ label: c.name(id), color: c.P(id).color, right: `${r.cards.length} c. · ${r.pts} pts` })))],
      };
    }
    const isPlayable = (card) => myTurn && playable(card, g) && (!g.pending || card.i === sec.drawnI);
    const catchable = g.order.filter((id) => id !== c.me && g.counts?.[id] === 1 && !g.said?.[id] && Date.now() - (g.oneAt?.[id] || 0) >= 1500);
    const last = g.ev?.[g.ev.length - 1];
    return {
      key: `cards-play-${g.roundNo}`, sub: myTurn ? (g.pending ? 'Tu as pioché une carte jouable' : 'À toi de jouer !') : `Au tour de ${c.name(cur)}`,
      deadline: g.deadline, total: g.pending ? 12000 : 25000,
      widgets: [
        { k: W.CARD, card: g.top, color: g.color, dir: g.dir, deck: g.left, info: last ? eventText(c, last) : '' },
        { k: W.HAND, id: 1, flags: myTurn ? WF.ACTIVE : 0, cards: hand.map((card) => ({ ...card, ok: isPlayable(card) })) },
        myTurn && !g.pending ? button(2, 'Piocher') : null,
        myTurn && g.pending === c.me ? button(3, 'Garder la carte') : null,
        hand.length <= 2 && !g.said?.[c.me] ? button(4, 'Folle !') : null,
        catchable.length ? choices(5, catchable.map((id) => ({ label: `Contrer ${c.name(id)} (+2)`, color: c.P(id).color, value: id })), { numbered: false }) : null,
        rows(counts),
      ],
    };
  },
  act(c, a) {
    const g = c.g;
    if (a.type === UI.CARD && a.id === 1) {
      const [i, color] = a.args;
      const data = { i };
      if (color != null && color < 4) data.color = CARD_COLORS[color];
      c.room.act('play', data);
    }
    if (a.type === UI.PRESS && a.id === 2) c.room.act('draw');
    if (a.type === UI.PRESS && a.id === 3) c.room.act('keep');
    if (a.type === UI.PRESS && a.id === 4) c.room.act('folle');
    if (a.type === UI.CHOOSE && a.id === 5 && a.value) c.room.act('catch', a.value);
    return null;
  },
};
const CARD_NAMES = { D: '+2', R: 'Inversion', S: 'Passe', W: 'Joker', F: 'Joker +4' };
function eventText(c, e) {
  const n = (id) => c.name(id);
  switch (e.t) {
    case 'play': return `${n(e.by)} pose ${e.card.c === 'w' ? CARD_NAMES[e.card.v] : `${CARD_NAMES[e.card.v] || e.card.v}`}`;
    case 'draw': return `${n(e.by)} pioche ${e.n}`;
    case 'folle': return `${n(e.by)} crie Folle !`;
    case 'catch': return `${n(e.by)} contre ${n(e.to)} : +${e.n}`;
    case 'skip': return `${n(e.to)} passe son tour`;
    case 'rev': return 'Changement de sens !';
    case 'deal': return 'Nouvelle donne';
    default: return '';
  }
}

// ---------------------------------------------------------------- Gribouille
const draw = {
  view(c) {
    const g = c.g;
    const drawer = g.order[g.turn];
    const isDrawer = drawer === c.me;
    const sub0 = `Tour ${g.turn + 1}/${g.order.length}`;
    if (g.phase === 'choose') {
      const words = unpack(g.choices) || [];
      return {
        key: `draw-${g.turn}-choose`, sub: sub0, deadline: g.deadline, total: 15000,
        widgets: isDrawer ? [text('À toi de dessiner ! Choisis ton mot', TS.LARGE), choices(1, words.map((w) => ({ label: w })))]
          : [text(`${c.name(drawer)} choisit un mot…`, TS.LARGE), scoreRows(c, g.order.filter((id, i, a) => a.indexOf(id) === i))],
      };
    }
    if (g.phase === 'draw') {
      const found = c.me in g.guessed;
      const last = [...g.chat].reverse().find((m) => m.id === c.me);
      const hint = [...g.hint].map((ch) => (ch === '_' ? '_' : ch === ' ' ? ' ' : ch)).join(' ');
      return {
        key: `draw-${g.turn}-draw`,
        sub: isDrawer ? `Dessine : ${unpack(g.word)}` : found ? `Trouvé ! +${g.guessed[c.me]}` : last?.kind === 'close' ? `Tout proche ! ${hint}` : hint,
        deadline: g.deadline, total: g.time,
        widgets: [{ k: W.CANVAS, id: 2, flags: isDrawer ? WF.ACTIVE : 0 },
          isDrawer ? null : found ? text(`Bravo ! ${Object.keys(g.guessed).length} ont trouvé`, TS.GOOD) : input(3, 'Ta réponse', { maxLen: 40 })],
        canvas: true,
      };
    }
    return {
      key: `draw-${g.turn}-end`, sub: sub0, deadline: g.until,
      widgets: [text(`C'était : ${unpack(g.word)}`, TS.GOOD), g.endWhy ? text(g.endWhy, TS.MUTED) : null,
        scoreRows(c, g.order.filter((id, i, a) => a.indexOf(id) === i), g.guessed)],
    };
  },
  act(c, a) {
    if (a.type === UI.CHOOSE && a.id === 1) c.room.act('choose', a.args[0]);
    if (a.type === UI.TEXT && a.id === 3 && a.text.trim()) c.room.act('guess', a.text.trim());
    return null;
  },
};

export const ADAPTERS = { quiz, pilepoil, onde, undercover, wolf, cards, draw };
export const DRAW_SIZES = [4, 9, 18];
export { CARD_HEX };
