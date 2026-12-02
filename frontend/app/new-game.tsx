/** Uus mäng: vastane, tase, värv, kell ja mängijad (`POST /api/games`). */
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { createGame, listPlayers } from '../api/endpoints';
import type { Color, Level, Opponent, Player } from '../api/types';
import { Button, Card, Choice, Label, Muted, Screen } from '../components/ui';
import { LEVELS, OPPONENTS } from '../lib/moves';
import { showError, useConnection, useSettings } from '../lib/settings';

const CLOCKS = [0, 5, 10, 15, 30];

export default function NewGame() {
  const conn = useConnection();
  const { info } = useSettings();
  const [opponent, setOpponent] = useState<Opponent>('engine');
  const [level, setLevel] = useState<Level>('medium');
  const [humanColor, setHumanColor] = useState<Color>('white');
  const [clockMinutes, setClockMinutes] = useState(0);
  const [players, setPlayers] = useState<Player[]>([]);
  const [white, setWhite] = useState('');
  const [black, setBlack] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listPlayers(conn).then(setPlayers, () => setPlayers([]));
  }, [conn]);

  const vsComputer = opponent !== 'none';
  const playerOptions = [{ value: '', label: 'Ei valitud' }, ...players.map((p) => ({ value: p.id, label: p.name }))];

  const start = async () => {
    setBusy(true);
    try {
      // Arvuti vastu ainult inimese värv.
      const chosen: { white?: string; black?: string } = {};
      if (white && (!vsComputer || humanColor === 'white')) chosen.white = white;
      if (black && (!vsComputer || humanColor === 'black')) chosen.black = black;
      const res = await createGame(conn, {
        opponent,
        level,
        humanColor,
        clockMinutes,
        ...(Object.keys(chosen).length ? { players: chosen } : {}),
      });
      router.replace(`/game/${res.game.id}`);
    } catch (err) {
      showError(err, 'Mängu ei saanud alustada');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Label>Vastane</Label>
        <Choice
          value={opponent}
          onChange={setOpponent}
          options={[
            { value: 'engine', label: OPPONENTS.engine },
            { value: 'claude', label: OPPONENTS.claude, disabled: info ? !info.claudeAvailable : false },
            { value: 'none', label: 'Kaks inimest' },
          ]}
        />
        {info && !info.claudeAvailable && <Muted>Claude vastane pole serveris saadaval.</Muted>}

        {vsComputer && (
          <>
            <Label>Tase</Label>
            <Choice
              value={level}
              onChange={setLevel}
              options={(Object.keys(LEVELS) as Level[]).map((l) => ({ value: l, label: LEVELS[l] }))}
            />
            <Label>Sinu värv</Label>
            <Choice
              value={humanColor}
              onChange={setHumanColor}
              options={[
                { value: 'white', label: 'Valge (alustab)' },
                { value: 'black', label: 'Must' },
              ]}
            />
          </>
        )}

        <Label>Kell (minutit kummalegi)</Label>
        <Choice value={clockMinutes} onChange={setClockMinutes} options={CLOCKS.map((m) => ({ value: m, label: m === 0 ? 'Kellata' : `${m} min` }))} />
      </Card>

      {players.length > 0 && (
        <Card>
          <Muted>Edetabeli mängijad (valikuline). Arvuti vastu valitakse ainult sinu värv.</Muted>
          {(!vsComputer || humanColor === 'white') && (
            <>
              <Label>Valge</Label>
              <Choice value={white} onChange={setWhite} options={playerOptions} />
            </>
          )}
          {(!vsComputer || humanColor === 'black') && (
            <>
              <Label>Must</Label>
              <Choice value={black} onChange={setBlack} options={playerOptions} />
            </>
          )}
        </Card>
      )}

      <Button title="Alusta" onPress={start} loading={busy} />
    </Screen>
  );
}
