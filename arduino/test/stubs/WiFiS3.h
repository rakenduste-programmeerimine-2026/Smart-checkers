#pragma once
#include "Arduino.h"
#define WL_CONNECTED 3
#define WL_NO_MODULE 255
struct IPAddress {
  uint8_t b[4] = {192, 168, 1, 20};
  uint8_t operator[](int i) const { return b[i]; }
};
struct WiFiClass {
  int status() { return WL_CONNECTED; }
  int begin(const char *, const char *) { return WL_CONNECTED; }
  IPAddress localIP() { return {}; }
};
inline WiFiClass WiFi;
struct WiFiClient {
  int connect(const char *, uint16_t) { return 1; }
  size_t write(const uint8_t *, size_t n) { return n; }
  int available() { return 0; }
  int read() { return -1; }
  uint8_t connected() { return 0; }
  void stop() {}
};
