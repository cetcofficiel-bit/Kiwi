// LOUP-GAROU : chaque nuit, les loups dévorent un villageois ; chaque jour,
// le village débat puis vote pour éliminer un suspect. Rôles : Loup-Garou,
// Villageois, Voyante, Sorcière, Chasseur. Ambiance nuit/jour animée et sonore.
import { h, icon } from '../dom.js';
import { shuffle } from '../content.js';
import { timer, btn, pack, unpack, I } from '../ui.js';
import { avatar } from '../avatar.js';
import { sfx, buzz } from '../sfx.js';
import { confetti } from '../fx.js';
import { ambience, howl, bell, shot, potion, rooster, heartbeat } from '../ambience.js';

const ROLES_MS = 45000, DUSK_MS = 4500, HUNT_MS = 40000, WITCH_MS = 25000, DAWN_MS = 6500,
  VOTE_MS = 50000, VERDICT_MS = 7000, HUNTER_MS = 25000, SHOT_MS = 6000, MIN_HUNT = 9000;

export const ROLES = {
  loup: {
    name: 'Loup-Garou', plural: 'Loups-Garous', team: 'w', color: '#C2304F',
    short: 'Chaque nuit, avec ta meute, choisis une victime. Le jour, fais-toi passer pour un villageois.',
    art: '<svg viewBox="0 0 100 100"><path d="M50 92 22 60 16 10l22 24h24l22-24-6 50z" fill="#5B5F7E"/><path d="M22 20l12 14-8 6zM78 20 66 34l8 6z" fill="#F0466A" opacity=".7"/><path d="M50 92 36 66h28z" fill="#8E92B4"/><ellipse cx="37" cy="52" rx="7" ry="4.5" fill="#FFD23F"/><ellipse cx="63" cy="52" rx="7" ry="4.5" fill="#FFD23F"/><path d="M37 49v7M63 49v7" stroke="#1E2235" stroke-width="2.6" stroke-linecap="round"/><path d="M43 74h14l-7 9z" fill="#1E2235"/><path d="M42 86l3-5 3 5M52 86l3-5 3 5" fill="#fff"/></svg>',
  },
  vill: {
    name: 'Villageois', plural: 'Villageois', team: 'v', color: '#2F9E5B',
    short: "Pas de pouvoir. Ton arme : ton flair et ta voix au moment du vote.",
    art: '<svg viewBox="0 0 100 100"><circle cx="50" cy="60" r="24" fill="#F6C9A0"/><ellipse cx="50" cy="42" rx="38" ry="9" fill="#E0B04A"/><path d="M30 42q2-22 20-22t20 22z" fill="#F2C55C"/><rect x="30" y="34" width="40" height="6" rx="3" fill="#C2304F"/><circle cx="42" cy="60" r="3.4" fill="#1E3A2F"/><circle cx="58" cy="60" r="3.4" fill="#1E3A2F"/><path d="M42 70q8 6 16 0" stroke="#1E3A2F" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
  },
  voy: {
    name: 'Voyante', plural: 'Voyantes', team: 'v', color: '#7C5CE0',
    short: 'Chaque nuit, tu découvres le vrai rôle d\'un joueur. Aide le village sans te faire repérer.',
    art: '<svg viewBox="0 0 100 100"><path d="M28 86h44l-6-14H34z" fill="#8A5A3B"/><circle cx="50" cy="46" r="30" fill="#B9A6FF"/><circle cx="50" cy="46" r="30" fill="url(#vg)"/><defs><radialGradient id="vg" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".45" stop-color="#C9B8FF" stop-opacity=".2"/><stop offset="1" stop-color="#5B3FC4" stop-opacity=".9"/></radialGradient></defs><path d="M50 32l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#fff"/><circle cx="66" cy="58" r="2.5" fill="#fff"/><circle cx="36" cy="60" r="1.8" fill="#fff"/></svg>',
  },
  sorc: {
    name: 'Sorcière', plural: 'Sorcières', team: 'v', color: '#1FA774',
    short: 'Deux potions pour toute la partie : une pour sauver la victime des loups, une pour tuer quelqu\'un.',
    art: '<svg viewBox="0 0 100 100"><path d="M12 70q30-10 62 0l-20-12L46 10 30 60z" fill="#3B2A6B"/><path d="M30 58q14-5 26 0" stroke="#FFB020" stroke-width="6" fill="none"/><path d="M44 30l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#FFE27A"/><path d="M74 62h10v8l8 14a4 4 0 0 1-4 6H70a4 4 0 0 1-4-6l8-14z" fill="#5EEAD4"/><rect x="72" y="56" width="14" height="7" rx="2" fill="#8A5A3B"/><circle cx="76" cy="80" r="2.4" fill="#fff"/><circle cx="82" cy="75" r="1.6" fill="#fff"/></svg>',
  },
  chas: {
    name: 'Chasseur', plural: 'Chasseurs', team: 'v', color: '#D97A1E',
    short: 'Si tu meurs, tu tires une dernière balle : tu emportes un joueur de ton choix avec toi.',
    art: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="32" fill="none" stroke="#fff" stroke-width="7"/><circle cx="50" cy="50" r="16" fill="none" stroke="#fff" stroke-width="5"/><path d="M50 8v22M50 70v22M8 50h22M70 50h22" stroke="#fff" stroke-width="6" stroke-linecap="round"/><circle cx="50" cy="50" r="6" fill="#F0466A"/></svg>',
  },
};

// Composition selon le nombre de joueurs
export function composition(n) {
  const wolves = n >= 10 ? 3 : n >= 8 ? 2 : 1;
  const list = [...Array(wolves).fill('loup'), 'voy', 'sorc', 'chas'];
  while (list.length < n) list.push('vill');
  return list.slice(0, n);
}

