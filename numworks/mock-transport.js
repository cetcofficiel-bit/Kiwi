// Transport SIMULÉ pour tester KiwiLink et la passerelle sans calculatrice.
// Il relie deux extrémités en mémoire et peut imiter un lien imparfait :
// latence, découpage des octets en petits morceaux, pertes, doublons.
// ⚠ Ce n'est PAS une communication matérielle : il ne prouve rien sur l'USB de la NumWorks.

export function mockPair({ latency = 5, chunk = 0, loss = 0, duplicate = 0, random = Math.random } = {}) {
  const make = () => ({ listeners: [], closeListeners: [], closed: false });
  const a = make(), b = make();
  const deliver = (to, bytes) => {
    if (to.closed) return;
    if (random() < loss) return; // trame perdue
    const pieces = [];
    if (chunk > 0) for (let i = 0; i < bytes.length; i += chunk) pieces.push(bytes.slice(i, i + chunk));
    else pieces.push(bytes.slice());
    const send = () => pieces.forEach((p) => to.listeners.forEach((fn) => fn(p)));
    setTimeout(send, latency);
    if (random() < duplicate) setTimeout(send, latency + 1);
  };
  const end = (self, other) => ({
    kind: 'mock',
    label: 'Transport simulé',
    send(bytes) { if (self.closed) throw new Error('transport fermé'); deliver(other, bytes); },
    onData(fn) { self.listeners.push(fn); },
    onClose(fn) { self.closeListeners.push(fn); },
    close() { if (self.closed) return; self.closed = true; other.closed = true; [...self.closeListeners, ...other.closeListeners].forEach((fn) => fn()); },
  });
  return [end(a, b), end(b, a)];
}
