// Kiwi USB Lab : diagnostic WebUSB de la NumWorks (usb-test.html).
import { hasWebUSB, webUsbSupportHint, requestNumWorks, knownNumWorks, describeDevice, deviceMode, MODE_TEXT, WebUsbTransport } from './webusb.js';
import { KiwiLink, MSG, Payload } from './protocol.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter((k) => k != null)); return e; };
const logEl = $('lab-log');
const log = (m) => { logEl.textContent = `${new Date().toLocaleTimeString('fr-FR')}  ${m}\n${logEl.textContent}`.slice(0, 10000); };

let device = null;
let transport = null;
let link = null;
const snaps = [];

if (!hasWebUSB()) {
  $('lab-support').textContent = webUsbSupportHint();
  $('lab-support').hidden = false;
  $('lab-pick').disabled = true;
}

function kv(rows) {
  return el('dl', { className: 'lab-kv' }, rows.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: String(v) })]));
}

function deviceView(d) {
  const info = describeDevice(d);
  const mode = deviceMode(d);
  const ifaces = info.configurations.flatMap((c) => c.interfaces.flatMap((i) => i.alternates.map((a) => ({ c, i, a }))));
  return el('div', { className: 'lab-grid' },
    el('div', {},
      el('p', {}, el('span', { className: `lab-badge ${mode}`, textContent: mode === 'kiwi' ? 'Interface Kiwi' : mode === 'dfu' ? 'DFU (transfert de fichiers)' : 'Inconnu' })),
      el('p', { className: 'muted small', textContent: MODE_TEXT[mode] }),
      kv([
        ['Vendor ID', info.vendorId], ['Product ID', info.productId], ['Version USB', info.usbVersion],
        ['Version appareil', info.deviceVersion], ['Classe appareil', info.deviceClass], ['Fabricant', info.manufacturer],
        ['Produit', info.product], ['N° de série', info.serial], ['Configurations', info.configurations.length],
      ])),
    el('div', {}, ifaces.map(({ c, i, a }) => el('div', { className: 'lab-iface' },
      el('b', { textContent: `Config ${c.value} · interface ${i.number} · alt ${a.setting}` }),
      el('div', { textContent: `Classe ${a.class} · sous-classe 0x${a.subclass.toString(16)} · protocole 0x${a.protocol.toString(16)}${a.name ? ` · « ${a.name} »` : ''}` }),
      a.endpoints.length
        ? el('table', {}, el('tr', {}, ['Endpoint', 'Sens', 'Type', 'Paquet'].map((t) => el('th', { textContent: t }))),
          a.endpoints.map((e) => el('tr', {}, [e.number, e.direction, e.type, e.packetSize].map((t) => el('td', { textContent: String(t) })))))
        : el('div', { className: 'muted small', textContent: 'Aucun endpoint en plus de l’endpoint 0 (contrôle) : seuls les transferts de contrôle sont possibles.' }),
    ))));
}

function showDevice(d) {
  device = d;
  $('lab-device').replaceChildren(d ? deviceView(d) : el('p', { className: 'muted', textContent: 'Pas de calculatrice.' }));
  $('lab-save').disabled = !d;
  const kiwi = d && deviceMode(d) === 'kiwi';
  $('lab-open').disabled = !kiwi;
}

$('lab-pick').addEventListener('click', async () => {
  try { const d = await requestNumWorks(); log(`Choisie : ${d.productName || '?'} (${describeDevice(d).deviceVersion})`); showDevice(d); } catch (e) { if (e?.name !== 'NotFoundError') log(`Erreur : ${e.message || e}`); }
});

