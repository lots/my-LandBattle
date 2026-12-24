# Land Battle Chess · 陆战军棋

A local two-player and AI **Luzhanqi (Land Battle Chess)** game built with **HTML5 + CSS + TypeScript**. It supports both **Classic Rules** and **Modern Rules (军种2)**, and the whole interface switches instantly between **English** and **Simplified Chinese**. There is no UI framework, no external image/font dependency, and all artwork, animation, sound and AI run locally.

> 中文说明：[README.md](README.md). Maintainer guide (English): [docs/MAINTENANCE.md](docs/MAINTENANCE.md).

![English home screen](docs/screenshots/en-home.png)

## Features

- **Local two-player**
  - **Open**: both armies are visible; ideal for learning and tactical discussion.
  - **Hidden**: players take turns on one device behind an opaque hand-off curtain. Only your own pieces and already-revealed enemies are visible; combat reveals both participants, and a fallen Commander exposes its own flag.
- **Versus AI**
  - Three difficulties: **Recruit / Veteran / Master**.
  - Runs in a Web Worker so animations stay responsive.
  - **Fair hidden information**: AI samples plausible hidden armies from public facts only and does not peek at hidden kinds or health.
- **Two rule sets, selectable before every game**
  - **Classic Rules**: original rank captures, single-occupant camps, special pieces.
  - **Modern Rules (军种2)**: health, random battle power, health damage, camp stacks/immunity, automatic retreats and full-round healing.
- **Bilingual UI (English / 简体中文)**
  - `EN` / `中文` buttons in the home header and game topbar switch immediately without losing the game.
  - Choice is saved in `localStorage["luzhanqi-lang"]`; default is Chinese.
  - Home, options, setup, battle, battle log/history, toasts, callouts, modal dialogs, end screen, field manual, AI copy, ARIA labels and meta title/description are localized.
  - Piece tiles keep their Chinese calligraphy and gain a **language-neutral corner badge**: ranked pieces `9` Commander … `1` Engineer; `B` Bomb, `M` Mine, `F` Flag. Hidden backs show no badge/health. The field manual includes a badge key with English names.
- **Complete local board engine**
  - 12 × 5 Luzhanqi board with roads, railways, camps, headquarters and diagonal camp links.
  - Full deployment constraints, combat, bomb/mine/engineer/flag rules.
  - Combat reveal, Commander-death flag reveal, no-moves loss, 160-ply battle-free draw.
- **Animation & accessibility**
  - Scatter-in, swap flips, lift/selection, route-following moves and railway trails, clashes, bursts, floating damage labels, callouts, hand-off curtains, victory rays and confetti.
  - Keyboard focus rings, semantic buttons, board-node `aria-label`s, Escape closes non-result modals, `prefers-reduced-motion` support and a synthesized sound toggle.
- **Responsive** across desktop, tablet and 390px phones.

## Quick start

Node.js 22+ is recommended (Vite 8 / TypeScript 7).

```bash
npm install
npm run dev
# Open the printed URL, normally http://127.0.0.1:5173/
```

On Windows you can double-click `play.bat`; it installs missing dependencies, starts Vite and opens the browser. Use `play.bat --no-open` to only start the server.

Production build and preview:

```bash
npm run build
npm run preview
```

`dist/` is a fully static site.

## How to play

1. Choose **Local Duel** or **Versus AI** on the home screen. Use the `EN` / `中文` button (home header or in-game topbar) to switch language at any time.
2. In the options dialog choose **Classic Rules** or **Modern Rules** at the top, then choose visibility/difficulty.
3. Deploy: click one of your pieces and then another own piece to swap them, or use **Shuffle setup**. Confirm when satisfied. Local play alternates Red → Blue deployment; Hidden mode uses a privacy curtain for every hand-off.
4. Move: select your piece, then click a gold marker (empty target) or a red ring (legal attack). Hover/focus previews the route. In Modern Rules, clicking an own camp cycles through selectable pieces in that stack.
5. Use the sidebars for turn/AI state, living-piece counts and battle report; the topbar opens the manual, restarts or exits and toggles sound/language.

### Corner badges

Every visible piece has a small rounded-square badge on its upper-left corner:

| Badge | Ranked piece |
|---|---|
| `9` | Commander (司令) |
| `8` | Army Commander (军长) |
| `7` | Division Commander (师长) |
| `6` | Brigade Commander (旅长) |
| `5` | Regiment Commander (团长) |
| `4` | Battalion Commander (营长) |
| `3` | Company Commander (连长) |
| `2` | Platoon Commander (排长) |
| `1` | Engineer (工兵) |
| `B` | Bomb |
| `M` | Mine |
| `F` | Flag |

