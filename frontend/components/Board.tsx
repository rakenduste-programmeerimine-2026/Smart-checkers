/**
 * Kabelaud. Joonistab `pieces`, tõstab esile viimase käigu (`lastMove`) ja
 * vihje. Puudutus valib nupu, millel on seaduslik käik (`legalMoves`), teine
 * puudutus valib sihtruudu. Kui samale ruudule viib mitu löögiteed, küsitakse,
 * milline neist.
 */
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { Color, MoveDetail, Piece } from '../api/types';
import { FILES, isDark, moveFrom, moveSquares, moveTo } from '../lib/moves';
import { colors } from './ui';

interface Props {
  pieces: Piece[];
  legalMoves: string[];
  /** Laud on selle värvi poolt vaadatuna (oma nupud all). */
  orientation: Color;
  lastMove?: MoveDetail | null;
  hint?: string | null;
  disabled?: boolean;
  onMove?: (move: string) => void;
}

export function Board({ pieces, legalMoves, orientation, lastMove, hint, disabled, onMove }: Props) {
  const { width } = useWindowDimensions();
  const size = Math.min(width - 28, 480);
  const cell = size / 8;
  const [selected, setSelected] = useState<string | null>(null);

  const bySquare = useMemo(() => new Map(pieces.map((p) => [p.square, p])), [pieces]);
  const movable = useMemo(() => new Set(legalMoves.map(moveFrom)), [legalMoves]);
  const targets = useMemo(
    () => new Set(selected ? legalMoves.filter((m) => moveFrom(m) === selected).map(moveTo) : []),
    [legalMoves, selected],
  );
  const lastSquares = useMemo(() => new Set(lastMove?.move ? moveSquares(lastMove.move) : []), [lastMove]);
  const hintSquares = useMemo(() => new Set(hint ? moveSquares(hint) : []), [hint]);

  const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'white' ? FILES : [...FILES].reverse();

  const press = (square: string) => {
    if (disabled || !onMove) return;
    if (selected && targets.has(square)) {
      const options = legalMoves.filter((m) => moveFrom(m) === selected && moveTo(m) === square);
      setSelected(null);
      if (options.length === 1) onMove(options[0]);
      else
        Alert.alert('Vali löögitee', undefined, [
          ...options.map((m) => ({ text: m, onPress: () => onMove(m) })),
          { text: 'Tühista', style: 'cancel' as const },
        ]);
      return;
    }
    setSelected(movable.has(square) && square !== selected ? square : null);
  };

  return (
    <View style={{ width: size, height: size, alignSelf: 'center', borderWidth: 2, borderColor: colors.boardBorder }}>
      {ranks.map((rank) => (
        <View key={rank} style={styles.row}>
          {files.map((file) => {
            const square = `${file}${rank}`;
            const dark = isDark(square);
            const piece = bySquare.get(square);
            let background: string = dark ? colors.dark : colors.light;
            if (dark && lastSquares.has(square)) background = colors.lastMove;
            if (dark && hintSquares.has(square)) background = colors.hint;
            if (square === selected) background = colors.selected;
            return (
              <Pressable
                key={square}
                accessibilityLabel={piece ? `${square}, ${piece.color === 'white' ? 'valge' : 'must'}${piece.king ? ' tamm' : ''}` : square}
                onPress={() => press(square)}
                style={{ width: cell, height: cell, backgroundColor: background, alignItems: 'center', justifyContent: 'center' }}
              >
                {piece && (
                  <View
                    style={[
                      styles.piece,
                      {
                        width: cell * 0.78,
                        height: cell * 0.78,
                        borderRadius: cell,
                        backgroundColor: piece.color === 'white' ? colors.whitePiece : colors.blackPiece,
                        borderColor: movable.has(square) && !disabled && onMove ? colors.movable : colors.pieceBorder,
                      },
                    ]}
                  >
                    {piece.king && <Text style={[styles.king, { fontSize: cell * 0.4, color: piece.color === 'white' ? colors.blackPiece : colors.whitePiece }]}>♛</Text>}
                  </View>
                )}
                {!piece && targets.has(square) && <View style={[styles.dot, { width: cell * 0.3, height: cell * 0.3, borderRadius: cell }]} />}
                {file === files[0] && <Text style={[styles.coord, styles.rank]}>{rank}</Text>}
                {rank === ranks[7] && <Text style={[styles.coord, styles.file]}>{file}</Text>}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flex: 1 },
  piece: { borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  king: { fontWeight: 'bold' },
  dot: { backgroundColor: colors.movable, opacity: 0.8 },
  coord: { position: 'absolute', fontSize: 9, color: '#00000088' },
  rank: { top: 1, left: 2 },
  file: { bottom: 1, right: 3 },
});
