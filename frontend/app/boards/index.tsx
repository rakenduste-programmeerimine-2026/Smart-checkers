/**
 * Füüsilised lauad: `GET /api/boards` (laud ilmub pärast esimest ühendust)
 * ja kahe laua vaheline mäng `POST /api/matches`.
 */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { createMatch, listBoards } from '../../api/endpoints';
import type { BoardStatus } from '../../api/types';
import { Button, Card, Choice, Label, Loading, Muted, Screen, Title, colors, styles } from '../../components/ui';
import { BOARD_STATES } from '../../lib/moves';
import { showError, useConnection } from '../../lib/settings';

export default function Boards() {
  const conn = useConnection();
  const [boards, setBoards] = useState<BoardStatus[] | null>(null);
  const [white, setWhite] = useState('');
  const [black, setBlack] = useState('');
  const [clockMinutes, setClockMinutes] = useState(0);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = () => listBoards(conn).then((b) => active && setBoards(b), (err) => active && showError(err));
      load();
      // Võrgus olek muutub: värskenda iga 5 s.
      const timer = setInterval(load, 5000);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [conn]),
  );

  const startMatch = async () => {
    setBusy(true);
    try {
      const res = await createMatch(conn, white, black, clockMinutes);
      router.push(`/game/${res.gameId}`);
    } catch (err) {
      showError(err, 'Mängu ei saanud alustada');
    } finally {
      setBusy(false);
    }
  };

  if (!boards) return <Loading />;
  const options = boards.map((b) => ({ value: b.id, label: `${b.id}${b.online ? '' : ' (võrgust väljas)'}` }));

  return (
    <Screen>
      <Card>
        <Title>Lauad</Title>
        {boards.length === 0 && <Muted>Ühtegi lauda pole veel serveriga ühendust võtnud. Laud ilmub siia pärast esimest ühendust.</Muted>}
        {boards.map((b) => (
          <Pressable key={b.id} style={styles.listItem} onPress={() => router.push(`/boards/${b.id}`)}>
            <Text style={{ fontWeight: '600' }}>
              <Text style={{ color: b.online ? colors.movable : colors.danger }}>●</Text> {b.id}
            </Text>
            <Muted>
              {b.online ? 'võrgus' : 'võrgust väljas'} · {BOARD_STATES[b.state] ?? b.state}
              {b.match ? ` · mäng laua ${b.match.peerId} vastu` : ''}
            </Muted>
          </Pressable>
        ))}
      </Card>

      {boards.length >= 2 && (
        <Card>
          <Title>Kahe laua mäng</Title>
          <Label>Valge</Label>
          <Choice value={white} onChange={setWhite} options={options} />
          <Label>Must</Label>
          <Choice value={black} onChange={setBlack} options={options} />
          <Label>Kell</Label>
          <Choice value={clockMinutes} onChange={setClockMinutes} options={[0, 5, 10, 15, 30].map((m) => ({ value: m, label: m === 0 ? 'Kellata' : `${m} min` }))} />
          <Button title="Alusta" onPress={startMatch} loading={busy} disabled={!white || !black || white === black} />
        </Card>
      )}
    </Screen>
  );
}