$('lab-save').addEventListener('click', () => {
  if (!device) return;
  const info = describeDevice(device);
  snaps.push({ where: $('lab-where').value, at: new Date().toLocaleTimeString('fr-FR'), mode: deviceMode(device), info });
  $('lab-snaps').replaceChildren(...snaps.map((s) => el('div', { className: 'lab-iface' },
    el('b', { textContent: `${s.where} · ${s.at}` }),
    kv([
      ['Mode', s.mode], ['Produit', s.info.product], ['Version appareil', s.info.deviceVersion],
      ['Interfaces', s.info.configurations.flatMap((c) => c.interfaces.flatMap((i) => i.alternates.map((a) => `${i.number}:${a.class}`))).join(' ; ')],
      ['Endpoints hors EP0', s.info.configurations.flatMap((c) => c.interfaces.flatMap((i) => i.alternates.flatMap((a) => a.endpoints))).length],
    ]))));
  log(`Relevé enregistré : ${snaps.at(-1).where} → ${snaps.at(-1).mode}`);
});

if (hasWebUSB()) {
  navigator.usb.addEventListener('connect', (e) => {
    if (e.device.vendorId !== 0x0483) return;
    log(`BRANCHÉE : ${e.device.productName || '?'} (version ${describeDevice(e.device).deviceVersion}, mode ${deviceMode(e.device)})`);
    showDevice(e.device);
  });
  navigator.usb.addEventListener('disconnect', (e) => {
    if (e.device.vendorId !== 0x0483) return;
    log('DÉBRANCHÉE (ou changement de mode de la calculatrice)');
    if (e.device === device) { showDevice(null); link = null; transport = null; ['lab-status', 'lab-ping'].forEach((id) => { $(id).disabled = true; }); }
  });
  knownNumWorks().then((l) => { if (l[0]) { log('Calculatrice déjà autorisée trouvée'); showDevice(l[0]); } });
}

// ---------- interface Kiwi ----------
$('lab-open').addEventListener('click', async () => {
  try {
    transport = new WebUsbTransport(device, { log });
    await transport.open();
    link = new KiwiLink(transport);
    link.on('HELLO', (f) => { const h = Payload.hello.dec(f.payload); log(`HELLO de la calculatrice : ${h.name} (protocole ${h.protocol})`); });
    transport.onClose((why) => log(`Interface fermée : ${why}`));
    setInterval(() => link?.tick(), 100);
    log('Interface Kiwi ouverte (requêtes vendeur 0x4B / 0x4C / 0x4D)');
    link.send(MSG.HELLO, Payload.hello.enc({ role: 2, name: 'USB Lab' }));
    $('lab-status').disabled = false;
    $('lab-ping').disabled = false;
  } catch (e) { log(`Ouverture impossible : ${e.message || e}`); }
});

$('lab-status').addEventListener('click', async () => {
  try {
    const s = await transport.status();
    if (!s) { log('État illisible'); return; }
    $('lab-calc').replaceChildren(...kv([
      ['Signature', s.magic], ['Modèle compilé', s.model], ['File reçue libre', `${s.rxFree} o`], ['À envoyer', `${s.txUsed} o`],
      ['Requêtes SETUP', s.setups], ['Octets reçus', s.bytesIn], ['Octets envoyés', s.bytesOut], ['STALL', s.stalls],
    ]).childNodes);
  } catch (e) { log(`Lecture de l'état impossible : ${e.message || e}`); }
});

$('lab-ping').addEventListener('click', async () => {
  const rtts = [];
  const on = (rtt) => rtts.push(rtt);
  link.on('rtt', on);
  for (let i = 0; i < 20; i++) { link.ping(); await new Promise((r) => setTimeout(r, 150)); }
  await new Promise((r) => setTimeout(r, 500));
  link.handlers.rtt = (link.handlers.rtt || []).filter((f) => f !== on);
  if (!rtts.length) { $('lab-pong').textContent = 'Aucun PONG reçu'; log('PING : aucune réponse'); return; }
  const avg = Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length);
  $('lab-pong').textContent = `PONG ${rtts.length}/20 · moyenne ${avg} ms · min ${Math.min(...rtts)} · max ${Math.max(...rtts)}`;
  log(`PING/PONG : ${rtts.length}/20 réponses, ${avg} ms en moyenne`);
});
