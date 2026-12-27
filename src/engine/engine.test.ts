/**
 * Pure rules-engine regression suite.
 *
 * Test groups mirror the maintenance map: board geometry, deployment/setup,
 * movement (rail, engineer BFS, camps, HQ, bridge), combat matrix and every
 * applyMove branch/reveal/end-condition, then state helpers. Tests build tiny
 * synthetic states with `makeState()` instead of rendering UI, so they are fast
 * and deterministic. When fixing a rule bug, add a focused case here first.
 */
import { describe, expect, it } from 'vitest';
import {
  ADJ,
  CAMPS,
  CELL_COUNT,
  HQ,
  RAIL_EDGES,
  RAIL_NODES,
  idx,
  isRailEdge,
  rowOf,
} from './board';
import { KIND_INFO, TOTAL_PIECES_PER_SIDE, createFullBag } from './pieces';
import { mulberry32 } from './rng';
import {
  applyMove,
  allLegalMoves,
  clampQuietMoveLimit,
  DEFAULT_QUIET_MOVE_LIMIT,
  getLegalMoves,
  hasAnyLegalMove,
  MAX_QUIET_MOVE_LIMIT,
  MAX_IDLE_PLIES,
  MIN_QUIET_MOVE_LIMIT,
  resign,
  resolveCombat,
} from './rules';
import {
  canPlaceKind,
  explainSwap,
  layoutsToState,
  randomGameState,
  randomLayout,
  trySwapSetup,
  validateLayout,
} from './setup';
import type { GameState, Kind, Piece, Side } from './types';

type Spec = [cell: number, side: Side, kind: Kind];

function makeState(specs: Spec[], turn: Side = 'red'): GameState {
  const cells: (Piece | null)[] = new Array(CELL_COUNT).fill(null);
  specs.forEach(([cell, side, kind], i) => {
    cells[cell] = {
      id: `${side}-${i}`,
      side,
      kind,
      revealed: false,
      hasMoved: false,
    };
  });
  return {
    cells,
    ruleset: 'classic',
    revealOnCombat: true,
    turn,
    phase: 'playing',
    winner: null,
    reason: null,
    moveNo: 0,
    idlePlies: 0,
    lastMove: null,
    dead: [],
  };
}

function destinationList(state: GameState, from: number): number[] {
  return getLegalMoves(state, from).map((m) => m.to);
}

describe('board geometry', () => {
  it('has 60 cells, 10 camps, four headquarters and 35 railway edges', () => {
    expect(CELL_COUNT).toBe(60);
    expect(CAMPS.size).toBe(10);
    expect(new Set([...HQ.red, ...HQ.blue]).size).toBe(4);
    expect(RAIL_EDGES.length).toBe(35);
    for (const [a, b] of RAIL_EDGES.map((e) => [e.a, e.b])) {
      expect(isRailEdge(a!, b!)).toBe(true);
      expect(RAIL_NODES.has(a!)).toBe(true);
      expect(rowOf(a!) === rowOf(b!) || a! % 5 === b! % 5).toBe(true);
    }
  });

  it('joins every orthogonal pair and adds diagonals only around camps', () => {
    expect(ADJ[idx(5, 2)]).toContain(idx(4, 2));
    expect(ADJ[idx(5, 2)]).toContain(idx(6, 2));
    expect(ADJ[idx(3, 2)]).toContain(idx(2, 1));
    expect(ADJ[idx(3, 2)]).toContain(idx(4, 3));
    // Diagonal without a camp at either end is not a road.
    expect(ADJ[idx(1, 1)]).not.toContain(idx(2, 2));
    expect(ADJ[idx(8, 0)]).toContain(idx(7, 1));
    // Symmetric adjacency.
    for (let a = 0; a < CELL_COUNT; a++) {
      for (const b of ADJ[a]!) expect(ADJ[b!]).toContain(a);
    }
  });
});

