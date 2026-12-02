# Muudatuste logi

Vorming: [Keep a Changelog](https://keepachangelog.com/et/1.1.0/), versioonid [SemVer](https://semver.org/lang/et/) järgi.

## [Unreleased]

### Lisatud
- Supabase: kui `SUPABASE_URL` ja `SUPABASE_SECRET_KEY` on seatud, salvestatakse mängud ja mängijad Supabase'i (tabelid `checkers_games`, `checkers_players`, RLS sees). Ilma nendeta jäävad JSON-failid.
- SQL migratsioon `supabase/migrations` ja ülekandmise käsk `npm run import:supabase` failidest Supabase'i.

## [0.2.0] – 2026-12-02

Mobiiliäpi (iOS ja Android) jaoks vajalik backend.

### Lisatud
- Veakoodid: iga vea vastuses on lisaks tekstile masinloetav `code` (näiteks `game_over`, `stale`, `illegal_move`, `rate_limited`).
- `GET /api/info`: serveri versioon, `apiVersion`, kas võti on vajalik, Claude ja push-teavituste olemasolu, võimalused ja limiidid. Nõuab võtit, nii et äpp kontrollib sellega võtit.
- `GET /api/boards`: kõik serveriga ühendust võtnud lauad.
- Push-teavitused Expo kaudu: `POST`/`DELETE /api/games/:id/push`, teated "Sinu kord" ja "Mäng läbi".
- Serveri leidmine kohtvõrgus (Bonjour, `_smartcheckers._tcp`), töötab iOS-is ja Androidis (NSD).
- Push-teated saadetakse kõrge prioriteediga, et Android neid energiasäästurežiimis ei viivitaks.
- Push-registreerimisel valikulised `platform` (`ios`/`android`) ja Androidi teavituste kanal `channelId`; `GET /api/info` näitab `platforms`.

### Muudetud
- PDN ekspordis on edetabeli mängijate nimed ("Inimene" asemel).
- Tundmatu laua lugemine (`GET /api/board/:id`, `/health`) annab 404 `board_not_found`, mitte ei loo uut lauda. Laud ise registreerub esimese `POST /state` päringuga.

## [0.1.0] – 2026-12-02

Esimene väljalase: mänguserver nutikale kabelauale (vene kabe).

### Lisatud
- Vene kabe reeglid: kohustuslik löömine, lendav tamm, türgi löögi keeld, viigid (15 tammikäiku, kolmekordne kordus, 3 tammi vs 1, kokkulepe).
- AI vastane: kohalik mootor (3 taset, mõtlemisaeg kuni 1 s) ja Claude API koos varumootoriga.
- REST API mängudele: käigud, ohutu kordus (`expectedPly`), tagasivõtt, vihje, alistumine, viigipakkumine, analüüs, otseuuendused (SSE).
- Laua ühendus: reed-lülitite mask → käik, LED-id ja LCD, menüü, male kell, kordus, laua test ja tervise logi.
- Mängude salvestus JSON-failidesse, PDN eksport ja import.
- Mänguülevaade: vead, täpsus ja paremad käigud, ka laual.
- Mängijad, Elo-reiting, statistika ja edetabel.
- Kabeülesanded (12 + mängija enda vigadest), ka laual.
- Võrgumäng kahe laua vahel.
- Turvalisus: ligipääsuvõtmed, päringulimiidid, turvapäised.
- OpenAPI kirjeldus (`/api/openapi.json`), Dockerfile ja docker-compose.

### Lisatud (hiljem)
- Mängude nimekirja filtrid: `status`, `opponent`, `playerId`.
- `GET /api/games/:id` ETag ja 304 vastus, et äpp saaks odavalt küsitleda.
- `GET /ready`: valmisoleku kontroll (andmekaust on kirjutatav).
- Mängude nimekiri jätab failide kokkuvõtted meelde (loeb faili uuesti ainult muutumisel).

### Turvalisus
- Kõik sõltuvused uusimale versioonile (fastify 5.12, zod 4.6, vitest 5.1, @anthropic-ai/sdk 1.16, TypeScript 7.0). `npm audit`: 14 haavatavust → 0.
- `TRUST_PROXY=true` usaldab ainult ühte proksit; enne sai võltsitud `X-Forwarded-For` päisega päringulimiidist mööda.
- Tootmises ei käivitu server ilma `API_TOKEN`-ita (`ALLOW_OPEN=true` lubab teadlikult).
- Päringulimiidi mälu on piiratud, SSE ühendusi on kogu serveris kuni 200.
- AI põhjendus on piiratud pikkusega ja ilma juhtmärkideta.
- CI: `npm audit`, minimaalsete õigustega token, Dependabot.

### Parandatud
- Kella aeg ja ootel viigipakkumine säilivad serveri taaskäivitusel (enne arvutati kell tagasivõtu järel valesti).
- Üks rikutud mängufail ei murra enam mängude nimekirja ja selle saab kustutada.
- `canUndo` arvestab nüüd ka ülesandeid ja reitingumänge (enne näitas äpp tagasivõtu nuppu, mis andis vea).
- Tagasivõtt tühistab viigipakkumise.
- Lõppenud mängus (alistumine, viik) ei näidata enam seaduslikke käike.
- `GET /api/games/:id` näitab mängijate nimesid ja reitingut.
- PDN import loeb `FEN`-päise, nii et eksporditud ülesanded ja algseisuga mängud saab tagasi importida.
