/**
 * Mängulaud (frontend/README.md "Mängulaud", "Otseuuendused", "Push-teavitused").
 *
 * - Laud joonistatakse `pieces`-ist, käigud tulevad `legalMoves`-ist, `lastMove` on esile tõstetud.
 * - Käiguga saadetakse alati `expectedPly`; vead käsitletakse `code` järgi.
 * - Uuendused tulevad SSE kaudu (`useGame`).
 * - Kui äpp läheb taustale ja mäng käib, registreeritakse push-teavitused.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Text } from 'react-native';
import { ApiError } from '../../../api/client';
import { attachBoard, draw, getHint, listBoards, makeMove, registerPush, resign, undoMove, unregisterPush } from '../../../api/endpoints';
import type { Color, Game } from '../../../api/types';
import { Board } from '../../../components/Board';
import { Clock } from '../../../components/Clock';
import { Button, Card, Loading, Muted, Row, Screen, Title, Warning, colors } from '../../../components/ui';
import { colorName, LEVELS, OPPONENTS, other, resultText } from '../../../lib/moves';
import { getPushToken, platformFields } from '../../../lib/push';
import { showError, useConnection, useSettings } from '../../../lib/settings';
import { useGame } from '../../../lib/useGame';

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const conn = useConnection();
  const { info } = useSettings();
  const { game, aiMove, error, live, apply, reload } = useGame(conn, id);
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Vihje kehtib ainult selles seisus.
  useEffect(() => setHint(null), [game?.ply]);

  usePushWhileInBackground(game, info?.pushAvailable ?? false);

  if (error && !game) {
    return (
      <Screen>
        <Warning>{error.message}</Warning>
        {error.code === 'unauthorized' && <Button title="Seaded" onPress={() => router.push('/settings')} />}
        <Button variant="secondary" title="Proovi uuesti" onPress={reload} />
      </Screen>
    );
  }
  if (!game) return <Loading />;

  const vsComputer = game.opponent !== 'none';
  const over = game.result?.status !== 'ongoing';
  const myTurn = !over && !game.aiThinking && (!vsComputer || game.turn === game.humanColor);
  // Kahe inimese mängus tegutseb see, kelle käik on.
  const actor: Color = vsComputer ? game.humanColor : game.turn;

  /** Ühine veakäsitlus `code` järgi (frontend/README.md "Vead"). */
  const handle = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
    } catch (err) {
      if (!(err instanceof ApiError)) return showError(err);
      switch (err.code) {
        case 'stale':
          if (err.game) apply({ game: err.game });
          else await reload();
          setNotice('Seis muutus vahepeal, laud on uuendatud.');
          break;
        case 'illegal_move':
          setNotice(err.message);
          break;
        case 'game_over':
        case 'ai_turn':
        case 'ai_thinking':
        case 'nothing_to_undo':
        case 'no_draw_offer':
          // Nupud peidetakse uue seisu järgi; oota SSE uuendust.
          await reload();
          break;
        case 'game_not_found':
          Alert.alert('Mängu ei leitud', err.message, [{ text: 'OK', onPress: () => router.replace('/') }]);
          break;
        default:
          showError(err);
      }
    } finally {
      setBusy(false);
    }
  };

  const onMove = (move: string) =>
    handle(async () => {
      const res = await makeMove(conn, game.id, move, game.ply);
      apply(res);
    });

  const onUndo = () =>
    handle(async () => {
      apply(await undoMove(conn, game.id, game.ply));
    });

  const onHint = () =>
    handle(async () => {
      setHint((await getHint(conn, game.id)).hint);
    });

  const onResign = () =>
    Alert.alert('Alistu?', `${colorName(actor)} alistub ja mäng lõpeb.`, [
      { text: 'Tühista', style: 'cancel' },
      {
        text: 'Alistu',
        style: 'destructive',
        onPress: () => handle(async () => apply(await resign(conn, game.id, vsComputer ? undefined : actor))),
      },
    ]);

  const onOfferDraw = () =>
    handle(async () => {
      const res = await draw(conn, game.id, 'offer', vsComputer ? undefined : actor);
      apply(res);
      if (res.status === 'declined') setNotice('Vastane keeldus viigist.');
      if (res.status === 'pending') setNotice('Viigipakkumine ootab vastust.');
    });

  // Ootel pakkumisele vastab pool, kes seda ei teinud.
  const responder: Color | null = game.drawOffer ? other(game.drawOffer) : null;
  const onAcceptDraw = () => handle(async () => apply(await draw(conn, game.id, 'offer', responder ?? undefined)));
  const onDeclineDraw = () => handle(async () => apply(await draw(conn, game.id, 'decline', responder ?? undefined)));

  const onAttach = () =>
    handle(async () => {
      const boards = (await listBoards(conn)).filter((b) => b.online);
      if (boards.length === 0) {
        setNotice('Ühtegi lauda pole võrgus.');
        return;
      }
      Alert.alert('Vii mäng lauale', undefined, [
        ...boards.map((b) => ({
          text: b.id,
          onPress: () =>
            handle(async () => {
              await attachBoard(conn, b.id, game.id);
              setNotice(`Mäng on laual ${b.id}. Pane nupud laual samasse seisu.`);
            }),
        })),
        { text: 'Tühista', style: 'cancel' as const },
      ]);
    });

  const status = over
    ? resultText(game.result)
    : game.aiThinking
      ? 'Arvuti mõtleb…'
      : vsComputer
        ? game.turn === game.humanColor
          ? 'Sinu käik'
          : 'Vastase käik'
        : `${colorName(game.turn)} käib`;

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: game.puzzle ? game.puzzle.title : vsComputer ? `${OPPONENTS[game.opponent]} · ${LEVELS[game.level ?? 'medium']}` : 'Kaks inimest',
        }}
      />

      <Row style={{ justifyContent: 'space-between' }}>
        <Row>
          {game.aiThinking && <ActivityIndicator color={colors.primary} />}
          <Title>{status}</Title>
        </Row>
        <Muted>{live ? '● otse' : '○ ühendan…'}</Muted>
      </Row>

      {game.clock && <Clock clock={game.clock} running={!over} />}

      <Board
        pieces={game.pieces}
        legalMoves={myTurn ? game.legalMoves : []}
        orientation={vsComputer ? game.humanColor : 'white'}
        lastMove={game.lastMove}
        hint={hint}
        disabled={!myTurn || busy}
        onMove={onMove}
      />

      {notice && <Warning>{notice}</Warning>}

      {game.puzzle && (
        <Card>
          <Text>
            {game.puzzle.state === 'solving' && `Leia parim käik (${game.puzzle.found}/${game.puzzle.goalMoves}).`}
            {game.puzzle.state === 'solved' && 'Lahendatud!'}
            {game.puzzle.state === 'failed' && `Vale käik. Lahendus: ${game.puzzle.solution?.join(', ') ?? '–'}`}
          </Text>
        </Card>
      )}

      {aiMove?.reason && !game.puzzle && (
        <Card>
          <Muted>
            Arvuti käik {aiMove.move}
            {aiMove.source === 'claude' ? ' (Claude)' : ''}
          </Muted>
          <Text>{aiMove.reason}</Text>
        </Card>
      )}

      {!over && game.drawOffer && game.drawOffer !== (vsComputer ? game.humanColor : null) && (
        <Card>
          <Text>{colorName(game.drawOffer)} pakub viiki.</Text>
          <Row>
            <Button title="Võta vastu" onPress={onAcceptDraw} disabled={busy} style={{ flex: 1 }} />
            <Button variant="secondary" title="Keeldu" onPress={onDeclineDraw} disabled={busy} style={{ flex: 1 }} />
          </Row>
        </Card>
      )}

      {!over && (
        <Row>
          <Button variant="secondary" title="Vihje" onPress={onHint} disabled={!myTurn || busy} style={{ flex: 1 }} />
          {game.canUndo && <Button variant="secondary" title="Võta tagasi" onPress={onUndo} disabled={busy || game.aiThinking} style={{ flex: 1 }} />}
        </Row>
      )}
      {!over && !game.puzzle && (
        <Row>
          {!game.drawOffer && <Button variant="secondary" title="Paku viiki" onPress={onOfferDraw} disabled={busy} style={{ flex: 1 }} />}
          <Button variant="danger" title="Alistu" onPress={onResign} disabled={busy} style={{ flex: 1 }} />
        </Row>
      )}
      {!over && <Button variant="secondary" title="Mängi füüsilisel laual" onPress={onAttach} disabled={busy} />}

      {over && (
        <Card>
          <Title>{resultText(game.result)}</Title>
          <Button title="Ülevaade ja analüüs" onPress={() => router.push(`/game/${game.id}/review`)} />
          <Button variant="secondary" title="Uus mäng" onPress={() => router.replace('/new-game')} />
        </Card>
      )}
      {!over && game.history.length > 0 && (
        <Button variant="secondary" title="Analüüs" onPress={() => router.push(`/game/${game.id}/review`)} />
      )}

      {game.history.length > 0 && <Muted>Käigud: {game.history.join(' ')}</Muted>}
    </Screen>
  );
}

