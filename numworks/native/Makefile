# Applis Kiwi pour NumWorks (fichiers .nwa à installer sur my.numworks.com/apps)
#
#   make                      kiwi.nwa + usb-test.nwa pour N0120 (clang + lld)
#   make MODEL=n0110          même chose pour N0110 / N0115
#   make TOOLCHAIN=gcc        avec arm-none-eabi-gcc à la place de clang
#   make host-test            tests du protocole sur l'ordinateur (g++)
#   make check                vérifie la structure des .nwa produits
#
# Un .nwa est un fichier ELF « relocatable » : l'édition de liens finale (adresses)
# est faite par le site de NumWorks au moment de l'installation.

MODEL ?= n0120
TOOLCHAIN ?= clang
BUILD := build/$(MODEL)

ARCH := -mthumb -mcpu=cortex-m7 -mfloat-abi=hard -mfpu=fpv5-sp-d16
COMMON := $(ARCH) -Os -ffreestanding -fno-common -ffunction-sections -fdata-sections \
  -fno-exceptions -fno-unwind-tables -fno-asynchronous-unwind-tables -Wall -Wextra -Wno-unused-parameter
CXXFLAGS := $(COMMON) -std=c++17 -fno-rtti -fno-threadsafe-statics -fno-use-cxa-atexit
ifeq ($(MODEL),n0110)
CXXFLAGS += -DKIWI_MODEL_N0110
endif

ifeq ($(TOOLCHAIN),gcc)
CXX := arm-none-eabi-g++
LD := arm-none-eabi-ld
else
CXX := clang++ --target=thumbv7em-none-eabihf
LD := ld.lld
endif

SHARED := eadk_glue.cpp protocol.cpp usb_transport.cpp
KIWI_SRC := $(SHARED) main.cpp ui.cpp connect4.cpp $(BUILD)/icon_kiwi.cpp
TEST_SRC := $(SHARED) usb_test_main.cpp $(BUILD)/icon_usbtest.cpp

obj = $(patsubst %.cpp,$(BUILD)/obj/%.o,$(notdir $(1)))

all: $(BUILD)/kiwi.nwa $(BUILD)/usb-test.nwa

$(BUILD)/icon_kiwi.cpp: tools/make_icon.py | $(BUILD)
	python3 tools/make_icon.py kiwi $@ "Kiwi"
$(BUILD)/icon_usbtest.cpp: tools/make_icon.py | $(BUILD)
	python3 tools/make_icon.py usb-test $@ "USB Lab"

$(BUILD)/obj/%.o: %.cpp *.h | $(BUILD)
	$(CXX) $(CXXFLAGS) -c $< -o $@
$(BUILD)/obj/%.o: $(BUILD)/%.cpp | $(BUILD)
	$(CXX) $(CXXFLAGS) -c $< -o $@

$(BUILD)/kiwi.nwa: $(call obj,$(KIWI_SRC))
	$(LD) -r $^ -o $@
$(BUILD)/usb-test.nwa: $(call obj,$(TEST_SRC))
	$(LD) -r $^ -o $@

$(BUILD):
	mkdir -p $(BUILD)/obj

check: all
	python3 tools/check_nwa.py $(BUILD)/kiwi.nwa $(BUILD)/usb-test.nwa

host-test: build/host_test
build/host_test: protocol.cpp protocol.h tests/host_test.cpp
	mkdir -p build
	g++ -std=c++17 -Wall -Wextra -O1 -fsanitize=address,undefined -o $@ tests/host_test.cpp protocol.cpp

clean:
	rm -rf build

.PHONY: all check host-test clean

# Simulateur sur l'ordinateur (tests automatiques de l'interface et du protocole)
sim: build/kiwi-sim
build/kiwi-sim: main.cpp ui.cpp connect4.cpp protocol.cpp sim/host_sim.cpp sim/sim_font.h *.h
	mkdir -p build
	g++ -std=c++17 -O1 -g -Wall -Wno-unused-parameter -fsanitize=address,undefined -o $@ main.cpp ui.cpp connect4.cpp protocol.cpp sim/host_sim.cpp
.PHONY: sim

# Copie les .nwa des deux modèles dans numworks/dist (téléchargés depuis numworks.html)
dist:
	$(MAKE) MODEL=n0120 all
	$(MAKE) MODEL=n0110 all
	mkdir -p ../dist/n0120 ../dist/n0110
	cp build/n0120/kiwi.nwa build/n0120/usb-test.nwa ../dist/n0120/
	cp build/n0110/kiwi.nwa build/n0110/usb-test.nwa ../dist/n0110/
.PHONY: dist