const VILLAGE = '<svg viewBox="0 -34 230 124" aria-hidden="true"><g class="hs"><path d="M0 50 26 26l26 24v40H0z"/><path d="M64 30h44v60H64z"/><path d="M76 -2h20v34H76z"/><path d="M76 -2l10-30 10 30z"/><path d="M118 56l24-22 24 22v34h-48z"/><circle cx="186" cy="52" r="18"/><path d="M183 66h6v24h-6z"/><circle cx="214" cy="62" r="13"/><path d="M211 72h6v18h-6z"/></g><g class="win"><rect x="12" y="58" width="10" height="10" rx="2"/><rect x="30" y="58" width="10" height="10" rx="2"/><path d="M80 90V68a6 6 0 0 1 12 0v22z"/><circle cx="86" cy="12" r="5"/><rect x="134" y="62" width="10" height="10" rx="2"/></g></svg>';

const RULES_STEPS = [
  ['La nuit', 'Tout le monde baisse les yeux. Les loups choisissent une victime, la voyante espionne un joueur, la sorcière utilise ses potions.'],
  ['Le matin', 'On découvre qui est mort cette nuit, et son rôle.'],
  ['Le jour', 'Débattez à voix haute : accusez, défendez-vous, bluffez !'],
  ['Le vote', 'Chacun vote contre un suspect. Le plus voté est éliminé. En cas d\'égalité, personne ne meurt.'],
];

let flipped = false;
let peek = false;
let poisonMode = false;
let lastKey = '';
let lastBody = '';
let stars = [];

