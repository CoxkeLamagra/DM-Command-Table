# v12.14.0 Structured monster stats — 2026-12-04

Monster definitions store `abilityScores` (edited as six numbers, set from the 5etools record on import) and a derived `combatStats` (`domain/monster-stats.ts`): CR value/XP, proficiency bonus, saves, skills, initiative, hit dice, passive Perception and attack/save/damage actions. `monsterPayload` derives `combatStats`, so equal content still deduplicates. Schema migration 6 (`structured-monster-stats`) backfills every definition through a new in-transaction `run` hook, clears ability text that held only the six scores, recomputes content hashes and merges shared copies that only differed in formatting; the immutability trigger is lifted only during the backfill. Combat snapshots derive the same data on read and write. 2024 5etools tags (`atkr`, `actSave*`, `actTrigger`, `actResponse`, `hom`) convert to readable text. The parser was checked against the full 5etools MM (450) and XMM (503) files: all 728 and 651 attack rolls, 2,177 of 2,180 damage rolls and every CR resolved. Format, lint, both type checks, 281 unit tests (9 new), the build and all 28 browser tests passed locally on Node 22, and CI passed on Node 24. No live host was updated.

---

# v12.13.4 Space between printed tokens — 2026-12-03

Token sheets leave 3 mm of white space between tokens. `domain/token-print.ts` now lays tokens on 27 mm cells (`TOKEN_PITCH_MM` = 24 mm token + `TOKEN_GAP_MM` 3 mm), 7 × 10 per A4 portrait sheet (186 × 267 mm, 12 mm side and 15 mm top/bottom margins), and `tokenBox` gives each token's position: a token over n cells is centred in their n × 27 − 3 mm, so Large and larger tokens keep at least 3 mm to their neighbours. Token sizes are unchanged (24, 49, 74, 99 mm); one-square capacity drops from 77 to 70 per sheet. The dashed cut outline stays 0.5 mm outside each token, leaving 2 mm of white between outlines. New unit test for the gaps, centring and large-token spacing; the print-page test keeps checking `gridOrigin` for the map view. Format, lint, both type checks, 273 unit tests, the build and all 28 browser tests passed locally on Node 22, and a generated PDF was checked by eye. No API, schema or helper change. No live host was updated.

---

# v12.13.3 Printing refactor — 2026-12-03

A refactor of the print features added in v12.12.0 to v12.13.2; nothing changes for users. `domain/print-page.ts` holds the A4 sizes, the 25 mm square, the centred grid origin and the cm/mm/sheet-count labels used by both the map and token planners. `features/shared/print-sheets.tsx` renders the portal, the `@page` rule, the sheet, the 5 cm bar and the 100% hint for both dialogs, and one `.print-sheets`/`body.printing-sheets` CSS rule replaces the two per-dialog copies (the `map-print-sheets`/`token-print-sheets` class names stay for tests). The body class is now set while sheets are shown rather than whenever a dialog is open, so pressing Ctrl+P on an empty print view prints the page instead of a blank sheet. `features/bestiary/token-sources.ts` replaces three copies of the Bestiary lookup in the Bestiary, Combat and prepared encounter entry points; prepared encounters skip the lookup only where a group already has a token and size, which is never the case there, so requests are unchanged. Typed counts share `clampTokenCount`. The map dialog memoises the grid and plans both orientations once per image and grid (`planMapPrints`) instead of up to seven times per render, and the preview and printed grid lines are one SVG path each. `planTokenSheets` tracks free squares per sheet to skip full ones and no longer copies the sheet list per token; 3,000 random requests gave identical layouts to the v12.13.2 planner. `screenshotGrid` and `saveScreenshotGrid` read access and the stored grid in one SQLite statement with the same access rules, and saving no longer parses the stored grid. New unit tests cover the shared page measures, labels, both-orientation planning, count clamping and full-sheet skipping. Format, lint, both type checks, 272 unit tests, the build and all 28 browser tests passed locally on Node 22. API routes, schema version 4, portable formats, update helpers and the Nginx site are unchanged; no root step is needed. No live host was updated.

---

# v12.13.2 Print a token from a Bestiary entry — 2026-12-03

The monster dialog in the Bestiary gets a **Token copies** field (1–99) and a **Print token** button, for editors and viewers. It opens the token print dialog for that monster with that count, using the entry as currently shown (an unsaved token or type change prints too). The print dialog is rendered inside the monster dialog so Radix treats it as a nested layer: Escape closes the print window first and the monster stays open. The adventure browser test opens the drake, sets 3 copies, checks the count and three printed tokens, and closes both dialogs in turn. Format, lint, both type checks, 267 unit tests, the build and all 28 browser tests passed locally on Node 22. No API, schema or helper change. No live host was updated.

---

# v12.13.1 Session token printing — 2026-12-03

Adds **Print tokens** to a session's prepared encounters (visible to viewers too, whenever an encounter holds a monster or non-player combatant). `preparedTokenGroups` in `domain/token-print.ts` counts each Bestiary monster (entries by `monsterId` and quantity) and each non-player prepared combatant per encounter, matching customised combatants back to a Bestiary monster by name so they keep the token and size, and takes the maximum over the encounters rather than the sum, since physical tokens are reused between fights. The dialog loads each Bestiary record for its token and shows a line explaining the starting counts (new optional `hint`), and says so when there is nothing to print. Unit test for the grouping; the prepared-encounters browser test opens the session's token print, raises a count and checks the printed tokens. A separate browser spec was tried first and dropped: one more sign-in as the shared test user tripped the sign-in rate limit for the sidebar test. Format, lint, both type checks, 267 unit tests, the build and all 28 browser tests passed locally on Node 22. No API, schema or helper change. No live host was updated.

---

# v12.13.0 Monster token printing on A4 — 2026-12-03

Prints monster tokens through the browser like the v12.12.0 map print view, with no new dependency, route or schema change. `domain/token-print.ts` reads the creature size from the start of the Bestiary type (as the 5etools import writes it, e.g. "Large dragon", "Medium/Small humanoid"; first size wins, unknown is one square), sizes tokens at `squares × 25 − 1` mm (24, 49, 74, 99 mm) and packs them on a 7 × 11 grid of 25 mm squares centred on A4 portrait (17.5 mm side and 11 mm top/bottom margins): largest first, each copy on the first free spot of the first sheet with room, at most 99 copies per monster and 600 tokens per print. The token image is the `token` field's stored image or, for older records, the marked image at the start of the abilities. `features/bestiary/token-print-dialog.tsx` lists the chosen monsters with a count each (− / + / typed), options for size scaling, copy numbers and cut lines (dashed 25 mm squares), and renders the sheets in a portal shown only in print media (`body.printing-tokens`, `@page { size: A4 portrait; margin: 0 }`), reusing the map sheet, label and 5 cm bar styles. Entry points: **Print tokens (n)** in the Bestiary for the ticked monsters (the row checkboxes are now enabled for viewers; delete stays edit-only) and **Print tokens** on the Combat screen, which groups non-player combatants by Bestiary monster (or name) with one copy per combatant, using the combat snapshot and falling back to the Bestiary record. The test fixture's local drake and wyrmling now have sizes (Large, Small); the local-only browser test expects "Large dragon". New unit tests cover size parsing, token widths, image lookup, packing, limits and combat grouping; the adventure browser test now ticks two monsters, sets counts, toggles options and checks the print-media sheet (794 × 1123 CSS px), 91 px (24 mm) and 185 px (49 mm) tokens, numbering and a loaded token image, and can write a PDF. Format, lint, both type checks, 266 unit tests and the build passed locally on Node 22 (the engines range asks for 24; CI runs 24), with the full browser suite. No live host was updated.

