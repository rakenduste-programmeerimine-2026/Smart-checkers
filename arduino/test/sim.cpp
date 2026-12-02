// Laua simulaator: kasutab sama koodi mis püsivara (board_logic.h) ja räägib päris
// serveriga TCP kaudu täpselt nagu Arduino. Mängib laual ühe käigu, teeb AI käigu
// LED-ide järgi järele ja kontrollib LCD teksti.
//
//   g++ -std=c++17 -I../smart-checkers -I<ArduinoJson> sim.cpp -o build/sim
//   ./build/sim 127.0.0.1 3000 <BOARD_TOKEN> laud1
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>

#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <thread>

#include "board_logic.h"

using namespace board;

static const char *host;
static int port;
static const char *token;
static const char *boardId;
static char response[6144];

static void fail(const std::string &msg) {
  std::fprintf(stderr, "FAIL %s\n", msg.c_str());
  std::exit(1);
}

static int post(uint32_t mask, std::initializer_list<uint8_t> pressed, Display &d, const char *useToken = nullptr) {
  ButtonQueue q;
  for (uint8_t b : pressed) q.push(b);
  char body[96];
  size_t bodyLength = buildStateBody(body, sizeof(body), true, mask, q.items(), q.count());
  char request[384];
  size_t requestLength =
      buildHttpRequest(request, sizeof(request), host, boardId, useToken ? useToken : token, body, bodyLength);

  int fd = socket(AF_INET, SOCK_STREAM, 0);
  sockaddr_in addr = {};
  addr.sin_family = AF_INET;
  addr.sin_port = htons(port);
  inet_pton(AF_INET, host, &addr.sin_addr);
  if (connect(fd, (sockaddr *)&addr, sizeof(addr)) != 0) fail("connect");
  if (write(fd, request, requestLength) != (ssize_t)requestLength) fail("write");
  size_t length = 0;
  ssize_t n;
  while ((n = read(fd, response + length, sizeof(response) - 1 - length)) > 0) length += n;
  close(fd);
  response[length] = '\0';

  int status = 0;
  const char *json = splitHttpResponse(response, length, status);
  if (!json) fail("vigane HTTP vastus");
  if (status == 200 && !parseDisplay(json, length - (json - response), d)) fail(std::string("parse: ") + json);
  return status;
}

static int squareOfLed(uint16_t led) {
  for (uint8_t sq = 0; sq < 32; sq++)
    if (ledForSquare(sq) == led) return sq;
  return -1;
}

static void sleepMs(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }

static std::string lcdText(const Display &d) { return std::string(d.lcd[0]) + " | " + d.lcd[1]; }

int main(int argc, char **argv) {
  if (argc < 5) {
    std::fprintf(stderr, "kasutus: sim <host> <port> <token> <boardId>\n");
    return 2;
  }
  host = argv[1];
  port = std::atoi(argv[2]);
  token = argv[3];
  boardId = argv[4];
  Display d = {};
  uint32_t frame[LED_COUNT];

  if (post(0, {}, d, "vale-voti-000000000000") != 401) fail("vale võti peaks andma 401");
  std::printf("OK   vale BOARD_TOKEN -> 401\n");

  uint32_t mask = 0xFFF00FFFu;  // algseis
  if (post(mask, {}, d) != 200) fail("esimene päring");
  std::printf("OK   ootel: %s (effect %d)\n", lcdText(d).c_str(), d.effect);
  renderFrame(d, 1000, frame);

  if (post(mask, {2}, d) != 200) fail("B2");
  std::printf("OK   B2 uus mäng: %s\n", lcdText(d).c_str());
  // Laud ootab, kuni nupud on algseisus paigal.
  for (int i = 0; i < 50 && std::string(d.lcd[0]).rfind("Sea nupud", 0) == 0; i++) {
    sleepMs(100);
    post(mask, {}, d);
  }
  std::printf("OK   mäng algas: %s\n", lcdText(d).c_str());

  // Valge käik c3-d4: c3 = ruut 9, d4 = ruut 13.
  mask = (mask & ~(1u << 9)) | (1u << 13);
  int aiFrom = -1, aiTo = -1;
  for (int i = 0; i < 40 && (aiFrom < 0 || aiTo < 0); i++) {
    post(mask, {}, d);
    aiFrom = aiTo = -1;
    for (uint8_t k = 0; k < d.ledCount; k++) {
      if (d.leds[k].color == 0xFFB000) aiFrom = squareOfLed(d.leds[k].led);
      if (d.leds[k].color == 0x00C040) aiTo = squareOfLed(d.leds[k].led);
    }
    sleepMs(100);
  }
  if (aiFrom < 0 || aiTo < 0) fail("AI käiku LED-idel ei tulnud: " + lcdText(d));
  std::printf("OK   AI käik LED-idel: ruut %d -> %d, LCD: %s\n", aiFrom, aiTo, lcdText(d).c_str());
  renderFrame(d, 0, frame);
  if (frame[ledForSquare(aiFrom)] != 0xFFB000) fail("LED-riba kaader");

  // Tee AI käik laual järele (nagu inimene teeks LED-ide järgi).
  mask = (mask & ~(1u << aiFrom)) | (1u << aiTo);
  bool settled = false;
  for (int i = 0; i < 20 && !settled; i++) {
    post(mask, {}, d);
    settled = d.ledCount == 0 || std::string(d.lcd[0]).find("Sinu kord") != std::string::npos;
    sleepMs(100);
  }
  if (!settled) fail("pärast AI käigu järeletegemist: " + lcdText(d));
  std::printf("OK   AI käik laual tehtud: %s\n", lcdText(d).c_str());

  // B1 = vihje: LED-idele peab tulema helesinine.
  post(mask, {1}, d);
  bool hint = false;
  for (uint8_t k = 0; k < d.ledCount; k++) hint |= d.leds[k].color == 0x00E0FF;
  if (!hint) fail("vihjet ei tulnud: " + lcdText(d));
  std::printf("OK   B1 vihje LED-idel: %s\n", lcdText(d).c_str());

  // B3 = menüü, B3 uuesti sulgeb.
  // Teade "Claude ei vasta" on ajutine; oota selle lõppu.
  for (int i = 0; i < 50 && std::string(d.lcd[0]).rfind("Claude ei vasta", 0) == 0; i++) {
    sleepMs(100);
    post(mask, {}, d);
  }
  std::string before = lcdText(d);
  post(mask, {3}, d);
  if (lcdText(d) == before) fail("B3 ei avanud menüüd: " + before);
  std::printf("OK   B3 menüü: %s\n", lcdText(d).c_str());
  post(mask, {3}, d);
  std::printf("OK   simulaator lõpetas\n");
  return 0;
}
