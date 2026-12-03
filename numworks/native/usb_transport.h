// Transport USB EXPÉRIMENTAL de Kiwi : la calculatrice expose une petite interface
// « vendeur » (classe 0xFF, sans endpoint supplémentaire) et échange des octets
// KiwiLink par transferts de contrôle, lisibles en WebUSB :
//   requête vendeur 0x4B ('K'), hôte -> calculatrice : octets KiwiLink (<= 512)
//   requête vendeur 0x4C ('L'), calculatrice -> hôte : octets en attente (<= 512, 0 si rien)
//   requête vendeur 0x4D ('M'), calculatrice -> hôte : état du transport (diagnostic)
// wValue des requêtes 0x4B / 0x4C : numéro d'échange (1 à 65535, 0 = sans numéro).
// Même numéro que le précédent = répétition après une erreur : l'envoi n'est pas
// recompté, la lecture renvoie le même morceau.
//
// ⚠ Rien de tout ça n'est documenté par NumWorks. Le code reproduit la séquence de
// registres de la pile USB d'Epsilon (qui s'exécute elle aussi en mode non privilégié)
// mais n'a pas été validé sur une vraie N0120 : usb-test.nwa sert à ça.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace usb {

constexpr uint8_t kReqWrite = 0x4B;   // hôte -> calculatrice
constexpr uint8_t kReqRead = 0x4C;    // calculatrice -> hôte
constexpr uint8_t kReqStatus = 0x4D;  // diagnostic
constexpr uint16_t kVendorId = 0x0483;
constexpr uint16_t kProductId = 0xA291;
// distingue l'appli Kiwi du mode DFU d'Epsilon (0x0120) ; à changer si les descripteurs
// Microsoft changent (Windows garde en cache leur absence pour chaque version)
constexpr uint16_t kBcdDevice = 0x4B02;

struct Stats {
  uint32_t polls, setups, resets, stalls, bytesIn, bytesOut, readsEmpty, overflow;
  uint8_t lastRequest, lastRequestType;
  uint8_t address, configuration;
  uint32_t rxEvents, inDone, writeBusy, statusOut, writeRepeats, readRepeats;
};

// Journal des dernières requêtes de l'hôte (diagnostic de l'énumération)
struct SetupLog { uint8_t type, request; uint16_t value, length; uint8_t result; };  // result : 0 en cours, 1 ok, 2 STALL
constexpr int kSetupLog = 8;
const SetupLog& setupLog(int i);  // i = 0 : la plus récente

// Modèle visé à la compilation : KIWI_MODEL_N0120 (défaut, contrôleur USB à 0x40040000)
// ou KIWI_MODEL_N0110 (N0110/N0115, contrôleur à 0x50000000). Une appli compilée pour le
// mauvais modèle accéderait à une mauvaise adresse : ne l'installer que sur le bon modèle.
const char* modelName();

bool cablePlugged();       // VBUS présent (appel système 52)
void connect();            // sort de la « déconnexion logicielle » : l'hôte voit l'appareil
void disconnect();         // l'hôte ne voit plus l'appareil
bool connected();          // connect() appelé et pas disconnect()
bool configured();         // l'hôte a choisi la configuration (énumération terminée)
void poll();               // à appeler très souvent (traite les requêtes de l'hôte)

size_t read(uint8_t* out, size_t max);          // octets reçus de l'hôte
bool write(const uint8_t* data, size_t len);    // octets à envoyer (false si la file est pleine)
size_t pendingOut();
const Stats& stats();
void resetStats();

}  // namespace usb
