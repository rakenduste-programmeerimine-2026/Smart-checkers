import * as Notifications from 'expo-notifications';
import { Redirect, router, Stack, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { colors } from '../components/ui';
import { SettingsProvider, useSettings } from '../lib/settings';

// Teade, mis tuleb siis, kui äpp on lahti: näita bännerit.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/** Teate avamisel mine otse selle mängu ekraanile (`data.gameId`). */
function useNotificationNavigation() {
  useEffect(() => {
    const open = (response: Notifications.NotificationResponse | null) => {
      const gameId = response?.notification.request.content.data?.gameId;
      if (typeof gameId === 'string') router.push(`/game/${gameId}`);
    };
    // Kus teavitusi pole (veeb, osaliselt Expo Go), jätka ilma nendeta.
    try {
      const last = Notifications.getLastNotificationResponse();
      if (last) open(last);
    } catch {
      // pole saadaval
    }
    try {
      const sub = Notifications.addNotificationResponseReceivedListener(open);
      return () => sub.remove();
    } catch {
      return undefined;
    }
  }, []);
}

/**
 * Käivitub, kui seaded on laetud: teadetest navigeerimine ja kui serverit pole
 * seatud, suunamine seadetesse (ka siis, kui ekraan avati otse).
 */
function ServerGate() {
  useNotificationNavigation();
  const { conn } = useSettings();
  const segments = useSegments();
  if (!conn && segments[0] !== 'settings') return <Redirect href="/settings" />;
  return null;
}

export default function RootLayout() {
  return (
    <SettingsProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.primary,
          headerTitleStyle: { color: colors.text },
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Smart-checkers' }} />
        <Stack.Screen name="settings" options={{ title: 'Seaded' }} />
        <Stack.Screen name="new-game" options={{ title: 'Uus mäng' }} />
        <Stack.Screen name="game/[id]/index" options={{ title: 'Mäng' }} />
        <Stack.Screen name="game/[id]/review" options={{ title: 'Ülevaade ja analüüs' }} />
        <Stack.Screen name="history" options={{ title: 'Mängude ajalugu' }} />
        <Stack.Screen name="players/index" options={{ title: 'Mängijad ja edetabel' }} />
        <Stack.Screen name="players/[id]" options={{ title: 'Mängija' }} />
        <Stack.Screen name="puzzles" options={{ title: 'Ülesanded' }} />
        <Stack.Screen name="boards/index" options={{ title: 'Füüsilised lauad' }} />
        <Stack.Screen name="boards/[id]" options={{ title: 'Laud' }} />
      </Stack>
      <ServerGate />
    </SettingsProvider>
  );
}
