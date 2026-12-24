/**
 * Dedicated Web Worker entry for the AI.
 *
 * `app.ts` creates it with:
 *   new Worker(new URL('../engine/aiWorker.ts', import.meta.url), { type: 'module' })
 * and sends one `AIRequest` at a time. The state is structured-cloned by the
 * browser, so the main thread keeps animating while the worker searches.
 * Replies are matched to requests by `id`; `app.ts` additionally checks
 * generation/moveNo to ignore stale answers after resign/rematch/go-home.
 *
 * Do not import DOM-only modules here (`document`, `window`, `audio`, CSS).
 * The worker only needs the pure engine. Errors are returned as data (not
 * thrown) so the UI can fall back to a synchronous search.
 *
 * Vite bundles this file as a separate production chunk (`assets/aiWorker-*.js`).
 */
import { chooseAIMove, type Difficulty } from './ai';
import { mulberry32 } from './rng';
import type { GameState, Move, Side } from './types';

/** Message from the main thread to the worker. */
export interface AIRequest {
  id: number;
  state: GameState;
  side: Side;
  difficulty: Difficulty;
  seed: number;
}

/** Reply from the worker. `move === null` with an error means the fallback should run. */
export interface AIResponse {
  id: number;
  move: Move | null;
  elapsedMs: number;
  error?: string;
}

/** Minimal typed facade so this file compiles with the DOM lib but runs as a worker. */
interface WorkerScope {
  onmessage: ((event: MessageEvent<AIRequest>) => void) | null;
  postMessage: (message: AIResponse) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  const { id, state, side, difficulty, seed } = event.data;
  const started = performance.now();
  try {
    const move = chooseAIMove(state, side, difficulty, mulberry32(seed));
    scope.postMessage({ id, move, elapsedMs: performance.now() - started });
  } catch (error) {
    scope.postMessage({
      id,
      move: null,
      elapsedMs: performance.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
