import { h, icon } from '../dom.js';
import { store } from '../store.js';
import { avatar } from '../avatar.js';
import { GAME_LIST, SOON } from '../games/index.js';
import { makeCode } from '../room.js';
import { sfx } from '../sfx.js';
import { toast, shake } from '../fx.js';
import { I, btn } from '../ui.js';
import { pwa } from '../pwa.js';
import { canScan, scanQR } from '../qr.js';

export const KIWI_SVG = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#8B5A2B"/><circle cx="50" cy="50" r="40" fill="#A8E063"/><circle cx="50" cy="50" r="30" fill="#C9F27A"/><g fill="#2B2118">' +
  Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<ellipse cx="${(50 + Math.cos(a) * 20).toFixed(1)}" cy="${(50 + Math.sin(a) * 20).toFixed(1)}" rx="2.2" ry="3.6" transform="rotate(${(i * 30 + 90)} ${(50 + Math.cos(a) * 20).toFixed(1)} ${(50 + Math.sin(a) * 20).toFixed(1)})"/>`; }).join('') +
  '</g><circle cx="50" cy="50" r="9" fill="#F3FBD8"/></svg>';

export function createRoom(gameId = 'quiz') {
  sfx.select();
  location.hash = `#/r/${makeCode()}/${gameId}`;
}

export function gameTile(g, i, onClick, { soon = false } = {}) {
  return h('button', {
    class: `tile tilt ${soon ? 'soon' : ''}`, type: 'button', style: { '--c': g.color, '--i': i },
    'aria-label': soon ? `${g.name} (bientôt)` : `Créer une partie de ${g.name}`, 'aria-disabled': soon ? 'true' : null,
    onClick: soon ? (e) => { sfx.wrong(); shake(e.currentTarget); toast(`${g.name} arrive bientôt !`); } : onClick,
  },
  h('span', { class: 'tile-art', 'aria-hidden': 'true', html: g.icon }),
  h('span', { class: 'tile-label' }, h('b', null, g.name), h('small', null, soon ? 'Bientôt' : g.tag)),
  soon ? icon(I.lock, 'tile-lock') : null);
}

export default {
  title: 'Jouer', nav: 'home', icon: I.play,
  mount(page) {
    const me = store.profile;
    const installCard = () => {
      if (pwa.installed || localStorage.getItem('kiwi.hideInstall') || !(pwa.canPrompt || (pwa.isIOS && pwa.isMobile))) return null;
      return h('div', { class: 'install-banner glass pop' },
        h('span', { class: 'install-ico', 'aria-hidden': 'true', html: KIWI_SVG }),
        h('div', { class: 'grow' }, h('b', null, 'Installe Kiwi sur ton téléphone'),
          h('p', { class: 'muted small' }, pwa.canPrompt ? 'En plein écran, comme une vraie appli.' : "Touche le bouton Partager puis « Sur l'écran d'accueil ».")),
        pwa.canPrompt ? btn('Installer', async () => { await pwa.install(); }, { cls: 'primary' }) : null,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Masquer', onClick: (e) => { localStorage.setItem('kiwi.hideInstall', '1'); e.currentTarget.closest('.install-banner').remove(); } }, icon(I.x)));
    };
    const join = (e) => {
      e.preventDefault();
      const inp = e.target.querySelector('input');
      const code = inp.value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) { shake(inp); sfx.wrong(); toast('Le code fait 4 lettres', 'warn'); return; }
      sfx.select();
      location.hash = `#/r/${code}`;
    };
    page.appendChild(h('div', { class: 'home' },
      h('section', { class: 'hero stagger' },
        h('div', { class: 'hello', style: { '--i': 0 } },
          h('span', { class: 'bob' }, avatar(me, 84)),
          h('div', null, h('h1', null, `Salut ${me.name} !`), h('p', { class: 'muted' }, 'On joue à quoi ce soir ?'))),
        h('div', { class: 'hero-cards' },
          h('button', { class: 'hero-card create tilt', type: 'button', style: { '--i': 1 }, onClick: () => createRoom('quiz'), 'data-autofocus': '1' },
            h('span', { class: 'hero-art spin-slow', 'aria-hidden': 'true', html: KIWI_SVG }),
            h('span', { class: 'hero-txt' }, h('b', null, 'Créer une partie'), h('small', null, 'Tu reçois un code à partager à tes potes'))),
          h('form', { class: 'hero-card joinc', style: { '--i': 2 }, onSubmit: join },
            h('label', { for: 'home-code' }, h('b', null, 'Rejoindre'), h('small', null, 'Entre le code du salon')),
            h('div', { class: 'row gap-s' },
              h('input', { id: 'home-code', class: 'code-input', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', placeholder: 'ABCD', onInput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); } }),
              h('button', { class: 'btn primary', type: 'submit' }, h('span', null, 'Go')),
              h('button', { class: 'icon-btn scan-mini', type: 'button', 'aria-label': 'Scanner un QR code', onClick: async () => {
                sfx.select();
                if (!canScan()) { toast("Ouvre l'appareil photo de ton téléphone et vise le QR code : le salon s'ouvrira tout seul"); return; }
                const c = await scanQR();
                if (c) location.hash = `#/r/${c}`;
              } }, icon(I.scan)))))),
      h('div', { class: 'install-slot' }, installCard()),
      h('div', { class: 'section-head' }, h('h2', null, 'Les jeux'), h('span', { class: 'pill' }, 'Choisis un jeu pour créer un salon')),
      h('div', { class: 'game-grid stagger' },
        GAME_LIST.map((g, i) => gameTile(g, i + 3, () => createRoom(g.id))),
        SOON.map((g, i) => gameTile(g, i + 3 + GAME_LIST.length, null, { soon: true }))),
      h('div', { class: 'salon-banner glass' },
        h('span', { class: 'salon-ico', 'aria-hidden': 'true', html: '<svg viewBox="0 0 64 40"><rect x="14" y="2" width="36" height="24" rx="5" fill="#1E3A2F"/><rect x="6" y="20" width="10" height="18" rx="3" fill="#5CB83F"/><rect x="48" y="20" width="10" height="18" rx="3" fill="#5CB83F"/><path d="M28 26h8l2 6H26z" fill="#1E3A2F"/></svg>' }),
        h('div', { class: 'grow' }, h('b', null, 'Mode Salon'), h('p', { class: 'muted' }, 'Ouvre Kiwi sur la TV ou un PC : le jeu s\'affiche en grand et vos téléphones deviennent les manettes.')),
        btn('Ouvrir sur cet écran', () => { location.hash = `#/tv/${makeCode()}`; }, { cls: 'primary', ico: I.tv })),
      h('footer', { class: 'site-foot' },
        h('a', { href: 'loyer.html' }, 'Propose ton logement (Loyer Mystère)'),
        h('a', { href: 'legal.html' }, 'Mentions légales'),
        h('a', { href: 'legal.html#confidentialite' }, 'Confidentialité'),
        h('a', { href: 'legal.html#credits' }, 'Crédits et licences'))));
    // le navigateur peut proposer l'installation un peu après le chargement
    const off = pwa.onChange(() => { const slot = page.querySelector('.install-slot'); if (slot) { slot.textContent = ''; const c = installCard(); if (c) slot.appendChild(c); } });
    return off;
  },
};
