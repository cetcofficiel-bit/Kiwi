// SIMULATEUR (ordinateur) de l'appli Kiwi NumWorks, pour les tests automatiques.
// Remplace l'EADK et le transport USB : l'écran est un tableau de pixels, les touches
// et les octets « USB » arrivent sur l'entrée standard, les octets à envoyer partent
// sur la sortie standard. ⚠ Ne teste PAS l'USB réel de la calculatrice.
//
// Entrée (une commande par ligne) :  K <code événement> | D <hex> | S <fichier.ppm> | Q
// Sortie :                            D <hex>  (octets KiwiLink vers la passerelle)
#include <poll.h>
#include <unistd.h>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <deque>
#include <string>
#include <vector>
#include "../eadk_lite.h"
#include "../usb_transport.h"
#include "sim_font.h"

static uint16_t fb[scr::H][scr::W];
static std::deque<eadk_event_t> keys;
static std::vector<uint8_t> rxq;
static std::string inbuf;
static bool quitRequested = false;

static void saveScreen(const char* path) {
  FILE* f = fopen(path, "wb");
  if (!f) return;
  fprintf(f, "P6\n%d %d\n255\n", scr::W, scr::H);
  for (int y = 0; y < scr::H; y++)
    for (int x = 0; x < scr::W; x++) {
      uint16_t c = fb[y][x];
      uint8_t rgb[3] = {(uint8_t)((c >> 11) << 3), (uint8_t)(((c >> 5) & 0x3F) << 2), (uint8_t)((c & 0x1F) << 3)};
      fwrite(rgb, 1, 3, f);
    }
  fclose(f);
}

static void handleLine(const std::string& l) {
  if (l.size() < 1) return;
  if (l[0] == 'K') keys.push_back((eadk_event_t)atoi(l.c_str() + 2));
  else if (l[0] == 'D') for (size_t i = 2; i + 1 < l.size(); i += 2) rxq.push_back((uint8_t)strtol(l.substr(i, 2).c_str(), nullptr, 16));
  else if (l[0] == 'S') saveScreen(l.c_str() + 2);
  else if (l[0] == 'Q') quitRequested = true;
}

static void pumpStdin(int waitMs) {
  struct pollfd p = {0, POLLIN, 0};
  while (poll(&p, 1, waitMs) > 0 && (p.revents & POLLIN)) {
    char buf[4096];
    ssize_t n = read(0, buf, sizeof(buf));
    if (n <= 0) { quitRequested = true; return; }
    inbuf.append(buf, n);
    size_t pos;
    while ((pos = inbuf.find('\n')) != std::string::npos) { handleLine(inbuf.substr(0, pos)); inbuf.erase(0, pos + 1); }
    waitMs = 0;
  }
}

// ---------- EADK simulée ----------
extern "C" {
void eadk_display_push_rect_uniform(eadk_rect_t r, eadk_color_t c) {
  for (int y = r.y; y < r.y + r.height && y < scr::H; y++)
    for (int x = r.x; x < r.x + r.width && x < scr::W; x++) fb[y][x] = c;
}
void eadk_display_push_rect(eadk_rect_t r, const eadk_color_t* px) {
  for (int y = 0; y < r.height; y++)
    for (int x = 0; x < r.width; x++) if (r.y + y < scr::H && r.x + x < scr::W) fb[r.y + y][r.x + x] = px[y * r.width + x];
}
bool eadk_display_wait_for_vblank() { return true; }

static uint32_t nextCodepoint(const char*& s) {
  uint8_t c = (uint8_t)*s++;
  if (c < 0x80) return c;
  int extra = c >= 0xF0 ? 3 : c >= 0xE0 ? 2 : 1;
  uint32_t cp = c & (0x3F >> extra);
  while (extra-- && *s) cp = (cp << 6) | ((uint8_t)*s++ & 0x3F);
  return cp;
}

void eadk_display_draw_string(const char* text, eadk_point_t p, bool large, eadk_color_t fg, eadk_color_t bg) {
  int cw = large ? 10 : 7, ch = large ? 18 : 14;
  int x = p.x;
  const char* s = text;
  while (*s) {
    uint32_t cp = nextCodepoint(s);
    const SimGlyph* g = nullptr;
    for (const SimGlyph& gl : kSimFont) if (gl.code == cp) { g = &gl; break; }
    for (int yy = 0; yy < ch; yy++)
      for (int xx = 0; xx < cw; xx++) {
        int X = x + xx, Y = p.y + yy;
        if (X >= scr::W || Y >= scr::H) continue;
        bool on = false;
        int gy = large ? (yy - 2) * 13 / 15 : yy - 1, gx = large ? xx * 7 / 10 : xx;
        if (g && gy >= 0 && gy < 13 && gx < 7) on = (g->rows[gy] >> gx) & 1;
        fb[Y][X] = on ? fg : bg;
      }
    x += cw;
  }
}

eadk_event_t eadk_event_get(int32_t* timeout) {
  pumpStdin(2);
  if (quitRequested) return ev::Home;
  if (keys.empty()) return ev::None;
  eadk_event_t e = keys.front();
  keys.pop_front();
  return e;
}
uint64_t eadk_timing_millis() {
  timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint64_t)t.tv_sec * 1000 + t.tv_nsec / 1000000;
}
void eadk_timing_msleep(uint32_t ms) { usleep(ms * 1000); }
uint32_t eadk_random() { return (uint32_t)rand(); }
uint8_t eadk_backlight_brightness() { return 200; }
bool kiwi_svc_usb_is_plugged() { return true; }
}

// ---------- « USB » simulé ----------
namespace usb {
static bool on = false;
static Stats st;
const char* modelName() { return "SIMULATEUR"; }
bool cablePlugged() { return true; }
void connect() { on = true; }
void disconnect() { on = false; }
bool connected() { return on; }
bool configured() { return on; }
void poll() {}
size_t read(uint8_t* out, size_t max) {
  size_t n = rxq.size() < max ? rxq.size() : max;
  for (size_t i = 0; i < n; i++) out[i] = rxq[i];
  rxq.erase(rxq.begin(), rxq.begin() + n);
  return n;
}
bool write(const uint8_t* d, size_t n) {
  printf("D ");
  for (size_t i = 0; i < n; i++) printf("%02x", d[i]);
  printf("\n");
  fflush(stdout);
  return true;
}
size_t pendingOut() { return 0; }
const Stats& stats() { return st; }
void resetStats() {}
}  // namespace usb

extern "C" int main(int, char**);