describe('deployment', () => {
  it('generates legal layouts for 400 consecutive seeds', () => {
    for (let seed = 1; seed <= 400; seed++) {
      const rng = mulberry32(seed);
      const red = randomLayout('red', rng);
      const blue = randomLayout('blue', rng);
      expect(() => validateLayout('red', red)).not.toThrow();
      expect(() => validateLayout('blue', blue)).not.toThrow();

      const flagCellsRed = red.map((k, i) => (k === 'flag' ? i : -1)).filter((i) => i >= 0);
      expect(flagCellsRed.length).toBe(1);
      expect(HQ.red).toContain(flagCellsRed[0]);
      expect(red.filter((k) => k !== null).length).toBe(TOTAL_PIECES_PER_SIDE);
      expect(HQ.red.every((c) => red[c] !== null)).toBe(true);
      // Camps are empty, mines in the last two rows, bombs off the front line.
      for (let cell = 0; cell < CELL_COUNT; cell++) {
        const kind = red[cell];
        if (kind) {
          expect(CAMPS.has(cell)).toBe(false);
          if (kind === 'mine') expect([10, 11]).toContain(rowOf(cell));
          if (kind === 'bomb') expect(rowOf(cell)).not.toBe(6);
        }
      }
      expect(blue.filter((k) => k !== null).length).toBe(TOTAL_PIECES_PER_SIDE);
    }
  });

  it('uses exactly the standard 25-piece bag', () => {
    const bag = createFullBag();
    expect(bag.length).toBe(25);
    const counts = new Map<Kind, number>();
    for (const k of bag) counts.set(k, (counts.get(k) ?? 0) + 1);
    for (const info of Object.values(KIND_INFO)) expect(counts.get(info.kind)).toBe(info.count);
  });

  it('validates placement constraints', () => {
    expect(canPlaceKind('red', idx(11, 1), 'flag')).toBe(true);
    expect(canPlaceKind('red', idx(10, 2), 'flag')).toBe(false);
    expect(canPlaceKind('red', idx(10, 2), 'mine')).toBe(true);
    expect(canPlaceKind('red', idx(9, 1), 'mine')).toBe(false);
    expect(canPlaceKind('red', idx(6, 0), 'bomb')).toBe(false);
    expect(canPlaceKind('red', idx(7, 0), 'bomb')).toBe(true);
    expect(canPlaceKind('blue', idx(5, 0), 'bomb')).toBe(false);
    expect(canPlaceKind('blue', idx(2, 1), 'platoon')).toBe(false); // camp
    expect(canPlaceKind('blue', idx(6, 0), 'platoon')).toBe(false); // enemy soil
  });

  it('swaps pieces during setup only when both destinations stay legal', () => {
    const state = randomGameState(mulberry32(7));
    expect(state.phase).toBe('setup');
    const flagCell = state.cells.findIndex((p) => p?.side === 'red' && p.kind === 'flag');
    const front = idx(6, 0);
    const frontPiece = state.cells[front]!;
    expect(frontPiece.kind).not.toBe('flag');
    expect(explainSwap(state, flagCell, front, 'red')).not.toBeNull();
    expect(trySwapSetup(state, flagCell, front, 'red')).toBeNull();

    const a = idx(8, 0);
    const b = idx(9, 0);
    const beforeA = state.cells[a]!.id;
    const beforeB = state.cells[b]!.id;
    const swapped = trySwapSetup(state, a, b, 'red');
    expect(swapped).not.toBeNull();
    expect(swapped!.cells[a]!.id).toBe(beforeB);
    expect(swapped!.cells[b]!.id).toBe(beforeA);
    // Enemy pieces cannot be swapped.
    expect(trySwapSetup(state, a, idx(0, 0), 'red')).toBeNull();
    // Original state is not mutated.
    expect(state.cells[a]!.id).toBe(beforeA);
  });
});

