# Migration Guide — 陆战军棋 / Land Battle Chess

> **Historical note (updated 2026-12-27):** this guide describes the original source-only migration archive. The repository has since gained online man-vs-man rooms, the launch splash, randomized five-clip home field reel and full-bleed non-home backdrop, sampled + synthesized sound effects, the sound audition page, `.lzq` / AC2 record replay, AI-vs-AI sample records, **Save record download after finished games**, a published `samples/` gallery with four auto-play records (linked from the home meta row and replay panel), a **bilingual insignia piece skin** (Chinese names / English reference codes), a **localized game-over tomb icon** (Chinese/Western), a **two-player duel icon** on the home online card, a single-line Chinese mobile home title, a **Combat reveal option** (default Do not reveal), **home hero tiles using the badge-left insignia skin**, a **separate persisted Options page** (Reveal + **Battle Report detail** + **No-combat move limit**), the **per-side no-combat move limit** (default 20, range 5–50, passivity loss, legacy 100-ply draw only for old records), formation-library editing and AI camp blocking, the open-board HQ display option, the traditional-woodcut piece skin using the credited old wooden-set artwork from Rick Knowlton / AncientChess.com (© 2007; Red original, Blue recoloured), online-inspired formation presets with a self-play comparison runner, the **AI-vs-AI live room** (public online spectator room run by the host browser), the home-footer version (`Ver. 1.8.32`), and the auto-closing `play.bat`. Use [README.md](README.md), [README.en.md](README.en.md) and [docs/MAINTENANCE.md](docs/MAINTENANCE.md) for the current feature set, commands and verification; the extraction/install steps below remain valid.

This archive is a **source-only snapshot** for continuing development on another device. It contains the complete application source, automated tests, verification scripts, documentation screenshots and the external reference material.

## 1. Extract

Extract the zip and open the `luzhanqi/` folder in a terminal. The project files are at that folder's root (not nested further).

## 2. Install dependencies

Recommended environment: **Node.js 22+** (the project uses Vite 8 and TypeScript 7).

```bash
npm ci
```

`npm ci` restores the exact dependency versions from the included `package-lock.json`. If you prefer npm to resolve a fresh lockfile, use `npm install`.

## 3. Run

```bash
npm run dev
# Open the printed URL, normally http://127.0.0.1:5173/

npm test              # unit tests: currently 137 tests
npx tsc --noEmit      # TypeScript check
npm run build         # production build into dist/
npm run preview       # preview dist/, normally http://127.0.0.1:4173/
```

On Windows you can also double-click `play.bat`. On macOS/Linux use the npm commands above (the `.bat` launcher is Windows-only).

## 4. Features included in this snapshot

- Classic Rules and Modern Rules (军种2), selectable in the local/AI options dialog.
- Modern health, random battle power, damage, own-half camp stacks/immunity, automatic retreat, full-round healing. Retreat threshold is **30%**; camp leave/attack gate remains **50%**.
- Language-neutral upper-left badges on face-up pieces: ranked `9` Field Marshal … `1` Engineer; `B` Bomb, `M` Landmine, `F` Flag.
- Bilingual UI: **English / 简体中文**, switchable with the `EN` / `中文` button on the home header and in-game topbar. Preference persists in `localStorage["luzhanqi-lang"]`; default is Chinese.
- AI at three levels in a Web Worker (all levels react to the per-side no-combat move limit; Master additionally applies the AI-GUIDELINES heuristic layer: officer HQ guard, Bomb priorities, revealed-flag priority, vanguard/support, post-elimination caution and threatened-camp blocking), three-AI Classic double round-robin with records/standings in `tournament/` (Round 1 archived in the root, Round 2 in `round-2/`, Round 3 in `round-3/`, formation comparison in `formation-comparison/`), online man-vs-man rooms (Game01–Game99, nicknames, spectators), public **AI-vs-AI live rooms** watchable through the same lobby spectator path, Classic/Modern rules, animation/audio, splash screen, randomized home field reel, `.lzq` / AC2 record replay, responsive layout (see the current READMEs for v1.8.32 details).
- Documentation: `README.md`, `README.en.md`, `docs/MAINTENANCE.md`, `docs/AI-GUIDELINES.md` (future AI combat/action principles), `docs/screenshots/`, plus in-app field manual in both languages.
- Reference material: `Reference/` (`军种2.md`, `军种.md`, offline PDF packet in `Reference/PDF/` (six PDFs with `README.md` + `SHA256SUMS.txt`), board diagrams, piece icon PNGs; see `Reference/CREDITS.md` for licences). The original competition-rules DOCX was removed in v1.6.1; its PDF references remain.

## 5. Verification (optional)

The browser verification scripts drive a locally installed Chrome through `playwright-core`; they do not download a browser.

With `npm run dev` running:

```bash
npm run verify:ui
npm run verify:modern
npm run verify:language
```

For production verification:

```bash
npm run build
npm run preview -- --port 4173
node scripts/verify-prod.mjs
```

Chrome is looked up at `C:/Program Files/Google/Chrome/Application/chrome.exe` by default. On another OS/path set `CHROME_PATH` to the Chrome/Chromium executable. These scripts were last run on Windows.

## 6. What is intentionally not in the archive

| Excluded | Why / how to restore |
|---|---|
| `node_modules/` | Platform-specific, large; restore with `npm ci` |
| `dist/` | Generated production output; restore with `npm run build` |
| `shots/` | Large disposable test screenshots; regenerate with the verification scripts |
| `.tools/`, `.bench/`, `.npm-cache/`, logs | Local caches/tooling not part of the project |

All source, styles, HTML, public favicon, tests, scripts, docs screenshots, reference material and lockfile are included. `Reference/` and its credits are preserved; do not remove attribution files when redistributing reference assets.

## 7. Last verified state (snapshot)

- `npx tsc --noEmit` passed
- `npm test` — **137/137 passed**
- `npm run build` passed
- `npm run verify:ui`, `npm run verify:modern`, `npm run verify:language` and `scripts/verify-prod.mjs` passed on the source snapshot
- UI languages: English and 简体中文; default 简体中文
- Test date: 2026-12-24 (Asia/Kuala_Lumpur)
