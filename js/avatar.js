// Avatars originaux : une bulle de couleur + une tête parmi plusieurs styles.
import { h } from './dom.js';

export const COLORS = ['#5CB83F', '#FFB020', '#FF8A3D', '#F78FB3', '#F0466A', '#A78BFA', '#4C8DFF', '#5EEAD4', '#1FA774', '#C08552'];

const INK = '#1E3A2F';
const FACES = [
  // 0 : souriant
  `<circle cx="13" cy="14" r="4.5" fill="${INK}"/><circle cx="31" cy="14" r="4.5" fill="${INK}"/><circle cx="14.4" cy="12.6" r="1.5" fill="#fff"/><circle cx="32.4" cy="12.6" r="1.5" fill="#fff"/><path d="M15 24q7 7 14 0" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`,
  // 1 : yeux fermés joyeux
  `<path d="M8 15q5-6 10 0M26 15q5-6 10 0" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M14 22h16q-2 9-8 9t-8-9z" fill="${INK}"/><path d="M18 27q4 3 8 0" stroke="#F0466A" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  // 2 : clin d'œil
  `<circle cx="13" cy="14" r="4.5" fill="${INK}"/><path d="M26 14h10" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/><path d="M14 24q8 5 16-1" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`,
  // 3 : lunettes de soleil
  `<rect x="5" y="9" width="14" height="10" rx="4" fill="${INK}"/><rect x="25" y="9" width="14" height="10" rx="4" fill="${INK}"/><path d="M19 13h6" stroke="${INK}" stroke-width="3"/><path d="M15 25q7 4 14 0" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/>`,
  // 4 : surpris
  `<circle cx="13" cy="13" r="5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="31" cy="13" r="5" fill="#fff" stroke="${INK}" stroke-width="2.5"/><circle cx="13" cy="14" r="2.3" fill="${INK}"/><circle cx="31" cy="14" r="2.3" fill="${INK}"/><ellipse cx="22" cy="26" rx="4" ry="5" fill="${INK}"/>`,
  // 5 : endormi
  `<path d="M8 15q5 4 10 0M26 15q5 4 10 0" stroke="${INK}" stroke-width="3.2" fill="none" stroke-linecap="round"/><circle cx="22" cy="26" r="3" fill="${INK}"/><text x="36" y="7" font-family="Fredoka,sans-serif" font-weight="700" font-size="9" fill="${INK}">z</text>`,
  // 6 : langue
  `<circle cx="13" cy="14" r="4.5" fill="${INK}"/><circle cx="31" cy="14" r="4.5" fill="${INK}"/><path d="M14 23h16" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/><path d="M19 23v4a3 3 0 0 0 6 0v-4z" fill="#F0466A"/>`,
  // 7 : moustache
  `<circle cx="13" cy="12" r="4" fill="${INK}"/><circle cx="31" cy="12" r="4" fill="${INK}"/><path d="M22 22q-6-4-12 2 6 1 12-2zM22 22q6-4 12 2-6 1-12-2z" fill="${INK}"/>`,
];
export const FACE_COUNT = FACES.length;

export function avatarSVG(face = 0, color = COLORS[0]) {
  return `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" fill="${color}"/><ellipse cx="22" cy="18" rx="10" ry="6" fill="#fff" opacity=".28"/><g transform="translate(10 16)">${FACES[face % FACES.length]}</g></svg>`;
}

export function avatar(p, size = 56, extra = {}) {
  return h('span', { class: 'avatar', style: { width: `${size}px`, height: `${size}px` }, 'data-html': '1', html: avatarSVG(p?.face ?? 0, p?.color ?? COLORS[0]), ...extra });
}
