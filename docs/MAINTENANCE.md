# Maintainer’s Guide — 陆战军棋

This guide is for the next developer who has to change, debug or extend the game. Read it before touching the engine or the UI. The source files also have module-level comments; this document is the map that ties them together.

The app is **vanilla HTML5 + CSS + TypeScript** built by Vite. There is no UI framework, state library, CSS framework or external font dependency. The interface is **bilingual (简体中文 default / English)** via `src/ui/i18n.ts`; all functional UI copy must exist in both languages. The browser holds all game state: the AI and rules run locally, while **online man-vs-man rooms** relay small JSON messages through the public MQTT-over-WebSocket broker `wss://broker.emqx.io:8084/mqtt` (`src/net/online.ts`). There is no custom backend in this repository.

> **First principle:** the rules live in `src/engine/`. The UI never decides what is legal. `src/ui/app.ts` is a stateful controller around that pure engine. If you find yourself writing a rule inside `app.ts`, move it into `engine/rules.ts` (or `setup.ts`) and add a unit test. **`GameState` now has two rule sets (`ruleset: 'classic' | 'modern'`).** Modern camp occupants are NOT in `state.cells`; always use `engine/occupancy.ts` helpers instead of scanning cells directly (details in §2.1 and §3).

---

## 1. Five-minute orientation

```text
User click
   │
   ▼
App (src/ui/app.ts)  ── delegates [data-action] clicks → handleAction()
   │
   ├─ reads rules: engine.rules.getLegalMoves / allLegalMoves / applyMove / resign
   ├─ renders all HTML: app.render(), boardView.renderBoardInner()
   ├─ localizes copy: ui/i18n.ts COPY[this.lang], localize(), kindName(), sideName()
   ├─ sequences animations: ui/effects.ts (Web Animations API)
   ├─ asks AI: new Worker(aiWorker.ts) → chooseAIMove() → same runMove() path
   └─ stores shell state: screen/session/modal/generation/pendingAI
```

| Layer | Files | What it knows | What it must NOT do |
|---|---|---|---|
| Rules + AI | `src/engine/*.ts` except tests | `GameState` (incl. ruleset/health/camp stacks), moves, geometry, sampling, injected RNG | Touch DOM, timers, CSS, `window` |
| Board markup | `src/ui/boardView.ts` | GameState → HTML strings; visibility rule | Mutate state, attach handlers |
| Localization | `src/ui/i18n.ts` | EN/中文 copy, localStorage preference, labels, log factories | Read hidden game state; decide rules |
| Effects | `src/ui/effects.ts` | Board DOM → WAAPI animations/particles | Change game state |
| Controller | `src/ui/app.ts` | Everything: session, modal, render, async flow | Re-implement rules; leak hidden kinds |
| Online transport | `src/net/online.ts` | MQTT presence, topics, room messages, role-based piece redaction, WWII commander suggestions | Decide rules, render DOM |
| Presentation | `src/styles/*.css` | Layout, themes, keyframes, breakpoints | Depend on JS internals beyond documented classes |
| Entry, splash & home reel | `src/main.ts`, `index.html`, `src/ui/splash.ts`, `src/ui/homeReel.ts`, `src/styles/splash.css`, `public/media/home-reel/` | Mount points, initial splash markup, 5 s dismiss timer, randomized home backdrop clips | Game rules |
| Dev tools | `scripts/*`, tests, config | QA / benchmarking | Ship to users |

**Run it:** `npm run dev` (or double-click `play.bat`; closing the last game page stops the server and closes the console after a 2 s reload grace period). `npm test` for the 107 Vitest tests. `npm run build` for the production bundle. `npm run test:sound` for the 15-effect sound audition. Current version: **1.7.2** (shown in the home footer as `Ver. 1.7.2`). See [README.md](../README.md) (Chinese) / [README.en.md](../README.en.md) (English) for commands and screenshots; deployed at <https://lots.github.io/my-LandBattle/>.

---

## 2. Mental model

### 2.1 `GameState` (the authoritative game)

Defined in `src/engine/types.ts`. Read its file comment first.

- **60 cells**, row-major: `cell = row * 5 + col`; `idx(row, col)` in `board.ts`. Rows 0–5 = blue half, 6–11 = red half. Red is bottom/human/always first.
- **`ruleset: 'classic' | 'modern'`** is required and immutable for a game. The pre-game dialog stores its choice in `App.pendingRuleset` and passes it into `startGame(...)`; `state.ruleset` is copied through rematch/new-game configs. Everything from movement to AI evaluation must branch on this field, never on a UI toggle.
- **`revealOnCombat: boolean`** is the immutable pre-game combat-information option. `App.pendingRevealOnCombat` defaults **false** (Do not reveal); local/AI startGame and the online host copy it into the state, and rematch preserves it. `applyMove` marks both participants public only when this is true; commander death still reveals the owner's flag, and the result screen opens remaining board pieces. State factories default to true for legacy tests/records; a missing field in old records/snapshots is treated as true (`state.revealOnCombat !== false`). New Modern LZQ sidecars store `revealOnCombat`; old sidecars omit it and replay with the legacy reveal rule.
- **`cells: (Piece | null)[]`** always length 60. This is the sole occupancy storage in Classic. In Modern, `cells[camp]` is always `null`: all pieces physically in any camp live in **`campStacks?: Record<number, Piece[]>`** (Modern initialises `{}`; Classic leaves it `undefined`). A camp stack is an array in order, last = top, unlimited same-side occupancy. Never read `cells[cell]` when asking "what is at this cell?" — use `piecesAt(state, cell)`; never count pieces by iterating `cells` — use `forEachBoardPiece(state, cb)` / `collectBoardPieces` / `countAlive(state, side)`.
- **Occupancy helpers (`src/engine/occupancy.ts`)**: `piecesAt`, `forEachBoardPiece`, `collectBoardPieces`, `countAlive`, `pieceForMove`, `cloneCampStacks`, `pushCampPiece`, `removeCampPiece`. `applyMove` removes a moving piece from its origin camp stack; `getLegalMoves`/`allLegalMoves` iterate stacks; `pieceForMove` resolves `move.pieceId`. If you add a new consumer that scans `cells`, Modern camp pieces will silently disappear from it.
- **`turn`** is whose turn it is while `phase === 'playing'`; always `'red'` during setup.
- **`phase`**: `setup → playing → over`.
- **`winner` / `reason`**: set when `phase === 'over'`. `winner === null` + `reason === 'draw'` is the only draw state.
- **`moveNo`**: count of completed plies (one move = one ply). The topbar shows `moveNo + 1` while playing, meaning "next move number"; game over shows the completed count. Don't confuse the two when editing labels.
- **`idlePlies`**: consecutive quiet plies with no battle. In code the variable is `capturedAny`, set whenever a defender was present (so a Modern damage-only exchange also resets it); reaching `MAX_IDLE_PLIES = 160` ends in a draw.
- **`lastMove`**: last applied `Move` (for markers/route trail); `null` at start.
- **`dead`**: removed pieces. With `revealOnCombat` true (or legacy states without the field), battle casualties are stored revealed; with false they keep `revealed: false` (in Modern, copies carry their final health, usually 0). Used for statistics, records and AI bookkeeping; `redactForSide` strips unrevealed dead identities from opponent snapshots, and the belief sampler handles them as anonymous ghost slots.
- **`Piece`**: `{id, side, kind, revealed, hasMoved}` plus optional **`health?: number`**. `id` is generated as `${side}-${startingCell}`, stays with the piece through swaps/moves, and is used as a DOM selector (`.piece[data-piece-id="..."]`). Do not create two live pieces with the same id. Modern regular pieces are made by `setup.makePiece()` with `health: 100`; Modern bombs/mines/flags have `health === undefined` because they never use health combat. Classic sets no health fields at all. Health is an integer 0–100, and 0-health pieces never remain on the board. Tests/setup code should use `makePiece`, not object literals, when constructing Modern pieces.
- **`Move.pieceId?: string`** — generated moves always include the moving piece's id (Classic too). In Modern a cell can contain several camp pieces, so `getLegalMoves(state, campCell, pieceId)` needs it; `applyMove` uses `pieceForMove(state, move)` for the same reason. All code comparing moves for equality (e.g. AI Worker replies in `processAIMove`) must compare `pieceId` as well as from/to.
- **Language-neutral symbols & bilingual insignia piece skin.** `KIND_INFO[kind]` carries `symbol`, `nameEn` and `blurbEn` (plus Chinese `name`/`blurb`): ranked pieces use `'9'` Field Marshal, `General`, `Major General`, `Brigadier General`, `Colonel`, `Major`, `Captain`, `Lieutenant`, `'1'` Engineer (comparable rank numbers), specials use `'B'` Bomb / `'M'` Landmine / `'F'` Flag. Every **face-up** tile in both languages uses `.piece--insignia`: imported PNG from `src/assets/insignia/` inside `.piece__insignia-icon`; `.piece__insignia-code` carries the reference code from `INSIGNIA_CODES` in English (`FM`, `GEN`, `MG`, `BG`, `COL`, `MAJ`, `CPT`, `LT`, `ENG`, `B`, `M`, `FLG`) or `KIND_INFO.name` in Chinese (`司令`…`军旗`); `.piece__insignia-symbol` is the `KIND_INFO.symbol` chip (`9…1` / `B` / `M` / `F`) and also keeps the legacy `piece__glyph--badge piece__glyph--<kind>` hooks. Classes `piece--insignia-en` / `piece--insignia-zh` select the code vs Chinese typography; Chinese labels also keep `piece__name` for existing browser checks. Tile footprint is unchanged. English tiles do not print full English names; full names remain in ARIA/reports/manual. Hidden backs return before any insignia/badge/name markup, so no symbol/code/name leaks in either mode. `ariaLabelForCell()` is localized via `kindName/sideName`, the manual's `insigniaKey` shows both, and battle quick-help explains the symbol. `AI_LEVELS` likewise carries `nameEn/rankEn/taglineEn/descriptionEn`; use `aiCopy(level, lang)`. Add all language fields when adding a kind/level; don't reuse a symbol. `explainSwap(state,a,b,side,lang='zh')` owns localized deployment-rejection reasons. Tests: `boardView.test.ts` (50 insignia faces in both languages; English codes; Chinese names; 25 hidden backs no leak). **In-app Help:** `rulesMarkup()` renders the insignia key from `KIND_INFO` + exported `INSIGNIA_CODES`, showing each piece's Chinese name, English name and reference code; `COPY.*.rules.insigniaTitle` / `insigniaAria` explain the bilingual skin, and battle `COPY.*.battle.badgeHelp` is localized and rendered with a language-appropriate `lang` attribute. Update both Help objects and `insigniaKey` whenever the skin/code mapping changes.
  - `revealed` means **public to both players**.
  - `hasMoved` is a one-way latch (never reset). Belief sampling relies on it: mines/flags can never have moved.

**Immutability rule.** `applyMove`, `trySwapSetup`, `resign`, layout helpers etc. never mutate their input `GameState` or its `Piece` objects. They shallow-copy arrays and clone the pieces whose fields change — **and clone `campStacks` with `cloneCampStacks` before mutating any stack**. This lets the UI keep a pre-move snapshot (`outcome.attacker`, `outcome.defender`), and lets the AI branch thousands of simulations safely. If you add a function, follow that pattern; if you clone by spreading a state, remember to also copy swapped/changed pieces.

### 2.2 `Session` (UI-only state)

`Session` lives in `app.ts` and wraps `state` with presentation fields. It is not persisted and not part of the engine.

| Field | Meaning / why it exists |
|---|---|
| `mode`, `visibility`, `difficulty` | Fixed for the whole game; `mode` is `'local' | 'ai' | 'online'`. AI mode forces `hidden`; online rooms also use hidden piece views. The old local hot-seat mode still exists in the engine/controller but has no home-screen entry (replaced by online). |
| `state` | The current `GameState`. Only `commitOutcome`, `resignCurrent`, setup helpers and shutdown mutate it. |
| `setupSide` | `'red' \| 'blue' \| null`; non-null only in `phase === 'setup'`. |
| `viewSide` | `null` = open board (everyone sees all). Otherwise own pieces + `revealed` enemy pieces are face-up. Online: Red host uses `'red'`, Blue guest uses `'blue'`, spectator uses `null` plus `spectator: true` in boardView (all pieces face-up except any piece standing on an HQ cell). |
| `curtain` | `{kind:'setup'\|'turn', side}`; non-null while the opaque handoff screen covers the board in local hidden play. Input is blocked. |
| `selected` / `selectedPieceId` / `legalMoves` / `swapTargets` | Transient interaction state derived from the current state. `selected` is the cell; **`selectedPieceId` is the exact piece id** (essential for Modern camp stacks). Both are reset after every move/phase change; boardView highlights by id when `selectedPieceId` is non-null. |
| `busy` | Blocks board cell clicks while animating, waiting for the outcome delay, or when handoff/AI is active. It is **not** a global disable flag for sidebar buttons. |
| `thinking` | True while waiting for the AI Worker; drives "蓝方推演中…", bars, and worker validity checks. |
| `log` / `logSeq` | UI battle journal (last 90 entries). Each entry stores **both languages** `{id, tone, zh, en}` so a language switch re-renders earlier history too. Public-content invariant described in §4.3. |
| `enter` | One-shot request for the staggered drop-in animation of all tiles on the next render. Consumed by `render()`. |
| `flips` | One-shot set of piece ids that should play the reveal flip animation on the next render. Consumed by `render()`. |
| `online` | Present only in an online room: `OnlineContext {role, gameId, hostId, clientId, selfNick, redNick, blueNick, blueClientId, status, seq}`. Host Red is authoritative; Blue sends move requests and renders host snapshots; spectators subscribe to a redacted public snapshot. |

One-shot queues are intentionally reset in `render()`. Never put persistent state that should survive multiple renders into `enter`/`flips`.

### 2.3 Controls / non-engine state at the App level

