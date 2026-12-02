/**
 * Käivitab mänguserveri.
 *
 * Keskkonnamuutujad:
 *   PORT                  vaikimisi 3000
 *   HOST                  vaikimisi 0.0.0.0 (et laud ja telefon saaksid kohtvõrgust ligi)
 *   ANTHROPIC_API_KEY     Claude API võti välise AI vastase jaoks
 *   AI_MODEL              Claude mudel, vaikimisi claude-opus-5-5
 *   DATA_DIR              kuhu mängud salvestatakse, vaikimisi ./data
 *   SUPABASE_URL          Supabase'i projekti aadress: siis salvestatakse Supabase'i, mitte faili
 *   SUPABASE_SECRET_KEY   Supabase'i salajane võti (sb_secret_... või service_role), ainult serveris
 *   API_TOKEN             äpi ligipääsuvõti (vähemalt 16 märki)
 *   BOARD_TOKEN           laua ligipääsuvõti (vähemalt 16 märki)
 *   RATE_LIMIT_PER_MIN    tavaliste päringute limiit IP kohta minutis, vaikimisi 300
 *   AI_RATE_LIMIT_PER_MIN AI-d käivitavate päringute limiit, vaikimisi 30
 *   TRUST_PROXY           pöördproksi: true (üks proksi), proksite arv või usaldatud IP-d
 *   PUSH_NOTIFICATIONS    "false" lülitab push-teavitused välja (vaikimisi sees)
 *   EXPO_ACCESS_TOKEN     Expo push-teenuse võti, kui projektis on see nõutud
 *   MDNS                  "false" lülitab serveri kuulutamise kohtvõrgus välja
 *   MDNS_NAME             nimi, millena server võrgus paistab (vaikimisi Smart-checkers)
 *   ALLOW_OPEN            "true" lubab tootmises käivitada ilma API_TOKEN-ita
 */
import { createClaudeOpponent, DEFAULT_CLAUDE_MODEL } from '../ai/claude.js';
import { createEngineOpponent } from '../ai/opponent.js';
import { createStorage, type Storage } from '../storage/select.js';
import { API_VERSION, buildApp, serverVersion } from './app.js';
import { startDiscovery } from './discovery.js';
import { PushNotifier, expoSender } from '../push/expo.js';
import { DEFAULT_RATE_LIMIT, checkProductionAccess, parseTrustProxy } from './security.js';

const env = process.env;
const positiveInt = (value: string | undefined, fallback: number): number => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

let trustProxy: ReturnType<typeof parseTrustProxy>;
let storage: Storage;
try {
  checkProductionAccess(env);
  storage = createStorage(env);
  trustProxy = parseTrustProxy(env.TRUST_PROXY);
} catch (error) {
  // Seadistusviga: selge teade ilma pinujäljeta.
  console.error(`Server ei käivitunud: ${(error as Error).message}`);
  process.exit(1);
}

const engine = createEngineOpponent();
const pushOff = env.PUSH_NOTIFICATIONS === 'false';
const app = buildApp({
  logger: true,
  records: storage.records,
  players: storage.players,
  trustProxy,
  claudeAvailable: Boolean(env.ANTHROPIC_API_KEY),
  ...(pushOff
    ? {}
    : {
        push: new PushNotifier(
          expoSender(env.EXPO_ACCESS_TOKEN ? { accessToken: env.EXPO_ACCESS_TOKEN } : {}),
          (error) => console.warn('Push-teavitus ebaõnnestus:', (error as Error).message),
        ),
      }),
  security: {
    apiToken: env.API_TOKEN || undefined,
    boardToken: env.BOARD_TOKEN || undefined,
    rateLimit: {
      max: positiveInt(env.RATE_LIMIT_PER_MIN, DEFAULT_RATE_LIMIT.max),
      aiMax: positiveInt(env.AI_RATE_LIMIT_PER_MIN, DEFAULT_RATE_LIMIT.aiMax),
    },
  },
  opponents: {
    engine,
    claude: createClaudeOpponent({
      model: env.AI_MODEL || DEFAULT_CLAUDE_MODEL,
      fallback: engine,
      onError: (error) => app.log.warn({ err: error }, 'AI API päring ebaõnnestus, käis kohalik mootor'),
    }),
  },
});

app.log.info(`Andmed: ${storage.kind === 'supabase' ? 'Supabase' : 'failid'} (${storage.where})`);

if (!env.API_TOKEN && !env.BOARD_TOKEN) {
  app.log.warn('API_TOKEN ja BOARD_TOKEN pole seatud: kõik samas võrgus saavad serverit kasutada. Sea need enne päris kasutust.');
}

const port = Number(env.PORT ?? 3000);
const host = env.HOST ?? '0.0.0.0';

let stopDiscovery: (() => Promise<void>) | null = null;

const shutdown = () => {
  Promise.resolve(stopDiscovery?.())
    .catch(() => {})
    .then(() => app.close())
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

app
  .listen({ port, host })
  .then(() => {
    if (env.MDNS === 'false') return;
    try {
      stopDiscovery = startDiscovery({
        port,
        version: serverVersion(),
        apiVersion: API_VERSION,
        authRequired: Boolean(env.API_TOKEN || env.BOARD_TOKEN),
        ...(env.MDNS_NAME ? { name: env.MDNS_NAME } : {}),
      });
      app.log.info('Server kuulutab end kohtvõrgus: _smartcheckers._tcp');
    } catch (error) {
      app.log.warn({ err: error }, 'Kohtvõrgus kuulutamine ebaõnnestus');
    }
  })
  .catch((error: unknown) => {
  app.log.error(error);
  process.exit(1);
});
