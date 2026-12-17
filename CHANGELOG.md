# Changelog

The supported DM Command Table release history starts at v11.

## 12.19.0 — 2026-12-17

- **Delete several backups at once**: in **Administration › Backups** every backup now has a checkbox, with **Select all** above the list. **Delete selected** removes the chosen backups after you confirm, in one go. If one of them has disappeared meanwhile, nothing is deleted and the list reloads.
- **Maintenance**: `semver` moves to 6.3.2 and 7.8.6 for a newly published moderate advisory (GHSA-rfgr-cjwv-66j6), which made the update build's dependency audit fail. It is only used by the build and development tools.
- **Existing servers need no manual step**: update from the Administration page as usual. New `DELETE /api/admin/backups` with `{ "names": [...] }`; no schema, helper or Nginx change.

## 12.18.3 — 2026-12-15

- **Documentation brought up to date**: the README, user guide and the operations, Debian LXC and Docker guides now match the application. The README no longer says that From adventure leaves out maps, lists all six Administration tabs, describes map and token printing, the adventure maps the installer downloads (`--without-adventure-maps`) and the server logs, and uses the current name of the **5etools bestiary, tokens and maps** panel. The user guide has its own section for printing maps and tokens. The operations guide lists `DM_COMMAND_TABLE_5ETOOLS_PATH` and says that From adventure and the Rules lookup only use the local 5etools copy. The Debian guide now says that schema migrations go up to 6, and `.env.example` shows the optional `DM_COMMAND_TABLE_BACKUP_KEEP`, `DM_COMMAND_TABLE_5ETOOLS_PATH` and `LOG_LEVEL`.
- **Existing servers need no manual step**: update from the Administration page as usual. No code, API, schema, helper or Nginx change.

## 12.18.2 — 2026-12-14

- **Security: no more server stalls from huge stat blocks**: a monster or Combat entry whose stat text held a very long **Skills** or **Saving throws** line, or a very long run of digits, made the server spend minutes working out its combat numbers, during which no one could use the application. Combat recalculates those numbers each time it loads, so one such entry could keep stalling the server. They are now worked out in a fraction of a second whatever the text holds; real stat blocks give the same numbers as before.
- **Security: backups are only what they say they are**: a link placed in the backup folder under a backup's name is no longer listed, downloaded or deleted from **Administration › Backups**; only real backup folders are.
- **Logging**: passwords, tokens and cookies are now also redacted when they sit inside nested log details, and a backup started from Administration that fails now shows in **Recent errors**.
- **Faster Backups tab**: while a new backup runs, the tab no longer re-measures every existing backup every two seconds, which could hold up the server on large image libraries.
- **Fix**: a monster's legacy stat text now counts as "only ability scores" only when its brackets hold a signed modifier such as (+2) or (−1), as intended.
- **Existing servers need no manual step**: update from the Administration page as usual. No API, schema, helper or Nginx change.

## 12.18.1 — 2026-12-10

- **Cleaner update log**: the update log no longer shows output from the tests that run during an update. A test's expected "Database storage limit reached" message and the updater tests' made-up `@@STEP fetch … Resolved … to aaaa…` lines looked like errors but were not. The updater reads `@@STEP` lines to show its progress, so those test lines could also briefly mark the test step as done while tests were still running.
- **No more Edge Runtime warnings in the build**: the three Turbopack warnings about `process.on` and `process.version` are gone. The server start-up hooks now live in `instrumentation-node.ts`, which only the Node.js server loads; what they do is unchanged.
- **Existing servers need no manual step**: update from the Administration page as usual. No API, schema, helper or Nginx change.

## 12.18.0 — 2026-12-10

- **Links in notes**: campaigns made with **From adventure** now link the spells, items and conditions the adventure mentions to the **Rules lookup**; they show with a dotted underline. Where notes are read-only, click the name (or Tab to it and press Enter). In a notes editor, clicking a name shows **Look up …** in the editor's toolbar, and Ctrl+click (⌘+click on a Mac) opens it straight away, so you can still click into the text to edit it. Notes imported before this release have no links; create the campaign from the adventure again to get them.
- **Condition rules everywhere in Combat**: the condition icon in the initiative list shows each condition's rules when you hover over it, the default condition menu shows them for each choice, and the rules of the condition typed in **Condition name** show below the form before you add it, with **Read the rules** to open them in the lookup.
- **Maintenance**: the linter's `minimatch` moves from 11.0.9 to 11.0.10 for a newly published low-severity advisory (GHSA-3924-r96c-gp9w), which made the update build's dependency audit fail. It is only used by development tools.
- **Existing servers need no manual step**: update from the Administration page as usual. Notes keep one new attribute, a `data-rule` link on a span, accepted only as `spell|item|condition:name[:SOURCE]`; campaign exports carry it and older releases drop it on import. No API, schema, helper or Nginx change.

## 12.17.0 — 2026-12-04

