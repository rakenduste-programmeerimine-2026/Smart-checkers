#pragma once
#include "Wire.h"
struct Adafruit_MCP23X17 {
  bool begin_I2C(uint8_t, TwoWire *) { return true; }
  void pinMode(uint8_t, uint8_t) {}
  uint16_t readGPIOAB() { return 0xFFFF; }
};