export default {
  id: 'wolf', name: 'Loup-Garou', color: '#6C4CE0', min: 6, max: 10, tag: 'Bluff · 6 à 10',
  desc: 'La nuit, les loups dévorent un villageois. Le jour, le village vote pour démasquer les loups. Qui ment ?',
  icon: '<svg viewBox="0 0 100 100"><path d="M70 12a32 32 0 1 0 22 50A26 26 0 0 1 70 12z" fill="#FFE27A"/><path d="M18 70l8-22 10 12h28l10-12 8 22-10 18H28z" fill="#fff"/><circle cx="40" cy="72" r="4" fill="#6C4CE0"/><circle cx="60" cy="72" r="4" fill="#6C4CE0"/></svg>',
  settings: [{ key: 'debate', label: 'Temps de débat', options: [2, 3, 5], def: 3, unit: ' min' }],

  async start(ctx) {
    flipped = false; peek = false; poisonMode = false;
    const ids = shuffle(ctx.ids);
    const deck = shuffle(composition(ids.length));
    const roles = Object.fromEntries(ids.map((id, i) => [id, deck[i]]));
    return {
      ids, participants: ids, alive: [...ids], round: 1, phase: 'roles', step: null,
      deadline: ctx.now + ROLES_MS, ready: {}, comp: composition(ids.length), debate: (ctx.settings.debate || 3) * 60000,
      deaths: [], news: [], votes: {}, skip: {}, verdict: null, hunter: null, then: null, shotBy: null,
      sec: pack({ roles, life: true, death: true, seen: [], wv: {}, sp: null, victim: null, save: false, kill: null, wdone: false }),
    };
  },

  action(ctx, from, type, data) {
    const g = ctx.g;
    const sec = unpack(g.sec);
    const role = sec.roles[from];
    const alive = g.alive.includes(from);
    const target = typeof data === 'string' && g.alive.includes(data) ? data : null;
    if (type === 'ready' && g.phase === 'roles' && g.ids.includes(from)) { g.ready[from] = true; return true; }
    // le chasseur tire alors qu'il est déjà mort
    if (type === 'shoot' && g.phase === 'hunter' && g.hunter === from && data !== from && g.alive.includes(data)) return fire(ctx, data);
    if (!alive) return false;
    if (g.phase === 'night' && g.step === 'hunt') {
      if (type === 'wolf' && role === 'loup' && target && sec.roles[target] !== 'loup') { sec.wv[from] = target; return save(g, sec); }
      if (type === 'see' && role === 'voy' && !sec.sp && target && target !== from) {
        sec.sp = target; sec.seen.push({ id: target, role: sec.roles[target], round: g.round });
        return save(g, sec);
      }
    }
    if (g.phase === 'night' && g.step === 'witch' && role === 'sorc' && !sec.wdone) {
      if (type === 'save' && sec.life && sec.victim) { sec.life = false; sec.save = true; return save(g, sec); }
      if (type === 'poison' && sec.death && target && target !== from) { sec.death = false; sec.kill = target; return save(g, sec); }
      if (type === 'wdone') { sec.wdone = true; return save(g, sec); }
    }
    if (type === 'skip' && g.phase === 'day') { g.skip[from] = true; return true; }
    if (type === 'vote' && g.phase === 'vote' && target && target !== from) { g.votes[from] = target; return true; }
    return false;
  },

  tick(ctx) {
    const g = ctx.g, now = ctx.now;
    // joueurs partis : ils quittent le village (rôle révélé)
    const gone = g.alive.filter((id) => !ctx.ids.includes(id));
    if (gone.length) {
      const sec = unpack(g.sec);
      gone.forEach((id) => kill(g, sec, id, 'left'));
      if (g.phase === 'hunter' && gone.includes(g.hunter)) { g.hunter = null; return proceed(ctx); }
      const w = winner(g, sec);
      if (w) return end(ctx, w);
      return true;
    }
    const sec = unpack(g.sec);
    switch (g.phase) {
      case 'roles':
        if (g.ids.filter((id) => ctx.ids.includes(id)).every((id) => g.ready[id]) || now >= g.deadline) return dusk(g, now);
        return false;
      case 'dusk':
        if (now >= g.until) { g.phase = 'night'; g.step = 'hunt'; g.stepAt = now; g.deadline = now + HUNT_MS; return true; }
        return false;
      case 'night':
        if (g.step === 'hunt') {
          const wolves = g.alive.filter((id) => sec.roles[id] === 'loup');
          const picks = wolves.map((id) => sec.wv[id]);
          const agreed = picks.length && picks.every((t) => t && t === picks[0]);
          const seerDone = !g.alive.some((id) => sec.roles[id] === 'voy') || sec.sp;
          if (now >= g.deadline || (now - g.stepAt >= MIN_HUNT && agreed && seerDone)) {
            sec.victim = pickVictim(wolves.map((id) => sec.wv[id]).filter((t) => g.alive.includes(t)));
            save(g, sec);
            if (g.alive.some((id) => sec.roles[id] === 'sorc')) { g.step = 'witch'; g.stepAt = now; g.deadline = now + WITCH_MS; return true; }
            return dawn(ctx, sec);
          }
          return false;
        }
        if (now >= g.deadline || sec.wdone || (!sec.life && !sec.death && now - g.stepAt > 6000)) return dawn(ctx, sec);
        return false;
      case 'dawn':
      case 'verdict':
      case 'shot':
        if (now >= g.until) return proceed(ctx);
        return false;
      case 'day': {
        const need = Math.floor(g.alive.length / 2) + 1;
        if (now >= g.deadline || Object.keys(g.skip).filter((id) => g.alive.includes(id)).length >= need) {
          g.phase = 'vote'; g.votes = {}; g.deadline = now + VOTE_MS; return true;
        }
        return false;
      }
      case 'vote': {
        if (now < g.deadline && !g.alive.every((id) => g.votes[id])) return false;
        const count = {};
        Object.entries(g.votes).forEach(([v, t]) => { if (g.alive.includes(v) && g.alive.includes(t)) count[t] = (count[t] || 0) + 1; });
        const max = Math.max(0, ...Object.values(count));
        const top = Object.keys(count).filter((id) => count[id] === max);
        if (top.length === 1) {
          kill(g, sec, top[0], 'vote');
          g.verdict = { id: top[0], role: sec.roles[top[0]], votes: max };
        } else g.verdict = { id: null, tie: top.length > 1 };
        save(g, sec);
        g.phase = 'verdict'; g.until = now + VERDICT_MS; g.then = 'dusk';
        return true;
      }
      case 'hunter':
        if (now >= g.deadline) {
          const pool = g.alive.filter((id) => id !== g.hunter);
          return pool.length ? fire(ctx, pool[(Math.random() * pool.length) | 0], true) : proceed(ctx);
        }
        return false;
      default:
        return false;
    }
  },

  view(v) {
    const { g, me } = v;
    const sec = unpack(g.sec) || { roles: {}, seen: [], wv: {} };
    const myRole = sec.roles[me.id];
    const inGame = g.ids.includes(me.id);
    const alive = g.alive.includes(me.id);
    const P = (id) => v.byId(id) || { id, name: '???' };
    const dark = ['roles', 'dusk', 'night'].includes(g.phase);
    const wrap = (key, ...kids) => h('div', { class: `wolf ${dark ? 'night' : 'day'} ph-${g.phase}`, 'data-key': key }, ...kids);
    const total = { roles: ROLES_MS, night: g.step === 'witch' ? WITCH_MS : HUNT_MS, day: g.debate, vote: VOTE_MS, hunter: HUNTER_MS }[g.phase];

    const head = (label) => h('div', { class: 'quiz-head wf-head' },
      h('span', { class: 'pill dark' }, label),
      inGame && !v.tv ? h('button', { class: `pill wf-peek-btn ${peek ? 'on' : ''}`, type: 'button', 'aria-expanded': peek ? 'true' : 'false', onClick: () => { peek = !peek; sfx.tick(); v.rerender(); } }, icon(I.eye), peek ? 'Cacher' : 'Mon rôle') : null,
      h('button', { class: 'pill wf-rules-btn', type: 'button', onClick: () => { sfx.select(); rulesModal(g); } }, '?', h('span', null, 'Règles')),
      h('span', { class: 'grow' }),
      total && g.deadline ? timer(v.room, g.deadline, total) : null);

    const peekPanel = () => (peek && inGame && myRole ? h('div', { class: 'wf-peek glass pop', 'data-key': 'peek' }, miniRole(myRole), myExtras(v, sec, myRole)) : null);

    // ---------- Distribution des rôles ----------
    if (g.phase === 'roles') {
      const steps = rulesSteps();
      if (!inGame) {
        return wrap('wf-roles-tv', head('Distribution des rôles'),
          h('div', { class: 'wf-intro' },
            h('div', { class: 'wf-moon-big', 'aria-hidden': 'true' }),
            h('h2', { class: 'stage-title' }, 'Chacun découvre son rôle en secret'),
            compChips(g.comp),
            h('p', { class: 'wf-ready' }, `Prêts : ${Object.keys(g.ready).length} / ${g.ids.length}`)),
          steps);
      }
      const R = ROLES[myRole];
      const pack_ = myRole === 'loup' ? g.ids.filter((id) => id !== me.id && sec.roles[id] === 'loup') : [];
      return wrap('wf-roles', head('Ton rôle secret'),
        h('div', { class: 'wf-reveal' },
          h('button', { class: `flip wf-flip ${flipped ? 'on' : ''}`, type: 'button', 'aria-pressed': flipped ? 'true' : 'false', 'data-autofocus': '1',
            onClick: () => { flipped = !flipped; sfx.pop(); buzz(15); if (flipped && myRole === 'loup') howl(0.18); v.rerender(); } },
          h('span', { class: 'flip-in' },
            h('span', { class: 'flip-face front wf-back' }, h('span', { class: 'wf-moon-mini', 'aria-hidden': 'true' }), h('b', null, 'Touche pour découvrir'), h('small', null, 'Cache bien ton écran !')),
            h('span', { class: 'flip-face back wf-face', style: { '--rc': R.color } },
              h('span', { class: 'wf-art', 'aria-hidden': 'true', html: R.art }),
              h('b', { class: 'wf-role-name' }, R.name),
              h('small', { class: 'wf-role-team' }, R.team === 'w' ? 'Camp des loups' : 'Camp du village'),
              h('span', { class: 'wf-role-desc' }, R.short)))),
          flipped && pack_.length ? h('p', { class: 'wf-pack pop' }, 'Ta meute : ', pack_.map((id) => h('b', { 'data-key': `pk-${id}` }, P(id).name)).reduce((a, b, i) => (i ? [...a, ', ', b] : [b]), [])) : null,
          g.ready[me.id]
            ? h('p', { class: 'wf-ready' }, `Prêt ! On attend les autres (${Object.keys(g.ready).length}/${g.ids.length})`)
            : btn(flipped ? "J'ai compris mon rôle" : "Découvre d'abord ton rôle", () => v.act('ready'), { cls: 'primary big', attrs: { disabled: !flipped } })),
        steps);
    }

    // ---------- Crépuscule ----------
    if (g.phase === 'dusk') {
      return wrap(`wf-dusk-${g.round}`,
        h('div', { class: 'wf-scene dusk' },
          h('div', { class: 'wf-sun set', 'aria-hidden': 'true' }),
          h('div', { class: 'wf-hills', 'aria-hidden': 'true' }, h('span', { class: 'wf-village', html: VILLAGE })),
          h('h2', { class: 'wf-narr big' }, 'La nuit tombe sur le village…'),
          h('p', { class: 'wf-narr' }, 'Tout le monde ferme les yeux.')));
    }

    // ---------- Nuit ----------
    if (g.phase === 'night') {
      const witchStep = g.step === 'witch';
      const narr = witchStep
        ? ['La sorcière se réveille…', 'Elle voit la victime des loups et peut utiliser ses potions.']
        : ['Les loups-garous se réveillent…', 'Ils choisissent leur victime. La voyante, elle, sonde un esprit.'];
      let panel = null;
      if (alive && myRole === 'loup' && !witchStep) panel = wolfPanel(v, g, sec, P);
      else if (alive && myRole === 'voy' && !witchStep) panel = seerPanel(v, g, sec, P);
      else if (alive && myRole === 'sorc' && witchStep && !sec.wdone) panel = witchPanel(v, g, sec, P);
      else if (inGame && !alive) panel = ghostPanel(v, g, sec, P);
      else if (!v.tv) panel = sleepPanel(v, alive);
      return wrap(`wf-night-${g.round}`, head(`Nuit ${g.round}`),
        v.tv
          ? h('div', { class: 'wf-scene night' },
            h('div', { class: 'wf-narration', 'data-key': `nar-${g.step}` }, h('h2', { class: 'wf-narr big' }, narr[0]), h('p', { class: 'wf-narr' }, narr[1])),
            sleepers(v, g, sec, P),
            h('div', { class: 'wf-hills', 'aria-hidden': 'true' }, h('span', { class: 'wf-village', html: VILLAGE })))
          : h('div', { class: 'wf-night-stage' },
            h('div', { class: 'wf-narration', 'data-key': `nar-${g.step}` }, h('h2', { class: 'wf-narr big' }, narr[0]), h('p', { class: 'wf-narr' }, narr[1])),
            panel),
        peekPanel());
    }

    // ---------- Matin ----------
    if (g.phase === 'dawn') {
      const list = g.news;
      return wrap(`wf-dawn-${g.round}`,
        h('div', { class: 'wf-scene dawn' },
          h('div', { class: 'wf-sun rise', 'aria-hidden': 'true' }),
          h('div', { class: 'wf-hills', 'aria-hidden': 'true' }, h('span', { class: 'wf-village', html: VILLAGE })),
          h('h2', { class: 'wf-narr big' }, 'Le jour se lève…'),
          list.length
            ? h('div', { class: 'wf-deaths' }, h('p', { class: 'wf-narr' }, list.length > 1 ? 'Cette nuit, le village a perdu :' : 'Cette nuit, le village a perdu…'),
              list.map((d, i) => deathCard(P(d.id), d.role, i, d.cause === 'poison' ? 'Empoisonné·e' : 'Dévoré·e')))
            : h('div', { class: 'wf-nobody pop' }, h('b', null, 'Personne n\'est mort cette nuit !'), h('small', null, 'Miracle… ou potion ?'))));
    }

    // ---------- Chasseur ----------
    if (g.phase === 'hunter') {
      const hp = P(g.hunter);
      const mine = g.hunter === me.id;
      return wrap(`wf-hunter-${g.round}-${g.then}`, head('Dernière balle'),
        h('div', { class: 'wf-hunter' },
          h('div', { class: 'wf-scope', 'aria-hidden': 'true', html: ROLES.chas.art }),
          h('h2', { class: 'stage-title' }, mine ? 'Tu es mort… mais tu as ton fusil !' : `${hp.name} était le Chasseur !`),
          h('p', { class: 'wf-narr' }, mine ? 'Choisis qui tu emportes avec toi.' : 'Il vise quelqu\'un… qui va-t-il emporter ?'),
          mine ? board(v, g, sec, P, { pick: (id) => { v.act('shoot', id); sfx.select(); }, can: (id) => g.alive.includes(id) && id !== me.id, tone: 'shoot' }) : null));
    }

    if (g.phase === 'shot') {
      const t = g.shotBy;
      return wrap(`wf-shot-${g.round}-${g.then}`,
        h('div', { class: 'wf-scene verdict' },
          h('div', { class: 'wf-flash', 'aria-hidden': 'true' }),
          h('h2', { class: 'wf-narr big' }, `${P(t.by).name} a tiré${t.auto ? ' au hasard' : ''} !`),
          deathCard(P(t.id), t.role, 0, 'Abattu·e')));
    }

    // ---------- Jour : débat ----------
    if (g.phase === 'day') {
      const need = Math.floor(g.alive.length / 2) + 1;
      const n = Object.keys(g.skip).filter((id) => g.alive.includes(id)).length;
      return wrap(`wf-day-${g.round}`, head(`Jour ${g.round} · Débat`),
        h('div', { class: 'wf-day-top' },
          h('h2', { class: 'stage-title left' }, v.tv ? 'Débattez ! Qui sont les loups ?' : alive ? 'Débattez à voix haute : qui sont les loups ?' : 'Les morts ne parlent plus…'),
          alive && !v.tv
            ? (g.skip[me.id]
              ? h('span', { class: 'pill ok' }, `Prêt à voter (${n}/${need})`)
              : btn(`On passe au vote (${n}/${need})`, () => v.act('skip'), { cls: 'ghost' }))
            : h('span', { class: 'pill' }, `Prêts à voter : ${n}/${need}`)),
        board(v, g, sec, P, {}),
        historyStrip(g, P),
        peekPanel());
    }

    // ---------- Vote ----------
    if (g.phase === 'vote') {
      const voted = g.votes[me.id];
      return wrap(`wf-vote-${g.round}`, head(`Jour ${g.round} · Vote`),
        h('h2', { class: 'stage-title left' }, v.tv ? 'Votez sur vos téléphones !' : alive ? (voted ? `Tu votes contre ${P(voted).name}` : 'Contre qui votes-tu ?') : 'Les survivants votent…'),
        board(v, g, sec, P, { pick: alive && !v.tv ? (id) => { v.act('vote', id); sfx.select(); buzz(20); } : null, can: (id) => g.alive.includes(id) && id !== me.id, picked: voted, votes: g.votes, tone: 'vote' }),
        h('p', { class: 'wf-count' }, `${Object.keys(g.votes).filter((id) => g.alive.includes(id)).length} / ${g.alive.length} ont voté · égalité = personne n'est éliminé`),
        peekPanel());
    }

    // ---------- Verdict ----------
    if (g.phase === 'verdict') {
      const vd = g.verdict;
      return wrap(`wf-verdict-${g.round}`,
        h('div', { class: 'wf-scene verdict' },
          h('h2', { class: 'wf-narr big' }, 'Le village a décidé…'),
          vd.id ? deathCard(P(vd.id), vd.role, 0, `${vd.votes} vote${vd.votes > 1 ? 's' : ''}`)
            : h('div', { class: 'wf-nobody pop late' }, h('b', null, vd.tie ? 'Égalité !' : 'Aucun vote…'), h('small', null, 'Personne n\'est éliminé aujourd\'hui.'))));
    }
    return wrap('wf-wait', h('div', { class: 'center-stage' }, h('h2', { class: 'stage-title' }, '…')));
  },

  splash(v) {
    const g = v.g;
    if (g.phase === 'night' && g.step === 'hunt') return { key: `night-${g.round}`, title: `Nuit ${g.round}`, sub: 'Le village s\'endort…', color: '#2B2361' };
    if (g.phase === 'day') return { key: `day-${g.round}`, title: `Jour ${g.round}`, sub: 'Place au débat !', color: '#E8901A' };
    if (g.phase === 'vote') return { key: `vote-${g.round}`, title: 'Place au vote !', sub: 'Le plus voté est éliminé', color: '#C2304F' };
    return null;
  },

  after(v) {
    const g = v.g;
    const dark = ['roles', 'dusk', 'night'].includes(g.phase);
    const bodyKey = dark ? 'night' : 'day';
    if (bodyKey !== lastBody) {
      lastBody = bodyKey;
      document.body.classList.toggle('wolf-night', dark);
      document.body.classList.toggle('wolf-day', !dark);
      ambience.set(bodyKey);
    }
    const key = `${g.phase}-${g.step}-${g.round}-${g.then}`;
    if (key === lastKey) return;
    const first = !lastKey;
    lastKey = key;
    if (g.phase !== 'night' || g.step !== 'witch') poisonMode = false;
    if (g.phase !== 'roles') flipped = false;
    if (first && g.phase !== 'roles') return;
    if (g.phase === 'dusk') howl(0.28);
    if (g.phase === 'night') { buzz([40, 80, 40]); if (g.step === 'witch') potion(); }
    if (g.phase === 'dawn') { rooster(); if (g.news.length) setTimeout(() => bell(g.news.length), 1500); }
    if (g.phase === 'verdict') { heartbeat(); setTimeout(heartbeat, 700); if (g.verdict?.id) setTimeout(() => bell(1), 1500); }
    if (g.phase === 'shot') shot();
    if (g.phase === 'hunter' && g.hunter === v.me.id) buzz([60, 40, 60]);
    if (g.phase === 'vote') sfx.whoosh();
  },

  // appelé quand on quitte la partie : on rend le fond et le silence
  idle() {
    if (!lastBody && !lastKey) return;
    lastBody = ''; lastKey = '';
    document.body.classList.remove('wolf-night', 'wolf-day');
    ambience.stop();
  },
};

