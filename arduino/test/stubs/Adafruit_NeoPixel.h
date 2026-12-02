#pragma once
#include "Arduino.h"
#define NEO_GRB 0x52
#define NEO_KHZ800 0x0000
struct Adafruit_NeoPixel {
  Adafruit_NeoPixel(uint16_t, int16_t, uint16_t) {}
  void begin() {}
  void setBrightness(uint8_t) {}
  void clear() {}
  void show() {}
  void setPixelColor(uint16_t, uint32_t) {}
};
