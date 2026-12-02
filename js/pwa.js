// Installation de Kiwi comme une appli (écran d'accueil).
let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

export const pwa = {
  get installed() {
    return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  },
  get canPrompt() { return !!deferred; },
  get isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); },
  get isMobile() { return /android|iphone|ipad|ipod/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1; },
  async install() {
    if (!deferred) return false;
    deferred.prompt();
    const { outcome } = await deferred.userChoice;
    deferred = null;
    notify();
    return outcome === 'accepted';
  },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};

export function initPWA() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; notify(); });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('[kiwi] service worker', e)));
  }
}
