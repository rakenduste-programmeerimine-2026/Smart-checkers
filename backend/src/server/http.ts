/** HTTP vead ja sisendi kontroll. */
import type { z } from 'zod';

/**
 * Masinloetavad veakoodid. Äpp otsustab koodi järgi, mida teha; `error` on
 * inimesele näidatav eestikeelne tekst.
 */
export const ERROR_CODES = [
  'invalid_input',
  'unauthorized',
  'forbidden',
  'not_found',
  'route_not_found',
  'game_not_found',
  'player_not_found',
  'puzzle_not_found',
  'board_not_found',
  'conflict',
  'stale',
  'game_over',
  'ai_turn',
  'ai_thinking',
  'nothing_to_undo',
  'no_draw_offer',
  'name_taken',
  'too_large',
  'unsupported_media_type',
  'illegal_move',
  'invalid_pdn',
  'rate_limited',
  'limit_reached',
  'unavailable',
  'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Vaikimisi kood HTTP staatuse järgi. */
export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 400:
      return 'invalid_input';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 413:
      return 'too_large';
    case 415:
      return 'unsupported_media_type';
    case 422:
      return 'illegal_move';
    case 429:
      return 'rate_limited';
    case 503:
      return 'unavailable';
    default:
      return status >= 500 ? 'internal' : 'invalid_input';
  }
}

export class HttpError extends Error {
  readonly code: ErrorCode;
  constructor(
    readonly statusCode: number,
    message: string,
    code?: ErrorCode,
  ) {
    super(message);
    this.code = code ?? codeForStatus(statusCode);
  }
}

export function parse<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpError(400, `Vigane sisend: ${issue?.path.map(String).join('.') || 'body'} ${issue?.message ?? ''}`.trim());
  }
  return result.data;
}
