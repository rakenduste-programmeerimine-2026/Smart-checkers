/**
 * Äpi tüübid. Põhi tuleb serveri OpenAPI kirjeldusest (`schema.d.ts`, genereeri
 * käsuga `npm run generate:api`); siin on täpsemaks tehtud väljad, mille
 * skeem jätab lahtiseks (kell, mängijad, ülesanne).
 */
import type { components } from './schema';

type Schemas = components['schemas'];

export type Color = 'white' | 'black';
export type Opponent = 'claude' | 'engine' | 'none';
export type Level = 'beginner' | 'medium' | 'strong';
export type ErrorCode = Schemas['Error']['code'];

export type Piece = Required<Schemas['Piece']>;
export type MoveDetail = Schemas['MoveDetail'];
export type GameResult = Schemas['Result'];

export interface Clock {
  initialMs: number;
  white: number;
  black: number;
  running: Color | null;
}

export interface GamePuzzle {
  id: string;
  title: string;
  state: 'solving' | 'solved' | 'failed';
  found: number;
  goalMoves: number;
  solution: string[] | null;
}

export interface Game extends Omit<Schemas['Game'], 'clock' | 'players' | 'puzzle' | 'pieces'> {
  id: string;
  ply: number;
  turn: Color;
  pieces: Piece[];
  legalMoves: string[];
  history: string[];
  canUndo: boolean;
  aiThinking: boolean;
  opponent: Opponent;
  humanColor: Color;
  result: GameResult;
  createdAt?: string;
  clock: Clock | null;
  players: { white: string | null; black: string | null };
  puzzle: GamePuzzle | null;
}

export type AiMove = Schemas['AiMove'];

/** Mängu vastus: tavaline päring, käik ja SSE sündmus `game` on sama kujuga. */
export interface GameResponse {
  game: Game;
  aiMove?: AiMove | null;
  duplicate?: boolean;
  status?: 'accepted' | 'declined' | 'pending' | 'over';
}

export interface ServerInfo {
  name: string;
  version: string;
  apiVersion: number;
  authRequired: boolean;
  claudeAvailable: boolean;
  pushAvailable: boolean;
  platforms?: string[];
  features: string[];
  limits: {
    requestsPerMinute: number;
    aiRequestsPerMinute: number;
    clockMinutesMax: number;
    streamsPerGame: number;
    streamsTotal: number;
    playerNameMax: number;
  };
}

export interface GameSummary {
  id: string;
  meta: { event?: string; white?: string; black?: string; startedAt?: string };
  moveCount: number;
  result: GameResult;
  /** Kahe inimese mängus `null`. */
  opponent: Opponent | null;
  players: { white: string | null; black: string | null };
}

export interface PlayerStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
}

export interface Player {
  id: string;
  name: string;
  rating: number;
  bestRating: number;
  rank: number;
  title: string;
  createdAt?: string;
  stats: PlayerStats;
  history?: { at: string; rating: number; gameId: string }[];
}

export type MoveClass = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder' | 'forced';

export interface Review {
  moves: { ply: number; color: Color; move: string; best: string; loss: number; score: number; classification: MoveClass }[];
  summary: Record<Color, { accuracy: number; inaccuracies: number; mistakes: number; blunders: number }>;
  /** Poolkäikude numbrid, kus tehti viga või suur viga. */
  keyMoments: number[];
}

export interface Analysis {
  turn: Color;
  score: number;
  depth: number;
  summary: string;
  bestMoves: (MoveDetail & { score: number })[];
}

export interface PuzzleSummary {
  id: string;
  title: string;
  difficulty: 'easy' | 'medium' | 'hard' | string;
  turn: Color;
  source: { kind: string; gameId?: string };
}

export interface BoardStatus {
  id: string;
  gameId: string | null;
  mask: number | null;
  boardPly: number;
  state: string;
  online: boolean;
  lastSeenAt: string | null;
  match: { seat: Color; peerId: string; peerOnline: boolean } | null;
  settings?: { opponent: Opponent; level: Level; humanColor: Color; clockMinutes: number; playerId: string | null };
}

export type BoardDisplay = Schemas['BoardDisplay'];

export interface BoardHealth {
  online: boolean;
  requests: number;
  avgIntervalMs: number | null;
  maxGapMs: number | null;
  disconnects: number;
  log: unknown[];
  sensors: { seen: number; flickering: string[] };
}
