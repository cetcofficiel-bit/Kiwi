// hello.nwa : appli minimale pour vérifier que l'installation d'un .nwa compilé
// avec clang fonctionne (affiche un écran vert et attend la touche Retour).
#include "eadk_lite.h"

extern "C" int main(int, char**) {
  eadk_display_push_rect_uniform({0, 0, 320, 240}, 0x5DC7);
  eadk_display_draw_string("Kiwi : installation OK !", {60, 100}, true, 0xFFFF, 0x5DC7);
  eadk_display_draw_string("Retour pour quitter", {90, 140}, false, 0xFFFF, 0x5DC7);
  for (;;) {
    int32_t t = 100;
    eadk_event_t e = eadk_event_get(&t);
    if (e == ev::Back || e == ev::Home) break;
  }
  return 0;
}
