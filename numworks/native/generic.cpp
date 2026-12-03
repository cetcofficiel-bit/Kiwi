// Écrans génériques de Kiwi sur NumWorks.
// La passerelle décrit l'écran (VIEW) avec quelques éléments : textes, choix, saisie,
// curseur, bouton, main de cartes, carte du dessus, lignes, toile de dessin. On les
// dessine ici et on renvoie des actions génériques (CHOOSE, TEXT, SLIDE, PRESS, CARD,
// STROKE). Les règles des jeux restent du côté de Kiwi (l'hôte valide tout).
// Pour rester fluide, seuls les éléments qui ont changé sont redessinés.
#include "app.h"

namespace app {

namespace {

constexpr int kMaxW = 16, kMaxItems = 32, kMaxCards = 40, kMaxMarks = 10, kArena = 1500;
constexpr int kHeaderH = 28, kSubY = 28, kSubH = 18, kFootY = scr::H - 20;
constexpr int kX = 8, kWidth = scr::W - 16;

struct Item { uint16_t color; uint8_t flags; const char* label; const char* right; };
struct Card { uint8_t color, value, flags, id; };
struct Mark { uint8_t v; uint16_t color; };
struct Widget {
  uint8_t kind, id, flags, style;
  uint16_t color;
  const char* s1;  // texte, libellé, indication, gauche
  const char* s2;  // unité, droite
  uint8_t a, b, c, d, e;  // champs propres à chaque élément (voir parse)
  uint8_t first, count;   // plage dans items / cards / marks
  uint32_t hash;          // empreinte des octets reçus (redessin si elle change)
  int16_t y, h;           // position dans le contenu (avant défilement)
};
struct View {
  uint16_t key, version, accent, seconds, total;
  const char* title;
  const char* sub;
  uint8_t n, nItems, nCards, nMarks;
  Widget w[kMaxW];
  Item items[kMaxItems];
  Card cards[kMaxCards];
  Mark marks[kMaxMarks];
  char arena[kArena];
  uint16_t used;
};

// Deux vues : on décode dans l'une pendant que l'autre reste affichée
View views[2];
int curIdx;
bool haveView;
uint32_t viewAt;  // réception (compte à rebours local)
View& V() { return views[curIdx]; }
// Écran avec toile (Gribouille) : pas de bandeau de sous-titre, il passe dans l'en-tête,
// pour que la toile et la zone de réponse tiennent ensemble à l'écran.
bool compact;
int bodyTop() { return compact ? kHeaderH : kSubY + kSubH; }
int bodyH() { return kFootY - bodyTop(); }

// ---------- état local de l'écran ----------
struct Target { uint8_t w, sub; };
Target targets[48];
int nTargets, focus;
uint8_t focusId, focusSub;
int scrollY;
// dernier dessin (pour ne redessiner que ce qui change)
uint32_t drawnSig[kMaxW];
int drawnN, drawnBottom;
bool drawnHeader, needFull;
uint32_t drawnHeaderHash;
uint16_t drawnKey;
int drawnSeconds;
// saisie
char inputBuf[64];
int inputLen;
bool digitsMode;
// curseur (Même Onde)
int sliderVal;
uint32_t sliderSentAt;
bool sliderDirty;
uint32_t lastSlideKeyAt;
int slideStep;
// main de cartes
int handSel;
uint8_t handSelId;
bool handWasActive;
bool colorPick;
int colorSel;
// choix envoyé en attente de confirmation
uint8_t pendingId, pendingIdx;
uint32_t pendingAt;
bool pendingOn;
// toile
uint8_t canvas[kl::kCanvasH][kl::kCanvasW / 2];
uint16_t canvasKey;
int curX, curY, penColor, penSize;
bool penDown;
uint8_t strokePts[120];
int strokeN;
uint32_t strokeAt, lastMoveAt;
int moveStep, lastMoveDir;
int cursorDrawnX, cursorDrawnY;
bool cursorShown;

// ---------- palette et couleurs ----------
const eadk_color_t kPalette[16] = {
    rgb(0xFF, 0xFF, 0xFF), rgb(0x1E, 0x3A, 0x2F), rgb(0xF0, 0x46, 0x6A), rgb(0xFF, 0x8A, 0x3D), rgb(0xFF, 0xC2, 0x3D),
    rgb(0x5C, 0xB8, 0x3F), rgb(0x4C, 0x8D, 0xFF), rgb(0xA7, 0x8B, 0xFA), rgb(0x8B, 0x5A, 0x2B), rgb(0xFF, 0xFF, 0xFF),
    rgb(0xFF, 0xFF, 0xFF), rgb(0xFF, 0xFF, 0xFF), rgb(0xFF, 0xFF, 0xFF), rgb(0xFF, 0xFF, 0xFF), rgb(0xFF, 0xFF, 0xFF), rgb(0xFF, 0xFF, 0xFF)};
const eadk_color_t kCardColors[5] = {rgb(0xF0, 0x46, 0x6A), rgb(0xF2, 0xB2, 0x00), rgb(0x2F, 0xB7, 0x65), rgb(0x3F, 0x8C, 0xFF), rgb(0x2B, 0x2D, 0x42)};
const eadk_color_t kCardDim[5] = {rgb(0xF4, 0xB6, 0xC3), rgb(0xF5, 0xDE, 0x99), rgb(0xA8, 0xE2, 0xBF), rgb(0xB2, 0xD0, 0xFF), rgb(0x9A, 0x9C, 0xAE)};
const char* const kCardColorNames[4] = {"Rouge", "Jaune", "Vert", "Bleu"};
constexpr eadk_color_t kGood = rgb(0x2F, 0x9E, 0x5B), kBad = rgb(0xD8, 0x34, 0x5A), kSecret = rgb(0x2B, 0x2D, 0x42),
                       kLine = rgb(0xD6, 0xE6, 0xDC), kSoft = rgb(0xDC, 0xF2, 0xE3);

bool isLight(eadk_color_t c) {
  int r = (c >> 11) << 3, g = ((c >> 5) & 0x3F) << 2, b = (c & 0x1F) << 3;
  return r * 299 + g * 587 + b * 114 > 160000;
}
eadk_color_t accent() { return V().accent ? V().accent : col::kiwi; }

// ---------- décodage ----------
struct Parser {
  View* v;
  const uint8_t* b;
  size_t n, i;
  bool bad;
  uint8_t u8() { if (i >= n) { bad = true; return 0; } return b[i++]; }
  uint16_t u16() { uint16_t lo = u8(); return (uint16_t)(lo | (u8() << 8)); }
  const char* str() {
    size_t len = u8();
    if (i + len > n) { bad = true; len = 0; }
    if (v->used + len + 1 > kArena) { bad = true; return ""; }
    char* o = v->arena + v->used;
    for (size_t k = 0; k < len; k++) o[k] = (char)b[i + k];
    o[len] = 0;
    i += len;
    v->used = (uint16_t)(v->used + len + 1);
    return o;
  }
};

uint32_t fnv(const uint8_t* p, size_t n) {
  uint32_t h = 2166136261u;
  for (size_t k = 0; k < n; k++) { h ^= p[k]; h *= 16777619u; }
  return h;
}
uint32_t strHash(const char* s) { uint32_t h = 2166136261u; for (; *s; s++) { h ^= (uint8_t)*s; h *= 16777619u; } return h; }

bool parse(View& v, const uint8_t* b, size_t n) {
  v.used = 0; v.nItems = 0; v.nCards = 0; v.nMarks = 0; v.n = 0;
  Parser p{&v, b, n, 0, false};
  v.key = p.u16(); v.version = p.u16(); v.accent = p.u16();
  v.title = p.str(); v.sub = p.str();
  v.seconds = p.u16(); v.total = p.u16();
  int count = p.u8();
  for (int k = 0; k < count && !p.bad; k++) {
    if (v.n >= kMaxW) { p.bad = true; break; }
    size_t start = p.i;
    Widget& w = v.w[v.n];
    w = Widget{};
    w.kind = p.u8(); w.id = p.u8(); w.flags = p.u8();
    w.s1 = ""; w.s2 = "";
    switch (w.kind) {
      case kl::W_TEXT: w.style = p.u8(); w.color = p.u16(); w.s1 = p.str(); break;
      case kl::W_CHOICES:
      case kl::W_ROWS: {
        if (w.kind == kl::W_CHOICES) w.a = p.u8();
        int c = p.u8();
        w.first = v.nItems;
        for (int j = 0; j < c; j++) {
          if (v.nItems >= kMaxItems) { p.bad = true; break; }
          Item& it = v.items[v.nItems++];
          it.color = p.u16(); it.flags = p.u8(); it.label = p.str(); it.right = p.str();
        }
        w.count = (uint8_t)(v.nItems - w.first);
        break;
      }
      case kl::W_INPUT: w.a = p.u8(); w.b = p.u8(); w.s1 = p.str(); w.s2 = p.str(); break;
      case kl::W_SLIDER: {
        w.a = p.u8(); w.b = p.u8(); w.s1 = p.str(); w.s2 = p.str();
        int c = p.u8();
        w.first = v.nMarks;
        for (int j = 0; j < c; j++) {
          if (v.nMarks >= kMaxMarks) { p.bad = true; break; }
          Mark& m = v.marks[v.nMarks++];
          m.v = p.u8(); m.color = p.u16();
        }
        w.count = (uint8_t)(v.nMarks - w.first);
        break;
      }
      case kl::W_BUTTON: w.s1 = p.str(); break;
      case kl::W_HAND: {
        int c = p.u8();
        w.first = v.nCards;
        for (int j = 0; j < c; j++) {
          if (v.nCards >= kMaxCards) { p.bad = true; break; }
          Card& cd = v.cards[v.nCards++];
          cd.color = p.u8(); cd.value = p.u8(); cd.flags = p.u8(); cd.id = p.u8();
          if (cd.color > 4) cd.color = 4;
        }
        w.count = (uint8_t)(v.nCards - w.first);
        break;
      }
      case kl::W_CARD:
        w.a = p.u8(); w.b = p.u8(); w.c = p.u8(); w.d = p.u8(); w.e = p.u8(); w.s1 = p.str();
        if (w.a > 4) w.a = 4;
        if (w.c > 4) w.c = 4;
        break;
      case kl::W_CANVAS: w.a = p.u8(); w.b = p.u8(); break;
      default: p.bad = true; break;
    }
    if (p.bad) break;
    w.hash = fnv(b + start, p.i - start);
    v.n++;
  }
  return !p.bad;
}

// ---------- texte ----------
// Découpe s en lignes de maxCols caractères au plus (coupure aux espaces)
template <typename F>
int wrap(const char* s, int maxCols, F fn) {
  int lines = 0;
  const char* p = s;
  while (*p) {
    while (*p == ' ') p++;
    if (!*p) break;
    const char* start = p;
    const char* lastSpace = nullptr;
    const char* q = p;
    int cols = 0;
    while (*q && *q != '\n') {
      if (*q == ' ') lastSpace = q;
      if (cols + 1 > maxCols) break;
      const char* nq = q + 1;
      while ((*nq & 0xC0) == 0x80) nq++;
      cols++;
      q = nq;
    }
    const char* end = (!*q || *q == '\n') ? q : (lastSpace && lastSpace > start) ? lastSpace : q;
    fn(start, (int)(end - start), lines);
    lines++;
    p = end;
    if (*p == '\n') p++;
  }
  return lines;
}

void textN(const char* s, int len, int x, int y, bool large, eadk_color_t fg, eadk_color_t bg) {
  char buf[100];
  if (len > 99) len = 99;
  for (int k = 0; k < len; k++) buf[k] = s[k];
  buf[len] = 0;
  text(buf, x, y, large, fg, bg);
}

int countLines(const char* s, int maxCols) {
  int n = wrap(s, maxCols, [](const char*, int, int) {});
  return n ? n : 1;
}

// texte coupé à une largeur max (en caractères)
void textFit(const char* s, int x, int y, int maxCols, bool large, eadk_color_t fg, eadk_color_t bg) {
  int len = 0, cols = 0;
  for (const char* p = s; *p; p++) {
    if ((*p & 0xC0) != 0x80) { if (cols == maxCols) break; cols++; }
    len++;
  }
  textN(s, len, x, y, large, fg, bg);
}

int textCols(const char* s) { int n = 0; for (const char* p = s; *p; p++) if ((*p & 0xC0) != 0x80) n++; return n; }

// ---------- mesures ----------
int textStyleHeight(const Widget& w) {
  switch (w.style) {
    case kl::TS_LARGE: return countLines(w.s1, 30) * 20 + 4;
    case kl::TS_TITLE: return countLines(w.s1, 30) * 20 + 8;
    case kl::TS_CARD: case kl::TS_GOOD: case kl::TS_BAD: case kl::TS_SECRET: return countLines(w.s1, 28) * 20 + 16;
    default: return countLines(w.s1, 43) * 15 + 4;
  }
}

int measure(const Widget& w) {
  switch (w.kind) {
    case kl::W_TEXT: return w.s1[0] ? textStyleHeight(w) : 0;
    case kl::W_CHOICES: return (w.flags & kl::WF_GRID) ? ((w.count + 1) / 2) * 44 + 2 : w.count * 25 + 3;
    case kl::W_ROWS: return w.count ? w.count * 17 + 4 : 0;
    case kl::W_INPUT: return 36;
    case kl::W_SLIDER: return 50;
    case kl::W_BUTTON: return 34;
    case kl::W_HAND: return w.count ? 56 : 22;
    case kl::W_CARD: return 66;
    case kl::W_CANVAS: return 152;
    default: return 0;
  }
}

bool interactive(const Widget& w) { return (w.flags & kl::WF_ACTIVE) && !(w.flags & kl::WF_DONE); }

// ---------- cibles du focus ----------
void buildTargets() {
  nTargets = 0;
  View& v = V();
  for (int i = 0; i < v.n && nTargets < 48; i++) {
    const Widget& w = v.w[i];
    if (!interactive(w)) continue;
    if (w.kind == kl::W_CHOICES) {
      for (int j = 0; j < w.count && nTargets < 48; j++)
        if (!(v.items[w.first + j].flags & kl::IF_DISABLED)) targets[nTargets++] = {(uint8_t)i, (uint8_t)j};
    } else if (w.kind == kl::W_HAND) {
      if (w.count) targets[nTargets++] = {(uint8_t)i, 0};
    } else if (w.kind != kl::W_TEXT && w.kind != kl::W_ROWS && w.kind != kl::W_CARD) {
      targets[nTargets++] = {(uint8_t)i, 0};
    }
  }
}

const Widget* focused() { return focus >= 0 && focus < nTargets ? &V().w[targets[focus].w] : nullptr; }

void setFocus(int f) {
  if (nTargets == 0) { focus = -1; return; }
  if (f < 0) f = 0;
  if (f >= nTargets) f = nTargets - 1;
  focus = f;
  focusId = V().w[targets[f].w].id;
  focusSub = targets[f].sub;
}

// ---------- dessin des éléments ----------
int baseY() { return bodyTop() - scrollY; }

void drawText(const Widget& w, int y) {
  eadk_color_t fg = w.color ? w.color : col::ink;
  switch (w.style) {
    case kl::TS_LARGE:
      wrap(w.s1, 30, [&](const char* s, int n, int l) { textN(s, n, kX, y + 2 + l * 20, true, fg, col::bg); });
      break;
    case kl::TS_TITLE: {
      eadk_color_t c = w.color ? w.color : (isLight(accent()) ? col::ink : accent());
      wrap(w.s1, 30, [&](const char* s, int n, int l) {
        int cols = 0;
        for (int k = 0; k < n; k++) if ((s[k] & 0xC0) != 0x80) cols++;
        textN(s, n, (scr::W - cols * 10) / 2, y + 4 + l * 20, true, c, col::bg);
      });
      break;
    }
    case kl::TS_CARD: case kl::TS_GOOD: case kl::TS_BAD: case kl::TS_SECRET: {
      eadk_color_t bg = w.style == kl::TS_CARD ? col::white : w.style == kl::TS_GOOD ? kGood : w.style == kl::TS_BAD ? kBad : (w.color ? w.color : kSecret);
      eadk_color_t ink = w.style == kl::TS_CARD ? col::ink : col::white;
      if (w.style == kl::TS_SECRET && w.color && isLight(w.color)) ink = col::ink;
      int h = textStyleHeight(w) - 4;
      fill(kX, y, kWidth, h, bg);
      if (w.style == kl::TS_CARD) { fill(kX, y, 4, h, accent()); }
      wrap(w.s1, 28, [&](const char* s, int n, int l) { textN(s, n, kX + 12, y + 6 + l * 20, true, ink, bg); });
      break;
    }
    default: {
      eadk_color_t c = w.style == kl::TS_MUTED ? col::muted : fg;
      wrap(w.s1, 43, [&](const char* s, int n, int l) { textN(s, n, kX, y + 2 + l * 15, false, c, col::bg); });
    }
  }
}

bool isFocused(int wi, int sub) { return focus >= 0 && focus < nTargets && targets[focus].w == wi && targets[focus].sub == sub; }

void drawChoices(const Widget& w, int wi, int y) {
  View& v = V();
  bool grid = w.flags & kl::WF_GRID, numbered = w.flags & kl::WF_NUMBERED;
  for (int j = 0; j < w.count; j++) {
    const Item& it = v.items[w.first + j];
    bool foc = isFocused(wi, j) && interactive(w);
    bool sel = w.a == j || (pendingOn && pendingId == w.id && pendingIdx == j);
    bool good = it.flags & kl::IF_GOOD, bad = it.flags & kl::IF_BAD, dis = it.flags & kl::IF_DISABLED;
    char num[3] = {(char)('1' + j), 0, 0};
    if (grid) {
      int cx = kX + (j % 2) * (kWidth / 2 + 2), cy = y + (j / 2) * 44, cw = kWidth / 2 - 2, ch = 40;
      eadk_color_t bg = good ? kGood : bad ? kBad : dis ? rgb(0xC9, 0xD3, 0xCE) : it.color ? it.color : col::white;
      eadk_color_t fg = (good || bad || (!dis && it.color && !isLight(it.color))) ? col::white : col::ink;
      fill(cx, cy, cw, ch, foc ? col::ink : sel ? col::white : bg);
      int in = foc || sel ? 3 : 0;
      if (in) fill(cx + in, cy + in, cw - 2 * in, ch - 2 * in, bg);
      if (numbered) text(num, cx + 6, cy + 4, true, fg, bg);
      int tx = cx + (numbered ? 22 : 8), cols = (cw - (tx - cx) - 4) / 7;
      int lines = countLines(it.label, cols);
      int ty = cy + (lines >= 2 ? 5 : 13);
      wrap(it.label, cols, [&](const char* s, int n, int l) { if (l < 2) textN(s, n, tx, ty + l * 15, false, fg, bg); });
      if (sel && !foc) text("*", cx + cw - 12, cy + 4, true, fg, bg);
    } else {
      int ry = y + j * 25, rh = 23;
      eadk_color_t bg = foc ? col::ink : good ? kGood : bad ? kBad : sel ? kSoft : col::white;
      eadk_color_t fg = foc || good || bad ? col::white : dis ? col::muted : (it.flags & kl::IF_ME) ? col::kiwiDark : col::ink;
      fill(kX, ry, kWidth, rh, bg);
      if (sel) fill(kX, ry, 5, rh, accent());
      int tx = kX + 10;
      if (numbered && j < 9) { text(num, tx, ry + 3, true, foc ? col::yellow : col::muted, bg); tx += 16; }
      if (it.color) { disc(tx + 6, ry + 11, 6, it.color); tx += 18; }
      int rightCols = textCols(it.right);
      int maxCols = (kX + kWidth - 8 - tx) / 10 - (rightCols ? rightCols * 7 / 10 + 2 : 0);
      textFit(it.label, tx, ry + 3, maxCols, true, fg, bg);
      if (rightCols) text(it.right, kX + kWidth - 8 - rightCols * 7, ry + 5, false, foc ? col::white : col::muted, bg);
      if (sel && !foc && !rightCols) text("<", kX + kWidth - 16, ry + 3, true, accent() ? col::kiwiDark : col::ink, bg);
    }
  }
}

void drawRows(const Widget& w, int y) {
  View& v = V();
  fill(kX, y, kWidth, w.count * 17 + 2, col::white);
  for (int j = 0; j < w.count; j++) {
    const Item& it = v.items[w.first + j];
    int ry = y + 1 + j * 17;
    bool bold = it.flags & kl::IF_BOLD;
    eadk_color_t bg = bold ? kSoft : col::white;
    if (bold) fill(kX, ry, kWidth, 17, bg);
    if (it.color) fill(kX + 6, ry + 5, 8, 8, it.color);
    eadk_color_t fg = (it.flags & kl::IF_DISABLED) ? col::muted : (it.flags & kl::IF_ME) ? col::kiwiDark : col::ink;
    int rc = textCols(it.right);
    textFit(it.label, kX + 20, ry + 2, (kWidth - 28) / 7 - rc - 1, false, fg, bg);
    if (rc) text(it.right, kX + kWidth - 6 - rc * 7, ry + 2, false, (it.flags & kl::IF_GOOD) ? kGood : (it.flags & kl::IF_BAD) ? kBad : col::muted, bg);
  }
}

void drawInput(const Widget& w, int wi, int y) {
  bool foc = isFocused(wi, 0);
  fill(kX, y, kWidth, 32, foc ? accent() : kLine);
  fill(kX + 2, y + 2, kWidth - 4, 28, col::white);
  int maxCols = (kWidth - 64) / 10;
  if (inputLen) {
    // fin du texte si trop long
    const char* s = inputBuf;
    int cols = textCols(inputBuf);
    while (cols > maxCols && *s) { s++; while ((*s & 0xC0) == 0x80) s++; cols--; }
    text(s, kX + 8, y + 7, true, col::ink, col::white);
    if (foc) fill(kX + 9 + cols * 10, y + 8, 2, 17, accent());
  } else {
    if (foc) fill(kX + 8, y + 8, 2, 17, accent());
    textFit(w.s1, kX + 14, y + 9, (kWidth - 70) / 7, false, col::muted, col::white);
  }
  const char* tag = w.a == 1 ? (w.s2[0] ? w.s2 : "123") : digitsMode ? "123" : "abc";
  int tc = textCols(tag);
  fill(kX + kWidth - 12 - tc * 7, y + 6, tc * 7 + 8, 20, kSoft);
  text(tag, kX + kWidth - 8 - tc * 7, y + 9, false, col::kiwiDark, kSoft);
}

eadk_color_t lerp(eadk_color_t a, eadk_color_t b, int t, int n) {
  int ar = a >> 11, ag = (a >> 5) & 63, ab = a & 31, br = b >> 11, bg = (b >> 5) & 63, bb = b & 31;
  return (eadk_color_t)(((ar + (br - ar) * t / n) << 11) | ((ag + (bg - ag) * t / n) << 5) | (ab + (bb - ab) * t / n));
}

void drawSlider(const Widget& w, int wi, int y) {
  View& v = V();
  bool foc = isFocused(wi, 0);
  bool live = interactive(w);
  int x0 = kX + 10, bw = kWidth - 20;
  auto px = [&](int val) { return x0 + val * bw / 100; };
  fill(kX, y, kWidth, 48, col::bg);
  textFit(w.s1, kX, y, 20, false, col::ink, col::bg);
  int rc = textCols(w.s2);
  text(w.s2, kX + kWidth - rc * 7, y, false, col::ink, col::bg);
  // barre en dégradé bleu -> violet -> rose
  const eadk_color_t a = rgb(0x4C, 0x8D, 0xFF), m = rgb(0xA7, 0x8B, 0xFA), b = rgb(0xF0, 0x46, 0x6A);
  for (int k = 0; k < 20; k++) {
    eadk_color_t c = k < 10 ? lerp(a, m, k, 10) : lerp(m, b, k - 10, 10);
    fill(x0 + k * bw / 20, y + 22, bw / 20 + 1, 10, c);
  }
  if (w.b != 0xFF) {  // cible (zones de points)
    const int bands[3] = {18, 10, 4};
    const eadk_color_t bc[3] = {rgb(0xFF, 0xE2, 0x7A), rgb(0xFF, 0xB0, 0x20), rgb(0xFF, 0x6B, 0x2C)};
    for (int k = 0; k < 3; k++) {
      int l = w.b - bands[k] < 0 ? 0 : w.b - bands[k], r = w.b + bands[k] > 100 ? 100 : w.b + bands[k];
      fill(px(l), y + 20, px(r) - px(l), 14, bc[k]);
    }
    fill(px(w.b) - 1, y + 16, 3, 22, rgb(0x7A, 0x2E, 0x00));
  }
  for (int k = 0; k < w.count; k++) {
    const Mark& mk = v.marks[w.first + k];
    fill(px(mk.v) - 2, y + 16, 5, 22, mk.color ? mk.color : col::ink);
  }
  if (live || (w.flags & kl::WF_DONE)) {
    int val = live ? sliderVal : w.a;
    int x = px(val);
    fill(x - 5, y + 14, 11, 26, foc ? col::ink : col::muted);
    fill(x - 2, y + 17, 5, 20, col::white);
    char n[8];
    numToStr(val, n);
    int c = textCols(n);
    int tx = x - c * 7 / 2;
    if (tx < kX) tx = kX;
    if (tx > kX + kWidth - c * 7) tx = kX + kWidth - c * 7;
    text(n, tx, y + 40 - 2, false, col::ink, col::bg);
  }
}

void drawButton(const Widget& w, int wi, int y) {
  bool foc = isFocused(wi, 0);
  bool live = interactive(w);
  eadk_color_t bg = !live ? kLine : foc ? accent() : col::white;
  eadk_color_t fg = !live ? col::muted : foc ? (isLight(accent()) ? col::ink : col::white) : col::ink;
  fill(kX + 30, y, kWidth - 60, 30, foc ? bg : accent());
  if (!foc) fill(kX + 32, y + 2, kWidth - 64, 26, bg);
  int c = textCols(w.s1);
  textFit(w.s1, (scr::W - (c > 24 ? 24 : c) * 10) / 2, y + 6, 24, true, fg, bg);
}

void cardLabel(uint8_t v, char* out) {
  out[0] = 0;
  switch (v) {
    case 'D': out[0] = '+'; out[1] = '2'; out[2] = 0; break;
    case 'F': out[0] = '+'; out[1] = '4'; out[2] = 0; break;
    case 'R': out[0] = '<'; out[1] = '>'; out[2] = 0; break;
    case 'S': out[0] = '/'; out[1] = 0; break;
    case 'W': out[0] = '*'; out[1] = 0; break;
    default: out[0] = (char)v; out[1] = 0;
  }
}

void drawCardAt(int x, int y, int w, int h, uint8_t color, uint8_t value, bool dim, bool large) {
  eadk_color_t c = dim ? kCardDim[color] : kCardColors[color];
  fill(x, y, w, h, col::white);
  fill(x + 2, y + 2, w - 4, h - 4, c);
  if (color == 4 && !dim) {  // joker : quatre couleurs
    fill(x + 4, y + 4, (w - 8) / 2, (h - 8) / 2, kCardColors[0]);
    fill(x + w / 2, y + 4, (w - 8) / 2, (h - 8) / 2, kCardColors[1]);
    fill(x + 4, y + h / 2, (w - 8) / 2, (h - 8) / 2, kCardColors[2]);
    fill(x + w / 2, y + h / 2, (w - 8) / 2, (h - 8) / 2, kCardColors[3]);
  }
  char l[4];
  cardLabel(value, l);
  int n = textCols(l);
  int cw = large ? 10 : 7, chh = large ? 18 : 14;
  int bx = x + (w - n * cw) / 2 - 2, by = y + (h - chh) / 2 - 1;
  fill(bx, by, n * cw + 4, chh + 2, col::white);
  text(l, bx + 2, by + 1, large, dim ? col::muted : (color == 4 ? col::ink : c), col::white);
}

void drawHand(const Widget& w, int wi, int y) {
  View& v = V();
  fill(kX, y, kWidth, 54, col::bg);
  if (!w.count) { text("Plus de cartes !", kX, y + 4, false, col::muted, col::bg); return; }
  bool foc = isFocused(wi, 0);
  const int cw = 28, gap = 3, step = cw + gap, visible = kWidth / step;
  int first = 0;
  if (handSel >= visible) first = handSel - visible + 1;
  if (first + visible > w.count) first = w.count - visible < 0 ? 0 : w.count - visible;
  for (int j = first; j < w.count && j < first + visible; j++) {
    const Card& cd = v.cards[w.first + j];
    bool sel = foc && j == handSel;
    int x = kX + (j - first) * step;
    drawCardAt(x, y + (sel ? 2 : 10), cw, 42, cd.color, cd.value, interactive(w) && !(cd.flags & 1), false);
    if (sel) fill(x, y + 48, cw, 3, col::ink);
  }
  if (first > 0) fill(kX - 6, y + 22, 4, 12, col::muted);
  if (first + visible < w.count) fill(kX + kWidth + 2, y + 22, 4, 12, col::muted);
}

void drawTopCard(const Widget& w, int y) {
  fill(kX, y, kWidth, 64, col::white);
  drawCardAt(kX + 6, y + 3, 42, 58, w.a, w.b, false, true);
  if (w.a == 4 && w.c < 4) fill(kX + 52, y + 3, 6, 58, kCardColors[w.c]);
  int tx = kX + 66;
  char line[48] = "Couleur : ";
  int k = 10;
  if (w.c < 4) for (const char* s = kCardColorNames[w.c]; *s; s++) line[k++] = *s;
  line[k] = 0;
  if (w.c < 4) fill(tx, y + 6, 10, 10, kCardColors[w.c]);
  text(line, tx + 14, y + 4, false, col::ink, col::white);
  const char* dir = w.d ? "Sens : inverse" : "Sens : normal";
  text(dir, tx, y + 20, false, col::muted, col::white);
  char pk[24] = "Pioche : ";
  char n[8];
  numToStr(w.e, n);
  int p = 9;
  for (const char* s = n; *s; s++) pk[p++] = *s;
  pk[p] = 0;
  text(pk, tx + 120, y + 20, false, col::muted, col::white);
  textFit(w.s1, tx, y + 40, (kX + kWidth - tx - 4) / 7, false, col::kiwiDark, col::white);
}

// ---------- toile ----------
constexpr int kCanvasX = (scr::W - 2 * kl::kCanvasW) / 2;

uint8_t pixelAt(int x, int y) { uint8_t b = canvas[y][x >> 1]; return x & 1 ? b >> 4 : b & 15; }
void setPixel(int x, int y, uint8_t c) {
  uint8_t& b = canvas[y][x >> 1];
  b = x & 1 ? (uint8_t)((b & 0x0F) | (c << 4)) : (uint8_t)((b & 0xF0) | (c & 15));
}

int canvasScreenY() {
  View& v = V();
  for (int i = 0; i < v.n; i++) if (v.w[i].kind == kl::W_CANVAS) return baseY() + v.w[i].y + 2;
  return -1000;
}

void drawCanvasRows(int y0, int rows) {
  int sy = canvasScreenY();
  if (sy < -500) return;
  for (int y = y0; y < y0 + rows && y < kl::kCanvasH; y++) {
    int x = 0;
    while (x < kl::kCanvasW) {
      uint8_t c = pixelAt(x, y);
      int r = x + 1;
      while (r < kl::kCanvasW && pixelAt(r, y) == c) r++;
      fill(kCanvasX + 2 * x, sy + 2 * y, 2 * (r - x), 2, kPalette[c & 15]);
      x = r;
    }
  }
}

void drawCursor(bool show) {
  int sy = canvasScreenY();
  if (sy < -500) return;
  if (cursorShown) {  // efface l'ancien curseur (on redessine les pixels dessous)
    for (int dy = -3; dy <= 3; dy++) {
      int y = cursorDrawnY + dy;
      if (y < 0 || y >= kl::kCanvasH) continue;
      for (int dx = -3; dx <= 3; dx++) {
        int x = cursorDrawnX + dx;
        if (x < 0 || x >= kl::kCanvasW) continue;
        fill(kCanvasX + 2 * x, sy + 2 * y, 2, 2, kPalette[pixelAt(x, y)]);
      }
    }
    cursorShown = false;
  }
  if (!show) return;
  int cx = kCanvasX + 2 * curX + 1, cy = sy + 2 * curY + 1;
  eadk_color_t c = penDown ? kBad : col::ink;
  fill(cx - 6, cy, 4, 1, c); fill(cx + 3, cy, 4, 1, c);
  fill(cx, cy - 6, 1, 4, c); fill(cx, cy + 3, 1, 4, c);
  if (penColor) fill(cx - 1, cy - 1, 3, 3, kPalette[penColor]); else { fill(cx - 1, cy - 1, 3, 3, col::ink); fill(cx, cy, 1, 1, col::white); }
  cursorDrawnX = curX; cursorDrawnY = curY; cursorShown = true;
}

void drawCanvasTools(int sy) {
  // à gauche : couleurs (1 à 8) et gomme (0)
  fill(0, sy - 2, kCanvasX - 4, 154, col::bg);
  fill(kCanvasX + 2 * kl::kCanvasW + 4, sy - 2, scr::W - (kCanvasX + 2 * kl::kCanvasW + 4), 154, col::bg);
  for (int k = 0; k < 9; k++) {
    int c = k == 8 ? 0 : k + 1;
    int x = 6 + (k % 3) * 16, y = sy + 4 + (k / 3) * 18;
    bool sel = penColor == c;
    fill(x - 2, y - 2, 16, 16, sel ? col::ink : col::bg);
    fill(x, y, 12, 12, c ? kPalette[c] : col::white);
    if (!c) { fill(x + 2, y + 5, 8, 2, col::muted); }
  }
  text("1-8 0", 8, sy + 60, false, col::muted, col::bg);
  // à droite : taille et stylo
  int rx = kCanvasX + 2 * kl::kCanvasW + 10;
  for (int k = 0; k < 3; k++) {
    int y = sy + 10 + k * 20;
    fill(rx - 2, y - 2, 20, 18, penSize == k ? col::ink : col::bg);
    disc(rx + 8, y + 7, 2 + 2 * k, penSize == k ? col::white : col::muted);
  }
  text("+/-", rx, sy + 72, false, col::muted, col::bg);
  fill(rx - 2, sy + 96, 44, 22, penDown ? kBad : kLine);
  text(penDown ? "trace" : "leve", rx + 2, sy + 100, false, penDown ? col::white : col::ink, penDown ? kBad : kLine);
}

void drawCanvas(const Widget& w, int y) {
  fill(kCanvasX - 2, y, 2 * kl::kCanvasW + 4, 2 * kl::kCanvasH + 4, col::ink);
  // (fill est déjà limité à la zone du contenu : la toile ne déborde jamais sur l'en-tête)
  cursorShown = false;
  drawCanvasRows(0, kl::kCanvasH);
  if (interactive(w)) { drawCanvasTools(y + 2); drawCursor(true); }
}

// tampon rond, identique à numworks/raster.js
void stamp(int x, int y, int r, uint8_t c, bool screen) {
  int sy = canvasScreenY();
  for (int dy = -r; dy <= r; dy++) {
    int yy = y + dy;
    if (yy < 0 || yy >= kl::kCanvasH) continue;
    for (int dx = -r; dx <= r; dx++) {
      int xx = x + dx;
      if (xx < 0 || xx >= kl::kCanvasW || dx * dx + dy * dy > r * r + r) continue;
      if (pixelAt(xx, yy) == c) continue;
      setPixel(xx, yy, c);
      if (screen && sy > -500) fill(kCanvasX + 2 * xx, sy + 2 * yy, 2, 2, kPalette[c]);
    }
  }
}
int penRadius() {
  const int w[3] = {4, 9, 18};
  int ww = w[penSize] * (penColor == 0 ? 22 : 10) / 10;
  return ww <= 5 ? 0 : ww <= 12 ? 1 : ww <= 25 ? 2 : 3;
}

// ---------- envoi des actions ----------
void sendUi(uint8_t type, uint8_t id, const uint8_t* args, int n) {
  uint8_t a[200];
  uint16_t key = V().key;
  a[0] = (uint8_t)(key & 0xFF); a[1] = (uint8_t)(key >> 8); a[2] = id;
  if (n > 196) n = 196;
  for (int k = 0; k < n; k++) a[3 + k] = args[k];
  uint8_t p[210];
  size_t len = kl::encodeAction(p, sizeof(p), kl::GAME_GENERIC, type, a, (uint8_t)(n + 3));
  if (len) send(kl::PLAYER_ACTION, p, len);
}

void flushStroke(bool end) {
  const Widget* w = focused();
  if (!w || w->kind != kl::W_CANVAS) return;
  if (strokeN) {
    uint8_t a[124];
    a[0] = kl::STROKE_ADD; a[1] = (uint8_t)penColor; a[2] = (uint8_t)penSize;
    for (int k = 0; k < strokeN; k++) a[3 + k] = strokePts[k];
    sendUi(kl::UI_STROKE, w->id, a, 3 + strokeN);
    strokeN = 0;
  }
  if (end) { uint8_t a[3] = {kl::STROKE_END, (uint8_t)penColor, (uint8_t)penSize}; sendUi(kl::UI_STROKE, w->id, a, 3); }
  strokeAt = now();
}

void sendSlider(bool force) {
  const Widget* w = focused();
  if (!w || w->kind != kl::W_SLIDER || !interactive(*w)) return;
  if (!force && (!sliderDirty || now() - sliderSentAt < 120)) return;
  uint8_t a[1] = {(uint8_t)sliderVal};
  sendUi(kl::UI_SLIDE, w->id, a, 1);
  sliderSentAt = now();
  sliderDirty = false;
}

// ---------- rendu ----------
void drawHeaderBar() {
  View& v = V();
  eadk_color_t ac = accent();
  eadk_color_t fg = isLight(ac) ? col::ink : col::white;
  fill(0, 0, scr::W, kHeaderH, ac);
  drawnSeconds = -2;
  if (compact) {  // l'indice remplace le titre
    if (textCols(v.sub) <= 23) textFit(v.sub, 8, 5, 23, true, fg, ac);
    else textFit(v.sub, 8, 7, 33, false, fg, ac);
    return;
  }
  textFit(v.title, 10, 5, 20, true, fg, ac);
  fill(0, kSubY, scr::W, kSubH, kSoft);
  textFit(v.sub, 10, kSubY + 2, 43, false, col::ink, kSoft);
}

void drawTimer() {
  View& v = V();
  int left = -1;
  if (v.seconds != 0xFFFF) {
    left = (int)v.seconds - (int)((now() - viewAt) / 1000);
    if (left < 0) left = 0;
  }
  if (left == drawnSeconds) return;
  drawnSeconds = left;
  eadk_color_t ac = accent();
  eadk_color_t fg = isLight(ac) ? col::ink : col::white;
  // pastille de liaison + secondes
  fill(scr::W - 74, 0, 74, kHeaderH - 3, ac);
  disc(scr::W - 10, 8, 4, st.bridge ? col::white : col::yellow);
  if (left >= 0) {
    char n[8];
    numToStr(left, n);
    int c = textCols(n);
    eadk_color_t bx = left <= 5 ? kBad : (isLight(ac) ? col::white : col::ink);
    fill(scr::W - 30 - c * 10, 3, c * 10 + 10, 21, bx);
    text(n, scr::W - 25 - c * 10, 5, true, left <= 5 || !isLight(ac) ? col::white : col::ink, bx);
  }
  // barre de temps
  fill(0, kHeaderH - 3, scr::W, 3, ac);
  if (left >= 0 && v.total != 0xFFFF && v.total) {
    int w = (int)((uint32_t)scr::W * (uint32_t)left / v.total);
    if (w > scr::W) w = scr::W;
    fill(0, kHeaderH - 3, w, 3, fg);
  }
  (void)fg;
}

void drawFooterBar() {
  const char* hint = "Retour : quitter";
  const Widget* w = focused();
  if (colorPick) hint = "Gauche/Droite ou 1-4, OK : valider";
  else if (w) switch (w->kind) {
      case kl::W_CHOICES: hint = (w->flags & kl::WF_NUMBERED) ? "1-9 ou Haut/Bas puis OK" : "Haut/Bas puis OK"; break;
      case kl::W_INPUT: hint = w->a == 1 ? "Chiffres, . et -   EXE : envoyer" : digitsMode ? "Chiffres   Boite a outils : abc   EXE" : "Lettres   Boite a outils : 123   EXE"; break;
      case kl::W_SLIDER: hint = "Gauche/Droite   OK : valider"; break;
      case kl::W_BUTTON: hint = "OK : valider   Haut/Bas : changer"; break;
      case kl::W_HAND: hint = "Gauche/Droite   OK : jouer la carte"; break;
      case kl::W_CANVAS: hint = "Fleches  OK stylo  1-8/0  +/-  Suppr"; break;
      default: break;
    }
  bool showToast = st.toast[0] && now() < st.toastUntil;
  eadk_color_t bg = showToast ? (st.toastGood ? kGood : kBad) : col::ink;
  fill(0, kFootY, scr::W, scr::H - kFootY, bg);
  const char* s = showToast ? st.toast : hint;
  int c = textCols(s);
  textFit(s, c > 44 ? 4 : (scr::W - c * 7) / 2, kFootY + 3, 45, false, col::white, bg);
}

void drawColorPick() {
  fill(40, 70, 240, 100, col::ink);
  textCenter("Choisis la couleur", 78, true, col::white, col::ink);
  for (int k = 0; k < 4; k++) {
    int x = 52 + k * 56;
    fill(x - 3, 104, 50, 54, colorSel == k ? col::white : col::ink);
    fill(x, 107, 44, 34, kCardColors[k]);
    char n[2] = {(char)('1' + k), 0};
    text(n, x + 18, 115, true, col::white, kCardColors[k]);
    textFit(kCardColorNames[k], x + 2, 142, 6, false, colorSel == k ? col::ink : col::white, colorSel == k ? col::white : col::ink);
  }
}

// position de défilement pour que l'élément sélectionné soit visible
void ensureVisible() {
  View& v = V();
  int total = 0;
  for (int i = 0; i < v.n; i++) total = v.w[i].y + v.w[i].h;
  int maxScroll = total - bodyH() > 0 ? total - bodyH() : 0;
  const Widget* w = focused();
  if (w) {
    int top = w->y, bottom = w->y + w->h;
    if (w->kind == kl::W_CHOICES) {
      int j = targets[focus].sub;
      if (w->flags & kl::WF_GRID) { top = w->y + (j / 2) * 44; bottom = top + 44; }
      else { top = w->y + j * 25; bottom = top + 25; }
    }
    if (bottom - scrollY > bodyH()) scrollY = bottom - bodyH();
    if (top < scrollY) scrollY = top;
    // garde aussi le texte juste au-dessus quand c'est possible
    if (bottom <= bodyH()) scrollY = 0;
  }
  if (scrollY > maxScroll) scrollY = maxScroll;
  if (scrollY < 0) scrollY = 0;
}

void layout() {
  View& v = V();
  compact = false;
  for (int i = 0; i < v.n; i++) if (v.w[i].kind == kl::W_CANVAS) compact = true;
  int y = compact ? 0 : 2;
  for (int i = 0; i < v.n; i++) {
    v.w[i].y = (int16_t)y;
    v.w[i].h = (int16_t)measure(v.w[i]);
    if (v.w[i].h) y += v.w[i].h + 4;
  }
}

uint32_t localSig(int i) {
  const Widget& w = V().w[i];
  uint32_t s = w.hash ^ ((uint32_t)(w.y - scrollY) * 2654435761u) ^ (uint32_t)w.h * 40503u;
  bool hasFocus = focus >= 0 && focus < nTargets && targets[focus].w == i;
  if (hasFocus) s ^= 0x9E3779B9u * (uint32_t)(targets[focus].sub + 1);
  if (pendingOn && pendingId == w.id) s ^= 0x85EBCA6Bu * (uint32_t)(pendingIdx + 7);
  if (w.kind == kl::W_INPUT && hasFocus) s ^= fnv((const uint8_t*)inputBuf, (size_t)inputLen) ^ (digitsMode ? 77u : 0u);
  if (w.kind == kl::W_INPUT) s ^= (uint32_t)inputLen * 7919u;
  if (w.kind == kl::W_SLIDER) s ^= (uint32_t)sliderVal * 104729u;
  if (w.kind == kl::W_HAND) s ^= (uint32_t)handSel * 15485863u;
  return s;
}

void drawWidget(int i) {
  const Widget& w = V().w[i];
  int y = baseY() + w.y;
  if (!w.h) return;
  if (y + w.h < bodyTop() || y > kFootY) return;
  fill(0, y, scr::W, w.h + 4, col::bg);
  switch (w.kind) {
    case kl::W_TEXT: drawText(w, y); break;
    case kl::W_CHOICES: drawChoices(w, i, y); break;
    case kl::W_ROWS: drawRows(w, y); break;
    case kl::W_INPUT: drawInput(w, i, y); break;
    case kl::W_SLIDER: drawSlider(w, i, y); break;
    case kl::W_BUTTON: drawButton(w, i, y); break;
    case kl::W_HAND: drawHand(w, i, y); break;
    case kl::W_CARD: drawTopCard(w, y); break;
    case kl::W_CANVAS: drawCanvas(w, y); break;
    default: break;
  }
}

}  // namespace

// ================================================================= API

bool genericHave() { return haveView; }

// Nouvel écran reçu de la passerelle
void genericReceive(const uint8_t* p, size_t n) {
  int other = 1 - curIdx;
  if (!parse(views[other], p, n)) return;
  if (haveView && (int16_t)(views[other].version - V().version) < 0 && views[other].key == V().key) return;  // ancien
  bool newKey = !haveView || views[other].key != V().key;
  curIdx = other;
  haveView = true;
  viewAt = now();
  View& v = V();
  buildTargets();
  if (newKey) {
    inputLen = 0; inputBuf[0] = 0; digitsMode = false;
    handSel = 0; handSelId = 0xFF; colorPick = false; pendingOn = false; handWasActive = false;
    for (int i = 0; i < v.n; i++) if (v.w[i].kind == kl::W_HAND && interactive(v.w[i])) {
      handWasActive = true;
      for (int j = 0; j < v.w[i].count; j++) if (v.cards[v.w[i].first + j].flags & 1) { handSel = j; handSelId = v.cards[v.w[i].first + j].id; break; }
    }
    scrollY = 0; sliderDirty = false;
    sliderVal = 50;
    for (int i = 0; i < v.n; i++) if (v.w[i].kind == kl::W_SLIDER) sliderVal = v.w[i].a;
    for (int i = 0; i < v.n; i++) if (v.w[i].kind == kl::W_INPUT && v.w[i].a == 1) digitsMode = true;
    // focus : l'élément déjà choisi, sinon le premier
    int f = 0;
    for (int t = 0; t < nTargets; t++) { const Widget& w = v.w[targets[t].w]; if (w.kind == kl::W_CHOICES && w.a == targets[t].sub) { f = t; break; } }
    setFocus(f);
    if (canvasKey != v.key) {
      canvasKey = v.key;
      for (int y = 0; y < kl::kCanvasH; y++) for (int x = 0; x < kl::kCanvasW / 2; x++) canvas[y][x] = 0;
      curX = kl::kCanvasW / 2; curY = kl::kCanvasH / 2; penDown = false; strokeN = 0;
      if (!penColor) penColor = 1;
    }
    needFull = true;
  } else {
    // même écran mis à jour : on garde la sélection (même élément, même ligne si possible)
    int f = -1;
    for (int t = 0; t < nTargets; t++) if (v.w[targets[t].w].id == focusId && targets[t].sub == focusSub) { f = t; break; }
    if (f < 0) for (int t = 0; t < nTargets; t++) if (v.w[targets[t].w].id == focusId) { f = t; break; }
    setFocus(f < 0 ? 0 : f);
    // main de cartes : on reste sur la même carte ; quand ton tour arrive, on se place
    // sur la première carte jouable
    for (int i = 0; i < v.n; i++) if (v.w[i].kind == kl::W_HAND) {
      const Widget& w = v.w[i];
      bool active = interactive(w);
      if (active && !handWasActive) {
        for (int j = 0; j < w.count; j++) if (v.cards[w.first + j].flags & 1) { handSel = j; handSelId = v.cards[w.first + j].id; break; }
      } else {
        for (int j = 0; j < w.count; j++) if (v.cards[w.first + j].id == handSelId) handSel = j;
      }
      if (handSel >= w.count) handSel = w.count ? w.count - 1 : 0;
      // carte sélectionnée devenue injouable (ex. après une pioche) : on va sur une jouable
      if (active && w.count && !(v.cards[w.first + handSel].flags & 1))
        for (int j = 0; j < w.count; j++) if (v.cards[w.first + j].flags & 1) { handSel = j; handSelId = v.cards[w.first + j].id; break; }
      handWasActive = active;
    }
    // choix confirmé par l'hôte (ou trop vieux) : fin de l'attente
    if (pendingOn) for (int i = 0; i < v.n; i++) if (v.w[i].id == pendingId && (v.w[i].a != 0xFF || now() - pendingAt > 2500)) pendingOn = false;
  }
  if (st.screen == Screen::Generic) st.dirty = true;
}

// Lignes de la toile reçues de la passerelle
void genericImage(const uint8_t* p, size_t n) {
  if (n < 5 || !haveView) return;
  uint16_t key = (uint16_t)(p[1] | (p[2] << 8));
  int y0 = p[3], rows = p[4];
  if (key != V().key || y0 + rows > kl::kCanvasH || 5 + (size_t)rows * (kl::kCanvasW / 2) > n) return;
  for (int y = 0; y < rows; y++)
    for (int x = 0; x < kl::kCanvasW / 2; x++) canvas[y0 + y][x] = p[5 + y * (kl::kCanvasW / 2) + x];
  if (st.screen == Screen::Generic && !needFull) {
    setClip(bodyTop(), kFootY);
    drawCanvasRows(y0, rows);
    const Widget* w = focused();
    if (w && w->kind == kl::W_CANVAS) drawCursor(true);
    setClip(0, scr::H);
  }
}

void genericRender() {
  View& v = V();
  if (!haveView) return;
  bool full = needFull || drawnKey != v.key || !drawnHeader;
  layout();
  int prevScroll = scrollY;
  ensureVisible();
  if (scrollY != prevScroll) full = true;
  if (full) {
    drawHeaderBar();
    drawnHeaderHash = strHash(v.title) ^ (strHash(v.sub) * 31u) ^ v.accent;
    fill(0, bodyTop(), scr::W, bodyH(), col::bg);
    for (int i = 0; i < kMaxW; i++) drawnSig[i] = 0;
    drawnN = 0;
    drawnBottom = 0;
    drawnHeader = true;
    drawnKey = v.key;
    needFull = false;
  } else {
    // titre ou sous-titre changé ?
    uint32_t h = strHash(v.title) ^ (strHash(v.sub) * 31u) ^ v.accent;
    if (h != drawnHeaderHash) { drawnHeaderHash = h; drawHeaderBar(); }
  }
  setClip(bodyTop(), kFootY);
  for (int i = 0; i < v.n; i++) {
    uint32_t s = localSig(i);
    if (i < drawnN && drawnSig[i] == s) continue;
    drawWidget(i);
    drawnSig[i] = s;
  }
  int bottom = 0;
  for (int i = 0; i < v.n; i++) if (v.w[i].h) bottom = v.w[i].y + v.w[i].h + 4;
  bottom = baseY() + bottom;
  if (bottom < drawnBottom) fill(0, bottom, scr::W, drawnBottom - bottom, col::bg);
  drawnBottom = bottom;
  for (int i = v.n; i < drawnN; i++) drawnSig[i] = 0;
  drawnN = v.n;
  setClip(0, scr::H);
  if (colorPick) drawColorPick();
  drawTimer();
  drawFooterBar();
}

void genericInvalidate() { needFull = true; drawnHeader = false; }

// Une fois par quart de seconde : compte à rebours, envois en attente
void genericTick() {
  if (!haveView) return;
  sendSlider(false);
  if (strokeN && now() - strokeAt > 60) flushStroke(false);
  if (st.screen == Screen::Generic) {
    drawTimer();
    static bool toastShown;
    bool t = st.toast[0] && now() < st.toastUntil;
    if (t != toastShown) { toastShown = t; drawFooterBar(); }
  }
}

void genericError() {
  pendingOn = false;
  if (st.screen == Screen::Generic) st.dirty = true;
}

// Touches sur un écran générique
bool genericKey(eadk_event_t e) {
  View& v = V();
  if (!haveView) return true;
  const Widget* w = focused();
  int wi = focus >= 0 && focus < nTargets ? targets[focus].w : -1;

  // --- choix de couleur d'un joker ---
  if (colorPick) {
    const eadk_event_t nums[4] = {ev::One, ev::Two, ev::Three, ev::Four};
    for (int k = 0; k < 4; k++) if (e == nums[k]) { colorSel = k; e = ev::Ok; }
    if (e == ev::Left) colorSel = (colorSel + 3) % 4;
    else if (e == ev::Right) colorSel = (colorSel + 1) % 4;
    else if (e == ev::Back) { colorPick = false; needFull = true; st.dirty = true; return true; }
    else if ((e == ev::Ok || e == ev::Exe) && w && w->kind == kl::W_HAND) {
      uint8_t a[2] = {v.cards[w->first + handSel].id, (uint8_t)colorSel};
      sendUi(kl::UI_CARD, w->id, a, 2);
      colorPick = false;
      needFull = true;
      toast("Carte envoyee", 1000, true);
    }
    st.dirty = true;
    return true;
  }

  // --- toile (dessinateur) ---
  if (w && w->kind == kl::W_CANVAS) {
    int dir = e == ev::Left ? 1 : e == ev::Right ? 2 : e == ev::Up ? 3 : e == ev::Down ? 4 : 0;
    if (dir) {
      uint32_t t = now();
      moveStep = (dir == lastMoveDir && t - lastMoveAt < 140) ? (moveStep < 4 ? moveStep + 1 : 4) : 1;
      lastMoveDir = dir; lastMoveAt = t;
      int nx = curX + (dir == 1 ? -moveStep : dir == 2 ? moveStep : 0);
      int ny = curY + (dir == 3 ? -moveStep : dir == 4 ? moveStep : 0);
      if (nx < 0) nx = 0;
      if (nx >= kl::kCanvasW) nx = kl::kCanvasW - 1;
      if (ny < 0) ny = 0;
      if (ny >= kl::kCanvasH) ny = kl::kCanvasH - 1;
      if (penDown) {
        drawCursor(false);
        int n = nx - curX > 0 ? nx - curX : curX - nx;
        int m = ny - curY > 0 ? ny - curY : curY - ny;
        if (m > n) n = m;
        for (int k = 1; k <= n; k++) stamp(curX + (nx - curX) * k / n, curY + (ny - curY) * k / n, penRadius(), (uint8_t)penColor, true);
        if (strokeN + 2 > (int)sizeof(strokePts)) flushStroke(false);
        strokePts[strokeN++] = (uint8_t)nx;
        strokePts[strokeN++] = (uint8_t)ny;
      }
      curX = nx; curY = ny;
      drawCursor(true);
      return true;
    }
    if (e == ev::Ok || e == ev::Exe) {
      penDown = !penDown;
      if (penDown) {
        stamp(curX, curY, penRadius(), (uint8_t)penColor, true);
        uint8_t a[5] = {kl::STROKE_START, (uint8_t)penColor, (uint8_t)penSize, (uint8_t)curX, (uint8_t)curY};
        sendUi(kl::UI_STROKE, w->id, a, 5);
        strokeAt = now();
      } else flushStroke(true);
      drawCanvasTools(canvasScreenY());
      drawCursor(true);
      return true;
    }
    const eadk_event_t colors[9] = {ev::Zero, ev::One, ev::Two, ev::Three, ev::Four, ev::Five, ev::Six, ev::Seven, ev::Eight};
    for (int k = 0; k < 9; k++) if (e == colors[k]) {
      if (penDown) { penDown = false; flushStroke(true); }
      penColor = k;
      drawCanvasTools(canvasScreenY());
      drawCursor(true);
      return true;
    }
    if (e == ev::Plus || e == ev::Minus) {
      if (penDown) { penDown = false; flushStroke(true); }
      penSize += e == ev::Plus ? 1 : -1;
      if (penSize < 0) penSize = 0;
      if (penSize > 2) penSize = 2;
      drawCanvasTools(canvasScreenY());
      return true;
    }
    if (e == ev::Backspace || e == ev::Clear) {
      if (penDown) { penDown = false; flushStroke(true); }
      uint8_t a[3] = {(uint8_t)(e == ev::Clear ? kl::STROKE_CLEAR : kl::STROKE_UNDO), 0, 0};
      sendUi(kl::UI_STROKE, w->id, a, 3);
      if (e == ev::Clear) {
        for (int y = 0; y < kl::kCanvasH; y++) for (int x = 0; x < kl::kCanvasW / 2; x++) canvas[y][x] = 0;
        drawCanvasRows(0, kl::kCanvasH);
        drawCursor(true);
      }
      return true;
    }
    return true;
  }

  // --- saisie de texte ---
  if (w && w->kind == kl::W_INPUT) {
    char add[4] = {0, 0, 0, 0};
    bool number = w->a == 1;
    if (e == ev::Backspace) {
      if (inputLen) { inputLen--; while (inputLen && (inputBuf[inputLen] & 0xC0) == 0x80) inputLen--; inputBuf[inputLen] = 0; }
      st.dirty = true; return true;
    }
    if (e == ev::Clear) { inputLen = 0; inputBuf[0] = 0; st.dirty = true; return true; }
    if (e == ev::Toolbox && !number) { digitsMode = !digitsMode; st.dirty = true; return true; }
    if (e == ev::Ok || e == ev::Exe) {
      if (!inputLen) { toast(number ? "Tape un nombre" : "Tape quelque chose", 1200); return true; }
      sendUi(kl::UI_TEXT, w->id, (const uint8_t*)inputBuf, inputLen);
      inputLen = 0; inputBuf[0] = 0;
      toast("Envoye !", 900, true);
      st.dirty = true;
      return true;
    }
    // chiffres
    const eadk_event_t digits[10] = {ev::Zero, ev::One, ev::Two, ev::Three, ev::Four, ev::Five, ev::Six, ev::Seven, ev::Eight, ev::Nine};
    if (number || digitsMode) {
      for (int k = 0; k < 10; k++) if (e == digits[k]) add[0] = (char)('0' + k);
      if (e == ev::Dot) add[0] = '.';
      if (e == ev::Minus) add[0] = '-';
      if (!number && e == ev::Plus) add[0] = ' ';
    }
    if (!number && !add[0]) {
      // lettres : avec ou sans la touche alpha (disposition des lettres de la NumWorks)
      if (e >= ev::LowerA && e <= ev::Exclamation) {
        int k = e - ev::LowerA;
        static const char map[32] = {'a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q',0,'r','s','t','u','v',0,'w','x','y','z',' ',0,'?','!'};
        add[0] = map[k];
      } else if (e >= ev::UpperA && e <= ev::UpperZ) {
        static const char map[28] = {'A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q',0,'R','S','T','U','V',0,'W','X','Y','Z'};
        add[0] = map[e - ev::UpperA];
      } else if (!digitsMode && e >= ev::Exp && e <= ev::Minus && e != 35 && e != 41) {
        int k = e - ev::Exp;  // touche brute -> lettre imprimée au-dessus (a = exp ... z = +, espace = -)
        static const char map[29] = {'a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q',0,'r','s','t','u','v',0,'w','x','y','z',' '};
        add[0] = map[k];
      }
    }
    if (add[0]) {
      int max = w->b ? w->b : 24;
      if (inputLen < max && inputLen < (int)sizeof(inputBuf) - 2) { inputBuf[inputLen++] = add[0]; inputBuf[inputLen] = 0; }
      st.dirty = true;
      return true;
    }
    if (e != ev::Up && e != ev::Down) return true;
  }

  // --- curseur ---
  if (w && w->kind == kl::W_SLIDER && (e == ev::Left || e == ev::Right)) {
    uint32_t t = now();
    slideStep = t - lastSlideKeyAt < 160 ? (slideStep < 5 ? slideStep + 1 : 5) : 1;
    lastSlideKeyAt = t;
    sliderVal += e == ev::Left ? -slideStep : slideStep;
    if (sliderVal < 0) sliderVal = 0;
    if (sliderVal > 100) sliderVal = 100;
    sliderDirty = true;
    sendSlider(false);
    st.dirty = true;
    return true;
  }
  if (w && w->kind == kl::W_SLIDER && (e == ev::Ok || e == ev::Exe)) {
    uint8_t a[1] = {(uint8_t)sliderVal};
    sendUi(kl::UI_PRESS, w->id, a, 1);
    sliderDirty = false;
    toast("Valide !", 900, true);
    return true;
  }

  // --- main de cartes ---
  if (w && w->kind == kl::W_HAND) {
    if (e == ev::Left || e == ev::Right) {
      if (!w->count) return true;
      handSel = (handSel + (e == ev::Left ? w->count - 1 : 1)) % w->count;
      handSelId = v.cards[w->first + handSel].id;
      st.dirty = true;
      return true;
    }
    if (e == ev::Ok || e == ev::Exe) {
      const Card& cd = v.cards[w->first + handSel];
      if (!(cd.flags & 1)) { toast("Cette carte ne se pose pas ici", 1500); return true; }
      if (cd.color == 4) { colorPick = true; colorSel = 0; st.dirty = true; return true; }
      uint8_t a[2] = {cd.id, 0xFF};
      sendUi(kl::UI_CARD, w->id, a, 2);
      toast("Carte envoyee", 900, true);
      return true;
    }
  }

  // --- choix rapides 1 à 9 ---
  const eadk_event_t nums[9] = {ev::One, ev::Two, ev::Three, ev::Four, ev::Five, ev::Six, ev::Seven, ev::Eight, ev::Nine};
  for (int k = 0; k < 9; k++) if (e == nums[k]) {
    for (int i = 0; i < v.n; i++) {
      const Widget& c = v.w[i];
      if (c.kind != kl::W_CHOICES || !interactive(c) || !(c.flags & kl::WF_NUMBERED) || k >= c.count) continue;
      if (v.items[c.first + k].flags & kl::IF_DISABLED) return true;
      for (int t = 0; t < nTargets; t++) if (targets[t].w == i && targets[t].sub == k) setFocus(t);
      e = ev::Ok;
      w = focused(); wi = targets[focus].w;
      break;
    }
    break;
  }

  // --- navigation ---
  if (e == ev::Up || e == ev::Down || ((e == ev::Left || e == ev::Right) && w && w->kind == kl::W_CHOICES && (w->flags & kl::WF_GRID))) {
    if (!nTargets) {  // rien à choisir : on fait défiler
      scrollY += e == ev::Down ? 40 : -40;
      needFull = true;
      st.dirty = true;
      return true;
    }
    int f = focus;
    if (w && w->kind == kl::W_CHOICES && (w->flags & kl::WF_GRID)) {
      int j = targets[focus].sub;
      int nj = e == ev::Left ? j - 1 : e == ev::Right ? j + 1 : e == ev::Up ? j - 2 : j + 2;
      bool found = false;
      for (int t = 0; t < nTargets; t++) if (targets[t].w == wi && targets[t].sub == nj) { f = t; found = true; }
      if (!found && (e == ev::Up || e == ev::Down)) f = focus + (e == ev::Down ? 1 : -1);
      if (!found && (e == ev::Up || e == ev::Down)) {
        // sortir de la grille vers l'élément suivant / précédent
        int t = focus;
        while (t >= 0 && t < nTargets && targets[t].w == wi) t += e == ev::Down ? 1 : -1;
        if (t >= 0 && t < nTargets) f = t; else f = focus;
      }
    } else {
      f = focus + (e == ev::Down || e == ev::Right ? 1 : -1);
      if (f < 0) f = 0;
      if (f >= nTargets) f = nTargets - 1;
    }
    if (f != focus) { setFocus(f); st.dirty = true; }
    else {  // au bout de la liste : on montre le reste du contenu
      scrollY += e == ev::Down ? 30 : -30;
      if (scrollY < 0) scrollY = 0;
      needFull = true;
      st.dirty = true;
    }
    return true;
  }

  if ((e == ev::Ok || e == ev::Exe) && w) {
    if (w->kind == kl::W_CHOICES) {
      int j = targets[focus].sub;
      uint8_t a[1] = {(uint8_t)j};
      sendUi(kl::UI_CHOOSE, w->id, a, 1);
      pendingOn = true; pendingId = w->id; pendingIdx = (uint8_t)j; pendingAt = now();
      st.dirty = true;
      return true;
    }
    if (w->kind == kl::W_BUTTON) {
      sendUi(kl::UI_PRESS, w->id, nullptr, 0);
      toast("Envoye !", 800, true);
      return true;
    }
  }
  return true;
}

}  // namespace app