describe('movement', () => {
  it('lets engineers turn corners on the railway network', () => {
    const state = makeState([[idx(10, 0), 'red', 'engineer']]);
    const moves = getLegalMoves(state, idx(10, 0));
    const to = (cell: number) => moves.find((m) => m.to === cell);
    expect(to(idx(1, 4))).toBeDefined();
    expect(to(idx(1, 4))!.kind).toBe('rail');
    expect(to(idx(1, 4))!.path[0]).toBe(idx(10, 0));
    expect(to(idx(1, 4))!.path.at(-1)).toBe(idx(1, 4));
    expect(to(idx(1, 4))!.path.length).toBe(14);
    expect(to(idx(5, 2))).toBeDefined();
    expect(to(idx(6, 3))).toBeDefined();
    expect(to(idx(8, 1))).toBeUndefined(); // road only, not rail-reachable in one move
    expect(to(idx(8, 0))).toBeDefined(); // the engineer could also just roll up column 0
  });

  it('keeps other pieces on straight railway lines', () => {
    const state = makeState([[idx(10, 0), 'red', 'commander']]);
    const destinations = destinationList(state, idx(10, 0));
    expect(destinations).toContain(idx(1, 0)); // straight up the column
    expect(destinations).toContain(idx(10, 4)); // straight across the row
    expect(destinations).not.toContain(idx(1, 1));
    expect(destinations).not.toContain(idx(1, 4));
    expect(destinations).not.toContain(idx(5, 2));
    expect(destinations).toContain(idx(9, 1)); // diagonal road into a camp
  });

  it('blocks railway sliding at occupied cells', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(8, 0), 'red', 'platoon'],
      [idx(7, 0), 'blue', 'platoon'],
    ]);
    const destinations = destinationList(state, idx(10, 0));
    expect(destinations).toContain(idx(9, 0));
    expect(destinations).not.toContain(idx(8, 0));
    expect(destinations).not.toContain(idx(7, 0));
  });

  it('stops an engineer at the first enemy but captures it', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'engineer'],
      [idx(8, 0), 'blue', 'platoon'],
      [idx(7, 0), 'blue', 'engineer'],
    ]);
    const moves = getLegalMoves(state, idx(10, 0));
    const capture = moves.find((m) => m.to === idx(8, 0));
    expect(capture).toBeDefined();
    expect(capture!.path).toEqual([idx(10, 0), idx(9, 0), idx(8, 0)]);
    // The blocked cell beyond cannot be reached through its occupier …
    expect(capture!.path).not.toContain(idx(7, 0));
    // … though the engineer may loop around the other wing to reach it.
    const around = moves.find((m) => m.to === idx(7, 0));
    expect(around).toBeDefined();
    expect(around!.path).not.toContain(idx(8, 0));
    expect(around!.path.length).toBeGreaterThan(3);
    // The engineer may go around the blockage through the other wing.
    expect(moves.some((m) => m.to === idx(1, 4))).toBe(true);
  });

  it('protects a piece inside a camp from attack', () => {
    const protectedState = makeState(
      [
        [idx(9, 1), 'red', 'platoon'],
        [idx(10, 0), 'blue', 'commander'],
      ],
      'blue',
    );
    expect(destinationList(protectedState, idx(10, 0))).not.toContain(idx(9, 1));
    // But the protected piece may still march out on its owner's turn.
    const walking = makeState([[idx(9, 1), 'red', 'platoon']], 'red');
    expect(destinationList(walking, idx(9, 1))).toContain(idx(10, 0));
    expect(destinationList(walking, idx(9, 1))).toContain(idx(10, 2));
  });

  it('never lets a friendly piece be attacked', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(9, 0), 'red', 'platoon'],
    ]);
    expect(destinationList(state, idx(10, 0))).not.toContain(idx(9, 0));
  });

  it('pins any piece standing in a headquarters and freezes mines and flags', () => {
    for (const kind of ['commander', 'army', 'engineer', 'bomb', 'mine', 'flag'] as const) {
      const state = makeState([[HQ.red[0], 'red', kind]]);
      expect(getLegalMoves(state, HQ.red[0])).toEqual([]);
    }
    expect(getLegalMoves(makeState([[idx(10, 0), 'red', 'mine']]), idx(10, 0))).toEqual([]);
    expect(getLegalMoves(makeState([[idx(10, 0), 'red', 'flag']]), idx(10, 0))).toEqual([]);
  });

  it('lets only the engineer cross the central bridge straight down', () => {
    const state = makeState([[idx(5, 2), 'red', 'platoon']]);
    const destinations = destinationList(state, idx(5, 2));
    expect(destinations).toContain(idx(6, 2));
    expect(destinations).not.toContain(idx(7, 2));
    expect(destinations).toContain(idx(5, 0));
  });

  it('lists no moves once the game is over', () => {
    const state = makeState([[idx(10, 0), 'red', 'commander']]);
    state.phase = 'over';
    expect(allLegalMoves(state, 'red')).toEqual([]);
  });
});

