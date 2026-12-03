// Page loyer.html : dépôt d'un logement réel pour Loyer Mystère.
// Le dépôt est « en attente » : il n'apparaît dans le jeu qu'une fois validé par
// l'administrateur (status = 'approved' dans Supabase). Voir README, section Loyer Mystère.
const $ = (id) => document.getElementById(id);
const form = $('lp-form');
const status = (msg, bad = false) => { const s = $('lp-status'); s.textContent = msg; s.classList.toggle('bad', bad); };
const CURRENCY = { FR: 'EUR', BE: 'EUR', LU: 'EUR', CH: 'CHF', GB: 'GBP', US: 'USD', CA: 'CAD', SG: 'SGD' };
const SYMBOL = { EUR: '€', CHF: 'CHF', GBP: '£', USD: '$', CAD: '$ CA', SGD: 'S$' };
const ROOMS = ['salon', 'chambre', 'cuisine', 'salle de bain', 'extérieur', 'autre'];
const MAX_PHOTOS = 8, MAX_SIDE = 1600;

form.rent_year.value = new Date().getFullYear();
$('lp-country').addEventListener('change', () => { $('lp-cur').textContent = SYMBOL[CURRENCY[form.country.value]]; });

// ---------- ville : recherche des communes (Géoplateforme IGN, Licence Ouverte) ----------
let picked = null;   // { name, lat, lng } de la commune choisie
let cityT = 0;
$('lp-city').addEventListener('input', () => {
  picked = null;
  clearTimeout(cityT);
  const q = $('lp-city').value.trim();
  if (form.country.value !== 'FR' || q.length < 2) return;
  cityT = setTimeout(async () => {
    try {
      const r = await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(q)}&type=municipality&limit=6`).then((x) => x.json());
      const feats = (r.features || []).map((f) => ({ name: f.properties.city || f.properties.name, cp: f.properties.postcode, lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
      $('lp-cities').replaceChildren(...feats.map((f) => { const o = document.createElement('option'); o.value = f.name; o.label = f.cp || ''; return o; }));
      $('lp-city')._feats = feats;
    } catch { /* recherche indisponible : la ville reste en texte libre */ }
  }, 250);
});
$('lp-city').addEventListener('change', () => {
  const f = ($('lp-city')._feats || []).find((x) => x.name === $('lp-city').value);
  if (f) picked = f;
});

// ---------- photos : réduction + suppression des métadonnées (ré-encodage) ----------
const photos = [];  // { blob, url, room }
async function shrink(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
}
function renderPhotos() {
  $('lp-photos').replaceChildren(...photos.map((p, i) => {
    const d = document.createElement('div');
    d.className = 'pg-photo';
    d.innerHTML = `<img alt=""><select aria-label="Pièce">${ROOMS.map((r) => `<option${r === p.room ? ' selected' : ''}>${r}</option>`).join('')}</select><button type="button" aria-label="Retirer">×</button>`;
    d.querySelector('img').src = p.url;
    d.querySelector('select').onchange = (e) => { p.room = e.target.value; };
    d.querySelector('button').onclick = () => { URL.revokeObjectURL(p.url); photos.splice(i, 1); renderPhotos(); };
    return d;
  }));
}
$('lp-files').addEventListener('change', async (e) => {
  for (const f of [...e.target.files]) {
    if (photos.length >= MAX_PHOTOS) { status(`${MAX_PHOTOS} photos maximum`, true); break; }
    try { const blob = await shrink(f); photos.push({ blob, url: URL.createObjectURL(blob), room: ROOMS[Math.min(photos.length, 3)] }); } catch { status('Une image n’a pas pu être lue', true); }
  }
  e.target.value = '';
  renderPhotos();
});

// ---------- envoi ----------
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!form.reportValidity()) return;
  if (!photos.length && !confirm('Envoyer sans photo ? Une annonce avec des photos est bien plus drôle à deviner.')) return;
  const num = (n) => (form[n].value === '' ? null : Number(form[n].value));
  const country = form.country.value;
  const id = crypto.randomUUID();
  const row = {
    id, status: 'pending', source_type: 'community',
    source_name: form.source_name.value.trim() || null,
    data_license: 'Données fournies par l’occupant, publication autorisée dans Kiwi',
    country, city: (picked?.name || form.city.value).trim().slice(0, 60), quartier: form.quartier.value.trim() || null,
    // position de la commune seulement, arrondie (~1 km) : jamais l'adresse
    lat: picked ? Math.round(picked.lat * 100) / 100 : null, lng: picked ? Math.round(picked.lng * 100) / 100 : null,
    kind: form.kind.value, rooms: num('rooms'), surface: num('surface'), floor: num('floor'),
    furnished: form.furnished.checked, charges_included: form.charges_included.checked,
    rent: Math.round(num('rent')), currency: CURRENCY[country] || 'EUR', rent_year: num('rent_year'), dpe: form.dpe.value || null,
    features: [...form.querySelectorAll('input[name=f]:checked')].map((x) => x.value),
    description: form.description.value.trim() || null,
    consent_rights: form.c1.checked && form.c2.checked, consent_publish: form.c3.checked,
  };
  const author = form.author.value.trim() || form.source_name.value.trim() || 'Anonyme';
  $('lp-send').disabled = true;
  status('Envoi en cours…');
  try {
    const { sb } = await import('../supa.js');
    const { error } = await sb.from('loyer_listings').insert(row);
    if (error) throw error;
    for (let k = 0; k < photos.length; k++) {
      status(`Envoi de la photo ${k + 1} / ${photos.length}…`);
      const path = `${id}/${k}.jpg`;
      const up = await sb.storage.from('loyer-photos').upload(path, photos[k].blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw up.error;
      const { error: pe } = await sb.from('loyer_photos').insert({ listing_id: id, path, room: photos[k].room, author, license: form.license.value, position: k });
      if (pe) throw pe;
    }
    form.replaceChildren(Object.assign(document.createElement('div'), {
      className: 'pg-done',
      innerHTML: `<h2>Merci !</h2><p>Ton logement sera visible dans Loyer Mystère après vérification.</p><p class="muted small">Numéro de dépôt, à garder pour demander une modification ou un retrait :<br><code>${id}</code></p><a class="btn primary" href="./">Retour à Kiwi</a>`,
    }));
  } catch (err) {
    console.error(err);
    status(`L'envoi a échoué (${err.message || err}). Réessaie dans un instant.`, true);
    $('lp-send').disabled = false;
  }
});