- `screen` (`'home' \| 'game'`) selects the top-level markup.
- `modal` (`Modal | null`) is rendered separately into `#overlay-root`. A modal can exist above either screen.
- `generation` — async epoch (see §2.5).
- `pendingAI`, `aiSeq`, `worker`, `workerBroken` — one in-flight AI request and its worker lifecycle.
- `focusCell` — cell whose node should get keyboard focus after the full re-render.
- `sound` — `SoundKit` toggled via localStorage, independent of game state.
- `onlineNet`, `onlineConnecting`, `onlineClientId` — one MQTT client per page; `presence` (Map<GameId, GamePresence>), `presenceStarted`, `presenceSweep` implement the retained Game01–Game99 directory. `lobbyNickname`, `lobbyAsSpectator`, `lobbyBusy`, `lobbyMessage`, `lobbyError`, `lobbyStatus`, `nicknameDraft` (persisted in `localStorage["luzhanqi-nickname"]`) drive the online-entry/lobby modals.
- `hostHeartbeat`, `joinTimer`, `watchTimer` — online lifecycle timers. The host heartbeat (3 s) refreshes retained presence and re-broadcasts the spectator snapshot at the same seq; `joinTimer`/`watchTimer` show an error if no welcome/snapshot arrives.
- `pendingRuleset` — `'classic' | 'modern'`, only the choice ticked inside the local/AI/online-entry options dialog before starting. `data-action="set-ruleset"` updates it and calls `renderModal()`. `startGame(..., ruleset)` bakes it into `state.ruleset`; rematch/new-game reuse the existing state's ruleset instead. `pendingRevealOnCombat` (default false) is the sibling choice rendered by `revealPickerMarkup()` in all three dialogs; `data-action="set-reveal"` (`data-reveal="0|1"`) updates it, startGame/online host bake it into `state.revealOnCombat`, and rematch preserves `config.state.revealOnCombat`.
- `lang` — `'zh' | 'en'`, initialised by `loadLanguage()` from `localStorage["luzhanqi-lang"]`; **default is `zh`** regardless of browser locale. `private get copy()` returns `COPY[this.lang]`. The `toggle-language` action flips `lang`, saves it, calls `applyDocumentLanguage()` (updates `<html lang>`, `document.title`, meta description) and updates the button in place. If `modal` is open or `session.busy` is true it deliberately does **not** call full `render()` mid-animation; the next natural render localizes everything. At idle/home it re-renders immediately. Headers show `EN` in Chinese mode and `中文` in English mode.
- App version is injected at build time by Vite `define: { __APP_VERSION__ }` from `package.json` (see `vite.config.ts`, declaration in `src/vite-env.d.ts`) and rendered in the home footer as `Ver. 1.7.2`. Bump with `npm version x.y.z --no-git-tag-version`; the footer updates automatically.

**Language / i18n layer (`src/ui/i18n.ts`):**

- `COPY` is a nested typed dictionary: `COPY.zh` defines `UiCopy` and `COPY.en` is checked against `typeof zh` at compile time. `src/ui/i18n.test.ts` recursively compares key structure, array lengths and leaf types so a missing English/Chinese field fails unit tests.
- `TIPS`, `LOG_TEXT` (bilingual dynamic battle-log factories), `kindName()`, `kindBlurb()`, `sideName()`, `sideChar()`, `aiCopy()`, `localize()`, `loadLanguage()`, `saveLanguage()` live here. `KIND_INFO` carries `nameEn`, `blurbEn`, `symbol`; `AI_LEVELS` carries `nameEn/rankEn/taglineEn/descriptionEn`; `setup.explainSwap(..., lang)` returns localized rejection toasts (default `'zh'` so engine tests remain unchanged).
- **Use helpers, never concatenate the Chinese fields directly**: `kindName(kind, this.lang)` / `sideName(side, this.lang)` in app, `ariaLabelForCell(..., lang)` in boardView. Hard-coded Chinese in `app.ts` is limited to the `localize(lang, zh, en)` arguments for transient toasts/callouts; all markup reads `this.copy`.
- Dynamic strings that occur mid-sentence use typed factory functions in `COPY` (e.g. `topbar.statusTurn(side, move)`, `options.localFootnote(rule)`) or `localize()` for one-off toasts/callouts.
- `appendLog(textOrFactory, tone)` accepts either a plain string (stored in both languages) or `(lang) => string`; it evaluates BOTH `'zh'` and `'en'` at move time and stores both in `LogEntry`. Use the factories in `LOG_TEXT[lang]` for all game-log entries. `battleRightMarkup()` picks `entry[this.lang === 'en' ? 'en' : 'zh']` when rendering, so switching language re-localizes previous battle history.
- `handleCellClick`/`handleCampClick`/swap toasts use `localize(this.lang, ...)`; `explainSwap` receives `this.lang`. `boardView.renderBoardInner({ lang: this.lang })` drives bilingual node labels and ARIA names; hidden-piece labels still say only hidden/none and never leak kind/health.
- `index.html` stays Chinese as the static fallback; App replaces `<title>`/meta description/`<html lang>` immediately at construction and on toggle. Document title checks in old tests assume the default Chinese path.
- Decorative calligraphy (brand seal `军`, badge `军` on hidden backs, SVG compass text `陆 战`) is intentionally not translated. All face-up tiles in both languages use the insignia skin: badge image + large label (Chinese name in Chinese mode, reference code in English) + symbol chip; hidden backs look the same in both languages. Full English names remain available in ARIA labels, reports, legend and manual. The source/reference samples and attribution are in `Reference/insignia-piece-samples/` and `Reference/CREDITS.md`; runtime copies live in `src/assets/insignia/`.

### 2.4 Visibility and public information

There are two separate visibility layers:

1. **DOM visibility** — `boardView.ts`.
   - `viewSide === null` → every piece is face-up (unless `spectator: true`, see next point).
   - `viewSide === 'red' | 'blue'` → pieces of that side are always face-up; enemy pieces only when `piece.revealed === true`.
   - **Online spectator (`spectator: true`, `viewSide: null`)** → every piece is face-up except pieces standing on any Headquarters cell (`HQ_SET`); `spectatorHidden(cell, spectator)` forces those to hidden backs in both `pieceMarkup()` and `ariaLabelForCell()`. Spectators never receive selection/legal-move markers (`canControl=false`, `selected=null`).
   - Hidden tiles are emitted as `piece--back`; **no `data-kind`, kind class, ARIA text, glyph or health markup contains the identity/health.** Health bars are only emitted when `faceUp && state.ruleset === 'modern' && piece.health !== undefined`. `ariaLabelForCell()` uses `piecesAt()` and lists all visible Modern camp stack pieces (hidden ones as "暗子", no `%`); hidden backs have no `piece__hp-num`.
   - `piece.revealed === true` enemy tiles get `.piece--intel`; after a local hidden turn begins, revealed pieces stay visible across turns.
   - Modern camp stacks are drawn from `state.campStacks` (not cells). Earlier stack entries fan slightly upper-left via `--stack-pos`; a `.stack-badge` (`×N`) marks stacks with N>1. A hidden enemy stacked in its own camp stays a back; a defender that retreated there was revealed by battle.
2. **Information rules** — engine + AI.
   - Engine sets `revealed` on both battle participants (alive or dead) only when `revealOnCombat` is true; with it false, combat alone leaves unrevealed participants hidden, while a flag whose owner's commander just died is always revealed.
   - AI never reads true hidden kinds. Only `src/engine/belief.ts` *generates* plausible kinds via `sampleWorld()`. `chooseAIMove()` passes only that sampled state to `applyMove`/minimax/`evaluateFor`.
   - **Concealed combat UI:** `shouldConcealCombat(outcome)` is true when the session is not open (hidden/AI/online), `outcome.state.revealOnCombat === false`, and the game is not over (the result screen opens the board). In that case `logOutcome()` uses generic side/outcome lines (`hiddenAttackerWins` / `hiddenDefenderWins` / `hiddenBothDie` / `hiddenTie`, no names, health or power), `showCombatCallout()` shows side-only text, `playOutcomeEffects()` skips names/health casualty labels and bomb/mine-specific VFX, and `runMove()`/`outcomeDelay()` avoid kind-specific blast/timing cues. `commandersLost` is logged as flag-position-revealed only. Quiet moves still hide the mover unless public/own-AI. The game-over footer opens all remaining board pieces but does not print dead identities. See §4.3.
   - `redactForSide()` also redacts unrevealed `dead` entries for the opponent; spectator redaction still keeps the existing all-non-HQ-visible rule.

> Local 暗棋 is a shared-device interface, not a security boundary. The complete state lives in JS memory and the DOM/DevTools can be inspected. **Online (v1.7.2)** sends host-authoritative snapshots: each player receives `redactForSide(state, viewerSide)` (enemy unrevealed pieces lose kind/health), spectators receive `redactForSpectator(state)` (only HQ pieces are redacted) — see `src/net/online.ts` and §5.7. This is still a casual client-hosted design: the Red host browser holds the full state and the public broker is unauthenticated; a hardened competitive mode still needs a trusted server (see §10).

### 2.5 Async work, generation, and why moves don't fight

A move involves awaits (WAAPI animation, sleep, Worker round-trip). Meanwhile the user can confirm a resign/rematch/home modal. Without protection, the old async flow would later commit its outcome and overwrite the new state. The pattern that prevents this:

```ts
const gen = this.generation;          // capture before awaits
await something();                    // animation / sleep / worker response
if (gen !== this.generation) return;  // stale flow stops here, every time
```

- `startGame()`, `goHome()` and `resignCurrent()` increment `generation` (and clear `pendingAI`).
- `runMove()`, `commitOutcome()`, `afterMoveSettled()` and the AI fallback timers check the epoch after awaits.
- `requestAIMove()` records `PendingAI { id, generation, seed, moveNo }`. `onAIResponse()` rejects stale ids; `isPendingStillValid()` additionally checks the session exists, epoch matches, still playing, still blue's turn, `moveNo` unchanged, and `thinking === true`.
- **Rule for future edits:** every new `await` in `app.ts` needs a `gen !== this.generation` check before the next state/DOM write. Every new AI message field correlating a request must include/check the epoch + move number + id as appropriate.

There is deliberately **one** pending AI request at a time. Do not post parallel AI requests.

```text
handleCellClick / AI response
        │
        ▼
     runMove(move)                           ← busy=true, selection cleared, render
        │  applyMove(state, move)  (result kept aside; state not assigned yet)
        │  animatePieceMove… → maybe rebase+cancel → animateClash
        ▼
   commitOutcome(outcome, gen)              ← state = outcome.state, flips, log
        │  render(); effects(); await outcomeDelay()
        ▼
   afterMoveSettled()                       ← exactly one branch:
        ├─ phase 'over'        → render + showGameOverModal()
        ├─ local + hidden      → render + curtain {kind:'turn', side: turn}
        ├─ AI mode, turn blue  → thinking=true, render, sleep, requestAIMove()
        └─ otherwise           → busy=false, thinking=false, render (human turn)
```

---

## 3. Rules implementation map

Everything in this table is in `src/engine/`, and every row is covered by `engine.test.ts` / `modern.test.ts` / `belief.test.ts` / `ai.test.ts`. Modern-specific logic exists only inside `applyMove`/`getLegalMoves` branches gated by `state.ruleset === 'modern'`; keep the Classic path behavior-identical when editing.

| Rule / concern | Code | Notes / gotchas |
|---|---|---|
| Board cells, camps, HQ, roads, rails | `board.ts`: `CAMPS`, `HQ`, `ADJ`, `RAIL_EDGES`, `RAIL_ADJ`, `isRailEdge`, `cellPoint`, `isOwnTerritory` | One source of truth for geometry. Camps have no static owner geometrically; Modern accessibility/retreat uses `isOwnTerritory(side, camp)` (own half only). Diagonals exist only incident to camps. Rails: rows 1/5/6/10 all cols, cols 0/4 rows 1–10, plus central bridge `(5,2)–(6,2)`. |
| Setup legality | `setup.ts`: `canPlaceKind` | Camps empty, own territory only, flag on own HQ, mine in back two rows, bomb not on front row. |
| Random deployment | `randomLayout` | Flag + a mine take the two HQs (heuristic); two mines in back rows; two bombs off the front row; all remaining mobile kinds shuffled into free cells. Uses the passed `Rng` only. |
| Layout validation | `validateLayout` | Throws on first violation. Tests run 400 seeds. Not run in production per move. |
| Setup swap | `trySwapSetup`, `explainSwap`, `validSwapTargets` (App) | Swaps whole `Piece` objects; `explainSwap` returns `null` both for "legal" and for same-cell no-op. IDs move with the piece. |
| Occupancy across cells/camps | `occupancy.ts` helpers | Classic: camp pieces are ordinary `cells`. Modern: all camp pieces live in `campStacks[cell]` (same-side stack, unlimited), `cells[camp] === null`. Always use `piecesAt`/`forEachBoardPiece`/`countAlive`; AI, UI, setup-count screens and logs must not scan `cells` alone. `pieceForMove` resolves a stacked mover by `move.pieceId`. |
| Selecting movable pieces | `rules.getLegalMoves` | Mines/flag immobile; any piece standing in any HQ immobile; Classic camp protection blocks enemy entry. **Modern:** an own-half camp is a legal voluntary destination only while **empty**; opponent camps are forbidden (also for retreats); automatic low-health retreats bypass `getLegalMoves` and may stack into an occupied own camp; a ranked camp piece needs health strictly >50 to leave/attack, specials have no health gate; camp pieces leave only by road adjacency (camps are not rail nodes); low-health ranked pieces outside camp are fully mobile. |
| Road moves | `rules.addRoadMoves` using `ADJ` / `canEnter` | One orthogonal step, or one diagonal step incident to a camp. `canEnter` is ruleset-aware: Classic blocks enemy-occupied camps; Modern allows an own camp only when it is in the mover's own half **and `campStacks[to]` is empty**, forbids enemy/opponent camps, and otherwise stops only on friendly cells. Automatic retreat stacking happens directly in `applyMove` via `pushCampPiece`, not through `canEnter`. |
| Railway moves | `getLegalMoves` branches | Engineer: BFS over `RAIL_ADJ`, visits empties, can take first enemy but not pass; path rebuilt from `prev`. Others: scan four cardinal directions while consecutive edge `isRailEdge()`, stop after first occupied cell; no turns. Camps are never rail nodes. Every generated move gets `pieceId`; sort tie-break includes `pieceId`. |
| Combat matrix (Classic + all Modern specials) | `resolveCombat` (plus `rankOf`) | Check order: flag → bomb → mine → rank compare. Flag beaten by any attacker including bomb; bombs die with everything except flag; engineer beats mine, others lose to mine; equal rank both die. Keep `rankOf()` in sync with `KIND_INFO[kind].rank`. Modern calls this only when at least one participant is a special piece; engineer-vs-mine behavior is unchanged. |
| Modern ranked combat | `rollModernBattle`, `healthOf`, `modernBattlePower`, `applyMove` modern branch | Hidden-info-independent pure helper. Consumes 3 raw RNG values in order: attacker roll, defender roll, damage roll, each `1 - rng()` clamped to (0,1]. Power = `(rank+1)*10 × health%/100 × roll`; higher wins, winner loses no health; loser loses `round(|power diff| × damageRoll)`, min 1 per positive raw damage, clamp 0. Exact tie: both lose `round(tiedPower × damageRoll)` (min1) — convention documented in rules.ts README. `outcome.modern: ModernBattleReport` carries every intermediate. `applyMove` accepts `options.rng`, default Math.random. |
| Modern retreat / advancement | `rollModernBattle` + `nearestOwnCamp` + `applyMove` | Losing defender: ≤0 dead → attacker advances; **1–29 after damage** → remove from `cells[to]`, push a `hasMoved:true` copy (revealed only if revealOnCombat is on or it was already public) into `campStacks[nearestOwnCamp(side,to)]` **even if that camp already holds friendlies**, and **the winning attacker advances into the vacated defender cell** (`attackerAdvanced:true`); **≥30 stays** and the attacker stays. Losing attacker stays at origin (even <50) unless dead; winner never loses health. Exact-tie branches keep the attacker at origin when the defender retreats; only a sole surviving attacker advances when the defender died. `nearestOwnCamp`: own-half camps only, Manhattan distance, lowest cell index tie-break. The camp exit/attack gate is separate and remains strictly >50. |
| Modern camp healing | `healCampPieces` called at end of `applyMove` | Runs after **Blue's move** completes a full round (red always starts), only if not already over (not flag), before draw/no-moves checks. All ranked pieces in every `campStacks` entry regain +5, capped 100; special pieces (undefined health) are skipped. `outcome.healed: CampHealReport[]` records before/after/cell; journal logs count only. |
| Applying a move | `applyMove` | Clones cells/dead and (Modern) campStacks; removes attacker from origin; resolves quiet joins or battle; marks participants revealed **only when `state.revealOnCombat !== false`**; sets `hasMoved`; flag capture ends game; commander death reveals own flag regardless; increments counters/turn; (Modern) heals after Blue; draw and no-moves checks. Special battle branches are shared by both rule sets. |
| Commander death reveal flag | `applyMove`, `capturedAny` block | Only checks the two battle participants and whether their id is in `dead`; the flag is marked revealed and added to `outcome.revealed`. |
| No-moves loss | end of `applyMove` via `hasAnyLegalMove` | Disabled by `options.checkNoMoves === false` inside AI search. `minimax` + `processAIMove` handle no-moves there. |
| Draw | end of `applyMove`, `MAX_IDLE_PLIES = 160` | Any battle (defender present, even if nobody dies in Modern) resets `idlePlies` to 0. `winner = null`, `reason = 'draw'`. Healing is applied before draw/no-moves checks. |
| Resign | `rules.resign(state, side)` | Pure state transition; UI then reveals everything and shows result modal. |
| AI beliefs | `belief.ts`: `remainingUnknownCounts`, `hiddenEnemySlots`, `hiddenEnemyRefs`, `sampleWorld` | Uses `forEachBoardPiece`; hidden camp stack pieces produce duplicate slots and are assigned by `piece.id`, not cell. Sampled hidden regular pieces get health100; sampled specials delete health. See §4.4. Must never read hidden kinds/health; update if setup/rules change. |
| AI evaluation/search | `ai.ts`: `AI_LEVELS`, `evaluateFor`, `minimax`, `scoreCandidate`, `chooseAIMove` | Iterates occupancy (camp stacks included), discounts material/position by current health fraction in Modern, passes the decision `rng` into every simulated `applyMove` (random Modern battles) and recursive minimax. See §4.4. |