describe('combat', () => {
  it('follows the rank table', () => {
    expect(resolveCombat('commander', 'army')).toBe('attackerWins');
    expect(resolveCombat('army', 'commander')).toBe('defenderWins');
    expect(resolveCombat('division', 'division')).toBe('bothDie');
    expect(resolveCombat('platoon', 'engineer')).toBe('attackerWins');
    expect(resolveCombat('engineer', 'platoon')).toBe('defenderWins');
  });

  it('handles bombs, mines and the flag', () => {
    expect(resolveCombat('bomb', 'commander')).toBe('bothDie');
    expect(resolveCombat('commander', 'bomb')).toBe('bothDie');
    expect(resolveCombat('engineer', 'mine')).toBe('attackerWins');
    expect(resolveCombat('commander', 'mine')).toBe('defenderWins');
    expect(resolveCombat('bomb', 'mine')).toBe('bothDie');
    expect(resolveCombat('engineer', 'flag')).toBe('flagCaptured');
    expect(resolveCombat('bomb', 'flag')).toBe('flagCaptured');
    expect(resolveCombat('platoon', 'flag')).toBe('flagCaptured');
  });
});

describe('applying moves', () => {
  it('moves quietly and switches turns', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(6, 4), 'blue', 'platoon'],
    ]);
    const move = getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!;
    const out = applyMove(state, move);
    expect(out.result).toBe('quiet');
    expect(out.state.cells[idx(10, 0)]).toBeNull();
    expect(out.state.cells[idx(9, 0)]).toMatchObject({ kind: 'commander', hasMoved: true });
    expect(out.state.turn).toBe('blue');
    expect(out.state.moveNo).toBe(1);
    expect(out.state.idlePlies).toBe(1);
    expect(out.state.lastMove).toBe(move);
    expect(out.state.phase).toBe('playing');
    expect(state.cells[idx(10, 0)]).not.toBeNull(); // original untouched
  });

  it('attacker wins, defender is removed and both identities become public', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(9, 0), 'blue', 'army'],
      [idx(0, 1), 'blue', 'flag'],
    ]);
    const move = getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!;
    const out = applyMove(state, move);
    expect(out.result).toBe('attackerWins');
    expect(out.state.cells[idx(9, 0)]).toMatchObject({
      side: 'red',
      kind: 'commander',
      revealed: true,
      hasMoved: true,
    });
    expect(out.state.dead).toHaveLength(1);
    expect(out.state.dead[0]).toMatchObject({ side: 'blue', kind: 'army', revealed: true });
    expect(out.revealed.map((p) => `${p.side}:${p.kind}`).sort()).toEqual([
      'blue:army',
      'red:commander',
    ]);
    expect(out.state.turn).toBe('blue');
    expect(out.state.idlePlies).toBe(0);
  });

  it('defender survives and is revealed', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'platoon'],
      [idx(9, 0), 'blue', 'commander'],
      [idx(0, 1), 'blue', 'flag'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('defenderWins');
    expect(out.state.cells[idx(10, 0)]).toBeNull();
    expect(out.state.cells[idx(9, 0)]).toMatchObject({
      side: 'blue',
      kind: 'commander',
      revealed: true,
    });
    expect(out.state.dead[0]).toMatchObject({ side: 'red', kind: 'platoon', revealed: true });
  });

  it('destroys both pieces on equal ranks', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'division'],
      [idx(9, 0), 'blue', 'division'],
      [idx(0, 1), 'blue', 'flag'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('bothDie');
    expect(out.state.cells[idx(10, 0)]).toBeNull();
    expect(out.state.cells[idx(9, 0)]).toBeNull();
    expect(out.state.dead).toHaveLength(2);
    expect(out.state.dead.every((p) => p.revealed)).toBe(true);
  });

  it('keeps combat participants hidden when revealOnCombat is false', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(9, 0), 'blue', 'army'],
      [idx(0, 1), 'blue', 'flag'],
    ]);
    state.revealOnCombat = false;
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('attackerWins');
    expect(out.state.cells[idx(9, 0)]).toMatchObject({ side: 'red', kind: 'commander', revealed: false });
    expect(out.state.dead).toHaveLength(1);
    expect(out.state.dead[0]).toMatchObject({ side: 'blue', kind: 'army', revealed: false });
    expect(out.revealed).toEqual([]);
    expect(out.state.revealOnCombat).toBe(false);
  });

  it('still reveals the flag when a commander dies with revealOnCombat false', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(9, 0), 'blue', 'mine'],
      [idx(0, 1), 'blue', 'flag'],
      [idx(11, 1), 'red', 'flag'],
    ]);
    state.revealOnCombat = false;
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('defenderWins');
    expect(out.commandersLost).toEqual(['red']);
    expect(out.state.cells[idx(9, 0)]).toMatchObject({ side: 'blue', kind: 'mine', revealed: false });
    expect(out.state.cells[HQ.red[0]]).toMatchObject({ kind: 'flag', revealed: true });
    expect(out.revealed).toEqual([expect.objectContaining({ kind: 'flag', side: 'red', revealed: true })]);
  });

  it('engineer removes a mine and occupies its cell', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'engineer'],
      [idx(9, 0), 'blue', 'mine'],
      [idx(0, 1), 'blue', 'flag'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('attackerWins');
    expect(out.state.cells[idx(9, 0)]).toMatchObject({ side: 'red', kind: 'engineer' });
    expect(out.state.dead[0]).toMatchObject({ side: 'blue', kind: 'mine' });
  });

  it('an ordinary piece breaks on a mine', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(9, 0), 'blue', 'mine'],
      [idx(0, 1), 'blue', 'flag'],
      [idx(11, 1), 'red', 'flag'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('defenderWins');
    expect(out.state.cells[idx(9, 0)]).toMatchObject({ side: 'blue', kind: 'mine', revealed: true });
    expect(out.state.dead[0]).toMatchObject({ side: 'red', kind: 'commander' });
    // Commander died → red's flag is exposed.
    expect(out.commandersLost).toEqual(['red']);
    const redFlag = out.state.cells[HQ.red[0]]!;
    expect(redFlag.kind).toBe('flag');
    expect(redFlag.revealed).toBe(true);
    expect(out.revealed).toContainEqual(expect.objectContaining({ kind: 'flag', side: 'red' }));
  });

  it('a bomb destroys both sides', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'platoon'],
      [idx(9, 0), 'blue', 'bomb'],
      [idx(0, 1), 'blue', 'flag'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('bothDie');
    expect(out.state.dead.map((p) => p.kind).sort()).toEqual(['bomb', 'platoon']);
  });

  it('captures the flag and ends the game immediately', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'platoon'],
      [idx(9, 0), 'blue', 'flag'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('flagCaptured');
    expect(out.state.phase).toBe('over');
    expect(out.state.winner).toBe('red');
    expect(out.state.reason).toBe('flag');
    expect(out.state.cells[idx(9, 0)]).toMatchObject({ side: 'red', kind: 'platoon', revealed: true });
    expect(out.state.dead[0]).toMatchObject({ kind: 'flag', side: 'blue' });
  });

  it('awards the win when the opponent has no legal move', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [HQ.blue[0], 'blue', 'flag'],
      [HQ.blue[1], 'blue', 'mine'],
    ]);
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!);
    expect(out.result).toBe('quiet');
    expect(out.state.phase).toBe('over');
    expect(out.state.winner).toBe('red');
    expect(out.state.reason).toBe('no-moves');
  });

  it('the optional no-move check can be skipped for fast simulations', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [HQ.blue[0], 'blue', 'flag'],
      [HQ.blue[1], 'blue', 'mine'],
    ]);
    const out = applyMove(
      state,
      getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(9, 0))!,
      { checkNoMoves: false },
    );
    expect(out.state.phase).toBe('playing');
    expect(hasAnyLegalMove(out.state, 'blue')).toBe(false);
  });

  it('declares a draw after enough quiet plies', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(0, 4), 'blue', 'commander'],
    ]);
    state.idlePlies = MAX_IDLE_PLIES - 1;
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(10, 1))!);
    expect(out.state.phase).toBe('over');
    expect(out.state.winner).toBeNull();
    expect(out.state.reason).toBe('draw');
  });

  it('passivity: a side that reaches its own quiet-move limit loses immediately', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(0, 4), 'blue', 'commander'],
    ]);
    state.quietMoveLimit = 3;
    state.quietMoves = { red: 2, blue: 1 };
    const out = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(10, 1))!);
    expect(out.result).toBe('quiet');
    expect(out.state.quietMoveLimit).toBe(3);
    expect(out.state.quietMoves).toEqual({ red: 3, blue: 1 });
    expect(out.state.phase).toBe('over');
    expect(out.state.winner).toBe('blue');
    expect(out.state.reason).toBe('passivity');
  });

  it('passivity: counters belong to each side and the limit is configurable', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(0, 4), 'blue', 'commander'],
    ]);
    state.quietMoveLimit = 4;
    state.quietMoves = { red: 0, blue: 3 };
    const redOut = applyMove(state, getLegalMoves(state, idx(10, 0)).find((m) => m.to === idx(10, 1))!);
    expect(redOut.state.phase).toBe('playing');
    expect(redOut.state.quietMoves).toEqual({ red: 1, blue: 3 });

    const blueMove = allLegalMoves(redOut.state, 'blue').find((m) => redOut.state.cells[m.to] === null)!;
    expect(blueMove).toBeDefined();
    const blueOut = applyMove(redOut.state, blueMove);
    expect(blueOut.result).toBe('quiet');
    expect(blueOut.state.quietMoves).toEqual({ red: 1, blue: 4 });
    expect(blueOut.state.winner).toBe('red');
    expect(blueOut.state.reason).toBe('passivity');
  });

  it('passivity: an attacker resets only its own quiet counter, not the defender’s', () => {
    const state = makeState([
      [idx(9, 0), 'red', 'commander'],
      [idx(8, 0), 'blue', 'platoon'],
      [idx(0, 0), 'blue', 'commander'],
    ]);
    state.quietMoveLimit = 3;
    state.quietMoves = { red: 2, blue: 2 };
    const out = applyMove(state, getLegalMoves(state, idx(9, 0)).find((m) => m.to === idx(8, 0))!);
    expect(out.result).toBe('attackerWins');
    expect(out.state.quietMoves).toEqual({ red: 0, blue: 2 });
    expect(out.state.phase).toBe('playing');
    expect(out.state.reason).toBeNull();

    // The defender's preserved count still defeats Blue on its next quiet move.
    const blueQuiet = allLegalMoves(out.state, 'blue').find((m) => out.state.cells[m.to] === null)!;
    expect(blueQuiet).toBeDefined();
    const blueLoses = applyMove(out.state, blueQuiet);
    expect(blueLoses.result).toBe('quiet');
    expect(blueLoses.state.quietMoves).toEqual({ red: 0, blue: 3 });
    expect(blueLoses.state.winner).toBe('red');
    expect(blueLoses.state.reason).toBe('passivity');
  });

  it('passivity helpers: default/range constants and preference clamping', () => {
    expect(DEFAULT_QUIET_MOVE_LIMIT).toBe(20);
    expect(MIN_QUIET_MOVE_LIMIT).toBe(5);
    expect(MAX_QUIET_MOVE_LIMIT).toBe(50);
    expect(MAX_IDLE_PLIES).toBe(100);
    expect(clampQuietMoveLimit(Number.NaN)).toBe(DEFAULT_QUIET_MOVE_LIMIT);
    expect(clampQuietMoveLimit(1)).toBe(MIN_QUIET_MOVE_LIMIT);
    expect(clampQuietMoveLimit(999)).toBe(MAX_QUIET_MOVE_LIMIT);
    expect(clampQuietMoveLimit(20.6)).toBe(21);
  });

  it('passivity: an attacker resets its own counter even when the attack loses', () => {
    const state = makeState([
      [idx(9, 0), 'red', 'platoon'],
      [idx(8, 0), 'blue', 'commander'],
      [idx(0, 0), 'blue', 'platoon'],
    ]);
    state.quietMoveLimit = 3;
    state.quietMoves = { red: 2, blue: 2 };
    const out = applyMove(state, getLegalMoves(state, idx(9, 0)).find((m) => m.to === idx(8, 0))!);
    expect(out.result).toBe('defenderWins');
    expect(out.state.quietMoves).toEqual({ red: 0, blue: 2 });
    expect(out.state.phase).toBe('playing');
    expect(out.state.reason).toBeNull();
  });

  it('supports resignation', () => {
    const state = makeState([[idx(10, 0), 'red', 'commander']]);
    const out = resign(state, 'red');
    expect(out.phase).toBe('over');
    expect(out.winner).toBe('blue');
    expect(out.reason).toBe('resign');
  });
});

