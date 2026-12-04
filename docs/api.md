# Local API reference

This is the current route surface, derived from the route adapters and focused handlers under `server/api/`. It describes the supported v12 application. JSON requests use `Content-Type: application/json` and the local session cookie. Mutating requests with an Origin must match the browser-facing Host. Authenticated JSON responses are private and uncached.

Records use UUID IDs. Revisioned updates submit the last received `revision`; a stale revision returns a conflict. Read the current state and reconcile the draft before resubmitting. Input shapes and limits are defined in `server/http/schemas.ts` and `domain/`; the browser client is in `features/shared/api/`.

## Campaigns and content

`C` below means `/api/campaigns/:campaignId`.

| Method             | Route                                              | Purpose                                                              |
| ------------------ | -------------------------------------------------- | -------------------------------------------------------------------- |
| GET, POST          | `/api/campaigns`                                   | List accessible campaigns (`archived=true` optional) or create       |
| POST               | `/api/campaigns/import`                            | Import portable campaign JSON or an image-inclusive campaign package |
| GET                | `/api/adventures`                                  | Adventures in the local 5etools copy: `{ available, adventures }`    |
| GET                | `/api/adventures/:id`                              | One adventure's chapters with default roles and section names        |
| POST               | `/api/adventures/:id/maps`                         | Copy up to 6 of the adventure's maps into the caller's images        |
| POST               | `/api/adventures/:id/campaign`                     | New campaign from an adventure (`name`, `chapters[{index, role}]`)   |
| GET, PATCH, DELETE | `C`                                                | Read, revisioned update or owner delete                              |
| POST               | `C/copy`                                           | Copy with `mode: "campaign"` or `"template"`                         |
| GET                | `C/export`                                         | Portable campaign JSON; image references only                        |
| GET                | `C/package`                                        | Self-contained campaign package with image assets                    |
| GET, POST          | `C/members`                                        | List sharing or grant/update access by username and role             |
| DELETE             | `C/members/:userId`                                | Revoke sharing                                                       |
| POST               | `C/members/transfer`                               | Transfer ownership to `userId`                                       |
| GET, POST          | `C/players`, `C/monsters`, `C/sessions`, `C/story` | List or create records; players include Player/NPC kind              |
| PATCH, DELETE      | Above routes plus `/:recordId`                     | Revisioned update or delete                                          |
| POST               | `C/players/bulk-delete`, `C/monsters/bulk-delete`  | Atomic deletion of selected `ids`                                    |
| POST               | `C/sessions/:sessionId/save`                       | Transactional session and prepared-encounter save                    |
| GET, POST          | `C/sessions/:sessionId/encounters`                 | List or create prepared encounters                                   |
| PATCH, DELETE      | `C/sessions/:sessionId/encounters/:encounterId`    | Revisioned update or delete                                          |
| GET                | `C/search?q=...&type=...`                          | Local search; type is all/session/story/player/npc/monster           |
| GET, POST          | `/api/templates`                                   | List or save personal templates                                      |
| DELETE             | `/api/templates/:templateId`                       | Delete a personal template                                           |

Adventure routes read `data/adventures.json` and `data/adventure/adventure-<id>.json` from the local 5etools copy only; without a copy the list reports `available: false` and the other routes return 404. Each chapter's `role` is `session` (one planned session whose notes hold the whole chapter; very long chapters continue in "(part 2)" sessions; no story beats are created), `notes` (appended to the campaign notes) or `skip`; omitted chapters keep their default. With `monsters: true`, every creature the non-skipped chapters name (`{@creature}`, default source MM, falling back to XMM) is added to the new campaign's Bestiary as a catalogue import with its local token (deduplicated per account; a token that cannot be stored is skipped), and the response includes `monsters: { imported, missing, withoutToken }`. `GET /api/adventures/:id` lists each chapter's `creatures` as `name|SOURCE` keys and `maps` as local image paths (`imageType` `map` or `mapPlayer`), and reports `mapsAvailable` when the local `img/adventure` folder holds them. `POST /api/adventures/:id/maps` with `paths` (1–6 of that adventure's map paths) shrinks each map to at most 2560 pixels, stores it as an image of the caller (identical maps are reused per account) and returns `{ images: { path: url }, stored, missing, failed, error }`; quota errors leave the remaining maps out. Pass the collected `images` as `maps` to `POST /api/adventures/:id/campaign` to show them in the session notes where the chapter shows them, with a closing map list in the campaign notes; paths that are not maps of that adventure are ignored and images the caller cannot open are dropped when the notes are saved. The campaign is built as portable campaign JSON and created through the same transaction as `/api/campaigns/import`, owned by the caller, with no link back to 5etools.

