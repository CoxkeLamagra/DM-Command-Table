import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { runMigrations } from "../db/migrations.ts";
import { tarHeader } from "../server/administration/backup-archive.ts";
import {
  createBackup,
  deleteBackup,
  deleteBackups,
  downloadBackup,
  listBackups,
} from "../server/administration/backups.ts";
import { verifyBackup } from "../scripts/local-backup.mjs";
import { insertUser } from "./helpers/database.ts";

const ENV = [
  "DM_COMMAND_TABLE_DB_PATH",
  "DM_COMMAND_TABLE_UPLOAD_PATH",
  "DM_COMMAND_TABLE_BACKUP_PATH",
  "DM_COMMAND_TABLE_BACKUP_KEEP",
] as const;

function storage() {
  const root = mkdtempSync(path.join(tmpdir(), "dmct-admin-backups-"));
  const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));
  const databasePath = path.join(root, "live.sqlite");
  const uploads = path.join(root, "uploads");
  mkdirSync(uploads);
  const database = new DatabaseSync(databasePath);
  database.exec("PRAGMA journal_mode=WAL");
  runMigrations(database);
  insertUser(database, { id: "owner", isAdmin: true });
  const id = crypto.randomUUID();
  writeFileSync(path.join(uploads, `${id}.webp`), "image-bytes");
  database
    .prepare(
      "INSERT INTO screenshots(id,filename,original_name,mime_type,size,uploaded_by,created_at) VALUES(?,?,?,'image/webp',11,'owner',?)",
    )
    .run(id, `${id}.webp`, "map.webp", Date.now());
  database.close();
  process.env.DM_COMMAND_TABLE_DB_PATH = databasePath;
  process.env.DM_COMMAND_TABLE_UPLOAD_PATH = uploads;
  process.env.DM_COMMAND_TABLE_BACKUP_PATH = path.join(root, "backups");
  process.env.DM_COMMAND_TABLE_BACKUP_KEEP = "3";
  return {
    root,
    backups: path.join(root, "backups"),
    filename: `${id}.webp`,
    [Symbol.dispose]() {
      for (const key of ENV)
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      rmSync(root, { recursive: true, force: true });
    },
  };
}

test("tar headers carry a valid checksum and split long paths into the prefix", () => {
  const name =
    "2026-12-04T16-00-00-000Z-11111111-2222-4333-8444-555555555555/uploads/" +
    "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp";
  const header = tarHeader(name, 11, false, 0);
  assert.equal(header.length, 512);
  const stored = parseInt(header.subarray(148, 154).toString("ascii"), 8);
  const blank = Buffer.from(header);
  blank.write("        ", 148, 8, "ascii");
  assert.equal(
    stored,
    blank.reduce((sum, byte) => sum + byte, 0),
  );
  assert.equal(
    header.subarray(345, 500).toString("utf8").replace(/\0+$/, ""),
    name.slice(0, name.lastIndexOf("/")),
  );
  assert.throws(() => tarHeader("x".repeat(300), 0, false, 0), /too long/);
});

test("Administration creates, lists, downloads and deletes verified backups", async () => {
  using paths = storage();
  assert.deepEqual(listBackups().backups, []);
  assert.equal(listBackups().keep, 3);

  const [first, second] = await Promise.all([createBackup(), createBackup()]);
  assert.equal(first, second, "a second request joins the running backup");
  const listed = listBackups();
  assert.equal(listed.backups.length, 1);
  assert.equal(listed.backups[0].name, first);
  assert.equal(listed.backups[0].screenshotCount, 1);
  assert.ok(listed.backups[0].sizeBytes > 0);
  assert.equal(listed.creating, false);
  assert.deepEqual(listed.last && { ...listed.last, startedAt: "" }, {
    status: "succeeded",
    startedAt: "",
    name: first,
  });

  // Folders that backup-local.mjs did not name are neither listed nor reachable.
  mkdirSync(path.join(paths.backups, "restored-by-hand"));
  writeFileSync(
    path.join(paths.backups, "restored-by-hand", "manifest.json"),
    JSON.stringify({ format: "dmct-local-backup" }),
  );
  assert.equal(listBackups().backups.length, 1);
  assert.throws(() => deleteBackup("restored-by-hand"), /not found/);
  assert.throws(() => deleteBackup("../uploads"), /not found/);
  assert.throws(() => downloadBackup(".."), /not found/);

  // A link named like a backup is not followed, listed, downloaded or deleted.
  const outside = path.join(paths.root, "outside");
  cpSync(path.join(paths.backups, first), outside, { recursive: true });
  const linked = first.replace(/^\d{4}/, "1999");
  symlinkSync(outside, path.join(paths.backups, linked), "dir");
  assert.deepEqual(
    listBackups().backups.map((backup) => backup.name),
    [first],
  );
  assert.throws(() => downloadBackup(linked), /not found/);
  assert.throws(() => deleteBackup(linked), /not found/);
  assert.ok(existsSync(path.join(outside, "manifest.json")));
  rmSync(path.join(paths.backups, linked));

  const response = downloadBackup(first);
  assert.match(
    response.headers.get("content-disposition") ?? "",
    new RegExp(`dm-command-table-backup-${first}\\.tar\\.gz`),
  );
  const archive = path.join(paths.root, "download.tar.gz");
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  const extracted = path.join(paths.root, "extracted");
  mkdirSync(extracted);
  const tar = spawnSync("tar", ["-xzf", archive, "-C", extracted], {
    encoding: "utf8",
  });
  assert.equal(tar.status, 0, tar.stderr);
  const copy = path.join(extracted, first);
  assert.deepEqual(verifyBackup(copy).files, [paths.filename]);
  assert.equal(
    readFileSync(path.join(copy, "uploads", paths.filename), "utf8"),
    "image-bytes",
  );

  deleteBackup(first);
  assert.equal(existsSync(path.join(paths.backups, first)), false);
  assert.deepEqual(listBackups().backups, []);
  assert.ok(existsSync(path.join(paths.backups, "restored-by-hand")));
});

test("several backups are deleted together, and an unknown name deletes none", async () => {
  using paths = storage();
  const names: string[] = [];
  for (let index = 0; index < 3; index += 1) names.push(await createBackup());
  assert.equal(listBackups().backups.length, 3);

  assert.throws(
    () => deleteBackups([names[0], "restored-by-hand"]),
    /not found/,
  );
  assert.throws(() => deleteBackups([names[1], "../uploads"]), /not found/);
  assert.equal(listBackups().backups.length, 3, "nothing was deleted");

  deleteBackups([names[0], names[2], names[0]]);
  assert.deepEqual(
    listBackups().backups.map((backup) => backup.name),
    [names[1]],
  );
  assert.equal(existsSync(path.join(paths.backups, names[0])), false);
  assert.equal(existsSync(path.join(paths.backups, names[2])), false);
});

test("a failed backup reports the reason", async () => {
  using paths = storage();
  process.env.DM_COMMAND_TABLE_DB_PATH = path.join(
    paths.root,
    "missing.sqlite",
  );
  const started = createBackup();
  assert.equal(listBackups().creating, true);
  assert.equal(listBackups().last?.status, "running");
  await assert.rejects(started, /live database does not exist/);
  const { creating, last } = listBackups();
  assert.equal(creating, false);
  assert.equal(last?.status, "failed");
  assert.match(
    last?.status === "failed" ? last.error : "",
    /live database does not exist/,
  );
});
