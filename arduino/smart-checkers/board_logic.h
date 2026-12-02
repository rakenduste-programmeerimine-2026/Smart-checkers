/*
 * Laua loogika, mis ei sõltu riistvarast: andurite mask, nuppude värinavastane
 * filter, päringu keha, serveri vastuse lugemine ja LED-riba kaadri arvutamine.
 *
 * Sama faili kasutab sketch Arduinos ja test arvutis (arduino/test), nii et
 * siin pole Arduino-spetsiifilisi funktsioone. Vajab ArduinoJson 7.
 */
#pragma once

#include <ArduinoJson.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

namespace board {

const uint16_t LED_COUNT = 160;
const uint8_t LCD_COLUMNS = 16;
const uint8_t MAX_LED_COMMANDS = 40;
const uint8_t MAX_BUTTON_EVENTS = 10;
const float TWO_PI_F = 6.2831853f;

/** 32 tumeda ruudu LED-id (server saadab need ka ise, siin efektide jaoks). */
inline uint16_t ledForSquare(uint8_t sq) {
  uint8_t rank = sq / 4;
  uint8_t k = sq % 4;
  return 21 * rank + 4 * (rank % 2 == 0 ? k : 3 - k);
}

/**
 * Hõivatusmask kahe MCP23017 lugemisest (readGPIOAB: port A madalad 8 bitti,
 * port B kõrged). Reed-lüliti tõmbab sisendi maasse, kui nupp on peal, seega
 * madal tase = nupp ja bitid pööratakse ümber. #1 (0x20) annab ruudud 0–15,
 * #2 (0x21) ruudud 16–31.
 */
inline uint32_t maskFromPorts(uint16_t mcp1, uint16_t mcp2) {
  return ~(((uint32_t)mcp2 << 16) | mcp1);
}

/**
 * Päringu keha: {"mask":"0x0000ffff","buttons":[1,2]}. Kui andureid ei saanud
 * lugeda (hasMask false), jääb mask välja ja server kasutab eelmist. Tagastab
 * pikkuse või 0, kui ei mahu.
 */
inline size_t buildStateBody(char *out, size_t size, bool hasMask, uint32_t mask, const uint8_t *buttons, uint8_t count) {
  int n = hasMask ? snprintf(out, size, "{\"mask\":\"0x%08lx\",\"buttons\":[", (unsigned long)mask)
                  : snprintf(out, size, "{\"buttons\":[");
  if (n < 0 || (size_t)n >= size) return 0;
  size_t len = (size_t)n;
  for (uint8_t i = 0; i < count; i++) {
    n = snprintf(out + len, size - len, i == 0 ? "%u" : ",%u", (unsigned)buttons[i]);
    if (n < 0 || (size_t)n >= size - len) return 0;
    len += (size_t)n;
  }
  n = snprintf(out + len, size - len, "]}");
  if (n < 0 || (size_t)n >= size - len) return 0;
  return len + (size_t)n;
}

/**
 * Nupu värinavastane filter. Sisend on "vajutatud" (INPUT_PULLUP korral LOW).
 * Tagastab true üks kord, kui nupp on stabiilselt alla vajutatud.
 */
class Debouncer {
 public:
  explicit Debouncer(uint16_t settleMs = 30) : settleMs_(settleMs) {}

  bool update(bool pressed, uint32_t nowMs) {
    if (pressed != raw_) {
      raw_ = pressed;
      changedAt_ = nowMs;
    }
    if (raw_ != stable_ && nowMs - changedAt_ >= settleMs_) {
      stable_ = raw_;
      return stable_;
    }
    return false;
  }

 private:
  uint16_t settleMs_;
  bool raw_ = false;
  bool stable_ = false;
  uint32_t changedAt_ = 0;
};

/** Vajutuste järjekord kuni järgmise eduka päringuni. */
class ButtonQueue {
 public:
  void push(uint8_t button) {
    if (count_ < MAX_BUTTON_EVENTS) items_[count_++] = button;
  }
  const uint8_t *items() const { return items_; }
  uint8_t count() const { return count_; }
  /** Eemaldab esimesed n (need, mis said serverile saadetud). */
  void consume(uint8_t n) {
    if (n >= count_) {
      count_ = 0;
      return;
    }
    memmove(items_, items_ + n, count_ - n);
    count_ -= n;
  }

