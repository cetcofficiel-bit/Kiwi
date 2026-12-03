// Google Street View pour « Où suis-je ? », par l'API officielle Maps JavaScript (clé GOOGLE_MAPS_KEY).
// Facturation Google : un panorama est compté à chaque création d'objet StreetViewPanorama, une carte
// à chaque création d'objet Map ; se déplacer, tourner, zoomer ou changer de lieu ne coûte rien de plus.
// On crée donc UN panorama et DEUX cartes par page, réutilisés pour toutes les manches et parties.
// La recherche de lieux (StreetViewService) n'est pas facturée. Les conditions de Google interdisent
// de mélanger leurs contenus avec une carte non-Google : avec Google, les cartes sont aussi Google.
import { GOOGLE_MAPS_KEY } from '../config.js';

export const hasGoogle = () => !!GOOGLE_MAPS_KEY && !authFailed;
let loading = null;
let authFailed = false;
const onFail = new Set();
export function onGoogleFail(fn) { onFail.add(fn); return () => onFail.delete(fn); }

export function loadGoogle() {
  if (window.google?.maps?.StreetViewPanorama) return Promise.resolve(window.google.maps);
  if (!loading) {
    loading = new Promise((ok, ko) => {
      // appelée par Google si la clé est refusée (mauvaise clé, site non autorisé, facturation absente)
      window.gm_authFailure = () => { authFailed = true; console.warn('[kiwi] clé Google Maps refusée'); onFail.forEach((f) => f()); };
      window.__kiwiGmaps = () => ok(window.google.maps);
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_KEY)}&v=weekly&language=fr&region=FR&loading=async&callback=__kiwiGmaps`;
      s.async = true;
      s.onerror = () => { loading = null; ko(new Error('Google Maps injoignable')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

// Panorama Google officiel le plus proche d'un point (gratuit)
export async function googleFind([lat, lng], radius) {
  const gm = await loadGoogle();
  const svc = (googleFind.svc ||= new gm.StreetViewService());
  const req = { location: { lat, lng }, radius, preference: gm.StreetViewPreference.NEAREST };
  if (gm.StreetViewSource?.GOOGLE) req.sources = [gm.StreetViewSource.GOOGLE]; else req.source = gm.StreetViewSource.OUTDOOR;
  try {
    const { data } = await svc.getPanorama(req);
    const ll = data?.location?.latLng;
    if (!data?.location?.pano || !ll) return null;
    // on écarte les photos sans aucune rue à suivre (souvent des photos isolées)
    if (!data.links?.length) return null;
    return { s: 'g', ref: data.location.pano, at: [ll.lat(), ll.lng()] };
  } catch { return null; } // ZERO_RESULTS : rien dans ce rayon
}

// ---------- panorama ----------
export class GStreet {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'gsv';
    this.ready = loadGoogle().then((gm) => {
      this.gm = gm;
      this.pano = new gm.StreetViewPanorama(this.el, {
        addressControl: false, showRoadLabels: false, fullscreenControl: false, enableCloseButton: false,
        motionTracking: false, motionTrackingControl: false, imageDateControl: false, panControl: true, zoomControl: true,
        linksControl: true, clickToGo: true, keyboardShortcuts: true, visible: true,
      });
      return this;
    });
  }
  async show(panoId, { move = true } = {}) {
    await this.ready;
    this.start = panoId;
    this.pano.setOptions({ linksControl: move, clickToGo: move, keyboardShortcuts: move, scrollwheel: true });
    this.pano.setPano(panoId);
    this.pano.setPov({ heading: Math.random() * 360, pitch: 0 });
    this.pano.setZoom(0);
    this.pano.setVisible(true);
  }
  home() { if (this.pano && this.start) this.pano.setPano(this.start); }
}

// ---------- carte (même interface que Slippy pour le jeu) ----------
export class GMap {
  constructor({ center = [25, 5], zoom = 1, minZoom = 1, onTap = null } = {}) {
    this.el = document.createElement('div');
    this.el.className = 'gmap';
    this.minZoom = minZoom;
    this.marks = []; this.polys = [];
    this.ready = loadGoogle().then((gm) => {
      this.gm = gm;
      this.map = new gm.Map(this.el, {
        center: { lat: center[0], lng: center[1] }, zoom, minZoom, disableDefaultUI: true, zoomControl: true,
        clickableIcons: false, gestureHandling: 'greedy', draggableCursor: 'crosshair', keyboardShortcuts: true,
      });
      if (onTap) this.map.addListener('click', (e) => onTap([e.latLng.lat(), e.latLng.lng()]));
      return this;
    });
  }
  async setView(center, zoom) { await this.ready; this.map.setOptions({ minZoom: this.minZoom }); this.map.setCenter({ lat: center[0], lng: center[1] }); this.map.setZoom(zoom); }
  async setMarkers(list) {
    await this.ready;
    const gm = this.gm;
    this.marks.forEach((m) => m.setMap(null));
    this.marks = list.map((m) => new gm.Marker({
      map: this.map, position: { lat: m.at[0], lng: m.at[1] }, title: m.label || '', zIndex: m.flag ? 10 : 1,
      icon: m.flag
        ? { path: 'M-9 -9h18v18h-18z', fillColor: '#1E3A2F', fillOpacity: 1, strokeColor: '#FFE27A', strokeWeight: 3, scale: 1 }
        : { path: gm.SymbolPath.CIRCLE, scale: m.big ? 10 : 8, fillColor: m.color || '#F0466A', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 3 },
      label: m.label ? { text: m.label, color: '#1E3A2F', fontWeight: '700', fontSize: '12px', className: 'gmap-label' } : null,
    }));
  }
  async setLines(list) {
    await this.ready;
    const gm = this.gm;
    this.polys.forEach((p) => p.setMap(null));
    this.polys = list.map((l) => new gm.Polyline({
      map: this.map, geodesic: true, path: [{ lat: l.from[0], lng: l.from[1] }, { lat: l.to[0], lng: l.to[1] }], strokeOpacity: 0,
      icons: [{ icon: { path: 'M0,-1 0,1', strokeOpacity: 1, strokeColor: l.color || '#1E3A2F', scale: 3 }, offset: '0', repeat: '14px' }],
    }));
  }
  async fit(points, pad = 50) {
    await this.ready;
    if (points.length < 2) { this.map.setCenter({ lat: points[0][0], lng: points[0][1] }); this.map.setZoom(12); return; }
    const b = new this.gm.LatLngBounds();
    points.forEach((p) => b.extend({ lat: p[0], lng: p[1] }));
    this.map.fitBounds(b, pad);
  }
  setProvider() {}
  render() {}
}
