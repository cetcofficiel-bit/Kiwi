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
  number_questions: [
    { category: 'Monuments', question: 'Quelle est la hauteur de la tour Eiffel, antennes comprises ?', answer: 330, unit: 'm' },
    { category: 'Corps humain', question: "Combien d'os compte le squelette d'un adulte ?", answer: 206, unit: 'os' },
    { category: 'Espace', question: 'Quelle est la distance moyenne entre la Terre et la Lune ?', answer: 384400, unit: 'km' },
    { category: 'Culture', question: 'Combien de touches compte un piano standard ?', answer: 88, unit: 'touches' },
    { category: 'Sport', question: "Quelle est la distance exacte d'un marathon ?", answer: 42.195, unit: 'km' },
  ],
  spectrums: [['Froid', 'Chaud'], ['Inutile', 'Indispensable'], ['Ringard', 'Stylé'], ['Facile', 'Difficile'], ['Sous-coté', 'Surcoté']].map(([left_label, right_label]) => ({ left_label, right_label })),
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
const keyOf = (r) => String(r.id ?? r.question ?? r.word ?? r.civil ?? `${r.left_label}|${r.right_label}`);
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
  numbers: async (n) => pickFresh('numbers', await load('number_questions'), n).map(({ category, question, answer, unit }) => ({ category, question, answer: Number(answer), unit: unit || '' })),
  spectrums: async (n) => {
    const rows = await load('spectrums');
    const picked = pickFresh('spectrums', rows, Math.min(n, rows.length));
    while (picked.length < n) picked.push(...shuffle(rows).slice(0, n - picked.length));
    return picked.map((r) => [r.left_label, r.right_label]);
  },
};

// Précharge tout le contenu (pendant le compte à rebours).
export function warmContent() { ['quiz_questions', 'word_pairs', 'draw_words', 'number_questions', 'spectrums'].forEach((t) => load(t)); }
