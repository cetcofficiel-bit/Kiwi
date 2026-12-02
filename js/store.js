// Profil, réglages et stats, gardés dans le navigateur.
const read = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage indisponible */ } };

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));

export const store = {
  get profile() { return read('kiwi.profile', null); },
  set profile(p) { write('kiwi.profile', { id: p.id || uid(), name: p.name, color: p.color, face: p.face }); },
  get settings() { return { sound: true, volume: 0.6, motion: true, vibrate: true, ...read('kiwi.settings', {}) }; },
  set settings(s) { write('kiwi.settings', s); },
  get stats() { return { played: 0, wins: 0, byGame: {}, ...read('kiwi.stats', {}) }; },
  addResult(game, won) {
    const s = this.stats;
    s.played++; if (won) s.wins++;
    s.byGame[game] = s.byGame[game] || { played: 0, wins: 0 };
    s.byGame[game].played++; if (won) s.byGame[game].wins++;
    write('kiwi.stats', s);
  },
  get recentRooms() { return read('kiwi.rooms', []); },
  addRecentRoom(code) { write('kiwi.rooms', [code, ...this.recentRooms.filter((c) => c !== code)].slice(0, 4)); },
};

export const newId = uid;
