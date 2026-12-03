// KiwiLink côté calculatrice. Même format que numworks/protocol.js.
// Aucune allocation dynamique : tous les buffers ont une taille fixe.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace kl {

constexpr uint8_t kMagic0 = 0x4B;  // 'K'
constexpr uint8_t kMagic1 = 0x4C;  // 'L'
constexpr uint8_t kVersion = 1;
constexpr int kHeader = 8;
constexpr int kMaxPayload = 480;
constexpr int kMaxFrame = kHeader + kMaxPayload + 2;

enum Msg : uint8_t {
  HELLO = 0x01, JOIN_ROOM = 0x02, LEAVE_ROOM = 0x03, ROOM_STATE = 0x04, PLAYER_ACTION = 0x05,
  PLAYER_LIST = 0x06, ACK = 0x07, ERROR = 0x08, PING = 0x09, PONG = 0x0A, GAME_STATE = 0x0B, RESYNC = 0x0C,
  VIEW = 0x0D, IMAGE = 0x0E,
};
enum Err : uint8_t { ERR_VERSION = 1, ERR_FRAME = 2, ERR_UNKNOWN_TYPE = 3, ERR_NOT_IN_ROOM = 4, ERR_REFUSED = 5, ERR_UNSUPPORTED_GAME = 6, ERR_ROOM_NOT_FOUND = 7 };
enum Role : uint8_t { ROLE_CALCULATOR = 1, ROLE_BRIDGE = 2 };
enum Game : uint8_t { GAME_NONE = 0, GAME_CONNECT4 = 1, GAME_GENERIC = 0x20 };
enum Action : uint8_t { ACTION_C4_DROP = 1 };
enum RoomPhase : uint8_t { ROOM_NONE = 0, ROOM_LOBBY = 1, ROOM_INTRO = 2, ROOM_GAME = 3, ROOM_RESULTS = 4 };
enum C4Phase : uint8_t { C4_PLAY = 2, C4_ROUND_OVER = 3, C4_FINISHED = 4 };
// Écrans génériques (voir numworks/protocol.js) : éléments, drapeaux, styles, actions
enum WidgetKind : uint8_t { W_TEXT = 1, W_CHOICES = 2, W_INPUT = 3, W_SLIDER = 4, W_BUTTON = 5, W_HAND = 6, W_CARD = 7, W_ROWS = 8, W_CANVAS = 9 };
enum WidgetFlag : uint8_t { WF_ACTIVE = 1, WF_NUMBERED = 2, WF_GRID = 4, WF_DONE = 8 };
enum TextStyle : uint8_t { TS_NORMAL = 0, TS_LARGE = 1, TS_MUTED = 2, TS_CARD = 3, TS_TITLE = 4, TS_GOOD = 5, TS_BAD = 6, TS_SECRET = 7 };
enum ItemFlag : uint8_t { IF_DISABLED = 1, IF_GOOD = 2, IF_BAD = 4, IF_ME = 8, IF_BOLD = 16 };
enum UiAction : uint8_t { UI_CHOOSE = 1, UI_TEXT = 2, UI_SLIDE = 3, UI_PRESS = 4, UI_CARD = 5, UI_STROKE = 6 };
enum StrokeOp : uint8_t { STROKE_START = 0, STROKE_ADD = 1, STROKE_END = 2, STROKE_UNDO = 3, STROKE_CLEAR = 4 };
constexpr int kCanvasW = 100, kCanvasH = 75;

bool isReliable(uint8_t type);
uint16_t crc16(const uint8_t* data, size_t len, uint16_t crc = 0xFFFF);

// Écrit une trame complète dans `out`. Renvoie sa taille, ou 0 si elle ne tient pas.
size_t encodeFrame(uint8_t type, uint16_t seq, const uint8_t* payload, size_t len, uint8_t* out, size_t outMax);

struct Frame {
  uint8_t version;
  uint8_t type;
  uint16_t seq;
  uint16_t length;
  const uint8_t* payload;  // valable seulement pendant l'appel du gestionnaire
};

// Décodeur de flux : morceaux de taille quelconque, resynchronisation sur la signature.
class Decoder {
 public:
  typedef void (*Handler)(const Frame& frame, void* context);
  void push(const uint8_t* data, size_t len, Handler handler, void* context);
  void reset() { m_len = 0; }
  uint32_t frames = 0, badCrc = 0, dropped = 0;

 private:
  void shift(size_t k);
  uint8_t m_buf[kMaxFrame * 2];
  size_t m_len = 0;
};

class Writer {
 public:
  Writer(uint8_t* buf, size_t max) : m_b(buf), m_max(max) {}
  Writer& u8(uint8_t v);
  Writer& u16(uint16_t v);
  Writer& u32(uint32_t v);
  Writer& bytes(const uint8_t* a, size_t n);
  Writer& str(const char* s, size_t max);
  Writer& ascii(const char* s, size_t n);
  size_t size() const { return m_n; }
  bool ok() const { return !m_overflow; }

