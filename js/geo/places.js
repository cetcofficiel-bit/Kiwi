// Lieux de Vu du Ciel. Les photos aériennes viennent de l'IGN (Licence Ouverte) : n'importe
// quel point de France peut servir. Facile : lieux célèbres ; normal : villes ; expert : un point
// tiré au hasard dans la campagne, dont la commune est retrouvée par le géocodage de l'IGN.

export const FAMOUS = [
  ['Tour Eiffel, Paris', 48.8584, 2.2945], ['Mont-Saint-Michel', 48.6361, -1.5115], ['Vieux-Port, Marseille', 43.2951, 5.3741],
  ['Cité de Carcassonne', 43.2066, 2.3640], ['Château de Chambord', 47.6162, 1.5170], ['Dune du Pilat', 44.5895, -1.2129],
  ['Fourvière, Lyon', 45.7623, 4.8225], ['Place de la Bourse, Bordeaux', 44.8412, -0.5700], ['Cathédrale de Strasbourg', 48.5818, 7.7509],
  ['Promenade des Anglais, Nice', 43.6950, 7.2650], ['Annecy et son lac', 45.8992, 6.1294], ['Falaises d’Étretat', 49.7076, 0.2030],
  ['Château de Versailles', 48.8049, 2.1204], ['Saint-Malo intra-muros', 48.6493, -2.0257], ['Grand-Place, Lille', 50.6372, 3.0633],
  ['Capitole, Toulouse', 43.6045, 1.4440], ['Palais des Papes, Avignon', 43.9508, 4.8076], ['Arènes de Nîmes', 43.8347, 4.3597],
  ['Pont du Gard', 43.9475, 4.5350], ['Viaduc de Millau', 44.0777, 3.0228], ['Rocamadour', 44.7990, 1.6180],
  ['Sanctuaire de Lourdes', 43.0975, -0.0583], ['Petite Venise, Colmar', 48.0735, 7.3590], ['Chamonix-Mont-Blanc', 45.9237, 6.8694],
  ['Grande Plage, Biarritz', 43.4840, -1.5580], ['Vieux-Port, La Rochelle', 46.1556, -1.1517], ['Château des ducs, Nantes', 47.2160, -1.5497],
  ['Cathédrale de Reims', 49.2537, 4.0340], ['Cathédrale d’Amiens', 49.8947, 2.3022], ['Stade de France', 48.9245, 2.3602],
  ['Arc de Triomphe, Paris', 48.8738, 2.2950], ['Disneyland Paris', 48.8722, 2.7758], ['Futuroscope', 46.6693, 0.3684],
  ['Puy de Dôme', 45.7722, 2.9640], ['Port de Saint-Tropez', 43.2710, 6.6400], ['La Croisette, Cannes', 43.5510, 7.0170],
  ['Ajaccio', 41.9192, 8.7386], ['Bonifacio', 41.3870, 9.1590], ['Le Havre (centre reconstruit)', 49.4938, 0.1077],
  ['Port de Calais', 50.9650, 1.8600], ['Pointe du Raz', 48.0390, -4.7390], ['Place de la Comédie, Montpellier', 43.6085, 3.8800],
  ['La Bastille, Grenoble', 45.1985, 5.7250], ['Château de Chenonceau', 47.3249, 1.0703], ['Aéroport Paris-Charles-de-Gaulle', 49.0097, 2.5479],
  ['Port de Brest', 48.3800, -4.4900], ['Gorges du Verdon', 43.7600, 6.3200], ['Île de Ré, le pont', 46.1700, -1.2400],
  ['Notre-Dame de Paris', 48.8530, 2.3499], ['Circuit des 24 Heures du Mans', 47.9560, 0.2070],
];

export const CITIES = [
  ['Paris', 48.857, 2.352], ['Marseille', 43.296, 5.370], ['Lyon', 45.764, 4.836], ['Toulouse', 43.605, 1.444], ['Nice', 43.703, 7.266],
  ['Nantes', 47.218, -1.554], ['Montpellier', 43.611, 3.877], ['Strasbourg', 48.573, 7.752], ['Bordeaux', 44.838, -0.579], ['Lille', 50.629, 3.057],
  ['Rennes', 48.117, -1.678], ['Reims', 49.258, 4.032], ['Toulon', 43.124, 5.928], ['Saint-Étienne', 45.440, 4.387], ['Le Havre', 49.494, 0.108],
  ['Grenoble', 45.188, 5.724], ['Dijon', 47.322, 5.041], ['Angers', 47.478, -0.563], ['Nîmes', 43.837, 4.360], ['Clermont-Ferrand', 45.778, 3.087],
  ['Le Mans', 48.006, 0.199], ['Aix-en-Provence', 43.529, 5.447], ['Brest', 48.390, -4.486], ['Tours', 47.394, 0.685], ['Amiens', 49.894, 2.296],
  ['Limoges', 45.834, 1.262], ['Annecy', 45.899, 6.129], ['Perpignan', 42.699, 2.895], ['Metz', 49.119, 6.176], ['Besançon', 47.238, 6.024],
  ['Orléans', 47.903, 1.909], ['Rouen', 49.443, 1.099], ['Mulhouse', 47.750, 7.336], ['Caen', 49.183, -0.371], ['Nancy', 48.692, 6.184],
  ['Pau', 43.295, -0.371], ['Bayonne', 43.493, -1.475], ['Poitiers', 46.580, 0.340], ['Angoulême', 45.648, 0.156], ['Périgueux', 45.185, 0.721],
  ['Agen', 44.203, 0.616], ['Montauban', 44.018, 1.355], ['Albi', 43.929, 2.146], ['Rodez', 44.351, 2.575], ['Narbonne', 43.184, 3.004],
  ['Béziers', 43.344, 3.216], ['Sète', 43.403, 3.693], ['Arles', 43.677, 4.628], ['Valence', 44.933, 4.892], ['Chambéry', 45.565, 5.918],
  ['Mâcon', 46.307, 4.829], ['Bourges', 47.081, 2.399], ['Nevers', 46.991, 3.159], ['Auxerre', 47.798, 3.567], ['Troyes', 48.297, 4.074],
  ['Chartres', 48.444, 1.489], ['Blois', 47.586, 1.336], ['Vannes', 47.658, -2.761], ['Lorient', 47.748, -3.370], ['Quimper', 47.996, -4.102],
  ['Saint-Brieuc', 48.514, -2.760], ['Laval', 48.071, -0.773], ['Cherbourg', 49.634, -1.622], ['Saint-Nazaire', 47.274, -2.214],
  ['La Roche-sur-Yon', 46.671, -1.426], ['Niort', 46.324, -0.459], ['Épinal', 48.172, 6.450], ['Belfort', 47.638, 6.863], ['Gap', 44.559, 6.079],
  ['Bastia', 42.697, 9.451], ['Évreux', 49.024, 1.151], ['Beauvais', 49.430, 2.081], ['Charleville-Mézières', 49.762, 4.726], ['Colmar', 48.079, 7.358],
];

