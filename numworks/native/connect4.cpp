// 4 à la suite sur NumWorks : affichage du plateau reçu de la passerelle et choix
// de la colonne. Le coup est validé par l'hôte Kiwi (la calculatrice ne fait qu'envoyer).
#include "app.h"

namespace app {

constexpr int kCols = 7, kRows = 6, kCell = 27;
constexpr int kBoardX = (scr::W - kCols * kCell) / 2, kBoardY = 54;
constexpr int kRadius = 11;

static uint8_t drawnBoard[42];
// coup affiché d'avance (avant la réponse de l'hôte), -1 si aucun
static int predicted;
static bool predictedOn;
static uint16_t predictedVersion;
static uint8_t drawnLine[6];
static int drawnCursor = -1;
static bool drawnValid = false;

static eadk_color_t tokenColor(int v) { return v == 1 ? col::red : v == 2 ? col::yellow : col::hole; }

static bool myTurn() {
  return st.c4.phase == kl::C4_PLAY && st.c4.me != 0xFF && st.c4.turn == st.c4.me;
}

static void drawCell(int i) {
  int r = i / kCols, c = i % kCols;
  int x = kBoardX + c * kCell, y = kBoardY + r * kCell;
  fill(x, y, kCell, kCell, col::board);
  bool win = st.c4.inLine(i);
  disc(x + kCell / 2, y + kCell / 2, kRadius, tokenColor(st.c4.board[i]), col::white, win);
}

static void drawCursor() {
  fill(0, 28, scr::W, kBoardY - 28, col::bg);
  if (!myTurn()) return;
  int x = kBoardX + st.cursor * kCell + kCell / 2;
  disc(x, 40, 9, tokenColor(st.c4.me + 1));
  fill(x - 1, 50, 3, 3, col::ink);
}

static void drawInfo() {
  fill(0, 0, scr::W, 28, col::ink);
  for (int p = 0; p < 2; p++) {
    bool active = st.c4.phase == kl::C4_PLAY && st.c4.turn == p;
    int x = p == 0 ? 6 : scr::W - 6 - 150;
    fill(x, 3, 150, 22, active ? col::white : col::ink);
    disc(p == 0 ? x + 12 : x + 138, 14, 8, tokenColor(p + 1));
    char name[24] = "";
    int k = 0;
    for (const char* s = st.c4.names[p]; *s && k < 12; s++) name[k++] = *s;
    if (st.c4.me == p) { name[k++] = '*'; }
    name[k] = 0;
    eadk_color_t fg = active ? col::ink : col::white, bgc = active ? col::white : col::ink;
    int tw = textWidth(name, false);
    text(name, p == 0 ? x + 24 : x + 126 - tw, 7, false, fg, bgc);
    // manches gagnées
    for (int w = 0; w < st.c4.need && w < 5; w++) {
      int dx = p == 0 ? x + 100 + w * 9 : x + 44 - w * 9;
      fill(dx, 11, 6, 6, w < st.c4.wins[p] ? col::yellow : col::muted);
    }
  }
}

static void drawStatus() {
  const char* msg;
  char buf[48] = "";
  if (st.c4.phase == kl::C4_ROUND_OVER) {
    if (st.c4.winner == 0xFF) msg = "Match nul !";
    else {
      int k = 0;
      for (const char* s = st.c4.names[st.c4.winner]; *s && k < 20; s++) buf[k++] = *s;
      const char* t = " gagne la manche !";
      for (const char* s = t; *s && k < 46; s++) buf[k++] = *s;
      buf[k] = 0;
      msg = buf;
    }
  } else if (st.c4.phase == kl::C4_FINISHED) {
    msg = "Partie terminee !";
  } else if (st.c4.me == 0xFF) {
    msg = "Tu regardes le duel";
  } else if (myTurn()) {
    msg = st.waitingDrop ? "Coup envoye..." : "A toi ! Gauche/Droite puis OK";
  } else {
    msg = "Au tour de l'adversaire...";
  }
  bool showToast = st.toast[0] && now() < st.toastUntil;
  eadk_color_t bgc = showToast ? col::red : myTurn() ? col::kiwi : col::ink;
  fill(0, scr::H - 22, scr::W, 22, bgc);
  text(showToast ? st.toast : msg, 8, scr::H - 18, false, col::white, bgc);
  // secondes restantes (compte à rebours local depuis la réception de l'état)
  if (st.c4.phase == kl::C4_PLAY && st.c4.seconds != 0xFFFF) {
    int32_t left = (int32_t)st.c4.seconds - (int32_t)((now() - st.c4At) / 1000);
    if (left < 0) left = 0;
    char n[12];
    numToStr(left, n);
    char t[16] = "";
    int k = 0;
    for (const char* s = n; *s; s++) t[k++] = *s;
    t[k++] = ' '; t[k++] = 's'; t[k] = 0;
    text(t, scr::W - 8 - textWidth(t, false), scr::H - 18, false, col::white, bgc);
  }
}

void drawConnect4(bool full) {
  if (full || !drawnValid) {
    fill(0, 0, scr::W, scr::H, col::bg);
    fill(kBoardX - 4, kBoardY - 4, kCols * kCell + 8, kRows * kCell + 8, col::boardDark);
    for (int i = 0; i < 42; i++) drawCell(i);
    for (int i = 0; i < 42; i++) drawnBoard[i] = st.c4.board[i];
    for (int i = 0; i < 6; i++) drawnLine[i] = st.c4.line[i];
    drawnValid = true;
    drawnCursor = -1;
  } else {
    for (int i = 0; i < 42; i++) {
      bool lineChanged = ((drawnLine[i >> 3] ^ st.c4.line[i >> 3]) >> (i & 7)) & 1;
      if (drawnBoard[i] != st.c4.board[i] || lineChanged) { drawCell(i); drawnBoard[i] = st.c4.board[i]; }
    }
    for (int i = 0; i < 6; i++) drawnLine[i] = st.c4.line[i];
  }
  drawInfo();
  drawCursor();
  drawnCursor = st.cursor;
  drawStatus();
}

bool connect4Key(eadk_event_t e) {
  if (e == ev::Left) { st.cursor = st.cursor > 0 ? st.cursor - 1 : kCols - 1; drawCursor(); return true; }
  if (e == ev::Right) { st.cursor = st.cursor < kCols - 1 ? st.cursor + 1 : 0; drawCursor(); return true; }
  // touches 1 à 7 : choisir directement la colonne
  const eadk_event_t digits[7] = {ev::One, ev::Two, ev::Three, ev::Four, ev::Five, ev::Six, ev::Seven};
  for (int c = 0; c < 7; c++) if (e == digits[c]) { st.cursor = c; drawCursor(); return true; }
  if (e == ev::Ok || e == ev::Exe) {
    if (!myTurn()) { toast("Ce n'est pas ton tour"); drawStatus(); return true; }
    if (st.c4.board[st.cursor] != 0) { toast("Colonne pleine"); drawStatus(); return true; }
    if (st.waitingDrop) return true;
    uint8_t column = (uint8_t)st.cursor, p[8];
    size_t n = kl::encodeAction(p, sizeof(p), kl::GAME_CONNECT4, kl::ACTION_C4_DROP, &column, 1);
    send(kl::PLAYER_ACTION, p, n);
    st.waitingDrop = true;
    // affichage immédiat du jeton dans la case où il va tomber (l'hôte confirme ensuite)
    for (int r = kRows - 1; r >= 0; r--) {
      int cell = r * kCols + st.cursor;
      if (st.c4.board[cell] == 0) {
        predicted = cell; predictedOn = true; predictedVersion = st.c4.version;
        st.c4.board[cell] = (uint8_t)(st.c4.me + 1);
        drawnBoard[cell] = st.c4.board[cell];
        drawCell(cell);
        break;
      }
    }
    drawCursor();
    drawStatus();
    return true;
  }
  return true;
}

// Appelée par main.cpp à chaque nouvel état reçu
void connect4Updated(bool screenChanged) {
  // un état encore antérieur à notre coup : on garde le jeton affiché d'avance
  if (predictedOn && st.c4.version == predictedVersion && st.c4.board[predicted] == 0 && myTurn()) {
    st.c4.board[predicted] = (uint8_t)(st.c4.me + 1);
    if (st.screen == Screen::Connect4) drawConnect4(screenChanged);
    return;
  }
  predictedOn = false;
  st.waitingDrop = false;
  if (st.c4.board[st.cursor] != 0) {  // colonne pleine : on se décale
    for (int c = 0; c < kCols; c++) if (st.c4.board[c] == 0) { st.cursor = c; break; }
  }
  if (st.screen == Screen::Connect4) drawConnect4(screenChanged);
}

void connect4Invalidate() { drawnValid = false; }

void connect4Revert() {
  if (!predictedOn) return;
  predictedOn = false;
  st.c4.board[predicted] = 0;
  if (st.screen == Screen::Connect4) { drawnBoard[predicted] = 0; drawCell(predicted); drawCursor(); }
}

// Rafraîchit seulement le compte à rebours (une fois par seconde)
void connect4Tick() { if (st.screen == Screen::Connect4) drawStatus(); }

}  // namespace app