---

# v12.12.0 Map printing on A4 — 2026-12-03

A new print view tiles a stored map over A4 sheets at 25 mm per grid square. 5etools map entries carry a VTT grid (`grid: { type, size, offsetX, offsetY, scale }`) for every map we checked (DDE, CoS, LMoP, WDH, ToA); the importer threw it away. `domain/map-print.ts` reads square grids as `size / scale` image pixels (checked against the DDE Mine Tunnels image: the 133 px scene grid at scale 2 lines up with the drawn 66.5 px squares across the whole map), folds offsets onto one square and plans pages: portrait 8 × 11 squares (200 × 275 mm, 5 mm side margins), landscape 11 × 7, tiling from the grid line at or before the image edge so every sheet edge is a grid line. `storeAdventureMaps` scales the grid to the stored (≤ 2560 px) image and records it in the new `screenshots.map_grid` column (migration 5) unless one is set. `GET/PUT /api/screenshots/:id/grid` reads it for anyone who can open the image and changes it for its uploader, an administrator or the owner or an editor of a campaign showing it. The dialog (`features/rich-text/map-print-dialog.tsx`) opens from an expanded image in the read view or a toolbar button after clicking an image in the editor; it previews the sheet split, lets the DM set square size, squares across and line offsets (or click a grid corner) with live lines, and prints through the browser: while it is open, a print stylesheet hides everything but the sheets, which are absolutely sized in millimetres with `@page { size: A4; margin: 0 }`. No new dependency. Hex grids are set by hand like gridless maps, and campaign packages do not carry grids. New unit tests cover grid parsing and page planning, the import's stored grid and the grid permissions; the adventure browser test now opens the print view, adjusts the grid, checks the sheets in print media (16 landscape A4 sheets of 1123 × 794 CSS px) and can write a PDF. Format, lint, both type checks, 259 unit tests and the build passed locally on Node 22 (the engines range asks for 24; CI runs 24), with the adventure, rich-text and session-play browser tests. API: one new route; schema version 5; update helpers and the Nginx site are unchanged. No live host was updated.

---

# v12.11.4 Codebase review follow-up — 2026-12-03

Items 5 to 8 of the v12.11.1 codebase review; nothing changes for users. `tests/api-contract.test.ts` loads the interface source (`features/`, `components/`, `lib/`, `app/` outside `app/api`) into the TypeScript compiler, collects every string or template literal that starts with `/api/`, expands template parts typed as string-literal unions (such as `"players" | "monsters"`), reads the method from `json("METHOD", …)` or `{ method }` when the literal is passed to `requestJson` or `fetch`, and resolves each call the way Next.js would: a dedicated `app/api/**/route.ts` (which must export that method) before the catch-all table in `server/api/routes.ts`. All 73 calls (including expanded variants) resolve, and every catch-all route has a caller; deliberately misspelling a path or changing a method makes it fail with the file and line. The Combat screen (782 lines) and Sessions screen (711 lines) are split into 509 and 423 lines plus `combat-state.ts`, `turn-controls.tsx`, `initiative-list.tsx`, `encounter-action-dialog.tsx`, `session-state.ts`, `session-card.tsx` and `session-templates-dialog.tsx`; the two state modules hold the rules that were inline (HP undo, selection wrap-around, 0 HP preference, story unlinking, draft validation, play-view target, templates) and have 14 unit tests. Rendering and handlers moved unchanged apart from one fix: a failed template deletion now reports an error instead of an unhandled rejection. CI's single `verify` job becomes `checks` (audit, format, lint, both type checks, unit tests) and `browser` (build, browser tests) running in parallel; the Playwright headless shell installs in the background during the build and is cached by lockfile, and a new push to a pull request cancels the older run. Minor and patch updates within the 7-day release-age policy: React/React DOM 19.3.1, Radix UI 1.8.1, lucide-react 1.81.0, Tailwind CSS 4.3.5, tailwind-merge 3.7.1, sanitize-html 2.18.2, zod 4.6.7, Prettier 3.10.1, Playwright 1.65.1 and matching type packages. Majors (TypeScript 7, ESLint 10, `@types/node` 26) are left for separate review; `@types/node` stays on 24 to match the runtime. The dependency audit passes. Format, lint, both type checks, 254 unit tests, the build and 28 browser tests passed on Node 24.22.3. API routes, schema version 4, portable formats, update helpers and the Nginx site are unchanged. No live host was updated.

---

# v12.11.3 Node 24 tooling — 2026-12-03

Item 4 of the v12.11.1 codebase review. The runtime already required Node 24 (`engines` `>=24.19.0 <25`, NodeSource `node_24.x`, `node:24` images), but TypeScript still checked against `@types/node` 22.19.19, so Node 24 APIs were untyped and Node 22-only assumptions went unnoticed. It now uses `@types/node` 24.19.4, matching the `engines` floor so code cannot type-check against APIs newer than the oldest supported runtime; no type errors resulted. `.node-version` and both Dockerfiles move from 24.21.0 to 24.22.3 (security release of 2026-11-10; 24.23.0 was too new for the 7-day release-age policy we apply to dependencies). The workflows pin `actions/checkout` v6.1.0 and `actions/setup-node` v6.5.0 by commit, both `using: node24`. `--experimental-strip-types` is removed from the test script, the Playwright web server and three test subprocesses; Node 24 strips types by default without a warning, and every supported release (24.19.0+) has it. The `engines` range is unchanged, so existing hosts update through the GUI on their installed Node 24; the updater does not run APT, so Node patch updates stay a root `apt-get install --only-upgrade nodejs`, now documented in the LXC guide. Format, lint, both type checks, 237 unit tests, the build and 28 browser tests passed on Node 24.22.3. API routes, schema version 4, portable formats, update helpers and the Nginx site are unchanged. No live host was updated.

---

# v12.11.2 Code maintenance — 2026-12-02

Maintenance from the v12.11.1 codebase review; nothing changes for users. The plain JavaScript maintenance scripts and Debian update helpers (`scripts/`, `deploy/debian-13/*.mjs`) are now type-checked through `tsconfig.scripts.json` (strict, `checkJs`, without Next.js globals), and `pnpm typecheck` runs it with the app check inside `pnpm verify`. The 182 errors it found are fixed with JSDoc types and casts; with comments stripped, the helpers differ only by equivalent rewrites (a local alias for the current job in the update broker, `lock?.exec`, an explicit status comparison), so no `install-gui-updater` run is needed. The on-host update build still runs `tsc --noEmit` only. Tests create databases, accounts and campaign members through `tests/helpers/database.ts` instead of positional SQL. The 5etools conversion, catalogue parsing, token addresses and notes policy moved from `features/` to `domain/`, so the server no longer loads the browser token downloader, and ESLint `no-restricted-imports` keeps `domain/`, `server/`/`db/` and the interface from importing each other the wrong way. Format, lint, both type checks, 237 unit tests, the build and 28 browser tests passed. API routes, schema version 4, portable formats, update helper behaviour and the Nginx site are unchanged. No live host was updated.

