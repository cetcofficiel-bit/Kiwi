// Écrans et menus de Kiwi sur NumWorks (320 x 240).
#include "app.h"
#include "usb_transport.h"

namespace app {

// ---------- dessin ----------
// zone de découpe verticale (écrans qui défilent) ; désactivée par défaut
static int clipT, clipB;
static bool clipOn;
void setClip(int top, int bottom) { clipT = top; clipB = bottom; clipOn = !(top <= 0 && bottom >= scr::H); }

void fill(int x, int y, int w, int h, eadk_color_t c) {
  usb::poll();  // le dessin est lent : on continue de répondre à l'ordinateur
  if (w <= 0 || h <= 0) return;
  if (x < 0) { w += x; x = 0; }
  if (y < 0) { h += y; y = 0; }
  if (x + w > scr::W) w = scr::W - x;
  if (y + h > scr::H) h = scr::H - y;
  if (clipOn) {
    if (y < clipT) { h -= clipT - y; y = clipT; }
    if (y + h > clipB) h = clipB - y;
  }
  if (w <= 0 || h <= 0) return;
  eadk_display_push_rect_uniform({(uint16_t)x, (uint16_t)y, (uint16_t)w, (uint16_t)h}, c);
}

// Largeur des polices d'Epsilon : grande 10 px, petite 7 px (chasse fixe)
int textWidth(const char* s, bool large) {
  int n = 0;
  for (const char* p = s; *p; p++) if ((((uint8_t)*p) & 0xC0) != 0x80) n++;  // caractères UTF-8
  return n * (large ? 10 : 7);
}

void text(const char* s, int x, int y, bool large, eadk_color_t fg, eadk_color_t bg) {
  if (clipOn && (y < clipT || y + (large ? 18 : 14) > clipB)) return;
  for (int k = 0; k < 8; k++) usb::poll();
  eadk_display_draw_string(s, {(uint16_t)x, (uint16_t)y}, large, fg, bg);
  for (int k = 0; k < 8; k++) usb::poll();
}

void textCenter(const char* s, int y, bool large, eadk_color_t fg, eadk_color_t bg) {
  int x = (scr::W - textWidth(s, large)) / 2;
  text(s, x < 0 ? 0 : x, y, large, fg, bg);
}

// Disque plein (une ligne horizontale par rangée de pixels)
void disc(int cx, int cy, int r, eadk_color_t c, eadk_color_t ring, bool hasRing) {
  for (int dy = -r; dy <= r; dy++) {
    int dx = 0;
    while ((dx + 1) * (dx + 1) + dy * dy <= r * r) dx++;
    if (hasRing) {
      int r2 = r - 3, dx2 = -1;
      if (dy * dy <= r2 * r2) { dx2 = 0; while ((dx2 + 1) * (dx2 + 1) + dy * dy <= r2 * r2) dx2++; }
      if (dx2 < 0) { fill(cx - dx, cy + dy, 2 * dx + 1, 1, ring); continue; }
      fill(cx - dx, cy + dy, dx - dx2, 1, ring);
      fill(cx - dx2, cy + dy, 2 * dx2 + 1, 1, c);
      fill(cx + dx2 + 1, cy + dy, dx - dx2, 1, ring);
    } else {
      fill(cx - dx, cy + dy, 2 * dx + 1, 1, c);
    }
  }
}

void numToStr(int32_t v, char* out) {
  char tmp[12];
  int n = 0;
  bool neg = v < 0;
  uint32_t u = neg ? (uint32_t)(-v) : (uint32_t)v;
  do { tmp[n++] = (char)('0' + u % 10); u /= 10; } while (u);
  int k = 0;
  if (neg) out[k++] = '-';
  while (n) out[k++] = tmp[--n];
  out[k] = 0;
}

static void cat(char* dst, const char* src, size_t max) {
  size_t n = 0;
  while (dst[n] && n < max - 1) n++;
  for (size_t i = 0; src[i] && n < max - 1; i++) dst[n++] = src[i];
  dst[n] = 0;
}

void toast(const char* msg, uint32_t ms, bool good) {
  st.toastGood = good;
  size_t i = 0;
  for (; msg[i] && i < sizeof(st.toast) - 1; i++) st.toast[i] = msg[i];
  st.toast[i] = 0;
  st.toastUntil = now() + ms;
  st.dirty = true;
}

// ---------- éléments communs ----------
static void header(const char* title) {
  fill(0, 0, scr::W, 30, col::kiwi);
  // petit kiwi : disque vert, anneau clair, pépins
  disc(18, 15, 11, col::kiwiDark);
  disc(18, 15, 8, rgb(0xC8, 0xEC, 0x8E));
  fill(17, 14, 3, 3, col::ink);
  text(title, 36, 6, true, col::white, col::kiwi);
  // état de la liaison à droite
  const char* link = !st.plugged ? "Pas de cable" : !usb::configured() ? "USB..." : st.bridge ? "En ligne" : "Attente PC";
  int w = textWidth(link, false);
  eadk_color_t dot = !st.plugged ? col::red : st.bridge ? col::white : col::yellow;
  fill(scr::W - w - 24, 11, 8, 8, dot);
  text(link, scr::W - w - 10, 8, false, col::white, col::kiwi);
}

static void footer(const char* keys) {
  fill(0, scr::H - 22, scr::W, 22, col::ink);
  bool showToast = st.toast[0] && now() < st.toastUntil;
  if (showToast) {
    eadk_color_t bg = st.toastGood ? col::kiwiDark : col::red;
    fill(0, scr::H - 22, scr::W, 22, bg);
    textCenter(st.toast, scr::H - 18, false, col::white, bg);
  } else {
    textCenter(keys, scr::H - 18, false, col::white, col::ink);
  }
}

// ---------- écrans ----------
static void drawHome() {
  fill(0, 30, scr::W, scr::H - 52, col::bg);
  header("Kiwi");
  textCenter("Jeux entre potes sur NumWorks", 40, false, col::muted, col::bg);
  int y = 64;
  const char* steps[3] = {"1. Branche la calculatrice (USB)", "2. Ouvre Kiwi > NumWorks sur l'ordi", "3. Rejoins un salon (EXE ou page)"};
  for (int i = 0; i < 3; i++) {
    bool done = (i == 0 && st.plugged) || (i == 1 && st.bridge);
    fill(20, y, 280, 28, col::panel);
    fill(20, y, 6, 28, done ? col::kiwi : col::yellow);
    text(steps[i], 34, y + 7, false, col::ink, col::panel);
    y += 34;
  }
  char line[48] = "USB : ";
  cat(line, !st.plugged ? "cable absent" : !usb::configured() ? "en attente de l'ordinateur" : "pret", sizeof(line));
  text(line, 20, y + 4, false, col::ink, col::bg);
  if (st.bridge && st.rtt >= 0) {
    char r[24] = "Latence : ", n[12];
    numToStr(st.rtt, n);
    cat(r, n, sizeof(r));
    cat(r, " ms", sizeof(r));
    text(r, 20, y + 20, false, col::muted, col::bg);
  }
  text(usb::modelName(), scr::W - 20 - textWidth(usb::modelName(), false), y + 4, false, col::muted, col::bg);
  // diagnostic : adresse donnée par l'ordinateur, configuration choisie, requêtes reçues
  const usb::Stats& us = usb::stats();
  char d[48] = "adr ", n[12];
  numToStr(us.address, n); cat(d, n, sizeof(d));
  cat(d, "  config ", sizeof(d)); numToStr(us.configuration, n); cat(d, n, sizeof(d));
  cat(d, "  req ", sizeof(d)); numToStr((int32_t)us.setups, n); cat(d, n, sizeof(d));
  cat(d, "  rst ", sizeof(d)); numToStr((int32_t)us.resets, n); cat(d, n, sizeof(d));
  cat(d, "      ", sizeof(d));
  text(d, 20, y + 36, false, col::muted, col::bg);
  footer("EXE : code du salon   Retour : quitter");
}

static void drawCode() {
  fill(0, 30, scr::W, scr::H - 52, col::bg);
  header("Rejoindre");
  textCenter("Code du salon (4 lettres)", 46, false, col::muted, col::bg);
  for (int i = 0; i < 4; i++) {
    int x = 70 + i * 48, y = 76;
    bool sel = i == st.codePos;
    fill(x - 3, y - 3, 46, 58, sel ? col::kiwi : col::bg);
    fill(x, y, 40, 52, sel ? col::white : col::panel);
    char c[2] = {st.code[i], 0};
    text(c, x + 15, y + 17, true, col::ink, sel ? col::white : col::panel);
    if (sel) { fill(x + 14, y - 14, 12, 4, col::kiwiDark); fill(x + 14, y + 62, 12, 4, col::kiwiDark); }
  }
  textCenter("Haut/Bas : lettre   Gauche/Droite : case", 150, false, col::ink, col::bg);
  textCenter("ou tape les lettres avec alpha", 168, false, col::muted, col::bg);
  footer("EXE : rejoindre   Retour : annuler");
}

static void drawRoom() {
  fill(0, 30, scr::W, scr::H - 52, col::bg);
  char title[24] = "Salon ";
  cat(title, st.room.code, sizeof(title));
  header(title);
  if (st.room.gameName[0]) textCenter(st.room.gameName, 40, true, col::ink, col::bg);
  textCenter(st.room.message[0] ? st.room.message : "En attente...", 64, false, col::kiwiDark, col::bg);
  int y = 88;
  for (int i = 0; i < st.players.count && i < 8; i++) {
    const kl::PlayerEntry& p = st.players.players[i];
    int x = i % 2 ? 166 : 14;
    if (i % 2 == 0 && i) y += 30;
    bool me = p.flags & 1;
    fill(x, y, 140, 26, me ? col::white : col::panel);
    disc(x + 13, y + 13, 9, p.color565);
    char name[24] = "";
    cat(name, p.name, sizeof(name));
    if (textWidth(name, false) > 98) name[14] = 0;  // 14 caractères max dans la case
    text(name, x + 28, y + 6, false, me ? col::kiwiDark : col::ink, me ? col::white : col::panel);
    if (p.flags & 2) fill(x + 130, y + 4, 6, 6, col::yellow);  // meneur (couronne)
    if (p.flags & 4) {  // joue sur NumWorks : petite calculatrice
      fill(x + 128, y + 12, 9, 12, col::ink);
      fill(x + 130, y + 14, 5, 3, col::kiwi);
    }
  }
  footer(st.room.phase == kl::ROOM_GAME && !st.room.inGame ? "Regarde l'ecran des autres   Retour : quitter" : "Retour : quitter le salon");
}

static void drawConfirm() {
  fill(40, 80, 240, 80, col::ink);
  textCenter("Quitter le salon ?", 96, true, col::white, col::ink);
  textCenter("OK : oui    Retour : non", 128, false, col::white, col::ink);
}

void render() {
  st.dirty = false;
  switch (st.screen) {
    case Screen::Home: drawHome(); break;
    case Screen::Code: drawCode(); break;
    case Screen::Room: drawRoom(); break;
    case Screen::Connect4: drawConnect4(true); break;
    case Screen::ConfirmLeave: drawConfirm(); break;
    case Screen::Generic: genericRender(); break;
  }
}

// Choisit l'écran d'après le dernier ROOM_STATE reçu
void onRoomState() {
  if (st.screen == Screen::ConfirmLeave || st.screen == Screen::Code) { st.dirty = true; return; }
  Screen next = Screen::Home;
  if (st.haveRoom && st.room.code[0]) {
    uint8_t ph = st.room.phase;
    if (ph == kl::ROOM_GAME && st.room.game == kl::GAME_CONNECT4 && st.room.inGame && st.haveC4) next = Screen::Connect4;
    else if ((ph == kl::ROOM_INTRO || ph == kl::ROOM_GAME || ph == kl::ROOM_RESULTS) && genericHave()) next = Screen::Generic;
    else next = Screen::Room;
  }
  if (next != st.screen) {
    st.screen = next;
    if (next == Screen::Generic) genericInvalidate();
  }
  st.dirty = true;
}

static void joinRoom() {
  uint8_t p[32];
  size_t n = kl::encodeJoinRoom(p, sizeof(p), st.code, "");
  send(kl::JOIN_ROOM, p, n);
  toast("Demande envoyee...", 1500);
}

bool handleKey(eadk_event_t e) {
  if (e == ev::Home) return false;
  switch (st.screen) {
    case Screen::Home:
      if (e == ev::Back) return false;
      if (e == ev::Exe || e == ev::Ok) {
        if (!st.bridge) { toast("Ouvre d'abord la page NumWorks de Kiwi"); return true; }
        st.screen = Screen::Code; st.dirty = true;
      }
      return true;
    case Screen::Code:
      if (e == ev::Back) { st.screen = st.haveRoom ? Screen::Room : Screen::Home; st.dirty = true; return true; }
      if (e == ev::Left && st.codePos > 0) st.codePos--;
      else if (e == ev::Right && st.codePos < 3) st.codePos++;
      else if (e == ev::Up) st.code[st.codePos] = st.code[st.codePos] == 'Z' ? 'A' : st.code[st.codePos] + 1;
      else if (e == ev::Down) st.code[st.codePos] = st.code[st.codePos] == 'A' ? 'Z' : st.code[st.codePos] - 1;
      else if ((e >= ev::UpperA && e <= ev::UpperZ) || (e >= ev::LowerA && e <= ev::LowerZ)) {
        // les lettres ont des trous dans la numérotation d'Epsilon (a = 126..153, A = 180..207)
        static const uint8_t map[28] = {'A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q',0,'R','S','T','U','V',0,'W','X','Y','Z'};
        char c = (char)map[e >= ev::UpperA ? e - ev::UpperA : e - ev::LowerA];
        if (c) { st.code[st.codePos] = c; if (st.codePos < 3) st.codePos++; }
      } else if (e == ev::Exe || e == ev::Ok) { joinRoom(); st.screen = Screen::Room; }
      else return true;
      st.dirty = true;
      return true;
    case Screen::Room:
      if (e == ev::Back) { st.screen = Screen::ConfirmLeave; st.dirty = true; }
      return true;
    case Screen::Connect4:
      if (e == ev::Back) { st.screen = Screen::ConfirmLeave; st.dirty = true; return true; }
      return connect4Key(e);
    case Screen::Generic:
      if (e == ev::Back) { st.screen = Screen::ConfirmLeave; st.dirty = true; return true; }
      return genericKey(e);
    case Screen::ConfirmLeave:
      if (e == ev::Ok || e == ev::Exe) {
        send(kl::LEAVE_ROOM, nullptr, 0);
        st.haveRoom = false; st.haveC4 = false;
        st.screen = Screen::Home; st.dirty = true;
      } else if (e == ev::Back) {
        st.screen = Screen::Home;  // provisoire : onRoomState remet le bon écran
        onRoomState();
      }
      return true;
  }
  return true;
}

}  // namespace app
