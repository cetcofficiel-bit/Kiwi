#!/usr/bin/env python3
"""Vérifie qu'un fichier .nwa a la forme attendue par le site de NumWorks.

- ELF 32 bits ARM, relogeable (« relocatable »)
- sections .rodata.eadk_api_level (4 octets), .rodata.eadk_app_name, .rodata.eadk_app_icon
- symbole main défini (appelé par le _start d'EADK)
- pas de .data ni de .init_array (l'appli externe n'exécute pas de constructeurs globaux)
- icône : bloc LZ4 qui se décompresse en 55 x 56 pixels RGB565

usage : check_nwa.py fichier.nwa [...]
"""
import struct
import sys


def sections(data):
    if data[:4] != b'\x7fELF' or data[4] != 1 or data[5] != 1:
        raise ValueError('pas un ELF 32 bits petit-boutiste')
    e_type, e_machine = struct.unpack_from('<HH', data, 16)
    if e_type != 1:
        raise ValueError('ELF non relogeable (type %d)' % e_type)
    if e_machine != 40:
        raise ValueError('pas un ELF ARM (machine %d)' % e_machine)
    shoff, = struct.unpack_from('<I', data, 32)
    shentsize, shnum, shstrndx = struct.unpack_from('<HHH', data, 46)
    hdrs = [struct.unpack_from('<IIIIIIIIII', data, shoff + i * shentsize) for i in range(shnum)]
    strtab = hdrs[shstrndx]
    name = lambda off: data[strtab[4] + off:data.index(b'\0', strtab[4] + off)].decode()
    return [dict(name=name(h[0]), type=h[1], offset=h[4], size=h[5], link=h[6], entsize=h[9]) for h in hdrs]


def symbols(data, secs):
    out = {}
    for s in secs:
        if s['type'] != 2:  # SHT_SYMTAB
            continue
        strtab = secs[s['link']]
        for i in range(s['size'] // 16):
            st_name, st_value, st_size, st_info, st_other, st_shndx = struct.unpack_from('<IIIBBH', data, s['offset'] + 16 * i)
            if not st_name:
                continue
            nm = data[strtab['offset'] + st_name:data.index(b'\0', strtab['offset'] + st_name)].decode()
            bind = st_info >> 4
            if bind == 0:
                continue  # symbole local
            prev = out.get(nm)
            defined = st_shndx != 0
            out[nm] = defined or (prev or False)
    return out


def lz4_decompress(src, size):
    out = bytearray()
    i = 0
    while i < len(src):
        token = src[i]; i += 1
        lit = token >> 4
        if lit == 15:
            while True:
                b = src[i]; i += 1; lit += b
                if b != 255:
                    break
        out += src[i:i + lit]; i += lit
        if i >= len(src):
            break
        off = src[i] | (src[i + 1] << 8); i += 2
        ml = token & 15
        if ml == 15:
            while True:
                b = src[i]; i += 1; ml += b
                if b != 255:
                    break
        ml += 4
        for _ in range(ml):
            out.append(out[-off])
    if len(out) != size:
        raise ValueError('icône : %d octets décompressés au lieu de %d' % (len(out), size))
    return out


def check(path):
    data = open(path, 'rb').read()
    secs = sections(data)
    by = {}
    for s in secs:
        by.setdefault(s['name'], []).append(s)
    problems = []
    api = by.get('.rodata.eadk_api_level')
    if not api or api[0]['size'] != 4:
        problems.append('section .rodata.eadk_api_level absente ou pas de 4 octets')
    else:
        lvl, = struct.unpack_from('<I', data, api[0]['offset'])
        if lvl != 0:
            problems.append('niveau d\'API %d (Epsilon attend 0)' % lvl)
    nm = by.get('.rodata.eadk_app_name')
    app_name = ''
    if not nm:
        problems.append('section .rodata.eadk_app_name absente')
    else:
        raw = data[nm[0]['offset']:nm[0]['offset'] + nm[0]['size']]
        if not raw.endswith(b'\0'):
            problems.append('nom de l\'appli non terminé par un zéro')
        app_name = raw.rstrip(b'\0').decode('utf-8', 'replace')
    icon = by.get('.rodata.eadk_app_icon')
    if not icon:
        problems.append('section .rodata.eadk_app_icon absente')
    else:
        try:
            lz4_decompress(data[icon[0]['offset']:icon[0]['offset'] + icon[0]['size']], 55 * 56 * 2)
        except Exception as e:  # noqa
            problems.append('icône illisible : %s' % e)
    for s in secs:
        if (s['name'].startswith('.data') or s['name'].startswith('.init_array')) and s['size']:
            problems.append('section %s non vide (%d octets) : pas de variables globales initialisées' % (s['name'], s['size']))
    syms = symbols(data, secs)
    # comme les applis qui s'installent : pas de _start ni de fonctions eadk_* définies ici
    clash = sorted(n for n, d in syms.items() if d and (n == '_start' or (n.startswith('eadk_') and n not in ('eadk_app_name', 'eadk_app_icon', 'eadk_api_level'))))
    if clash:
        problems.append('symboles déjà fournis par eadk.o à l\'installation : ' + ', '.join(clash))
    if not syms.get('main'):
        problems.append('symbole main absent (il doit être extern "C")')
    # fournis à l'installation par l'eadk.o et le script d'édition de liens du site de NumWorks
    allowed = {'_userland_trampoline_address', '_data_section_start_flash', '_data_section_start_ram', '_data_section_end_ram',
               '_bss_section_start_ram', '_bss_section_end_ram', 'eadk_external_data', 'eadk_external_data_size'}
    allowed |= {n for n in syms if n.startswith('eadk_') or n.startswith('_eadk_')}
    undefined = sorted(n for n, d in syms.items() if not d and n not in allowed)
    if undefined:
        problems.append('symboles non définis : ' + ', '.join(undefined))
    size = sum(s['size'] for s in secs if s['name'].startswith(('.text', '.rodata')))
    status = 'OK' if not problems else 'PROBLÈME'
    print('%s : %s — « %s », %.1f Ko de code et données' % (path, status, app_name, size / 1024))
    for p in problems:
        print('   - ' + p)
    return not problems


if __name__ == '__main__':
    ok = all([check(p) for p in sys.argv[1:]])
    sys.exit(0 if ok else 1)
