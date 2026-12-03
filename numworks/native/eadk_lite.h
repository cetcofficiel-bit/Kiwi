// Sous-ensemble de l'API EADK (applications externes NumWorks) utilisé par Kiwi.
// Mêmes numéros d'appels système et même ABI que eadk.h officiel (Epsilon,
// EXTERNAL_APPS_API_LEVEL = 0). Ces fonctions sont fournies par l'eadk.o du site de
// NumWorks à l'installation ; seule kiwi_svc_usb_is_plugged est écrite dans eadk_glue.cpp.
#pragma once
#include <stddef.h>
#include <stdint.h>

extern "C" {

typedef uint16_t eadk_color_t;
typedef struct { uint16_t x, y, width, height; } eadk_rect_t;
typedef struct { uint16_t x, y; } eadk_point_t;
typedef uint16_t eadk_event_t;

void eadk_display_push_rect(eadk_rect_t rect, const eadk_color_t* pixels);
void eadk_display_push_rect_uniform(eadk_rect_t rect, eadk_color_t color);
bool eadk_display_wait_for_vblank();
void eadk_display_draw_string(const char* text, eadk_point_t point, bool large_font, eadk_color_t text_color, eadk_color_t background_color);
eadk_event_t eadk_event_get(int32_t* timeout);
uint64_t eadk_timing_millis();
void eadk_timing_msleep(uint32_t ms);
uint32_t eadk_random();
uint8_t eadk_backlight_brightness();

// Pas dans l'EADK officiel : appel système SVC_USB_IS_PLUGGED (52), utilisé par
// Epsilon lui-même. Non documenté pour les applis externes : à valider (usb-test.nwa).
bool kiwi_svc_usb_is_plugged();
}

// Événements (valeurs de eadk.h)
namespace ev {
constexpr eadk_event_t Left = 0, Up = 1, Down = 2, Right = 3, Ok = 4, Back = 5, Home = 6, OnOff = 8,
                       Backspace = 17, Exe = 52, Toolbox = 16, Zero = 48, One = 42, Two = 43, Three = 44,
                       Four = 36, Five = 37, Six = 38, Seven = 30, Eight = 31, Nine = 32, Dot = 49,
                       Plus = 45, Minus = 46, Exp = 18, Clear = 71, Exclamation = 157;
// Événements spéciaux d'Epsilon (Ion::Events::Special) : 4 pages de 54 touches
constexpr eadk_event_t SpecialOffset = 4 * 54;
constexpr eadk_event_t None = SpecialOffset + 0, Termination = SpecialOffset + 1, TimerFire = SpecialOffset + 2,
                       USBEnumeration = SpecialOffset + 3, USBPlug = SpecialOffset + 4, BatteryCharging = SpecialOffset + 5,
                       Idle = SpecialOffset + 7;
// Lettres majuscules (touche alpha) : eadk_event_upper_a = 180 … z = 207 (avec des trous)
constexpr eadk_event_t UpperA = 180, UpperZ = 207, LowerA = 126, LowerZ = 153;
}  // namespace ev

namespace scr {
constexpr int W = 320, H = 240;
}
