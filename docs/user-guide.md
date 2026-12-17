# User guide

### Campaigns and sharing

- Create, switch between, and delete multiple campaigns.
- Store normalized campaign records in SQLite on the local application server.
- Export and import campaign records as portable JSON, or choose **Export with images** for a self-contained campaign package. Full server backups additionally preserve accounts and undo history.
- Start a campaign from a published adventure with **From adventure** in the sidebar. Pick an adventure from the server's local 5etools copy (search by name or storyline, or paste a 5etools link such as `…/adventure.html#dde`), choose for each chapter whether it becomes a **Session**, goes into the **Campaign notes** or is **skipped**, and create the campaign. Each session chapter becomes one planned session whose notes hold the whole chapter: a list of its sections, then the text with section headings and read-aloud boxes. No story beats are created. A chapter too long for one note continues in a "(part 2)" session. Introductions go into the campaign notes by default, under a short "Running this adventure" guide; credits, appendices and maps are skipped by default. Tick **Also import the adventure's monsters into the Bestiary** to add every creature the included chapters name, with its token, converted as in Bestiary → Import monsters; creatures missing from the local copy are listed afterwards. **Include the adventure's maps in the notes** (on when the server's 5etools copy has the maps) copies each map and its player version into your images, at most 2560 pixels wide, and shows them in the session notes where the chapter shows them; the campaign notes end with every map and the session it belongs to. Maps count towards your image storage; the dialog shows progress while they are copied. Other artwork is not imported. The campaign is an independent copy you can edit freely. Servers installed without the local 5etools copy cannot use this.
- Copy a campaign as a complete independent campaign, including its players and progress.
- Copy a campaign as a reusable template that keeps campaign content, Bestiary records, Stories, Sessions, prepared encounters, and Story–Session links while excluding players and resetting progress.
- Share campaigns with another registered DM Command Table user by username.
- Assign **Editor** access for collaboration or **Viewer** access for read-only use.
- See changes from other devices and browsers right away: when someone else saves, the **Campaign updates available** bar appears within a second or two, and **Reload latest** shows the change. If the live connection drops (for example while the server restarts), the page checks every 8 seconds until it reconnects.
- Manage the campaign name and general campaign notes from a dedicated **Campaign** screen.
- Use **Campaign actions** for access management, copying/templates, imports, exports, archiving and deletion. **Save** remains directly available.
- Continue an active session or prepare the earliest planned session directly from Campaign. Undated sessions follow dated sessions.
- Review a chronological campaign timeline generated automatically from session entries.
- Keep the Campaign screen focused with a 70% Campaign-details and 30% Timeline layout, with Session-note previews limited to 2,000 characters.
- Select a timeline entry to open and focus its corresponding session note.

Campaigns are private by default. Only the owner can share or delete a campaign. Owners and editors can save changes; viewers cannot modify campaign data.

### Printing maps and tokens

Print a map on A4 paper at one grid square per 2.5 cm: click a map (or any image) in the notes and choose **Print map on A4…** (in the editor it appears at the right end of the toolbar). Maps imported with **From adventure** know their grid; for hex-grid, gridless and uploaded maps, set **Square size** or **Squares across** until the amber lines sit on the map's grid and click a grid corner to line them up, then **Save grid** (campaign owners and editors) so it is remembered. The dialog shows how the map splits into sheets, picks the orientation that needs the fewest (you can switch), and can add grid lines to the print. Every sheet is cut on grid lines and labelled like a spreadsheet (A1, B1, … A2) with trim marks and a 5 cm test bar. Print at scale 100% ("Actual size"), not "Fit to page", and check the bar before cutting. Maps imported before v12.12.0 get their grid when the adventure's maps are imported again, or can be set by hand.

