// Contenu des jeux, chargé depuis Supabase (avec une petite réserve hors-ligne).
import { sb } from './supa.js';

const cache = {};

const FALLBACK = {
  quiz_questions: [
    { category: 'Géographie', question: "Quel pays a la forme d'une botte ?", answers: ['Grèce', 'Italie', 'Portugal', 'Chili'], correct: 1 },
    { category: 'Sciences', question: 'Quelle planète est surnommée la planète rouge ?', answers: ['Vénus', 'Jupiter', 'Mars', 'Mercure'], correct: 2 },
    { category: 'Culture G', question: 'Combien de côtés a un hexagone ?', answers: ['5', '6', '7', '8'], correct: 1 },
    { category: 'Histoire', question: 'Qui a peint la Joconde ?', answers: ['Michel-Ange', 'Raphaël', 'Léonard de Vinci', 'Botticelli'], correct: 2 },
    { category: 'Sport', question: 'Combien de joueurs compte une équipe de football sur le terrain ?', answers: ['10', '9', '11', '12'], correct: 2 },
  ],
  word_pairs: [{ civil: 'Croissant', undercover: 'Pain au chocolat' }, { civil: 'Chat', undercover: 'Chien' }, { civil: 'Plage', undercover: 'Piscine' }],
  draw_words: ['Girafe', 'Maison', 'Soleil', 'Robot', 'Dragon', 'Pizza', 'Fusée', 'Licorne'].map((word) => ({ word, difficulty: 1 })),
};

async function load(table) {
  if (cache[table]) return cache[table];
  try {
    const { data, error } = await sb.from(table).select('*').limit(1000);
    if (error || !data?.length) throw error || new Error('vide');
    cache[table] = data;
  } catch (e) {
    console.warn('[kiwi] contenu de secours pour', table, e);
    cache[table] = FALLBACK[table];
  }
  return cache[table];
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Mémoire de ce qui a déjà été joué sur cet appareil (pour ne pas revoir
// les mêmes questions / mots d'une partie à l'autre).
const keyOf = (r) => String(r.id ?? r.question ?? r.word ?? r.civil);
function pickFresh(table, rows, n) {
  const k = `kiwi.seen.${table}`;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(k) || '[]'); } catch { /* ignoré */ }
  const seenSet = new Set(seen);
  let pool = rows.filter((r) => !seenSet.has(keyOf(r)));
  if (pool.length < n) { seen = []; pool = rows; } // tout a été vu : on repart à zéro
  const picked = shuffle(pool).slice(0, n);
  seen.push(...picked.map(keyOf));
  try { localStorage.setItem(k, JSON.stringify(seen.slice(-3000))); } catch { /* ignoré */ }
  return picked;
}

// Mélange les réponses (les réponses chiffrées restent dans l'ordre croissant).
const num = (s) => parseFloat(String(s).replace(/\s/g, '').replace(',', '.'));
function mixAnswers(q) {
  const good = q.answers[q.correct];
  const allNum = q.answers.every((a) => /^\d/.test(String(a)));
  const answers = allNum ? [...q.answers].sort((a, b) => num(a) - num(b)) : shuffle(q.answers);
  return { category: q.category, question: q.question, answers, correct: answers.indexOf(good) };
}

export const content = {
  quiz: async (n) => pickFresh('quiz', await load('quiz_questions'), n).map(mixAnswers),
  pair: async () => { const p = pickFresh('pairs', await load('word_pairs'), 1)[0]; return Math.random() < 0.5 ? p : { civil: p.undercover, undercover: p.civil }; },
  words: async (n) => pickFresh('words', await load('draw_words'), n).map((w) => w.word),
};

// Précharge tout le contenu (pendant le compte à rebours).
export function warmContent() { ['quiz_questions', 'word_pairs', 'draw_words'].forEach((t) => load(t)); }
