/**
 * Push-teavitused (frontend/README.md "Push-teavitused").
 *
 * 1. Androidis luuakse enne loa küsimist kanal `game` (Android 13+ küsib luba
 *    alles siis, kui kanal on olemas).
 * 2. Luba ja Expo push-võti (`getExpoPushTokenAsync({ projectId })`).
 * 3. Äpp taustale ja mäng käib → `POST /api/games/:id/push`.
 * 4. Äpp esiplaanile → `DELETE /api/games/:id/push`.
 * 5. Teate `data.gameId` avab selle mängu ekraani (vt `app/_layout.tsx`).
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const CHANNEL_ID = 'game';

let cachedToken: string | null = null;

/** EAS projekti id (`app.json` → `extra.eas.projectId`). */
function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Küsib luba ja tagastab Expo push-võtme või `null`, kui teavitusi ei saa
 * kasutada (simulaator, luba puudub, EAS projekt seadmata).
 */
export async function getPushToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  if (!Device.isDevice) return null;
  const id = projectId();
  if (!id) return null;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Mängu teated',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return null;
    cachedToken = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
    return cachedToken;
  } catch {
    return null;
  }
}

/** Registreerimise keha lisaväljad platvormi järgi. */
export function platformFields(): { platform?: 'ios' | 'android'; channelId?: string } {
  if (Platform.OS === 'android') return { platform: 'android', channelId: CHANNEL_ID };
  if (Platform.OS === 'ios') return { platform: 'ios' };
  return {};
}
