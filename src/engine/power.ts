/**
 * Public combat-power summary for one side.
 *
 * Only regular ranked pieces have a combat ability (司令 100 … 工兵 20);
 * Modern Rules scale each ranked piece by its current health percentage.
 * Bomb and Landmine are tracked separately as special points (one point per
 * surviving special piece; a fresh side has 2 Bombs + 3 Landmines = 5).
 * Flag contributes to neither metric. This helper uses forEachBoardPiece so
 * Modern camp stacks are included.
 */
import { abilityOf } from './pieces';
import { forEachBoardPiece } from './occupancy';
import type { GameState, Side } from './types';

export interface SidePowerStats {
  /** Sum of current ranked-piece combat ability. */
  total: number;
  /** Total divided by surviving ranked pieces (0 when none remain). */
  average: number;
  /** Number of surviving ranked pieces in the divisor. */
  combatants: number;
  /** Number of all surviving pieces (including Bomb / Landmine / Flag). */
  alive: number;
  /** One point per surviving Bomb or Landmine (5 at the start of a game). */
  specialPoints: number;
}

export function sidePowerStats(state: GameState, side: Side): SidePowerStats {
  let total = 0;
  let combatants = 0;
  let alive = 0;
  let specialPoints = 0;
  forEachBoardPiece(state, (piece) => {
    if (piece.side !== side) return;
    alive++;
    if (piece.kind === 'bomb' || piece.kind === 'mine') specialPoints++;
    const ability = abilityOf(piece.kind);
    if (ability <= 0) return;
    combatants++;
    const healthFactor =
      state.ruleset === 'modern' && piece.health !== undefined
        ? Math.max(0, Math.min(100, piece.health)) / 100
        : 1;
    total += ability * healthFactor;
  });
  return {
    total,
    average: combatants > 0 ? total / combatants : 0,
    combatants,
    alive,
    specialPoints,
  };
}
