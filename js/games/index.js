import quiz from './quiz.js';
import undercover from './undercover.js';
import draw from './draw.js';
import connect4 from './connect4.js';
import pilepoil from './pilepoil.js';
import onde from './onde.js';

export const GAME_LIST = [quiz, undercover, draw, pilepoil, onde, connect4];
export const GAMES = Object.fromEntries(GAME_LIST.map((g) => [g.id, g]));

// Jeux annoncés mais pas encore jouables.
export const SOON = [
  {
    id: 'wolf', name: 'Loup-Garou', color: '#6C4CE0', tag: 'Bluff · 6 à 10',
    icon: '<svg viewBox="0 0 100 100"><path d="M70 12a32 32 0 1 0 22 50A26 26 0 0 1 70 12z" fill="#FFE27A"/><path d="M18 70l8-22 10 12h28l10-12 8 22-10 18H28z" fill="#fff"/><circle cx="40" cy="72" r="4" fill="#6C4CE0"/><circle cx="60" cy="72" r="4" fill="#6C4CE0"/></svg>',
  },
  {
    id: 'cards', name: 'Carte Folle', color: '#F0466A', tag: 'Cartes · 2 à 8',
    icon: '<svg viewBox="0 0 110 100"><rect x="14" y="22" width="40" height="58" rx="8" fill="#FFE27A" transform="rotate(-16 34 51)"/><rect x="56" y="22" width="40" height="58" rx="8" fill="#5EEAD4" transform="rotate(16 76 51)"/><rect x="35" y="16" width="40" height="60" rx="8" fill="#fff"/><text x="55" y="58" text-anchor="middle" font-family="Fredoka,sans-serif" font-weight="700" font-size="30" fill="#F0466A">+2</text></svg>',
  },
  {
    id: 'blind', name: 'Blind Test', color: '#1FA774', tag: 'Musique · 2 à 10',
    icon: '<svg viewBox="0 0 100 100"><path d="M18 62V50a32 32 0 0 1 64 0v12" stroke="#fff" stroke-width="8" fill="none"/><rect x="10" y="56" width="20" height="30" rx="9" fill="#fff"/><rect x="70" y="56" width="20" height="30" rx="9" fill="#fff"/><path d="M44 40v24a6 6 0 1 1-4-5.6V40l16-4v6z" fill="#FFE27A"/></svg>',
  },
];
