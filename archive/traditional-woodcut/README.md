# Traditional woodcut piece skin — archived

**Status: archived 2026-12-28. Not built, not shipped, not distributed.**
Do not re-enable this feature until approval/clearance has been obtained from the source author/publisher.

## Why archived

The skin used the exact older wooden-set artwork from **Rick Knowlton / AncientChess.com,
*Luzhanqi Rules Booklet* (© 2007)**, extracted from the project's bilingual reference PDF
(original English page 5 images). The booklet's page-1 terms allow free printed/electronic
redistribution of the **unchanged** booklet for non-profit purposes with copyright/contact intact.
Using the extracted artwork inside this application is a separate derivative use and is not
automatically covered by those terms. The project does not claim ownership of this artwork and
does not license it under MIT. Treat this archive as reference material pending permission from
the author.

Attribution for the archived artwork: **Rick Knowlton · AncientChess.com**, © 2007.

## What is in this archive

- `assets/woodcut/` — all 24 extracted/recoloured tile PNGs:
  `{commander,army,division,brigade,regiment,battalion,company,platoon,engineer,bomb,mine,flag}-{red,blue}.png`.
  Red images are the original red wooden tiles (cropped and vertically flipped only);
  `blue` images are dark-green recolours of those same Red tiles. The underlying game side is Blue.
- `screenshots/woodcut-skin.png` — last board screenshot of the woodcut skin.
- `code/` — reference snapshot of the woodcut-era source files just before archival
  (`src/ui/boardView.ts`, `src/ui/app.ts`, `src/ui/i18n.ts`, `src/ui/boardView.test.ts`,
  `src/styles/board.css`, `src/styles/home.css`, `src/styles/overlays.css`).
  This snapshot includes other code present at that time; prefer restoring from the Git tag named below.
- Git tags containing the complete work: **v1.8.26** introduced the optional skin; **v1.8.28**
  switched to the extracted artwork; **v1.8.30** fixed mirroring; **v1.8.31/v1.8.33** changed
  the Blue colourway to dark green; **v1.8.34** reverted the home hero to Insignia and kept
  woodcut only as the Board skin; **v1.8.35** added two small woodcut decorative home tiles.
  **v1.8.35 is the last release containing this feature.**

## Removed from the active app in this archive commit

- Options-page **Piece skin** picker and its `set-piece-skin` action, `pieceSkin` state and
  `luzhanqi-piece-skin` persistence/loading.
- `PieceSkin` / `WOODCUT_ART` exports, 24 asset imports, woodcut rendering branch and
  `BoardRenderOptions.pieceSkin`.
- `.piece--woodcut*` board CSS and `.hero-tile--woodcut-small` / `.hero-tile--small-*` home CSS.
- The two smaller (~50%) woodcut decorative home tiles; home now returns to the three Insignia/back tiles.
- Woodcut Help/Options/README/credits/maintainer references and `docs/screenshots/woodcut-skin.png`.
- Note: a browser's stored `localStorage["luzhanqi-piece-skin"]` value is simply ignored after removal.

## How to restore after approval

1. Record the written permission/clearance and its scope.
2. Prefer restoring from the last good tag, e.g. inspect `git show v1.8.35:src/ui/boardView.ts`
   and the other files listed in `code/` above, or revert/cherry-pick the relevant commits.
   If later non-woodcut changes exist, re-apply only the woodcut-specific parts instead of
   overwriting newer files wholesale.
3. Restore `assets/woodcut/` to `src/assets/woodcut/`, re-add the imports and `WOODCUT_ART` map,
   `PieceSkin` / `pieceSkin` option, i18n strings, CSS, Help/README/credit sections and tests.
4. Restore the attribution (`Rick Knowlton · AncientChess.com`, © 2007) and the rights caveat.
5. Re-run `npm test`, `tsc --noEmit` and the build; refresh screenshots.

Until then this directory is ordinary archived reference material outside `src/` and `public/`,
so it is not part of the Vite bundle or the deployed site.
