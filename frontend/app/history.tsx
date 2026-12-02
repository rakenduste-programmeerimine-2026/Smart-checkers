/** Mängude ajalugu: `GET /api/games?status=&opponent=&playerId=`. */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { listGames, listPlayers } from '../api/endpoints';
import type { GameSummary, Opponent, Player } from '../api/types';
import { Card, Choice, Label, Loading, Muted, Screen, Warning, styles } from '../components/ui';
import { OPPONENTS, resultText } from '../lib/moves';
import { useConnection } from '../lib/settings';

type StatusFilter = '' | 'ongoing' | 'finished';

export default function History() {
  const conn = useConnection();
  const params = useLocalSearchParams<{ playerId?: string }>();
  const [status, setStatus] = useState<StatusFilter>('');
  const [opponent, setOpponent] = useState<'' | Opponent>('');
  const [playerId, setPlayerId] = useState(params.playerId ?? '');
  const [players, setPlayers] = useState<Player[]>([]);
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPlayers(conn).then(setPlayers, () => setPlayers([]));
  }, [conn]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      listGames(conn, { status: status || undefined, opponent: opponent || undefined, playerId: playerId || undefined }).then(
        (g) => active && (setGames(g), setError(null)),
        (err) => active && setError(err instanceof Error ? err.message : String(err)),
      );
      return () => {
        active = false;
      };
    }, [conn, status, opponent, playerId]),
  );

  return (
    <Screen>
      <Card>
        <Label>Olek</Label>
        <Choice
          value={status}
          onChange={setStatus}
          options={[
            { value: '', label: 'Kõik' },
            { value: 'ongoing', label: 'Pooleli' },
            { value: 'finished', label: 'Lõppenud' },
          ]}
        />
        <Label>Vastane</Label>
        <Choice
          value={opponent}
          onChange={setOpponent}
          options={[
            { value: '', label: 'Kõik' },
            { value: 'engine', label: OPPONENTS.engine },
            { value: 'claude', label: OPPONENTS.claude },
            { value: 'none', label: 'Kaks inimest' },
          ]}
        />
        {players.length > 0 && (
          <>
            <Label>Mängija</Label>
            <Choice value={playerId} onChange={setPlayerId} options={[{ value: '', label: 'Kõik' }, ...players.map((p) => ({ value: p.id, label: p.name }))]} />
          </>
        )}
      </Card>

      {error && <Warning>{error}</Warning>}
      {!games && !error && <Loading />}
      {games && (
        <Card>
          {games.length === 0 && <Muted>Mänge pole.</Muted>}
          {games.map((g) => {
            const finished = g.result.status !== 'ongoing';
            return (
              <Pressable
                key={g.id}
                style={styles.listItem}
                onPress={() => router.push(finished ? `/game/${g.id}/review` : `/game/${g.id}`)}
              >
                <Text style={{ fontWeight: '600' }}>
                  {g.meta.white ?? 'Valge'} – {g.meta.black ?? 'Must'}
                </Text>
                <Muted>
                  {resultText(g.result)} · {g.moveCount} käiku · {g.opponent && g.opponent !== 'none' ? OPPONENTS[g.opponent] : 'Kaks inimest'}
                  {g.meta.startedAt ? ` · ${new Date(g.meta.startedAt).toLocaleString('et-EE')}` : ''}
                </Muted>
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
