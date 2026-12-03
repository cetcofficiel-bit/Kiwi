# Applis Kiwi pour NumWorks (fichiers .nwa à installer sur my.numworks.com/apps)
#
#   make                      kiwi.nwa + usb-test.nwa pour N0120 (clang)
#   make MODEL=n0110          même chose pour N0110 / N0115
#   make TOOLCHAIN=gcc        avec arm-none-eabi-gcc à la place de clang
#   make dist                 les deux modèles, copiés dans numworks/dist/
#   make check                vérifie la structure des .nwa produits
#   make host-test sim        tests du protocole et simulateur sur l'ordinateur (g++)
#
# Un .nwa est un fichier ELF « relocatable » : l'édition de liens finale (adresses)
# est faite par le site de NumWorks au moment de l'installation, avec son eadk.o.
# Comme les applis compilées avec gcc : un seul fichier objet par appli, sections
# classiques (.text / .rodata / .bss), sans sections propres à LLVM.

MODEL ?= n0120
TOOLCHAIN ?= clang
BUILD := build/$(MODEL)

ARCH := -mthumb -mcpu=cortex-m7 -mfloat-abi=hard -mfpu=fpv5-sp-d16
COMMON := $(ARCH) -Os -ffreestanding -fno-common \
  -fno-exceptions -fno-unwind-tables -fno-asynchronous-unwind-tables -Wall -Wextra -Wno-unused-parameter
CXXFLAGS := $(COMMON) -std=c++17 -fno-rtti -fno-threadsafe-statics -fno-use-cxa-atexit -fshort-enums
ifeq ($(MODEL),n0110)
CXXFLAGS += -DKIWI_MODEL_N0110
endif

ifeq ($(TOOLCHAIN),gcc)
CXX := arm-none-eabi-g++
OBJCOPY := arm-none-eabi-objcopy
LD := arm-none-eabi-ld
else
CXX := clang++ --target=thumbv7em-none-eabihf -fno-addrsig
OBJCOPY := llvm-objcopy
LD := ld.lld
endif
# sections inutiles pour une appli externe (tables de déroulement, signatures LLVM, commentaires)
STRIP_SECTIONS := --remove-section='.ARM.exidx*' --remove-section='.rel.ARM.exidx*' \
  --remove-section=.llvm_addrsig --remove-section=.comment --remove-section=.note.GNU-stack

SHARED := eadk_glue.cpp protocol.cpp
KIWI_SRC := $(SHARED) main.cpp ui.cpp connect4.cpp generic.cpp usb_transport.cpp
TEST_SRC := $(SHARED) usb_test_main.cpp usb_transport.cpp
HELLO_SRC := eadk_glue.cpp hello_main.cpp

all: $(BUILD)/kiwi.nwa $(BUILD)/usb-test.nwa $(BUILD)/hello.nwa

$(BUILD):
	mkdir -p $(BUILD)

$(BUILD)/icon_kiwi.cpp: tools/make_icon.py | $(BUILD)
	python3 tools/make_icon.py kiwi $@ "Kiwi"
$(BUILD)/icon_usbtest.cpp: tools/make_icon.py | $(BUILD)
	python3 tools/make_icon.py usb-test $@ "USB Lab"
$(BUILD)/icon_hello.cpp: tools/make_icon.py | $(BUILD)
	python3 tools/make_icon.py kiwi $@ "Kiwi Hello"

# « unity build » : tous les fichiers de l'appli dans une seule unité de compilation
$(BUILD)/kiwi_all.cpp: $(KIWI_SRC) $(BUILD)/icon_kiwi.cpp | $(BUILD)
	printf '%s\n' $(foreach f,$(KIWI_SRC) $(BUILD)/icon_kiwi.cpp,'#include "$(abspath $(f))"') > $@
$(BUILD)/usbtest_all.cpp: $(TEST_SRC) $(BUILD)/icon_usbtest.cpp | $(BUILD)
	printf '%s\n' $(foreach f,$(TEST_SRC) $(BUILD)/icon_usbtest.cpp,'#include "$(abspath $(f))"') > $@

$(BUILD)/hello_all.cpp: $(HELLO_SRC) $(BUILD)/icon_hello.cpp | $(BUILD)
	printf '%s\n' $(foreach f,$(HELLO_SRC) $(BUILD)/icon_hello.cpp,'#include "$(abspath $(f))"') > $@

$(BUILD)/%.o: $(BUILD)/%_all.cpp *.h
	$(CXX) $(CXXFLAGS) -I. -c $< -o $@

# objcopy retire les sections LLVM ; « ld -r » réécrit le fichier comme le fait
# l'appli d'exemple Rust de NumWorks (rust-lld --relocatable), connue pour s'installer
$(BUILD)/%.nwa: $(BUILD)/%.clean.o
	$(LD) -r $< -o $@
	python3 tools/set_eflags.py $@
$(BUILD)/%.clean.o: $(BUILD)/%.o
	$(OBJCOPY) $(STRIP_SECTIONS) $< $@
$(BUILD)/usb-test.nwa: $(BUILD)/usbtest.clean.o
	$(LD) -r $< -o $@
	python3 tools/set_eflags.py $@

check: all
	python3 tools/check_nwa.py $(BUILD)/kiwi.nwa $(BUILD)/usb-test.nwa $(BUILD)/hello.nwa

dist:
	$(MAKE) MODEL=n0120 all
	$(MAKE) MODEL=n0110 all
	mkdir -p ../dist/n0120 ../dist/n0110
	cp build/n0120/kiwi.nwa build/n0120/usb-test.nwa build/n0120/hello.nwa ../dist/n0120/
	cp build/n0110/kiwi.nwa build/n0110/usb-test.nwa build/n0110/hello.nwa ../dist/n0110/

host-test: build/host_test
build/host_test: protocol.cpp protocol.h tests/host_test.cpp
	mkdir -p build
	g++ -std=c++17 -Wall -Wextra -O1 -fsanitize=address,undefined -o $@ tests/host_test.cpp protocol.cpp

# Simulateur sur l'ordinateur (tests automatiques de l'interface et du protocole)
sim: build/kiwi-sim
build/kiwi-sim: main.cpp ui.cpp connect4.cpp generic.cpp protocol.cpp sim/host_sim.cpp sim/sim_font.h *.h
	mkdir -p build
	g++ -std=c++17 -O1 -g -Wall -Wno-unused-parameter -fsanitize=address,undefined -o $@ main.cpp ui.cpp connect4.cpp generic.cpp protocol.cpp sim/host_sim.cpp

clean:
	rm -rf build

.PHONY: all check dist host-test sim clean

.PRECIOUS: $(BUILD)/%.o $(BUILD)/%.clean.o $(BUILD)/%_all.cpp
