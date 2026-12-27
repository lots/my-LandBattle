import { describe, expect, it } from 'vitest';
import { CAMPS } from './board';
import { sidePowerStats } from './power';
import { mulberry32 } from './rng';
import { randomGameState } from './setup';

describe('side power summary', () => {
  it('sums ranked ability excluding specials and averages over ranked pieces', () => {
    const state = randomGameState(mulberry32(7), 'playing', 'classic');
    const red = sidePowerStats(state, 'red');
    const blue = sidePowerStats(state, 'blue');
    // 100 + 90 + 2×80 + 2×70 + 2×60 + 2×50 + 3×40 + 3×30 + 3×20 = 980.
    expect(red.total).toBe(980);
    expect(red.combatants).toBe(19);
    expect(red.alive).toBe(25);
    expect(red.specialPoints).toBe(5); // 2 Bombs + 3 Landmines
    expect(red.average).toBeCloseTo(980 / 19);
    expect(blue.total).toBe(red.total);
    expect(blue.specialPoints).toBe(5);
  });

  it('scales regular pieces by current Modern health', () => {
    const state = randomGameState(mulberry32(8), 'playing', 'modern');
    const before = sidePowerStats(state, 'red');
    const commander = state.cells.find((p) => p?.side === 'red' && p.kind === 'commander')!;
    commander.health = 50;
    const after = sidePowerStats(state, 'red');
    expect(before.total - after.total).toBe(50);
    expect(after.combatants).toBe(19);
    expect(after.average).toBeLessThan(before.average);
    expect(after.specialPoints).toBe(5);
  });

  it('counts Modern camp-stacked ranked pieces in total and average', () => {
    const state = randomGameState(mulberry32(9), 'playing', 'modern');
    const company = state.cells.find((p) => p?.side === 'red' && p.kind === 'company')!;
    // Move this regular into an empty red camp; Modern stores camp occupants in
    // campStacks and nulls the cell.
    const camp = [...CAMPS].find((cell) => cell >= 30)!; // a red-half camp
    const sourceCell = state.cells.indexOf(company);
    state.cells[sourceCell] = null;
    state.campStacks ??= {};
    state.campStacks[camp] = [company];
    const stats = sidePowerStats(state, 'red');
    expect(stats.combatants).toBe(19);
    expect(stats.alive).toBe(25);
    expect(stats.total).toBe(980);
    expect(stats.specialPoints).toBe(5);
  });

  it('counts each surviving Bomb or Landmine as one special point', () => {
    const state = randomGameState(mulberry32(10), 'playing', 'classic');
    const bombCell = state.cells.findIndex((p) => p?.side === 'red' && p.kind === 'bomb');
    const mineCell = state.cells.findIndex((p) => p?.side === 'red' && p.kind === 'mine');
    state.cells[bombCell] = null;
    state.cells[mineCell] = null;
    const stats = sidePowerStats(state, 'red');
    expect(stats.specialPoints).toBe(3);
    expect(stats.total).toBe(980); // ranked combat power is unaffected
  });
});
