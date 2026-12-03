// Toile de Gribouille vue par la calculatrice : 100 x 75 pixels, un indice de palette
// par pixel. Les traits de Kiwi (coordonnées 0..1, épaisseur en millièmes de largeur)
// sont redessinés ici avec un tampon rond, exactement comme dans l'appli NumWorks
// (native/canvas.cpp), pour que les deux toiles soient identiques.
import { CANVAS_W, CANVAS_H, PALETTE } from './protocol.js';

// Couleur CSS -> indice de palette le plus proche
export function paletteIndex(css) {
  const m = /^#?([0-9a-f]{6})$/i.exec(css || '');
  if (!m) return 1;
  const v = parseInt(m[1], 16);
  const r = v >> 16, g = (v >> 8) & 255, b = v & 255;
  let best = 1, bd = Infinity;
  PALETTE.forEach((p, i) => {
    const q = parseInt(p.slice(1), 16);
    const d = (r - (q >> 16)) ** 2 + (g - ((q >> 8) & 255)) ** 2 + (b - (q & 255)) ** 2;
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}

// Épaisseur Kiwi (1/1000 de la largeur d'une toile de 1200 px) -> rayon du tampon
export function radiusFor(w) { return w <= 5 ? 0 : w <= 12 ? 1 : w <= 25 ? 2 : 3; }

export class Raster {
  constructor() { this.px = new Uint8Array(CANVAS_W * CANVAS_H); this.dirty = new Uint8Array(CANVAS_H); this.strokes = []; }

  clear() { this.px.fill(0); this.dirty.fill(1); this.strokes = []; }

  stamp(x, y, r, c) {
    for (let dy = -r; dy <= r; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= CANVAS_H) continue;
      for (let dx = -r; dx <= r; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= CANVAS_W || dx * dx + dy * dy > r * r + r) continue;
        const i = yy * CANVAS_W + xx;
        if (this.px[i] !== c) { this.px[i] = c; this.dirty[yy] = 1; }
      }
    }
  }

  // segment entre deux points en pixels entiers
  line(x0, y0, x1, y1, r, c) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let t = 0; t <= n; t++) {
      const x = n ? x0 + Math.round(((x1 - x0) * t) / n) : x0;
      const y = n ? y0 + Math.round(((y1 - y0) * t) / n) : y0;
      this.stamp(x, y, r, c);
    }
  }

  static toPx(p) { return [Math.max(0, Math.min(CANVAS_W - 1, Math.floor(p[0] * CANVAS_W))), Math.max(0, Math.min(CANVAS_H - 1, Math.floor(p[1] * CANVAS_H)))]; }

  // dessine les points [from..] d'un trait
  drawStroke(s, from = 0) {
    const r = radiusFor(s.w), c = paletteIndex(s.c);
    const pts = s.pts.map(Raster.toPx);
    if (pts.length === 1 || from === 0) { const [x, y] = pts[0]; this.stamp(x, y, r, c); }
    for (let i = Math.max(1, from); i < pts.length; i++) this.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], r, c);
  }

  redraw() { this.px.fill(0); this.dirty.fill(1); for (const s of this.strokes) this.drawStroke(s, 0); }

  // événements « fx » de Gribouille
  fx(f) {
    if (f.t === 's') { const s = { id: f.id, c: f.c, w: f.w, pts: [...f.p] }; this.strokes.push(s); this.drawStroke(s, 0); }
    else if (f.t === 'a') { const s = this.strokes.find((x) => x.id === f.id); if (s) { const from = s.pts.length; s.pts.push(...f.p); this.drawStroke(s, from); } }
    else if (f.t === 'undo') { this.strokes = this.strokes.filter((x) => x.id !== f.id); this.redraw(); }
    else if (f.t === 'clear') this.clear();
    else if (f.t === 'sync') {
      if (f.i === 0) this.strokes = [];
      for (const x of f.part) if (!this.strokes.some((s) => s.id === x.id)) this.strokes.push({ id: x.id, c: x.c, w: x.w, pts: x.p });
      this.redraw();
    }
  }
}
