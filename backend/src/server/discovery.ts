/**
 * Serveri kuulutamine kohtvõrgus (Bonjour/mDNS), et äpp (iOS ja Android) leiaks serveri ise
 * ilma IP-aadressi sisestamata. Teenuse tüüp: `_smartcheckers._tcp`.
 * Äpi Info.plist vajab `NSBonjourServices` = `_smartcheckers._tcp` ja
 * `NSLocalNetworkUsageDescription`.
 */
import Bonjour from 'bonjour-service';

export const SERVICE_TYPE = 'smartcheckers';

export interface DiscoveryInfo {
  port: number;
  name?: string;
  version: string;
  apiVersion: number;
  authRequired: boolean;
}

export interface Publisher {
  publish(config: { name: string; type: string; port: number; txt: Record<string, string> }): unknown;
  unpublishAll(callback?: () => void): void;
  destroy(): void;
}

/** TXT kirje: äpp näeb versiooni ja seda, kas võtit on vaja, enne ühendamist. */
export function discoveryTxt(info: DiscoveryInfo): Record<string, string> {
  return { version: info.version, api: String(info.apiVersion), auth: info.authRequired ? '1' : '0', path: '/api' };
}

/** Alustab kuulutamist. Tagastab funktsiooni, mis selle lõpetab. */
export function startDiscovery(info: DiscoveryInfo, create: () => Publisher = () => new Bonjour()): () => Promise<void> {
  const bonjour = create();
  bonjour.publish({ name: info.name ?? 'Smart-checkers', type: SERVICE_TYPE, port: info.port, txt: discoveryTxt(info) });
  return () =>
    new Promise<void>((resolve) => {
      bonjour.unpublishAll(() => {
        bonjour.destroy();
        resolve();
      });
    });
}