---

# v12.11.1 Security and simplification pass — 2026-12-02

A review of the whole application, with fresh attention to the v12.10.0 Combat shortcuts and the v12.11.0 live update stream. The shortcuts are client-only and call the same guarded functions as the buttons; no issue was found there. The live update hub had one real defect: `check()` runs from `setImmediate` and `setInterval`, and its per-watcher access check (`userForSessionToken`, `campaignRole`) was not inside a `try`, so a database error there (for example `SQLITE_BUSY`) would be an uncaught exception that ends the Node process. It now records a campaign's revision only after every watcher has been handled, so the next check retries. `campaignEventStream` now refuses `Sec-Fetch-Site: same-site`/`cross-site` and foreign `Origin` headers, because the Lax session cookie still reaches sibling subdomains and such a page could hold a visitor's 12 stream slots. A stream whose client stops reading is closed once 64 events wait unread instead of queueing without bound. Per-account limits use a counter instead of scanning every subscriber, and the stream is built only after the hub grants a slot, which removes a forward reference to `unsubscribe`. The 5etools adventure and bestiary readers share `server/support/bounded-file.ts`, which opens the file once (non-blocking, so a FIFO is refused), checks the size of that handle and stops reading at the limit, closing the stat-then-read gap. The API catch-all reuses `isReadRequest` and colour checks reuse one pattern list. New unit tests cover the timer error, the origin checks, the stalled stream and bounded reads. Format, lint, type checks, 237 unit tests and 28 browser tests passed locally; the browser suite adds no sign-ins. API routes, schema version 4, portable formats and update helpers are unchanged; no `install-gui-updater` run or Nginx change is needed. No live host was updated.

---

# v12.11.0 Instant updates from other devices — 2026-12-02

The 8-second campaign revision poll in `features/workspace/use-sync.ts` is replaced by a Server-Sent Events stream (`GET /api/events?campaign=<id>`). SSE fits the Next.js route handlers and the existing Nginx site without a WebSocket upgrade or a custom server: the response sets `X-Accel-Buffering: no` and a 20-second keep-alive stays under `proxy_read_timeout 60s`. `runTransaction` notifies an in-process hub after each top-level commit; the hub pushes only the campaign revision, re-checks session and campaign access before each push and every 20 seconds, and limits streams to 12 per account and 1,000 per server. The browser reconnects with backoff, polls every 8 seconds only while the stream is down, closes the stream in hidden tabs and ignores revisions caused by its own saves still in flight. New unit tests cover commit pushes, rollbacks, the safety check, revoked access, sign-out, limits, the stream response and client reconnection; a new browser test checks that a change from a second browser context appears within 4 seconds, that a tab's own save shows no update bar, and that the stream refuses anonymous requests. The browser test uses a seeded session and signs in zero times, because the suite is at the 30-per-source login limit. Format, lint, type checks, 234 unit tests and 28 browser tests passed locally. Schema version 4, portable formats and update helpers are unchanged; no `install-gui-updater` run or Nginx change is needed. No live host was updated.

---

# v12.10.0 Keyboard shortcuts in Combat — 2026-12-02

The Combat screen gains keyboard shortcuts from one table in `features/combat/combat-shortcuts.ts`, which drives both a single document `keydown` listener (mounted only by the Combat screen) and the new **Keyboard shortcuts** dialog (`?` or the keyboard icon). Single keys are ignored in inputs, selects, textareas and the rich-text editor, while a dialog, menu or listbox is open, with Ctrl/⌘/Alt held, during IME composition and on auto-repeat (except selection), so holding `N` advances one turn. Ctrl/⌘+S is the only browser default overridden. Read-only members get only selection and help. Shortcuts call the same functions as the buttons, so the busy guard, the "discard unsaved edits?" confirmation on Undo and server-side turn handling are unchanged; destructive encounter actions have no shortcut. The HP amount field applies damage on Enter (healing after `H`) and the opposite on Shift+Enter. A new browser test covers turns, selection, HP, conditions, saving, undo, the dialog and typing in fields; it signs in once because the browser suite is near the 30-per-source login limit. Format, lint, type checks, 225 unit tests and 27 browser tests passed locally and in CI. API routes, schema version 4, portable formats and update helpers are unchanged; no `install-gui-updater` run is needed. No live host was updated.

---

# v12.9.2 Security fixes for the 5etools updater and adventure image imports — 2026-12-01

A review of v12.5.3 to v12.9.1 found that the root 5etools helper ran `chmod -R a+rX` on `data/bestiary`, `img/bestiary` and `img/adventure`, and GNU chmod follows a symbolic link given on its command line (reproduced with coreutils 9.4). A link committed upstream or made by a non-root checkout owner could make `/etc` or `/root` world-readable. The helper now requires each folder to be a plain directory inside the checkout (lstat plus realpath), runs chmod as the checkout's owner, and covers `data/` so the adventures are readable too. Adventure maps were decoded (up to 120 MP) outside the two-slot image decode limit, so parallel map batches from any signed-in user could exhaust memory; decoding now shares the limiter, and server-side imports wait for a slot while uploads still fail fast with 503. Maps are resized and encoded once, and the adventure preview stats map files instead of reading them. Path handling, HTML escaping and sanitizing of imported text, broker input and Git invocation were reviewed without findings, and `pnpm audit` reported no known vulnerabilities. New tests cover the symlink refusal and parallel map batches (the latter fails on v12.9.1). Format, lint, type checks and 225 unit tests passed locally; browser tests run in CI. API routes, schema version 4 and portable formats are unchanged; the update helper changed, so hosts run `install-gui-updater` once as root. No live host was updated.

---

# v12.9.1 Consistent page headers, dialogs, buttons and empty states — 2026-12-01

The remaining consistency items from the design review. A new `PageHeader` replaces the hand-built headers on Campaign, Search, Account and Administration and the shared `Section` header, so every page has the same eyebrow, serif title, description and action row. `DialogTitle` defaults to the serif font; card headings in Account and Administration use serif stone instead of gold sans. Buttons gain a stronger disabled style and a `ghost-destructive` variant for Delete. Administration tabs use sentence case and scroll on narrow screens; account inputs are wrapped in labels; "Players / NPC’s" becomes "Players / NPCs" and the Bestiary uses a skull icon. Story and Sessions rows render their save status only when open, dirty or saving. Empty lists distinguish "no records yet", with an add button for editors, from "no search matches". The wordmark no longer wraps, the next session buttons are spaced, and the adventure dialog checkboxes no longer shrink next to long text. Browser tests were updated for the renamed tabs and label. Screenshots confirmed each page and dialog. Format, lint, type checks, 224 unit tests and 26 browser tests passed locally. API routes, schema version 4, portable formats and update helpers are unchanged. No live host was updated.

---

# v12.9.0 Headings, read-aloud boxes and map figures in notes — 2026-12-01

