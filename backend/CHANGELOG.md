# Muudatuste logi

Vorming: [Keep a Changelog](https://keepachangelog.com/et/1.1.0/), versioonid [SemVer](https://semver.org/lang/et/) järgi.

## [0.1.0] – ootel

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

### Turvalisus
- Kõik sõltuvused uusimale versioonile (fastify 5.12, zod 4.6, vitest 5.1, @anthropic-ai/sdk 1.16, TypeScript 7.0). `npm audit`: 14 haavatavust → 0.
- `TRUST_PROXY=true` usaldab ainult ühte proksit; enne sai võltsitud `X-Forwarded-For` päisega päringulimiidist mööda.
- Tootmises ei käivitu server ilma `API_TOKEN`-ita (`ALLOW_OPEN=true` lubab teadlikult).
- Päringulimiidi mälu on piiratud, SSE ühendusi on kogu serveris kuni 200.
- AI põhjendus on piiratud pikkusega ja ilma juhtmärkideta.
- CI: `npm audit`, minimaalsete õigustega token, Dependabot.

### Parandatud
- `canUndo` arvestab nüüd ka ülesandeid ja reitingumänge (enne näitas äpp tagasivõtu nuppu, mis andis vea).
- Tagasivõtt tühistab viigipakkumise.
- Lõppenud mängus (alistumine, viik) ei näidata enam seaduslikke käike.
- `GET /api/games/:id` näitab mängijate nimesid ja reitingut.
- PDN import loeb `FEN`-päise, nii et eksporditud ülesanded ja algseisuga mängud saab tagasi importida.
