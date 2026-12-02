#!/bin/sh
# Refait localement l'édition de liens que le site de NumWorks effectue à l'installation
# d'un .nwa (mêmes options que nwlink : --gc-sections --allow-multiple-definition eadk.o app.nwa).
# Nécessite clang + ld.lld et une copie du dépôt numworks/epsilon.
#   tools/simulate_install.sh /chemin/vers/epsilon build/n0120/kiwi.nwa [...]
set -e
EPS="$1"; shift
OUT=build/install-sim
mkdir -p "$OUT/inc"
printf 'extern int errno;\n#define ENOMEM 12\n' > "$OUT/inc/errno.h"
F="--target=thumbv7em-none-eabihf -mthumb -mcpu=cortex-m7 -mfloat-abi=hard -mfpu=fpv5-sp-d16 -Os -ffreestanding -ffunction-sections -fdata-sections -DPLATFORM_DEVICE=1 -w -I$OUT/inc -I$EPS/shared -I$EPS/shared/ion/src/device -I$EPS/epsilon/eadk/include"
clang $F -c "$EPS/epsilon/eadk/src/platform.c" -o "$OUT/platform.o"
clang++ $F -fno-exceptions -fno-rtti -c "$EPS/epsilon/eadk/src/svc.cpp" -o "$OUT/svc.o"
clang++ $F -fno-exceptions -fno-rtti -c "$EPS/epsilon/eadk/src/trampoline.cpp" -o "$OUT/trampoline.o"
ld.lld -r "$OUT/platform.o" "$OUT/svc.o" "$OUT/trampoline.o" -o "$OUT/eadk.o"
# adresses par défaut de nwlink (N0110) ; l'installateur utilise celles de la calculatrice
sed -e 's/{{ flashStart }}/0x90000000/; s/{{ flashLength }}/0x800000/; s/{{ ramStart }}/0x20000000/; s/{{ ramLength }}/0x40000/; s/{{ trampolineStart }}/0x90010030/' \
  "$EPS/epsilon/eadk/src/linker.ld" > "$OUT/linker.ld"
for app in "$@"; do
  ld.lld --script "$OUT/linker.ld" --gc-sections --allow-multiple-definition "$OUT/eadk.o" "$app" --output "$OUT/$(basename "$app" .nwa).elf"
  echo "$app : édition de liens d'installation OK"
done