// ---------- logique ----------
function save(g, sec) { g.sec = pack(sec); return true; }

function pickVictim(picks) {
  if (!picks.length) return null;
  const count = {};
  picks.forEach((t) => { count[t] = (count[t] || 0) + 1; });
  const max = Math.max(...Object.values(count));
  const top = Object.keys(count).filter((id) => count[id] === max);
  return top[(Math.random() * top.length) | 0];
}

function kill(g, sec, id, cause) {
  if (!g.alive.includes(id)) return;
  g.alive = g.alive.filter((x) => x !== id);
  const d = { id, role: sec.roles[id], cause, round: g.round };
  g.deaths.push(d);
  if (sec.roles[id] === 'chas' && cause !== 'left') g.hunterQ = id;
  return d;
}

function winner(g, sec) {
  const wolves = g.alive.filter((id) => sec.roles[id] === 'loup').length;
  if (!wolves) return 'v';
  if (wolves >= g.alive.length - wolves) return 'w';
  return null;
}

function dusk(g, now) {
  const sec = unpack(g.sec);
  Object.assign(sec, { wv: {}, sp: null, victim: null, save: false, kill: null, wdone: false });
  save(g, sec);
  g.phase = 'dusk'; g.step = null; g.until = now + DUSK_MS; g.deadline = null; g.votes = {}; g.skip = {}; g.verdict = null;
  return true;
}