**If you change a rule, update all four places:** the engine code + unit tests (`modern.test.ts` when touching Modern), `app.ts` `rulesMarkup()` manual copy, `README.md`, and any UI cue/verify script that depends on it. The README table of AI settings is also hand-maintained. Changing ruleset semantics also means updating `scripts/verify-modern*.mjs` and the renderer's ruleset-specific branches.

---

## 4. Move lifecycle in detail

### 4.1 Animation vs state commit (the most important sequence)

`runMove(move)` in `app.ts`:

1. Captures `gen`, sets `busy = true`, clears selection, plays `move` sound, and **renders before animating**. Rendering gives a clean DOM matching the pre-move state with selection markers cleared.
2. Looks up the attacker via `pieceForMove(state, move)` (must not read `cells[move.from]`: a Modern camp piece may be in a stack), then the mover tile by `attacker.id` and target tile by target id (if any). The defender can only be in an ordinary cell, so `state.cells[move.to]` is correct for the target. Computes `outcome = applyMove(state, move)` immediately (Modern combat uses Math.random here; AI simulations pass an injected rng instead) but **does not assign it to `session.state` yet**. This is what allows the animated piece to remain in the old position visually.
3. `trailMove()` draws a fading route under the board in the route layer.
4. `animatePieceMove()` lifts the tile and visits every cell in `move.path` via WAAPI keyframes. Wait for `animation.finished`, catching cancellation.
5. For an attack only: `rebasePieceToCell()` sets inline left/top percentages to the target, then `animation.cancel()` releases the forward-fill without snapping back. Then `animateClash()` runs a 260 ms (380 ms for bombs) lunge/shake; bomb hits also trigger `.board--shake`.
6. `commitOutcome(outcome, gen)` assigns the new state, queues reveal flips, logs the move, renders, then spawns **post-render** effects (particles/callout/floating casualties/confetti) on the new DOM. It sleeps `outcomeDelay()` — 260 ms for a quiet move, ~1.3–1.75 s for fights/flag, 500 ms reduced-motion fights — while `busy` stays true.
7. `afterMoveSettled()` dispatches to the next phase (see diagram in §2.5).

**When adding effects:**

- Before-state visual work goes before `commitOutcome`; after-state bursts/callouts go in `playOutcomeEffects` after `render()` — because `render()` replaces the DOM.
- If you add/remove an await in `runMove`/`commitOutcome`, re-check every `gen !== this.generation` guard and make sure `afterMoveSettled` is still reached exactly once.
- Duration of effects must fit inside `outcomeDelay` (otherwise the next turn starts while a callout is still on screen and `busy` would have released early). `effects.showCallout` defaults to a 1500 ms hold.
- `pieceEl` may be absent only if the board changed unexpectedly; still wait a short frame so the flow does not become synchronous. Never force state updates from an animation callback without the generation guard.
- `reduced-motion` is checked both in `effects.ts` and CSS (`.board--shake` is handled by animateClash; reduced-motion skip returns before WAAPI calls). App's `outcomeDelay` shrinks too. Keep these paths in sync.

### 4.2 Reveal flips and opening the board at game over

- `outcome.revealed` contains only newly public pieces (not ones already revealed). `commitOutcome` adds each id to `s.flips`; `render()` passes it to boardView; `pieceMarkup` adds `.piece--flip-in`; CSS keyframes `pieceReveal` animate the 3D turn. `s.flips` is replaced with an empty Set so later clicks do not replay it.
- At game end `commitOutcome` adds all still-hidden alive pieces to `flips` and sets `viewSide = null`, so the result screen visibly reveals everything. `resignCurrent` uses `revealEverything()` for the same effect.
- When a commander dies, `applyMove` adds the alive flag to `revealed`; its id arrives in `outcome.revealed`, so the flip is automatic. No extra UI branch needed — preserve that contract if you change the engine.

### 4.3 Battle log anti-leak rule

`logOutcome(outcome)` in `app.ts` is the public journal. It must remain safe when the device is handed to the other local player. Current logic:

```ts
const known =
  s.visibility === 'open' ||
  attacker.revealed ||                 // already public before this move
  (s.mode === 'ai' && attacker.side === 'red'); // human's own piece, visible only to human
// Inside appendLog((lang) => ...): use the language-specific helpers.
const name = known ? kindName(attacker.kind, lang) : LOG_TEXT[lang].hiddenPiece;
```

- Quiet moves: only print kind when `known`; otherwise localized hidden-piece label (`暗子` / `hidden piece`).
- Any attack: the engine has already made both participants public, so result lines (`击败` / `击退` / `同归于尽` / `夺取军旗`) name both sides' kinds.
- Modern ranked battles use `outcome.modern` (not Classic result wording): logs choose `击败（生命归零）` / `击退 → 退守行营` / `重创（-X% → Y%）`, or `双方势均力敌…`; the Modern callout shows rolled `战力 a : b`, health transitions, retreat destination/percentage, or death. Special Modern battles have no `outcome.modern` and use the Classic wording.
- The Modern heal entry logs only `行营休整 · N 枚棋子恢复 5% 生命`; **never** names/ids/kinds, because a hidden enemy piece may be healing in its camp. The number is already visible via stack count.
- AI mode names the human's red moves because the log is only shown to the human. Local hidden mode is stricter: no `known` shortcut for either side's unrevealed movers.
- Don't add debugging detail to `appendLog` (like "(from 35)") that could identify a hidden piece. If you add private log channels, remember the DOM/screen is shared in local hidden play.
- `appendLog` escapes text at render; `escapeHtml` exists for dynamic text. Most copy is internal templates; never introduce `innerHTML` with unescaped user input.
- **Bilingual history:** `appendLog` takes a string or `(lang) => string`; factory entries are evaluated for both languages at move time and stored in `LogEntry.zh/.en`. All `logOutcome` branches call `LOG_TEXT[lang]` factories with localized side/piece names, so `verify-language.mjs` can make an English move, switch to Chinese, and see the old log translated (and switch back). If you add a log line, call the factory for both languages; never embed only one static language unless the text is language-neutral. Hidden-info rules apply equally to both language variants.

### 4.4 AI implementation notes

Files: `engine/belief.ts`, `engine/ai.ts`, `engine/aiWorker.ts`; orchestration in `app.ts` (section "AI worker").

**Information sampling (belief.ts):**

1. `remainingUnknownCounts(state, viewerSide)` begins with a full 25-piece bag and subtracts every *revealed* enemy piece (alive and revealed dead), including revealed pieces in Modern camp stacks (uses `forEachBoardPiece`). `hiddenEnemyRefs` lists `{cell, piece}` for every unrevealed living enemy piece — a Modern camp with several hidden enemy pieces contributes its cell once per piece. `hiddenEnemySlots` is the compatibility cell-index projection (duplicates intentional). With `revealOnCombat: false`, unrevealed dead enemies stay in the unknown pool but have no board slot: `sampleWorld()` adds one anonymous **ghost** pending slot per unrevealed dead enemy (ghosts may take any kind except flag; no cell constraints). Counts must equal living hidden refs plus ghosts, or sampling throws.
   - Assignment is **by `piece.id`, not by cell** (a camp cell is not unique in Modern). The sampler rebuilds hidden copies in `cells` and `campStacks`, preserving stack order. If a hidden living piece is sampled as a ranked kind it gets `health: 100`; sampled specials have `health` deleted. With reveal on, an unrevealed living piece cannot be wounded; with reveal off, hidden living pieces still carry no public damage and are sampled at full health. `hasMoved` on hidden pieces is retained from public movement history, so the Classic constraints still apply.
2. Hard constraints applied while generating one world:
   - flag on an unknown enemy HQ slot that has never moved (`!hasMoved`) — a mobile piece that moved into an emptied HQ can never become the flag;
   - mines only on never-moved back-row cells;
   - bombs never on the front row unless the piece has moved (it could have started elsewhere);
   - all remaining ordinary mobile kinds fill leftover slots uniformly at random.
3. The sampler deliberately ignores softer inferences (a long rail rider is probably high rank; a turning rail piece must be engineer, etc.). That keeps AI code and performance simple. If you add rules that correlate kinds with positions/moves, add them here and a `belief.test.ts` case.
4. **Never read hidden `kind` in belief code.** `sampleWorld` overwrites kinds from counts. `deterministicWorld` is a last-resort fallback (constant rng 0.5); if sampling fails there it returns the original state, which is a cheat-capable fallback. In a valid state it should never be reached — investigate any fallback logging.

**Scoring/search (ai.ts):**

- `AI_LEVELS`: recruit = 4 worlds, no reply search, top-3 random weighted choice; veteran = 10 worlds, 1-ply reply minimax; master = 14 worlds, screen every move with a 1-ply score, then 2-ply search for top 10 candidates (`screenPlies`, `deepCandidates`). `topChoices` drives weighting only for recruit.
- `chooseAIMove` creates one shared set of `worlds` per decision (common random numbers), shuffles legal moves for tie breaking, evaluates each candidate with `scoreCandidate` (averages terminal/minimax values across worlds), then picks highest or random-weighted top-N.
- `scoreCandidate` applies the candidate on each sampled world with `checkNoMoves:false, rng`; at reply depth 0 it separately adds a win if the opponent has no legal move. At depth >0 it runs `minimax` with full alpha-beta windows **and the same rng**. `chooseAIMove(state, side, difficulty, rng)` threads that rng through sampling, candidate simulations and recursive search, so Modern randomized battles are also reproducible under a fixed seed. Classic ignores rng.
- `minimax` is standard negamax from the AI's perspective on a **determinized (fully visible) world**. `depth` = number of plies after the current node. Terminal `WIN_SCORE = 1_000_000`; draws score 0. It generates moves fresh at every node and uses `applyMove(..., {checkNoMoves:false, rng})` for speed. A no-move node returns `±WIN_SCORE` itself.
- `evaluateFor` = signed material value from `KIND_INFO.value` plus `positionalValue` (advancement, camp bonus, closeness to enemy flag), both multiplied by the Modern health fraction (`Piece.health/100`) when defined. It iterates `forEachBoardPiece` so camp-stacked pieces count. The same helper must remain colour-symmetric for both sides; a unit test checks zero-sum in both rule sets.
- The search runs in `aiWorker.ts` on the blue side only. It receives a structured clone of the real `GameState` — that state technically contains all true kinds AND hidden health/camp stacks! **AI integrity therefore depends on `chooseAIMove`/`belief.ts` not reading hidden kinds/health**, not on the worker message being scrubbed. Do not add features to AI that inspect hidden state directly; route them through the belief sampler. The worker protocol (`{id,state,side,difficulty,seed}` / `{id,move,elapsedMs,error?}`) is unchanged; structured clone carries the new fields. Worker replies include `move.pieceId`, and `processAIMove` validates it along with `from`/`to`.

**Tuning & verification:** run `npm run ai:bench` after changing `AI_LEVELS`, evaluation weights, or search code. It reports single-position latencies for all levels and plays some full self-play games. The dev machine benchmark at the time of writing (opening positions): recruit ≈2 ms, veteran ≈26 ms, master ≈138 ms average; the `master vs veteran` self-play used ~6.7 s total AI time across 87 plies. Latency grows with branching in open midgames; verify in the browser after tuning. If you add a `Difficulty` id, update `AI_LEVELS`, the `Difficulty` union, README table, and any tests/verify code that assumes three levels.

**Worker protocol / fallback:**

- `AIRequest {id, state, side, difficulty, seed}` → `AIResponse {id, move, elapsedMs, error?}`.
- App creates the Worker lazily via `new Worker(new URL('../engine/aiWorker.ts', import.meta.url), {type:'module'})`; Vite emits it as `dist/assets/aiWorker-<hash>.js`.
- `requestAIMove()` posts the state; `onAIResponse` checks pending id + `isPendingStillValid`; errors/null go to a main-thread fallback (`chooseAIMove` after `setTimeout(30)` so the UI can paint; if that throws, a random legal move). `worker.onerror` sets `workerBroken`, terminates, and resolves pending via fallback. Normal browser play never uses this fallback.
- Don't import DOM-dependent code (audio/icons/styles/app) into `aiWorker.ts` or `engine/`. Vite compiles the Worker as a separate module graph.

---

## 5. UI architecture

### 5.1 Rendering and events (`src/ui/app.ts`)

- **Event delegation**: the `App` constructor registers one `click` listener on `#app` and one on `#overlay-root`. `onClick` finds `closest('[data-action]')` and calls `handleAction(action, el)`. To add an interaction:
  1. add the markup with `data-action="your-action"` (and any `data-*` payload such as `data-cell`, `data-mode`, `data-visibility`, `data-difficulty`, `data-ruleset`);
  2. add `case 'your-action'` in `handleAction`. The option-dialog rule-set buttons use `data-action="set-ruleset" data-ruleset="classic|modern"` (updates `pendingRuleset`, repaints modal only). The existing `start-game` choice cards read mode/visibility/difficulty and take the rule set from `pendingRuleset`; rematch/confirm-new read `config.state.ruleset`.
