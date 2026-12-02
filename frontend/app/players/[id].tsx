/** Mängija: `GET/PATCH/DELETE /api/players/:id`. */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Text, TextInput } from 'react-native';
import { ApiError } from '../../api/client';
import { deletePlayer, getPlayer, renamePlayer } from '../../api/endpoints';
import type { Player } from '../../api/types';
import { Button, Card, Loading, Muted, Row, Screen, Title, Warning, styles } from '../../components/ui';
import { showError, useConnection } from '../../lib/settings';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const conn = useConnection();
  const [player, setPlayer] = useState<Player | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    getPlayer(conn, id).then(
      (p) => {
        setPlayer(p);
        setName(p.name);
      },
      (err) => showError(err),
    );
  }, [conn, id]);

  if (!player) return <Loading />;

  const rename = async () => {
    setNameError(null);
    try {
      const p = await renamePlayer(conn, id, name.trim());
      setPlayer({ ...player, ...p });
    } catch (err) {
      if (err instanceof ApiError && (err.code === 'name_taken' || err.code === 'invalid_input')) setNameError(err.message);
      else showError(err);
    }
  };

  const remove = () =>
    Alert.alert('Kustuta mängija?', `${player.name} eemaldatakse edetabelist.`, [
      { text: 'Tühista', style: 'cancel' },
      {
        text: 'Kustuta',
        style: 'destructive',
        onPress: async () => {
          try {
            await deletePlayer(conn, id);
            router.back();
          } catch (err) {
            showError(err);
          }
        },
      },
    ]);

  const s = player.stats;
  return (
    <Screen>
      <Stack.Screen options={{ title: player.name }} />
      <Card>
        <Title>
          {player.rank}. {player.name}
        </Title>
        <Text>
          {player.title} · reiting {player.rating} (parim {player.bestRating})
        </Text>
        <Text>
          {s.games} mängu · {s.wins} võitu · {s.losses} kaotust · {s.draws} viiki
        </Text>
        {s.streak !== 0 && <Muted>Seeria: {s.streak > 0 ? `${s.streak} võitu järjest` : `${-s.streak} kaotust järjest`}</Muted>}
        <Button variant="secondary" title="Mängija mängud" onPress={() => router.push({ pathname: '/history', params: { playerId: id } })} />
      </Card>

      {player.history && player.history.length > 0 && (
        <Card>
          <Title>Reitingu ajalugu</Title>
          {player.history
            .slice(-10)
            .reverse()
            .map((h) => (
              <Text key={`${h.gameId}-${h.at}`} onPress={() => router.push(`/game/${h.gameId}/review`)}>
                {new Date(h.at).toLocaleDateString('et-EE')} · {h.rating}
              </Text>
            ))}
        </Card>
      )}

      <Card>
        <Title>Muuda nime</Title>
        <Row>
          <TextInput style={[styles.input, { flex: 1 }]} value={name} onChangeText={setName} />
          <Button title="Salvesta" onPress={rename} disabled={!name.trim() || name.trim() === player.name} />
        </Row>
        {nameError && <Warning>{nameError}</Warning>}
      </Card>

      <Button variant="danger" title="Kustuta mängija" onPress={remove} />
    </Screen>
  );
}
