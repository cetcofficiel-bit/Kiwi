// QR code pour rejoindre le salon (bibliothèque chargée à la demande).
let lib = null;
export async function qrSVG(text) {
  try {
    if (!lib) lib = (await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm')).default;
    const qr = lib(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code pour rejoindre le salon" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#1E3A2F"/></svg>`;
  } catch (e) {
    console.warn('[kiwi] QR code indisponible', e);
    return null;
  }
}

import { h, icon } from './dom.js';
import { I } from './ui.js';
import { sfx } from './sfx.js';

const closeOn = (root, close) => {
  root.addEventListener('click', (e) => { if (e.target === root) close(); });
  root._close = close;
  document.body.appendChild(root);
};

// QR code en plein écran (à faire scanner aux potes qui sont à côté)
export function showQR(url, code) {
  const close = () => { root.classList.add('out'); setTimeout(() => root.remove(), 200); };
  const box = h('div', { class: 'qr-big' });
  const root = h('div', { class: 'modal-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'QR code du salon' },
    h('div', { class: 'modal glass pop qr-modal' },
      h('h2', null, 'Scanne pour rejoindre'),
      box,
      h('div', { class: 'code-letters tv-code' }, code.split('').map((l, i) => h('span', { class: 'code-l', style: { '--i': i } }, l))),
      h('p', { class: 'muted' }, "Avec l'appareil photo du téléphone, ou le bouton « Scanner » de Kiwi."),
      h('button', { class: 'btn ghost', type: 'button', 'data-autofocus': '1', onClick: () => { sfx.back(); close(); } }, h('span', null, 'Fermer'))));
  closeOn(root, close);
  qrSVG(url).then((svg) => { box.innerHTML = svg || `<b class="tv-qr-fallback">${code}</b>`; });
  setTimeout(() => root.querySelector('[data-autofocus]')?.focus(), 30);
}

// Lecture d'un QR code avec la caméra (Chrome/Android). Renvoie le code du salon.
export const canScan = () => 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

export function scanQR() {
  return new Promise(async (resolve) => {
    let stream = null, timer = 0, done = false;
    const finish = (code) => {
      if (done) return; done = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      root.classList.add('out'); setTimeout(() => root.remove(), 200);
      resolve(code);
    };
    const video = h('video', { class: 'scan-video', autoplay: true, playsinline: true, muted: true });
    const root = h('div', { class: 'modal-root', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Scanner un QR code' },
      h('div', { class: 'modal glass pop scan-modal' },
        h('h2', null, 'Vise le QR code'),
        h('div', { class: 'scan-frame' }, video, h('span', { class: 'scan-line' })),
        h('p', { class: 'muted' }, 'Le salon s\'ouvre tout seul dès que le code est lu.'),
        h('button', { class: 'btn ghost', type: 'button', onClick: () => finish(null) }, icon(I.x), h('span', null, 'Annuler'))));
    closeOn(root, () => finish(null));
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream;
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      timer = setInterval(async () => {
        if (video.readyState < 2) return;
        try {
          const found = await det.detect(video);
          for (const f of found) {
            const m = String(f.rawValue).match(/#\/(?:r|tv)\/([A-Za-z]{4})/) || String(f.rawValue).trim().match(/^([A-Za-z]{4})$/);
            if (m) { sfx.correct(); finish(m[1].toUpperCase()); return; }
          }
        } catch { /* image pas prête */ }
      }, 300);
    } catch (e) {
      console.warn('[kiwi] caméra', e);
      finish(null);
    }
  });
}