Owners control sharing, ownership transfer and campaign deletion. Editors can change campaign content; viewers can read. Templates and administration support are not additional cloud services.

## Live campaign updates

`GET /api/events?campaign=<id>` opens a [Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html) stream for one campaign. It requires a signed-in account (401) with read access to the campaign (403); an id that is not a UUID returns 400. A missing campaign returns 404, and more than 12 open streams for one account or 1,000 on the server return 429. The stream starts with `retry: 5000` and an `event: revision` whose data is `{"revision":n}`, the campaign's current revision; it sends another `revision` event each time that revision changes and a `: ping` comment every 20 seconds. Only the revision number is sent; clients fetch the data through the normal endpoints. The server re-checks the session and campaign access before each revision event and with each ping, and ends the stream with `event: revoked` when either is gone. Responses carry `Cache-Control: no-cache, no-store, no-transform` and `X-Accel-Buffering: no` so proxies pass events through unbuffered.

## Combat

| Method   | Route                    | Purpose                                                                      |
| -------- | ------------------------ | ---------------------------------------------------------------------------- |
| GET, PUT | `C/combat`               | Read or revisioned save of active Combat                                     |
| POST     | `C/combat/command`       | Submit combat draft and next-turn/reset-rounds/remove-monsters/clear command |
| POST     | `C/combat/load-prepared` | Load prepared draft into active Combat using expected combat revision        |
| POST     | `C/combat/undo`          | Undo against current `revision`                                              |

Prepared encounters are nested under Sessions; there is no top-level `C/encounters` CRUD route. Combat commands include submitted drafts so actions retain current edits. The optional `zeroHpPolicy` accepts `skip-all` (default), `include-players`, or `include-all`; it controls eligibility for next-turn and reset-rounds. Invalid values return 400, and stale combat revisions return 409.

## Identity, administration and media

`GET /api/admin/updates` requires a current administrator session and returns `{ available, target?, job }`. An unavailable local broker returns `{ available: false, job: null }`. `POST /api/admin/updates` accepts only `{ "action": "start" }`, checks origin and current administrator rights, records the request in the local audit history and limits starts to six attempts per administrator/source per hour. A reachable broker returns 202 with the current job; an unavailable broker returns 503. Duplicate starts attach to the running job. Browser-supplied targets or commands are rejected with 400. Status and logs use private, uncached responses. The broker's root-configured target (latest stable v12 by default) and latest job are defined in `domain/updates.ts`; it runs independently of application restarts. See [Debian GUI setup](debian-13-lxc.md#updates-from-administration).

Every API response carries an `x-request-id` header that matches the `requestId` in the server log. An unexpected server error returns `{ error, requestId }` with status 500.

`GET /api/admin/backups` requires a current administrator session and returns `{ backups, directory, keep, creating, last }` (`BackupState` in `domain/backups.ts`): the backups `backup-local.mjs` made in `DM_COMMAND_TABLE_BACKUP_PATH`, newest first, with `name`, `createdAt`, `sizeBytes` and `screenshotCount`. Restored copies and folders placed there by hand are not listed. `POST /api/admin/backups` accepts only `{ "action": "create" }`, checks origin and administrator rights, runs `scripts/backup-local.mjs` in a separate process (which also prunes to `DM_COMMAND_TABLE_BACKUP_KEEP`), returns 202 at once with `creating: true`; poll the GET until `creating` is false and read the outcome from `last` (`running`, `succeeded` with `name`, or `failed` with `error`). A second request while one runs joins the same backup, and 10 creations per administrator/source per hour are allowed. `GET /api/admin/backups/:name` streams that backup folder as a `.tar.gz` archive (one top-level folder named after the backup, ready for `restore-local.mjs`), and `DELETE /api/admin/backups/:name` removes it (60 per hour) and returns the new list. Any name that is not a listed backup returns 404. Backup requests, downloads and deletions are recorded in the audit history.

