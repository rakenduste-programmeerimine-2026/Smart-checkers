/**
 * Mängu seis koos otseuuendustega.
 *
 * Ekraanil on avatud üks SSE ühendus (`GET /api/games/:id/events`, päisega
 * `Authorization`). Sündmus `game` on sama kujuga `{ game, aiMove }` mis tavaline
 * päring. Ühendus suletakse ekraanilt lahkudes. Katkemisel küsitakse seis
 * ETag-iga üle (`If-None-Match`, 304 = muutust pole) ja ühendatakse 3 s pärast
 * uuesti (server soovitab `retry: 3000`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import EventSource from 'react-native-sse';
import { ApiError, authHeaders, requestWithEtag, type Connection } from '../api/client';
import type { AiMove, Game, GameResponse } from '../api/types';

const RETRY_MS = 3000;

export interface GameState {
  game: Game | null;
  /** Viimane AI käik koos põhjendusega (`aiMove.reason`). */
  aiMove: AiMove | null;
  error: ApiError | null;
  /** Kas SSE ühendus on praegu avatud. */
  live: boolean;
  /** Uus seis päringu vastusest (käik, tagasivõtt jne). */
  apply: (res: GameResponse | { game: Game }) => void;
  reload: () => Promise<void>;
}

export function useGame(conn: Connection, id: string): GameState {
  const [game, setGame] = useState<Game | null>(null);
  const [aiMove, setAiMove] = useState<AiMove | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [live, setLive] = useState(false);
  const etag = useRef<string | null>(null);

  const apply = useCallback((res: GameResponse | { game: Game }) => {
    setGame(res.game);
    if ('aiMove' in res && res.aiMove) setAiMove(res.aiMove);
    setError(null);
  }, []);

  const reload = useCallback(async () => {
    try {
      const res = await requestWithEtag<GameResponse>(conn, `/api/games/${encodeURIComponent(id)}`, etag.current);
      if (res) {
        etag.current = res.etag;
        apply(res.data);
      }
    } catch (err) {
      if (err instanceof ApiError) setError(err);
    }
  }, [conn, id, apply]);

  useEffect(() => {
    let closed = false;
    let source: EventSource<'game'> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      source = new EventSource<'game'>(`${conn.baseUrl}/api/games/${encodeURIComponent(id)}/events`, {
        headers: { ...authHeaders(conn), Accept: 'text/event-stream' },
        pollingInterval: RETRY_MS,
      });
      source.addEventListener('open', () => setLive(true));
      source.addEventListener('game', (event) => {
        if (!event.data) return;
        try {
          apply(JSON.parse(event.data) as GameResponse);
        } catch {
          // vigane sündmus: oota järgmist
        }
      });
      source.addEventListener('error', (event) => {
        setLive(false);
        source?.removeAllEventListeners();
        source?.close();
        source = null;
        const status = event.type === 'error' ? event.xhrStatus : 0;
        if (status === 401) {
          setError(new ApiError('Vale võti', 'unauthorized', 401));
          return;
        }
        if (status === 404) {
          setError(new ApiError('Mängu ei leitud', 'game_not_found', 404));
          return;
        }
        // Katkes või server on hõivatud (429/503): küsi seis üle ja proovi uuesti.
        void reload();
        if (!closed) retryTimer = setTimeout(connect, RETRY_MS);
      });
    };

    void reload();
    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      source?.removeAllEventListeners();
      source?.close();
      setLive(false);
    };
  }, [conn, id, apply, reload]);

  return { game, aiMove, error, live, apply, reload };
}
