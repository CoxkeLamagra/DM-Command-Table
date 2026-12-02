import { access, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

import { storagePaths } from "./storage-config.mjs";
const { database: databasePath, uploads: uploadPath } = storagePaths();

await access(databasePath);
const database = new DatabaseSync(databasePath, { readOnly: true });
try {
  const result = database.prepare("PRAGMA quick_check").get();
  if (!result || Object.values(result)[0] !== "ok") {
    throw new Error(`SQLite integrity check failed: ${JSON.stringify(result)}`);
  }
  const violation = database.prepare("PRAGMA foreign_key_check").get();
  if (violation)
    throw new Error(
      `SQLite foreign-key check failed: ${JSON.stringify(violation)}`,
    );
  const rows = /** @type {Array<{ filename: string }>} */ (
    database.prepare("SELECT filename FROM screenshots").all()
  );
  const expected = new Set(rows.map(({ filename }) => filename));
  const actual = new Set(
    await readdir(uploadPath).catch((error) => {
      if (error?.code === "ENOENT") return [];
      throw error;
    }),
  );
  const missing = [...expected].filter((filename) => !actual.has(filename));
  const orphaned = [...actual].filter((filename) => !expected.has(filename));
  if (missing.length || orphaned.length) {
    console.error(JSON.stringify({ missing, orphaned }, null, 2));
    process.exitCode = 1;
  } else {
    console.log(
      `Storage is healthy (${expected.size} screenshot files checked).`,
    );
  }
} finally {
  database.close();
}