/**
 * Push-teavitused: äpp taustale ja mäng käib → registreeri; esiplaanile →
 * eemalda. Registreering on serveri mälus, seega tehakse see iga kord uuesti.
 */
function usePushWhileInBackground(game: Game | null, pushAvailable: boolean) {
  const conn = useConnection();
  const latest = useRef(game);
  latest.current = game;
  const registered = useRef<{ gameId: string; token: string } | null>(null);

  useEffect(() => {
    if (!pushAvailable) return;
    const sub = AppState.addEventListener('change', async (state) => {
      const g = latest.current;
      if (state === 'background' && g && g.result?.status === 'ongoing') {
        const token = await getPushToken();
        if (!token) return;
        try {
          await registerPush(conn, g.id, {
            token,
            // Arvuti vastu jäetakse värv ära (siis inimese värv); kahe inimese mängus ainult lõpu teade.
            ...(g.opponent === 'none' ? { events: ['end' as const] } : {}),
            ...platformFields(),
          });
          registered.current = { gameId: g.id, token };
        } catch {
          // Teavitus pole kriitiline.
        }
      } else if (state === 'active' && registered.current) {
        const { gameId, token } = registered.current;
        registered.current = null;
        unregisterPush(conn, gameId, token).catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, [conn, pushAvailable]);
}