Print monster tokens on A4 paper: open a monster in the **Bestiary**, set **Token copies** and choose **Print token**; or tick several monsters in the **Bestiary** and choose **Print tokens (n)**, or choose **Print tokens** on the **Combat** screen to start with one token per monster combatant, or in a session's prepared encounters to print the monsters of all of them (each monster starts at the most it appears in any one encounter, since tokens can be reused). In the dialog set the number of copies of each token. One-square tokens print at 2.4 × 2.4 cm, so they sit inside the 2.5 cm squares of a printed map, with 3 mm of white space between tokens for cutting (70 to a sheet); with **Size by creature size** (on by default) Large creatures print 2 × 2 squares (4.9 cm), Huge 3 × 3 and Gargantuan 4 × 4, using the size at the start of the creature type. **Number the copies** puts 1, 2, 3… on each copy, and **Print cut lines** draws dashed squares to cut along. Monsters without a token image print their name in a circle. Print at scale 100% ("Actual size") and check the 5 cm bar.

### Administration sections

Administration opens **Update application** and provides six tabs. The selected tab is highlighted in gold. On a phone the tab bar scrolls sideways; wider screens show all six tabs in one row. The tabs support keyboard navigation. Switching sections retains unsaved settings/account fields and update progress while Administration remains open.

| Section                | Controls                                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Update application     | Start an application update, follow progress and read retained logs; check and update the local 5etools copy                                 |
| Server settings        | Cookie/session settings, screenshot quotas, retention and database storage metrics                                                           |
| Account administration | Registration, account creation, usernames/display names, administrator roles, password resets and deletion                                   |
| Screenshot library     | Browse, upload and delete local screenshots                                                                                                  |
| Recent errors          | Server errors since the last start, with request id and stack; Clear empties the list                                                        |
| Backups                | List the server's verified backups, create one now, download one as `.tar.gz` and delete old ones, one at a time or several selected at once |

### Local user administration