 private:
  uint8_t* m_b;
  size_t m_max, m_n = 0;
  bool m_overflow = false;
};

class Reader {
 public:
  Reader(const uint8_t* b, size_t n) : m_b(b), m_len(n) {}
  uint8_t u8();
  uint16_t u16();
  uint32_t u32();
  void bytes(uint8_t* out, size_t n);
  // copie une chaîne (préfixe 1 octet) terminée par 0 dans out (taille max)
  void str(char* out, size_t max);
  void ascii(char* out, size_t n);
  size_t left() const { return m_n < m_len ? m_len - m_n : 0; }
  bool ok() const { return !m_underflow; }

 private:
  const uint8_t* m_b;
  size_t m_len, m_n = 0;
  bool m_underflow = false;
};

// ----- Contenus utiles à la calculatrice -----
struct RoomState {
  char code[5];
  uint8_t phase, game;
  char gameName[21];
  uint8_t players;
  bool inGame;
  char message[41];
};
bool decodeRoomState(const uint8_t* p, size_t n, RoomState& out);

struct PlayerEntry { uint8_t flags; uint16_t color565; char name[17]; };
struct PlayerList { uint8_t count; PlayerEntry players[10]; };
bool decodePlayerList(const uint8_t* p, size_t n, PlayerList& out);

struct Connect4State {
  uint16_t version;
  uint8_t phase;
  uint8_t me;      // 0, 1 ou 0xFF (spectateur)
  uint8_t turn, round, need;
  uint8_t wins[2];
  uint8_t winner;  // 0, 1 ou 0xFF
  uint16_t seconds;  // 0xFFFF = inconnu
  uint8_t board[42];  // 0 vide, 1 joueur 1, 2 joueur 2
  uint8_t line[6];    // bitmask des cases gagnantes
  char names[2][17];
  bool inLine(int cell) const { return line[cell >> 3] & (1 << (cell & 7)); }
};
bool decodeConnect4(const uint8_t* p, size_t n, Connect4State& out);

struct ErrorMsg { uint8_t code; char message[61]; };
bool decodeError(const uint8_t* p, size_t n, ErrorMsg& out);

size_t encodeHello(uint8_t* out, size_t max, const char* name, uint16_t appVersion);
size_t encodeJoinRoom(uint8_t* out, size_t max, const char code[4], const char* name);
size_t encodeAction(uint8_t* out, size_t max, uint8_t game, uint8_t action, const uint8_t* args, uint8_t nargs);
size_t encodeAck(uint8_t* out, size_t max, uint16_t seq, uint8_t type);
size_t encodePing(uint8_t* out, size_t max, uint32_t time, uint16_t nonce);

// ----- Lien fiable -----
// write : envoie des octets vers la passerelle (ex. file d'attente USB)
class Link {
 public:
  typedef bool (*WriteFn)(const uint8_t* data, size_t len, void* context);
  typedef void (*MessageFn)(const Frame& frame, void* context);
  Link(WriteFn write, void* writeContext, MessageFn onMessage, void* messageContext)
      : m_write(write), m_wctx(writeContext), m_onMessage(onMessage), m_mctx(messageContext) {}

  uint16_t send(uint8_t type, const uint8_t* payload, size_t len, uint32_t now);
  void receive(const uint8_t* data, size_t len, uint32_t now);
  void tick(uint32_t now);
  void reset();

  uint32_t lastRx = 0;
  int32_t rtt = -1;
  uint32_t sent = 0, received = 0, retransmits = 0, duplicates = 0, lost = 0;
  // octets jetés ou trames abîmées à la réception (déclenche une demande d'état complet)
  uint32_t damaged() const { return m_dec.badCrc + m_dec.dropped; }

 private:
  static void onFrame(const Frame& f, void* ctx);
  void handle(const Frame& f);
  bool seen(uint16_t seq);

  struct Pending { bool used; uint8_t type; uint16_t seq; uint8_t tries; uint32_t at; uint16_t len; uint8_t frame[kMaxFrame]; };
  static constexpr int kPending = 8;
  static constexpr int kSeen = 32;
  static constexpr uint32_t kAckTimeout = 200;
  static constexpr uint8_t kRetries = 5;

  WriteFn m_write;
  void* m_wctx;
  MessageFn m_onMessage;
  void* m_mctx;
  Decoder m_dec;
  uint16_t m_seq = 1;
  Pending m_pending[kPending] = {};
  uint16_t m_seen[kSeen] = {};
  int m_seenCount = 0, m_seenPos = 0;
  uint32_t m_now = 0;
  uint8_t m_tmp[kMaxFrame];
};

}  // namespace kl