function dawn(ctx, sec) {
  const g = ctx.g;
  const news = [];
  if (sec.victim && !sec.save) { const d = kill(g, sec, sec.victim, 'wolf'); if (d) news.push(d); }
  if (sec.kill) { const d = kill(g, sec, sec.kill, 'poison'); if (d) news.push(d); }
  g.news = news;
  save(g, sec);
  g.phase = 'dawn'; g.step = null; g.deadline = null; g.until = ctx.now + DAWN_MS + 2200 * Math.max(0, news.length - 1); g.then = 'day';
  return true;
}

function fire(ctx, target, auto = false) {
  const g = ctx.g;
  const sec = unpack(g.sec);
  kill(g, sec, target, 'shot');
  g.shotBy = { by: g.hunter, id: target, role: sec.roles[target], auto };
  g.hunter = null;
  g.phase = 'shot'; g.until = ctx.now + SHOT_MS; g.deadline = null;
  return true;
}

// Après une annonce : tir du chasseur éventuel, fin de partie, ou phase suivante
function proceed(ctx) {
  const g = ctx.g, now = ctx.now;
  const sec = unpack(g.sec);
  if (g.hunterQ) {
    const id = g.hunterQ; g.hunterQ = null;
    if (ctx.ids.includes(id) && g.alive.length) { g.hunter = id; g.phase = 'hunter'; g.deadline = now + HUNTER_MS; return true; }
  }
  const w = winner(g, sec);
  if (w) return end(ctx, w);
  if (g.then === 'day') { g.phase = 'day'; g.skip = {}; g.deadline = now + g.debate; return true; }
  g.round++;
  return dusk(g, now);
}

