/** Avaleht: menüü. Kui serverit pole seatud, suunab seadetesse. */
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { ApiError, KNOWN_API_VERSION } from '../api/client';
import { getInfo, getReady, listGames } from '../api/endpoints';
import type { GameSummary } from '../api/types';
import { Button, Card, Loading, Muted, Screen, Title, Warning } from '../components/ui';
import { OPPONENTS } from '../lib/moves';
import { useSettings } from '../lib/settings';

export default function Home() {
  const { loaded, conn, info, setInfo } = useSettings();
  const [problem, setProblem] = useState<string | null>(null);
  const [notReady, setNotReady] = useState(false);
  const [ongoing, setOngoing] = useState<GameSummary[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!conn) return;
      let active = true;
      (async () => {
        try {
          const [i, ready, games] = await Promise.all([getInfo(conn), getReady(conn), listGames(conn, { status: 'ongoing', limit: 5 })]);
          if (!active) return;
          setInfo(i);
          setNotReady(!ready);
          setOngoing(games);
          setProblem(null);
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiError && err.code === 'unauthorized') {
            router.push('/settings');
            return;
          }
          setProblem(err instanceof Error ? err.message : String(err));
        }
      })();
      return () => {
        active = false;
      };
    }, [conn, setInfo]),
  );

  if (!loaded) return <Loading />;
  if (!conn) return <Redirect href="/settings" />;

  return (
    <Screen>
      {problem && <Warning>{problem}</Warning>}
      {notReady && <Warning>Server ei saa praegu mänge salvestada. Mängida saab, aga mäng võib kaduda.</Warning>}
      {info && info.apiVersion > KNOWN_API_VERSION && <Warning>Server on uuem kui äpp. Uuenda äppi.</Warning>}

      <Button title="Uus mäng" onPress={() => router.push('/new-game')} />

      {ongoing.length > 0 && (
        <Card>
          <Title>Pooleli mängud</Title>
          {ongoing.map((g) => (
            <Button
              key={g.id}
              variant="secondary"
              title={`${g.meta.white ?? 'Valge'} – ${g.meta.black ?? 'Must'} · ${g.moveCount} käiku`}
              onPress={() => router.push(`/game/${g.id}`)}
            />
          ))}
        </Card>
      )}

      <Card>
        <Button variant="secondary" title="Mängude ajalugu" onPress={() => router.push('/history')} />
        <Button variant="secondary" title="Mängijad ja edetabel" onPress={() => router.push('/players')} />
        <Button variant="secondary" title="Ülesanded" onPress={() => router.push('/puzzles')} />
        <Button variant="secondary" title="Füüsilised lauad" onPress={() => router.push('/boards')} />
        <Button variant="secondary" title="Seaded" onPress={() => router.push('/settings')} />
      </Card>

      {info && (
        <Muted>
          Server {info.version} · {conn.baseUrl}
          {'\n'}Vastased: {OPPONENTS.engine}
          {info.claudeAvailable ? `, ${OPPONENTS.claude}` : ''}
        </Muted>
      )}
      <Text />
    </Screen>
  );
}
