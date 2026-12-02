#!/usr/bin/env python3
"""Met e_flags à 0x05000000 (EABI 5), comme les .nwa compilés avec gcc qui s'installent
sur my.numworks.com (gcc indique l'ABI flottante dans .ARM.attributes, pas dans e_flags)."""
import struct, sys
for path in sys.argv[1:]:
    b = bytearray(open(path, 'rb').read())
    assert b[:4] == b'\x7fELF' and b[4] == 1
    struct.pack_into('<I', b, 36, 0x05000000)
    open(path, 'wb').write(b)
