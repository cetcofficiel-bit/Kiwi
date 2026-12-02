// Point d'entrée et appels système de l'appli externe, sans dépendre des sources EADK.
// Chaque enveloppe est une fonction "naked" : les arguments sont déjà dans r0-r3
// (convention ARM), l'instruction `svc` les transmet au noyau d'Epsilon, qui renvoie
// le résultat dans r0 (ou r0:r1 pour 64 bits). Numéros : ion/src/device/shared/drivers/svcall.h
#include "eadk_lite.h"

#define KIWI_SVC(name, ret, args, num) \
  extern "C" __attribute__((naked, noinline, used)) ret name args { asm volatile("svc " #num "\n\tbx lr"); }

KIWI_SVC(eadk_backlight_brightness, uint8_t, (), 1)
KIWI_SVC(eadk_display_push_rect, void, (eadk_rect_t, const eadk_color_t*), 19)
KIWI_SVC(eadk_display_push_rect_uniform, void, (eadk_rect_t, eadk_color_t), 20)
KIWI_SVC(eadk_display_wait_for_vblank, bool, (), 21)
KIWI_SVC(eadk_event_get, eadk_event_t, (int32_t*), 23)
KIWI_SVC(eadk_random, uint32_t, (), 45)
KIWI_SVC(eadk_timing_millis, uint64_t, (), 48)
KIWI_SVC(eadk_timing_msleep, void, (uint32_t), 49)
KIWI_SVC(kiwi_svc_usb_is_plugged, bool, (), 52)

// Le dessin de texte passe par un « trampoline » d'Epsilon dont l'adresse est fixée
// à l'installation de l'appli (symbole fourni par le script d'édition de liens).
extern "C" char _userland_trampoline_address;

extern "C" void eadk_display_draw_string(const char* text, eadk_point_t point, bool large_font, eadk_color_t text_color, eadk_color_t background_color) {
  typedef void (*Trampoline)(const char*, eadk_point_t, bool, eadk_color_t, eadk_color_t);
  Trampoline* t = reinterpret_cast<Trampoline*>(&_userland_trampoline_address);
  (*t)(text, point, large_font, text_color, background_color);
}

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
extern "C" {
extern char _data_section_start_flash;
extern char _data_section_start_ram;
extern char _data_section_end_ram;
extern char _bss_section_start_ram;
extern char _bss_section_end_ram;
}

extern "C" int main(int, char**);

// Remarque : à l'installation, le site de NumWorks lie l'appli avec son propre eadk.o
// (option --allow-multiple-definition, eadk.o en premier). Son _start et ses enveloppes
// d'appels système remplacent alors celles-ci, avec le même comportement : _start
// initialise la mémoire puis appelle main(). Celles d'ici servent aux autres outils.
extern "C" __attribute__((used)) void _start() {
  // copie de .data depuis la flash, mise à zéro de .bss (comme platform.c d'EADK)
  char* d = &_data_section_start_ram;
  const char* s = &_data_section_start_flash;
  while (d < &_data_section_end_ram) *d++ = *s++;
  for (char* b = &_bss_section_start_ram; b < &_bss_section_end_ram; b++) *b = 0;
  main(0, nullptr);
}

// Informations lues par Epsilon (voir eadk/src/linker.ld)
extern "C" {
__attribute__((section(".rodata.eadk_api_level"), used)) const uint32_t eadk_api_level = 0;
}
