import { spawn } from "node:child_process";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import path from "node:path";
import type { BackupState, BackupSummary } from "../../domain/backups.ts";
import { BACKUP_NAME, backupRetention } from "../../scripts/local-backup.mjs";
import { storagePaths } from "../../scripts/storage-config.mjs";
import { PublicApiError } from "../http/errors.ts";
import { backupArchiveStream } from "./backup-archive.ts";

// Large image libraries can take a while to copy and verify.
const BACKUP_TIMEOUT_MS = 30 * 60 * 1000;

let running: Promise<string> | null = null;
/** Outcome of the latest backup started from Administration. */
let last: BackupState["last"] = null;

function backupRoot(): string {
  return storagePaths().backups;
}

/** Bytes of every regular file below `folder`. */
function folderBytes(folder: string): number {
  let total = 0;
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const child = path.join(folder, entry.name);
    if (entry.isDirectory()) total += folderBytes(child);
    else if (entry.isFile()) total += lstatSync(child).size;
  }
  return total;
}

/*
 * A finished backup never changes, but walking a large image library on every
 * poll blocks the server while Administration waits for a new backup. Sizes
 * are kept per folder and manifest, so a replaced backup is measured again.
 */
const sizeCache = new Map<string, { stamp: string; bytes: number }>();

function cachedFolderBytes(folder: string, manifestStamp: string): number {
  const cached = sizeCache.get(folder);
  if (cached?.stamp === manifestStamp) return cached.bytes;
  const bytes = folderBytes(folder);
  sizeCache.set(folder, { stamp: manifestStamp, bytes });
  return bytes;
}

function summary(root: string, name: string): BackupSummary | null {
  const folder = path.join(root, name);
  try {
    // Only real folders: a link named like a backup could point anywhere.
    if (!lstatSync(folder).isDirectory()) return null;
    const manifestPath = path.join(folder, "manifest.json");
    const manifestStat = lstatSync(manifestPath);
    if (!manifestStat.isFile()) return null;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      format?: string;
      createdAt?: string;
      screenshotCount?: number;
    };
    if (manifest.format !== "dmct-local-backup") return null;
    return {
      name,
      createdAt: manifest.createdAt ?? "",
      sizeBytes: cachedFolderBytes(
        folder,
        `${manifestStat.ino}:${manifestStat.mtimeMs}:${manifestStat.size}`,
      ),
      screenshotCount: manifest.screenshotCount ?? 0,
    };
  } catch {
    // A backup still being written has no manifest yet.
    return null;
  }
}

/**
 * Backups made by `backup-local.mjs` (daily timer, updater or Administration),
 * newest first. Restored copies and folders placed here by hand are not listed
 * and can never be downloaded or deleted from the browser.
 */
export function listBackups(): BackupState {
  const root = backupRoot();
  const backups = existsSync(root)
    ? readdirSync(root, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && BACKUP_NAME.test(entry.name))
        .map((entry) => summary(root, entry.name))
        .filter((backup): backup is BackupSummary => backup !== null)
        .sort((a, b) => b.name.localeCompare(a.name))
    : [];
  // Forget sizes of backups pruned by retention or removed by hand.
  const listed = new Set(backups.map((backup) => path.join(root, backup.name)));
  for (const folder of sizeCache.keys())
    if (!listed.has(folder)) sizeCache.delete(folder);
  let keep: number | null = null;
  try {
    keep = backupRetention(process.env.DM_COMMAND_TABLE_BACKUP_KEEP);
  } catch {
    keep = null;
  }
  return { backups, directory: root, keep, creating: running !== null, last };
}

/** The folder of a listed backup, or a 404 for anything else. */
function backupFolder(name: string): string {
  if (!BACKUP_NAME.test(name))
    throw new PublicApiError("Backup not found.", 404);
  const folder = path.join(backupRoot(), name);
  if (!summary(backupRoot(), name))
    throw new PublicApiError("Backup not found.", 404);
  return folder;
}

function backupScript(): string {
  // The packaged runtime, Docker image and `pnpm build` output all carry the
  // operational scripts beside server.js; development runs from the checkout.
  const script = path.join(
    /* turbopackIgnore: true */ process.cwd(),
    "scripts",
    "backup-local.mjs",
  );
  if (!existsSync(script))
    throw new PublicApiError(
      "The backup command is missing from this installation.",
      503,
    );
  return script;
}

function runBackup(): Promise<string> {
  const script = backupScript();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: BACKUP_TIMEOUT_MS,
    });
    let stdout = "",
      stderr = "";
    child.stdout.setEncoding("utf8").on("data", (text: string) => {
      stdout = (stdout + text).slice(-4096);
    });
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr = (stderr + text).slice(-4096);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      const created = path.basename(stdout.trim().split("\n").at(-1) ?? "");
      if (code === 0 && BACKUP_NAME.test(created)) return resolve(created);
      const reason = stderr
        .split("\n")
        .map((line) => line.trim())
        .find((line) => /^[A-Za-z]*Error\b/.test(line));
      reject(
        new PublicApiError(
          `The backup failed${reason ? `: ${reason.slice(0, 300)}` : "."} Check the server log.`,
          500,
        ),
      );
    });
  });
}

/**
 * Creates and verifies a backup in a separate process so the server keeps
 * answering while images are copied and hashed. Old automatic backups are
 * pruned afterwards exactly as the daily job does. A second request while one
 * runs joins the same backup. The outcome is kept for `listBackups().last`, so
 * the browser can start a backup and poll instead of holding a request open
 * past the reverse proxy's timeout.
 */
export function createBackup(): Promise<string> {
  if (running) return running;
  backupScript();
  const startedAt = new Date().toISOString();
  last = { status: "running", startedAt };
  running = runBackup().then(
    (name) => {
      last = { status: "succeeded", startedAt, name };
      running = null;
      return name;
    },
    (error: unknown) => {
      last = {
        status: "failed",
        startedAt,
        error:
          error instanceof PublicApiError
            ? error.message
            : "The backup failed. Check the server log.",
      };
      running = null;
      throw error;
    },
  );
  return running;
}

export function deleteBackup(name: string): void {
  deleteBackups([name]);
}

/**
 * Deletes several backups. Every name is checked first, so an unknown name
 * deletes nothing.
 */
export function deleteBackups(names: readonly string[]): void {
  const folders = [...new Set(names)].map(backupFolder);
  for (const folder of folders) {
    rmSync(folder, { recursive: true, force: true });
    sizeCache.delete(folder);
  }
}

export function downloadBackup(name: string): Response {
  const folder = backupFolder(name);
  return new Response(backupArchiveStream(folder, name), {
    headers: {
      "content-type": "application/gzip",
      "content-disposition": `attachment; filename="dm-command-table-backup-${name}.tar.gz"`,
      "cache-control": "private, no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
}