The numerals are comparable strength ranks (9 strongest → 1 weakest); they are not scores. Hidden pieces carry no badge, kind class or health markup.

## Classic Rules summary

- Roads move one step; camps also connect diagonally.
- Railways: non-engineers move any distance in a straight line and cannot turn; an Engineer may turn freely anywhere on the rail network.
- Higher rank beats lower rank; equal ranks destroy both. Commanders outrank Army Commanders … down to Engineers.
- A camp protects its occupant (Classic: one piece per camp; it may leave normally).
- Headquarters pin any piece inside; mines and flags never move. Flag must start in a headquarters, mines in the last two ranks, bombs not on the front row; camps start empty.
- A bomb destroys itself and any opposing piece except a flag; bombing a flag still wins. Only an Engineer clears a mine; every other attacker dies to a mine and the mine survives. Engineer-vs-mine leaves the Engineer alive in the mine's cell.
- Every combat reveals both participants. If a Commander dies, its side's flag is revealed.
- Capture the enemy flag to win. A side with no legal move when its turn arrives loses. 160 consecutive battle-free plies (80 per side) draw.
- Hidden play is a shared-device display layer, not an anti-cheat/online security model.

## Modern Rules (军种2) summary

Unchanged from Classic unless stated: deployment, movement, Engineer railway turns and mine clearing, Bomb/Mine/Flag special rules, Commander-death flag reveal, combat reveal, flag capture, no-moves loss and the draw count.

