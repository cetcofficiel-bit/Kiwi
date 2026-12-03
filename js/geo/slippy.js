// Carte déplaçable et zoomable, sans bibliothèque : tuiles Web Mercator (IGN, OSM),
// glisser à la souris ou au doigt, molette, pincement à deux doigts, double-clic,
// boutons + / -, marqueurs et traits. Utilisée par Vu du Ciel.
import { PROVIDERS } from '../loyer/map.js';

const T = 256;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function toWorld(lat, lng, z) {
  const n = T * 2 ** z;
  const r = (clamp(lat, -85, 85) * Math.PI) / 180;
  return [((lng + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
}
export function toLatLng(x, y, z) {
  const n = T * 2 ** z;
  const lng = (x / n) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return [lat, lng];
}
// distance en km (formule de haversine)
export function km(a, b) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad, dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export class Slippy {
  constructor({ provider = 'plan', center = [46.6, 2.5], zoom = 5, minZoom = 4, maxZoom = 18, bounds = null, onTap = null, label = 'Carte' } = {}) {
    this.provider = provider; this.z = zoom; this.minZoom = minZoom; this.maxZoom = maxZoom; this.bounds = bounds; this.onTap = onTap;
    this.center = center; this.markers = []; this.lines = [];
    this.el = document.createElement('div');
    this.el.className = 'sl';
    this.el.setAttribute('role', 'application');
    this.el.setAttribute('aria-label', label);
    this.el.tabIndex = 0;
    this.tiles = document.createElement('div'); this.tiles.className = 'sl-tiles';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.svg.setAttribute('class', 'sl-svg');
    this.pins = document.createElement('div'); this.pins.className = 'sl-pins';
    const ui = document.createElement('div'); ui.className = 'sl-zoom';
    ui.innerHTML = '<button type="button" aria-label="Zoomer">+</button><button type="button" aria-label="Dézoomer">−</button>';
    ui.children[0].onclick = (e) => { e.stopPropagation(); this.zoomBy(1); };
    ui.children[1].onclick = (e) => { e.stopPropagation(); this.zoomBy(-1); };
    this.credit = document.createElement('small'); this.credit.className = 'sl-credit';
    this.el.append(this.tiles, this.svg, this.pins, ui, this.credit);
    this.cache = new Map();
    this._bind();
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.render()) : null;
    this.ro?.observe(this.el);
  }

  setProvider(p) { if (p !== this.provider) { this.provider = p; this.tiles.replaceChildren(); this.cache.clear(); this.render(); } }
  setView(center, zoom = this.z) { this.center = center; this.z = clamp(Math.round(zoom), this.minZoom, this.maxZoom); this._limit(); this.render(); }
  setBounds(b) { this.bounds = b; this._limit(); this.render(); }

  // centre la vue sur un ensemble de points
  fit(points, pad = 40) {
    if (!points.length) return;
    const w = this.el.clientWidth || 320, hgt = this.el.clientHeight || 240;
    for (let z = this.maxZoom; z >= this.minZoom; z--) {
      const px = points.map((p) => toWorld(p[0], p[1], z));
      const xs = px.map((p) => p[0]), ys = px.map((p) => p[1]);
      if (Math.max(...xs) - Math.min(...xs) <= w - 2 * pad && Math.max(...ys) - Math.min(...ys) <= hgt - 2 * pad) {
        const c = toLatLng((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, z);
        this.setView(c, Math.min(z, 15));
        return;
      }
    }
    this.setView(points[0], this.minZoom);
  }

  setMarkers(list) { this.markers = list; this.render(); }   // { at:[lat,lng], color, label, big, flag }
  setLines(list) { this.lines = list; this.render(); }       // { from:[lat,lng], to:[lat,lng], color }

  zoomBy(d, ax = null, ay = null) {
    const nz = clamp(this.z + d, this.minZoom, this.maxZoom);
    if (nz === this.z) return;
    const w = this.el.clientWidth, hgt = this.el.clientHeight;
    ax = ax ?? w / 2; ay = ay ?? hgt / 2;
    // le point sous le curseur reste sous le curseur
    const [cx, cy] = toWorld(this.center[0], this.center[1], this.z);
    const under = toLatLng(cx - w / 2 + ax, cy - hgt / 2 + ay, this.z);
    const [ux, uy] = toWorld(under[0], under[1], nz);
    this.center = toLatLng(ux - ax + w / 2, uy - ay + hgt / 2, nz);
    this.z = nz;
    this._limit();
    this.render();
  }

  _limit() {
    if (!this.bounds) return;
    const [[s, w], [n, e]] = this.bounds;
    this.center = [clamp(this.center[0], s, n), clamp(this.center[1], w, e)];
  }

  _bind() {
    const pts = new Map();
    let start = null, moved = 0, pinch = null;
    this.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.sl-zoom')) return;
      this.el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) { start = { x: e.clientX, y: e.clientY, c: toWorld(this.center[0], this.center[1], this.z) }; moved = 0; }
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.z }; }
    });
    this.el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const target = Math.round(pinch.z + Math.log2(d / pinch.d));
        if (target !== this.z) { const r = this.el.getBoundingClientRect(); this.zoomBy(target - this.z, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); }
        return;
      }
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      this.center = toLatLng(start.c[0] - dx, start.c[1] - dy, this.z);
      this._limit();
      this._schedule();
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0) {
        if (start && moved < 6 && this.onTap) {
          const r = this.el.getBoundingClientRect();
          const [cx, cy] = toWorld(this.center[0], this.center[1], this.z);
          this.onTap(toLatLng(cx - r.width / 2 + (e.clientX - r.left), cy - r.height / 2 + (e.clientY - r.top), this.z));
        }
        start = null;
      } else if (pts.size === 1) {
        const [p] = [...pts.values()];
        start = { x: p[0], y: p[1], c: toWorld(this.center[0], this.center[1], this.z) }; moved = 99;
      }
    };
    this.el.addEventListener('pointerup', up);
    this.el.addEventListener('pointercancel', up);
    let wheelAcc = 0;
    this.el.addEventListener('wheel', (e) => {
      e.preventDefault();
      wheelAcc += e.deltaY;
      if (Math.abs(wheelAcc) < 60) return;
      const r = this.el.getBoundingClientRect();
      this.zoomBy(wheelAcc < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top);
      wheelAcc = 0;
    }, { passive: false });
    this.el.addEventListener('dblclick', (e) => { const r = this.el.getBoundingClientRect(); this.zoomBy(1, e.clientX - r.left, e.clientY - r.top); });
    this.el.addEventListener('keydown', (e) => {
      const step = 80;
      const [cx, cy] = toWorld(this.center[0], this.center[1], this.z);
      const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (mv) { e.preventDefault(); e.stopPropagation(); this.center = toLatLng(cx + mv[0], cy + mv[1], this.z); this._limit(); this.render(); }
      if (e.key === '+' || e.key === '=') { e.stopPropagation(); this.zoomBy(1); }
      if (e.key === '-') { e.stopPropagation(); this.zoomBy(-1); }
    });
  }

  _schedule() { if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(); }); }

  render() {
    const w = this.el.clientWidth, hgt = this.el.clientHeight;
    if (!w || !hgt) return;
    const p = PROVIDERS[this.provider] || PROVIDERS.osm;
    this.credit.textContent = p.credit;
    const z = this.z, max = 2 ** z;
    const [cx, cy] = toWorld(this.center[0], this.center[1], z);
    const ox = cx - w / 2, oy = cy - hgt / 2;
    const x0 = Math.floor(ox / T), y0 = Math.floor(oy / T), x1 = Math.floor((ox + w) / T), y1 = Math.floor((oy + hgt) / T);
    const want = new Set();
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (ty < 0 || ty >= max) continue;
      const wx = ((tx % max) + max) % max;
      const k = `${z}/${wx}/${ty}/${tx}`;
      want.add(k);
      let img = this.cache.get(k);
      if (!img) {
        img = document.createElement('img');
        img.alt = ''; img.draggable = false; img.decoding = 'async';
        img.src = p.url(z, wx, ty);
        this.cache.set(k, img);
        this.tiles.appendChild(img);
      }
      img.style.transform = `translate(${Math.round(tx * T - ox)}px, ${Math.round(ty * T - oy)}px)`;
    }
    for (const [k, img] of this.cache) if (!want.has(k)) { img.remove(); this.cache.delete(k); }
    // traits et marqueurs
    const pos = (ll) => { const [x, y] = toWorld(ll[0], ll[1], z); return [x - ox, y - oy]; };
    this.svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
    this.svg.innerHTML = this.lines.map((l) => { const [a, b] = [pos(l.from), pos(l.to)]; return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${l.color || '#1E3A2F'}" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>`; }).join('');
    this.pins.replaceChildren(...this.markers.map((m) => {
      const [x, y] = pos(m.at);
      const d = document.createElement('span');
      d.className = `sl-pin${m.flag ? ' flag' : ''}${m.big ? ' big' : ''}`;
      d.style.transform = `translate(${x}px, ${y}px)`;
      d.style.setProperty('--c', m.color || '#F0466A');
      if (m.label) { const t = document.createElement('b'); t.textContent = m.label; d.appendChild(t); }
      return d;
    }));
  }

  destroy() { this.ro?.disconnect(); this.el.remove(); }
}