The rich-text policy allowed no headings or quotations, so From adventure marked section headings, read-aloud labels and map captions with `<font>` colours (amber, blue and green) at body size; blue and green already mean Planned and Saved elsewhere. Both sanitizers now allow `h2`, `h3`, `blockquote`, `figure` and `figcaption` without attributes, a shared `.rich-text` stylesheet styles them in the editor and the read view, the toolbar gains Heading and Read-aloud box toggles, and the importer emits those elements. Existing `<font>` markup still renders, and campaigns created earlier are not rewritten. `richTextToPlainText` treats the new blocks as line breaks. A security test covers the new tags with hostile attributes and a disallowed tag. The verify audit then failed on GHSA-c859-jr93-m5j4 and GHSA-hqmv-qgp3-jx75 (minimatch up to 11.0.7, dev only); the override moves to 11.0.9, which meets the release-age policy without an exemption. Screenshots confirmed the imported session and campaign notes and the toolbar toggles. Format, lint, type checks, unit tests and browser tests passed locally. API routes, schema version 4, portable formats and update helpers are unchanged. No live host was updated.

---

# v12.8.4 Play view header, timeline previews and notification position — 2026-12-01

The shared `Section` header put the search and actions in the same row as the title, so on Session play view at 1440px the title wrapped to three lines and the description to seven; the header now wraps the actions onto their own right-aligned row when they do not fit. Campaign timeline previews removed tags without separators, which ran imported paragraphs together; they now use the existing `richTextToPlainText`, which keeps block breaks and decodes entities. Sonner toasts moved from bottom-right to top-centre, away from the sticky Save buttons. The verify audit started failing on GHSA-cf2h-pxjq-68xw (minimatch 11.0.0–11.0.6, dev only through eslint-config-next); the existing override is raised to 11.0.7 with its exact-version release-age exemption. Screenshots of the play view, Sessions and Story headers, an imported timeline and the import toast confirmed the changes. Format, lint, type checks, unit tests and browser tests passed locally; verify and docker passed in pull-request CI. API routes, schema version 4, portable formats and update helpers are unchanged. No live host was updated.

---

# v12.8.3 One dark theme and one primary colour — 2026-12-01

`app/globals.css` defined a light `:root` palette and a `prefers-color-scheme: dark` override, although the app is always dark. Token-based buttons were `#f2c66d` with the OS in light mode and `#ededed` in dark mode, beside hard-coded `bg-amber-300` buttons, and Tailwind's `dark:` variant followed the OS. The release replaces both palettes with one dark palette whose surface tokens match the screens, sets `--primary` and `--ring` to amber-300, makes the `dark:` variant always apply, and moves primary buttons, the sidebar active item, logo tiles, Administration tabs and the screenshot upload button to the primary token. Screenshots of login, campaign, sessions, players, combat, account, administration and the adventure dialog are pixel-identical with the OS in light and dark mode. Format, lint, type checks, unit tests and browser tests passed locally; unit tests and build passed in pull-request CI. Application logic, API routes, schema version 4, portable formats and update helpers are unchanged. No live host was updated.

---

# v12.8.2 5etools updates restore damaged mirror files — 2026-12-01

**Download adventure maps** refused on a server with "/opt/5etools-img has local changes to tracked files". The server's `git status` showed modified tokens at the end of `bestiary/tokens/XMM/` (Swarm of Lemures … Swarm of Stirges), several with the empty-blob hash and one with other content: files left empty or partly written by an earlier Git run that stopped while writing (a 5etools job killed by its timeout, a restart or a full disk). The application never writes to the 5etools folders. Because the checkouts are mirrors of GitHub, the helper now restores tracked files that differ from the installed commit with `git reset --hard HEAD` (missing blobs are fetched from the promisor remote) before updating or adding the maps, logs the first restored paths, and fails only if the checkout still differs afterwards. It also runs Git with `core.fileMode=false`, so permission-only changes from a `chmod -R` are not treated as edits. Updater tests cover an emptied token before the map download, a damaged data file before an update and a permission change; without the fix the map test fails with the reported message. The change is in the root helper `update-5etools.mjs`, so existing hosts run `install-gui-updater` once after updating. Application code, API routes, schema version 4 and portable formats are unchanged. Unit tests passed locally and in pull-request CI. No live host was updated.

---

# v12.8.1 installer test independent of /tmp space — 2026-12-01

Updating to 12.8.0 failed on servers whose `/tmp` had less than 8 GiB free: the GUI update runs the unit tests, and the installer simulation in `tests/installation.test.ts` ran the real `df` against its `/tmp` fixture, so the new 8192 MiB check for the adventure maps refused. The update stopped before deployment and kept the previous release running. The simulation now stubs `df` like the other system commands, and a new test checks that a low-space installer stops before cloning, prints no install token and suggests `--without-adventure-maps`. The real installer's threshold (8 GiB on the disk holding `/opt`) is unchanged; it is checked against `/opt`, not `/tmp`. Application code, API routes, schema version 4, portable formats and the update helpers are unchanged from 12.8.0. Unit tests and the production build passed locally and in pull-request CI. No live host was updated.

---

# v12.8.0 adventure maps — 2026-12-01

**From adventure** can include the adventure's maps. Map image entries (`imageType` `map` and `mapPlayer`) of the included chapters are read from the local 5etools image folder with a size limit, shrunk to at most 2560 pixels with sharp, and stored as the caller's images through `saveScreenshot` with per-account deduplication; the dialog calls the new `POST /api/adventures/:id/maps` in batches of six (slowest batch about 11 s on four cores), so no request approaches the Nginx 60-second proxy timeout. Only paths that are maps of the chosen adventure are accepted, and the campaign route only takes `/api/screenshots/<id>` values, which the normal reference sync limits to images the caller may open. Maps appear in the session notes where the chapter shows them and in a closing list in the campaign notes. Real data: DDE 12 maps (5 MiB), LMoP 14 (17 MiB), CoS 81 (76 MiB, below the default 100 MB per-account quota). The installer now adds the 5etools-img `adventure` folder to its sparse checkout by default (about 2.5 GB download, 5 GiB on disk; `--without-adventure-maps` skips it). Existing servers get **Download adventure maps** in Administration, a new fixed broker job (`catalogue-maps`, `git sparse-checkout add adventure` after a 7 GiB free-space check, 90-minute limit); this changes the root update helpers, so existing hosts must run `install-gui-updater` once, and the panel says so until they do. Schema version 4 and portable formats are unchanged. Dependency audit, formatting, ESLint, TypeScript, 222 unit tests (including the updater against real local Git repositories and the installer simulation), the production build and 26 browser tests passed locally and in pull-request CI. The real map download through the broker was not run on a live host. No live host was updated.

---

# v12.7.0 adventure monsters — 2026-12-01

