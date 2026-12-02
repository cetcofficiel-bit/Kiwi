#!/usr/bin/env python3
"""Génère l'icône d'une appli NumWorks (55 x 56) au format NWI et l'écrit en C++.

NWI = pixels RGB565 (petit-boutiste) compressés en bloc LZ4, comme les images
d'Epsilon (escher/image/inliner.c). On écrit un bloc LZ4 valide qui ne contient
que des littéraux : pas de compression, mais aucun outil externe nécessaire.

usage : make_icon.py kiwi|usb-test sortie.cpp "Nom de l'appli"
"""
import sys

W, H = 55, 56

def rgb565(r, g, b):
    return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)

def draw(kind):
    bg = (0x5C, 0xB8, 0x3F) if kind == 'kiwi' else (0x1E, 0x3A, 0x2F)
    px = [[(255, 255, 255)] * W for _ in range(H)]
    cx, cy = W / 2 - 0.5, H / 2 - 0.5
    for y in range(H):
        for x in range(W):
            dx, dy = x - cx, y - cy
            d2 = dx * dx + dy * dy
            # tuile arrondie
            rx, ry = abs(dx) - 20, abs(dy) - 20
            inside = (rx <= 0 or ry <= 0) or (rx * rx + ry * ry <= 49)
            if abs(dx) > 27 or abs(dy) > 27.5 or not inside:
                continue
            px[y][x] = bg
            if kind == 'kiwi':
                if d2 <= 18 ** 2: px[y][x] = (0x2F, 0x7D, 0x25)       # peau
                if d2 <= 15 ** 2: px[y][x] = (0xA8, 0xE0, 0x63)       # chair
                if d2 <= 6 ** 2: px[y][x] = (0xF4, 0xFB, 0xE8)        # cœur
                # pépins en couronne
                import math
                for k in range(10):
                    a = 2 * math.pi * k / 10
                    sx, sy = cx + 10.5 * math.cos(a), cy + 10.5 * math.sin(a)
                    if (x - sx) ** 2 + (y - sy) ** 2 <= 2.2: px[y][x] = (0x1E, 0x3A, 0x2F)
            else:
                # câble USB stylisé + éclair
                if 22 <= x <= 32 and 8 <= y <= 30: px[y][x] = (255, 255, 255)
                if 25 <= x <= 29 and 30 < y <= 46: px[y][x] = (0x5C, 0xB8, 0x3F)
                if 24 <= x <= 26 and 12 <= y <= 16: px[y][x] = bg
                if 28 <= x <= 30 and 12 <= y <= 16: px[y][x] = bg
    return px

def lz4_literals(data):
    n = len(data)
    out = bytearray()
    if n < 15:
        out.append(n << 4)
    else:
        out.append(0xF0)
        rest = n - 15
        while rest >= 255:
            out.append(255); rest -= 255
        out.append(rest)
    out += data
    return bytes(out)

def main():
    kind, path, name = sys.argv[1], sys.argv[2], sys.argv[3]
    px = draw(kind)
    raw = bytearray()
    for row in px:
        for (r, g, b) in row:
            v = rgb565(r, g, b)
            raw += bytes((v & 0xFF, v >> 8))
    nwi = lz4_literals(bytes(raw))
    with open(path, 'w') as f:
        f.write('// Fichier généré par tools/make_icon.py : icône NWI et nom de l\'appli\n#include <stdint.h>\n')
        f.write('extern "C" {\n')
        f.write('__attribute__((section(".rodata.eadk_app_name"), used)) const char eadk_app_name[] = "%s";\n' % name)
        f.write('__attribute__((section(".rodata.eadk_app_icon"), used)) const uint8_t eadk_app_icon[%d] = {\n' % len(nwi))
        for i in range(0, len(nwi), 24):
            f.write('  ' + ', '.join('0x%02X' % b for b in nwi[i:i + 24]) + ',\n')
        f.write('};\n}\n')
    # aperçu PNG pour vérifier le dessin
    try:
        from PIL import Image
        img = Image.new('RGB', (W, H))
        img.putdata([c for row in px for c in row])
        img.resize((W * 4, H * 4), Image.NEAREST).save(path.replace('.cpp', '.png'))
    except Exception:
        pass

if __name__ == '__main__':
    main()