// France métropolitaine simplifiée (lng, lat), légèrement en retrait des côtes et frontières
const MAINLAND = [
  [2.50, 51.02], [3.00, 50.74], [4.10, 50.25], [4.85, 50.08], [5.80, 49.52], [6.35, 49.44], [7.00, 49.15], [8.10, 48.95], [7.62, 48.10],
  [7.52, 47.62], [6.95, 47.43], [6.12, 46.62], [6.15, 46.30], [6.78, 46.15], [6.95, 45.88], [6.65, 45.10], [6.95, 44.30], [7.40, 43.82],
  [6.90, 43.50], [6.20, 43.15], [5.40, 43.32], [4.75, 43.48], [4.15, 43.53], [3.25, 43.15], [3.02, 42.52], [2.00, 42.45], [1.40, 42.65],
  [0.00, 42.75], [-1.45, 43.15], [-1.70, 43.38], [-1.40, 44.05], [-1.18, 44.70], [-1.05, 45.55], [-1.40, 46.20], [-2.05, 46.80], [-2.35, 47.25],
  [-3.20, 47.70], [-4.30, 47.85], [-4.65, 48.35], [-4.15, 48.65], [-3.00, 48.78], [-2.05, 48.60], [-1.55, 48.62], [-1.80, 49.62],
  [-1.25, 49.55], [-0.15, 49.27], [0.25, 49.42], [0.65, 49.80], [1.40, 50.05], [1.62, 50.85],
];
const CORSICA = [[9.40, 42.95], [9.50, 42.60], [9.40, 41.45], [8.85, 41.62], [8.65, 42.20], [8.72, 42.62], [9.28, 42.92]];

function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export function randomPointInFrance() {
  for (;;) {
    const corsica = Math.random() < 0.03;
    const [lng, lat] = corsica ? [8.6 + Math.random() * 1, 41.4 + Math.random() * 1.6] : [-4.7 + Math.random() * 12.9, 42.4 + Math.random() * 8.7];
    if (inside(corsica ? CORSICA : MAINLAND, lng, lat)) return [lat, lng];
  }
}

// Commune la plus proche (Géoplateforme IGN, Licence Ouverte). null si en mer / hors de France.
export async function reverseCommune(lat, lng, fetchImpl = fetch) {
  const r = await fetchImpl(`https://data.geopf.fr/geocodage/reverse?lon=${lng}&lat=${lat}&index=address&limit=1`).then((x) => x.json());
  const f = r?.features?.[0];
  if (!f) return null;
  const [flng, flat] = f.geometry.coordinates;
  const d = Math.hypot((flat - lat) * 111, (flng - lng) * 111 * Math.cos((lat * Math.PI) / 180));
  if (d > 6) return null;
  const ctx = String(f.properties.context || '').split(',').map((s) => s.trim());
  return { name: f.properties.city || f.properties.name, dept: ctx[1] || ctx[0] || '', region: ctx[2] || '' };
}

export async function pickPlaces(level, n) {
  if (level === 'facile' || level === 'normal') {
    const list = [...(level === 'facile' ? FAMOUS : CITIES)].sort(() => Math.random() - 0.5).slice(0, n);
    // en ville, on décale un peu le point pour ne pas toujours tomber pile sur la mairie
    return list.map(([name, lat, lng]) => (level === 'normal'
      ? { name, lat: lat + (Math.random() - 0.5) * 0.012, lng: lng + (Math.random() - 0.5) * 0.016 }
      : { name, lat, lng }));
  }
  const out = await Promise.all(Array.from({ length: n }, async () => {
    for (let k = 0; k < 10; k++) {
      const [lat, lng] = randomPointInFrance();
      try {
        const c = await reverseCommune(lat, lng);
        if (c) return { name: `${c.name}${c.dept ? ` (${c.dept})` : ''}`, lat, lng };
      } catch { return { name: 'Quelque part en France', lat, lng }; }
    }
    const [lat, lng] = randomPointInFrance();
    return { name: 'Quelque part en France', lat, lng };
  }));
  return out;
}
