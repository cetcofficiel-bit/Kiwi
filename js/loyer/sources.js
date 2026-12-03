// Sources des logements de Loyer Mystère. Chaque logement porte sa provenance et ses
// licences ; le jeu affiche toujours clairement de quel type de logement il s'agit :
//
//  - 'community' : VRAI logement proposé par son occupant ou par un partenaire ayant donné
//                  son accord (Supabase, visible seulement après validation) : vraies photos,
//                  vrai loyer.
//  - 'sg'        : VRAI loyer officiel d'un logement HDB à Singapour (Housing & Development
//                  Board, data.gov.sg, Singapore Open Data Licence v1.0) : pas de photos.
//  - 'estimated' : logement IMAGINÉ, loyer ESTIMÉ d'après les loyers moyens au m² 2025
//                  (Observatoire LocService) : jamais présenté comme une vraie annonce.

// ---------- France : loyers moyens au m² 2025 (charges comprises) + position des villes ----------
export const CITIES = [
  // nom, €/m², lat, lng, bord de mer, Île-de-France
  ['Paris', 39.26, 48.857, 2.352, 0, 1], ['Boulogne-Billancourt', 35.17, 48.835, 2.240, 0, 1], ['Montreuil', 26.49, 48.861, 2.443, 0, 1],
  ['Nice', 24.01, 43.703, 7.266, 1], ['Saint-Denis', 23.74, 48.936, 2.357, 0, 1], ['Argenteuil', 22.33, 48.947, 2.248, 0, 1],
  ['Aix-en-Provence', 21.92, 43.529, 5.447], ['Annecy', 21.04, 45.899, 6.129], ['Lyon', 20.46, 45.764, 4.836], ['Bordeaux', 20.12, 44.838, -0.579],
  ['Villeurbanne', 20.04, 45.767, 4.880], ['Montpellier', 19.68, 43.611, 3.877], ['Lille', 18.96, 50.629, 3.057], ['Nantes', 18.8, 47.218, -1.554],
  ['Marseille', 18.78, 43.296, 5.370, 1], ['Strasbourg', 18.2, 48.573, 7.752], ['Rennes', 17.74, 48.117, -1.678], ['Toulouse', 17.6, 43.605, 1.444],
  ['Amiens', 17.1, 49.894, 2.296], ['Angers', 16.85, 47.478, -0.563], ['Dijon', 16.73, 47.322, 5.041], ['Rouen', 16.6, 49.443, 1.099],
  ['Grenoble', 16.41, 45.188, 5.724], ['Tours', 16.38, 47.394, 0.685], ['Caen', 16.07, 49.183, -0.371], ['Reims', 15.97, 49.258, 4.032],
  ['Besançon', 15.89, 47.238, 6.024], ['Toulon', 15.5, 43.124, 5.928, 1], ['Metz', 15, 49.119, 6.176], ['Nancy', 14.96, 48.692, 6.184],
  ['Le Havre', 14.83, 49.494, 0.108, 1], ['Nîmes', 14.79, 43.837, 4.360], ['Orléans', 14.51, 47.903, 1.909], ['Clermont-Ferrand', 14.33, 45.778, 3.087],
  ['Brest', 14.32, 48.390, -4.486, 1], ['Le Mans', 13.68, 48.006, 0.199], ['Perpignan', 12.75, 42.699, 2.895], ['Mulhouse', 12.75, 47.750, 7.336],
  ['Limoges', 12.72, 45.834, 1.262], ['Saint-Étienne', 11.41, 45.440, 4.387],
];
export const cityAvg = (name) => CITIES.find((c) => c[0].toLowerCase() === String(name || '').toLowerCase())?.[1] ?? null;
const inIdf = (lat, lng) => lat != null && lat > 48.1 && lat < 49.25 && lng > 1.4 && lng < 3.6;

