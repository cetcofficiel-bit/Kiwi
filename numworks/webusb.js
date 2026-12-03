// Accès USB à la NumWorks depuis le navigateur (WebUSB : Chrome/Edge sur ordinateur,
// Chrome sur Android avec câble OTG ; pas Safari, pas Firefox, pas d'iPhone).
//
// Deux usages :
//  - describeDevice() : lecture NON destructive des descripteurs (aucune commande envoyée)
//  - WebUsbTransport : transport KiwiLink par transferts de contrôle « vendeur »,
//    uniquement quand l'appli Kiwi (kiwi.nwa / usb-test.nwa) expose son interface.

export const NUMWORKS_FILTERS = [{ vendorId: 0x0483, productId: 0xa291 }];
export const KIWI_IFACE = { classCode: 0xff, subclassCode: 0x4b };
export const REQ = { WRITE: 0x4b, READ: 0x4c, STATUS: 0x4d };
export const MAX_TRANSFER = 512;
// Envois vers la calculatrice découpés en paquets de 64 octets : un seul paquet USB
// par transfert de contrôle (c'est la forme validée sur une vraie N0120).
export const MAX_OUT = 64;

export const hasWebUSB = () => typeof navigator !== 'undefined' && !!navigator.usb;

export function webUsbSupportHint() {
  if (hasWebUSB()) return null;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/iPhone|iPad|iPod/.test(ua)) return "L'iPhone et l'iPad n'autorisent pas WebUSB : utilise un ordinateur ou un téléphone Android avec Chrome.";
  if (/Firefox/.test(ua)) return 'Firefox ne gère pas WebUSB : ouvre cette page dans Chrome ou Edge.';
  if (/Safari/.test(ua) && !/Chrome/.test(ua)) return 'Safari ne gère pas WebUSB : ouvre cette page dans Chrome ou Edge.';
  if (typeof isSecureContext !== 'undefined' && !isSecureContext) return 'WebUSB demande une page en HTTPS (ou localhost).';
  return "Ce navigateur ne propose pas WebUSB : essaie Chrome ou Edge.";
}

const CLASS_NAMES = { 0x00: 'définie par l’interface', 0x02: 'CDC (série)', 0x03: 'HID', 0x08: 'stockage', 0x0a: 'CDC données', 0xfe: 'application (DFU)', 0xff: 'vendeur' };
export const className = (c) => `${CLASS_NAMES[c] || 'autre'} (0x${c.toString(16).padStart(2, '0')})`;
const hex4 = (v) => `0x${v.toString(16).padStart(4, '0')}`;

// Lecture des descripteurs déjà fournis par le système : aucune requête n'est envoyée.
export function describeDevice(d) {
  return {
    vendorId: hex4(d.vendorId), productId: hex4(d.productId),
    usbVersion: `${d.usbVersionMajor}.${d.usbVersionMinor}${d.usbVersionSubminor || ''}`,
    deviceVersion: `${d.deviceVersionMajor}.${d.deviceVersionMinor}.${d.deviceVersionSubminor}`,
    deviceClass: className(d.deviceClass),
    manufacturer: d.manufacturerName || '—', product: d.productName || '—', serial: d.serialNumber || '—',
    opened: d.opened,
    configurations: (d.configurations || []).map((c) => ({
      value: c.configurationValue, name: c.configurationName || '',
      interfaces: c.interfaces.map((i) => ({
        number: i.interfaceNumber,
        alternates: i.alternates.map((a) => ({
          setting: a.alternateSetting, class: className(a.interfaceClass), classCode: a.interfaceClass,
          subclass: a.interfaceSubclass, protocol: a.interfaceProtocol, name: a.interfaceName || '',
          endpoints: a.endpoints.map((e) => ({ number: e.endpointNumber, direction: e.direction === 'in' ? 'IN' : 'OUT', type: e.type, packetSize: e.packetSize })),
        })),
      })),
    })),
  };
}

// Mode reconnu d'après les descripteurs
export function deviceMode(d) {
  const alts = (d.configurations || []).flatMap((c) => c.interfaces.flatMap((i) => i.alternates));
  if (alts.some((a) => a.interfaceClass === KIWI_IFACE.classCode && a.interfaceSubclass === KIWI_IFACE.subclassCode)) return 'kiwi';
  if (alts.some((a) => a.interfaceClass === 0xfe && a.interfaceSubclass === 1)) return 'dfu';
  return 'unknown';
}

export const MODE_TEXT = {
  kiwi: 'Appli Kiwi détectée : interface KiwiLink disponible.',
  dfu: "Mode « Calculatrice connectée » (DFU) d'Epsilon : seul le transfert de fichiers est possible. Lance l'appli Kiwi sur la calculatrice AVANT de brancher le câble.",
  unknown: 'Interface inconnue.',
};

export async function requestNumWorks() {
  return navigator.usb.requestDevice({ filters: NUMWORKS_FILTERS });
}