 private:
  uint8_t items_[MAX_BUTTON_EVENTS] = {};
  uint8_t count_ = 0;
};

enum LedMode : uint8_t { MODE_SOLID, MODE_BLINK, MODE_PULSE };
enum Effect : uint8_t { EFFECT_NONE, EFFECT_IDLE, EFFECT_WIN_WHITE, EFFECT_WIN_BLACK, EFFECT_DRAW };

struct LedCommand {
  uint16_t led;
  uint32_t color;  // 0xRRGGBB
  LedMode mode;
};

struct Display {
  char lcd[2][LCD_COLUMNS + 1];
  LedCommand leds[MAX_LED_COMMANDS];
  uint8_t ledCount;
  Effect effect;
  char seq[16];
};

inline uint32_t parseColor(const char *hex) {
  if (!hex || strlen(hex) != 6) return 0;
  uint32_t value = 0;
  for (int i = 0; i < 6; i++) {
    char c = hex[i];
    uint8_t d;
    if (c >= '0' && c <= '9') d = c - '0';
    else if (c >= 'a' && c <= 'f') d = c - 'a' + 10;
    else if (c >= 'A' && c <= 'F') d = c - 'A' + 10;
    else return 0;
    value = (value << 4) | d;
  }
  return value;
}

inline LedMode parseMode(const char *mode) {
  if (mode && strcmp(mode, "blink") == 0) return MODE_BLINK;
  if (mode && strcmp(mode, "pulse") == 0) return MODE_PULSE;
  return MODE_SOLID;
}

inline Effect parseEffect(const char *effect) {
  if (!effect) return EFFECT_NONE;
  if (strcmp(effect, "idle") == 0) return EFFECT_IDLE;
  if (strcmp(effect, "win-white") == 0) return EFFECT_WIN_WHITE;
  if (strcmp(effect, "win-black") == 0) return EFFECT_WIN_BLACK;
  if (strcmp(effect, "draw") == 0) return EFFECT_DRAW;
  return EFFECT_NONE;
}

/** Kirjutab LCD rea: ainult ASCII, täpselt 16 märki (server teeb sama, see on varu). */
inline void setLcdLine(char *out, const char *text) {
  uint8_t i = 0;
  for (; text && text[i] && i < LCD_COLUMNS; i++) {
    char c = text[i];
    out[i] = (c >= 0x20 && c <= 0x7e) ? c : '?';
  }
  for (; i < LCD_COLUMNS; i++) out[i] = ' ';
  out[LCD_COLUMNS] = '\0';
}

/** Loeb serveri vastuse { lcd, leds, effect, seq }. Vigase vastuse korral false ja `out` ei muutu. */
inline bool parseDisplay(const char *json, size_t length, Display &out) {
  JsonDocument doc;
  if (deserializeJson(doc, json, length)) return false;
  JsonArrayConst lcd = doc["lcd"].as<JsonArrayConst>();
  if (lcd.isNull() || lcd.size() != 2) return false;
  const char *seq = doc["seq"] | "";
  if (strlen(seq) == 0 || strlen(seq) >= sizeof(out.seq)) return false;

  Display d;
  setLcdLine(d.lcd[0], lcd[0] | "");
  setLcdLine(d.lcd[1], lcd[1] | "");
  d.ledCount = 0;
  for (JsonObjectConst cmd : doc["leds"].as<JsonArrayConst>()) {
    int led = cmd["led"] | -1;
    if (led < 0 || led >= LED_COUNT || d.ledCount >= MAX_LED_COMMANDS) continue;
    d.leds[d.ledCount++] = {(uint16_t)led, parseColor(cmd["color"] | ""), parseMode(cmd["mode"] | "solid")};
  }
  d.effect = parseEffect(doc["effect"] | "none");
  strncpy(d.seq, seq, sizeof(d.seq));
  d.seq[sizeof(d.seq) - 1] = '\0';
  out = d;
  return true;
}

/**
 * Terve HTTP päring laua olekuga. `token` võib olla tühi. Tagastab pikkuse
 * või 0, kui ei mahu puhvrisse.
 */
inline size_t buildHttpRequest(char *out, size_t size, const char *host, const char *boardId, const char *token,
                               const char *body, size_t bodyLength) {
  int n = snprintf(out, size,
                   "POST /api/board/%s/state HTTP/1.1\r\n"
                   "Host: %s\r\n"
                   "%s%s%s"
                   "Content-Type: application/json\r\n"
                   "Connection: close\r\n"
                   "Content-Length: %u\r\n\r\n",
                   boardId, host, token[0] ? "Authorization: Bearer " : "", token, token[0] ? "\r\n" : "",
                   (unsigned)bodyLength);
  if (n < 0 || (size_t)n + bodyLength >= size) return 0;
  memcpy(out + n, body, bodyLength);
  out[n + bodyLength] = '\0';
  return (size_t)n + bodyLength;
}

/**
 * HTTP vastusest staatus ja keha algus. Tagastab keha viida või nullptr, kui
 * vastus on vigane. `status` saab koodi (näiteks 200).
 */
inline const char *splitHttpResponse(const char *response, size_t length, int &status) {
  status = 0;
  if (length < 12 || strncmp(response, "HTTP/1.", 7) != 0) return nullptr;
  status = atoi(response + 9);
  for (size_t i = 0; i + 3 < length; i++) {
    if (response[i] == '\r' && response[i + 1] == '\n' && response[i + 2] == '\r' && response[i + 3] == '\n') {
      return response + i + 4;
    }
  }
  return nullptr;
}

inline uint32_t scaleColor(uint32_t color, float k) {
  if (k <= 0) return 0;
  if (k >= 1) return color;
  uint8_t r = (uint8_t)(((color >> 16) & 0xff) * k);
  uint8_t g = (uint8_t)(((color >> 8) & 0xff) * k);
  uint8_t b = (uint8_t)((color & 0xff) * k);
  return ((uint32_t)r << 16) | ((uint32_t)g << 8) | b;
}

/** Ühe LED-käsu värv ajahetkel: blink 400 ms sees / 400 ms väljas, pulse 1,6 s hingamine. */
inline uint32_t commandColor(const LedCommand &cmd, uint32_t ms) {
  switch (cmd.mode) {
    case MODE_BLINK:
      return (ms % 800) < 400 ? cmd.color : 0;
    case MODE_PULSE: {
      float phase = (ms % 1600) / 1600.0f;
      float k = 0.15f + 0.85f * (0.5f - 0.5f * cosf(phase * TWO_PI_F));
      return scaleColor(cmd.color, k);
    }
    default:
      return cmd.color;
  }
}

/** Efekti värv ruudule `sq` (0–31) ajahetkel. */
inline uint32_t effectColor(Effect effect, uint8_t sq, uint32_t ms) {
  switch (effect) {
    case EFFECT_IDLE: {
      // Hingav nõrk soe valgus kõigi tumedate ruutude all.
      float phase = (ms % 4000) / 4000.0f;
      return scaleColor(0xFFB060, 0.04f + 0.12f * (0.5f - 0.5f * cosf(phase * TWO_PI_F)));
    }
    case EFFECT_WIN_WHITE:
    case EFFECT_WIN_BLACK: {
      // Laine, mis jookseb ridade kaupa üles: valge võit valge, musta võit kuldne.
      uint32_t color = effect == EFFECT_WIN_WHITE ? 0xFFFFFF : 0xFFA000;
      uint8_t rank = sq / 4;
      uint8_t head = (ms / 120) % 12;
      int distance = (int)head - (int)rank;
      if (distance < 0 || distance > 3) return 0;
      return scaleColor(color, 1.0f - distance * 0.3f);
    }
    case EFFECT_DRAW: {
      // Male muster vaheldub sinise ja valge vahel.
      bool phase = (ms / 700) % 2;
      return ((sq + sq / 4) % 2 == phase) ? scaleColor(0x2060FF, 0.6f) : scaleColor(0xFFFFFF, 0.25f);
    }
    default:
      return 0;
  }
}

/** Kogu riba kaader: efekt taustaks, serveri käsud peale. */
inline void renderFrame(const Display &d, uint32_t ms, uint32_t *frame) {
  for (uint16_t i = 0; i < LED_COUNT; i++) frame[i] = 0;
  if (d.effect != EFFECT_NONE) {
    for (uint8_t sq = 0; sq < 32; sq++) frame[ledForSquare(sq)] = effectColor(d.effect, sq, ms);
  }
  for (uint8_t i = 0; i < d.ledCount; i++) frame[d.leds[i].led] = commandColor(d.leds[i], ms);
}

}  // namespace board
