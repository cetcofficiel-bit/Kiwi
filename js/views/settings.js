import { h, render } from '../dom.js';
import { store } from '../store.js';
import { sfx } from '../sfx.js';
import { GAMES } from '../games/index.js';
import { I, btn } from '../ui.js';
import { pwa } from '../pwa.js';

export default {
  title: 'Réglages', nav: 'settings', icon: I.gear,
  mount(page) {
    const root = h('div');
    page.appendChild(root);
    const set = (k, v) => { store.settings = { ...store.settings, [k]: v }; document.documentElement.dataset.motion = store.settings.motion ? 'on' : 'off'; rerender(); };
    const toggle = (k, label, desc) => {
      const on = store.settings[k];
      return h('button', { class: `setting-row ${on ? 'on' : ''}`, type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false',
        onClick: () => { set(k, !on); sfx.select(); } },
      h('span', { class: 'grow' }, h('b', null, label), h('small', null, desc)),
      h('span', { class: 'switch' }, h('i')));
    };
    const view = () => {
      const st = store.stats;
      return h('div', { class: 'narrow' },
        h('h1', { class: 'page-title' }, 'Réglages'),
        h('div', { class: 'glass settings-card' },
          toggle('sound', 'Sons', "Petits bruitages de l'interface et des jeux"),
          h('label', { class: 'setting-row' }, h('span', { class: 'grow' }, h('b', null, 'Volume')),
            h('input', { type: 'range', min: '0', max: '1', step: '0.1', value: String(store.settings.volume), 'aria-label': 'Volume',
              onChange: (e) => { store.settings = { ...store.settings, volume: Number(e.target.value) }; sfx.select(); } })),
          toggle('motion', 'Animations', 'Désactive-les si ça te donne le tournis'),
          toggle('vibrate', 'Vibrations', 'Sur téléphone, quand c\'est ton tour ou que tu gagnes')),
        h('h2', { class: 'small-title' }, 'Appli'),
        h('div', { class: 'glass help-card' },
          pwa.installed ? h('p', null, 'Kiwi est installé sur cet appareil.')
            : pwa.canPrompt ? h('div', { class: 'row gap wrap' }, h('p', { class: 'grow' }, "Installe Kiwi pour l'ouvrir en plein écran depuis ton écran d'accueil."), btn('Installer Kiwi', async () => { await pwa.install(); rerender(); }, { cls: 'primary' }))
              : pwa.isIOS ? h('p', null, "Sur iPhone : ouvre Kiwi dans Safari, touche le bouton Partager puis « Sur l'écran d'accueil ».")
                : h('p', null, "Sur Android (Chrome) : menu ⋮ puis « Installer l'application ». Sur ordinateur : l'icône d'installation dans la barre d'adresse.")),
        h('h2', { class: 'small-title' }, 'Tes stats'),
        h('div', { class: 'stats-grid' },
          h('div', { class: 'stat glass' }, h('b', null, String(st.played)), h('small', null, 'parties jouées')),
          h('div', { class: 'stat glass' }, h('b', null, String(st.wins)), h('small', null, 'victoires')),
          Object.entries(st.byGame).map(([id, s]) => h('div', { class: 'stat glass', style: { '--c': GAMES[id]?.color || '#5CB83F' } }, h('b', null, `${s.wins}/${s.played}`), h('small', null, GAMES[id]?.name || id)))),
        h('h2', { class: 'small-title' }, 'Commandes'),
        h('div', { class: 'glass help-card' },
          h('p', null, h('kbd', null, '← ↑ → ↓'), ' naviguer · ', h('kbd', null, 'Entrée'), ' valider · ', h('kbd', null, 'Échap'), ' retour'),
          h('p', null, 'Manette : croix ou stick pour naviguer, ', h('kbd', null, 'A'), ' valider, ', h('kbd', null, 'B'), ' retour.')));
    };
    const rerender = () => render(root, view());
    rerender();
    return pwa.onChange(rerender);
  },
};
