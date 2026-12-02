/**
 * Mängu ülevaade ja analüüs: `GET /api/games/:id/review`, `GET /api/games/:id/analysis`.
 * PDN eksport: `GET /api/games/:id/pdn`. Vigadest ülesanded: `POST /api/games/:id/puzzles`.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Share, Text, View } from 'react-native';
import { getAnalysis, getGame, getPdn, getReview, puzzlesFromGame } from '../../../api/endpoints';
import type { Analysis, Game, MoveClass, Review } from '../../../api/types';
import { Button, Card, Loading, Muted, Row, Screen, Title, Warning, colors } from '../../../components/ui';
import { colorName, resultText } from '../../../lib/moves';
import { showError, useConnection } from '../../../lib/settings';

const CLASS: Record<MoveClass, { label: string; color: string }> = {
  best: { label: 'Parim', color: '#2F7D32' },
  good: { label: 'Hea', color: '#5E9E4B' },
  inaccuracy: { label: 'Ebatäpsus', color: '#B08900' },
  mistake: { label: 'Viga', color: '#D0661E' },
  blunder: { label: 'Suur viga', color: colors.danger },
  forced: { label: 'Sunnitud', color: colors.muted },
};

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const conn = useConnection();
  const [game, setGame] = useState<Game | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [g, r, a] = await Promise.all([getGame(conn, id), getReview(conn, id), getAnalysis(conn, id)]);
        setGame(g.game);
        setReview(r);
        setAnalysis(a);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    })();
  }, [conn, id]);

  if (error) return <Screen><Warning>{error}</Warning></Screen>;
  if (!game || !review) return <Loading />;

  const over = game.result?.status !== 'ongoing';

  const sharePdn = async () => {
    try {
      await Share.share({ message: await getPdn(conn, id), title: 'Mäng PDN-ina' });
    } catch (err) {
      showError(err);
    }
  };

  const makePuzzles = async () => {
    setBusy(true);
    try {
      const made = await puzzlesFromGame(conn, id);
      if (made.length === 0) showError(new Error('Selles mängus polnud vigu, millest ülesannet teha.'), 'Ülesandeid ei tekkinud');
      else router.push('/puzzles');
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Title>{resultText(game.result)}</Title>
        {(['white', 'black'] as const).map((c) => {
          const s = review.summary[c];
          return (
            <Text key={c}>
              {colorName(c)}: täpsus {s.accuracy}% · ebatäpsusi {s.inaccuracies} · vigu {s.mistakes} · suuri vigu {s.blunders}
            </Text>
          );
        })}
      </Card>

      {analysis && (
        <Card>
          <Title>Praegune seis</Title>
          <Text>{analysis.summary}</Text>
          <Muted>
            Hinnang {analysis.score > 0 ? '+' : ''}
            {analysis.score} ({colorName(analysis.turn)} vaatest, sügavus {analysis.depth})
          </Muted>
          {!over && analysis.bestMoves.map((m) => <Text key={m.move}>{m.move} ({m.score})</Text>)}
        </Card>
      )}

      <Card>
        <Title>Käigud</Title>
        {review.moves.length === 0 && <Muted>Käike pole.</Muted>}
        {review.moves.map((m) => {
          const cls = CLASS[m.classification] ?? CLASS.good;
          const key = review.keyMoments.includes(m.ply);
          return (
            <View key={m.ply} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 2 }}>
              <Text style={{ fontWeight: key ? '700' : '400', flexShrink: 1 }}>
                {Math.floor(m.ply / 2) + 1}
                {m.color === 'white' ? '.' : '…'} {m.move}
                {m.best !== m.move && m.classification !== 'best' ? `  (parem ${m.best})` : ''}
              </Text>
              <Text style={{ color: cls.color }}>{cls.label}</Text>
            </View>
          );
        })}
      </Card>

      <Row>
        <Button variant="secondary" title="Jaga PDN" onPress={sharePdn} style={{ flex: 1 }} />
        {over && <Button variant="secondary" title="Tee vigadest ülesanded" onPress={makePuzzles} loading={busy} style={{ flex: 1 }} />}
      </Row>
      <Button variant="secondary" title="Ava mängulaud" onPress={() => router.push(`/game/${id}`)} />
    </Screen>
  );
}