**From adventure** has an optional **Also import the adventure's monsters into the Bestiary**. The server collects the `{@creature}` references of the included chapters, resolves them in the local 5etools bestiary (2014 Monster Manual references fall back to the 2024 one), converts them with the same converter as **Bestiary → Import monsters** and stores tokens deduplicated per account. Creatures not in the local copy are reported, not fatal; a token that cannot be stored leaves the stat block without a token. The work runs server-side in the create request, so the upload and write rate limits are not hit. `POST /api/adventures/:id/campaign` gains `monsters` and returns a `monsters` summary; `GET /api/adventures/:id` lists each chapter's creatures. Schema version 4, portable formats and deployment/updater scripts are unchanged; no `install-gui-updater` run is needed. Checked against the real files: DDE adds 21 monsters (0.7 MiB of tokens) in 1.7 s and CoS 181 monsters (5.0 MiB) in 8.7 s; a repeat import reuses the stored tokens. Dependency audit, formatting, ESLint, TypeScript, 219 unit tests, the production build and the browser tests passed locally and in pull-request CI. No live host was updated.

---

# v12.6.1 adventure chapters in session notes — 2026-12-01

**From adventure** no longer creates story beats: each session's notes hold the whole chapter, starting with a list of its sections, followed by the text with coloured section headings, underlined subsections and read-aloud boxes in their own colour. A chapter longer than one note (900,000 characters) continues in a "(part 2)" session; none of the checked adventures (DDE, LMoP, CoS, AitFR-ISF) needs that, the largest chapter being about 200,000 characters. API routes, schema version 4, portable formats and deployment/updater scripts are unchanged; no `install-gui-updater` run is needed. Dependency audit, formatting, ESLint, TypeScript, 217 unit tests, the production build and the adventure browser test passed locally and in pull-request CI. No live host was updated.

---

# v12.6.0 campaigns from adventures — 2026-12-01

This release adds **From adventure** in the sidebar, which creates a new campaign from an adventure in the local 5etools copy. The server reads `data/adventures.json` and `data/adventure/adventure-<id>.json` read-only, with size limits, through three new authenticated routes; an adventure file is chosen only by the id in the index, never by a path, and the website is never contacted. Each chapter becomes a planned session (its named sections become linked story beats), campaign notes or nothing. 5etools entries are rendered as rich text within the existing notes policy and sanitized again by the normal campaign import, which creates the campaign in one transaction. Maps, images and monsters are not imported. Schema version 4, portable formats and deployment/updater scripts are unchanged; no `install-gui-updater` run is needed. `cross-spawn` is overridden to 7.1.2 (ESLint only) for GHSA-ghv9-86vm-4v8m. Formatting, ESLint, TypeScript, 217 unit tests, the production build and 26 browser tests passed locally, and the converter was checked against the real DDE, LMoP, CoS and AitFR-ISF files. No live host was updated.

---

# v12.5.3 installer sets up the local 5etools copy — 2026-11-30

The v12.4.0 bestiary import reads a local 5etools copy (`/opt/5etools-src`) and v12.5.0 updates it from Administration, but the fresh Debian 13 LXC installer never created that copy, so a scripted installation had no local monster data until the administrator cloned it by hand. The installer now clones 5etools-src (shallow) and the `bestiary/tokens` folder of 5etools-img (sparse, shallow) as root with a public umask, links the tokens as `img/`, and checks that the `dmct` account can read `data/bestiary/index.json`. Each clone is made in a `.partial` folder and moved into place when complete, and runs before the release is fetched, so a network or disk failure stays resumable with `--resume`; existing folders are kept. Free space is checked before each clone (512 MiB for the data, 2 GiB for the tokens). `--without-5etools` skips the step. The clones match the layout the update broker expects (branch with upstream, shallow, sparse tokens checkout), which was checked with `locate()` from `update-5etools.mjs` against real clones (data about 210 MiB, tokens about 1.4 GiB). Application code, API routes, schema version 4 and the deployed update helpers are unchanged. The installer simulation test covers the clones, the link, keeping an existing copy and `--without-5etools`. No live host was updated.

---

# v12.5.2 unsaved-draft fix — 2026-11-29

This patch release fixes false unsaved-change detection in the rich-text editor. The server stores sanitized rich text in sanitize-html's serialisation (`<br />`, `color:rgb(…)`) while the browser serialises the same content as `<br>` and `color: rgb(…);`. On blur the editor compared its HTML with the saved value as raw strings, so focusing and leaving saved notes marked the record dirty, wrote a browser recovery draft and triggered the leave prompt. The editor now compares both sides after normalising them in the browser. A revision poll that overlaps a save from the same browser no longer reports that save as a remote change. API routes, request and response formats, schema version 4, portable formats and deployment/updater scripts are unchanged; no `install-gui-updater` run is needed. Formatting, ESLint, TypeScript, 206 unit tests, the production build and 25 browser tests (including a new regression test that fails on v12.5.1) passed locally and in pull-request CI. No live host was updated.

---

# v12.5.1 maintainability refactor — 2026-11-28

This patch release refactors code without changing behaviour. Player, Session and Story repositories share one write path (`server/content/record-persistence.ts`) for revision checks, audit events, search entries and screenshot references; screenshot queries use the statement cache. The local 5etools copy and the dnd5e.lamagra.link search share one set of matching rules (`domain/catalogue-search.ts`), and the local index precomputes search text and per-file lookup tables, making local searches about three times faster in a synthetic 12,000-monster benchmark. Combat turn order and picker additions moved to a tested module, unused UI code was removed and the architecture notes were updated. API routes, request and response formats, schema version 4, portable formats and deployment/updater scripts are unchanged; no `install-gui-updater` run is needed. Formatting, ESLint, TypeScript, 206 unit tests (including a new characterisation test for content-record side effects that also passes on v12.5.0), the production build and 24 browser tests passed locally and in pull-request CI. No live host was updated.

---

# v12.5.0 5etools updates from Administration — 2026-11-28

This release adds a **5etools bestiary and tokens** panel to Administration → Update Application. It checks the local 5etools data checkout and, when `img/` is its own Git checkout, the token checkout against their upstream branches with `git ls-remote`, and fast-forwards or (for shallow clones) resets them to the fetched commit on request. The work runs in the root update broker as a separate job through a fixed helper; Git runs as each checkout's owner with hooks disabled, and the browser can only choose check or update through a new administrator-only, audited, rate-limited route. Local changes, missing or plain-file folders and low disk space are reported without changes; shallow clones are pruned after each update. Hosts must re-run `install-gui-updater` once to install the new broker and helper. API additions only; storage formats are unchanged. Formatting, ESLint, TypeScript, 202 unit tests (including end-to-end Git checks against local repositories) and the administrator browser tests passed locally. No live host was updated.

---

# v12.4.0 local 5etools bestiary import — 2026-11-28

This release lets Bestiary → Import monsters search a copy of the 5etools data stored on the server (`/opt/5etools-src`, or `DM_COMMAND_TABLE_5ETOOLS_PATH`). The server reads only `data/bestiary/*.json` and images below `img/`, read-only, through three new authenticated GET routes; image paths are checked against traversal and symlinks. `_copy` monsters are resolved into full stat blocks. An Import source switch chooses the local copy (default) or dnd5e.lamagra.link, and searches fall back to dnd5e.lamagra.link when the local copy is missing or has no match. The browser JSON-file import is removed. Storage formats are unchanged. Formatting, ESLint, TypeScript, 197 unit tests and 22 browser tests passed locally and in pull-request CI, and the resolver was checked against the full 5etools-src bestiary (4,683 monsters, 1,145 `_copy` entries). No live host was updated.

