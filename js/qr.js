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
