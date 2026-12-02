/*
 * Nutika kabelaua püsivara (Arduino UNO R4 WiFi).
 *
 * Laud loeb 32 reed-lülitit (2 × MCP23017) ja 3 nuppu, saadab need umbes 5 korda
 * sekundis serverile (POST /api/board/<BOARD_ID>/state) ja joonistab vastuse
 * järgi LCD teksti ja LED-riba. Kogu mänguloogika (reeglid, AI, menüü, kell)
 * on serveris; laud on ainult andurid ja ekraan.
 *
 * Teegid (Library Manager): Adafruit MCP23017 Arduino Library, Adafruit NeoPixel,
 * LiquidCrystal I2C (Frank de Brabander), ArduinoJson 7. WiFiS3 tuleb plaadiga.
 */
#include <Adafruit_MCP23X17.h>
#include <Adafruit_NeoPixel.h>
#include <LiquidCrystal_I2C.h>
#include <WiFiS3.h>
#include <Wire.h>

#include "board_logic.h"
#include "config.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Kopeeri secrets.example.h failiks secrets.h ja täida WiFi ja serveri andmed (vt arduino/README.md)"
#endif

using namespace board;

Adafruit_MCP23X17 mcp1;
Adafruit_MCP23X17 mcp2;
Adafruit_NeoPixel strip(LED_COUNT, LED_PIN, NEO_GRB + NEO_KHZ800);
LiquidCrystal_I2C lcd(LCD_ADDRESS, LCD_COLUMNS, 2);

const uint8_t BUTTON_PINS[3] = {BUTTON1_PIN, BUTTON2_PIN, BUTTON3_PIN};
Debouncer debouncers[3];
ButtonQueue buttonQueue;

bool sensorsOk = false;
Display display;
bool haveDisplay = false;
char shownLcd[2][LCD_COLUMNS + 1] = {"", ""};
uint8_t failures = 0;
uint32_t lastPoll = 0;
uint32_t lastFrame = 0;
uint32_t lastWifiTry = 0;
uint32_t frame[LED_COUNT];

const size_t RESPONSE_MAX = 6144;
char response[RESPONSE_MAX];

// ---------- LCD ----------

void showLcd(const char *line1, const char *line2) {
  char lines[2][LCD_COLUMNS + 1];
  setLcdLine(lines[0], line1);
  setLcdLine(lines[1], line2);
  for (uint8_t row = 0; row < 2; row++) {
    if (strcmp(lines[row], shownLcd[row]) == 0) continue;  // väldib virvendust
    lcd.setCursor(0, row);
    lcd.print(lines[row]);
    strcpy(shownLcd[row], lines[row]);
  }
}

// ---------- LED-riba ----------

void showStatusLeds(uint32_t color) {
  // Ühenduse probleem: vasak alumine nurk (a1) vilgub.
  Display status = {};
  status.leds[0] = {ledForSquare(0), color, MODE_BLINK};
  status.ledCount = 1;
  renderFrame(status, millis(), frame);
}

void drawLeds() {
  uint32_t now = millis();
  if (now - lastFrame < LED_FRAME_MS) return;
  lastFrame = now;
  if (WiFi.status() != WL_CONNECTED) {
    showStatusLeds(0x0050FF);  // sinine: WiFi puudub
  } else if (!haveDisplay || failures >= OFFLINE_AFTER_FAILS) {
    showStatusLeds(0xFF0000);  // punane: server ei vasta
  } else {
    renderFrame(display, now, frame);
  }
  for (uint16_t i = 0; i < LED_COUNT; i++) strip.setPixelColor(i, frame[i]);
  strip.show();
}

// ---------- nupud ----------

void pollButtons() {
  uint32_t now = millis();
  for (uint8_t i = 0; i < 3; i++) {
    if (debouncers[i].update(digitalRead(BUTTON_PINS[i]) == LOW, now)) buttonQueue.push(i + 1);
  }
}

/** Ootamise ajal hoiab nupud ja LED-animatsiooni elus. */
void idle() {
  pollButtons();
  drawLeds();
}

// ---------- andurid ----------

bool readMask(uint32_t &mask) {
  if (!sensorsOk) return false;
  mask = maskFromPorts(mcp1.readGPIOAB(), mcp2.readGPIOAB());
  return true;
}

