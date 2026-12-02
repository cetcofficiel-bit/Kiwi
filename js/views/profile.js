import { h, render } from '../dom.js';
import { store } from '../store.js';
import { avatar, COLORS, FACE_COUNT } from '../avatar.js';
import { sfx } from '../sfx.js';
import { toast, shake } from '../fx.js';
import { I } from '../ui.js';

export default {
  title: 'Profil', nav: 'profile', icon: I.user,
  mount(page, params = {}) {
    const cur = store.profile;
    const draft = { id: cur?.id, name: cur?.name || '', color: cur?.color || COLORS[(Math.random() * COLORS.length) | 0], face: cur?.face ?? (Math.random() * FACE_COUNT) | 0 };
    const onboarding = !cur;

    const save = (e) => {
      e.preventDefault();
      const name = page.querySelector('#pseudo').value.trim().slice(0, 14);
      if (name.length < 2) { shake(page.querySelector('#pseudo')); sfx.wrong(); toast('Choisis un pseudo (2 lettres minimum)', 'warn'); return; }
      store.profile = { ...draft, name };
      sfx.correct();
      toast(onboarding ? `Bienvenue ${name} !` : 'Profil enregistré');
      const target = params.next || '#/';
      if ((location.hash || '#/') === target) window.dispatchEvent(new HashChangeEvent('hashchange'));
      else location.hash = target;
    };

    const view = () => h('div', { class: 'narrow profile' },
      h('div', { class: 'stagger' },
        h('h1', { class: 'page-title', style: { '--i': 0 } }, onboarding ? 'Bienvenue sur Kiwi !' : 'Ton profil'),
        onboarding ? h('p', { class: 'muted', style: { '--i': 1 } }, 'Crée ton avatar en 10 secondes. Pas de compte, pas de mot de passe.') : null),
      h('form', { class: 'profile-card glass', onSubmit: save },
        h('div', { class: 'preview bob', 'data-key': `pv-${draft.color}-${draft.face}` }, avatar(draft, 140)),
        h('label', { for: 'pseudo', class: 'eyebrow' }, 'Ton pseudo'),
        h('input', { id: 'pseudo', maxlength: '14', autocomplete: 'nickname', placeholder: 'Ex. : Lucas', value: draft.name, 'data-autofocus': '1', onInput: (e) => { draft.name = e.target.value; } }),
        h('span', { class: 'eyebrow' }, 'Ta couleur'),
        h('div', { class: 'swatches' }, COLORS.map((c) => h('button', {
          class: `swatch big ${draft.color === c ? 'on' : ''}`, type: 'button', style: { background: c }, 'aria-label': `Couleur ${c}`, 'aria-pressed': draft.color === c ? 'true' : 'false',
          onClick: () => { draft.color = c; sfx.tick(); rerender(); },
        }))),
        h('span', { class: 'eyebrow' }, 'Ta tête'),
        h('div', { class: 'faces' }, Array.from({ length: FACE_COUNT }, (_, f) => h('button', {
          class: `face-btn ${draft.face === f ? 'on' : ''}`, type: 'button', 'aria-label': `Visage ${f + 1}`, 'aria-pressed': draft.face === f ? 'true' : 'false',
          onClick: () => { draft.face = f; sfx.pop(); rerender(); },
        }, avatar({ color: draft.color, face: f }, 54)))),
        h('button', { class: 'btn primary big', type: 'submit' }, h('span', null, onboarding ? "C'est parti !" : 'Enregistrer'))));
    const root = h('div');
    page.appendChild(root);
    const rerender = () => render(root, view());
    rerender();
  },
};
