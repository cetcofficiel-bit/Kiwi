// État partagé de l'appli Kiwi sur NumWorks.
#pragma once
#include "eadk_lite.h"
#include "protocol.h"

namespace app {

constexpr uint16_t kAppVersion = 2;

enum class Screen : uint8_t { Home, Code, Room, Connect4, ConfirmLeave, Generic };

// Pas d'initialiseurs ici : les variables globales doivent être de simples zéros
// (l'appli externe n'exécute pas de constructeurs globaux). Voir reset().
struct State {
  Screen screen;
  bool dirty;
  // liaison
  bool plugged, usbReady, bridge;
  int32_t rtt;
  uint32_t lastHello, lastPing;
  // salon
  bool haveRoom;
  kl::RoomState room;
  kl::PlayerList players;
  // 4 à la suite
  bool haveC4;
  kl::Connect4State c4;
  uint32_t c4At;  // moment de réception (compte à rebours local)
  int cursor;
  bool waitingDrop;
  // saisie du code
  char code[5];
  int codePos;
  // message temporaire en bas de l'écran
  char toast[48];
  uint32_t toastUntil;
  bool toastGood;
  void reset() {
    screen = Screen::Home; dirty = true; rtt = -1; cursor = 3;
    code[0] = code[1] = code[2] = code[3] = 'A'; code[4] = 0;
  }
};

extern State st;

uint32_t now();
void toast(const char* msg, uint32_t ms = 2500, bool good = false);  // good : confirmation (vert)
void send(uint8_t type, const uint8_t* payload, size_t len);

// couleurs RGB565
constexpr eadk_color_t rgb(uint8_t r, uint8_t g, uint8_t b) { return (eadk_color_t)(((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)); }
namespace col {
constexpr eadk_color_t ink = rgb(0x1E, 0x3A, 0x2F), bg = rgb(0xEC, 0xF8, 0xEF), white = rgb(255, 255, 255),
                       kiwi = rgb(0x5C, 0xB8, 0x3F), kiwiDark = rgb(0x2F, 0x7D, 0x25), muted = rgb(0x6B, 0x86, 0x7E),
                       red = rgb(0xF0, 0x46, 0x6A), yellow = rgb(0xFF, 0xB0, 0x20), board = rgb(0x2E, 0x5B, 0xD8),
                       boardDark = rgb(0x1E, 0x3F, 0xA0), hole = rgb(0xDD, 0xE7, 0xF7), panel = rgb(0xFF, 0xFF, 0xFF);
}

// ui.cpp
void fill(int x, int y, int w, int h, eadk_color_t c);
void text(const char* s, int x, int y, bool large, eadk_color_t fg, eadk_color_t bg);
void textCenter(const char* s, int y, bool large, eadk_color_t fg, eadk_color_t bg);
int textWidth(const char* s, bool large);
void disc(int cx, int cy, int r, eadk_color_t c, eadk_color_t ring = 0, bool hasRing = false);
void render();
bool handleKey(eadk_event_t e);  // false = quitter l'appli
void onRoomState();
void numToStr(int32_t v, char* out);
void setClip(int top, int bottom);  // zone verticale où fill/text dessinent (défilement)

// generic.cpp : écrans génériques (tous les jeux sauf 4 à la suite)
bool genericHave();
void genericReceive(const uint8_t* payload, size_t len);
void genericImage(const uint8_t* payload, size_t len);
void genericRender();
void genericInvalidate();
void genericTick();
void genericError();
bool genericKey(eadk_event_t e);

// connect4.cpp
void drawConnect4(bool full);
bool connect4Key(eadk_event_t e);
void connect4Updated(bool screenChanged);
void connect4Invalidate();
void connect4Tick();
void connect4Revert();  // coup refusé : on retire le jeton affiché d'avance

}  // namespace app
