// Laua loogika testid arvutis: g++ -std=c++17 -I../smart-checkers -I<ArduinoJson> test_logic.cpp
#include <cassert>
#include <cstdio>
#include <cstdlib>
#include <string>

#include "board_logic.h"

using namespace board;

static int checks = 0;
#define CHECK(cond)                                                    \
  do {                                                                 \
    checks++;                                                          \
    if (!(cond)) {                                                     \
      std::fprintf(stderr, "%s:%d: CHECK(%s)\n", __FILE__, __LINE__, #cond); \
      std::exit(1);                                                    \
    }                                                                  \
  } while (0)

static void testLedMap() {
  // Sama kaart mis serveris (elec.json): a1 0, c1 4, e1 8, g1 12, h2 21, f2 25, b8 159.
  CHECK(ledForSquare(0) == 0);
  CHECK(ledForSquare(1) == 4);
  CHECK(ledForSquare(3) == 12);
  CHECK(ledForSquare(7) == 21);
  CHECK(ledForSquare(6) == 25);
  CHECK(ledForSquare(28) == 159);
  bool used[LED_COUNT] = {};
  for (uint8_t sq = 0; sq < 32; sq++) {
    CHECK(ledForSquare(sq) < LED_COUNT);
    CHECK(!used[ledForSquare(sq)]);
    used[ledForSquare(sq)] = true;
  }
}

static void testMask() {
  // Kõik sisendid kõrgel (pull-up): ühtegi nuppu pole.
  CHECK(maskFromPorts(0xFFFF, 0xFFFF) == 0);
  // #1 GPA0 madal = a1 (bitt 0); #2 GPB7 madal = h8 (bitt 31).
  CHECK(maskFromPorts(0xFFFE, 0xFFFF) == 0x00000001u);
  CHECK(maskFromPorts(0xFFFF, 0x7FFF) == 0x80000000u);
  // Algseis: valged ruutudel 0–11, mustad 20–31.
  CHECK(maskFromPorts(0xF000, 0x000F) == 0xFFF00FFFu);
}

static void testBody() {
  char out[96];
  uint8_t buttons[] = {2, 3};
  size_t n = buildStateBody(out, sizeof(out), true, 0xFFF00FFFu, buttons, 2);
  CHECK(std::string(out, n) == "{\"mask\":\"0xfff00fff\",\"buttons\":[2,3]}");
  n = buildStateBody(out, sizeof(out), true, 0, nullptr, 0);
  CHECK(std::string(out, n) == "{\"mask\":\"0x00000000\",\"buttons\":[]}");
  n = buildStateBody(out, sizeof(out), false, 0, buttons, 1);
  CHECK(std::string(out, n) == "{\"buttons\":[2]}");
  char tiny[10];
  CHECK(buildStateBody(tiny, sizeof(tiny), true, 1, nullptr, 0) == 0);
}

static void testRequest() {
  char out[384];
  const char *body = "{\"buttons\":[]}";
  size_t n = buildHttpRequest(out, sizeof(out), "192.168.1.10", "laud1", "secret-token-1234567", body, strlen(body));
  std::string req(out, n);
  CHECK(req.rfind("POST /api/board/laud1/state HTTP/1.1\r\n", 0) == 0);
  CHECK(req.find("Authorization: Bearer secret-token-1234567\r\n") != std::string::npos);
  CHECK(req.find("Content-Length: 14\r\n\r\n{\"buttons\":[]}") != std::string::npos);
  n = buildHttpRequest(out, sizeof(out), "h", "laud1", "", body, strlen(body));
  CHECK(std::string(out, n).find("Authorization") == std::string::npos);
  char tiny[50];
  CHECK(buildHttpRequest(tiny, sizeof(tiny), "h", "laud1", "", body, strlen(body)) == 0);
}

static void testDebounce() {
  Debouncer d(30);
  CHECK(!d.update(true, 0));
  CHECK(!d.update(false, 10));  // värin
  CHECK(!d.update(true, 20));
  CHECK(!d.update(true, 40));
  CHECK(d.update(true, 50));    // 30 ms stabiilne
  CHECK(!d.update(true, 500));  // hoidmine ei korda
  CHECK(!d.update(false, 600));
  CHECK(!d.update(false, 640));
  CHECK(!d.update(true, 700));
  CHECK(d.update(true, 731));

  ButtonQueue q;
  for (int i = 0; i < 12; i++) q.push(1 + i % 3);
  CHECK(q.count() == MAX_BUTTON_EVENTS);
  q.consume(3);
  CHECK(q.count() == 7 && q.items()[0] == 1);
  q.push(2);
  q.consume(100);
  CHECK(q.count() == 0);
}

static void testHttpSplit() {
  const char *ok = "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 2\r\n\r\n{}";
  int status = 0;
  const char *body = splitHttpResponse(ok, strlen(ok), status);
  CHECK(status == 200 && body && std::string(body) == "{}");
  const char *denied = "HTTP/1.1 401 Unauthorized\r\n\r\n{\"code\":\"unauthorized\"}";
  CHECK(splitHttpResponse(denied, strlen(denied), status) && status == 401);
  CHECK(!splitHttpResponse("garbage", 7, status));
  const char *cut = "HTTP/1.1 200 OK\r\ncontent-type";
  CHECK(!splitHttpResponse(cut, strlen(cut), status));
}

static void testParse() {
  const char *json =
      "{\"lcd\":[\"Sinu kord: valge \",\"Valge 12 must 12\"],"
      "\"leds\":[{\"square\":\"c3\",\"led\":46,\"color\":\"FFB000\",\"mode\":\"solid\"},"
      "{\"square\":\"d4\",\"led\":71,\"color\":\"00c040\",\"mode\":\"blink\"},"
      "{\"square\":\"x\",\"led\":999,\"color\":\"FFFFFF\",\"mode\":\"solid\"}],"
      "\"effect\":\"none\",\"seq\":\"1a2b3c4d\"}";
  Display d = {};
  CHECK(parseDisplay(json, strlen(json), d));
  CHECK(std::string(d.lcd[0]) == "Sinu kord: valge");
  CHECK(std::string(d.lcd[1]) == "Valge 12 must 12");
  CHECK(d.ledCount == 2);  // vigane LED jäeti välja
  CHECK(d.leds[0].led == 46 && d.leds[1].led == 71 && d.leds[0].color == 0xFFB000 && d.leds[0].mode == MODE_SOLID);
  CHECK(d.leds[1].color == 0x00C040 && d.leds[1].mode == MODE_BLINK);
  CHECK(d.effect == EFFECT_NONE && std::string(d.seq) == "1a2b3c4d");

  // Vigane vastus ei muuda eelmist ekraani.
  CHECK(!parseDisplay("{\"lcd\":[\"a\"]}", 13, d));
  CHECK(!parseDisplay("not json", 8, d));
  CHECK(!parseDisplay("{\"lcd\":[\"a\",\"b\"]}", 17, d));  // seq puudub
  CHECK(std::string(d.seq) == "1a2b3c4d");

  const char *longLine = "{\"lcd\":[\"12345678901234567890\",\"\\u00e4\"],\"leds\":[],\"effect\":\"idle\",\"seq\":\"x\"}";
  CHECK(parseDisplay(longLine, strlen(longLine), d));
  CHECK(std::string(d.lcd[0]) == "1234567890123456");
  CHECK(d.lcd[1][0] == '?' && strlen(d.lcd[1]) == 16);
  CHECK(d.effect == EFFECT_IDLE && d.ledCount == 0);
  CHECK(parseEffect("win-white") == EFFECT_WIN_WHITE && parseEffect("win-black") == EFFECT_WIN_BLACK);
  CHECK(parseEffect("draw") == EFFECT_DRAW && parseEffect("uus") == EFFECT_NONE);
  CHECK(parseColor("12345") == 0 && parseColor("GG0000") == 0 && parseColor("0000ff") == 0xFF);
}

static void testRender() {
  Display d = {};
  d.leds[0] = {46, 0xFFB000, MODE_SOLID};
  d.leds[1] = {71, 0x00C040, MODE_BLINK};
  d.leds[2] = {0, 0xFF0000, MODE_PULSE};
  d.ledCount = 3;
  d.effect = EFFECT_NONE;
  uint32_t frame[LED_COUNT];
  renderFrame(d, 100, frame);
  CHECK(frame[46] == 0xFFB000);
  CHECK(frame[71] == 0x00C040);  // blink sees
  CHECK(frame[0] != 0 && frame[0] != 0xFF0000);  // pulse vahepeal
  int lit = 0;
  for (uint32_t c : frame) lit += c != 0;
  CHECK(lit == 3);
  renderFrame(d, 500, frame);
  CHECK(frame[71] == 0);  // blink väljas
  CHECK(frame[46] == 0xFFB000);

  // Efektid joonistuvad ainult tumedate ruutude alla, käsud on peal.
  d.effect = EFFECT_DRAW;
  renderFrame(d, 0, frame);
  for (uint16_t i = 0; i < LED_COUNT; i++) {
    bool square = false;
    for (uint8_t sq = 0; sq < 32; sq++) square |= ledForSquare(sq) == i;
    if (!square) CHECK(frame[i] == 0);
  }
  CHECK(frame[46] == 0xFFB000);
  d.ledCount = 0;
  d.effect = EFFECT_IDLE;
  renderFrame(d, 2000, frame);
  CHECK(frame[0] != 0);
  d.effect = EFFECT_WIN_WHITE;
  renderFrame(d, 0, frame);
  CHECK(frame[ledForSquare(0)] == 0xFFFFFF);  // laine algab reast 1
  CHECK(frame[ledForSquare(31)] == 0);
}

int main() {
  testLedMap();
  testMask();
  testBody();
  testRequest();
  testDebounce();
  testHttpSplit();
  testParse();
  testRender();
  std::printf("OK: %d kontrolli\n", checks);
  return 0;
}