function end(ctx, side) {
  const g = ctx.g;
  const sec = unpack(g.sec);
  g.winners = g.ids.filter((id) => (ROLES[sec.roles[id]]?.team) === side);
  g.ids.forEach((id) => {
    const win = g.winners.includes(id);
    ctx.score(id, win ? (g.alive.includes(id) ? 500 : 350) : (g.alive.includes(id) ? 100 : 0));
  });
  g.endTitle = side === 'v' ? 'Le village gagne !' : 'Les loups-garous gagnent !';
  const by = {};
  g.ids.forEach((id) => { (by[sec.roles[id]] = by[sec.roles[id]] || []).push(ctx.room.byId(id)?.name || '???'); });
  g.endSub = ['loup', 'voy', 'sorc', 'chas', 'vill'].filter((r) => by[r]).map((r) => `${by[r].length > 1 ? ROLES[r].plural : ROLES[r].name} : ${by[r].join(', ')}`).join(' · ');
  g.phase = 'end';
  ctx.finish();
  return true;
}

// ---------- vues ----------
function rulesSteps() {
  return h('div', { class: 'wf-steps glass' },
    h('span', { class: 'eyebrow' }, 'Comment on joue'),
    h('div', { class: 'wf-goal' },
      h('p', null, h('b', { style: { color: ROLES.vill.color } }, 'Village : '), 'éliminer tous les loups-garous.'),
      h('p', null, h('b', { style: { color: ROLES.loup.color } }, 'Loups : '), 'être aussi nombreux que les villageois.')),
    h('ol', { class: 'wf-step-list' }, RULES_STEPS.map(([t, d], i) => h('li', { style: { '--i': i } }, h('b', null, t), h('span', null, d)))));
}

function rulesModal(g) {
  const close = () => { root.classList.add('out'); setTimeout(() => root.remove(), 200); };
  const used = g ? [...new Set(g.comp)] : Object.keys(ROLES);
  const root = h('div', { class: 'modal-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Règles du Loup-Garou' },
    h('div', { class: 'modal glass pop wf-rules' },
      h('h2', null, 'Règles du Loup-Garou'),
      rulesSteps(),
      h('span', { class: 'eyebrow' }, 'Les rôles'),
      h('div', { class: 'wf-role-list' }, used.map((r) => miniRole(r))),
      h('p', { class: 'muted small' }, 'Les morts ne parlent plus mais regardent la fin de la partie. Les loups qui ne se mettent pas d\'accord : la victime est tirée au sort parmi leurs choix.'),
      h('div', { class: 'row center' }, btn('Compris !', close, { cls: 'primary', attrs: { 'data-autofocus': '1' } }))));
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  root._close = close;
  document.body.appendChild(root);
  setTimeout(() => root.querySelector('[data-autofocus]')?.focus(), 30);
}

function miniRole(r) {
  const R = ROLES[r];
  return h('div', { class: 'wf-mini', style: { '--rc': R.color }, 'data-key': `mr-${r}` },
    h('span', { class: 'wf-mini-art', 'aria-hidden': 'true', html: R.art }),
    h('div', null, h('b', null, R.name), h('small', null, R.short)));
}

function compChips(comp) {
  const count = {};
  comp.forEach((r) => { count[r] = (count[r] || 0) + 1; });
  return h('div', { class: 'wf-comp' }, Object.entries(count).map(([r, n], i) => h('span', { class: 'wf-chip', style: { '--rc': ROLES[r].color, '--i': i } },
    h('span', { class: 'wf-chip-art', 'aria-hidden': 'true', html: ROLES[r].art }), n > 1 ? `${n} ${ROLES[r].plural}` : ROLES[r].name)));
}