`GET /api/admin/catalogue-updates` requires a current administrator session and returns `{ available, supported, job }` for the local 5etools bestiary data and token checkouts. `supported` is false when the installed broker predates 5etools updates. `job` (defined as `CatalogueJob` in `domain/updates.ts`) holds the latest check or update, its log and, in `checked`, each checkout's last known state. `POST /api/admin/catalogue-updates` accepts only `{ "action": "check" }` or `{ "action": "update" }`, checks origin and administrator rights, records the request in the audit history and allows 30 requests per administrator/source per hour. A reachable broker returns 202; an unavailable or older broker returns 503. Paths, remotes and branches are never taken from the browser; other fields are rejected with 400. See [Updating the 5etools copy from Administration](debian-13-lxc.md#updating-the-5etools-copy-from-administration).

| Method                   | Route                       | Purpose                                                                                                                                                             |
| ------------------------ | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET                      | `/api/auth`                 | Current user and registration/setup state                                                                                                                           |
| POST                     | `/api/auth`                 | `action: login/register/logout`; production first registration requires bootstrapToken                                                                              |
| PATCH                    | `/api/account`              | Rename account or change password with currentPassword/newPassword                                                                                                  |
| GET, POST, PATCH, DELETE | `/api/admin`                | Administrator-only accounts, registration and server settings; DELETE uses query `id`                                                                               |
| GET, POST                | `/api/admin/backups`        | Administrator-only backup list; POST `{ action: "create" }` creates and verifies one                                                                                |
| GET, DELETE              | `/api/admin/backups/:name`  | Download a backup as `.tar.gz`, or delete it                                                                                                                        |
| GET, DELETE              | `/api/admin/logs`           | Administrator-only recent server errors `{ errors, startedAt }` kept in memory since start (newest first, at most 200); DELETE clears them                          |
| GET, POST                | `/api/screenshots`          | List accessible images or multipart upload                                                                                                                          |
| GET, DELETE              | `/api/screenshots/:id`      | Read or authorized deletion of a local image                                                                                                                        |
| GET, PUT                 | `/api/screenshots/:id/grid` | Map print grid `{ grid: { size, offsetX, offsetY } \| null, canEdit }` in image pixels; PUT `{ grid }` by the uploader, an administrator or a campaign owner/editor |
| GET                      | `/api/health`               | Public readiness and version                                                                                                                                        |

Typical errors are 400 for invalid input, 401 for missing/invalid authentication, 403 for forbidden operations or origin mismatch, 404 for missing resources, 409 for conflicting state, 413 for size/storage budgets and 429 for rate limits. Exact status and error text depend on the route. Do not expose cookies, passwords or bootstrap tokens in logs or exports.

Combatants accept optional `runtime` and `snapshot` fields. Runtime contains nonnegative `temporaryHitPoints`, nullable `concentration`, `deathSaves` (integer successes/failures from 0 through 3), and up to 100 resources (`id`, `name`, `maximum`, `remaining`, `reset`). Resource counts are integers from 0 through 10,000 with remaining no greater than maximum; reset is `manual` or `start-turn`. A Bestiary-linked combatant captures its stat block and slot resources when first saved without a supplied snapshot/runtime. Prepared loads create fresh snapshots and resources per instance.

Conditions support `timing` (`start-turn`, `end-turn`, `manual`), `requiresSave` and `saveDue`. New timed conditions default to start-turn; indefinite conditions use manual timing. Turn commands decrement the outgoing end-turn and incoming start-turn conditions; save-gated expiry sets `saveDue` instead of removing the condition. Clients manually resolve saves and death saves. Own-turn resources reset only for the incoming eligible combatant, including round wrap. Reset-rounds changes round/turn without consuming conditions or restoring resources.

## Security and capacity behavior

Authentication user objects never contain password hashes or credential evidence. A login or password change racing a reset returns a failure rather than issuing a session from obsolete credentials. Administrator rights are rechecked at the account mutation boundary. Password work and campaign package import/export return 503 with a retry message when their process-local capacity is full; retry the operation after a short delay.

Screenshot GET responses stream bytes and use `Cache-Control: private, no-cache`, `Vary: Cookie`, and an ETag. `If-None-Match` can return 304 only after current user/campaign access is checked. Unauthenticated requests remain 401 and inaccessible/missing images remain 404.