describe('playing state helpers', () => {
  it('lays out both full armies', () => {
    const state = randomGameState(mulberry32(99), 'playing');
    expect(state.cells.filter(Boolean)).toHaveLength(50);
    expect(state.turn).toBe('red');
    expect(state.phase).toBe('playing');
    expect(allLegalMoves(state, 'red').length).toBeGreaterThan(0);
    expect(allLegalMoves(state, 'blue').length).toBeGreaterThan(0);
  });

  it('rejects applying a move out of turn', () => {
    const state = makeState([
      [idx(10, 0), 'red', 'commander'],
      [idx(0, 0), 'blue', 'commander'],
    ]);
    const blueMove = getLegalMoves(state, idx(0, 0)).find((m) => m.to === idx(1, 0))!;
    expect(() => applyMove(state, blueMove)).toThrow();
  });

  it('rejects moving from an empty cell', () => {
    const state = makeState([[idx(10, 0), 'red', 'commander']]);
    expect(() => applyMove(state, { from: idx(9, 0), to: idx(8, 0), path: [], kind: 'road' })).toThrow();
  });

  it('keeps cells within array bounds after layout creation', () => {
    const state = layoutsToState(
      randomLayout('red', mulberry32(2)),
      randomLayout('blue', mulberry32(3)),
      'playing',
    );
    expect(state.cells).toHaveLength(60);
    expect(new Set(allLegalMoves(state, 'blue').map((m) => m.to)).size).toBeGreaterThan(0);
  });

  it('initialises quiet counters and the limit only when a limit is supplied', () => {
    const red = randomLayout('red', mulberry32(2));
    const blue = randomLayout('blue', mulberry32(3));
    const withLimit = layoutsToState(red, blue, 'playing', 'classic', true, 15);
    expect(withLimit.quietMoveLimit).toBe(15);
    expect(withLimit.quietMoves).toEqual({ red: 0, blue: 0 });
    const legacy = layoutsToState(red, blue, 'playing', 'classic');
    expect(legacy.quietMoveLimit).toBeUndefined();
    expect(legacy.quietMoves).toBeUndefined();
  });
});
