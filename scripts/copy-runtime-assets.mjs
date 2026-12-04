import { cpSync, mkdirSync } from "node:fs";
cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
cpSync("public", ".next/standalone/public", { recursive: true });
// Administration → Backups runs the backup command beside server.js.
mkdirSync(".next/standalone/scripts", { recursive: true });
for (const filename of [
  "backup-local.mjs",
  "local-backup.mjs",
  "storage-config.mjs",
])
  cpSync(`scripts/${filename}`, `.next/standalone/scripts/${filename}`);
