#!/usr/bin/env python3
"""Police bitmap pour le simulateur (ordinateur) : glyphes de la police PIL par défaut.
Sert uniquement aux captures d'écran des tests, pas à la vraie calculatrice."""
import sys
from PIL import Image, ImageDraw, ImageFont

chars = [chr(c) for c in range(32, 127)] + list('éèêàâçùûôîïÉÈÀÇ…’«»')
font = ImageFont.load_default()
W, H = 7, 13
out = ['// Généré par tools/gen_font.py (simulateur uniquement)', '#pragma once', '#include <stdint.h>',
       'struct SimGlyph { uint32_t code; uint8_t rows[%d]; };' % H, 'static const SimGlyph kSimFont[] = {']
for ch in chars:
    img = Image.new('1', (W, H), 0)
    d = ImageDraw.Draw(img)
    d.text((0, 0), ch, font=font, fill=1)
    rows = []
    for y in range(H):
        bits = 0
        for x in range(W):
            if img.getpixel((x, y)):
                bits |= 1 << x
        rows.append(bits)
    out.append('  {%d, {%s}},' % (ord(ch), ', '.join(str(r) for r in rows)))
out.append('};')
open(sys.argv[1], 'w').write('\n'.join(out) + '\n')
