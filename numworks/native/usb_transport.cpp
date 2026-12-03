// Transport USB expérimental (voir usb_transport.h).
//
// La séquence d'accès aux registres reprend celle de la pile USB d'Epsilon
// (ion/src/device/shared/usb/stack/endpoint0_otg.cpp et device_otg.cpp, dépôt
// numworks/epsilon), qui pilote le contrôleur OTG en scrutation (« polling »), sans
// interruption, depuis le mode non privilégié. Seul l'endpoint 0 est utilisé.
// L'initialisation du contrôleur (horloges, PHY, tailles de FIFO) est faite par le
// noyau d'Epsilon au démarrage : on ne la refait pas.
#include "usb_transport.h"
#include "eadk_lite.h"

namespace usb {

#if defined(KIWI_MODEL_N0110)
constexpr uint32_t kOtgBase = 0x50000000;
const char* modelName() { return "N0110/N0115"; }
#else
constexpr uint32_t kOtgBase = 0x40040000;
const char* modelName() { return "N0120"; }
#endif

// ---------- Registres OTG (offsets identiques à shared/regs/otg.h) ----------
static inline volatile uint32_t& reg(uint32_t off) { return *reinterpret_cast<volatile uint32_t*>(kOtgBase + off); }
#define GOTGINT reg(0x004)
#define GRSTCTL reg(0x010)
#define GINTSTS reg(0x014)
#define GRXSTSP reg(0x020)
#define DIEPTXF0 reg(0x028)
#define DCFG reg(0x800)
#define DCTL reg(0x804)
#define DIEPCTL0 reg(0x900)
#define DIEPINT0 reg(0x908)
#define DIEPTSIZ0 reg(0x910)
#define DOEPCTL0 reg(0xB00)
#define DOEPTSIZ0 reg(0xB10)
#define DFIFO0 reg(0x1000)

constexpr uint32_t GINTSTS_RXFLVL = 1u << 4, GINTSTS_ENUMDNE = 1u << 13;
constexpr uint32_t CTL_STALL = 1u << 21, CTL_CNAK = 1u << 26, CTL_SNAK = 1u << 27, CTL_EPENA = 1u << 31;
constexpr uint32_t DIEPINT_XFRC = 1u << 0, DIEPINT_INEPNE = 1u << 6;
constexpr uint32_t GRSTCTL_RXFFLSH = 1u << 4, GRSTCTL_TXFFLSH = 1u << 5, GRSTCTL_AHBIDL = 1u << 31;
constexpr uint32_t DCTL_SDIS = 1u << 1;
constexpr int kMaxPacket = 64;
constexpr uint16_t kMaxTransfer = 512;

// Écritures « lire-modifier-écrire », comme les REGS_BOOL_FIELD d'Epsilon
static inline void setBits(volatile uint32_t& r, uint32_t m) { r = r | m; }
static inline void clearBits(volatile uint32_t& r, uint32_t m) { r = r & ~m; }

// Boucle d'attente bornée : on ne veut jamais figer la calculatrice
static inline bool waitUntil(bool (*cond)(), uint32_t spins = 200000) {
  while (spins--) if (cond()) return true;
  return false;
}

// ---------- Descripteurs ----------
constexpr uint8_t kMsVendorCode = 0x20;
constexpr uint8_t kWebUsbVendorCode = 0x21;

static const uint8_t kDeviceDescriptor[18] = {
    18, 1,              // bLength, DEVICE
    0x10, 0x02,         // bcdUSB 2.10 (nécessaire pour le descripteur BOS / WebUSB)
    0x00, 0x00, 0x00,   // classe définie par l'interface
    kMaxPacket,         // bMaxPacketSize0
    kVendorId & 0xFF, kVendorId >> 8,
    kProductId & 0xFF, kProductId >> 8,
    kBcdDevice & 0xFF, kBcdDevice >> 8,
    1, 2, 3,            // chaînes : fabricant, produit, numéro de série
    1,                  // une configuration
};

static const uint8_t kConfigDescriptor[18] = {
    9, 2, 18, 0,        // CONFIGURATION, longueur totale 18
    1,                  // une interface
    1,                  // bConfigurationValue
    0,                  // pas de chaîne
    0x80,               // alimenté par le bus
    50,                 // 100 mA
    // Interface 0 : classe vendeur, aucun endpoint (tout passe par l'endpoint 0)
    9, 4, 0, 0, 0, 0xFF, 0x4B, 0x01, 4,
};

// BOS : capacité WebUSB (sans page d'accueil) + capacité « Microsoft OS 2.0 »
// (Windows 8.1 et plus : installe WinUSB tout seul, sans pilote ni Zadig)
constexpr uint8_t kMsOs20Length = 30;  // en-tête (10) + identifiant compatible WINUSB (20)
static const uint8_t kBosDescriptor[57] = {
    5, 15, 57, 0, 2,
    // WebUSB
    24, 0x10, 0x05, 0x00,
    0x38, 0xB6, 0x08, 0x34, 0xA9, 0x09, 0xA0, 0x47, 0x8B, 0xFD, 0xA0, 0x76, 0x88, 0x15, 0xB6, 0x65,
    0x00, 0x01, kWebUsbVendorCode, 0,
    // Microsoft OS 2.0 {D8DD60DF-4589-4CC7-9CD2-659D9E648A9F}
    28, 0x10, 0x05, 0x00,
    0xDF, 0x60, 0xDD, 0xD8, 0x89, 0x45, 0xC7, 0x4C, 0x9C, 0xD2, 0x65, 0x9D, 0x9E, 0x64, 0x8A, 0x9F,
    0x00, 0x00, 0x03, 0x06,  // Windows 8.1 (0x06030000)
    kMsOs20Length, 0x00, kMsVendorCode, 0,
};

// Jeu de descripteurs Microsoft OS 2.0 (requête vendeur, wIndex = 7)
static const uint8_t kMsOs20Set[kMsOs20Length] = {
    0x0A, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03, 0x06, kMsOs20Length, 0x00,  // en-tête
    0x14, 0x00, 0x03, 0x00, 'W', 'I', 'N', 'U', 'S', 'B', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,  // WINUSB
};

// Descripteur « Microsoft OS » 1.0 : Windows associe le pilote WinUSB sans installation
static const uint8_t kMsOsString[18] = {18, 3, 'M', 0, 'S', 0, 'F', 0, 'T', 0, '1', 0, '0', 0, '0', 0, kMsVendorCode, 0};
static const uint8_t kMsCompatId[40] = {
    40, 0, 0, 0, 0x00, 0x01, 0x04, 0x00, 1, 0, 0, 0, 0, 0, 0, 0,
    0, 1, 'W', 'I', 'N', 'U', 'S', 'B', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
};

static const char* const kStrings[] = {nullptr, "NumWorks", "Kiwi Link", "KIWI-LINK-1", "KiwiLink"};

// ---------- État ----------
enum class State : uint8_t { Idle, DataIn, LastDataIn, StatusIn, DataOut, LastDataOut, StatusOut };
struct Setup { uint8_t bmRequestType, bRequest; uint16_t wValue, wIndex, wLength; };

static SetupLog g_log[kSetupLog];
static int g_logPos = 0;
static SetupLog* g_cur = nullptr;
const SetupLog& setupLog(int i) { return g_log[(g_logPos - 1 - i + 2 * kSetupLog) % kSetupLog]; }

static struct {
  bool connected;
  uint8_t configuration;
  State state;
  Setup req;
  uint16_t receivedPacketSize;
  uint16_t transferLength;
  uint16_t bufferOffset;
  bool zlpNeeded;
  uint8_t pendingAddress;
  uint8_t buffer[kMaxTransfer];
  // Échanges numérotés (wValue) : un envoi répété par l'hôte après une erreur n'est pas
  // compté deux fois, et une lecture répétée renvoie le même morceau au lieu de le perdre.
  uint16_t lastWriteSeq, lastReadSeq, readLen;
  bool writeDuplicate;
  uint8_t readChunk[kMaxTransfer];
  Stats stats;
} s;

// Files d'octets circulaires
template <int N>
struct Ring {
  uint8_t d[N];
  uint16_t head, tail, count;
  size_t free() const { return N - count; }
  bool push(const uint8_t* p, size_t n) {
    if (n > free()) return false;
    for (size_t i = 0; i < n; i++) { d[head] = p[i]; head = (head + 1) % N; }
    count += n;
    return true;
  }
  size_t pop(uint8_t* out, size_t max) {
    size_t n = count < max ? count : max;
    for (size_t i = 0; i < n; i++) { out[i] = d[tail]; tail = (tail + 1) % N; }
    count -= n;
    return n;
  }
};
static Ring<2048> rx;  // hôte -> calculatrice
static Ring<4096> tx;  // calculatrice -> hôte

// ---------- FIFO ----------
static void flushTxFifo() {
  setBits(DIEPCTL0, CTL_SNAK);
  waitUntil([] { return (DIEPINT0 & DIEPINT_INEPNE) || (GOTGINT & (1u << 2)); });
  uint32_t fifo = (DIEPCTL0 >> 22) & 0xF;
  waitUntil([] { return (GRSTCTL & GRSTCTL_AHBIDL) != 0; });
  GRSTCTL = (GRSTCTL & ~(0x1Fu << 6)) | (fifo << 6);
  setBits(GRSTCTL, GRSTCTL_TXFFLSH);
  DIEPTSIZ0 = 0;
  waitUntil([] { return (GRSTCTL & GRSTCTL_TXFFLSH) == 0; });
}

static void flushRxFifo() {
  setBits(DOEPCTL0, CTL_SNAK);
  waitUntil([] { return (GRSTCTL & GRSTCTL_AHBIDL) != 0; });
  setBits(GRSTCTL, GRSTCTL_RXFFLSH);
  DOEPTSIZ0 = 0;
  waitUntil([] { return (GRSTCTL & GRSTCTL_RXFFLSH) == 0; });
}

static void endpointSetup() {
  // IN : une interruption par paquet de 64 octets
  DIEPTSIZ0 = kMaxPacket;
  // MPSIZ = 64 (sur N0120 le champ fait 11 bits et vaut 64 ; sur N0110 la valeur 0 code aussi 64)
#if defined(KIWI_MODEL_N0110)
  DIEPCTL0 = CTL_SNAK | CTL_EPENA;
#else
  DIEPCTL0 = 64u | CTL_SNAK | CTL_EPENA;
#endif
  // OUT : 1 paquet SETUP, 1 paquet, 64 octets
  DOEPTSIZ0 = (1u << 29) | (1u << 19) | 64u;
  setBits(DOEPCTL0, CTL_SNAK);
  setBits(DOEPCTL0, CTL_EPENA);
  // FIFO d'émission : 16 mots, juste après la FIFO de réception (128 mots, fixée par le noyau)
  DIEPTXF0 = (uint32_t)(kMaxPacket / 4) << 16 | 128u;
}

// Réarme l'endpoint 0 en réception (un paquet de 64 octets), comme la bibliothèque HAL
// de ST : utile pour les données en plusieurs paquets et pour le statut.
static void armOut() {
  DOEPTSIZ0 = (3u << 29) | (1u << 19) | 64u;
  setBits(DOEPCTL0, CTL_CNAK | CTL_EPENA);
}

static uint16_t readPacket(void* buffer, uint16_t length) {
  uint8_t* out = static_cast<uint8_t*>(buffer);
  uint16_t n = length < s.receivedPacketSize ? length : s.receivedPacketSize;
  int i = n;
  for (; i >= 4; i -= 4) {
    uint32_t w = DFIFO0;
    if (out) { out[0] = w; out[1] = w >> 8; out[2] = w >> 16; out[3] = w >> 24; out += 4; }
    s.receivedPacketSize -= 4;
  }
  if (i) {
    uint32_t w = DFIFO0;
    for (int k = 0; k < i && out; k++) out[k] = (uint8_t)(w >> (8 * k));
    s.receivedPacketSize = s.receivedPacketSize < 4 ? 0 : s.receivedPacketSize - 4;
  }
  return n;
}

static void discardUnreadData() {
  for (int i = 0; i < s.receivedPacketSize; i += 4) (void)DFIFO0;
  s.receivedPacketSize = 0;
}

static uint16_t writePacket(const uint8_t* data, uint16_t length) {
  if ((DIEPTSIZ0 >> 19) & 0x3) { s.stats.writeBusy++; return 0; }  // un paquet attend encore d'être lu
  DIEPTSIZ0 = (1u << 19) | length;
  setBits(DIEPCTL0, CTL_EPENA);
  setBits(DIEPCTL0, CTL_CNAK);
  for (int i = 0; i < length; i += 4) {
    uint32_t w = 0;
    for (int k = 0; k < 4 && i + k < length; k++) w |= (uint32_t)data[i + k] << (8 * k);
    DFIFO0 = w;
  }
  return length;
}

static void stall() {
  if (g_cur) g_cur->result = 2;
  setBits(DIEPCTL0, CTL_STALL);
  s.state = State::Idle;
  s.stats.stalls++;
}

// ---------- Étapes d'un transfert de contrôle ----------
static void sendSomeData() {
  if (kMaxPacket < s.transferLength) {
    writePacket(s.buffer + s.bufferOffset, kMaxPacket);
    s.state = State::DataIn;
    s.bufferOffset += kMaxPacket;
    s.transferLength -= kMaxPacket;
    return;
  }
  writePacket(s.buffer + s.bufferOffset, s.transferLength);
  s.state = s.zlpNeeded ? State::DataIn : State::LastDataIn;
  s.bufferOffset = 0;
  s.zlpNeeded = false;
  s.transferLength = 0;
}

static uint16_t copyDescriptor(const uint8_t* d, uint16_t len, uint16_t max) {
  uint16_t n = len < max ? len : max;
  for (uint16_t i = 0; i < n; i++) s.buffer[i] = d[i];
  return n;
}

static uint16_t stringDescriptor(uint8_t index, uint16_t max) {
  uint8_t tmp[2 + 2 * 32];
  uint16_t len;
  if (index == 0) {
    tmp[0] = 4; tmp[1] = 3; tmp[2] = 0x09; tmp[3] = 0x04;  // anglais US
    len = 4;
  } else {
    const char* str = kStrings[index];
    int n = 0;
    while (str[n] && n < 32) { tmp[2 + 2 * n] = (uint8_t)str[n]; tmp[3 + 2 * n] = 0; n++; }
    len = (uint16_t)(2 + 2 * n);
    tmp[0] = (uint8_t)len; tmp[1] = 3;
  }
  return copyDescriptor(tmp, len, max);
}

// Requêtes dont la phase de données va de la calculatrice vers l'hôte (ou sans données).
// Renvoie false si la requête n'est pas gérée (=> STALL).
static bool processSetupIn(uint16_t max, uint16_t* length) {
  const Setup& r = s.req;
  uint8_t type = (r.bmRequestType >> 5) & 3;  // 0 standard, 2 vendeur
  *length = 0;
  if (type == 0) {
    switch (r.bRequest) {
      case 0x00:  // GET_STATUS
        for (int i = 0; i < 2 && i < max; i++) s.buffer[i] = 0;
        *length = max < 2 ? max : 2;
        return true;
      case 0x05:  // SET_ADDRESS (appliqué tout de suite, comme Epsilon sur OTG)
        DCFG = (DCFG & ~(0x7Fu << 4)) | ((uint32_t)(r.wValue & 0x7F) << 4);
        s.stats.address = r.wValue & 0x7F;
        return true;
      case 0x06: {  // GET_DESCRIPTOR
        uint8_t dtype = r.wValue >> 8, index = r.wValue & 0xFF;
        if (dtype == 1) { *length = copyDescriptor(kDeviceDescriptor, sizeof(kDeviceDescriptor), max); return true; }
        if (dtype == 2) { *length = copyDescriptor(kConfigDescriptor, sizeof(kConfigDescriptor), max); return true; }
        if (dtype == 15) { *length = copyDescriptor(kBosDescriptor, sizeof(kBosDescriptor), max); return true; }
        if (dtype == 3 && index == 0xEE) { *length = copyDescriptor(kMsOsString, sizeof(kMsOsString), max); return true; }
        if (dtype == 3 && index <= 4) { *length = stringDescriptor(index, max); return true; }
        return false;
      }
      case 0x08:  // GET_CONFIGURATION
        s.buffer[0] = s.configuration;
        *length = 1;
        return true;
      case 0x09:  // SET_CONFIGURATION
        s.configuration = r.wValue & 0xFF;
        s.stats.configuration = s.configuration;
        return true;
      case 0x0A:  // GET_INTERFACE
        s.buffer[0] = 0;
        *length = max ? 1 : 0;
        return true;
      case 0x0B:  // SET_INTERFACE
      case 0x01:  // CLEAR_FEATURE
      case 0x03:  // SET_FEATURE
        return true;
    }
    return false;
  }
  if (type == 2) {
    if (r.bRequest == kMsVendorCode && r.wIndex == 0x0004) { *length = copyDescriptor(kMsCompatId, sizeof(kMsCompatId), max); return true; }
    if (r.bRequest == kMsVendorCode && r.wIndex == 0x0007) { *length = copyDescriptor(kMsOs20Set, sizeof(kMsOs20Set), max); return true; }
    if (r.bRequest == kReqRead) {
      if (r.wValue != 0 && r.wValue == s.lastReadSeq) {
        // l'hôte n'a pas reçu le morceau précédent : on le renvoie tel quel
        s.stats.readRepeats++;
      } else {
        s.readLen = (uint16_t)tx.pop(s.readChunk, max);
        s.lastReadSeq = r.wValue;
        if (!s.readLen) s.stats.readsEmpty++;
        s.stats.bytesOut += s.readLen;
      }
      uint16_t n = s.readLen < max ? s.readLen : max;
      for (uint16_t i = 0; i < n; i++) s.buffer[i] = s.readChunk[i];
      *length = n;
      return true;
    }
    if (r.bRequest == kReqStatus) {
      // 'K','I','W','I', version, modèle, file reçue libre (2), file à envoyer (2), compteurs (4 x 4)
      uint8_t* b = s.buffer;
      uint16_t rxFree = (uint16_t)rx.free(), txUsed = tx.count;
      const uint32_t c[4] = {s.stats.setups, s.stats.bytesIn, s.stats.bytesOut, s.stats.stalls};
      uint16_t n = 0;
      b[n++] = 'K'; b[n++] = 'I'; b[n++] = 'W'; b[n++] = 'I'; b[n++] = 1;
#if defined(KIWI_MODEL_N0110)
      b[n++] = 0x10;
#else
      b[n++] = 0x20;
#endif
      b[n++] = rxFree & 0xFF; b[n++] = rxFree >> 8; b[n++] = txUsed & 0xFF; b[n++] = txUsed >> 8;
      for (int k = 0; k < 4; k++) for (int j = 0; j < 4; j++) b[n++] = (uint8_t)(c[k] >> (8 * j));
      *length = n < max ? n : max;
      return true;
    }
  }
  return false;
}

static void readAndDispatchSetupPacket() {
  setBits(DOEPCTL0, CTL_SNAK);
  uint8_t raw[8];
  if (readPacket(raw, 8) != 8) { stall(); return; }
  s.req.bmRequestType = raw[0];
  s.req.bRequest = raw[1];
  s.req.wValue = raw[2] | (raw[3] << 8);
  s.req.wIndex = raw[4] | (raw[5] << 8);
  s.req.wLength = raw[6] | (raw[7] << 8);
  s.stats.setups++;
  g_cur = &g_log[g_logPos];
  g_logPos = (g_logPos + 1) % kSetupLog;
  *g_cur = SetupLog{s.req.bmRequestType, s.req.bRequest, s.req.wValue, s.req.wLength, 0};
  s.stats.lastRequest = s.req.bRequest;
  s.stats.lastRequestType = s.req.bmRequestType;
  uint16_t max = s.req.wLength < kMaxTransfer ? s.req.wLength : kMaxTransfer;

  bool inDirection = s.req.wLength == 0 || (s.req.bmRequestType & 0x80);
  if (inDirection) {
    uint16_t len;
    if (!processSetupIn(max, &len)) { stall(); return; }
    s.transferLength = len;
    s.bufferOffset = 0;
    if (s.req.wLength > 0) {
      // Phase de données vers l'hôte, même vide (ex. lecture alors que rien n'attend) :
      // on envoie les données (ou un paquet vide), puis l'hôte enverra le statut.
      s.zlpNeeded = len > 0 && len < s.req.wLength && len % kMaxPacket == 0;
      sendSomeData();
    } else {
      s.zlpNeeded = false;
      sendSomeData();
      s.state = State::StatusIn;  // pas de phase de données : on vient d'envoyer le statut
    }
    return;
  }
  // Données de l'hôte vers la calculatrice : seule notre requête d'écriture est acceptée
  uint8_t type = (s.req.bmRequestType >> 5) & 3;
  s.writeDuplicate = type == 2 && s.req.wValue != 0 && s.req.wValue == s.lastWriteSeq;
  if (type != 2 || s.req.bRequest != kReqWrite || s.req.wLength > kMaxTransfer || (!s.writeDuplicate && s.req.wLength > rx.free())) {
    if (s.req.wLength > rx.free()) s.stats.overflow++;
    stall();
    return;
  }
  s.transferLength = 0;
  s.state = s.req.wLength > kMaxPacket ? State::DataOut : State::LastDataOut;
  armOut();
}

static int receiveSomeData() {
  uint16_t left = s.req.wLength - s.transferLength;
  uint16_t packet = left < kMaxPacket ? left : kMaxPacket;
  if (readPacket(s.buffer + s.transferLength, packet) != packet) { stall(); return -1; }
  s.transferLength += packet;
  return packet;
}

static void processOutPacket() {
  switch (s.state) {
    case State::DataOut:
      if (receiveSomeData() < 0) break;
      if (s.req.wLength - s.transferLength <= kMaxPacket) s.state = State::LastDataOut;
      armOut();  // paquet suivant
      break;
    case State::LastDataOut:
      if (receiveSomeData() < 0) break;
      if (s.writeDuplicate) s.stats.writeRepeats++;
      else {
        rx.push(s.buffer, s.transferLength);  // place vérifiée au moment du SETUP
        s.lastWriteSeq = s.req.wValue;
        s.stats.bytesIn += s.transferLength;
      }
      writePacket(nullptr, 0);  // statut
      s.state = State::StatusIn;
      break;
    default:
      // Statut de l'hôte (paquet vide) après une lecture. On l'accepte dans tous les
      // états : bloquer ici ferait échouer côté PC un échange pourtant réussi.
      readPacket(nullptr, 0);
      s.state = State::Idle;
      s.stats.statusOut++;
      if (g_cur && !g_cur->result) g_cur->result = 1;
      break;
  }
}

static void processInPacket() {
  switch (s.state) {
    case State::DataIn:
      sendSomeData();
      break;
    case State::LastDataIn:
      s.state = State::StatusOut;
      armOut();  // prêt à recevoir le statut de l'hôte
      break;
    case State::StatusIn:
      s.state = State::Idle;
      if (g_cur && !g_cur->result) g_cur->result = 1;
      break;
    default:
      break;  // fin d'émission d'un échange déjà clos : rien à faire
  }
}

// ---------- API ----------
bool cablePlugged() { return kiwi_svc_usb_is_plugged(); }

void connect() {
  if (s.connected) return;
  s.connected = true;
  s.configuration = 0;
  s.state = State::Idle;
  clearBits(DCTL, DCTL_SDIS);  // comme Ion::USB::enable()
}

void disconnect() {
  setBits(DCTL, DCTL_SDIS);  // comme Ion::USB::disable()
  setBits(GINTSTS, GINTSTS_ENUMDNE);  // comme Ion::USB::clearEnumerationInterrupt()
  s.connected = false;
  s.configuration = 0;
}

bool connected() { return s.connected; }
bool configured() { return s.connected && s.configuration != 0; }

// Un « tour » de traitement : d'abord la fin d'émission (elle a toujours eu lieu
// avant ce que l'hôte envoie ensuite), puis une entrée de la FIFO de réception.
static bool step() {
  bool any = false;
  if (DIEPINT0 & DIEPINT_XFRC) {
    s.stats.inDone++;
    setBits(DIEPINT0, DIEPINT_XFRC);
    processInPacket();
    any = true;
  }
  if (GINTSTS & GINTSTS_RXFLVL) {
    s.stats.rxEvents++;
    any = true;
    uint32_t st = GRXSTSP;  // lecture = retrait de l'entrée de la FIFO
    uint32_t pktsts = (st >> 17) & 0xF;
    if (pktsts == 3 || pktsts == 4) return true;  // fin de transaction OUT / SETUP : pas de données
    if (pktsts == 6 && ((DIEPTSIZ0 >> 19) & 0x3)) flushTxFifo();  // SETUP alors qu'un paquet attend
    s.receivedPacketSize = (st >> 4) & 0x7FF;
    if (pktsts == 6) readAndDispatchSetupPacket();
    else if (pktsts == 2) processOutPacket();
    discardUnreadData();
  }
  return any;
}

void poll() {
  if (!s.connected) return;
  s.stats.polls++;
  // on vide tout ce qui attend (borné : la boucle principale garde la main)
  for (int k = 0; k < 8 && step(); k++) {}

  if (GINTSTS & GINTSTS_ENUMDNE) {  // remise à zéro du bus / énumération
    setBits(GINTSTS, GINTSTS_ENUMDNE);
    DCFG = DCFG & ~(0x7Fu << 4);
    flushTxFifo();
    flushRxFifo();
    endpointSetup();
    s.configuration = 0;
    s.state = State::Idle;
    s.lastWriteSeq = s.lastReadSeq = s.readLen = 0;
    s.stats.resets++;
  }
}

size_t read(uint8_t* out, size_t max) { return rx.pop(out, max); }
bool write(const uint8_t* data, size_t len) { return tx.push(data, len); }
size_t pendingOut() { return tx.count; }
const Stats& stats() { return s.stats; }
void resetStats() { s.stats = Stats{}; }

}  // namespace usb