---

# v12.3.3 remove the bestiary import fallback — 2026-11-28

This release removes the 5e.tools fallback that v12.3.2 added to Bestiary → Import monsters. Requests to 5e.tools for `/search/index.json` and `/data/bestiary/*.json` return a Cloudflare challenge (HTTP 403, `cf-mitigated: challenge`) instead of JSON, so the fallback could not load data. The import code, URL guard, CSP `connect-src`, tests and catalogue docs are identical to v12.3.1. API and storage formats are unchanged. Formatting, ESLint, TypeScript and the unit tests passed locally and in pull-request CI. No live host was updated.

---

# v12.3.2 bestiary import fallback — 2026-11-27

This release adds 5e.tools as a fallback source for Bestiary → Import monsters. The import searches dnd5e.lamagra.link first and searches `https://5e.tools` only when there is no match or dnd5e.lamagra.link cannot be reached. Both sites are read through the same fixed-origin URL guard, schemas and size limits, without credentials or referrers, and the CSP `connect-src` adds `https://5e.tools`. Local JSON imports, the API and storage formats are unchanged. Unit and browser tests cover the no-match fallback, an unreachable primary site, both sites down and token origins. Neither site could be reached from the build environment, so the 5e.tools data format and CORS headers were not checked against the live site; if they differ, the fallback reports the catalogue as unavailable. No live host was updated.

---

# v12.3.1 updater disk usage — 2026-11-27

This release fixes the Debian GUI updater running out of disk space. A user's update to v12.3.0 failed in `git clone` with "No space left on device". The clone itself was small (the full history is about 2 MiB); the disk was filled by what earlier runs left behind. Every failed build kept its folder (about 1.3 GiB with dependencies, pnpm cache and the Next build), every release was kept, the daily backup timer kept a full copy of the database and images every day, and the fresh installer kept its build checkout.

The updater now fetches only the selected commit, removes failed and leftover build folders, keeps three releases, prunes the pnpm cache, and checks free space before the build, staging and backup steps. Backups keep the newest 14 by default (`DM_COMMAND_TABLE_BACKUP_KEEP`). The backup, health check and rollback steps are unchanged: the previous release and the pre-update backup are always kept. The root-owned helpers take effect after `install-gui-updater` is run once from the installed 12.3.1 release. Unit tests run the real updater script for a failed build, too little free space and release pruning; the shallow fetch was checked against GitHub for a tag, `origin/main` and a commit SHA. No live host was updated.

---

# v12.3.0 API route table and search-index migration — 2026-11-27

This release adds schema migration 4 (`search-index-rowid-lookup`), which maps each search entry to its full-text row so record saves and deletes no longer scan the whole search index, and moves the campaign API onto one route table with shared permission, login and rate-limit handling. The version is a minor bump because of the schema change; the withdrawn v12.2.0 number is not reused. API URLs, request/response formats, status codes and permissions are unchanged, as checked by a 940-case route matrix test.

The update path is covered by tests that run the Debian GUI updater against a schema-3 database: the new release migrates it to schema 4 on its first health check, the pre-update backup stays at schema 3, and a failed health check restores that backup for the previous release. The full `pnpm verify` gate and the browser tests passed locally and in pull-request CI. No live host was updated.

---

# v12.1.6 updater deadline validation — 2026-11-27

This release changes how the automatic updater enforces build-step deadlines. `executeBuildCommand` no longer wraps commands in `/usr/bin/timeout`; a Node supervisor starts each command in its own process group and kills the whole group at the deadline, when the command exits or when the updater is stopped. GNU `timeout` killed descendants through its process group, but the uutils coreutils `timeout` on Ubuntu 26.04 kills only the direct child, which left grandchildren running and failed the descendant-deadline test on every CI run since v12.1.3. It also fixes a race in Bestiary local-catalogue import, where a search typed while the file was still being read was cleared once parsing finished; the browser test now slows file reads to cover it. Other user/admin workflows, API/storage formats, dependencies and root-helper configuration remain unchanged.

The full `pnpm verify` gate with **177 unit/integration tests** passed locally (GNU coreutils), and the pull-request CI on the Ubuntu 26.04 runner ran `pnpm verify` and the browser tests. No live host was updated.

---

# v12.1.5 operability validation — 2026-11-18

This release reduces backup write-lock duration and scratch allocation, repairs updater socket decoding/deadlines, and improves maintenance rollback, quarantine preservation and storage diagnostics. The visual interface, user/admin workflows, API/storage formats and root-helper configuration remain unchanged. See [operability evidence](operability-refactor.md) for measurements and limitations.

Next.js and the matching lint package are pinned to 16.4.6, beyond the seven-day age requirement. Both development-only picomatch copies have local parser guards verified by the dependency audit. Raw registry advisory ranges remain open; unpatched/production copies, unrelated advisories and registry failures remain blocking.

Frozen installation, the full `pnpm verify` gate, **177 unit/integration tests**, **21 browser tests**, runtime packaging/manifest verification and packaged backup/verify/restore/maintenance/storage smoke checks passed. An independent review found regex aliases in the first guard candidate; focused regressions and a separate author review cover the corrected final delta. Follow-up independent review was unavailable. No live host was updated or stress-tested.

The assessments below record earlier releases.

---

# v12.1.4 resource-optimization validation — 2026-11-10

This release starts from restored v12.1.3 and preserves existing user/admin functionality, local storage, schema 3, production dependencies, API formats and deployment settings. It reduces repeated roster-search and rich-text work and retrieves Story records with ordered Session links through one SQLite statement. See [resource-optimization evidence](resource-optimization.md) for measurements and tradeoffs.

Frozen installation, the dependency audit gate, formatting, lint, TypeScript, **165 unit/integration tests**, the production build and **21 browser tests** passed. The modern development minimatch update clears the release-time raw audit (zero advisories) without adding an exception or changing the audit policy. No new root helper, schema migration or public-hosting profile is introduced. No live LXC/site deployment was performed.

The following assessment records the earlier v12.1.3 validation.

---

# v12.1.3 security-fix validation — 2026-10-28

This release remediates the follow-up assessment's authenticated validation and Bestiary read memory-exhaustion findings. Next.js and matching lint configuration are locked to 16.4.1 and Zod to 4.6.6. The dependency audit passes with no unmitigated advisories; no advisory suppression was added. Schema remains version 3, portable formats remain supported, and local storage and all user/admin workflows are retained.

## Enforcement and behavior

The shared JSON boundary checks nesting, container width and total values before JSON allocation and again before validation. Input byte limits reserve V8 heap headroom. Server schemas first run a compiled predicate that stops at the first failing check, including nested nonfatal constraints; only valid input enters the transforming/defaulting parse. Public validation diagnostics are bounded. Campaign authorization precedes expensive body parsing, including every combat mutation. The supported 10,000-combatant and 20,000-record structural capacities remain admitted.