- The first locally registered account automatically becomes an administrator.
- Administrators can open **Administration** to review all registered accounts.
- With the optional Debian update service installed, administrators can update the application from **Administration**, follow executed steps and view the retained update log. See [GUI update setup](debian-13-lxc.md#updates-from-administration).
- Change usernames and display names, reset passwords, or delete accounts.
- Grant or remove administrator access for other users.
- Manage server-wide cookie security, session lifetime, screenshot upload and storage limits, Combat undo retention, and audit retention from the Web UI.
- Enable or disable self-registration from the Web UI.
- Create additional accounts directly from the Web UI.
- Password resets invalidate all active sessions for the affected account.
- Deleting an account also permanently deletes campaigns owned by that account.

An administrator cannot delete their own account or remove their own administrator access. These safeguards ensure that the server always retains at least one administrator.

### Combat tracker

- Give each encounter its own editable name.
- On smaller screens, switch between Initiative and Details; selecting a combatant or advancing its turn opens Details while retaining edits. Wide screens keep the split view.
- Add ad-hoc players, monsters, or NPCs.
- Use one Add combatants picker for the Campaign roster, Bestiary, and Single-use records. Keep selections across searches and source tabs, filter Players/NPCs, and enter monster quantities before adding.
- Add reusable Players and NPCs from the campaign roster, retaining their type, HP, AC, and notes.
- Add monsters from the campaign bestiary with their linked stat blocks.
- Assign optional numbers to Monsters and NPCs so identically named combatants remain easy to distinguish.
- Track initiative, turn order, rounds, armor class, current and maximum HP, and conditions.
- In the details pane, enter the amount between **−** (Damage) and **+** (Heal); the amount defaults to 1. Use the adjacent undo icon to undo the last HP change.
- Short numeric fields use compact widths. The health percentage beside HP is green at 75% or above, orange above 50% and below 75%, and red at 50% or below (including a zero maximum). Temporary HP is separate from this percentage. The details HP bar is removed; initiative order and overview remain unchanged.
- Status conditions appear below HP controls, followed by the monster’s expanded visual stat block, live resources and encounter notes.
- Keep Save and Next turn visible while scrolling. Reset and clear operations live in Encounter actions and explain their effects before confirmation.
- Highlight combatants at `0 HP` as downed and automatically skip them when advancing to the next turn.
- Reset the round counter without removing combatants.
- Remove all monster combatants while keeping players and NPCs ready for the next encounter.
- Clear the entire encounter to start with an empty combat tracker.
- View race, class, and level information for linked campaign players.

#### Combat keyboard shortcuts

Press **?** on the Combat screen, or the keyboard icon in the turn bar, to see these shortcuts. Single keys work when you are not typing in a field; press **Esc** to leave a field. They also stand aside while a dialog or menu is open, and holding a key down does not repeat **Next turn**.

| Key                            | Action                                                             |
| ------------------------------ | ------------------------------------------------------------------ |
| **N**                          | Next turn                                                          |
| **↓** / **↑** or **J** / **K** | Select the next or previous combatant                              |
| **T**                          | Select whoever's turn it is                                        |
| **D**                          | Go to the HP amount; type a number and press Enter to apply damage |
| **H**                          | Same as D, but Enter applies healing                               |
| **Shift+U**                    | Undo the last HP change                                            |
| **U**                          | Undo the last saved combat change                                  |
| **C**                          | Go to the condition field of the selected combatant                |
| **A**                          | Add combatants                                                     |
| **Ctrl+S** / **⌘S**            | Save, also while typing                                            |
| **?**                          | Show the shortcuts                                                 |

In the HP amount field, Shift+Enter does the opposite of Enter. Members who can only view a campaign get the selection keys and **?**. Reset rounds, Clear monsters, Clear combat and removing a combatant have no shortcut, so a stray key cannot wipe an encounter.

### Players / NPCs

Campaign records have an editable Player or NPC type. Prepared encounters can import editable copies of campaign Players and NPCs. Changes to those copies do not modify the roster. Single-use Players and NPCs remain available in Combat and prepared encounters.

New Players and NPCs start as drafts. Save creates the roster record with all entered fields; cancelling leaves no placeholder behind. Narrow roster rows show race/class/level beneath the name while wider screens retain the full columns.

- Save reusable Player and NPC records per campaign, with green Player and blue NPC type tags.
- Record name, race, class, level, optional HP, optional AC, and notes.
- Open and edit players directly from the searchable list.
- Delete individual players.
- Add saved players to an encounter without entering their information again.

Player and NPC management is available from the dedicated **Players / NPCs** navigation entry.

If HP or AC is not set, the combat tracker uses `10` when that player is added to an encounter.

### Bestiary

- Create monsters manually and assign a name.
- Record type, challenge rating, AC, HP, speed, the six ability scores (as numbers), actions and traits, spellcasting details, and spell slots. The stat block shows XP and proficiency bonus for the challenge rating.
- Open a monster's full stat block and edit every field.
- Open and edit monsters directly from the searchable list.
- Delete individual monsters.
- Choose the import source at the top of the import window: **Local 5etools copy** (default, the 5etools data stored on the server) or **dnd5e.lamagra.link**. If the server has no local copy, or a search finds nothing in it, results come from dnd5e.lamagra.link instead.
- Search by name or source and compare source, CR, type, HP, and AC before importing. Preview and select multiple monsters for import.
- Search the campaign Bestiary with typeahead filtering across monster names, types, CR, sources, abilities, spells, and notes.
- Select and import multiple monsters in one operation.
- Detect an existing monster with the same name and source, then choose whether to replace it or discard that individual import.
- Convert imported records to the DM Command Table format and save a campaign-local copy.

Imported monster data belongs to the current campaign and remains editable after import.

### Campaign planning

- Create dated session preparation and recap notes.
- Assign **Planned**, **Active now**, or **Happened** status to Sessions and Story beats.
- Search Session and Story content with typeahead filtering.
- Search campaign records with result-type filters for Sessions, Stories, Players, NPCs, and Bestiary monsters. Highlight matches and open the exact result directly.
- Lists always use compact spacing while retaining accessible touch targets. The sidebar shows your username beside Sign out; its version link opens the GitHub repository. Use the icon in the header to collapse or expand the desktop menu.
- Start with compact collapsed Sessions and Story beats, expand individual entries as needed, or expand and collapse every entry at once.
- Prepare multiple named encounters inside each session. New encounters expand immediately so you can add combatants.
- Encounters are numbered from 1 within each session, in display order. Deleting or reordering renumbers the list. Collapse encounters and drag their grip handles to reorder them; up/down buttons provide a keyboard and touch alternative. The order saves automatically, preserving other unsaved encounter edits. Concurrent changes reject the reorder instead of partially applying it.
- Save, Delete and Load encounter are available in each encounter header even when collapsed. Loading still opens the existing preview/confirmation; empty encounters cannot be loaded from this control.
- Open Session play view to use notes, linked story details, prepared encounters and searchable Player/NPC references together. Roster HP is a campaign reference; use Combat for live HP.
- Switch between Notes, Encounters, and Linked stories tabs without losing drafts. Save session & encounters saves the whole preparation workspace, including hidden tabs.
- Review collapsed encounters with colour-coded type counts, monster quantities, a combatant preview, and a notes excerpt.
- Add one or more instances of Bestiary monsters to every prepared encounter.
- Assign automatic or custom monster numbers such as **Goblin #1** and **Goblin #2**.
- Prepared encounters start collapsed; expand/collapse each separately or all encounters in a session at once.
- Add NPCs and custom combatants without the Bestiary, then edit names, types, initiative, HP, maximum HP, AC, and rich-text stat blocks and notes.
- Use Edit details on a Bestiary entry to create encounter-specific copies without modifying the Bestiary. Custom details are saved and carried into Combat.
- Players are unique by name (case-insensitive, ignoring surrounding spaces); duplicate Monsters and NPCs are allowed.
- Review a load preview before confirming: current combatants being retained or replaced, incoming records and duplicate Player entries being merged and the 10,000-combatant limit. Cancel leaves Combat unchanged; refresh retrieves its latest revision.
- If active Combat contains Players or NPCs, choose whether to preserve them in the load preview. **Yes** keeps their current HP, conditions and resources, clears all active monsters and loads only the prepared monsters (including custom monsters). Prepared Players/NPCs are skipped. **No** replaces the entire roster with all prepared combatants. Confirm load stays disabled until you choose; Cancel leaves Combat unchanged.
- Without active Players/NPCs, loading replaces the whole roster. Both choices reset to round 1 and rebuild initiative order. The combined roster must fit the 10,000-combatant limit; concurrent saves require refreshing the preview. Combat undo can restore the previous roster.
- Review all sessions chronologically from the Campaign timeline and jump directly to an individual session entry.
- Organize story beats by chapter and status: **Planned**, **Active now**, or **Happened**.
- Link Sessions to Story beats from a compact dropdown, review linked Session dates and statuses, and open a linked Session by selecting its name.
- Paste or upload screenshots into every rich-text notes field, including Campaign, Session, Story, Player, and Monster records.
- Format rich text with headings, read-aloud boxes, lists, bold, italic, underline, and text colors. A read-aloud box is labelled "Read aloud" and set apart with a gold border, for text you read to the players.
- Reuse uploaded screenshots from the local library; images scale automatically to the available browser width.

### Rules lookup

Press **/** on any screen (outside a text field), or choose **Rules lookup** in the sidebar, to open the lookup beside the page. Type part of a name: matching is forgiving ("fbal" finds Fireball, "leomund" finds Leomund's Tiny Hut) and **Enter** opens the best match. **All / Spells / Items / Conditions** narrows the kind; with Spells you can filter by level, school and class, with Items by rarity and type, and filters work without any text too ("every level 3 Wizard spell"). An entry shows its rules text and details; spells, items and conditions named in it are links. **Esc** or the back arrow returns to the previous entry, then closes the lookup.

The edition menu at the top chooses between **2024 rules** (the default), **2014 rules** and **Both editions**. A rule reprinted in the 2024 books appears once, in your edition's printing; a link to the other printing (an older adventure linking the 2014 Fireball) also opens your edition's. Rules that exist in only one book are always shown. Pin entries with the star to list them when the search is empty. The edition and pinned entries are kept in this browser.

Spell names in a monster's spellcasting lines (**At will:**, **1/day each:**, **Level 3 (3 slots):**) open the lookup, in the Bestiary and in Combat. Over a Bestiary entry the lookup takes the keyboard until you close it. In **Combat** it stays open beside the initiative list and the single-key shortcuts keep working outside it. Hover over or focus a condition on a combatant to read its rules, and click it to open them in the lookup.

Campaigns made with **From adventure** link the spells, items and conditions the adventure mentions; they show with a dotted underline. In read-only notes, click one (or Tab to it and press Enter) to open it in the lookup. In a notes editor, a click shows **Look up …** in the editor's toolbar and Ctrl+click (⌘+click on a Mac) opens it directly. In Combat, the condition icon in the initiative list and each entry of the default condition menu show the rules when you hover over them, and the rules of the condition typed in **Condition name** show below the form before you add it.

The lookup reads the server's local 5etools copy (see [Bestiary import sources](operations.md#bestiary-import-sources)). Without one it says there is nothing to look up.

### Live combat tracking

Each combatant has independent temporary HP, concentration, death-save successes/failures and resource counters. **Damage** consumes temporary HP first; **Heal** respects maximum HP and clears death-save counters when HP becomes positive. **Undo HP change** restores both HP and the affected runtime state. Direct HP inputs are manual overrides. Temporary HP is set explicitly and does not stack automatically. Concentration damage prompts display a check DC; roll and clear concentration manually. Death-save counters do not automatically roll, stabilize or kill a creature.

Bestiary creatures capture a stat-block snapshot when added or loaded into Combat. Later Bestiary edits or deletion do not alter that snapshot. Spell-slot counters start from the captured slot totals. **Add legendary actions** creates three uses, configurable afterward, recovering at the start of that creature’s next turn. Add other counters for legendary resistance, abilities or limited-use items; choose manual recovery or own-turn recovery and use/restore individual counters. Duplicate creatures spend resources independently. Round reset does not restore resources. Rest recovery remains manual.

Conditions can tick at the start or end of the affected creature’s own turn, or remain until dismissed. A timed condition expires at its selected boundary unless **Requires save** is enabled; then it flags a saving throw and remains until you resolve it. Choose **Save succeeded: clear** or **Save failed: keep**. A failed persistent save can be prompted again at the next selected boundary. Blank durations remain active. Use **Mark save due** to request an earlier or manual save, and expand **Override timing or duration** for manual adjustments. Skipped creatures do not receive a start-of-turn tick; leaving the active creature’s turn resolves its end-of-turn effects.

Save, turn commands, combat undo, browser draft recovery and campaign exports retain runtime state. Prepared definitions retain fresh creation values; loading creates fresh incoming copies, with an option to preserve active Players/NPCs and their live state. The fresh schema includes all runtime and condition fields from initialization.

### Draft recovery and turn preferences

Unsaved edits in Campaign, Players/NPCs, Bestiary, Stories, Sessions, prepared encounters and Combat are recoverable after refresh in the same browser. Choose Restore draft, Download draft or Discard draft before continuing edits. Drafts retain their original record revisions, so newer server changes require reconciliation. Browser drafts expire after seven days and are removed for the account on explicit sign-out. They are a recovery aid; Save still writes authoritative data to the local server. Browser storage failures display a warning.

Combat’s **At 0 HP** setting can skip everyone (the default), keep Player turns, or keep all turns. The preference is scoped to the account and campaign in this browser and is applied by the server to each turn/reset command. Death saves and other effects remain manually resolved.

## Storage architecture

DM Command Table uses a local-server model with no external database service:

1. Campaign and account actions use the self-hosted application. Import monsters searches the server's local 5etools copy; the browser contacts the fixed remote catalogue only when dnd5e.lamagra.link is chosen or the local copy has no match.
2. The application stores normalized campaign data in server-local SQLite.
3. SQLite runs in WAL mode with foreign-key checks and a five-second busy timeout.
4. The interface detects connectivity loss and never silently overwrites unsaved editor contents.
5. Uploaded screenshots are stored in an `uploads` directory beside the SQLite database.
6. JSON export provides portable campaign data, while server backups preserve uploaded screenshots.

The SQLite database contains local accounts, password hashes, login sessions, campaign ownership, normalized campaign records, and Viewer or Editor memberships. The default location is:

```text
./data/dm-command-table.sqlite
```

Set `DM_COMMAND_TABLE_DB_PATH` to use a different location. The directory is created automatically, and the fresh schema is initialized when the database is opened. Earlier database baselines are rejected without migrating their records.

By default, screenshots are written to an `uploads` directory beside the database. Set `DM_COMMAND_TABLE_UPLOAD_PATH` to override that location.

> A local monster catalogue is an import source, not a campaign database. Imported monsters are copied into the local campaign data.

## Authentication

DM Command Table provides its own server-local account system:

- Register the first administrator with a server-configured bootstrap token.
- Keep later registration disabled by default, or explicitly enable it while onboarding additional users.
- Passwords are salted and hashed with Node.js `scrypt`; plaintext passwords are never stored.
- Login sessions use random server-side tokens. Only a SHA-256 hash of each token is stored in SQLite.
- The browser receives an HttpOnly, `SameSite=Lax` session cookie that expires after 30 days by default (configurable in Administration).
- Signing out deletes the active server-side session.
- New accounts start without campaign records; create a campaign or import a campaign package to begin.
- Authentication, account administration, campaign writes and imports, password changes, and screenshot operations use SQLite-backed rate limits that survive application restarts.
- Campaign imports are schema-validated, size-limited, sanitized, and committed atomically.
- Screenshot storage has per-account and server-wide quotas with atomic allocation.
- Combat undo history and campaign audit events use configurable retention limits.

Accounts and sessions exist only in the configured SQLite database. No external identity provider or account database is contacted.

For a plain-HTTP private network deployment, keep:

```bash
DM_COMMAND_TABLE_SECURE_COOKIES=false
```

The default value, `auto`, marks cookies secure when a trusted proxy reports HTTPS through the first `X-Forwarded-Proto` value, or the browser sends an HTTPS Origin matching Host. This also supports HTTPS terminated before an internal HTTP proxy hop. You can set `DM_COMMAND_TABLE_SECURE_COOKIES=true` to require secure cookies unconditionally. Use `false` only for a trusted plain-HTTP private network.

Production startup requires `DM_COMMAND_TABLE_BOOTSTRAP_TOKEN` before the first account can be created. Generate a random value, enter it in the first-account registration form, and remove or rotate it after setup. The first account becomes administrator and automatically disables public registration. After the administrator exists, use **Administration** to enable or disable self-registration or create additional accounts directly.

Uploaded images are decoded and re-encoded as WebP before storage. Each account has a 100 MiB quota by default; change it with `DM_COMMAND_TABLE_SCREENSHOT_QUOTA_MB`. Users can access their own screenshots and screenshots referenced by campaigns they can access. Administrators retain access to the complete screenshot-management library.

The application sends a Content Security Policy, frame protection, MIME-sniffing protection, a restrictive permissions policy, and a referrer policy. Public deployments must use HTTPS; secure session cookies are enabled in auto mode for trusted forwarded HTTPS or a matching HTTPS browser Origin. Add HSTS at the HTTPS reverse proxy after confirming that the hostname is served exclusively over HTTPS.

## Visual monster stat blocks

Import results offer **View stat block** before selection. Opening a Bestiary monster shows the same local parchment-style block with AC, HP, speed, ability scores/modifiers, traits/actions and spellcasting. Core fields and rich text remain editable through the existing Bestiary controls. Combat displays the independently captured encounter snapshot, so later Bestiary edits do not change a live encounter's block. All views render locally and remain available offline.

New imports retain alignment, armor/HP formula details, saving throws, skills, damage/condition defenses, senses, passive Perception, languages and full spell lists in the existing ability/spell fields. Existing saved records render their available fields immediately; reimport with replacement adds catalogue details that older imports did not retain. Existing combat snapshots keep their captured values. Stat blocks render locally without embedding the catalogue webpage.

Monster token icons appear at the upper right of visual stat blocks. Available tokens are downloaded from the catalogue during import and saved to the existing local image library; Bestiary and captured Combat blocks display these images offline. Reimport older monsters with replacement enabled to add tokens. Missing/unavailable token images do not block monster import. Token previews use temporary browser images. Both Bestiary and Combat stat blocks start expanded; click **Visual stat block** to collapse or expand them.

To delete a Bestiary monster used by a prepared encounter, first remove that monster from every prepared encounter that uses it. The application explains this dependency without showing a save-conflict banner. Bulk deletion is atomic: if one selected monster cannot be deleted, the entire selection remains. Genuine stale revision saves still show the save-conflict warning.

The Bestiary editor has a separate **Token** section for the full monster image. Paste an image there, or edit/clear that field to replace or remove it, then save the monster. **Actions & traits** contains the rules text independently. Existing imported token images move into Token automatically when upgrading; no reimport is needed. Combat continues to display the icon from its captured snapshot.

## Storage limits

Administration displays database/WAL usage, free disk space and the host-configured campaign/record budgets. If a save or import reaches a budget, remove unused content or ask the host administrator to adjust the limit. Existing data remains available. New password hashes are applied automatically at account creation/reset and after a successful login with an older hash; no password reset is required for this upgrade.

## v12 release and upgrades

v12 retains the current sidebar, compact layout, the Administration tabs, local catalogue imports and optional remote catalogue, token images, Combat HP/conditions/stat blocks, and numbered prepared encounters. No new account registration or campaign conversion is needed for supported v11 data. Existing LXC hosts follow the one-time [v12 updater helper installation](upgrading-to-v12.md); subsequent v12 updates use Administration → Update application. Existing host-pinned targets remain host configuration.

### Reusing imported monsters

Importing identical catalogue content into another campaign reuses its stored definition rather than duplicating the complete stat block. Identical tokens already uploaded by your account are reused too. Comparison includes all rules, notes, stats and token content; matching names alone are insufficient. Missing tokens remain optional, and changed source content gets a separate definition.

Editing monster content (including notes or Token) makes that campaign's entry permanently private, without changing other campaigns or its prepared encounter links. Reverting the edit or replacing it from the catalogue keeps it private. Favorites and tags remain local to each campaign and do not create a content variant. Campaign copies retain shared definitions and independently copy private entries. Portable campaign imports are private; existing duplicate screenshots are retained to protect saved content and undo history. This adds storage reuse, not a cross-campaign Bestiary or Player sharing screen.

Campaign JSON and image-package exports use a safe export budget of up to 50 MiB, reduced when V8 heap headroom is limited. Before loading records, SQLite accounts for UTF-8 data, JSON escaping, repeated shared definitions, tags, prepared content and live combat snapshots/resources, plus structural overhead. Oversized content returns HTTP 413 without assembling the complete campaign. Package image reads are bounded by the remaining encoded budget before base64 conversion. The conservative preflight may reject a campaign slightly below 50 MiB; use a full server backup for larger data. Existing export formats and authorization remain unchanged.

## Large Bestiaries

Bestiary lists and combatant pickers load lightweight catalogue summaries; opening a monster fetches its complete stat block and token. Search still includes monster notes. Favoriting and catalogue replacement preserve existing notes and full details. While Combat retrieves the selected monster details, its controls pause briefly to protect in-progress changes.

Oversized full-detail operations return a clear size-budget error. Select fewer monsters or lower prepared quantities and retry. Large exports still use the full-server backup procedure described in operations. No campaign data is truncated automatically.