- **Rules lookup**: press **/** on any screen, or choose **Rules lookup** in the sidebar, to search the spells, magic and mundane items and conditions of the server's local 5etools copy without leaving what you are doing. Search is forgiving ("fbal" finds Fireball), Enter opens the best match, and filters narrow spells by level, school and class and items by rarity and type. Each entry shows its full rules text (casting time, range, components and duration; damage, properties, weight and value), and spells, items and conditions named in that text are links. Pin entries with the star to keep them at the top of the lookup; Esc goes back, then closes.
- **2014 or 2024 rules**: choose the edition at the top of the lookup (2024 by default). Where a rule was reprinted in the 2024 books, the lookup shows the printing for your edition, so there is one Fireball and one Prone, not two; **Both editions** shows every printing. Your choice and your pinned entries are kept in this browser.
- **Links in context**: spell names in a monster's spellcasting ("At will:", "1/day each:", "Level 3 (3 slots):") open the lookup, in the Bestiary and in Combat. In **Combat**, a condition on a combatant shows its rules as a tooltip and opens them on click; Concentrating shows Concentration. The lookup stays open beside the initiative list, and the Combat shortcuts keep working.
- **Existing servers need no manual step**: update from the Administration page as usual. The lookup reads the 5etools copy the Bestiary import already uses (spells, `items.json`, `items-base.json`, `magicvariants.json` and `conditionsdiseases.json`) and refreshes itself when **5etools bestiary and tokens** updates it; nothing is imported or stored in the database. Without a local copy the lookup says so. New read-only routes `/api/reference`, `/api/reference/search`, `/api/reference/entry` and `/api/reference/conditions`; no schema, helper or Nginx change.

## 12.16.0 — 2026-12-04

- **Backups in Administration**: a new **Backups** tab lists the server's backups with their date, size and number of screenshots. **Create backup** makes and verifies a new one on the spot while the application keeps running, **Download** saves a backup to your computer as a `.tar.gz` archive, and **Delete** removes one after you confirm. A new backup, daily or made here, still keeps the newest 14 (`DM_COMMAND_TABLE_BACKUP_KEEP`) and removes older ones.
- **Restoring a download**: extract the archive and pass the folder inside to `restore-local.mjs`, as described in the operations guide.
- **Existing servers need no manual step**: update from the Administration page as usual. New administrator-only routes `/api/admin/backups` and `/api/admin/backups/:name`; no schema, helper or Nginx change.

## 12.15.0 — 2026-12-04

- **Recent errors in Administration**: a new **Recent errors** tab lists the last 200 server errors since the server started, newest first. Open one to see the request, the account, the request id and the stack trace. **Clear** empties the list; the system journal keeps everything.
- **Server logging**: the server now logs every API request (method, path, status, duration, account) and every unexpected error with its stack as one JSON line each, which systemd stores in the journal. Failed sign-ins are logged as warnings. Read them with `journalctl -u dm-command-table`, or only the errors with `journalctl -u dm-command-table -p err`. Passwords, tokens and cookies are never logged.
- **Request ids**: every API response carries an `x-request-id` header, and an unexpected error now returns its request id, so an error a player reports can be found in the log.
- **Existing servers need no manual step**: update from the Administration page as usual. `LOG_LEVEL` (default `info`) is optional; set it to `warn` to skip per-request lines. No schema or helper change; one new admin-only route, `/api/admin/logs`.

## 12.14.1 — 2026-12-04

- **Maintenance (no change for users)**: the type checker moves to TypeScript 7 and the linter to ESLint 10. TypeScript 7 runs `pnpm typecheck` and the update build's type check; tools that still need the classic TypeScript compiler interface (Next.js's build check, typescript-eslint and the API contract test) use TypeScript 6 alongside it. Neither upgrade found new problems in the code.
- **Documentation**: the operations, upgrade and Docker guides now describe schema version 6 instead of 4, the Docker guide's example release moves from 12.11.2 to this one, and the release notes for 12.12.0 to 12.14.0 now say their checks passed on Node 24 in CI, which is the version the app requires.
- **Existing servers need no manual step**: update from the Administration page as usual. No API, schema or helper change; no `install-gui-updater` run or Nginx change is needed.

## 12.14.0 — 2026-12-04

- **Ability scores as numbers**: in the **Bestiary** editor, STR to CHA are now six number fields instead of a text box; the old box stays as **Ability score notes** for anything else. The stat block shows XP and proficiency bonus next to the challenge rating, e.g. "Challenge 3 (700 XP; PB +2)".
- **Structured monster numbers**: every monster now also stores its CR value and XP, proficiency bonus, saving throws, skills, initiative, hit dice, passive Perception and each attack or save action with its to-hit, save DC, damage dice and recharge. They are worked out from the stat block whenever it is saved, and are the groundwork for a dice roller and encounter difficulty.
- **Cleaner 2024 monsters**: 2024-format (XMM) monsters now import with readable actions ("Melee Attack Roll: +14", "Dexterity Saving Throw: DC 21", "Failure:", "Success:", "Trigger:", "Response:") instead of stray letters or `{@…}` tags.
- **Existing servers need no manual step**: update from the Administration page as usual. Schema version 6 converts all existing monsters on start-up; nothing needs re-importing, and shared Bestiary entries keep matching new imports. No new API route; monster records gain `abilityScores` and a read-only `combatStats`.

## 12.13.4 — 2026-12-03

- **Space between printed tokens**: tokens on the A4 token sheets now have 3 mm of white space between them, so they are easier to cut out. Tokens are still 2.4 × 2.4 cm (Large 4.9 cm and so on); a sheet now holds 70 one-square tokens instead of 77. The dashed cut lines sit just outside each token.
- **Existing servers need no manual step**: update from the Administration page as usual. No new API route, no schema change.

## 12.13.3 — 2026-12-03

- **Maintenance (no change for users)**: the map and token print views now share their page measures, sheet layout, 5 cm test bar and print styles, and the Bestiary, Combat and Sessions token prints load their monsters through one helper. Prints look and measure the same as before.
- **Faster**: adjusting a map grid by hand no longer re-plans the print on every redraw, and the grid lines are drawn as a single shape instead of hundreds, so the print window stays responsive on large maps. Token sheets skip sheets that are already full. Reading a map's print grid takes one database query instead of two.
- **Existing servers need no manual step**: update from the Administration page as usual. No new API route, no schema change, no root step.

## 12.13.2 — 2026-12-03

- **Print a token from a Bestiary entry**: open a monster in the **Bestiary**, set **Token copies** and choose **Print token** to print that many copies of its token at 2.4 cm on A4 (larger creatures by size, as in the other token prints). The count can still be changed in the print window. Works for viewers too.
- **Existing servers need no manual step**: update from the Administration page as usual. No new API route, no schema change.

## 12.13.1 — 2026-12-03

- **Print tokens for a whole session**: on the **Sessions** screen, open a session's encounters and choose **Print tokens** to print the monsters of all its prepared encounters in one go. Each monster starts at the most it appears in any single encounter, because tokens can be reused from one fight to the next (4 goblins in one fight and 3 in another gives 4 goblin tokens); change the counts as needed. Customised monsters are matched back to their Bestiary entry by name, so they keep their token. Players are left out.
- **Existing servers need no manual step**: update from the Administration page as usual. No new API route, no schema change.

## 12.13.0 — 2026-12-03

- **Monster token printing on A4**: tick monsters in the **Bestiary** and choose **Print tokens**, or use **Print tokens** on the **Combat** screen to get one token per monster in the encounter. Set how many copies of each you need (− / + or type a number) and print: one-square tokens are 2.4 × 2.4 cm so they fit inside a 2.5 cm square of a printed map, 77 to an A4 sheet. By default Large, Huge and Gargantuan creatures print at 2 × 2, 3 × 3 and 4 × 4 squares (4.9, 7.4 and 9.9 cm), read from the creature type; untick **Size by creature size** to print every token at 2.4 cm. Options add copy numbers (1, 2, 3…) and dashed cut lines; monsters without a token image print their name in a circle. Each sheet has a 5 cm test bar: print at 100% ("Actual size").
- **Existing servers need no manual step**: update from the Administration page as usual. No new API route, no schema change; the update helpers and the Nginx site are unchanged. Bestiary checkboxes can now be ticked by viewers too, for printing; deleting still needs edit rights.

## 12.12.0 — 2026-12-03

- **Map printing on A4**: click a map in the notes and choose **Print map on A4…** to print it at one grid square per 2.5 cm, split along the grid over as many A4 sheets as it needs. Each sheet is labelled (A1, B1, … A2), has trim marks on the outer grid lines and a 5 cm test bar; the dialog shows the split, picks portrait or landscape by the fewest sheets, and can add grid lines to the print. Print at 100% ("Actual size").
- Maps imported with **From adventure** keep the square grid the 5etools data gives, so they print at the right scale straight away. For hex-grid, gridless and uploaded maps, set the grid in the print dialog with live grid lines over the map; campaign owners and editors can save it for everyone. Maps imported earlier get their grid when the adventure's maps are imported again.
- **Existing servers need no manual step**: update from the Administration page as usual. Schema version 5 adds one column to the images table on start-up. One new API route (`/api/screenshots/:id/grid`); the update helpers and the Nginx site are unchanged, so no `install-gui-updater` run is needed. Campaign export packages do not carry map grids yet.

## 12.11.4 — 2026-12-03

- **Maintenance (no change for users)**: the last four items of the codebase review. A new test reads every API address the interface calls and checks that the server has a route for it with the same method, and that every server route has a caller, so a renamed or removed route can no longer break a screen unnoticed. The Combat and Sessions screens are split into smaller parts (turn bar, initiative list, confirmation dialog, session card, templates dialog) with their state rules in plain modules covered by 14 new unit tests; keyboard shortcuts, instant updates and all screen behaviour are unchanged. Deleting a session template that fails now shows an error message instead of failing silently.
- CI runs the checks and the browser tests in parallel, installs the browser while the application builds, caches it between runs and cancels superseded pull-request runs.
- Minor dependency updates: React 19.3.1, Radix UI 1.8.1, lucide-react 1.81.0, Tailwind CSS 4.3.5, tailwind-merge 3.7.1, sanitize-html 2.18.2, zod 4.6.7, Prettier 3.10.1 and Playwright 1.65.1.
- **Existing servers need no manual step**: update from the Administration page as usual. API routes, schema version 4, the update helpers and the Nginx site are unchanged; no `install-gui-updater` run is needed.

## 12.11.3 — 2026-12-03

- **Maintenance (no change for users)**: the tooling is aligned on Node 24. TypeScript now checks against the Node 24 type definitions (`@types/node` 24.19, matching the lowest supported Node 24.19.0) instead of Node 22's. Development, CI and the Docker images use Node 24.22.3, the latest Node 24 security release. The GitHub workflows use `actions/checkout` v6.1.0 and `actions/setup-node` v6.5.0, which run on Node 24 instead of the deprecated Node 20 action runtime. Tests and the browser test server run TypeScript without `--experimental-strip-types`, because Node 24 strips types by default.
- **Existing Debian servers need no manual step**: the supported range stays Node 24.19.0 to 24.x, so GUI updates keep working on the Node 24 already installed, and no `install-gui-updater` run or Nginx change is needed. The GUI updater does not update Node itself; to pick up Node security fixes, run `apt-get update && apt-get install --only-upgrade nodejs` and `systemctl restart dm-command-table` as root when convenient. API routes, schema version 4 and the update helpers are unchanged.

## 12.11.2 — 2026-12-02

- **Maintenance (no change for users)**: the maintenance scripts and the Debian update helpers (`scripts/`, `deploy/debian-13/*.mjs`) are now type-checked by `pnpm typecheck`, which `pnpm verify` runs. The 182 type errors this found are fixed with type annotations only, so the update helpers behave exactly as before and **no `install-gui-updater` run is needed**.
- Tests create their databases, accounts and campaign members through shared helpers (`tests/helpers/database.ts`) instead of hand-written SQL, so a new column on the users table no longer breaks dozens of tests.
- The 5etools monster conversion, catalogue parsing, token addresses and the notes policy moved from `features/` to `domain/`, because the server uses them too. A lint rule now keeps the server, the shared `domain/` code and the interface from importing each other the wrong way. API routes, schema version 4 and the Nginx site are unchanged.

## 12.11.1 — 2026-12-02

- **Security**: a database error while checking for campaign changes (for example a busy database) could end the server process, because the check runs on a timer. It is now retried at the next check, and a change is only marked as sent once every watcher has been handled.
- **Security**: only this site's own pages can open a live update connection. Pages on another site or a sibling subdomain, which still receive the session cookie, could open connections in a visitor's name and use up their 12 connection slots.
- **Security**: a live update connection that stops reading (a stalled proxy or a half-open network connection) is closed once 64 events are waiting, instead of the server queueing events for it until it disconnects.
- **Security**: files from the local 5etools copy (adventure and bestiary data and monster tokens) are size-checked and read through the same open file, so a file replaced or grown between the check and the read can no longer bypass the size limit, and a pipe in place of a file is refused without blocking.
- Simpler code: account stream limits use a counter instead of scanning every open connection, the stream is set up only after its slot is granted, the 5etools readers share one bounded reader, and request-method and colour checks are shared. API routes, schema version 4 and the update helpers are unchanged; no `install-gui-updater` run or Nginx change is needed.

## 12.11.0 — 2026-12-02

- **Instant updates from other devices**: when someone saves a change to a campaign you have open, the **Campaign updates available** bar appears within a second or two instead of after up to 8 seconds. Each open tab keeps one live connection (`GET /api/events`, Server-Sent Events) and no longer checks the server every 8 seconds. If that connection drops, the page goes back to checking every 8 seconds and reconnects by itself. The connection needs a signed-in account with access to the campaign, and closes within 20 seconds of signing out or losing access. Hidden tabs close their connection. The included Nginx site needs no change; schema version 4 and the update helpers are unchanged, and no `install-gui-updater` run is needed.

## 12.10.0 — 2026-12-02

- **Combat keyboard shortcuts**: **N** next turn, **↓**/**↑** (or **J**/**K**) to select combatants, **T** to jump to the current turn, **D**/**H** to type damage or healing and apply it with Enter, **Shift+U** to undo an HP change, **U** to undo the last saved change, **C** for conditions, **A** to add combatants and **Ctrl/⌘+S** to save. Press **?** or the keyboard icon in the turn bar for the list. Single keys are ignored while typing in a field or while a dialog is open; destructive encounter actions have no shortcut. Button tooltips name their key. API routes, schema version 4 and the update helpers are unchanged.

## 12.9.2 — 2026-12-01

- **Security**: after a 5etools update, the update service no longer follows a symbolic link when it makes the `data`, `bestiary` or `adventure` folder readable for the application. Before, a link in a checkout (committed upstream or made by a non-root owner of the checkout) could make a root-owned folder such as `/etc` readable for everyone. `chmod` now runs as the checkout's owner. The fix is in the update service: run `bash /opt/dm-command-table/current/deploy/debian-13/install-gui-updater` once as root after updating.
- **Security**: adventure maps are decoded inside the server-wide image decode limit (two at a time), so parallel map imports can no longer exhaust the server's memory. Map and token imports wait for a free slot instead of failing with "Image processing is busy" while someone uploads an image.
- Maps are shrunk and encoded once instead of twice (faster, and slightly sharper), and opening an adventure checks whether its maps exist without reading them. The update service also makes the adventure files in `data/` readable, not only the bestiary. API routes and schema version 4 are unchanged.

## 12.9.1 — 2026-12-01

- **Consistent page headers**: Campaign, Story, Sessions, Players / NPCs, Bestiary, Search, Account and Administration share one header with a small gold label, a serif title and a description, with the search and buttons beside or below it.
- Dialog titles and card headings use the serif title font, as does the encounter name in **Combat**.
- Disabled buttons are clearly dimmed, and **Delete** buttons are red.
- Administration tabs read **Update application**, **Server settings**, **Account administration** and **Screenshot library**, and scroll sideways on a phone. The account fields have labels. The menu reads **Players / NPCs**, and the Bestiary has a skull icon.
- Story and Sessions show save state only on rows that are open or have unsaved changes.
- An empty Story, Sessions, Players / NPCs or Bestiary list says so and offers a button to add the first one; a search with no results says "No … match this search."
- The **DM Command Table** wordmark stays on one line, the next session buttons have space between them, and the checkboxes in the From adventure dialog keep the same size. API routes, schema version 4 and the update helpers are unchanged; no `install-gui-updater` run is needed.

## 12.9.0 — 2026-12-01

- Notes have **headings** and **read-aloud boxes**. The notes toolbar has two new buttons: **Heading** for a bold subheading, and **Read-aloud box**, which sets text apart in a tinted box with a gold border and a small "Read aloud" label, for text you read to the players. Press a button again to turn the block back into normal text.
- **From adventure** uses them: section headings are larger, in the serif title font and gold; read-aloud text is in a read-aloud box instead of behind a blue label; and each map has a small caption underneath instead of a green label. "Running this adventure", "In this chapter" and "Maps" are headings too. Campaigns created earlier keep their coloured text.
- Search and the campaign timeline keep headings, read-aloud boxes and captions on their own lines.
- The minimatch development dependency is updated to 11.0.9 for GHSA-c859-jr93-m5j4 and GHSA-hqmv-qgp3-jx75. The notes policy now also allows `h2`, `h3`, `blockquote`, `figure` and `figcaption` without attributes; API routes, schema version 4 and the update helpers are unchanged, and no `install-gui-updater` run is needed.

## 12.8.4 — 2026-12-01

- **Session play view**: the title and description no longer get squeezed into a narrow column. When the search and buttons don't fit beside the title, they move to their own row. Sessions uses the same two-row header.
- **Campaign timeline**: session previews keep their line breaks, so imported chapters read "In this chapter / Area 1: Entrance" instead of running words together, and entities such as `&amp;` show as text.
- Notifications appear at the top centre instead of the bottom right, where they covered the Save buttons of sessions and the Edit monster dialog.
- The minimatch development dependency is updated to 11.0.7 for GHSA-cf2h-pxjq-68xw. API routes, schema version 4 and the update helpers are unchanged; no `install-gui-updater` run is needed.

## 12.8.3 — 2026-12-01

- The app now has one dark theme with one gold accent, whatever your device's light or dark setting. Before, primary buttons such as **Prepare next session**, **Save session & encounters** and **Save settings** were pale gold on devices in light mode and light grey on devices in dark mode, next to brighter gold buttons such as **Save** and **+ Session**. Outline buttons, inputs and dropdowns also changed style with the device setting. Every primary button, the active sidebar item and the active Administration tab now use the same gold.
- On **Players / NPCs**, the **NPC** button is now an outline button, so **Player** is the one primary action, as on Bestiary and Sessions. API routes, schema version 4 and the update helpers are unchanged; no `install-gui-updater` run is needed.

## 12.8.2 — 2026-12-01

- Fixes **Download adventure maps** and **Update bestiary and tokens** refusing with "has local changes to tracked files". The 5etools checkouts are mirrors of GitHub, so the update helper now restores tracked files that differ from the installed commit before it continues, and logs the first few it restored. The usual cause is an earlier 5etools job that was interrupted while Git was writing files (a timeout, restart or full disk), which leaves some token files empty or partly written. Permission-only changes, such as a `chmod -R a+rX`, are ignored.
- The fix is in the root update helper: after updating to 12.8.2, run `bash /opt/dm-command-table/current/deploy/debian-13/install-gui-updater` once as root (also needed to enable the map download). Application code, API routes and schema version 4 are unchanged.

## 12.8.1 — 2026-12-01

- Fixes updating to 12.8.0 on servers with a small `/tmp`: the update's test run failed in the installer simulation with "Not enough free disk space … at least 8192 MiB needed", because that test checked the real free space of `/tmp`. The simulation now uses a simulated disk, and a new test covers the low-space refusal. A failed 12.8.0 update left the previous version running; update again from Administration.
- When the fresh installer lacks space for the adventure maps, its message now suggests `--without-adventure-maps`. The installer still needs 8 GiB free on the disk holding `/opt` for the maps. Application code, API routes, schema version 4 and the update helpers are unchanged from 12.8.0.

## 12.8.0 — 2026-12-01

- **From adventure** can include the adventure's maps. With **Include the adventure's maps in the notes** (on by default when the server has them), each map and its player version appear in the session notes where the chapter shows them, and the campaign notes end with a **Maps** list of every DM map and its session. Maps are copied into your images, shrunk to at most 2560 pixels, and stored once per account, so campaign exports keep them and importing the adventure again reuses them. Curse of Strahd's 81 maps take about 76 MiB of your image storage (default quota 100 MB); Lost Mine of Phandelver about 17 MiB. Other artwork is still left out. The dialog copies the maps in small batches with progress, so no request runs long.
- The local 5etools image checkout can hold the adventure maps (the `adventure` folder of 5etools-img: about 2.5 GB to download, about 5 GiB on disk). New installs get them by default; `install-dm-command-table --without-adventure-maps` skips them. Existing servers add them with **Administration → Update application → Download adventure maps**, which needs one `bash /opt/dm-command-table/current/deploy/debian-13/install-gui-updater` run as root after updating, and at least 7 GiB free. Later 5etools updates keep the maps current like the tokens.
- New route `POST /api/adventures/:id/maps` (up to 6 map paths per request); `POST /api/adventures/:id/campaign` accepts `maps` (path → stored image URL); `GET /api/adventures/:id` lists each chapter's `maps` and reports `mapsAvailable`. The update broker accepts a fixed `catalogue-maps` action. The database schema (version 4) is unchanged.

## 12.7.0 — 2026-12-01

- **From adventure** has a new option, **Also import the adventure's monsters into the Bestiary**. It adds every creature the included chapters name to the new campaign's Bestiary, from the local 5etools copy, with its token. Monsters are converted exactly as in **Bestiary → Import monsters**, identical stat blocks are shared between campaigns and identical tokens are stored once per account. Creatures that are not in the local copy are listed when the import finishes. Curse of Strahd adds 181 monsters and about 5 MiB of tokens in roughly 9 seconds.
- `POST /api/adventures/:id/campaign` accepts `monsters: true` and returns `monsters: { imported, missing, withoutToken }`; `GET /api/adventures/:id` lists each chapter's `creatures`. The database schema (version 4) and the update helpers are unchanged.

## 12.6.1 — 2026-12-01

- **From adventure** now puts each chapter's full text in its session's notes instead of creating story beats. The notes start with a list of the chapter's sections, followed by the text with coloured section headings, underlined subsections and read-aloud boxes in their own colour. A chapter too long for one note continues in a "(part 2)" session. Run-in labels such as "Character Hook." are bold.
- API routes, data formats, the database schema (version 4) and the update helpers are unchanged; no `install-gui-updater` run is needed. Campaigns already created with 12.6.0 are not changed.

## 12.6.0 — 2026-12-01

- **From adventure** in the sidebar creates a new campaign from a published adventure in the local 5etools copy (`data/adventures.json` and `data/adventure/`). Each chapter becomes a planned session, a campaign-notes section or nothing; a session chapter's sections become Planned story beats linked to that session. 5etools tags are turned into plain text, read-aloud boxes are marked and maps are noted but not included. The campaign is an independent copy created through the normal campaign import. The website is never contacted; without a local copy the feature explains how to add one.
- New API routes: `GET /api/adventures`, `GET /api/adventures/:id` and `POST /api/adventures/:id/campaign`. The database schema (version 4), portable formats and the update helpers are unchanged; no `install-gui-updater` run is needed.
- The development dependency `cross-spawn` (used by ESLint) is pinned to 7.1.2 for GHSA-ghv9-86vm-4v8m, which made the dependency audit fail.

## 12.5.3 — 2026-11-30

- The Debian 13 LXC installer now sets up the local 5etools copy that **Bestiary → Import monsters** searches: a shallow clone of 5etools-src in `/opt/5etools-src` and a sparse, shallow clone of the 5etools monster tokens in `/opt/5etools-img`, linked as `img/`. Both are root-owned and readable by the application, and **Administration → Update application → 5etools bestiary and tokens** can update them straight away. An existing `/opt/5etools-src` or `/opt/5etools-img` is kept. `--without-5etools` skips this step (about 1.7 GiB of disk); Import monsters then uses dnd5e.lamagra.link.
- The installer's options can now be given in any order.
- The recommended LXC disk size is now 16 GiB to make room for the 5etools copy.
- Application code, API routes, data formats, the database schema (version 4) and the update helpers are unchanged; existing installations need no `install-gui-updater` run.

## 12.5.2 — 2026-11-29

- Fix the **Unsaved … draft available** banner and the "You have unsaved changes" prompt appearing when nothing was edited. Clicking into saved notes that contain a line break or colour and clicking away counted as an edit, because the server stores the HTML slightly differently from how the browser writes it (`<br />` versus `<br>`). Notes editors now compare both in the same form, so only real edits count. This affects Campaign notes, Players/NPCs, Sessions, Story, prepared encounters and Combat.
- A background update check that overlapped your own save no longer shows **Campaign updates available**.
- API routes, data formats, the database schema (version 4) and the update helpers are unchanged; no `install-gui-updater` run is needed.

## 12.5.1 — 2026-11-28

- Refactor without changing behaviour: Players/NPCs, Sessions and Story share one save and delete path for revision checks, audit events, search entries and image references, and image-reference queries reuse cached SQL statements.
- Bestiary → Import monsters: the local 5etools copy and dnd5e.lamagra.link use the same matching rules, and searches of the local copy are faster because the server no longer rescans whole bestiary files for each result.
- Move Combat turn order and picker additions into a tested module, remove unused interface code and update docs/architecture.md.
- API routes, data formats, the database schema (version 4) and the update helpers are unchanged; no `install-gui-updater` run is needed.

## 12.5.0 — 2026-11-28

- **Administration → Update Application** has a new **5etools bestiary and tokens** panel. **Check for updates** compares the server's 5etools data folder and token folder with GitHub without downloading anything; **Update bestiary and tokens** pulls the new commits. The application keeps running and uses the new data from the next search.
- The token folder is updated when `img/` is its own Git checkout, such as a sparse clone of 5etools-img linked as `img`. Plain token files, missing folders, local changes and low disk space (under 1 GiB free) are reported in the panel and nothing is changed. Shallow clones stay shallow and the previous version's objects are removed after each update. See docs/debian-13-lxc.md.
- The work runs in the root update broker; Git runs as the owner of each checkout with hooks disabled, and the browser can only choose check or update. Run `bash /opt/dm-command-table/current/deploy/debian-13/install-gui-updater` once as root after updating to 12.5.0 to install the new helper.
- The local bestiary index now also refreshes when individual bestiary files change without `index.json` changing.
- New API route: `GET`/`POST /api/admin/catalogue-updates`.

## 12.4.0 — 2026-11-28

- Bestiary → Import monsters can search a copy of the 5etools data stored on the server. Clone `https://github.com/5etools-mirror-3/5etools-src` to `/opt/5etools-src` (or set `DM_COMMAND_TABLE_5ETOOLS_PATH`); the server reads `data/bestiary/*.json` read-only and rebuilds its index when the data changes, so `git pull` needs no restart. Docker installs mount the folder read-only (see docs/docker.md).
- A new **Import source** switch at the top of the window chooses **Local 5etools copy** (default) or **dnd5e.lamagra.link**. When the local copy is missing, or a search has no local match, the search falls back to dnd5e.lamagra.link.
- Monsters that 5etools defines as a copy of another monster with changes (about a quarter of the bestiary) are resolved on the server, so they import with a full stat block.
- Tokens for local monsters are read from the copy's `img/` folder when it exists, otherwise downloaded from dnd5e.lamagra.link.
- Remove the option to import a local JSON file from the browser.
- New read-only API routes: `GET /api/bestiary-catalogue`, `/api/bestiary-catalogue/search` and `/api/bestiary-catalogue/image`.

## 12.3.3 — 2026-11-28

- Remove the 5e.tools fallback added in 12.3.2. 5e.tools answers data requests with a Cloudflare bot check, so the fallback could not work. Bestiary → Import monsters searches dnd5e.lamagra.link only, and the Content-Security-Policy no longer allows `https://5e.tools`. The import code, tests and docs are the same as in 12.3.1. Local JSON imports are unchanged.

## 12.3.2 — 2026-11-27

- Bestiary → Import monsters now falls back to 5e.tools. Searches still go to dnd5e.lamagra.link first; when it has no match, or it cannot be reached (network error, timeout or error status), the same search runs against `https://5e.tools`. If dnd5e.lamagra.link is down when the window opens, the status line shows "Catalogue connected via 5e.tools" and searching works as usual.
- 5e.tools data is read from the same catalogue paths and checked with the same format and size limits. Its index is only downloaded when it is first needed, and monster tokens are downloaded from the site the monster was found on.
- The browser now needs HTTPS access to `https://5e.tools` for the fallback; the Content-Security-Policy allows it. Reverse proxies that override the CSP must add it to `connect-src`. Local JSON imports are unchanged and still work offline.

## 12.3.1 — 2026-11-27

- Fix Administration → Update application running out of disk space. The updater now downloads only the selected release commit instead of the full Git history, removes its temporary build folder when a build fails (the output stays in the update log), removes build folders left by earlier failed runs, and keeps three releases (the new one, the previous one for rollback and one older) instead of every release.
- Check free disk space before an update starts: about 2 GiB for the source build, the release size before staging and the database plus images before the pre-update backup. When space is short the update stops with a message naming the folder and the space needed, before the application is stopped.
- Keep the newest 14 automatic backups and remove older ones after each new verified backup. Set `DM_COMMAND_TABLE_BACKUP_KEEP` to change the number, or `0` to keep every backup. Only folders created by the backup script are removed.
- Prune the build account's pnpm package cache to the packages the new release uses, and remove the build checkout at the end of a fresh installation.
- The updater helpers are installed separately from the application, so run `bash /opt/dm-command-table/current/deploy/debian-13/install-gui-updater` once as root after updating to 12.3.1 to start using them. The backup retention takes effect with the update itself. See "Disk space" in docs/operations.md for commands to free space by hand.

## 12.3.0 — 2026-11-27

- Speed up saving and deleting records: schema migration 4 adds a lookup table for search entries, so each save replaces its own search entry instead of scanning the whole search index. The migration removes duplicate search entries and keeps search results the same.
- The migration runs automatically on first start, including when the release is installed through Administration → Update application. The updater takes the pre-update backup with the previous release; if the new release fails its health check, the updater restores that schema-3 backup and switches back. Older releases cannot open a schema-4 database.
- Route all campaign API requests through one route table that checks the campaign ID and read/edit/owner permission in one place, and share login, admin and rate-limit handling across the API routes. URLs, request and response formats, status codes and permissions are unchanged; a 940-case route matrix test locks them in.
- Add updater tests that upgrade a schema-3 database through the GUI update path and roll back to the schema-3 backup after a failed health check.

## 12.1.6 — 2026-11-27

- Enforce build-step deadlines in the automatic updater with a Node supervisor that runs each command in its own process group and kills the whole group at the deadline, when the command exits or when the updater is stopped. The updater no longer depends on `/usr/bin/timeout`, whose uutils coreutils variant on newer Ubuntu releases kills only the direct child and left descendant processes running.
- Keep a Bestiary import search typed while a local catalogue file is still being read; the upload now resets the search before reading the file instead of after it.

## 12.1.5 — 2026-11-18

- Release the backup database write lock after the complete SQLite/media copy, before hashing and verification; reuse a bounded checksum buffer instead of allocating one per file.
- Clean up partial backup directories even when opening the source database fails, and preserve original/cleanup errors when rollback is incomplete.
- Preserve split UTF-8 in updater responses, enforce a total five-second IPC deadline and settle incomplete connections without changing the fixed socket protocol.
- Reduce maintenance query preparation and reference-set allocations, preserve existing quarantine files on name collisions, and refuse missing database paths without creating empty storage.
- Detect foreign-key corruption in the storage checker. Retain the existing interface, workflows, data formats and deployment configuration; see the operability refactor notes for validation.
- Upgrade Next.js and its matching lint configuration to 16.4.6 for the two cache-isolation advisories. Locally disable unbounded pattern repeats in both development-only picomatch copies; the audit gate verifies every reported installed copy and retains blocking for other findings and registry failures.

## 12.1.4 — 2026-11-10

- Reuse plain-text search projections for unchanged Player/NPC, Session and Story records, avoiding repeated rich-text conversion while typing or changing filters. Weak-key caching permits unused records to be collected and immutable edits refresh their text.
- Load Story records and ordered Session links in one SQLite query instead of issuing a link query per record; aggregate links without intermediate JavaScript relationship objects.
- Sanitize Player, Session and Story text once per save and reuse it for persistence and screenshot references. Memoize read-only rich-text sanitization until its content changes.
- Preserve existing behavior, storage schema, production dependencies, permissions, resource limits and deployment/update configuration. See the resource-optimization notes for measurements and validation.
- Upgrade modern development minimatch to 11.0.1, clearing the dependency-audit blocker without adding an advisory exception or changing the audit policy.

## 12.1.3 — 2026-10-28

- Upgrade Next.js and its lint configuration to 16.4.1 and Zod to 4.6.6, resolving the current dependency audit findings without disabling the audit gate.
- Reject structurally excessive JSON and fail validation without accumulating attacker-controlled error lists. Check campaign authorization before expensive body parsing and cap public validation diagnostics.
- Load Bestiary summaries in bounded pages and fetch full details for editing, imports and combat snapshots. Guard full repository reads and prepared snapshot expansion before allocation, including repeated shared monster definitions.
- Preserve stat blocks, tokens, notes, favorites and in-flight edits during detail loading. Existing schema-3 storage requires no migration; local storage and GUI updates remain supported.

## 12.1.2 — 2026-10-21

- Upgrade sanitize-html from 2.18.0 to 2.18.1 to resolve newly published GHSA-c9rx-x947-fp3h (discarded-iframe fallback recursion/stack exhaustion).
- Add regressions for 2,000 and 20,000 nested iframe tags while retaining normal rich-text rendering, the restrictive sanitizer policy and all earlier security fixes.
- Keep the dependency audit enabled so GUI update preparation can pass with the patched lockfile. No schema migration or updater-helper changes are required.

## 12.1.1 — 2026-10-21

- Upgrade sanitize-html to 2.18.0 to resolve GHSA-x3q4-9hxx-gx8m, GHSA-374f-7chj-9948 and GHSA-cv27-6wvh-8x7j while retaining the restrictive rich-text policy.
- Reject oversized plain JSON and package exports before loading campaign content, using SQLite accounting for UTF-8, JSON escaping, shared definitions, nested preparation/combat data and structural overhead.
- Adapt export budgets to available V8 heap headroom on memory-constrained hosts, and bound image reads/base64 conversion by the remaining package budget. Oversized exports return 413; full server backups remain available.
- Add constrained-heap, encoding, snapshot/runtime, asset-size and sanitizer advisory regressions. Retain supported export/import formats, authorization, local storage and schema version 3.

## 12.1.0 — 2026-10-15

- Reuse exact unchanged catalogue monster definitions across campaign-specific entries; keep tags, favorites, revisions and encounter links local to each campaign.
- Fork edited monster content into a permanently campaign-private immutable definition. Shared campaign copies reuse their definitions; private copies and portable imports remain independent.
- Reuse identical imported token WebP bytes already owned by the importing account, including lazy hashing of existing images and concurrent-upload coalescing, without increasing storage quota.
- Apply schema migration 3 while preserving campaign monster IDs, revisions, references and edited data. Retain existing duplicate images and protect assets still referenced by another campaign or Combat undo.
- Document the sharing foundation, account-scoped media permissions and backup requirements for downgrading after migration. No new dependencies or external runtime services are required.

## 12.0.2 — 2026-10-15

- Ask whether to preserve active Players and NPCs when loading a prepared encounter. Yes retains their live HP, conditions and resources while replacing all monsters with prepared monsters; No replaces everyone with all prepared combatants.
- Show retained/replaced counts in the load preview, require an explicit choice when allies are active, and enforce the combined combatant limit before allocation. Revision conflict protection and Combat undo remain available.

## 12.0.1 — 2026-10-15

- Correct prepared player descriptions in Combat initiative order: show race, class and Player from an unambiguous same-name player roster entry, while retaining independent combat copies.
- Always display Player for player combatants even if their original roster entry was removed or renamed; keep NPC and Monster labels distinct.

## 12.0.0 — 2026-10-15

- Split prepared encounter state/persistence from rendering, and Combat HP and condition editors into focused modules while preserving all current user/admin workflows.
- Memoize encounter ordering and Bestiary lookups, bound summary name work, cache quota/reorder statements, validate repeated Bestiary references once, and avoid filesystem statistics for non-growing transactions.
- Normalize prepared rich text once at persistence and use the normalized values for local image references; remove the unused legacy HP helper.
- Reject malformed API path/method aliases before parent mutations, enforce prepared encounter parent-session scope, and share validated origin/Host checks with cross-site browser request hardening.
- Publish a v12 installer and stable-v12 update selector with complete upgrade guidance. Existing v11 hosts need one root helper upgrade before GUI updates can discover v12.
- Retain schema version 2 and supported v11 local data, credentials, optional catalogue imports, tokens, prepared numbering/reordering, Combat state/undo and Administration. No new runtime dependencies or data migration are required.

## 11.9.0 — 2026-10-15

- Automatically expand new prepared encounters and keep Save, Delete and Load encounter actions in each card header, including when collapsed.
- Number prepared encounters from 1 within each session and display them in number order.
- Reorder collapsed encounters using drag handles or up/down controls; save order atomically with revision checks while preserving other draft content.
- Retain load previews, combat roster replacement, draft recovery and existing permissions. No schema migration is required.

## 11.8.5 — 2026-10-15

- Move Combat status conditions above the visual stat block while preserving the compact HP controls and all other layout behavior.

## 11.8.4 — 2026-10-15

- Condense right-pane Combat numeric fields and place the expanded visual stat block directly below HP controls, leaving initiative order and overview unchanged.
- Replace the details HP bar with a percentage badge: green at 75% or above, orange above 50% and below 75%, red at 50% or below.
- Put the damage/healing amount between minus/plus controls (default 1), preserving temporary HP, healing limits and HP undo.

## 11.8.3 — 2026-10-15

- Make sidebar version text link to the GitHub repository in expanded and collapsed menus.
- Use compact list spacing throughout the application and remove the density selector.
- Put username and Sign out on one line, remove the duplicate @username, and move the icon-only collapse control into the sidebar header.
- Preserve collapse preference, keyboard labels, mobile navigation and draft-aware sign out.

## 11.8.2 — 2026-10-15

- Match Administration tabs to the application theme: dark tab bar, yellow active tab with black text, and gray inactive labels with readable hover/focus states.

## 11.8.1 — 2026-10-15

- Divide Administration into Update Application, Server Settings, Account Administration and Screenshot Library tabs.
- Preserve unsaved fields and update monitoring when switching sections, with keyboard navigation and a two-column mobile tab layout.
- Keep all current administration controls and document the new navigation.

## 11.8.0 — 2026-10-15

- Canonicalize API routes once before rate and package-work admission; reject ambiguous import/export aliases.
- Set secure HTTPS browser cookies across an internal HTTP proxy hop while retaining HTTP LAN operation. Apply nonce CSP to prefetch responses.
- Update vulnerable development dependencies and locally patch excessive braces nesting with a verified, narrowly scoped audit exception.
- Strengthen new password hashes, upgrade legacy credentials after successful login, and retain bounded password work and reset-race protection.
- Add configurable database growth and account budgets plus administrator storage metrics.
- Bound build stages and updater service resources; include the root updater installer in verified runtime packages. Existing hosts need one root installer run to apply OS-level caps.
- Preserve existing user/admin workflows and offline local runtime; no database migration or new runtime dependency is required.

## 11.7.0 — 2026-10-14

- Split encounter persistence into prepared, combat command and combat storage modules behind the existing facade; share indexing/audit/revision helpers across content, Bestiary and encounters.
- Scope failed revision lookups to the requested campaign so errors do not expose other campaigns’ record metadata.
- Batch Bestiary tags in one campaign query and sanitize monster rich text once at the persistence boundary, including ability-score media references.
- Share authenticated local image URL rules across browser/server sanitizers and token handling.
- Centralize fixed-origin catalogue fetches and bounded stream reading; cancel rejected bodies, reject credential URLs, keep transient token failures retryable, and bound token caching by both entry count and 16 MiB of stored image bytes.
- Preserve offline local runtime, current user/admin functionality, catalogue imports, token sections, preparation replacement, captured combat state/undo and GUI updates. No new dependencies or schema migration are required.

## 11.6.0 — 2026-10-14

- Give monster token images a separate saved `token` field and Bestiary Token section, keeping Actions & traits free of imported token images.
- Automatically move existing marked Bestiary tokens into the new field during schema migration 2. Preserve captured Combat images, local media permissions/references and campaign packages.
- Store newly imported tokens separately and retain token images when editing actions or saving snapshots. Update schema/API/user documentation and add regressions.

## 11.5.2 — 2026-10-14

- Show the actual deletion error for monsters used by prepared encounters, including how to remove the dependency. Reserve the workspace save-conflict banner for genuine revision conflicts.
- Verify unlinked monster deletion, atomic rollback when a selected monster is referenced, and client classification of conflict responses. No database migration is required.

## 11.5.1 — 2026-10-14

- Import available catalogue monster tokens into authenticated local image storage and show them in the upper right of visual stat blocks, including captured Combat snapshots.
- Make Combat stat blocks collapsible; both Bestiary and Combat start expanded. Preserve existing media permissions, reference tracking, campaign packages and offline display.
- Preview token images without uploading them; unavailable images do not prevent monster imports. Reimport older monsters to add their tokens.

## 11.5.0 — 2026-10-14

- Add a shared local visual monster stat block with a parchment layout, core stats and ability-score modifiers in import previews, Bestiary details and Combat snapshots.
- Preserve catalogue saves, skills, damage/condition defenses, senses, languages, alignment, armor/HP details and complete spell lists during import.
- Keep stat blocks editable through existing Bestiary fields, available offline and captured independently in combat snapshots. Existing records use their saved fields; reimport adds newly preserved catalogue details.
- Add conversion/display/persistence regressions and update catalogue, Bestiary and Combat documentation. No database migration is required.

## 11.4.0 — 2026-10-13

- Refactor browser requests into focused API clients with shared transport/errors; split Player, Session and Story persistence into composed repositories with shared transactional helpers.
- Share storage resolution between the server and packaged operational commands, and use one runtime inventory/link validation implementation.
- Remove obsolete password upgrading, ineffective registration-mode configuration and pre-v11 changelog history. Keep the v11 database/password baseline and current user/admin functionality.
- Standardize Node 24 and pinned pnpm; verify formatting across current source/configuration/docs, exclude generated output and provide a safe clean-build command.
- Reorganize documentation around the current v11 application, installer/GUI updates, catalogue, preparation and combat behavior.

## 11.3.2 — 2026-10-13

- Fix global pnpm installation under the installer's private file mask: use public shared-tool permissions, repair prior private pnpm files and verify execution as the unprivileged build account.
- Apply the same permission/access repair to the GUI updater installer without changing private token/data permissions.
- Add guarded `--resume` for pre-deployment installation failures, retaining existing build checkouts and matching accounts while refusing existing data, executable releases or configuration.
- Cover shared-tool masks and successful guarded resumption in installer regressions; document recovery from the reported dependency-installation error.

## 11.3.1 — 2026-10-13

- Replace the entire current combat roster when loading a prepared encounter, including existing Players/NPCs; loading an empty encounter clears Combat.
- Keep one Player per trimmed, case-insensitive name using the last prepared entry. Preserve duplicate Monsters and NPCs and reject duplicate Player names on direct combat saves.
- Update the load preview and capacity checks to match replacement semantics. Retain revision checks, fresh combat resources and Undo recovery; add regression coverage and update documentation.

## 11.3.0 — 2026-10-13

- Add a standalone fresh Debian 13 LXC installer that provisions signed OS prerequisites, Node 24, pinned pnpm, separate build/runtime accounts, locked dependencies, verified application runtime, Nginx and scheduled backups.
- Enable the automatic GUI updater during installation, check application/proxy health and updater access as the runtime account, and print the initial administrator setup token only after successful verification.
- Protect the token in root-only configuration, refuse existing or partial installations, serialize installers, and preserve files for diagnosis on failure.
- Add installer, readiness and administrator-token regressions and document the complete bare-LXC quick start. Existing v11 data remains compatible; existing installations use Admin updates rather than the fresh installer.

## 11.2.1 — 2026-10-13

- Automatically connect to the remote Bestiary when opening Import monsters; remove the Connect button and show a small connecting/connected/unavailable status.
- Accept valid 5etools null ability sections and choice creature types, preventing a single record from blocking searches throughout its source file.
- Retain local-file imports when the catalogue is unavailable, validate malformed input, and update catalogue usage/privacy documentation. Existing v11 data remains compatible.

## 11.2.0 — 2026-10-13

- Restore automatic Admin updates: fetch the latest stable v11 release, install frozen dependencies, verify/test/build, run Chromium regressions, package, verify, back up and deploy with expected-version health and rollback.
- Use a separate unprivileged build account and fresh checkout without application storage/settings/bootstrap variables; preserve the active application on preparation failures.
- Add a one-time installer to upgrade the root-owned staged-only broker/updater and provision system prerequisites. Routine application updates need no manual build/staging; retain explicit staged mode for offline hosts.
- Show complete update progress and retain bounded logs/reconnection. Add build/deployment regression checks and update installation, architecture, operations and API documentation. Existing v11 data remains compatible.

## 11.1.0 — 2026-10-13

- Restore explicit optional remote catalogue connection, name/source search, monster previews, multi-selection and import from dnd5e.lamagra.link alongside offline local JSON imports.
- Validate catalogue source/file indexes and monster payloads, cache decoded files and cancel outdated requests; omit cookies and referrers when contacting the fixed catalogue host.
- Keep imported monsters as editable local campaign copies, including existing duplicate replacement/discard behavior. Retain the v11 data baseline and local administrator update workflow.
- Update catalogue usage, architecture, privacy, API and deployment documentation.

## 11.0.2 — 2026-10-13

- Prevent informational notifications from intercepting clicks on underlying Save controls. Retain actionable notification buttons and add an explicit dismiss button.
- Exercise saving with a notification positioned over the Save button, without forced clicks or waiting for expiry, and verify manual dismissal.
- Keep the v11 database baseline and existing data compatible.

## 11.0.1 — 2026-10-13

- Support `DM_COMMAND_TABLE_TEST_CHROMIUM_PATH` for running the unchanged browser regression suite with a local Chromium executable; retain Playwright's pinned browser by default.
- Complete the bare Debian 13 LXC installation guide and use signed Debian Chromium packages by default to avoid blocked Chrome-for-Testing downloads.
- This patch keeps the v11 database baseline and application functionality; existing v11 installations retain their data. Earlier major versions still require separate fresh storage.

## 11.0.0 — 2026-10-13

- Refactor campaign resource routing into focused content, Bestiary, combat and search handlers, retaining transactional saves and authorization boundaries.
- Consolidate live combat resources, snapshots and condition timing directly into a fresh SQLite baseline. Reject earlier database formats without migrating them; new installations require separate fresh storage.
- Replace external catalogue connections with validated local-file catalogue search, previews, multi-selection and duplicate replacement. Limit browser connections to the application origin and disable telemetry in development/build entry points.
- Retain administrator update controls, progress, logs, backups and rollback using a root-approved, host-staged standalone runtime. Verify package inventories, checksums and contained dependency links; remove Git fetches and package installation from the updater.
- Add a runtime-only Docker build path using a prepared package and cached Node base image without package-manager or build-step network access.
- Keep bundled libraries and all account, admin, campaign, planning, combat, media and backup workflows. Update current architecture, API, deployment, operations and assessment documentation.
