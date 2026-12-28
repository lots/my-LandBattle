# Sound audition page — archived / removed from distribution

**Status: archived 2026-12-28. Not a Vite entry and not deployed.**

The standalone `sound-test.html` page was removed from the production distribution. These source
files are kept here only for possible local reuse; they are not loaded by the game and are not
copied to `dist/`.

## Contents

- `sound-test.html` — standalone page.
- `src/soundTest.ts` — page script.
- `src/styles/sound-test.css` — page styles.
- `scripts/audition-sounds.mjs` — former `npm run test:sound` launcher.

## Former wiring (removed)

- `vite.config.ts` build input `soundTest`.
- `package.json` script `test:sound`.
- Deployed URL `https://lots.github.io/my-LandBattle/sound-test.html` and README links.

## Restore (if ever wanted)

Copy the archived files back to their original paths, restore the Vite multi-page input and the
`test:sound` package script, and re-add the README/maintainer references. The game's own sound
effects and `src/ui/audio.ts` / `public/sounds/` are unaffected by this archive.
