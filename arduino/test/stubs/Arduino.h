// Minimaalsed Arduino API kujud, et sketchi saaks arvutis süntaksi jaoks kompileerida.
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstring>
#define INPUT_PULLUP 2
#define LOW 0
#define HIGH 1
#define F(s) (s)
inline uint32_t millis() { return 0; }
inline void delay(unsigned long) {}
inline void pinMode(uint8_t, uint8_t) {}
inline int digitalRead(uint8_t) { return HIGH; }
struct SerialStub {
  void begin(unsigned long) {}
  void println(const char *) {}
};
inline SerialStub Serial;
