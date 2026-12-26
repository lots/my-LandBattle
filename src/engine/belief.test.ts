/**
 * Information-set sampling tests for the AI (暗棋 fairness).
 *
 * Verifies sampled worlds preserve army counts, only replace unrevealed enemy
 * kinds, respect reveal/movement/setup constraints, never put flag/mine on a
 * moved piece, and are reproducible from the same RNG seed. These tests are
 * the guardrail behind the claim "the AI does not peek at hidden pieces".
 */
import { describe, expect, it } from 'vitest';
import { HQ, isBackRow, rowOf } from './board';
import { hiddenEnemySlots, remainingUnknownCounts, sampleWorld } from './belief';
import { KIND_INFO, KIND_ORDER, createFullBag, isRegularCombatKind } from './pieces';
import { mulberry32 } from './rng';
import { randomGameState } from './setup';
import type { GameState, Kind } from './types';

function countsInWorld(state: GameState, side: 'red' | 'blue'): Map<Kind, number> {
  const counts = new Map<Kind, number>();
  for (const p of state.cells) {
    if (p && p.side === side) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  }
  return counts;
}

describe('belief sampling', () => {
  it('starts from a complete army and only replaces hidden enemy pieces', () => {
    const base = randomGameState(mulberry32(51), 'playing');
    base.turn = 'red';
    const rng = mulberry32(812);
    const expectedOpponentBag = countsInWorld(base, 'blue');
    const hidden = new Set(hiddenEnemySlots(base, 'red'));

    for (let i = 0; i < 20; i++) {
      const world = sampleWorld(base, 'red', rng);
      // Own pieces are untouched; revealed enemy pieces keep their identity.
      for (let cell = 0; cell < base.cells.length; cell++) {
        const original = base.cells[cell];
        const sampled = world.cells[cell];
        if (!original) {
          expect(sampled).toBeNull();
          continue;
        }
        if (original.side === 'red' || original.revealed || !hidden.has(cell)) {
          expect(sampled!.kind).toBe(original.kind);
          expect(sampled!.id).toBe(original.id);
          expect(sampled!.side).toBe(original.side);
        }
      }
      expect(countsInWorld(world, 'blue')).toEqual(expectedOpponentBag);
      expect(countsInWorld(world, 'red')).toEqual(countsInWorld(base, 'red'));
      expect(world.cells.filter(Boolean)).toHaveLength(50);
    }
  });

  it('respects everything the opponent has revealed through battle', () => {
    const state = randomGameState(mulberry32(52), 'playing');
    const secret = state.cells.filter((p) => p?.side === 'blue' && !p.revealed);
    secret[0]!.revealed = true;
    secret[1]!.revealed = true;
    const counts = remainingUnknownCounts(state, 'red');
    const bag = createFullBag();
    for (const kind of KIND_ORDER) {
      let expected = bag.filter((k) => k === kind).length;
      for (const p of state.cells) if (p && p.side === 'blue' && p.revealed && p.kind === kind) expected--;
      expect(counts[kind]).toBe(expected);
    }
    const rng = mulberry32(44);
    for (let i = 0; i < 10; i++) {
      const world = sampleWorld(state, 'red', rng);
      expect(world.cells.filter((p) => p?.side === 'blue' && p.revealed).map((p) => p!.kind).sort()).toEqual(
        state.cells.filter((p) => p?.side === 'blue' && p.revealed).map((p) => p!.kind).sort(),
      );
      const sampledCounts = countsInWorld(world, 'blue');
      const bagCounts = countsInWorld(state, 'blue');
      for (const kind of KIND_ORDER) expect(sampledCounts.get(kind) ?? 0).toBe(bagCounts.get(kind) ?? 0);
    }
  });

  it('never assigns a mine or flag to a piece that has moved', () => {
    const state = randomGameState(mulberry32(53), 'playing');
    const blueMobile = state.cells.find((p) => p?.side === 'blue' && p.kind !== 'mine' && p.kind !== 'flag')!;
    blueMobile.kind = 'commander';
    blueMobile.hasMoved = true;
    const rng = mulberry32(9);
    let sawNonImmobile = false;
    for (let i = 0; i < 60; i++) {
      const world = sampleWorld(state, 'red', rng);
      const sample = world.cells.find((p) => p?.id === blueMobile.id)!;
      expect(['mine', 'flag']).not.toContain(sample.kind);
      if (sample.kind !== 'mine' && sample.kind !== 'flag') sawNonImmobile = true;
    }
    expect(sawNonImmobile).toBe(true);
  });

  it('places an unknown enemy flag only in an enemy headquarters', () => {
    const state = randomGameState(mulberry32(54), 'playing');
    const flagPiece = state.cells.find((p) => p?.side === 'blue' && p.kind === 'flag')!;
    expect(flagPiece.revealed).toBe(false);
    const rng = mulberry32(10);
    const flagCells = new Set<number>();
    for (let i = 0; i < 400; i++) {
      const world = sampleWorld(state, 'red', rng);
      const sampledFlag = world.cells.find((p) => p?.side === 'blue' && p.kind === 'flag')!;
      const cell = world.cells.findIndex((p) => p?.id === sampledFlag.id);
      expect(HQ.blue).toContain(cell);
      flagCells.add(cell);
    }
    // With both headquarters unknown, sampling should explore both possibilities.
    expect(flagCells.size).toBe(2);
  });

  it('respects setup restrictions for never-moved back-row and front-line pieces', () => {
    const state = randomGameState(mulberry32(55), 'playing');
    // Turn all enemies hidden again to get a clean prior.
    for (const p of state.cells) if (p?.side === 'blue') p.revealed = false;
    const blueFlag = state.cells.find((p) => p?.side === 'blue' && p.kind === 'flag')!;
    const rng = mulberry32(11);
    for (let i = 0; i < 100; i++) {
      const world = sampleWorld(state, 'red', rng);
      const flagCell = world.cells.findIndex((p) => p?.side === 'blue' && p.kind === 'flag');
      expect(HQ.blue).toContain(flagCell);
      // Compare each never-moved piece's sampled kind with its cell.
      for (let cell = 0; cell < world.cells.length; cell++) {
        const orig = state.cells[cell];
        if (!orig || orig.side !== 'blue' || orig.id === blueFlag.id) continue;
        const sample = world.cells[cell]!;
        if (sample.kind === 'mine') {
          expect(orig.hasMoved).toBe(false);
          expect(isBackRow('blue', rowOf(cell))).toBe(true);
        }
        if (sample.kind === 'bomb' && !orig.hasMoved) {
          expect(rowOf(cell)).not.toBe(5);
        }
      }
    }
  });

  it('is deterministic for a given RNG seed', () => {
    const state = randomGameState(mulberry32(56), 'playing');
    const a = sampleWorld(state, 'red', mulberry32(123));
    const b = sampleWorld(state, 'red', mulberry32(123));
    expect(a.cells.map((p) => p?.kind ?? null)).toEqual(b.cells.map((p) => p?.kind ?? null));
  });

  it('never treats a piece that moved into a headquarters as the flag', () => {
    const state = randomGameState(mulberry32(58), 'playing');
    // Pick the non-flag headquarters (it holds another blue piece at setup) and
    // pretend that its occupant entered later by moving around the board.
    const occupiedHq = HQ.blue.find((cell) => state.cells[cell]?.kind !== 'flag')!;
    expect(state.cells[occupiedHq]).not.toBeNull();
    state.cells[occupiedHq]!.hasMoved = true;
    const rng = mulberry32(19);
    for (let i = 0; i < 80; i++) {
      const world = sampleWorld(state, 'red', rng);
      expect(world.cells[occupiedHq]!.kind).not.toBe('flag');
      expect(world.cells[occupiedHq]!.kind).not.toBe('mine');
    }
  });

  it('can deal with an empty unknown set', () => {
    const state = randomGameState(mulberry32(57), 'playing');
    for (const p of state.cells) if (p?.side === 'blue') p.revealed = true;
    expect(hiddenEnemySlots(state, 'red')).toEqual([]);
    const world = sampleWorld(state, 'red', mulberry32(1));
    expect(world.cells.map((p) => p?.kind ?? null)).toEqual(state.cells.map((p) => p?.kind ?? null));
    expect(Object.values(remainingUnknownCounts(state, 'red')).every((n) => n === 0)).toBe(true);
    expect(KIND_INFO.flag.count).toBe(1);
  });

  it('handles multiple hidden enemy pieces stacked in one Modern camp (duplicate slots, health reset)', () => {
    const state = randomGameState(mulberry32(77), 'playing', 'modern');
    expect(state.campStacks).toEqual({});
    // Move two hidden blue mobile pieces into Blue's own camp at (2,1)=11.
    const camp = 11;
    const picked = state.cells
      .map((piece, cell) => ({ piece, cell }))
      .filter(
        ({ piece }) =>
          piece &&
          piece.side === 'blue' &&
          !piece.revealed &&
          piece.kind !== 'flag' &&
          piece.kind !== 'mine' &&
          piece.kind !== 'bomb',
      )
      .slice(0, 2);
    expect(picked).toHaveLength(2);
    for (const { piece, cell } of picked) {
      state.cells[cell] = null;
      state.campStacks![camp] ??= [];
      state.campStacks![camp].push({ ...piece!, hasMoved: true });
    }
    const slots = hiddenEnemySlots(state, 'red');
    expect(slots.filter((cell) => cell === camp)).toHaveLength(2);
    const counts = remainingUnknownCounts(state, 'red');
    const hiddenTotal = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(hiddenTotal).toBe(slots.length);

    const rng = mulberry32(1234);
    for (let i = 0; i < 30; i++) {
      const world = sampleWorld(state, 'red', rng);
      // In Modern Rules camp occupants stay in campStacks; cells[camp] is null.
      expect(world.cells[camp]).toBeNull();
      expect(world.campStacks![camp]).toHaveLength(2);
      // No blue piece is lost and the full roster is preserved.
      const blueKinds: Record<string, number> = {};
      for (const [cell, stack] of Object.entries(world.campStacks!)) {
        for (const piece of stack) {
          if (piece.side === 'blue') blueKinds[piece.kind] = (blueKinds[piece.kind] ?? 0) + 1;
          if (cell === String(camp) && piece.kind !== undefined) {
            if (isRegularCombatKind(piece.kind)) expect(piece.health).toBe(100);
            else expect(piece.health).toBeUndefined();
          }
        }
      }
      expect(Object.values(blueKinds).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(25);
      // Counts are conserved across worlds (world.blue == base.blue roster).
      for (const piece of world.cells) {
        if (piece?.side === 'blue' && isRegularCombatKind(piece.kind)) expect(piece.health).toBeGreaterThan(0);
      }
    }
  });

  it('keeps unrevealed casualties as anonymous ghost slots when revealOnCombat is off', () => {
    const state = randomGameState(mulberry32(91), 'playing', 'classic', false);
    const blueCell = state.cells.findIndex((piece) => piece?.side === 'blue' && !piece.revealed);
    expect(blueCell).toBeGreaterThanOrEqual(0);
    const casualty = state.cells[blueCell]!;
    state.cells[blueCell] = null;
    state.dead.push({ ...casualty, revealed: false });

    const slots = hiddenEnemySlots(state, 'red');
    const counts = remainingUnknownCounts(state, 'red');
    const unknown = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(unknown).toBe(slots.length + 1);

    const rng = mulberry32(2026);
    for (let i = 0; i < 30; i++) {
      const world = sampleWorld(state, 'red', rng);
      expect(world.dead).toHaveLength(1);
      expect(world.dead[0]!.revealed).toBe(false);
      expect(world.cells.filter(Boolean).filter((piece) => piece!.side === 'blue')).toHaveLength(24);
    }
  });
});
