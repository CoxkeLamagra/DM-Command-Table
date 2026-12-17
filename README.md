# DM Command Table

DM Command Table is a self-hosted web application for Dungeon Masters. It keeps everything you need to prepare and run a tabletop RPG campaign in one place: campaign notes, story arcs, session plans, your players and NPCs, a monster bestiary, prepared encounters and a live combat tracker. It is built around D&D 5e, and can import monsters from 5etools data.

You run it on your own server, typically a small Debian LXC container on your home network, and use it from any browser. Your accounts and campaign data stay on that server; nothing is stored in the cloud.

Current release: **12.19.0**. See the [Changelog](CHANGELOG.md).

## What you can do with it

The application is organised into sections in the sidebar.

| Section            | What it is for                                                                                                                                                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Campaign**       | Campaign name and general notes, a timeline built from your sessions, and a shortcut to continue the active session or prepare the next planned one. Campaign actions cover sharing, copying, templates, import/export, archiving and deletion.                                                           |
| **Story**          | Story beats grouped by chapter, each marked Planned, Active now or Happened, and linked to the sessions where they play out.                                                                                                                                                                              |
| **Sessions**       | Dated preparation and recap notes for each session, plus any number of prepared encounters. The session play view puts notes, linked story beats, prepared encounters and the Player/NPC roster side by side at the table.                                                                                |
| **Players / NPCs** | Reusable Player and NPC records with race, class, level, HP, AC and notes, ready to add to encounters without retyping.                                                                                                                                                                                   |
| **Bestiary**       | The campaign's monsters, each with a visual stat block (AC, HP, speed, ability scores, traits, actions, spellcasting, XP and proficiency bonus) and token image. Create monsters by hand or import them from 5etools data, edit every field, and print their tokens on A4.                                |
| **Combat**         | The live encounter tracker: initiative and turn order, rounds, HP with damage/heal/undo, temporary HP, conditions with timed expiry and saving-throw prompts, concentration, death saves, legendary actions, spell slots and other resource counters. Load a prepared encounter or add combatants ad hoc. |
| **Search**         | Full-text search across sessions, stories, players, NPCs and monsters, with highlighted matches that open the exact record.                                                                                                                                                                               |
| **Rules lookup**   | Press **/** anywhere to look up a spell, item or condition from the local 5etools copy, in the 2014 or 2024 rules, with filters and pinned favourites. Spells in stat blocks and conditions in Combat link straight to it.                                                                                |
| **Account**        | Your profile and password.                                                                                                                                                                                                                                                                                |
| **Administration** | For administrators only: application and 5etools updates, server settings, user accounts, the screenshot library, recent server errors and backups.                                                                                                                                                       |

A few things work the same everywhere:

- **Rich text notes.** Every notes field supports headings, read-aloud boxes, formatting, colours, and pasted or uploaded screenshots, which are stored on the server.
- **Sharing.** Campaigns are private by default. The owner can share a campaign with other users on the same server as **Editor** (can change it) or **Viewer** (read-only).
- **Safe saving.** Each save checks that nobody changed the record in the meantime, so edits from another device are never silently overwritten. Unsaved edits survive a page refresh in the same browser, and Combat has its own undo history.
- **Printing for the table.** Print a map from the notes on A4 at one grid square per 2.5 cm, split over as many sheets as it needs, and print monster tokens at 2.4 cm so they fit those squares. Tokens can be printed from the Bestiary, from Combat or for all of a session's prepared encounters.
- **Portable campaigns.** Export a campaign as JSON (optionally with its images) and import it on another server, or copy a campaign as a template without players and progress.
- **Works offline.** All libraries are bundled with the application. Only importing monsters from the online source, and running updates, needs Internet access.

The [user guide](docs/user-guide.md) describes every screen and workflow in detail.

### Typical flow

1. Create a campaign and add your players in **Players / NPCs**.
2. Import or create monsters in the **Bestiary**.
3. Plan in **Story** and **Sessions**, and build prepared encounters inside a session.
4. At the table, open the session play view and **Load** an encounter into **Combat**. If players are already in the tracker you can keep them, with their current HP and conditions, and swap in only the new monsters.
5. Run the fight, save, and write the recap in the session notes. The session shows up on the Campaign timeline.

### Starting a campaign from an adventure

**From adventure** in the sidebar creates a new campaign from a published adventure in the server's local 5etools copy, for example _Lost Mine of Phandelver_ or _Deadmines Dungeon_. You choose what each chapter becomes:

- **Session**: one planned session per chapter. The session notes hold the whole chapter, ready to read at the table: a list of its sections, then the text with section headings and read-aloud boxes. No story beats are created, so you can add your own.
- **Campaign notes**: added under a short "Running this adventure" guide. Introductions and overviews go here by default.
- **Skip**: left out. Credits, appendices and map pages are skipped by default.

**Include the adventure's maps in the notes** puts each map, and its player version, in the session notes where the chapter shows it, and lists every map with its session at the end of the campaign notes. Maps are copied into your images at up to 2560 pixels and count towards your image storage (Curse of Strahd about 76 MiB). The server needs the adventure maps in its 5etools copy: new installs download them, existing servers add them from Administration.

Tick **Also import the adventure's monsters into the Bestiary** to add every creature the included chapters name, with tokens, as if you had imported each one with **Import monsters**. Tokens count towards your screenshot storage; Curse of Strahd's 181 monsters take about 5 MiB.

The result is an ordinary campaign that no longer depends on 5etools, so you can rename, split or rewrite anything. Artwork other than maps is not imported. Spells, items and conditions the adventure mentions link to the **Rules lookup**. Only the local copy is used; servers installed with `--without-5etools` cannot use this feature.

### Importing monsters

**Bestiary → Import monsters** searches 5etools monster data and saves the chosen monsters as editable records in the current campaign. You can preview each stat block, import several at once, and choose to replace or skip a monster that already exists.

There are two sources:

- **Local 5etools copy** (default): a copy of the 5etools data and monster tokens stored on the server at `/opt/5etools-src`. The LXC installer sets it up. Searching it does not contact any other site.
- **dnd5e.lamagra.link**: an online copy, used when you pick it, when the server has no local copy, or when a search finds nothing locally.

Once a monster is in a campaign it no longer depends on either source. A monster added to Combat keeps a snapshot of its stat block, so later Bestiary edits do not change a running fight.

## How it works

DM Command Table is a single [Next.js](https://nextjs.org/) application (React 19, TypeScript) that serves both the web interface and its API. It runs on Node 24 and stores everything in one SQLite database using Node's built-in driver, so there is no separate database server.

```text
Browser ──HTTP──▶ Nginx (port 80) ──▶ DM Command Table (Node 24, port 3000)
                                          │
                                          ├── SQLite database   accounts, campaigns, records, combat, search index
                                          ├── uploads/          screenshots and monster tokens
                                          ├── backups/          daily consistent backups
                                          └── /opt/5etools-src  local 5etools data, read-only
                                                                (monster import, rules lookup, adventures and maps)
```

- **Accounts.** Everyone signs in with a local username and password. The first account becomes the administrator, using a one-time setup token printed by the installer, and public registration then closes. Administrators create further accounts or reopen registration.
- **Data.** On an LXC install the database, uploads and backups live in `/var/lib/dm-command-table/`. A systemd timer takes a backup every day; **Administration → Backups** lists them and lets you create, download or delete one.
- **Logs.** The server writes one JSON line per API request and per error to the system journal (`journalctl -u dm-command-table`). **Administration → Recent errors** shows the errors since the last start.
- **Updates.** A separate, root-owned update service builds and tests each new release in isolation before switching to it. The web application only asks it to start; it cannot change its own code. A failed update rolls back to the previous release and its data backup.

The [architecture notes](docs/architecture.md) cover the code layout, persistence, permissions and runtime packaging. The [API reference](docs/api.md) lists the HTTP endpoints.

## Installation

The recommended target is a fresh, dedicated **Debian 13 LXC** container (amd64 or arm64) with systemd and Internet access. Give it at least 2 CPU cores, 4 GiB RAM and **16 GiB disk**, plus room for your data and backups.

Open the container console as **root** and run:

```bash
set -euo pipefail
apt-get update
apt-get install -y ca-certificates curl
curl -fsSL https://raw.githubusercontent.com/CoxkeLamagra/DM-Command-Table/v12.19.0/deploy/debian-13/install-dm-command-table \
  -o /root/install-dm-command-table
bash /root/install-dm-command-table
```

This one script does the whole installation. It installs Node 24, pnpm, Nginx and the other prerequisites, downloads the local 5etools copy (monsters, spells, items, conditions and adventures, with monster tokens and adventure maps) to `/opt/5etools-src` (about 1.7 GiB, plus about 5 GiB of maps), builds and tests the application, then sets up the service, Nginx, daily backups and the update service.

When it finishes, the console shows an **initial install token**. Open `http://<LXC-IP>/`, choose **Register**, and enter the token with your username and password to create the administrator account.

Installer options (see `bash /root/install-dm-command-table --help`):

- `--without-adventure-maps` skips the adventure maps (about 2.5 GB to download). You can add them later from Administration.
- `--without-5etools` skips the local 5etools copy entirely. Monster imports then use dnd5e.lamagra.link, and the Rules lookup and **From adventure** are not available.
- `--resume` retries an installation that failed before the application was deployed.
- `--release v12.X.Y` installs a different stable v12 release.

The installer is for new containers only and refuses to overwrite an existing installation. The [Debian 13 LXC guide](docs/debian-13-lxc.md) covers manual installation, HTTPS, backups and recovery.

**Docker** is also supported; see the [Docker guide](docs/docker.md). Updates from Administration are not available there, because Docker installs are updated on the host.

## Updating

Everything is updated from **Administration → Update application**:

- **Update application** installs the latest stable v12 release. The application keeps running while the new version is built and tested, then stops briefly for a backup and the switch. Save open work first.
- **5etools bestiary, tokens and maps** checks the local 5etools copy against GitHub and pulls new data (monsters, spells, items, conditions and adventures), tokens and adventure maps. No restart is needed; the Bestiary import, Rules lookup and **From adventure** use the new data straight away. **Download adventure maps** adds the maps to a server that was installed without them.

Older LXC installs may need a one-time root step before these buttons work:

- **Coming from v11:** the v11 updater only finds v11 releases. Follow [Upgrading to v12](docs/upgrading-to-v12.md) once; your accounts and data are kept.
- **Installed before v12.5.3, or without the 5etools copy:** follow [Monster imports from a local 5etools copy](docs/debian-13-lxc.md#monster-imports-from-a-local-5etools-copy) to add it.

New releases may upgrade the database automatically on first start. The updater takes a backup first. Going back to an older version needs the older runtime together with that backup.

## Development

You need Node **24** (24.19.0 or newer; `.node-version` pins 24.22.3) and **pnpm 11.25.0**.

```bash
(umask 022; npm install --global --umask=0022 pnpm@11.25.0)
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

The development server runs on <http://localhost:3000> and creates its SQLite database under `data/` automatically.

| Command                | What it does                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `pnpm verify`          | Dependency audit, formatting, ESLint, TypeScript, unit/API tests and production build |
| `pnpm lint`            | ESLint 10                                                                             |
| `pnpm typecheck`       | TypeScript 7 type check of the application and the scripts                            |
| `pnpm test`            | Unit and API tests only                                                               |
| `pnpm test:browser`    | Playwright browser tests on port 3100 with throwaway data                             |
| `pnpm package:runtime` | Build a self-contained runtime in `dist/runtime`                                      |
| `pnpm clean`           | Remove build and test output, keeping data, dependencies and environment files        |

Run `pnpm exec playwright install chromium` once before the browser tests, or point them at Debian's Chromium with `DM_COMMAND_TABLE_TEST_CHROMIUM_PATH=/usr/bin/chromium`. Next.js telemetry is disabled.

The source is split into `app/` (pages and HTTP entry points), `features/` (screens and editors), `domain/` (shared types and combat rules), `server/` (repositories, permissions and API handlers), `db/` (SQLite schema), `components/` and `lib/` (shared UI), `scripts/` (build, backup and maintenance), `tests/` and `deploy/debian-13/` (installer and update service).

## Documentation

- [User guide](docs/user-guide.md): every screen and workflow
- [Debian 13 LXC](docs/debian-13-lxc.md): installation, updates, HTTPS, backups and recovery
- [Docker](docs/docker.md): image builds and persistent storage
- [Operations](docs/operations.md): configuration settings, backups, storage limits and troubleshooting
- [Architecture](docs/architecture.md) and [API reference](docs/api.md)
- [Security and runtime properties](docs/security-efficiency-review.md) and [release validation](docs/release-assessment.md)
- [Changelog](CHANGELOG.md)

## License

This is a hobby project. No open-source license has been assigned, so all rights are reserved unless the repository owner adds one. Third-party UI styles kept in `vendor/` include their upstream notice.