export async function knownNumWorks() {
  if (!hasWebUSB()) return [];
  const list = await navigator.usb.getDevices();
  return list.filter((d) => d.vendorId === 0x0483 && d.productId === 0xa291);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Transport KiwiLink sur WebUSB. N'utilise que les requêtes vendeur de l'appli Kiwi :
// jamais de commande DFU.
export class WebUsbTransport {
  constructor(device, { pollMs = 20, log = null } = {}) {
    this.device = device; this.pollMs = pollMs; this.log = log;
    this.kind = 'webusb'; this.label = 'USB (WebUSB)';
    this.queue = []; this.listeners = []; this.closeListeners = []; this.tickListeners = []; this.lastTick = 0;
    this.running = false; this.iface = 0;
    // numéros de départ au hasard : une nouvelle session ne se confond pas avec l'ancienne
    this.wSeq = 1 + Math.floor(Math.random() * 0xfffe); this.rSeq = 1 + Math.floor(Math.random() * 0xfffe);
    this.stats = { outTransfers: 0, inTransfers: 0, bytesOut: 0, bytesIn: 0, stalls: 0, errors: 0 };
  }

  async open() {
    const d = this.device;
    if (deviceMode(d) !== 'kiwi') throw new Error(MODE_TEXT[deviceMode(d)]);
    if (!d.opened) await d.open();
    if (d.configuration === null) await d.selectConfiguration(1);
    const iface = d.configuration.interfaces.find((i) => i.alternates.some((a) => a.interfaceClass === KIWI_IFACE.classCode && a.interfaceSubclass === KIWI_IFACE.subclassCode));
    this.iface = iface.interfaceNumber;
    if (!iface.claimed) await d.claimInterface(this.iface);
    this.running = true;
    this._loop();
    this._onDisconnect = (e) => { if (e.device === d) this._closed('déconnectée'); };
    navigator.usb.addEventListener('disconnect', this._onDisconnect);
  }

  setup(request) { return { requestType: 'vendor', recipient: 'interface', request, value: 0, index: this.iface }; }

  send(bytes) {
    if (!this.running) throw new Error('USB fermé');
    for (let i = 0; i < bytes.length; i += MAX_OUT) this.queue.push(bytes.slice(i, i + MAX_OUT));
  }

  onData(fn) { this.listeners.push(fn); }
  onClose(fn) { this.closeListeners.push(fn); }
  // appelé régulièrement par la boucle USB (sans minuterie du navigateur)
  onTick(fn) { this.tickListeners.push(fn); }

  // État du transport côté calculatrice (requête de diagnostic 0x4D)
  async status() {
    const r = await this.device.controlTransferIn(this.setup(REQ.STATUS), 64);
    if (r.status !== 'ok' || !r.data || r.data.byteLength < 26) return null;
    const v = r.data;
    const u32 = (o) => v.getUint32(o, true);
    return {
      magic: String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)), version: v.getUint8(4),
      model: v.getUint8(5) === 0x20 ? 'N0120' : 'N0110/N0115', rxFree: v.getUint16(6, true), txUsed: v.getUint16(8, true),
      setups: u32(10), bytesIn: u32(14), bytesOut: u32(18), stalls: u32(22),
    };
  }

  // Numéro d'échange suivant (1 à 65535) : la calculatrice reconnaît une répétition
  _next(v) { return v >= 0xffff ? 1 : v + 1; }

  // Boucle d'échange continue : pas de minuterie quand ça bouge (les minuteries sont
  // ralenties par le navigateur, surtout quand l'onglet est en arrière-plan). Le rythme
  // est donné par l'USB lui-même (environ 1 ms par échange).
  async _loop() {
    let idleSince = performance.now();
    while (this.running) {
      try {
        let moved = false;
        if (this.queue.length) {
          const chunk = this.queue[0];
          const r = await this.device.controlTransferOut({ ...this.setup(REQ.WRITE), value: this.wSeq }, chunk);
          this.stats.outTransfers++;
          if (r.status === 'ok') { this.queue.shift(); this.wSeq = this._next(this.wSeq); this.stats.bytesOut += chunk.length; moved = true; }
          else this.stats.stalls++; // file de la calculatrice pleine : on lit d'abord, puis on réessaie (même numéro)
        }
        const r = await this.device.controlTransferIn({ ...this.setup(REQ.READ), value: this.rSeq }, MAX_TRANSFER);
        this.stats.inTransfers++;
        if (r.status === 'ok') {
          this.rSeq = this._next(this.rSeq);
          if (r.data && r.data.byteLength) {
            const bytes = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength).slice();
            this.stats.bytesIn += bytes.length;
            this.lastRx = Date.now();
            this.listeners.forEach((fn) => fn(bytes));
            moved = true;
          }
        } else if (r.status === 'stall') this.stats.stalls++;
        const t = performance.now();
        if (t - this.lastTick > 40) { this.lastTick = t; this.tickListeners.forEach((fn) => fn()); }
        if (moved || this.queue.length) idleSince = t;
        // au repos depuis un moment et onglet visible : on souffle un peu (économie de CPU)
        else if (t - idleSince > 1500 && !document.hidden) await sleep(4);
      } catch (e) {
        this.stats.errors++;
        if (e && (e.name === 'NotFoundError' || e.name === 'InvalidStateError')) { this._closed(e.message); return; }
        // erreur de transfert : on recommence avec le même numéro (pas de perte, pas de doublon)
        if (this.stats.errors % 20 === 1) this.log?.(`USB : ${e.message || e} (repris automatiquement)`);
        await new Promise((r) => queueMicrotask(r));
      }
    }
  }

  _closed(reason) {
    if (!this.running) return;
    this.running = false;
    navigator.usb.removeEventListener('disconnect', this._onDisconnect);
    this.closeListeners.forEach((fn) => fn(reason));
  }

  async close() {
    this._closed('fermé');
    try { await this.device.releaseInterface(this.iface); } catch { /* déjà libéré */ }
    try { await this.device.close(); } catch { /* déjà fermé */ }
  }
}
