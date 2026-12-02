// usb-test.nwa : diagnostic de la NumWorks pour Kiwi USB Lab.
// Étape 1 (sans risque) : vérifie les fonctions EADK, l'appel système « câble branché »
//   et affiche les événements reçus (codes bruts), sans toucher au contrôleur USB.
// Étape 2 (touche OK) : active le transport USB expérimental. La page usb-test.html
//   peut alors lire les descripteurs et faire un PING/PONG.
#include "eadk_lite.h"
#include "protocol.h"
#include "usb_transport.h"

namespace {

constexpr eadk_color_t rgb(uint8_t r, uint8_t g, uint8_t b) { return (eadk_color_t)(((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)); }
constexpr eadk_color_t kBg = rgb(255, 255, 255), kInk = rgb(0x1E, 0x3A, 0x2F), kKiwi = rgb(0x5C, 0xB8, 0x3F), kRed = rgb(0xF0, 0x46, 0x6A), kMuted = rgb(0x6B, 0x86, 0x7E);

void fill(int x, int y, int w, int h, eadk_color_t c) { eadk_display_push_rect_uniform({(uint16_t)x, (uint16_t)y, (uint16_t)w, (uint16_t)h}, c); }
void text(const char* s, int x, int y, eadk_color_t fg = kInk, eadk_color_t bg = kBg) { eadk_display_draw_string(s, {(uint16_t)x, (uint16_t)y}, false, fg, bg); }

// petit formateur : "libellé" + nombre
void line(int y, const char* label, uint32_t v, bool hex = false) {
  char out[48];
  int k = 0;
  for (const char* s = label; *s && k < 30; s++) out[k++] = *s;
  char tmp[12];
  int n = 0;
  if (hex) { do { int d = v & 0xF; tmp[n++] = (char)(d < 10 ? '0' + d : 'A' + d - 10); v >>= 4; } while (v); out[k++] = '0'; out[k++] = 'x'; }
  else do { tmp[n++] = (char)('0' + v % 10); v /= 10; } while (v);
  while (n && k < 46) out[k++] = tmp[--n];
  while (k < 40) out[k++] = ' ';  // efface l'ancienne valeur
  out[k] = 0;
  text(out, 8, y);
}

uint32_t pings = 0, hellos = 0, frames = 0;
uint8_t txFrame[kl::kMaxFrame];
uint16_t mySeq;  // pas d'initialiseur : .data doit rester vide

void reply(uint8_t type, const uint8_t* p, size_t n) {
  size_t m = kl::encodeFrame(type, mySeq++, p, n, txFrame, sizeof(txFrame));
  usb::write(txFrame, m);
}

void onFrame(const kl::Frame& f, void*) {
  frames++;
  if (f.type == kl::PING) { pings++; reply(kl::PONG, f.payload, f.length); }  // PING -> PONG, mêmes données
  if (f.type == kl::HELLO) {
    hellos++;
    uint8_t p[40];
    size_t n = kl::encodeHello(p, sizeof(p), "usb-test", 1);
    reply(kl::HELLO, p, n);
  }
}

}  // namespace

// Point d'entrée appelé par _start (celui d'EADK, ajouté par le site de NumWorks à l'installation)
extern "C" int main(int, char**) {
  static kl::Decoder dec;
  mySeq = 1;
  static uint8_t buf[512];
  fill(0, 0, scr::W, scr::H, kBg);
  fill(0, 0, scr::W, 24, kKiwi);
  text("Kiwi USB Lab - diagnostic", 8, 5, rgb(255, 255, 255), kKiwi);
  text(usb::modelName(), scr::W - 60, 5, rgb(255, 255, 255), kKiwi);

  bool usbOn = false;
  uint32_t loops = 0, rate = 0, t0 = (uint32_t)eadk_timing_millis(), lastDraw = 0;
  eadk_event_t events[5] = {0, 0, 0, 0, 0};
  bool running = true;
  while (running) {
    loops++;
    if (usbOn) {
      for (int k = 0; k < 64; k++) usb::poll();
      size_t n = usb::read(buf, sizeof(buf));
      if (n) dec.push(buf, n, onFrame, nullptr);
    }
    int32_t timeout = 0;
    eadk_event_t e = eadk_event_get(&timeout);
    if (e != ev::None && e != ev::Idle) {
      for (int i = 4; i > 0; i--) events[i] = events[i - 1];
      events[0] = e;
      if (e == ev::Back || e == ev::Home) running = false;
      if (e == ev::Ok) {
        usbOn = !usbOn;
        if (usbOn) { usb::resetStats(); usb::connect(); } else usb::disconnect();
      }
    }
    uint32_t t = (uint32_t)eadk_timing_millis();
    if (t - t0 >= 1000) { rate = loops * 1000 / (t - t0); loops = 0; t0 = t; }
    if (t - lastDraw < 250) continue;
    lastDraw = t;

    // --- étape 1 : EADK et appels système ---
    int y = 30;
    line(y, "millis : ", t); y += 14;
    line(y, "random : ", eadk_random(), true); y += 14;
    line(y, "cable USB (svc 52) : ", usb::cablePlugged() ? 1 : 0); y += 14;
    line(y, "boucles / s : ", rate); y += 14;
    char ev[48] = "evenements : ";
    int k = 13;
    for (int i = 0; i < 5; i++) {
      uint32_t v = events[i];
      char tmp[6]; int n = 0;
      do { tmp[n++] = (char)('0' + v % 10); v /= 10; } while (v);
      while (n) ev[k++] = tmp[--n];
      ev[k++] = ' ';
    }
    while (k < 40) ev[k++] = ' ';
    ev[k] = 0;
    text(ev, 8, y); y += 18;

    // --- étape 2 : transport USB expérimental ---
    const usb::Stats& s = usb::stats();
    fill(0, y - 2, scr::W, 1, kMuted);
    text(usbOn ? "USB experimental : ACTIF (OK pour couper)  " : "USB experimental : coupe (OK pour activer)", 8, y, usbOn ? kKiwi : kRed); y += 14;
    line(y, "remises a zero bus : ", s.resets); y += 14;
    line(y, "requetes SETUP : ", s.setups); y += 14;
    line(y, "adresse / config : ", (uint32_t)s.address * 1000 + s.configuration); y += 14;
    line(y, "octets recus / envoyes : ", s.bytesIn * 100000 + s.bytesOut % 100000); y += 14;
    line(y, "derniere requete : ", (uint32_t)s.lastRequestType << 8 | s.lastRequest, true); y += 14;
    line(y, "PING recus (PONG envoyes) : ", pings); y += 14;
    line(y, "trames KiwiLink : ", frames); y += 14;
  }
  usb::disconnect();
  return 0;
}
