// Visionneuse officielle Mapillary (MapillaryJS, licence MIT) pour « Où suis-je ? » :
// navigation à la Street View (flèches au sol, clic pour avancer, transitions fluides entre photos,
// y compris d'une séquence à l'autre). Chargée seulement quand on joue avec Mapillary.
import { MAPILLARY_TOKEN } from '../config.js';

const V = '4.1.2';
const BASE = `https://cdn.jsdelivr.net/npm/mapillary-js@${V}/dist`;
let loading = null;

export function loadMapillary() {
  if (window.mapillary?.Viewer) return Promise.resolve(window.mapillary);
  if (!loading) {
    loading = new Promise((ok, ko) => {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = `${BASE}/mapillary.css`;
      document.head.appendChild(css);
      const s = document.createElement('script');
      s.src = `${BASE}/mapillary.js`;
      s.async = true;
      s.onload = () => (window.mapillary?.Viewer ? ok(window.mapillary) : ko(new Error('MapillaryJS incomplet')));
      s.onerror = () => { loading = null; ko(new Error('MapillaryJS injoignable')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// Une seule visionneuse par page, réutilisée pour toutes les manches
export class MlyStreet {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'mly';
    this.ready = loadMapillary().then((M) => {
      this.viewer = new M.Viewer({
        accessToken: MAPILLARY_TOKEN,
        imageTiling: true, // morceaux en haute résolution quand on zoome : panneaux lisibles
        container: this.el,
        // pas de minicarte ni de lecteur de séquence : rien qui trahisse le lieu
        component: { cover: false, sequence: false, direction: true, keyboard: true, zoom: true, bearing: false, attribution: true, cache: true, spatial: false, tag: false, popup: false, marker: false, slider: false },
      });
      this.viewer.on?.('image', (e) => { this.here = e?.image?.id; this.onMove?.(this.here !== this.start); });
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.viewer.resize()).observe(this.el);
      return this;
    });
  }
  async show(id, { move = true } = {}) {
    await this.ready;
    this.start = id;
    for (const c of ['direction', 'keyboard']) {
      try { if (move) this.viewer.activateComponent(c); else this.viewer.deactivateComponent(c); } catch { /* composant absent */ }
    }
    await this.viewer.moveTo(id);
  }
  home() { if (this.viewer && this.start) this.viewer.moveTo(this.start).catch(() => {}); }
}
