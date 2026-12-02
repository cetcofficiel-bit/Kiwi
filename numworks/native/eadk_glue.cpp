// Point d'entrée et appels système de l'appli externe, sans dépendre des sources EADK.
// Chaque enveloppe est une fonction "naked" : les arguments sont déjà dans r0-r3
// (convention ARM), l'instruction `svc` les transmet au noyau d'Epsilon, qui renvoie
// le résultat dans r0 (ou r0:r1 pour 64 bits). Numéros : ion/src/device/shared/drivers/svcall.h
#include "eadk_lite.h"

#define KIWI_SVC(name, ret, args, num) \
  extern "C" __attribute__((naked, noinline, used)) ret name args { asm volatile("svc " #num "\n\tbx lr"); }

// Les fonctions eadk_* (affichage, événements, temps…) ne sont PAS définies ici : comme
// dans les applis .nwa qui s'installent sur my.numworks.com, elles restent « non
// définies » et c'est l'eadk.o ajouté par le site à l'installation qui les fournit.
// Seul l'appel système « câble branché » (52), absent de l'EADK, est écrit ici.
KIWI_SVC(kiwi_svc_usb_is_plugged, bool, (), 52)

// ---- Fonctions mémoire minimales (le compilateur peut les appeler) ----
extern "C" {
__attribute__((used)) void* memcpy(void* d, const void* s, size_t n) {
  uint8_t* dd = (uint8_t*)d;
  const uint8_t* ss = (const uint8_t*)s;
  while (n--) *dd++ = *ss++;
  return d;
}
__attribute__((used)) void* memmove(void* d, const void* s, size_t n) {
  uint8_t* dd = (uint8_t*)d;
  const uint8_t* ss = (const uint8_t*)s;
  if (dd < ss) while (n--) *dd++ = *ss++;
  else { dd += n; ss += n; while (n--) *--dd = *--ss; }
  return d;
}
__attribute__((used)) void* memset(void* d, int c, size_t n) {
  uint8_t* dd = (uint8_t*)d;
  while (n--) *dd++ = (uint8_t)c;
  return d;
}
__attribute__((used)) int memcmp(const void* a, const void* b, size_t n) {
  const uint8_t *x = (const uint8_t*)a, *y = (const uint8_t*)b;
  for (; n; n--, x++, y++) if (*x != *y) return *x - *y;
  return 0;
}
// Variantes ARM EABI que clang/gcc appellent pour copier ou effacer des structures
// (normalement fournies par libgcc/newlib ; attention à l'ordre des arguments de memset)
__attribute__((used)) void __aeabi_memcpy(void* d, const void* s, size_t n) { memcpy(d, s, n); }
__attribute__((used)) void __aeabi_memcpy4(void* d, const void* s, size_t n) { memcpy(d, s, n); }
__attribute__((used)) void __aeabi_memcpy8(void* d, const void* s, size_t n) { memcpy(d, s, n); }
__attribute__((used)) void __aeabi_memmove(void* d, const void* s, size_t n) { memmove(d, s, n); }
__attribute__((used)) void __aeabi_memmove4(void* d, const void* s, size_t n) { memmove(d, s, n); }
__attribute__((used)) void __aeabi_memmove8(void* d, const void* s, size_t n) { memmove(d, s, n); }
__attribute__((used)) void __aeabi_memset(void* d, size_t n, int c) { memset(d, c, n); }
__attribute__((used)) void __aeabi_memset4(void* d, size_t n, int c) { memset(d, c, n); }
__attribute__((used)) void __aeabi_memset8(void* d, size_t n, int c) { memset(d, c, n); }
__attribute__((used)) void __aeabi_memclr(void* d, size_t n) { memset(d, 0, n); }
__attribute__((used)) void __aeabi_memclr4(void* d, size_t n) { memset(d, 0, n); }
__attribute__((used)) void __aeabi_memclr8(void* d, size_t n) { memset(d, 0, n); }
// appelée si une fonction virtuelle pure est invoquée (ne doit pas arriver)
__attribute__((used)) void __cxa_pure_virtual() { for (;;) {} }
}

// ---- Démarrage ----
// Pas de _start ici : celui de l'eadk.o du site initialise la mémoire puis appelle main().

// Informations lues par Epsilon (voir eadk/src/linker.ld)
extern "C" {
__attribute__((section(".rodata.eadk_api_level"), used)) const uint32_t eadk_api_level = 0;
}