- Hover/focus route preview is also delegated (`pointerover/out`, `focusin/out` on `#app`), only when a selected piece has a legal move to that node (`.node.is-legal` / `.is-attack`).
- **Language switch**: both `topbarMarkup()` and `homeMarkup()` include `languageButtonMarkup()` (`[data-action="toggle-language"]`, text `EN` in Chinese mode / `中文` in English). `handleAction` calls `toggleLanguage()`: flips `this.lang`, persists via `saveLanguage`, sets `<html lang>`/title/meta, updates all switch buttons in place, then calls `render()` unless a modal is open or `session.busy` (so it never cuts a move animation). No game state is lost. Since the buttons live under modals, a modal's stored confirm copy is not expected to change while open.
- **Full re-render**: `render()` builds the entire game screen via template strings (`topbarMarkup`, `underBoardMarkup`, sidebars, `boardView.renderBoardInner`, `curtainMarkup`), sets `#app.innerHTML`, then calls `renderModal()` and `afterRender()`. Selection clicks also rebuild the DOM. **Do not** hold references to DOM nodes across `render()` calls; re-query by id/class after rendering. **Do not** rely on CSS entry animations on big containers: an animation attached to an element always present (e.g. `.game`) replays on every re-render and can dim the whole UI for 0.45 s; this was deliberately removed. Only one-shot classes (`pieces--enter`, `piece--flip-in`, `.board--shake-after`) are used.
- **Modern selection state**: `Session.selected` is the cell AND `selectedPieceId` identifies the piece. `render()` passes both to `renderBoardInner`; `pieceMarkup` highlights by `piece.id` when `selectedPieceId` is non-null (Classic setup/legacy uses cell fallback). `handleCellClick` reads occupants via `piecesAt`, a destination camp join is checked before own-piece selection, and `handleCampClick` implements Modern camp behavior: filter own stack pieces with `getLegalMoves(..., piece.id).length > 0`, select first, repeated click cycles to the next selectable piece, no selectable → explanatory toast (wounded ≤50% / no route). Clicking a legal camp destination always moves the already-selected piece in instead of selecting the stack. Reset both fields on every selection clear.
- Modal markup lives separately in `#overlay-root`; toasts in `#toast-root`. `index.html` defines both plus `#app`. `renderModal()` clears/sets `body.has-modal` (scroll lock) and recreates the modal from `this.modal`.
- `showGameOverModal()` sets `modal = {type:'gameover'}` and calls `renderModal()`; `renderModal()` launches overlay confetti. Do not call confetti twice.
- `afterRender()` scrolls `#log-list` to bottom and restores keyboard focus to `node[data-cell=focusCell]` if no modal/curtain is covering it, then clears `focusCell`.
- **`scrollToTop()`** is called on `startGame`, `goHome`, `confirmSetup`, `dismissCurtain`. On mobile the controls sit below the board; without resetting scroll the new phase would appear scrolled past the board. Consider it whenever you add a major layout/phase transition.

### 5.2 Templates and safe HTML

- Markup stays in `app.ts` / `boardView.ts`, but **visible copy comes from `COPY[this.lang]` / `i18n.ts` helpers**. Do not hard-code a new English/Chinese label directly in a template; add both languages to `i18n.ts` (unit test enforces matching shapes). Per-piece dynamic metadata uses `kindName`/`kindBlurb` or `AI_LEVELS[*].*En`; `escapeHtml` still escapes log text at render. Don't add URL/query-param content to `innerHTML` without escaping.
- Icons come from `icon('name')` in `ui/icons.ts` (inline SVG strings). Missing name returns an empty icon.
- **Home online-mode icon:** the `mode-card--online` button in `homeMarkup()` uses `icon('duel')`, not `icon('swords')`. `duel` draws two opposing player busts with a zigzag clash bolt between them to communicate man-vs-man combat at button-icon size. `swords` remains for the saying tag and the online-entry “enter as player” button; `tombZh`/`tombWest` are used only for the game-over stat.
- BoardView's buttons have `aria-label`; decorative tile layers are `aria-hidden`. Keep `.node` as real `<button type="button">` for keyboard users and event delegation.
- The board double-click etc. are not used; taps work because hover previews skip touch pointers.

### 5.3 Modals, curtain, game over

| UI | Trigger | Dismiss |
|---|---|---|
| Local options / AI options / online entry | Home mode card (`open-local`, `open-ai`) or the online card. All show the Classic/Modern rule-set picker and the Reveal / Do not reveal picker (`pendingRuleset`, `pendingRevealOnCombat`; default Classic + Do not reveal). Online host's choice is copied into the room state/presence; Blue inherits it. | X, backdrop mousedown, Escape |
| Field manual | Home/nav/topbar (`open-rules`) | X, backdrop, Escape. Scrollable. |
| Confirm (home/new/resign) | `request-home`, `request-new`, `request-resign` | Cancel/close, backdrop, Escape; primary executes the matching `confirm-*`/rematch. |
| Game over | rule/engine/game flow ends (`showGameOverModal`) | NOT backdrop/Escape. Buttons: go-home, rematch (non-online), save-record when a record is available. Top-right X is go-home. |
| Pass-and-play curtain | `session.curtain` set in setup handoff/after hidden moves | Only `data-action="dismiss-curtain"` button. It is rendered in-app (not a Modal), covers everything with opaque background (z-index 90). |

- `Modal` type is defined near the top of `app.ts`. Confirm buttons' actions are literal ids; adding one requires a `case` in `handleAction`.
- Game over copy/stat values are derived from `state.winner`, `state.reason`, alive counts and `dead.length`. If you add a new `WinReason`, update `gameoverMarkup()` copy and likely `rules.ts`, tests, README.
- **Game-over stat icon:** the middle stat in `gameoverMarkup()` (`.result-stat__flag`) previously used `icon('swords')`; it now uses **`tombZh`** when `this.lang !== 'en'` and **`tombWest`** when `this.lang === 'en'`. The Chinese tomb is a rounded burial mound with an upright tablet/inscription; the Western tomb is a rounded headstone with a cross. Both are inline SVGs in `src/ui/icons.ts`, inherit the existing 23px `.result-stat__flag .icon` sizing and gold color, and appear on victory, defeat and draw result variants. Keep `swords` for its unrelated menu/saying/enter-room uses. The icon changes with the UI language on re-render; no copy key or asset file is involved.
- `result modal` is informational; closing it goes home or starts a fresh game. Record playback is a separate view-only screen opened from the third home card: `onFileChange` reads a `.lzq`/`.ac2`/`.txt` file, `buildLzqReplay()` validates/replays it, and `Session.mode === 'replay'` sets `viewSide = null` (all pieces visible) with no board input, AI, resign or rematch actions. Replay `next`/auto-play uses `advanceReplayAnimated()`: piece travel runs through `animatePieceMove(..., REPLAY_MOVE_SCALE)` (1.8×), combat runs the same `animateClash` → `spawnBurst` → `spawnCombatBlast` effects as live play, and autoplay waits for each animation/hold before scheduling the next ply. The replay timer and transport actions live in `src/ui/app.ts`; `buildLzqReplay()` lives in `src/engine/record.ts`.
- **Live recording & Save record:** `Session.recorder` is an `LzqGameRecorder` (Modern) or `Ac2GameRecorder` (Classic). `ensureGameRecorder(s, initialState)` starts it from the initial playing state (`moveNo === 0`) for AI/local games and for the online host Red; `runMove()` calls it before the first `applyMove()`, and `commitOutcome()` calls `recorder.add(outcome.state.lastMove, outcome)` before assigning the new state. `finishGameRecorder(s, finalState)` handles non-move endings (resignation / AI no-moves) via the recorders' `finish()`. The finished record is cached in `s.recordText`; on online game over the host calls `publishOnlineState()` which attaches `record` to the final Blue and spectator `RemoteStateMessage`s (not to periodic spectator heartbeats). Blue/spectators store that text in `Session.recordText`; they never run a local engine recorder. `canSaveGameRecord(s)` is true only when `state.phase === 'over'` and a recorder or received record exists. The left sidebar's over-state actions and the game-over modal actions both render `[data-action="save-record"]`; `saveGameRecord()` builds a UTF-8 Blob and downloads `luzhanqi-<ruleset>-<UTC timestamp>.lzq`, then toasts `savedRecord`. Classic resignations add the replayable `;LZQ-RESIGN[A|B]` AC2 comment extension; Modern resignations use `sidecar.result.reason === 'resign'` and replay reconstructs the final state with `resign()`. Records are not saved automatically to storage; the user chooses the download location. `npm run record:ai` remains the AI-vs-AI sample generator.
- **Published sample folder / auto-play links:** `public/samples/` is copied verbatim to the deployed site at `/samples/`; it contains `index.html` (a static gallery of four cards), `README.md`, and copies of `records/ai-vs-ai-classic.lzq` (75 plies, Red), `records/ai-vs-ai-modern.lzq` (325 plies, Red), `records/ai-vs-ai-classic-2.lzq` (103 plies, Red) and `records/ai-vs-ai-modern-2.lzq` (88 plies, Blue). The gallery's **自动播放 / Auto-play** links target `../?sample=classic`, `../?sample=modern`, `../?sample=classic-2` and `../?sample=modern-2`; download links point at the raw `.lzq` files. In `main.ts`, a valid `?sample=` value calls `skipSplash()` (removes `#splash`/`splash-active`) instead of starting the 5-second splash, then `app.openSampleRecord(sample)`: it fetches `samples/ai-vs-ai-<sample>.lzq` relative to `document.baseURI`, calls `buildLzqReplay(text)`, `startReplay(data, fileName)`, and `toggleReplayPlayback()` so playback begins automatically. Invalid/missing query values use the normal splash + home flow; a failed fetch shows `copy.replay.loadError` over the home screen. `public/samples/README.md` documents syncing regenerated records from `records/`; keep the gallery's ply counts/winners in sync when regenerating (seed 20261225 for the original pair, 20261226 classic-2, 20261227 modern-2).

### 5.4 UI effects and sound

- `ui/effects.ts` is fire-and-forget WAAPI helpers. `runMove` only awaits movement/clash; bursts/callouts/confetti self-remove. Each helper checks `prefersReducedMotion()` at call time. Effect DOM requires the latest board render (querying `#fx-layer`, `#callout-layer`, `#route-preview`) — calling them before `render()` targets stale/removed nodes. `spawnCombatBlast(boardEl, targetCell, variant)` adds the in-situ bomb-blast + rolling smoke overlay for every fight (`playOutcomeEffects`, both Modern and Classic paths): its wrapper is a zero-size anchor at `pxPoint(cell)`, with flash/core/fireball lobes and 9 smoke puffs (13 for bombs). Normal effects finish inside 1.2 s, bombs inside 1.55 s; keep new durations within `App.outcomeDelay()`.
- `playOutcomeEffects` branches on `outcome.modern` before the Classic effects: health-damage labels (`−X%`), `退守行营` (instead of `−name`), and death labels come from `ModernBattleReport`; no Classic loser-always-dies assumption. `showCombatCallout` has a matching Modern branch: title by winner/died/retreated, subtitle shows `战力 a : b` plus health/retreat info, tie → `势均力敌`. Modern special battles still use the Classic callout path (no `outcome.modern`). `logOutcome` uses the same branch and never logs hidden health on quiet moves.
- Sound is optional and should never throw into gameplay; `SoundKit` swallows unavailable AudioContext errors and persists only a mute boolean. Sound names are a typed union in `audio.ts`; add a source or synth recipe there and call `this.sound.play(name)`. `SAMPLE_DEFS` maps ten names (`select`, `move`, `explosion`, `block`, `capture`, `reveal`, `win`, `lose`, `click`, `error`) to unmodified CC0 MP3s under `public/sounds/`; `loadSamples()` fetches and decodes them once via `OfflineAudioContext`, and `playSample()` applies a playback gain normalized so each clip peaks near -1.5 dBFS. `ready()` resolves after preload for the audition page. If a clip has not loaded or fetch/decode fails, `play()` silently falls back to the original synth recipe; the remaining five names (`clash`, `hit`, `retreat`, `mine-clear`, `mine-hit`) are always synthesized. Synth paths route through a per-play gain bus using `SYNTH_GAINS` (measured across random renders) so the quiet original recipes and all fallbacks also peak near -2 dBFS. Combat is two-layered: `runMove()` plays the contact sound (`clash`, or `explosion` when a bomb is involved) as the pieces collide, then `playCombatResultSound()` plays the appropriate result cue (`hit`, `block`, `retreat`, `mine-clear`, `mine-hit`, `capture`) once the outcome has rendered. The `clash` recipe itself is a composite ~0.8 s battle sound: blast + nine-round machine-gun burst + two stereo bullet whizzes (`noise()` accepts optional `q` and pan sweep). The `explosion` synth fallback is a layered ~2.2 s bomb blast: high-pass crack + band-pass fireball, overlapping low-passed body columns and falling sub-bass hits, plus short stereo debris. `noise()` accepts optional filter/attack/hold/tail shaping, and `tone()` accepts hold/attack/tail; both share `envelope()` for sustained, smoothly released layers.
- `ui/ambient.ts` runs one fixed background canvas. It pauses rAF on tab hide and draws a static frame for reduced motion. It is independent of game state.

### 5.5 CSS organisation

