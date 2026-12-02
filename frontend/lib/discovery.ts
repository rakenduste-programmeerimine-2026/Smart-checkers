/**
 * Serveri leidmine kohtvõrgus (Bonjour, teenus `_smartcheckers._tcp`).
 * TXT väljad: `version`, `api` (API versioon), `auth` (`1` = võti vajalik).
 *
 * `react-native-zeroconf` vajab development buildi (`npx expo run:ios` või
 * `npx expo run:android`). Expo Go-s seda pole: siis tagastab `useDiscovery`
 * `available: false` ja aadress sisestatakse käsitsi.
 */
import { useEffect, useState } from 'react';
import { NativeModules } from 'react-native';
import type ZeroconfType from 'react-native-zeroconf';
import type { Service } from 'react-native-zeroconf';

export interface FoundServer {
  name: string;
  url: string;
  version?: string;
  apiVersion?: number;
  authRequired: boolean;
}

function loadZeroconf(): (new () => ZeroconfType) | null {
  // Natiivmoodulit pole (Expo Go): ära lae teeki, muidu see viskab vea.
  if (!NativeModules.RNZeroconf) return null;
  try {
    return require('react-native-zeroconf').default;
  } catch {
    return null;
  }
}

function toServer(service: Service): FoundServer | null {
  const host = service.ipv4?.[0] ?? service.addresses?.[0] ?? service.host?.replace(/\.$/, '');
  if (!host) return null;
  const hostPart = host.includes(':') ? `[${host}]` : host;
  const api = Number(service.txt?.api);
  return {
    name: service.name,
    url: `http://${hostPart}:${service.port}`,
    version: service.txt?.version,
    apiVersion: Number.isFinite(api) ? api : undefined,
    authRequired: service.txt?.auth === '1',
  };
}

export function useDiscovery(): { available: boolean; scanning: boolean; servers: FoundServer[] } {
  const [servers, setServers] = useState<FoundServer[]>([]);
  const [scanning, setScanning] = useState(false);
  const Zeroconf = loadZeroconf();
  const available = Zeroconf !== null;

  useEffect(() => {
    if (!Zeroconf) return;
    const zeroconf = new Zeroconf();
    zeroconf.on('start', () => setScanning(true));
    zeroconf.on('stop', () => setScanning(false));
    zeroconf.on('resolved', (service: Service) => {
      const server = toServer(service);
      if (!server) return;
      setServers((prev) => [...prev.filter((s) => s.name !== server.name), server]);
    });
    zeroconf.on('remove', (name: string) => setServers((prev) => prev.filter((s) => s.name !== name)));
    zeroconf.on('error', () => setScanning(false));
    zeroconf.scan({ type: 'smartcheckers', protocol: 'tcp', domain: 'local.' });
    return () => {
      zeroconf.stop();
      zeroconf.removeDeviceListeners();
    };
    // Zeroconf on mooduli tasemel sama; skaneeri üks kord ekraani kohta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available]);

  return { available, scanning, servers };
}