Package imports require a valid current portable campaign and exactly its referenced image assets; missing, duplicate or unused assets reject before decoding. Imports remain transactional with staging cleanup; the 50 MiB package limit remains. Package concurrency is bounded before request-body reading. This changes rejection of malformed packages, not the supported export format.

## Offline imports and updates

The server's local 5etools copy (`DM_COMMAND_TABLE_5ETOOLS_PATH`, default `/opt/5etools-src`) is exposed read-only to any signed-in account: `GET bestiary-catalogue` returns `{ available, monsters }`, `GET bestiary-catalogue/search?q=` returns `{ available, monster }` with up to 50 raw 5etools records whose name or source contains `q` (at least two characters), and `GET bestiary-catalogue/image?path=` returns an image below the copy's `img/` folder (400 for invalid paths, 404 when absent). Results are validated in the browser; selected monsters use the normal local `C/monsters` mutation endpoints. The server never fetches remote catalogue data. Optional catalogue search fetches JSON from `https://dnd5e.lamagra.link` directly in the browser when the import window opens, without credentials or referrers. Selected records still use the same local monster endpoints. The automatic updater uses the fixed project Git repository and resolves the root-configured target to an exact commit; default `latest` chooses the newest stable v12 tag. Its unprivileged build helper installs frozen dependencies, verifies/builds/tests and packages before root deployment. Manual host staging remains an optional offline mode. The update API retains administrator authorization, audit entries, throttling and polling, and cannot upload or choose executable code. First installation initializes the v11 database baseline.

Prepared encounter loading accepts `preservePlayersAndNpcs` (boolean, default `false`) alongside `prepared` and `revision`. When `true`, active Players/NPCs retain their IDs, HP, conditions and runtime state; active monsters are removed and only prepared monsters (Bestiary and custom) are loaded. Prepared Players/NPCs are skipped. When `false`, the entire current roster is replaced, including Players and NPCs. Both modes reset round/turn and enforce the 10,000-combatant limit on the resulting roster before expansion. Player names are unique after trimming and case-insensitive comparison; the last prepared entry wins. Monster/NPC duplicates remain separate. An empty prepared encounter clears combat in replacement mode and retains only active Players/NPCs in preservation mode. Direct combat saves reject repeated Player names atomically; normal revision checks and Undo remain available.

## Visual monster stat blocks

Import results offer **View stat block** before selection. Opening a Bestiary monster shows the same local parchment-style block with AC, HP, speed, ability scores/modifiers, traits/actions and spellcasting. Core fields and rich text remain editable through the existing Bestiary controls. Combat displays the independently captured encounter snapshot, so later Bestiary edits do not change a live encounter's block. All views render locally and remain available offline.

New imports retain alignment, armor/HP formula details, saving throws, skills, damage/condition defenses, senses, passive Perception, languages and full spell lists in the existing ability/spell fields. Existing saved records render their available fields immediately; reimport with replacement adds catalogue details that older imports did not retain. Existing combat snapshots keep their captured values. Stat blocks render locally without embedding the catalogue webpage.

Monster tokens use a separate optional `token` rich-text field on monsters and Combat snapshots (empty by default). The Bestiary editor displays the full image in **Token**, while the stat-block renderer displays it at the upper right. Tokens use authenticated `/api/screenshots` local media and the existing access/reference/quota policies. Schema migration 2 moves existing leading marked token images out of monster `abilities` into `token`; older captured Combat snapshots remain readable.

The v11.7 refactor preserves request paths, response shapes, revision/conflict codes and campaign permissions. Bestiary rich text is normalized once by the repository, including direct internal callers; the route validates the input schema. Local-only image rules and bounded catalogue downloads use shared helpers.

A record ID outside the campaign specified in the request returns `not_found` on failed content/prepared-encounter updates; revision metadata is only returned for records within that campaign.

## Admission and storage limits

Import/export route aliases receive the same rate and concurrency limits as canonical paths. Malformed encodings and extra import/package segments return 400. Storage or account budget violations return 413 with a public explanation; blocked mutations roll back. Administrator state includes storage usage and configured host limits. See [operations](operations.md) for budget configuration.

## Prepared encounter ordering