function myExtras(v, sec, role) {
  const P = (id) => v.byId(id) || { name: '???' };
  if (role === 'loup') {
    const mates = v.g.ids.filter((id) => id !== v.me.id && sec.roles[id] === 'loup');
    return mates.length ? h('p', { class: 'small' }, 'Ta meute : ', mates.map((id) => `${P(id).name}${v.g.alive.includes(id) ? '' : ' (mort)'}`).join(', ')) : h('p', { class: 'small' }, 'Tu chasses seul.');
  }
  if (role === 'voy') {
    return sec.seen.length ? h('div', { class: 'wf-visions' }, h('span', { class: 'eyebrow' }, 'Tes visions'),
      sec.seen.map((s) => h('span', { class: 'wf-vision', style: { '--rc': ROLES[s.role].color }, 'data-key': `vs-${s.round}` }, `Nuit ${s.round} : ${P(s.id).name} → ${ROLES[s.role].name}`))) : h('p', { class: 'small' }, 'Pas encore de vision.');
  }
  if (role === 'sorc') return potions(sec);
  return null;
}

function potions(sec) {
  return h('div', { class: 'wf-potions' },
    h('span', { class: `wf-pot life ${sec.life ? '' : 'used'}` }, h('i'), sec.life ? 'Potion de vie' : 'Vie utilisée'),
    h('span', { class: `wf-pot death ${sec.death ? '' : 'used'}` }, h('i'), sec.death ? 'Potion de mort' : 'Mort utilisée'));
}

// Plateau du village : joueurs vivants et morts (rôle révélé)
function board(v, g, sec, P, { pick = null, can = () => false, picked = null, votes = null, tone = '', marks = null } = {}) {
  const me = v.me.id;
  const myRole = sec.roles[me];
  return h('div', { class: `wf-grid ${tone}` }, g.ids.map((id, i) => {
    const p = P(id);
    const dead = g.deaths.find((d) => d.id === id);
    const ok = pick && can(id);
    const voters = votes ? Object.keys(votes).filter((x) => votes[x] === id && g.alive.includes(x)) : [];
    const mate = myRole === 'loup' && sec.roles[id] === 'loup' && id !== me;
    return h(ok ? 'button' : 'div', {
      class: `wf-p ${dead ? 'dead' : ''} ${picked === id ? 'picked' : ''} ${ok ? 'can' : ''} ${id === me ? 'me' : ''}`,
      type: ok ? 'button' : null, 'data-key': `wp-${id}`, style: { '--i': i },
      onClick: ok ? () => pick(id) : null,
    },
    h('span', { class: 'wf-p-av' }, avatar(p, 58), dead ? h('span', { class: 'wf-x', 'aria-hidden': 'true' }) : null,
      mate ? h('span', { class: 'wf-mate', title: 'Loup de ta meute', html: ROLES.loup.art }) : null),
    h('b', { class: 'wf-p-name' }, p.name, id === me ? h('em', null, ' (toi)') : null),
    dead ? h('span', { class: 'wf-tag', style: { '--rc': ROLES[dead.role].color } }, ROLES[dead.role].name) : null,
    marks?.[id] ? h('span', { class: 'wf-marks' }, marks[id]) : null,
    voters.length ? h('span', { class: 'wf-voters' }, voters.map((x) => h('span', { class: 'wf-voter', 'data-key': `vt-${x}`, title: P(x).name }, avatar(P(x), 24)))) : null);
  }));
}

function wolfPanel(v, g, sec, P) {
  const wolves = g.alive.filter((id) => sec.roles[id] === 'loup');
  const marks = {};
  wolves.forEach((w) => { const t = sec.wv[w]; if (t) (marks[t] = marks[t] || []).push(h('span', { class: 'wf-claw', 'data-key': `cl-${w}`, title: P(w).name }, avatar(P(w), 22))); });
  const picks = wolves.map((id) => sec.wv[id]);
  const agreed = picks.every((t) => t && t === picks[0]);
  return h('div', { class: 'wf-panel wolfp glass pop', 'data-key': 'wolfp' },
    h('div', { class: 'wf-panel-head' }, h('span', { class: 'wf-panel-art', html: ROLES.loup.art, 'aria-hidden': 'true' }),
      h('div', null, h('b', null, wolves.length > 1 ? 'Choisissez votre victime ensemble' : 'Choisis ta victime'),
        h('small', null, agreed ? 'La meute est d\'accord. Le choix est fait !' : wolves.length > 1 ? 'Mettez-vous d\'accord : vos choix sont visibles par la meute.' : 'Touche un joueur.'))),
    board(v, g, sec, P, { pick: (id) => { v.act('wolf', id); sfx.select(); buzz(20); }, can: (id) => g.alive.includes(id) && sec.roles[id] !== 'loup', picked: sec.wv[v.me.id], tone: 'hunt', marks }));
}

function seerPanel(v, g, sec, P) {
  const vision = sec.sp ? sec.seen.find((s) => s.round === g.round) : null;
  if (vision) {
    const R = ROLES[vision.role];
    return h('div', { class: 'wf-panel seerp glass pop', 'data-key': 'seer-res' },
      h('span', { class: 'eyebrow' }, 'Ta vision'),
      h('div', { class: 'wf-vision-card', style: { '--rc': R.color } },
        avatar(P(vision.id), 70),
        h('b', null, P(vision.id).name, ' est…'),
        h('span', { class: 'wf-vision-role' }, h('span', { class: 'wf-art sm', html: R.art, 'aria-hidden': 'true' }), R.name)),
      h('small', { class: 'muted' }, 'Garde ça pour toi… ou presque.'));
  }
  return h('div', { class: 'wf-panel seerp glass pop', 'data-key': 'seerp' },
    h('div', { class: 'wf-panel-head' }, h('span', { class: 'wf-panel-art', html: ROLES.voy.art, 'aria-hidden': 'true' }),
      h('div', null, h('b', null, 'Qui veux-tu espionner ?'), h('small', null, 'Tu découvriras son vrai rôle.'))),
    board(v, g, sec, P, { pick: (id) => { v.act('see', id); sfx.select(); }, can: (id) => g.alive.includes(id) && id !== v.me.id, tone: 'see' }));
}

