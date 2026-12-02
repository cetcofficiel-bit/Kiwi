// Test croisé du protocole KiwiLink côté C++ (compilé pour l'ordinateur, pas pour la calculatrice).
// Mode "emit"   : écrit sur stdout des trames C++ en hexadécimal (une par ligne).
// Mode "decode" : lit des trames hexadécimales (produites par le JS) sur stdin et décrit leur contenu.
#include <cstdio>
#include <cstring>
#include <string>
#include <iostream>
#include "../protocol.h"

using namespace kl;

static void printHex(const uint8_t* b, size_t n) {
  for (size_t i = 0; i < n; i++) printf("%02x", b[i]);
  printf("\n");
}

static int emit() {
  uint8_t p[kMaxPayload], f[kMaxFrame];
  size_t n = encodeHello(p, sizeof(p), "NumWorks N0120", 3);
  printHex(f, encodeFrame(HELLO, 1, p, n, f, sizeof(f)));
  n = encodeJoinRoom(p, sizeof(p), "ABCD", "Léa");
  printHex(f, encodeFrame(JOIN_ROOM, 2, p, n, f, sizeof(f)));
  uint8_t col = 5;
  n = encodeAction(p, sizeof(p), GAME_CONNECT4, ACTION_C4_DROP, &col, 1);
  printHex(f, encodeFrame(PLAYER_ACTION, 3, p, n, f, sizeof(f)));
  n = encodePing(p, sizeof(p), 123456789u, 4242);
  printHex(f, encodeFrame(PING, 4, p, n, f, sizeof(f)));
  printHex(f, encodeFrame(RESYNC, 65535, nullptr, 0, f, sizeof(f)));
  return 0;
}

static size_t fromHex(const std::string& s, uint8_t* out) {
  size_t n = 0;
  for (size_t i = 0; i + 1 < s.size(); i += 2) out[n++] = (uint8_t)std::stoi(s.substr(i, 2), nullptr, 16);
  return n;
}

static void describe(const Frame& fr, void*) {
  printf("type=%u seq=%u len=%u", fr.type, fr.seq, fr.length);
  if (fr.type == GAME_STATE) {
    Connect4State s;
    bool ok = decodeConnect4(fr.payload, fr.length, s);
    printf(" ok=%d ver=%u phase=%u me=%u turn=%u round=%u need=%u wins=%u,%u winner=%u sec=%u names=%s|%s board=", ok, s.version, s.phase, s.me, s.turn, s.round, s.need, s.wins[0], s.wins[1], s.winner, s.seconds, s.names[0], s.names[1]);
    for (int i = 0; i < 42; i++) printf("%u", s.board[i]);
    printf(" line=");
    for (int i = 0; i < 42; i++) if (s.inLine(i)) printf("%d,", i);
  } else if (fr.type == ROOM_STATE) {
    RoomState r;
    bool ok = decodeRoomState(fr.payload, fr.length, r);
    printf(" ok=%d code=%s phase=%u game=%u name=%s players=%u inGame=%d msg=%s", ok, r.code, r.phase, r.game, r.gameName, r.players, r.inGame, r.message);
  } else if (fr.type == PLAYER_LIST) {
    PlayerList l;
    bool ok = decodePlayerList(fr.payload, fr.length, l);
    printf(" ok=%d count=%u", ok, l.count);
    for (int i = 0; i < l.count; i++) printf(" [%u,%u,%s]", l.players[i].flags, l.players[i].color565, l.players[i].name);
  } else if (fr.type == ERROR) {
    ErrorMsg e;
    bool ok = decodeError(fr.payload, fr.length, e);
    printf(" ok=%d code=%u msg=%s", ok, e.code, e.message);
  }
  printf("\n");
}

static int decode() {
  Decoder d;
  std::string line;
  static uint8_t buf[4096];
  while (std::getline(std::cin, line)) {
    size_t n = fromHex(line, buf);
    // on pousse octet par octet pour tester les trames incomplètes
    for (size_t i = 0; i < n; i++) d.push(buf + i, 1, describe, nullptr);
  }
  printf("frames=%u badCrc=%u dropped=%u\n", d.frames, d.badCrc, d.dropped);
  return 0;
}

// Lien fiable : deux Link reliés en mémoire, avec pertes simulées
struct Pipe { Link* to; int drop; int count; };
static bool pipeWrite(const uint8_t* d, size_t n, void* ctx) {
  Pipe* p = (Pipe*)ctx;
  p->count++;
  if (p->drop && p->count % p->drop == 0) return true;  // perte
  p->to->receive(d, n, 0);
  return true;
}
static int g_actions = 0;
static void onMsg(const Frame& f, void*) { if (f.type == PLAYER_ACTION) g_actions++; }
static void ignore(const Frame&, void*) {}

static int linkTest() {
  Pipe ab{nullptr, 3, 0}, ba{nullptr, 0, 0};
  Link a(pipeWrite, &ab, ignore, nullptr);
  Link b(pipeWrite, &ba, onMsg, nullptr);
  ab.to = &b;
  ba.to = &a;
  uint8_t p[16];
  for (int i = 0; i < 10; i++) {
    uint8_t col = (uint8_t)(i % 7);
    size_t n = encodeAction(p, sizeof(p), GAME_CONNECT4, ACTION_C4_DROP, &col, 1);
    a.send(PLAYER_ACTION, p, n, (uint32_t)(i * 1000));
    for (uint32_t t = 0; t < 4000; t += 100) a.tick((uint32_t)(i * 1000) + t);
  }
  printf("delivered=%d retransmits=%u duplicates=%u lost=%u\n", g_actions, a.retransmits, b.duplicates, a.lost);
  return g_actions == 10 ? 0 : 1;
}

int main(int argc, char** argv) {
  if (argc > 1 && !strcmp(argv[1], "emit")) return emit();
  if (argc > 1 && !strcmp(argv[1], "decode")) return decode();
  if (argc > 1 && !strcmp(argv[1], "link")) return linkTest();
  fprintf(stderr, "usage: host_test emit|decode|link\n");
  return 2;
}
