import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const appVersion = (
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
).version;

/**
 * When play.bat sets LUZHANQI_AUTOCLOSE=1, each browser page holds an SSE
 * connection to `/__play/events`. Losing the last connection (closing the
 * browser tab/window) stops the Vite server after a short reload grace period,
 * which lets npm exit and the play.bat console window close itself.
 */
function playAutoClose(): Plugin {
  return {
    name: 'luzhanqi-play-autoclose',
    apply: 'serve',
    configureServer(server) {
      let active = 0;
      let closeTimer: ReturnType<typeof setTimeout> | null = null;
      const scheduleClose = (): void => {
        if (closeTimer !== null) clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
          closeTimer = null;
          if (active !== 0) return;
          server.config.logger.info('Game page closed — stopping the local server...');
          const forceExit = setTimeout(() => process.exit(0), 1500);
          forceExit.unref?.();
          void server.close().finally(() => process.exit(0));
        }, 2000);
      };
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (path !== '/__play/events') {
          next();
          return;
        }
        active++;
        if (closeTimer !== null) {
          clearTimeout(closeTimer);
          closeTimer = null;
        }
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(': connected\n\n');
        const ping = setInterval(() => {
          res.write(': ping\n\n');
        }, 15000);
        let cleaned = false;
        const cleanup = (): void => {
          if (cleaned) return;
          cleaned = true;
          clearInterval(ping);
          active = Math.max(0, active - 1);
          if (active === 0) scheduleClose();
        };
        req.on('close', cleanup);
        res.on('close', cleanup);
      });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return html.replace(
          '</body>',
          `<script>(function(){if(window.EventSource){try{new EventSource('/__play/events');}catch(e){}}})();</script></body>`,
        );
      },
    },
  };
}

/**
 * Vite's dev server serves files from public/ directly (including
 * /samples/index.html) but its SPA fallback takes a directory URL such as
 * /samples/ back to the app shell. That made the home "Sample games" link
 * show the splash and, when clicked again, nest into /samples/samples/... .
 * Serve the gallery index for the directory URL in dev too, and redirect the
 * slash-less form so relative download links resolve inside /samples/.
 */
function publicSampleGalleryIndex(): Plugin {
  return {
    name: 'luzhanqi-public-sample-gallery-index',
    apply: 'serve',
    configureServer(server) {
      const indexFile = fileURLToPath(new URL('./public/samples/index.html', import.meta.url));
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (path === '/samples') {
          res.statusCode = 302;
          res.setHeader('Location', '/samples/');
          res.end();
          return;
        }
        if (path === '/samples/') {
          try {
            const html = readFileSync(indexFile);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(html);
          } catch {
            next();
          }
          return;
        }
        next();
      });
    },
  };
}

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
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    ...(process.env.LUZHANQI_AUTOCLOSE === '1' ? [playAutoClose()] : []),
    publicSampleGalleryIndex(),
  ],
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