- **Health**: ranked pieces start at 100%, an integer 0–100. Bombs/mines/flags have no health and are not health-fought.
- **Ability**: Commander 100, Army Commander 90, Division Commander 80, Brigade Commander 70, Regiment Commander 60, Battalion Commander 50, Company Commander 40, Platoon Commander 30, Engineer 20 (levels 10…2).
- **Battle power**: each side rolls `r ∈ (0,1]`; power = `ability × current health% × r`. Higher power wins.
- **Damage**: the winner loses no health. The loser loses `(power difference) × another independent roll d ∈ (0,1]`, rounded to the nearest whole percentage, minimum 1 for positive damage, clamped at 0%. Implementation uses `roll = 1 − Math.random()` for each factor; AI search passes a seeded RNG through every simulated battle.
- **Rare exact tie convention**: both sides lose `round(tied battle power × damage roll)`, minimum 1; then normal death/retreat rules apply.
- **Losing defender**: health ≤0 → dies; the winning attacker advances into its cell. Health **1–29** → automatically retreats to the nearest own-half camp; the attacker does not advance. Health **≥30** → stays in its cell; the attacker also stays.
- **Losing attacker**: never retreats; stays at its origin with its remaining health and can keep moving/attacking even below 50% (power uses current health). It only dies at ≤0 health. A winner advances only when the defender died.
- **Modern camps**: only the 5 camps in your own half can be entered/used; any number of same-side pieces may stack. Camp pieces cannot be attacked or fight. A ranked piece needs health **strictly above 50%** to leave a camp or attack from it; at ≤50% it can only stay and heal. Specials such as Bombs keep normal mobility and are not health-gated. Any own mobile piece may enter an own camp via a normal road move.
- **Healing**: after every full round (Red and Blue have each acted; i.e. after Blue's move), every ranked piece in any camp regains **+5%** health, capped at 100%, before draw/no-moves checks. Specials have no health and are skipped.
- **Retreat destination**: nearest own-half camp by Manhattan grid distance; ties choose the lower cell index.
- **Local choices / assumptions**: health is an integer; damage uses already-rolled battle powers; the camp distance tie-break and rare-tie damage rule above are documented implementation choices. These are mirrored in the in-app field manual (both languages) and unit tests.

## AI

Implemented in `src/engine/belief.ts`, `src/engine/ai.ts` and `src/engine/aiWorker.ts`; the full rules engine is `src/engine/rules.ts`.

1. **Information-set sampling**: from revealed enemies, public movement (`hasMoved`) and setup constraints, AI samples plausible hidden formations. Modern camp stacks are sampled by piece ID, not cell; hidden regular pieces get 100 health, hidden specials get none.
2. **Candidate scoring**: for every legal AI move, simulate across shared sampled worlds and average the result. Modern randomized combat also uses the injected seeded RNG, never the real hidden state.
3. **Search**: Recruit = top-3 weighted random after static scoring; Veteran = 1-ply opponent reply; Master = 1-ply screening then 2-ply search for the top 10 candidates.
4. **Evaluation**: signed material value + positional value (advancement, camp, distance to enemy flag); Modern scales both by current health fraction. Zero-sum across colours.

| Level | Worlds | Reply plies | Selection |
|---|---:|---|---|
| Recruit 新兵 | 4 | 0 | weighted random among top 3 — sometimes errs |
| Veteran 老兵 | 10 | 1 (opponent reply) | highest expected score |
| Master 名将 | 14 | screen 1 ply, then deep search 2 plies for top 10 | highest expected score |

AI is a heuristic PIMC player, not a solved-optimal engine. Settings are tuned for browser latency.

## Project layout

```text
src/
  engine/             pure TypeScript rules, belief and AI (no DOM)
    types.ts          GameState / Piece / Move / ruleset / health / outcome types
    board.ts          coordinates, adjacency, rail edges, camps, headquarters, territory
    pieces.ts         piece metadata incl. zh/en names, blurbs, badges, ability/level
    setup.ts          random legal layouts, validation, swaps, makePiece/health
    occupancy.ts      unified cells + Modern campStacks occupancy helpers
    rules.ts          move generation, Classic/Modern battles, retreats, heal, state transitions
    belief.ts         AI information-set sampling (camp stacks by piece id; hidden health reset)
    ai.ts             evaluation, RNG-threaded minimax, three levels, English/Chinese copy
    aiWorker.ts       Worker entry
  ui/
    app.ts            stateful controller + all screen markup (localized via i18n)
    i18n.ts           all EN/中文 UI copy, language persistence, labels, log text
    boardView.ts      board SVG + piece/node/marker markup, bilingual ARIA labels
    effects.ts        movement, clashes, bursts, callouts, route preview
    audio.ts / ambient.ts / icons.ts
  styles/             design tokens, home, board, game, overlays
scripts/              Playwright verification + AI benchmark
docs/                 maintainer guide + curated screenshots
```

## Commands & verification

```bash
npm run dev           # Vite dev server, normally 127.0.0.1:5173
npm run build         # tsc --noEmit + vite build
npm run preview       # preview dist
npm test              # 77 Vitest tests
npm run test:sound    # opens the sound audition page and plays all 15 effects, 3 s apart
npm run ai:bench      # AI latency and self-play
npm run verify:ui     # Classic browser regressions (dev server + system Chrome)
npm run verify:modern # Modern rules UI: options, health, combat, camps, AI, mobile
npm run verify:language # EN/中文 switching, English battle copy, persistence, English mobile
```

All browser scripts use `playwright-core` with the locally installed Chrome; override `CHROME_PATH` if needed. They write process screenshots to ignored `shots/`; selected final images are kept in `docs/screenshots/`. `npm run test:sound` is the exception to the verification scripts' `--mute-audio`: it opens `sound-test.html` in a visible Chrome window, plays every recipe through the real `SoundKit` at 3-second intervals, and closes after about 46 seconds. The same page is also built to the deployed site at `/sound-test.html`. Production verification: `npm run build`, `npm run preview -- --port 4173`, then `node scripts/verify-prod.mjs` (Classic and Modern AI against the built Worker chunk).

Latest verified results: `npm test` **77/77 passed**; `tsc --noEmit` passed; production build passed; Classic UI, Modern UI, bilingual UI and production verification scripts passed.

## More screenshots

| | |
|---|---|
| ![English options](docs/screenshots/en-options.png) | ![English deployment](docs/screenshots/en-setup.png) |
| English options dialog | English Modern deployment screen |
| ![English field manual](docs/screenshots/en-rules.png) | ![English AI options](docs/screenshots/en-ai-options.png) |
| English field manual | English AI difficulty cards |
| ![English modern battle](docs/screenshots/en-battle.png) | ![English modern callout](docs/screenshots/en-modern-callout.png) |
| English Modern battle UI | English Modern battle callout and log |

More images (all in `docs/screenshots/`): `home.png`, `rules.png`, `setup.png`, `route-preview.png`, `battle-callout.png`, `modern-options.png`, `modern-battle.png`, `modern-callout.png`, `modern-camp-stack.png`, `modern-camp-select.png`, `modern-ai-callout.png`, `modern-ai-after-response.png`, `en-options.png`, `en-setup.png`, `en-battle.png`, `en-rules.png`, `en-ai-options.png`, `en-modern-callout.png`, `en-modern-thinking.png`, `en-mobile-home.png`.

## Scope & notes

- Included: local two-player open/hidden, AI hidden play at three levels, Classic and Modern Rules, live English/Chinese switching, animation/audio, responsive layout, static build.
- Not included: online play, accounts/rooms/reconnect, save/resume, flip-chess mode, replay export, board editor.
- Local hidden play only hides information in the UI; DevTools/memory can still see it. Online competitive play would need authoritative server state and a private/public event protocol.
- Fonts prefer installed Chinese brush/Kai fonts for the calligraphy; Latin UI falls back to serif stacks. Decorative brand seal and tile calligraphy are part of the visual identity; functional text is localized through `src/ui/i18n.ts`.
