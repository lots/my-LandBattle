import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Vite + Vitest configuration.
 *
 * - `base: './'` emits relative asset URLs so the `dist/` bundle can be hosted
 *   from any subpath or opened by a static server. The AI Worker is emitted as
 *   a separate hashed asset automatically (Vite understands `new Worker(new
 *   URL(...), { type: 'module' })` in `src/ui/app.ts`).
 * - Two HTML entries are built: the game (`index.html`) and the sound audition
 *   page (`sound-test.html`, served at `/sound-test.html` in dev and on Pages).
 * - Dev server is bound to 127.0.0.1:5173; `play.bat` relies on Vite's default
 *   port selection + `--open` if 5173 is busy. Preview runs on 4173.
 * - Vitest: node environment, co-located `*.test.ts` files under src. `pool: 'threads'`
 *   avoids child-process/forks spawn problems on sandboxed Windows hosts and
 *   is a little faster; switch to the default forks pool only if you need
 *   per-file process isolation.
 * - Playwright verification scripts under `scripts/verify*.mjs` are intentionally
 *   NOT part of `npm test`: they need a running server and local Chrome.
 */
export default defineConfig({
  base: './',
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        soundTest: fileURLToPath(new URL('sound-test.html', import.meta.url)),
      },
    },
  },
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    pool: 'threads',
  },
});
