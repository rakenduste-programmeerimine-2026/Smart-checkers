# Laua püsivara (Arduino UNO R4 WiFi)

Laud on andurid ja ekraan: see loeb 32 reed-lülitit ja 3 nuppu, saadab need WiFi kaudu umbes 5 korda sekundis mänguserverile ([`../backend`](../backend)) ja joonistab vastuse järgi LCD teksti ja LED-riba. Reeglid, AI, menüü ja kell on serveris, nii et uued võimalused ei vaja tavaliselt laua koodi muutmist.

## Riistvara ühendused

| Osa | Ühendus |
| --- | --- |
| Reed-lülitid | 2 × MCP23017 I2C kaudu (SDA, SCL): #1 aadress `0x20` (read 1–4), #2 `0x21` (read 5–8). Lüliti teine ots maasse, sisendid `INPUT_PULLUP`. |
| Ruutude järjekord | #1 GPA0–GPA7 = a1, c1, e1, g1, b2, d2, f2, h2; GPB0–GPB7 = a3, c3, e3, g3, b4, d4, f4, h4. #2 sama muster ridadele 5–8. |
| LED-riba | WS2812, 160 LED-i, DIN → D6 läbi 330 Ω takisti. Riba käib ridade kaupa edasi-tagasi: a1 → 0, c1 → 4, h2 → 21, b8 → 159. |
| LCD | 16 × 2, I2C adapter, aadress `0x27` (mõnel adapteril `0x3F`). |
| Nupud | B1 → D2, B2 → D3, B3 → D4, teine ots maasse. |

LED-riba vajab eraldi 5 V toidet (mitte Arduino 5 V viiku). Heledus on piiratud (`LED_BRIGHTNESS` failis `config.h`), aga toiteplokk võiks olla vähemalt 3 A. Ühenda riba ja Arduino maad kokku.

## Paigaldamine

1. Paigalda [Arduino IDE](https://www.arduino.cc/en/software) ja Boards Managerist **Arduino UNO R4 Boards**.
2. Library Managerist teegid:
   - Adafruit MCP23017 Arduino Library
   - Adafruit NeoPixel
   - LiquidCrystal I2C (Frank de Brabander)
   - ArduinoJson (versioon 7)
3. Kopeeri `smart-checkers/secrets.example.h` failiks `smart-checkers/secrets.h` ja täida:
   - `WIFI_SSID`, `WIFI_PASSWORD`: WiFi (2,4 GHz)
   - `SERVER_HOST`, `SERVER_PORT`: arvuti IP kohtvõrgus, kus server jookseb, ja port (vaikimisi 3000)
   - `BOARD_TOKEN`: sama mis serveri `BOARD_TOKEN`
   - `BOARD_ID`: laua nimi, näiteks `laud1`

   `secrets.h` on `.gitignore`-is, nii et paroolid gitti ei lähe.
4. Ava `smart-checkers/smart-checkers.ino`, vali plaat **Arduino UNO R4 WiFi** ja port, vajuta **Upload**.

Käsurealt sama: `arduino-cli compile --fqbn arduino:renesas_uno:unor4wifi smart-checkers` ja `arduino-cli upload -p <port> --fqbn arduino:renesas_uno:unor4wifi smart-checkers`.

## Mida laud näitab

| LCD | Tähendus |
| --- | --- |
| `Uhendan WiFi...` | Ühendab WiFi-ga (proovib iga 10 s uuesti). |
| `WiFi olemas` + IP | WiFi on olemas, ootab serveri vastust. |
| `Server ei vasta` + aadress | 5 päringut järjest ebaõnnestus: kontrolli, et server jookseb ja `SERVER_HOST` on õige (Windowsis luba tulemüüris port 3000). |
| `Vale BOARD_TOKEN` | Server vastas 401/403: võti `secrets.h`-s ei klapi serveriga. |
| `MCP23017 viga` | Andurite plaat ei vasta I2C kaudu: kontrolli SDA/SCL juhtmeid ja aadresse. |
| muu tekst | Serveri teade (mäng, menüü, test). |

Ühenduse probleemi ajal vilgub a1 all olev LED: sinine = WiFi puudub, punane = server ei vasta. Muul ajal joonistab riba serveri käsud (vt `backend/README.md` osa "LED-id"). Efektid joonistab laud ise: ootel hingav soe valgus, valge võit valge laine, musta võit kuldne laine, viik sinivalge male muster.

Andurite kontrolliks vali menüüst "Laua test" ja vaata `GET /api/board/laud1/health`.

## Kuidas see töötab

- Iga 200 ms: loeb mõlemad MCP23017-d (`maskFromPorts`), saadab `POST /api/board/<BOARD_ID>/state` kehaga `{"mask":"0xfff00fff","buttons":[2]}` ja päisega `Authorization: Bearer <BOARD_TOKEN>`.
- Nupud loetakse pidevalt, ka päringu ajal (30 ms värinafilter). Vajutused saadetakse järgmise päringuga ja kustutatakse alles siis, kui server on vastanud, nii et võrgukatkestus vajutust ei kaota.
- Vastus `{ lcd, leds, effect, seq }`: LCD rida kirjutatakse ainult siis, kui see muutus. LED-id joonistatakse 50 kaadrit sekundis (`solid`, `blink` 0,4 s, `pulse` 1,6 s).
- Server loeb käigu tehtuks, kui mask on 300 ms paigal, nii et laud saadab lihtsalt praegust seisu.

## Failid

| Fail | Sisu |
| --- | --- |
| `smart-checkers/smart-checkers.ino` | Riistvara: WiFi, HTTP, MCP23017, LED-riba, LCD, nupud. |
| `smart-checkers/board_logic.h` | Riistvarast sõltumatu loogika: mask, päring, vastuse lugemine, LED-kaader, nupufilter. |
| `smart-checkers/config.h` | Viigud, aadressid ja ajastus. |
| `smart-checkers/secrets.example.h` | WiFi ja serveri seadete näidis. |
| `test/` | Testid arvutis (ilma Arduinota). |

## Testid arvutis

```bash
cd arduino/test
ARDUINOJSON=<kaust, kus on ArduinoJson.h> ./run.sh
```

See kontrollib `board_logic.h` funktsioone (ruutude ja LED-ide kaart, mask, päring, vastuse lugemine, LED-kaader, nupufilter) ja et sketch kompileerub (Arduino teegid on asendatud kaustas `test/stubs/`).

Simulaator räägib päris serveriga täpselt nagu laud: alustab mängu B2-ga, teeb käigu c3–d4, loeb AI käigu LED-idelt, teeb selle järele, küsib vihjet ja avab menüü.

```bash
# backend kaustas: BOARD_TOKEN=... npm run dev
ARDUINOJSON=... ./run.sh sim 127.0.0.1 3000 <BOARD_TOKEN> laud1
```