- **Import order** (main.ts): `base.css` → `home.css` → `board.css` → `game.css` → `overlays.css` → `online.css`. `splash.css` is linked directly from `index.html` so the launch overlay is styled before the module loads (Vite still bundles/hashes it in production). All global; no CSS modules. Prefix new classes with their component (`hero-`, `board__`, `log-`, `modal-`, `online-`, `game-slot`, `splash__` etc.).
- `base.css`: `:root` design tokens (colors/fonts), reset, shared buttons `.btn--*`, `.icon-btn`, `.chip`, `.icon`, `.brand`, `.eyebrow`, toast, reduced-motion override. Changing a token recolor/resize globally — screenshots in `docs/screenshots` then need regeneration for docs accuracy.
- `home.css`: only landing screen. Mobile overflow is deliberately hidden on `.home` (aurora/orbits/tile decorations would otherwise make the document 459px wide at 390px). Keep it. In the final `@media (max-width: 680px)` block, `.home:not(.home--en) .hero__title` switches the Chinese hero title to `flex-direction: row` with `clamp(2.75rem, 17vw, 4.3rem)` and `white-space: nowrap`, putting 「陆战军棋」 on one line; PC and English mode keep the two-line column layout. Keep this rule after the generic mobile `.home .hero__title` font-size rule so its specificity/order wins. The two decorative red/blue `.hero-tile--insignia` tiles in `homeMarkup()` reuse exported `INSIGNIA_ICONS` from boardView + `KIND_INFO` symbols/names: `.hero-tile__badge` is the dark medallion on the left, `.hero-tile__body` holds `.hero-tile__name` (Chinese `KIND_INFO.name` or English `INSIGNIA_CODES`) and `.hero-tile__symbol`; `.hero-tile__star`/`.hero-tile__en` are legacy styles no longer used for these two tiles. The back tile `.hero-tile--back` keeps only the seal.
- `board.css`: board logical frame is `aspect-ratio: 1000/1560`; `.board` is an inline-size container so all descendants use `cqw` units. Keep those in sync with `board.ts` VIEW_W/H. See the layer table at the top of board.css (lines, nodes, route layer, pieces, markers, fx, callout). Main animation classes and keyframes live here. `.piece--back` never encodes kind classes; boardView controls that.
- `game.css`: topbar, three-column stage, sidebars, panels, player cards, log. Breakpoint at 1000px switches to scroll layout with board first; 600px compacts. Topbar is sticky only in mobile layout (in desktop `.game` it is inside fixed-height shell). `body[data-screen=game]` gets overflow hidden in base.css; the 1000px media query resets it to auto.
- `overlays.css`: curtain (z 90), modal backdrop/dialogs (z 100), option cards, field manual, gameover, confetti keyframes. Toast is z 320 (base.css). Responsive at 820px and 520px.
- `online.css`: online nickname entry modal (`.modal--online`), `.online-nick__input`, `.general-list`/`.general-chip`, `.online-status*`, `.game-grid`/`.game-slot*` (99-slot lobby). Add new online UI here rather than growing `overlays.css`.
- `splash.css`: `.splash` fixed overlay (z 1000), blurred/darkened letterbox `::before`, `object-fit: contain` portrait image, pulse hint, `.splash--hiding` fade. `.home::before` in `home.css` reuses the same artwork as a lightly dimmed, softly blurred home backdrop (`opacity: .18; brightness(.75); blur(.4px)`). Keep `ui/splash.ts` `SPLASH_MS` (2000) and `SPLASH_FADE_MS` (340) in sync with the CSS transition when changing timing.
- `prefers-reduced-motion` has a global CSS duration override in base.css **and** JS checks in effects/ambient. If you add a new JS animation, gate it with `prefersReducedMotion()`. If you add pure CSS motion, the global override will shorten it, but avoid infinite animations that would look weird static.
- `board.css` Modern pieces add `.piece__hp-bar`/`.piece__hp-num`/`.piece--hp-low`, `.piece--has-hp`, `.piece--stacked` fan transforms (`--stack-pos` negative for earlier stack entries) and `.stack-badge` (rendered in the markers layer, `data-cell` for tests). `.piece--stacked.piece--selected` overrides the fan to lift/scale the chosen tile. `.piece--insignia` is the **face-up** tile in both languages inside the same footprint and animation contract; its children are `.piece__insignia-icon`, `.piece__insignia-code` (English reference code or Chinese name; typography selected by `.piece--insignia-en` / `.piece--insignia-zh`), `.piece__insignia-symbol`, plus HP markup with adjusted bar/number positions. Chinese labels retain legacy `.piece__name`; symbol chips retain `.piece__glyph--badge`/`.piece__glyph--<kind>` hooks. The older `.piece__glyph` base CSS is now legacy/unused. `.piece--insignia` must never be emitted for hidden backs.
- `overlays.css` adds `.ruleset-picker` / `.ruleset-option` (option dialogs; one column ≤520px), `.rules-version-note`, `.rule-section--modern`, `.modern-rules-grid` (manual spans both columns, one column ≤820px), and the badge key `.insignia-key`/`.insignia-key__*` (3 cols desktop, 2 cols ≤820px; English names wrap rather than truncate). `game.css` adds `.setup-rule-hint`, `.quick-help__modern` and `.quick-help__badges` (English Corner badge sentence).
- **Bilingual layout hooks:** `base.css` defines `.icon-btn.lang-btn` (auto-width pill with `EN` / `中文`); `game.css` overrides `.topbar .icon-btn.lang-btn` so the mobile icon-button width does not clip it. `html[lang="en"]` selectors are used only for typography/layout where English runs longer: `.player-card__sub` wraps instead of ellipsizing, setup `.legend` becomes one column, `overlays.css` widens `.rule-piece` to `126px …` (108px ≤520px) with nowrap chips, and `board.css` shrinks English `.battle-callout__title` to 2.35cqw within 94cqw. `home.css` has `.home--en` display type/tile overrides and wraps the home nav to a second row ≤680px. When adding English copy, test with `npm run verify:language` (desktop + 390px) before assuming Chinese-sized containers fit.
- CSS custom properties that are set inline from TS: `--x`, `--y` (piece/marker/stack-badge percent positions), `--i` (stagger index), `--stack-pos`, `--stack-size` (Modern camp fan/top stack ordering), `--toast-index` (unused by CSS currently), `--rot/--dur` (home tiles), `--cx` (board confetti), `--drift` (overlay confetti). Keep names in sync with modules that generate them.

### 5.6 Audio/ambient lifecycle

- `SoundKit` is instantiated by `App`. `toggleSound()` mutates buttons in place instead of re-rendering (avoid interrupting animations). Mute persists in localStorage key `luzhanqi-sound`. AudioContext is unlocked on any delegated click. Headless verification uses `--mute-audio`; no sounds are required for logic.
- **Sound audition:** `sound-test.html` + `src/soundTest.ts` is a separate Vite entry (also built to Pages at `/sound-test.html`) that lists every name in `SOUND_NAMES` and plays each through the real `SoundKit`. `npm run test:sound` (`scripts/audition-sounds.mjs`) starts Vite, opens the page in a visible Chrome window, clicks "Play all", and plays every recipe 3 s apart (`SLOT_MS` in `soundTest.ts`). If you add a `SoundName`, add its metadata in `soundTest.ts` (the `Record<SoundName, …>` makes omissions a type error). The launcher removes Playwright's default `--mute-audio` flag — verification scripts keep it. The audition page forces `kit.enabled = true` so a muted game preference does not silence the test.
- `AmbientField` is mounted once in `main.ts`; no cleanup method is needed for this single-page app. Resize re-seeds particles; hidden tab cancels rAF.

### 5.7 Online man-vs-man (implemented, MQTT relay)