bool setupMcp(Adafruit_MCP23X17 &mcp, uint8_t address) {
  if (!mcp.begin_I2C(address, &Wire)) return false;
  for (uint8_t pin = 0; pin < 16; pin++) mcp.pinMode(pin, INPUT_PULLUP);
  return true;
}

// ---------- WiFi ja HTTP ----------

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  uint32_t now = millis();
  if (lastWifiTry != 0 && now - lastWifiTry < WIFI_RETRY_MS) return;
  lastWifiTry = now;
  showLcd("Uhendan WiFi...", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);  // blokeerib mõne sekundi
  if (WiFi.status() == WL_CONNECTED) {
    char ip[LCD_COLUMNS + 1];
    IPAddress a = WiFi.localIP();
    snprintf(ip, sizeof(ip), "%u.%u.%u.%u", a[0], a[1], a[2], a[3]);
    showLcd("WiFi olemas", ip);
  }
}

/** Saadab oleku serverile ja loeb vastuse puhvrisse. Tagastab vastuse pikkuse või 0. */
size_t postState(const char *body, size_t bodyLength) {
  WiFiClient client;
  if (!client.connect(SERVER_HOST, SERVER_PORT)) return 0;

  char request[384];
  size_t requestLength = buildHttpRequest(request, sizeof(request), SERVER_HOST, BOARD_ID, BOARD_TOKEN, body, bodyLength);
  if (requestLength == 0) {
    client.stop();
    return 0;
  }
  client.write((const uint8_t *)request, requestLength);

  size_t length = 0;
  uint32_t start = millis();
  while (millis() - start < HTTP_TIMEOUT_MS) {
    while (client.available() && length < RESPONSE_MAX - 1) response[length++] = (char)client.read();
    if (!client.connected() && !client.available()) break;
    idle();
  }
  client.stop();
  response[length] = '\0';
  return length;
}

void poll() {
  uint32_t mask = 0;
  bool hasMask = readMask(mask);
  uint8_t sentButtons = buttonQueue.count();
  char body[96];
  size_t bodyLength = buildStateBody(body, sizeof(body), hasMask, mask, buttonQueue.items(), sentButtons);

  size_t length = postState(body, bodyLength);
  int status = 0;
  const char *json = length ? splitHttpResponse(response, length, status) : nullptr;
  if (json && status == 200 && parseDisplay(json, length - (json - response), display)) {
    buttonQueue.consume(sentButtons);
    haveDisplay = true;
    failures = 0;
    if (sensorsOk) {
      showLcd(display.lcd[0], display.lcd[1]);
    } else {
      showLcd(display.lcd[0], "Andurid: viga!");
    }
    return;
  }

  if (failures < 255) failures++;
  if (status == 401 || status == 403) {
    showLcd("Vale BOARD_TOKEN", "vaata secrets.h");
    buttonQueue.consume(sentButtons);
  } else if (status == 429) {
    showLcd("Liiga palju", "paringuid");
  } else if (failures >= OFFLINE_AFTER_FAILS) {
    showLcd("Server ei vasta", SERVER_HOST);
  }
}

// ---------- setup ja loop ----------

void setup() {
  Serial.begin(115200);
  Wire.begin();

  lcd.init();
  lcd.backlight();
  showLcd("Nutikas kabe", "kaivitun...");

  strip.begin();
  strip.setBrightness(LED_BRIGHTNESS);
  strip.clear();
  strip.show();

  for (uint8_t pin : BUTTON_PINS) pinMode(pin, INPUT_PULLUP);

  bool ok1 = setupMcp(mcp1, MCP1_ADDRESS);
  bool ok2 = setupMcp(mcp2, MCP2_ADDRESS);
  sensorsOk = ok1 && ok2;
  if (!sensorsOk) {
    showLcd("MCP23017 viga", !ok1 ? "0x20 ei vasta" : "0x21 ei vasta");
    Serial.println(F("MCP23017 ei vasta: kontrolli SDA/SCL ja aadresse"));
    delay(2000);
  }

  if (WiFi.status() == WL_NO_MODULE) {
    showLcd("WiFi moodul", "puudub");
    while (true) delay(1000);
  }
  ensureWifi();
}

void loop() {
  idle();
  ensureWifi();
  if (WiFi.status() != WL_CONNECTED) return;

  uint32_t now = millis();
  if (now - lastPoll >= POLL_INTERVAL_MS) {
    lastPoll = now;
    poll();
  }
}
