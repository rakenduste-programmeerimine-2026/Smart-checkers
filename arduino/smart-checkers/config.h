/*
 * Laua riistvara ja ajastus. Vaata riistvara ühendusi arduino/README.md-st.
 * WiFi, serveri aadress ja võti on failis secrets.h (seda gitti ei panda).
 */
#pragma once

// Reed-lülitid: 2 × MCP23017 I2C kaudu (SDA/SCL), madal tase = nupp ruudul.
#define MCP1_ADDRESS 0x20  // read 1–4 (ruudud 0–15)
#define MCP2_ADDRESS 0x21  // read 5–8 (ruudud 16–31)

// LED-riba: üks 160 LED-iga WS2812 riba, DIN 330 Ω takisti kaudu.
#define LED_PIN 6
#define LED_BRIGHTNESS 80  // 0–255; piirab voolu (160 LED-i täisvalgel on üle 9 A)

// LCD 16 × 2 I2C adapteriga. Kui ekraan jääb tühjaks, proovi 0x3F.
#define LCD_ADDRESS 0x27

// Kaane nupud maasse (INPUT_PULLUP).
#define BUTTON1_PIN 2  // B1: vihje / järgmine valik
#define BUTTON2_PIN 3  // B2: tagasivõtt / vali
#define BUTTON3_PIN 4  // B3: menüü

// Ajastus (ms).
#define POLL_INTERVAL_MS 200     // serveri päring ~5 korda sekundis
#define HTTP_TIMEOUT_MS 1500     // ühe päringu aeg
#define LED_FRAME_MS 20          // LED-animatsioon 50 kaadrit sekundis
#define OFFLINE_AFTER_FAILS 5    // nii mitu järjestikust viga, siis "Server ei vasta"
#define WIFI_RETRY_MS 10000      // WiFi uuesti ühendamise vahe