`POST C/sessions/:sessionId/encounters/reorder` accepts `{ "order": [{ "id": "...", "revision": 1 }] }` (at most 500 entries). Supply every current encounter in that session exactly once. Editors/owners can reorder; viewers cannot. Within one transaction the server checks session membership and expected revisions, assigns zero-based `sortOrder` values, increments encounter revisions and returns `{ encounters }` in the new order. Missing/duplicate/foreign entries or stale revisions reject the entire operation. Only order/revision/timestamps change; notes and combatants are preserved. The UI presents positions as consecutive numbers starting at 1 and retains unsaved content when incorporating the response.

## v12 path and origin contract

Only documented path/method combinations are dispatched. Unknown nested paths, extra path components and unsupported method combinations return 404 without falling back to parent operations. Canonical percent-decoding and package/rate admission still run first. Prepared encounter PATCH/DELETE must name its actual session within the requested campaign; a wrong parent returns 404 without mutation.

Mutating adapters reject `Sec-Fetch-Site: cross-site`, including requests without Origin. An Origin, when supplied, must be an HTTP/HTTPS origin with the matching browser-facing Host; credential-bearing, path-bearing and non-web origins reject. Local clients without browser fetch metadata/Origin remain supported. Existing authentication, authorization, payload limits and revisions still apply.

## Imported Bestiary reuse

`POST C/monsters` and revision-checked `PATCH C/monsters/:id` accept optional `catalogueImport: boolean` (default `false`). Catalogue clients set it to `true`; the server sanitizes and canonicalizes the full payload, then reuses exact shared content. Clients cannot attach definition IDs or browse other campaigns' variants. Content PATCH without import intent forks shared data; once private, an entry stays private even with import intent. Favorite/tag-only changes retain its definition. IDs in API responses remain campaign-specific and response/export shapes are unchanged.

Screenshot multipart POST accepts optional `deduplicateToken=true` (exactly once). It reuses a non-staging image owned by the authenticated account only after comparing server-normalized WebP hashes. Reuse retains the existing screenshot ID and adds no stored bytes/quota usage; authorization, upload size/decoder bounds and request rate limits still apply. General uploads and campaign package staging do not enable this mode. Token filenames and remote URLs are never treated as proof of matching image content.

Campaign JSON and image-package exports use a safe export budget of up to 50 MiB, reduced when V8 heap headroom is limited. Before loading records, SQLite accounts for UTF-8 data, JSON escaping, repeated shared definitions, tags, prepared content and live combat snapshots/resources, plus structural overhead. Oversized content returns HTTP 413 without assembling the complete campaign. Package image reads are bounded by the remaining encoded budget before base64 conversion. The conservative preflight may reject a campaign slightly below 50 MiB; use a full server backup for larger data. Existing export formats and authorization remain unchanged.

## Bounded validation and Bestiary reads

Ordinary JSON requests allow at most 10 MiB; campaign imports/packages allow 50 MiB. Pre-parse structural limits, heap-aware request byte budgets and fail-fast schema validation reject excessive nesting/collections before detailed validation. Campaign permissions are checked before body parsing. Invalid input returns 400; structural/read-budget excess returns 413 with a bounded public message.

Use `GET C/monsters?view=summary` for lightweight records: `{ monsters: MonsterSummary[], next: UUID | null }`. Pages contain at most 100 items in UUID order. Pass `after=<next>` for the next page and optional `q=<search>` for name/type/CR/source/plain-text-notes matching. Summary records omit `stats`, `token`, `abilities`, `spells`, `notes`, `abilityScores` and `combatStats`. Full records carry `abilityScores` (`{str,dex,con,int,wis,cha}` or null, writable) and `combatStats` (derived by the server from the stat block: challenge/XP, proficiency bonus, saves, skills, initiative, hit dice, passive Perception and attack/save/damage actions; ignored on writes). Fetch `GET C/monsters/:monsterId` for `{ monster: Monster }` before a full revisioned update; never synthesize missing rich-text fields from a summary. Detail lookup requires access to the campaign named in the URL.

The original full `GET C/monsters` remains bounded by the repository's pre-allocation byte budget and can return 413 for large collections; clients should use summary pages and individual details. Selected detail reads, copying and prepared snapshot expansion retain allocation limits even where definitions are shared. A failed transaction does not retain partially copied campaign data.
