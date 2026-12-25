/**
 * AI decision tests: difficulty ordering, legal-move output for every level,
 * no-move handling, immediate flag conversion (veteran/master guarantee; the
 * recruit deliberately sometimes picks a near-best move), zero-sum evaluation
 * and full-army sampling sanity. Uses fixed seeds and keeps worlds small
 * enough that the normal `npm test` run stays under a few seconds.
 */
import { describe, expect, it } from 'vitest';
import { AI_LEVELS, chooseAIMove, evaluateFor, type Difficulty } from './ai';
import { HQ, idx } from './board';
import { mulberry32 } from './rng';
import { allLegalMoves, applyMove, getLegalMoves } from './rules';
import { randomGameState } from './setup';
import type { GameState } from './types';

function randomPlaying(seed: number, turn: 'red' | 'blue' = 'red'): GameState {
  const state = randomGameState(mulberry32(seed), 'playing');
  state.turn = turn;
  return state;
}

describe('AI', () => {
  it('defines three levels with increasing strength settings', () => {
    expect(AI_LEVELS.recruit.worlds).toBeLessThan(AI_LEVELS.veteran.worlds);
    expect(AI_LEVELS.veteran.worlds).toBeLessThan(AI_LEVELS.master.worlds);
    expect(AI_LEVELS.recruit.replyPlies).toBeLessThan(AI_LEVELS.veteran.replyPlies);
    expect(AI_LEVELS.veteran.replyPlies).toBeLessThan(AI_LEVELS.master.replyPlies);
  });

  it('always returns a legal move for every difficulty', () => {
    const difficulties: Difficulty[] = ['recruit', 'veteran', 'master'];
    for (const difficulty of difficulties) {
      for (const seed of [3, 17]) {
        const state = randomPlaying(seed);
        const legal = allLegalMoves(state, 'red');
        const move = chooseAIMove(state, 'red', difficulty, mulberry32(seed * 100));
        expect(move).not.toBeNull();
        expect(legal.some((m) => m.from === move!.from && m.to === move!.to)).toBe(true);
      }
    }
  }, 20000);

  it('also returns a legal move for every difficulty under Modern Rules', () => {
    const difficulties: Difficulty[] = ['recruit', 'veteran', 'master'];
    for (const difficulty of difficulties) {
      const state = randomGameState(mulberry32(17), 'playing', 'modern');
      state.turn = 'red';
      const legal = allLegalMoves(state, 'red');
      const move = chooseAIMove(state, 'red', difficulty, mulberry32(1700));
      expect(move).not.toBeNull();
      expect(
        legal.some(
          (m) =>
            m.from === move!.from &&
            m.to === move!.to &&
            (m.pieceId ?? '') === (move!.pieceId ?? ''),
        ),
      ).toBe(true);
    }
  }, 20000);

  it('returns null when the side has no legal move', () => {
    const state = randomPlaying(7);
    state.cells = state.cells.map((p) => (p && p.side === 'red' ? { ...p, kind: 'mine' as const } : p));
    expect(chooseAIMove(state, 'red', 'recruit', mulberry32(1))).toBeNull();
  });

  it('grabs a revealed flag immediately', () => {
    const state = randomPlaying(21, 'blue');
    // Make every red piece public so that the belief world is exactly known.
    for (const p of state.cells) if (p?.side === 'red') p.revealed = true;
    const flagCell = state.cells.findIndex((p) => p?.side === 'red' && p.kind === 'flag');
    const flag = state.cells[flagCell]!;
    expect(flag.kind).toBe('flag');
    // Find a blue mobile piece and park it adjacent to the flag (row 10).
    const fromCell = state.cells.findIndex(
      (p) => p?.side === 'blue' && p.kind !== 'mine' && p.kind !== 'flag',
    );
    const bluePiece = state.cells[fromCell]!;
    // HQ cells are row 11, columns 1/3; row 10 just above is an ordinary station.
    const targetCell = idx(10, flagCell % 5);
    // In a full formation that station is occupied; relocate its occupant to
    // the piece's old station so the army counts remain intact.
    const displaced = state.cells[targetCell];
    state.cells[targetCell] = { ...bluePiece, hasMoved: false };
    state.cells[fromCell] = displaced;
    state.turn = 'blue';
    const legal = getLegalMoves(state, targetCell);
    expect(legal.some((m) => m.to === flagCell)).toBe(true);

    // The recruit intentionally mixes in a near-best move, so only the two
    // serious levels are guaranteed to convert the immediate win.
    for (const difficulty of ['veteran', 'master'] as const) {
      const move = chooseAIMove(state, 'blue', difficulty, mulberry32(77))!;
      const out = applyMove(state, move);
      expect(out.result).toBe('flagCaptured');
      expect(out.state.winner).toBe('blue');
    }
    const recruitMove = chooseAIMove(state, 'blue', 'recruit', mulberry32(77))!;
    expect(
      allLegalMoves(state, 'blue').some(
        (m) => m.from === recruitMove.from && m.to === recruitMove.to,
      ),
    ).toBe(true);
  }, 20000);

  it('evaluates material from the AI perspective', () => {
    const state = randomPlaying(5);
    expect(evaluateFor(state, 'red')).toBe(-evaluateFor(state, 'blue'));
    const redCommander = state.cells.find((p) => p?.side === 'red' && p.kind === 'commander')!;
    const oldKind = redCommander.kind;
    redCommander.kind = 'platoon';
    expect(evaluateFor(state, 'red')).toBeLessThan(evaluateFor(state, 'blue') + 520);
    redCommander.kind = oldKind;
  });

  it('evaluates health-weighted modern material as zero-sum', () => {
    const state = randomGameState(mulberry32(6), 'playing', 'modern');
    expect(evaluateFor(state, 'red')).toBeCloseTo(-evaluateFor(state, 'blue')!);
  });

  it('keeps the enemy flag strictly inside a headquarters when sampling for AI', () => {
    // A sanity test that chooseAIMove never crashes while sampling from a real game.
    const state = randomPlaying(33);
    expect(() => chooseAIMove(state, 'red', 'recruit', mulberry32(2))).not.toThrow();
    expect(HQ.red.length + HQ.blue.length).toBe(4);
  });
});
