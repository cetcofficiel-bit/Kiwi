// Page numworks.html : relie une NumWorks (USB) à un salon Kiwi.
import { NumWorksBridge } from './bridge.js';
import { hasWebUSB, webUsbSupportHint, requestNumWorks, knownNumWorks, deviceMode, MODE_TEXT, WebUsbTransport } from './webusb.js';
import { newId } from '../js/store.js';
import { COLORS } from '../js/avatar.js';
import { MSG_NAME } from './protocol.js';

const $ = (id) => document.getElementById(id);
const PROFILE_KEY = 'kiwi.numworks.profile';

function loadProfile() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PROFILE_KEY)); } catch { /* vide */ }
  if (!p || !p.id) p = { id: newId(), name: 'NumWorks', color: COLORS[(Math.random() * COLORS.length) | 0], face: (Math.random() * 8) | 0 };
  return p;
}
function saveProfile(p) { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* privé */ } }

const profile = loadProfile();
const logEl = $('nw-log');
function log(msg) {
  const t = new Date().toLocaleTimeString('fr-FR');
  logEl.textContent = `${t}  ${msg}\n${logEl.textContent}`.slice(0, 8000);
}

const bridge = new NumWorksBridge({ profile, log, onChange: () => schedule() });
window.__nwBridge = bridge; // aide au diagnostic (console)

// ---------- affichage ----------
let raf = 0;
function schedule() { if (!raf) raf = requestAnimationFrame(draw); }
function draw() {
  raf = 0;
  const usb = $('nw-usb');
  const t = bridge.transport;
  if (!t) { usb.textContent = 'Pas de calculatrice'; usb.className = 'nw-status'; }
  else if (bridge.calcAlive) { usb.textContent = `${t.label} : appli Kiwi en ligne${bridge.link?.rtt != null ? ` · ${bridge.link.rtt} ms` : ''}`; usb.className = 'nw-status ok'; }
  else { usb.textContent = `${t.label} : en attente de l'appli Kiwi…`; usb.className = 'nw-status'; }

  const r = bridge.room;
  const roomEl = $('nw-room');
  $('nw-leave').hidden = !r;
  if (!r) { roomEl.textContent = 'Pas de salon'; roomEl.className = 'nw-status'; }
  else {
    const s = r.state;
    const phase = { lobby: 'salle d’attente', intro: 'lancement', game: 'partie en cours', results: 'résultats' }[s?.phase] || 'connexion…';
    roomEl.textContent = `Salon ${r.code} · ${r.players.length} joueur${r.players.length > 1 ? 's' : ''} · ${phase}`;
    roomEl.className = 'nw-status ok';
  }

  const st = bridge.link?.stats;
  const rows = [
    ['Liaison', t ? t.label : '—'],
    ['Calculatrice', bridge.calc ? `${bridge.calc.name || 'NumWorks'} (appli v${bridge.calc.appVersion})` : '—'],
    ['Latence', bridge.link?.rtt != null ? `${bridge.link.rtt} ms` : '—'],
    ['Messages', st ? `${st.sent} envoyés · ${st.received} reçus · ${st.retransmits} renvois` : '—'],
    ['Coups joués', String(bridge.counters.actions)],
  ];
  $('nw-stats').replaceChildren(...rows.flatMap(([k, v]) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; return [dt, dd]; }));

  const board = $('nw-board');
  const g = r?.state?.phase === 'game' && r.state.game === 'connect4' ? r.state.g : null;
  if (!g) board.replaceChildren();
  else {
    board.replaceChildren(...g.b.map((v, i) => { const c = document.createElement('i'); c.className = `${v ? `p${v}` : ''} ${g.line?.includes(i) ? 'win' : ''}`; return c; }));
  }
}

// ---------- USB ----------
async function useDevice(device) {
  const mode = deviceMode(device);
  log(`NumWorks trouvée (${device.productName || 'sans nom'}) : ${MODE_TEXT[mode]}`);
  if (mode !== 'kiwi') { $('nw-usb').textContent = MODE_TEXT[mode]; $('nw-usb').className = 'nw-status bad'; return; }
  const transport = new WebUsbTransport(device, { log });
  await transport.open();
  bridge.attach(transport);
  log('Interface KiwiLink ouverte, attente du bonjour de la calculatrice…');
}

$('nw-connect').addEventListener('click', async () => {
  if (!hasWebUSB()) return;
  try { await useDevice(await requestNumWorks()); } catch (e) {
    if (e?.name === 'NotFoundError') return; // fenêtre fermée sans choisir
    log(`Erreur USB : ${e.message || e}`);
  }
});

if (hasWebUSB()) {
  // reconnexion automatique : calculatrice déjà autorisée et rebranchée
  navigator.usb.addEventListener('connect', async (e) => {
    if (e.device.vendorId !== 0x0483) return;
    log('Calculatrice rebranchée');
    if (!bridge.transport) { try { await useDevice(e.device); } catch (err) { log(`Erreur USB : ${err.message || err}`); } }
  });
  knownNumWorks().then(async (list) => { if (list[0] && !bridge.transport) { try { await useDevice(list[0]); } catch { /* pas prête */ } } });
} else {
  const hint = $('nw-support');
  hint.textContent = webUsbSupportHint();
  hint.hidden = false;
  $('nw-connect').disabled = true;
}

// ---------- salon ----------
$('nw-name').value = profile.name;
const params = new URLSearchParams(location.search);
if (params.get('code')) $('nw-code').value = params.get('code').toUpperCase().slice(0, 4);
$('nw-join').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('nw-code').value.trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(code)) { log('Le code du salon fait 4 lettres'); return; }
  profile.name = $('nw-name').value.trim().slice(0, 16) || 'NumWorks';
  saveProfile(profile);
  bridge.profile = profile;
  bridge.join(code);
});
$('nw-leave').addEventListener('click', () => bridge.leave());
window.addEventListener('beforeunload', () => bridge.destroy());

// ---------- tests automatiques : transport « tuyau » piloté par le banc de test ----------
// (uniquement avec ?test=1 ; le banc relie ce tuyau à l'appli calculatrice compilée pour l'ordinateur)
if (params.get('test') === '1') {
  const listeners = [];
  window.__calcDeliver = (hexStr) => { const b = new Uint8Array(hexStr.match(/../g).map((x) => parseInt(x, 16))); listeners.forEach((fn) => fn(b)); };
  window.__attachPipe = () => bridge.attach({
    kind: 'pipe', label: 'Tuyau de test',
    send: (bytes) => window.__calcSend(Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('')),
    onData: (fn) => listeners.push(fn), onClose: () => {},
  });
  window.__msgName = MSG_NAME;
}
draw();
setInterval(schedule, 1000);
