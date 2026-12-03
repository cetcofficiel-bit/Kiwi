// Points de départ pour « Où suis-je ? » : des villes où les photos au sol sont nombreuses.
// La photo réellement choisie est tirée au hasard dans un rayon autour du point (ville, banlieue
// ou campagne proche). [nom, lat, lng, zone]  zone : 'fr' (France), 'eu' (Europe), 'w' (reste du monde)
export const SEEDS = [
  // France
  ['Paris', 48.857, 2.352, 'fr'], ['Lyon', 45.764, 4.836, 'fr'], ['Marseille', 43.297, 5.381, 'fr'], ['Toulouse', 43.605, 1.444, 'fr'],
  ['Bordeaux', 44.838, -0.579, 'fr'], ['Nantes', 47.218, -1.554, 'fr'], ['Lille', 50.629, 3.057, 'fr'], ['Strasbourg', 48.573, 7.752, 'fr'],
  ['Rennes', 48.117, -1.678, 'fr'], ['Montpellier', 43.611, 3.877, 'fr'], ['Nice', 43.71, 7.262, 'fr'], ['Grenoble', 45.188, 5.725, 'fr'],
  ['Dijon', 47.322, 5.041, 'fr'], ['Brest', 48.39, -4.486, 'fr'], ['Clermont-Ferrand', 45.778, 3.087, 'fr'], ['Limoges', 45.834, 1.262, 'fr'],
  ['Tours', 47.394, 0.685, 'fr'], ['Rouen', 49.443, 1.1, 'fr'], ['Reims', 49.258, 4.032, 'fr'], ['Metz', 49.119, 6.176, 'fr'],
  ['Besançon', 47.238, 6.024, 'fr'], ['Perpignan', 42.699, 2.895, 'fr'], ['Pau', 43.295, -0.371, 'fr'], ['Caen', 49.182, -0.37, 'fr'],
  ['Annecy', 45.9, 6.129, 'fr'], ['Ajaccio', 41.919, 8.739, 'fr'], ['La Rochelle', 46.16, -1.151, 'fr'], ['Amiens', 49.894, 2.296, 'fr'],
  // Europe
  ['Londres', 51.507, -0.128, 'eu'], ['Manchester', 53.48, -2.242, 'eu'], ['Édimbourg', 55.953, -3.189, 'eu'], ['Dublin', 53.35, -6.26, 'eu'],
  ['Bruxelles', 50.85, 4.352, 'eu'], ['Amsterdam', 52.37, 4.895, 'eu'], ['Rotterdam', 51.922, 4.479, 'eu'], ['Luxembourg', 49.611, 6.13, 'eu'],
  ['Berlin', 52.52, 13.405, 'eu'], ['Munich', 48.137, 11.576, 'eu'], ['Hambourg', 53.551, 9.994, 'eu'], ['Cologne', 50.938, 6.96, 'eu'],
  ['Zurich', 47.377, 8.542, 'eu'], ['Genève', 46.204, 6.143, 'eu'], ['Vienne', 48.208, 16.373, 'eu'], ['Prague', 50.075, 14.438, 'eu'],
  ['Varsovie', 52.23, 21.012, 'eu'], ['Cracovie', 50.065, 19.945, 'eu'], ['Budapest', 47.498, 19.04, 'eu'], ['Bratislava', 48.149, 17.107, 'eu'],
  ['Ljubljana', 46.056, 14.506, 'eu'], ['Zagreb', 45.815, 15.982, 'eu'], ['Belgrade', 44.787, 20.457, 'eu'], ['Bucarest', 44.427, 26.103, 'eu'],
  ['Sofia', 42.698, 23.322, 'eu'], ['Athènes', 37.984, 23.728, 'eu'], ['Thessalonique', 40.64, 22.944, 'eu'], ['Rome', 41.903, 12.496, 'eu'],
  ['Milan', 45.464, 9.19, 'eu'], ['Naples', 40.852, 14.268, 'eu'], ['Florence', 43.77, 11.256, 'eu'], ['Palerme', 38.116, 13.361, 'eu'],
  ['Madrid', 40.417, -3.704, 'eu'], ['Barcelone', 41.385, 2.173, 'eu'], ['Valence', 39.47, -0.376, 'eu'], ['Séville', 37.389, -5.984, 'eu'],
  ['Bilbao', 43.263, -2.935, 'eu'], ['Lisbonne', 38.722, -9.139, 'eu'], ['Porto', 41.158, -8.629, 'eu'], ['Copenhague', 55.676, 12.568, 'eu'],
  ['Stockholm', 59.329, 18.069, 'eu'], ['Göteborg', 57.709, 11.975, 'eu'], ['Oslo', 59.914, 10.752, 'eu'], ['Bergen', 60.391, 5.322, 'eu'],
  ['Helsinki', 60.17, 24.938, 'eu'], ['Tallinn', 59.437, 24.754, 'eu'], ['Riga', 56.95, 24.105, 'eu'], ['Vilnius', 54.687, 25.28, 'eu'],
  ['Reykjavik', 64.147, -21.942, 'eu'], ['Istanbul', 41.008, 28.978, 'eu'], ['Kiev', 50.45, 30.523, 'eu'], ['La Valette', 35.899, 14.514, 'eu'],
  // Reste du monde
  ['New York', 40.713, -74.006, 'w'], ['Chicago', 41.878, -87.63, 'w'], ['Los Angeles', 34.052, -118.244, 'w'], ['San Francisco', 37.775, -122.419, 'w'],
  ['Seattle', 47.606, -122.332, 'w'], ['Denver', 39.739, -104.99, 'w'], ['Houston', 29.76, -95.37, 'w'], ['Miami', 25.762, -80.192, 'w'],
  ['Atlanta', 33.749, -84.388, 'w'], ['Boston', 42.36, -71.059, 'w'], ['Phoenix', 33.448, -112.074, 'w'], ['La Nouvelle-Orléans', 29.951, -90.072, 'w'],
  ['Montréal', 45.502, -73.567, 'w'], ['Québec', 46.813, -71.208, 'w'], ['Toronto', 43.653, -79.383, 'w'], ['Vancouver', 49.283, -123.121, 'w'],
  ['Mexico', 19.433, -99.133, 'w'], ['Guadalajara', 20.659, -103.349, 'w'], ['Bogota', 4.711, -74.072, 'w'], ['Lima', -12.046, -77.043, 'w'],
  ['Santiago', -33.449, -70.669, 'w'], ['Buenos Aires', -34.604, -58.382, 'w'], ['Montevideo', -34.901, -56.164, 'w'], ['São Paulo', -23.551, -46.633, 'w'],
  ['Rio de Janeiro', -22.907, -43.173, 'w'], ['Curitiba', -25.43, -49.272, 'w'], ['Quito', -0.181, -78.468, 'w'], ['San José', 9.928, -84.091, 'w'],
  ['Le Cap', -33.925, 18.424, 'w'], ['Johannesburg', -26.204, 28.047, 'w'], ['Nairobi', -1.292, 36.822, 'w'], ['Dakar', 14.716, -17.467, 'w'],
  ['Accra', 5.603, -0.187, 'w'], ['Marrakech', 31.629, -7.981, 'w'], ['Tunis', 36.806, 10.181, 'w'], ['Kigali', -1.944, 30.062, 'w'],
  ['Tokyo', 35.676, 139.65, 'w'], ['Osaka', 34.694, 135.502, 'w'], ['Sapporo', 43.062, 141.354, 'w'], ['Séoul', 37.567, 126.978, 'w'],
  ['Taipei', 25.033, 121.565, 'w'], ['Bangkok', 13.756, 100.502, 'w'], ['Kuala Lumpur', 3.139, 101.687, 'w'], ['Singapour', 1.352, 103.82, 'w'],
  ['Jakarta', -6.209, 106.846, 'w'], ['Manille', 14.6, 120.984, 'w'], ['Hô Chi Minh-Ville', 10.823, 106.63, 'w'], ['Bombay', 19.076, 72.878, 'w'],
  ['Bangalore', 12.972, 77.595, 'w'], ['Delhi', 28.614, 77.209, 'w'], ['Dubaï', 25.205, 55.271, 'w'], ['Tel Aviv', 32.085, 34.782, 'w'],
  ['Sydney', -33.869, 151.209, 'w'], ['Melbourne', -37.814, 144.963, 'w'], ['Brisbane', -27.47, 153.026, 'w'], ['Perth', -31.95, 115.86, 'w'],
  ['Auckland', -36.848, 174.763, 'w'], ['Christchurch', -43.532, 172.637, 'w'], ['Honolulu', 21.307, -157.858, 'w'], ['Anchorage', 61.218, -149.9, 'w'],
];

export const ZONES = {
  monde: { tags: ['fr', 'eu', 'w'], scale: 1500, center: [25, 5], zoom: 1, minZoom: 1, label: 'Monde entier', provider: 'osm' },
  europe: { tags: ['fr', 'eu'], scale: 400, center: [50, 12], zoom: 3, minZoom: 2, label: 'Europe', provider: 'osm' },
  france: { tags: ['fr'], scale: 100, center: [46.6, 2.45], zoom: 5, minZoom: 4, label: 'France', provider: 'plan' },
};
