# Frontend (mobiiliäpp: iOS ja Android)

Siia tuleb mobiiliäpp (Expo, React Native, TypeScript), mis töötab nii iOS-is kui Androidis. Äpp juhib nutikat kabelauda ja suhtleb mänguserveriga ([`../backend`](../backend)). Server on valmis: see juhend ütleb, mida äpp peab tegema ja millist API-d iga ekraan kasutab.

## Kuidas alustada

1. **Töövoog.** Tee iga töö jaoks GitHubi issue ja oma haru (näiteks `feat/frontend-setup`). Maini otse ei pushita: töö läheb sisse PR-iga, mille kirjelduses on `Closes #N`. Commit-sõnumid on Angulari stiilis (`feat(app): ...`, `fix(board): ...`).
2. **Server enda masinas.** Kaustas `../backend`: `npm ci`, siis `npm run dev` (port 3000). Arenduses töötab server ilma võtmeta. Võtme proovimiseks sea `API_TOKEN` (vähemalt 16 märki) ja saada see päises `Authorization: Bearer <võti>`.
3. **Expo projekt.** Käivita allolevad käsud selles kaustas (`frontend/`).
4. **Ekraanid.** Tee need järjekorras, mis on all osas [Soovitatud järjekord](#soovitatud-järjekord). Esimesed kolm ekraani (seaded, uus mäng, mängulaud) annavad juba töötava mängu.
5. **Tehnoloogia.** Expo (React Native, TypeScript). Sama kood töötab iOS-is ja Androidis; platvormide erinevused on osas [iOS ja Android](#ios-ja-android). Bonjour (serveri automaatne leidmine) vajab development buildi (`npx expo run:ios` või `npx expo run:android`), Expo Go-ga see ei tööta. Alguses sisesta serveri aadress käsitsi.

Kui API-s on midagi puudu või ebaselge, tee issue või küsi backendi tegijalt.

## Expo projekti loomine

```bash
npx create-expo-app@latest . --template blank-typescript
npx expo install expo-secure-store expo-notifications react-native-sse expo-build-properties
# serveri leidmiseks kohtvõrgus (vajab development buildi, mitte Expo Go'd):
npm install react-native-zeroconf
```

API tüübid saab genereerida otse serveri kirjeldusest:

```bash
npx openapi-typescript http://<server>:3000/api/openapi.json -o api/schema.d.ts
```

`app.json`:

```json
{
  "expo": {
    "ios": {
      "bundleIdentifier": "ee.smartcheckers.app",
      "infoPlist": {
        "NSBonjourServices": ["_smartcheckers._tcp"],
        "NSLocalNetworkUsageDescription": "Äpp otsib kohtvõrgust kabelaua serverit.",
        "NSAppTransportSecurity": { "NSAllowsLocalNetworking": true }
      }
    },
    "android": {
      "package": "ee.smartcheckers.app",
      "googleServicesFile": "./google-services.json",
      "permissions": ["ACCESS_WIFI_STATE", "CHANGE_WIFI_MULTICAST_STATE", "POST_NOTIFICATIONS"]
    },
    "plugins": [
      ["expo-build-properties", { "android": { "usesCleartextTraffic": true } }]
    ]
  }
}
```

`NSAllowsLocalNetworking` (iOS) ja `usesCleartextTraffic` (Android) lubavad kohtvõrgus `http://` ühendust. Kui server on internetis, kasuta HTTPS-i. Paketi nime (`ee.smartcheckers.app`) võid muuta, aga hoia see mõlemal platvormil sama.

## iOS ja Android

Server on mõlemale sama: API, veakoodid, SSE ja push töötavad ühtemoodi. Erinevused on ainult äpi seadistuses.

| Teema | iOS | Android |
| --- | --- | --- |
| Development build | `npx expo run:ios` (Mac + Xcode) | `npx expo run:android` (Android Studio) või `eas build -p android --profile development` |
| `http://` kohtvõrgus | `NSAllowsLocalNetworking` | `usesCleartextTraffic` (`expo-build-properties`) |
| Serveri leidmine (Bonjour) | `NSBonjourServices`, kasutaja lubab "Local Network" | Õigused `ACCESS_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE`; `react-native-zeroconf` kasutab Androidi NSD-d |
| Push-teavituste võti | Apple'i võti (EAS seab ise, vaja Apple Developer kontot) | Firebase: `google-services.json` äpi kausta ja FCM V1 teenusekonto võti EAS-i (`eas credentials`) |
| Teavituste luba | küsitakse `requestPermissionsAsync()`-ga | Android 13+: sama, aga enne loo kanal `game` ja saada see registreerimisel (`channelId`) |
| Server emulaatorist | simulaator: `http://localhost:3000` | emulaator: `http://10.0.2.2:3000` (Bonjour emulaatoris ei tööta, sisesta käsitsi) |

Pärisseadmega testides peab telefon olema serveriga samas WiFi-võrgus. Kui server jookseb Windowsis, luba tulemüüris port 3000 ja mDNS (UDP 5353) privaatvõrgus.

## Ühendus serveriga

1. **Serveri leidmine.** Server kuulutab end kohtvõrgus teenusena `_smartcheckers._tcp` (Bonjour). TXT väljad: `version`, `api` (API versioon), `auth` (`1` = võti vajalik). Näita leitud serverite nimekirja; käsitsi aadressi sisestamine jäägu varuvariandiks.
2. **Võti.** Iga päring saadab päise `Authorization: Bearer <API_TOKEN>`. Hoia võtit `expo-secure-store`-is, mitte koodis. Ilma võtmeta töötavad ainult `/health`, `/ready` ja `/api/openapi.json`.
3. **Kontroll.** Seadete ekraan kutsub `GET /api/info`:
   - 200: võti on õige. Vastuses on `version`, `apiVersion`, `claudeAvailable` (kas Claude vastane on saadaval), `pushAvailable`, `features` ja `limits`.
   - 401 (`code: "unauthorized"`): vale võti.
   - Kui `apiVersion` on suurem kui see, mida äpp tunneb, näita "Uuenda äppi".
4. **Valmisolek.** `GET /ready` annab 503, kui server ei saa mänge salvestada: näita hoiatust.

## Vead

Iga viga on kujul `{ "error": "eestikeelne tekst", "code": "masinloetav_kood" }`. Näita kasutajale `error`-it, aga otsusta `code` järgi:

| `code` | Mida äpp teeb |
| --- | --- |
| `stale` | Seis muutus (näiteks käidi laual). Võta vastusest `game` ja joonista laud uuesti. |
| `illegal_move` | Ebaseaduslik käik: jäta nupp algsele kohale. |
| `game_over`, `ai_turn`, `ai_thinking` | Keela nupud, oota SSE uuendust. |
| `nothing_to_undo`, `no_draw_offer` | Peida vastav nupp. |
| `name_taken` | Palu teist nime. |
| `rate_limited` | Oota päise `Retry-After` sekundite võrra, siis proovi uuesti. |
| `unauthorized` | Vii kasutaja seadete ekraanile. |
| `game_not_found`, `board_not_found` | Mäng kustutati või laud pole ühendunud. |
| `unavailable`, `internal` | "Server ei vasta, proovi hiljem." |

Kõik koodid on OpenAPI skeemis `Error.code`.

## Ekraanid ja API

| Ekraan | API |
| --- | --- |
| Seaded: server ja võti | Bonjour `_smartcheckers._tcp`, `GET /api/info`, `GET /ready` |
| Uus mäng: vastane, tase, värv, kell, mängijad | `POST /api/games` |
| Mängulaud | `GET /api/games/:id`, `POST .../moves`, `.../undo`, `.../hint`, `.../resign`, `.../draw` |
| Otseuuendused | `GET /api/games/:id/events` (SSE) |
| Teavitused | `POST` / `DELETE /api/games/:id/push` |
| Mängu ülevaade ja analüüs | `GET /api/games/:id/review`, `GET /api/games/:id/analysis` |
| Mängude ajalugu | `GET /api/games?status=&opponent=&playerId=`, PDN: `GET /api/games/:id/pdn` |
| Mängijad ja edetabel | `GET/POST /api/players`, `GET/PATCH/DELETE /api/players/:id` |
| Ülesanded | `GET /api/puzzles`, `POST /api/puzzles/:id/start`, `POST /api/games/:id/puzzles` |
| Füüsilised lauad | `GET /api/boards`, `GET /api/board/:id`, `POST /api/board/:id/attach`, `GET /api/board/:id/health`, `POST /api/matches` |

## Mängulaud

- Laua joonistamiseks on vastuses `pieces`, lubatud käigud `legalMoves` (tühi, kui mäng on läbi), viimane käik `lastMove` (tõsta esile).
- Saada käiguga alati `expectedPly` (eelmise vastuse `ply`). Kui võrk katkeb ja äpp saadab sama käigu uuesti, ei tehta seda kaks korda (`duplicate: true`).
- Tagasivõtu nuppu näita ainult siis, kui `canUndo` on `true`.
- `drawOffer` näitab ootel viigipakkumist, `aiThinking` AI mõtlemist, `clock` kella (ms) ja `result` tulemust koos põhjusega (`reason`).
- AI käigu järel on vastuses `aiMove.reason`: lühike eestikeelne põhjendus (kuni 280 märki).

## Otseuuendused ja küsitlemine

- Ava mängu ekraanil üks SSE ühendus: `GET /api/games/:id/events` koos `Authorization` päisega (`react-native-sse` lubab päist saata). Sündmus `game` sisaldab sama `{ game, aiMove }` kuju mis tavaline päring.
- Sulge ühendus ekraanilt lahkudes. Katkemisel ühenda uuesti mõne sekundi pausiga (server soovitab `retry: 3000`). Piirid: 20 ühendust mängu kohta, 200 kogu serveris.
- Kui SSE-d ei kasuta, küsitle `GET /api/games/:id` päisega `If-None-Match: <eelmine ETag>`. Vastus 304 tähendab, et midagi pole muutunud.

## Push-teavitused

1. Androidis loo enne loa küsimist teavituste kanal: `Notifications.setNotificationChannelAsync('game', { name: 'Mängu teated', importance: Notifications.AndroidImportance.HIGH })`. Android 13+ näitab loa küsimist alles siis, kui kanal on olemas.
2. Küsi luba ja võta võti: `Notifications.getExpoPushTokenAsync({ projectId })` → `ExponentPushToken[...]` (`projectId` on EAS projekti id, `app.json` → `extra.eas.projectId`). Võti on sama kujuga nii iOS-is kui Androidis.
3. Kui äpp läheb taustale ja mäng käib, registreeri: `POST /api/games/:id/push` kehaga `{ "token": "...", "color": "white" }`. Arvuti vastu võib `color` ära jätta (siis inimese värv). `events: ["end"]` saadab ainult mängu lõpu teate. Saada ka `platform` (`Platform.OS`, ehk `ios` või `android`) ja Androidis `channelId: "game"`, siis tulevad teated äpi enda kanalisse. Androidi näide: `{ "token": "...", "color": "white", "platform": "android", "channelId": "game" }`.
4. Kui äpp tuleb esiplaanile, eemalda: `DELETE /api/games/:id/push` kehaga `{ "token": "..." }`.
5. Teate `data` väljas on `gameId` ja `event` (`turn` või `end`): avamisel mine otse selle mängu ekraanile.

Registreering on serveri mälus: pärast serveri taaskäivitust registreeri uuesti (näiteks iga kord, kui äpp taustale läheb). Kui `pushAvailable` on `false`, ära teavitusi paku. Server saadab teated kõrge prioriteediga, nii et Androidi energiasäästurežiim neid ei viivita. Kui Androidis teateid ei tule, on enamasti puudu FCM võti EAS-is (Expo vastab siis veaga `InvalidCredentials`).

## Füüsiline laud

- `GET /api/boards` näitab kõiki laudu, mis on serveriga ühendust võtnud, koos `online` olekuga. Laud ilmub nimekirja pärast esimest ühendust.
- Mängu viimiseks lauale: `POST /api/board/:id/attach` kehaga `{ "gameId": "..." }`.
- Kahe laua vaheline mäng: `POST /api/matches` kehaga `{ "white": "laud1", "black": "laud2" }`.
- Laua tervis ja sensorite test: `GET /api/board/:id/health`.

## Supabase

Mänguserver hoiab mänge ja mängijaid Supabase'is (tabelid `checkers_games` ja `checkers_players`), kui serveril on `SUPABASE_URL` ja `SUPABASE_SECRET_KEY` seatud (vt [backendi juhend](../backend/README.md#supabase)). Äpi jaoks ei muutu midagi: mängud, käigud, edetabel ja ajalugu käivad endiselt mänguserveri API kaudu, sest reeglid, AI ja laud on serveris.

- Neid tabeleid äpp otse lugeda ega muuta ei saa: RLS on sees ja avalikelt rollidelt on õigused ära võetud.
- Kui kasutad samas Supabase'i projektis äpi enda asju (näiteks sisselogimine või profiilid), tee neile oma tabelid ilma `checkers_` eesliiteta.
- Salajast võtit (`sb_secret_...`) äppi ei panda; äpp kasutab ainult avalikku võtit (`sb_publishable_...`).

## Soovitatud järjekord

1. Seaded (Bonjour, võti, `/api/info`) → uus mäng → mängulaud koos SSE-ga. Need annavad töötava mängu.
2. Mängijad, ajalugu ja ülevaade.
3. Push-teavitused, ülesanded ja füüsiliste laudade ekraanid.

Täpsed väljad ja näited on `GET /api/openapi.json`-is. Ava see [Swagger Editoris](https://editor.swagger.io) või impordi Postmani.
