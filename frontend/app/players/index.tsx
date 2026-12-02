/** Mängijad ja edetabel: `GET /api/players`, `POST /api/players`. */
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { ApiError } from '../../api/client';
import { createPlayer, listPlayers } from '../../api/endpoints';
import type { Player } from '../../api/types';
import { Button, Card, Loading, Muted, Row, Screen, Title, Warning, styles } from '../../components/ui';
import { showError, useConnection, useSettings } from '../../lib/settings';

export default function Players() {
  const conn = useConnection();
  const { info } = useSettings();
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    listPlayers(conn).then(setPlayers, (err) => showError(err));
  }, [conn]);

  useFocusEffect(load);

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setNameError(null);
    try {
      await createPlayer(conn, name.trim());
      setName('');
      load();
    } catch (err) {
      // `name_taken`: palu teist nime.
      if (err instanceof ApiError && (err.code === 'name_taken' || err.code === 'invalid_input')) setNameError(err.message);
      else showError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Title>Lisa mängija</Title>
        <Row>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={name}
            onChangeText={setName}
            placeholder="Nimi"
            maxLength={info?.limits.playerNameMax ?? 24}
            onSubmitEditing={add}
          />
          <Button title="Lisa" onPress={add} loading={busy} />
        </Row>
        {nameError && <Warning>{nameError}</Warning>}
      </Card>

      {!players && <Loading />}
      {players && (
        <Card>
          <Title>Edetabel</Title>
          {players.length === 0 && <Muted>Mängijaid pole veel.</Muted>}
          {players.map((p) => (
            <Pressable key={p.id} style={styles.listItem} onPress={() => router.push(`/players/${p.id}`)}>
              <Text style={{ fontWeight: '600' }}>
                {p.rank}. {p.name} · {p.rating}
              </Text>
              <Muted>
                {p.title} · {p.stats.games} mängu, {p.stats.wins} võitu, {p.stats.losses} kaotust, {p.stats.draws} viiki
              </Muted>
            </Pressable>
          ))}
        </Card>
      )}
    </Screen>
  );
}
