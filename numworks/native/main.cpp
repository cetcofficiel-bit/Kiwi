// Kiwi pour NumWorks : boucle principale.
// USB (expérimental) <-> KiwiLink <-> écrans. La passerelle (page numworks.html de
// Kiwi sur un PC ou un téléphone Android) fait le lien avec le salon Supabase.
#include "app.h"
#include "usb_transport.h"

namespace app {

State st;

uint32_t now() { return (uint32_t)eadk_timing_millis(); }

static bool usbWrite(const uint8_t* data, size_t len, void*) {
  if (!usb::write(data, len)) { toast("File USB pleine"); return false; }
  return true;
}

static void onMessage(const kl::Frame& f, void*);
static kl::Link* link = nullptr;

void send(uint8_t type, const uint8_t* payload, size_t len) {
  if (link) link->send(type, payload, len, now());
}

static void sendHello() {
  uint8_t p[40];
  size_t n = kl::encodeHello(p, sizeof(p), usb::modelName(), kAppVersion);
  send(kl::HELLO, p, n);
  st.lastHello = now();
}

static void onMessage(const kl::Frame& f, void*) {
  switch (f.type) {
    case kl::HELLO:
      if (!st.bridge) { st.bridge = true; st.dirty = true; }
      send(kl::RESYNC, nullptr, 0);  // demande l'état complet
      break;
    case kl::ROOM_STATE: {
      kl::RoomState r;
      if (!kl::decodeRoomState(f.payload, f.length, r)) break;
      st.room = r;
      st.haveRoom = r.code[0] != 0;
      if (!(r.phase == kl::ROOM_GAME && r.game == kl::GAME_CONNECT4)) st.haveC4 = false;
      Screen before = st.screen;
      onRoomState();
      if (st.screen == Screen::Connect4 && before != Screen::Connect4) connect4Invalidate();
      break;
    }
    case kl::PLAYER_LIST: {
      kl::PlayerList l;
      if (kl::decodePlayerList(f.payload, f.length, l)) { st.players = l; if (st.screen == Screen::Room) st.dirty = true; }
      break;
    }
    case kl::GAME_STATE: {
      kl::Connect4State s;
      if (!kl::decodeConnect4(f.payload, f.length, s)) break;
      // version 16 bits : on ignore un état plus ancien que celui affiché (avec rebouclage)
      if (st.haveC4 && (int16_t)(s.version - st.c4.version) < 0) break;
      bool first = !st.haveC4;
      st.c4 = s;
      st.c4At = now();
      st.haveC4 = true;
      Screen before = st.screen;
      onRoomState();
      bool changed = before != st.screen || first;
      if (changed) connect4Invalidate();
      connect4Updated(changed);
      if (st.screen == Screen::Connect4) st.dirty = false;  // déjà dessiné
      break;
    }
    case kl::VIEW:
      genericReceive(f.payload, f.length);
      onRoomState();
      break;
    case kl::IMAGE:
      genericImage(f.payload, f.length);
      break;
    case kl::ERROR: {
      kl::ErrorMsg e;
      if (kl::decodeError(f.payload, f.length, e)) {
        if (st.waitingDrop) connect4Revert();
        st.waitingDrop = false;
        genericError();
        toast(e.message[0] ? e.message : "Erreur", 2500);
      }
      break;
    }
    default:
      break;
  }
}

}  // namespace app

using namespace app;

// Point d'entrée appelé par _start (celui d'EADK, ajouté par le site de NumWorks à l'installation)
extern "C" int main(int, char**) {
  st.reset();
  static kl::Link theLink(usbWrite, nullptr, onMessage, nullptr);
  link = &theLink;
  static uint8_t buf[512];

  bool running = true;
  uint32_t lastSecond = 0, lastKey = 0, lastQuarter = 0, damaged = 0, lastResync = 0;
  while (running) {
    // 1. USB : branchement, puis traitement des requêtes de l'hôte
    bool plugged = usb::cablePlugged();
    if (plugged != st.plugged) {
      st.plugged = plugged;
      st.dirty = true;
      if (plugged) usb::connect();
      else { usb::disconnect(); st.bridge = false; theLink.reset(); }
    }
    for (int k = 0; k < 64; k++) usb::poll();
    bool ready = usb::configured();
    if (ready != st.usbReady) { st.usbReady = ready; st.dirty = true; if (ready) sendHello(); }

    // 2. octets reçus -> KiwiLink
    size_t n = usb::read(buf, sizeof(buf));
    if (n) theLink.receive(buf, n, now());
    // message abîmé en route : on redemande tout de suite l'état complet
    if (theLink.damaged() != damaged) {
      damaged = theLink.damaged();
      if (st.bridge && now() - lastResync > 300) { send(kl::RESYNC, nullptr, 0); lastResync = now(); }
    }

    // 3. clavier (sans attendre), pas à chaque tour : l'USB passe en priorité
    uint32_t t = now();
    if (t - lastKey >= 10) {
      lastKey = t;
      int32_t timeout = 0;
      eadk_event_t e = eadk_event_get(&timeout);
      if (e != ev::None && e != ev::Idle && e != ev::TimerFire && e != ev::USBEnumeration && e != ev::USBPlug && e != ev::BatteryCharging) {
        running = handleKey(e);
      }
    }

    // 4. entretien du lien
    theLink.tick(t);
    if (st.usbReady && !st.bridge && t - st.lastHello > 1500) sendHello();
    if (st.bridge && t - st.lastPing > 2000) {
      uint8_t p[8];
      size_t m = kl::encodePing(p, sizeof(p), t, 0);
      send(kl::PING, p, m);
      st.lastPing = t;
    }
    if (st.bridge && theLink.rtt != st.rtt) { st.rtt = theLink.rtt; if (st.screen == Screen::Home) st.dirty = true; }
    if (st.bridge && t - theLink.lastRx > 6000) { st.bridge = false; st.dirty = true; toast("Passerelle muette"); }

    // 5. affichage
    if (st.dirty) render();
    if (t - lastQuarter >= 250) { lastQuarter = t; genericTick(); }
    if (t - lastSecond >= 1000) {
      lastSecond = t;
      connect4Tick();
      if (st.screen == Screen::Home) st.dirty = true;  // compteurs USB à jour
      if (st.toast[0] && t >= st.toastUntil) { st.toast[0] = 0; if (st.screen != Screen::Connect4 && st.screen != Screen::Generic) st.dirty = true; }
    }
  }
  if (st.haveRoom) send(kl::LEAVE_ROOM, nullptr, 0);
  for (int k = 0; k < 2000; k++) usb::poll();  // laisse partir le dernier message
  usb::disconnect();
  return 0;
}
