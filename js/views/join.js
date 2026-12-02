import { h } from '../dom.js';
import { store } from '../store.js';
import { sfx } from '../sfx.js';
import { toast, shake } from '../fx.js';
import { I, btn } from '../ui.js';

export default {
  title: 'Rejoindre', nav: 'join', icon: I.join,
  mount(page) {
    const go = (code) => { sfx.select(); location.hash = `#/r/${code}`; };
    const submit = (e) => {
      e.preventDefault();
      const inp = e.target.querySelector('input');
      const code = inp.value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) { shake(inp); sfx.wrong(); toast('Le code fait 4 lettres', 'warn'); return; }
      go(code);
    };
    const recent = store.recentRooms;
    page.appendChild(h('div', { class: 'narrow stagger' },
      h('h1', { class: 'page-title', style: { '--i': 0 } }, 'Rejoindre un salon'),
      h('p', { class: 'muted', style: { '--i': 1 } }, 'Demande le code à 4 lettres à la personne qui a créé la partie.'),
      h('form', { class: 'join-big glass', style: { '--i': 2 }, onSubmit: submit },
        h('label', { for: 'join-code', class: 'eyebrow' }, 'Code du salon'),
        h('input', { id: 'join-code', class: 'code-input xl', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', placeholder: 'ABCD', 'data-autofocus': '1',
          onInput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); if (e.target.value.length === 4) sfx.tick(); } }),
        h('button', { class: 'btn primary big', type: 'submit' }, h('span', null, "C'est parti !")),
        h('button', { class: 'link-btn', type: 'button', onClick: (e) => {
          const code = e.currentTarget.closest('form').querySelector('input').value.trim().toUpperCase();
          if (!/^[A-Z]{4}$/.test(code)) { toast('Tape d\'abord le code du salon', 'warn'); sfx.wrong(); return; }
          sfx.select(); location.hash = `#/tv/${code}`;
        } }, 'Tu es sur une TV ou un PC ? Afficher ce salon en grand sur cet écran')),
      recent.length ? h('div', { style: { '--i': 3 } },
        h('h2', { class: 'small-title' }, 'Salons récents'),
        h('div', { class: 'row gap-s wrap' }, recent.map((c) => btn(c, () => go(c), { cls: 'ghost code-chip' })))) : null));
  },
};
