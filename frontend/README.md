# Frontend (iOS äpp)

Siia tuleb iOS äpp (Expo, React Native, TypeScript), mis juhib nutikat kabelauda ja suhtleb mänguserveriga ([`../backend`](../backend)).

## Serveriga ühendamine

- API täielik kirjeldus: `GET /api/openapi.json` (OpenAPI 3.1). Ava [Swagger Editoris](https://editor.swagger.io) või genereeri sellest TypeScripti tüübid.
- Iga päring saadab päise `Authorization: Bearer <API_TOKEN>`. Hoia võtit Expo SecureStore'is, mitte koodis. `/health`, `/ready` ja `/api/openapi.json` töötavad ilma võtmeta.
- Vead tulevad kujul `{ "error": "..." }`. 401 = vale võti, 409 = seis on muutunud (vastuses on uus `game`), 422 = ebaseaduslik käik, 429 = oota päise `Retry-After` sekundite võrra.

## Ekraanid ja API

| Ekraan | API |
| --- | --- |
| Seaded: serveri aadress ja võti | `GET /health`, `GET /ready` |
| Uus mäng: vastane, tase, värv, kell, mängijad | `POST /api/games` |
| Mängulaud | `GET /api/games/:id`, `POST /api/games/:id/moves` (koos `expectedPly`), `/undo`, `/hint`, `/resign`, `/draw` |
| Otseuuendused | `GET /api/games/:id/events` (SSE) või küsitlemine `If-None-Match` päisega (304 = muutust pole) |
| Mängu ülevaade ja analüüs | `GET /api/games/:id/review`, `GET /api/games/:id/analysis` |
| Mängude ajalugu | `GET /api/games?status=&opponent=&playerId=`, PDN: `GET /api/games/:id/pdn` |
| Mängijad ja edetabel | `/api/players` |
| Ülesanded | `GET /api/puzzles`, `POST /api/puzzles/:id/start`, `POST /api/games/:id/puzzles` |
| Füüsiline laud | `/api/board/:boardId`, `/api/board/:boardId/health`, `POST /api/matches` |

## Mängulaua reeglid äpis

- Laua joonistamiseks on vastuses `pieces`, lubatud käigud `legalMoves`, viimane käik `lastMove`.
- Saada käiguga alati `expectedPly` (eelmise vastuse `ply`), siis ei tehta korduspäringul käiku kaks korda.
- Tagasivõtu nuppu näita ainult siis, kui `canUndo` on `true`. Viigipakkumine on väljas `drawOffer`, AI mõtlemine `aiThinking`, kell `clock`, tulemus `result`.
- Hoia ühe mängu kohta lahti ainult üks SSE ühendus ja sulge see ekraanilt lahkudes.

## Alustamine

```bash
npx create-expo-app@latest . --template blank-typescript
```

Soovitatud järjekord: seaded → uus mäng → mängulaud. Need kolm annavad töötava mängu, ülejäänud ekraanid tulevad nende peale.
