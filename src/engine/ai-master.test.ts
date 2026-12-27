/**
 * Master-only AI guideline coverage (docs/AI-GUIDELINES.md):
 * HQ officer guard, revealed-flag priority, Bomb target priorities,
 * vanguard/support positioning and post-elimination caution.
 * States are full random armies with the opponent fully revealed, so the
 * sampled worlds are deterministic and the test stays fast.
 */
import { describe, expect, it } from 'vitest';
import { chooseAIMove, evaluateFor, threatenedOwnCamps } from './ai';
import { CAMPS, CELL_COUNT, HQ, idx, rowOf } from './board';
import { mulberry32 } from './rng';
import { applyMove, getLegalMoves } from './rules';
import { randomGameState, randomLayout, validateLayout } from './setup';
import type { GameState, Kind, Piece, Side } from './types';

function revealedPlaying(seed: number): GameState {
  const state = randomGameState(mulberry32(seed), 'playing');
  state.turn = 'blue';
  for (const piece of state.cells) if (piece?.side === 'red') piece.revealed = true;
  return state;
}

function clone(state: GameState): GameState {
  return JSON.parse(JSON.stringify(state)) as GameState;
}

function minimalPlaying(specs: [number, Side, Kind][], turn: Side = 'blue'): GameState {
  const cells: (Piece | null)[] = new Array(CELL_COUNT).fill(null);
  specs.forEach(([cell, side, kind], index) => {
    cells[cell] = {
      id: `${side}-${index}`,
      side,
      kind,
      revealed: side === 'red',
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

/** Move one side/kind piece to `to`, swapping with the occupant. */
function relocate(state: GameState, side: Side, kind: Kind, to: number): number {
  const from = state.cells.findIndex((piece) => piece?.side === side && piece.kind === kind);
  if (from < 0) throw new Error(`missing ${side} ${kind}`);
  if (from !== to) {
    const displaced = state.cells[to];
    state.cells[to] = state.cells[from]!;
    state.cells[from] = displaced;
  }
  return to;
}

/** The portion of the evaluation contributed by the Master guideline layer. */
function masterDelta(state: GameState, side: Side): number {
  return evaluateFor(state, side, true) - evaluateFor(state, side, false);
}

describe('Master AI guidelines', () => {
  it('deploys only a platoon or company beside the Master AI flag in HQ', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const layout = randomLayout('blue', mulberry32(seed), 'officer');
      validateLayout('blue', layout);
      const flagCell = HQ.blue.find((cell) => layout[cell] === 'flag');
      expect(flagCell).toBeDefined();
      const guardCell = HQ.blue.find((cell) => cell !== flagCell)!;
      expect(['platoon', 'company']).toContain(layout[guardCell]);
    }
    // The default layout for non-Master modes stays unchanged.
    const normal = randomLayout('blue', mulberry32(1));
    const normalFlag = HQ.blue.find((cell) => normal[cell] === 'flag')!;
    const normalGuard = HQ.blue.find((cell) => cell !== normalFlag)!;
    expect(normal[normalGuard]).toBe('mine');
  });

  it('prioritizes capturing a publicly revealed enemy flag', () => {
    const hidden = revealedPlaying(31);
    const flagCell = hidden.cells.findIndex(
      (piece) => piece?.side === 'red' && piece.kind === 'flag',
    );
    expect(flagCell).toBeGreaterThanOrEqual(0);
    hidden.cells[flagCell]!.revealed = false;
    const revealed = clone(hidden);
    revealed.cells[flagCell]!.revealed = true;
    expect(masterDelta(revealed, 'blue')).toBeGreaterThan(masterDelta(hidden, 'blue'));
  });

  it('sends a Master Bomb at a revealed Field Marshal before a lower-ranked target', () => {
    const center = idx(7, 0);
    const commanderCell = idx(6, 0);
    const platoonCell = idx(8, 0);
    const state = minimalPlaying([
      [center, 'blue', 'bomb'],
      [idx(2, 1), 'blue', 'engineer'],
      [commanderCell, 'red', 'commander'],
      [platoonCell, 'red', 'platoon'],
    ]);
    const legal = getLegalMoves(state, center).map((move) => move.to);
    expect(legal).toContain(commanderCell);
    expect(legal).toContain(platoonCell);

    const move = chooseAIMove(state, 'blue', 'master', mulberry32(41))!;
    const outcome = applyMove(state, move);
    expect(move.from).toBe(center);
    expect(outcome.defender?.kind).toBe('commander');
  }, 20000);

  it('prefers trading a low-ranked piece for an enemy Bomb', () => {
    const center = idx(7, 0);
    const bombCell = idx(6, 0);
    const engineerCell = idx(8, 0);
    const state = minimalPlaying([
      [center, 'blue', 'platoon'],
      [idx(2, 1), 'blue', 'engineer'],
      [bombCell, 'red', 'bomb'],
      [engineerCell, 'red', 'engineer'],
    ]);
    const legal = getLegalMoves(state, center).map((move) => move.to);
    expect(legal).toContain(bombCell);
    expect(legal).toContain(engineerCell);

    const move = chooseAIMove(state, 'blue', 'master', mulberry32(42))!;
    const outcome = applyMove(state, move);
    expect(move.from).toBe(center);
    expect(outcome.defender?.kind).toBe('bomb');
  }, 20000);

  it('rewards a Major General/Brigadier General vanguard advance over staying home', () => {
    const base = revealedPlaying(43);
    const redCells = base.cells
      .map((piece, cell) => ({ piece, cell }))
      .filter(
        ({ piece, cell }) =>
          piece?.side === 'red' &&
          !CAMPS.has(cell) &&
          !HQ.red.includes(cell) &&
          !HQ.blue.includes(cell),
      );
    const advancedRow = Math.max(...redCells.map(({ cell }) => rowOf(cell)));
    const homeRow = Math.min(...redCells.map(({ cell }) => rowOf(cell)));
    const advancedCell = redCells.find(({ cell }) => rowOf(cell) === advancedRow)!.cell;
    const homeCell = redCells.find(({ cell }) => rowOf(cell) === homeRow)!.cell;

    const advanced = clone(base);
    relocate(advanced, 'blue', 'division', advancedCell);
    const home = clone(base);
    relocate(home, 'blue', 'division', homeCell);
    expect(masterDelta(advanced, 'blue')).toBeGreaterThan(masterDelta(home, 'blue'));
  });

  it('makes lower ranks more cautious after the commander has been eliminated', () => {
    const withCommander = revealedPlaying(44);
    const withoutCommander = clone(withCommander);
    const commanderCell = withoutCommander.cells.findIndex(
      (piece) => piece?.side === 'blue' && piece.kind === 'commander',
    );
    withoutCommander.cells[commanderCell] = null;
    expect(masterDelta(withoutCommander, 'blue')).toBeLessThan(
      masterDelta(withCommander, 'blue'),
    );
  });

  it('occupies a threatened own camp first to deny the opponent the camp entry', () => {
    const camp = idx(2, 1); // a blue-half camp (orthogonal to row-2 cells)
    const guard = idx(2, 0);
    const enemy = idx(1, 1);
    const state = minimalPlaying([
      [guard, 'blue', 'company'],
      [idx(0, 0), 'blue', 'engineer'],
      [enemy, 'red', 'platoon'],
    ]);
    expect(threatenedOwnCamps(state, 'blue').has(camp)).toBe(true);
    const move = chooseAIMove(state, 'blue', 'master', mulberry32(61))!;
    expect(move.from).toBe(guard);
    expect(move.to).toBe(camp);

    // Modern Rules do not allow the opponent into our camp; an occupied camp
    // is also no longer a threat.
    const modern = clone(state);
    modern.ruleset = 'modern';
    expect(threatenedOwnCamps(modern, 'blue').size).toBe(0);
    const blocked = clone(state);
    blocked.cells[camp] = blocked.cells[guard];
    blocked.cells[guard] = null;
    expect(threatenedOwnCamps(blocked, 'blue').has(camp)).toBe(false);
  }, 20000);
});
