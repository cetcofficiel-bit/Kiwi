import quiz from './quiz.js';
import undercover from './undercover.js';
import draw from './draw.js';
import connect4 from './connect4.js';
import pilepoil from './pilepoil.js';
import onde from './onde.js';
import wolf from './wolf.js';
import cards from './cards.js';
import loyer from './loyer.js';
import geo from './geo.js';
import luxe from './luxe.js';
import patate from './patate.js';

export const GAME_LIST = [quiz, undercover, wolf, cards, draw, pilepoil, loyer, geo, luxe, patate, onde, connect4];
export const GAMES = Object.fromEntries(GAME_LIST.map((g) => [g.id, g]));

// Jeux annoncés mais pas encore jouables.
export const SOON = [
  {
    id: 'blind', name: 'Blind Test', color: '#1FA774', tag: 'Musique · 2 à 10',
    icon: '<svg viewBox="0 0 100 100"><path d="M18 62V50a32 32 0 0 1 64 0v12" stroke="#fff" stroke-width="8" fill="none"/><rect x="10" y="56" width="20" height="30" rx="9" fill="#fff"/><rect x="70" y="56" width="20" height="30" rx="9" fill="#fff"/><path d="M44 40v24a6 6 0 1 1-4-5.6V40l16-4v6z" fill="#FFE27A"/></svg>',
  },
];