- **Entry:** `initSplash()` is called with no callback, so after the splash fades the app remains on the **home screen** and waits for an explicit mode choice; it does not auto-open the online entry dialog or preselect online mode. The `人人对战 · 联机` card and top CTA `开始对弈` open `Modal {type:'online-entry'}` via `open-online`. (The public `promptOnlineEntry()` method remains available but is not invoked on startup.) It contains a ruleset picker, free-text nickname + 35 visible suggested-commander chips, player entry and spectator entry. `online-continue` saves the draft to `localStorage["luzhanqi-nickname"]` (players must have one); `online-spectate` enters with no nickname. `enterOnlineLobby()` opens the `online-lobby` modal and calls `ensureOnline()`.
- **Directory:** `OnlineNet` (from `mqtt` 5.x) connects to `wss://broker.emqx.io:8084/mqtt` with a per-page client id. The lobby subscribes to `presence/+`; host publishes retained `GamePresence` snapshots (`gameId,status,hostId,hostNick,guestNick,ruleset,updatedAt`) every 3 s. **Staleness is measured from local receipt time (`presenceSeenAt`), never by comparing another device's `updatedAt` clock with `Date.now()`** — device clock skew previously made occupied rooms look free. Entries not refreshed for `PRESENCE_STALE_MS` (15 s) count as inactive. The lobby always renders all 99 `GAME_IDS` (`Game01`…`Game99`): free slots offer `host-game` to named players, `waiting-blue` slots offer `join-game` to named players, live/finished slots offer `watch-game` to anyone, and spectators see disabled empty slots. On entering the lobby, a client publishes `lobby/hello`; every active host immediately answers with `publishPresence()` (and every named user answers with its nickname claim), so the room list and nickname uniqueness do not wait up to 3 s for a heartbeat or depend on prompt retained delivery.
- **Nickname uniqueness (v1.7.2):** named lobby users publish retained `UserPresence {clientId,nickname,updatedAt}` to `users/<clientId>` every 3 s from `claimNickname()`, and clear it in `releaseNickname()` (close lobby, change identity, leave room, `goHome`). `ensureOnline()` subscribes to `users/+` and waits 500 ms after SUBACK; `nicknameTaken()` / `conflictingNicknameClient()` compare case-insensitive names across active `users` and active room `hostNick`/`guestNick` (ignoring the caller's own client id). `enterOnlineLobby()` rejects a taken name with `nicknameTaken` and returns to the entry dialog before claiming; `hostOnlineGame`/`joinOnlineGame` re-check; the host also rejects a duplicate `join` (`reason:'invalid'`). For a near-simultaneous claim both pages detect the conflict via heartbeat/hello: lobby-only duplicates back out (`yieldNicknameIfLost()`), while a page already seated as Red/Blue never yields — an arriving duplicate can no longer overwrite or kick the earlier player. The server has no atomic lock; this is best-effort reservation on top of the public broker.
- **Lobby rendering stability (v1.7.2):** `refreshOnlineModal()` does **not** call `renderModal()` on every presence message. It compares `onlineStatusMarkup()` and `gameGridMarkup()` against cached strings (`lastOnlineStatusHtml`, `lastGameGridHtml`) and updates only `#online-status-slot` / `#game-grid` when their content actually changed. Heartbeat/timestamp-only messages cause zero DOM mutations, eliminating the second-player lobby flicker. The 5 s `presenceSweep` and `OnlineNet.onStatus` also call `refreshOnlineModal()`; only opening the lobby calls the full `renderModal()`. **Joinable-room highlight:** in `gameGridMarkup()`, a `waiting-blue` room that is selectable by a named player gets the extra class `game-slot--joinable` plus a `.game-slot__join` badge (`COPY.*.online.slotJoinBadge` = 可加入 / JOIN). `online.css` gives it an amber rim, pulse glow and gold JOIN chip, with `prefers-reduced-motion` disabling the pulse. Spectators and disabled/busy slots never get the class, so they keep the muted waiting style. The cached markup updates only when presence changes, not during heartbeats, so the highlight does not reintroduce flicker.
- **Roles and topics** (`src/net/online.ts`):
  - `game/<id>/guest/+` — Blue → Red: `{kind:'join'|'move'|'resign'|'leave', gameId, clientId, …}`. Host subscribes once it hosts; `clientId` is taken from the topic suffix and checked against the payload.
  - `game/<id>/blue/<blueClientId>` — Red → Blue: `welcome` (initial `RemoteStateMessage` + gameId/hostId) then `state` snapshots; `reject {reason:'full'|'closed'|'invalid'}`.
  - `game/<id>/spectate` — retained Red → spectators `RemoteStateMessage` with `state: redactForSpectator(...)`.
  - `presence/<id>` — retained `GamePresence` heartbeat (also republished on every transition).
  - `users/<clientId>` — retained `UserPresence` nickname reservation (3 s heartbeat; re-answered on `lobby/hello`).
  - `lobby/hello` — non-retained broadcast sent when a client enters the lobby; hosts reply with presence and named users reply with their reservation.
  - `game/<id>/claim/<clientId>` — existing-host veto; `{kind:'taken', hostId}` tells a challenger that the Red seat is already owned.
  - `OnlineNet.subscribe()` returns a Promise resolved on SUBACK; **await it before publishing a `join`**, otherwise the fast host `welcome` can beat the Blue subscription. Current code does this in `joinOnlineGame`/`watchOnlineGame`/`hostOnlineGame`.
- **Host (Red) / seat protection:** before creating a room the client subscribes to `game/<id>/claim/<ownClientId>`, sends `lobby/hello` and waits 300 ms for existing hosts to answer, then rejects any active `presence` for that slot. It publishes a provisional retained `GamePresence`, waits 400 ms and re-checks both the veto flag and the slot's host. An existing host that hears a competing presence never adopts it: it sends `taken` on the challenger's `claim/<challengerId>` topic, republishes its own retained presence, and keeps the Red seat; a challenger that receives the veto goes back to the lobby with the host-failed message instead of becoming another Red player. Only after these checks does a host create the random `playing` state (phase set to `playing`; `setupSide:null`; Red first) and wait with `busy:true` / `online.status='waiting-blue'`. A valid `join` assigns Blue (a host already holding a `blueClientId` rejects extra joiners with `reason:'full'`), sets `status='playing'`, sends `welcome` and publishes the current state. Host local moves go through the normal `runMove()`; `afterMoveSettled()` publishes the next snapshot. Blue `move` messages are validated against `allLegalMoves(state,'blue')` before `runMove(matched)`; invalid/stale moves simply re-send the current state. Local/Blue resign and Blue `leave` route through `hostApplyResign()`/`handleGuestLeave()`.
- **Blue:** receives a redacted state (`redactForSide(state,'blue')`), renders with `viewSide:'blue'`, and only gets control when `state.turn === 'blue'`. On selecting a legal destination `handleCellClick()` sends `{kind:'move', move}` and sets `busy=true` instead of mutating locally; the next `state` snapshot calls `applyRemoteState()` (clears selection/busy, `seq` monotonic guard, `viewSide:'blue'`; game-over snapshot uses `viewSide:null` and opens the result modal). Blue keeps a subscription to its private `blue/<clientId>` topic; `reject closed` while in-game sends the player home with a toast.
- **Spectator:** no session exists while in the lobby; `onSpectateMessage()` accepts the first snapshot even when `this.session` is `null`, builds a session with `role:'spectator'`, `viewSide:null`, `busy:true`, and `boardView` option `spectator:true`. `render()` passes `canControl:false`, no legal moves/selection, and boardView hides only HQ cells. Spectators receive `applyRemoteState(msg, true)` on later snapshots. Because brokers may not deliver a retained snapshot promptly, the host heartbeat re-broadcasts the spectator snapshot every 3 s at the **same seq** (new spectators accept it; existing ones ignore `seq <= o.seq`).
- **Redaction:** `redactForSide()` replaces enemy unrevealed pieces with `{kind:'engineer', health:undefined, revealed:false}` and redacts hidden camp-stack entries; `redactForSpectator()` redacts only pieces on `HQ_SET` cells. This is a transmission + display barrier for casual play, not a cryptographic guarantee — the host's full state is in its own browser and the broker is public.
- **Lifecycle/guards:** `leaveOnline()` clears retained presence/spectate for a host, sends `reject closed` to Blue, or sends `leave` from Blue; `goHome()` calls it; `beforeunload` also calls it. `ensureOnline` is shared by lobby/host/join/watch. A per-page `onlineClientId` is used both as MQTT client id and Blue id. Presence membership alone doesn't create a game session — a session only exists after host action / welcome / spectator snapshot. Online mode uses `visibility:'hidden'`, `difficulty:'veteran'` placeholder, `curtain:null`, and slots no longer call `confirmSetup` (random quick-start).
- **Known limitations:** no reconnect/resync (a page reload loses the room), no authentication or server-side move validation, public broker dependency, host must stay online. `local` mode remains in `Session`/`startGame` and in legacy verification scripts but has no UI entry.

### 5.8 Splash screen, home backdrop and version

- `index.html` contains the static `#splash` overlay before `#app` (so it paints before the module loads) with `src="/src/assets/splash-screen.jpg"`; the same image is copied from `Reference/splash-screen/陆军棋3.jpeg` into `src/assets/splash-screen.jpg` (Vite emits a hashed asset used by both `splash.css` and `home.css`).
- `src/ui/splash.ts` `initSplash(onDismissed?)` (called from `main.ts` after `new App()`) adds `html.splash-active` (scroll lock), starts a `SPLASH_MS = 5000` timer, listens for `pointerdown`/`click` and Enter/Space/Escape to dismiss early, then adds `.splash--hiding`, removes the node after `340 ms`, releases scroll lock and invokes the optional callback. `main.ts` calls `initSplash()` with no callback, so the app stays on the home screen after the splash (no auto-opened online dialog). The home screen is mounted behind the overlay so it is immediately usable after the fade. It runs once per page load; returning home inside the app does not replay it.
- Home backdrop (R2): `.home::before` in `home.css` draws the artwork with `opacity:.18`, `filter: saturate(.82) brightness(.75) blur(.4px)`, and `transform: scale(1.04)` at `z-index:-4` (below the reel at `-3`, `.home__aurora` `-2`, `.home__noise` `-1` and content). It is the static fallback shown before the reel is ready, when no clip can load, or under `prefers-reduced-motion`. Retune only this block to change the fallback visibility; the `vite-env`/version tests don't depend on it.
- **Non-home backdrop:** `base.css` (`body[data-screen]:not([data-screen="home"])::before`) places the same `src/assets/splash-screen.jpg` behind every other in-app screen — deployment, battle, and replay on the shared `App` `game` screen — while explicitly leaving `.home` on its field reel. The pseudo-element is `position:fixed; inset:0; z-index:0` with a light vertical gradient (`rgba(5,9,13,.52) → .27 → .32 → .62`) plus `filter: saturate(.92) brightness(.94) blur(.55px)` and `transform: scale(1.03)`; the earlier heavier settings (`brightness(.74)`, `blur(1.1px)`, `.72–.9` gradient) made the art effectively invisible behind the game panels and were replaced after visual QA. It paints above the body gradient, below the ambient ember canvas (same z-index, later in the DOM) and below `#app` (`z-index:1`), so opaque/semi-opaque panels and topbar blur remain readable. There is no JS lifecycle; the rule follows `document.body.dataset.screen`, which `App.render()` sets before every home/game render, and remains visible behind in-game modals. Only `home.css`/`base.css` need retuning for backdrop visibility; the `.home__reel` video layer is unrelated to other screens.
- **Home field reel:** `src/ui/homeReel.ts` owns the randomized home backdrop. `HOME_REEL_CLIPS` lists five clips (`01-mortar-strike` … `05-ammo-dump`) under `public/media/home-reel/` as `.mp4` plus matching `.jpg` poster stills copied from `explosion-samples/`. `mountHomeReel(root, copy)` is called in `App.render()` right after `appRoot.innerHTML = this.homeMarkup()`; `stopHomeReel()` runs at the top of every `render()` before `#app` markup is replaced, so leaving the home page pauses the video, removes listeners/timers and releases the buffer. `homeMarkup()` supplies `[data-home-reel]` (video + darkening `.home__reel-wash`), `[data-home-reel-now]` in the hero-stage HUD, and the reel stays `aria-hidden`. A clip plays muted once; on `ended` the last frame is held with `.is-gap` for `HOME_REEL_GAP_MS = 2000`, then `pickHomeReelIndex()` chooses uniformly from the other four clips (`lastPickedIndex` is module-level so a language-switch re-render doesn't repeat the clip immediately). A `playing` event adds `.is-ready`; failed loads try the next clip after 250 ms and stop after five failures (`.home__reel-failed` reveals the static poster and hides the HUD). `prefers-reduced-motion` leaves the static poster, and `.stage-reel-tag` is hidden ≤680 px. Asset URLs are resolved with `new URL(path, document.baseURI)` so production builds with `base:'./'` work from subpaths. Copy is in `COPY.{zh,en}.home.reelLabel` / `reelTitles`; tests are in `src/ui/homeReel.test.ts`.
- Version: `vite.config.ts` reads `package.json.version` and defines `__APP_VERSION__`; `src/vite-env.d.ts` declares it. `homeMarkup()` footer renders `<span class="home__version">Ver. ${__APP_VERSION__}</span>` (styled in `home.css`). Use `npm version x.y.z --no-git-tag-version` then rebuild/deploy.
- `play.bat` + `vite.config.ts` `playAutoClose()`: when `LUZHANQI_AUTOCLOSE=1` (set by `play.bat`), the Vite HTML transform injects a tiny script opening an SSE connection to `/__play/events`. The dev middleware counts active streams; when the last one closes it waits a 2 s reload grace period, then calls `server.close()` and exits the process so npm/`play.bat` end. Reloads reconnect within the grace period. This plugin is `apply:'serve'` only and does not affect production builds or Pages.

---

## 6. Maintenance recipes

### Change copy or text

- In-game labels/buttons/home/options/rules/end-screen: edit the matching key in BOTH `zh` and `en` in `src/ui/i18n.ts` (`COPY`). The `en: UiCopy` annotation plus `i18n.test.ts` catches missing keys. Do not add one-language literals in `app.ts` templates. Transient toasts/callouts use `localize(this.lang, zh, en)` or dynamic branches in the relevant method; logs use `LOG_TEXT` factories for both languages.
- Piece names/rule blurbs/counts/symbols: `src/engine/pieces.ts` (`name` + `nameEn`, `blurb` + `blurbEn`, `symbol`).
- AI names/ranks/taglines/descriptions: `AI_LEVELS` in `src/engine/ai.ts` (`name/nameEn`, `rank/rankEn`, `tagline/taglineEn`, `description/descriptionEn`); UI uses `aiCopy(level, this.lang)`.
- Keep `README.md` and `README.en.md` summaries, the in-app manual in both languages, and actual engine behaviour aligned. Avoid changing CSS class names casually; tests/scripts may reference them. For longer English copy, test desktop and mobile with `npm run verify:language`; adjust `html[lang="en"]` layout hooks rather than shrinking Chinese text.

### Change a rule

1. Update `src/engine/rules.ts` (or `setup.ts`/`board.ts`) and its comments. Decide explicitly whether the change is Classic-only, Modern-only, or both; gate Modern behavior on `state.ruleset === 'modern'`. Classic tests must stay green.
2. Update/extend the relevant test(s) in `engine.test.ts` / `modern.test.ts` / `belief.test.ts` / `ai.test.ts`, then run `npm test`. Modern rules use a scripted Rng (raw values; roll = 1 − raw) to pin damage/retreat/tie/heal outcomes — add cases there.
3. Update the manual copy in BOTH language arrays in `i18n.ts` (`section01Bullets`…`section05Right`, `desc`, `versionNote`), both `README.md` / `README.en.md`, and any log/callout copy (`LOG_TEXT`, `app.ts` callout branches, `COPY.battle.modernHelp`) that describes the outcome.
4. If it affects AI inferences (e.g. a new setup restriction), update `belief.ts`; otherwise AI may sample impossible worlds (see safety note in that file).
5. If it affects rule choices or visible outcomes, re-run `npm run verify:ui`, `npm run verify:modern` and `npm run verify:language` (some scripts assert exact copy or outcomes) and refresh docs screenshots if needed.

### Tune Modern (军种2) balance

- Rank ability mapping is `abilityOf(kind) = (KIND_INFO[kind].rank + 1) * 10` in `pieces.ts`; `modernLevelOf` is `rank + 1`. This is deliberately separate from `KIND_INFO.value` (AI material heuristic).
- `MODERN_HEAL_PER_ROUND` (+5), `MODERN_RETREAT_THRESHOLD` (30: retreat when the losing defender ends strictly below 30, i.e. 1–29) and `MODERN_EXIT_THRESHOLD` (50: leave/attack from camp only when health is strictly >50) live at the top of `rules.ts`. **R1 (23 Dec): retreat is 30%; the exit/attack gate remains 50%.** If a threshold changes, update both language manual arrays and `COPY.battle.modernHelp` in `i18n.ts`, both READMEs, the localize() arguments in `app.ts` for toasts/callouts, and tests together. `boardView`'s `piece--hp-low` styling is keyed to `<50` (the camp-exit gate, not the retreat threshold) and `app.handleCampClick` uses 50 for its explanatory toast (localized English/Chinese strings).
- RNG shape is a contract (`rollModernBattle` consumes attacker roll, defender roll, damage roll; uses `1 - rng()`); tests in `modern.test.ts` script raw values accordingly. Changing the number/order of RNG draws or rounding rules also changes AI simulation behavior and needs test updates. `ApplyOptions.rng` is injected into AI minimax/scoreCandidate; don't switch AI simulations to Math.random or seeded decisions stop being reproducible.
- `nearestOwnCamp` tie-break is lowest cell index; if you switch metric/tie-break, update its unit test and docs.

### Add or rename a piece kind

Touch at least: `types.ts` Kind union (and rank semantics), `pieces.ts` KIND_INFO/KIND_ORDER/counts/blurbs **in both languages, `symbol`, `nameEn`, `blurbEn`, abilityOf (`(rank+1)*10`) / modernLevelOf**, `rules.ts` `resolveCombat`/`rankOf`/`isMobileKind`/modern battle logic, `setup.ts` makePiece/randomLayout if special placement or health rules apply, `belief.ts` constraints/counts and sampled health initialization, `board.css` `.piece--<kind>` styling hooks / `.rule-piece__chip--<kind>`, manual/legend text in both `i18n.ts` languages, tests. Also add a unique `symbol` and non-empty `nameEn/blurbEn`; `i18n.test.ts` enforces the symbol set/count. Renaming a kind breaks old tests, CSS, and belief sampling; it is easier to add a new one than rename an existing gameplay identity without a migration plan (there is no save format yet). The 25-piece count is asserted by tests; update them and `TOTAL_PIECES_PER_SIDE` if intentionally changed.

### Tune/add AI difficulty

- Edit `AI_LEVELS` values (worlds/replyPlies/screenPlies/deepCandidates/topChoices) or `evaluateFor` weights.
- Run `npm run ai:bench` and measure worst-case; UI Worker latency must stay reasonable (~sub-second for veteran, not seconds for master on a mid-range laptop).
- Update both README tables (if split by language) + `scripts/bench-ai.ts` expectations if new ids. UI selection cards are generated from `Object.keys(AI_LEVELS)`, but the `Difficulty` union and **both language copy fields (`name`/`nameEn`, `rank`/`rankEn`, `tagline`/`taglineEn`, `description`/`descriptionEn`)** are manual. `i18n.test.ts` asserts all English fields are non-empty. Unit tests assert current count/levels indirectly; run `npm test` and `npm run verify:language`.
- Do not introduce direct reads of hidden state to "make AI stronger"; it breaks the fairness claim. Extend `belief.ts` instead (with tests).

### Add an animation/effect

1. CSS keyframes/classes → `board.css` (board-local) or `overlays.css` (modal).
2. Optional WAAPI helper → `ui/effects.ts`; call `prefersReducedMotion()` guard and self-clean nodes.
3. Wire into `app.ts`: pre-commit visuals in `runMove`, post-render effects in `playOutcomeEffects`, or new render-step timing. Adjust `outcomeDelay()`; keep generation checks after awaits. Remember render replaces DOM.
4. Run the relevant verify scripts (for example `node scripts/verify-edge.mjs`; `prefers-reduced-motion` can be emulated in Playwright) and check mobile overflow. Avoid unbounded DOM nodes; transient effects remove themselves.

### Add a button or modal

- Button: markup with `data-action` + `case` in `handleAction`. If it changes the game session, think about `busy`, `curtain`, `generation`, and whether it should exist in each phase/mode.
- Modal: add union variant in `Modal`, markup method, branch in `renderModal`, plus any new `case` for its buttons. The modal root has role dialog/aria-modal; keep `id="modal-title"` on the heading. `document.body.classList.has-modal` is toggled by renderModal. Backdrop mousedown closes unless `closable = false`.
- Toast: `this.toast(message, 'info'|'warn'|'success')`; text escaped.

### Change board geometry or visuals

- Edit `engine/board.ts` first (CAMPS/HQ/rail rows/cols/diagonals/cellPoint). Check `boardView.ts` SVG builder (it consumes edge lists), CSS aspect-ratio and positioned compass, and tests that assert counts (35 railway edges, 60 cells, 10 camps etc.). Modern `nearestOwnCamp` depends on own-territory halves; Modern camp stacks are keyed by camp cell index — verify both if geometry changes.
- Because cell indices are derived from row-major 12×5, changing rows/cols affects almost everything (piece ids, SVG, tests). A different board size is a large project; comments in board.ts mark the formulas.
- The renderer caches `boardLinesMarkup()` after first call; geometry is static for the page lifetime so that's fine. Changing geometry at runtime would require invalidating the cache.

### Theme/reskin

- Most colors/fonts are tokens in `base.css :root`. Component-specific gradients/shadows remain in their css files. The board is a light parchment style inside a dark command-room shell; keep contrast and focus-visible outlines strong. Regenerate docs screenshots (`npm run verify:ui` writes to ignored `shots/`; copy selected images to `docs/screenshots/`) after visual changes.

### Extend or harden online multiplayer

- The implemented v1.7.2 flow is documented in §5.7: MQTT topics in `src/net/online.ts`, host-authoritative snapshots from `App.publishOnlineState()`, Blue move requests validated with `allLegalMoves`, and role-based redaction. To change the protocol, update both message unions and all three handlers (`onGuestMessage`, `onBlueMessage`, `onSpectateMessage`) together; bump a protocol/namespace version in `TOPIC_PREFIX` if old clients must not mix with new ones.
- To make it competitive-grade, move authoritative state/hidden kinds to a trusted server (or serverless function with persistent rooms), issue per-role snapshots, add reconnect/resync, turn timers and authenticated identities. Never send full `GameState` with true hidden kinds to both players. The pure `engine/` state machine can be reused server-side; `MoveOutcome`/`rules.ts` events are a good event-protocol starting point.
- If adding fields to `GameState`/`RemoteStateMessage`, bump/version the wire format and ensure `redactForSide`/`redactForSpectator` cover them (including `campStacks`, health, ids). The current MQTT broker is public and unauthenticated; anyone who guesses a `Game01` topic can publish messages, so treat this as casual play only.
- Legacy local hot-seat code (`startGame('local', ...)`, curtains, `confirmSetup` branches) is still in `app.ts`/engine tests but unreachable from the v1.7.2 home screen. If you reintroduce a local mode, give it a new entry point rather than reusing the online card.

---

## 7. Testing and verification

### Unit tests (`npm test`, 107 tests)

- `src/engine/engine.test.ts` (35) — **Classic** board geometry counts/adjacency, 400 seeded layouts, setup constraints/swaps, every movement special case (rail straight, engineer turns/blocking, camp protection, HQ pins, bridge), combat matrix, applyMove branches/reveals/commander flag/flag capture/no-moves/draw/resign, helper guards, plus **revealOnCombat=false keeps both participants hidden** but commander death still exposes the flag. Use it as the Classic regression wall.
- `src/engine/modern.test.ts` (26) — 军种2 ability/level, **language-neutral badge mapping 9…1 / B/M/F**, Modern setup health, scripted-RNG battle power/damage (`raw 0 → roll 1`, each battle consumes three rolls), winner-no-damage, damage rounding/min1, **≥30 stays / 1–29 retreats (explicit 29/30 boundary test) / 0 dies / attacker advance**, losing attacker stays active <50, exact tie both-damage, health-weighted power, special-piece fights unchanged, **voluntary own-camp entry only while empty; automatic low-health retreat may stack into an occupied own camp**, >50 exit gate at exact 50/51/49, bomb bypass, stack piece selection by pieceId, camp immunity + attacking out, `nearestOwnCamp` Manhattan/tie-break, +5 full-round healing after Blue only with cap, specials not healed, healing before no-move check, allLegalMoves on stacks, **hidden ranked battles when revealOnCombat=false**. Add a case here for every Modern behavior change.
- `src/engine/belief.test.ts` (10) — Classic sampling respects counts/reveals/movement inference/HQ flag/back-row/front-line constraints; deterministic seed; no moved piece can become flag/mine; unknown-set edge; Modern camp stack case; **unrevealed dead enemies become anonymous ghost slots under revealOnCombat=false**.
- `src/engine/ai.test.ts` (8) — difficulty ordering, legal move for every difficulty **in both rule sets**, no-move null, grabs a revealed flag for veteran/master, evaluation is zero-sum in both rule sets, sampling safety.
- `src/engine/record.test.ts` (12) — LZQ / AC2 replay parsing and validation: pure-AC2 Classic, AC2 + JSON Modern sidecar, header/round-trip metadata, malformed input rejection, recorded event compatibility, replaying all four checked-in sample records (`ai-vs-ai-classic.lzq`, `ai-vs-ai-modern.lzq`, `ai-vs-ai-classic-2.lzq`, `ai-vs-ai-modern-2.lzq`), finalized-by-resignation round trips for both Classic (`;LZQ-RESIGN[B]`) and Modern (`sidecar.result.reason: 'resign'`), and **revealOnCombat=false round-trip with hidden fatalities**. Legacy sidecars without the option replay as reveal=true. Replay uses recorded frames; it does not re-simulate hidden information.
- `src/ui/i18n.test.ts` (3) — every piece kind has non-empty English name/blurb + unique badge symbol; every AI level has non-empty English copy; recursive key/array-length/leaf-type parity between `COPY.zh`/`COPY.en`, `LOG_TEXT`, `TIPS`; localized side/kind helpers and language button labels.
- `src/ui/homeReel.test.ts` (10) — deterministic home-reel clip selection (never repeats the previous index, safe mapping for arbitrary random values), five distinct clip ids/assets, and no-repeat / fallback behavior with a fake clock/DOM where applicable.
- `src/ui/boardView.test.ts` (3) — bilingual insignia skin: an open board renders 50 `.piece--insignia` tiles and 50 icons/symbol chips in both languages; English labels are 12 reference codes with no `.piece__name`; Chinese labels are 12 Chinese names on 50 `.piece__name` labels; mixed hidden/visible setup renders 25 insignia faces and 25 hidden backs with no `data-kind` leak.

When changing engine behavior, add a **regression test that fails before the fix**. Prefer pure `makeState` helpers over DOM. Use fixed seeds (`mulberry32`) for reproducibility. Keep tests deterministic and fast. Vitest config uses `pool: 'threads'` (see `vite.config.ts` comment) and includes `src/**/*.test.ts` only (the caret/asterisk pattern lives in config, not in this markdown).

### Browser verification (`npm run verify:ui`, `npm run verify:modern`, `npm run verify:language`) — legacy local-flow suites

Playwright-core drives the locally installed Chrome (no browser download). Start the dev server first (`npm run dev`), then in another terminal:

```bash
npm run verify:ui       # Classic suites (classic is the default in dialogs)
npm run verify:modern   # Modern suites: options, health/combat, stack camps, AI worker
npm run verify:language # Bilingual UI: EN/中文 switching, English battle copy, persistence, mobile
```

| Script | Coverage |
|---|---|
| `scripts/verify.mjs` | Home, manual modal/Escape, local options, setup counts, invalid swap toast, shuffle, red→blue setup, open battle, selection & route preview, one move, log, resign confirm, game-over modal |
| `scripts/verify-flows.mjs` | Local 暗棋 curtains/viewSide/face counts + hidden DOM leak check; AI options, worker startup, AI thinking state, AI reply and log |
| `scripts/verify-battle.mjs` | Random open-board autoplay preferring attacks; screenshots of battle callouts; asserts at least one battle and no console errors |
| `scripts/verify-responsive.mjs` | 390×844 home/rules/options/setup/battle + horizontal overflow checks + scroll reset; 1024×768 screenshots; no horizontal overflow |
| `scripts/verify-edge.mjs` | Dark battle reveal & hidden data-kind; resign during AI thinking doesn't get overwritten; rematch starts fresh setup |
| `scripts/verify-modern.mjs` | Option dialog Classic→Modern toggle; Modern setup 19 health readouts for the face-up side only; **25 face-up badges during setup / all 50 at open battle, exact 9…1 and B/M/F mapping, zero badges on hidden backs**; start battle 38 readouts; deterministic `Math.random()=0` UI battle; callout contains `战力`; health readout drops; loops preferring guaranteed retreats (health ends 1–29) until a camp `.stack-badge` appears (also takes modern battle/stack screenshots) |
| `scripts/verify-modern-camps.mjs` | Only quiet moves: Red enters an own camp, Blue quiet move, second Red joins same camp; asserts `.stack-badge` ×2, `.piece--stacked` ×2; clicking camp selects by piece id, clicking again cycles to the other; selection chip shows `%`; moving selected stacked piece out reduces stack (all via normal UI clicks) |
| `scripts/verify-modern-ai.mjs` | Modern AI options → 老兵; 19 health bars in setup and during AI dark battle (blue backs never expose health); **25 face-up badges / zero on hidden backs**; human attack shows Modern callout; Worker starts, AI thinking shows, reply returns to Red; no console errors |
| `scripts/verify-modern-mobile.mjs` | 390×844 Modern options picker, setup, battle health bars and manual Modern section; asserts `scrollWidth <= innerWidth` at each stage; screenshots m30–m33 |
| `scripts/verify-language.mjs` | 1440×900: default zh (`html lang/title`), click EN → English home/options/setup/battle, English ARIA label, Modern setup, quiet move, switch mid-game to Chinese (UI + earlier log history re-localize), switch back, English field manual top/bottom, reload persistence, English AI options, switch back to zh. 390×844 context repeats EN home/options/setup/battle/rules with overflow assertions. Screenshots `lang-*`. |
| `scripts/verify-language-battle.mjs` | English dynamic copy: classic attack callout/log contain no Chinese; English Modern Rules vs AI attack shows `Power`/health callout, `Blue is thinking…`, AI reply completes and English log has no Chinese leftovers. `Math.random=0` makes human battles deterministic. |

Notes:

- **v1.7.2 status:** these checked-in browser suites still drive the old **local hot-seat** entry (`.mode-card--local`, old local options/curtain/setup flow) and were not rewritten when the home card became `人人对战 · 联机`. They are retained as references for engine/AI/UI copy coverage, not as the current release gate. `npm run build`/`npm test` in the Pages workflow are the release gate. If you update them, inject/click `#splash` first or navigate past the 5 s splash, then adapt the local entry to the online entry/AI flows.
- **Manual/automated online regression recipe (v1.7.2):** use three isolated browser contexts (or normal + two Incognito windows) against a local preview or the live Pages URL. Host chooses a commander chip / types a nickname and hosts `Game01`; Blue types another nickname and joins; a third context leaves the nickname empty, enters as spectator, and watches `Game01`. Assert: host/guest/spectator player cards and topbar show both nicknames; host sees Red faces + Blue backs (25/0/0/25), Blue sees Blue faces + Red backs; spectator sees 46 face-up non-HQ pieces + 4 hidden HQ backs (`[1,3,56,58]`) with no kind/health and no legal/selected markers; after Red and Blue each make a legal move, turn/status and board update in all three contexts and the spectator still has exactly 4 HQ backs. Also verify nickname input from a chip, custom typing, invalid empty player entry, and the 35-item commander list excludes the two intentionally removed names. MQTT round trips use the public broker and can take a few seconds; allow 8–25 s waits.
- **Splash/home/version checks:** open the page fresh, confirm `#splash` is visible with the 864×1152 image, auto-dismiss at ~5 s (plus 0.34 s fade), stays on the home screen (no auto-opened online dialog), and a click/pointerdown on it dismisses in <1 s. After dismissal check `.home::before` background-image contains the hashed splash asset, computed opacity is `0.18`, `.home__version` text equals `Ver. 1.7.2` (version injected at build time), and the three home cards are `open-online`, `open-ai`, `open-replay`. Run this after any `index.html`, `vite.config.ts`, `home.css`, `base.css`, `public/media/`, or `package.json` version change.
- **Home reel/replay viewer checks:** on the home screen wait for `[data-home-reel]` to gain `is-ready` (or a clean `home__reel-failed` fallback); verify the single `[data-home-reel-video]` has a `/media/home-reel/*.mp4` source, the HUD shows `01/05`–`05/05`, and playback is muted/control-free. After `ended`, the frame holds for 2 s and the next source differs; navigating to a game screen clears `[data-home-reel-video]`. For replay, upload `records/ai-vs-ai-modern.lzq` to `#replay-file-input` and assert `.replay-panel`, progress `0 / 325`, `replay-toggle` becomes enabled, `replay-next` advances after the slowed animation, and no `request-new` control exists. Use a fresh browser context; the field reel is random, so assert membership/no-repeat, not a fixed clip.
- **Bilingual insignia skin check:** in an open board (replay or both-visible spectator), assert 50 `.piece--insignia` in each language, 50 loaded `<img>` icons and 50 symbol chips. English: 12 distinct reference codes, zero `.piece__name`. Chinese: 12 distinct Chinese labels and 50 `.piece__name` labels. Toggling language must keep the same tile footprint and restore the corresponding label set. A dark AI deployment must show 25 face-up `.piece--insignia` and 25 unchanged `.piece__back` with no `data-kind` leak; replay step/manual animations must still advance. Check 390px mobile for no horizontal overflow.
- **Combat reveal option check:** AI options and online entry must render `.reveal-picker` with the `data-reveal="0"` (Do not reveal) button `is-active` / `aria-pressed="true"` by default; `data-reveal="1"` toggles Reveal and back. Starting a default AI game and playing until a real clash should leave `#log-list .log-entry__text` with `身份未公开` and no piece kind/name in that battle line; old pieces remain backs until commander-flag reveal or game over. Selecting Reveal must restore named battle lines. The migration of legacy states/sidecars (missing field ⇒ reveal true) is covered by record tests.
- **Published samples/auto-play check:** build the site and open `/samples/` (or preview `dist/samples/index.html` through a static server); assert four cards exist and their Auto-play links use `../?sample=classic`, `../?sample=modern`, `../?sample=classic-2` and `../?sample=modern-2`. Follow each link in a fresh browser context: `#splash` must be removed immediately, the replay panel must appear with the expected record name, and the progress counter must advance automatically (not stuck at `0 / N`). Also verify all four downloaded `.lzq` files return HTTP 200 and that `?sample=invalid` follows the normal splash/home flow. Run after changing `public/samples/`, `main.ts`, `skipSplash`, or `openSampleRecord`.
- **Sound audition:** `npm run test:sound` (or open `/sound-test.html`) uses real clicks and the shared `SoundKit`; wait for `kit.ready()` before the first sample plays. The page forces sound on even if `localStorage["luzhanqi-sound"]` is muted and waits 3 s between effects. `public/sounds/` contains only the original CC0 clips; don't edit them (gain is applied at playback). If adding a sampled effect, add it to `SAMPLE_DEFS` + `public/sounds/README.md` + `soundTest.ts` metadata and keep the synth fallback.
- **AI test timeout:** `ai.test.ts`'s three seeded-search tests ("always returns a legal move…" Classic/Modern and "grabs a revealed flag immediately") can exceed Vitest's 5 s default under CPU load; each has an explicit 20 s timeout. If new AI tests are slow, add per-test timeouts rather than raising every default.
- Scripts write screenshots to `shots/` (gitignored). Set `CHROME_PATH` if Chrome is not at the default Windows path. `verify-prod.mjs` expects the built preview on port 4173 (run `npm run build`, `npm run preview -- --port 4173`, then `node scripts/verify-prod.mjs`).
- The battle autoplay script is randomized by design (setups are random each game); its only battle assertion is "at least one happened". Don't write deterministic assertions on specific piece names/outcomes there.
- `verify:modern` uses a Playwright init script overriding `Math.random()=0` to make human Modern battles deterministic (rolls=1, damage = power difference); layouts still use crypto random, so `verify-modern.mjs` plays adaptively and only asserts generic properties / that at least one retreat produced a camp stack. `verify-modern-camps.mjs` avoids combat entirely. `verify-modern-ai.mjs` only goes through one human attack + one Worker reply so it stays quick. If a layout produces no legal retreat target within the attempt budget, the first script may fail — rerun; prefer adding an engine-level test for deterministic edge cases rather than more UI brittleness.
- `verify:language` checks English layout at 1440 and 390; the Chinese defaults are also covered by `verify:ui`/`verify:modern` in fresh browser contexts. Language preference is localStorage, so tests that switch language use their own browser context. `verify-language-battle.mjs` expects no CJK in English callout/log text; piece tiles themselves intentionally keep Chinese calligraphy + badges.
- `verify:ui` / `verify:modern` / `verify:language` are not in `npm test` because they need a running server/browser. In restricted sandboxes with process-spawn restrictions, they may need normal OS permissions; this is a host limitation, not an app bug.
- If you add a new modal/action, update the relevant verify script (or add a new one) so the new path stays covered. If a test expects an exact Chinese string, update both together intentionally.

### Production build check

`npm run build` runs `tsc --noEmit` then `vite build`. Expected output includes `dist/assets/aiWorker-<hash>.js`, `index-<hash>.css`, `index-<hash>.js`. The worker hash is content-based; `scripts/verify-prod.mjs` asserts the URL includes `/assets/aiWorker-` and runs a Classic recruit AI smoke, a Modern Rules (老兵) smoke against the production preview (modern toggle, 19 setup health bars, `战力` callout, AI Worker reply), then toggles the built UI to English (html lang/title, home brand, English local-options text) and back to Chinese. Re-run `node scripts/verify-prod.mjs` after changing worker imports, Vite config or i18n bundles. `dist/` is generated and gitignored; don't hand-edit it.

### Benchmark

`npm run ai:bench` bundles `scripts/bench-ai.ts` with rolldown into `.bench/bench.mjs` and runs it. It prints per-level single-position time and three self-play games. Use it after AI or rules changes; compare relative numbers rather than absolute milliseconds on your machine. Modern evaluation/forEachBoardPiece adds some overhead; benchmark both rule sets when touching the AI. AI latency numbers in earlier revisions were measured on Classic; rerun rather than trusting old absolute values.

---

## 8. Debugging playbook

| Symptom | First checks |
|---|---|
| UI didn't update after a change | Must call `this.render()` after state mutation (except modal-only -> `renderModal`). Is the state change actually on `session.state` or only on a local copy? Did the event reach a `data-action` handler? |
| Language toggle seems ignored during a move/AI wait | `toggleLanguage()` intentionally skips full `render()` while `session.busy` (or `modal` is open) to avoid cutting an animation; it still updates `lang`, localStorage and the switch button text in place. The full UI relocalizes on the next natural render. At home/idle it re-renders immediately. |
| Some text stays in the old language / only one language shows | Static markup must read `this.copy` / `COPY[this.lang]`; dynamic engine metadata should use `kindName`/`sideName`/`aiCopy`/`localize`. `LogEntry` stores `zh` and `en`; old logs relocalize only when recorded through bilingual `appendLog((lang)=>...)` factories. If adding a key, update both `zh` and `en`; run `npx tsc --noEmit` and `src/ui/i18n.test.ts`. |
| English text is clipped or overflows | Chinese-sized containers: check `html[lang="en"]` overrides for player sub/legend/rule-piece callout/home hero; test `npm run verify:language` at desktop and 390px. Add a targeted override rather than shrinking the Chinese layout. |
| UI briefly dims/flickers after click | You probably added a CSS animation on a persistent container (`.game`, `.panel`, etc.) that replays on every full render. Use one-shot classes like `piece--flip-in` / `pieces--enter` or WAAPI after render. |
| Move animation doesn't play / snaps | Ensure `render()` happens before querying `pieceEl`; WAAPI expects the tile's CSS anchor at the origin. For attacks, confirm the `rebasePieceToCell` → `animation.cancel()` order. Check `prefersReducedMotion()` in the browser/emulation. |
| Clicking does nothing | `busy`, `thinking`, `curtain`, `state.phase`, or AI turn guard in `handleCellClick`; `getLegalMoves` may be empty because the piece is on an HQ, is a mine/flag, is a Modern camp piece with health ≤50 (toast explains), or the stack has no selectable piece. Hover previews only work when selection/legalMoves are set. |
| Modern camp piece invisible / wrong stack member moves | You read `state.cells` instead of `piecesAt`/`forEachBoardPiece`, or passed only a cell to `getLegalMoves`/`applyMove` without the stacked `pieceId`. Check campStacks DOM `data-piece-id`, `session.selectedPieceId`, `getLegalMoves(state,camp,id)`, `pieceForMove`, and AI-Worker reply validation. Camp piece `health` lives on every stack entry; `state.cells[camp]` is null by design. |
| Game stuck on "蓝方推演中…" | Check console for Worker load errors (Vite worker URL/build), `workerBroken`, `pendingAI` validity: generation, moveNo, thinking, blue turn. `worker.onerror` should route to fallback. In production verify the hashed worker chunk is served (MIME/JS). |
| After resign/rematch an old move appears | You added an async flow without a generation guard. Bump generation in the reset path and check after every await. `resignCurrent` intentionally bumps it; don't remove that. |
| Hidden piece identity/health leaks | Inspect DOM/aria/log/callout: boardView `isVisible`, `pieceMarkup` only puts `data-kind`/health when faceUp and `piece.health !== undefined` (Modern ranked only), `ariaLabelForCell` reads `piecesAt`, `logOutcome` `known` rule and anonymous heal count. AI beliefs must stay in `belief.ts` (`sampleWorld` by piece id; hidden regular health=100, specials no health). Check `belief.test.ts` / `verify-edge.mjs` / `verify-modern-ai.mjs` for regression checks. |
| AI plays impossibly strong/weird | Confirm it doesn't read real hidden kinds; check `sampleWorld` constraints after any setup/rules change. Run `belief.test.ts`; inspect `AI_LEVELS`; check deterministic seed in tests. |
| Test fails after rule change | Likely intended: update tests only after deciding the new rule is correct. The manual/rulesMarkup/README are hand-written and can drift; grep for the old rule wording. |
| Mobile horizontal scroll | New decorative/out-of-flow element extends past `.home` (it clips) or `.board-frame::before` glow (inset reduced at ≤1000px). Check `document.documentElement.scrollWidth <= innerWidth`. `verify-responsive.mjs` logs offenders. |
| Mobile starts scrolled below board after phase change | Call `scrollToTop()` on the new transition path (see startGame/goHome/confirmSetup/dismissCurtain). |
| Browser console has stale handler errors | Full render replaced DOM/listeners; use delegated listener or re-query. `afterRender` restores focus only after render. |
| Sound doesn't play | Autoplay requires a user gesture; `SoundKit.unlock()` is called on clicks. Muted state stored in localStorage key `luzhanqi-sound`. AudioContext unsupported → silent by design. |
| Production Worker 404 | Rebuild; ensure `new Worker(new URL(...))` was not rewritten to a string path; verify `base:'./'` relative assets and that the server serves `/assets/aiWorker-*.js` with JS MIME. `verify-prod.mjs` catches this. |

Handy browser dev steps:

1. Reproduce at 1440×900 first, then 390×844.
2. Look at the console for pageerror/console.error; `App` has no debug global. You can inspect the DOM classes described in `boardView.ts` and the store via reasonable temporary `console.log` additions (remove before commit). Because state is in a private class field, add temporary logs in `render()`/`commitOutcome` rather than expecting `window.app`.
3. Run a single focused script such as `node scripts/verify-flows.mjs`; scripts also provide visual screenshots in `shots/`.

---

## 9. Conventions & checklist

**Do**

- Keep the engine pure and deterministic where randomness is injected (`Rng`); Modern battles consume `ApplyOptions.rng` (default Math.random for real play, injected in tests/AI simulations).
- Use `occupancy.ts` helpers for any board occupancy/count/iteration. Only setup-phase code (camps empty) or clearly non-camp cells (target defender, rail scan empties) may read `state.cells[cell]` directly.
- Clone before mutating state (spread copies, clone changed pieces); never mutate a previous `GameState` you may need for snapshot/animation.
- Check `generation` after every `await` in `app.ts`.
- Use `data-action` + `handleAction` for new interactions; don't attach listeners in innerHTML templates.
- Keep hidden kinds out of DOM/log/ARIA for unrevealed enemy pieces; AI only sees via `sampleWorld`.
- **Add every user-visible copy in both languages**: static copy in `COPY.zh` + `COPY.en`; transient toasts/callouts with `localize(this.lang, zh, en)`; log/history entries with `LOG_TEXT[lang]` factories so both are stored. Use `kindName/sideName/aiCopy`, never directly concatenate `KIND_INFO.name` or Chinese `AI_LEVELS.*` in UI. `i18n.test.ts` catches structural drift.
- Gate WAAPI with `prefersReducedMotion()`; keep outcome timing aligned with animation holds.
- Update tests **and** docs (`README.md`, `README.en.md`, both language manual arrays in `i18n.ts`, this guide if architecture changes) when behavior changes.
- Escape any new dynamic text inserted into `innerHTML`; current templates assume internal fixed strings.
- Respect the existing class naming prefixes and CSS layer structure; don't add global element selectors.
- Re-run `npx tsc --noEmit`, `npm test`, `npm run build` after changes. If UI changed, run the relevant `scripts/verify*.mjs` with the dev server and Chrome.

**Don't**

- Don't import DOM/UI code into `src/engine/` or the AI Worker.
- Don't compute legal moves/combat inside `app.ts`; call engine functions.
- Don't assign `session.state` before the move animation reaches `commitOutcome` unless you fully redesign the sequence.
- Don't rely on DOM nodes surviving a render.
- Don't add an entry animation on `.game` or other persistent containers (flicker).
- Don't call `launchOverlayConfetti()` from `showGameOverModal()` — `renderModal()` already does it once.
- Don't add a second concurrent AI request or bypass `pendingAI`; keep one in-flight request.
- Don't edit `dist/`, `node_modules/`, or generated `shots/`. `dist` is output. `docs/screenshots` are curated source images for README.
- Don't forget `scrollToTop()` on new mobile phase transitions.
- Don't change public rule copy in only one of engine/manual/README/tests.
- Don't add a one-language label to a template or log; a language switch must re-localize both current UI and stored battle history.
- Don't add a new piece/health calculation by scanning `state.cells` only or by treating `KIND_INFO.value` as battle ability. Use occupancy helpers and `abilityOf`.

### Nice-to-know files

- `play.bat` — Windows one-click launcher: checks node/npm, installs missing deps (`npm install`), sets `LUZHANQI_AUTOCLOSE=1`, runs `npm run dev -- --open` (or without open if `--no-open`), pauses on errors. Keep messages ASCII for cmd encoding safety. The Vite plugin `playAutoClose()` in `vite.config.ts` injects an SSE heartbeat client only when that env var is set; closing the last game page stops the server after a 2 s reload grace period and the batch window exits. If the launcher behavior/layout changes, update README quick start.
- `package.json` `version` is the single source for the home footer `Ver. x.y.z` via Vite `define` (`__APP_VERSION__`). Current release: **1.7.2**. `.github/workflows/deploy-pages.yml` runs `npm test` + `npm run build` and deploys `dist/` to GitHub Pages on every push to `main`.
- `.gitignore` — node_modules, dist, `.bench`, `.npm-cache`, `shots`, logs. `docs/screenshots` is intentionally tracked for README.
- `docs/screenshots/` — selected actual-run screenshots referenced by README/README.en; regenerate from a fresh `shots/` run after visual changes. English set is `en-*.png` copied from `lang-*` shots.
- `scripts/bench-ai.ts` and `scripts/verify*.mjs` — dev-only; not bundled by Vite because not imported from `src/`. `verify-modern.mjs`, `verify-modern-camps.mjs`, `verify-modern-ai.mjs` and `verify-modern-mobile.mjs` are wired from `npm run verify:modern`; `verify-language.mjs` and `verify-language-battle.mjs` from `npm run verify:language`. They write `m10`–`m33` and `lang-*` screenshots to ignored `shots/`.
- `src/ui/i18n.ts` / `i18n.test.ts` — all EN/中文 UI copy, persistence key `luzhanqi-lang`, localized label/log helpers. `README.md` is Chinese; `README.en.md` is the English guide kept in sync at feature level.
- `Reference/军种2.md` — external Modern stats reference (司令100 … 工兵20, same counts); `Reference/军种.md` is the older note. `Reference/` and `.tools/` were added externally; don't delete. The implementation is `pieces.ts` abilityOf/modernLevelOf + rules.ts Modern helpers.

---

## 10. Current scope, limitations, next steps

- **v1.7.2 shipped:** online man-vs-man duel (Game01–Game99 lobby, required player nickname with 35 WWII commander suggestions including Chinese commanders + free text, Blue join, spectator mode with all non-HQ pieces face-up, nickname display in topbar/player cards, host-authoritative MQTT relay); AI versus mode (three difficulties, hidden info, Worker + synchronous fallback); **Classic Rules** and **Modern Rules (军种2)** for both (voluntary camp entry only into empty camps; automatic low-health retreat may stack; a winning attacker advances when the defender retreats); live **English / Simplified Chinese**; launch splash (**5 s**, click to skip) that leaves the user on the home screen; randomized **five-clip home field reel** with 2 s end-frame hold, muted one-at-a-time loading, reduced-motion/load-failure poster fallback and a full-bleed splash-poster backdrop on non-home screens; **.lzq / AC2 record replay** viewer (play/pause/step/jump, view-only open board, slowed movement and replayed combat effects; AI-vs-AI sample records + `npm run record:ai`); **Save record download** after finished games in the left sidebar and game-over modal, including online Blue/spectator delivery from the host; version footer; layered combat sound/visual effects (blast + smoke overlay, machine-gun/bullet clash); CC0 samples + synth fallback; sound audition page; responsive layout; GitHub Pages deployment; auto-closing `play.bat`.
- Not included: accounts/authentication, reconnect/resync after reload, private/self-hosted game servers, turn timers, hardened anti-cheat, save/resume, 翻棋 mode, board editor, record editing. Persistence is limited to language preference, sound mute boolean, and nickname draft (`luzhanqi-lang`, `luzhanqi-sound`, `luzhanqi-nickname`). Finished games can be downloaded as records from the UI; the LZQ replay viewer loads records from disk; the AI-vs-AI record generator is `npm run record:ai`.
- Online rooms rely on public `broker.emqx.io` and the Red host's open browser; snapshots are redacted by role (`redactForSide`, `redactForSpectator`) but the host holds full state and the broker is unauthenticated. Treat as casual play, not security.
- Local hidden-information protection is UI-level only (DevTools/memory can reveal); not a server security model.
- AI is heuristic PIMC; not perfect play; belief sampling ignores some behavioural inference; search depth is intentionally limited for response time. `deterministicWorld()` last-resort fallback could in theory bypass hidden info if sampling throws, but valid states should never trigger it; treat warnings/failures there as bugs.
- Draw rule and "non-engineer cannot turn on a rail" are the chosen house rules; regional variants exist. Document changes clearly.
- Natural next steps: authenticated authoritative server + reconnect/resync + turn timers; update the legacy browser verification scripts for online/splash; record-format versioning and in-browser record export/editing; AI tuning with benchmark; more E2E coverage (see §5.7–§6).

---

## 11. New-maintainer checklist

1. `npm install` (if needed), `npm test`, `npm run dev` or double-click `play.bat`. Open the game: verify the splash (≈5 s / click to skip), home backdrop, footer version `Ver. 1.7.2`, and that the app stays on the home screen until a mode is chosen. Play an AI match in both Classic and Modern (health bars, callout/log, camp stacking). Test online with three browser contexts: host as Red, join as Blue with a nickname, spectator with no nickname (46 faces + 4 HQ backs). Toggle `EN` / `中文`; reload to verify language/nickname persistence. Check `npm run test:sound` and that closing the last game page closes `play.bat` after ~2 s.
2. Read in this order: `src/engine/types.ts` → `board.ts` → `pieces.ts` → `rules.ts` → `occupancy.ts` → `setup.ts` → `src/net/online.ts` → `src/ui/i18n.ts` → top comments of `src/ui/app.ts` → `boardView.ts` → `effects.ts` → `audio.ts` → `splash.ts`. Skim `belief.ts`/`ai.ts` when you touch AI. `modern.test.ts` is the executable Modern spec; `engine.test.ts` is the Classic wall; `src/ui/i18n.test.ts` is the bilingual copy parity wall.
3. The checked-in `npm run verify:ui` / `verify:modern` / `verify:language` scripts are legacy local-flow suites (see §7); don't treat their failure on the online card as a release blocker until they are updated. Use the manual three-context online recipe in §7 instead.
4. Before changing something, grep for the symbol/class name; the same name is often referenced in tests, README(s), CSS and verify scripts.
5. After changing: type-check + `npm test` + `npm run build`; UI changes → browser verify; update both READMEs, both language copies, and docs/screenshots if user-visible.

If in doubt, keep the engine pure, let the UI orchestrate, and check the generation token after awaits. Those three ideas account for most of the architecture.
