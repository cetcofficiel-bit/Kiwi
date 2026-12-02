#include "protocol.h"

namespace kl {

static void copyBytes(uint8_t* dst, const uint8_t* src, size_t n) {
  for (size_t i = 0; i < n; i++) dst[i] = src[i];
}

bool isReliable(uint8_t type) {
  return type == JOIN_ROOM || type == LEAVE_ROOM || type == PLAYER_ACTION || type == RESYNC;
}

uint16_t crc16(const uint8_t* data, size_t len, uint16_t crc) {
  for (size_t i = 0; i < len; i++) {
    crc ^= (uint16_t)data[i] << 8;
    for (int k = 0; k < 8; k++) crc = (crc & 0x8000) ? (uint16_t)((crc << 1) ^ 0x1021) : (uint16_t)(crc << 1);
  }
  return crc;
}

size_t encodeFrame(uint8_t type, uint16_t seq, const uint8_t* payload, size_t len, uint8_t* out, size_t outMax) {
  if (len > (size_t)kMaxPayload || kHeader + len + 2 > outMax) return 0;
  out[0] = kMagic0; out[1] = kMagic1; out[2] = kVersion; out[3] = type;
  out[4] = seq & 0xFF; out[5] = seq >> 8;
  out[6] = len & 0xFF; out[7] = len >> 8;
  if (len) copyBytes(out + kHeader, payload, len);
  uint16_t c = crc16(out, kHeader + len);
  out[kHeader + len] = c & 0xFF;
  out[kHeader + len + 1] = c >> 8;
  return kHeader + len + 2;
}

// ---------- Décodeur ----------
void Decoder::shift(size_t k) {
  for (size_t i = k; i < m_len; i++) m_buf[i - k] = m_buf[i];
  m_len -= k;
}

void Decoder::push(const uint8_t* data, size_t len, Handler handler, void* context) {
  size_t off = 0;
  while (off < len) {
    size_t room = sizeof(m_buf) - m_len;
    size_t n = len - off < room ? len - off : room;
    copyBytes(m_buf + m_len, data + off, n);
    m_len += n;
    off += n;
    for (;;) {
      size_t i = 0;
      while (i < m_len && !(m_buf[i] == kMagic0 && (i + 1 >= m_len || m_buf[i + 1] == kMagic1))) i++;
      if (i) { dropped += i; shift(i); }
      if (m_len < (size_t)kHeader) break;
      uint16_t plen = m_buf[6] | (m_buf[7] << 8);
      if (plen > kMaxPayload) { dropped++; shift(1); continue; }
      size_t total = kHeader + plen + 2;
      if (m_len < total) break;
      uint16_t got = m_buf[kHeader + plen] | (m_buf[kHeader + plen + 1] << 8);
      if (crc16(m_buf, kHeader + plen) != got) { badCrc++; dropped++; shift(1); continue; }
      Frame f;
      f.version = m_buf[2];
      f.type = m_buf[3];
      f.seq = m_buf[4] | (m_buf[5] << 8);
      f.length = plen;
      f.payload = m_buf + kHeader;
      frames++;
      handler(f, context);
      shift(total);
    }
    // buffer plein sans trame valide : on jette le début pour ne jamais bloquer
    if (m_len == sizeof(m_buf)) { dropped++; shift(1); }
  }
}

// ---------- Writer / Reader ----------
Writer& Writer::u8(uint8_t v) {
  if (m_n + 1 > m_max) { m_overflow = true; return *this; }
  m_b[m_n++] = v;
  return *this;
}
Writer& Writer::u16(uint16_t v) { return u8(v & 0xFF).u8(v >> 8); }
Writer& Writer::u32(uint32_t v) { return u8(v & 0xFF).u8((v >> 8) & 0xFF).u8((v >> 16) & 0xFF).u8(v >> 24); }
Writer& Writer::bytes(const uint8_t* a, size_t n) {
  if (m_n + n > m_max) { m_overflow = true; return *this; }
  copyBytes(m_b + m_n, a, n);
  m_n += n;
  return *this;
}
Writer& Writer::str(const char* s, size_t max) {
  size_t n = 0;
  while (s && s[n] && n < max) n++;
  // ne pas couper un caractère UTF-8 en deux
  if (s && s[n]) while (n > 0 && (((uint8_t)s[n]) & 0xC0) == 0x80) n--;
  u8((uint8_t)n);
  return bytes((const uint8_t*)s, n);
}
Writer& Writer::ascii(const char* s, size_t n) {
  for (size_t i = 0; i < n; i++) u8(s && s[i] ? (uint8_t)(s[i] & 0x7F) : 0x20);
  return *this;
}

uint8_t Reader::u8() {
  if (m_n + 1 > m_len) { m_underflow = true; return 0; }
  return m_b[m_n++];
}
uint16_t Reader::u16() { uint16_t a = u8(); return a | (uint16_t)(u8() << 8); }
uint32_t Reader::u32() { uint32_t v = u16(); return v | ((uint32_t)u16() << 16); }
void Reader::bytes(uint8_t* out, size_t n) {
  if (m_n + n > m_len) { m_underflow = true; for (size_t i = 0; i < n; i++) out[i] = 0; return; }
  copyBytes(out, m_b + m_n, n);
  m_n += n;
}
void Reader::str(char* out, size_t max) {
  size_t n = u8();
  size_t keep = n < max - 1 ? n : max - 1;
  if (m_n + n > m_len) { m_underflow = true; out[0] = 0; return; }
  // si on tronque, ne pas laisser un caractère UTF-8 à moitié
  if (keep < n) while (keep > 0 && (m_b[m_n + keep] & 0xC0) == 0x80) keep--;
  copyBytes((uint8_t*)out, m_b + m_n, keep);
  out[keep] = 0;
  m_n += n;
}
void Reader::ascii(char* out, size_t n) {
  bytes((uint8_t*)out, n);
  out[n] = 0;
  for (int i = (int)n - 1; i >= 0 && out[i] == ' '; i--) out[i] = 0;
}

// ---------- Contenus ----------
bool decodeRoomState(const uint8_t* p, size_t n, RoomState& o) {
  Reader r(p, n);
  r.ascii(o.code, 4);
  o.phase = r.u8();
  o.game = r.u8();
  r.str(o.gameName, sizeof(o.gameName));
  o.players = r.u8();
  o.inGame = r.u8() != 0;
  r.str(o.message, sizeof(o.message));
  return r.ok();
}

bool decodePlayerList(const uint8_t* p, size_t n, PlayerList& o) {
  Reader r(p, n);
  o.count = r.u8();
  if (o.count > 10) o.count = 10;
  for (int i = 0; i < o.count; i++) {
    o.players[i].flags = r.u8();
    o.players[i].color565 = r.u16();
    r.str(o.players[i].name, sizeof(o.players[i].name));
  }
  return r.ok();
}

bool decodeConnect4(const uint8_t* p, size_t n, Connect4State& o) {
  Reader r(p, n);
  if (r.u8() != GAME_CONNECT4) return false;
  o.version = r.u16();
  o.phase = r.u8();
  o.me = r.u8();
  o.turn = r.u8();
  o.round = r.u8();
  o.need = r.u8();
  o.wins[0] = r.u8();
  o.wins[1] = r.u8();
  o.winner = r.u8();
  o.seconds = r.u16();
  uint8_t packed[11];
  r.bytes(packed, 11);
  for (int i = 0; i < 42; i++) o.board[i] = (packed[i >> 2] >> ((i & 3) * 2)) & 3;
  r.bytes(o.line, 6);
  r.str(o.names[0], sizeof(o.names[0]));
  r.str(o.names[1], sizeof(o.names[1]));
  return r.ok();
}

bool decodeError(const uint8_t* p, size_t n, ErrorMsg& o) {
  Reader r(p, n);
  o.code = r.u8();
  if (r.left()) r.str(o.message, sizeof(o.message)); else o.message[0] = 0;
  return r.ok();
}

size_t encodeHello(uint8_t* out, size_t max, const char* name, uint16_t appVersion) {
  Writer w(out, max);
  w.u8(kVersion).u8(ROLE_CALCULATOR).u16(appVersion).u16(kMaxPayload).str(name, 24);
  return w.ok() ? w.size() : 0;
}
size_t encodeJoinRoom(uint8_t* out, size_t max, const char code[4], const char* name) {
  Writer w(out, max);
  w.ascii(code, 4).str(name, 16);
  return w.ok() ? w.size() : 0;
}
size_t encodeAction(uint8_t* out, size_t max, uint8_t game, uint8_t action, const uint8_t* args, uint8_t nargs) {
  Writer w(out, max);
  w.u8(game).u8(action).u8(nargs).bytes(args, nargs);
  return w.ok() ? w.size() : 0;
}
size_t encodeAck(uint8_t* out, size_t max, uint16_t seq, uint8_t type) {
  Writer w(out, max);
  w.u16(seq).u8(type);
  return w.ok() ? w.size() : 0;
}
size_t encodePing(uint8_t* out, size_t max, uint32_t time, uint16_t nonce) {
  Writer w(out, max);
  w.u32(time).u16(nonce);
  return w.ok() ? w.size() : 0;
}

// ---------- Lien fiable ----------
uint16_t Link::send(uint8_t type, const uint8_t* payload, size_t len, uint32_t now) {
  m_now = now;
  uint16_t seq = m_seq;
  m_seq = (uint16_t)(m_seq % 0xFFFF + 1);
  size_t n = encodeFrame(type, seq, payload, len, m_tmp, sizeof(m_tmp));
  if (!n) return 0;
  if (isReliable(type)) {
    int slot = -1;
    for (int i = 0; i < kPending; i++) if (!m_pending[i].used) { slot = i; break; }
    if (slot < 0) {  // file pleine : on remplace le plus ancien
      slot = 0;
      for (int i = 1; i < kPending; i++) if (m_pending[i].at < m_pending[slot].at) slot = i;
      lost++;
    }
    Pending& p = m_pending[slot];
    p.used = true; p.type = type; p.seq = seq; p.tries = 1; p.at = now; p.len = (uint16_t)n;
    copyBytes(p.frame, m_tmp, n);
  }
  sent++;
  m_write(m_tmp, n, m_wctx);
  return seq;
}

void Link::tick(uint32_t now) {
  m_now = now;
  for (int i = 0; i < kPending; i++) {
    Pending& p = m_pending[i];
    if (!p.used || now - p.at < kAckTimeout) continue;
    if (p.tries > kRetries) { p.used = false; lost++; continue; }
    p.tries++;
    p.at = now;
    retransmits++;
    m_write(p.frame, p.len, m_wctx);
  }
}

void Link::reset() {
  m_dec.reset();
  for (int i = 0; i < kPending; i++) m_pending[i].used = false;
  m_seenCount = 0;
  m_seenPos = 0;
}

void Link::receive(const uint8_t* data, size_t len, uint32_t now) {
  m_now = now;
  m_dec.push(data, len, &Link::onFrame, this);
}

void Link::onFrame(const Frame& f, void* ctx) { static_cast<Link*>(ctx)->handle(f); }

bool Link::seen(uint16_t seq) {
  for (int i = 0; i < m_seenCount; i++) if (m_seen[i] == seq) return true;
  m_seen[m_seenPos] = seq;
  m_seenPos = (m_seenPos + 1) % kSeen;
  if (m_seenCount < kSeen) m_seenCount++;
  return false;
}

void Link::handle(const Frame& f) {
  lastRx = m_now;
  uint8_t buf[64];
  if (f.version != kVersion) {
    Writer w(buf, sizeof(buf));
    w.u8(ERR_VERSION).str("Version KiwiLink non geree", 40);
    send(ERROR, buf, w.size(), m_now);
    return;
  }
  if (f.type == HELLO) { m_seenCount = 0; m_seenPos = 0; }
  if (f.type == ACK) {
    Reader r(f.payload, f.length);
    uint16_t s = r.u16();
    for (int i = 0; i < kPending; i++) if (m_pending[i].used && m_pending[i].seq == s) m_pending[i].used = false;
    return;
  }
  if (isReliable(f.type)) {
    size_t n = encodeAck(buf, sizeof(buf), f.seq, f.type);
    send(ACK, buf, n, m_now);
    if (seen(f.seq)) { duplicates++; return; }
  }
  received++;
  if (f.type == PING) { send(PONG, f.payload, f.length, m_now); return; }
  if (f.type == PONG) {
    Reader r(f.payload, f.length);
    uint32_t t = r.u32();
    rtt = (int32_t)(m_now - t);
    return;
  }
  m_onMessage(f, m_mctx);
}

}  // namespace kl
