/** Abifunktsioonid käikude ja ruutude jaoks. Käik on kujul `c3-d4` või `c3:e5:g7`. */
import type { Color, GameResult } from '../api/types';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function moveSquares(move: string): string[] {
  return move.split(/[-:]/);
}

export function moveFrom(move: string): string {
  return moveSquares(move)[0];
}

export function moveTo(move: string): string {
  const squares = moveSquares(move);
  return squares[squares.length - 1];
}

export function isDark(square: string): boolean {
  const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rank = Number(square.slice(1));
  return (file + rank) % 2 === 1;
}

export const colorName = (c: Color) => (c === 'white' ? 'Valge' : 'Must');
export const other = (c: Color): Color => (c === 'white' ? 'black' : 'white');

const REASONS: Record<string, string> = {
  'no-moves': 'käike pole',
  time: 'aeg sai otsa',
  resign: 'alistumine',
  puzzle: 'ülesanne',
  'king-moves': '15 tammikäiku',
  repetition: 'seis kordus',
  'lone-king': 'üksik tamm',
  agreement: 'kokkulepe',
};

export function resultText(result: GameResult | undefined): string {
  if (!result || result.status === 'ongoing' || !result.status) return 'Mäng käib';
  const reason = result.reason ? ` (${REASONS[result.reason] ?? result.reason})` : '';
  if (result.status === 'draw') return `Viik${reason}`;
  return `${colorName(result.winner ?? 'white')} võitis${reason}`;
}

export const LEVELS = { beginner: 'Algaja', medium: 'Keskmine', strong: 'Tugev' } as const;
export const OPPONENTS = { engine: 'Arvuti (mootor)', claude: 'Claude', none: 'Inimene' } as const;

export const BOARD_STATES: Record<string, string> = {
  'no-game': 'mängu pole',
  'waiting-board': 'ootab laua ühendust',
  setup: 'pane nupud seisu',
  'pending-move': 'ootab käiku laual',
  'ai-thinking': 'arvuti mõtleb',
  play: 'mäng käib',
  'game-over': 'mäng läbi',
  menu: 'menüü',
  replay: 'kordus',
  diagnostics: 'sensorite test',
};
