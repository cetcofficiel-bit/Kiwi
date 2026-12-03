// Petite carte sans bibliothèque : une mosaïque de tuiles centrée sur une position.
// France : cartes de l'IGN (Géoplateforme, Licence Ouverte Etalab 2.0, sans clé).
// Ailleurs : OpenStreetMap (© contributeurs OpenStreetMap, ODbL), usage léger.
import { h } from '../dom.js';

const IGN = (layer, fmt) => (z, x, y) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=PM&FORMAT=${fmt}&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
export const PROVIDERS = {
  plan: { url: IGN('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'image/png'), credit: '© IGN – Plan IGN (Licence Ouverte)' },
  photo: { url: IGN('ORTHOIMAGERY.ORTHOPHOTOS', 'image/jpeg'), credit: '© IGN – Photographies aériennes (Licence Ouverte)' },
  osm: { url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, credit: '© les contributeurs d’OpenStreetMap (ODbL)' },
};

// Coordonnées « tuile » (Web Mercator) d'un point
function project(lat, lng, z) {
  const n = 2 ** z;
  const x = ((lng + 180) / 360) * n;
  const r = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return [x, y];
}

// Carte de 3 x 3 tuiles ; le marqueur est au centre (position approximative)
export function tileMap(lat, lng, { zoom = 13, provider = 'plan', label = 'Position approximative', radius = true } = {}) {
  const p = PROVIDERS[provider] || PROVIDERS.osm;
  const [fx, fy] = project(lat, lng, zoom);
  const tx = Math.floor(fx), ty = Math.floor(fy);
  // décalage (en px) pour que le point soit au centre de la vue
  const ox = (fx - tx) * 256, oy = (fy - ty) * 256;
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    tiles.push(h('img', {
      src: p.url(zoom, tx + dx, ty + dy), alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', referrerpolicy: 'strict-origin-when-cross-origin',
      style: { left: `${(dx + 1) * 256}px`, top: `${(dy + 1) * 256}px` },
    }));
  }
  return h('figure', { class: 'ly-map', role: 'img', 'aria-label': label },
    h('div', { class: 'ly-map-tiles', style: { transform: `translate(calc(-${256 + ox}px + 50%), calc(-${256 + oy}px + 50%))` } }, tiles),
    radius ? h('span', { class: 'ly-map-zone', 'aria-hidden': 'true' }) : null,
    h('span', { class: 'ly-map-pin', 'aria-hidden': 'true' }),
    h('figcaption', null, h('span', null, label), h('small', null, p.credit)));
}
