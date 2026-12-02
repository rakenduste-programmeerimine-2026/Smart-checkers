/** Kõik serveri teed, mida äpp kasutab (vt frontend/README.md "Ekraanid ja API"). */
import { request, type Connection } from './client';
import type {
  Analysis,
  BoardDisplay,
  BoardHealth,
  BoardStatus,
  Color,
  Game,
  GameResponse,
  GameSummary,
  Level,
  Opponent,
  Player,
  PuzzleSummary,
  Review,
  ServerInfo,
} from './types';

const enc = encodeURIComponent;

// Seaded

export async function getInfo(conn: Connection): Promise<ServerInfo> {
  return request<ServerInfo>(conn, '/api/info');
}

/** `true`, kui server saab mänge salvestada (`GET /ready` annab muidu 503). */
export async function getReady(conn: Connection): Promise<boolean> {
  try {
    await request(conn, '/ready');
    return true;
  } catch {
    return false;
  }
}

// Mängud

export interface NewGame {
  opponent: Opponent;
  level: Level;
  humanColor: Color;
  clockMinutes: number;
  players?: { white?: string; black?: string };
}

export async function createGame(conn: Connection, body: NewGame): Promise<GameResponse> {
  return request<GameResponse>(conn, '/api/games', { method: 'POST', body });
}

export async function getGame(conn: Connection, id: string): Promise<GameResponse> {
  return request<GameResponse>(conn, `/api/games/${enc(id)}`);
}

export async function listGames(
  conn: Connection,
  filter: { status?: 'ongoing' | 'finished'; opponent?: Opponent; playerId?: string; limit?: number } = {},
): Promise<GameSummary[]> {
  const params = Object.entries(filter)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${enc(String(v))}`)
    .join('&');
  const res = await request<{ games: GameSummary[] }>(conn, `/api/games${params ? `?${params}` : ''}`);
  return res.games;
}

export async function makeMove(conn: Connection, id: string, move: string, expectedPly: number): Promise<GameResponse> {
  return request<GameResponse>(conn, `/api/games/${enc(id)}/moves`, { method: 'POST', body: { move, expectedPly } });
}

export async function undoMove(conn: Connection, id: string, expectedPly: number): Promise<GameResponse> {
  return request<GameResponse>(conn, `/api/games/${enc(id)}/undo`, { method: 'POST', body: { expectedPly } });
}

export async function getHint(conn: Connection, id: string): Promise<{ hint: string; detail: { from?: string; path?: string[] } }> {
  return request(conn, `/api/games/${enc(id)}/hint`, { method: 'POST', body: {} });
}

export async function resign(conn: Connection, id: string, color?: Color): Promise<GameResponse> {
  return request<GameResponse>(conn, `/api/games/${enc(id)}/resign`, { method: 'POST', body: color ? { color } : {} });
}

export async function draw(conn: Connection, id: string, action: 'offer' | 'decline', color?: Color): Promise<GameResponse> {
  return request<GameResponse>(conn, `/api/games/${enc(id)}/draw`, { method: 'POST', body: color ? { action, color } : { action } });
}

export async function getReview(conn: Connection, id: string): Promise<Review> {
  return (await request<{ review: Review }>(conn, `/api/games/${enc(id)}/review`)).review;
}

export async function getAnalysis(conn: Connection, id: string): Promise<Analysis> {
  return (await request<{ analysis: Analysis }>(conn, `/api/games/${enc(id)}/analysis`)).analysis;
}

export async function getPdn(conn: Connection, id: string): Promise<string> {
  return request<string>(conn, `/api/games/${enc(id)}/pdn`, { text: true, headers: { Accept: 'application/x-pdn' } });
}

// Push-teavitused

export interface PushRegistration {
  token: string;
  color?: Color;
  events?: ('turn' | 'end')[];
  platform?: 'ios' | 'android';
  channelId?: string;
}

export async function registerPush(conn: Connection, id: string, body: PushRegistration): Promise<void> {
  await request(conn, `/api/games/${enc(id)}/push`, { method: 'POST', body });
}

export async function unregisterPush(conn: Connection, id: string, token: string): Promise<void> {
  await request(conn, `/api/games/${enc(id)}/push`, { method: 'DELETE', body: { token } });
}

// Mängijad

export async function listPlayers(conn: Connection): Promise<Player[]> {
  return (await request<{ players: Player[] }>(conn, '/api/players')).players;
}

export async function getPlayer(conn: Connection, id: string): Promise<Player> {
  return (await request<{ player: Player }>(conn, `/api/players/${enc(id)}`)).player;
}

export async function createPlayer(conn: Connection, name: string): Promise<Player> {
  return (await request<{ player: Player }>(conn, '/api/players', { method: 'POST', body: { name } })).player;
}

export async function renamePlayer(conn: Connection, id: string, name: string): Promise<Player> {
  return (await request<{ player: Player }>(conn, `/api/players/${enc(id)}`, { method: 'PATCH', body: { name } })).player;
}

export async function deletePlayer(conn: Connection, id: string): Promise<void> {
  await request(conn, `/api/players/${enc(id)}`, { method: 'DELETE' });
}

// Ülesanded

export async function listPuzzles(conn: Connection): Promise<PuzzleSummary[]> {
  return (await request<{ puzzles: PuzzleSummary[] }>(conn, '/api/puzzles')).puzzles;
}

export async function startPuzzle(conn: Connection, id: string, playerId?: string): Promise<GameResponse> {
  return request<GameResponse>(conn, `/api/puzzles/${enc(id)}/start`, { method: 'POST', body: playerId ? { playerId } : {} });
}

/** Teeb lõppenud mängu vigadest uued ülesanded. */
export async function puzzlesFromGame(conn: Connection, gameId: string): Promise<{ id: string; title: string }[]> {
  return (await request<{ puzzles: { id: string; title: string }[] }>(conn, `/api/games/${enc(gameId)}/puzzles`, { method: 'POST', body: {} }))
    .puzzles;
}

// Füüsilised lauad

export async function listBoards(conn: Connection): Promise<BoardStatus[]> {
  return (await request<{ boards: BoardStatus[] }>(conn, '/api/boards')).boards;
}

export async function getBoard(conn: Connection, id: string): Promise<{ board: BoardStatus; display: BoardDisplay }> {
  return request(conn, `/api/board/${enc(id)}`);
}

export async function getBoardHealth(conn: Connection, id: string): Promise<BoardHealth> {
  return (await request<{ health: BoardHealth }>(conn, `/api/board/${enc(id)}/health`)).health;
}

export async function attachBoard(conn: Connection, boardId: string, gameId: string): Promise<{ board: BoardStatus }> {
  return request(conn, `/api/board/${enc(boardId)}/attach`, { method: 'POST', body: { gameId } });
}

export async function createMatch(
  conn: Connection,
  white: string,
  black: string,
  clockMinutes = 0,
): Promise<{ gameId: string; boards: BoardStatus[] }> {
  return request(conn, '/api/matches', { method: 'POST', body: { white, black, clockMinutes } });
}

export type { Game };