function witchPanel(v, g, sec, P) {
  const victim = sec.victim && !sec.save ? sec.victim : null;
  return h('div', { class: 'wf-panel witchp glass pop', 'data-key': 'witchp' },
    h('div', { class: 'wf-panel-head' }, h('span', { class: 'wf-panel-art', html: ROLES.sorc.art, 'aria-hidden': 'true' }),
      h('div', null, h('b', null, sec.save ? `Tu as sauvé ${P(sec.victim).name} !` : victim ? `Les loups ont attaqué ${P(victim).name}${victim === v.me.id ? ' (toi !)' : ''}` : 'Les loups n\'ont attaqué personne'),
        h('small', null, 'Chaque potion ne sert qu\'une fois dans la partie.'))),
    potions(sec),
    h('div', { class: 'row gap wrap center' },
      victim && sec.life ? btn(`Sauver ${P(victim).name}`, () => { v.act('save'); potion(); }, { cls: 'primary wf-life' }) : null,
      sec.death && !sec.kill ? btn(poisonMode ? 'Annuler' : 'Empoisonner quelqu\'un', () => { poisonMode = !poisonMode; v.rerender(); }, { cls: 'ghost wf-death' }) : null,
      btn('Terminer', () => v.act('wdone'), { cls: 'ghost', attrs: { 'data-autofocus': '1' } })),
    poisonMode && sec.death ? board(v, g, sec, P, { pick: (id) => { v.act('poison', id); potion(); poisonMode = false; }, can: (id) => g.alive.includes(id) && id !== v.me.id, tone: 'poison' }) : null,
    sec.kill ? h('p', { class: 'small' }, `Tu as empoisonné ${P(sec.kill).name}.`) : null);
}

function ghostPanel(v, g, sec, P) {
  return h('div', { class: 'wf-panel ghostp glass', 'data-key': 'ghost' },
    h('b', null, 'Tu es mort·e : tu vois tout, mais chut !'),
    h('div', { class: 'wf-ghost-list' }, g.ids.map((id) => {
      const R = ROLES[sec.roles[id]];
      return h('span', { class: `wf-ghost ${g.alive.includes(id) ? '' : 'dead'}`, style: { '--rc': R.color }, 'data-key': `gh-${id}` }, avatar(P(id), 28), h('span', null, P(id).name), h('em', null, R.name));
    })));
}

function sleepPanel(v, alive) {
  const sky = h('button', { class: 'wf-sky', type: 'button', 'aria-label': 'Toucher le ciel', onPointerdown: (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const s = h('span', { class: 'wf-shoot', style: { left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px` } });
    e.currentTarget.appendChild(s); setTimeout(() => s.remove(), 1200);
    sfx.tick();
  } }, starField(), h('span', { class: 'wf-zzz', 'aria-hidden': 'true' }, 'Z', h('i', null, 'z'), h('i', null, 'z')));
  return h('div', { class: 'wf-panel sleepp', 'data-key': 'sleep' },
    h('b', { class: 'wf-narr' }, alive ? 'Tu dors… garde les yeux fermés.' : 'Tu regardes la nuit.'),
    h('small', { class: 'wf-narr' }, 'Touche le ciel de temps en temps : comme ça, personne ne devine qui agit.'),
    sky);
}

function starField() {
  if (!stars.length) stars = Array.from({ length: 28 }, () => ({ x: Math.random() * 100, y: Math.random() * 100, s: 1 + Math.random() * 2.5, d: Math.random() * 4 }));
  return h('span', { class: 'wf-stars', 'aria-hidden': 'true', 'data-keep': '1', html: stars.map((s) => `<i style="left:${s.x}%;top:${s.y}%;width:${s.s}px;height:${s.s}px;animation-delay:${s.d}s"></i>`).join('') });
}

function sleepers(v, g, sec, P) {
  return h('div', { class: 'wf-sleepers' }, g.ids.map((id, i) => {
    const dead = g.deaths.find((d) => d.id === id);
    return h('div', { class: `wf-sleeper ${dead ? 'dead' : ''}`, 'data-key': `sl-${id}`, style: { '--i': i } },
      h('span', { class: 'wf-sleeper-av' }, avatar(P(id), 96), dead ? h('span', { class: 'wf-x' }) : h('span', { class: 'wf-z', 'aria-hidden': 'true' }, 'z')),
      h('small', null, P(id).name));
  }));
}

function deathCard(p, role, i, label) {
  const R = ROLES[role];
  return h('div', { class: 'wf-death', style: { '--i': i, '--rc': R.color }, 'data-key': `dc-${p.id}` },
    h('span', { class: 'wf-death-av' }, avatar(p, 96), h('span', { class: 'wf-x' })),
    h('b', { class: 'wf-death-name' }, p.name),
    h('small', null, label),
    h('span', { class: 'wf-death-role' }, h('span', { class: 'wf-art sm', html: R.art, 'aria-hidden': 'true' }), `C'était : ${R.name}`));
}

function historyStrip(g, P) {
  if (!g.deaths.length) return null;
  const how = { wolf: 'dévoré·e', poison: 'empoisonné·e', vote: 'éliminé·e', shot: 'abattu·e', left: 'parti·e' };
  return h('div', { class: 'wf-history' }, h('span', { class: 'eyebrow' }, 'Cimetière'),
    g.deaths.map((d) => h('span', { class: 'wf-hist', 'data-key': `hi-${d.id}`, style: { '--rc': ROLES[d.role].color } }, avatar(P(d.id), 26), `${P(d.id).name} · ${ROLES[d.role].name} · ${how[d.cause]} (${d.cause === 'vote' || d.cause === 'shot' ? 'jour' : 'nuit'} ${d.round})`)));
}
