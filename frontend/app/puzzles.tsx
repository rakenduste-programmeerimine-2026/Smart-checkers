/** Ülesanded: `GET /api/puzzles`, `POST /api/puzzles/:id/start`. */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { listPlayers, listPuzzles, startPuzzle } from '../api/endpoints';
import type { Player, PuzzleSummary } from '../api/types';
import { Card, Choice, Label, Loading, Muted, Screen, Title, styles } from '../components/ui';
import { colorName } from '../lib/moves';
import { showError, useConnection } from '../lib/settings';

const DIFFICULTY: Record<string, string> = { easy: 'Lihtne', medium: 'Keskmine', hard: 'Raske' };

export default function Puzzles() {
  const conn = useConnection();
  const [puzzles, setPuzzles] = useState<PuzzleSummary[] | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [playerId, setPlayerId] = useState('');
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    listPuzzles(conn).then(setPuzzles, (err) => showError(err));
    listPlayers(conn).then(setPlayers, () => setPlayers([]));
  }, [conn]);

  const start = async (id: string) => {
    if (starting) return;
    setStarting(id);
    try {
      const res = await startPuzzle(conn, id, playerId || undefined);
      router.push(`/game/${res.game.id}`);
    } catch (err) {
      showError(err);
    } finally {
      setStarting(null);
    }
  };

  if (!puzzles) return <Loading />;

  const sections = [
    { title: 'Kogust', items: puzzles.filter((p) => p.source.kind === 'library') },
    { title: 'Sinu mängudest', items: puzzles.filter((p) => p.source.kind !== 'library') },
  ].filter((s) => s.items.length > 0);

  return (
    <Screen>
      {players.length > 0 && (
        <Card>
          <Label>Kes lahendab (valikuline)</Label>
          <Choice value={playerId} onChange={setPlayerId} options={[{ value: '', label: 'Keegi' }, ...players.map((p) => ({ value: p.id, label: p.name }))]} />
        </Card>
      )}
      {sections.map((section) => (
        <Card key={section.title}>
          <Title>{section.title}</Title>
          {section.items.map((p) => (
            <Pressable key={p.id} style={styles.listItem} onPress={() => start(p.id)} disabled={starting !== null}>
              <Text style={{ fontWeight: '600' }}>{p.title}</Text>
              <Muted>
                {DIFFICULTY[p.difficulty] ?? p.difficulty} · {colorName(p.turn)} käib
                {starting === p.id ? ' · avan…' : ''}
              </Muted>
            </Pressable>
          ))}
        </Card>
      ))}
      {puzzles.length === 0 && <Muted>Ülesandeid pole.</Muted>}
    </Screen>
  );
}
