/**
 * Üks laud: olek ja LCD (`GET /api/board/:id`), tervis ja sensorite test
 * (`GET /api/board/:id/health`), mängu viimine lauale (`POST /api/board/:id/attach`).
 */
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { attachBoard, getBoard, getBoardHealth, listGames } from '../../api/endpoints';
import type { BoardDisplay, BoardHealth, BoardStatus, GameSummary } from '../../api/types';
import { Button, Card, Loading, Muted, Screen, Title, Warning, colors, styles } from '../../components/ui';
import { BOARD_STATES } from '../../lib/moves';
import { showError, useConnection } from '../../lib/settings';

export default function BoardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const conn = useConnection();
  const [board, setBoard] = useState<BoardStatus | null>(null);
  const [display, setDisplay] = useState<BoardDisplay | null>(null);
  const [health, setHealth] = useState<BoardHealth | null>(null);
  const [games, setGames] = useState<GameSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        try {
          const [b, h] = await Promise.all([getBoard(conn, id), getBoardHealth(conn, id)]);
          if (!active) return;
          setBoard(b.board);
          setDisplay(b.display);
          setHealth(h);
          setError(null);
        } catch (err) {
          if (active) setError(err instanceof Error ? err.message : String(err));
        }
      };
      load();
      listGames(conn, { status: 'ongoing' }).then((g) => active && setGames(g), () => undefined);
      const timer = setInterval(load, 3000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [conn, id]),
  );

  const attach = async (gameId: string) => {
    try {
      const res = await attachBoard(conn, id, gameId);
      setBoard(res.board);
      setNotice('Mäng on laual. Pane nupud laual samasse seisu.');
    } catch (err) {
      showError(err);
    }
  };

  if (error && !board) return <Screen><Warning>{error}</Warning></Screen>;
  if (!board) return <Loading />;

  return (
    <Screen>
      <Stack.Screen options={{ title: `Laud ${board.id}` }} />
      {notice && <Warning>{notice}</Warning>}
      <Card>
        <Title>
          <Text style={{ color: board.online ? colors.movable : colors.danger }}>●</Text> {board.online ? 'Võrgus' : 'Võrgust väljas'}
        </Title>
        <Text>Olek: {BOARD_STATES[board.state] ?? board.state}</Text>
        {board.lastSeenAt && <Muted>Viimati nähtud {new Date(board.lastSeenAt).toLocaleTimeString('et-EE')}</Muted>}
        {board.match && <Text>Kahe laua mäng laua {board.match.peerId} vastu ({board.match.seat === 'white' ? 'valge' : 'must'})</Text>}
        {board.gameId && <Button variant="secondary" title="Ava laua mäng" onPress={() => router.push(`/game/${board.gameId}`)} />}
      </Card>

      {display?.lcd && (
        <Card>
          <Title>LCD</Title>
          <View style={{ backgroundColor: '#2D4A1E', padding: 10, borderRadius: 6 }}>
            {display.lcd.map((line, i) => (
              <Text key={i} style={{ color: '#C8F0A0', fontFamily: 'monospace', fontSize: 16 }}>
                {line}
              </Text>
            ))}
          </View>
        </Card>
      )}

      {health && (
        <Card>
          <Title>Tervis</Title>
          <Text>Päringuid: {health.requests}</Text>
          {health.avgIntervalMs !== null && <Text>Keskmine vahe: {Math.round(health.avgIntervalMs)} ms</Text>}
          {health.maxGapMs !== null && <Text>Pikim paus: {Math.round(health.maxGapMs)} ms</Text>}
          <Text>Katkestusi: {health.disconnects}</Text>
          <Text>Sensoreid nähtud: {health.sensors.seen}/32</Text>
          {health.sensors.flickering.length > 0 ? (
            <Warning>Värelevad sensorid: {health.sensors.flickering.join(', ')}</Warning>
          ) : (
            <Muted>Värelevaid sensoreid pole.</Muted>
          )}
        </Card>
      )}

      <Card>
        <Title>Vii mäng lauale</Title>
        {games.length === 0 && <Muted>Pooleli mänge pole.</Muted>}
        {games.map((g) => (
          <Pressable key={g.id} style={styles.listItem} onPress={() => attach(g.id)}>
            <Text>
              {g.meta.white ?? 'Valge'} – {g.meta.black ?? 'Must'} · {g.moveCount} käiku
              {board.gameId === g.id ? ' · praegu laual' : ''}
            </Text>
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}
