/**
 * Serveri aadress ja võti. Võti hoitakse `expo-secure-store`-is, mitte koodis.
 * Kontekst annab kõikidele ekraanidele ühenduse (`conn`) ja serveri info.
 */
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert } from 'react-native';
import { ApiError, type Connection } from '../api/client';
import type { ServerInfo } from '../api/types';

const URL_KEY = 'serverUrl';
const TOKEN_KEY = 'apiToken';

interface SettingsValue {
  /** Kas salvestatud seaded on juba laetud. */
  loaded: boolean;
  /** `null`, kui serverit pole veel seatud. */
  conn: Connection | null;
  info: ServerInfo | null;
  setInfo: (info: ServerInfo | null) => void;
  save: (baseUrl: string, token: string | null) => Promise<void>;
}

const SettingsContext = createContext<SettingsValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [conn, setConn] = useState<Connection | null>(null);
  const [info, setInfo] = useState<ServerInfo | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [baseUrl, token] = await Promise.all([SecureStore.getItemAsync(URL_KEY), SecureStore.getItemAsync(TOKEN_KEY)]);
        if (baseUrl) setConn({ baseUrl, token: token || null });
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const save = useCallback(async (baseUrl: string, token: string | null) => {
    await SecureStore.setItemAsync(URL_KEY, baseUrl);
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
    setConn({ baseUrl, token });
  }, []);

  const value = useMemo(() => ({ loaded, conn, info, setInfo, save }), [loaded, conn, info, save]);
  // Ekraanid joonistatakse alles siis, kui seaded on laetud (ka teavitusest avades).
  return <SettingsContext.Provider value={value}>{loaded ? children : null}</SettingsContext.Provider>;
}

export function useSettings(): SettingsValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings vajab SettingsProvider-it');
  return value;
}

const NO_SERVER: Connection = { baseUrl: '', token: null };

/**
 * Ühendus ekraanidele, mis eeldavad, et server on seatud. Kui serverit pole,
 * suunab `ServerGate` (`app/_layout.tsx`) seadetesse.
 */
export function useConnection(): Connection {
  return useSettings().conn ?? NO_SERVER;
}

/**
 * Üldine veakäsitlus koodi järgi (frontend/README.md "Vead"):
 * `unauthorized` viib seadetesse, muul juhul näidatakse serveri teksti.
 */
export function showError(err: unknown, title = 'Viga') {
  if (err instanceof ApiError && err.code === 'unauthorized') {
    Alert.alert('Vale võti', err.message);
    router.push('/settings');
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  Alert.alert(title, message);
}
