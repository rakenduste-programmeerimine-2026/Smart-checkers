/*
 * Kopeeri see fail nimega secrets.h ja täida oma andmetega.
 * secrets.h on .gitignore-is: paroole ja võtmeid gitti ei panda.
 */
#pragma once

#define WIFI_SSID "minu-wifi"
#define WIFI_PASSWORD "parool"

// Serveri aadress kohtvõrgus (arvuti IP, kus backend jookseb) ja port.
#define SERVER_HOST "192.168.1.10"
#define SERVER_PORT 3000

// Serveri BOARD_TOKEN (vähemalt 16 märki). Tühi, kui server töötab ilma võtmeta.
#define BOARD_TOKEN ""

// Laua nimi serveris (tähed, numbrid, - ja _). Kahe laua jaoks näiteks laud1 ja laud2.
#define BOARD_ID "laud1"