Bestiary summaries arrive in pages of 100 without rich text. Detail requests remain campaign-scoped and precede editing, favoriting, import replacement and snapshot creation. Notes search uses the same plain-text conversion as the browser. Full repository reads have SQLite byte/allocation preflights before `.all()` or JSON parsing; every shared binding and tag is charged. Prepared loading and implicit snapshot creation additionally charge quantities and select only needed definitions. Oversized operations return 413, with transactional copy/save rollback. Conservative heap reserves can reject some legitimate full-detail operations on small hosts; paged summaries, individual details and full-server backups remain the paths for larger data.

An independent boundary investigation identified the shared read and parse callers. A separate candidate review identified two newly introduced asynchronous edit races. Combat now locks mutations while fetching details; prepared customization resolves the latest source entry and updates current arrays. Delayed-request browser regressions exercise both cases.

## Executed checks

- Frozen-lockfile installation, dependency audit gate, formatting, ESLint and TypeScript passed. The production build passed on Next.js 16.4.1.
- All **163 unit/integration tests** passed. New tests cover encoded pre-parse limits (including duplicate keys and escaped delimiters), wide/deep/oversized JSON, nested invalid constraints, authorization before body consumption, bounded diagnostics, full supported combat capacity, summary pagination, plain-text note search, campaign-scoped details, favorite/content preservation, shared-definition read amplification, copy rollback, weighted snapshot rejection and combat rollback.
- All **21 browser tests** passed using system Chromium. These include the two delayed-detail regressions, existing campaign and NPC workflows, prepared loading, Combat, local/remote imports, stat blocks/tokens, navigation, cookies/CSP and Administration/update controls.
- Constrained **128 MiB old-space** subprocesses reject the original large collection input and an alternate 500,000-invalid-string nested collection without aborting. An owned malformed combat request returns 413 or 400 as appropriate with a small response; a valid 10,000-combatant schema still parses. The 85-binding shared-payload list case returns a handled size rejection while summaries and one full detail remain usable.
- The v12.1.3 runtime package passed manifest verification. A separately started packaged production server with **384 MiB old space**, synthetic standard-user authentication and isolated storage returns **413** for the original 7.5 MB malformed combat request, an encoded 500,000-key campaign-package object and a 300-binding oversized full Bestiary. All 300 summaries page correctly, the selected 900,000-character full detail survives intact, and subsequent health remains ready. This was local loopback validation, not a network-isolated container or live-host stress test.

No live deployment or host configuration was changed during remediation. Existing v12 GUI updaters can install the patch without a new root helper or schema migration. Host memory/CPU limits remain deployment-specific containment and are not a replacement for these controlled application rejections. Earlier assessments below retain their original scope and versions.

# v12.1.2 dependency-fix validation — 2026-10-21

The newly published GHSA-c9rx-x947-fp3h affects sanitize-html 2.18.0. This release locks 2.18.1, which fixes discarded-iframe fallback recursion without changing the application's restrictive rich-text policy. The dependency audit remains enabled and passes; the existing development-only braces mitigation remains behavior-verified.

Frozen-lockfile installation, formatting, ESLint, TypeScript, all **155 unit/integration tests**, the production build and all **19 browser tests** passed. New regressions exercise 2,000 and 20,000 nested iframe tags without stack exhaustion while preserving ordinary rich text. Discarded fallback markup is safely escaped. The runtime package passed manifest verification and a constrained-heap production smoke test covering registration, nested-iframe sanitization, ordinary export/import and oversized export rejection with continued server health.

No schema migration or updater-helper change is required. The live deployment was not changed during validation. Retry Administration → Update Application after this release is published. Earlier assessments below retain their original scope and dependency versions.

# v12.1.1 security-fix validation — 2026-10-21

This patch addresses the manual assessment's export memory-exhaustion issue and the three current sanitize-html dependency advisories. The sanitizer is locked to 2.18.0; the restrictive rich-text policy is unchanged. Schema remains version 3 and the portable export/import formats remain supported.

The shared raw-JSON/package export loader now authorizes first and computes SQLite row byte budgets before loading content into JavaScript. Counting includes UTF-8, JSON escaping, repeated shared definitions, relationship/tag expansion, preparation, combat snapshots and resources. A structural reserve and available V8 heap headroom supplement the maximum 50 MiB budget. Package image reads are size-checked and capped incrementally before base64 allocation. Large exports receive 413; full-server backups remain the path for larger data. Conservative budgets can reject some exports below the format maximum on memory-constrained hosts.

## Executed v12.1.1 checks

- Frozen-lockfile installation, dependency audit gate, formatting, ESLint, TypeScript, all **154 unit/integration tests** and the production build passed. The three sanitize-html advisories no longer fail the gate; the existing development-only braces mitigation remains behavior-verified.
- All **19 browser tests** passed with system Chromium, including authentication/cookies/CSP, import throttling, local and remote catalogue imports, rich text/stat blocks, preparation, Combat and Administration.
- The original 85-monster / 76.5 MB reproducer was rerun unchanged: both **128 MiB and 384 MiB old-space heap** subprocesses now exit normally with a handled size-budget rejection. The earlier abort at 128 MiB no longer reproduces.
- New regressions cover both raw/package paths, below-format-limit rejection on constrained heaps, legitimate small exports, repeated shared payloads, escaped controls, UTF-8 prepared notes, combat snapshot/runtime data, access-before-content checks, actual image size versus metadata, capped reads and advisory payloads. Existing full round-trip, image remapping and Combat export tests passed.
- Independent read-only investigation and candidate review found no confirmed surviving bypass/regression. The review's concurrency question was checked separately: two simultaneous image package exports, each containing a 10 MiB asset, completed through final JSON response serialization under a constrained heap.
- The v12.1.1 runtime package passed manifest verification. Running the packaged production server with a constrained heap, registration/sanitization and ordinary raw/package export/import worked; both oversized HTTP export routes returned **413** and subsequent health remained ready. This was a local loopback smoke test, not a network-isolated container test.

The live site was not updated or stress-tested during remediation. Deploy the published release through Administration → Update Application or the documented host-managed procedure. No new schema migration is required from v12.1.0. Earlier release assessments below retain their original scope and dates.

# v12.1.0 release validation

This release separates campaign monster entries from immutable shared/private definitions. Unchanged catalogue imports reuse full-content SHA-256/equality matches; content edits permanently fork campaign-private definitions. Favorites/tags and stable entry IDs remain campaign-specific. Token imports reuse identical normalized WebP bytes owned by the importing account, including legacy same-size file lookup and concurrent upload coalescing. No new runtime dependencies or external services were added.

Schema migration 3 `shared-bestiary-definitions` preserves IDs, revisions, tags, prepared/Combat links, edited content and image references. Source-bearing revision-1 entries may share; revised or unknown-provenance records remain private. Campaign copies reuse shared definitions and independently clone private variants. Portable campaign imports remain private. Existing duplicate image handles/files are retained, and shared definitions are collected only after the last campaign entry is removed. The definition/binding/asset separation supports future explicit Bestiary/Player sharing; Player sharing is not enabled by this release.

## Executed v12.1 checks

