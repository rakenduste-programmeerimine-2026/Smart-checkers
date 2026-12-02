/**
 * Salvestamise ja taastamise juhuslik test: iga mängu olek peab pärast
 * toRecord → JSON → restore jääma samaks (tulemus, ajalugu, viigipakkumine,
 * kell, mängijad, tagasivõtu võimalus).
 */
import { describe, expect, it } from 'vitest';
import { createEngineOpponent } from '../../src/ai/opponent.js';
import { legalMoves, positionKey } from '../../src/game/rules.js';
import { GameStore, type Game } from '../../src/server/games.js';

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const engine = createEngineOpponent(() => 0);

const view = (s: GameStore, g: Game) => ({
  history: g.history,
  position: positionKey(g.position),
  result: s.result(g),
  drawOffer: g.drawOffer,
  ending: g.ending,
  players: g.players,
  canUndo: s.canUndo(g),
  opponent: g.opponent,
  humanColor: g.humanColor,
  level: g.level,
  clock: g.clock ? { initialMs: g.clock.initialMs, white: s.remaining(g, 'white'), black: s.remaining(g, 'black') } : null,
});

describe('salvestamine ja taastamine', () => {
  it('taastatud mäng on sama mis enne', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const random = rng(seed);
      let t = 1_000_000;
      const now = () => new Date(t);
      const s = new GameStore({ engine, claude: engine }, () => {}, { now });
      const game = s.create({
        opponent: null,
        level: 'medium',
        humanColor: 'white',
        ...(random() < 0.5 ? { clockMs: 300_000 } : {}),
        ...(random() < 0.5 ? { players: { white: 'p1', black: 'p2' } } : {}),
      });
      const steps = Math.floor(random() * 60);
      for (let i = 0; i < steps && !s.isOver(game); i++) {
        t += Math.floor(random() * 5000);
        const r = random();
        if (r < 0.8) {
          const moves = legalMoves(game.position);
          s.play(game, moves[Math.floor(random() * moves.length)]!);
        } else if (r < 0.88) s.undo(game);
        else if (r < 0.95) s.offerDraw(game, game.position.turn);
        else if (r < 0.97) s.declineDraw(game, game.position.turn === 'white' ? 'black' : 'white');
        else s.resign(game, game.position.turn);
      }
      const before = view(s, game);
      const record = JSON.parse(JSON.stringify(s.toRecord(game)));
      const s2 = new GameStore({ engine, claude: engine }, () => {}, { now });
      const restored = s2.restore(record);
      expect(view(s2, restored), `seed ${seed}`).toEqual(before);
    }
  });
});
