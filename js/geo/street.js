// Photos prises au sol, pour « Où suis-je ? ». Avec une clé Google Maps : Google Street View (voir gmaps.js).
// Sinon, deux sources libres, chargées directement chez elles :
//  - Mapillary (monde entier, photos sous licence CC BY-SA 4.0) : il faut une clé d'application
//    gratuite (MAPILLARY_TOKEN dans config.js), faite pour être visible dans le navigateur ;
//  - Panoramax (commun géographique libre porté par OpenStreetMap France et l'IGN, sans clé),
//    surtout en France ; chaque photo garde sa licence (CC BY-SA, Licence Ouverte…).
// On ne copie aucune image : chaque joueur les charge depuis ces services, avec le crédit affiché.
import { MAPILLARY_TOKEN } from '../config.js';
import { SEEDS, ZONES } from './world.js';
import { km } from './slippy.js';
import { hasGoogle, googleFind } from './gmaps.js';

const MLY = 'https://graph.mapillary.com';
export const PNX = 'https://api.panoramax.xyz/api';
export const hasMapillary = () => !!MAPILLARY_TOKEN;

async function getJSON(url, ms = 9000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}
const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
// point au hasard à moins de r km du centre
function around([lat, lng], r) {
  const d = Math.sqrt(Math.random()) * r, a = Math.random() * Math.PI * 2;
  return [lat + (d / 111) * Math.cos(a), lng + (d / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(a)];
}
const bbox = ([lat, lng], half) => [lng - half, lat - half, lng + half, lat + half].map((x) => x.toFixed(5)).join(',');

// ---------- recherche d'une photo autour d'un point ----------
// flat = false : seulement des photos à 360° (on peut tourner la tête, comme dans Street View)
async function mlyFind(at, flat = false) {
  // Mapillary refuse les rectangles de plus de 0,01 degré : on cherche dans un carré d'environ 1 km
  const base = `${MLY}/images?access_token=${encodeURIComponent(MAPILLARY_TOKEN)}&fields=id,geometry,computed_geometry,is_pano&limit=100&bbox=${bbox(at, 0.0045)}`;
  const j = await getJSON(base + (flat ? '' : '&is_pano=true'));
  const list = (j.data || []).filter((x) => (x.computed_geometry || x.geometry)?.coordinates && (flat || x.is_pano));
  if (!list.length) return null;
  const x = list[(Math.random() * list.length) | 0];
  const [lng, lat] = (x.computed_geometry || x.geometry).coordinates;
  return { s: 'm', ref: String(x.id), at: [lat, lng] };
}
const isPano = (f) => f.properties?.['pers:interior_orientation']?.field_of_view === 360
  || /equirect/i.test(f.properties?.exif?.['Xmp.GPano.ProjectionType'] || '');
async function pnxFind(at, half = 0.012, flat = false) {
  const j = await getJSON(`${PNX}/search?bbox=${bbox(at, half)}&limit=100`);
  const list = (j.features || []).filter((f) => f.assets?.sd?.href && f.geometry?.coordinates);
  const pool = flat ? list : list.filter(isPano);
  if (!pool.length) return null;
  const f = pool[(Math.random() * pool.length) | 0];
  const [lng, lat] = f.geometry.coordinates;
  const self = (f.links || []).find((l) => l.rel === 'self')?.href || `${PNX}/collections/${f.collection}/items/${f.id}`;
  return { s: 'p', ref: self, at: [lat, lng] };
}

// ---------- tirage des lieux d'une partie ----------
export async function pickSpots(zone, n, { onProgress, open = false, flat = false, have = [] } = {}) {
  const Z = ZONES[zone] || ZONES.monde;
  const useGoogle = !open && hasGoogle();
  const useMly = !useGoogle && hasMapillary();
  // sans clé Mapillary, Panoramax couvre surtout la France : on commence par là
  const tags = useMly || useGoogle ? Z.tags : (zone === 'monde' || zone === 'europe') ? ['fr', 'eu', 'w'] : Z.tags;
  const weights = !useMly && !useGoogle && zone !== 'france' ? { fr: 0.7, eu: 0.25, w: 0.05 }
    : zone === 'monde' ? { w: 0.55, eu: 0.3, fr: 0.15 } : zone === 'europe' ? { eu: 0.8, fr: 0.2 } : { fr: 1 };
  const byTag = Object.fromEntries(tags.map((t) => [t, shuffle(SEEDS.filter((s) => s[3] === t))]));
  const pickSeed = () => {
    let r = Math.random(), tag = tags[0];
    for (const t of tags) { r -= weights[t] || 0; if (r <= 0) { tag = t; break; } }
    const list = byTag[tag]?.length ? byTag[tag] : Object.values(byTag).find((l) => l.length);
    return list?.shift() || null;
  };
  const attempt = async (seed) => {
    const [name, lat, lng] = seed;
    for (let k = 0; k < 3; k++) {
      // d'abord autour du centre, puis de plus en plus loin (banlieue, campagne)
      const at = around([lat, lng], [3, 10, 25][k]);
      try {
        let got = useGoogle ? await googleFind(at, [1500, 8000, 30000][k]) : useMly ? await mlyFind(at, flat) : await pnxFind(at, [0.015, 0.03, 0.05][k], flat);
        if (!got && useMly && seed[3] === 'fr') got = await pnxFind(at, 0.03, flat);
        if (got) return { ...got, near: name };
      } catch { /* service lent ou indisponible : on essaie ailleurs */ }
    }
    return null;
  };
  const spread = zone === 'france' ? 60 : zone === 'europe' ? 150 : 400; // distance minimale entre deux manches (km)
  const spots = [...have];
  let tries = 0;
  // plusieurs recherches en parallèle pour que le chargement reste court
  while (spots.length < n && tries < n * (flat ? 4 : 8)) {
    const seeds = [];
    for (let k = 0; k < Math.min(4, n - spots.length + 1); k++) { const sd = pickSeed(); if (sd) seeds.push(sd); }
    if (!seeds.length) break;
    tries += seeds.length;
    for (const got of await Promise.all(seeds.map(attempt))) {
      if (got && spots.length < n && spots.every((s) => km(s.at, got.at) > spread)) { spots.push(got); onProgress?.(spots.length, n); }
    }
  }
  // clé Google refusée ou injoignable : on bascule sur les sources libres
  if (!spots.length && useGoogle) return pickSpots(zone, n, { onProgress, open: true });
  // pas assez de photos à 360° : on complète avec des photos classiques plutôt que de raccourcir la partie
  if (spots.length < n && !flat && !useGoogle) return pickSpots(zone, n, { onProgress, open, flat: true, have: spots });
  return spots;
}

// ---------- ouverture d'une photo et déplacement le long de la séquence ----------
const SEQ = new Map(); // séquences Mapillary déjà chargées
const PIC = new Map();
export async function openPic(spot) {
  const key = `${spot.s}:${spot.ref}`;
  if (PIC.has(key)) return PIC.get(key);
  const p = spot.s === 'm' ? mlyOpen(spot.ref) : pnxOpen(spot.ref);
  PIC.set(key, p);
  p.catch(() => PIC.delete(key));
  if (PIC.size > 80) PIC.delete(PIC.keys().next().value);
  return p;
}
async function mlyOpen(id) {
  const tok = encodeURIComponent(MAPILLARY_TOKEN);
  const x = await getJSON(`${MLY}/${encodeURIComponent(id)}?access_token=${tok}&fields=id,thumb_2048_url,thumb_original_url,is_pano,computed_compass_angle,compass_angle,sequence,creator`);
  let ids = SEQ.get(x.sequence);
  if (!ids && x.sequence) {
    ids = getJSON(`${MLY}/image_ids?access_token=${tok}&sequence_id=${encodeURIComponent(x.sequence)}`).then((j) => (j.data || []).map((d) => String(d.id))).catch(() => []);
    SEQ.set(x.sequence, ids);
  }
  const list = await (ids || []);
  const i = list.indexOf(String(x.id));
  const STEP = 3; // les images d'une séquence sont souvent à 2-3 m d'écart : on avance par bonds
  const at = (d) => (i < 0 ? null : list[Math.max(0, Math.min(list.length - 1, i + d * STEP))]);
  const nx = at(1), pv = at(-1);
  return {
    url: x.thumb_2048_url, hd: x.thumb_original_url || null, pano: !!x.is_pano, heading: x.computed_compass_angle ?? x.compass_angle ?? 0,
    next: nx && nx !== String(x.id) ? { s: 'm', ref: nx } : null,
    prev: pv && pv !== String(x.id) ? { s: 'm', ref: pv } : null,
    credit: `Image Mapillary${x.creator?.username ? ` par ${x.creator.username}` : ''}, CC BY-SA 4.0`,
    link: 'https://www.mapillary.com',
  };
}
async function pnxOpen(href) {
  const f = await getJSON(href);
  const link = (rel) => (f.links || []).find((l) => l.rel === rel)?.href || null;
  const pr = f.properties || {};
  const nx = link('next'), pv = link('prev');
  const who = (f.providers || []).map((p) => p.name).filter(Boolean)[0] || pr['geovisio:producer'] || '';
  return {
    url: f.assets?.sd?.href || f.assets?.hd?.href, hd: f.assets?.hd?.href || null, pano: isPano(f), heading: pr['view:azimuth'] || 0,
    next: nx ? { s: 'p', ref: nx } : null, prev: pv ? { s: 'p', ref: pv } : null,
    credit: `Photo Panoramax${who ? ` par ${who}` : ''}${pr.license ? `, ${pr.license}` : ''}`,
    link: 'https://panoramax.fr',
  };
}

// ---------- nom du lieu, pour la révélation (OpenStreetMap Nominatim, une requête par manche) ----------
export async function placeName([lat, lng]) {
  try {
    const j = await getJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=10&accept-language=fr`, 5000);
    const a = j.address || {};
    const town = a.city || a.town || a.village || a.municipality || a.county || a.state_district || '';
    const parts = [town, a.state && a.country_code !== 'fr' ? a.state : '', a.country].filter(Boolean);
    return [...new Set(parts)].join(', ') || null;
  } catch { return null; }
}