- Dependency audit gate, formatting, ESLint, TypeScript, all **148 unit/integration tests** and production build passed. No dependency/lockfile changes were needed.
- All **19 browser tests** passed using system Chromium. The extended catalogue flow imports the same monster in two campaigns, checks the shared token URL and unchanged Screenshot Library count, edits one monster and verifies the other remains unchanged, then verifies saved stat blocks/tokens with external requests blocked.
- Regressions cover full-content reuse, permanent private variants after edits/reversion/reimport, metadata isolation, revised source data, scope/immutability constraints, rollback on invalid metadata, authorization, stale revisions, shared/private campaign copy behavior, self-contained exports/private imports, deletion/foreign keys, legacy token lookup beyond 64 same-size candidates, quota-free reuse, differing-account image isolation and concurrent upload coalescing.
- The final runtime package passed manifest verification. Mounted read-only in an existing Node 24 container with networking disabled, fresh registration/admin/auth, campaigns/sessions, tokens, prepared loading, Combat save/undo, export/import, screenshot WebP storage/read, storage checks, backup verification, restore and maintenance passed.
- A separate offline test created accounts, campaigns, token images, edited monsters and prepared links with the packaged **v12.0.0 schema-2 runtime**, stopped it and started v12.1.0 against the same data directory. Login, IDs/revisions, edited variants and prepared links survived migration. A new campaign reused an unchanged definition and the legacy token, leaving one stored screenshot. Editing/deleting the original campaign left the other intact; foreign-key checks passed.

## v12.1 upgrade and limits

Supported v11/v12 storage migrates automatically on startup. Retain the pre-update backup with the previous runtime: schema 3 cannot be opened by older releases. The Debian GUI updater takes its stopped-service backup and retains its existing deployment rollback behavior; Docker/manual deployments must follow the documented backup procedure. The installer/deployment tests simulate OS/package/systemd behavior; no production host was deployed or modified during validation. Same-account token deduplication preserves existing media permissions; no cross-account image grant or global-library browsing endpoint was added. Legacy token matching reads candidates one file at a time; existing duplicate images are not bulk-deleted.

Earlier release assessments below retain their original release scope and schema statements.

# v12.0.2 release validation

Prepared loading now asks whether to preserve active Players/NPCs. Preservation retains their IDs, HP, conditions and resources, removes all active monsters and loads only prepared monsters. Full replacement loads every prepared combatant. Both modes reset round/turn, enforce resulting-roster capacity before expansion and retain revision checks and undo. No schema migration or runtime dependency change is required.

The dependency audit, formatting, ESLint, TypeScript, all **143 unit/integration tests** and production build passed. Regressions cover preserved live state, custom monsters, skipped prepared allies, full replacement, retained-roster capacity before allocation, preview counts, stale revision rejection and undo. All **19 browser tests** passed using system Chromium, including explicit Yes/No selection, preservation of an active NPC’s conditions and their reset on full replacement. Earlier release assessments below retain their original scope.

# v12.0.1 release validation

This patch fixes Combat initiative summaries for independent prepared player copies. A unique roster match by name and type supplies race/class; missing or ambiguous matches still show the correct Player/NPC/Monster type. Combat values remain independent and no schema migration is required.

The dependency audit, formatting, ESLint, TypeScript, all **141 unit/integration tests** and production build passed. New coverage loads a prepared player and checks its race/class summary, removed or ambiguous roster fallback, linked renamed players, and NPC/Monster separation. All **3 targeted browser tests** for prepared encounter loading/drafts and mixed-source combatants passed using system Chromium. The preceding major-release assessment is retained below with its original scope.

# v12.0.0 release validation

v12 refactors the current application while retaining local storage and existing user/admin workflows. Prepared encounter state/persistence is separate from rendering; Combat composes dedicated HP, condition, resource and stat-block components. Memoized ordering/indexed summaries, cached SQL, distinct-reference validation and cheaper transaction growth checks reduce repeated work. The obsolete unused HP helper is removed.

The API rejects unsupported method/path aliases before parent operations and enforces prepared encounter parent-session scope. Origin/cookie selection shares web-origin validation and browser cross-site mutations reject even without Origin. Existing campaign authorization, payload bounds, revisions, sanitization, local media permissions and package admission remain in place. These are request-integrity and CSRF-hardening changes; no new campaign-authorization bypass or high-severity remote exploit was established.

## Executed checks

- Frozen dependency installation and all-dependency audit gate passed. The known development-only upstream braces advisory retains its tracked, behavior-verified local mitigation; raw audit can still report it. No runtime dependencies were added or changed.
- Formatting, ESLint, TypeScript, all **140 unit/integration tests** and the production build passed. After generated-output cleanup, frozen installation and a fresh production build passed again.
- All **19 browser tests** passed using system Chromium, including draft/in-flight-save preservation, prepared numbering/drag-and-drop/persistence/collapsed actions, Combat HP thresholds/conditions/resources/undo, Administration, local/remote catalogue imports, tokens, navigation, HTTPS cookie/prefetch CSP and import-rate behavior. Desktop/mobile Combat and prepared views were visually inspected.
- New regressions verify malformed nested paths cannot mutate parent records, wrong-session prepared mutations reject, cross-site/non-web/malformed origins reject, non-growing transactions omit filesystem metadata queries, and 100 repeated Bestiary references require one validation query while content remains sanitized.
- Runtime packaging and manifest verification passed for **12.0.0**. With the new package mounted read-only into an existing Node 24 runtime container and networking disabled, registration/admin/auth, campaigns/sessions, local tokens, prepared loading, Combat save/undo, export/import, media encoding/read, storage checks, backup verification, restore and maintenance passed.
- A separate offline upgrade test created accounts/campaign/session/prepared data with the packaged **v11.8.1** runtime, stopped it, and started v12 against the same data directory. Administrator login, IDs and content were retained without conversion/re-registration; v12 prepared creation/reordering and malformed-path rejection passed.
- Installer/deployment fixtures cover the v12 fresh-install version, expected health/bootstrap behavior, stable-v12 tag selection excluding prereleases/v13, bounded build work and deployment rollback. OS packages, systemd and remote preparation are simulated in those fixtures.

## Upgrade path

The database remains schema version 2 on the supported v11 baseline. v12 introduces no data migration. Existing v11 automatic-update helpers select only v11 tags; they cannot discover v12 until the host administrator performs the one-time [v12 helper upgrade](upgrading-to-v12.md). The application cannot replace root-owned executables itself. Once updated, routine v12 preparation/deployment remains available through Administration → Update Application. Existing data/settings stay in place; fresh installations use the pinned v12 installer. Offline staged packages and host-managed Docker upgrades remain supported.

## Coverage limits

The managed Codex Security scan could not start because its required preflight reference was unavailable. Security work used source review and focused regressions; this is not a completed managed scan, exhaustive audit or vulnerability-free guarantee. No live-host deployment, production-data mutation or new live penetration assessment was performed.

The checks do not establish a fresh bare Debian 13 installation, actual production TLS/proxy acceptance or deployment-hardware latency/capacity. The offline check uses an existing container image plus newly packaged artifacts, not a fresh source-image build against registry availability. System Chromium differs from Playwright's pinned browser. Efficiency evidence is reduced operation/allocation counts, not a hardware benchmark. See [security notes](security-efficiency-review.md) and [operations](operations.md) for trust boundaries, quotas, known advisory handling and recovery requirements.