// ---------- logements estimés ----------
const QUARTIERS = [
  ['Hyper-centre', 1.08], ['Centre historique', 1.07], ['Quartier de la gare', 1], ['Quartier résidentiel calme', 1],
  ['Près de l’université', 0.97], ['Quartier qui monte', 0.98], ['Périphérie, bien desservie', 0.92], ['Quartier pavillonnaire', 0.94],
];
const TYPES = [['Studio', 'studio', 1, 14, 30, 3], ['T2', 'appartement', 2, 30, 52, 4], ['T3', 'appartement', 3, 50, 78, 3], ['T4', 'appartement', 4, 70, 100, 2], ['T5', 'appartement', 5, 95, 135, 1]];
const FACADES = ['#F3D9B1', '#E9C7A2', '#D7E3EA', '#F1E4C8', '#E6B8A2', '#CFE0C3', '#EEDFE9', '#DCD3C4'];
const ROOFS = ['#8A4B3A', '#5B6B7A', '#7B5E57', '#46505A'];
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
function weighted(list, w) { let t = list.reduce((s, x) => s + w(x), 0) * Math.random(); for (const x of list) { t -= w(x); if (t <= 0) return x; } return list[0]; }
function gauss() { return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }
export function shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function makeEstimated(used = new Set(), zone = 'partout') {
  const pool = CITIES.filter((c) => (zone === 'idf' ? c[5] : zone === 'province' ? !c[5] : true));
  let city;
  do { city = pick(pool); } while (used.has(city[0]) && used.size < pool.length);
  used.add(city[0]);
  const [name, perM2, lat, lng, coast] = city;
  const [type, kind, rooms, smin, smax] = weighted(TYPES, (t) => t[5]);
  const surface = Math.round(rnd(smin, smax));
  const q = coast && Math.random() < 0.3 ? ['Bord de mer', 1.1] : pick(QUARTIERS);
  const floors = 3 + ((Math.random() * 5) | 0);
  const floor = Math.random() < 0.15 ? 0 : 1 + ((Math.random() * (floors - 1)) | 0);
  const furnished = Math.random() < (rooms === 1 ? 0.6 : 0.3);
  const lift = floor >= 3 ? Math.random() < 0.7 : Math.random() < 0.3;
  const balcony = Math.random() < 0.25, terrace = !balcony && Math.random() < 0.1, parking = Math.random() < 0.25, cellar = Math.random() < 0.3;
  const dpe = weighted(['A', 'B', 'C', 'D', 'E', 'F', 'G'], (l) => ({ A: 1, B: 2, C: 5, D: 7, E: 5, F: 3, G: 2 })[l]);
  let k = q[1] * Math.pow(surface / 45, -0.22);   // le m² coûte plus cher dans les petites surfaces
  if (furnished) k *= 1.1;
  if (floor === 0) k *= 0.95;
  if (floor === floors - 1 && floor > 0) k *= 1.03;
  if (floor >= 4 && !lift) k *= 0.96;
  if (balcony) k *= 1.03;
  if (terrace) k *= 1.07;
  if (parking) k *= 1.04;
  if (cellar) k *= 1.01;
  if ('AB'.includes(dpe)) k *= 1.02;
  if ('FG'.includes(dpe)) k *= 0.95;
  k *= 1 + Math.max(-0.1, Math.min(0.1, gauss() * 0.05));
  const rent = Math.max(150, Math.round((perM2 * surface * k) / 5) * 5);
  const features = [lift ? 'Ascenseur' : floor >= 2 ? 'Sans ascenseur' : null, balcony ? 'Balcon' : null, terrace ? 'Terrasse' : null, parking ? 'Parking' : null, cellar ? 'Cave' : null].filter(Boolean);
  return {
    pub: {
      src: 'estimated', title: type === 'Studio' ? 'Studio' : `Appartement ${type}`, kind, country: 'FR', city: name, quartier: q[0],
      lat, lng, mapZoom: 12, surface, rooms, floor, floors, furnished, features, dpe, currency: 'EUR', photos: [],
      look: { facade: pick(FACADES), roof: pick(ROOFS), cols: 3 + ((Math.random() * 2) | 0), win: (Math.random() * 3) | 0 },
      hint: `Moyenne à ${name} : ${String(perM2).replace('.', ',')} €/m²`,
      source: { kind: 'estimated', text: 'Annonce imaginée par Kiwi. Loyer estimé d’après les loyers moyens au m² 2025 (charges comprises) des villes de plus de 100 000 habitants, Observatoire LocService.' },
    },
    rent, avg: perM2,
  };
}

// ---------- logements réels de la communauté (Supabase) ----------
const KIND_TITLE = { studio: 'Studio', appartement: 'Appartement', maison: 'Maison', atypique: 'Logement atypique' };
export async function fetchCommunity(sb, { zone = 'partout', max = 10 } = {}) {
  const { data, error } = await sb.from('loyer_listings').select('*, loyer_photos(*)').eq('status', 'approved').limit(400);
  if (error || !Array.isArray(data)) return [];
  let rows = data.filter((r) => (zone === 'partout' ? true : r.country === 'FR' && (zone === 'idf' ? inIdf(+r.lat, +r.lng) : !inIdf(+r.lat, +r.lng))));
  rows = shuffle(rows).slice(0, max);
  const photos = rows.flatMap((r) => (r.loyer_photos || []).map((p) => p.path));
  const urls = {};
  if (photos.length) {
    const { data: signed } = await sb.storage.from('loyer-photos').createSignedUrls(photos, 6 * 3600);
    for (const s of signed || []) if (s.signedUrl) urls[s.path] = s.signedUrl;
  }
  return rows.map((r) => {
    const avg = r.country === 'FR' ? cityAvg(r.city) : null;
    return {
      pub: {
        src: 'community', title: `${KIND_TITLE[r.kind] || 'Logement'}${r.rooms && r.kind === 'appartement' ? ` T${r.rooms}` : ''}`, kind: r.kind,
        country: r.country, city: r.city, quartier: r.quartier || '', lat: r.lat != null ? +r.lat : null, lng: r.lng != null ? +r.lng : null, mapZoom: 13,
        surface: +r.surface, rooms: r.rooms, floor: r.floor, furnished: r.furnished, features: r.features || [], dpe: r.dpe, description: r.description || '',
        currency: r.currency, rentYear: r.rent_year, chargesIncluded: r.charges_included, id: r.id,
        photos: [...(r.loyer_photos || [])].sort((a, b) => a.position - b.position).map((p) => ({ url: urls[p.path], room: p.room, author: p.author, license: p.license })).filter((p) => p.url),
        hint: avg ? `Moyenne à ${r.city} : ${String(avg).replace('.', ',')} €/m²` : null,
        source: {
          kind: 'community', name: r.source_name || (r.source_type === 'partner' ? 'un partenaire' : 'un joueur'), url: r.source_type === 'partner' ? r.source_url : null,
          text: `${r.source_type === 'partner' ? 'Annonce publiée avec l’accord de' : 'Logement réel proposé par'} ${r.source_name || (r.source_type === 'partner' ? 'notre partenaire' : 'un joueur')} · loyer ${r.rent_year} · ${r.data_license}`,
        },
      },
      rent: r.rent, avg,
    };
  });
}

