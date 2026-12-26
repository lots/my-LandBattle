/**
 * Browser entry point. Keep this file tiny.
 *
 * CSS import order matters: base tokens/reset first, then the landing page,
 * board, game layout and overlays. All styles are global vanilla CSS with
 * prefixed class names — see `docs/MAINTENANCE.md` before renaming classes.
 *
 * `AmbientField` only draws the decorative background canvas. `App` owns all
 * game/UI state and mounts itself into #app / #overlay-root / #toast-root.
 */
import './styles/base.css';
import './styles/home.css';
import './styles/board.css';
import './styles/game.css';
import './styles/overlays.css';
import './styles/online.css';
import { App } from './ui/app';
import { AmbientField } from './ui/ambient';
import { initSplash, skipSplash } from './ui/splash';

const ambient = new AmbientField();
ambient.mount();
const app = new App();
const sample = new URLSearchParams(window.location.search).get('sample');
if (sample === 'classic' || sample === 'modern' || sample === 'classic-2' || sample === 'modern-2') {
  skipSplash();
  void app.openSampleRecord(sample);
} else {
  initSplash();
}