// ---------- Singapour : loyers officiels HDB ----------
export const SG_DATASET = 'd_c9f57187485a850908655db0e8cfe651';
const SG_TOWNS = {
  'ANG MO KIO': [1.369, 103.845], BEDOK: [1.324, 103.930], BISHAN: [1.351, 103.848], 'BUKIT BATOK': [1.349, 103.749], 'BUKIT MERAH': [1.282, 103.823],
  'BUKIT PANJANG': [1.377, 103.762], 'BUKIT TIMAH': [1.329, 103.802], CENTRAL: [1.290, 103.850], 'CHOA CHU KANG': [1.384, 103.745], CLEMENTI: [1.315, 103.765],
  GEYLANG: [1.318, 103.887], HOUGANG: [1.371, 103.893], 'JURONG EAST': [1.333, 103.742], 'JURONG WEST': [1.340, 103.706], 'KALLANG/WHAMPOA': [1.311, 103.866],
  'MARINE PARADE': [1.302, 103.907], 'PASIR RIS': [1.373, 103.949], PUNGGOL: [1.398, 103.907], QUEENSTOWN: [1.294, 103.786], SEMBAWANG: [1.449, 103.820],
  SENGKANG: [1.392, 103.895], SERANGOON: [1.355, 103.867], TAMPINES: [1.354, 103.944], 'TOA PAYOH': [1.334, 103.856], WOODLANDS: [1.436, 103.786], YISHUN: [1.430, 103.835],
};
// surfaces typiques des logements HDB (la source ne donne que le type)
const SG_TYPES = { '1-ROOM': [1, 33], '2-ROOM': [2, 45], '3-ROOM': [3, 68], '4-ROOM': [4, 92], '5-ROOM': [5, 112], EXECUTIVE: [5, 130] };
const title = (s) => String(s).toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());

export async function fetchSingapore({ max = 5, fetchImpl = fetch } = {}) {
  const base = `https://data.gov.sg/api/action/datastore_search?resource_id=${SG_DATASET}`;
  const head = await fetchImpl(`${base}&limit=1`).then((r) => r.json());
  const total = head?.result?.total || 0;
  if (!total) return [];
  // un paquet récent pris au hasard dans le dernier quart (loyers les plus actuels)
  const offset = Math.max(0, Math.floor(total * 0.75 + Math.random() * (total * 0.25 - 200)));
  const page = await fetchImpl(`${base}&limit=200&offset=${offset}`).then((r) => r.json());
  const recs = (page?.result?.records || []).filter((r) => SG_TYPES[r.flat_type] && Number(r.monthly_rent) > 0);
  const byType = {};
  for (const r of recs) (byType[r.flat_type] = byType[r.flat_type] || []).push(Number(r.monthly_rent));
  const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const seen = new Set();
  const out = [];
  for (const r of shuffle(recs)) {
    if (out.length >= max) break;
    const k = `${r.town}-${r.flat_type}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const [rooms, surface] = SG_TYPES[r.flat_type];
    const pos = SG_TOWNS[r.town] || [1.352, 103.82];
    const today = new Date().toISOString().slice(0, 10);
    out.push({
      pub: {
        src: 'sg', title: `Appartement HDB ${r.flat_type === 'EXECUTIVE' ? '« Executive »' : `${rooms} pièces`}`, kind: 'appartement', country: 'SG',
        city: 'Singapour', quartier: `${title(r.town)} · ${title(r.street_name)}`, lat: pos[0], lng: pos[1], mapZoom: 13, surface, surfaceTypical: true, rooms,
        furnished: null, features: ['Logement public (HDB)'], currency: 'SGD', rentMonth: r.rent_approval_date, photos: [],
        hint: byType[r.flat_type]?.length >= 3 ? `Loyer médian de ce type dans l’échantillon : ${median(byType[r.flat_type])} S$` : null,
        source: {
          kind: 'sg', url: `https://data.gov.sg/datasets/${SG_DATASET}/view`,
          text: `Contains information from Renting Out of Flats from Jan 2021 accessed on ${today} from data.gov.sg which is made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Loyer déclaré par le propriétaire (non vérifié par HDB), approuvé en ${r.rent_approval_date}.`,
        },
      },
      rent: Number(r.monthly_rent), avg: null,
    });
  }
  return out;
}
